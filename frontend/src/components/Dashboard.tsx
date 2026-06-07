import React, { useState, useEffect } from 'react';
import { LeftNavigation } from './LeftNavigation';
import { ChatListPanel } from './ChatListPanel';
import { ChatPanel } from './ChatPanel';
import { ProfilePanel } from './ProfilePanel';
import { Settings } from './Settings';
import { CreateChatModal } from './CreateChatModal';
import { CreateGroupModal } from './CreateGroupModal';
import { ContactsPanel } from './ContactsPanel';
import { CallsPanel } from './CallsPanel';
import { FavoritesPanel } from './FavoritesPanel';
import { LayoutNox } from './Layout';
import { User, Chat, GroupChat, apiClient } from '../services/api';
import { useKeyboardShortcuts, useKeyboardHandler, MESSENGER_SHORTCUTS } from '../services/keyboard';
import styles from './Dashboard.module.css';

interface DashboardProps {
  currentUser: User;
  onLogout: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ currentUser, onLogout }) => {
  const [selectedChat, setSelectedChat] = useState<Chat | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showCreateChatModal, setShowCreateChatModal] = useState(false);
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [refreshChats, setRefreshChats] = useState(0);
  const [activePage, setActivePage] = useState<'chats' | 'contacts' | 'calls' | 'favorites' | 'settings'>('chats');
  const [searchFocusKey, setSearchFocusKey] = useState(0); // Trigger search focus

  // Enable global keyboard handler
  useKeyboardHandler();

  // helper handlers
  const handlePageChange = (page: 'chats' | 'contacts' | 'calls' | 'favorites' | 'settings') => {
    setActivePage(page);
    if (page === 'settings') {
      setShowSettings(true);
    } else {
      setShowSettings(false);
    }
  };

  const handleCreateNew = async (type: 'chat' | 'group' | 'channel') => {
    if (type === 'chat') {
      setShowCreateChatModal(true);
    } else if (type === 'group') {
      setShowCreateGroupModal(true);
    } else if (type === 'channel') {
      console.log('Channel creation not yet implemented');
    }
  };

  const handleGroupCreated = async (group: GroupChat) => {
    try {
      // Convert group to chat format for now
      const chat: Chat = {
        id: group.id,
        name: group.name,
        description: group.description,
        is_group: true,
        creator_id: group.creator_id,
        created_at: group.created_at,
        last_message: group.last_message
      };
      setSelectedChat(chat);
      setActivePage('chats');
      setRefreshChats((prev) => prev + 1);
    } catch (err) {
      console.error('Failed to navigate to group:', err);
    }
  };

  const handleDeleteChat = async () => {
    if (!selectedChat) return;
    
    if (confirm(`Вы уверены, что хотите удалить чат с ${selectedChat.user1?.id === currentUser.id ? selectedChat.user2?.username : selectedChat.user1?.username}?`)) {
      try {
        await apiClient.clearChatMessages(selectedChat.id);
        setSelectedChat(null);
        setRefreshChats((prev) => prev + 1);
      } catch (err) {
        console.error('Failed to delete chat:', err);
        alert('Не удалось удалить чат');
      }
    }
  };

  const handleChatCreated = async (userId: number) => {
    try {
      const chat = await apiClient.createOrGetChat(userId);
      setSelectedChat(chat);
      setActivePage('chats');
      setRefreshChats((prev) => prev + 1);
    } catch (err) {
      console.error('Failed to navigate to chat:', err);
    }
  };

  // Setup keyboard shortcuts
  useKeyboardShortcuts({
    'quick-search': {
      key: 'k',
      ctrl: true,
      callback: () => {
        console.log('[Keyboard] Quick search triggered (Ctrl+K)');
        setSearchFocusKey((prev) => prev + 1);
      },
    },
    'search': {
      key: 'f',
      ctrl: true,
      callback: () => {
        console.log('[Keyboard] Search triggered (Ctrl+F)');
        setSearchFocusKey((prev) => prev + 1);
      },
    },
    'new-chat': {
      key: 'n',
      ctrl: true,
      callback: () => {
        console.log('[Keyboard] New chat triggered (Ctrl+N)');
        handleCreateNew('chat');
      },
    },
    'escape': {
      key: 'Escape',
      callback: () => {
        console.log('[Keyboard] Escape pressed');
        if (showProfile) {
          setShowProfile(false);
        } else if (selectedChat) {
          setSelectedChat(null);
        }
      },
    },
    'toggle-theme': {
      key: 't',
      ctrl: true,
      shift: true,
      callback: () => {
        console.log('[Keyboard] Theme toggle triggered (Ctrl+Shift+T)');
        const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);
      },
    },
  });

  if (showCreateGroupModal) {
    return (
      <CreateGroupModal 
        onClose={() => setShowCreateGroupModal(false)}
        onGroupCreated={handleGroupCreated}
      />
    );
  }

  if (showSettings) {
    return <Settings onClose={() => setShowSettings(false)} />;
  }

  if (showCreateChatModal) {
    return (
      <CreateChatModal 
        onClose={() => setShowCreateChatModal(false)}
        onChatCreated={handleChatCreated}
      />
    );
  }


  return (
    <LayoutNox
      navigation={
        <LeftNavigation
          currentUser={currentUser}
          activePage={activePage}
          onPageChange={handlePageChange}
          onCreateNew={handleCreateNew}
          onProfileClick={() => setShowProfile(!showProfile)}
          onThemeToggle={() => {}}
        />
      }
      chatList={
        activePage === 'chats' ? (
          <ChatListPanel
            currentUser={currentUser}
            selectedChat={selectedChat}
            onSelectChat={setSelectedChat}
            onProfileClick={() => setShowProfile(!showProfile)}
            refresh={refreshChats}
            searchFocus={searchFocusKey}
          />
        ) : activePage === 'contacts' ? (
          <ContactsPanel
            currentUser={currentUser}
            onChatCreate={handleChatCreated}
            searchFocus={searchFocusKey}
          />
        ) : activePage === 'calls' ? (
          <CallsPanel
            currentUser={currentUser}
            onChatSelect={setSelectedChat}
          />
        ) : activePage === 'favorites' ? (
          <FavoritesPanel
            currentUser={currentUser}
            onChatSelect={setSelectedChat}
          />
        ) : null
      }
      mainContent={
        selectedChat ? (
          <ChatPanel
            chat={selectedChat}
            currentUser={currentUser}
            onClose={() => setSelectedChat(null)}
            onProfileOpen={() => setShowProfile(true)}
            onChatUpdate={() => {
              // Just trigger a light refresh without changing state
              // This prevents unnecessary re-renders that might close the chat
              console.log('[Dashboard] Chat updated, triggering light refresh');
            }}
          />
        ) : (
          <div className={styles.emptyState}>
            <div className={styles.emptyOrbit}>✨</div>
            <h2>Cosmic Silence</h2>
            <p>Select a chat or start a new conversation</p>
          </div>
        )
      }
      rightPanel={
        showProfile && (
          <div>
            {selectedChat && (
              <ProfilePanel 
                user={selectedChat.user1?.id === currentUser.id ? selectedChat.user2 : selectedChat.user1}
                isCurrentUser={false}
                online={selectedChat.other_user_online}
                onClose={() => setSelectedChat(null)}
                onDeleteChat={handleDeleteChat}
              />
            )}
            {!selectedChat && (
              <ProfilePanel 
                user={currentUser} 
                isCurrentUser={true} 
                onClose={() => setShowProfile(false)}
                onLogout={onLogout}
                onSettings={() => setShowSettings(true)}
              />
            )}
          </div>
        )
      }
    />
  );
};
