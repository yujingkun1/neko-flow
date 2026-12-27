import { invoke } from '@tauri-apps/api/core';
import { isTauri } from '../platform/runtime';

export type RichPresenceProvider = 'discord' | 'steam';

export interface RichPresenceStatus {
  provider: RichPresenceProvider;
  available: boolean;
  configured: boolean;
  message: string;
}

export interface RichPresencePayload {
  details: string;
  state: string;
  startedAt?: number;
}

const PRESENCE_ENABLED_KEY = 'neko-flow/rich-presence-enabled/v1';

export function isRichPresenceEnabled(provider: RichPresenceProvider): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = JSON.parse(window.localStorage.getItem(PRESENCE_ENABLED_KEY) ?? '{}') as Record<string, boolean>;
    return raw[provider] === true;
  } catch {
    return false;
  }
}

export function setRichPresenceEnabled(provider: RichPresenceProvider, enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = JSON.parse(window.localStorage.getItem(PRESENCE_ENABLED_KEY) ?? '{}') as Record<string, boolean>;
    raw[provider] = enabled;
    window.localStorage.setItem(PRESENCE_ENABLED_KEY, JSON.stringify(raw));
  } catch {
    // Optional presence should never interrupt local focus tracking.
  }
}

export async function getRichPresenceStatus(provider: RichPresenceProvider): Promise<RichPresenceStatus> {
  if (!isTauri()) return { provider, available: false, configured: false, message: '浏览器预览不连接桌面客户端' };
  try {
    return await invoke<RichPresenceStatus>('get_rich_presence_status', { provider });
  } catch {
    return { provider, available: false, configured: false, message: '当前桌面壳未提供状态桥接' };
  }
}

export async function publishRichPresence(provider: RichPresenceProvider, payload: RichPresencePayload): Promise<RichPresenceStatus> {
  if (!isTauri()) return { provider, available: false, configured: false, message: '浏览器预览不连接桌面客户端' };
  try {
    return await invoke<RichPresenceStatus>('publish_rich_presence', {
      provider,
      details: payload.details,
      state: payload.state,
      startedAt: payload.startedAt,
    });
  } catch {
    return { provider, available: false, configured: false, message: '状态发布失败，请确认客户端已启动' };
  }
}

