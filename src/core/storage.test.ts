import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInitialState } from './domain';
import { loadState, saveState } from './storage';

describe('local state storage', () => {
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
  });

  afterEach(() => values.clear());

  it('migrates the v1 state into the activity controls schema', () => {
    const legacy = JSON.parse(JSON.stringify(createInitialState()));
    legacy.schemaVersion = 1;
    delete legacy.settings.activityTrackingEnabled;
    delete legacy.settings.ignoredApps;
    window.localStorage.setItem('neko-flow/state/v1', JSON.stringify(legacy));

    const state = loadState();

    expect(state.schemaVersion).toBe(2);
    expect(state.settings.activityTrackingEnabled).toBe(true);
    expect(state.settings.ignoredApps).toEqual([]);
  });

  it('writes the current schema to the v2 key', () => {
    saveState(createInitialState());

    expect(window.localStorage.getItem('neko-flow/state/v2')).toContain('"schemaVersion":2');
    expect(window.localStorage.getItem('neko-flow/state/v1')).toBeNull();
  });
});
