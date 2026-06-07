/**
 * Enhanced Keyboard Shortcuts Hook
 * Provides keyboard event handling for the messenger with feedback
 */

import { useEffect, useCallback, useRef, useState } from 'react';

interface KeyboardShortcut {
  key: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
  callback: () => void;
  description?: string;
  preventDefault?: boolean;
}

interface KeyboardState {
  shortcuts: Map<string, KeyboardShortcut>;
  isEnabled: boolean;
}

/**
 * Enhanced keyboard shortcuts manager
 */
export class KeyboardManager {
  private state: KeyboardState;
  private listeners: Set<(shortcuts: Map<string, KeyboardShortcut>) => void> = new Set();

  constructor() {
    this.state = {
      shortcuts: new Map(),
      isEnabled: true
    };
  }

  /**
   * Register a new keyboard shortcut
   */
  register(id: string, shortcut: KeyboardShortcut): void {
    this.state.shortcuts.set(id, shortcut);
    this.notifyListeners();
  }

  /**
   * Unregister a keyboard shortcut
   */
  unregister(id: string): void {
    this.state.shortcuts.delete(id);
    this.notifyListeners();
  }

  /**
   * Enable/disable keyboard shortcuts
   */
  setEnabled(enabled: boolean): void {
    this.state.isEnabled = enabled;
  }

  /**
   * Get all registered shortcuts
   */
  getShortcuts(): Map<string, KeyboardShortcut> {
    return new Map(this.state.shortcuts);
  }

  /**
   * Handle keyboard events
   */
  handleEvent(event: KeyboardEvent): boolean {
    if (!this.state.isEnabled) return false;

    let handled = false;

    for (const [id, shortcut] of this.state.shortcuts) {
      if (this.matchesShortcut(event, shortcut)) {
        if (shortcut.preventDefault !== false) {
          event.preventDefault();
        }
        
        try {
          shortcut.callback();
          handled = true;
        } catch (error) {
          console.error(`Error executing keyboard shortcut ${id}:`, error);
        }
        
        break; // Only execute the first matching shortcut
      }
    }

    return handled;
  }

  /**
   * Check if event matches shortcut
   */
  private matchesShortcut(event: KeyboardEvent, shortcut: KeyboardShortcut): boolean {
    const matchesKey = event.key.toLowerCase() === shortcut.key.toLowerCase();
    const matchesCtrl = (shortcut.ctrl || false) === (event.ctrlKey || event.metaKey);
    const matchesShift = (shortcut.shift || false) === event.shiftKey;
    const matchesAlt = (shortcut.alt || false) === event.altKey;

    return matchesKey && matchesCtrl && matchesShift && matchesAlt;
  }

  /**
   * Notify all listeners of changes
   */
  private notifyListeners(): void {
    for (const listener of this.listeners) {
      listener(this.state.shortcuts);
    }
  }

  /**
   * Subscribe to shortcut changes
   */
  subscribe(listener: (shortcuts: Map<string, KeyboardShortcut>) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

// Global keyboard manager instance
export const keyboardManager = new KeyboardManager();

/**
 * Hook to register keyboard shortcuts
 */
export const useKeyboardShortcuts = (shortcuts: Record<string, KeyboardShortcut>) => {
  const shortcutsRef = useRef(shortcuts);

  useEffect(() => {
    shortcutsRef.current = shortcuts;
  }, [shortcuts]);

  useEffect(() => {
    // Register all shortcuts
    for (const [id, shortcut] of Object.entries(shortcuts)) {
      keyboardManager.register(id, shortcut);
    }

    // Cleanup on unmount
    return () => {
      for (const id of Object.keys(shortcuts)) {
        keyboardManager.unregister(id);
      }
    };
  }, [shortcuts]);
};

/**
 * Hook for global keyboard event handling
 */
export const useKeyboardHandler = () => {
  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    keyboardManager.handleEvent(event);
  }, []);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);
};

/**
 * Hook to get all available shortcuts
 */
export const useKeyboardShortcutsList = () => {
  const [shortcuts, setShortcuts] = useState<Map<string, KeyboardShortcut>>(new Map());

  useEffect(() => {
    return keyboardManager.subscribe(setShortcuts);
  }, []);

  return shortcuts;
};

/**
 * Enhanced keyboard shortcuts for the messenger
 */
export const MESSENGER_SHORTCUTS = {
  // Navigation
  SEARCH: { key: 'f', ctrl: true, description: 'Поиск по чатам' },
  QUICK_SEARCH: { key: 'k', ctrl: true, description: 'Быстрый поиск' },
  NEW_CHAT: { key: 'n', ctrl: true, description: 'Новый чат' },
  CLOSE_PANEL: { key: 'Escape', description: 'Закрыть панель' },
  
  // Chat navigation
  NEXT_CHAT: { key: 'ArrowDown', ctrl: true, description: 'Следующий чат' },
  PREV_CHAT: { key: 'ArrowUp', ctrl: true, description: 'Предыдущий чат' },
  FIRST_CHAT: { key: 'Home', ctrl: true, description: 'Первый чат' },
  LAST_CHAT: { key: 'End', ctrl: true, description: 'Последний чат' },
  
  // Message actions
  SEND_MESSAGE: { key: 'Enter', description: 'Отправить сообщение' },
  NEW_LINE: { key: 'Enter', shift: true, description: 'Новая строка' },
  FOCUS_INPUT: { key: 'Enter', ctrl: true, description: 'Фокус на ввод' },
  
  // UI actions
  TOGGLE_THEME: { key: 'd', ctrl: true, alt: true, description: 'Переключить тему' },
  TOGGLE_SETTINGS: { key: ',', ctrl: true, description: 'Настройки' },
  TOGGLE_PROFILE: { key: 'p', ctrl: true, description: 'Профиль' },
  
  // Advanced
  CLEAR_CHAT: { key: 'Delete', ctrl: true, shift: true, description: 'Очистить чат' },
  MARK_READ: { key: 'r', ctrl: true, description: 'Пометить как прочитанное' },
  MUTE_CHAT: { key: 'm', ctrl: true, description: 'Заглушить чат' },
};

/**
 * Utility function to format shortcut for display
 */
export const formatShortcut = (shortcut: KeyboardShortcut): string => {
  const parts: string[] = [];
  
  if (shortcut.ctrl) parts.push(navigator.platform.includes('Mac') ? '⌘' : 'Ctrl');
  if (shortcut.alt) parts.push('Alt');
  if (shortcut.shift) parts.push('Shift');
  
  // Format key
  let key = shortcut.key;
  switch (key) {
    case 'ArrowUp': key = '↑'; break;
    case 'ArrowDown': key = '↓'; break;
    case 'ArrowLeft': key = '←'; break;
    case 'ArrowRight': key = '→'; break;
    case 'Escape': key = 'Esc'; break;
    case 'Enter': key = '↵'; break;
    case ' ': key = 'Space'; break;
    case 'Delete': key = 'Del'; break;
    case 'Home': key = 'Home'; break;
    case 'End': key = 'End'; break;
  }
  
  parts.push(key);
  return parts.join(' + ');
};

/**
 * Hook to show keyboard shortcuts help
 */
export const useKeyboardHelp = () => {
  const [isVisible, setIsVisible] = useState(false);
  const shortcuts = useKeyboardShortcutsList();

  const toggleHelp = useCallback(() => {
    setIsVisible(prev => !prev);
  }, []);

  const formattedShortcuts = Array.from(shortcuts.entries())
    .filter(([_, shortcut]) => shortcut.description)
    .map(([id, shortcut]) => ({
      id,
      shortcut: formatShortcut(shortcut),
      description: shortcut.description!,
    }));

  return {
    isVisible,
    toggleHelp,
    shortcuts: formattedShortcuts,
  };
};
