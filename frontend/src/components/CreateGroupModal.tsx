import React, { useState, useEffect } from 'react';
import { apiClient, User } from '../services/api';
import styles from './CreateGroupModal.module.css';

interface CreateGroupModalProps {
  onClose: () => void;
  onGroupCreated: (group: any) => void;
}

export const CreateGroupModal: React.FC<CreateGroupModalProps> = ({
  onClose,
  onGroupCreated
}) => {
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [availableUsers, setAvailableUsers] = useState<User[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    loadUsers();
  }, []);

  const loadUsers = async () => {
    try {
      const users = await apiClient.searchUsers('');
      setAvailableUsers(users);
    } catch (error) {
      console.error('Failed to load users:', error);
    }
  };

  const handleUserToggle = (userId: number) => {
    setSelectedUsers(prev => 
      prev.includes(userId) 
        ? prev.filter(id => id !== userId)
        : [...prev, userId]
    );
  };

  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      alert('Название группы обязательно');
      return;
    }

    setLoading(true);
    try {
      const groupData = {
        name: groupName.trim(),
        description: groupDescription.trim() || undefined,
        is_group: true,
        member_ids: selectedUsers
      };

      const group = await apiClient.createGroupChat(groupData);
      onGroupCreated(group);
      onClose();
    } catch (error: any) {
      console.error('Failed to create group:', error);
      alert(error.response?.data?.detail || 'Ошибка при создании группы');
    } finally {
      setLoading(false);
    }
  };

  const filteredUsers = availableUsers.filter(user => 
    user.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (user.email && user.email.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <div className={styles.overlay}>
      <div className={styles.modal}>
        <div className={styles.header}>
          <h2>👥 Создать группу</h2>
          <button onClick={onClose} className={styles.closeButton}>✕</button>
        </div>

        <div className={styles.content}>
          <div className={styles.formGroup}>
            <label>Название группы *</label>
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Введите название группы"
              className={styles.input}
              maxLength={50}
            />
          </div>

          <div className={styles.formGroup}>
            <label>Описание</label>
            <textarea
              value={groupDescription}
              onChange={(e) => setGroupDescription(e.target.value)}
              placeholder="Опишите группу (необязательно)"
              className={styles.textarea}
              maxLength={200}
              rows={3}
            />
          </div>

          <div className={styles.formGroup}>
            <label>Участники ({selectedUsers.length})</label>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск пользователей..."
              className={styles.input}
            />
            
            <div className={styles.usersList}>
              {filteredUsers.map((user) => (
                <div key={user.id} className={styles.userItem}>
                  <input
                    type="checkbox"
                    id={`user-${user.id}`}
                    checked={selectedUsers.includes(user.id)}
                    onChange={() => handleUserToggle(user.id)}
                    className={styles.checkbox}
                  />
                  <label htmlFor={`user-${user.id}`} className={styles.userLabel}>
                    <div className={styles.userAvatar}>
                      {user.username.charAt(0).toUpperCase()}
                    </div>
                    <div className={styles.userInfo}>
                      <div className={styles.userName}>{user.username}</div>
                      <div className={styles.userEmail}>{user.email || 'Нет email'}</div>
                    </div>
                  </label>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className={styles.footer}>
          <button
            onClick={onClose}
            className={styles.cancelButton}
            disabled={loading}
          >
            Отмена
          </button>
          <button
            onClick={handleCreateGroup}
            className={styles.createButton}
            disabled={loading || !groupName.trim()}
          >
            {loading ? 'Создание...' : 'Создать группу'}
          </button>
        </div>
      </div>
    </div>
  );
};
