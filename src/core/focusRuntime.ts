export type FocusMode = 'pomodoro' | 'countdown' | 'stopwatch';
export type SharedFocusStatus = 'idle' | 'running' | 'paused' | 'finished';
export type FocusPhase = 'focus' | 'break';

export interface SharedFocusRuntime {
  sessionId: string;
  mode: FocusMode;
  targetSeconds: number;
  elapsedSeconds: number;
  status: SharedFocusStatus;
  phase: FocusPhase;
  startedAt?: number;
  updatedAt: number;
}

const STORAGE_KEY = 'neko-flow/focus-runtime/v1';
const CREDIT_KEY = 'neko-flow/focus-runtime/credited/v1';
const CHANNEL_NAME = 'neko-flow/focus-runtime';

export const targetForMode = (mode: FocusMode): number => mode === 'pomodoro' ? 25 * 60 : mode === 'countdown' ? 15 * 60 : 0;

export const createFocusRuntime = (mode: FocusMode, elapsedSeconds = 0, now = Date.now()): SharedFocusRuntime => ({
  sessionId: `focus-${now}-${Math.random().toString(36).slice(2, 8)}`,
  mode,
  targetSeconds: targetForMode(mode),
  elapsedSeconds: Math.max(0, Math.round(elapsedSeconds)),
  status: 'running',
  phase: 'focus',
  startedAt: now,
  updatedAt: now,
});

export const loadFocusRuntime = (): SharedFocusRuntime => {
  if (typeof window === 'undefined') return { ...createFocusRuntime('pomodoro'), status: 'idle', startedAt: undefined, elapsedSeconds: 0 };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...createFocusRuntime('pomodoro'), status: 'idle', startedAt: undefined, elapsedSeconds: 0 };
    const parsed = JSON.parse(raw) as Partial<SharedFocusRuntime>;
    if (!parsed.sessionId || !parsed.mode || !parsed.status) throw new Error('Invalid focus runtime');
    return {
      ...parsed,
      targetSeconds: typeof parsed.targetSeconds === 'number' ? parsed.targetSeconds : targetForMode(parsed.mode),
      elapsedSeconds: typeof parsed.elapsedSeconds === 'number' ? parsed.elapsedSeconds : 0,
      phase: parsed.phase === 'break' ? 'break' : 'focus',
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    } as SharedFocusRuntime;
  } catch {
    return { ...createFocusRuntime('pomodoro'), status: 'idle', startedAt: undefined, elapsedSeconds: 0 };
  }
};

export const createBreakRuntime = (now = Date.now()): SharedFocusRuntime => ({
  sessionId: `break-${now}-${Math.random().toString(36).slice(2, 8)}`,
  mode: 'countdown',
  targetSeconds: 5 * 60,
  elapsedSeconds: 0,
  status: 'running',
  phase: 'break',
  startedAt: now,
  updatedAt: now,
});

export const saveFocusRuntime = (runtime: SharedFocusRuntime): void => {
  if (typeof window === 'undefined') return;
  const persisted = { ...runtime, updatedAt: Date.now() };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
  } catch {
    // Focus can continue in memory when local storage is unavailable.
  }
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(CHANNEL_NAME);
      channel.postMessage(persisted);
      channel.close();
    } catch {
      // Storage polling remains the fallback when channels are unavailable.
    }
  }
};

export const subscribeFocusRuntime = (listener: (runtime: SharedFocusRuntime) => void): (() => void) => {
  if (typeof BroadcastChannel === 'undefined') return () => undefined;
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event) => {
      const runtime = event.data as Partial<SharedFocusRuntime>;
      if (runtime && typeof runtime.sessionId === 'string' && typeof runtime.updatedAt === 'number' && typeof runtime.status === 'string') {
        listener(runtime as SharedFocusRuntime);
      }
    };
    return () => channel.close();
  } catch {
    return () => undefined;
  }
};

export const elapsedForRuntime = (runtime: SharedFocusRuntime, now = Date.now()): number => {
  if (runtime.status !== 'running' || runtime.startedAt === undefined) return Math.max(0, Math.round(runtime.elapsedSeconds));
  return Math.max(0, Math.round(runtime.elapsedSeconds + (now - runtime.startedAt) / 1000));
};

export const pauseFocusRuntime = (runtime: SharedFocusRuntime, now = Date.now()): SharedFocusRuntime => ({
  ...runtime,
  elapsedSeconds: elapsedForRuntime(runtime, now),
  status: 'paused',
  startedAt: undefined,
  updatedAt: now,
});

export const resumeFocusRuntime = (runtime: SharedFocusRuntime, now = Date.now()): SharedFocusRuntime => ({
  ...runtime,
  status: 'running',
  startedAt: now,
  updatedAt: now,
});

export const finishFocusRuntime = (runtime: SharedFocusRuntime, now = Date.now()): SharedFocusRuntime => ({
  ...runtime,
  elapsedSeconds: elapsedForRuntime(runtime, now),
  status: 'finished',
  startedAt: undefined,
  updatedAt: now,
});

/**
 * A companion and the dashboard can finish the same session at nearly the
 * same time. Claiming the session id before awarding XP keeps that reward
 * single-use across the two webviews.
 */
export const claimFocusCredit = (sessionId: string): boolean => {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(CREDIT_KEY);
    let claimed: string[] = [];
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as unknown;
        claimed = Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [raw];
      } catch {
        // Keep compatibility with the original single-session value.
        claimed = [raw];
      }
    }
    if (claimed.includes(sessionId)) return false;
    // Keep a bounded history so a long-lived install does not grow this key forever.
    window.localStorage.setItem(CREDIT_KEY, JSON.stringify([...claimed.slice(-63), sessionId]));
    return true;
  } catch {
    return true;
  }
};
