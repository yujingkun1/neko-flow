import { BedDouble, Fish, Heart, Sparkles } from 'lucide-react';
import { PetState, xpForNextLevel } from '../core/domain';
import { PixelPet } from './PixelPet';

interface PetRoomProps {
  pet: PetState;
  onFeed: () => void;
  onOpenPet: () => void;
  compact?: boolean;
}

export function PetRoom({ pet, onFeed, onOpenPet, compact = false }: PetRoomProps) {
  const xpPercent = Math.min(100, Math.round((pet.experience / xpForNextLevel(pet.level)) * 100));
  return (
    <section className={`panel pet-room ${compact ? 'pet-room-compact' : ''}`}>
      <div className="panel-heading">
        <div><span className="section-kicker">PET ROOM</span><h3>{pet.name} 的小屋</h3></div>
        <button type="button" className="icon-link" onClick={onOpenPet} aria-label="打开宠物小屋"><Sparkles size={16} /></button>
      </div>
      <div className="room-stage">
        <div className="room-window"><span /><span /><span /></div>
        <div className="room-star room-star-one">✦</div>
        <div className="room-star room-star-two">·</div>
        <div className="room-shelf"><span /><span /><span /></div>
        <PixelPet mood={pet.mood} species={pet.species} customImage={pet.customImage} size="medium" name={pet.name} showName />
        <div className="room-bed"><BedDouble size={23} /><span /></div>
      </div>
      <div className="pet-level-row"><span>Lv.{pet.level}</span><div className="pet-xp-track"><span style={{ width: `${xpPercent}%` }} /></div><span>{xpPercent}%</span></div>
      <div className="pet-needs">
        <div className="need-row"><Fish size={14} /><span>饱腹</span><div><span style={{ width: `${pet.hunger}%` }} /></div><b>{pet.hunger}</b></div>
        <div className="need-row"><Heart size={14} /><span>亲密</span><div><span style={{ width: `${pet.affection}%` }} /></div><b>{pet.affection}</b></div>
      </div>
      <button type="button" className="feed-button" onClick={onFeed} disabled={pet.coins < 12}><Fish size={15} /> 喂一条小鱼干 <small>12 coins</small></button>
    </section>
  );
}
