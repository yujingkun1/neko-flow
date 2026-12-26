import { invoke } from '@tauri-apps/api/core';

export interface PlatformSnapshot {
  platform: string;
  arch: string;
  isDesktopShell: boolean;
  activeApp?: string;
  activeWindow?: string;
}

export const isTauri = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export const getPlatformSnapshot = async (): Promise<PlatformSnapshot> => {
  const browserPlatform = typeof navigator === 'undefined' ? 'unknown' : navigator.platform;
  if (!isTauri()) {
    return { platform: browserPlatform, arch: 'browser', isDesktopShell: false };
  }
  try {
    return await invoke<PlatformSnapshot>('get_platform_snapshot');
  } catch {
    return { platform: browserPlatform, arch: 'unknown', isDesktopShell: true };
  }
};
