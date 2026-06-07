import React, { useState, useEffect } from 'react';
import { AuthPage } from './pages/Auth';
import { Dashboard } from './components/Dashboard';
import { apiClient, User } from './services/api';
import notificationManager from './services/notifications';
import { ToastProvider } from './services/toast';

type Page = 'auth' | 'dashboard';

export default function App() {
  const [page, setPage] = useState<Page>('auth');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isRestoring, setIsRestoring] = useState(true);
  const [hasCheckedSession, setHasCheckedSession] = useState(false);

  useEffect(() => {
    if (hasCheckedSession) return;
    
    const checkSession = async () => {
      setHasCheckedSession(true);
      if (apiClient.isAuthenticated()) {
        try {
          const user = await apiClient.getMe();
          setCurrentUser(user);
          setPage('dashboard');
          
          // Initialize notifications connection
          const token = localStorage.getItem('access_token');
          if (token) {
            try {
              await notificationManager.connect(token);
              console.log('[App] Notifications connected');
            } catch (err) {
              console.error('[App] Failed to connect notifications:', err);
            }
          }
        } catch (error) {
          console.error('Session restore failed:', error);
          apiClient.logout();
          setPage('auth');
        }
      }
      setIsRestoring(false);
    };
    checkSession();
  }, [hasCheckedSession]);

  // Apply persisted theme and font size on app start
  useEffect(() => {
    try {
      const theme = localStorage.getItem('theme') || 'dark';
      document.documentElement.setAttribute('data-theme', theme);
      
      const fontSize = localStorage.getItem('fontSize') || 'medium';
      const fontSizeMap: Record<string, string> = { small: '14px', medium: '16px', large: '18px' };
      document.documentElement.style.fontSize = fontSizeMap[fontSize];
    } catch (e) {
      // ignore
    }
  }, []);

  const handleLogin = (user: User) => {
    setIsRestoring(false);
    setCurrentUser(user);
    setPage('dashboard');
    
    // Initialize notifications connection
    const token = localStorage.getItem('access_token');
    if (token) {
      try {
        notificationManager.connect(token).catch((err) => {
          console.error('[App] Failed to connect notifications:', err);
        });
      } catch (err) {
        console.error('[App] Notification connection error:', err);
      }
    }
  };

  const handleLogout = () => {
    apiClient.logout();
    notificationManager.disconnect();
    setCurrentUser(null);
    setPage('auth');
  };

  if (isRestoring) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', fontSize: '20px', color: '#667eea' }}>
        <span style={{ animation: 'spin 1s linear infinite' }}>⟳</span> Загрузка...
      </div>
    );
  }

  return (
    <ToastProvider>
      {page === 'auth' ? (
        <AuthPage onLogin={handleLogin} />
      ) : currentUser ? (
        <Dashboard currentUser={currentUser} onLogout={handleLogout} />
      ) : null}
    </ToastProvider>
  );
}
