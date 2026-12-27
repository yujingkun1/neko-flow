import { getBrowserDomain, getKeyboardStats, getMousePosition, getPlatformSnapshot } from '../platform/runtime';

export interface ActivitySample {
  timestamp: string;
  appName: string;
  windowTitle?: string;
  /** A privacy-safe hostname inferred from a browser window title when tracking is enabled. */
  siteDomain?: string;
  isActive: boolean;
  isDesktopShell: boolean;
  idleSeconds: number;
  inputEvents: number;
  mouseEvents: number;
}

export const IDLE_THRESHOLD_SECONDS = 120;

const BROWSER_APPS = /(?:chrome|chromium|firefox|safari|edge|brave|arc|opera|vivaldi|浏览器)/i;
const COMMON_TLDS = /\.(?:com|org|net|io|ai|dev|app|co|me|cn|jp|de|fr|uk|xyz)(?::\d+)?$/i;

/**
 * Extract only a hostname from a browser title. We never persist the URL path,
 * query, or fragment. Browser titles differ by locale, so the final segment is
 * treated as a candidate only when it looks like a hostname.
 */
export const extractSiteDomain = (windowTitle: string | undefined, appName: string | undefined): string | undefined => {
  if (!windowTitle || !appName || !BROWSER_APPS.test(appName)) return undefined;
  const candidates = windowTitle
    .split(/\s+[-—|·•]\s+/)
    .map((value) => value.trim().replace(/^https?:\/\//i, '').split(/[/?#\s]/, 1)[0])
    .filter((value) => value.includes('.') && COMMON_TLDS.test(value));
  const candidate = candidates.at(-1)?.toLowerCase().replace(/^www\./, '').replace(/:\d+$/, '');
  if (!candidate || candidate.length > 253 || candidate.includes('..')) return undefined;
  return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(candidate) ? candidate : undefined;
};

export const createActivitySampler = (onSample: (sample: ActivitySample) => void) => {
  let timer: number | undefined;
  let inputEvents = 0;
  let mouseEvents = 0;
  let previousMouse: { x: number; y: number } | undefined;
  let previousKeyboardCount: number | undefined;
  const onInput = () => { inputEvents = Math.min(10_000, inputEvents + 1); };
  const onMouse = () => { mouseEvents = Math.min(10_000, mouseEvents + 1); };
  const sample = async () => {
    const platform = await getPlatformSnapshot();
    const browserDomain = platform.isDesktopShell ? await getBrowserDomain() : undefined;
    const idleSeconds = platform.idleSeconds ?? 0;
    let globalInputEvents = 0;
    let globalMouseEvents = 0;
    let globalKeyboardAvailable = false;
    if (platform.isDesktopShell) {
      const keyboard = await getKeyboardStats();
      if (keyboard.available && typeof keyboard.eventCount === 'number') {
        globalKeyboardAvailable = true;
        if (previousKeyboardCount !== undefined && keyboard.eventCount >= previousKeyboardCount) {
          globalInputEvents = Math.min(2_000, keyboard.eventCount - previousKeyboardCount);
        }
        previousKeyboardCount = keyboard.eventCount;
      } else {
        previousKeyboardCount = undefined;
      }
      const pointer = await getMousePosition();
      if (pointer.available) {
        if (previousMouse) {
          const distance = Math.hypot(pointer.x - previousMouse.x, pointer.y - previousMouse.y);
          globalMouseEvents = Math.min(2_000, Math.round(distance / 12));
        }
        previousMouse = { x: pointer.x, y: pointer.y };
      }
    }
    // The desktop shell keeps sampling while its dashboard is behind another app.
    // Native idle time pauses records after two minutes without keyboard or mouse input.
    // Browser previews still use visibility and focus as a safe activity signal.
    const isActive = platform.isDesktopShell
      ? idleSeconds < IDLE_THRESHOLD_SECONDS
      : typeof document === 'undefined'
      ? true
      : document.visibilityState === 'visible' && document.hasFocus();
    const appName = isActive ? (platform.activeApp ?? (platform.isDesktopShell ? '当前应用' : '浏览器会话')) : '离开桌面';
    const bridgeDomain = browserDomain?.updatedAt && Date.now() - browserDomain.updatedAt < 60_000
      ? browserDomain.domain
      : undefined;
    onSample({
      timestamp: new Date().toISOString(),
      appName,
      windowTitle: platform.activeWindow,
      siteDomain: isActive
        ? (bridgeDomain && BROWSER_APPS.test(platform.activeApp ?? '')
          ? bridgeDomain
          : extractSiteDomain(platform.activeWindow, platform.activeApp))
        : undefined,
      isActive,
      isDesktopShell: platform.isDesktopShell,
      idleSeconds,
      inputEvents: globalKeyboardAvailable ? globalInputEvents : inputEvents,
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
