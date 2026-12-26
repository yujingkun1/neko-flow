import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInitialState } from './domain';
import { buildActivityHeatmap, buildAppAchievements, buildDailyAppRanking, decryptBackup, encryptBackup, loadAchievementHistory, loadAutomaticBackup, loadAutomaticBackups, loadFlowHistory, recordAchievementHistory, recordFlowSnapshot, saveAutomaticBackup } from './analytics';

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

  it('builds an hourly activity heatmap from timeline blocks', () => {
    const heatmap = buildActivityHeatmap([
      { startHour: 9.5, endHour: 10.25, label: 'Cursor', category: '开发', color: '#f36b4d' },
      { startHour: 10.75, endHour: 11.25, label: 'Figma', category: '设计', color: '#c69c6d' },
    ], 9, 12);
    expect(heatmap.map((cell) => cell.activeSeconds)).toEqual([1800, 1800, 900]);
    expect(heatmap[0].intensity).toBe(0.5);
    expect(heatmap[2].idleSeconds).toBe(2700);
  });

  it('ranks applications and exposes daily achievements', () => {
    const state = createInitialState();
    const ranking = buildDailyAppRanking([
      { ...state.today.appUsage[0], minutes: 90 },
      { ...state.today.appUsage[1], minutes: 30 },
      { ...state.today.appUsage[2], minutes: 10 },
    ]);
    expect(ranking[0]).toMatchObject({ name: state.today.appUsage[0].name, rank: 1, share: 69 });
    const achievements = buildAppAchievements(ranking.map((entry) => ({
      ...state.today.appUsage.find((item) => item.id === entry.id)!,
      minutes: entry.minutes,
    })), { ...state.today.activityMetrics, appSwitches: 4 });
    expect(achievements[0]).toMatchObject({ title: '专注主场', unlocked: true, progress: 100 });
  });

  it('persists the latest automatic backup locally', () => {
    const state = createInitialState();
    const saved = saveAutomaticBackup(state, new Date('2026-12-26T10:00:00.000Z'));
    expect(saved.savedAt).toBe('2026-12-26T10:00:00.000Z');
    expect(loadAutomaticBackup()?.state.today.dateKey).toBe(state.today.dateKey);
  });

  it('keeps a five-point automatic backup rotation', () => {
    const state = createInitialState();
    for (let index = 0; index < 7; index += 1) saveAutomaticBackup({ ...state, schemaVersion: index }, new Date(2026, 11, 20 + index));
    expect(loadAutomaticBackups()).toHaveLength(5);
    expect(loadAutomaticBackups<{ schemaVersion: number }>()[0].state.schemaVersion).toBe(2);
  });

  it('round-trips an encrypted backup with the passphrase', async () => {
    const state = createInitialState();
    const encrypted = await encryptBackup(state, 'neko-test-passphrase');
    expect(encrypted.algorithm).toBe('AES-GCM');
    expect(encrypted.ciphertext).not.toContain(state.pet.name);
    const restored = await decryptBackup(encrypted, 'neko-test-passphrase');
    expect(restored.today.activityMetrics.inputEvents).toBe(state.today.activityMetrics.inputEvents);
    await expect(decryptBackup(encrypted, 'wrong-passphrase')).rejects.toThrow();
  });

  it('persists unlocked app achievements with their first unlock time', () => {
    const state = createInitialState();
    const first = recordAchievementHistory(state.today.appUsage, { ...state.today.activityMetrics, appSwitches: 2 }, new Date('2026-12-26T10:00:00.000Z'));
    const second = recordAchievementHistory(state.today.appUsage, { ...state.today.activityMetrics, appSwitches: 9 }, new Date('2026-12-26T11:00:00.000Z'));
    expect(Object.keys(first).length).toBeGreaterThan(0);
    expect(second[Object.keys(first)[0]]).toBe(first[Object.keys(first)[0]]);
    expect(loadAchievementHistory()).toEqual(second);
  });
});
