import React, { useState, useEffect, useRef } from 'react';
import { apiClient, Chat, Message, User } from '../services/api';
import { WebSocketClient, createWebSocketUrl } from '../services/websocket';
import { useSettings } from '../services/settings';
import styles from './ChatPanel.module.css';

interface ChatPanelProps {
  chat: Chat;
  currentUser: User;
  onClose: () => void;
  onProfileOpen: () => void;
  onChatUpdate: () => void;
}

interface DisplayMessage extends Message {
  isLoading?: boolean;
}

export const ChatPanel: React.FC<ChatPanelProps> = ({
  chat,
  currentUser,
  onClose,
  onProfileOpen,
  onChatUpdate,
}) => {
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [otherUserTyping, setOtherUserTyping] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [showQuickActions, setShowQuickActions] = useState(false);
  const wsRef = useRef<WebSocketClient | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<number | undefined>();

  // Prevent page reload on errors
  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      console.error('Global error caught in ChatPanel:', event.error);
      event.preventDefault();
      return false;
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      console.error('Unhandled promise rejection in ChatPanel:', event.reason);
      event.preventDefault();
      return false;
    };

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  const settings = useSettings();
  const otherUser = chat.user1.id === currentUser.id ? chat.user2 : chat.user1;

  useEffect(() => {
    loadMessages();
    connectWebSocket();
    
    // Mark messages as read when opening chat
    markMessagesAsRead();
    
    // Load pinned and muted state
    const pinnedChats = JSON.parse(localStorage.getItem('pinnedChats') || '[]');
    const mutedChats = JSON.parse(localStorage.getItem('mutedChats') || '[]');
    setIsPinned(pinnedChats.includes(chat.id));
    setIsMuted(mutedChats.includes(chat.id));
    
    return () => {
      if (wsRef.current) {
        wsRef.current.disconnect();
      }
    };
  }, [chat.id]);

  const loadMessages = async () => {
    try {
      setLoading(true);
      const chatDetail = await apiClient.getChat(chat.id);
      setMessages(chatDetail.messages);
    } catch (err: any) {
      console.error('Failed to load messages:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const connectWebSocket = async () => {
    const token = localStorage.getItem('auth_token');
    if (!token) return;

    const wsUrl = createWebSocketUrl(window.location.origin);
    wsRef.current = new WebSocketClient(wsUrl, token);

    wsRef.current.onConnectionStateChange((connected) => {
      setWsConnected(connected);
    });

    wsRef.current.onMessage((data) => {
      console.log('[ChatPanel] WebSocket message received:', data);
      
      if (data.type === 'message') {
        // Add new message to UI
        setMessages(prev => [...prev.filter(m => !m.isLoading), data.data]);
        
        // Update chat list to show new message
        onChatUpdate();
        
        // Mark as read if it's not our message
        if (data.data.sender_id !== currentUser.id) {
          setTimeout(() => {
            markMessagesAsRead();
          }, 500);
        }
      } else if (data.type === 'typing') {
        setOtherUserTyping(true);
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = setTimeout(() => setOtherUserTyping(false), 3000);
      } else if (data.type === 'message_read') {
        // Update messages read status
        setMessages(prev => prev.map(msg => 
          msg.id === data.message_id 
            ? { ...msg, read_at: data.read_at }
            : msg
        ));
        
        // Update chat list to refresh unread count
        onChatUpdate();
      } else if (data.type === 'message_updated') {
        // Handle message updates (edits, deletes)
        setMessages(prev => prev.map(msg => 
          msg.id === data.message.id 
            ? { ...msg, ...data.message }
            : msg
        ));
      }
    });

    try {
      await wsRef.current.connect(chat.id);
      setWsConnected(true);
    } catch (err: any) {
      setWsConnected(false);
    }
  };

  const handleSendMessage = async () => {
    const content = input.trim();
    if (!content) return;
    
    setInput('');

    // Add temporary message to UI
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

    setMessages(prev => [...prev, tempMessage]);

    try {
      // Send message via API for reliability
      const message = await apiClient.sendMessage(chat.id, content);
      
      // Replace temporary message with real one
      setMessages(prev => prev.map(msg => 
        msg.id === -1 ? message : msg
      ));
      
      // Update chat list to show new message
      onChatUpdate();
      
      // Also send via WebSocket for real-time updates
      if (wsRef.current) {
        wsRef.current.send({ 
          type: 'message', 
          content,
          message_id: message.id,
          timestamp: message.created_at
        });
      }
    } catch (error) {
      console.error('Failed to send message:', error);
      
      // Remove temporary message on error
      setMessages(prev => prev.filter(msg => msg.id !== -1));
      
      // Show error to user (non-blocking)
      // Use a timeout to avoid blocking the UI
      setTimeout(() => {
        // Create a simple error notification instead of alert
        const errorDiv = document.createElement('div');
        errorDiv.style.cssText = `
          position: fixed;
          top: 20px;
          right: 20px;
          background: #ff4444;
          color: white;
          padding: 12px 20px;
          border-radius: 8px;
          z-index: 10000;
          box-shadow: 0 4px 12px rgba(0,0,0,0.3);
          font-family: system-ui;
          font-size: 14px;
        `;
        errorDiv.textContent = 'Не удалось отправить сообщение. Попробуйте еще раз.';
        document.body.appendChild(errorDiv);
        
        // Auto-remove after 3 seconds
        setTimeout(() => {
          if (document.body.contains(errorDiv)) {
            document.body.removeChild(errorDiv);
          }
        }, 3000);
      }, 100);
    }
  };

  const handleTyping = () => {
    if (wsRef.current) {
      wsRef.current.send({ type: 'typing' });
    }
  };

  const handlePinChat = () => {
    const newPinnedState = !isPinned;
    setIsPinned(newPinnedState);
    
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
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*,video/*,.pdf,.doc,.docx';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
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

  const handleEmojiPicker = () => {
    const emojis = ['😀', '😃', '😄', '😁', '😅', '😂', '🤣', '😊', '😇', '🙂', '🙃', '😉', '😌', '😍', '🥰', '😘', '😗', '😙', '😚', '😋', '😛', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🤩', '🥳', '😏', '😒', '🌧', '🤕', '🤔', '🫤', '🤐', '🤯', '😶', '😐', '😑', '🫥', '🥱', '🥴', '😵', '🤢', '🤮', '🤧', '🥵', '🤠', '🤡', '🤥', '🤤', '🤣', '🤫', '🥸', '😮', '🤐', '😲', '🤯'];
    
    const emojiGrid = emojis.map((emoji, index) => 
      `<button style="margin: 4px; padding: 8px; font-size: 20px; border: 1px solid #ccc; background: white; cursor: pointer; border-radius: 4px;" data-emoji="${emoji}">${emoji}</button>`
    ).join('');
    
    const emojiContainer = document.createElement('div');
    emojiContainer.innerHTML = `
      <div style="position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background: white; border: 2px solid #333; border-radius: 8px; padding: 20px; z-index: 10000; box-shadow: 0 4px 20px rgba(0,0,0,0.3); max-width: 400px;">
        <h3 style="margin: 0 0 10px 0;">Выберите эмодзи</h3>
        <div style="display: grid; grid-template-columns: repeat(8, 1fr); gap: 4px; max-height: 300px; overflow-y: auto;">
          ${emojiGrid}
        </div>
        <button id="close-emoji-picker" style="margin-top: 10px; padding: 8px 16px; background: #f0f0f0; border: 1px solid #ccc; border-radius: 4px; cursor: pointer; width: 100%;">Закрыть</button>
      </div>
    `;
    
    document.body.appendChild(emojiContainer);
    
    // Добавить обработчики событий
    const emojiButtons = emojiContainer.querySelectorAll('[data-emoji]');
    emojiButtons.forEach(button => {
      button.addEventListener('click', (e) => {
        e.preventDefault();
        const emoji = (button as HTMLElement).getAttribute('data-emoji');
        if (emoji) {
          const input = document.querySelector('input[type="text"]') as HTMLInputElement;
          if (input) {
            const start = input.selectionStart || 0;
            const end = input.selectionEnd || 0;
            const text = input.value;
            const newText = text.substring(0, start) + emoji + text.substring(end);
            
            input.value = newText;
            input.focus();
            
            // Установить курсор после вставленного эмодзи
            const newCursorPos = start + emoji.length;
            input.setSelectionRange(newCursorPos, newCursorPos);
            
            // Триггер события для обновления состояния
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }
        
        // Удалить контейнер
        const container = document.querySelector('div[style*="position: fixed"]');
        if (container) {
          document.body.removeChild(container);
        }
      });
    });
    
    // Обработчик для кнопки закрытия
    const closeButton = emojiContainer.querySelector('#close-emoji-picker');
    if (closeButton) {
      closeButton.addEventListener('click', () => {
        const container = document.querySelector('div[style*="position: fixed"]');
        if (container) {
          document.body.removeChild(container);
        }
      });
    }
  };

  const handleSearchMessages = () => {
    const searchTerm = prompt('Поиск по сообщениям:');
    if (searchTerm) {
      // Simple search implementation
      const found = messages.filter(msg => 
        msg.content.toLowerCase().includes(searchTerm.toLowerCase())
      );
      
      if (found.length > 0) {
        alert(`Найдено сообщений: ${found.length}\n\nПоиск будет улучшен в следующем обновлении!`);
      } else {
        alert('Сообщения не найдены');
      }
    }
  };

  const handleClearChat = async () => {
    if (confirm('Вы уверены, что хотите очистить все сообщения в этом чате? Это действие нельзя отменить.')) {
      try {
        await apiClient.clearChatMessages(chat.id);
        setMessages([]);
        onChatUpdate(); // Trigger chat list refresh
      } catch (err) {
        console.error('Failed to clear chat:', err);
        alert('Не удалось очистить чат');
      }
    }
  };

  const markMessagesAsRead = async () => {
    try {
      await apiClient.markChatAsRead(chat.id);
      onChatUpdate(); // Trigger chat list refresh
    } catch (err) {
      console.error('Failed to mark messages as read:', err);
    }
  };

  const formatMessageTime = (dateString: string) => {
    return new Date(dateString).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <button className={styles.backButton} onClick={onClose} title="Back">
          ← Back
        </button>

        <div className={styles.headerInfo}>
          <div className={styles.avatarSmall}>
            {otherUser.username.charAt(0).toUpperCase()}
          </div>
          <div className={styles.headerText}>
            <div className={styles.headerName}>{otherUser.username}</div>
            {settings.showOnlineStatus && (
            <div className={styles.headerStatus}>
              {chat.other_user_online
                ? '● Online'
                : settings.showLastSeen
                ? 'Last seen recently'
                : 'Offline'}
            </div>
          )}
          </div>
        </div>

        <div className={styles.headerActions}>
          <button 
            className={styles.headerActionBtn} 
            title={isPinned ? "Unpin chat" : "Pin chat"}
            onClick={handlePinChat}
          >
            {isPinned ? '📌' : '📌'}
          </button>
          <button 
            className={styles.headerActionBtn} 
            title={isMuted ? "Unmute chat" : "Mute chat"}
            onClick={handleMuteChat}
          >
            {isMuted ? '🔔' : '🔕'}
          </button>
          <button className={styles.headerActionBtn} title="Call" onClick={handleCall}>
            ☎️
          </button>
          <button className={styles.headerActionBtn} title="Video call" onClick={handleVideoCall}>
            📹
          </button>
          <button className={styles.headerActionBtn} title="More" onClick={() => setShowQuickActions(!showQuickActions)}>
            ⋮
          </button>
          {showQuickActions && (
            <div className={styles.quickActionsDropdown}>
              <button className={styles.quickActionItem} onClick={handleSearchMessages}>
                🔍 Поиск по сообщениям
              </button>
              <button className={styles.quickActionItem} onClick={handleClearChat}>
                🗑️ Очистить диалог
              </button>
              <button className={styles.quickActionItem} onClick={() => setShowQuickActions(false)}>
                ✖️ Закрыть
              </button>
            </div>
          )}
          <button className={styles.headerActionBtn} onClick={onProfileOpen} title="Profile">
            ℹ️
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className={styles.messagesContainer}>
        {loading ? (
          <div className={styles.centerContent}>
            <div className={styles.spinner}>⟳</div>
          </div>
        ) : messages.length === 0 ? (
          <div className={styles.centerContent}>
            <span className={styles.emptyIcon}>👋</span>
            <p>No messages yet. Start a conversation!</p>
          </div>
        ) : (
          <>
            {messages.map((msg, idx) => (
              <div
                key={`${msg.id}-${idx}`}
                className={`${styles.messageGroup} ${
                  msg.sender_id === currentUser.id ? styles.messageGroupOwn : ''
                }`}
              >
                <div className={styles.messageBubble}>
                  <p className={styles.messageContent}>{msg.content}</p>
                  <span className={styles.messageTime}>
                    {formatMessageTime(msg.created_at)}
                  </span>
                </div>
              </div>
            ))}
            {otherUserTyping && (
              <div className={`${styles.messageGroup} ${styles.typingIndicator}`}>
                <div className={styles.typingDots}>
                  <span className={styles.dot}></span>
                  <span className={styles.dot}></span>
                  <span className={styles.dot}></span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Input Form */}
      <form onSubmit={handleSendMessage} className={styles.inputForm}>
        <button type="button" className={styles.inputButton} title="Emoji" onClick={handleEmojiPicker}>
          😊
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            handleTyping();
          }}
          placeholder={wsConnected ? 'Type a message...' : 'Connecting...'}
          className={styles.input}
          disabled={!wsConnected}
        />
        <button type="button" className={styles.inputButton} title="Attachment" onClick={handleAttachment}>
          📎
        </button>
        <button
          type="button"
          className={styles.inputButton}
          title="Voice message"
          onClick={handleVoiceMessage}
        >
          🎙️
        </button>
        <button
          type="submit"
          className={`${styles.sendButton} ${
            wsConnected && input.trim() ? styles.sendButtonActive : ''
          }`}
          disabled={!wsConnected || !input.trim()}
          title="Send message"
        >
          ✉️
        </button>
      </form>
    </div>
  );
};
