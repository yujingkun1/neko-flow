import { useEffect, useState } from 'react';
import { ArrowUpRight, Pause, Play, X } from 'lucide-react';
import { formatTimer, loadState, saveState } from '../core/companionState';
import { PixelPet } from './PixelPet';

export function CompanionView() {
  const [state, setState] = useState(() => loadState());
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const sync = () => setState(loadState());
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => setElapsed((current) => current + 1), 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  const closeWindow = () => window.close();
  const openDashboard = () => {
    window.open(window.location.pathname, '_blank', 'noopener,noreferrer');
  };

  const toggleRunning = () => setRunning((current) => !current);
  const finishQuickSession = () => {
    if (elapsed > 0) {
      const next = { ...state, today: { ...state.today, focusSeconds: state.today.focusSeconds + elapsed, activeSeconds: state.today.activeSeconds + elapsed } };
      saveState(next);
      setState(next);
    }
    setRunning(false);
    setElapsed(0);
  };

  return (
    <main className="companion-window">
      <div className="companion-grain" />
      <div className="companion-header"><span className="companion-label">NEKO FLOW</span><button type="button" className="companion-close" onClick={closeWindow} aria-label="关闭桌宠窗口"><X size={14} /></button></div>
      <div className="companion-stage"><div className="companion-orbit" /><PixelPet mood={running ? 'focused' : state.pet.mood} size="medium" name={state.pet.name} showName /><span className="companion-spark companion-spark-one">✦</span><span className="companion-spark companion-spark-two">·</span></div>
      <div className="companion-status"><strong>{running ? formatTimer(Math.max(0, 25 * 60 - elapsed)) : '准备开始'}</strong><span>{running ? '这一小段时间，只留给你自己' : `${state.pet.name} 正在等你`}</span></div>
      <div className="companion-actions"><button type="button" className="companion-primary" onClick={toggleRunning}>{running ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}{running ? '暂停' : '开始专注'}</button><button type="button" className="companion-finish" onClick={finishQuickSession} disabled={elapsed === 0}>完成</button></div>
      <div className="companion-footer"><span>Lv.{state.pet.level} · {state.pet.coins} coins</span><button type="button" onClick={openDashboard}>打开主界面 <ArrowUpRight size={13} /></button></div>
    </main>
  );
}
