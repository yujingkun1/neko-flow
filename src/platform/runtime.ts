import { invoke } from '@tauri-apps/api/core';
import type { LogicalPosition, PhysicalPosition, Position } from '@tauri-apps/api/dpi';
import { ActivityAggregate, getDateKey } from '../core/domain';

const COMPANION_POSITION_KEY = 'neko-flow/companion-position';
let companionMoveUnlisten: (() => void) | undefined;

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

type CompanionWindowHandle = {
  setPosition: (position: LogicalPosition | PhysicalPosition | Position) => Promise<void>;
  onMoved: (handler: (event: { payload: { x: number; y: number } }) => void) => Promise<() => void>;
};

const rememberCompanionPosition = async (companion: CompanionWindowHandle): Promise<void> => {
  try {
    const saved = typeof window === 'undefined' ? undefined : window.localStorage.getItem(COMPANION_POSITION_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as { x?: number; y?: number };
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        const { PhysicalPosition } = await import('@tauri-apps/api/dpi');
        await companion.setPosition(new PhysicalPosition(parsed.x, parsed.y));
      }
    }
  } catch {
    // A missing or invalid saved position should fall back to the platform default.
  }
  if (companionMoveUnlisten || typeof window === 'undefined') return;
  companionMoveUnlisten = await companion.onMoved(({ payload }) => {
    window.localStorage.setItem(COMPANION_POSITION_KEY, JSON.stringify(payload));
  });
};


export const openCompanionWindow = async (): Promise<boolean> => {
  if (isTauri()) {
    try {
      const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      const existing = (await WebviewWindow.getAll()).find((window) => window.label === 'companion');
      if (existing) {
        await rememberCompanionPosition(existing);
        await existing.show();
        await existing.setFocus();
        return true;
      }
      const companion = new WebviewWindow('companion', {
        url: 'index.html#companion',
        title: 'Neko Flow Companion',
        width: 280,
        height: 360,
        minWidth: 250,
        minHeight: 320,
        decorations: false,
        transparent: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
      });
      return await new Promise<boolean>((resolve) => {
        companion.once('tauri://created', () => {
          void rememberCompanionPosition(companion);
          resolve(true);
        });
        companion.once('tauri://error', () => resolve(false));
      });
    } catch (error) {
      console.error('Unable to open companion window', error);
      return false;
    }
  }
  return Boolean(window.open(`${window.location.pathname}#companion`, 'neko-flow-companion', 'popup,width=280,height=360'));
};

export const openDashboardWindow = async (): Promise<boolean> => {
  if (isTauri()) {
    try {
      const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      const main = (await WebviewWindow.getAll()).find((window) => window.label === 'main');
      if (main) {
        await main.show();
        await main.setFocus();
        return true;
      }
    } catch (error) {
      console.error('Unable to focus main dashboard', error);
    }
    return false;
  }
  return Boolean(window.open(window.location.pathname, '_blank', 'noopener,noreferrer'));
};

export const closeCompanionWindow = async (): Promise<void> => {
  if (isTauri()) {
    try {
      const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      const existing = (await WebviewWindow.getAll()).find((window) => window.label === 'companion');
      if (existing) {
        await existing.close();
        companionMoveUnlisten?.();
        companionMoveUnlisten = undefined;
      }
    } catch (error) {
      console.error('Unable to close companion window', error);
    }
    return;
  }
  if (window.name === 'neko-flow-companion') window.close();
};
