#!/bin/bash
# setup.sh - Initial setup script

set -e

echo "📦 Messenger MVP - Setup Script"
echo ""

# Check if Docker is installed
if ! command -v docker &> /dev/null; then
    echo "❌ Docker not found. Please install Docker."
    exit 1
fi

if ! command -v docker-compose &> /dev/null; then
    echo "❌ Docker Compose not found. Please install Docker Compose."
    exit 1
fi

echo "✅ Docker is installed"
echo ""

# Create .env file if not exists
if [ ! -f backend/.env ]; then
    echo "📝 Creating backend/.env"
    cp backend/.env.example backend/.env
    echo "✅ Created backend/.env"
else
    echo "✅ backend/.env already exists"
fi

echo ""
echo "🐳 Building Docker images..."
docker-compose build

echo ""
echo "🚀 Starting services..."
docker-compose up -d

echo ""
echo "⏳ Waiting for services to be healthy..."
sleep 10

echo ""
echo "✅ All services are running!"
echo ""
echo "🌐 Access the application:"
echo "   Frontend: http://localhost"
echo "   API: http://localhost/api"
echo "   Backend (direct): http://localhost:8000"
echo ""
echo "📝 Create accounts and test:"
echo "   1. Open http://localhost in your browser"
echo "   2. Click 'Sign Up' to create an account"
echo "   3. Create another account"
echo "   4. Start chatting!"
echo ""
echo "📊 Check service status:"
echo "   docker-compose ps"
echo ""
echo "📋 View logs:"
echo "   docker-compose logs -f backend"
echo "   docker-compose logs -f frontend"
echo ""
echo "🛑 Stop services:"
echo "   docker-compose down"
echo ""
