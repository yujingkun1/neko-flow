import { getMousePosition, getPlatformSnapshot } from '../platform/runtime';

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
  let previousIdleSeconds: number | undefined;
  let previousMouse: { x: number; y: number } | undefined;
  const onInput = () => { inputEvents = Math.min(10_000, inputEvents + 1); };
  const onMouse = () => { mouseEvents = Math.min(10_000, mouseEvents + 1); };
  const sample = async () => {
    const platform = await getPlatformSnapshot();
    const idleSeconds = platform.idleSeconds ?? 0;
    let globalInputEvents = 0;
    let globalMouseEvents = 0;
    if (platform.isDesktopShell) {
      const pointer = await getMousePosition();
      if (pointer.available) {
        if (previousMouse) {
          const distance = Math.hypot(pointer.x - previousMouse.x, pointer.y - previousMouse.y);
          globalMouseEvents = Math.min(2_000, Math.round(distance / 12));
        }
        previousMouse = { x: pointer.x, y: pointer.y };
      }
      if (previousIdleSeconds !== undefined && idleSeconds < previousIdleSeconds) {
        globalInputEvents = Math.min(2_000, Math.round((previousIdleSeconds - idleSeconds) * 2));
      }
      previousIdleSeconds = idleSeconds;
    }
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
      inputEvents: inputEvents + globalInputEvents,
      mouseEvents: mouseEvents + globalMouseEvents,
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
