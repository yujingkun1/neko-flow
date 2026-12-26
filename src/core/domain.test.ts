import { describe, expect, it } from 'vitest';
import { addFocusProgress, applyExternalUsageSummary, calculateActivityScores, calculateFlowIndex, createInitialState, EMPTY_ACTIVITY_METRICS, feedPet, recordActivity, formatDuration, formatTimer, xpForNextLevel } from './domain';

describe('Neko Flow domain rules', () => {
  it('formats durations for the dashboard', () => {
    expect(formatDuration(0)).toBe('0 分钟');
    expect(formatDuration(3720)).toBe('1 小时 02 分钟');
    expect(formatTimer(65)).toBe('01:05');
    expect(formatTimer(3665)).toBe('01:01:05');
  });

  it('calculates a bounded flow index from focus, active, idle, and sessions', () => {
    expect(calculateFlowIndex({ focusSeconds: 0, activeSeconds: 0, distractionSeconds: 0, sessionsCompleted: 0 })).toBe(26);
    expect(calculateFlowIndex({ focusSeconds: 3600, activeSeconds: 3600, distractionSeconds: 0, sessionsCompleted: 4 })).toBe(96);
    expect(calculateFlowIndex({ focusSeconds: 0, activeSeconds: 10, distractionSeconds: 10_000, sessionsCompleted: 0 })).toBe(0);
  });

  it('shows the desktop companion on a fresh install', () => {
    expect(createInitialState().settings.showOverlay).toBe(true);
  });

  it('adds focus time, experience, coins, and a session together', () => {
    const initial = createInitialState(new Date('2026-12-26T09:00:00+08:00'));
    const result = addFocusProgress(initial, 25 * 60, new Date('2026-12-26T10:00:00+08:00'));
    expect(result.today.focusSeconds).toBe(initial.today.focusSeconds + 25 * 60);
    expect(result.today.sessionsCompleted).toBe(initial.today.sessionsCompleted + 1);
    expect(result.pet.experience).toBe(initial.pet.experience + 200);
    expect(result.pet.coins).toBe(initial.pet.coins + 5);
    expect(result.sessions.at(-1)?.durationSeconds).toBe(25 * 60);
    expect(result.petJournal.at(-1)?.kind).toBe('focus');
  });

  it('levels the pet when experience crosses the threshold', () => {
    const initial = createInitialState();
    const almostReady = { ...initial, pet: { ...initial.pet, experience: xpForNextLevel(initial.pet.level) - 8 } };
    const result = addFocusProgress(almostReady, 60, new Date());
    expect(result.pet.level).toBe(initial.pet.level + 1);
    expect(result.pet.experience).toBe(0);
    expect(result.pet.mood).toBe('proud');
  });

  it('handles a long session that crosses more than one level', () => {
    const initial = createInitialState();
    const result = addFocusProgress(
      { ...initial, pet: { ...initial.pet, experience: 0 } },
      8 * 60 * 60,
      new Date(),
    );
    expect(result.pet.level).toBeGreaterThan(initial.pet.level + 1);
    expect(result.pet.experience).toBeLessThan(xpForNextLevel(result.pet.level));
  });

  it('feeds only the pet state and keeps the data local', () => {
    const initial = createInitialState();
    const result = feedPet(initial, new Date('2026-12-26T10:00:00+08:00'));
    expect(result.pet.hunger).toBe(initial.pet.hunger + 22);
    expect(result.pet.affection).toBe(initial.pet.affection + 4);
    expect(result.pet.coins).toBe(initial.pet.coins - 12);
    expect(result.today).toEqual(initial.today);
    expect(result.petJournal.at(-1)?.kind).toBe('feed');
  });
});

it('records a local activity sample without exposing window titles', () => {
  const initial = createInitialState();
  const result = recordActivity(initial, 'Cursor', 30, true, new Date('2026-12-26T18:30:00+08:00'));
  const cursor = result.today.appUsage.find((item) => item.name === 'Cursor');
  expect(cursor?.minutes).toBe(128.5);
  expect(result.today.activeSeconds).toBe(initial.today.activeSeconds + 30);
  expect(result.today.timeline.at(-1)?.label).toBe('Cursor');
});

it('aggregates keyboard, mouse, app switches, and idle time from samples', () => {
  const initial = {
    ...createInitialState(),
    today: {
      ...createInitialState().today,
      activityMetrics: EMPTY_ACTIVITY_METRICS,
    },
  };
  const first = recordActivity(initial, 'Cursor', 15, true, new Date('2026-12-26T18:30:00+08:00'), {
    inputEvents: 12,
    mouseEvents: 24,
    idleSeconds: 2,
    sampledAt: '2026-12-26T10:30:00.000Z',
  });
  const second = recordActivity(first, 'Figma', 15, true, new Date('2026-12-26T18:30:15+08:00'), {
    inputEvents: 5,
    mouseEvents: 9,
    idleSeconds: 1,
    sampledAt: '2026-12-26T10:30:15.000Z',
  });
  expect(second.today.activityMetrics).toMatchObject({
    inputEvents: 17,
    mouseEvents: 33,
    appSwitches: 1,
    idleSeconds: 3,
    activeSeconds: 30,
    sampleCount: 2,
    lastAppName: 'Figma',
  });
  expect(calculateActivityScores(second.today.activityMetrics).input).toBeGreaterThan(0);
  expect(calculateActivityScores(second.today.activityMetrics).mouse).toBeGreaterThan(0);
});

it('keeps non-latin app ids distinct', () => {
  const initial = createInitialState();
  const result = recordActivity(initial, '浏览器会话', 15);
  const browser = result.today.appUsage.find((item) => item.name === '浏览器会话');
  expect(browser?.id).toMatch(/^app-[0-9a-f-]+$/);
  expect(browser?.category).toBe('阅读');
});

it('skips activity for paused tracking and ignored apps', () => {
  const initial = createInitialState();
  const ignored = { ...initial, settings: { ...initial.settings, ignoredApps: ['Cursor'] } };
  expect(recordActivity(ignored, 'Cursor', 30)).toEqual(ignored);
  const paused = { ...initial, settings: { ...initial.settings, activityTrackingEnabled: false } };
  expect(recordActivity(paused, 'Cursor', 30)).toEqual(paused);
});

it('applies a native usage summary without importing window titles', () => {
  const initial = createInitialState();
  const result = applyExternalUsageSummary(initial, [
    { name: 'com.example.editor', seconds: 120 },
    { name: '微信', seconds: 60 },
  ]);
  expect(result.today.activeSeconds).toBe(180);
  expect(result.today.appUsage[0].name).toBe('com.example.editor');
  expect(result.today.appUsage[1].name).toBe('微信');
  expect(result.today.timeline).toEqual(initial.today.timeline);
});
