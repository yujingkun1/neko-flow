import { invoke } from '@tauri-apps/api/core';
import { ActivityAggregate, getDateKey } from '../core/domain';

export interface PlatformSnapshot {
  platform: string;
  arch: string;
  isDesktopShell: boolean;
  activeApp?: string;
  activeWindow?: string;
  idleSeconds?: number;
}

export interface ActivitySampleInput {
  dateKey: string;
  sampledAt: string;
  startHour: number;
  appName: string;
  seconds: number;
  active: boolean;
}

export const isTauri = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export const getPlatformSnapshot = async (): Promise<PlatformSnapshot> => {
  const browserPlatform = typeof navigator === 'undefined' ? 'unknown' : navigator.platform;
  if (!isTauri()) {
    return { platform: browserPlatform, arch: 'browser', isDesktopShell: false, idleSeconds: 0 };
  }
  try {
    return await invoke<PlatformSnapshot>('get_platform_snapshot');
  } catch {
    return { platform: browserPlatform, arch: 'unknown', isDesktopShell: true, idleSeconds: undefined };
  }
};

export const getActivitySnapshot = async (dateKey = getDateKey()): Promise<ActivityAggregate | undefined> => {
  if (!isTauri()) return undefined;
  try {
    return await invoke<ActivityAggregate>('get_activity_snapshot', { dateKey });
  } catch {
    return undefined;
  }
};

export const persistActivitySample = async (sample: ActivitySampleInput): Promise<ActivityAggregate | undefined> => {
  if (!isTauri()) return undefined;
  try {
    return await invoke<ActivityAggregate>('record_activity_sample', { sample });
  } catch {
    return undefined;
  }
};


export const openCompanionWindow = async (): Promise<void> => {
  if (isTauri()) {
    try {
      const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      const existing = await WebviewWindow.getByLabel('companion');
      if (existing) {
        await existing.show();
        await existing.setFocus();
        return;
      }
      const companion = new WebviewWindow('companion', {
        url: 'index.html#companion',
        title: 'Neko Flow Companion',
        width: 330,
        height: 420,
        minWidth: 300,
        minHeight: 390,
        decorations: false,
        transparent: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
      });
      await new Promise<void>((resolve) => {
        companion.once('tauri://created', () => resolve());
        companion.once('tauri://error', () => resolve());
      });
    } catch {
      // The dashboard remains usable when the desktop window API is unavailable.
    }
    return;
  }
  window.open(`${window.location.pathname}#companion`, 'neko-flow-companion', 'popup,width=330,height=420');
};

export const closeCompanionWindow = async (): Promise<void> => {
  if (isTauri()) {
    try {
      const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      const existing = await WebviewWindow.getByLabel('companion');
      if (existing) await existing.close();
    } catch {
      // The dashboard remains usable when the desktop window API is unavailable.
    }
    return;
  }
  if (window.name === 'neko-flow-companion') window.close();
};
