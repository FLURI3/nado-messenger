import React, { useState, useEffect } from 'react';
import styles from './Settings.module.css';

interface SettingsProps {
  onClose: () => void;
}

type SettingSection = 'account' | 'privacy' | 'notifications' | 'appearance' | 'sessions';

interface SettingsState {
  // Privacy
  showOnlineStatus: boolean;
  allowAddingToChats: boolean;
  showLastSeen: boolean;
  
  // Notifications
  enableSoundNotifications: boolean;
  enableMessageNotifications: boolean;
  enableTypingNotifications: boolean;
  
  // Appearance
  theme: 'dark' | 'light';
  fontSize: 'small' | 'medium' | 'large';
}

export const Settings: React.FC<SettingsProps> = ({ onClose }) => {
  const [activeSection, setActiveSection] = useState<SettingSection>('account');
  const [settings, setSettings] = useState<SettingsState>({
    showOnlineStatus: true,
    allowAddingToChats: true,
    showLastSeen: true,
    enableSoundNotifications: true,
    enableMessageNotifications: true,
    enableTypingNotifications: false,
    theme: 'dark',
    fontSize: 'medium',
  });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  // Load settings from localStorage on mount
  useEffect(() => {
    // Load theme from 'theme' key
    const savedTheme = localStorage.getItem('theme') as 'dark' | 'light' | null;
    // Load other settings from 'nox_settings' key
    const savedSettings = localStorage.getItem('nox_settings');
    
    if (savedTheme) {
      setSettings((prev) => ({ ...prev, theme: savedTheme }));
    }
    
    if (savedSettings) {
      try {
        const parsed = JSON.parse(savedSettings);
        setSettings((prev) => ({ ...prev, ...parsed }));
      } catch (err) {
        console.error('Failed to parse settings:', err);
      }
    }
    
    // Apply font size on load
    const fontSize = localStorage.getItem('fontSize') || 'medium';
    document.documentElement.style.fontSize = fontSize === 'small' ? '14px' : fontSize === 'large' ? '18px' : '16px';
  }, []);

  // Save settings to localStorage
  const saveSetting = <K extends keyof SettingsState>(key: K, value: SettingsState[K]) => {
    const newSettings = { ...settings, [key]: value };
    setSettings(newSettings);
    
    // Save theme to separate 'theme' key for app-wide consistency
    if (key === 'theme') {
      localStorage.setItem('theme', value as string);
      document.documentElement.setAttribute('data-theme', value as string);
    } else if (key === 'fontSize') {
      localStorage.setItem('fontSize', value as string);
      const fontSizeMap = { small: '14px', medium: '16px', large: '18px' };
      document.documentElement.style.fontSize = fontSizeMap[value as keyof typeof fontSizeMap];
    } else {
      // Save other settings to nox_settings
      const otherSettings = { ...newSettings };
      delete (otherSettings as any).theme;
      localStorage.setItem('nox_settings', JSON.stringify(otherSettings));
    }
  };

  const handleUpdateProfile = async (field: 'username' | 'email', value: string) => {
    setLoading(true);
    setMessage('');
    try {
      // В реальном приложении здесь будет API запрос
      // await apiClient.updateProfile({ [field]: value });
      setMessage(`${field === 'username' ? 'Имя пользователя' : 'Email'} успешно обновлен`);
    } catch (error) {
      setMessage(`Ошибка при обновлении ${field === 'username' ? 'имени пользователя' : 'email'}`);
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async () => {
    setLoading(true);
    setMessage('');
    try {
      // В реальном приложении здесь будет API запрос
      // await apiClient.changePassword(oldPassword, newPassword);
      setMessage('Пароль успешно изменен');
    } catch (error) {
      setMessage('Ошибка при смене пароля');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <h2 className={styles.title}>⚙️ Settings</h2>
        <button onClick={onClose} className={styles.closeButton} title="Close">
          ✕
        </button>
      </div>

      <div className={styles.content}>
        {/* Sidebar - Navigation Panels */}
        <div className={styles.sidebar}>
          <div className={styles.panelsHeader}>Settings Panels</div>
          
          {(['account', 'privacy', 'notifications', 'appearance', 'sessions'] as const).map((section) => (
            <button
              key={section}
              className={`${styles.sidebarButton} ${activeSection === section ? styles.sidebarButtonActive : ''}`}
              onClick={() => setActiveSection(section)}
            >
              {section === 'account' && '👤 Account'}
              {section === 'privacy' && '🔒 Privacy'}
              {section === 'notifications' && '🔔 Notifications'}
              {section === 'appearance' && '🎨 Appearance'}
              {section === 'sessions' && '🖥️ Sessions'}
            </button>
          ))}
        </div>

        {/* Main Content */}
        <div className={styles.mainContent}>
          {activeSection === 'account' && (
            <div className={styles.section}>
              <h3 className={styles.sectionTitle}>👤 Account</h3>
              {message && (
                <div className={styles.message}>
                  {message}
                </div>
              )}
              <div className={styles.settingItem}>
                <label className={styles.label}>Username</label>
                <input 
                  type="text" 
                  placeholder="john_doe" 
                  className={styles.input} 
                  disabled={loading}
                  onBlur={(e) => e.target.value && handleUpdateProfile('username', e.target.value)}
                />
              </div>
              <div className={styles.settingItem}>
                <label className={styles.label}>Email</label>
                <input 
                  type="email" 
                  placeholder="your@email.com" 
                  className={styles.input}
                  disabled={loading}
                  onBlur={(e) => e.target.value && handleUpdateProfile('email', e.target.value)}
                />
              </div>
              <div className={styles.settingItem}>
                <label className={styles.label}>Password</label>
                <button 
                  className={styles.actionButton}
                  onClick={handleChangePassword}
                  disabled={loading}
                >
                  {loading ? 'Загрузка...' : 'Change Password'}
                </button>
              </div>
            </div>
          )}

          {activeSection === 'privacy' && (
            <div className={styles.section}>
              <h3 className={styles.sectionTitle}>🔒 Privacy</h3>
              <div className={styles.toggleItem}>
                <label className={styles.label}>Show online status</label>
                <input 
                  type="checkbox" 
                  checked={settings.showOnlineStatus}
                  onChange={(e) => saveSetting('showOnlineStatus', e.target.checked)}
                  className={styles.checkbox} 
                />
              </div>
              <div className={styles.toggleItem}>
                <label className={styles.label}>Allow adding to chats</label>
                <input 
                  type="checkbox" 
                  checked={settings.allowAddingToChats}
                  onChange={(e) => saveSetting('allowAddingToChats', e.target.checked)}
                  className={styles.checkbox} 
                />
              </div>
              <div className={styles.toggleItem}>
                <label className={styles.label}>Show last seen time</label>
                <input 
                  type="checkbox" 
                  checked={settings.showLastSeen}
                  onChange={(e) => saveSetting('showLastSeen', e.target.checked)}
                  className={styles.checkbox} 
                />
              </div>
            </div>
          )}

          {activeSection === 'notifications' && (
            <div className={styles.section}>
              <h3 className={styles.sectionTitle}>🔔 Notifications</h3>
              <div className={styles.toggleItem}>
                <label className={styles.label}>Sound notifications</label>
                <input 
                  type="checkbox" 
                  checked={settings.enableSoundNotifications}
                  onChange={(e) => saveSetting('enableSoundNotifications', e.target.checked)}
                  className={styles.checkbox} 
                />
              </div>
              <div className={styles.toggleItem}>
                <label className={styles.label}>New message notifications</label>
                <input 
                  type="checkbox" 
                  checked={settings.enableMessageNotifications}
                  onChange={(e) => saveSetting('enableMessageNotifications', e.target.checked)}
                  className={styles.checkbox} 
                />
              </div>
              <div className={styles.toggleItem}>
                <label className={styles.label}>Typing notifications</label>
                <input 
                  type="checkbox" 
                  checked={settings.enableTypingNotifications}
                  onChange={(e) => saveSetting('enableTypingNotifications', e.target.checked)}
                  className={styles.checkbox} 
                />
              </div>
            </div>
          )}

          {activeSection === 'appearance' && (
            <div className={styles.section}>
              <h3 className={styles.sectionTitle}>🎨 Appearance</h3>
              <div className={styles.settingItem}>
                <label className={styles.label}>Theme</label>
                <select 
                  value={settings.theme}
                  onChange={(e) => saveSetting('theme', e.target.value as 'dark' | 'light')}
                  className={styles.select}
                >
                  <option value="dark">Deep Space (Dark)</option>
                  <option value="light">Lunar (Light)</option>
                </select>
              </div>
              <div className={styles.settingItem}>
                <label className={styles.label}>Font Size</label>
                <select 
                  value={settings.fontSize}
                  onChange={(e) => saveSetting('fontSize', e.target.value as 'small' | 'medium' | 'large')}
                  className={styles.select}
                >
                  <option value="small">Small</option>
                  <option value="medium">Medium</option>
                  <option value="large">Large</option>
                </select>
              </div>
            </div>
          )}

          {activeSection === 'sessions' && (
            <div className={styles.section}>
              <h3 className={styles.sectionTitle}>🖥️ Active Sessions</h3>
              <div className={styles.sessionItem}>
                <div className={styles.sessionInfo}>
                  <div className={styles.sessionName}>Chrome on Windows</div>
                  <div className={styles.sessionDetails}>IP: 192.168.1.1 • Last active: now</div>
                </div>
                <button className={styles.sessionButton}>Current</button>
              </div>
              <div className={styles.sessionItem}>
                <div className={styles.sessionInfo}>
                  <div className={styles.sessionName}>Safari on iPhone</div>
                  <div className={styles.sessionDetails}>IP: 192.168.1.5 • Last active: 2 hours ago</div>
                </div>
                <button className={styles.sessionButton}>Logout</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
