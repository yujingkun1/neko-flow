import { getPlatformSnapshot, PlatformSnapshot } from '../platform/runtime';

export interface ActivitySample {
  timestamp: string;
  appName: string;
  isActive: boolean;
}

export const createActivitySampler = (onSample: (sample: ActivitySample) => void) => {
  let timer: number | undefined;
  let lastPlatform: PlatformSnapshot | undefined;

  const sample = async () => {
    const platform = lastPlatform ?? (lastPlatform = await getPlatformSnapshot());
    // The desktop shell keeps sampling while its dashboard is behind another app.
    // Browser previews still use visibility and focus as a safe activity signal.
    const isActive = platform.isDesktopShell || typeof document === 'undefined'
      ? true
      : document.visibilityState === 'visible' && document.hasFocus();
    onSample({
      timestamp: new Date().toISOString(),
      appName: platform.activeApp ?? (platform.isDesktopShell ? '当前应用' : '浏览器会话'),
      isActive,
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
