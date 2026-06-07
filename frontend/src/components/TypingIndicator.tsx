import React from 'react';
import styles from './TypingIndicator.module.css';

interface TypingIndicatorProps {
  users: string[];
  isVisible: boolean;
}

export const TypingIndicator: React.FC<TypingIndicatorProps> = ({ users, isVisible }) => {
  if (!isVisible || users.length === 0) {
    return null;
  }

  const getTypingText = () => {
    if (users.length === 1) {
      return `${users[0]} печатает`;
    } else if (users.length === 2) {
      return `${users[0]} и ${users[1]} печатают`;
    } else {
      return `${users.length} пользователя печатают`;
    }
  };

  return (
    <div className={styles.typingIndicator}>
      <div className={styles.typingDots}>
        <span></span>
        <span></span>
        <span></span>
      </div>
      <span className={styles.typingText}>{getTypingText()}</span>
    </div>
  );
};
