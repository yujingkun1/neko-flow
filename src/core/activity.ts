import { getPlatformSnapshot } from '../platform/runtime';

export interface ActivitySample {
  timestamp: string;
  appName: string;
  isActive: boolean;
  isDesktopShell: boolean;
  idleSeconds: number;
}

export const IDLE_THRESHOLD_SECONDS = 120;

export const createActivitySampler = (onSample: (sample: ActivitySample) => void) => {
  let timer: number | undefined;
  const sample = async () => {
    const platform = await getPlatformSnapshot();
    const idleSeconds = platform.idleSeconds ?? 0;
    // The desktop shell keeps sampling while its dashboard is behind another app.
    // Native idle time pauses records after two minutes without keyboard or mouse input.
    // Browser previews still use visibility and focus as a safe activity signal.
    const isActive = platform.isDesktopShell
      ? idleSeconds < IDLE_THRESHOLD_SECONDS
      : typeof document === 'undefined'
      ? true
      : document.visibilityState === 'visible' && document.hasFocus();
    onSample({
      timestamp: new Date().toISOString(),
      appName: isActive ? (platform.activeApp ?? (platform.isDesktopShell ? '当前应用' : '浏览器会话')) : '离开桌面',
      isActive,
      isDesktopShell: platform.isDesktopShell,
      idleSeconds,
    });
  };

  return {
    start: () => {
      void sample();
      timer = window.setInterval(() => void sample(), 15000);
    },
    stop: () => {
      if (timer) window.clearInterval(timer);
      timer = undefined;
    },
  };
};
