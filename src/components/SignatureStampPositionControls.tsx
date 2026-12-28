import React from 'react';
import { PenLine, RotateCcw, Stamp } from 'lucide-react';

export interface SignatureStampAdjustValues {
  stampScale: number;
  stampOffsetX: number;
  stampOffsetY: number;
  principalSigScale: number;
  principalSigOffsetX: number;
  principalSigOffsetY: number;
  teacherSigScale: number;
  teacherSigOffsetX: number;
  teacherSigOffsetY: number;
  directorNameScale: number;
}

export const DEFAULT_SIGNATURE_STAMP_ADJUST: SignatureStampAdjustValues = {
  stampScale: 100,
  stampOffsetX: 0,
  stampOffsetY: 0,
  principalSigScale: 100,
  principalSigOffsetX: 0,
  principalSigOffsetY: 0,
  teacherSigScale: 100,
  teacherSigOffsetX: 0,
  teacherSigOffsetY: 0,
  directorNameScale: 100,
};

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function normalizeSignatureStampAdjust(
  raw: Partial<SignatureStampAdjustValues>
): SignatureStampAdjustValues {
  return {
    stampScale: clampInt(raw.stampScale, 50, 180, 100),
    stampOffsetX: clampInt(raw.stampOffsetX, -140, 140, 0),
    stampOffsetY: clampInt(raw.stampOffsetY, -120, 120, 0),
    principalSigScale: clampInt(raw.principalSigScale, 50, 180, 100),
    principalSigOffsetX: clampInt(raw.principalSigOffsetX, -140, 140, 0),
    principalSigOffsetY: clampInt(raw.principalSigOffsetY, -120, 120, 0),
    teacherSigScale: clampInt(raw.teacherSigScale, 50, 180, 100),
    teacherSigOffsetX: clampInt(raw.teacherSigOffsetX, -140, 140, 0),
    teacherSigOffsetY: clampInt(raw.teacherSigOffsetY, -120, 120, 0),
    directorNameScale: clampInt(raw.directorNameScale, 60, 180, 100),
  };
}

export interface SignatureNamePositionControls {
  directorNameGapPx: number;
  directorNameOffsetX: number;
  teacherNameGapPx: number;
  teacherNameOffsetX: number;
  gapMin?: number;
  gapMax?: number;
  offsetMin?: number;
  offsetMax?: number;
  defaultDirectorGapPx: number;
  defaultTeacherGapPx: number;
  onChangeDirectorGap: (val: number) => void;
  onChangeDirectorOffsetX: (val: number) => void;
  onChangeTeacherGap: (val: number) => void;
  onChangeTeacherOffsetX: (val: number) => void;
}

interface SignatureStampPositionControlsProps {
  values: SignatureStampAdjustValues;
  onChange: <K extends keyof SignatureStampAdjustValues>(
    key: K,
    value: SignatureStampAdjustValues[K]
  ) => void;
  onReset: () => void;
  showDirectorControls?: boolean;
  nameControls?: SignatureNamePositionControls;
}

const formatPx = (v: number): string => (v > 0 ? `+${v} px` : `${v} px`);

const formatOffsetX = (v: number): string =>
  v === 0 ? '0 px' : v < 0 ? `← ${Math.abs(v)} px` : `${v} px →`;

export const SignatureStampPositionControls: React.FC<
  SignatureStampPositionControlsProps
> = ({ values, onChange, onReset, showDirectorControls = true, nameControls }) => {
  const isNameModified = nameControls
    ? nameControls.directorNameGapPx !== nameControls.defaultDirectorGapPx ||
      nameControls.directorNameOffsetX !== 0 ||
      nameControls.teacherNameGapPx !== nameControls.defaultTeacherGapPx ||
      nameControls.teacherNameOffsetX !== 0
    : false;

  const isModified =
    values.stampScale !== 100 ||
    values.stampOffsetX !== 0 ||
    values.stampOffsetY !== 0 ||
    values.principalSigScale !== 100 ||
    values.principalSigOffsetX !== 0 ||
    values.principalSigOffsetY !== 0 ||
    values.teacherSigScale !== 100 ||
    values.teacherSigOffsetX !== 0 ||
    values.teacherSigOffsetY !== 0 ||
    values.directorNameScale !== 100 ||
    isNameModified;

  const gapMin = nameControls?.gapMin ?? 8;
  const gapMax = nameControls?.gapMax ?? 120;
  const offsetMin = nameControls?.offsetMin ?? -100;
  const offsetMax = nameControls?.offsetMax ?? 100;

  const renderSliderRow = (opts: {
    label: string;
    valueLabel: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    accentClass: string;
    onInput: (val: number) => void;
    onCenter?: () => void;
  }) => (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-[11px] leading-tight">
        <span className="text-slate-600 dark:text-slate-300 font-medium">
          {opts.label}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {opts.onCenter && opts.value !== 0 && (
            <button
              type="button"
              onClick={opts.onCenter}
              className="text-[10px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              កណ្តាល
            </button>
          )}
          <span className="font-mono-num tabular-nums font-bold text-slate-800 dark:text-slate-100">
            {opts.valueLabel}
          </span>
        </div>
      </div>
      <input
        type="range"
        min={opts.min}
        max={opts.max}
        step={opts.step ?? 1}
        value={opts.value}
        onChange={(e) => opts.onInput(Number(e.target.value))}
        className={`w-full h-1.5 rounded-lg cursor-pointer bg-slate-200 dark:bg-slate-700 ${opts.accentClass}`}
      />
    </div>
  );

  return (
    <div className="space-y-2.5 pt-2.5 border-t border-slate-200/80 dark:border-slate-700/80">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
          ទំហំ និងទីតាំង ត្រា / ហត្ថលេខា
        </span>
        <button
          type="button"
          onClick={onReset}
          disabled={!isModified}
          className="h-6 px-2 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer disabled:cursor-default transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
          <span>កំណត់ដើម</span>
        </button>
      </div>

      {/* 1. School Stamp Controls */}
      {showDirectorControls && (
        <div className="rounded-xl border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 p-2.5 space-y-2">
          <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-rose-700 dark:text-rose-300">
            <Stamp className="w-3.5 h-3.5" />
            <span>ត្រាសាលា</span>
          </div>
          {renderSliderRow({
            label: 'ទំហំត្រា',
            valueLabel: `${values.stampScale}%`,
            value: values.stampScale,
            min: 50,
            max: 180,
            accentClass: 'accent-rose-600',
            onInput: (v) => onChange('stampScale', v),
          })}
          <div className="grid grid-cols-2 gap-2.5">
            {renderSliderRow({
              label: 'ឆ្វេង / ស្ដាំ (X)',
              valueLabel: formatPx(values.stampOffsetX),
              value: values.stampOffsetX,
              min: -140,
              max: 140,
              accentClass: 'accent-rose-600',
              onInput: (v) => onChange('stampOffsetX', v),
            })}
            {renderSliderRow({
              label: 'លើ / ក្រោម (Y)',
              valueLabel: formatPx(values.stampOffsetY),
              value: values.stampOffsetY,
              min: -120,
              max: 120,
              accentClass: 'accent-rose-600',
              onInput: (v) => onChange('stampOffsetY', v),
            })}
          </div>
        </div>
      )}

      {/* 2. Principal Signature & Name Controls */}
      {showDirectorControls && (
        <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-2.5 space-y-2">
          <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-blue-700 dark:text-blue-300">
            <PenLine className="w-3.5 h-3.5" />
            <span>ហត្ថលេខានាយកសាលា</span>
          </div>
          {renderSliderRow({
            label: 'ទំហំហត្ថលេខា',
            valueLabel: `${values.principalSigScale}%`,
            value: values.principalSigScale,
            min: 50,
            max: 180,
            accentClass: 'accent-blue-600',
            onInput: (v) => onChange('principalSigScale', v),
          })}
          <div className="grid grid-cols-2 gap-2.5">
            {renderSliderRow({
              label: 'ឆ្វេង / ស្ដាំ (X)',
              valueLabel: formatPx(values.principalSigOffsetX),
              value: values.principalSigOffsetX,
              min: -140,
              max: 140,
              accentClass: 'accent-blue-600',
              onInput: (v) => onChange('principalSigOffsetX', v),
            })}
            {renderSliderRow({
              label: 'លើ / ក្រោម (Y)',
              valueLabel: formatPx(values.principalSigOffsetY),
              value: values.principalSigOffsetY,
              min: -120,
              max: 120,
              accentClass: 'accent-blue-600',
              onInput: (v) => onChange('principalSigOffsetY', v),
            })}
          </div>
          <div className="pt-2 border-t border-blue-200/70 dark:border-blue-800/60 space-y-2">
            {renderSliderRow({
              label: 'ទំហំឈ្មោះនាយកសាលា',
              valueLabel: `${values.directorNameScale}%`,
              value: values.directorNameScale,
              min: 60,
              max: 180,
              accentClass: 'accent-blue-600',
              onInput: (v) => onChange('directorNameScale', v),
            })}
            {nameControls && (
              <>
                {renderSliderRow({
                  label: 'គម្លាតពីនាយកសាលា ទៅ ឈ្មោះ',
                  valueLabel: `${nameControls.directorNameGapPx} px`,
                  value: nameControls.directorNameGapPx,
                  min: gapMin,
                  max: gapMax,
                  step: 2,
                  accentClass: 'accent-blue-600',
                  onInput: nameControls.onChangeDirectorGap,
                })}
                {renderSliderRow({
                  label: 'រំកិលឈ្មោះនាយក (ឆ្វេង / ស្តាំ)',
                  valueLabel: formatOffsetX(nameControls.directorNameOffsetX),
                  value: nameControls.directorNameOffsetX,
                  min: offsetMin,
                  max: offsetMax,
                  step: 2,
                  accentClass: 'accent-blue-600',
                  onInput: nameControls.onChangeDirectorOffsetX,
                  onCenter: () => nameControls.onChangeDirectorOffsetX(0),
                })}
              </>
            )}
          </div>
        </div>
      )}

      {/* 3. Teacher Signature & Name Controls */}
      <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-2.5 space-y-2">
        <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-indigo-700 dark:text-indigo-300">
          <PenLine className="w-3.5 h-3.5" />
          <span>ហត្ថលេខាគ្រូបន្ទុកថ្នាក់</span>
        </div>
        {renderSliderRow({
          label: 'ទំហំហត្ថលេខា',
          valueLabel: `${values.teacherSigScale}%`,
          value: values.teacherSigScale,
          min: 50,
          max: 180,
          accentClass: 'accent-indigo-600',
          onInput: (v) => onChange('teacherSigScale', v),
        })}
        <div className="grid grid-cols-2 gap-2.5">
          {renderSliderRow({
            label: 'ឆ្វេង / ស្ដាំ (X)',
            valueLabel: formatPx(values.teacherSigOffsetX),
            value: values.teacherSigOffsetX,
            min: -140,
            max: 140,
            accentClass: 'accent-indigo-600',
            onInput: (v) => onChange('teacherSigOffsetX', v),
          })}
          {renderSliderRow({
            label: 'លើ / ក្រោម (Y)',
            valueLabel: formatPx(values.teacherSigOffsetY),
            value: values.teacherSigOffsetY,
            min: -120,
            max: 120,
            accentClass: 'accent-indigo-600',
            onInput: (v) => onChange('teacherSigOffsetY', v),
          })}
        </div>
        {nameControls && (
          <div className="pt-2 border-t border-indigo-200/70 dark:border-indigo-800/60 space-y-2">
            {renderSliderRow({
              label: 'គម្លាតពីគ្រូបន្ទុកថ្នាក់ ទៅ ឈ្មោះ',
              valueLabel: `${nameControls.teacherNameGapPx} px`,
              value: nameControls.teacherNameGapPx,
              min: gapMin,
              max: gapMax,
              step: 2,
              accentClass: 'accent-indigo-600',
              onInput: nameControls.onChangeTeacherGap,
            })}
            {renderSliderRow({
              label: 'រំកិលឈ្មោះគ្រូ (ឆ្វេង / ស្តាំ)',
              valueLabel: formatOffsetX(nameControls.teacherNameOffsetX),
              value: nameControls.teacherNameOffsetX,
              min: offsetMin,
              max: offsetMax,
              step: 2,
              accentClass: 'accent-indigo-600',
              onInput: nameControls.onChangeTeacherOffsetX,
              onCenter: () => nameControls.onChangeTeacherOffsetX(0),
            })}
          </div>
        )}
      </div>
    </div>
  );
};
