import React from 'react';
import { Gender } from '../types/gradebook';

export function getStudentInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'ស';
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter('km', { granularity: 'grapheme' });
    for (const part of segmenter.segment(trimmed)) {
      if (part.segment.trim()) return part.segment;
    }
  }
  return Array.from(trimmed)[0] || 'ស';
}

export interface StudentAvatarProps {
  name: string;
  gender: Gender;
  photoUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'list';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<StudentAvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-lg',
  xl: 'w-20 h-20 text-2xl',
  list: 'w-12 h-12 text-base sm:w-10 sm:h-10 sm:text-sm',
};

export const StudentAvatar: React.FC<StudentAvatarProps> = ({
  name,
  gender,
  photoUrl,
  size = 'md',
  className = '',
}) => {
  const sizeClass = SIZE_CLASSES[size];

  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={`រូបថត ${name}`}
        className={`${sizeClass} rounded-full object-cover border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0 ${className}`.trim()}
      />
    );
  }

  const toneClass =
    gender === 'ស្រី'
      ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/70'
      : 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-800/70';

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} ${toneClass} rounded-full border font-bold flex items-center justify-center shrink-0 select-none ${className}`.trim()}
    >
      {getStudentInitial(name)}
    </div>
  );
};
