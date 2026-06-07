from fastapi import FastAPI, WebSocket, Depends, HTTPException, status, Response, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import or_, and_, desc, func, text
from sqlalchemy.orm import selectinload, contains_eager
from datetime import timedelta, datetime
from typing import Optional
import json
import asyncio
import uuid
import traceback

from app.database import get_db, init_db
from app.models import User, Chat, Message, RevokedToken
from app.schemas import (
    UserCreate, UserResponse, TokenResponse, ChatResponse, ChatDetailResponse,
    MessageResponse, MessageCreate, LoginRequest, RefreshTokenRequest, LogoutRequest,
    ChatCreate, GroupChatResponse
)
from app.auth import (
    get_current_user, verify_password, get_password_hash, create_tokens,
    verify_token, revoke_token, set_auth_cookies, clear_auth_cookies,
    rotate_refresh_token
)
from app.config import settings
from app.websocket_manager import manager
from app.redis_client import init_redis, close_redis, set_user_online, set_user_offline, is_user_online
from app.rate_limiter import RateLimiter, RATE_LIMITS

app = FastAPI(title="NØX Messenger API", version="1.0.0")

# Global rate limiter instance
rate_limiter: Optional[RateLimiter] = None

# CORS - allow both local development and production URLs
cors_origins = [
    "http://localhost",           # Frontend via nginx (port 80)
    "https://localhost",          # Frontend via nginx (port 443)
    "http://localhost:8000",      # Backend (for testing)
    "http://127.0.0.1",           # Local alternative (port 80)
    "https://127.0.0.1",          # Local alternative (port 443)
    "http://127.0.0.1:8000",      # Local backend alternative
]

# Add environment-based origins
import os
if os.getenv("ALLOWED_ORIGINS"):
    cors_origins.extend(os.getenv("ALLOWED_ORIGINS", "").split(","))

print(f"DEBUG: CORS origins configured: {cors_origins}")

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    global rate_limiter
    print(f"DEBUG: Starting up with DATABASE_URL = {settings.DATABASE_URL}")
    try:
        await init_db()
        print("DEBUG: Database initialized")
    except Exception as e:
        print(f"ERROR: Database initialization failed: {e}")
        raise
    try:
        redis_client = await init_redis()
        rate_limiter = RateLimiter(redis_client)
        print("DEBUG: Redis initialized with rate limiter")
    except Exception as e:
        print(f"ERROR: Redis initialization failed: {e}")
        raise


@app.on_event("shutdown")
async def shutdown():
    await close_redis()


# ============= AUTH ENDPOINTS =============

@app.post("/api/auth/register", response_model=TokenResponse)
async def register(
    user_data: UserCreate,
    response: Response,
    db: AsyncSession = Depends(get_db)
):
    """Register new user with rate limiting"""
    # Rate limit registration
    if rate_limiter:
        await rate_limiter.check_rate_limit(
            f"register:{user_data.username}",
            **RATE_LIMITS["register"],
            detail="Too many registration attempts"
        )
    
    # Check if user exists
    result = await db.execute(select(User).where(User.username == user_data.username))
    if result.scalars().first():
        raise HTTPException(status_code=400, detail="Username already taken")

    # Validate password strength (min 6 chars, should have mix)
    if len(user_data.password) < 6:
        raise HTTPException(status_code=400, detail="Password too short")

    # Create user with Argon2 hashing
    hashed_password = get_password_hash(user_data.password)
    email = user_data.email if user_data.email and user_data.email.strip() else None
    
    user = User(
        username=user_data.username,
        email=email,
        hashed_password=hashed_password,
        token_version=1
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    # Create tokens
    tokens = await create_tokens(user.id, user.token_version)
    
    # Set HttpOnly cookies
    set_auth_cookies(response, tokens["access_token"], tokens["refresh_token"])
    
    return {
        **tokens,
        "user": UserResponse.model_validate(user)
    }


@app.post("/api/auth/login", response_model=TokenResponse)
async def login(
    credentials: LoginRequest,
    response: Response,
    db: AsyncSession = Depends(get_db)
):
    """Login user with rate limiting"""
    # Rate limit login
    if rate_limiter:
        await rate_limiter.check_rate_limit(
            f"login:{credentials.username}",
            **RATE_LIMITS["login"],
            detail="Too many login attempts"
        )
    
    result = await db.execute(select(User).where(User.username == credentials.username))
    user = result.scalars().first()

    if not user or not verify_password(credentials.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    # Create new token pair
    tokens = await create_tokens(user.id, user.token_version)
    
    # Set HttpOnly cookies
    set_auth_cookies(response, tokens["access_token"], tokens["refresh_token"])
    
    return {
        **tokens,
        "user": UserResponse.model_validate(user)
    }


@app.post("/api/auth/refresh", response_model=TokenResponse)
async def refresh(
    request_data: RefreshTokenRequest,
    response: Response,
    db: AsyncSession = Depends(get_db)
):
    """Refresh access token using refresh token"""
    # Get refresh token from request or cookie
    refresh_token = request_data.refresh_token or request.cookies.get("refresh_token")
    
    if not refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No refresh token provided"
        )
    
    # Verify refresh token and get new tokens
    try:
        payload = await verify_token(refresh_token, db, token_type="refresh")
        user_id = payload["user_id"]
        
        # Create new tokens (old refresh token will be revoked on next call)
        tokens = await create_tokens(user_id, payload["user"].token_version)
        
        # Set new cookies
        set_auth_cookies(response, tokens["access_token"], tokens["refresh_token"])
        
        return {
            **tokens,
            "user": UserResponse.model_validate(payload["user"])
        }
    except HTTPException:
        raise


@app.post("/api/auth/logout")
async def logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db)
):
    """Logout user - revoke tokens"""
    # Get current user
    try:
        user = await get_current_user(request, db)
    except HTTPException:
        # Even if token is invalid, clear cookies
        clear_auth_cookies(response)
        raise
    
    # Revoke both tokens if present
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header[7:]
        try:
            await revoke_token(token, db, user.id)
        except:
            pass
    
    # Also revoke refresh token from cookie if present
    refresh_token = request.cookies.get("refresh_token")
    if refresh_token:
        try:
            await revoke_token(refresh_token, db, user.id)
        except:
            pass
    
    # Clear cookies
    clear_auth_cookies(response)
    
    return {"detail": "Successfully logged out"}

    print(f"DEBUG: Created token for user_id {user.id}")
    print(f"DEBUG: Token (first 30 chars): {access_token[:30]}...")
    print(f"DEBUG: SECRET_KEY used: {settings.SECRET_KEY[:20]}...")

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": UserResponse.model_validate(user)
    }


@app.get("/api/auth/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)):
    """Get current user"""
    return UserResponse.model_validate(current_user)


# ============= USER ENDPOINTS =============

@app.get("/api/users/search", response_model=list[UserResponse])
async def search_users(
    q: str = "",
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Search users by username. Empty query returns all users (excluding current user)"""
    if q.strip():
        # Search with query
        result = await db.execute(
            select(User).where(
                User.username.ilike(f"%{q}%"),
                User.id != current_user.id  # Exclude current user
            ).limit(20)
        )
    else:
        # Return all users if no query
        result = await db.execute(
            select(User).where(
                User.id != current_user.id  # Exclude current user
            ).limit(20)
        )
    
    users = result.scalars().all()
    return [UserResponse.model_validate(user) for user in users]


# ============= CHAT ENDPOINTS =============

@app.get("/api/chats", response_model=list[ChatResponse])
async def get_chats(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get all chats for current user with last message and online status"""
    result = await db.execute(
        select(Chat)
        .where(or_(Chat.user1_id == current_user.id, Chat.user2_id == current_user.id))
        .options(selectinload(Chat.user1), selectinload(Chat.user2))
        .order_by(desc(Chat.updated_at))
    )
    chats = result.scalars().all()
    
    chat_responses = []
    for chat in chats:
        # Get last message
        last_msg_result = await db.execute(
            select(Message)
            .where(Message.chat_id == chat.id)
            .order_by(desc(Message.created_at))
            .limit(1)
        )
        last_message = last_msg_result.scalars().first()
        
        # Get unread count
        unread_result = await db.execute(
            select(func.count(Message.id))
            .where(
                and_(
                    Message.chat_id == chat.id,
                    Message.sender_id != current_user.id,
                    Message.is_read == False
                )
            )
        )
        unread_count = unread_result.scalar() or 0
        
        # Get other user ID
        other_user_id = chat.user2_id if chat.user1_id == current_user.id else chat.user1_id
        
        # Check online status
        other_user_online = await is_user_online(other_user_id)
        
        # Build response
        chat_dict = {
            "id": chat.id,
            "user1": chat.user1,
            "user2": chat.user2,
            "created_at": chat.created_at,
            "last_message": MessageResponse.model_validate(last_message) if last_message else None,
            "unread_count": unread_count,
            "other_user_online": other_user_online
        }
        chat_responses.append(ChatResponse.model_validate(chat_dict))
    
    return chat_responses


@app.post("/api/chats/{chat_id}/read")
async def mark_chat_as_read(
    chat_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Mark all messages in chat as read for current user"""
    try:
        print(f"[MARK_READ] User {current_user.id} marking chat {chat_id} as read")
        
        # Verify chat exists and user has access
        chat_check = await db.execute(
            text("SELECT id FROM chats WHERE (user1_id = :user_id OR user2_id = :user_id) AND id = :chat_id"),
            {"user_id": current_user.id, "chat_id": chat_id}
        )
        chat = chat_check.scalar_one_or_none()
        
        if not chat:
            print(f"[MARK_READ] ERROR: Chat {chat_id} not found or user {current_user.id} has no access")
            raise HTTPException(status_code=404, detail="Chat not found")
        
        # Mark all unread messages in this chat as read
        result = await db.execute(
            text("UPDATE messages SET is_read = TRUE WHERE chat_id = :chat_id AND sender_id != :user_id AND is_read = FALSE"),
            {"chat_id": chat_id, "user_id": current_user.id}
        )
        messages_updated = result.rowcount
        print(f"[MARK_READ] Updated {messages_updated} messages as read")
        
        await db.commit()
        
        # Send WebSocket notification to other user
        # Get other user ID
        other_user_query = await db.execute(
            text("SELECT user1_id, user2_id FROM chats WHERE id = :chat_id"),
            {"chat_id": chat_id}
        )
        chat_users = other_user_query.fetchone()
        
        if chat_users:
            other_user_id = chat_users[1] if chat_users[0] == current_user.id else chat_users[0]
            
            # Notify other user that messages were read
            await manager.send_personal_notification(other_user_id, {
                "type": "message_read",
                "chat_id": chat_id,
                "read_by": current_user.id,
                "read_at": datetime.utcnow().isoformat()
            })
            
            print(f"[MARK_READ] Notified user {other_user_id} that messages were read")
        
        print(f"[MARK_READ] Successfully marked chat {chat_id} as read for user {current_user.id}")
        return {
            "status": "success", 
            "messages_marked_read": True,
            "messages_updated": messages_updated
        }
    except HTTPException:
        raise
    except Exception as e:
        print(f"[MARK_READ] ERROR marking chat as read: {type(e).__name__}: {str(e)}")
        print(f"[MARK_READ] Traceback: {traceback.format_exc()}")
        await db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to mark messages as read: {str(e)}")


@app.post("/api/chats/{chat_id}/messages", response_model=MessageResponse)
async def send_message(
    chat_id: int,
    message_data: dict,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Send a message to chat"""
    try:
        content = message_data.get("content", "").strip()
        if not content:
            raise HTTPException(status_code=400, detail="Message content cannot be empty")
        
        print(f"[SEND_MESSAGE] User {current_user.id} sending message to chat {chat_id}")
        
        # Verify chat exists and user has access
        chat_check = await db.execute(
            text("SELECT id FROM chats WHERE (user1_id = :user_id OR user2_id = :user_id) AND id = :chat_id"),
            {"user_id": current_user.id, "chat_id": chat_id}
        )
        chat = chat_check.scalar_one_or_none()
        
        if not chat:
            print(f"[SEND_MESSAGE] ERROR: Chat {chat_id} not found or user {current_user.id} has no access")
            raise HTTPException(status_code=404, detail="Chat not found")
        
        # Create message
        message = Message(
            chat_id=chat_id,
            sender_id=current_user.id,
            content=content,
            is_read=False
        )
        
        db.add(message)
        
        # Update chat timestamp
        await db.execute(
            text("UPDATE chats SET updated_at = :updated_at WHERE id = :chat_id"),
            {"updated_at": datetime.utcnow(), "chat_id": chat_id}
        )
        
        await db.commit()
        await db.refresh(message)
        
        # Send WebSocket notification to both users
        other_user_id = chat.user2_id if chat.user1_id == current_user.id else chat.user1_id
        
        # Notify sender
        await manager.send_personal_notification(current_user.id, {
            "type": "message",
            "chat_id": chat_id,
            "data": {
                "id": message.id,
                "content": message.content,
                "sender_id": message.sender_id,
                "sender_username": current_user.username,
                "created_at": message.created_at.isoformat(),
                "updated_at": message.updated_at.isoformat(),
                "is_edited": message.is_edited,
                "is_read": message.is_read
            }
        })
        
        # Notify recipient
        await manager.send_personal_notification(other_user_id, {
            "type": "new_message",
            "chat_id": chat_id,
            "message": {
                "id": message.id,
                "content": message.content,
                "sender_id": message.sender_id,
                "sender_username": current_user.username,
                "created_at": message.created_at.isoformat(),
                "updated_at": message.updated_at.isoformat(),
                "is_edited": message.is_edited,
                "is_read": message.is_read
            }
        })
        
        print(f"[SEND_MESSAGE] Message sent successfully to chat {chat_id}")
        return MessageResponse.model_validate(message)
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"[SEND_MESSAGE] ERROR sending message: {type(e).__name__}: {str(e)}")
        print(f"[SEND_MESSAGE] Traceback: {traceback.format_exc()}")
        await db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to send message: {str(e)}")


@app.delete("/api/chats/{chat_id}/messages")
async def clear_chat_messages(
    chat_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Clear all messages in chat (for both users)"""
    try:
        print(f"[CLEAR_MESSAGES] User {current_user.id} clearing messages in chat {chat_id}")
        
        # Verify chat exists and user has access
        chat_check = await db.execute(
            text("SELECT id FROM chats WHERE (user1_id = :user_id OR user2_id = :user_id) AND id = :chat_id"),
            {"user_id": current_user.id, "chat_id": chat_id}
        )
        chat = chat_check.scalar_one_or_none()
        
        if not chat:
            print(f"[CLEAR_MESSAGES] ERROR: Chat {chat_id} not found or user {current_user.id} has no access")
            raise HTTPException(status_code=404, detail="Chat not found")
        
        # Count messages before deletion
        count_result = await db.execute(
            text("SELECT COUNT(*) FROM messages WHERE chat_id = :chat_id"),
            {"chat_id": chat_id}
        )
        messages_count = count_result.scalar()
        print(f"[CLEAR_MESSAGES] Found {messages_count} messages to delete")
        
        # Delete all messages in this chat
        result = await db.execute(
            text("DELETE FROM messages WHERE chat_id = :chat_id"),
            {"chat_id": chat_id}
        )
        messages_deleted = result.rowcount
        print(f"[CLEAR_MESSAGES] Deleted {messages_deleted} messages")
        
        await db.commit()
        
        # Update chat's updated_at
        await db.execute(
            text("UPDATE chats SET updated_at = NOW() WHERE id = :chat_id"),
            {"chat_id": chat_id}
        )
        await db.commit()
        
        print(f"[CLEAR_MESSAGES] Successfully cleared chat {chat_id} for user {current_user.id}")
        return {
            "status": "success", 
            "messages_cleared": True,
            "messages_deleted": messages_deleted
        }
    except HTTPException:
        raise
    except Exception as e:
        print(f"[CLEAR_MESSAGES] ERROR clearing chat messages: {type(e).__name__}: {str(e)}")
        print(f"[CLEAR_MESSAGES] Traceback: {traceback.format_exc()}")
        await db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to clear messages: {str(e)}")


@app.get("/api/chats/{chat_id}/unread-count")
async def get_unread_count(
    chat_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get unread message count for a specific chat"""
    try:
        result = await db.execute(
            text("SELECT COUNT(*) as count FROM messages WHERE chat_id = :chat_id AND sender_id != :user_id AND is_read = FALSE"),
            {"chat_id": chat_id, "user_id": current_user.id}
        )
        count = result.scalar()
        return {"unread_count": count}
    except Exception as e:
        print(f"Error getting unread count: {e}")
        raise HTTPException(status_code=500, detail="Failed to get unread count")


@app.get("/api/chats/{chat_id}", response_model=ChatDetailResponse)
async def get_chat(
    chat_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get chat with messages"""
    result = await db.execute(
        select(Chat)
        .where(Chat.id == chat_id)
        .options(
            selectinload(Chat.user1),
            selectinload(Chat.user2),
            selectinload(Chat.messages)
        )
    )
    chat = result.scalars().first()

    if not chat:
        raise HTTPException(status_code=404, detail="Chat not found")

    # Check if user is part of this chat
    if chat.user1_id != current_user.id and chat.user2_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied")

    # Mark messages as read
    result = await db.execute(
        select(Message).where(
            and_(Message.chat_id == chat_id, Message.sender_id != current_user.id)
        )
    )
    messages = result.scalars().all()
    for msg in messages:
        msg.is_read = True
    await db.commit()

    await db.refresh(chat)
    return ChatDetailResponse.model_validate(chat)


@app.post("/api/chats/{user_id}", response_model=ChatResponse)
async def create_or_get_chat(
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Create or get existing chat with user"""
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot chat with yourself")

    # Check if chat already exists
    result = await db.execute(
        select(Chat)
        .where(
            or_(
                and_(Chat.user1_id == current_user.id, Chat.user2_id == user_id),
                and_(Chat.user1_id == user_id, Chat.user2_id == current_user.id)
            )
        )
        .options(selectinload(Chat.user1), selectinload(Chat.user2))
    )
    chat = result.scalars().first()

    if chat:
        return ChatResponse.model_validate(chat)

    # Create new chat
    chat = Chat(user1_id=current_user.id, user2_id=user_id)
    db.add(chat)
    await db.commit()
    
    # Re-fetch with relationships loaded
    result = await db.execute(
        select(Chat)
        .where(Chat.id == chat.id)
        .options(selectinload(Chat.user1), selectinload(Chat.user2))
    )
    chat = result.scalars().first()

    return ChatResponse.model_validate(chat)


@app.post("/api/chats", response_model=GroupChatResponse)
async def create_group_chat(
    chat_data: ChatCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Create a new group chat"""
    if not chat_data.is_group:
        raise HTTPException(status_code=400, detail="Use /api/chats/{user_id} for direct chats")
    
    if not chat_data.name or not chat_data.name.strip():
        raise HTTPException(status_code=400, detail="Group chat name is required")

    # Create group chat
    chat = Chat(
        name=chat_data.name.strip(),
        description=chat_data.description,
        is_group=True,
        creator_id=current_user.id
    )
    db.add(chat)
    await db.commit()
    await db.refresh(chat)

    # Add creator as member (you'll need to implement chat_members table)
    # For now, we'll return a basic response
    
    return GroupChatResponse(
        id=chat.id,
        name=chat.name,
        description=chat.description,
        is_group=True,
        creator_id=chat.creator_id,
        created_at=chat.created_at,
        member_count=1  # Just the creator for now
    )


# ============= WEBSOCKET =============

@app.websocket("/ws/chat/{chat_id}")
async def websocket_endpoint(
    websocket: WebSocket,
    chat_id: int,
    token: str,
    db: AsyncSession = Depends(get_db)
):
    """WebSocket endpoint for real-time messaging"""
    from jose import JWTError, jwt

    # Validate token
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        user_id: int = int(payload.get("sub"))
        if user_id is None:
            print(f"DEBUG: Invalid token - no user_id in payload")
            await websocket.close(code=status.HTTP_401_UNAUTHORIZED, reason="Invalid token")
            return
    except JWTError as e:
        print(f"DEBUG: JWT decode error: {e}")
        await websocket.close(code=status.HTTP_401_UNAUTHORIZED, reason="Invalid token")
        return
    except Exception as e:
        print(f"DEBUG: Token validation error: {e}")
        await websocket.close(code=status.HTTP_401_UNAUTHORIZED, reason="Token validation failed")
        return

    # Get user
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalars().first()
    if not user:
        print(f"DEBUG: User {user_id} not found")
        await websocket.close(code=status.HTTP_401_UNAUTHORIZED, reason="User not found")
        return

    # Get chat and check access
    result = await db.execute(select(Chat).where(Chat.id == chat_id))
    chat = result.scalars().first()
    if not chat:
        print(f"DEBUG: Chat {chat_id} not found")
        await websocket.close(code=status.HTTP_404_NOT_FOUND, reason="Chat not found")
        return

    if chat.user1_id != user_id and chat.user2_id != user_id:
        print(f"DEBUG: User {user_id} not authorized for chat {chat_id}")
        await websocket.close(code=status.HTTP_403_FORBIDDEN, reason="Not authorized for this chat")
        return

    try:
        await manager.connect(chat_id, user_id, websocket)
        print(f"DEBUG: User {user_id} connected to chat {chat_id}")

        # Mark user as online
        await set_user_online(user_id)

        # Get other user
        other_user_id = chat.user2_id if chat.user1_id == user_id else chat.user1_id

        # Notify about online status
        await manager.broadcast_to_chat(
            chat_id,
            {
                "type": "user_online",
                "user_id": user_id,
                "username": user.username
            }
        )

        while True:
            data = await websocket.receive_text()
            message_data = json.loads(data)

            if message_data.get("type") == "message":
                # Stream message immediately (no DB wait)
                # This eliminates the sending delay
                current_time = datetime.utcnow()
                
                # Send to all users in chat immediately
                await manager.broadcast_to_chat(
                    chat_id,
                    {
                        "type": "message",
                        "data": {
                            "chat_id": chat_id,
                            "sender_id": user_id,
                            "sender": {
                                "id": user.id,
                                "username": user.username,
                                "email": user.email
                            },
                            "content": message_data.get("content"),
                            "is_read": False,
                            "created_at": current_time.isoformat()
                        }
                    }
                )
                
                # Save to DB asynchronously without blocking (fire and forget)
                try:
                    db_message = Message(
                        chat_id=chat_id,
                        sender_id=user_id,
                        content=message_data.get("content"),
                        is_read=False,
                        created_at=current_time
                    )
                    db.add(db_message)
                    chat.updated_at = current_time
                    await db.commit()
                except Exception as e:
                    print(f"Background: Error saving message to DB: {e}")
                    await db.rollback()

            elif message_data.get("type") == "typing":
                # Handle typing indicator
                await manager.broadcast_to_chat(
                    chat_id,
                    {
                        "type": "typing",
                        "username": user.username,
                        "is_typing": message_data.get("is_typing", False)
                    },
                    exclude_user=user_id  # Don't send back to the sender
                )

    except Exception as e:
        print(f"WebSocket error: {e}")
    finally:
        manager.disconnect(chat_id, user_id)
        
        # Mark user as offline
        await set_user_offline(user_id)
        
        # Notify about offline status
        await manager.broadcast_to_chat(
            chat_id,
            {
                "type": "user_offline",
                "user_id": user_id,
                "username": user.username
            }
        )
        print(f"DEBUG: User {user_id} disconnected from chat {chat_id}")


# ============= NOTIFICATIONS =============

@app.websocket("/ws/notifications")
async def notifications_endpoint(
    websocket: WebSocket,
    token: str,
    db: AsyncSession = Depends(get_db)
):
    """WebSocket endpoint for real-time notifications (streaming without DB delays)"""
    from jose import JWTError, jwt

    # Validate token
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        user_id: int = int(payload.get("sub"))
        if user_id is None:
            await websocket.close(code=status.HTTP_401_UNAUTHORIZED, reason="Invalid token")
            return
    except (JWTError, Exception) as e:
        await websocket.close(code=status.HTTP_401_UNAUTHORIZED, reason="Invalid token")
        return

    # Get user
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalars().first()
    if not user:
        await websocket.close(code=status.HTTP_401_UNAUTHORIZED, reason="User not found")
        return

    try:
        await manager.connect_user(user_id, websocket)
        print(f"DEBUG: User {user_id} connected to notifications")

        # Keep connection alive and handle incoming messages (e.g., acknowledgments)
        while True:
            try:
                data = await websocket.receive_text()
                ack_data = json.loads(data)
                # Handle acknowledgments for notifications (optional)
                if ack_data.get("type") == "ack":
                    print(f"DEBUG: Notification ack from user {user_id}")
            except Exception as e:
                print(f"Notification WebSocket error: {e}")
                break

    except Exception as e:
        print(f"Notifications endpoint error: {e}")
    finally:
        manager.disconnect_user(user_id)
        print(f"DEBUG: User {user_id} disconnected from notifications")


# ============= HEALTH CHECK =============

@app.get("/health")
async def health():
    """Health check endpoint"""
    return {
        "status": "ok",
        "timestamp": datetime.utcnow().isoformat(),
        "version": "1.0.0"
    }


@app.get("/api/health")
async def api_health(db: AsyncSession = Depends(get_db)):
    """API health check with dependency info"""
    db_status = "unknown"
    redis_status = "unknown"
    
    try:
        from sqlalchemy import text
        await db.execute(text("SELECT 1"))
        db_status = "ok"
    except Exception as e:
        db_status = f"error: {str(e)}"
    
    try:
        from app.redis_client import redis_client
        if redis_client:
            await redis_client.ping()
            redis_status = "ok"
        else:
            redis_status = "not_configured"
    except Exception as e:
        redis_status = f"error: {str(e)}"
    
    return {
        "status": "ok",
        "database": db_status,
        "redis": redis_status,
        "timestamp": datetime.utcnow().isoformat()
    }
