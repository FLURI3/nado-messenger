import React, { useState, useEffect } from 'react';
import { apiClient, User } from '../services/api';
import styles from './ContactsPanel.module.css';

interface ContactsPanelProps {
  currentUser: User;
  onChatCreate: (userId: number) => void;
  searchFocus?: number;
}

export const ContactsPanel: React.FC<ContactsPanelProps> = ({
  currentUser,
  onChatCreate,
  searchFocus
}) => {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);

  useEffect(() => {
    loadUsers();
  }, []);

  useEffect(() => {
    if (searchQuery.trim()) {
      searchUsers();
    } else {
      setSearchResults([]);
    }
  }, [searchQuery]);

  const loadUsers = async () => {
    try {
      setLoading(true);
      const allUsers = await apiClient.searchUsers('');
      setUsers(allUsers.filter(u => u.id !== currentUser.id));
    } catch (error) {
      console.error('Failed to load users:', error);
    } finally {
      setLoading(false);
    }
  };

  const searchUsers = async () => {
    try {
      const results = await apiClient.searchUsers(searchQuery);
      setSearchResults(results.filter(u => u.id !== currentUser.id));
    } catch (error) {
      console.error('Search failed:', error);
    }
  };

  const displayUsers = searchQuery.trim() ? searchResults : users;

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2>👥 Контакты</h2>
        <div className={styles.searchContainer}>
          <input
            type="text"
            placeholder="Поиск контактов..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={styles.searchInput}
          />
        </div>
      </div>

      <div className={styles.contactsList}>
        {loading ? (
          <div className={styles.loading}>
            <div className={styles.spinner}>⟳</div>
            <p>Загрузка контактов...</p>
          </div>
        ) : displayUsers.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>🔍</span>
            <p>{searchQuery.trim() ? 'Контакты не найдены' : 'Нет доступных контактов'}</p>
          </div>
        ) : (
          displayUsers.map((user) => (
            <div key={user.id} className={styles.contactItem}>
              <div className={styles.avatar}>
                {user.username.charAt(0).toUpperCase()}
              </div>
              <div className={styles.contactInfo}>
                <div className={styles.contactName}>{user.username}</div>
                <div className={styles.contactEmail}>{user.email || 'Нет email'}</div>
              </div>
              <button
                onClick={() => onChatCreate(user.id)}
                className={styles.chatButton}
                title="Начать чат"
              >
                💬
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
