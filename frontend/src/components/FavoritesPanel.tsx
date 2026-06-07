import React, { useState, useEffect } from 'react';
import { apiClient, User, Chat } from '../services/api';
import styles from './FavoritesPanel.module.css';

interface FavoritesPanelProps {
  currentUser: User;
  onChatSelect: (chat: Chat) => void;
}

interface FavoriteUser {
  user: User;
  addedAt: string;
}

export const FavoritesPanel: React.FC<FavoritesPanelProps> = ({
  currentUser,
  onChatSelect
}) => {
  const [favorites, setFavorites] = useState<FavoriteUser[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadFavorites();
  }, []);

  const loadFavorites = () => {
    try {
      setLoading(true);
      // Загружаем избранных из localStorage
      const stored = localStorage.getItem(`favorites_${currentUser.id}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        setFavorites(parsed);
      }
    } catch (error) {
      console.error('Failed to load favorites:', error);
    } finally {
      setLoading(false);
    }
  };

  const saveFavorites = (newFavorites: FavoriteUser[]) => {
    localStorage.setItem(`favorites_${currentUser.id}`, JSON.stringify(newFavorites));
    setFavorites(newFavorites);
  };

  const addToFavorites = async (user: User) => {
    const exists = favorites.some(fav => fav.user.id === user.id);
    if (!exists) {
      const newFavorite: FavoriteUser = {
        user,
        addedAt: new Date().toISOString()
      };
      saveFavorites([...favorites, newFavorite]);
    }
  };

  const removeFromFavorites = (userId: number) => {
    const newFavorites = favorites.filter(fav => fav.user.id !== userId);
    saveFavorites(newFavorites);
  };

  const startChatWithFavorite = async (user: User) => {
    try {
      const chat = await apiClient.createOrGetChat(user.id);
      onChatSelect(chat);
    } catch (error) {
      console.error('Failed to create chat:', error);
    }
  };

  const formatAddedDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    
    if (days === 0) {
      return 'Сегодня';
    } else if (days === 1) {
      return 'Вчера';
    } else if (days < 7) {
      return `${days}д назад`;
    } else {
      return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2>⭐ Избранное</h2>
      </div>

      <div className={styles.favoritesList}>
        {loading ? (
          <div className={styles.loading}>
            <div className={styles.spinner}>⟳</div>
            <p>Загрузка...</p>
          </div>
        ) : favorites.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>⭐</span>
            <p>Нет избранных контактов</p>
            <small>Добавляйте часто используемые контакты в избранное</small>
          </div>
        ) : (
          favorites.map((favorite) => (
            <div key={favorite.user.id} className={styles.favoriteItem}>
              <div className={styles.favoriteAvatar}>
                {favorite.user.username.charAt(0).toUpperCase()}
              </div>
              <div className={styles.favoriteInfo}>
                <div className={styles.favoriteName}>{favorite.user.username}</div>
                <div className={styles.favoriteEmail}>
                  {favorite.user.email || 'Нет email'}
                </div>
                <div className={styles.addedDate}>
                  Добавлен {formatAddedDate(favorite.addedAt)}
                </div>
              </div>
              <div className={styles.favoriteActions}>
                <button
                  onClick={() => startChatWithFavorite(favorite.user)}
                  className={styles.chatButton}
                  title="Начать чат"
                >
                  💬
                </button>
                <button
                  onClick={() => removeFromFavorites(favorite.user.id)}
                  className={styles.removeButton}
                  title="Удалить из избранного"
                >
                  ✕
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
