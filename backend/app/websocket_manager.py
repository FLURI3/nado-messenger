from fastapi import WebSocket
from typing import Dict, Set
import json


class ConnectionManager:
    """Manage WebSocket connections and broadcast messages"""

    def __init__(self):
        # chat_id -> {user_id: websocket}
        self.active_connections: Dict[int, Dict[int, WebSocket]] = {}
        # user_id -> websocket (for user-level notifications)
        self.user_connections: Dict[int, WebSocket] = {}

    async def connect(self, chat_id: int, user_id: int, websocket: WebSocket):
        await websocket.accept()
        if chat_id not in self.active_connections:
            self.active_connections[chat_id] = {}
        self.active_connections[chat_id][user_id] = websocket

    def disconnect(self, chat_id: int, user_id: int):
        if chat_id in self.active_connections:
            self.active_connections[chat_id].pop(user_id, None)
            if not self.active_connections[chat_id]:
                del self.active_connections[chat_id]

    async def connect_user(self, user_id: int, websocket: WebSocket):
        """Connect user for receiving notifications"""
        await websocket.accept()
        self.user_connections[user_id] = websocket

    def disconnect_user(self, user_id: int):
        """Disconnect user from notifications"""
        self.user_connections.pop(user_id, None)

    async def send_notification(self, user_id: int, notification: dict):
        """Send notification to specific user (non-blocking, streaming)"""
        if user_id in self.user_connections:
            try:
                await self.user_connections[user_id].send_json(notification)
            except Exception:
                self.disconnect_user(user_id)

    async def send_personal_message(self, chat_id: int, user_id: int, message: dict):
        """Send message to specific user in a chat"""
        if chat_id in self.active_connections and user_id in self.active_connections[chat_id]:
            try:
                await self.active_connections[chat_id][user_id].send_json(message)
            except Exception:
                self.disconnect(chat_id, user_id)

    async def send_personal_notification(self, user_id: int, notification: dict):
        """Send notification to specific user (for global notifications)"""
        # Try user connections first (notifications endpoint)
        if user_id in self.user_connections:
            try:
                await self.user_connections[user_id].send_json(notification)
                return
            except Exception:
                self.disconnect_user(user_id)
        
        # Fallback to chat connections
        for chat_id, connections in self.active_connections.items():
            if user_id in connections:
                try:
                    await connections[user_id].send_json(notification)
                    return
                except Exception:
                    self.disconnect(chat_id, user_id)

    async def broadcast_to_chat(self, chat_id: int, message: dict, exclude_user: int = None):
        """Broadcast message to all users in a chat, optionally excluding one user"""
        if chat_id in self.active_connections:
            disconnected = []
            for user_id, websocket in self.active_connections[chat_id].items():
                # Skip the excluded user if specified
                if exclude_user is not None and user_id == exclude_user:
                    continue
                    
                try:
                    await websocket.send_json(message)
                except Exception:
                    disconnected.append(user_id)
            
            # Clean up disconnected users
            for user_id in disconnected:
                self.disconnect(chat_id, user_id)


manager = ConnectionManager()
