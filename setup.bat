@echo off
REM setup.bat - Initial setup script for Windows

setlocal enabledelayedexpansion

echo.
echo 📦 Messenger MVP - Setup Script
echo.

REM Check if Docker is installed
docker --version >nul 2>&1
if errorlevel 1 (
    echo ❌ Docker not found. Please install Docker for Windows.
    pause
    exit /b 1
)

docker-compose --version >nul 2>&1
if errorlevel 1 (
    echo ❌ Docker Compose not found. Please install Docker Compose.
    pause
    exit /b 1
)

echo ✅ Docker is installed
echo.

REM Create .env file if not exists
if not exist "backend\.env" (
    echo 📝 Creating backend\.env
    copy backend\.env.example backend\.env
    echo ✅ Created backend\.env
) else (
    echo ✅ backend\.env already exists
)

echo.
echo 🐳 Building Docker images...
docker-compose build

echo.
echo 🚀 Starting services...
docker-compose up -d

echo.
echo ⏳ Waiting for services to be healthy...
timeout /t 10 /nobreak

echo.
echo ✅ All services are running!
echo.
echo 🌐 Access the application:
echo    Frontend: http://localhost
echo    API: http://localhost/api
echo    Backend (direct): http://localhost:8000
echo.
echo 📝 Create accounts and test:
echo    1. Open http://localhost in your browser
echo    2. Click 'Sign Up' to create an account
echo    3. Create another account
echo    4. Start chatting!
echo.
echo 📊 Check service status:
echo    docker-compose ps
echo.
echo 📋 View logs:
echo    docker-compose logs -f backend
echo    docker-compose logs -f frontend
echo.
echo 🛑 Stop services:
echo    docker-compose down
echo.
pause
