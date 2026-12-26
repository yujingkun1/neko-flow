import { calculateFlowIndex, getDateKey, type AppState } from './domain';

export interface DailyFlowSnapshot {
  dateKey: string;
  focusSeconds: number;
  activeSeconds: number;
  distractionSeconds: number;
  flowIndex: number;
}

const HISTORY_KEY = 'neko-flow/flow-history/v1';

const canUseStorage = (): boolean => typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

export const loadFlowHistory = (): DailyFlowSnapshot[] => {
  if (!canUseStorage()) return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(HISTORY_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is DailyFlowSnapshot => Boolean(item && typeof item === 'object' && typeof (item as DailyFlowSnapshot).dateKey === 'string')) : [];
  } catch {
    return [];
  }
};

export const recordFlowSnapshot = (state: AppState, date = new Date()): DailyFlowSnapshot[] => {
  const next: DailyFlowSnapshot = {
    dateKey: getDateKey(date),
    focusSeconds: state.today.focusSeconds,
    activeSeconds: state.today.activeSeconds,
    distractionSeconds: state.today.distractionSeconds,
    flowIndex: calculateFlowIndex(state.today),
  };
  const history = [...loadFlowHistory().filter((entry) => entry.dateKey !== next.dateKey), next]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .slice(-14);
  if (canUseStorage()) {
    try { window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch { /* local history is best effort */ }
  }
  return history;
};
