import React, { useState } from 'react';
import { User } from '../services/api';
import { useSettings } from '../services/settings';
import styles from './ProfilePanel.module.css';

interface ProfilePanelProps {
  user: User;
  isCurrentUser: boolean;
  onClose: () => void;
  onLogout?: () => void;
  onSettings?: () => void;
  onDeleteChat?: () => Promise<void>;
  online?: boolean; // external online indicator for non-current user
}

export const ProfilePanel: React.FC<ProfilePanelProps> = ({
  user,
  isCurrentUser,
  onClose,
  onLogout,
  onSettings,
  onDeleteChat,
  online = false,
}) => {
  const [activeTab, setActiveTab] = useState<'info' | 'media' | 'files'>('info');
  const settings = useSettings();
  const statusText = isCurrentUser
    ? '● Available'
    : settings.showOnlineStatus
    ? online
      ? '● Online'
      : settings.showLastSeen
      ? 'Last seen recently'
      : 'Offline'
    : '';

  const handleMute = () => {
    if (onDeleteChat) {
      alert('Функция отключения уведомлений будет добавлена в следующем обновлении');
    } else {
      alert('Отключение уведомлений для этого пользователя');
    }
  };

  const handleDeleteChat = () => {
    if (onDeleteChat) {
      onDeleteChat();
    } else {
      alert('Функция удаления чата будет доступна в следующем обновлении');
    }
  };

  const handleBlock = () => {
    if (confirm(`Вы уверены, что хотите заблокировать ${user.username}?`)) {
      alert(`Пользователь ${user.username} заблокирован`);
    }
  };

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <h3 className={styles.title}>
          {isCurrentUser ? 'My Profile' : user.username}
        </h3>
        <button className={styles.closeButton} onClick={onClose} title="Close">
          ✕
        </button>
      </div>

      {/* Content */}
      <div className={styles.content}>
        {/* Avatar Section */}
        <div className={styles.avatarSection}>
          <div className={styles.avatarLarge}>
            <span className={styles.avatarText}>
              {user.username.charAt(0).toUpperCase()}
            </span>
            {isCurrentUser && <div className={styles.onlineIndicator} />}
          </div>
          <div className={styles.userInfo}>
            <h2 className={styles.username}>{user.username}</h2>
            <p className={styles.statusText}>
              {isCurrentUser ? 'Your account' : '@' + user.username}
            </p>
          </div>
        </div>

        {/* User Details */}
        <div className={styles.detailsSection}>
          <div className={styles.detail}>
            <span className={styles.label}>Email</span>
            <span className={styles.value}>{user.email || 'Not provided'}</span>
          </div>
          {statusText && (
            <div className={styles.detail}>
              <span className={styles.label}>Status</span>
              <span className={styles.statusBadge}>{statusText}</span>
            </div>
          )}
          <div className={styles.detail}>
            <span className={styles.label}>Member Since</span>
            <span className={styles.value}>
              {new Date(user.created_at).toLocaleDateString()}
            </span>
          </div>
        </div>

        {/* Tabs */}
        {!isCurrentUser && (
          <div className={styles.tabs}>
            <button
              className={`${styles.tab} ${activeTab === 'media' ? styles.active : ''}`}
              onClick={() => setActiveTab('media')}
            >
              📷 Media
            </button>
            <button
              className={`${styles.tab} ${activeTab === 'files' ? styles.active : ''}`}
              onClick={() => setActiveTab('files')}
            >
              📄 Files
            </button>
          </div>
        )}

        {/* Tab Content */}
        {!isCurrentUser && (
          <div className={styles.tabContent}>
            {activeTab === 'media' && (
              <div className={styles.tabContent}>
                <div className={styles.mediaGrid}>
                  <div className={styles.mediaItem}>
                    <span className={styles.mediaIcon}>🖼️</span>
                    <div className={styles.mediaInfo}>
                      <h4>Фото</h4>
                      <p>0 фотографий</p>
                    </div>
                    <button className={styles.mediaButton} onClick={() => alert('Загрузка фотографий будет добавлена в следующем обновлении')}>
                      📤 Загрузить
                    </button>
                  </div>
                  <div className={styles.mediaItem}>
                    <span className={styles.mediaIcon}>🎥</span>
                    <div className={styles.mediaInfo}>
                      <h4>Видео</h4>
                      <p>0 видео</p>
                    </div>
                    <button className={styles.mediaButton} onClick={() => alert('Запись видео будет добавлена в следующем обновлении')}>
                      📹 Записать
                    </button>
                  </div>
                  <div className={styles.mediaItem}>
                    <span className={styles.mediaIcon}>🎵</span>
                    <div className={styles.mediaInfo}>
                      <h4>Аудио</h4>
                      <p>0 аудиофайлов</p>
                    </div>
                    <button className={styles.mediaButton} onClick={() => alert('Запись аудио будет добавлена в следующем обновлении')}>
                      🎤 Записать
                    </button>
                  </div>
                </div>
              </div>
            )}
            {activeTab === 'files' && (
              <div className={styles.tabContent}>
                <div className={styles.filesGrid}>
                  <div className={styles.fileItem}>
                    <span className={styles.fileIcon}>📄</span>
                    <div className={styles.fileInfo}>
                      <h4>Документы</h4>
                      <p>0 документов</p>
                    </div>
                    <button className={styles.fileButton} onClick={() => alert('Обмен документами будет добавлен в следующем обновлении')}>
                      📁 Обмен
                    </button>
                  </div>
                  <div className={styles.fileItem}>
                    <span className={styles.fileIcon}>�</span>
                    <div className={styles.fileInfo}>
                      <h4>Ссылки</h4>
                      <p>0 ссылок</p>
                    </div>
                    <button className={styles.fileButton} onClick={() => alert('Отправка ссылок будет добавлена в следующем обновлении')}>
                      🔗 Отправить
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className={styles.actions}>
        {isCurrentUser ? (
          <>
            <button className={styles.actionButton} onClick={onSettings}>
              ⚙️ Settings
            </button>
            <button className={`${styles.actionButton} ${styles.dangerButton}`} onClick={onLogout}>
              ← Logout
            </button>
          </>
        ) : (
          <>
            <button className={styles.actionButton} title="Mute" onClick={handleMute}>
              🔕 Mute
            </button>
            <button className={styles.actionButton} title="Block" onClick={handleBlock}>
              🚫 Block
            </button>
            <button 
              className={`${styles.actionButton} ${styles.dangerButton}`} 
              title="Delete chat"
              onClick={handleDeleteChat}
            >
              🗑️ Delete
            </button>
          </>
        )}
      </div>
    </div>
  );
};
