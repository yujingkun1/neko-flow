import { useEffect, useState } from 'react';
import { Check, ExternalLink, Gamepad2, MessageCircle } from 'lucide-react';
import { getRichPresenceStatus, isRichPresenceEnabled, publishRichPresence, setRichPresenceEnabled, type RichPresenceProvider, type RichPresenceStatus } from '../social/richPresence';

interface RichPresencePanelProps {
  focusStatus: string;
  petName: string;
  level: number;
}

const labels: Record<RichPresenceProvider, { title: string; description: string; icon: typeof MessageCircle }> = {
  discord: { title: 'Discord Rich Presence', description: '把当前专注状态展示到 Discord 个人资料。需要本机 Discord 客户端和应用 Client ID。', icon: MessageCircle },
  steam: { title: 'Steam 状态同步', description: '通过可选的本地桥接服务同步到 Steam。适合开发版和自托管环境。', icon: Gamepad2 },
};

export function RichPresencePanel({ focusStatus, petName, level }: RichPresencePanelProps) {
  const [statuses, setStatuses] = useState<Partial<Record<RichPresenceProvider, RichPresenceStatus>>>({});
  const [busy, setBusy] = useState<RichPresenceProvider>();
  const refresh = async (provider: RichPresenceProvider) => {
    const status = await getRichPresenceStatus(provider);
    setStatuses((current) => ({ ...current, [provider]: status }));
  };
  useEffect(() => { void refresh('discord'); void refresh('steam'); }, []);
  const publish = async (provider: RichPresenceProvider) => {
    setBusy(provider);
    const status = await publishRichPresence(provider, {
      details: focusStatus === 'running' ? `正在和 ${petName} 专注` : `和 ${petName} 一起休息`,
      state: `Neko Flow · Lv.${level}`,
      startedAt: focusStatus === 'running' ? Date.now() : undefined,
    });
    setStatuses((current) => ({ ...current, [provider]: status }));
    if (status.available) setRichPresenceEnabled(provider, true);
    setBusy(undefined);
  };
  return <section className="panel rich-presence-panel"><div className="panel-heading"><div><span className="section-kicker">RICH PRESENCE</span><h3>把专注状态分享给好友</h3></div><ExternalLink size={18} /></div><div className="rich-presence-list">{(['discord', 'steam'] as RichPresenceProvider[]).map((provider) => { const Icon = labels[provider].icon; const status = statuses[provider]; const enabled = isRichPresenceEnabled(provider); return <div className="rich-presence-row" key={provider}><span className="rich-presence-icon"><Icon size={17} /></span><div className="rich-presence-copy"><b>{labels[provider].title}</b><small>{enabled ? '已开启自动同步 · ' : ''}{status?.message ?? labels[provider].description}</small></div><button type="button" className={`outline-action ${status?.available ? 'is-connected' : ''}`} onClick={() => void publish(provider)} disabled={busy === provider}>{status?.available ? <Check size={14} /> : <Icon size={14} />}{busy === provider ? '同步中' : status?.available ? '已同步' : '连接'}</button></div>; })}</div></section>;
}

