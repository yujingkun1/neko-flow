export type ViewKey = 'overview' | 'timeline' | 'pet' | 'friends' | 'settings';
export type SessionStatus = 'idle' | 'running' | 'paused' | 'finished';
export type PetMood = 'content' | 'focused' | 'sleepy' | 'hungry' | 'proud';
export type PetSpecies = 'mochi' | 'mimi' | 'momo' | 'yuki' | 'kumo' | 'poyo' | 'custom';
export type UsageCategory = '开发' | '设计' | '沟通' | '阅读' | '娱乐';

export const PET_SPECIES: Array<{ id: Exclude<PetSpecies, 'custom'>; name: string; description: string; unlockLevel: number }> = [
  { id: 'mochi', name: 'Mochi', description: '橘色小猫', unlockLevel: 1 },
  { id: 'mimi', name: 'Mimi', description: '奶油小猫', unlockLevel: 3 },
  { id: 'momo', name: 'Momo', description: '桃粉小猫', unlockLevel: 5 },
  { id: 'yuki', name: 'Yuki', description: '雪色小猫', unlockLevel: 7 },
  { id: 'kumo', name: 'Kumo', description: '夜色小猫', unlockLevel: 9 },
  { id: 'poyo', name: 'Poyo', description: '柠檬小猫', unlockLevel: 12 },
];

export interface AppUsage {
  id: string;
  name: string;
  category: UsageCategory;
  minutes: number;
  color: string;
  glyph: string;
  trend: number;
}

export interface TimelineBlock {
  startHour: number;
  endHour: number;
  label: string;
  category: UsageCategory;
  color: string;
}

export interface FocusSession {
  id: string;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  mode: 'focus' | 'break';
}

export interface ActivityMetrics {
  inputEvents: number;
  mouseEvents: number;
  appSwitches: number;
  idleSeconds: number;
  activeSeconds: number;
  sampleCount: number;
  lastAppName?: string;
  lastSampledAt?: string;
}

export interface TaskReminder {
  id: string;
  title: string;
  dueAt: string;
  completed: boolean;
  notifiedAt?: string;
  createdAt: string;
}

export interface PetJournalEntry {
  id: string;
  createdAt: string;
  text: string;
  kind: 'focus' | 'feed' | 'level-up' | 'friend';
}

export interface PetState {
  name: string;
  species: PetSpecies;
  customImage?: string;
  level: number;
  experience: number;
  coins: number;
  hunger: number;
  affection: number;
  energy: number;
  mood: PetMood;
  streak: number;
  lastFedAt?: string;
}

export interface DayStats {
  dateKey: string;
  focusSeconds: number;
  activeSeconds: number;
  distractionSeconds: number;
  sessionsCompleted: number;
  inputScore: number;
  activityMetrics: ActivityMetrics;
  appUsage: AppUsage[];
  timeline: TimelineBlock[];
}

export interface ActivityAggregate {
  hasData: boolean;
  activeSeconds: number;
  idleSeconds: number;
  appUsage: AppUsage[];
  timeline: TimelineBlock[];
  activityMetrics?: Partial<ActivityMetrics>;
}

export interface ExternalUsageEntry {
  name: string;
  seconds: number;
}

export interface AppSettings {
  language: 'zh-CN' | 'en-US';
  autoStart: boolean;
  privacyMode: boolean;
  showOverlay: boolean;
  soundEnabled: boolean;
  activityTrackingEnabled: boolean;
  ignoredApps: string[];
}

export interface AppState {
  schemaVersion: 2;
  pet: PetState;
  today: DayStats;
  sessions: FocusSession[];
  reminders: TaskReminder[];
  petJournal: PetJournalEntry[];
  settings: AppSettings;
}

export const DEFAULT_APP_USAGE: AppUsage[] = [
  { id: 'cursor', name: 'Cursor', category: '开发', minutes: 128, color: '#f36b4d', glyph: '⌘', trend: 18 },
  { id: 'figma', name: 'Figma', category: '设计', minutes: 74, color: '#c69c6d', glyph: '✦', trend: 8 },
  { id: 'notion', name: 'Notion', category: '阅读', minutes: 48, color: '#99a58a', glyph: 'N', trend: -4 },
  { id: 'music', name: 'Music', category: '娱乐', minutes: 33, color: '#c48394', glyph: '◖', trend: 12 },
  { id: 'wechat', name: '微信', category: '沟通', minutes: 29, color: '#6f9e8b', glyph: '◎', trend: -11 },
];

export const DEFAULT_TIMELINE: TimelineBlock[] = [
  { startHour: 9.25, endHour: 10.8, label: '产品拆解', category: '阅读', color: '#99a58a' },
  { startHour: 11.1, endHour: 12.75, label: 'Neko Flow', category: '开发', color: '#f36b4d' },
  { startHour: 14.0, endHour: 15.25, label: '交互设计', category: '设计', color: '#c69c6d' },
  { startHour: 15.5, endHour: 16.1, label: '同步会议', category: '沟通', color: '#6f9e8b' },
  { startHour: 16.35, endHour: 17.2, label: 'Neko Flow', category: '开发', color: '#f36b4d' },
];

export const EMPTY_ACTIVITY_METRICS: ActivityMetrics = {
  inputEvents: 0,
  mouseEvents: 0,
  appSwitches: 0,
  idleSeconds: 0,
  activeSeconds: 0,
  sampleCount: 0,
};

export const getDateKey = (date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const createInitialState = (date = new Date()): AppState => ({
  schemaVersion: 2,
  pet: {
    name: 'Mochi',
    species: 'mochi',
    level: 12,
    experience: 840,
    coins: 1280,
    hunger: 78,
    affection: 92,
    energy: 68,
    mood: 'focused',
    streak: 6,
  },
  today: {
    dateKey: getDateKey(date),
    focusSeconds: 3 * 3600 + 42 * 60,
    activeSeconds: 5 * 3600 + 18 * 60,
    distractionSeconds: 42 * 60,
    sessionsCompleted: 4,
    inputScore: 82,
    activityMetrics: {
      inputEvents: 1260,
      mouseEvents: 2480,
      appSwitches: 18,
      idleSeconds: 42 * 60,
      activeSeconds: 5 * 3600 + 18 * 60,
      sampleCount: 1240,
      lastAppName: 'Cursor',
    },
    appUsage: DEFAULT_APP_USAGE,
    timeline: DEFAULT_TIMELINE,
  },
  sessions: [
    {
      id: 'seed-1',
      startedAt: new Date(date.getFullYear(), date.getMonth(), date.getDate(), 9, 15).toISOString(),
      endedAt: new Date(date.getFullYear(), date.getMonth(), date.getDate(), 10, 48).toISOString(),
      durationSeconds: 5580,
      mode: 'focus',
    },
    {
      id: 'seed-2',
      startedAt: new Date(date.getFullYear(), date.getMonth(), date.getDate(), 11, 6).toISOString(),
      endedAt: new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 42).toISOString(),
      durationSeconds: 5760,
      mode: 'focus',
    },
  ],
  reminders: [],
  petJournal: [
    {
      id: 'journal-seed',
      createdAt: date.toISOString(),
      text: 'Mochi 在这里等你开始今天的第一段专注。',
      kind: 'focus',
    },
  ],
  settings: {
    language: 'zh-CN',
    autoStart: true,
    privacyMode: true,
    showOverlay: true,
    soundEnabled: true,
    activityTrackingEnabled: true,
    ignoredApps: [],
  },
});

export const formatDuration = (totalSeconds: number): string => {
  const safeSeconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  if (hours === 0) return `${minutes} 分钟`;
  return `${hours} 小时 ${String(minutes).padStart(2, '0')} 分钟`;
};

export const formatTimer = (totalSeconds: number): string => {
  const safeSeconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  if (hours > 0) return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};

export const xpForNextLevel = (level: number): number => 250 + Math.max(0, level - 1) * 75;

export const calculateFlowIndex = (stats: Pick<DayStats, 'focusSeconds' | 'activeSeconds' | 'distractionSeconds' | 'sessionsCompleted'> & { activityMetrics?: ActivityMetrics }): number => {
  const active = Math.max(1, stats.activeSeconds);
  const focusRatio = Math.min(1, stats.focusSeconds / active);
  const interruptionRatio = Math.min(1, stats.distractionSeconds / Math.max(active + stats.distractionSeconds, 1));
  const sessionBonus = Math.min(12, stats.sessionsCompleted * 2);
  const baseScore = focusRatio * 62 + (1 - interruptionRatio) * 26 + sessionBonus;
  if (!stats.activityMetrics) return Math.max(0, Math.min(100, Math.round(baseScore)));
  const signal = calculateActivityScores(stats.activityMetrics);
  const signalScore = (signal.input + signal.mouse + signal.switching + signal.idle) / 4;
  return Math.max(0, Math.min(100, Math.round(baseScore * 0.78 + signalScore * 0.22)));
};

export const calculateActivityScores = (metrics: ActivityMetrics): { input: number; mouse: number; switching: number; idle: number } => {
  const activeMinutes = Math.max(1, metrics.activeSeconds / 60);
  const inputRate = metrics.inputEvents / activeMinutes;
  const mouseRate = metrics.mouseEvents / activeMinutes;
  const input = Math.max(0, Math.min(100, Math.round((inputRate / 12) * 100)));
  const mouse = Math.max(0, Math.min(100, Math.round((mouseRate / 24) * 100)));
  const switching = Math.max(0, Math.min(100, Math.round(100 - (metrics.appSwitches / Math.max(1, activeMinutes)) * 12)));
  const idle = Math.max(0, Math.min(100, Math.round(100 - (metrics.idleSeconds / Math.max(1, metrics.activeSeconds + metrics.idleSeconds)) * 100)));
  return { input, mouse, switching, idle };
};

export const mergeActivityMetrics = (current: ActivityMetrics | undefined, next: Partial<ActivityMetrics>): ActivityMetrics => ({
  ...EMPTY_ACTIVITY_METRICS,
  ...(current ?? {}),
  ...next,
  inputEvents: Math.max(0, Math.round(next.inputEvents ?? current?.inputEvents ?? 0)),
  mouseEvents: Math.max(0, Math.round(next.mouseEvents ?? current?.mouseEvents ?? 0)),
  appSwitches: Math.max(0, Math.round(next.appSwitches ?? current?.appSwitches ?? 0)),
  idleSeconds: Math.max(0, Math.round(next.idleSeconds ?? current?.idleSeconds ?? 0)),
  activeSeconds: Math.max(0, Math.round(next.activeSeconds ?? current?.activeSeconds ?? 0)),
  sampleCount: Math.max(0, Math.round(next.sampleCount ?? current?.sampleCount ?? 0)),
});

const appendJournal = (journal: PetJournalEntry[], entry: Omit<PetJournalEntry, 'id'>): PetJournalEntry[] => [
  ...journal,
  { ...entry, id: `journal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` },
].slice(-40);


const categorizeApp = (name: string): UsageCategory => {
  const normalized = name.toLowerCase();
  if (/(cursor|code|xcode|terminal|iterm|visual studio|idea|sublime)/.test(normalized)) return '开发';
  if (/(figma|sketch|illustrator|photoshop|affinity|blender)/.test(normalized)) return '设计';
  if (/(wechat|slack|discord|teams|zoom|mail|outlook)/.test(normalized)) return '沟通';
  if (/(notion|typora|word|docs|reader|preview|safari|chrome|edge|浏览器)/.test(normalized)) return '阅读';
  return '娱乐';
};

const colorForCategory: Record<UsageCategory, string> = {
  开发: '#f36b4d',
  设计: '#c69c6d',
  沟通: '#6f9e8b',
  阅读: '#99a58a',
  娱乐: '#c48394',
};

const glyphForApp = (name: string): string => {
  const normalized = name.toLowerCase();
  if (normalized.includes('cursor') || normalized.includes('code')) return '⌘';
  if (normalized.includes('figma')) return '✦';
  if (normalized.includes('notion')) return 'N';
  if (normalized.includes('music')) return '◖';
  if (normalized.includes('wechat')) return '◎';
  return name.trim().slice(0, 1).toUpperCase() || '•';
};

const mergeTimelineBlock = (timeline: TimelineBlock[], appName: string, category: UsageCategory, color: string, now: Date, seconds: number): TimelineBlock[] => {
  const startHour = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
  const endHour = Math.min(24, startHour + seconds / 3600);
  const nextTimeline = [...timeline].sort((a, b) => a.startHour - b.startHour);
  const last = nextTimeline.at(-1);
  if (last && last.label.toLowerCase() === appName.toLowerCase() && startHour <= last.endHour + 0.03) {
    nextTimeline[nextTimeline.length - 1] = { ...last, endHour: Math.max(last.endHour, endHour) };
    return nextTimeline;
  }
  return [...nextTimeline, { startHour, endHour, label: appName, category, color }].slice(-32);
};

export interface ActivitySignal {
  inputEvents?: number;
  mouseEvents?: number;
  idleSeconds?: number;
  sampledAt?: string;
}

export const recordActivity = (state: AppState, appName: string, seconds = 15, includeActiveTime = true, now = new Date(), signal: ActivitySignal = {}): AppState => {
  const safeSeconds = Math.max(0, Math.round(seconds));
  if (safeSeconds === 0 || !appName) return state;
  const ignoredApps = state.settings.ignoredApps ?? [];
  if (state.settings.activityTrackingEnabled === false || ignoredApps.some((item) => item.toLowerCase() === appName.toLowerCase())) return state;
  const minutes = safeSeconds / 60;
  const existing = state.today.appUsage.find((item) => item.name.toLowerCase() === appName.toLowerCase());
  const category = categorizeApp(appName);
  const readableId = appName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const fallbackId = Array.from(appName.trim()).map((char) => char.codePointAt(0)?.toString(16) ?? '0').join('');
  const appId = `app-${readableId || fallbackId}`;
  const appUsage = existing
    ? state.today.appUsage.map((item) => item.id === existing.id ? { ...item, minutes: item.minutes + minutes } : item)
    : [{ id: appId, name: appName, category, minutes, color: colorForCategory[category], glyph: glyphForApp(appName), trend: 0 }, ...state.today.appUsage];
  const previousMetrics = state.today.activityMetrics ?? EMPTY_ACTIVITY_METRICS;
  const sampledIdleSeconds = Math.min(safeSeconds, Math.max(0, Math.round(signal.idleSeconds ?? 0)));
  const nextMetrics = mergeActivityMetrics(previousMetrics, {
    inputEvents: previousMetrics.inputEvents + Math.max(0, Math.round(signal.inputEvents ?? 0)),
    mouseEvents: previousMetrics.mouseEvents + Math.max(0, Math.round(signal.mouseEvents ?? 0)),
    appSwitches: previousMetrics.appSwitches + (previousMetrics.lastAppName && previousMetrics.lastAppName.toLowerCase() !== appName.toLowerCase() ? 1 : 0),
    idleSeconds: previousMetrics.idleSeconds + sampledIdleSeconds,
    activeSeconds: previousMetrics.activeSeconds + safeSeconds,
    sampleCount: previousMetrics.sampleCount + 1,
    lastAppName: appName,
    lastSampledAt: signal.sampledAt ?? now.toISOString(),
  });
  const nextToday = {
    ...state.today,
    activityMetrics: nextMetrics,
    activeSeconds: includeActiveTime ? state.today.activeSeconds + safeSeconds : state.today.activeSeconds,
    distractionSeconds: state.today.distractionSeconds + sampledIdleSeconds,
    appUsage: appUsage.sort((a, b) => b.minutes - a.minutes).slice(0, 8),
    timeline: mergeTimelineBlock(state.today.timeline, appName, category, colorForCategory[category], now, safeSeconds),
  };
  return {
    ...state,
    today: { ...nextToday, inputScore: calculateFlowIndex(nextToday) },
  };
};

export const applyActivityAggregate = (state: AppState, aggregate: ActivityAggregate): AppState => {
  if (!aggregate.hasData) return state;
  const timelineSwitches = Math.max(0, aggregate.timeline.length - 1);
  const existingMetrics = state.today.activityMetrics ?? EMPTY_ACTIVITY_METRICS;
  const aggregateMetrics = aggregate.activityMetrics ?? {};
  const nextToday = {
    ...state.today,
    activeSeconds: Math.max(0, Math.round(aggregate.activeSeconds)),
    distractionSeconds: Math.max(0, Math.round(aggregate.idleSeconds)),
    activityMetrics: mergeActivityMetrics(existingMetrics, {
      ...aggregateMetrics,
      activeSeconds: aggregateMetrics.activeSeconds ?? aggregate.activeSeconds,
      idleSeconds: aggregateMetrics.idleSeconds ?? aggregate.idleSeconds,
      appSwitches: aggregateMetrics.appSwitches ?? timelineSwitches,
      sampleCount: aggregateMetrics.sampleCount ?? aggregate.timeline.length,
      lastAppName: aggregate.timeline.at(-1)?.label ?? existingMetrics.lastAppName,
    }),
    appUsage: aggregate.appUsage,
    timeline: aggregate.timeline,
  };
  return {
    ...state,
    today: { ...nextToday, inputScore: calculateFlowIndex(nextToday) },
  };
};

export const applyExternalUsageSummary = (state: AppState, entries: ExternalUsageEntry[]): AppState => {
  const appUsage = entries
    .filter((entry) => entry.name && entry.seconds > 0)
    .map((entry) => {
      const category = categorizeApp(entry.name);
      const readableId = entry.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const fallbackId = Array.from(entry.name.trim()).map((char) => char.codePointAt(0)?.toString(16) ?? '0').join('');
      return {
        id: `app-${readableId || fallbackId}`,
        name: entry.name,
        category,
        minutes: entry.seconds / 60,
        color: colorForCategory[category],
        glyph: glyphForApp(entry.name),
        trend: 0,
      } satisfies AppUsage;
    })
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 8);
  if (appUsage.length === 0) return state;
  const nextToday = {
    ...state.today,
    activeSeconds: appUsage.reduce((total, item) => total + item.minutes * 60, 0),
    activityMetrics: mergeActivityMetrics(state.today.activityMetrics, {
      activeSeconds: appUsage.reduce((total, item) => total + item.minutes * 60, 0),
      sampleCount: appUsage.length,
      lastAppName: appUsage[0]?.name,
    }),
    appUsage,
  };
  return {
    ...state,
    today: { ...nextToday, inputScore: calculateFlowIndex(nextToday) },
  };
};

export const addFocusProgress = (state: AppState, seconds: number, now = new Date()): AppState => {
  const safeSeconds = Math.max(0, Math.round(seconds));
  if (safeSeconds === 0) return state;
  const gainedXp = Math.max(1, Math.floor(safeSeconds / 60) * 8);
  let nextLevel = state.pet.level;
  let remainingXp = state.pet.experience + gainedXp;
  let threshold = xpForNextLevel(nextLevel);
  while (remainingXp >= threshold) {
    remainingXp -= threshold;
    nextLevel += 1;
    threshold = xpForNextLevel(nextLevel);
  }
  const didLevelUp = nextLevel > state.pet.level;
  const nextToday = {
    ...state.today,
    focusSeconds: state.today.focusSeconds + safeSeconds,
    activeSeconds: state.today.activeSeconds + safeSeconds,
    sessionsCompleted: state.today.sessionsCompleted + 1,
  };
  return {
    ...state,
    pet: {
      ...state.pet,
      level: nextLevel,
      experience: remainingXp,
      coins: state.pet.coins + Math.max(1, Math.floor(safeSeconds / 300)),
      energy: Math.max(0, state.pet.energy - Math.floor(safeSeconds / 900)),
      hunger: Math.max(0, state.pet.hunger - Math.floor(safeSeconds / 1200)),
      mood: didLevelUp ? 'proud' : 'focused',
    },
    today: { ...nextToday, inputScore: calculateFlowIndex(nextToday) },
    sessions: [
      ...state.sessions,
      {
        id: `focus-${now.getTime()}`,
        startedAt: new Date(now.getTime() - safeSeconds * 1000).toISOString(),
        endedAt: now.toISOString(),
        durationSeconds: safeSeconds,
        mode: 'focus',
      },
    ],
    petJournal: didLevelUp
      ? appendJournal(appendJournal(state.petJournal, {
        createdAt: now.toISOString(),
        text: `完成了 ${formatDuration(safeSeconds)} 的专注，Mochi 记下了这段时间。`,
        kind: 'focus',
      }), {
        createdAt: now.toISOString(),
        text: `Mochi 升到了 Lv.${nextLevel}，谢谢你一直陪着它。`,
        kind: 'level-up',
      })
      : appendJournal(state.petJournal, {
        createdAt: now.toISOString(),
        text: `完成了 ${formatDuration(safeSeconds)} 的专注，Mochi 记下了这段时间。`,
        kind: 'focus',
      }),
  };
};

export const feedPet = (state: AppState, now = new Date()): AppState => ({
  ...state,
  pet: {
    ...state.pet,
    hunger: Math.min(100, state.pet.hunger + 24),
    affection: Math.min(100, state.pet.affection + 4),
    mood: 'content',
    coins: Math.max(0, state.pet.coins - 12),
    lastFedAt: now.toISOString(),
  },
  petJournal: appendJournal(state.petJournal, {
    createdAt: now.toISOString(),
    text: '你给 Mochi 喂了一条小鱼干，今天的陪伴又靠近了一点。',
    kind: 'feed',
  }),
});

export const setPetMoodFromState = (state: AppState): AppState => {
  const mood: PetMood = state.pet.hunger < 30 ? 'hungry' : state.pet.energy < 25 ? 'sleepy' : state.pet.mood;
  return mood === state.pet.mood ? state : { ...state, pet: { ...state.pet, mood } };
};
