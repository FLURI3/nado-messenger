"""
Migration script to add group chat support for PostgreSQL
"""
import asyncio
from sqlalchemy import text
from app.database import get_db


async def upgrade_database():
    """Add group chat columns to existing database"""
    async for db in get_db():
        try:
            # Add new columns one by one for PostgreSQL
            await db.execute(text("ALTER TABLE chats ADD COLUMN IF NOT EXISTS name VARCHAR(255)"))
            await db.execute(text("ALTER TABLE chats ADD COLUMN IF NOT EXISTS description TEXT"))
            await db.execute(text("ALTER TABLE chats ADD COLUMN IF NOT EXISTS is_group BOOLEAN DEFAULT FALSE"))
            await db.execute(text("ALTER TABLE chats ADD COLUMN IF NOT EXISTS creator_id INTEGER"))
            await db.execute(text("ALTER TABLE chats ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP"))
            
            # Create chat_members table for group chats
            await db.execute(text("""
                CREATE TABLE IF NOT EXISTS chat_members (
                    chat_id INTEGER REFERENCES chats(id) ON DELETE CASCADE,
                    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                    joined_at TIMESTAMP DEFAULT NOW(),
                    role VARCHAR DEFAULT 'member',
                    PRIMARY KEY (chat_id, user_id)
                )
            """))
            
            await db.commit()
            print("Database migration completed successfully!")
            
        except Exception as e:
            print(f"Migration error: {e}")
            await db.rollback()
            raise


if __name__ == "__main__":
    asyncio.run(upgrade_database())
