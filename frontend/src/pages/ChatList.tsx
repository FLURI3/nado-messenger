import React, { useState, useEffect } from 'react';
import { apiClient, Chat, User } from '../services/api';

interface ChatListPageProps {
  currentUser: User;
  onSelectChat: (chat: Chat) => void;
  onLogout: () => void;
  refreshTrigger?: number;
}

export const ChatListPage: React.FC<ChatListPageProps> = ({
  currentUser,
  onSelectChat,
  onLogout,
  refreshTrigger,
}) => {
  const [chats, setChats] = useState<Chat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    loadChats();
    const interval = setInterval(() => {
      loadChats();
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (refreshTrigger) {
      loadChats();
    }
  }, [refreshTrigger]);

  useEffect(() => {
    if (searchQuery.trim()) {
      searchUsers();
    } else {
      setSearchResults([]);
    }
  }, [searchQuery]);

  const loadChats = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getChats();
      if (Array.isArray(data)) {
        setChats(data);
        setError('');
        setRetryCount(0);
      } else {
        setChats([]);
        setError('Некорректный формат ответа от сервера');
      }
    } catch (err: any) {
      console.error('Failed to load chats:', err);
      setChats([]);
      const errorMessage = err.response?.data?.detail || err.message || 'Не удалось загрузить чаты';
      if (err.response?.status === 401) {
        setError('Сессия истекла. Пожалуйста, войдите снова.');
        onLogout();
      } else {
        setError(errorMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const searchUsers = async () => {
    try {
      setSearchLoading(true);
      const users = await apiClient.searchUsers(searchQuery);
      setSearchResults(users);
    } catch (err) {
      console.error('Search failed:', err);
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleStartChat = async (userId: number) => {
    try {
      const chat = await apiClient.createOrGetChat(userId);
      setChats((prev) => {
        const exists = prev.some((c) => c.id === chat.id);
        return exists ? prev : [chat, ...prev];
      });
      setSearchQuery('');
      setSearchResults([]);
      onSelectChat(chat);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Ошибка при создании чата');
    }
  };

  const handleRetry = () => {
    setRetryCount(prev => prev + 1);
    loadChats();
  };

  const getOtherUser = (chat: Chat) => {
    return chat.user1.id === currentUser.id ? chat.user2 : chat.user1;
  };

  const formatLastMessage = (chat: Chat) => {
    if (!chat.last_message) return 'Нет сообщений';
    const isOwn = chat.last_message.sender_id === currentUser.id;
    const prefix = isOwn ? 'Вы: ' : '';
    const content = chat.last_message.content;
    const maxLength = 40;
    const truncated = content.length > maxLength 
      ? content.substring(0, maxLength) + '...' 
      : content;
    return prefix + truncated;
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    
    if (days === 0) {
      return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    } else if (days === 1) {
      return 'Вчера';
    } else if (days < 7) {
      return date.toLocaleDateString('ru-RU', { weekday: 'short' });
    } else {
      return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.sidebar}>
        <div style={styles.header}>
          <div style={styles.titleContainer}>
            <span style={styles.titleIcon}>💬</span>
            <h2 style={styles.title}>NADO</h2>
          </div>
          <button onClick={onLogout} style={styles.logoutButton} title="Выйти из аккаунта">
            ✕
          </button>
        </div>

        <div style={styles.userCard}>
          <div style={styles.avatar}>
            {currentUser.username.charAt(0).toUpperCase()}
          </div>
          <div style={styles.userDetails}>
            <div style={styles.userName}>{currentUser.username}</div>
            <small style={styles.userEmail}>@{currentUser.username}</small>
          </div>
        </div>

        <div style={styles.searchContainer}>
          <span style={styles.searchIcon}>🔍</span>
          <input
            type="text"
            placeholder="Поиск пользователя..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={styles.searchInput}
          />
        </div>

        {searchResults.length > 0 && (
          <div style={styles.searchResults}>
            {searchResults.map((user) => (
              <button
                key={user.id}
                onClick={() => handleStartChat(user.id)}
                style={styles.searchResultItem}
              >
                <div style={styles.searchResultAvatar}>
                  {user.username.charAt(0).toUpperCase()}
                </div>
                <div style={styles.searchResultInfo}>
                  <div style={styles.searchResultName}>{user.username}</div>
                  <small style={styles.searchResultEmail}>{user.email || 'Нет email'}</small>
                </div>
              </button>
            ))}
          </div>
        )}

        {error && (
          <div style={styles.errorContainer}>
            <span style={styles.errorIcon}>⚠️</span>
            <p style={styles.error}>{error}</p>
            <button onClick={handleRetry} style={styles.retryButton}>
              Повторить
            </button>
          </div>
        )}

        {loading ? (
          <div style={styles.loadingContainer}>
            <div style={styles.skeleton}></div>
            <div style={styles.skeleton}></div>
            <div style={styles.skeleton}></div>
          </div>
        ) : chats.length === 0 && !error ? (
          <p style={styles.empty}>
            <span style={styles.emptyIcon}>📭</span>
            Пока нет чатов. Найдите пользователя выше!
          </p>
        ) : (
          <div style={styles.chatList}>
            {chats.map((chat) => {
              const other = getOtherUser(chat);
              const hasUnread = (chat.unread_count || 0) > 0;
              return (
                <button
                  key={chat.id}
                  onClick={() => onSelectChat(chat)}
                  style={{
                    ...styles.chatItem,
                    backgroundColor: hasUnread ? 'rgba(102, 126, 234, 0.08)' : 'transparent',
                    borderLeft: hasUnread ? '3px solid var(--primary-color)' : '3px solid transparent',
                  }}
                >
                  <div style={styles.chatItemAvatar}>
                    {other.username.charAt(0).toUpperCase()}
                    {chat.other_user_online && <span style={styles.onlineIndicator}>●</span>}
                  </div>
                  <div style={styles.chatItemContent}>
                    <div style={styles.chatItemHeader}>
                      <div style={{
                        ...styles.chatItemName,
                        fontWeight: hasUnread ? '700' : '600' as const,
                        color: hasUnread ? 'var(--primary-color)' : 'var(--text-primary)',
                      }}>
                        {other.username}
                      </div>
                      <small style={styles.chatItemTime}>
                        {chat.last_message 
                          ? formatTime(chat.last_message.created_at)
                          : formatTime(chat.created_at)}
                      </small>
                    </div>
                    <div style={styles.chatItemFooter}>
                      <small style={{
                        ...styles.lastMessage,
                        fontWeight: hasUnread ? '600' : '400' as const,
                        color: hasUnread ? '#1f2937' : '#6b7280',
                      }}>
                        {formatLastMessage(chat)}
                      </small>
                      {hasUnread && (
                        <span style={styles.unreadBadge}>
                          {chat.unread_count}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

const styles = {
  container: {
    display: 'flex',
    height: '100vh',
    width: '100%',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    backgroundColor: 'var(--nox-bg-primary)',
  } as React.CSSProperties,
  sidebar: {
    width: '100%',
    maxWidth: '360px',
    minWidth: '280px',
    borderRight: '1px solid var(--nox-border-color)',
    display: 'flex',
    flexDirection: 'column' as const,
    backgroundColor: 'var(--nox-bg-secondary)',
    boxShadow: 'var(--nox-shadow-md)',
  } as React.CSSProperties,
  header: {
    padding: '16px 20px',
    borderBottom: '1px solid var(--nox-border-color)',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    background: 'linear-gradient(135deg, rgba(77, 163, 255, 0.05) 0%, rgba(122, 92, 255, 0.05) 100%)',
  } as React.CSSProperties,
  titleContainer: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  } as React.CSSProperties,
  titleIcon: {
    fontSize: '24px',
  },
  title: {
    margin: 0,
    fontSize: '22px',
    fontWeight: '800' as const,
    background: 'linear-gradient(135deg, var(--nox-accent-blue), var(--nox-accent-violet))',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
  },
  logoutButton: {
    padding: '8px 12px',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    color: '#ff6b7a',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '18px',
    fontWeight: '700' as const,
    transition: 'var(--nox-transition)',
  } as React.CSSProperties,
  userCard: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '12px 16px',
    margin: '12px',
    backgroundColor: 'linear-gradient(135deg, rgba(77, 163, 255, 0.1) 0%, rgba(122, 92, 255, 0.1) 100%)',
    borderRadius: '12px',
    borderLeft: '3px solid var(--nox-accent-blue)',
  } as React.CSSProperties,
  avatar: {
    width: '40px',
    height: '40px',
    borderRadius: '50%',
    background: 'linear-gradient(135deg, var(--nox-accent-blue), var(--nox-accent-violet))',
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: '700' as const,
    fontSize: '18px',
    flexShrink: 0,
  } as React.CSSProperties,
  userDetails: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '2px',
    minWidth: 0,
  } as React.CSSProperties,
  userName: {
    fontSize: '14px',
    fontWeight: '700' as const,
    color: 'var(--nox-text-primary)',
  },
  userEmail: {
    fontSize: '12px',
    color: 'var(--nox-text-tertiary)',
  },
  searchContainer: {
    position: 'relative' as const,
    padding: '12px 16px',
  } as React.CSSProperties,
  searchIcon: {
    position: 'absolute' as const,
    left: '28px',
    top: '50%',
    transform: 'translateY(-50%)',
    fontSize: '16px',
  },
  searchInput: {
    width: '100%',
    padding: '10px 16px 10px 40px',
    border: '1px solid var(--nox-border-color)',
    borderRadius: '10px',
    fontSize: '13px',
    fontWeight: '500' as const,
    outline: 'none',
    backgroundColor: 'var(--nox-element-bg)',
    color: 'var(--nox-text-primary)',
  } as React.CSSProperties,
  chatList: {
    flex: 1,
    overflowY: 'auto' as const,
  } as React.CSSProperties,
  chatItem: {
    width: '100%',
    padding: '12px 16px',
    border: 'none',
    borderBottom: '1px solid var(--nox-border-color)',
    backgroundColor: 'transparent',
    cursor: 'pointer',
    textAlign: 'left' as const,
    transition: 'var(--nox-transition)',
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  } as React.CSSProperties,
  chatItemAvatar: {
    width: '48px',
    height: '48px',
    borderRadius: '50%',
    background: 'linear-gradient(135deg, var(--nox-accent-blue), var(--nox-accent-violet))',
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: '700' as const,
    fontSize: '18px',
    flexShrink: 0,
    position: 'relative' as const,
    boxShadow: 'var(--nox-glow-violet)',
  } as React.CSSProperties,
  chatItemContent: {
    display: 'flex',
    flexDirection: 'column' as const,
    width: 'calc(100% - 60px)',
    gap: '4px',
    minWidth: 0,
  } as React.CSSProperties,
  chatItemHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    gap: '8px',
  } as React.CSSProperties,
  chatItemName: {
    fontSize: '14px',
    fontWeight: '600' as const,
    color: 'var(--nox-text-primary)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  },
  chatItemTime: {
    fontSize: '12px',
    color: 'var(--nox-text-tertiary)',
    flexShrink: 0,
  },
  chatItemFooter: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    gap: '8px',
  } as React.CSSProperties,
  lastMessage: {
    fontSize: '12px',
    color: 'var(--nox-text-tertiary)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
    flex: 1,
  },
  unreadBadge: {
    backgroundColor: 'var(--nox-accent-blue)',
    color: 'white',
    borderRadius: '10px',
    padding: '2px 8px',
    fontSize: '11px',
    fontWeight: '700' as const,
    minWidth: '20px',
    textAlign: 'center' as const,
    flexShrink: 0,
  },
  onlineIndicator: {
    position: 'absolute' as const,
    bottom: '-2px',
    right: '-2px',
    width: '16px',
    height: '16px',
    backgroundColor: '#10b981',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'white',
    fontSize: '8px',
    fontWeight: '700' as const,
    border: '2px solid white',
    boxShadow: '0 0 0 2px rgba(102, 126, 234, 0.2)',
  },
  errorContainer: {
    padding: '12px 16px',
    margin: '12px',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderRadius: '10px',
    borderLeft: '4px solid #ff4161',
  } as React.CSSProperties,
  errorIcon: {
    fontSize: '18px',
    marginRight: '8px',
  },
  error: {
    color: '#ff6b7a',
    fontSize: '12px',
    margin: '0 0 8px 0',
    fontWeight: '500' as const,
  } as React.CSSProperties,
  retryButton: {
    width: '100%',
    padding: '8px 12px',
    background: 'var(--nox-accent-blue)',
    color: 'white',
    border: 'none',
    borderRadius: '8px',
    fontSize: '12px',
    cursor: 'pointer',
    transition: 'var(--nox-transition)',
    fontWeight: '600' as const,
  } as React.CSSProperties,
  loadingContainer: {
    padding: '12px 16px',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '12px',
    flex: 1,
  } as React.CSSProperties,
  skeleton: {
    height: '60px',
    backgroundColor: 'var(--nox-element-bg)',
    borderRadius: '10px',
    animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
  } as React.CSSProperties,
  empty: {
    padding: '32px 16px',
    textAlign: 'center' as const,
    color: 'var(--nox-text-tertiary)',
    fontSize: '13px',
    fontWeight: '500' as const,
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    gap: '12px',
  } as React.CSSProperties,
  emptyIcon: {
    fontSize: '40px',
  },
  searchResults: {
    maxHeight: '300px',
    overflowY: 'auto' as const,
    borderBottom: '1px solid var(--nox-border-color)',
  } as React.CSSProperties,
  searchResultItem: {
    width: '100%',
    padding: '12px 16px',
    border: 'none',
    borderBottom: '1px solid var(--nox-border-color)',
    backgroundColor: 'transparent',
    cursor: 'pointer',
    textAlign: 'left' as const,
    transition: 'var(--nox-transition)',
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  } as React.CSSProperties,
  searchResultAvatar: {
    width: '40px',
    height: '40px',
    borderRadius: '50%',
    background: 'linear-gradient(135deg, var(--nox-accent-blue), var(--nox-accent-violet))',
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: '700' as const,
    fontSize: '16px',
    flexShrink: 0,
  } as React.CSSProperties,
  searchResultInfo: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '2px',
    minWidth: 0,
  } as React.CSSProperties,
  searchResultName: {
    fontSize: '13px',
    fontWeight: '600' as const,
    color: 'var(--nox-text-primary)',
  },
  searchResultEmail: {
    fontSize: '12px',
    color: 'var(--nox-text-tertiary)',
  },
};

// Add skeleton animation
const style = document.createElement('style');
style.textContent = `
  @keyframes pulse {
    0%, 100% {
      opacity: 0.5;
    }
    50% {
      opacity: 0.8;
    }
  }
`;
document.head.appendChild(style);
