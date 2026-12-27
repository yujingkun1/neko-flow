import { Activity, ChevronRight } from 'lucide-react';
import { ActivityMetrics, AppUsage, TimelineBlock } from '../core/domain';
import { buildActivityHeatmap, buildAppAchievements, buildDailyAppRanking } from '../core/analytics';

interface TimelinePanelProps {
  blocks: TimelineBlock[];
  onOpen: () => void;
  compact?: boolean;
  appUsage?: AppUsage[];
  activityMetrics?: ActivityMetrics;
}

const hours = [9, 10, 11, 12, 13, 14, 15, 16, 17];

export function TimelinePanel({ blocks, onOpen, compact = false, appUsage = [], activityMetrics }: TimelinePanelProps) {
  const heatmap = buildActivityHeatmap(blocks, 8, 24);
  const ranking = buildDailyAppRanking(appUsage.length > 0 ? appUsage : blocks.map((block, index) => ({ id: `${block.label}-${index}`, name: block.label, category: block.category, minutes: (block.endHour - block.startHour) * 60, color: block.color, glyph: block.label.slice(0, 1), trend: 0 })), 5);
  const achievements = activityMetrics ? buildAppAchievements(appUsage, activityMetrics, 3) : [];
  const totalActiveSeconds = Math.round(blocks.reduce((total, block) => total + Math.max(0, block.endHour - block.startHour) * 3600, 0));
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
          {blocks.length === 0 && <div className="timeline-lane-empty"><Activity size={16} /><span>还没有时间片段</span></div>}
          {blocks.map((block, index) => {
            const left = ((block.startHour - 9) / 8) * 100;
            const width = ((block.endHour - block.startHour) / 8) * 100;
            return <div key={`${block.label}-${index}`} className="timeline-block" style={{ left: `${left}%`, width: `${width}%`, backgroundColor: `${block.color}d9` }}><span>{block.label}</span></div>;
          })}
          <span className="timeline-now" style={{ left: `${((17.5 - 9) / 8) * 100}%` }} />
        </div>
      </div>
      <div className="timeline-summary"><span><Activity size={14} /> {blocks.length} 个活动片段</span><span>活跃 {Math.floor(totalActiveSeconds / 3600)}h {Math.round((totalActiveSeconds % 3600) / 60)}m</span></div>
      {!compact && <>
        <div className="timeline-heatmap" aria-label="今天的活动热图">
          <div className="timeline-heatmap-heading"><span>活动热图</span><small>颜色越深代表这一小时越投入</small></div>
          <div className="timeline-heatmap-grid">{heatmap.map((cell) => <div className="timeline-heatmap-cell" key={cell.hour} title={`${cell.hour}:00 · ${Math.round(cell.activeSeconds / 60)} 分钟`} style={{ backgroundColor: `rgba(243, 107, 77, ${0.06 + cell.intensity * 0.84})` }}><small>{cell.hour}</small></div>)}</div>
        </div>
        <div className="timeline-insights-grid">
          <section className="timeline-ranking"><div className="timeline-insight-heading"><b>今日排行榜</b><small>按应用时长</small></div>{ranking.length === 0 ? <span className="timeline-empty">还没有足够的活动数据</span> : ranking.map((entry) => <div className="timeline-ranking-row" key={entry.id}><span className="timeline-rank-number">{entry.rank}</span><span className="timeline-ranking-name">{entry.name}</span><span className="timeline-ranking-bar"><i style={{ width: `${entry.share}%` }} /></span><b>{entry.minutes}m</b></div>)}</section>
          {achievements.length > 0 && <section className="timeline-ranking"><div className="timeline-insight-heading"><b>应用成就</b><small>今天的里程碑</small></div>{achievements.map((achievement) => <div className="timeline-achievement-row" key={achievement.id}><span className={achievement.unlocked ? 'achievement-dot is-unlocked' : 'achievement-dot'}>{achievement.unlocked ? '✓' : '·'}</span><span><b>{achievement.title}</b><small>{achievement.detail}</small></span></div>)}</section>}
        </div>
      </>}
    </section>
  );
}
