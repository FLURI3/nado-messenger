import React, { useState, useEffect } from 'react';
import { apiClient, User, Chat } from '../services/api';
import styles from './CallsPanel.module.css';

interface CallsPanelProps {
  currentUser: User;
  onChatSelect: (chat: Chat) => void;
}

interface CallHistory {
  id: string;
  user: User;
  timestamp: string;
  duration: number;
  type: 'incoming' | 'outgoing' | 'missed';
}

export const CallsPanel: React.FC<CallsPanelProps> = ({
  currentUser,
  onChatSelect
}) => {
  const [callHistory, setCallHistory] = useState<CallHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCall, setActiveCall] = useState<CallHistory | null>(null);

  useEffect(() => {
    // Имитация загрузки истории звонков
    loadCallHistory();
  }, []);

  const loadCallHistory = async () => {
    try {
      setLoading(true);
      // В реальном приложении здесь будет API запрос
      // Сейчас симулируем данные
      const mockHistory: CallHistory[] = [
        {
          id: '1',
          user: { id: 2, username: 'Alice', email: 'alice@example.com', created_at: new Date().toISOString() },
          timestamp: new Date(Date.now() - 3600000).toISOString(),
          duration: 125,
          type: 'incoming'
        },
        {
          id: '2',
          user: { id: 3, username: 'Bob', email: 'bob@example.com', created_at: new Date().toISOString() },
          timestamp: new Date(Date.now() - 7200000).toISOString(),
          duration: 0,
          type: 'missed'
        }
      ];
      setCallHistory(mockHistory);
    } catch (error) {
      console.error('Failed to load call history:', error);
    } finally {
      setLoading(false);
    }
  };

  const initiateCall = async (user: User) => {
    try {
      // Имитация начала звонка
      const newCall: CallHistory = {
        id: Date.now().toString(),
        user,
        timestamp: new Date().toISOString(),
        duration: 0,
        type: 'outgoing'
      };
      setActiveCall(newCall);
      
      // Имитация завершения звонка через 3 секунды
      setTimeout(() => {
        if (activeCall) {
          endCall();
        }
      }, 3000);
    } catch (error) {
      console.error('Failed to initiate call:', error);
    }
  };

  const endCall = () => {
    if (activeCall) {
      const updatedCall = { ...activeCall, duration: Math.floor(Math.random() * 300) + 30 };
      setCallHistory(prev => [updatedCall, ...prev]);
      setActiveCall(null);
    }
  };

  const formatDuration = (seconds: number) => {
    if (seconds === 0) return '';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const formatTime = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const hours = Math.floor(diff / (1000 * 60 * 60));
    
    if (hours < 1) {
      return 'Только что';
    } else if (hours < 24) {
      return `${hours}ч назад`;
    } else {
      return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2>☎️ Звонки</h2>
      </div>

      {activeCall && (
        <div className={styles.activeCall}>
          <div className={styles.callAnimation}>
            <div className={styles.pulseRing}></div>
            <div className={styles.avatar}>
              {activeCall.user.username.charAt(0).toUpperCase()}
            </div>
          </div>
          <div className={styles.callInfo}>
            <div className={styles.callStatus}>Звонок...</div>
            <div className={styles.callUser}>{activeCall.user.username}</div>
          </div>
          <button onClick={endCall} className={styles.endCallButton}>
            📞
          </button>
        </div>
      )}

      <div className={styles.callsList}>
        {loading ? (
          <div className={styles.loading}>
            <div className={styles.spinner}>⟳</div>
            <p>Загрузка истории...</p>
          </div>
        ) : callHistory.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>📞</span>
            <p>История звонков пуста</p>
          </div>
        ) : (
          callHistory.map((call) => (
            <div key={call.id} className={styles.callItem}>
              <div className={styles.callAvatar}>
                {call.user.username.charAt(0).toUpperCase()}
              </div>
              <div className={styles.callDetails}>
                <div className={styles.callUser}>{call.user.username}</div>
                <div className={styles.callMeta}>
                  <span className={`${styles.callType} ${styles[call.type]}`}>
                    {call.type === 'incoming' && '📞 Входящий'}
                    {call.type === 'outgoing' && '📱 Исходящий'}
                    {call.type === 'missed' && '📵 Пропущенный'}
                  </span>
                  {call.duration > 0 && (
                    <span className={styles.duration}>{formatDuration(call.duration)}</span>
                  )}
                  <span className={styles.timestamp}>{formatTime(call.timestamp)}</span>
                </div>
              </div>
              <button
                onClick={() => initiateCall(call.user)}
                className={styles.callButton}
                title="Позвонить"
              >
                📞
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
