import axios from 'axios';

// Always use relative paths - nginx will route appropriately
// In dev: Vite dev server handles routing
// In Docker: nginx at port 80 routes to backend/frontend
const API_BASE = '/api';

console.log('API_BASE:', API_BASE);

const api = axios.create({
  baseURL: API_BASE,
});

// Add request interceptor to ensure token is always set
api.interceptors.request.use(
  (config) => {
    // Always try to get fresh token from localStorage
    const token = localStorage.getItem('auth_token');
    console.log(`[API] Making ${config.method?.toUpperCase()} request to ${config.url}`);
    console.log(`[API] Token from localStorage:`, token ? `${token.substring(0, 20)}...` : 'NULL');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
      console.log(`[API] Authorization header set`);
    } else {
      console.warn(`[API] NO TOKEN FOUND - request will fail with 401`);
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Add response interceptor to handle 401 errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Token expired or invalid - clear auth
      const token = localStorage.getItem('auth_token');
      if (token) {
        // Only clear and reload if we actually had a token
        localStorage.removeItem('auth_token');
        delete api.defaults.headers.common['Authorization'];
        // Don't reload immediately - let the component handle it
        // This prevents infinite loops
        console.log('Token expired or invalid, clearing auth');
      }
    }
    return Promise.reject(error);
  }
);

export interface User {
  id: number;
  username: string;
  email?: string;
  created_at: string;
}

export interface Chat {
  id: number;
  user1?: User;
  user2?: User;
  name?: string;
  description?: string;
  is_group?: boolean;
  creator_id?: number;
  created_at: string;
  last_message?: Message;
  unread_count?: number;
  other_user_online?: boolean;
}

export interface GroupChat {
  id: number;
  name: string;
  description?: string;
  is_group: boolean;
  creator_id: number;
  created_at: string;
  member_count: number;
  last_message?: Message;
}

export interface Message {
  id: number;
  chat_id: number;
  sender_id: number;
  content: string;
  is_read: boolean;
  created_at: string;
  sender: User;
}

export interface ChatDetail extends Chat {
  messages: Message[];
}

export interface Token {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

class ApiClient {
  private token: string | null = null;
  private refreshToken: string | null = null;
  private isRefreshing = false;
  private refreshQueue: Array<() => void> = [];

  constructor() {
    console.log('[ApiClient] Constructor - calling loadToken()');
    this.loadToken();
    console.log('[ApiClient] Constructor complete, token:', this.token ? `${this.token.substring(0, 20)}...` : 'NULL');
  }

  private loadToken() {
    console.log('[ApiClient] loadToken() called');
    const stored = localStorage.getItem('auth_token');
    const storedRefresh = localStorage.getItem('refresh_token');
    console.log('[ApiClient] localStorage.getItem("auth_token"):', stored ? `${stored.substring(0, 20)}...` : 'NULL');
    console.log('[ApiClient] localStorage.getItem("refresh_token"):', storedRefresh ? `${storedRefresh.substring(0, 20)}...` : 'NULL');
    
    if (stored) {
      this.token = stored;
      this.refreshToken = storedRefresh;
      api.defaults.headers.common['Authorization'] = `Bearer ${stored}`;
      console.log('[ApiClient] Token loaded from localStorage and header set');
    } else {
      this.token = null;
      this.refreshToken = null;
      delete api.defaults.headers.common['Authorization'];
      console.log('[ApiClient] No token in localStorage');
    }
  }

  private async refreshAccessToken(): Promise<boolean> {
    if (this.isRefreshing || !this.refreshToken) {
      return false;
    }

    this.isRefreshing = true;
    console.log('[ApiClient] Attempting to refresh access token');

    try {
      const response = await api.post('/auth/refresh', {
        refresh_token: this.refreshToken
      });
      (response.config as any).skipAuthRefresh = true; // Prevent infinite loop

      if (response.data.access_token) {
        this.setToken(response.data.access_token);
        if (response.data.refresh_token) {
          this.refreshToken = response.data.refresh_token;
          localStorage.setItem('refresh_token', response.data.refresh_token);
        }
        console.log('[ApiClient] Token refreshed successfully');
        
        // Process queued requests
        this.refreshQueue.forEach(callback => callback());
        this.refreshQueue = [];
        
        return true;
      }
    } catch (error) {
      console.error('[ApiClient] Token refresh failed:', error);
      this.clearTokens();
      return false;
    } finally {
      this.isRefreshing = false;
    }

    return false;
  }

  private queueRequest(callback: () => void) {
    console.log('[ApiClient] Queuing request during token refresh');
    this.refreshQueue.push(callback);
  }

  private clearTokens() {
    this.token = null;
    this.refreshToken = null;
    localStorage.removeItem('auth_token');
    localStorage.removeItem('refresh_token');
    delete api.defaults.headers.common['Authorization'];
  }

  public setToken(token: string) {
    console.log('[ApiClient] setToken() called with token:', token.substring(0, 20) + '...');
    this.token = token;
    localStorage.setItem('auth_token', token);
    api.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    console.log('[ApiClient] Token saved to localStorage and header set');
  }

  public logout() {
    console.log('[ApiClient] logout() called');
    this.clearTokens();
  }

  async register(username: string, password: string, email?: string): Promise<Token> {
    try {
      const response = await api.post<Token>('/auth/register', {
        username,
        password,
        email: email && email.trim() ? email : undefined,
      });
      console.log('Register response:', response.data);
      if (response.data && response.data.access_token) {
        this.setToken(response.data.access_token);
        if (response.data.refresh_token) {
          this.refreshToken = response.data.refresh_token;
          localStorage.setItem('refresh_token', response.data.refresh_token);
        }
        console.log('Registration successful, token saved');
        return response.data;
      } else {
        console.error('No token in response:', response.data);
        throw new Error('No token received from server');
      }
    } catch (error: any) {
      console.error('Registration error:', error);
      if (error.response) {
        console.error('Response status:', error.response.status);
        console.error('Response data:', error.response.data);
      }
      throw error;
    }
  }

  async login(username: string, password: string): Promise<Token> {
    try {
      console.log(`[ApiClient] login() called for user: ${username}`);
      const response = await api.post<Token>('/auth/login', {
        username,
        password,
      });
      console.log('[ApiClient] login() response received:', response.data.access_token ? `${response.data.access_token.substring(0, 20)}...` : 'NO TOKEN');
      if (response.data && response.data.access_token) {
        this.setToken(response.data.access_token);
        if (response.data.refresh_token) {
          this.refreshToken = response.data.refresh_token;
          localStorage.setItem('refresh_token', response.data.refresh_token);
        }
        console.log('[ApiClient] Login successful, token saved');
        return response.data;
      } else {
        throw new Error('No token received from server');
      }
    } catch (error: any) {
      console.error('[ApiClient] Login error:', error.message);
      throw error;
    }
  }

  async getMe(): Promise<User> {
    try {
      console.log('[ApiClient] getMe() called');
      console.log(`[ApiClient] Current token in memory: ${this.token ? this.token.substring(0, 20) : 'NULL'}...`);
      const response = await api.get<User>('/auth/me');
      console.log('[ApiClient] getMe() successful:', response.data);
      return response.data;
    } catch (error: any) {
      console.error('[ApiClient] getMe() error:', error.message);
      if (error.response?.status === 401) {
        console.warn('[ApiClient] Got 401, logging out');
        this.logout();
      }
      throw error;
    }
  }

  async getChats(): Promise<Chat[]> {
    try {
      const response = await api.get<Chat[]>('/chats');
      const data = response.data;
      // Ensure we always return an array
      return Array.isArray(data) ? data : [];
    } catch (error) {
      console.error('Error fetching chats:', error);
      throw error;
    }
  }

  async getChat(chatId: number): Promise<ChatDetail> {
    const response = await api.get<ChatDetail>(`/chats/${chatId}`);
    return response.data;
  }

  async createOrGetChat(userId: number): Promise<Chat> {
    const response = await api.post<Chat>(`/chats/${userId}`);
    return response.data;
  }

  async createGroupChat(groupData: {
    name: string;
    description?: string;
    is_group: boolean;
    member_ids?: number[];
  }): Promise<GroupChat> {
    const response = await api.post<GroupChat>('/chats', groupData);
    return response.data;
  }

  async markChatAsRead(chatId: number): Promise<{ status: string; messages_marked_read: boolean }> {
    const response = await api.post(`/chats/${chatId}/read`);
    return response.data;
  }

  async clearChatMessages(chatId: number): Promise<{ status: string; messages_cleared: boolean }> {
    const response = await api.delete(`/chats/${chatId}/messages`);
    return response.data;
  }

  async sendMessage(chatId: number, content: string): Promise<Message> {
    const response = await api.post<Message>(`/chats/${chatId}/messages`, {
      content
    });
    return response.data;
  }

  async getUnreadCount(chatId: number): Promise<{ unread_count: number }> {
    const response = await api.get(`/chats/${chatId}/unread-count`);
    return response.data;
  }

  async searchUsers(query: string): Promise<User[]> {
    if (!query.trim()) return [];
    const response = await api.get<User[]>('/users/search', {
      params: { q: query }
    });
    return response.data;
  }

  getToken(): string | null {
    return this.token;
  }

  isAuthenticated(): boolean {
    // Check both internal token and localStorage
    const stored = localStorage.getItem('auth_token');
    if (stored && stored !== this.token) {
      // Sync token if it exists in localStorage but not in memory
      this.token = stored;
      api.defaults.headers.common['Authorization'] = `Bearer ${stored}`;
    }
    return !!(this.token || stored);
  }
}

// Add axios interceptor for automatic token refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // If error is 401 and we haven't tried refreshing yet
    if (error.response?.status === 401 && !originalRequest._retry && !(originalRequest as any).skipAuthRefresh) {
      originalRequest._retry = true;

      console.log('[ApiClient] Got 401, attempting token refresh');
      
      // Try to refresh the token
      const refreshed = await (apiClient as any).refreshAccessToken();
      
      if (refreshed) {
        console.log('[ApiClient] Token refresh successful, retrying original request');
        // Retry the original request with new token
        originalRequest.headers.Authorization = `Bearer ${(apiClient as any).token}`;
        return api(originalRequest);
      } else {
        console.log('[ApiClient] Token refresh failed, logging out');
        // Refresh failed, logout user
        (apiClient as any).clearTokens();
        window.location.href = '/auth';
      }
    }

    return Promise.reject(error);
  }
);

export const apiClient = new ApiClient();
