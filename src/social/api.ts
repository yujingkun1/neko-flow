export interface SocialUser {
  id: string;
  displayName: string;
  avatarSeed: string;
  focusStatus: 'idle' | 'running' | 'paused' | 'finished' | string;
  petLevel: number;
  petMood: string;
  todayFocusMinutes: number;
  lastSeenAt: string;
  online: boolean;
  pet: SocialPetState;
}

export interface SocialPetState {
  species: string;
  hunger: number;
  affection: number;
  energy: number;
  coins: number;
  action: string;
  actionAt?: string;
}

export interface FriendRequest {
  id: string;
  direction: 'incoming' | 'outgoing';
  status: 'pending';
  createdAt: string;
  user: Pick<SocialUser, 'id' | 'displayName' | 'avatarSeed'>;
}

export interface SocialInteraction {
  id: string;
  type: 'wave' | 'cheer' | 'gift' | 'poke' | string;
  message: string;
  createdAt: string;
  from: Pick<SocialUser, 'id' | 'displayName' | 'avatarSeed'>;
}

interface AuthResponse {
  token: string;
  expiresAt: string;
  user: SocialUser;
}

const TOKEN_KEY = 'neko-flow/social-token/v1';
const API_URL = (import.meta.env.VITE_SOCIAL_API_URL ?? 'https://47.108.196.102/neko-flow-social').replace(/\/$/, '');

export const socialApiConfigured = API_URL.length > 0;
export const loadSocialToken = (): string | undefined => window.localStorage.getItem(TOKEN_KEY) ?? undefined;
export const clearSocialToken = (): void => window.localStorage.removeItem(TOKEN_KEY);

const request = async <T>(path: string, options: RequestInit = {}): Promise<T> => {
  if (!socialApiConfigured) throw new Error('联机服务尚未配置');
  const token = loadSocialToken();
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `请求失败 ${response.status}`);
  return body as T;
};

export const createAnonymousUser = async (displayName: string): Promise<SocialUser> => {
  const response = await request<AuthResponse>('/v1/auth/anonymous', {
    method: 'POST',
    body: JSON.stringify({ displayName }),
  });
  window.localStorage.setItem(TOKEN_KEY, response.token);
  return response.user;
};

export const getMe = async (): Promise<SocialUser> => (await request<{ user: SocialUser }>('/v1/me')).user;
export const getFriends = async (): Promise<SocialUser[]> => (await request<{ friends: SocialUser[] }>('/v1/friends')).friends;
export const getFriendRequests = async (): Promise<FriendRequest[]> => (await request<{ requests: FriendRequest[] }>('/v1/friends/requests')).requests;
export const searchUsers = async (query: string): Promise<SocialUser[]> => (await request<{ users: SocialUser[] }>(`/v1/users/search?q=${encodeURIComponent(query)}`)).users;

export const sendPresence = async (input: { focusStatus: string; petLevel: number; petMood: string; todayFocusMinutes: number; petState?: Partial<SocialPetState> }): Promise<SocialUser> => (
  await request<{ user: SocialUser }>('/v1/presence', { method: 'POST', body: JSON.stringify(input) })
).user;

export const sendFriendRequest = async (userId: string): Promise<void> => {
  await request('/v1/friends/requests', { method: 'POST', body: JSON.stringify({ userId }) });
};

export const respondFriendRequest = async (requestId: string, action: 'accept' | 'decline'): Promise<void> => {
  await request(`/v1/friends/requests/${requestId}`, { method: 'POST', body: JSON.stringify({ action }) });
};

export const sendInteraction = async (toUserId: string, type: SocialInteraction['type']): Promise<void> => {
  await request('/v1/interactions', { method: 'POST', body: JSON.stringify({ toUserId, type }) });
};

export const getInteractions = async (): Promise<SocialInteraction[]> => (await request<{ interactions: SocialInteraction[] }>('/v1/interactions')).interactions;

export const openSocialEventStream = async (onEvent: (event: string, payload: unknown) => void, signal: AbortSignal): Promise<void> => {
  if (!socialApiConfigured) return;
  const token = loadSocialToken();
  if (!token) return;
  let retryDelay = 1_000;
  while (!signal.aborted) {
    try {
      const response = await fetch(`${API_URL}/v1/events`, { headers: { Authorization: `Bearer ${token}` }, signal });
      if (!response.ok || !response.body) throw new Error(`event stream ${response.status}`);
      retryDelay = 1_000;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (!signal.aborted) {
        const next = await reader.read();
        if (next.done) break;
        buffer += decoder.decode(next.value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';
        for (const frame of frames) {
          const event = frame.match(/^event: (.+)$/m)?.[1];
          const data = frame.match(/^data: (.+)$/m)?.[1];
          if (event && data) onEvent(event, JSON.parse(data));
        }
      }
    } catch (error) {
      if (signal.aborted) return;
    }
    if (signal.aborted) return;
    await new Promise<void>((resolve) => {
      const timer = window.setTimeout(resolve, retryDelay);
      signal.addEventListener('abort', () => { window.clearTimeout(timer); resolve(); }, { once: true });
    });
    retryDelay = Math.min(30_000, retryDelay * 2);
  }
};
