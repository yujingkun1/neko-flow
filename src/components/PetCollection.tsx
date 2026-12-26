import { ImagePlus, Sparkles, Trash2 } from 'lucide-react';
import { PET_SPECIES, PetSpecies, PetState } from '../core/domain';
import { PixelPet } from './PixelPet';

interface PetCollectionProps {
  pet: PetState;
  onSelectSpecies: (species: PetSpecies) => void;
  onUpload: (file: File) => void;
  onClearCustom: () => void;
}

export function PetCollection({ pet, onSelectSpecies, onUpload, onClearCustom }: PetCollectionProps) {
  return (
    <section className="panel pet-collection-panel">
      <div className="panel-heading">
        <div><span className="section-kicker">PET COLLECTION</span><h3>选择你的陪伴者</h3></div>
        <Sparkles size={18} />
      </div>
      <p className="pet-collection-copy">先从六种像素小伙伴开始，也可以把自己的形象带进小屋。上传内容只保存在这台设备。</p>
      <div className="pet-options">
        {PET_SPECIES.map((option) => {
          const selected = pet.species === option.id && !pet.customImage;
          const unlocked = pet.level >= option.unlockLevel;
          return (
            <div
              className={`pet-option ${selected ? 'is-selected' : ''} ${unlocked ? '' : 'is-locked'}`}
              key={option.id}
              role="button"
              tabIndex={0}
              onClick={() => { if (unlocked) onSelectSpecies(option.id); }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  if (unlocked) onSelectSpecies(option.id);
                }
              }}
              aria-pressed={selected}
              aria-disabled={!unlocked}
            >
              <PixelPet mood="content" species={option.id} size="small" />
              <strong>{option.name}</strong>
              <span>{unlocked ? option.description : `Lv.${option.unlockLevel} 解锁`}</span>
            </div>
          );
        })}
        {pet.customImage && (
          <div
            className={`pet-option ${pet.species === 'custom' ? 'is-selected' : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => onSelectSpecies('custom')}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onSelectSpecies('custom');
              }
            }}
            aria-pressed={pet.species === 'custom'}
          >
            <PixelPet mood="content" species="custom" customImage={pet.customImage} size="small" />
            <strong>我的形象</strong>
            <span>本机上传</span>
          </div>
        )}
      </div>
      <div className="pet-upload-row">
        <label className="pet-upload-button">
          <ImagePlus size={15} />
          <span>提交自己的形象</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onUpload(file);
              event.currentTarget.value = '';
            }}
          />
        </label>
        {pet.customImage && <button type="button" className="pet-remove-button" onClick={onClearCustom}><Trash2 size={14} /> 移除上传形象</button>}
      </div>
    </section>
  );
}
