import { describe, expect, it } from 'vitest';
import { createInitialState } from './domain';
import { completeTaskReminder, createTaskReminder, getDueTaskReminders, getNextTaskReminder, markTaskReminderNotified, removeTaskReminder, upsertTaskReminder } from './reminders';

describe('local task reminders', () => {
  const base = new Date('2026-12-26T09:00:00.000Z');

  it('creates and sorts the next editable reminder', () => {
    const state = createInitialState(base);
    const later = createTaskReminder('站起来', '2026-12-26T10:00:00.000Z', base, 'later');
    const sooner = createTaskReminder('喝水', '2026-12-26T09:30:00.000Z', base, 'sooner');
    const nextState = upsertTaskReminder(upsertTaskReminder(state, later), sooner);
    expect(getNextTaskReminder(nextState.reminders, base)?.id).toBe('sooner');
    expect(nextState.reminders.map((item) => item.id)).toEqual(['sooner', 'later']);
  });

  it('returns due reminders once and records notification locally', () => {
    const state = createInitialState(base);
    const reminder = createTaskReminder('休息', '2026-12-26T08:59:00.000Z', base, 'due');
    const dueState = upsertTaskReminder(state, reminder);
    expect(getDueTaskReminders(dueState.reminders, base)).toHaveLength(1);
    const notified = markTaskReminderNotified(dueState, 'due', base);
    expect(getDueTaskReminders(notified.reminders, base)).toHaveLength(0);
    expect(getNextTaskReminder(notified.reminders, base)).toBeUndefined();
  });

  it('completes and removes reminders without touching other state', () => {
    const state = createInitialState(base);
    const reminder = createTaskReminder('收尾', '2026-12-26T11:00:00.000Z', base, 'one');
    const withReminder = upsertTaskReminder(state, reminder);
    const completed = completeTaskReminder(withReminder, 'one');
    expect(completed.reminders[0].completed).toBe(true);
    expect(completed.pet).toEqual(state.pet);
    expect(removeTaskReminder(withReminder, 'one').reminders).toEqual([]);
  });
});
