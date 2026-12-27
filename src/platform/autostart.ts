import { invoke } from '@tauri-apps/api/core';
import { isTauri } from './runtime';

export interface AutostartCapabilities {
  platform: string;
  supported: boolean;
  enabled: boolean;
  mechanism?: string;
  location?: string;
  reason?: string;
}

const browserCapabilities: AutostartCapabilities = {
  platform: typeof navigator === 'undefined' ? 'browser' : navigator.platform,
  supported: false,
  enabled: false,
  reason: '浏览器预览不会修改系统自动启动设置',
};

export const getAutostartCapabilities = async (): Promise<AutostartCapabilities> => {
  if (!isTauri()) return browserCapabilities;
  return invoke<AutostartCapabilities>('get_autostart_capabilities');
};

export const setAutostart = async (enabled: boolean): Promise<AutostartCapabilities> => {
  if (!isTauri()) throw new Error(browserCapabilities.reason);
  return invoke<AutostartCapabilities>('set_autostart', { enabled });
};
