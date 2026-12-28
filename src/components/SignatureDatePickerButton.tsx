import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  formatKhmerOfficialDate,
  getShortSchoolLocationName,
  toKhmerDigits,
} from '../utils/khmerCalendar';

interface SignatureDatePickerButtonProps {
  /** Current custom solar date string, used to preserve any custom location prefix. */
  currentSolarDate?: string;
  /** Default school/location name (already shortened or full school name). */
  locationName?: string;
  /** Called with freshly formatted Khmer lunar & solar lines when a date is picked. */
  onPickDate: (result: { lunarLine: string; solarLine: string; isoDate: string }) => void;
  /** Optional aria-label / title override. */
  label?: string;
  /** Render compact icon-only button or labeled button. */
  compact?: boolean;
}

const KHMER_MONTHS = [
  'មករា',
  'កុម្ភៈ',
  'មីនា',
  'មេសា',
  'ឧសភា',
  'មិថុនា',
  'កក្កដា',
  'សីហា',
  'កញ្ញា',
  'តុលា',
  'វិច្ឆិកា',
  'ធ្នូ',
];

const KHMER_WEEKDAYS_SHORT = ['អា', 'ច', 'អ', 'ពុ', 'ព្រ', 'សុ', 'សៅ'];

const KHMER_DIGIT_MAP: Record<string, string> = {
  '០': '0',
  '១': '1',
  '២': '2',
  '៣': '3',
  '៤': '4',
  '៥': '5',
  '៦': '6',
  '៧': '7',
  '៨': '8',
  '៩': '9',
};

function toAsciiDigits(str: string): string {
  return str.replace(/[០-៩]/g, (ch) => KHMER_DIGIT_MAP[ch] ?? ch);
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseSolarDateIfPossible(solarStr?: string): Date | null {
  if (!solarStr) return null;
  const normalized = toAsciiDigits(solarStr);
  const match = normalized.match(/ថ្ងៃទី\s*(\d{1,2})\s*ខែ\s*([^\s]+)\s*ឆ្នាំ\s*(\d{4})/);
  if (!match) return null;
  const day = Number(match[1]);
  const monthName = match[2].trim();
  const year = Number(match[3]);
  const monthIdx = KHMER_MONTHS.indexOf(monthName);
  if (monthIdx === -1 || !Number.isFinite(day) || !Number.isFinite(year)) return null;
  const candidate = new Date(year, monthIdx, day);
  if (
    candidate.getFullYear() === year &&
    candidate.getMonth() === monthIdx &&
    candidate.getDate() === day
  ) {
    return candidate;
  }
  return null;
}

function resolvePrefix(currentSolarDate?: string, locationName?: string): string {
  const current = (currentSolarDate || '').trim();
  if (current) {
    const dayIdx = current.indexOf('ថ្ងៃទី');
    if (dayIdx > 0) {
      const prefix = current.slice(0, dayIdx).replace(/[,،\s]+$/, '').trim();
      if (prefix) return prefix;
    }
  }
  return getShortSchoolLocationName(locationName);
}

/**
 * Interactive Khmer calendar popup triggered by a Calendar icon button.
 * Works reliably across desktop, mobile, and sandboxed iframes without
 * relying on native `<input type="date">` `.showPicker()`.
 */
export const SignatureDatePickerButton: React.FC<SignatureDatePickerButtonProps> = ({
  currentSolarDate,
  locationName,
  onPickDate,
  label = 'ជ្រើសថ្ងៃខែចុះហត្ថលេខា',
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const today = useMemo(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }, []);

  const [selectedDate, setSelectedDate] = useState<Date>(today);
  const [viewYear, setViewYear] = useState<number>(today.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(today.getMonth());

  const openModal = () => {
    const parsed = parseSolarDateIfPossible(currentSolarDate) ?? today;
    setSelectedDate(parsed);
    setViewYear(parsed.getFullYear());
    setViewMonth(parsed.getMonth());
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open]);

  const applyDate = (picked: Date) => {
    const official = formatKhmerOfficialDate(picked);
    const prefix = resolvePrefix(currentSolarDate, locationName);
    const solarLine = prefix ? `${prefix} ,${official.solarLine}` : official.solarLine;

    setSelectedDate(picked);
    onPickDate({
      lunarLine: official.lunarLine,
      solarLine,
      isoDate: toIsoDate(picked),
    });
    setOpen(false);
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const yearOptions = useMemo(() => {
    const base = today.getFullYear();
    const minY = Math.min(2020, base - 5, viewYear);
    const maxY = Math.max(2035, base + 5, viewYear);
    const list: number[] = [];
    for (let y = minY; y <= maxY; y++) list.push(y);
    return list;
  }, [today, viewYear]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<number | null> = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  const selectedIso = toIsoDate(selectedDate);
  const todayIso = toIsoDate(today);
  const selectedOfficial = useMemo(
    () => formatKhmerOfficialDate(selectedDate),
    [selectedDate]
  );

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        title={label}
        aria-label={label}
        className={`inline-flex items-center justify-center gap-1.5 shrink-0 ${
          compact ? 'w-8 h-8' : 'h-7 px-2.5'
        } rounded-lg border border-blue-200 dark:border-blue-800/80 bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 active:scale-[0.98] transition-all cursor-pointer text-[11px] font-bold`}
      >
        <Calendar className={compact ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
        {!compact && <span className="whitespace-nowrap">ជ្រើសថ្ងៃខែ</span>}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[1px]"
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={label}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[330px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/60">
                <div className="flex items-center gap-2 min-w-0">
                  <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="text-xs font-extrabold truncate">{label}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="បិទ"
                  className="w-7 h-7 rounded-full hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Month / Year Navigation */}
              <div className="flex items-center justify-between gap-1.5 px-3 pt-3 pb-2">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  aria-label="ខែមុន"
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-1.5 flex-1 min-w-0 justify-center">
                  <select
                    value={viewMonth}
                    onChange={(e) => setViewMonth(Number(e.target.value))}
                    aria-label="ជ្រើសខែ"
                    className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {KHMER_MONTHS.map((mName, idx) => (
                      <option key={mName} value={idx}>
                        {mName}
                      </option>
                    ))}
                  </select>
                  <select
                    value={viewYear}
                    onChange={(e) => setViewYear(Number(e.target.value))}
                    aria-label="ជ្រើសឆ្នាំ"
                    className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {toKhmerDigits(y)}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  aria-label="ខែបន្ទាប់"
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Weekday Labels */}
              <div className="grid grid-cols-7 gap-1 px-3 pb-1">
                {KHMER_WEEKDAYS_SHORT.map((wd, idx) => (
                  <div
                    key={wd}
                    className={`text-center text-[11px] font-bold py-1 ${
                      idx === 0 || idx === 6
                        ? 'text-rose-500 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {wd}
                  </div>
                ))}
              </div>

              {/* Day Grid */}
              <div className="grid grid-cols-7 gap-1 px-3 pb-3">
                {calendarCells.map((dayNum, idx) => {
                  if (dayNum === null) {
                    return <div key={`empty-${idx}`} className="h-9" />;
                  }
                  const cellDate = new Date(viewYear, viewMonth, dayNum);
                  const cellIso = toIsoDate(cellDate);
                  const isSelected = cellIso === selectedIso;
                  const isToday = cellIso === todayIso;
                  const isWeekend = cellDate.getDay() === 0 || cellDate.getDay() === 6;

                  return (
                    <button
                      key={cellIso}
                      type="button"
                      onClick={() => applyDate(cellDate)}
                      className={`h-9 rounded-lg text-xs font-bold flex items-center justify-center transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-blue-600 text-white shadow-sm'
                          : isToday
                          ? 'border border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50'
                          : isWeekend
                          ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                          : 'text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {toKhmerDigits(dayNum)}
                    </button>
                  );
                })}
              </div>

              {/* Preview & Quick Today Action */}
              <div className="px-3.5 py-2.5 border-t border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                <div className="text-[11px] leading-relaxed text-center text-slate-600 dark:text-slate-300">
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    {selectedOfficial.lunarLine}
                  </div>
                  <div>{selectedOfficial.solarLine}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyDate(today)}
                    className="flex-1 h-8 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    ជ្រើសថ្ងៃនេះ
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="h-8 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
                  >
                    បិទ
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
