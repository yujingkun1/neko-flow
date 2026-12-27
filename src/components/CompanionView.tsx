import { type CSSProperties, MouseEvent, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Fish, Heart, Pause, Play, X } from 'lucide-react';
import { formatTimer, loadState, saveState } from '../core/companionState';
import { addFocusProgress, feedPet, type PetMood, type PetSpecies } from '../core/domain';
import {
  claimFocusCredit,
  createBreakRuntime,
  createFocusRuntime,
  elapsedForRuntime,
  finishFocusRuntime,
  loadFocusRuntime,
  pauseFocusRuntime,
  resumeFocusRuntime,
  saveFocusRuntime,
  subscribeFocusRuntime,
  type FocusMode,
  type SharedFocusRuntime,
} from '../core/focusRuntime';
import { closeCompanionWindow, getMousePosition, isTauri, openDashboardWindow, type MousePositionSnapshot } from '../platform/runtime';
import { getFriends, loadSocialToken, openSocialEventStream, sendInteraction, socialApiConfigured, type SocialUser } from '../social/api';
import { PixelPet } from './PixelPet';
import { getDueTaskReminders, markTaskReminderNotified } from '../core/reminders';

const MODE_LABELS: Array<[FocusMode, string]> = [
  ['pomodoro', '番茄钟'],
  ['countdown', '倒计时'],
  ['stopwatch', '正计时'],
];

type PetAction = 'idle' | 'pounce' | 'grace' | 'heart' | 'stretch' | 'sneak' | 'hop';
type ReminderSound = 'chime' | 'purr' | 'spark';
type FriendAction = 'gift' | 'wave' | 'poke';

interface PawPrint {
  id: number;
  x: number;
  y: number;
  rotation: number;
}

interface SpeciesProfile {
  action: Exclude<PetAction, 'idle'>;
  actionText: string;
  unlockLevel: number;
  unlockHint: string;
  path: Array<{ x: number; y: number }>;
}

const SPECIES_PROFILES: Record<Exclude<PetSpecies, 'custom'>, SpeciesProfile> = {
  mochi: {
    action: 'pounce',
    actionText: 'Mochi 轻轻扑向了光点',
    unlockLevel: 1,
    unlockHint: '初始伙伴，喜欢追着光点跑',
    path: [{ x: -20, y: 7 }, { x: 22, y: -5 }, { x: 30, y: 13 }, { x: -25, y: 15 }],
  },
  mimi: {
    action: 'grace',
    actionText: 'Mimi 优雅地整理了一下尾巴',
    unlockLevel: 3,
    unlockHint: 'Lv.3 解锁优雅转身动作',
    path: [{ x: -25, y: -8 }, { x: 12, y: -17 }, { x: 28, y: 7 }, { x: -8, y: 18 }],
  },
  momo: {
    action: 'heart',
    actionText: 'Momo 跳起来送了一颗小心心',
    unlockLevel: 5,
    unlockHint: 'Lv.5 解锁爱心跳跃动作',
    path: [{ x: -18, y: 14 }, { x: 20, y: 15 }, { x: 27, y: -12 }, { x: -23, y: -13 }],
  },
  yuki: {
    action: 'stretch',
    actionText: 'Yuki 在窗边伸了个懒腰',
    unlockLevel: 7,
    unlockHint: 'Lv.7 解锁雪地伸展动作',
    path: [{ x: -29, y: 12 }, { x: -5, y: -14 }, { x: 27, y: -8 }, { x: 16, y: 17 }],
  },
  kumo: {
    action: 'sneak',
    actionText: 'Kumo 悄悄绕到你身边',
    unlockLevel: 9,
    unlockHint: 'Lv.9 解锁夜色潜行动作',
    path: [{ x: 27, y: 16 }, { x: -24, y: 17 }, { x: -30, y: -10 }, { x: 18, y: -16 }],
  },
  poyo: {
    action: 'hop',
    actionText: 'Poyo 开心地蹦了两下',
    unlockLevel: 12,
    unlockHint: 'Lv.12 解锁柠檬弹跳动作',
    path: [{ x: -21, y: -16 }, { x: 28, y: -14 }, { x: 20, y: 15 }, { x: -27, y: 10 }],
  },
};

const fallbackProfile: SpeciesProfile = {
  action: 'stretch',
  actionText: '你的自定义伙伴摆了摆尾巴',
  unlockLevel: 1,
  unlockHint: '自定义形象也会保留基础漫游动作',
  path: [{ x: -18, y: 10 }, { x: 18, y: -9 }, { x: 24, y: 14 }, { x: -22, y: -14 }],
};

const getSpeciesProfile = (species: PetSpecies): SpeciesProfile => species === 'custom' ? fallbackProfile : SPECIES_PROFILES[species] ?? fallbackProfile;

const friendMood = (mood: string): PetMood => {
  if (mood === 'focused' || mood === 'sleepy' || mood === 'hungry' || mood === 'proud') return mood;
  return 'content';
};

const readReminderSound = (): ReminderSound => {
  if (typeof window === 'undefined') return 'chime';
  try {
    const saved = window.localStorage.getItem('neko-flow/companion-reminder-sound');
    return saved === 'purr' || saved === 'spark' ? saved : 'chime';
  } catch {
    return 'chime';
  }
};

export function CompanionView() {
  const initialState = loadState();
  const [state, setState] = useState(initialState);
  const [focusRuntime, setFocusRuntime] = useState<SharedFocusRuntime>(() => loadFocusRuntime());
  const [focusClock, setFocusClock] = useState(() => Date.now());
  const [petMessage, setPetMessage] = useState(`${initialState.pet.name} 正在等你`);
  const [petBubble, setPetBubble] = useState<string>();
  const [petPulse, setPetPulse] = useState(false);
  const [petAction, setPetAction] = useState<PetAction>('idle');
  const [footprints, setFootprints] = useState<PawPrint[]>([]);
  const [friends, setFriends] = useState<SocialUser[]>([]);
  const [friendActions, setFriendActions] = useState<Record<string, FriendAction>>({});
  const [mouseBridge, setMouseBridge] = useState<MousePositionSnapshot>();
  const [reminderSound, setReminderSound] = useState<ReminderSound>(() => readReminderSound());
  const [lowMotion] = useState(() => {
    if (typeof window === 'undefined') return false;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const navigatorWithMemory = navigator as Navigator & { deviceMemory?: number };
    const lowCpu = typeof navigatorWithMemory.hardwareConcurrency === 'number' && navigatorWithMemory.hardwareConcurrency <= 2;
    const lowMemory = typeof navigatorWithMemory.deviceMemory === 'number' && navigatorWithMemory.deviceMemory <= 4;
    return reduced || lowCpu || lowMemory;
  });
  const focusRuntimeRef = useRef(focusRuntime);
  const roamingPetRef = useRef<HTMLDivElement | null>(null);
  const bubbleTimerRef = useRef<number | undefined>(undefined);
  const actionTimerRef = useRef<number | undefined>(undefined);
  const seenReminderRef = useRef(new Set<string>());
  const initializedReminderRef = useRef(false);
  const elapsed = elapsedForRuntime(focusRuntime, focusClock);
  const running = focusRuntime.status === 'running';
  const displaySeconds = focusRuntime.mode === 'stopwatch' ? elapsed : Math.max(0, focusRuntime.targetSeconds - elapsed);
  const speciesProfile = getSpeciesProfile(state.pet.species);

  useEffect(() => {
    const applyRuntime = (nextRuntime: SharedFocusRuntime) => {
      const currentRuntime = focusRuntimeRef.current;
      if (nextRuntime.updatedAt < currentRuntime.updatedAt || (nextRuntime.sessionId === currentRuntime.sessionId && nextRuntime.updatedAt === currentRuntime.updatedAt && nextRuntime.status === currentRuntime.status)) return;
      focusRuntimeRef.current = nextRuntime;
      setFocusRuntime(nextRuntime);
      setFocusClock(Date.now());
    };
    const sync = () => {
      const nextState = loadState();
      setState((current) => JSON.stringify(current) === JSON.stringify(nextState) ? current : nextState);
      applyRuntime(loadFocusRuntime());
    };
    const unsubscribe = subscribeFocusRuntime(applyRuntime);
    window.addEventListener('storage', sync);
    const syncTimer = window.setInterval(sync, 1000);
    sync();
    return () => {
      window.removeEventListener('storage', sync);
      unsubscribe();
      window.clearInterval(syncTimer);
    };
  }, []);

  useEffect(() => {
    setFocusClock(Date.now());
    if (!running) return undefined;
    const timer = window.setInterval(() => setFocusClock(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [focusRuntime.sessionId, focusRuntime.status, running]);

  useEffect(() => {
    const checkCompanionReminders = () => {
      const current = loadState();
      if (!current.settings.autoStart) return;
      const due = getDueTaskReminders(current.reminders);
      if (due.length === 0) return;
      const next = due.reduce((stateWithReminder, reminder) => markTaskReminderNotified(stateWithReminder, reminder.id), current);
      saveState(next);
      setState(next);
    };
    checkCompanionReminders();
    const timer = window.setInterval(checkCompanionReminders, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let mounted = true;
    const loadFriends = async () => {
      if (!socialApiConfigured || !loadSocialToken()) return;
      try {
        const next = await getFriends();
        if (mounted) setFriends(next.filter((friend) => friend.online).slice(0, 2));
      } catch {
        if (mounted) setFriends([]);
      }
    };
    void loadFriends();
    const timer = window.setInterval(loadFriends, 30_000);
    return () => { mounted = false; window.clearInterval(timer); };
  }, []);

  const addPawTrail = (x: number, y: number, rotation: number) => {
    const id = Date.now();
    setFootprints((current) => [...current, { id, x: x - 5, y: y + 3, rotation: rotation - 12 }, { id: id + 1, x: x + 5, y: y - 3, rotation: rotation + 12 }].slice(-12));
  };

  useEffect(() => {
    let mounted = true;
    let frame = 0;
    let interval: number | undefined;
    const path = speciesProfile.path;
    const current = { ...path[0] };
    let targetIndex = 1;
    const animate = () => {
      if (!mounted) return;
      const target = path[targetIndex];
      const dx = target.x - current.x;
      const dy = target.y - current.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 1.25) {
        const rotation = Math.atan2(dy, dx) * (180 / Math.PI);
        addPawTrail(current.x, current.y, rotation);
        if (state.pet.level >= speciesProfile.unlockLevel) {
          setPetAction(speciesProfile.action);
          if (actionTimerRef.current) window.clearTimeout(actionTimerRef.current);
          actionTimerRef.current = window.setTimeout(() => setPetAction('idle'), 900);
          setPetMessage(speciesProfile.actionText);
        } else {
          setPetMessage(speciesProfile.unlockHint);
        }
        targetIndex = (targetIndex + 1) % path.length;
      } else {
        const step = lowMotion ? 0.16 : 0.018;
        current.x += dx * step;
        current.y += dy * step;
      }
      const pet = roamingPetRef.current;
      pet?.style.setProperty('--roam-x', `${current.x}px`);
      pet?.style.setProperty('--roam-y', `${current.y}px`);
      if (!lowMotion) frame = window.requestAnimationFrame(animate);
    };
    if (lowMotion) {
      animate();
      interval = window.setInterval(animate, 180);
    } else {
      frame = window.requestAnimationFrame(animate);
    }
    return () => {
      mounted = false;
      window.cancelAnimationFrame(frame);
      if (interval) window.clearInterval(interval);
    };
  }, [lowMotion, speciesProfile, state.pet.level]);

  useEffect(() => {
    let mounted = true;
    let frame = 0;
    let interval: number | undefined;
    let sampleTimer: number | undefined;
    let retryAt = 0;
    let bridgeAvailable = false;
    let lastTrail = { x: 0, y: 0 };
    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };
    const animate = () => {
      if (!mounted) return;
      const step = lowMotion ? 0.3 : 0.16;
      current.x += (target.x - current.x) * step;
      current.y += (target.y - current.y) * step;
      const pet = roamingPetRef.current;
      pet?.style.setProperty('--mouse-x', `${current.x}px`);
      pet?.style.setProperty('--mouse-y', `${current.y}px`);
      if (bridgeAvailable && Math.hypot(current.x - lastTrail.x, current.y - lastTrail.y) > 18) {
        addPawTrail(current.x, current.y, Math.atan2(current.y - lastTrail.y, current.x - lastTrail.x) * (180 / Math.PI));
        lastTrail = { x: current.x, y: current.y };
      }
      if (!lowMotion) frame = window.requestAnimationFrame(animate);
    };
    const sample = async () => {
      const now = Date.now();
      if (now < retryAt) return;
      const snapshot = await getMousePosition();
      if (!mounted) return;
      setMouseBridge((previous) => previous?.available === snapshot.available && previous.source === snapshot.source && previous.reason === snapshot.reason ? previous : snapshot);
      if (!snapshot.available) {
        bridgeAvailable = false;
        retryAt = now + 3_000;
        return;
      }
      bridgeAvailable = true;
      const width = Math.max(1, window.screen.width || 1920);
      const height = Math.max(1, window.screen.height || 1080);
      target.x = Math.max(-34, Math.min(34, (snapshot.x / width - 0.5) * 68));
      target.y = Math.max(-20, Math.min(20, (snapshot.y / height - 0.5) * 40));
    };
    void sample();
    sampleTimer = window.setInterval(() => { void sample(); }, 220);
    if (lowMotion) {
      animate();
      interval = window.setInterval(animate, 140);
    } else {
      frame = window.requestAnimationFrame(animate);
    }
    return () => {
      mounted = false;
      window.clearInterval(sampleTimer);
      window.cancelAnimationFrame(frame);
      if (interval) window.clearInterval(interval);
    };
  }, [lowMotion]);

  const showPetBubble = (message: string) => {
    setPetBubble(message);
    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => setPetBubble(undefined), 4_200);
  };

  useEffect(() => {
    if (!socialApiConfigured || !loadSocialToken()) return undefined;
    const controller = new AbortController();
    void openSocialEventStream((event, payload) => {
      if (event === 'presence') {
        const nextUser = (payload as { user?: SocialUser }).user;
        if (nextUser) setFriends((current) => current.map((friend) => friend.id === nextUser.id ? nextUser : friend));
        return;
      }
      if (event !== 'interaction') return;
      const interaction = payload as { type?: string; from?: { displayName?: string }; petState?: SocialUser['pet'] };
      const sender = interaction.from?.displayName ?? '好友';
      const action = interaction.type === 'gift' ? '送来了一条小鱼干' : interaction.type === 'poke' ? '邀请你一起玩耍' : interaction.type === 'wave' ? '向你挥了挥小爪子' : '送来了一句加油';
      const message = `${sender} ${action}`;
      setPetMessage(message);
      showPetBubble(message);
      pulsePet();
    }, controller.signal).catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => () => {
    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    if (actionTimerRef.current) window.clearTimeout(actionTimerRef.current);
  }, []);

  const playReminderSound = (sound = reminderSound) => {
    if (typeof window === 'undefined') return;
    try {
      const AudioContextCtor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) return;
      const context = new AudioContextCtor();
      const patterns: Record<ReminderSound, number[]> = {
        chime: [660, 880],
        purr: [220, 260, 220],
        spark: [740, 988, 1245],
      };
      patterns[sound].forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const start = context.currentTime + index * 0.12;
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.055, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.12);
      });
      window.setTimeout(() => { void context.close(); }, patterns[sound].length * 130 + 200);
    } catch {
      // Audio permissions can be denied by the host webview.
    }
  };

  useEffect(() => {
    const signatures = state.reminders.filter((reminder) => reminder.notifiedAt).map((reminder) => `${reminder.id}:${reminder.notifiedAt}`);
    if (!initializedReminderRef.current) {
      signatures.forEach((signature) => seenReminderRef.current.add(signature));
      initializedReminderRef.current = true;
      return;
    }
    state.reminders.forEach((reminder) => {
      if (!reminder.notifiedAt) return;
      const signature = `${reminder.id}:${reminder.notifiedAt}`;
      if (seenReminderRef.current.has(signature)) return;
      seenReminderRef.current.add(signature);
      const message = `喵～ ${reminder.title}`;
      setPetMessage(message);
      showPetBubble(message);
      playReminderSound();
    });
  }, [state.reminders, reminderSound]);

  const persistFocus = (next: SharedFocusRuntime) => {
    const persisted = { ...next, updatedAt: Date.now() };
    focusRuntimeRef.current = persisted;
    setFocusRuntime(persisted);
    setFocusClock(Date.now());
    saveFocusRuntime(persisted);
    return persisted;
  };

  const closeWindow = () => { void closeCompanionWindow(); };
  const openDashboard = () => { void openDashboardWindow(); };

  const startDragging = async (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || !isTauri()) return;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().startDragging();
    } catch (error) {
      console.error('Unable to drag companion window', error);
    }
  };

  const pulsePet = () => {
    setPetPulse(true);
    window.setTimeout(() => setPetPulse(false), 520);
  };

  const interactWithPet = () => {
    pulsePet();
    const message = `${state.pet.name} 轻轻蹭了蹭你的手`;
    setPetMessage(message);
    showPetBubble(message);
  };

  const feedCompanion = () => {
    if (state.pet.coins < 12) {
      const message = '小鱼干不够了，先完成一轮专注吧';
      setPetMessage(message);
      showPetBubble(message);
      return;
    }
    const next = feedPet(state);
    saveState(next);
    setState(next);
    pulsePet();
    const message = `${state.pet.name} 吃饱了，亲密度 +4`;
    setPetMessage(message);
    showPetBubble(message);
  };

  const toggleRunning = () => {
    const current = focusRuntimeRef.current;
    if (current.status === 'running') {
      persistFocus(pauseFocusRuntime(current));
      const message = `${state.pet.name} 等你继续`;
      setPetMessage(message);
      showPetBubble(message);
      return;
    }
    const next = current.status === 'paused' ? resumeFocusRuntime(current) : createFocusRuntime(current.mode);
    persistFocus(next);
    const message = '这一小段时间，只留给你自己';
    setPetMessage(message);
    showPetBubble(message);
  };

  const finishQuickSession = () => {
    const current = focusRuntimeRef.current;
    const finished = finishFocusRuntime(current);
    const duration = elapsedForRuntime(finished);
    if (current.phase === 'break') {
      persistFocus({ ...createFocusRuntime(current.mode), status: 'idle', startedAt: undefined, elapsedSeconds: 0 });
      const message = '休息结束，准备好下一轮了吗？';
      setPetMessage(message);
      showPetBubble(message);
      return;
    }
    if (duration > 0 && claimFocusCredit(current.sessionId)) {
      persistFocus(finished);
      const next = addFocusProgress(state, duration);
      saveState(next);
      setState(next);
      if (current.mode === 'pomodoro') {
        persistFocus(createBreakRuntime());
        const message = '本轮完成，5 分钟休息开始';
        setPetMessage(message);
        showPetBubble(message);
      } else {
        const message = `${state.pet.name} 为你记下了这一轮专注`;
        setPetMessage(message);
        showPetBubble(message);
      }
      pulsePet();
    } else if (duration <= 0) {
      persistFocus(finished);
      const message = '先开始一轮专注，再来领取经验吧';
      setPetMessage(message);
      showPetBubble(message);
    } else {
      const message = '另一扇窗口已经记下了这一轮专注';
      setPetMessage(message);
      showPetBubble(message);
    }
  };

  const showReminder = (message: string) => {
    setPetMessage(message);
    showPetBubble(message);
    playReminderSound();
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification('Neko Flow', { body: message });
  };

  useEffect(() => {
    if (!running || focusRuntime.mode === 'stopwatch' || elapsed < focusRuntime.targetSeconds) return;
    const wasBreak = focusRuntime.phase === 'break';
    finishQuickSession();
    showReminder(wasBreak ? '休息结束，准备好下一轮了吗？' : '这一轮专注完成了，休息 5 分钟再继续吧。');
  }, [elapsed, focusRuntime.mode, focusRuntime.targetSeconds, running]);

  const handleStagePointer = (event: MouseEvent<HTMLElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = Math.max(-36, Math.min(36, ((event.clientX - bounds.left) / bounds.width - 0.5) * 72));
    const y = Math.max(-18, Math.min(18, ((event.clientY - bounds.top) / bounds.height - 0.5) * 36));
    const pet = roamingPetRef.current;
    pet?.style.setProperty('--pointer-x', `${Math.round(x)}px`);
    pet?.style.setProperty('--pointer-y', `${Math.round(y)}px`);
  };

  const interactFriend = (friend: SocialUser, action: FriendAction, message: string) => {
    void sendInteraction(friend.id, action).catch(() => undefined);
    setFriendActions((current) => ({ ...current, [friend.id]: action }));
    window.setTimeout(() => setFriendActions((current) => {
      const next = { ...current };
      delete next[friend.id];
      return next;
    }), 900);
    const fullMessage = `${friend.displayName} ${message}`;
    setPetMessage(fullMessage);
    showPetBubble(fullMessage);
    setState((current) => {
      const next = {
        ...current,
        petJournal: [...current.petJournal, {
          id: `journal-friend-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          createdAt: new Date().toISOString(),
          text: fullMessage,
          kind: 'friend' as const,
        }].slice(-40),
      };
      saveState(next);
      return next;
    });
  };

  const changeMode = (mode: FocusMode) => {
    const current = focusRuntimeRef.current;
    if (current.status === 'running' || current.status === 'paused') return;
    persistFocus({ ...createFocusRuntime(mode), status: 'idle', startedAt: undefined, elapsedSeconds: 0 });
    const message = mode === 'pomodoro' ? '准备好 25 分钟的专注了吗？' : mode === 'countdown' ? '设定 15 分钟，轻轻开始吧' : '正计时会记录每一秒';
    setPetMessage(message);
    showPetBubble(message);
  };

  const changeReminderSound = (sound: ReminderSound) => {
    setReminderSound(sound);
    try { window.localStorage.setItem('neko-flow/companion-reminder-sound', sound); } catch { /* continue with in-memory selection */ }
    playReminderSound(sound);
    showPetBubble(sound === 'chime' ? '清脆铃声已选中' : sound === 'purr' ? '呼噜声已选中' : '闪烁音已选中');
  };

  const statusLabel = focusRuntime.phase === 'break' ? (running ? '休息中' : '休息已暂停') : running ? '专注中' : focusRuntime.status === 'paused' ? '已暂停' : focusRuntime.status === 'finished' ? '本轮完成' : '准备开始';
  const mouseStatus = mouseBridge?.available ? '鼠标跟随已开启' : mouseBridge?.reason ?? '正在检测鼠标跟随';
  const actionClass = `companion-action-${state.pet.level >= speciesProfile.unlockLevel ? petAction : 'idle'}`;
  const speciesClass = `companion-species-${state.pet.species}`;

  return (
    <main className={`companion-window${lowMotion ? ' companion-low-motion' : ''}`}>
      <div className="companion-grain" />
      <div className="companion-header" data-tauri-drag-region onMouseDown={(event) => { if (!(event.target as HTMLElement).closest('button,select')) void startDragging(event); }}>
        <span className="companion-label" data-tauri-drag-region>NEKO FLOW · 拖动这里移动</span><span className="companion-mouse-status" title={mouseStatus} aria-label={mouseStatus}>{mouseBridge?.available ? '跟随' : '静止'}</span>
        <button type="button" className="companion-close" onMouseDown={(event) => event.stopPropagation()} onClick={closeWindow} aria-label="关闭桌宠窗口"><X size={14} /></button>
      </div>
      <div className={`companion-stage ${petPulse ? 'is-bouncing' : ''}`} onMouseMove={handleStagePointer}>
        <div className="companion-orbit" />
        {petBubble && <div className="companion-pet-bubble" role="status">{petBubble}</div>}
        <div ref={roamingPetRef} className={`companion-roaming-pet ${speciesClass} ${actionClass}`}>
          <PixelPet mood={running ? 'focused' : state.pet.mood} species={state.pet.species} customImage={state.pet.customImage} size="medium" name={state.pet.name} showName onClick={interactWithPet} />
        </div>
        {footprints.map((footprint) => <span className="companion-footprint" key={footprint.id} style={{ left: `calc(50% + ${footprint.x}px)`, top: `calc(50% + ${footprint.y}px)`, '--paw-rotation': `${footprint.rotation}deg` } as CSSProperties} aria-hidden="true"><i /><i /><i /></span>)}
        {friends.map((friend, index) => <div className={`companion-friend-cat companion-friend-cat-${index + 1} ${friendActions[friend.id] ? `is-${friendActions[friend.id]}` : ''}`} key={friend.id}>
          <button type="button" className="companion-friend-avatar" onClick={() => interactFriend(friend, 'wave', '挥了挥小爪子')} aria-label={`和 ${friend.displayName} 挥手`}><PixelPet mood={friendMood(friend.petMood)} size="small" name={friend.displayName} showName /></button>
          <div className="companion-friend-actions" aria-label={`${friend.displayName} 的互动`}>
            <button type="button" onClick={() => interactFriend(friend, 'gift', '收到了一条小鱼干')} aria-label={`喂 ${friend.displayName}`}>喂</button>
            <button type="button" onClick={() => interactFriend(friend, 'wave', '挥了挥小爪子')} aria-label={`向 ${friend.displayName} 挥手`}>挥</button>
            <button type="button" onClick={() => interactFriend(friend, 'poke', '一起玩耍了一下')} aria-label={`和 ${friend.displayName} 玩耍`}>玩</button>
          </div>
        </div>)}
        <span className="companion-spark companion-spark-one">✦</span><span className="companion-spark companion-spark-two">·</span>
      </div>
      <div className="companion-status"><strong>{formatTimer(displaySeconds)}</strong><span>{statusLabel} · {petMessage}</span><small className="companion-action-hint">{state.pet.level >= speciesProfile.unlockLevel ? speciesProfile.unlockHint : `Lv.${speciesProfile.unlockLevel} 解锁 · ${speciesProfile.unlockHint}`}</small></div>
      <div className="companion-mode-switcher" role="group" aria-label="桌宠计时模式">
        {MODE_LABELS.map(([mode, label]) => <button type="button" key={mode} className={focusRuntime.mode === mode ? 'is-selected' : ''} disabled={running || focusRuntime.status === 'paused' || focusRuntime.phase === 'break'} onClick={() => changeMode(mode)}>{label}</button>)}
      </div>
      <div className="companion-actions"><button type="button" className="companion-primary" onClick={toggleRunning}>{running ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}{running ? '暂停' : focusRuntime.status === 'paused' ? '继续' : '开始专注'}</button><button type="button" className="companion-finish" onClick={finishQuickSession} disabled={elapsed === 0}>完成</button></div>
      <div className="companion-quick-actions"><button type="button" onClick={feedCompanion} disabled={state.pet.coins < 12}><Fish size={13} /> 喂小鱼干</button><span><Heart size={13} /> {state.pet.affection}</span><label className="companion-sound-picker"><span>提示音</span><select value={reminderSound} onChange={(event) => changeReminderSound(event.target.value as ReminderSound)} aria-label="选择提醒提示音"><option value="chime">清脆</option><option value="purr">呼噜</option><option value="spark">闪烁</option></select></label></div>
      <div className="companion-footer"><span>Lv.{state.pet.level} · {state.pet.coins} coins</span><button type="button" onClick={openDashboard}>打开主界面 <ArrowUpRight size={13} /></button></div>
    </main>
  );
}
