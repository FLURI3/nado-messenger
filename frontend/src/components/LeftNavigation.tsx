import React, { useState, useEffect } from 'react';
import { useSettings } from '../services/settings';
import styles from './LeftNavigation.module.css';

interface LeftNavigationProps {
  currentUser: any;
  activePage: 'chats' | 'contacts' | 'calls' | 'favorites' | 'settings';
  onPageChange: (page: 'chats' | 'contacts' | 'calls' | 'favorites' | 'settings') => void;
  onCreateNew: (type: 'chat' | 'group' | 'channel') => void;
  onProfileClick: () => void;
  onThemeToggle: () => void;
}

export const LeftNavigation: React.FC<LeftNavigationProps> = ({
  currentUser,
  activePage,
  onPageChange,
  onCreateNew,
  onProfileClick,
  onThemeToggle,
}) => {
  const settings = useSettings();
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [isDarkTheme, setIsDarkTheme] = useState(true);

  useEffect(() => {
    // Load theme from localStorage
    const theme = localStorage.getItem('theme') || 'dark';
    setIsDarkTheme(theme === 'dark');
    
    // Apply theme immediately
    document.documentElement.setAttribute('data-theme', theme);
  }, []);

  const handleThemeToggle = () => {
    const newTheme = isDarkTheme ? 'light' : 'dark';
    setIsDarkTheme(!isDarkTheme);
    localStorage.setItem('theme', newTheme);
    document.documentElement.setAttribute('data-theme', newTheme);
  };

  const handleCreateNewClick = (type: 'chat' | 'group' | 'channel') => {
    setShowCreateMenu(false);
    onCreateNew(type);
  };

  return (
    <nav className={styles.navContainer}>
      {/* Top Section */}
      <div className={styles.topSection}>
        {/* Logo */}
        <button
          className={styles.logoButton}
          title="NØX Home"
          onClick={() => onPageChange('chats')}
        >
          <div className={styles.logoOrbital}>
            <span className={styles.logoIcon}>Ø</span>
          </div>
        </button>

        {/* Navigation Items */}
        <div className={styles.navItems}>
          {/* Chats */}
          <button
            className={`${styles.navItem} ${activePage === 'chats' ? styles.active : ''}`}
            title="Чаты"
            onClick={() => onPageChange('chats')}
          >
            <span className={styles.icon}>💬</span>
            <div className={styles.tooltip}>Чаты</div>
          </button>

          {/* Contacts */}
          <button
            className={`${styles.navItem} ${activePage === 'contacts' ? styles.active : ''}`}
            title="Контакты"
            onClick={() => onPageChange('contacts')}
          >
            <span className={styles.icon}>👥</span>
            <div className={styles.tooltip}>Контакты</div>
          </button>

          {/* Create New - Dropdown */}
          {settings.allowAddingToChats && (
            <div className={styles.dropdownContainer}>
              <button
                className={styles.navItem}
                title="Создать"
                onClick={() => setShowCreateMenu(!showCreateMenu)}
              >
                <span className={styles.icon}>➕</span>
                <div className={styles.tooltip}>Создать</div>
              </button>

              {showCreateMenu && (
                <div className={styles.dropdown}>
                  <button
                    className={styles.dropdownItem}
                    onClick={() => handleCreateNewClick('chat')}
                  >
                    <span>💬</span>
                    <span>Новый чат</span>
                  </button>
                  <button
                    className={styles.dropdownItem}
                    onClick={() => handleCreateNewClick('group')}
                  >
                    <span>👥</span>
                    <span>Новая группа</span>
                  </button>
                  <button
                    className={styles.dropdownItem}
                    onClick={() => handleCreateNewClick('channel')}
                  >
                    <span>📢</span>
                    <span>Новый канал</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Calls */}
          <button
            className={`${styles.navItem} ${activePage === 'calls' ? styles.active : ''}`}
            title="Звонки"
            onClick={() => onPageChange('calls')}
          >
            <span className={styles.icon}>☎️</span>
            <div className={styles.tooltip}>Звонки</div>
          </button>

          {/* Favorites */}
          <button
            className={`${styles.navItem} ${activePage === 'favorites' ? styles.active : ''}`}
            title="Избранное"
            onClick={() => onPageChange('favorites')}
          >
            <span className={styles.icon}>⭐</span>
            <div className={styles.tooltip}>Избранное</div>
          </button>

          {/* Settings */}
          <button
            className={`${styles.navItem} ${activePage === 'settings' ? styles.active : ''}`}
            title="Настройки"
            onClick={() => onPageChange('settings')}
          >
            <span className={styles.icon}>⚙️</span>
            <div className={styles.tooltip}>Настройки</div>
          </button>
        </div>
      </div>

      {/* Bottom Section */}
      <div className={styles.bottomSection}>
        {/* Theme Toggle */}
        <button
          className={styles.themeButton}
          title={isDarkTheme ? 'Light theme' : 'Dark theme'}
          onClick={handleThemeToggle}
        >
          <span className={styles.icon}>{isDarkTheme ? '☀️' : '🌙'}</span>
          <div className={styles.tooltip}>{isDarkTheme ? 'Light' : 'Dark'}</div>
        </button>

        {/* Profile Avatar */}
        <button
          className={styles.profileButton}
          title={currentUser?.username}
          onClick={onProfileClick}
        >
          <div className={styles.avatar}>
            {currentUser?.username?.charAt(0).toUpperCase() || '?'}
          </div>
          <div className={styles.tooltip}>{currentUser?.username}</div>
        </button>
      </div>
    </nav>
  );
};
