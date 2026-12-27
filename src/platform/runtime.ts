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

export interface TrackingCapabilities {
  keyboard: boolean;
  mouse: boolean;
  idle: boolean;
  activeWindow: boolean;
  browserDomain: boolean;
  keyboardSource?: string;
  keyboardReason?: string;
  source: string;
  reason?: string;
}

export interface KeyboardStatsSnapshot {
  available: boolean;
  eventCount?: number;
  source: string;
  inferred: boolean;
  reason?: string;
}

export interface BrowserDomainSnapshot {
  domain?: string;
  updatedAt?: number;
  available: boolean;
  source: string;
}

export interface BrowserBridgeInfo {
  port: number;
  tokenFile: string;
  configured: boolean;
  originHint: string;
}

export interface MousePositionSnapshot {
  x: number;
  y: number;
  available: boolean;
  source: string;
  reason?: string;
}

export interface ActivitySampleInput {
  dateKey: string;
  sampledAt: string;
  startHour: number;
  appName: string;
  seconds: number;
  active: boolean;
  siteDomain?: string;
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

export const getTrackingCapabilities = async (): Promise<TrackingCapabilities> => {
  if (!isTauri()) {
    return {
      keyboard: true,
      mouse: true,
      idle: false,
      activeWindow: false,
      browserDomain: false,
      source: 'browser',
      reason: '浏览器预览只能统计当前页面交互，无法读取系统级活动',
    };
  }
  try {
    return await invoke<TrackingCapabilities>('get_tracking_capabilities');
  } catch {
    return {
      keyboard: false,
      mouse: false,
      idle: false,
      activeWindow: false,
      browserDomain: false,
      source: 'unknown',
      reason: '平台追踪能力探测失败',
    };
  }
};

export const getKeyboardStats = async (): Promise<KeyboardStatsSnapshot> => {
  if (!isTauri()) return { available: false, source: 'browser', inferred: false, reason: '浏览器预览无法读取系统键盘事件' };
  try {
    return await invoke<KeyboardStatsSnapshot>('get_keyboard_stats');
  } catch {
    return { available: false, source: 'unknown', inferred: false, reason: '系统键盘统计桥接不可用' };
  }
};

export const getBrowserDomain = async (): Promise<BrowserDomainSnapshot> => {
  if (!isTauri()) return { available: false, source: 'browser' };
  try {
    return await invoke<BrowserDomainSnapshot>('get_browser_domain');
  } catch {
    return { available: false, source: 'bridge-unavailable' };
  }
};

export const getBrowserBridgeInfo = async (): Promise<BrowserBridgeInfo> => {
  if (!isTauri()) return { port: 17879, tokenFile: '', configured: false, originHint: 'chrome-extension://* or moz-extension://*' };
  try {
    return await invoke<BrowserBridgeInfo>('get_browser_bridge_info');
  } catch {
    return { port: 17879, tokenFile: '', configured: false, originHint: 'chrome-extension://* or moz-extension://*' };
  }
};

export const getMousePosition = async (): Promise<MousePositionSnapshot> => {
  if (!isTauri()) return { x: 0, y: 0, available: false, source: 'browser', reason: '浏览器预览无法读取系统鼠标位置' };
  try {
    return await invoke<MousePositionSnapshot>('get_mouse_position');
  } catch {
    return { x: 0, y: 0, available: false, source: 'unknown', reason: '系统鼠标位置桥接不可用' };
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
  outerSize: () => Promise<{ width: number; height: number }>;
  center: () => Promise<void>;
};

const rememberCompanionPosition = async (companion: CompanionWindowHandle): Promise<void> => {
  try {
    const saved = typeof window === 'undefined' ? undefined : window.localStorage.getItem(COMPANION_POSITION_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as { x?: number; y?: number };
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        const { availableMonitors } = await import('@tauri-apps/api/window');
        const monitors = await availableMonitors();
        const size = await companion.outerSize();
        const hasVisibleIntersection = monitors.some((monitor) => {
          const left = monitor.position.x;
          const top = monitor.position.y;
          const right = left + monitor.size.width;
          const bottom = top + monitor.size.height;
          return parsed.x! + Math.min(size.width, 280) > left && parsed.x! < right && parsed.y! + Math.min(size.height, 360) > top && parsed.y! < bottom;
        });
        if (hasVisibleIntersection) {
          const { PhysicalPosition } = await import('@tauri-apps/api/dpi');
          await companion.setPosition(new PhysicalPosition(parsed.x, parsed.y));
        } else {
          await companion.center();
        }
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
        await existing.unminimize().catch(() => undefined);
        await rememberCompanionPosition(existing);
        await existing.show();
        await existing.setFocus();
        return await existing.isVisible().catch(() => true);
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
          void (async () => {
            await rememberCompanionPosition(companion);
            await companion.show();
            await companion.setFocus();
            resolve(true);
          })();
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
        // Keep the static webview alive. Reusing a closed macOS webview can
        // return success while leaving a native window invisible.
        await existing.hide();
      }
    } catch (error) {
      console.error('Unable to close companion window', error);
    }
    return;
  }
  if (window.name === 'neko-flow-companion') window.close();
};
