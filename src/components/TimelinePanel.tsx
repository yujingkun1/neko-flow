import { Activity, ChevronRight } from 'lucide-react';
import { TimelineBlock } from '../core/domain';

interface TimelinePanelProps {
  blocks: TimelineBlock[];
  onOpen: () => void;
  compact?: boolean;
}

const hours = [9, 10, 11, 12, 13, 14, 15, 16, 17];

export function TimelinePanel({ blocks, onOpen, compact = false }: TimelinePanelProps) {
  return (
    <section className={`panel timeline-panel ${compact ? 'timeline-compact' : ''}`}>
      <div className="panel-heading">
        <div><span className="section-kicker">TODAY · TIMELINE</span><h3>专注轨迹</h3></div>
        <button type="button" className="icon-link" onClick={onOpen} aria-label="打开时间轨迹"><ChevronRight size={17} /></button>
      </div>
      <div className="timeline-chart">
        <div className="timeline-hours">{hours.map((hour) => <span key={hour}>{hour}:00</span>)}</div>
        <div className="timeline-lane">
          {hours.map((hour) => <i key={hour} style={{ left: `${((hour - 9) / 8) * 100}%` }} />)}
          {blocks.map((block, index) => {
            const left = ((block.startHour - 9) / 8) * 100;
            const width = ((block.endHour - block.startHour) / 8) * 100;
            return <div key={`${block.label}-${index}`} className="timeline-block" style={{ left: `${left}%`, width: `${width}%`, backgroundColor: `${block.color}d9` }}><span>{block.label}</span></div>;
          })}
          <span className="timeline-now" style={{ left: `${((17.5 - 9) / 8) * 100}%` }} />
        </div>
      </div>
      <div className="timeline-summary"><span><Activity size={14} /> 5 个活动片段</span><span>活跃 5h 18m</span></div>
    </section>
  );
}
