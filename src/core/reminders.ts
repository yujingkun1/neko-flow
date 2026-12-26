import type { AppState, TaskReminder } from './domain';

const isValidDueAt = (value: string): boolean => Number.isFinite(new Date(value).getTime());

export const createTaskReminder = (title: string, dueAt: string, now = new Date(), id = `reminder-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`): TaskReminder => ({
  id,
  title: title.trim() || '专注提醒',
  dueAt: isValidDueAt(dueAt) ? new Date(dueAt).toISOString() : new Date(now.getTime() + 30 * 60 * 1000).toISOString(),
  completed: false,
  createdAt: now.toISOString(),
});

export const getNextTaskReminder = (reminders: TaskReminder[], now = new Date()): TaskReminder | undefined => reminders
  .filter((reminder) => !reminder.completed && !reminder.notifiedAt && isValidDueAt(reminder.dueAt) && new Date(reminder.dueAt).getTime() >= now.getTime())
  .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())[0];

export const getDueTaskReminders = (reminders: TaskReminder[], now = new Date()): TaskReminder[] => reminders
  .filter((reminder) => !reminder.completed && !reminder.notifiedAt && isValidDueAt(reminder.dueAt) && new Date(reminder.dueAt).getTime() <= now.getTime())
  .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());

export const upsertTaskReminder = (state: AppState, reminder: TaskReminder): AppState => ({
  ...state,
  reminders: [...state.reminders.filter((item) => item.id !== reminder.id), reminder].sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()),
});

export const markTaskReminderNotified = (state: AppState, id: string, at = new Date()): AppState => ({
  ...state,
  reminders: state.reminders.map((reminder) => reminder.id === id ? { ...reminder, notifiedAt: at.toISOString() } : reminder),
});

export const completeTaskReminder = (state: AppState, id: string): AppState => ({
  ...state,
  reminders: state.reminders.map((reminder) => reminder.id === id ? { ...reminder, completed: true } : reminder),
});

export const removeTaskReminder = (state: AppState, id: string): AppState => ({
  ...state,
  reminders: state.reminders.filter((reminder) => reminder.id !== id),
});
