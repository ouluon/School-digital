import React from 'react';
import { computeLetterGrade } from '../utils/calculations';

interface ScoreBadgeInputProps {
  value: number | undefined;
  maxScore: 10 | 100;
  onChange: (value: number | undefined) => void;
  ariaLabel: string;
  variant?: 'badge' | 'desktopFlat';
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  inputRef?: React.Ref<HTMLInputElement>;
}

const GRADE_BOX_STYLES: Record<
  string,
  {
    inputClass: string;
    badgeClass: string;
  }
> = {
  A: {
    inputClass:
      'border border-emerald-200 dark:border-emerald-700/80 bg-emerald-50/90 dark:bg-emerald-950/45 text-emerald-700 dark:text-emerald-300 focus:ring-emerald-500',
    badgeClass: 'bg-emerald-600 text-white',
  },
  B: {
    inputClass:
      'border border-blue-200 dark:border-blue-700/80 bg-blue-50/90 dark:bg-blue-950/45 text-blue-700 dark:text-blue-300 focus:ring-blue-600',
    badgeClass: 'bg-blue-600 text-white',
  },
  C: {
    inputClass:
      'border border-amber-200 dark:border-amber-700/80 bg-amber-50/90 dark:bg-amber-950/45 text-amber-800 dark:text-amber-300 focus:ring-amber-600',
    badgeClass: 'bg-amber-700 text-white',
  },
  D: {
    inputClass:
      'border border-orange-200 dark:border-orange-700/80 bg-orange-50/90 dark:bg-orange-950/45 text-orange-700 dark:text-orange-300 focus:ring-orange-500',
    badgeClass: 'bg-orange-600 text-white',
  },
  E: {
    inputClass:
      'border border-rose-200 dark:border-rose-700/80 bg-rose-50/85 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 focus:ring-rose-500',
    badgeClass: 'bg-rose-500 text-white',
  },
  F: {
    inputClass:
      'border border-red-200 dark:border-red-800/80 bg-red-50/90 dark:bg-red-950/45 text-red-700 dark:text-red-300 focus:ring-red-600',
    badgeClass: 'bg-red-600 text-white',
  },
};

export const ScoreBadgeInput: React.FC<ScoreBadgeInputProps> = ({
  value,
  maxScore,
  onChange,
  ariaLabel,
  variant = 'badge',
  onKeyDown,
  inputRef,
}) => {
  const hasValue = typeof value === 'number' && !Number.isNaN(value);
  const grade = hasValue ? computeLetterGrade(value, maxScore) : null;
  const styleMeta = grade ? GRADE_BOX_STYLES[grade] || GRADE_BOX_STYLES.F : null;

  const parseScoreInput = (raw: string): number | undefined => {
    if (raw.trim() === '') return undefined;
    const num = Number(raw);
    if (Number.isNaN(num)) return undefined;
    return Math.max(0, Math.min(maxScore, num));
  };

  if (variant === 'desktopFlat') {
    return (
      <input
        ref={inputRef}
        type="number"
        inputMode="decimal"
        step="0.25"
        min={0}
        max={maxScore}
        value={hasValue ? value : ''}
        onChange={(e) => onChange(parseScoreInput(e.target.value))}
        onKeyDown={onKeyDown}
        placeholder="—"
        aria-label={ariaLabel}
        className={`w-[96px] h-[38px] px-2.5 rounded-xl border text-center text-sm font-bold font-mono-num tabular-nums transition-all focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
          hasValue
            ? 'border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500'
        }`}
      />
    );
  }

  return (
    <div className="relative shrink-0">
      <input
        ref={inputRef}
        type="number"
        inputMode="decimal"
        step="0.25"
        min={0}
        max={maxScore}
        value={hasValue ? value : ''}
        onChange={(e) => onChange(parseScoreInput(e.target.value))}
        onKeyDown={onKeyDown}
        placeholder="—"
        aria-label={ariaLabel}
        className={`w-[86px] min-h-[44px] px-2.5 rounded-xl text-center text-base font-bold font-mono-num tabular-nums focus:outline-none focus:ring-2 transition-colors [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
          styleMeta
            ? styleMeta.inputClass
            : 'border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-800/60 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:border-solid focus:border-blue-500 focus:ring-blue-600'
        }`}
      />
      {grade && styleMeta && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shadow-xs ring-2 ring-white dark:ring-slate-900 ${styleMeta.badgeClass}`}
        >
          {grade}
        </span>
      )}
    </div>
  );
};
