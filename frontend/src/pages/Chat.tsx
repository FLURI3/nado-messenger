import React, { useState, useEffect, useRef } from 'react';
import { apiClient, Chat, Message, User } from '../services/api';
import { WebSocketClient, createWebSocketUrl } from '../services/websocket';
import { TypingIndicator } from '../components/TypingIndicator';

interface ChatPageProps {
  chat: Chat;
  currentUser: User;
  onBack: () => void;
}

interface DisplayMessage extends Message {
  isLoading?: boolean;
}

export const ChatPage: React.FC<ChatPageProps> = ({
  chat,
  currentUser,
  onBack,
}) => {
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [isPinned, setIsPinned] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const wsRef = useRef<WebSocketClient | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const otherUser = chat.user1.id === currentUser.id ? chat.user2 : chat.user1;

  useEffect(() => {
    loadMessages();
    connectWebSocket();
    
    // Load pinned and muted state
    const pinnedChats = JSON.parse(localStorage.getItem('pinnedChats') || '[]');
    const mutedChats = JSON.parse(localStorage.getItem('mutedChats') || '[]');
    setIsPinned(pinnedChats.includes(chat.id));
    setIsMuted(mutedChats.includes(chat.id));
    
    return () => {
      if (wsRef.current) {
        wsRef.current.disconnect();
      }
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, [chat.id]);

  const loadMessages = async () => {
    try {
      setLoading(true);
      setError(null);
      const chatDetail = await apiClient.getChat(chat.id);
      setMessages(chatDetail.messages);
    } catch (err: any) {
      console.error('Failed to load messages:', err);
      const errorMsg = err.response?.data?.detail || err.message || 'Ошибка загрузки сообщений';
      setError(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const connectWebSocket = async () => {
    const token = localStorage.getItem('auth_token');
    if (!token) {
      setError('Токен авторизации не найден');
      return;
    }

    // Use window origin to respect proxy/nginx routing
    const wsUrl = createWebSocketUrl(window.location.origin);

    wsRef.current = new WebSocketClient(wsUrl, token);

    // Register handlers
    wsRef.current.onError((error) => {
      console.error('WebSocket error:', error);
      setError(`Ошибка подключения: ${error.message}`);
    });

    wsRef.current.onConnectionStateChange((connected) => {
      setWsConnected(connected);
      if (connected) {
        setError(null);
        setReconnecting(false);
      } else {
        setReconnecting(true);
      }
    });

    wsRef.current.onMessage((data) => {
      if (data.type === 'message') {
        setMessages((prev) => [
          ...prev.filter((m) => !m.isLoading),
          data.data,
        ]);
      } else if (data.type === 'user_online' || data.type === 'user_offline') {
        // Online status updates could be handled here
      } else if (data.type === 'typing') {
        // Handle typing indicator
        setTypingUsers(prev => {
          const filtered = prev.filter(u => u !== data.username);
          return data.is_typing ? [...filtered, data.username] : filtered;
        });
      }
    });

    try {
      await wsRef.current.connect(chat.id);
      setWsConnected(true);
      setError(null);
    } catch (err: any) {
      console.error('Failed to connect WebSocket:', err);
      setWsConnected(false);
      setError(`Не удалось подключиться: ${err.message}`);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setInput(value);
    
    // Send typing indicator
    if (wsRef.current && wsRef.current.isConnected()) {
      wsRef.current.send({
        type: 'typing',
        is_typing: value.length > 0
      });
      
      // Clear existing timeout
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      
      // Send stopped typing after 1 second of inactivity
      if (value.length > 0) {
        typingTimeoutRef.current = setTimeout(() => {
          if (wsRef.current && wsRef.current.isConnected()) {
            wsRef.current.send({
              type: 'typing',
              is_typing: false
            });
          }
        }, 1000);
      }
    }
  };

  const handlePinChat = () => {
    const newPinnedState = !isPinned;
    setIsPinned(newPinnedState);
    
    // Save pinned chats to localStorage
    const pinnedChats = JSON.parse(localStorage.getItem('pinnedChats') || '[]');
    if (newPinnedState) {
      if (!pinnedChats.includes(chat.id)) {
        pinnedChats.push(chat.id);
      }
    } else {
      const index = pinnedChats.indexOf(chat.id);
      if (index > -1) {
        pinnedChats.splice(index, 1);
      }
    }
    localStorage.setItem('pinnedChats', JSON.stringify(pinnedChats));
  };

  const handleMuteChat = () => {
    const newMutedState = !isMuted;
    setIsMuted(newMutedState);
    
    // Save muted chats to localStorage
    const mutedChats = JSON.parse(localStorage.getItem('mutedChats') || '[]');
    if (newMutedState) {
      if (!mutedChats.includes(chat.id)) {
        mutedChats.push(chat.id);
      }
    } else {
      const index = mutedChats.indexOf(chat.id);
      if (index > -1) {
        mutedChats.splice(index, 1);
      }
    }
    localStorage.setItem('mutedChats', JSON.stringify(mutedChats));
  };

  const handleAttachment = () => {
    // Create file input element
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*,video/*,.pdf,.doc,.docx';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        // For now, just show file name
        alert(`Выбран файл: ${file.name}\n\nЗагрузка файлов будет добавлена в следующем обновлении!`);
      }
    };
    input.click();
  };

  const handleVoiceMessage = () => {
    alert('Голосовые сообщения будут добавлены в следующем обновлении!');
  };

  const handleCall = () => {
    alert('Звонки будут добавлены в следующем обновлении!');
  };

  const handleVideoCall = () => {
    alert('Видеозвонки будут добавлены в следующем обновлении!');
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !wsConnected) {
      if (!wsConnected) {
        setError('Подключение отсутствует. Попробуйте еще раз.');
      }
      return;
    }

    const content = input.trim();
    setInput('');

    // Add loading message
    const tempMessage: DisplayMessage = {
      id: -1,
      chat_id: chat.id,
      sender_id: currentUser.id,
      content,
      is_read: false,
      created_at: new Date().toISOString(),
      sender: currentUser,
      isLoading: true,
    };

    setMessages((prev) => [...prev, tempMessage]);

    // Send via WebSocket
    if (wsRef.current) {
      wsRef.current.send({
        type: 'message',
        content,
      });
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <button onClick={onBack} style={styles.backButton} title="Вернуться к чатам">
          ← Назад
        </button>
        <div style={styles.headerContent}>
          <div style={styles.avatarSmall}>
            {otherUser.username.charAt(0).toUpperCase()}
          </div>
          <div style={styles.headerTitle}>
            <h2 style={styles.title}>{otherUser.username}</h2>
            <small style={{
              ...styles.status,
              color: wsConnected ? '#10b981' : reconnecting ? '#f59e0b' : '#9ca3af',
            }}>
              <span style={{ 
                fontSize: '10px',
                marginRight: '6px',
                display: 'inline-block',
              }}>
                ●
              </span>
              {wsConnected ? 'В сети' : reconnecting ? 'Переподключается...' : 'Не в сети'}
            </small>
          </div>
        </div>
      </div>

      {error && (
        <div style={styles.errorBanner}>
          <span style={styles.errorBannerIcon}>⚠️</span>
          <div style={styles.errorBannerContent}>
            <span style={styles.errorBannerText}>{error}</span>
            {!wsConnected && (
              <button 
                onClick={connectWebSocket}
                style={styles.retryButtonSmall}
              >
                Переподключиться
              </button>
            )}
          </div>
        </div>
      )}

      <div style={styles.messagesContainer}>
        {loading && messages.length === 0 ? (
          <div style={styles.loadingState}>
            <div style={styles.spinnerLarge}>⟳</div>
            <p>Загрузка сообщений...</p>
          </div>
        ) : messages.length === 0 ? (
          <div style={styles.emptyState}>
            <span style={styles.emptyEmoji}>💬</span>
            <p>Пока нет сообщений</p>
            <small>Начните общение!</small>
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div
              key={`${msg.id}-${idx}`}
              style={{
                ...styles.messageRow,
                justifyContent:
                  msg.sender_id === currentUser.id ? 'flex-end' : 'flex-start',
              }}
            >
              <div
                style={{
                  ...styles.messageBubble,
                  ...(msg.sender_id === currentUser.id 
                    ? styles.messageBubbleOwn 
                    : styles.messageBubbleOther),
                  opacity: msg.isLoading ? 0.7 : 1,
                }}
              >
                <p style={styles.messageContent}>{msg.content}</p>
                <small style={styles.messageTime}>
                  {new Date(msg.created_at).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </small>
              </div>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      <TypingIndicator 
        users={typingUsers}
        isVisible={typingUsers.length > 0}
      />

      <form onSubmit={handleSendMessage} style={styles.inputForm}>
        <input
          type="text"
          value={input}
          onChange={handleInputChange}
          placeholder={wsConnected ? "Напишите сообщение..." : "Ожидание подключения..."}
          style={styles.input}
          disabled={!wsConnected}
        />
        <button
          type="submit"
          style={{
            ...styles.sendButton,
            opacity: (wsConnected && input.trim()) ? 1 : 0.5,
            cursor: (wsConnected && input.trim()) ? 'pointer' : 'not-allowed',
          }}
          disabled={!wsConnected || !input.trim()}
          title={wsConnected ? "Отправить сообщение (Enter)" : "Подождите подключения"}
        >
          ✉️
        </button>
      </form>
    </div>
  );
};

const styles = {
  container: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column' as const,
    backgroundColor: 'var(--nox-bg-primary)',
    minHeight: '100vh',
  } as React.CSSProperties,
  header: {
    padding: '14px 20px',
    borderBottom: '1px solid var(--nox-border-color)',
    display: 'flex',
    alignItems: 'center',
    gap: '14px',
    flexShrink: 0,
    backgroundColor: 'var(--nox-bg-secondary)',
    boxShadow: 'var(--nox-shadow-sm)',
  } as React.CSSProperties,
  backButton: {
    backgroundColor: 'transparent',
    border: 'none',
    fontSize: '16px',
    cursor: 'pointer',
    color: 'var(--nox-text-secondary)',
    padding: '6px 10px',
    borderRadius: '8px',
    transition: 'var(--nox-transition)',
  } as React.CSSProperties,
  headerContent: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  } as React.CSSProperties,
  avatarSmall: {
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
    boxShadow: 'var(--nox-glow-violet)',
  } as React.CSSProperties,
  headerTitle: {
    flex: 1,
    minWidth: 0,
  } as React.CSSProperties,
  title: {
    margin: '0 0 2px 0',
    fontSize: '16px',
    fontWeight: '700' as const,
    color: 'var(--nox-text-primary)',
  },
  status: {
    display: 'flex',
    alignItems: 'center',
    fontSize: '12px',
    fontWeight: '500' as const,
  } as React.CSSProperties,
  errorBanner: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderBottom: '2px solid #ef4444',
    padding: '12px 20px',
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    color: '#fecaca',
    fontSize: '13px',
    flexShrink: 0,
  } as React.CSSProperties,
  errorBannerIcon: {
    fontSize: '18px',
    flexShrink: 0,
  },
  errorBannerContent: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
  } as React.CSSProperties,
  errorBannerText: {
    fontWeight: '500' as const,
  },
  retryButtonSmall: {
    backgroundColor: 'var(--nox-accent-blue)',
    color: 'white',
    border: 'none',
    borderRadius: '6px',
    padding: '6px 12px',
    fontSize: '11px',
    cursor: 'pointer',
    transition: 'var(--nox-transition)',
    fontWeight: '700' as const,
    whiteSpace: 'nowrap' as const,
    flexShrink: 0,
  } as React.CSSProperties,
  messagesContainer: {
    flex: 1,
    overflowY: 'auto' as const,
    padding: '16px 20px',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '10px',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    minHeight: 0,
    backgroundColor: 'var(--nox-bg-primary)',
  } as React.CSSProperties,
  loadingState: {
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'center',
    gap: '12px',
    height: '200px',
    color: 'var(--nox-text-tertiary)',
  } as React.CSSProperties,
  spinnerLarge: {
    fontSize: '36px',
    animation: 'spin 1s linear infinite',
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'center',
    gap: '12px',
    height: '300px',
    color: 'var(--nox-text-tertiary)',
  } as React.CSSProperties,
  emptyEmoji: {
    fontSize: '48px',
  },
  messageRow: {
    display: 'flex',
    marginBottom: '4px',
    animation: 'fadeInUp 0.3s ease-out',
  } as React.CSSProperties,
  messageBubble: {
    maxWidth: '70%',
    padding: '12px 16px',
    borderRadius: '16px',
    wordWrap: 'break-word' as const,
    boxShadow: 'var(--nox-shadow-sm)',
    animation: 'slideIn 0.3s ease-out',
  } as React.CSSProperties,
  messageBubbleOwn: {
    background: 'var(--nox-accent-blue)',
    color: 'white',
    borderBottomRightRadius: '6px',
    boxShadow: 'var(--nox-glow-blue)',
  } as React.CSSProperties,
  messageBubbleOther: {
    backgroundColor: 'var(--nox-element-bg)',
    color: 'var(--nox-text-primary)',
    borderBottomLeftRadius: '6px',
    border: '1px solid var(--nox-border-color)',
  } as React.CSSProperties,
  messageContent: {
    margin: '0 0 4px 0',
    fontSize: '14px',
    fontWeight: '500' as const,
    lineHeight: '1.4',
  },
  messageTime: {
    fontSize: '11px',
    opacity: 0.75,
    fontWeight: '400' as const,
  },
  inputForm: {
    display: 'flex',
    gap: '10px',
    padding: '16px 20px',
    borderTop: '1px solid var(--nox-border-color)',
    backgroundColor: 'var(--nox-bg-secondary)',
    flexShrink: 0,
  } as React.CSSProperties,
  input: {
    flex: 1,
    padding: '12px 16px',
    border: '1px solid var(--nox-border-color)',
    borderRadius: '10px',
    fontSize: '14px',
    fontWeight: '500' as const,
    transition: 'var(--nox-transition)',
    backgroundColor: 'var(--nox-element-bg)',
    color: 'var(--nox-text-primary)',
  } as React.CSSProperties,
  sendButton: {
    padding: '10px 16px',
    background: 'var(--nox-accent-blue)',
    color: 'white',
    border: 'none',
    borderRadius: '10px',
    cursor: 'pointer',
    fontSize: '16px',
    fontWeight: '600' as const,
    transition: 'var(--nox-transition)',
    boxShadow: 'var(--nox-glow-blue)',
  } as React.CSSProperties,
};

// Add animations
const style = document.createElement('style');
style.textContent = `
  @keyframes fadeInUp {
    from {
      opacity: 0;
      transform: translateY(10px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  
  @keyframes slideIn {
    from {
      opacity: 0;
      transform: scale(0.95);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }
  
  @keyframes spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }
`;
if (!document.head.querySelector('style[data-chat-animations]')) {
  style.setAttribute('data-chat-animations', 'true');
  document.head.appendChild(style);
}
