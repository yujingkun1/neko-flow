import { BookHeart } from 'lucide-react';
import type { PetJournalEntry } from '../core/domain';

const kindLabel: Record<PetJournalEntry['kind'], string> = {
  focus: '专注',
  feed: '喂食',
  'level-up': '升级',
  friend: '好友',
};

interface PetJournalProps {
  entries: PetJournalEntry[];
}

export function PetJournal({ entries }: PetJournalProps) {
  const recent = [...entries].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 6);
  return (
    <section className="panel pet-journal-panel">
      <div className="panel-heading">
        <div><span className="section-kicker">PET JOURNAL</span><h3>Mochi 的陪伴日志</h3></div>
        <BookHeart size={18} />
      </div>
      <div className="pet-journal-list">
        {recent.length === 0 ? <span className="pet-journal-empty">完成专注或喂食后，这里会留下新的故事。</span> : recent.map((entry) => (
          <div className="pet-journal-row" key={entry.id}>
            <span className={`pet-journal-kind pet-journal-kind-${entry.kind}`}>{kindLabel[entry.kind]}</span>
            <div><b>{entry.text}</b><time>{new Date(entry.createdAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time></div>
          </div>
        ))}
      </div>
    </section>
  );
}
