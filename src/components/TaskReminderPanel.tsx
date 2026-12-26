import { useMemo, useState } from 'react';
import { Bell, Check, Clock3, Pencil, Trash2 } from 'lucide-react';
import type { TaskReminder } from '../core/domain';
import { createTaskReminder, getNextTaskReminder } from '../core/reminders';

interface TaskReminderPanelProps {
  reminders: TaskReminder[];
  onSave: (reminder: TaskReminder) => void;
  onComplete: (id: string) => void;
  onRemove: (id: string) => void;
}

const toDatetimeLocal = (iso: string): string => {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
};

const formatReminderDate = (iso: string): string => {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '时间待设置';
  return new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
};

export function TaskReminderPanel({ reminders, onSave, onComplete, onRemove }: TaskReminderPanelProps) {
  const nextReminder = useMemo(() => getNextTaskReminder(reminders), [reminders]);
  const [editingId, setEditingId] = useState<string>();
  const [title, setTitle] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [error, setError] = useState('');

  const resetForm = () => {
    setEditingId(undefined);
    setTitle('');
    setDueAt('');
    setError('');
  };

  const editReminder = (reminder: TaskReminder) => {
    setEditingId(reminder.id);
    setTitle(reminder.title);
    setDueAt(toDatetimeLocal(reminder.dueAt));
    setError('');
  };

  const submitReminder = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const date = new Date(dueAt);
    if (!title.trim()) {
      setError('写下提醒内容');
      return;
    }
    if (!dueAt || !Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) {
      setError('请选择未来的提醒时间');
      return;
    }
    onSave(createTaskReminder(title, date.toISOString(), new Date(), editingId));
    resetForm();
  };

  const visibleHistory = reminders.filter((reminder) => reminder.completed || reminder.notifiedAt).slice(-3).reverse();

  return (
    <section className="panel task-reminder-panel">
      <div className="panel-heading"><div><span className="section-kicker">NEXT NUDGE</span><h3>下一次提醒</h3></div><Bell size={18} /></div>
      <p className="task-reminder-copy">设一个轻轻的提醒，让 Mochi 在时间到了之后叫你回来。</p>
      <form className="task-reminder-form" onSubmit={submitReminder}>
        <label><span>提醒内容</span><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：起来走走、喝水" maxLength={48} /></label>
        <label><span>提醒时间</span><input type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} min={toDatetimeLocal(new Date().toISOString())} /></label>
        <div className="task-reminder-form-actions"><button type="submit" className="primary-action"><Clock3 size={14} /> {editingId ? '保存修改' : '添加提醒'}</button>{editingId && <button type="button" className="ghost-action" onClick={resetForm}>取消</button>}</div>
        {error && <span className="task-reminder-error" role="alert">{error}</span>}
      </form>
      {nextReminder ? (
        <div className="task-reminder-next"><div className="task-reminder-next-icon"><Clock3 size={15} /></div><div><strong>{nextReminder.title}</strong><span>{formatReminderDate(nextReminder.dueAt)} · 由任务提醒开关控制</span></div><div className="task-reminder-next-actions"><button type="button" onClick={() => editReminder(nextReminder)} aria-label="编辑提醒"><Pencil size={13} /></button><button type="button" onClick={() => onComplete(nextReminder.id)} aria-label="完成提醒"><Check size={13} /></button><button type="button" onClick={() => onRemove(nextReminder.id)} aria-label="删除提醒"><Trash2 size={13} /></button></div></div>
      ) : <div className="task-reminder-empty"><Clock3 size={15} /><span>还没有下一次提醒</span></div>}
      {visibleHistory.length > 0 && <div className="task-reminder-history"><span>最近记录</span>{visibleHistory.map((reminder) => <div key={reminder.id}><span>{reminder.title}</span><small>{reminder.completed ? '已完成' : '已提醒'}</small></div>)}</div>}
    </section>
  );
}
