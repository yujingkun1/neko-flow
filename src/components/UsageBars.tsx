import { ChevronRight, Clock3 } from 'lucide-react';
import { AppUsage, formatDuration } from '../core/domain';

interface UsageBarsProps {
  items: AppUsage[];
  onOpenTimeline: () => void;
}

export function UsageBars({ items, onOpenTimeline }: UsageBarsProps) {
  const maxMinutes = Math.max(...items.map((item) => item.minutes), 1);
  return (
    <section className="panel usage-panel">
      <div className="panel-heading">
        <div><span className="section-kicker">TOP APPS</span><h3>今天的数字足迹</h3></div>
        <button type="button" className="text-button" onClick={onOpenTimeline}>查看全部 <ChevronRight size={14} /></button>
      </div>
      {items.length === 0 ? (
        <div className="usage-empty" role="status"><Clock3 size={19} /><div><strong>还没有数字足迹</strong><span>开始使用电脑后，这里会自动出现应用时长。</span></div><button type="button" className="text-button" onClick={onOpenTimeline}>查看时间轨迹 <ChevronRight size={14} /></button></div>
      ) : (
        <div className="usage-list">
          {items.map((item) => (
            <div key={item.id} className="usage-row">
              <div className="usage-app-icon" style={{ backgroundColor: `${item.color}22`, color: item.color }}>{item.glyph}</div>
              <div className="usage-main">
                <div className="usage-label"><span>{item.name}</span><span>{formatDuration(item.minutes * 60)}</span></div>
                <div className="usage-track"><span style={{ width: `${Math.max(8, (item.minutes / maxMinutes) * 100)}%`, backgroundColor: item.color }} /></div>
              </div>
              <span className={`usage-trend ${item.trend >= 0 ? 'positive' : 'negative'}`}>{item.trend >= 0 ? '+' : ''}{item.trend}%</span>
            </div>
          ))}
        </div>
      )}
      <div className="usage-footer"><Clock3 size={14} /><span>自动记录 · 仅保存在本机</span></div>
    </section>
  );
}
