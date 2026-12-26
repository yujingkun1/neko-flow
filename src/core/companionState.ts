import { AppState, createInitialState, formatTimer as formatTimerValue } from './domain';

const STORAGE_KEY = 'neko-flow/state/v1';

export const loadState = (): AppState => {
  if (typeof window === 'undefined') return createInitialState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as AppState;
    return parsed.schemaVersion === 1 ? parsed : createInitialState();
  } catch {
    return createInitialState();
  }
};

export const saveState = (state: AppState): void => {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
};

export const formatTimer = formatTimerValue;
