import { ArrowDownRight, ArrowUpRight, LucideIcon } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone: 'coral' | 'sage' | 'sand' | 'rose';
  trend?: number;
}

export function StatCard({ label, value, detail, icon: Icon, tone, trend }: StatCardProps) {
  const isPositive = trend !== undefined && trend >= 0;
  return (
    <article className={`stat-card stat-${tone}`}>
      <div className="stat-topline">
        <span className="stat-label">{label}</span>
        <span className="stat-icon"><Icon size={16} strokeWidth={1.8} /></span>
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-foot">
        <span>{detail}</span>
        {trend !== undefined && (
          <span className={`trend ${isPositive ? 'trend-up' : 'trend-down'}`}>
            {isPositive ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
            {Math.abs(trend)}%
          </span>
        )}
      </div>
    </article>
  );
}
