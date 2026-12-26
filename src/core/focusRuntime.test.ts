import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  claimFocusCredit,
  createBreakRuntime,
  createFocusRuntime,
  elapsedForRuntime,
  loadFocusRuntime,
  pauseFocusRuntime,
  resumeFocusRuntime,
  saveFocusRuntime,
  targetForMode,
} from './focusRuntime';

describe('shared focus runtime', () => {
  let values: Map<string, string>;

  beforeEach(() => {
    values = new Map();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        clear: () => values.clear(),
        getItem: (key: string) => values.get(key) ?? null,
        removeItem: (key: string) => values.delete(key),
        setItem: (key: string, value: string) => values.set(key, value),
      },
    });
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
  });

  afterEach(() => {
    vi.useRealTimers();
    values.clear();
  });

  it('uses stable targets for each timer mode', () => {
    expect(targetForMode('pomodoro')).toBe(25 * 60);
    expect(targetForMode('countdown')).toBe(15 * 60);
    expect(targetForMode('stopwatch')).toBe(0);
    expect(createFocusRuntime('countdown', 12, 1_000)).toMatchObject({
      mode: 'countdown',
      targetSeconds: 15 * 60,
      elapsedSeconds: 12,
      status: 'running',
      startedAt: 1_000,
    });
  });

  it('creates a five-minute break phase after a pomodoro', () => {
    const rest = createBreakRuntime(2_000);
    expect(rest).toMatchObject({ phase: 'break', status: 'running', mode: 'countdown', targetSeconds: 5 * 60, startedAt: 2_000 });
  });

  it('preserves elapsed time when pausing and resuming', () => {
    const started = createFocusRuntime('pomodoro', 0, 1_000);
    expect(elapsedForRuntime(started, 6_250)).toBe(5);

    const paused = pauseFocusRuntime(started, 6_250);
    expect(paused.status).toBe('paused');
    expect(paused.startedAt).toBeUndefined();
    expect(paused.elapsedSeconds).toBe(5);
    expect(elapsedForRuntime(paused, 99_000)).toBe(5);

    const resumed = resumeFocusRuntime(paused, 10_000);
    expect(resumed.status).toBe('running');
    expect(elapsedForRuntime(resumed, 12_750)).toBe(8);
  });

  it('credits a completed session only once across windows', () => {
    expect(claimFocusCredit('session-a')).toBe(true);
    expect(claimFocusCredit('session-a')).toBe(false);
    expect(claimFocusCredit('session-b')).toBe(true);
    expect(claimFocusCredit('session-a')).toBe(false);
  });

  it('lets a second window recover the live elapsed value from storage', () => {
    const started = createFocusRuntime('stopwatch', 4, 1_000);
    saveFocusRuntime(started);
    vi.setSystemTime(5_500);

    const recovered = loadFocusRuntime();
    expect(recovered.sessionId).toBe(started.sessionId);
    expect(recovered.mode).toBe('stopwatch');
    expect(elapsedForRuntime(recovered, 5_500)).toBe(9);
  });
});
