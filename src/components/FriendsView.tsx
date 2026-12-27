import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Check, Heart, LoaderCircle, Search, Send, Sparkles, UserPlus, Users, Wifi, WifiOff, X } from 'lucide-react';
import { AppState, formatDuration } from '../core/domain';
import {
  clearSocialToken,
  createAnonymousUser,
  FriendRequest,
  getFriendRequests,
  getFriends,
  getInteractions,
  getMe,
  openSocialEventStream,
  loadSocialToken,
  respondFriendRequest,
  searchUsers,
  sendFriendRequest,
  sendInteraction,
  sendPresence,
  SocialInteraction,
  SocialUser,
  socialApiConfigured,
} from '../social/api';

interface FriendsViewProps {
  state: AppState;
  focusStatus: string;
}

const moodLabel: Record<string, string> = { focused: '专注中', content: '心情不错', sleepy: '有点困', hungry: '想吃小鱼干', proud: '今天升级了' };
const interactionLabel: Record<string, string> = { wave: '挥了挥手', cheer: '送来加油', gift: '送来小礼物', poke: '轻轻戳了戳' };

export function FriendsView({ state, focusStatus }: FriendsViewProps) {
  const [user, setUser] = useState<SocialUser>();
  const [friends, setFriends] = useState<SocialUser[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [interactions, setInteractions] = useState<SocialInteraction[]>([]);
  const [displayName, setDisplayName] = useState('Jingkun');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SocialUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string>();

  const refresh = async () => {
    if (!socialApiConfigured || !loadSocialToken()) return;
    try {
      const [nextUser, nextFriends, nextRequests, nextInteractions] = await Promise.all([getMe(), getFriends(), getFriendRequests(), getInteractions()]);
      setUser(nextUser);
      setFriends(nextFriends);
      setRequests(nextRequests);
      setInteractions(nextInteractions);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '联机服务暂时不可用');
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (!socialApiConfigured || !loadSocialToken() || !user?.id) return undefined;
    const controller = new AbortController();
    void openSocialEventStream((event, payload) => {
      if (event === 'interaction') {
        setInteractions((current) => [{ ...(payload as SocialInteraction), createdAt: new Date().toISOString() }, ...current].slice(0, 30));
      }
      if (event === 'presence') {
        const nextUser = (payload as { user?: SocialUser }).user;
        if (nextUser) setFriends((current) => current.map((friend) => friend.id === nextUser.id ? nextUser : friend));
      }
      void refresh();
    }, controller.signal).catch(() => undefined);
    const timer = window.setInterval(() => {
      void refresh();
    }, 30_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user) return undefined;
    const heartbeat = () => {
      void sendPresence({
        focusStatus,
        petLevel: state.pet.level,
        petMood: state.pet.mood,
        todayFocusMinutes: Math.round(state.today.focusSeconds / 60),
        petState: {
          species: state.pet.species,
          hunger: state.pet.hunger,
          affection: state.pet.affection,
          energy: state.pet.energy,
          coins: state.pet.coins,
          action: focusStatus === 'running' ? 'focus' : 'idle',
        },
      }).then(setUser).catch(() => undefined);
    };
    heartbeat();
    const timer = window.setInterval(heartbeat, 30_000);
    return () => window.clearInterval(timer);
  }, [focusStatus, state.pet.level, state.pet.mood, state.pet.species, state.pet.hunger, state.pet.affection, state.pet.energy, state.pet.coins, state.today.focusSeconds, user?.id]);

  const pendingIncoming = useMemo(() => requests.filter((request) => request.direction === 'incoming'), [requests]);

  const handleJoin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    try {
      setUser(await createAnonymousUser(displayName));
      setMessage('已加入 Neko Flow 社交空间');
      void refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '加入失败');
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (query.trim().length < 2) return;
    setLoading(true);
    try {
      setResults(await searchUsers(query));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '搜索失败');
    } finally {
      setLoading(false);
    }
  };

  const handleRequest = async (target: SocialUser) => {
    try {
      await sendFriendRequest(target.id);
      setResults((current) => current.filter((item) => item.id !== target.id));
      setMessage(`已向 ${target.displayName} 发送好友申请`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '好友申请失败');
    }
  };

  const handleRespond = async (request: FriendRequest, action: 'accept' | 'decline') => {
    await respondFriendRequest(request.id, action);
    await refresh();
  };

  const handleInteraction = async (friend: SocialUser, type: SocialInteraction['type']) => {
    try {
      await sendInteraction(friend.id, type);
      setMessage(`${friend.displayName} 已收到你的${interactionLabel[type] ?? '互动'}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '互动发送失败');
    }
  };

  if (!socialApiConfigured) {
    return <OfflinePanel />;
  }

  if (!user) {
    return <section className="friends-join panel"><div className="friends-join-orbit" /><span className="section-kicker">NEKO SOCIAL</span><h2>让 Mochi 认识更多朋友。</h2><p>用一个昵称加入联机空间，好友状态和互动事件会同步到你的设备。专注记录仍然保存在本机。</p><form onSubmit={handleJoin}><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={32} placeholder="你的昵称" aria-label="你的昵称" /><button type="submit" disabled={loading}>{loading ? <LoaderCircle size={15} className="spin" /> : <UserPlus size={15} />} 加入联机空间</button></form><small>当前服务地址已由管理员配置，匿名账号可以随时在设置中清除。</small></section>;
  }

  return (
    <div className="friends-view view-stack">
      <div className="page-intro"><div><span className="section-kicker">NEKO SOCIAL</span><h2>和朋友一起保持节奏。</h2><p>看看谁正在专注，给他们送一份轻轻的鼓励。</p></div><div className="social-online-pill"><span className="status-dot" /> {user.displayName} · 在线</div></div>
      {message && <div className="social-notice"><Wifi size={14} /> {message}<button type="button" onClick={() => setMessage(undefined)} aria-label="关闭提示"><X size={13} /></button></div>}
      <div className="friends-grid">
        <section className="panel friends-list-panel"><div className="panel-heading"><div><span className="section-kicker">FRIEND STATUS</span><h3>好友状态</h3></div><span className="friend-count">{friends.length} 位好友</span></div>{friends.length === 0 ? <EmptyState icon={Users} text="还没有好友，先搜索一个昵称吧。" /> : <div className="friend-list">{friends.map((friend) => <FriendCard key={friend.id} friend={friend} onInteract={handleInteraction} />)}</div>}</section>
        <section className="panel friend-actions-panel"><div className="panel-heading"><div><span className="section-kicker">CONNECT</span><h3>找到新朋友</h3></div><Sparkles size={18} /></div><form className="friend-search-form" onSubmit={handleSearch}><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索昵称" aria-label="搜索昵称" /><button type="submit" aria-label="搜索好友"><Send size={14} /></button></form>{results.length > 0 && <div className="search-results">{results.map((result) => <div className="search-result" key={result.id}><Avatar seed={result.avatarSeed} /><div><b>{result.displayName}</b><small>Lv.{result.petLevel}</small></div><button type="button" onClick={() => void handleRequest(result)}><UserPlus size={14} /> 添加</button></div>)}</div>}{pendingIncoming.length > 0 && <div className="request-section"><span className="section-kicker">REQUESTS</span>{pendingIncoming.map((request) => <div className="request-row" key={request.id}><Avatar seed={request.user.avatarSeed} /><div><b>{request.user.displayName}</b><small>想和你成为好友</small></div><button type="button" className="accept-request" onClick={() => void handleRespond(request, 'accept')}><Check size={14} /></button><button type="button" className="decline-request" onClick={() => void handleRespond(request, 'decline')}><X size={14} /></button></div>)}</div>}<div className="social-your-card"><div className="social-your-head"><Avatar seed={user.avatarSeed} /><div><b>{user.displayName}</b><small>Lv.{user.petLevel} · {moodLabel[user.petMood] ?? user.petMood}</small></div><span className="online-dot" /></div><div className="social-your-stats"><span>今日专注 <b>{formatDuration(user.todayFocusMinutes * 60)}</b></span><span>状态 <b>{user.focusStatus === 'running' ? '专注中' : '空闲'}</b></span></div><button type="button" className="social-clear-button" onClick={() => { clearSocialToken(); setUser(undefined); }}>退出联机账号</button></div></section>
      </div>
      <section className="panel interactions-panel"><div className="panel-heading"><div><span className="section-kicker">RECENT SIGNALS</span><h3>最近互动</h3></div><Heart size={18} /></div>{interactions.length === 0 ? <EmptyState icon={Heart} text="好友的鼓励会出现在这里。" /> : <div className="interaction-list">{interactions.slice(0, 8).map((interaction) => <div className="interaction-row" key={interaction.id}><Avatar seed={interaction.from.avatarSeed} /><div><b>{interaction.from.displayName}</b><span>{interactionLabel[interaction.type] ?? interaction.type}</span></div><time>{new Date(interaction.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</time></div>)}</div>}</section>
    </div>
  );
}

function OfflinePanel() {
  return <section className="friends-join panel"><WifiOff size={22} /><span className="section-kicker">NEKO SOCIAL</span><h2>联机空间还没有接入。</h2><p>配置 <code>VITE_SOCIAL_API_URL</code> 后，好友状态、申请和互动入口会自动启用。桌面端和移动端仍可继续离线使用。</p></section>;
}

function EmptyState({ icon: Icon, text }: { icon: typeof Users; text: string }) {
  return <div className="social-empty"><Icon size={18} /><span>{text}</span></div>;
}

function Avatar({ seed }: { seed: string }) {
  const hue = [...seed].reduce((total, character) => total + character.charCodeAt(0), 0) % 360;
  return <span className="social-avatar" style={{ background: `hsl(${hue} 48% 78%)` }}>{seed.slice(0, 1).toUpperCase()}</span>;
}

function FriendCard({ friend, onInteract }: { friend: SocialUser; onInteract: (friend: SocialUser, type: SocialInteraction['type']) => void }) {
  const pet = friend.pet ?? { hunger: 0, affection: 0, energy: 0, coins: 0, action: 'idle', species: 'mochi' };
  return <div className="friend-card"><div className="friend-card-head"><Avatar seed={friend.avatarSeed} /><div><b>{friend.displayName}</b><span><i className={friend.online ? 'online-dot' : 'offline-dot'} /> {friend.online ? '在线' : '离线'} · Lv.{friend.petLevel}</span></div></div><div className="friend-focus-line"><strong>{friend.focusStatus === 'running' ? '正在专注' : moodLabel[friend.petMood] ?? '准备中'}</strong><span>今日 {formatDuration(friend.todayFocusMinutes * 60)}</span></div><div className="friend-pet-state"><span>饱腹 {pet.hunger}</span><span>亲密 {pet.affection}</span><span>能量 {pet.energy}</span><span>{pet.action === 'idle' ? '待机' : pet.action}</span></div><div className="friend-interactions"><button type="button" onClick={() => onInteract(friend, 'wave')}>👋</button><button type="button" onClick={() => onInteract(friend, 'cheer')}>加油</button><button type="button" onClick={() => onInteract(friend, 'gift')}>小礼物</button></div></div>;
}
