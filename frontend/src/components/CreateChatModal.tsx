import React, { useState, useEffect } from 'react';
import { apiClient, User } from '../services/api';
import styles from './CreateChatModal.module.css';

interface CreateChatModalProps {
  onClose: () => void;
  onChatCreated: (userId: number) => void;
}

export const CreateChatModal: React.FC<CreateChatModalProps> = ({ onClose, onChatCreated }) => {
  const [users, setUsers] = useState<User[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        setIsLoading(true);
        setError(null);
        // For now, just search for all users (empty query returns all)
        const result = await apiClient.searchUsers('');
        setUsers(result);
      } catch (err) {
        console.error('Failed to fetch users:', err);
        setError('Failed to load users');
      } finally {
        setIsLoading(false);
      }
    };

    fetchUsers();
  }, []);

  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    if (!query.trim()) {
      try {
        const result = await apiClient.searchUsers('');
        setUsers(result);
      } catch (err) {
        console.error('Search failed:', err);
      }
    } else {
      try {
        const result = await apiClient.searchUsers(query);
        setUsers(result);
      } catch (err) {
        console.error('Search failed:', err);
      }
    }
  };

  const handleUserSelect = async (userId: number) => {
    try {
      await apiClient.createOrGetChat(userId);
      onChatCreated(userId);
      onClose();
    } catch (err) {
      console.error('Failed to create chat:', err);
      setError('Failed to create chat');
    }
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h3 className={styles.title}>💬 New Chat</h3>
          <button className={styles.closeButton} onClick={onClose}>✕</button>
        </div>

        <div className={styles.content}>
          <input
            type="text"
            className={styles.searchInput}
            placeholder="Search users..."
            value={searchQuery}
            onChange={(e) => handleSearch(e.target.value)}
            autoFocus
          />

          {error && <div className={styles.error}>{error}</div>}

          <div className={styles.usersList}>
            {isLoading ? (
              <div className={styles.loading}>Loading users...</div>
            ) : users.length === 0 ? (
              <div className={styles.empty}>No users found</div>
            ) : (
              users.map((user) => (
                <button
                  key={user.id}
                  className={styles.userItem}
                  onClick={() => handleUserSelect(user.id)}
                >
                  <div className={styles.userAvatar}>
                    {user.username[0].toUpperCase()}
                  </div>
                  <div className={styles.userInfo}>
                    <div className={styles.userName}>{user.username}</div>
                    {user.email && <div className={styles.userEmail}>{user.email}</div>}
                  </div>
                  <div className={styles.arrow}>→</div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
