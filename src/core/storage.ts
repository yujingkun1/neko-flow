import { AppState, createInitialState } from './domain';

const STORAGE_KEY = 'neko-flow/state/v2';
const LEGACY_STORAGE_KEY = 'neko-flow/state/v1';

const canUseStorage = (): boolean => typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

export const loadState = (): AppState => {
  if (!canUseStorage()) return createInitialState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (!parsed.pet || !parsed.today || !parsed.settings) return createInitialState();
    const defaults = createInitialState();
    return {
      ...defaults,
      ...parsed,
      schemaVersion: 2,
      pet: { ...defaults.pet, ...parsed.pet },
      today: {
        ...defaults.today,
        ...parsed.today,
        activityMetrics: {
          ...defaults.today.activityMetrics,
          ...(parsed.today as Partial<AppState['today']>).activityMetrics,
        },
      },
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : defaults.sessions,
      reminders: Array.isArray(parsed.reminders) ? parsed.reminders : defaults.reminders,
      petJournal: Array.isArray(parsed.petJournal) ? parsed.petJournal : defaults.petJournal,
      settings: {
        ...defaults.settings,
        ...parsed.settings,
        activityTrackingEnabled: parsed.settings.activityTrackingEnabled ?? true,
        ignoredApps: Array.isArray(parsed.settings.ignoredApps) ? parsed.settings.ignoredApps : [],
      },
    };
  } catch {
    return createInitialState();
  }
};

export const saveState = (state: AppState): void => {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Local-first mode can continue even when storage is unavailable.
  }
};

export const clearState = (): void => {
  if (!canUseStorage()) return;
  window.localStorage.removeItem(STORAGE_KEY);
  window.localStorage.removeItem(LEGACY_STORAGE_KEY);
};


export const exportState = (state: AppState): void => {
  if (typeof window === 'undefined') return;
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `neko-flow-${state.today.dateKey}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
};
