from datetime import datetime, timedelta, timezone
from typing import Optional
import uuid

from jose import JWTError, jwt
from passlib.context import CryptContext
from fastapi import Depends, HTTPException, status, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from app.models import User, RevokedToken
from app.config import settings
from app.database import get_db

# Use Argon2 for password hashing (better than bcrypt)
pwd_context = CryptContext(
    schemes=["argon2"],
    deprecated="auto"
)

# Token lifetimes
ACCESS_TOKEN_EXPIRE_MINUTES = 15
REFRESH_TOKEN_EXPIRE_DAYS = 7


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify plain password against hashed password"""
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    """Hash password using Argon2"""
    return pwd_context.hash(password)


async def create_access_token(
    user_id: int, 
    token_version: int,
    expires_delta: Optional[timedelta] = None
) -> str:
    """Create JWT access token"""
    to_encode = {
        "sub": str(user_id),
        "type": "access",
        "token_version": token_version,
        "jti": str(uuid.uuid4())  # Unique token ID for revocation
    }
    
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    return encoded_jwt


async def create_refresh_token(
    user_id: int,
    token_version: int,
    expires_delta: Optional[timedelta] = None
) -> str:
    """Create JWT refresh token"""
    to_encode = {
        "sub": str(user_id),
        "type": "refresh",
        "token_version": token_version,
        "jti": str(uuid.uuid4())
    }
    
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
    
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    return encoded_jwt


async def create_tokens(user_id: int, token_version: int) -> dict:
    """Create both access and refresh tokens"""
    access_token = await create_access_token(user_id, token_version)
    refresh_token = await create_refresh_token(user_id, token_version)
    
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "expires_in": ACCESS_TOKEN_EXPIRE_MINUTES * 60
    }


async def verify_token(
    token: str,
    db: AsyncSession,
    token_type: str = "access"
) -> dict:
    """Verify and decode token"""
    credential_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid authentication credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        
        # Check token type
        if payload.get("type") != token_type:
            raise credential_exception
        
        user_id_str = payload.get("sub")
        token_version = payload.get("token_version")
        token_jti = payload.get("jti")
        
        if user_id_str is None or token_version is None or token_jti is None:
            raise credential_exception
        
        user_id = int(user_id_str)
        
    except (ValueError, JWTError):
        raise credential_exception
    
    # Check if token is revoked
    result = await db.execute(
        select(RevokedToken).where(RevokedToken.token_jti == token_jti)
    )
    if result.scalars().first() is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has been revoked"
        )
    
    # Get user and verify token version matches
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalars().first()
    
    if user is None:
        raise credential_exception
    
    if user.token_version != token_version:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token version mismatch - please re-login"
        )
    
    return {"user_id": user_id, "token_jti": token_jti, "user": user}


async def get_current_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> User:
    """Extract and verify current user from request"""
    # Try to get token from Authorization header
    auth_header = request.headers.get("Authorization")
    token = None
    
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header[7:]
    # Fallback: try HttpOnly cookie
    elif "access_token" in request.cookies:
        token = request.cookies.get("access_token")
    
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No authentication credentials provided"
        )
    
    payload = await verify_token(token, db, token_type="access")
    return payload["user"]


async def revoke_token(
    token: str,
    db: AsyncSession,
    user_id: int
) -> None:
    """Revoke a token by JTI"""
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        token_jti = payload.get("jti")
        expires_at = datetime.fromtimestamp(payload.get("exp"), tz=timezone.utc)
        
        revoked_token = RevokedToken(
            user_id=user_id,
            token_jti=token_jti,
            expires_at=expires_at
        )
        db.add(revoked_token)
        await db.commit()
    except JWTError:
        pass  # Token already invalid, no need to revoke


async def rotate_refresh_token(
    user_id: int,
    old_refresh_token: str,
    db: AsyncSession
) -> dict:
    """Verify refresh token and issue new access + refresh token pair"""
    # Verify old refresh token
    payload = await verify_token(old_refresh_token, db, token_type="refresh")
    
    # Get user and increment token version for rotation
    user = payload["user"]
    user.token_version += 1
    
    # Revoke old refresh token
    await revoke_token(old_refresh_token, db, user_id)
    
    db.add(user)
    await db.commit()
    
    # Create new token pair
    new_tokens = await create_tokens(user_id, user.token_version)
    return new_tokens


def set_auth_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    """Set authentication tokens as HttpOnly cookies"""
    response.set_cookie(
        key="access_token",
        value=access_token,
        max_age=ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        httponly=True,
        secure=True,  # Only over HTTPS in production
        samesite="strict"
    )
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        max_age=REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60,
        httponly=True,
        secure=True,
        samesite="strict"
    )


def clear_auth_cookies(response: Response) -> None:
    """Clear authentication cookies"""
    response.delete_cookie(key="access_token", httponly=True, secure=True)
    response.delete_cookie(key="refresh_token", httponly=True, secure=True)
