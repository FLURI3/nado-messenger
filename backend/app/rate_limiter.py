"""Rate limiting using Redis with sliding window algorithm"""
from typing import Optional
import time
from datetime import timedelta
from redis.asyncio import Redis
from fastapi import HTTPException, status


class RateLimiter:
    def __init__(self, redis_client: Redis):
        self.redis = redis_client
    
    async def is_allowed(
        self,
        key: str,
        max_requests: int,
        window_seconds: int
    ) -> bool:
        """
        Sliding window rate limiter using Redis.
        
        Args:
            key: Unique identifier (e.g., user_id, ip_address)
            max_requests: Maximum requests allowed
            window_seconds: Time window in seconds
        """
        current_time = time.time()
        window_start = current_time - window_seconds
        
        # Remove old entries outside the window
        await self.redis.zremrangebyscore(f"rate_limit:{key}", 0, window_start)
        
        # Count requests in current window
        count = await self.redis.zcard(f"rate_limit:{key}")
        
        if count >= max_requests:
            return False
        
        # Add current request
        await self.redis.zadd(f"rate_limit:{key}", {str(current_time): current_time})
        
        # Set expiration to clean up old keys
        await self.redis.expire(f"rate_limit:{key}", window_seconds + 60)
        
        return True
    
    async def check_rate_limit(
        self,
        key: str,
        max_requests: int,
        window_seconds: int,
        detail: str = "Rate limit exceeded"
    ) -> None:
        """Raise HTTPException if rate limit exceeded"""
        if not await self.is_allowed(key, max_requests, window_seconds):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=detail,
                headers={"Retry-After": str(window_seconds)}
            )


# Rate limit configurations
RATE_LIMITS = {
    "login": {"max_requests": 5, "window_seconds": 300},  # 5 tries per 5 min
    "register": {"max_requests": 3, "window_seconds": 3600},  # 3 per hour
    "message": {"max_requests": 30, "window_seconds": 60},  # 30 msgs per min per chat
    "create_chat": {"max_requests": 10, "window_seconds": 3600},  # 10 chats per hour
}
