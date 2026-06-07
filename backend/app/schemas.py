from datetime import datetime
from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List


class UserBase(BaseModel):
    username: str = Field(..., min_length=3, max_length=100)
    email: Optional[str] = None


class UserCreate(UserBase):
    password: str = Field(..., min_length=6)


class UserResponse(UserBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True


class ChatUser(BaseModel):
    id: int
    username: str

    class Config:
        from_attributes = True


class MessageBase(BaseModel):
    content: str = Field(..., min_length=1, max_length=5000)


class MessageCreate(MessageBase):
    pass


class MessageResponse(MessageBase):
    id: int
    chat_id: int
    sender_id: int
    is_read: bool
    created_at: datetime
    sender: ChatUser

    class Config:
        from_attributes = True


class ChatBase(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    is_group: bool = False


class ChatCreate(ChatBase):
    member_ids: Optional[List[int]] = []  # For group chats


class ChatResponse(ChatBase):
    id: int
    created_at: datetime
    user1: Optional[ChatUser] = None
    user2: Optional[ChatUser] = None
    last_message: Optional[MessageResponse] = None
    unread_count: Optional[int] = 0
    other_user_online: Optional[bool] = False

    class Config:
        from_attributes = True


class ChatDetailResponse(ChatResponse):
    messages: List[MessageResponse] = []

    class Config:
        from_attributes = True


class GroupChatResponse(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    is_group: bool = True
    creator_id: int
    created_at: datetime
    member_count: int
    last_message: Optional[MessageResponse] = None

    class Config:
        from_attributes = True


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=3)
    password: str = Field(..., min_length=6)


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse


class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(..., min_length=10)


class LogoutRequest(BaseModel):
    access_token: Optional[str] = None
    refresh_token: Optional[str] = None


class OnlineStatusUpdate(BaseModel):
    user_id: int
    is_online: bool
