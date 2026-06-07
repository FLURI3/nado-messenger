import json
import asyncio
import zlib
from typing import Dict, List, Set, Optional, Any
from datetime import datetime, timedelta
from collections import defaultdict, deque
import logging
from fastapi import WebSocket, WebSocketDisconnect
from app.config import settings

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class MessageBatch:
    """Batch of messages to be sent together"""
    def __init__(self, max_size: int = 10, max_wait: float = 0.1):
        self.max_size = max_size
        self.max_wait = max_wait
        self.messages: List[dict] = []
        self.created_at = datetime.utcnow()
        self.lock = asyncio.Lock()
    
    async def add_message(self, message: dict) -> bool:
        """Add message to batch"""
        async with self.lock:
            self.messages.append(message)
            return len(self.messages) >= self.max_size
    
    async def get_messages(self) -> List[dict]:
        """Get all messages and clear batch"""
        async with self.lock:
            messages = self.messages.copy()
            self.messages.clear()
            return messages
    
    def is_expired(self) -> bool:
        """Check if batch has expired"""
        return (datetime.utcnow() - self.created_at).total_seconds() > self.max_wait

class OptimizedWebSocketManager:
    """Optimized WebSocket manager with batching and compression"""
    
    def __init__(self):
        # Connection management
        self.active_connections: Dict[int, WebSocket] = {}
        self.user_rooms: Dict[int, Set[int]] = defaultdict(set)  # user_id -> chat_ids
        self.room_subscribers: Dict[int, Set[int]] = defaultdict(set)  # chat_id -> user_ids
        
        # Message batching
        self.message_batches: Dict[int, MessageBatch] = {}
        self.batch_task: Optional[asyncio.Task] = None
        self.batch_size = 10
        self.batch_wait_time = 0.1  # 100ms
        
        # Compression
        self.compression_enabled = True
        self.compression_threshold = 1024  # Compress messages larger than 1KB
        
        # Performance metrics
        self.connection_stats: Dict[int, dict] = defaultdict(lambda: {
            'messages_sent': 0,
            'messages_received': 0,
            'bytes_sent': 0,
            'bytes_received': 0,
            'connected_at': datetime.utcnow(),
            'last_activity': datetime.utcnow()
        })
        
        # Rate limiting
        self.message_rate_limits: Dict[int, deque] = defaultdict(lambda: deque(maxlen=100))
        self.rate_limit_window = 60  # 1 minute
        self.max_messages_per_minute = 100
    
    async def connect(self, websocket: WebSocket, user_id: int):
        """Connect a user to WebSocket"""
        await websocket.accept()
        
        # Disconnect existing connection if any
        if user_id in self.active_connections:
            await self.disconnect(user_id)
        
        self.active_connections[user_id] = websocket
        self.connection_stats[user_id]['connected_at'] = datetime.utcnow()
        
        # Initialize message batch for this user
        self.message_batches[user_id] = MessageBatch(self.batch_size, self.batch_wait_time)
        
        logger.info(f"[WebSocket] User {user_id} connected")
        
        # Send initial connection confirmation
        await self.send_personal_message(user_id, {
            "type": "connection_established",
            "user_id": user_id,
            "timestamp": datetime.utcnow().isoformat()
        })
    
    async def disconnect(self, user_id: int):
        """Disconnect a user"""
        if user_id in self.active_connections:
            try:
                await self.active_connections[user_id].close()
            except:
                pass
            
            del self.active_connections[user_id]
            
            # Clean up room subscriptions
            if user_id in self.user_rooms:
                for chat_id in self.user_rooms[user_id]:
                    self.room_subscribers[chat_id].discard(user_id)
                del self.user_rooms[user_id]
            
            # Clean up message batch
            if user_id in self.message_batches:
                del self.message_batches[user_id]
            
            logger.info(f"[WebSocket] User {user_id} disconnected")
    
    async def subscribe_to_chat(self, user_id: int, chat_id: int):
        """Subscribe user to chat room"""
        self.user_rooms[user_id].add(chat_id)
        self.room_subscribers[chat_id].add(user_id)
        
        logger.info(f"[WebSocket] User {user_id} subscribed to chat {chat_id}")
    
    async def unsubscribe_from_chat(self, user_id: int, chat_id: int):
        """Unsubscribe user from chat room"""
        self.user_rooms[user_id].discard(chat_id)
        self.room_subscribers[chat_id].discard(user_id)
        
        logger.info(f"[WebSocket] User {user_id} unsubscribed from chat {chat_id}")
    
    async def send_personal_message(self, user_id: int, message: dict):
        """Send message to specific user with batching"""
        if user_id not in self.active_connections:
            return
        
        # Check rate limit
        if not await self.check_rate_limit(user_id):
            logger.warning(f"[WebSocket] Rate limit exceeded for user {user_id}")
            return
        
        # Add to batch
        batch = self.message_batches.get(user_id)
        if batch:
            should_send = await batch.add_message(message)
            if should_send:
                await self.flush_batch(user_id)
    
    async def broadcast_to_chat(self, chat_id: int, message: dict):
        """Broadcast message to all users in chat room"""
        if chat_id not in self.room_subscribers:
            return
        
        # Send to all subscribed users
        for user_id in self.room_subscribers[chat_id]:
            await self.send_personal_message(user_id, message)
    
    async def broadcast_to_all(self, message: dict):
        """Broadcast message to all connected users"""
        for user_id in self.active_connections:
            await self.send_personal_message(user_id, message)
    
    async def flush_batch(self, user_id: int):
        """Flush message batch for user"""
        batch = self.message_batches.get(user_id)
        if not batch:
            return
        
        messages = await batch.get_messages()
        if not messages:
            return
        
        # Combine messages into single payload
        combined_message = {
            "type": "batch",
            "messages": messages,
            "timestamp": datetime.utcnow().isoformat()
        }
        
        await self._send_raw_message(user_id, combined_message)
    
    async def _send_raw_message(self, user_id: int, message: dict):
        """Send raw message to user with compression"""
        websocket = self.active_connections.get(user_id)
        if not websocket:
            return
        
        try:
            # Serialize message
            message_str = json.dumps(message, default=str)
            
            # Apply compression if enabled and message is large enough
            if (self.compression_enabled and 
                len(message_str.encode()) > self.compression_threshold):
                message_str = await self._compress_message(message_str)
                message_obj = {"type": "compressed", "data": message_str}
            else:
                message_obj = message
            
            # Send message
            await websocket.send_text(json.dumps(message_obj, default=str))
            
            # Update stats
            self.connection_stats[user_id]['messages_sent'] += 1
            self.connection_stats[user_id]['bytes_sent'] += len(message_str.encode())
            self.connection_stats[user_id]['last_activity'] = datetime.utcnow()
            
        except Exception as e:
            logger.error(f"[WebSocket] Error sending message to user {user_id}: {e}")
            # Remove broken connection
            await self.disconnect(user_id)
    
    async def _compress_message(self, message: str) -> str:
        """Compress message using zlib"""
        compressed = zlib.compress(message.encode())
        return compressed.hex()
    
    async def _decompress_message(self, compressed_hex: str) -> str:
        """Decompress message from hex"""
        compressed = bytes.fromhex(compressed_hex)
        return zlib.decompress(compressed).decode()
    
    async def check_rate_limit(self, user_id: int) -> bool:
        """Check if user is within rate limits"""
        now = datetime.utcnow()
        rate_limit_queue = self.message_rate_limits[user_id]
        
        # Remove old entries
        while (rate_limit_queue and 
               (now - rate_limit_queue[0]).total_seconds() > self.rate_limit_window):
            rate_limit_queue.popleft()
        
        # Check if under limit
        if len(rate_limit_queue) < self.max_messages_per_minute:
            rate_limit_queue.append(now)
            return True
        
        return False
    
    async def start_batch_processor(self):
        """Start background task for processing message batches"""
        if self.batch_task:
            return
        
        self.batch_task = asyncio.create_task(self._process_batches())
    
    async def stop_batch_processor(self):
        """Stop background batch processor"""
        if self.batch_task:
            self.batch_task.cancel()
            try:
                await self.batch_task
            except asyncio.CancelledError:
                pass
            self.batch_task = None
    
    async def _process_batches(self):
        """Background task to process expired batches"""
        while True:
            try:
                await asyncio.sleep(0.05)  # Check every 50ms
                
                # Check for expired batches
                for user_id, batch in list(self.message_batches.items()):
                    if batch.is_expired():
                        await self.flush_batch(user_id)
                
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"[WebSocket] Error in batch processor: {e}")
    
    async def handle_message(self, user_id: int, message: dict):
        """Handle incoming message from user"""
        # Update stats
        self.connection_stats[user_id]['messages_received'] += 1
        self.connection_stats[user_id]['last_activity'] = datetime.utcnow()
        
        message_type = message.get('type')
        
        if message_type == 'subscribe':
            chat_id = message.get('chat_id')
            if chat_id:
                await self.subscribe_to_chat(user_id, chat_id)
        
        elif message_type == 'unsubscribe':
            chat_id = message.get('chat_id')
            if chat_id:
                await self.unsubscribe_from_chat(user_id, chat_id)
        
        elif message_type == 'typing':
            chat_id = message.get('chat_id')
            is_typing = message.get('is_typing', False)
            
            # Broadcast typing indicator to chat room
            await self.broadcast_to_chat(chat_id, {
                "type": "typing",
                "user_id": user_id,
                "chat_id": chat_id,
                "is_typing": is_typing,
                "timestamp": datetime.utcnow().isoformat()
            })
        
        elif message_type == 'ping':
            # Send pong response
            await self.send_personal_message(user_id, {
                "type": "pong",
                "timestamp": datetime.utcnow().isoformat()
            })
        
        else:
            logger.warning(f"[WebSocket] Unknown message type: {message_type}")
    
    def get_connection_stats(self, user_id: int) -> Optional[dict]:
        """Get connection statistics for user"""
        if user_id not in self.connection_stats:
            return None
        
        stats = self.connection_stats[user_id].copy()
        stats['connected_duration'] = (
            datetime.utcnow() - stats['connected_at']
        ).total_seconds()
        
        return stats
    
    def get_all_stats(self) -> dict:
        """Get overall WebSocket statistics"""
        total_connections = len(self.active_connections)
        total_messages_sent = sum(
            stats['messages_sent'] for stats in self.connection_stats.values()
        )
        total_messages_received = sum(
            stats['messages_received'] for stats in self.connection_stats.values()
        )
        
        return {
            'active_connections': total_connections,
            'total_messages_sent': total_messages_sent,
            'total_messages_received': total_messages_received,
            'active_rooms': len(self.room_subscribers),
            'batch_processor_running': self.batch_task is not None,
            'compression_enabled': self.compression_enabled
        }

# Global optimized WebSocket manager instance
optimized_manager = OptimizedWebSocketManager()

# Initialize batch processor on startup
async def init_optimized_websocket():
    """Initialize optimized WebSocket manager"""
    await optimized_manager.start_batch_processor()
    logger.info("[WebSocket] Optimized WebSocket manager initialized")

# Cleanup on shutdown
async def cleanup_optimized_websocket():
    """Cleanup optimized WebSocket manager"""
    await optimized_manager.stop_batch_processor()
    
    # Disconnect all users
    for user_id in list(optimized_manager.active_connections.keys()):
        await optimized_manager.disconnect(user_id)
    
    logger.info("[WebSocket] Optimized WebSocket manager cleaned up")
