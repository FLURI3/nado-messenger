import React, { createContext, useContext, useState, useCallback } from 'react';
import { ToastProps, ToastContainer } from '../components/Toast';

interface ToastContextType {
  showToast: (toast: Omit<ToastProps, 'id'>) => void;
  showSuccess: (message: string, title?: string) => void;
  showError: (message: string, title?: string) => void;
  showWarning: (message: string, title?: string) => void;
  showInfo: (message: string, title?: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const useToast = (): ToastContextType => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

interface ToastProviderProps {
  children: React.ReactNode;
}

export const ToastProvider: React.FC<ToastProviderProps> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastProps[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(toast => toast.id !== id));
  }, []);

  const showToast = useCallback((toast: Omit<ToastProps, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const newToast: ToastProps = { ...toast, id };
    
    setToasts(prev => [...prev, newToast]);
    
    return id;
  }, []);

  const showSuccess = useCallback((message: string, title?: string) => {
    return showToast({ type: 'success', message, title });
  }, [showToast]);

  const showError = useCallback((message: string, title?: string) => {
    return showToast({ type: 'error', message, title, duration: 0 }); // Errors don't auto-dismiss
  }, [showToast]);

  const showWarning = useCallback((message: string, title?: string) => {
    return showToast({ type: 'warning', message, title });
  }, [showToast]);

  const showInfo = useCallback((message: string, title?: string) => {
    return showToast({ type: 'info', message, title });
  }, [showToast]);

  const value: ToastContextType = {
    showToast,
    showSuccess,
    showError,
    showWarning,
    showInfo,
  };

  return React.createElement(
    ToastContext.Provider,
    { value },
    children,
    React.createElement(ToastContainer, { toasts, onRemove: removeToast })
  );
};

// Hook for easy access to toast functions
export const toast = {
  success: (message: string, title?: string) => {
    // This will work if used within a component that has ToastProvider
    const context = useContext(ToastContext);
    if (context) {
      return context.showSuccess(message, title);
    }
  },
  error: (message: string, title?: string) => {
    const context = useContext(ToastContext);
    if (context) {
      return context.showError(message, title);
    }
  },
  warning: (message: string, title?: string) => {
    const context = useContext(ToastContext);
    if (context) {
      return context.showWarning(message, title);
    }
  },
  info: (message: string, title?: string) => {
    const context = useContext(ToastContext);
    if (context) {
      return context.showInfo(message, title);
    }
  },
};
