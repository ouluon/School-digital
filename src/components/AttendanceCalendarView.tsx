import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Info,
  Lock,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { KHMER_MONTHS } from '../types/gradebook';
import {
  CambodiaHoliday,
  CustomHolidayEntry,
  MAX_CUSTOM_HOLIDAY_TITLE_LENGTH,
  buildHolidayDateKey,
  fetchCambodiaHolidays,
  getHolidayByDate,
  getHolidaysInMonth,
  getInitialCambodiaHolidays,
  mergeWithCustomHolidays,
} from '../services/cambodiaHolidays';
import {
  formatKhmerOfficialDate,
  isKhmerBuddhistHolyDay,
  toKhmerDigits,
} from '../utils/khmerCalendar';
import { UserAvatar } from './UserProfileMenu';

interface AttendanceCalendarViewProps {
  user: User | null;
  isLoggingIn?: boolean;
  activeYear: number;
  activeMonth: number;
  activeDay: number;
  customEntries: CustomHolidayEntry[];
  isSavingCustom?: boolean;
  deletingCustomId?: string | null;
  customError?: string | null;
  onSignIn: () => void;
  onClearCustomError?: () => void;
  onAddCustomHoliday: (params: {
    startDate: string;
    endDate?: string;
    title: string;
  }) => Promise<boolean>;
  onDeleteCustomHoliday: (id: string) => Promise<void>;
  onSelectDate: (year: number, month: number, day: number) => void;
  onOpenMonthPicker: () => void;
  onOpenAnnualHolidays: () => void;
  onBack: () => void;
  variant?: 'drawer' | 'sidebar';
}

const WEEKDAY_HEADERS = ['អា', 'ច', 'អ', 'ព', 'ព្រ', 'សុ', 'ស'] as const;
const SIDEBAR_WEEKDAY_HEADERS = ['ច', 'អ', 'ព', 'ព្រ', 'សុ', 'ស', 'អា'] as const;

const QUICK_OFF_DAY_PRESETS = [
  'វិស្សមកាលតូច',
  'ប្រជុំគ្រូបង្រៀន',
  'កម្មវិធីសាលារៀន',
  'ប្រឡងឆមាស',
];

interface CalendarCellItem {
  year: number;
  month: number;
  day: number;
  isCurrentMonth: boolean;
  weekdayIndex: number;
  dateObj: Date;
}

export const AttendanceCalendarView: React.FC<AttendanceCalendarViewProps> = ({
  user,
  isLoggingIn = false,
  activeYear,
  activeMonth,
  activeDay,
  customEntries,
  isSavingCustom = false,
  deletingCustomId = null,
  customError = null,
  onSignIn,
  onClearCustomError,
  onAddCustomHoliday,
  onDeleteCustomHoliday,
  onSelectDate,
  onOpenMonthPicker,
  onOpenAnnualHolidays,
  onBack,
  variant = 'drawer',
}) => {
  const isSidebar = variant === 'sidebar';
  const [calYear, setCalYear] = useState(activeYear);
  const [calMonth, setCalMonth] = useState(activeMonth);
  const [officialHolidays, setOfficialHolidays] = useState<CambodiaHoliday[]>(() =>
    getInitialCambodiaHolidays(activeYear)
  );
  const [showAddForm, setShowAddForm] = useState(false);
  const [startDate, setStartDate] = useState(() =>
    buildHolidayDateKey(activeYear, activeMonth, activeDay)
  );
  const [endDate, setEndDate] = useState(() =>
    buildHolidayDateKey(activeYear, activeMonth, activeDay)
  );
  const [title, setTitle] = useState('');

  useEffect(() => {
    setCalYear(activeYear);
    setCalMonth(activeMonth);
  }, [activeYear, activeMonth]);

  useEffect(() => {
    const nextDate = buildHolidayDateKey(activeYear, activeMonth, activeDay);
    setStartDate(nextDate);
    setEndDate(nextDate);
  }, [activeYear, activeMonth, activeDay]);

  useEffect(() => {
    let mounted = true;
    setOfficialHolidays(getInitialCambodiaHolidays(calYear));
    fetchCambodiaHolidays(calYear).then((list) => {
      if (mounted) setOfficialHolidays(list);
    });
    return () => {
      mounted = false;
    };
  }, [calYear]);

  useEffect(() => {
    if (!showAddForm) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSavingCustom) {
        setShowAddForm(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showAddForm, isSavingCustom]);

  const holidaysForCalYear = useMemo(
    () =>
      mergeWithCustomHolidays(
        officialHolidays,
        user?.uid ? customEntries : [],
        calYear
      ),
    [officialHolidays, customEntries, calYear, user?.uid]
  );

  const holidaysForSelectedYear = useMemo(() => {
    const base =
      activeYear === calYear
        ? officialHolidays
        : getInitialCambodiaHolidays(activeYear);
    return mergeWithCustomHolidays(
      base,
      user?.uid ? customEntries : [],
      activeYear
    );
  }, [activeYear, calYear, officialHolidays, customEntries, user?.uid]);

  const calMonthLabel =
    KHMER_MONTHS.find((m) => m.value === calMonth)?.label || '';
  const selectedMonthLabel =
    KHMER_MONTHS.find((m) => m.value === activeMonth)?.label || '';

  const today = new Date();
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth() + 1;
  const todayDay = today.getDate();

  const calendarGrid = useMemo<CalendarCellItem[]>(() => {
    const firstWeekday = new Date(calYear, calMonth - 1, 1).getDay(); // 0=Sun..6=Sat
    const leadingCount = isSidebar ? (firstWeekday + 6) % 7 : firstWeekday;
    const daysInMonth = new Date(calYear, calMonth, 0).getDate();
    const prevMonth = calMonth === 1 ? 12 : calMonth - 1;
    const prevYear = calMonth === 1 ? calYear - 1 : calYear;
    const daysInPrevMonth = new Date(prevYear, prevMonth, 0).getDate();
    const nextMonth = calMonth === 12 ? 1 : calMonth + 1;
    const nextYear = calMonth === 12 ? calYear + 1 : calYear;

    const cells: CalendarCellItem[] = [];

    for (let i = leadingCount - 1; i >= 0; i--) {
      const dayNum = daysInPrevMonth - i;
      const dt = new Date(prevYear, prevMonth - 1, dayNum);
      cells.push({
        year: prevYear,
        month: prevMonth,
        day: dayNum,
        isCurrentMonth: false,
        weekdayIndex: dt.getDay(),
        dateObj: dt,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(calYear, calMonth - 1, d);
      cells.push({
        year: calYear,
        month: calMonth,
        day: d,
        isCurrentMonth: true,
        weekdayIndex: dt.getDay(),
        dateObj: dt,
      });
    }

    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const trailingCount = 7 - remainder;
      for (let d = 1; d <= trailingCount; d++) {
        const dt = new Date(nextYear, nextMonth - 1, d);
        cells.push({
          year: nextYear,
          month: nextMonth,
          day: d,
          isCurrentMonth: false,
          weekdayIndex: dt.getDay(),
          dateObj: dt,
        });
      }
    }

    return cells;
  }, [calYear, calMonth, isSidebar]);

  const monthHolidays = useMemo(
    () => getHolidaysInMonth(holidaysForCalYear, calYear, calMonth),
    [holidaysForCalYear, calYear, calMonth]
  );

  const selectedDateObj = useMemo(
    () => new Date(activeYear, activeMonth - 1, activeDay),
    [activeYear, activeMonth, activeDay]
  );
  const selectedLunarInfo = useMemo(
    () => formatKhmerOfficialDate(selectedDateObj),
    [selectedDateObj]
  );
  const selectedIsHolyDay = useMemo(
    () => isKhmerBuddhistHolyDay(selectedDateObj),
    [selectedDateObj]
  );
  const selectedHoliday = useMemo(
    () => getHolidayByDate(holidaysForSelectedYear, activeYear, activeMonth, activeDay),
    [holidaysForSelectedYear, activeYear, activeMonth, activeDay]
  );
  const selectedIsToday =
    activeYear === todayYear &&
    activeMonth === todayMonth &&
    activeDay === todayDay;
  const selectedIsSunday = selectedDateObj.getDay() === 0;

  const handleStepMonth = (delta: -1 | 1) => {
    if (delta === -1) {
      if (calMonth === 1) {
        setCalMonth(12);
        setCalYear((y) => y - 1);
      } else {
        setCalMonth((m) => m - 1);
      }
    } else {
      if (calMonth === 12) {
        setCalMonth(1);
        setCalYear((y) => y + 1);
      } else {
        setCalMonth((m) => m + 1);
      }
    }
  };

  const handleJumpToToday = () => {
    const freshNow = new Date();
    const yr = freshNow.getFullYear();
    const mo = freshNow.getMonth() + 1;
    const dy = freshNow.getDate();
    setCalYear(yr);
    setCalMonth(mo);
    onSelectDate(yr, mo, dy);
  };

  const showTodayButton =
    !selectedIsToday || calYear !== todayYear || calMonth !== todayMonth;

  const handleSubmitCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isSavingCustom || !title.trim() || !startDate) return;
    const saved = await onAddCustomHoliday({
      startDate,
      endDate: endDate || startDate,
      title: title.trim(),
    });
    if (saved) {
      setTitle('');
      setShowAddForm(false);
    }
  };

  const weekdayHeaders = isSidebar ? SIDEBAR_WEEKDAY_HEADERS : WEEKDAY_HEADERS;

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Top Back Bar (Mobile Drawer only) */}
      {!isSidebar && (
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="ត្រឡប់ទៅវត្តមានប្រចាំខែ"
              className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
              ប្រតិទិន
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {showTodayButton && (
              <button
                type="button"
                onClick={handleJumpToToday}
                aria-label="ត្រឡប់មកថ្ងៃនេះ"
                title="ត្រឡប់មកថ្ងៃបច្ចុប្បន្ន"
                className="min-h-[36px] px-3 rounded-xl bg-[#0c2352] hover:bg-[#12316e] dark:bg-[#163b82] dark:hover:bg-[#1e4aa1] text-white text-xs font-bold shadow-xs flex items-center justify-center whitespace-nowrap transition-colors active:scale-95 cursor-pointer shrink-0"
              >
                ថ្ងៃនេះ
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAnnualHolidays}
              className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-600 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <CalendarDays className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              <span>បញ្ជីប្រចាំឆ្នាំ</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Calendar Card */}
      <div
        className={`surface-card rounded-2xl ${
          isSidebar ? 'p-4 space-y-3' : 'p-4 sm:p-5 space-y-4'
        }`}
      >
        {/* Month / Year & Steppers */}
        {isSidebar ? (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onOpenMonthPicker}
              title="ជ្រើសរើសខែ និងឆ្នាំ"
              className="text-left text-base font-bold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-400 transition-colors cursor-pointer truncate"
            >
              {calMonthLabel} {toKhmerDigits(calYear)}
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleJumpToToday}
                title="ត្រឡប់មកថ្ងៃបច្ចុប្បន្ន"
                className="px-1.5 py-0.5 rounded-md text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors cursor-pointer whitespace-nowrap"
              >
                ថ្ងៃនេះ
              </button>
              <button
                type="button"
                onClick={() => handleStepMonth(-1)}
                aria-label="ខែមុន"
                className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleStepMonth(1)}
                aria-label="ខែបន្ទាប់"
                className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onOpenAnnualHolidays}
                aria-label="បញ្ជីថ្ងៃឈប់សម្រាកប្រចាំឆ្នាំ"
                title="បញ្ជីថ្ងៃឈប់សម្រាកប្រចាំឆ្នាំ"
                className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-300 dark:hover:border-blue-600 text-rose-600 dark:text-rose-400 flex items-center justify-center transition-colors cursor-pointer"
              >
                <CalendarDays className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onOpenMonthPicker}
              title="ជ្រើសរើសខែ និងឆ្នាំ"
              className="text-left group cursor-pointer"
            >
              <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#0c2352] dark:group-hover:text-blue-400 transition-colors leading-tight">
                {calMonthLabel}
              </div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                ឆ្នាំ {toKhmerDigits(calYear)}
              </div>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleStepMonth(-1)}
                aria-label="ខែមុន"
                className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4.5 h-4.5" />
              </button>
              <button
                type="button"
                onClick={() => handleStepMonth(1)}
                aria-label="ខែបន្ទាប់"
                className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>
        )}

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-1 pb-2 border-b border-slate-100 dark:border-slate-800">
          {weekdayHeaders.map((wd, idx) => {
            const isSunHeader = isSidebar ? idx === 6 : idx === 0;
            return (
              <div
                key={`${wd}-${idx}`}
                className={`text-center text-xs font-semibold ${
                  isSunHeader
                    ? 'text-rose-500 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {wd}
              </div>
            );
          })}
        </div>

        {/* 7-Column Calendar Grid */}
        <div className={`grid grid-cols-7 gap-x-1 ${isSidebar ? 'gap-y-0.5' : 'gap-y-1'}`}>
          {calendarGrid.map((cell) => {
            const isToday =
              cell.year === todayYear &&
              cell.month === todayMonth &&
              cell.day === todayDay;
            const isSelected =
              cell.year === activeYear &&
              cell.month === activeMonth &&
              cell.day === activeDay;
            const isSunday = cell.weekdayIndex === 0;
            const holiday = cell.isCurrentMonth
              ? getHolidayByDate(
                  holidaysForCalYear,
                  cell.year,
                  cell.month,
                  cell.day
                )
              : undefined;
            const isCustomOnly = Boolean(
              holiday?.isCustom && !holiday.hasOfficialHoliday
            );
            const isHolyDay = isKhmerBuddhistHolyDay(cell.dateObj);

            let circleClass =
              'text-slate-800 dark:text-slate-200 font-medium hover:bg-slate-100 dark:hover:bg-slate-800';
            if (!cell.isCurrentMonth) {
              circleClass =
                'text-slate-300 dark:text-slate-600 font-medium hover:bg-slate-100/70 dark:hover:bg-slate-800/50';
            } else if (isSelected) {
              circleClass =
                'bg-[#0c2352] dark:bg-[#163b82] text-white font-bold shadow-sm';
            } else if (holiday) {
              circleClass = isCustomOnly
                ? `bg-orange-100 dark:bg-orange-950/55 text-orange-700 dark:text-orange-300 font-semibold ${
                    isToday ? 'ring-2 ring-[#0c2352] dark:ring-blue-400' : ''
                  }`
                : `bg-rose-100/90 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-semibold ${
                    isToday ? 'ring-2 ring-[#0c2352] dark:ring-blue-400' : ''
                  }`;
            } else if (isToday) {
              circleClass =
                'ring-2 ring-[#0c2352] dark:ring-blue-400 text-[#0c2352] dark:text-blue-300 font-bold';
            } else if (isSunday) {
              circleClass =
                'text-rose-500 dark:text-rose-400 font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40';
            }

            return (
              <button
                key={`${cell.year}-${cell.month}-${cell.day}`}
                type="button"
                onClick={() => {
                  onSelectDate(cell.year, cell.month, cell.day);
                  if (!cell.isCurrentMonth) {
                    setCalYear(cell.year);
                    setCalMonth(cell.month);
                  }
                }}
                title={holiday?.khmerName || (isHolyDay ? 'ថ្ងៃសីល' : undefined)}
                className={`flex flex-col items-center justify-center cursor-pointer focus:outline-none ${
                  isSidebar ? 'py-0.5' : 'py-1'
                }`}
              >
                <span
                  className={`${
                    isSidebar
                      ? 'w-8 h-8 rounded-xl text-[13px]'
                      : 'w-9 h-9 sm:w-10 sm:h-10 rounded-full text-sm sm:text-[15px]'
                  } flex items-center justify-center transition-all active:scale-95 ${circleClass}`}
                >
                  {toKhmerDigits(cell.day)}
                </span>
                <span className="h-1.5 flex items-center justify-center mt-0.5">
                  {isHolyDay && (
                    <span
                      aria-label="ថ្ងៃសីល"
                      className={`w-1.5 h-1.5 rounded-full bg-amber-500 dark:bg-amber-400 ${
                        cell.isCurrentMonth ? '' : 'opacity-40'
                      }`}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Legend */}
        <div
          className={`flex flex-wrap items-center pt-1.5 text-slate-600 dark:text-slate-300 ${
            isSidebar ? 'gap-x-3 gap-y-1.5 text-[11px]' : 'gap-x-4 gap-y-2 pt-2 text-[11px] sm:text-xs'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-100 dark:bg-rose-900 border border-rose-200 dark:border-rose-700 shrink-0" />
            <span>ថ្ងៃឈប់សម្រាក</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-orange-100 dark:bg-orange-950 border border-orange-400 dark:border-orange-600 shrink-0" />
            <span>ថ្ងៃឈប់បន្ថែម</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full border-2 border-[#0c2352] dark:border-blue-400 shrink-0" />
            <span>ថ្ងៃនេះ</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0c2352] dark:bg-[#163b82] shrink-0" />
            <span>ថ្ងៃដែលបានជ្រើស</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 dark:bg-amber-400 shrink-0" />
            <span>ថ្ងៃសីល</span>
          </span>
        </div>

        {/* Selected Date Detail Card */}
        <div
          className={`rounded-2xl bg-slate-100/85 dark:bg-slate-800/75 border border-slate-200/70 dark:border-slate-700/80 ${
            isSidebar ? 'p-3 space-y-2.5' : 'p-3.5 sm:p-4 space-y-3'
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`${
                isSidebar ? 'w-10 h-10 text-lg' : 'w-12 h-12 text-xl'
              } rounded-xl bg-[#0c2352] dark:bg-[#163b82] text-white flex items-center justify-center font-bold shrink-0 shadow-xs`}
            >
              {toKhmerDigits(activeDay)}
            </div>
            <div className="min-w-0 flex-1">
              <div
                className={`${
                  isSidebar ? 'text-xs' : 'text-sm sm:text-base'
                } font-bold text-slate-900 dark:text-slate-100 leading-snug`}
              >
                {selectedIsToday ? 'ថ្ងៃនេះ : ' : ''}ថ្ងៃទី
                {toKhmerDigits(activeDay)} ខែ{selectedMonthLabel} ឆ្នាំ
                {toKhmerDigits(activeYear)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {selectedLunarInfo.lunarFullBeLine}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            {selectedHoliday ? (
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`font-semibold ${
                    selectedHoliday.isCustom && !selectedHoliday.hasOfficialHoliday
                      ? 'text-orange-700 dark:text-orange-300'
                      : 'text-rose-700 dark:text-rose-300'
                  }`}
                >
                  ថ្ងៃឈប់សម្រាក៖ {selectedHoliday.khmerName}
                </span>
                {user &&
                  selectedHoliday.customIds &&
                  selectedHoliday.customIds.length > 0 && (
                    <button
                      type="button"
                      disabled={Boolean(
                        deletingCustomId &&
                          selectedHoliday.customIds.includes(deletingCustomId)
                      )}
                      onClick={() => {
                        void Promise.all(
                          (selectedHoliday.customIds || []).map((cid) =>
                            onDeleteCustomHoliday(cid)
                          )
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 hover:bg-rose-200 dark:hover:bg-rose-900/60 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>លុប</span>
                    </button>
                  )}
              </div>
            ) : selectedIsSunday ? (
              <span className="font-semibold text-rose-600 dark:text-rose-400">
                ថ្ងៃអាទិត្យ (ថ្ងៃឈប់សម្រាកប្រចាំសប្តាហ៍)
              </span>
            ) : (
              <span className="text-slate-600 dark:text-slate-300">
                ថ្ងៃនេះមិនមែនជាថ្ងៃឈប់សម្រាកទេ
              </span>
            )}

            {selectedIsHolyDay && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                <span>ថ្ងៃសីល</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onClearCustomError?.();
              const nextDate = buildHolidayDateKey(activeYear, activeMonth, activeDay);
              setStartDate(nextDate);
              setEndDate(nextDate);
              setShowAddForm(true);
            }}
            className="w-full min-h-[44px] rounded-xl bg-[#0c2352] hover:bg-[#12316e] dark:bg-[#163b82] dark:hover:bg-[#1e4aa1] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors active:scale-[0.99] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>បន្ថែមថ្ងៃឈប់សម្រាក</span>
          </button>

          {!showAddForm && customError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/60 px-3 py-2 text-xs font-medium text-rose-900 dark:text-rose-200 flex items-start justify-between gap-2"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
                <span>{customError}</span>
              </div>
              {onClearCustomError && (
                <button
                  type="button"
                  onClick={onClearCustomError}
                  className="text-xs underline shrink-0 cursor-pointer"
                >
                  បិទ
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Add Custom Holiday Popup Modal */}
      {showAddForm &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-custom-holiday-modal-title"
            onClick={() => {
              if (!isSavingCustom) setShowAddForm(false);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden"
            >
              <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />

              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-orange-50 dark:bg-orange-950/60 border border-orange-200/80 dark:border-orange-800/70 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
                    <CalendarDays className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="add-custom-holiday-modal-title"
                      className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate"
                    >
                      បន្ថែមថ្ងៃឈប់សម្រាក
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      កំណត់ថ្ងៃឈប់ផ្ទាល់ខ្លួនក្នុងប្រតិទិនវត្តមាន
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isSavingCustom}
                  onClick={() => setShowAddForm(false)}
                  aria-label="បិទផ្ទាំងបន្ថែមថ្ងៃឈប់សម្រាក"
                  className="min-w-[36px] min-h-[36px] -mr-1 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="overflow-y-auto p-4 sm:p-5 space-y-3.5 flex-1">
                {customError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/60 px-3 py-2 text-xs font-medium text-rose-900 dark:text-rose-200 flex items-start justify-between gap-2"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
                      <span>{customError}</span>
                    </div>
                    {onClearCustomError && (
                      <button
                        type="button"
                        onClick={onClearCustomError}
                        className="text-xs underline shrink-0 cursor-pointer"
                      >
                        បិទ
                      </button>
                    )}
                  </div>
                )}

                {!user && (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/40 p-3.5 flex items-start gap-2.5">
                      <Lock className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                      <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        សូមចូល ឬបង្កើតគណនីជាមុនសិន ដើម្បីកត់ត្រាថ្ងៃឈប់សម្រាកផ្ទាល់ខ្លួនរបស់អ្នក។
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowAddForm(false)}
                        className="btn-secondary flex-1 min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold cursor-pointer"
                      >
                        បិទ
                      </button>
                      <button
                        type="button"
                        onClick={onSignIn}
                        disabled={isLoggingIn}
                        className="btn-primary flex-1 min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer"
                      >
                        {isLoggingIn ? 'កំពុងភ្ជាប់...' : 'ចូល / បង្កើតគណនី'}
                      </button>
                    </div>
                  </div>
                )}

                {user && !user.emailVerified && (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/50 p-3.5 text-xs sm:text-sm text-amber-950 dark:text-amber-200 space-y-1">
                      <div className="font-bold">
                        សូមបញ្ជាក់អ៊ីមែល ({user.email}) ជាមុនសិន
                      </div>
                      <p className="leading-relaxed">
                        ដើម្បីរក្សាទុកថ្ងៃឈប់សម្រាកផ្ទាល់ខ្លួនលើ Cloud សូមបើកតំណបញ្ជាក់ក្នុងអ៊ីមែលរបស់អ្នក។
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAddForm(false)}
                      className="btn-secondary w-full min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold cursor-pointer"
                    >
                      បិទ
                    </button>
                  </div>
                )}

                {user && user.emailVerified && (
                  <form onSubmit={handleSubmitCustom} className="space-y-3.5">
                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
                      <UserAvatar user={user} sizeClass="w-5 h-5" textClass="text-[10px]" />
                      <span className="truncate">
                        គណនី៖{' '}
                        <strong className="text-slate-900 dark:text-slate-100">
                          {user.email || user.displayName}
                        </strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          ចាប់ពីថ្ងៃទី
                        </span>
                        <input
                          type="date"
                          value={startDate}
                          onChange={(e) => {
                            setStartDate(e.target.value);
                            if (!endDate || e.target.value > endDate) {
                              setEndDate(e.target.value);
                            }
                          }}
                          required
                          disabled={isSavingCustom}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0c2352]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          ដល់ថ្ងៃទី (បើឈប់ច្រើនថ្ងៃ)
                        </span>
                        <input
                          type="date"
                          value={endDate}
                          min={startDate}
                          onChange={(e) => setEndDate(e.target.value)}
                          disabled={isSavingCustom}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0c2352]"
                        />
                      </label>
                    </div>

                    <div className="space-y-2">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          មូលហេតុ ឬឈ្មោះថ្ងៃឈប់សម្រាក
                        </span>
                        <input
                          type="text"
                          value={title}
                          maxLength={MAX_CUSTOM_HOLIDAY_TITLE_LENGTH}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="ឧ. វិស្សមកាលតូច, ប្រជុំគណៈគ្រប់គ្រង..."
                          required
                          disabled={isSavingCustom}
                          autoFocus
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0c2352]"
                        />
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_OFF_DAY_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            disabled={isSavingCustom}
                            onClick={() => setTitle(preset)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#0c2352]/40 transition-colors cursor-pointer"
                          >
                            + {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isSavingCustom}
                        onClick={() => setShowAddForm(false)}
                        className="btn-secondary flex-1 min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold cursor-pointer"
                      >
                        បោះបង់
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingCustom}
                        className="flex-1 min-h-[42px] rounded-xl bg-[#0c2352] hover:bg-[#12316e] dark:bg-[#163b82] dark:hover:bg-[#1e4aa1] text-white text-xs sm:text-sm font-bold disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        {isSavingCustom ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកថ្ងៃឈប់'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Holidays List for Displayed Month (Single Consolidated Card) */}
      <div className="surface-card rounded-2xl overflow-hidden">
        <div
          className={`border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 ${
            isSidebar ? 'px-3.5 py-2.5' : 'px-4 py-3'
          }`}
        >
          <h3
            className={`${
              isSidebar ? 'text-xs' : 'text-sm sm:text-base'
            } font-bold text-slate-900 dark:text-slate-100`}
          >
            ថ្ងៃឈប់សម្រាកក្នុងខែ{calMonthLabel}
          </h3>
          {monthHolidays.length > 0 && (
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 font-mono-num shrink-0">
              {toKhmerDigits(monthHolidays.length)} ថ្ងៃ
            </span>
          )}
        </div>

        {monthHolidays.length === 0 ? (
          <div className="px-4 py-4 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            មិនមានថ្ងៃឈប់សម្រាកក្នុងខែ{calMonthLabel} {toKhmerDigits(calYear)} ទេ។
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {monthHolidays.map((h) => {
              const dt = new Date(calYear, h.month - 1, h.day);
              const shortWd = WEEKDAY_HEADERS[dt.getDay()] || '';
              const lunarInfo = formatKhmerOfficialDate(dt);
              const isCustomOnly = h.isCustom && !h.hasOfficialHoliday;
              const isDeletingAny = Boolean(
                deletingCustomId && h.customIds?.includes(deletingCustomId)
              );

              return (
                <div
                  key={h.date}
                  className={`flex items-center justify-between gap-2 hover:bg-slate-50/75 dark:hover:bg-slate-800/45 transition-colors ${
                    isSidebar ? 'px-3 py-2' : 'px-3.5 py-2.5 gap-3'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectDate(calYear, h.month, h.day)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div
                      className={`${
                        isSidebar ? 'w-9 h-9' : 'w-10 h-10'
                      } rounded-xl border flex flex-col items-center justify-center shrink-0 ${
                        isCustomOnly
                          ? 'bg-orange-50 dark:bg-orange-950/50 border-orange-200/80 dark:border-orange-800/70 text-orange-700 dark:text-orange-300'
                          : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200/80 dark:border-rose-800/70 text-rose-600 dark:text-rose-300'
                      }`}
                    >
                      <span className="text-xs sm:text-sm font-bold leading-none">
                        {toKhmerDigits(h.day)}
                      </span>
                      <span className="text-[10px] font-medium mt-0.5 leading-none">
                        {shortWd}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`${
                          isSidebar ? 'text-xs' : 'text-xs sm:text-sm'
                        } font-bold text-slate-900 dark:text-slate-100 leading-snug`}
                      >
                        {h.khmerName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                        {lunarInfo.lunarFullBeLine}
                      </div>
                    </div>
                  </button>

                  {user && h.customIds && h.customIds.length > 0 ? (
                    <button
                      type="button"
                      disabled={isDeletingAny}
                      onClick={() => {
                        void Promise.all(
                          (h.customIds || []).map((cid) =>
                            onDeleteCustomHoliday(cid)
                          )
                        );
                      }}
                      aria-label={`លុប ${h.khmerName}`}
                      title="លុបថ្ងៃឈប់ដែលបានបន្ថែម"
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors shrink-0 disabled:opacity-40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <Info
                      className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mr-0.5"
                      aria-hidden="true"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
