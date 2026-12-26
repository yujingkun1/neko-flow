import { type CSSProperties, MouseEvent, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Fish, Heart, Pause, Play, X } from 'lucide-react';
import { formatTimer, loadState, saveState } from '../core/companionState';
import { addFocusProgress, feedPet, type PetMood } from '../core/domain';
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
import { getFriends, loadSocialToken, sendInteraction, socialApiConfigured, type SocialUser } from '../social/api';
import { PixelPet } from './PixelPet';

const MODE_LABELS: Array<[FocusMode, string]> = [
  ['pomodoro', '番茄钟'],
  ['countdown', '倒计时'],
  ['stopwatch', '正计时'],
];

const friendMood = (mood: string): PetMood => {
  if (mood === 'focused' || mood === 'sleepy' || mood === 'hungry' || mood === 'proud') return mood;
  return 'content';
};

export function CompanionView() {
  const initialState = loadState();
  const [state, setState] = useState(initialState);
  const [focusRuntime, setFocusRuntime] = useState<SharedFocusRuntime>(() => loadFocusRuntime());
  const [focusClock, setFocusClock] = useState(() => Date.now());
  const [petMessage, setPetMessage] = useState(`${initialState.pet.name} 正在等你`);
  const [petPulse, setPetPulse] = useState(false);
  const [wanderOffset, setWanderOffset] = useState({ x: 0, y: 0 });
  const [footprints, setFootprints] = useState<number[]>([]);
  const [friends, setFriends] = useState<SocialUser[]>([]);
  const [systemMouseOffset, setSystemMouseOffset] = useState({ x: 0, y: 0 });
  const [mouseBridge, setMouseBridge] = useState<MousePositionSnapshot>();
  const focusRuntimeRef = useRef(focusRuntime);
  const elapsed = elapsedForRuntime(focusRuntime, focusClock);
  const running = focusRuntime.status === 'running';
  const displaySeconds = focusRuntime.mode === 'stopwatch' ? elapsed : Math.max(0, focusRuntime.targetSeconds - elapsed);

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

  useEffect(() => {
    const timer = window.setInterval(() => {
      const x = Math.round((Math.random() - 0.5) * 42);
      const y = Math.round((Math.random() - 0.5) * 20);
      setWanderOffset({ x, y });
      setFootprints((current) => [...current, Date.now()].slice(-4));
    }, 3600);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let mounted = true;
    let frame = 0;
    let sampleTimer: number | undefined;
    let retryAt = 0;
    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };
    const animate = () => {
      if (!mounted) return;
      current.x += (target.x - current.x) * 0.16;
      current.y += (target.y - current.y) * 0.16;
      if (Math.abs(target.x - current.x) > 0.15 || Math.abs(target.y - current.y) > 0.15) {
        setSystemMouseOffset({ x: current.x, y: current.y });
      }
      frame = window.requestAnimationFrame(animate);
    };
    const sample = async () => {
      const now = Date.now();
      if (now < retryAt) return;
      const snapshot = await getMousePosition();
      if (!mounted) return;
      setMouseBridge((previous) => previous?.available === snapshot.available && previous.source === snapshot.source && previous.reason === snapshot.reason ? previous : snapshot);
      if (!snapshot.available) {
        retryAt = now + 3_000;
        return;
      }
      const width = Math.max(1, window.screen.width || 1920);
      const height = Math.max(1, window.screen.height || 1080);
      target.x = Math.max(-34, Math.min(34, (snapshot.x / width - 0.5) * 68));
      target.y = Math.max(-20, Math.min(20, (snapshot.y / height - 0.5) * 40));
    };
    void sample();
    sampleTimer = window.setInterval(() => { void sample(); }, 220);
    frame = window.requestAnimationFrame(animate);
    return () => {
      mounted = false;
      window.clearInterval(sampleTimer);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  const persistFocus = (next: SharedFocusRuntime) => {
    const persisted = { ...next, updatedAt: Date.now() };
    focusRuntimeRef.current = persisted;
    setFocusRuntime(persisted);
    setFocusClock(Date.now());
    saveFocusRuntime(persisted);
    return persisted;
  };

  const closeWindow = () => {
    // The close icon hides this companion instance. The settings switch remains
    // the durable control for whether it should return on the next launch.
    void closeCompanionWindow();
  };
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
    setPetMessage(`${state.pet.name} 轻轻蹭了蹭你的手`);
  };

  const feedCompanion = () => {
    if (state.pet.coins < 12) {
      setPetMessage('小鱼干不够了，先完成一轮专注吧');
      return;
    }
    const next = feedPet(state);
    saveState(next);
    setState(next);
    pulsePet();
    setPetMessage(`${state.pet.name} 吃饱了，亲密度 +4`);
  };

  const toggleRunning = () => {
    const current = focusRuntimeRef.current;
    if (current.status === 'running') {
      persistFocus(pauseFocusRuntime(current));
      setPetMessage(`${state.pet.name} 等你继续`);
      return;
    }
    const next = current.status === 'paused' ? resumeFocusRuntime(current) : createFocusRuntime(current.mode);
    persistFocus(next);
    setPetMessage('这一小段时间，只留给你自己');
  };

  const finishQuickSession = () => {
    const current = focusRuntimeRef.current;
    const finished = finishFocusRuntime(current);
    const duration = elapsedForRuntime(finished);
    if (current.phase === 'break') {
      persistFocus({ ...createFocusRuntime(current.mode), status: 'idle', startedAt: undefined, elapsedSeconds: 0 });
      setPetMessage('休息结束，准备好下一轮了吗？');
      return;
    }
    if (duration > 0 && claimFocusCredit(current.sessionId)) {
      persistFocus(finished);
      const next = addFocusProgress(state, duration);
      saveState(next);
      setState(next);
      if (current.mode === 'pomodoro') {
        persistFocus(createBreakRuntime());
        setPetMessage('本轮完成，5 分钟休息开始');
      } else {
        setPetMessage(`${state.pet.name} 为你记下了这一轮专注`);
      }
      pulsePet();
    } else if (duration <= 0) {
      persistFocus(finished);
      setPetMessage('先开始一轮专注，再来领取经验吧');
    } else {
      setPetMessage('另一扇窗口已经记下了这一轮专注');
    }
  };

  const showReminder = (message: string) => {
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
    setWanderOffset({ x: Math.round(x), y: Math.round(y) });
  };

  const interactFriend = (friend: SocialUser) => {
    void sendInteraction(friend.id, 'cheer').catch(() => undefined);
    setPetMessage(`给 ${friend.displayName} 送了一个加油`);
  };

  const changeMode = (mode: FocusMode) => {
    const current = focusRuntimeRef.current;
    if (current.status === 'running' || current.status === 'paused') return;
    persistFocus({ ...createFocusRuntime(mode), status: 'idle', startedAt: undefined, elapsedSeconds: 0 });
    setPetMessage(mode === 'pomodoro' ? '准备好 25 分钟的专注了吗？' : mode === 'countdown' ? '设定 15 分钟，轻轻开始吧' : '正计时会记录每一秒');
  };

  const statusLabel = focusRuntime.phase === 'break' ? (running ? '休息中' : '休息已暂停') : running ? '专注中' : focusRuntime.status === 'paused' ? '已暂停' : focusRuntime.status === 'finished' ? '本轮完成' : '准备开始';
  const mouseStatus = mouseBridge?.available ? '鼠标跟随已开启' : mouseBridge?.reason ?? '正在检测鼠标跟随';
  const petOffset = { x: wanderOffset.x + systemMouseOffset.x, y: wanderOffset.y + systemMouseOffset.y };

  return (
    <main className="companion-window">
      <div className="companion-grain" />
      <div className="companion-header" data-tauri-drag-region onMouseDown={(event) => { if (!(event.target as HTMLElement).closest('button')) void startDragging(event); }}>
        <span className="companion-label" data-tauri-drag-region>NEKO FLOW · 拖动这里移动</span><span className="companion-mouse-status" title={mouseStatus} aria-label={mouseStatus}>{mouseBridge?.available ? '跟随' : '静止'}</span>
        <button type="button" className="companion-close" onMouseDown={(event) => event.stopPropagation()} onClick={closeWindow} aria-label="关闭桌宠窗口"><X size={14} /></button>
      </div>
      <div className={`companion-stage ${petPulse ? 'is-bouncing' : ''}`} onMouseMove={handleStagePointer}>
        <div className="companion-orbit" />
        <div className="companion-roaming-pet" style={{ transform: `translate(${petOffset.x}px, ${petOffset.y}px)` }}>
          <PixelPet mood={running ? 'focused' : state.pet.mood} species={state.pet.species} customImage={state.pet.customImage} size="medium" name={state.pet.name} showName onClick={interactWithPet} />
        </div>
        {footprints.map((footprint, index) => <span className="companion-footprint" key={footprint} style={{ '--footprint-index': index } as CSSProperties} aria-hidden="true">·</span>)}
        {friends.map((friend, index) => <button type="button" className={`companion-friend-cat companion-friend-cat-${index + 1}`} key={friend.id} onClick={() => interactFriend(friend)} aria-label={`和 ${friend.displayName} 的宠物互动`}><PixelPet mood={friendMood(friend.petMood)} size="small" name={friend.displayName} showName /></button>)}
        <span className="companion-spark companion-spark-one">✦</span><span className="companion-spark companion-spark-two">·</span>
      </div>
      <div className="companion-status"><strong>{formatTimer(displaySeconds)}</strong><span>{statusLabel} · {petMessage}</span></div>
      <div className="companion-mode-switcher" role="group" aria-label="桌宠计时模式">
        {MODE_LABELS.map(([mode, label]) => <button type="button" key={mode} className={focusRuntime.mode === mode ? 'is-selected' : ''} disabled={running || focusRuntime.status === 'paused' || focusRuntime.phase === 'break'} onClick={() => changeMode(mode)}>{label}</button>)}
      </div>
      <div className="companion-actions"><button type="button" className="companion-primary" onClick={toggleRunning}>{running ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}{running ? '暂停' : focusRuntime.status === 'paused' ? '继续' : '开始专注'}</button><button type="button" className="companion-finish" onClick={finishQuickSession} disabled={elapsed === 0}>完成</button></div>
      <div className="companion-quick-actions"><button type="button" onClick={feedCompanion} disabled={state.pet.coins < 12}><Fish size={13} /> 喂小鱼干</button><span><Heart size={13} /> {state.pet.affection}</span></div>
      <div className="companion-footer"><span>Lv.{state.pet.level} · {state.pet.coins} coins</span><button type="button" onClick={openDashboard}>打开主界面 <ArrowUpRight size={13} /></button></div>
    </main>
  );
}
