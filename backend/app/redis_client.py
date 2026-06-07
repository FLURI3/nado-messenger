import redis.asyncio as redis
from app.config import settings

redis_client = None


async def init_redis():
    global redis_client
    try:
        redis_client = await redis.from_url(settings.REDIS_URL, decode_responses=True)
        await redis_client.ping()
        print("DEBUG: Redis connected successfully")
        return redis_client
    except Exception as e:
        print(f"WARNING: Redis connection failed: {e}. Running without Redis.")
        redis_client = None
        return None


async def close_redis():
    global redis_client
    if redis_client:
        await redis_client.close()


async def set_user_online(user_id: int):
    """Set user as online with TTL of 5 minutes"""
    if not redis_client:
        return
    await redis_client.setex(f"online:{user_id}", 300, "1")


async def set_user_offline(user_id: int):
    """Set user as offline"""
    if not redis_client:
        return
    await redis_client.delete(f"online:{user_id}")


async def is_user_online(user_id: int) -> bool:
    """Check if user is online"""
    if not redis_client:
        return False
    result = await redis_client.get(f"online:{user_id}")
    return result is not None


async def get_online_users() -> set:
    """Get all online user IDs"""
    keys = await redis_client.keys("online:*")
    return {int(key.split(":")[1]) for key in keys}
