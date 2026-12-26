import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInitialState } from './domain';
import { loadFlowHistory, recordFlowSnapshot } from './analytics';

describe('flow history', () => {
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

  it('keeps one snapshot per day and bounds the history', () => {
    const state = createInitialState(new Date('2026-12-20T10:00:00Z'));
    for (let day = 0; day < 16; day += 1) {
      recordFlowSnapshot(state, new Date(Date.parse('2026-12-20T10:00:00Z') + day * 86_400_000));
    }
    const history = loadFlowHistory();
    expect(history).toHaveLength(14);
    expect(new Set(history.map((entry) => entry.dateKey)).size).toBe(14);
  });
});
