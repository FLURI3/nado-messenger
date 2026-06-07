import React from 'react';
import { LeftNavigation } from './LeftNavigation';
import styles from './Layout.module.css';

interface LayoutProps {
  navigation?: React.ReactNode;
  chatList?: React.ReactNode;
  mainContent: React.ReactNode;
  rightPanel?: React.ReactNode;
}

export const LayoutNox: React.FC<LayoutProps> = ({
  navigation,
  chatList,
  mainContent,
  rightPanel,
}) => {
  return (
    <div className={styles.container}>
      {/* Main 3-column layout */}
      <div className={styles.main}>
        {/* Left Navigation */}
        {navigation}

        {/* Chat List Panel */}
        {chatList && <aside className={styles.chatListPanel}>{chatList}</aside>}

        {/* Main Content */}
        <div className={styles.content}>{mainContent}</div>

        {/* Right Panel */}
        {rightPanel && <aside className={styles.rightPanel}>{rightPanel}</aside>}
      </div>
    </div>
  );
};
