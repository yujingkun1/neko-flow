import { Pause, Play, RotateCcw, Square } from 'lucide-react';
import { formatTimer } from '../core/domain';
import type { PetSpecies } from '../core/domain';
import type { FocusMode, FocusPhase } from '../core/focusRuntime';
import { PixelPet } from './PixelPet';

interface FocusCardProps {
  petName: string;
  species?: PetSpecies;
  customImage?: string;
  mood: 'content' | 'focused' | 'sleepy' | 'hungry' | 'proud';
  status: 'idle' | 'running' | 'paused' | 'finished';
  elapsedSeconds: number;
  targetSeconds: number;
  mode: FocusMode;
  phase: FocusPhase;
  flowIndex: number;
  onModeChange: (mode: FocusMode) => void;
  onStart: () => void;
  onPause: () => void;
  onFinish: () => void;
  onReset: () => void;
}

export function FocusCard({ petName, species, customImage, mood, status, elapsedSeconds, targetSeconds, mode, phase, flowIndex, onModeChange, onStart, onPause, onFinish, onReset }: FocusCardProps) {
  const progress = mode === 'stopwatch' ? 0 : Math.min(100, Math.round((elapsedSeconds / targetSeconds) * 100));
  const isRunning = status === 'running';
  const isActive = status === 'running' || status === 'paused';
  const statusText = phase === 'break' ? (status === 'running' ? '休息中，给眼睛一点空间' : status === 'paused' ? '休息已暂停' : '准备休息') : status === 'running' ? '正在专注' : status === 'paused' ? '已暂停' : status === 'finished' ? '本轮完成' : '准备好一起开始了吗？';
  const modeLabel = phase === 'break' ? '休息 · 5 分钟' : mode === 'pomodoro' ? '番茄钟 · 25 分钟' : mode === 'countdown' ? '倒计时 · 15 分钟' : '正计时 · 自由计时';
  const displaySeconds = mode === 'stopwatch' ? elapsedSeconds : Math.max(0, targetSeconds - elapsedSeconds);

  return (
    <section className="focus-card">
      <div className="focus-card-copy">
        <div className="section-kicker"><span className="live-dot" /> FOCUS SESSION</div>
        <h2>和 {petName} 一起，<br /><em>把注意力放在此刻。</em></h2>
        <div className="focus-mode-switcher" role="group" aria-label="计时模式">
          {([['pomodoro', '番茄钟'], ['countdown', '倒计时'], ['stopwatch', '正计时']] as const).map(([value, label]) => <button type="button" key={value} className={mode === value && phase === 'focus' ? 'is-selected' : ''} disabled={isActive || phase === 'break'} onClick={() => onModeChange(value)}>{label}</button>)}
        </div>
        <p className="focus-status">{statusText}</p>
        <div className="timer-readout" aria-live="polite">{formatTimer(displaySeconds)}</div>
        <div className="timer-meta"><span>{modeLabel}</span><span>{mode === 'stopwatch' ? '进行中' : `${progress}%`}</span></div>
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
        <div className="scene-label"><span>今日心流指数</span><strong>{flowIndex}</strong></div>
        <PixelPet mood={isRunning ? 'focused' : mood} species={species} customImage={customImage} size="large" name={petName} showName />
        <div className="scene-floor" />
      </div>
    </section>
  );
}
