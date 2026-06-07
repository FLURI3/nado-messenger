/**
 * Notification Service - Handles real-time notifications via WebSocket
 * Connects to /ws/notifications endpoint for streaming notifications
 */

import { useCallback, useEffect, useRef } from 'react';

export interface Notification {
  type: 'message' | 'typing' | 'online' | 'offline' | 'system';
  title?: string;
  message?: string;
  data?: Record<string, any>;
  timestamp: number;
}

type NotificationHandler = (notification: Notification) => void;

class NotificationManager {
  private ws: WebSocket | null = null;
  private url: string = '';
  private token: string = '';
  private handlers: Set<NotificationHandler> = new Set();
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 10;
  private reconnectDelay: number = 1000;
  private isManuallyClosed: boolean = false;

  async connect(token: string): Promise<void> {
    if (this.ws?.readyState === WebSocket.OPEN) {
      return; // Already connected
    }

    this.token = token;
    this.isManuallyClosed = false;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.url = `${protocol}//${window.location.host}/ws/notifications?token=${token}`;

    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.url);

        this.ws.onopen = () => {
          console.log('[Notifications] Connected to WebSocket');
          this.reconnectAttempts = 0;
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            const notification: Notification = {
              type: data.type || 'system',
              title: data.title,
              message: data.message,
              data: data.data,
              timestamp: Date.now(),
            };

            // Broadcast to all handlers
            this.handlers.forEach((handler) => {
              try {
                handler(notification);
              } catch (err) {
                console.error('Error in notification handler:', err);
              }
            });
          } catch (err) {
            console.error('[Notifications] Error parsing message:', err);
          }
        };

        this.ws.onerror = (event) => {
          console.error('[Notifications] WebSocket error:', event);
          reject(new Error('WebSocket connection failed'));
        };

        this.ws.onclose = () => {
          console.log('[Notifications] WebSocket closed');
          if (!this.isManuallyClosed) {
            this.reconnect();
          }
        };
      } catch (err) {
        console.error('[Notifications] Connection error:', err);
        reject(err);
      }
    });
  }

  private reconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('[Notifications] Max reconnection attempts reached');
      return;
    }

    this.reconnectAttempts++;
    const delay = Math.min(
      this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1),
      30000 // Max 30 seconds
    );

    console.log(`[Notifications] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);

    setTimeout(() => {
      this.connect(this.token).catch((err) => {
        console.error('[Notifications] Reconnection failed:', err);
      });
    }, delay);
  }

  subscribe(handler: NotificationHandler): () => void {
    this.handlers.add(handler);

    // Return unsubscribe function
    return () => {
      this.handlers.delete(handler);
    };
  }

  sendAck(notificationId?: string): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type: 'ack',
        id: notificationId,
      }));
    }
  }

  disconnect(): void {
    this.isManuallyClosed = true;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }
}

// Singleton instance
const notificationManager = new NotificationManager();

/**
 * Hook to use notifications in React components
 */
export const useNotifications = () => {
  const handlersRef = useRef<Set<NotificationHandler>>(new Set());

  const subscribe = useCallback((handler: NotificationHandler) => {
    handlersRef.current.add(handler);
    return () => {
      handlersRef.current.delete(handler);
    };
  }, []);

  const listen = useCallback((callback: NotificationHandler) => {
    return notificationManager.subscribe(callback);
  }, []);

  return {
    subscribe,
    listen,
    isConnected: notificationManager.isConnected(),
  };
};

export default notificationManager;
