import { calculateActivityScores, calculateFlowIndex, getDateKey, type ActivityMetrics, type AppState, type AppUsage, type TimelineBlock } from './domain';

export interface DailyFlowSnapshot {
  dateKey: string;
  focusSeconds: number;
  activeSeconds: number;
  distractionSeconds: number;
  flowIndex: number;
  activityMetrics?: Pick<ActivityMetrics, 'inputEvents' | 'mouseEvents' | 'appSwitches' | 'idleSeconds'>;
}

export interface ActivityHeatmapCell {
  hour: number;
  activeSeconds: number;
  idleSeconds: number;
  intensity: number;
}

export interface AppRankingEntry {
  id: string;
  name: string;
  category: string;
  minutes: number;
  share: number;
  rank: number;
}

export interface AppAchievement {
  id: string;
  appName: string;
  title: string;
  detail: string;
  progress: number;
  unlocked: boolean;
  unlockedAt?: string;
}

const HISTORY_KEY = 'neko-flow/flow-history/v1';
const ACHIEVEMENT_HISTORY_KEY = 'neko-flow/achievement-history/v1';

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
    activityMetrics: state.today.activityMetrics ? {
      inputEvents: state.today.activityMetrics.inputEvents,
      mouseEvents: state.today.activityMetrics.mouseEvents,
      appSwitches: state.today.activityMetrics.appSwitches,
      idleSeconds: state.today.activityMetrics.idleSeconds,
    } : undefined,
  };
  const history = [...loadFlowHistory().filter((entry) => entry.dateKey !== next.dateKey), next]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .slice(-14);
  if (canUseStorage()) {
    try { window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch { /* local history is best effort */ }
  }
  return history;
};

export const buildActivityHeatmap = (blocks: TimelineBlock[], startHour = 0, endHour = 24): ActivityHeatmapCell[] => {
  const cells: ActivityHeatmapCell[] = [];
  for (let hour = startHour; hour < endHour; hour += 1) {
    const activeSeconds = blocks.reduce((total, block) => {
      const overlapStart = Math.max(hour, block.startHour);
      const overlapEnd = Math.min(hour + 1, block.endHour);
      return total + Math.max(0, overlapEnd - overlapStart) * 3600;
    }, 0);
    cells.push({
      hour,
      activeSeconds: Math.round(activeSeconds),
      idleSeconds: Math.max(0, 3600 - Math.round(activeSeconds)),
      intensity: Math.max(0, Math.min(1, activeSeconds / 3600)),
    });
  }
  return cells;
};

export const buildDailyAppRanking = (appUsage: AppUsage[], limit = 5): AppRankingEntry[] => {
  const totalMinutes = appUsage.reduce((total, item) => total + Math.max(0, item.minutes), 0);
  return [...appUsage]
    .sort((left, right) => right.minutes - left.minutes)
    .slice(0, limit)
    .map((item, index) => ({
      id: item.id,
      name: item.name,
      category: item.category,
      minutes: Math.round(item.minutes),
      share: totalMinutes === 0 ? 0 : Math.round((item.minutes / totalMinutes) * 100),
      rank: index + 1,
    }));
};

export const buildAppAchievements = (appUsage: AppUsage[], metrics: ActivityMetrics, limit = 5): AppAchievement[] => {
  const ranking = buildDailyAppRanking(appUsage, limit);
  const history = loadAchievementHistory();
  return ranking.map((entry) => {
    const progress = Math.max(0, Math.min(100, Math.round((entry.minutes / 120) * 100)));
    const achievement: AppAchievement = {
      id: `app-${entry.id}-focus`,
      appName: entry.name,
      title: progress >= 100 ? '深度使用者' : '今日常驻',
      detail: progress >= 100
        ? `${entry.name} 今天陪你超过 2 小时`
        : `${entry.name} 占今天应用时间 ${entry.share}%`,
      progress,
      unlocked: progress >= 100,
    };
    return history[achievement.id] ? { ...achievement, unlockedAt: history[achievement.id], unlocked: true, progress: 100 } : achievement;
  }).map((entry, index) => index === 0 && metrics.appSwitches <= 8
    ? { ...entry, title: '专注主场', detail: `${entry.appName} 是今天最稳定的工作场景`, unlocked: true, progress: 100, unlockedAt: entry.unlockedAt ?? history[entry.id] }
    : entry);
};

export const loadAchievementHistory = (): Record<string, string> => {
  if (!canUseStorage()) return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(ACHIEVEMENT_HISTORY_KEY) ?? '{}') as unknown;
    return parsed && typeof parsed === 'object' ? parsed as Record<string, string> : {};
  } catch {
    return {};
  }
};

export const recordAchievementHistory = (appUsage: AppUsage[], metrics: ActivityMetrics, now = new Date()): Record<string, string> => {
  const current = loadAchievementHistory();
  const next = { ...current };
  buildAppAchievements(appUsage, metrics).forEach((achievement) => {
    if (achievement.unlocked && !next[achievement.id]) next[achievement.id] = now.toISOString();
  });
  if (canUseStorage()) {
    try { window.localStorage.setItem(ACHIEVEMENT_HISTORY_KEY, JSON.stringify(next)); } catch { /* local achievement history is best effort */ }
  }
  return next;
};

export const summarizeActivityMetrics = (metrics: ActivityMetrics): { input: number; mouse: number; switches: number; idle: number } => {
  const scores = calculateActivityScores(metrics);
  return { input: scores.input, mouse: scores.mouse, switches: scores.switching, idle: scores.idle };
};

const BACKUP_KEY = 'neko-flow/automatic-backup/v1';
const BACKUP_HISTORY_KEY = 'neko-flow/automatic-backup-history/v1';

export interface AutomaticBackup<T = AppState> {
  version: 1;
  savedAt: string;
  state: T;
}

export const saveAutomaticBackup = <T = AppState>(state: T, savedAt = new Date()): AutomaticBackup<T> => {
  const backup: AutomaticBackup<T> = { version: 1, savedAt: savedAt.toISOString(), state };
  if (canUseStorage()) {
    try {
      const previous = loadAutomaticBackups<T>();
      const history = [...previous, backup].slice(-5);
      window.localStorage.setItem(BACKUP_KEY, JSON.stringify(backup));
      window.localStorage.setItem(BACKUP_HISTORY_KEY, JSON.stringify(history));
    } catch { /* local backup is best effort */ }
  }
  return backup;
};

export const loadAutomaticBackup = <T = AppState>(): AutomaticBackup<T> | undefined => {
  if (!canUseStorage()) return undefined;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(BACKUP_KEY) ?? 'null') as AutomaticBackup<T> | null;
    return parsed?.version === 1 && parsed.state ? parsed : undefined;
  } catch {
    return undefined;
  }
};

export const loadAutomaticBackups = <T = AppState>(): AutomaticBackup<T>[] => {
  if (!canUseStorage()) return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(BACKUP_HISTORY_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is AutomaticBackup<T> => Boolean(item && typeof item === 'object' && (item as AutomaticBackup<T>).version === 1 && (item as AutomaticBackup<T>).state))
      : [];
  } catch {
    return [];
  }
};

const encodeBase64 = (bytes: Uint8Array): string => {
  let value = '';
  bytes.forEach((byte) => { value += String.fromCharCode(byte); });
  return btoa(value);
};

const decodeBase64 = (value: string): Uint8Array => {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
};

const toBufferSource = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer as ArrayBuffer;

export interface EncryptedBackup {
  version: 1;
  algorithm: 'AES-GCM';
  kdf: 'PBKDF2-SHA-256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

const backupCrypto = (): CryptoSubtle | undefined => {
  const cryptoObject = globalThis.crypto;
  return cryptoObject?.subtle;
};

type CryptoSubtle = SubtleCrypto;

export const encryptBackup = async (state: AppState, passphrase: string): Promise<EncryptedBackup> => {
  const subtle = backupCrypto();
  if (!subtle || !passphrase) throw new Error('当前环境无法加密导出或未提供密码');
  const encoder = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const iterations = 120_000;
  const material = await subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'PBKDF2', salt: toBufferSource(salt), iterations, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const payload = { state, achievementHistory: loadAchievementHistory() };
  const ciphertext = await subtle.encrypt({ name: 'AES-GCM', iv: toBufferSource(iv) }, key, encoder.encode(JSON.stringify(payload)));
  return { version: 1, algorithm: 'AES-GCM', kdf: 'PBKDF2-SHA-256', iterations, salt: encodeBase64(salt), iv: encodeBase64(iv), ciphertext: encodeBase64(new Uint8Array(ciphertext)) };
};

export const decryptBackup = async (backup: EncryptedBackup, passphrase: string): Promise<AppState> => {
  const subtle = backupCrypto();
  if (!subtle || !passphrase) throw new Error('当前环境无法解密导入或未提供密码');
  const decoder = new TextDecoder();
  const material = await subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const salt = decodeBase64(backup.salt);
  const iv = decodeBase64(backup.iv);
  const key = await subtle.deriveKey({ name: 'PBKDF2', salt: toBufferSource(salt), iterations: backup.iterations, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const plain = await subtle.decrypt({ name: 'AES-GCM', iv: toBufferSource(iv) }, key, toBufferSource(decodeBase64(backup.ciphertext)));
  const payload = JSON.parse(decoder.decode(plain)) as AppState | { state: AppState; achievementHistory?: Record<string, string> };
  if ('state' in payload && payload.state?.pet) {
    if (payload.achievementHistory && canUseStorage()) {
      try { window.localStorage.setItem(ACHIEVEMENT_HISTORY_KEY, JSON.stringify(payload.achievementHistory)); } catch { /* best effort */ }
    }
    return payload.state;
  }
  return payload as AppState;
};
