import json
import pickle
from typing import Any, Optional, Union, Callable
from functools import wraps
import hashlib
import redis.asyncio as redis
from datetime import timedelta
from app.config import settings

class CacheManager:
    def __init__(self):
        self.redis: Optional[redis.Redis] = None
        self.default_ttl = 3600  # 1 hour
        self.key_prefix = "nox:"
    
    async def init(self):
        """Initialize Redis connection"""
        try:
            self.redis = redis.from_url(
                settings.REDIS_URL,
                encoding="utf-8",
                decode_responses=False
            )
            # Test connection
            await self.redis.ping()
            print("[Cache] Redis connection established")
        except Exception as e:
            print(f"[Cache] Redis connection failed: {e}")
            self.redis = None
    
    async def close(self):
        """Close Redis connection"""
        if self.redis:
            await self.redis.close()
    
    def _make_key(self, key: str) -> str:
        """Create cache key with prefix"""
        return f"{self.key_prefix}{key}"
    
    async def get(self, key: str) -> Optional[Any]:
        """Get value from cache"""
        if not self.redis:
            return None
        
        try:
            cache_key = self._make_key(key)
            data = await self.redis.get(cache_key)
            if data:
                return pickle.loads(data)
            return None
        except Exception as e:
            print(f"[Cache] Error getting key {key}: {e}")
            return None
    
    async def set(
        self, 
        key: str, 
        value: Any, 
        ttl: Optional[int] = None
    ) -> bool:
        """Set value in cache"""
        if not self.redis:
            return False
        
        try:
            cache_key = self._make_key(key)
            data = pickle.dumps(value)
            expire_time = ttl or self.default_ttl
            await self.redis.setex(cache_key, expire_time, data)
            return True
        except Exception as e:
            print(f"[Cache] Error setting key {key}: {e}")
            return False
    
    async def delete(self, key: str) -> bool:
        """Delete key from cache"""
        if not self.redis:
            return False
        
        try:
            cache_key = self._make_key(key)
            await self.redis.delete(cache_key)
            return True
        except Exception as e:
            print(f"[Cache] Error deleting key {key}: {e}")
            return False
    
    async def delete_pattern(self, pattern: str) -> int:
        """Delete keys matching pattern"""
        if not self.redis:
            return 0
        
        try:
            cache_pattern = self._make_key(pattern)
            keys = await self.redis.keys(cache_pattern)
            if keys:
                return await self.redis.delete(*keys)
            return 0
        except Exception as e:
            print(f"[Cache] Error deleting pattern {pattern}: {e}")
            return 0
    
    async def exists(self, key: str) -> bool:
        """Check if key exists"""
        if not self.redis:
            return False
        
        try:
            cache_key = self._make_key(key)
            return await self.redis.exists(cache_key) > 0
        except Exception as e:
            print(f"[Cache] Error checking key {key}: {e}")
            return False
    
    async def increment(self, key: str, amount: int = 1) -> Optional[int]:
        """Increment numeric value"""
        if not self.redis:
            return None
        
        try:
            cache_key = self._make_key(key)
            return await self.redis.incrby(cache_key, amount)
        except Exception as e:
            print(f"[Cache] Error incrementing key {key}: {e}")
            return None
    
    async def expire(self, key: str, ttl: int) -> bool:
        """Set expiration for existing key"""
        if not self.redis:
            return False
        
        try:
            cache_key = self._make_key(key)
            return await self.redis.expire(cache_key, ttl)
        except Exception as e:
            print(f"[Cache] Error setting expiration for key {key}: {e}")
            return False

# Global cache manager instance
cache_manager = CacheManager()

# Decorator for caching function results
def cache_result(
    key_prefix: str,
    ttl: int = 3600,
    key_generator: Optional[Callable] = None
):
    """Decorator to cache function results"""
    def decorator(func):
        @wraps(func)
        async def wrapper(*args, **kwargs):
            # Generate cache key
            if key_generator:
                cache_key = key_prefix + key_generator(*args, **kwargs)
            else:
                # Default key generation based on function args
                key_data = f"{func.__name__}:{str(args)}:{str(sorted(kwargs.items()))}"
                cache_key = f"{key_prefix}{hashlib.md5(key_data.encode()).hexdigest()}"
            
            # Try to get from cache
            cached_result = await cache_manager.get(cache_key)
            if cached_result is not None:
                return cached_result
            
            # Execute function and cache result
            result = await func(*args, **kwargs)
            await cache_manager.set(cache_key, result, ttl)
            return result
        
        return wrapper
    return decorator

# Specific cache keys
class CacheKeys:
    USER_PROFILE = "user:profile:"
    CHAT_LIST = "chat:list:"
    CHAT_DETAIL = "chat:detail:"
    MESSAGES = "messages:"
    ONLINE_USERS = "online:users"
    USER_STATS = "user:stats:"
    RATE_LIMIT = "rate_limit:"
    SEARCH_RESULTS = "search:"

# Cache TTL values (in seconds)
class CacheTTL:
    SHORT = 300      # 5 minutes
    MEDIUM = 1800    # 30 minutes
    LONG = 3600      # 1 hour
    VERY_LONG = 86400 # 24 hours

# User-specific cache utilities
class UserCache:
    @staticmethod
    async def get_user_profile(user_id: int) -> Optional[dict]:
        """Get user profile from cache"""
        return await cache_manager.get(f"{CacheKeys.USER_PROFILE}{user_id}")
    
    @staticmethod
    async def set_user_profile(user_id: int, profile: dict) -> bool:
        """Set user profile in cache"""
        return await cache_manager.set(
            f"{CacheKeys.USER_PROFILE}{user_id}", 
            profile, 
            CacheTTL.MEDIUM
        )
    
    @staticmethod
    async def invalidate_user_cache(user_id: int) -> bool:
        """Invalidate all user-related cache"""
        pattern = f"{CacheKeys.USER_PROFILE}{user_id}*"
        return await cache_manager.delete_pattern(pattern) > 0

# Chat-specific cache utilities
class ChatCache:
    @staticmethod
    async def get_chat_list(user_id: int, page: int = 1) -> Optional[list]:
        """Get chat list from cache"""
        return await cache_manager.get(f"{CacheKeys.CHAT_LIST}{user_id}:{page}")
    
    @staticmethod
    async def set_chat_list(user_id: int, page: int, chats: list) -> bool:
        """Set chat list in cache"""
        return await cache_manager.set(
            f"{CacheKeys.CHAT_LIST}{user_id}:{page}", 
            chats, 
            CacheTTL.SHORT
        )
    
    @staticmethod
    async def get_chat_detail(chat_id: int) -> Optional[dict]:
        """Get chat detail from cache"""
        return await cache_manager.get(f"{CacheKeys.CHAT_DETAIL}{chat_id}")
    
    @staticmethod
    async def set_chat_detail(chat_id: int, detail: dict) -> bool:
        """Set chat detail in cache"""
        return await cache_manager.set(
            f"{CacheKeys.CHAT_DETAIL}{chat_id}", 
            detail, 
            CacheTTL.MEDIUM
        )
    
    @staticmethod
    async def invalidate_chat_cache(chat_id: int) -> bool:
        """Invalidate chat-related cache"""
        patterns = [
            f"{CacheKeys.CHAT_DETAIL}{chat_id}*",
            f"{CacheKeys.MESSAGES}{chat_id}*"
        ]
        deleted = 0
        for pattern in patterns:
            deleted += await cache_manager.delete_pattern(pattern)
        return deleted > 0

# Rate limiting cache utilities
class RateLimitCache:
    @staticmethod
    async def check_rate_limit(
        identifier: str, 
        limit: int, 
        window: int
    ) -> tuple[bool, int]:
        """Check if rate limit is exceeded"""
        key = f"{CacheKeys.RATE_LIMIT}{identifier}"
        
        # Get current count
        current = await cache_manager.get(key) or 0
        
        if current >= limit:
            return False, current
        
        # Increment counter
        new_count = await cache_manager.increment(key) or 1
        
        # Set expiration if first request in window
        if new_count == 1:
            await cache_manager.expire(key, window)
        
        return True, new_count
    
    @staticmethod
    async def reset_rate_limit(identifier: str) -> bool:
        """Reset rate limit counter"""
        return await cache_manager.delete(f"{CacheKeys.RATE_LIMIT}{identifier}")

# Search cache utilities
class SearchCache:
    @staticmethod
    async def get_search_results(query: str, user_id: int) -> Optional[list]:
        """Get search results from cache"""
        key = f"{CacheKeys.SEARCH_RESULTS}{user_id}:{hashlib.md5(query.encode()).hexdigest()}"
        return await cache_manager.get(key)
    
    @staticmethod
    async def set_search_results(
        query: str, 
        user_id: int, 
        results: list
    ) -> bool:
        """Set search results in cache"""
        key = f"{CacheKeys.SEARCH_RESULTS}{user_id}:{hashlib.md5(query.encode()).hexdigest()}"
        return await cache_manager.set(key, results, CacheTTL.SHORT)

# Initialize cache on startup
async def init_cache():
    """Initialize cache system"""
    await cache_manager.init()

# Close cache on shutdown
async def close_cache():
    """Close cache system"""
    await cache_manager.close()
