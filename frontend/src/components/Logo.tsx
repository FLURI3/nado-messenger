import React from 'react';
import styles from './Logo.module.css';

export const Logo: React.FC<{ size?: 'sm' | 'md' | 'lg' }> = ({ size = 'md' }) => {
  return (
    <div className={`${styles.logo} ${styles[`size-${size}`]}`}>
      <svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        {/* Outer orbit */}
        <circle
          cx="24"
          cy="24"
          r="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          opacity="0.4"
        />
        
        {/* Inner rotating orbit */}
        <g className={styles.orbit}>
          <circle
            cx="24"
            cy="6"
            r="3"
            fill="currentColor"
            opacity="0.8"
          />
        </g>
        
        {/* Center planet */}
        <circle cx="24" cy="24" r="8" fill="currentColor" opacity="0.6" />
      </svg>
    </div>
  );
};
