import React, { useState, useEffect } from 'react';
import { apiClient, User } from '../services/api';
import { Logo } from '../components/Logo';

interface AuthPageProps {
  onLogin: (user: User) => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({ onLogin }) => {
  const [isRegister, setIsRegister] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      let token;
      if (isRegister) {
        token = await apiClient.register(username, password, email);
      } else {
        token = await apiClient.login(username, password);
      }
      // Ensure token is set before calling onLogin
      if (token && token.access_token) {
        console.log('Login successful, token received');
        onLogin(token.user);
      } else {
        setError('Ошибка при получении токена');
      }
    } catch (err: any) {
      const errorMessage = err.response?.data?.detail || err.message || 'Произошла ошибка';
      setError(errorMessage);
      console.error('Auth error:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <div style={styles.logoContainer}>
          <Logo size="lg" />
        </div>
        <h1 style={styles.title}>NØX</h1>
        <p style={styles.subtitle}>
          {isRegister 
            ? 'Создайте аккаунт для общения' 
            : 'Добро пожаловать в мессенджер'}
        </p>
        
        <form onSubmit={handleSubmit} style={styles.form}>
          <div style={styles.inputGroup}>
            <label style={styles.label}>👤 Имя пользователя</label>
            <input
              type="text"
              placeholder="john_doe"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              style={styles.input}
              disabled={loading}
              required
            />
          </div>
          
          <div style={styles.inputGroup}>
            <label style={styles.label}>🔐 Пароль</label>
            <input
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={styles.input}
              disabled={loading}
              required
            />
          </div>

          {isRegister && (
            <div style={styles.inputGroup}>
              <label style={styles.label}>📧 Email</label>
              <input
                type="email"
                placeholder="your@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={styles.input}
                disabled={loading}
              />
            </div>
          )}

          <button type="submit" style={styles.button} disabled={loading}>
            {loading ? (
              <span style={styles.loadingText}>
                <span style={styles.spinner}>⟳</span> Загрузка...
              </span>
            ) : isRegister ? '✍️ Зарегистрироваться' : '➜ Войти'}
          </button>
        </form>

        {error && (
          <div style={styles.errorContainer}>
            <span style={styles.errorIcon}>⚠️</span>
            <p style={styles.error}>{error}</p>
          </div>
        )}

        <div style={styles.divider}>
          <span>или</span>
        </div>

        <p style={styles.switchText}>
          {isRegister ? 'Уже есть аккаунт?' : 'Нет аккаунта?'}{' '}
          <button
            type="button"
            onClick={() => {
              setIsRegister(!isRegister);
              setError('');
            }}
            style={styles.switchButton}
            disabled={loading}
          >
            {isRegister ? 'Войтите' : 'Создайте аккаунт'}
          </button>
        </p>
      </div>
    </div>
  );
};

const styles = {
  container: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    height: '100vh',
    background: 'linear-gradient(135deg, #0b0d12 0%, #161a22 100%)',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    position: 'relative' as const,
    overflow: 'hidden',
  } as React.CSSProperties,
  card: {
    backgroundColor: '#11131a',
    padding: '50px 45px',
    borderRadius: '16px',
    boxShadow: '0 20px 60px rgba(0, 0, 0, 0.8), 0 0 40px rgba(77, 163, 255, 0.1)',
    border: '1px solid #252d38',
    width: '100%',
    maxWidth: '420px',
    zIndex: 10,
    animation: 'slideIn 0.5s ease-out',
  } as React.CSSProperties,
  logoContainer: {
    display: 'flex',
    justifyContent: 'center',
    marginBottom: '24px',
  } as React.CSSProperties,
  title: {
    textAlign: 'center' as const,
    marginBottom: '12px',
    fontSize: '42px',
    fontWeight: '900' as const,
    background: 'linear-gradient(135deg, #4da3ff 0%, #7a5cff 100%)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
    letterSpacing: '-2px',
  },
  subtitle: {
    textAlign: 'center' as const,
    marginBottom: '32px',
    fontSize: '15px',
    color: '#a0a0a0',
    fontWeight: '500' as const,
  } as React.CSSProperties,
  form: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '18px',
    marginBottom: '24px',
  } as React.CSSProperties,
  inputGroup: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '6px',
  } as React.CSSProperties,
  label: {
    fontSize: '13px',
    fontWeight: '600' as const,
    color: '#e6e6e6',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  } as React.CSSProperties,
  input: {
    padding: '12px 16px',
    border: '2px solid #252d38',
    borderRadius: '10px',
    fontSize: '14px',
    fontWeight: '500' as const,
    color: '#e6e6e6',
    backgroundColor: '#0b0d12',
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
  } as React.CSSProperties,
  button: {
    padding: '14px 20px',
    background: 'linear-gradient(135deg, #4da3ff 0%, #7a5cff 100%)',
    color: '#0b0d12',
    border: 'none',
    borderRadius: '10px',
    fontSize: '15px',
    fontWeight: '700' as const,
    cursor: 'pointer',
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    boxShadow: '0 0 20px rgba(77, 163, 255, 0.4), 0 4px 15px rgba(122, 92, 255, 0.3)',
    letterSpacing: '0.5px',
  } as React.CSSProperties,
  loadingText: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
  } as React.CSSProperties,
  spinner: {
    display: 'inline-block',
    animation: 'spin 1s linear infinite',
  },
  errorContainer: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '12px',
    backgroundColor: 'rgba(255, 65, 97, 0.1)',
    border: '2px solid #ff4161',
    borderRadius: '10px',
    padding: '14px 16px',
    marginBottom: '20px',
  } as React.CSSProperties,
  errorIcon: {
    fontSize: '18px',
    flexShrink: 0,
    marginTop: '2px',
  },
  error: {
    color: '#ff6b7a',
    margin: 0,
    fontSize: '13px',
    fontWeight: '500' as const,
  } as React.CSSProperties,
  divider: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    margin: '24px 0',
    color: '#707070',
    fontSize: '13px',
    fontWeight: '600' as const,
  } as React.CSSProperties,
  switchText: {
    textAlign: 'center' as const,
    fontSize: '13px',
    color: '#a0a0a0',
    fontWeight: '500' as const,
  } as React.CSSProperties,
  switchButton: {
    border: 'none',
    background: 'linear-gradient(135deg, #4da3ff 0%, #7a5cff 100%)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
    cursor: 'pointer',
    fontWeight: '700' as const,
    fontSize: '13px',
    padding: 0,
    transition: 'all 0.2s',
  } as React.CSSProperties,
};

// Add keyframe animations
const style = document.createElement('style');
style.textContent = `
  @keyframes slideIn {
    from {
      opacity: 0;
      transform: translateY(20px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  
  @keyframes float {
    0%, 100% {
      transform: translateY(0px);
    }
    50% {
      transform: translateY(-10px);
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
document.head.appendChild(style);
