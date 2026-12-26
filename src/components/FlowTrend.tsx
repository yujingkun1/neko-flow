import { TrendingUp } from 'lucide-react';
import type { DailyFlowSnapshot } from '../core/analytics';

interface FlowTrendProps {
  history: DailyFlowSnapshot[];
}

export function FlowTrend({ history }: FlowTrendProps) {
  const entries = history.slice(-7);
  const average = entries.length === 0 ? 0 : Math.round(entries.reduce((total, item) => total + item.flowIndex, 0) / entries.length);
  return (
    <section className="panel flow-trend-panel">
      <div className="panel-heading"><div><span className="section-kicker">7 DAY RHYTHM</span><h3>心流趋势</h3></div><TrendingUp size={18} /></div>
      <div className="flow-trend-chart" aria-label="最近七天心流指数">
        {entries.map((entry) => <div className="flow-trend-bar" key={entry.dateKey}><span style={{ height: `${Math.max(8, entry.flowIndex)}%` }} title={`${entry.dateKey} · ${entry.flowIndex}`} /><small>{entry.dateKey.slice(5).replace('-', '/')}</small></div>)}
      </div>
      <div className="flow-trend-summary"><span>近 7 天平均</span><strong>{average}</strong><small>基于专注、活跃和空闲节奏</small></div>
    </section>
  );
}
