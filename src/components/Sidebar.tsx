import { BarChart3, CalendarDays, Cat, Command, Settings2, Users } from 'lucide-react';
import { ViewKey } from '../core/domain';
import { BrandMark } from './PixelPet';

interface SidebarProps {
  activeView: ViewKey;
  onChange: (view: ViewKey) => void;
  petLevel: number;
}

const items: Array<{ key: ViewKey; label: string; icon: typeof BarChart3 }> = [
  { key: 'overview', label: '今日概览', icon: BarChart3 },
  { key: 'timeline', label: '时间轨迹', icon: CalendarDays },
  { key: 'pet', label: '宠物小屋', icon: Cat },
  { key: 'friends', label: '好友状态', icon: Users },
];

export function Sidebar({ activeView, onChange, petLevel }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand-lockup">
        <BrandMark />
        <span className="brand-wordmark">neko<span>flow</span></span>
      </div>
      <div className="sidebar-rule" />
      <nav className="sidebar-nav" aria-label="主导航">
        <p className="nav-eyebrow">WORKSPACE</p>
        {items.map(({ key, label, icon: Icon }) => (
          <button key={key} type="button" className={`nav-item ${activeView === key ? 'is-active' : ''}`} onClick={() => onChange(key)}>
            <Icon size={18} strokeWidth={activeView === key ? 2.2 : 1.7} />
            <span>{label}</span>
            {key === 'pet' && <span className="nav-badge">Lv.{petLevel}</span>}
          </button>
        ))}
        <p className="nav-eyebrow nav-eyebrow-lower">SYSTEM</p>
        <button type="button" className={`nav-item ${activeView === 'settings' ? 'is-active' : ''}`} onClick={() => onChange('settings')}>
          <Settings2 size={18} strokeWidth={activeView === 'settings' ? 2.2 : 1.7} />
          <span>设置</span>
        </button>
      </nav>
      <div className="sidebar-bottom">
        <div className="sync-status"><span className="status-dot" /> 本地数据已同步</div>
        <div className="version-line"><Command size={13} /> <span>⌘ K 快速操作</span></div>
      </div>
    </aside>
  );
}
