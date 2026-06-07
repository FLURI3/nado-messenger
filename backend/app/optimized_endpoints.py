from fastapi import Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import or_, and_, desc, func
from sqlalchemy.orm import selectinload, contains_eager
from typing import List, Optional
import asyncio
from datetime import datetime, timedelta

from app.database import get_db
from app.models import User, Chat, Message, ChatMember
from app.schemas import ChatResponse, ChatDetailResponse, MessageResponse, UserResponse
from app.auth import get_current_user
from app.cache import cache_result, CacheKeys, CacheTTL, UserCache, ChatCache, RateLimitCache, SearchCache, cache_manager

class OptimizedChatService:
    @staticmethod
    @cache_result(
        key_prefix="chat_list:",
        ttl=CacheTTL.SHORT,
        key_generator=lambda user_id, page, limit: f"{user_id}:{page}:{limit}"
    )
    async def get_user_chats_optimized(
        user_id: int,
        page: int = 1,
        limit: int = 20,
        db: AsyncSession = None
    ) -> List[dict]:
        """Get user chats with optimized query and caching"""
        
        # Optimized query with proper joins
        query = (
            select(Chat)
            .join(ChatMember, Chat.id == ChatMember.chat_id)
            .options(
                selectinload(Chat.members).selectinload(ChatMember.user),
                selectinload(Chat.messages)
            )
            .where(ChatMember.user_id == user_id)
            .order_by(desc(Chat.updated_at))
            .limit(limit)
            .offset((page - 1) * limit)
        )
        
        result = await db.execute(query)
        chats = result.scalars().unique().all()
        
        # Transform to response format
        chat_list = []
        for chat in chats:
            # Get unread count
            unread_query = (
                select(func.count(Message.id))
                .join(ChatMember, Message.chat_id == ChatMember.chat_id)
                .where(
                    and_(
                        ChatMember.chat_id == chat.id,
                        ChatMember.user_id == user_id,
                        Message.created_at > ChatMember.last_read_at,
                        Message.sender_id != user_id
                    )
                )
            )
            unread_result = await db.execute(unread_query)
            unread_count = unread_result.scalar() or 0
            
            # Get last message
            last_message_query = (
                select(Message)
                .where(Message.chat_id == chat.id)
                .order_by(desc(Message.created_at))
                .limit(1)
            )
            last_message_result = await db.execute(last_message_query)
            last_message = last_message_result.scalar_one_or_none()
            
            chat_data = {
                "id": chat.id,
                "name": chat.name,
                "description": chat.description,
                "is_group": chat.is_group,
                "created_at": chat.created_at.isoformat(),
                "updated_at": chat.updated_at.isoformat(),
                "unread_count": unread_count,
                "last_message": last_message.content if last_message else None,
                "last_message_time": last_message.created_at.isoformat() if last_message else None,
                "member_count": len(chat.members),
                "is_online": any(member.user.is_online for member in chat.members if member.user_id != user_id)
            }
            
            chat_list.append(chat_data)
        
        return chat_list
    
    @staticmethod
    @cache_result(
        key_prefix="chat_detail:",
        ttl=CacheTTL.MEDIUM,
        key_generator=lambda chat_id, user_id: f"{chat_id}:{user_id}"
    )
    async def get_chat_detail_optimized(
        chat_id: int,
        user_id: int,
        db: AsyncSession = None
    ) -> Optional[dict]:
        """Get chat details with optimized query and caching"""
        
        # Optimized query with all necessary data
        query = (
            select(Chat)
            .join(ChatMember, Chat.id == ChatMember.chat_id)
            .options(
                selectinload(Chat.members).selectinload(ChatMember.user),
                selectinload(Chat.messages).options(
                    selectinload(Message.sender)
                )
            )
            .where(and_(Chat.id == chat_id, ChatMember.user_id == user_id))
        )
        
        result = await db.execute(query)
        chat = result.scalar_one_or_none()
        
        if not chat:
            return None
        
        # Get messages with pagination
        messages_query = (
            select(Message)
            .where(Message.chat_id == chat_id)
            .order_by(desc(Message.created_at))
            .limit(50)  # Last 50 messages
        )
        messages_result = await db.execute(messages_query)
        messages = messages_result.scalars().all()
        
        # Transform to response format
        chat_data = {
            "id": chat.id,
            "name": chat.name,
            "description": chat.description,
            "is_group": chat.is_group,
            "created_at": chat.created_at.isoformat(),
            "updated_at": chat.updated_at.isoformat(),
            "members": [
                {
                    "user_id": member.user.id,
                    "username": member.user.username,
                    "email": member.user.email,
                    "is_online": member.user.is_online,
                    "joined_at": member.joined_at.isoformat(),
                    "role": member.role
                }
                for member in chat.members
            ],
            "messages": [
                {
                    "id": msg.id,
                    "content": msg.content,
                    "sender_id": msg.sender_id,
                    "sender_username": msg.sender.username,
                    "created_at": msg.created_at.isoformat(),
                    "updated_at": msg.updated_at.isoformat(),
                    "is_edited": msg.is_edited
                }
                for msg in reversed(messages)  # Show in chronological order
            ]
        }
        
        return chat_data
    
    @staticmethod
    async def search_users_optimized(
        query: str,
        user_id: int,
        limit: int = 10,
        db: AsyncSession = None
    ) -> List[dict]:
        """Search users with caching and optimization"""
        
        # Check cache first
        cached_results = await SearchCache.get_search_results(query, user_id)
        if cached_results:
            return cached_results
        
        # Optimized search query
        search_query = (
            select(User)
            .where(
                and_(
                    or_(
                        User.username.ilike(f"%{query}%"),
                        User.email.ilike(f"%{query}%")
                    ),
                    User.id != user_id
                )
            )
            .limit(limit)
        )
        
        result = await db.execute(search_query)
        users = result.scalars().all()
        
        # Transform to response format
        user_list = [
            {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "is_online": user.is_online,
                "created_at": user.created_at.isoformat()
            }
            for user in users
        ]
        
        # Cache results
        await SearchCache.set_search_results(query, user_id, user_list)
        
        return user_list
    
    @staticmethod
    async def get_messages_optimized(
        chat_id: int,
        user_id: int,
        page: int = 1,
        limit: int = 50,
        before: Optional[datetime] = None,
        db: AsyncSession = None
    ) -> List[dict]:
        """Get messages with pagination and optimization"""
        
        # Check if user is member of chat
        member_query = (
            select(ChatMember)
            .where(and_(
                ChatMember.chat_id == chat_id,
                ChatMember.user_id == user_id
            ))
        )
        member_result = await db.execute(member_query)
        if not member_result.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Not a member of this chat")
        
        # Build query with optional time filter
        messages_query = (
            select(Message)
            .options(selectinload(Message.sender))
            .where(Message.chat_id == chat_id)
        )
        
        if before:
            messages_query = messages_query.where(Message.created_at < before)
        
        messages_query = (
            messages_query
            .order_by(desc(Message.created_at))
            .limit(limit)
            .offset((page - 1) * limit)
        )
        
        result = await db.execute(messages_query)
        messages = result.scalars().all()
        
        # Transform to response format
        message_list = [
            {
                "id": msg.id,
                "content": msg.content,
                "sender_id": msg.sender_id,
                "sender_username": msg.sender.username,
                "created_at": msg.created_at.isoformat(),
                "updated_at": msg.updated_at.isoformat(),
                "is_edited": msg.is_edited
            }
            for msg in reversed(messages)
        ]
        
        return message_list
    
    @staticmethod
    async def send_message_optimized(
        chat_id: int,
        user_id: int,
        content: str,
        db: AsyncSession = None
    ) -> dict:
        """Send message with cache invalidation"""
        
        # Check if user is member of chat
        member_query = (
            select(ChatMember)
            .where(and_(
                ChatMember.chat_id == chat_id,
                ChatMember.user_id == user_id
            ))
        )
        member_result = await db.execute(member_query)
        if not member_result.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Not a member of this chat")
        
        # Create message
        message = Message(
            chat_id=chat_id,
            sender_id=user_id,
            content=content
        )
        
        db.add(message)
        
        # Update chat timestamp
        chat_query = select(Chat).where(Chat.id == chat_id)
        chat_result = await db.execute(chat_query)
        chat = chat_result.scalar_one()
        chat.updated_at = datetime.utcnow()
        
        await db.commit()
        
        # Invalidate related caches
        await ChatCache.invalidate_chat_cache(chat_id)
        
        # Invalidate user's chat list cache
        await cache_manager.delete(f"{CacheKeys.CHAT_LIST}{user_id}:*")
        
        # Return message data
        return {
            "id": message.id,
            "content": message.content,
            "sender_id": message.sender_id,
            "chat_id": message.chat_id,
            "created_at": message.created_at.isoformat(),
            "updated_at": message.updated_at.isoformat(),
            "is_edited": False
        }

# Batch operations for better performance
class BatchOperations:
    @staticmethod
    async def mark_messages_read_batch(
        chat_id: int,
        user_id: int,
        message_ids: List[int],
        db: AsyncSession = None
    ) -> bool:
        """Mark multiple messages as read in one operation"""
        
        # Update last_read_at for chat member
        member_query = (
            select(ChatMember)
            .where(and_(
                ChatMember.chat_id == chat_id,
                ChatMember.user_id == user_id
            ))
        )
        member_result = await db.execute(member_query)
        member = member_result.scalar_one_or_none()
        
        if member:
            member.last_read_at = datetime.utcnow()
            await db.commit()
            
            # Invalidate caches
            await ChatCache.invalidate_chat_cache(chat_id)
            return True
        
        return False
    
    @staticmethod
    async def get_multiple_chat_details(
        chat_ids: List[int],
        user_id: int,
        db: AsyncSession = None
    ) -> List[dict]:
        """Get multiple chat details in one query"""
        
        # Optimized query for multiple chats
        query = (
            select(Chat)
            .join(ChatMember, Chat.id == ChatMember.chat_id)
            .options(
                selectinload(Chat.members).selectinload(ChatMember.user)
            )
            .where(and_(
                Chat.id.in_(chat_ids),
                ChatMember.user_id == user_id
            ))
        )
        
        result = await db.execute(query)
        chats = result.scalars().unique().all()
        
        # Transform to response format
        chat_details = []
        for chat in chats:
            chat_data = {
                "id": chat.id,
                "name": chat.name,
                "description": chat.description,
                "is_group": chat.is_group,
                "member_count": len(chat.members),
                "updated_at": chat.updated_at.isoformat()
            }
            chat_details.append(chat_data)
        
        return chat_details

# Performance monitoring
class PerformanceMonitor:
    @staticmethod
    async def log_slow_query(query_name: str, duration: float):
        """Log slow queries for monitoring"""
        if duration > 1.0:  # Log queries taking more than 1 second
            print(f"[Performance] Slow query detected: {query_name} took {duration:.2f}s")
    
    @staticmethod
    async def get_cache_hit_rate() -> dict:
        """Get cache performance metrics"""
        # This would be implemented with Redis monitoring
        return {
            "hit_rate": 0.85,  # Example value
            "total_requests": 1000,
            "cache_hits": 850
        }
