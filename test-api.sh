#!/bin/bash

# Script to test the messenger API locally

API_URL="http://localhost:8000/api"

echo "=== Messenger MVP Test Script ==="
echo ""

# Test health check
echo "1. Testing health check..."
curl -s $API_URL/../health | jq .
echo ""
echo ""

# Register first user
echo "2. Registering first user (alice)..."
RESPONSE=$(curl -s -X POST $API_URL/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "alice",
    "password": "password123",
    "email": "alice@example.com"
  }')

TOKEN1=$(echo $RESPONSE | jq -r '.access_token')
USER1=$(echo $RESPONSE | jq -r '.user.id')

echo "User 1 ID: $USER1"
echo "Token 1: ${TOKEN1:0:20}..."
echo ""
echo ""

# Register second user
echo "3. Registering second user (bob)..."
RESPONSE=$(curl -s -X POST $API_URL/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "bob",
    "password": "password123",
    "email": "bob@example.com"
  }')

TOKEN2=$(echo $RESPONSE | jq -r '.access_token')
USER2=$(echo $RESPONSE | jq -r '.user.id')

echo "User 2 ID: $USER2"
echo "Token 2: ${TOKEN2:0:20}..."
echo ""
echo ""

# Create chat between alice and bob
echo "4. Creating chat between alice and bob..."
RESPONSE=$(curl -s -X POST "$API_URL/chats/$USER2" \
  -H "Authorization: Bearer $TOKEN1")

CHAT_ID=$(echo $RESPONSE | jq -r '.id')

echo "Chat ID: $CHAT_ID"
echo ""
echo ""

# Get chats for alice
echo "5. Getting all chats for alice..."
curl -s -X GET $API_URL/chats \
  -H "Authorization: Bearer $TOKEN1" | jq .
echo ""
echo ""

echo "=== All tests completed ==="
echo ""
echo "Now you can test WebSocket:"
echo "  wscat -c 'ws://localhost:8000/ws/chat/$CHAT_ID?token=$TOKEN1'"
echo ""
echo "Send message:"
echo "  {\"type\":\"message\",\"content\":\"Hello Bob!\"}"
