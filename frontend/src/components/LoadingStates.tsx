import React from 'react';
import styles from './LoadingStates.module.css';

interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  color?: 'primary' | 'secondary' | 'accent';
  className?: string;
}

export const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({ 
  size = 'md', 
  color = 'primary',
  className = '' 
}) => {
  return (
    <div className={`${styles.spinner} ${styles[size]} ${styles[color]} ${className}`}>
      <div className={styles.spinnerCircle}></div>
    </div>
  );
};

interface SkeletonProps {
  width?: string | number;
  height?: string | number;
  className?: string;
  variant?: 'text' | 'rectangular' | 'circular';
}

export const Skeleton: React.FC<SkeletonProps> = ({ 
  width = '100%', 
  height = '1em',
  className = '',
  variant = 'rectangular'
}) => {
  const style = {
    width: typeof width === 'number' ? `${width}px` : width,
    height: typeof height === 'number' ? `${height}px` : height,
  };

  return (
    <div 
      className={`${styles.skeleton} ${styles[variant]} ${className}`}
      style={style}
    />
  );
};

interface MessageSkeletonProps {
  isOwn?: boolean;
}

export const MessageSkeleton: React.FC<MessageSkeletonProps> = ({ isOwn = false }) => {
  return (
    <div className={`${styles.messageSkeleton} ${isOwn ? styles.own : ''}`}>
      <div className={styles.bubble}>
        <Skeleton width="120px" height="16px" variant="text" />
        <Skeleton width="80px" height="12px" variant="text" />
      </div>
    </div>
  );
};

interface ChatListSkeletonProps {
  count?: number;
}

export const ChatListSkeleton: React.FC<ChatListSkeletonProps> = ({ count = 5 }) => {
  return (
    <div className={styles.chatListSkeleton}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={styles.chatItemSkeleton} style={{ animationDelay: `${i * 100}ms` }}>
          <Skeleton width="44px" height="44px" variant="circular" />
          <div className={styles.chatInfo}>
            <Skeleton width="120px" height="16px" variant="text" />
            <Skeleton width="180px" height="14px" variant="text" />
          </div>
          <Skeleton width="40px" height="12px" variant="text" />
        </div>
      ))}
    </div>
  );
};

interface LoadingStateProps {
  message?: string;
  icon?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

export const LoadingState: React.FC<LoadingStateProps> = ({ 
  message = 'Загрузка...', 
  icon,
  size = 'md'
}) => {
  return (
    <div className={`${styles.loadingState} ${styles[size]}`}>
      {icon || <LoadingSpinner size={size} />}
      <p className={styles.message}>{message}</p>
    </div>
  );
};

interface EmptyStateProps {
  message?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

export const EmptyState: React.FC<EmptyStateProps> = ({ 
  message = 'Нет данных', 
  icon,
  action,
  size = 'md'
}) => {
  return (
    <div className={`${styles.emptyState} ${styles[size]}`}>
      {icon || <div className={styles.emptyIcon}>📭</div>}
      <p className={styles.message}>{message}</p>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
};

interface PulseProps {
  children: React.ReactNode;
  className?: string;
}

export const Pulse: React.FC<PulseProps> = ({ children, className = '' }) => {
  return (
    <div className={`${styles.pulse} ${className}`}>
      {children}
    </div>
  );
};

interface ShimmerProps {
  children: React.ReactNode;
  className?: string;
}

export const Shimmer: React.FC<ShimmerProps> = ({ children, className = '' }) => {
  return (
    <div className={`${styles.shimmer} ${className}`}>
      {children}
    </div>
  );
};
