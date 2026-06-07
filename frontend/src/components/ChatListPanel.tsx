import React, { useState, useEffect, useRef, useCallback } from 'react';
import { apiClient, Chat, User } from '../services/api';
import { useSettings } from '../services/settings';
import { WebSocketClient, createWebSocketUrl } from '../services/websocket';
import styles from './ChatListPanel.module.css';

interface ChatListPanelProps {
  currentUser: User;
  selectedChat: Chat | null;
  onSelectChat: (chat: Chat) => void;
  onProfileClick: () => void;
  refresh: number;
  searchFocus?: number; // Trigger search focus
}

export const ChatListPanel: React.FC<ChatListPanelProps> = ({
  currentUser,
  selectedChat,
  onSelectChat,
  onProfileClick,
  refresh,
  searchFocus = 0,
}) => {
  const [chats, setChats] = useState<Chat[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const settings = useSettings();
  const [filter, setFilter] = useState<'all' | 'direct' | 'unread'>('all');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [pinnedChats, setPinnedChats] = useState<number[]>([]);
  const [mutedChats, setMutedChats] = useState<number[]>([]);
  const [typingUsers, setTypingUsers] = useState<{[chatId: number]: string[]}>({});
  const wsRef = useRef<WebSocketClient | null>(null);
  
  // Debouncing and caching
  const loadChatsTimeoutRef = useRef<number | null>(null);
  const lastLoadTimeRef = useRef<number>(0);
  const chatsCacheRef = useRef<Chat[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Debounced load chats function
  const debouncedLoadChats = useCallback(() => {
    if (loadChatsTimeoutRef.current) {
      clearTimeout(loadChatsTimeoutRef.current);
    }
    
    loadChatsTimeoutRef.current = window.setTimeout(() => {
      loadChats();
    }, 300); // 300ms debounce
  }, []);

  const loadChats = useCallback(async (force = false) => {
    const now = Date.now();
    
    // Skip if we loaded recently (unless forced)
    if (!force && now - lastLoadTimeRef.current < 1000) {
      console.log('[ChatListPanel] Skipping load - too recent');
      return;
    }
    
    // Use cache if available and recent
    if (!force && chatsCacheRef.current.length > 0 && now - lastLoadTimeRef.current < 5000) {
      console.log('[ChatListPanel] Using cached chats');
      setChats(chatsCacheRef.current);
      setLoading(false);
      return;
    }

    try {
      console.log('[ChatListPanel] Loading chats...');
      setIsRefreshing(true);
      const fetchedChats = await apiClient.getChats();
      
      // Update cache
      chatsCacheRef.current = fetchedChats;
      lastLoadTimeRef.current = now;
      
      setChats(fetchedChats);
      console.log(`[ChatListPanel] Loaded ${fetchedChats.length} chats`);
    } catch (error) {
      console.error('[ChatListPanel] Failed to load chats:', error);
      // Use cached chats if available
      if (chatsCacheRef.current.length > 0) {
        setChats(chatsCacheRef.current);
      }
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  // Focus search input when keyboard shortcut is triggered
  useEffect(() => {
    if (searchFocus > 0 && searchInputRef.current) {
      searchInputRef.current.focus();
      searchInputRef.current.select();
      console.log('[ChatListPanel] Search input focused');
    }
  }, [searchFocus]);

  useEffect(() => {
    // Initial load
    loadChats(true);
    
    // Load pinned and muted chats
    const pinned = JSON.parse(localStorage.getItem('pinnedChats') || '[]');
    const muted = JSON.parse(localStorage.getItem('mutedChats') || '[]');
    setPinnedChats(pinned);
    setMutedChats(muted);
    
    // Connect to notifications WebSocket
    connectNotificationsWebSocket();
    
    return () => {
      // Clear timeout
      if (loadChatsTimeoutRef.current) {
        window.clearTimeout(loadChatsTimeoutRef.current);
      }
      
      if (wsRef.current) {
        wsRef.current.disconnect();
      }
    };
  }, [refresh]);

  const connectNotificationsWebSocket = () => {
    const token = localStorage.getItem('auth_token');
    if (!token) return;

    const wsUrl = createWebSocketUrl(window.location.origin);
    wsRef.current = new WebSocketClient(wsUrl, token);

    wsRef.current.onMessage((data) => {
      console.log('[ChatListPanel] WebSocket message received:', data);
      
      if (data.type === 'typing') {
        setTypingUsers(prev => {
          const newTyping = { ...prev };
          if (data.is_typing) {
            if (!newTyping[data.chat_id]) {
              newTyping[data.chat_id] = [];
            }
            if (!newTyping[data.chat_id].includes(data.username)) {
              newTyping[data.chat_id].push(data.username);
            }
          } else {
            if (newTyping[data.chat_id]) {
              newTyping[data.chat_id] = newTyping[data.chat_id].filter(u => u !== data.username);
            }
          }
          return newTyping;
        });
      } else if (data.type === 'new_message') {
        // Update specific chat with new message
        setChats(prev => {
          const updatedChats = prev.map(chat => {
            if (chat.id === data.chat_id) {
              return {
                ...chat,
                last_message: data.message.content,
                last_message_time: data.message.created_at,
                unread_count: data.message.sender_id !== currentUser.id ? 
                  (chat.unread_count || 0) + 1 : chat.unread_count,
                updated_at: data.message.created_at
              };
            }
            return chat;
          });
          
          // Move chat to top if it's not already
          const chatIndex = updatedChats.findIndex(c => c.id === data.chat_id);
          if (chatIndex > 0) {
            const [movedChat] = updatedChats.splice(chatIndex, 1);
            updatedChats.unshift(movedChat);
          }
          
          return updatedChats;
        });
        
        console.log('[ChatListPanel] New message received for chat', data.chat_id);
      } else if (data.type === 'message_read') {
        // Update unread count when messages are read
        setChats(prev => prev.map(chat => {
          if (chat.id === data.chat_id) {
            return {
              ...chat,
              unread_count: 0 // Reset unread count when messages are read
            };
          }
          return chat;
        }));
        
        console.log('[ChatListPanel] Messages read for chat', data.chat_id);
      } else if (data.type === 'message_updated') {
        // Handle message updates (edits, deletes)
        setChats(prev => prev.map(chat => {
          if (chat.id === data.chat_id && data.message) {
            return {
              ...chat,
              last_message: data.message.content,
              last_message_time: data.message.updated_at || data.message.created_at
            };
          }
          return chat;
        }));
      }
    });

    // Connect to notifications endpoint
    wsRef.current.connect(0); // Use chat_id 0 for global notifications
  };

  const searchUsers = async () => {
    if (!searchQuery.trim() || !settings.allowAddingToChats) {
      setSearchResults([]);
      return;
    }
    try {
      setSearchLoading(true);
      const users = await apiClient.searchUsers(searchQuery);
      setSearchResults(users);
    } catch (err) {
      console.error('Search failed:', err);
    } finally {
      setSearchLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(searchUsers, 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const handleStartChat = async (userId: number) => {
    if (!settings.allowAddingToChats) return;
    try {
      const chat = await apiClient.createOrGetChat(userId);
      if (!chats.find(c => c.id === chat.id)) {
        setChats(prev => [chat, ...prev]);
        // Update cache
        chatsCacheRef.current = [chat, ...chatsCacheRef.current];
      }
      onSelectChat(chat);
      setSearchQuery('');
      setSearchResults([]);
    } catch (err) {
      console.error('Failed to create chat:', err);
    }
  };

  const handlePinChat = (chatId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const newPinnedChats = pinnedChats.includes(chatId) 
      ? pinnedChats.filter(id => id !== chatId)
      : [...pinnedChats, chatId];
    
    setPinnedChats(newPinnedChats);
    localStorage.setItem('pinnedChats', JSON.stringify(newPinnedChats));
  };

  const handleMuteChat = (chatId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const newMutedChats = mutedChats.includes(chatId)
      ? mutedChats.filter(id => id !== chatId)
      : [...mutedChats, chatId];
    
    setMutedChats(newMutedChats);
    localStorage.setItem('mutedChats', JSON.stringify(newMutedChats));
  };

  const getOtherUser = (chat: Chat) => 
    chat.user1.id === currentUser.id ? chat.user2 : chat.user1;

  const formatLastMessage = (chat: Chat) => {
    if (!chat.last_message) return 'No messages';
    const prefix = chat.last_message.sender_id === currentUser.id ? 'You: ' : '';
    const content = chat.last_message.content;
    return prefix + (content.length > 40 ? content.substring(0, 40) + '...' : content);
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 60) return `${diffMins}m`;
    if (diffHours < 24) return `${diffHours}h`;
    if (diffDays < 7) return `${diffDays}d`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const filteredChats = chats.filter(chat => {
    if (filter === 'unread') return (chat.unread_count || 0) > 0;
    return true;
  });

  return (
    <div className={styles.panel}>
      {/* Header */}
      <div className={styles.header}>
        <h2 className={styles.headerTitle}>Chats</h2>
      </div>

      {/* Search Box */}
      {settings.allowAddingToChats && (
        <div className={styles.searchContainer}>
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search chats..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={styles.searchInput}
          />
          <span className={styles.searchIcon}>🔍</span>
        </div>
      )}

      {/* Filters */}
      <div className={styles.filterBar}>
        <button
          className={`${styles.filterButton} ${filter === 'all' ? styles.active : ''}`}
          onClick={() => setFilter('all')}
        >
          All
        </button>
        <button
          className={`${styles.filterButton} ${filter === 'direct' ? styles.active : ''}`}
          onClick={() => setFilter('direct')}
        >
          Direct
        </button>
        <button
          className={`${styles.filterButton} ${filter === 'unread' ? styles.active : ''}`}
          onClick={() => setFilter('unread')}
        >
          Unread
        </button>
      </div>

      {/* Search Results */}
      {settings.allowAddingToChats && searchResults.length > 0 && (
        <div className={styles.searchResultsContainer}>
          {searchResults.map(user => (
            <button
              key={user.id}
              className={styles.chatItem}
              onClick={() => handleStartChat(user.id)}
            >
              <div className={styles.avatarPlaceholder}>
                {user.username.charAt(0).toUpperCase()}
              </div>
              <div className={styles.chatInfo}>
                <div className={styles.chatName}>{user.username}</div>
                <div className={styles.chatPreview}>Tap to start chat</div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Chat List */}
      <div className={styles.chatListContainer}>
        {loading ? (
          <div className={styles.emptyState}>
            <div className={styles.spinner}>⟳</div>
            <p>Loading chats...</p>
          </div>
        ) : filteredChats.length === 0 ? (
          <div className={styles.emptyState}>
            <div style={{ fontSize: '32px' }}>🔍</div>
            <p>{filter === 'unread' ? 'No unread chats' : 'No chats yet'}</p>
          </div>
        ) : (
          filteredChats.map(chat => {
            const other = getOtherUser(chat);
            const isSelected = selectedChat?.id === chat.id;
            const unreadCount = chat.unread_count || 0;

            return (
              <button
                key={chat.id}
                className={`${styles.chatItem} ${isSelected ? styles.active : ''}`}
                onClick={() => onSelectChat(chat)}
              >
                <div className={styles.avatarWrapper}>
                  <div className={styles.avatarPlaceholder}>
                    {other.username.charAt(0).toUpperCase()}
                  </div>
                  {settings.showOnlineStatus && chat.other_user_online && <div className={styles.onlineIndicator} />}
                </div>

                <div className={styles.chatInfo}>
                  <div className={styles.chatNameRow}>
                    <span className={styles.chatName}>{other.username}</span>
                    {chat.last_message && (
                      <span className={styles.chatTime}>
                        {formatTime(chat.last_message.created_at)}
                      </span>
                    )}
                  </div>
                  <div className={styles.chatPreviewRow}>
                    <span className={styles.chatPreview}>
                      {typingUsers[chat.id] && typingUsers[chat.id].length > 0 
                        ? `${typingUsers[chat.id].join(', ')} печатает...`
                        : formatLastMessage(chat)
                      }
                    </span>
                    {unreadCount > 0 && (
                      <span className={styles.unreadBadge}>{unreadCount}</span>
                    )}
                  </div>
                </div>

                <div className={styles.hoverActions}>
                  <button
                    className={styles.actionButton}
                    title={pinnedChats.includes(chat.id) ? "Unpin chat" : "Pin chat"}
                    onClick={(e) => handlePinChat(chat.id, e)}
                  >
                    📌
                  </button>
                  <button
                    className={styles.actionButton}
                    title={mutedChats.includes(chat.id) ? "Unmute chat" : "Mute chat"}
                    onClick={(e) => handleMuteChat(chat.id, e)}
                  >
                    {mutedChats.includes(chat.id) ? '🔔' : '🔕'}
                  </button>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
