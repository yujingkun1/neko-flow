import type { KeyboardEvent } from 'react';
import { PetMood, PetSpecies } from '../core/domain';

interface PixelPetProps {
  mood: PetMood;
  size?: 'small' | 'medium' | 'large';
  showName?: boolean;
  name?: string;
  species?: PetSpecies;
  customImage?: string;
  onClick?: () => void;
}

const moodCopy: Record<PetMood, string> = {
  content: '心情很好',
  focused: '正在陪你专注',
  sleepy: '有点困了',
  hungry: '想吃小鱼干',
  proud: '为你感到骄傲',
};

export function PixelPet({ mood, size = 'medium', showName = false, name = 'Mochi', species = 'mochi', customImage, onClick }: PixelPetProps) {
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!onClick || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    onClick();
  };

  return (
    <div
      className={`pet-wrap pet-${size}`}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      role={onClick ? 'button' : 'img'}
      tabIndex={onClick ? 0 : undefined}
      aria-label={`${name}，${moodCopy[mood]}`}
    >
      <span className="pet-aura" aria-hidden="true" />
      {customImage ? (
        <img className="pet-custom-image" src={customImage} alt="" />
      ) : (
        <svg className={`pet-svg pet-mood-${mood} pet-species-${species}`} viewBox="0 0 160 160" role="img" aria-hidden="true">
          <path className="pet-shadow" d="M35 137c10-9 80-9 91 0 5 4-8 8-45 8s-51-4-46-8Z" />
          <path className="pet-tail" d="M126 92c19-2 22 13 12 20-7 5-15 0-13-6 2-5 8-5 10-1" />
          <path className="pet-body" d="M49 78c-7 9-11 25-8 42 4 19 19 29 39 29s35-10 39-29c3-17-1-33-8-42H49Z" />
          <path className="pet-ear pet-ear-left" d="m44 57-7-29 26 17-2 18Z" />
          <path className="pet-ear pet-ear-right" d="m116 57 7-29-26 17 2 18Z" />
          <path className="pet-head" d="M42 58c0-20 15-34 38-34s38 14 38 34v18c0 22-16 35-38 35S42 98 42 76V58Z" />
          <path className="pet-ear-inner" d="m44 38 4 14 12-8-16-6Zm72 0-4 14-12-8 16-6Z" />
          <path className="pet-blush" d="M51 78c6 6 11 6 16 2M109 78c-6 6-11 6-16 2" />
          <path className="pet-eye" d="M61 66h7v8h-7zM92 66h7v8h-7z" />
          <path className="pet-nose" d="m77 78 6 0-3 4Z" />
          <path className="pet-mouth" d="M80 82v4m0 0c-3 5-8 5-11 1m11-1c3 5 8 5 11 1" />
          <path className="pet-paw pet-paw-left" d="M55 121c-3 7-2 13 4 14 7 2 9-4 7-11" />
          <path className="pet-paw pet-paw-right" d="M105 121c3 7 2 13-4 14-7 2-9-4-7-11" />
          <path className="pet-collar" d="M54 105c8 6 44 6 52 0" />
          <path className="pet-tag" d="m80 106 6 7-6 7-6-7Z" />
          <path className="pet-bow" d="m75 109-15-5 5 12 10-3Zm10 0 15-5-5 12-10-3Z" />
          <path className="pet-scarf" d="M50 103c17 9 43 9 60 0l-4 10c-16 8-36 8-52 0Z" />
          <path className="pet-star-mark" d="m80 29 3 6 6 1-5 4 1 6-5-3-5 3 1-6-5-4 6-1Z" />
        </svg>
      )}
      {showName && <span className="pet-name">{name}</span>}
    </div>
  );
}

export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 32 32">
        <path d="M8 13 9.5 6l6.5 4 6.5-4 1.5 7c2 1.5 3 4 3 7 0 5-4.5 8.5-11 8.5S5 25 5 20c0-3 1-5.5 3-7Z" />
        <circle cx="12" cy="20" r="1.4" />
        <circle cx="20" cy="20" r="1.4" />
        <path d="M14 24c1.5 1.6 2.5 1.6 4 0" />
      </svg>
    </span>
  );
}
