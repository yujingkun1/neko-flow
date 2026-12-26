import { getPlatformSnapshot } from '../platform/runtime';

export interface ActivitySample {
  timestamp: string;
  appName: string;
  windowTitle?: string;
  isActive: boolean;
  isDesktopShell: boolean;
  idleSeconds: number;
  inputEvents: number;
  mouseEvents: number;
}

export const IDLE_THRESHOLD_SECONDS = 120;

export const createActivitySampler = (onSample: (sample: ActivitySample) => void) => {
  let timer: number | undefined;
  let inputEvents = 0;
  let mouseEvents = 0;
  const onInput = () => { inputEvents = Math.min(10_000, inputEvents + 1); };
  const onMouse = () => { mouseEvents = Math.min(10_000, mouseEvents + 1); };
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
      windowTitle: platform.activeWindow,
      isActive,
      isDesktopShell: platform.isDesktopShell,
      idleSeconds,
      inputEvents,
      mouseEvents,
    });
    inputEvents = 0;
    mouseEvents = 0;
  };

  return {
    start: () => {
      if (typeof document !== 'undefined') {
        document.addEventListener('keydown', onInput, { passive: true });
        document.addEventListener('pointerdown', onMouse, { passive: true });
        document.addEventListener('pointermove', onMouse, { passive: true });
        document.addEventListener('wheel', onMouse, { passive: true });
      }
      void sample();
      timer = window.setInterval(() => void sample(), 15000);
    },
    stop: () => {
      if (timer) window.clearInterval(timer);
      timer = undefined;
      if (typeof document !== 'undefined') {
        document.removeEventListener('keydown', onInput);
        document.removeEventListener('pointerdown', onMouse);
        document.removeEventListener('pointermove', onMouse);
        document.removeEventListener('wheel', onMouse);
      }
    },
  };
};
