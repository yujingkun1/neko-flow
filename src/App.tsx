import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Download,
  Check,
  Cloud,
  Coffee,
  Keyboard,
  LockKeyhole,
  Monitor,
  MoreHorizontal,
  MousePointer2,
  Power,
  PauseCircle,
  Plus,
  Radar,
  Search,
  ShieldCheck,
  TimerReset,
  Zap,
  X,
} from 'lucide-react';
import { createActivitySampler, type ActivitySample } from './core/activity';
import { decryptBackup, encryptBackup, loadFlowHistory, recordAchievementHistory, recordFlowSnapshot, saveAutomaticBackup, type DailyFlowSnapshot, type EncryptedBackup } from './core/analytics';
import {
  addFocusProgress,
  applyActivityAggregate,
  applyExternalUsageSummary,
  AppState,
  calculateActivityScores,
  createInitialState,
  EMPTY_ACTIVITY_METRICS,
  feedPet,
  formatDuration,
  getDateKey,
  setPetMoodFromState,
  recordActivity,
  ViewKey,
  type TaskReminder,
} from './core/domain';
import { exportState, loadState, saveState } from './core/storage';
import { completeTaskReminder, getDueTaskReminders, markTaskReminderNotified, removeTaskReminder, upsertTaskReminder } from './core/reminders';
import {
  createFocusRuntime,
  claimFocusCredit,
  createBreakRuntime,
  elapsedForRuntime,
  finishFocusRuntime,
  loadFocusRuntime,
  pauseFocusRuntime,
  resumeFocusRuntime,
  saveFocusRuntime,
  subscribeFocusRuntime,
  type FocusMode,
  type SharedFocusRuntime,
} from './core/focusRuntime';
import { closeCompanionWindow, getActivitySnapshot, getPlatformSnapshot, getTrackingCapabilities, openCompanionWindow, persistActivitySample, PlatformSnapshot, TrackingCapabilities } from './platform/runtime';
import { getMobileCapabilities, getMobileUsageSummary, MobileCapabilities, requestMobileUsagePermission, requestScreenTimeAuthorization } from './platform/mobile';
import { FocusCard } from './components/FocusCard';
import { FriendsView } from './components/FriendsView';
import { PetRoom } from './components/PetRoom';
import { PetCollection } from './components/PetCollection';
import { PetJournal } from './components/PetJournal';
import { PixelPet } from './components/PixelPet';
import { Sidebar } from './components/Sidebar';
import { StatCard } from './components/StatCard';
import { TimelinePanel } from './components/TimelinePanel';
import { UsageBars } from './components/UsageBars';
import { FlowTrend } from './components/FlowTrend';
import { TaskReminderPanel } from './components/TaskReminderPanel';
import { RichPresencePanel } from './components/RichPresencePanel';
import { isRichPresenceEnabled, publishRichPresence } from './social/richPresence';
import { getAutostartCapabilities, setAutostart, type AutostartCapabilities } from './platform/autostart';

function formatDayLabel(date = new Date()): string {
  return new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' }).format(date);
}

function mergeSampleCounters(state: AppState, sample: Pick<ActivitySample, 'appName' | 'timestamp' | 'inputEvents' | 'mouseEvents'>): AppState {
  const metrics = state.today.activityMetrics ?? EMPTY_ACTIVITY_METRICS;
  return {
    ...state,
    today: {
      ...state.today,
      activityMetrics: {
        ...metrics,
        inputEvents: metrics.inputEvents + Math.max(0, Math.round(sample.inputEvents)),
        mouseEvents: metrics.mouseEvents + Math.max(0, Math.round(sample.mouseEvents)),
        lastAppName: sample.appName,
        lastSampledAt: sample.timestamp,
      },
    },
  };
}

function recordIdleSample(state: AppState, sample: ActivitySample): AppState {
  const metrics = state.today.activityMetrics ?? EMPTY_ACTIVITY_METRICS;
  const switchCount = metrics.lastAppName && metrics.lastAppName.toLowerCase() !== sample.appName.toLowerCase() ? 1 : 0;
  return {
    ...state,
    today: {
      ...state.today,
      distractionSeconds: state.today.distractionSeconds + 15,
      activityMetrics: {
        ...metrics,
        inputEvents: metrics.inputEvents + Math.max(0, Math.round(sample.inputEvents)),
        mouseEvents: metrics.mouseEvents + Math.max(0, Math.round(sample.mouseEvents)),
        appSwitches: metrics.appSwitches + switchCount,
        idleSeconds: metrics.idleSeconds + 15,
        sampleCount: metrics.sampleCount + 1,
        lastAppName: sample.appName,
        lastSampledAt: sample.timestamp,
      },
    },
  };
}

function activityLabel(sample: ActivitySample, privacyMode: boolean): string {
  if (privacyMode || !sample.windowTitle || sample.appName === '离开桌面') return sample.appName;
  if (!/(chrome|chromium|safari|firefox|edge|浏览器)/i.test(sample.appName)) return sample.appName;
  if (sample.siteDomain) return `${sample.appName} · ${sample.siteDomain}`;
  const title = sample.windowTitle.replace(/\s+[-—|·]\s+(Google Chrome|Chromium|Safari|Firefox|Microsoft Edge)$/i, '').trim();
  return title ? `${sample.appName} · ${title.slice(0, 64)}` : sample.appName;
}

function App() {
  const [state, setState] = useState<AppState>(() => loadState());
  const [activeView, setActiveView] = useState<ViewKey>('overview');
  const [focusRuntime, setFocusRuntime] = useState<SharedFocusRuntime>(() => loadFocusRuntime());
  const [focusClock, setFocusClock] = useState(() => Date.now());
  const [toast, setToast] = useState<string>();
  const [platform, setPlatform] = useState<PlatformSnapshot>();
  const [mobileCapabilities, setMobileCapabilities] = useState<MobileCapabilities>();
  const [autostartCapabilities, setAutostartCapabilities] = useState<AutostartCapabilities>();
  const [trackingCapabilities, setTrackingCapabilities] = useState<TrackingCapabilities>();
  const [flowHistory, setFlowHistory] = useState<DailyFlowSnapshot[]>(() => loadFlowHistory());
  const [lastActivity, setLastActivity] = useState('正在读取活动状态');
  const [ignoredAppDraft, setIgnoredAppDraft] = useState('');
  const focusRuntimeRef = useRef<SharedFocusRuntime>(focusRuntime);
  const settingsRef = useRef(state.settings);
  const focusStatus = focusRuntime.status;
  const focusMode: FocusMode = focusRuntime.mode;
  const elapsedSeconds = elapsedForRuntime(focusRuntime, focusClock);

  useEffect(() => {
    const applyRuntime = (next: SharedFocusRuntime) => {
      const current = focusRuntimeRef.current;
      if (next.updatedAt < current.updatedAt || (next.sessionId === current.sessionId && next.updatedAt === current.updatedAt && next.status === current.status)) return;
      focusRuntimeRef.current = next;
      setFocusRuntime(next);
      setFocusClock(Date.now());
    };
    const syncFocusRuntime = () => applyRuntime(loadFocusRuntime());
    const timer = window.setInterval(syncFocusRuntime, 1000);
    const unsubscribe = subscribeFocusRuntime(applyRuntime);
    window.addEventListener('storage', syncFocusRuntime);
    return () => {
      window.clearInterval(timer);
      unsubscribe();
      window.removeEventListener('storage', syncFocusRuntime);
    };
  }, []);

  useEffect(() => {
    setFocusClock(Date.now());
    if (focusRuntime.status !== 'running') return undefined;
    const timer = window.setInterval(() => setFocusClock(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [focusRuntime.sessionId, focusRuntime.status]);

  useEffect(() => {
    settingsRef.current = state.settings;
  }, [state.settings]);

  useEffect(() => {
    const todayKey = getDateKey();
    if (state.today.dateKey !== todayKey) {
      const fresh = createInitialState();
      setState({ ...fresh, pet: { ...fresh.pet, level: state.pet.level, experience: state.pet.experience, coins: state.pet.coins } });
    }
  }, [state.pet.coins, state.pet.experience, state.pet.level, state.today.dateKey]);

  useEffect(() => {
    saveState(state);
    saveAutomaticBackup(state);
    recordAchievementHistory(state.today.appUsage, state.today.activityMetrics ?? EMPTY_ACTIVITY_METRICS);
    setFlowHistory(recordFlowSnapshot(state));
  }, [state]);

  useEffect(() => {
    const syncFromCompanion = () => {
      const next = loadState();
      setState((current) => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    };
    window.addEventListener('storage', syncFromCompanion);
    const syncTimer = window.setInterval(syncFromCompanion, 1000);
    return () => {
      window.removeEventListener('storage', syncFromCompanion);
      window.clearInterval(syncTimer);
    };
  }, []);

  useEffect(() => {
    void getPlatformSnapshot().then(async (nextPlatform) => {
      setPlatform(nextPlatform);
      if (nextPlatform.isDesktopShell) {
        if (state.settings.showOverlay) {
          void openCompanionWindow().then((opened) => {
            if (!opened) setToast('悬浮宠物窗口暂时无法打开，请重试');
          });
        } else {
          void closeCompanionWindow();
        }
      }
      if (nextPlatform.isDesktopShell) {
        void getActivitySnapshot().then((snapshot) => {
          if (snapshot) setState((current) => applyActivityAggregate(current, snapshot));
        });
      }
      const capabilities = await getMobileCapabilities();
      if (capabilities) setMobileCapabilities(capabilities);
      const autostart = await getAutostartCapabilities();
      setAutostartCapabilities(autostart);
      setTrackingCapabilities(await getTrackingCapabilities());
      if (!nextPlatform.isDesktopShell && capabilities?.canReadAppUsage) {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        const summary = await getMobileUsageSummary(start.getTime(), Date.now());
        if (summary?.apps?.length) {
          setState((current) => applyExternalUsageSummary(current, summary.apps.map((entry) => ({ name: entry.appName, seconds: entry.seconds }))));
        }
      }
    });
  }, []);

  useEffect(() => {
    const sampler = createActivitySampler((sample) => {
      const settings = settingsRef.current;
      const isIgnored = settings.ignoredApps.some((item) => item.toLowerCase() === sample.appName.toLowerCase());
      const trackedAppName = activityLabel(sample, settings.privacyMode);
      if (!settings.activityTrackingEnabled) {
        setLastActivity('活动记录已暂停');
      } else if (isIgnored) {
        setLastActivity(`${sample.appName} · 已忽略`);
      } else {
        setLastActivity(sample.isActive ? `${sample.appName} · 活跃中` : '离开桌面 · 已暂停记录');
      }
      if (sample.isActive && settings.activityTrackingEnabled && !isIgnored) {
        const sampledAt = new Date(sample.timestamp);
        const signal = {
          inputEvents: sample.inputEvents,
          mouseEvents: sample.mouseEvents,
          idleSeconds: Math.min(15, Math.max(0, sample.idleSeconds)),
          sampledAt: sample.timestamp,
        };
        if (sample.isDesktopShell) {
          void persistActivitySample({
            dateKey: getDateKey(sampledAt),
            sampledAt: sample.timestamp,
            startHour: sampledAt.getHours() + sampledAt.getMinutes() / 60 + sampledAt.getSeconds() / 3600,
            appName: trackedAppName,
            seconds: 15,
            active: true,
            siteDomain: settings.privacyMode ? undefined : sample.siteDomain,
          }).then((snapshot) => {
            if (snapshot) {
              setState((current) => mergeSampleCounters(applyActivityAggregate(current, snapshot), sample));
            } else {
              setState((current) => recordActivity(current, trackedAppName, 15, focusRuntimeRef.current.status !== 'running', sampledAt, signal));
            }
          });
        } else {
          setState((current) => recordActivity(current, trackedAppName, 15, focusRuntimeRef.current.status !== 'running', sampledAt, signal));
        }
      } else if (sample.isDesktopShell && !sample.isActive && settings.activityTrackingEnabled) {
        const sampledAt = new Date(sample.timestamp);
        void persistActivitySample({
          dateKey: getDateKey(sampledAt),
          sampledAt: sample.timestamp,
          startHour: sampledAt.getHours() + sampledAt.getMinutes() / 60 + sampledAt.getSeconds() / 3600,
          appName: '离开桌面',
          seconds: 15,
          active: false,
          siteDomain: undefined,
        }).then((snapshot) => {
          if (snapshot) setState((current) => mergeSampleCounters(applyActivityAggregate(current, snapshot), sample));
          else setState((current) => recordIdleSample(current, sample));
        });
      }
    });
    sampler.start();
    return sampler.stop;
  }, []);

  useEffect(() => {
    const details = focusStatus === 'running' ? `正在和 ${state.pet.name} 专注` : `和 ${state.pet.name} 一起休息`;
    const payload = { details, state: `Neko Flow · Lv.${state.pet.level}`, startedAt: focusStatus === 'running' ? Date.now() : undefined };
    (['discord', 'steam'] as const).forEach((provider) => {
      if (isRichPresenceEnabled(provider)) void publishRichPresence(provider, payload);
    });
  }, [focusStatus, focusRuntime.sessionId, state.pet.name, state.pet.level]);

  useEffect(() => {
    if (!toast) return undefined;
    const timeout = window.setTimeout(() => setToast(undefined), 2600);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const focusMinutes = Math.round(state.today.focusSeconds / 60);
  const petMood = useMemo(() => setPetMoodFromState(state).pet.mood, [state]);
  const activityScores = useMemo(() => calculateActivityScores(state.today.activityMetrics ?? EMPTY_ACTIVITY_METRICS), [state.today.activityMetrics]);
  const dateLabel = formatDayLabel();

  const persistFocus = (next: SharedFocusRuntime) => {
    const persisted = { ...next, updatedAt: Date.now() };
    focusRuntimeRef.current = persisted;
    setFocusRuntime(persisted);
    setFocusClock(Date.now());
    saveFocusRuntime(persisted);
    return persisted;
  };

  const startFocus = () => {
    const current = focusRuntimeRef.current;
    const next = current.status === 'paused' ? resumeFocusRuntime(current) : createFocusRuntime(current.mode);
    persistFocus(next);
    setToast('Mochi 已经坐好，专注开始');
  };

  const pauseFocus = () => {
    const current = focusRuntimeRef.current;
    const next = pauseFocusRuntime(current, Date.now());
    persistFocus(next);
    setToast('计时已暂停，随时可以继续');
  };

  const finishFocus = () => {
    const current = focusRuntimeRef.current;
    const next = finishFocusRuntime(current, Date.now());
    const duration = elapsedForRuntime(next);
    if (current.phase === 'break') {
      persistFocus({ ...createFocusRuntime(current.mode), status: 'idle', startedAt: undefined, elapsedSeconds: 0 });
      setToast('休息结束，准备好下一轮了吗？');
      return;
    }
    if (duration > 0 && claimFocusCredit(current.sessionId)) {
      persistFocus(next);
      setState((currentState) => addFocusProgress(currentState, duration));
      if (current.mode === 'pomodoro' && settingsRef.current.autoStart) {
        persistFocus(createBreakRuntime());
        setToast('本轮完成，5 分钟休息开始');
        notifyTaskReminder('这一轮专注完成了，休息 5 分钟再继续吧。');
      } else {
        setToast(`完成 ${formatDuration(duration)}，Mochi 获得了新的经验`);
      }
    } else if (duration <= 0) {
      persistFocus(next);
      setToast('先开始一轮专注，再来领取经验吧');
    } else {
      setToast('另一扇窗口已经记下了这一轮专注');
    }
  };

  const resetFocus = () => {
    const current = focusRuntimeRef.current;
    persistFocus({ ...createFocusRuntime(current.mode), status: 'idle', startedAt: undefined, elapsedSeconds: 0 });
  };

  const handleFocusModeChange = (mode: FocusMode) => {
    const current = focusRuntimeRef.current;
    if (current.status === 'running' || current.status === 'paused') return;
    persistFocus({ ...createFocusRuntime(mode), status: 'idle', startedAt: undefined, elapsedSeconds: 0 });
  };

  const notifyTaskReminder = (message: string) => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification('Neko Flow', { body: message });
    }
    if (!settingsRef.current.soundEnabled || typeof window === 'undefined') return;
    try {
      const AudioContextCtor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) return;
      const context = new AudioContextCtor();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 660;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.06, context.currentTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.22);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.24);
      oscillator.addEventListener('ended', () => { void context.close(); }, { once: true });
    } catch {
      // A locked audio context should never interrupt the timer.
    }
  };

  useEffect(() => {
    const checkTaskReminders = () => {
      if (!state.settings.autoStart) return;
      const due = getDueTaskReminders(state.reminders);
      if (due.length === 0) return;
      due.forEach((reminder) => {
        notifyTaskReminder(reminder.title);
        setToast(`提醒：${reminder.title}`);
      });
      setState((current) => due.reduce((next, reminder) => markTaskReminderNotified(next, reminder.id), current));
    };
    checkTaskReminders();
    const timer = window.setInterval(checkTaskReminders, 1000);
    return () => window.clearInterval(timer);
  }, [state.reminders, state.settings.autoStart]);

  useEffect(() => {
    if (focusRuntime.status !== 'running' || focusRuntime.mode === 'stopwatch') return;
    if (elapsedSeconds < focusRuntime.targetSeconds) return;
    const wasBreak = focusRuntime.phase === 'break';
    finishFocus();
    if (wasBreak) notifyTaskReminder('休息结束，准备好下一轮了吗？');
  }, [elapsedSeconds, focusRuntime.mode, focusRuntime.status, focusRuntime.targetSeconds]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      const focusShortcut = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'enter';
      const globalShortcutFallback = (event.metaKey || event.ctrlKey)
        && ((event.shiftKey && event.key.toLowerCase() === 'f') || (event.altKey && event.key.toLowerCase() === 'n'));
      if (!focusShortcut && !globalShortcutFallback) return;
      event.preventDefault();
      if (focusStatus === 'running') pauseFocus();
      else startFocus();
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [focusStatus]);

  useEffect(() => {
    if (!platform?.isDesktopShell) return undefined;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void import('@tauri-apps/api/event').then(async ({ listen }) => {
      if (disposed) return;
      try {
        const removeListener = await listen('global-focus-shortcut', () => {
          const current = focusRuntimeRef.current;
          if (current.status === 'running') {
            persistFocus(pauseFocusRuntime(current));
            setToast('全局快捷键已暂停计时');
          } else {
            persistFocus(current.status === 'paused' ? resumeFocusRuntime(current) : createFocusRuntime(current.mode));
            setToast('全局快捷键已开始专注');
          }
        });
        if (disposed) removeListener();
        else unlisten = removeListener;
      } catch (error) {
        console.warn('Unable to listen for global focus shortcut', error);
      }
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [platform?.isDesktopShell]);

  const toggleCompanion = () => {
    const next = !state.settings.showOverlay;
    setState((current) => ({ ...current, settings: { ...current.settings, showOverlay: next } }));
    if (next) {
      void openCompanionWindow().then((opened) => {
        setToast(opened ? '桌面伴侣窗口已打开' : '悬浮宠物窗口暂时无法打开，请重试');
      });
      return;
    }
    void closeCompanionWindow();
    setToast('桌面伴侣模式已关闭');
  };

  const toggleAutostart = async () => {
    if (!autostartCapabilities?.supported) {
      setToast(autostartCapabilities?.reason ?? '当前平台不支持自动启动');
      return;
    }
    try {
      const next = await setAutostart(!autostartCapabilities.enabled);
      setAutostartCapabilities(next);
      setToast(next.enabled ? '已开启登录时自动启动' : '已关闭登录时自动启动');
    } catch (error) {
      setToast(error instanceof Error ? error.message : '自动启动设置失败');
    }
  };

  const toggleTaskReminder = () => {
    const next = !state.settings.autoStart;
    setState((current) => ({ ...current, settings: { ...current.settings, autoStart: next } }));
    if (next && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission().then((permission) => {
        setToast(permission === 'granted' ? '任务提醒已开启' : '任务提醒已开启，系统通知权限未授予');
      });
    } else {
      setToast(next ? '任务提醒已开启' : '任务提醒已关闭');
    }
  };

  const saveTaskReminder = (reminder: TaskReminder) => {
    setState((current) => upsertTaskReminder(current, reminder));
    setToast('下一次提醒已保存');
  };

  const completeTaskReminderLocal = (id: string) => {
    setState((current) => completeTaskReminder(current, id));
    setToast('提醒已完成');
  };

  const removeTaskReminderLocal = (id: string) => {
    setState((current) => removeTaskReminder(current, id));
    setToast('提醒已删除');
  };

  const handleFeed = () => {
    if (state.pet.coins < 12) {
      setToast('还差一点小鱼干，完成一轮专注就能赚到');
      return;
    }
    setState((current) => feedPet(current));
    setToast('Mochi 吃饱了，亲密度上升');
  };

  const addIgnoredApp = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextApp = ignoredAppDraft.trim();
    if (!nextApp) return;
    if (state.settings.ignoredApps.some((item) => item.toLowerCase() === nextApp.toLowerCase())) {
      setToast('这个应用已经在黑名单里了');
      return;
    }
    setState((current) => ({
      ...current,
      settings: { ...current.settings, ignoredApps: [...current.settings.ignoredApps, nextApp] },
    }));
    setIgnoredAppDraft('');
    setToast(`${nextApp} 已加入隐私黑名单`);
  };

  const removeIgnoredApp = (appName: string) => {
    setState((current) => ({
      ...current,
      settings: { ...current.settings, ignoredApps: current.settings.ignoredApps.filter((item) => item !== appName) },
    }));
    setToast(`${appName} 已恢复记录`);
  };

  const requestUsageAccess = () => {
    void requestMobileUsagePermission().then((capabilities) => {
      if (capabilities) {
        setMobileCapabilities(capabilities);
        setToast(capabilities.usagePermissionGranted ? '已开启使用情况访问' : (capabilities.message ?? '请完成系统授权'));
      }
    });
  };

  const requestScreenTimeAccess = () => {
    void requestScreenTimeAuthorization().then((capabilities) => {
      if (capabilities) {
        setMobileCapabilities(capabilities);
        setToast(capabilities.screenTimeAuthorized ? 'Screen Time 已授权' : (capabilities.message ?? '请完成 Screen Time 授权'));
      }
    });
  };

  const downloadEncryptedBackup = async () => {
    const passphrase = typeof window === 'undefined' ? '' : window.prompt('为加密备份设置密码（请妥善保存）') ?? '';
    if (!passphrase) return;
    try {
      const backup = await encryptBackup(state, passphrase);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `neko-flow-${state.today.dateKey}.encrypted.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setToast('加密备份已导出');
    } catch {
      setToast('当前环境无法完成加密备份');
    }
  };

  const restoreEncryptedBackup = async (file: File) => {
    const passphrase = typeof window === 'undefined' ? '' : window.prompt('输入加密备份密码') ?? '';
    if (!passphrase) return;
    try {
      const backup = JSON.parse(await file.text()) as EncryptedBackup;
      const restored = await decryptBackup(backup, passphrase);
      if (!restored?.pet || !restored?.today || !restored?.settings) throw new Error('invalid backup');
      setState(restored);
      setToast('加密备份已恢复');
    } catch {
      setToast('密码错误或备份文件无效');
    }
  };

  const handlePetUpload = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setToast('请选择图片文件');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setToast('图片请控制在 2 MB 以内');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      setState((current) => ({ ...current, pet: { ...current.pet, species: 'custom', customImage: reader.result as string } }));
      setToast('你的宠物形象已加入小屋');
    };
    reader.onerror = () => setToast('图片读取失败，请重试');
    reader.readAsDataURL(file);
  };

  const renderOverview = () => (
    <>
      <FocusCard
        petName={state.pet.name}
        species={state.pet.species}
        customImage={state.pet.customImage}
        mood={petMood}
        status={focusStatus}
        elapsedSeconds={elapsedSeconds}
        targetSeconds={focusRuntime.targetSeconds}
        mode={focusMode}
        phase={focusRuntime.phase}
        flowIndex={state.today.inputScore}
        onModeChange={handleFocusModeChange}
        onStart={startFocus}
        onPause={pauseFocus}
        onFinish={finishFocus}
        onReset={resetFocus}
      />
      <div className="stats-grid">
        <StatCard label="专注时间" value={formatDuration(state.today.focusSeconds)} detail="比昨天多 18 分钟" tone="coral" trend={18} icon={TimerReset} />
        <StatCard label="活跃时间" value={formatDuration(state.today.activeSeconds)} detail="电脑前的有效时间" tone="sage" icon={Monitor} />
        <StatCard label="心流指数" value={`${state.today.inputScore}`} detail="输入与切换的综合评分" tone="sand" trend={8} icon={Zap} />
        <StatCard label="连续专注" value={`${state.pet.streak} 天`} detail="保持你的节奏" tone="rose" icon={Coffee} />
      </div>
      <div className="content-grid content-grid-main">
        <UsageBars items={state.today.appUsage} onOpenTimeline={() => setActiveView('timeline')} />
        <PetRoom pet={{ ...state.pet, mood: petMood }} onFeed={handleFeed} onOpenPet={() => setActiveView('pet')} compact />
      </div>
      <TimelinePanel blocks={state.today.timeline} appUsage={state.today.appUsage} activityMetrics={state.today.activityMetrics} onOpen={() => setActiveView('timeline')} compact />
    </>
  );

  const renderTimeline = () => (
    <div className="view-stack">
      <div className="page-intro"><div><span className="section-kicker">DIGITAL TRACE</span><h2>你的时间，留下了什么？</h2><p>把一天切成可以看懂的片段，找回真正投入的时刻。</p></div><div className="intro-pill"><ShieldCheck size={15} /> 隐私模式已开启</div></div>
      <TimelinePanel blocks={state.today.timeline} appUsage={state.today.appUsage} activityMetrics={state.today.activityMetrics} onOpen={() => undefined} />
      <div className="content-grid content-grid-main">
        <UsageBars items={state.today.appUsage} onOpenTimeline={() => undefined} />
        <section className="panel activity-score-panel">
          <div className="panel-heading"><div><span className="section-kicker">FLOW INDEX</span><h3>心流构成</h3></div><MoreHorizontal size={18} /></div>
          <div className="score-ring" style={{ background: `conic-gradient(var(--coral) 0 ${state.today.inputScore}%, #e6e0d8 ${state.today.inputScore}% 100%)` }}><div><strong>{state.today.inputScore}</strong><span>/100</span></div></div>
          <div className="score-notes"><div><Keyboard size={15} /><span>输入节奏</span><b>{activityScores.input}</b></div><div><MousePointer2 size={15} /><span>鼠标移动</span><b>{activityScores.mouse}</b></div><div><PauseCircle size={15} /><span>切换稳定度</span><b>{activityScores.switching}</b></div><div><TimerReset size={15} /><span>空闲控制</span><b>{activityScores.idle}</b></div></div>
        </section>
      </div>
      <FlowTrend history={flowHistory} />
    </div>
  );

  const renderPet = () => (
    <div className="view-stack pet-view">
      <div className="page-intro"><div><span className="section-kicker">A LITTLE LIFE</span><h2>慢慢养大你的陪伴。</h2><p>每一段专注都会变成 Mochi 的经验、能量和故事。</p></div><div className="streak-pill"><span className="streak-dot" /> 连续专注 {state.pet.streak} 天</div></div>
      <div className="pet-view-grid">
        <PetRoom pet={{ ...state.pet, mood: petMood }} onFeed={handleFeed} onOpenPet={() => undefined} />
        <section className="panel pet-progress-panel">
          <div className="panel-heading"><div><span className="section-kicker">GROWTH LOG</span><h3>成长记录</h3></div><span className="level-label">LEVEL {state.pet.level}</span></div>
          <div className="growth-hero"><PixelPet mood={petMood} species={state.pet.species} customImage={state.pet.customImage} size="small" /><div><strong>今天也有好好陪伴</strong><span>还需要 {Math.max(1, 100 - Math.round((state.pet.experience / 1000) * 100))} 点经验升级</span></div></div>
          <div className="milestone-list"><div className="milestone is-done"><span><Check size={14} /></span><div><b>第一次专注</b><small>和 Mochi 认识的第一天</small></div><em>已完成</em></div><div className="milestone is-done"><span><Check size={14} /></span><div><b>连续 3 天</b><small>把节奏变成习惯</small></div><em>已完成</em></div><div className="milestone"><span>03</span><div><b>连续 7 天</b><small>解锁窗边的盆栽家具</small></div><em>还差 1 天</em></div><div className="milestone"><span>04</span><div><b>累计专注 20 小时</b><small>解锁新的夜间动作</small></div><em>{Math.min(99, Math.round((focusMinutes / 1200) * 100))}%</em></div></div>
        </section>
      </div>
      <PetCollection pet={state.pet} onSelectSpecies={(species) => setState((current) => ({ ...current, pet: { ...current.pet, species, customImage: species === 'custom' ? current.pet.customImage : undefined } }))} onUpload={handlePetUpload} onClearCustom={() => setState((current) => ({ ...current, pet: { ...current.pet, species: 'mochi', customImage: undefined } }))} />
      <PetJournal entries={state.petJournal} />
    </div>
  );

  const renderSettings = () => (
    <div className="view-stack settings-view">
      <div className="page-intro"><div><span className="section-kicker">PREFERENCES</span><h2>把陪伴调成你的样子。</h2><p>所有数据默认留在本机，设置也会跟着你。</p></div></div>
      <div className="settings-list">
        <SettingRow icon={LockKeyhole} label="隐私模式" description="只保存应用名称和时长，不记录窗口标题。" checked={state.settings.privacyMode} onToggle={() => setState((current) => ({ ...current, settings: { ...current.settings, privacyMode: !current.settings.privacyMode } }))} />
        <SettingRow icon={Bell} label="任务提醒" description="在需要休息或下一轮开始时提醒你。" checked={state.settings.autoStart} onToggle={toggleTaskReminder} />
        <SettingRow icon={Monitor} label="桌面伴侣模式" description="打开一个轻量的悬浮宠物窗口。桌面端将支持置顶与多屏。" checked={state.settings.showOverlay} onToggle={toggleCompanion} />
        <SettingRow icon={Power} label="登录时自动启动" description={autostartCapabilities?.supported ? `${autostartCapabilities.mechanism ?? '系统设置'} · ${autostartCapabilities.location ?? '本机'}` : autostartCapabilities?.reason ?? '正在检测系统支持情况'} checked={Boolean(autostartCapabilities?.enabled)} onToggle={() => { void toggleAutostart(); }} />
        <SettingRow icon={Cloud} label="声音反馈" description="完成专注、喂食和升级时播放轻提示音。" checked={state.settings.soundEnabled} onToggle={() => setState((current) => ({ ...current, settings: { ...current.settings, soundEnabled: !current.settings.soundEnabled } }))} />
        <SettingRow icon={Radar} label="活动记录" description="按 15 秒采样应用名称和活跃时长，可随时暂停。" checked={state.settings.activityTrackingEnabled} onToggle={() => setState((current) => ({ ...current, settings: { ...current.settings, activityTrackingEnabled: !current.settings.activityTrackingEnabled } }))} />
      </div>
      <TaskReminderPanel
        reminders={state.reminders}
        onSave={saveTaskReminder}
        onComplete={completeTaskReminderLocal}
        onRemove={removeTaskReminderLocal}
      />
      <RichPresencePanel focusStatus={focusStatus} petName={state.pet.name} level={state.pet.level} />
      <section className="panel privacy-panel">
        <div className="panel-heading"><div><span className="section-kicker">PRIVATE LIST</span><h3>隐私黑名单</h3></div><Radar size={18} /></div>
        <p className="privacy-panel-copy">加入黑名单的应用不会进入时长统计和时间轴，规则只保存在本机。</p>
        <form className="ignore-form" onSubmit={addIgnoredApp}><input value={ignoredAppDraft} onChange={(event) => setIgnoredAppDraft(event.target.value)} placeholder="输入应用名称，例如 微信" aria-label="要忽略的应用名称" /><button type="submit"><Plus size={14} /> 添加</button></form>
        <div className="ignored-apps">{state.settings.ignoredApps.length === 0 ? <span className="ignored-empty">还没有加入应用</span> : state.settings.ignoredApps.map((appName) => <span className="ignored-chip" key={appName}>{appName}<button type="button" onClick={() => removeIgnoredApp(appName)} aria-label={`移除 ${appName}`}><X size={12} /></button></span>)}</div>
      </section>
      <section className="panel platform-panel"><div className="platform-heading"><div><span className="section-kicker">RUNTIME</span><h3>当前运行环境</h3></div><span className="platform-chip"><span className="status-dot" /> 已连接</span></div><div className="platform-details"><div><span>平台</span><b>{platform?.platform ?? '检测中…'}</b></div><div><span>模式</span><b>{platform?.isDesktopShell ? '桌面壳' : '浏览器预览'}</b></div><div><span>状态</span><b>{lastActivity}</b></div></div></section>
      {trackingCapabilities && <section className="panel tracking-capability-panel"><div className="panel-heading"><div><span className="section-kicker">ACTIVITY BRIDGE</span><h3>系统追踪能力</h3></div><span className="platform-chip"><span className="status-dot" /> {trackingCapabilities.source}</span></div><div className="tracking-capability-grid"><span>键盘活动 <b>{trackingCapabilities.keyboard ? '可用' : '受限'}</b></span><span>鼠标活动 <b>{trackingCapabilities.mouse ? '可用' : '受限'}</b></span><span>空闲检测 <b>{trackingCapabilities.idle ? '可用' : '受限'}</b></span><span>网站域名 <b>{trackingCapabilities.browserDomain ? '已连接' : '标题降级'}</b></span></div>{trackingCapabilities.keyboardReason && <p className="tracking-capability-note">键盘统计：{trackingCapabilities.keyboardReason}</p>}{trackingCapabilities.reason && <p className="tracking-capability-note">{trackingCapabilities.reason}</p>}</section>}
      {mobileCapabilities && <section className="panel native-capability-panel"><div className="platform-heading"><div><span className="section-kicker">NATIVE BRIDGE</span><h3>原生能力</h3></div><span className={`platform-chip ${mobileCapabilities.usagePermissionGranted || mobileCapabilities.screenTimeAuthorized ? '' : 'is-warn'}`}><span className="status-dot" /> {mobileCapabilities.platform}</span></div><div className="native-capability-copy"><p>{mobileCapabilities.message ?? (mobileCapabilities.canReadAppUsage ? '可以读取本机应用时长，并与好友状态保持同步。' : '当前保留在线状态和本机前后台能力。')}</p>{mobileCapabilities.canRequestUsagePermission && !mobileCapabilities.usagePermissionGranted && <button type="button" className="outline-action" onClick={requestUsageAccess}>打开使用情况授权</button>}{mobileCapabilities.canRequestScreenTimeAuthorization && !mobileCapabilities.screenTimeAuthorized && <button type="button" className="outline-action" onClick={requestScreenTimeAccess}>请求 Screen Time 授权</button>}</div><div className="native-capability-grid"><span>应用时长 <b>{mobileCapabilities.canReadAppUsage ? '可用' : '待授权'}</b></span><span>在线状态 <b>{mobileCapabilities.canReportPresence ? '可用' : '不可用'}</b></span><span>活跃应用 <b>{mobileCapabilities.canReadActiveApp ? '可用' : '受限'}</b></span><span>Screen Time <b>{mobileCapabilities.screenTimeAuthorized ? '已授权' : mobileCapabilities.screenTimeAvailable ? '待授权' : '不可用'}</b></span></div></section>}
      <div className="settings-actions"><button type="button" className="outline-action" onClick={() => { exportState(state); setToast('本地数据已导出'); }}><Download size={14} /> 导出本地数据</button><button type="button" className="outline-action" onClick={() => void downloadEncryptedBackup()}><LockKeyhole size={14} /> 导出加密备份</button><label className="outline-action backup-import-action"><Download size={14} /> 恢复加密备份<input type="file" accept="application/json,.json" onChange={(event) => { const file = event.target.files?.[0]; if (file) void restoreEncryptedBackup(file); event.currentTarget.value = ''; }} /></label><button type="button" className="reset-button" onClick={() => { setState(createInitialState()); setToast('已恢复演示数据'); }}>恢复演示数据</button></div>
    </div>
  );

  const renderFriends = () => <FriendsView state={state} focusStatus={focusStatus} />;

  const pageTitle: Record<ViewKey, string> = { overview: '晚安，Jingkun', timeline: '时间轨迹', pet: '宠物小屋', friends: '好友状态', settings: '设置' };
  const pageSubtitle: Record<ViewKey, string> = { overview: '今天也给自己留一点专注的空间。', timeline: '回看你把时间放在哪里。', pet: '专注会留下痕迹，陪伴会慢慢长大。', friends: '看看谁正在专注，送一点轻轻的鼓励。', settings: '本地优先，简单可控。' };

  return (
    <div className="app-shell">
      <Sidebar activeView={activeView} onChange={setActiveView} petLevel={state.pet.level} />
      <main className="main-content">
        <header className="topbar">
          <div className="mobile-brand"><span className="mobile-brand-mark">N</span><span>neko<span>flow</span></span><span className="mobile-page-title">{pageTitle[activeView]}</span></div>
          <div className="topbar-copy"><h1>{pageTitle[activeView]}</h1><p>{pageSubtitle[activeView]}</p></div>
          <div className="topbar-actions"><div className="date-stamp">{dateLabel}</div><button type="button" className="round-button" aria-label="搜索"><Search size={17} /></button><button type="button" className="round-button has-notice" aria-label="通知"><Bell size={17} /><span /></button><div className="user-avatar">J</div></div>
        </header>
        <div className="content-wrap">{activeView === 'overview' ? renderOverview() : activeView === 'timeline' ? renderTimeline() : activeView === 'pet' ? renderPet() : activeView === 'friends' ? renderFriends() : renderSettings()}</div>
      </main>
      {toast && <div className="toast" role="status"><span className="toast-check"><Check size={14} /></span>{toast}</div>}
    </div>
  );
}

interface SettingRowProps {
  icon: typeof LockKeyhole;
  label: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}

function SettingRow({ icon: Icon, label, description, checked, onToggle }: SettingRowProps) {
  return <div className="setting-row"><span className="setting-icon"><Icon size={18} /></span><div className="setting-copy"><b>{label}</b><span>{description}</span></div><button type="button" className={`switch ${checked ? 'is-on' : ''}`} aria-label={`${label}${checked ? '已开启' : '已关闭'}`} aria-pressed={checked} onClick={onToggle}><span /></button></div>;
}

export default App;
