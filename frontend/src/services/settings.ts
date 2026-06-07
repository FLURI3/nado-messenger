import React from 'react';

export interface AppSettings {
  // privacy
  showOnlineStatus: boolean;
  allowAddingToChats: boolean;
  showLastSeen: boolean;
  // notifications (not yet used)
  enableSoundNotifications: boolean;
  enableMessageNotifications: boolean;
  enableTypingNotifications: boolean;
  // appearance
  theme: 'dark' | 'light';
  fontSize: 'small' | 'medium' | 'large';
}

export function loadSettings(): AppSettings {
  const defaults: AppSettings = {
    showOnlineStatus: true,
    allowAddingToChats: true,
    showLastSeen: true,
    enableSoundNotifications: true,
    enableMessageNotifications: true,
    enableTypingNotifications: false,
    theme: 'dark',
    fontSize: 'medium',
  };

  try {
    const stored = localStorage.getItem('nox_settings');
    if (stored) {
      const parsed = JSON.parse(stored);
      Object.assign(defaults, parsed);
    }
  } catch (e) {
    console.error('Failed to load nox_settings', e);
  }

  try {
    const theme = localStorage.getItem('theme') as 'dark' | 'light' | null;
    if (theme) defaults.theme = theme;
  } catch {}

  try {
    const fontSize = localStorage.getItem('fontSize') as 'small' | 'medium' | 'large' | null;
    if (fontSize) defaults.fontSize = fontSize;
  } catch {}

  return defaults;
}

export function useSettings(): AppSettings {
  const [settings, setSettings] = React.useState<AppSettings>(loadSettings());

  React.useEffect(() => {
    const handler = (e: StorageEvent) => {
      if (['nox_settings', 'theme', 'fontSize'].includes(e.key || '')) {
        setSettings(loadSettings());
      }
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }, []);

  return settings;
}
