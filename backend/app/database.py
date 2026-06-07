from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.orm import declarative_base
from app.config import settings
import logging

logger = logging.getLogger(__name__)

# Log the database URL (without password)
db_url_display = settings.DATABASE_URL.split('@')[-1] if '@' in settings.DATABASE_URL else settings.DATABASE_URL
print(f"DEBUG: DATABASE_URL = {db_url_display}")

engine = create_async_engine(
    settings.DATABASE_URL,
    echo=False,
    future=True,
    pool_pre_ping=True,
)

AsyncSessionLocal = async_sessionmaker(
    engine, class_=AsyncSession, expire_on_commit=False
)

Base = declarative_base()


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session


async def init_db():
    import asyncio
    from sqlalchemy import text
    
    # Wait a bit for PostgreSQL to be fully ready
    await asyncio.sleep(3)
    
    try:
        print(f"DEBUG: Initializing database")
        print(f"DEBUG: Full DATABASE_URL = {settings.DATABASE_URL}")
        
        # Parse URL to verify it's correct
        from urllib.parse import urlparse
        parsed = urlparse(settings.DATABASE_URL.replace('postgresql+asyncpg://', 'postgresql://'))
        print(f"DEBUG: Parsed URL - host: {parsed.hostname}, port: {parsed.port}, database: {parsed.path.lstrip('/')}, user: {parsed.username}")
        
        # Test connection first - skip if it fails, tables will be created anyway
        try:
            async with engine.connect() as conn:
                result = await conn.execute(text("SELECT current_database()"))
                db_name = result.scalar()
                print(f"DEBUG: Database connection test successful, connected to: {db_name}")
        except Exception as conn_err:
            print(f"WARNING: Connection test failed: {conn_err}, but continuing with table creation...")
        
        # Create tables
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        print("DEBUG: Database tables created successfully")
    except Exception as e:
        print(f"ERROR: Failed to initialize database: {type(e).__name__}: {e}")
        print(f"DEBUG: DATABASE_URL = {settings.DATABASE_URL}")
        import traceback
        traceback.print_exc()
        raise
