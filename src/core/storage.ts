import { AppState, createInitialState } from './domain';

const STORAGE_KEY = 'neko-flow/state/v1';

const canUseStorage = (): boolean => typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

export const loadState = (): AppState => {
  if (!canUseStorage()) return createInitialState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as AppState;
    if (parsed.schemaVersion !== 1 || !parsed.pet || !parsed.today || !parsed.settings) return createInitialState();
    return parsed;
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
};
