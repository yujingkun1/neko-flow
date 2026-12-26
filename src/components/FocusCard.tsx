import { Pause, Play, RotateCcw, Square } from 'lucide-react';
import { formatTimer } from '../core/domain';
import { PixelPet } from './PixelPet';

interface FocusCardProps {
  petName: string;
  mood: 'content' | 'focused' | 'sleepy' | 'hungry' | 'proud';
  status: 'idle' | 'running' | 'paused' | 'finished';
  elapsedSeconds: number;
  targetSeconds: number;
  onStart: () => void;
  onPause: () => void;
  onFinish: () => void;
  onReset: () => void;
}

export function FocusCard({ petName, mood, status, elapsedSeconds, targetSeconds, onStart, onPause, onFinish, onReset }: FocusCardProps) {
  const progress = Math.min(100, Math.round((elapsedSeconds / targetSeconds) * 100));
  const isRunning = status === 'running';
  const isActive = status === 'running' || status === 'paused';
  const statusText = status === 'running' ? '正在专注' : status === 'paused' ? '已暂停' : status === 'finished' ? '本轮完成' : '准备好一起开始了吗？';

  return (
    <section className="focus-card">
      <div className="focus-card-copy">
        <div className="section-kicker"><span className="live-dot" /> FOCUS SESSION</div>
        <h2>和 {petName} 一起，<br /><em>把注意力放在此刻。</em></h2>
        <p className="focus-status">{statusText}</p>
        <div className="timer-readout" aria-live="polite">{formatTimer(Math.max(0, targetSeconds - elapsedSeconds))}</div>
        <div className="timer-meta"><span>专注目标 25 分钟</span><span>{progress}%</span></div>
        <div className="progress-track"><span style={{ width: `${progress}%` }} /></div>
        <div className="focus-actions">
          {!isActive ? (
            <button type="button" className="primary-action" onClick={onStart}><Play size={16} fill="currentColor" /> 开始专注</button>
          ) : isRunning ? (
            <button type="button" className="primary-action" onClick={onPause}><Pause size={16} fill="currentColor" /> 暂停计时</button>
          ) : (
            <button type="button" className="primary-action" onClick={onStart}><Play size={16} fill="currentColor" /> 继续专注</button>
          )}
          {isActive && <button type="button" className="ghost-action" onClick={onFinish}><Square size={15} fill="currentColor" /> 完成本轮</button>}
          {status === 'finished' && <button type="button" className="icon-action" onClick={onReset} aria-label="重置计时"><RotateCcw size={16} /></button>}
        </div>
      </div>
      <div className="focus-scene">
        <div className="scene-orbit orbit-one" />
        <div className="scene-orbit orbit-two" />
        <div className="scene-stars" aria-hidden="true"><i /><i /><i /><i /></div>
        <div className="scene-label"><span>今日心流指数</span><strong>82</strong></div>
        <PixelPet mood={isRunning ? 'focused' : mood} size="large" name={petName} showName />
        <div className="scene-floor" />
      </div>
    </section>
  );
}
