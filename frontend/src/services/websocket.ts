export class WebSocketClient {
  private ws: WebSocket | null = null;
  private url: string;
  private token: string;
  private messageHandlers: ((data: any) => void)[] = [];
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  private isIntentionallyClosed = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private baseReconnectDelay = 1000; // 1 second
  private currentChatId: number | null = null;
  private errorHandlers: ((error: any) => void)[] = [];
  private connectionStateHandlers: ((connected: boolean) => void)[] = [];
  
  // Heartbeat and queue functionality
  private heartbeatInterval: number | null = null;
  private heartbeatTimeout: number | null = null;
  private messageQueue: any[] = [];
  private isOnline = false;
  private readonly HEARTBEAT_INTERVAL = 30000; // 30 seconds
  private readonly HEARTBEAT_TIMEOUT = 10000; // 10 seconds timeout

  constructor(baseUrl: string, token: string) {
    this.url = baseUrl;
    this.token = token;
  }

  connect(chatId: number): Promise<void> {
    return new Promise((resolve, reject) => {
      this.currentChatId = chatId;
      
      try {
        // Use notifications endpoint for chat_id 0 (global notifications)
        const endpoint = chatId === 0 ? 'notifications' : `chat/${chatId}`;
        const wsUrl = `${this.url}/ws/${endpoint}?token=${encodeURIComponent(this.token)}`;
        console.log('Attempting WebSocket connection to:', wsUrl.replace(this.token, '[TOKEN]'));
        
        this.ws = new WebSocket(wsUrl);

        // Set a timeout to reject if connection takes too long
        const connectionTimeout = setTimeout(() => {
          if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
            const error = new Error('WebSocket connection timeout');
            this.notifyError(error);
            reject(error);
          }
        }, 10000); // 10 second timeout

        this.ws.onopen = () => {
          clearTimeout(connectionTimeout);
          const endpoint = this.currentChatId === 0 ? 'notifications' : `chat/${this.currentChatId}`;
          console.log('WebSocket connected successfully to', endpoint);
          this.reconnectAttempts = 0; // Reset attempts on successful connection
          this.isOnline = true;
          this.notifyConnectionState(true);
          
          // Start heartbeat
          this.startHeartbeat();
          
          // Send queued messages
          this.flushMessageQueue();
          
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            
            // Handle heartbeat response
            if (data.type === 'pong') {
              this.handlePong();
              return;
            }
            
            this.messageHandlers.forEach(handler => handler(data));
          } catch (e) {
            console.error('Failed to parse message:', e);
            this.notifyError(e);
          }
        };

        this.ws.onerror = (error) => {
          clearTimeout(connectionTimeout);
          console.error('WebSocket error:', error);
          this.notifyError(error);
          reject(error);
        };

        this.ws.onclose = () => {
          clearTimeout(connectionTimeout);
          console.log('WebSocket disconnected');
          this.isOnline = false;
          this.notifyConnectionState(false);
          
          // Stop heartbeat
          this.stopHeartbeat();
          
          if (!this.isIntentionallyClosed && this.currentChatId) {
            // Attempt to reconnect with exponential backoff
            this.scheduleReconnect(this.currentChatId);
          }
        };
      } catch (error) {
        console.error('WebSocket initialization error:', error);
        this.notifyError(error);
        reject(error);
      }
    });
  }

  private scheduleReconnect(chatId: number): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('Max reconnection attempts reached');
      const error = new Error('Could not reconnect after multiple attempts');
      this.notifyError(error);
      return;
    }

    this.reconnectAttempts++;
    // Exponential backoff: 1s, 2s, 4s, 8s, etc. (capped at 30s)
    const delay = Math.min(
      this.baseReconnectDelay * Math.pow(2, this.reconnectAttempts - 1),
      30000
    );

    console.log(
      `Reconnecting... (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts}) in ${delay}ms`
    );

    this.reconnectTimeout = setTimeout(() => {
      if (this.currentChatId) {
        this.connect(this.currentChatId).catch((err) => {
          console.error('Reconnection failed:', err);
        });
      }
    }, delay);
  }

  disconnect() {
    this.isIntentionallyClosed = true;
    this.currentChatId = null;
    this.isOnline = false;
    
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
    }
    
    // Stop heartbeat
    this.stopHeartbeat();
    
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    
    this.notifyConnectionState(false);
  }

  send(message: any) {
    if (this.isOnline && this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(message));
      } catch (error) {
        console.error('Failed to send message:', error);
        this.notifyError(error);
        // Queue message for retry
        this.queueMessage(message);
      }
    } else {
      console.log('WebSocket offline, queuing message');
      this.queueMessage(message);
    }
  }

  private queueMessage(message: any) {
    this.messageQueue.push(message);
    // Limit queue size to prevent memory issues
    if (this.messageQueue.length > 100) {
      this.messageQueue.shift(); // Remove oldest message
    }
  }

  private flushMessageQueue() {
    while (this.messageQueue.length > 0 && this.isOnline) {
      const message = this.messageQueue.shift();
      this.send(message);
    }
  }

  private startHeartbeat() {
    this.stopHeartbeat(); // Clear any existing heartbeat
    
    this.heartbeatInterval = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        // Send ping
        this.ws.send(JSON.stringify({ type: 'ping' }));
        
        // Set timeout for pong response
        this.heartbeatTimeout = window.setTimeout(() => {
          console.warn('Heartbeat timeout - connection may be lost');
          this.isOnline = false;
          this.notifyConnectionState(false);
          
          // Force reconnection
          if (this.ws) {
            this.ws.close();
          }
        }, this.HEARTBEAT_TIMEOUT);
      }
    }, this.HEARTBEAT_INTERVAL);
  }

  private stopHeartbeat() {
    if (this.heartbeatInterval) {
      window.clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    
    if (this.heartbeatTimeout) {
      window.clearTimeout(this.heartbeatTimeout);
      this.heartbeatTimeout = null;
    }
  }

  private handlePong() {
    if (this.heartbeatTimeout) {
      window.clearTimeout(this.heartbeatTimeout);
      this.heartbeatTimeout = null;
    }
    
    if (!this.isOnline) {
      console.log('Connection restored via heartbeat');
      this.isOnline = true;
      this.notifyConnectionState(true);
      this.flushMessageQueue();
    }
  }

  onMessage(handler: (data: any) => void) {
    this.messageHandlers.push(handler);
  }

  onError(handler: (error: any) => void) {
    this.errorHandlers.push(handler);
  }

  onConnectionStateChange(handler: (connected: boolean) => void) {
    this.connectionStateHandlers.push(handler);
  }

  private notifyError(error: any): void {
    this.errorHandlers.forEach(handler => {
      try {
        handler(error);
      } catch (e) {
        console.error('Error in error handler:', e);
      }
    });
  }

  private notifyConnectionState(connected: boolean): void {
    this.connectionStateHandlers.forEach(handler => {
      try {
        handler(connected);
      } catch (e) {
        console.error('Error in connection state handler:', e);
      }
    });
  }

  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN && this.isOnline;
  }

  getConnectionState(): {
    connected: boolean;
    online: boolean;
    readyState: number | null;
    queuedMessages: number;
    reconnectAttempts: number;
  } {
    return {
      connected: this.isConnected(),
      online: this.isOnline,
      readyState: this.ws?.readyState ?? null,
      queuedMessages: this.messageQueue.length,
      reconnectAttempts: this.reconnectAttempts
    };
  }
}

export function createWebSocketUrl(baseUrl: string): string {
  // Convert http/https to ws/wss
  // Check for https:// first, then http://
  if (baseUrl.startsWith('https://')) {
    return baseUrl.replace(/^https:\/\//, 'wss://');
  }
  return baseUrl.replace(/^http:\/\//, 'ws://');
}
