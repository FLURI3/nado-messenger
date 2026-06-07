from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime, Boolean, ForeignKey, Index, text, Table
from sqlalchemy.orm import relationship
from app.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(100), unique=True, index=True, nullable=False)
    email = Column(String(255), nullable=True)
    hashed_password = Column(String(255), nullable=False)
    token_version = Column(Integer, default=1)  # For refresh token rotation
    deleted_at = Column(DateTime, nullable=True)  # For soft delete
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Unique index for email, but only for non-NULL values
    __table_args__ = (
        Index('ix_users_email_unique', 'email', unique=True, postgresql_where=text('email IS NOT NULL')),
    )

    # Relations
    messages_sent = relationship("Message", back_populates="sender", foreign_keys="Message.sender_id")
    chats = relationship("Chat", back_populates="user1", foreign_keys="Chat.user1_id")
    chats2 = relationship("Chat", back_populates="user2", foreign_keys="Chat.user2_id")
    revoked_tokens = relationship("RevokedToken", back_populates="user", cascade="all, delete-orphan")


class RevokedToken(Base):
    __tablename__ = "revoked_tokens"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    token_jti = Column(String(255), unique=True, nullable=False, index=True)
    revoked_at = Column(DateTime, default=datetime.utcnow, index=True)
    expires_at = Column(DateTime, nullable=False, index=True)  # Auto-cleanup old revoked tokens
    
    user = relationship("User", back_populates="revoked_tokens")


class Chat(Base):
    __tablename__ = "chats"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=True)  # For group chats
    description = Column(String, nullable=True)  # For group chats
    is_group = Column(Boolean, default=False, nullable=True)
    creator_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    user1_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    user2_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    deleted_at = Column(DateTime, nullable=True)  # For soft delete
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relations
    user1 = relationship("User", back_populates="chats", foreign_keys=[user1_id])
    user2 = relationship("User", back_populates="chats2", foreign_keys=[user2_id])
    messages = relationship("Message", back_populates="chat", cascade="all, delete-orphan")

    __table_args__ = (Index("ix_chat_users", "user1_id", "user2_id"),)


class Message(Base):
    __tablename__ = "messages"

    id = Column(Integer, primary_key=True, index=True)
    chat_id = Column(Integer, ForeignKey("chats.id"), nullable=False, index=True)
    sender_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    content = Column(String(4096), nullable=False)  # Max 4KB payload
    is_read = Column(Boolean, default=False)
    deleted_at = Column(DateTime, nullable=True)  # For soft delete
    created_at = Column(DateTime, default=datetime.utcnow, index=True)

    # Relations
    chat = relationship("Chat", back_populates="messages")
    sender = relationship("User", back_populates="messages_sent", foreign_keys=[sender_id])
    
    __table_args__ = (
        Index("ix_messages_chat_created", "chat_id", "created_at"),
    )
