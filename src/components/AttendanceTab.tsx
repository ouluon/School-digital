import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Calendar,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Download,
  FileText,
  Loader2,
  Pencil,
  Search,
  Smartphone,
  Table2,
  X,
} from 'lucide-react';
import { AnnualHolidaysModal } from './AnnualHolidaysModal';
import { AttendanceCalendarView } from './AttendanceCalendarView';
import { HorizontalScrollStrip } from './HorizontalScrollStrip';
import { StudentAvatar } from './StudentAvatar';
import { StudentPhotosMap } from '../services/studentPhotos';
import {
  CambodiaHoliday,
  CustomHolidayEntry,
  addUserCustomHolidays,
  fetchCambodiaHolidays,
  getHolidayByDate,
  getHolidaysInMonth,
  getInitialCambodiaHolidays,
  loadCachedCustomHolidays,
  mergeWithCustomHolidays,
  removeUserCustomHoliday,
  subscribeUserCustomHolidays,
} from '../services/cambodiaHolidays';
import {
  AttendanceMap,
  AttendanceMark,
  AttendanceReasonMap,
  ClassSettings,
  KHMER_MONTHS,
  RemarksMap,
  Student,
  getAttendanceMonthYear,
} from '../types/gradebook';
import {
  computeDailyAttendanceSummary,
  computeMonthlyAttendanceReportStats,
  computeStudentAttendanceSummary,
  getMonthCalendarDays,
  hasManualAttendanceMonthOverride,
} from '../utils/calculations';
import {
  formatKhmerOfficialDate,
  getShortSchoolLocationName,
  isKhmerBuddhistHolyDay,
  toKhmerDigits,
} from '../utils/khmerCalendar';

const LEAVE_REASON_PRESETS = [
  'ធុរៈគ្រួសារ',
  'ឈឺ / ទៅពេទ្យ',
  'ពិធីបុណ្យ / ការងារផ្ទះ',
  'អាណាព្យាបាលសុំច្បាប់',
];

const KHMER_FULL_WEEKDAYS = [
  'អាទិត្យ',
  'ចន្ទ',
  'អង្គារ',
  'ពុធ',
  'ព្រហស្បតិ៍',
  'សុក្រ',
  'សៅរ៍',
] as const;

interface AttendanceTabProps {
  user: User | null;
  isLoggingIn?: boolean;
  settings: ClassSettings;
  students: Student[];
  studentPhotos?: StudentPhotosMap;
  attendance: AttendanceMap;
  attendanceReasons: AttendanceReasonMap;
  remarks: RemarksMap;
  onSignIn: () => void;
  onChangeMark: (studentId: string, day: number, mark: AttendanceMark) => void;
  onChangeLeaveReason: (studentId: string, day: number, reason: string) => void;
  onClearDayAllPresent: (day: number) => void;
  onChangeMonthYear: (month: number, year: number, isAutoRollover?: boolean) => void;
  onDownloadReport?: () => void;
  isDownloadingReport?: boolean;
  autoSaveState?: 'idle' | 'saving' | 'saved_local' | 'saved_cloud' | 'synced_sheet';
}

export const AttendanceTab: React.FC<AttendanceTabProps> = ({
  user,
  isLoggingIn = false,
  settings,
  students,
  studentPhotos = {},
  attendance,
  attendanceReasons,
  remarks,
  onSignIn,
  onChangeMark,
  onChangeLeaveReason,
  onClearDayAllPresent,
  onChangeMonthYear,
  onDownloadReport,
  isDownloadingReport = false,
  autoSaveState = 'idle',
}) => {
  const { month: activeMonth, year: activeYear } = getAttendanceMonthYear(settings);

  const calendarDays = useMemo(
    () => getMonthCalendarDays(activeYear, activeMonth),
    [activeYear, activeMonth]
  );

  const [nowDateObj, setNowDateObj] = useState<Date>(() => new Date());
  useEffect(() => {
    const syncClock = () => {
      const fresh = new Date();
      setNowDateObj((prev) =>
        prev.getFullYear() === fresh.getFullYear() &&
        prev.getMonth() === fresh.getMonth() &&
        prev.getDate() === fresh.getDate()
          ? prev
          : fresh
      );
    };
    const timer = window.setInterval(syncClock, 30_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncClock();
    };
    window.addEventListener('focus', syncClock);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncClock);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const todayDate = nowDateObj.getDate();
  const todayMonth = nowDateObj.getMonth() + 1;
  const todayYear = nowDateObj.getFullYear();
  const isCurrentMonthYear =
    todayMonth === activeMonth && todayYear === activeYear;

  const initialDay = isCurrentMonthYear ? todayDate : 1;

  const [selectedDay, setSelectedDay] = useState<number>(initialDay);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'mobile' | 'sheet'>('mobile');
  const [showCalendarView, setShowCalendarView] = useState(false);
  const [isCalendarMounted, setIsCalendarMounted] = useState(false);
  const [isCalendarVisible, setIsCalendarVisible] = useState(false);
  const calendarCloseTimerRef = useRef<number | null>(null);
  const [officialHolidays, setOfficialHolidays] = useState<CambodiaHoliday[]>(() =>
    getInitialCambodiaHolidays(activeYear)
  );
  const [customEntries, setCustomEntries] = useState<CustomHolidayEntry[]>(() =>
    loadCachedCustomHolidays(user?.uid)
  );
  const [isLoadingHolidays, setIsLoadingHolidays] = useState(false);
  const [isSavingCustomHoliday, setIsSavingCustomHoliday] = useState(false);
  const [deletingCustomId, setDeletingCustomId] = useState<string | null>(null);
  const [customHolidayError, setCustomHolidayError] = useState<string | null>(null);
  const [showAnnualHolidays, setShowAnnualHolidays] = useState(false);
  const [showMonthModal, setShowMonthModal] = useState(false);
  const [draftMonthSelection, setDraftMonthSelection] = useState<{
    month: number;
    year: number;
  }>({ month: activeMonth, year: activeYear });
  const [draftYear, setDraftYear] = useState<number>(activeYear);
  const [editingLeaveStudentId, setEditingLeaveStudentId] = useState<string | null>(null);
  const dayScrollerRef = useRef<HTMLDivElement>(null);

  const openCalendarDrawer = useCallback(() => {
    if (calendarCloseTimerRef.current !== null) {
      window.clearTimeout(calendarCloseTimerRef.current);
      calendarCloseTimerRef.current = null;
    }
    setShowCalendarView(true);
    setIsCalendarMounted(true);
    setIsCalendarVisible(false);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setIsCalendarVisible(true);
      });
    });
  }, []);

  const closeCalendarDrawer = useCallback(() => {
    shouldAlignDayLeftRef.current = true;
    setIsCalendarVisible(false);
    setShowCalendarView(false);
    if (calendarCloseTimerRef.current !== null) {
      window.clearTimeout(calendarCloseTimerRef.current);
    }
    calendarCloseTimerRef.current = window.setTimeout(() => {
      setIsCalendarMounted(false);
      calendarCloseTimerRef.current = null;
    }, 300);
  }, []);

  useEffect(() => {
    return () => {
      if (calendarCloseTimerRef.current !== null) {
        window.clearTimeout(calendarCloseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isCalendarMounted) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showMonthModal && !showAnnualHolidays) {
        closeCalendarDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isCalendarMounted, showMonthModal, showAnnualHolidays, closeCalendarDrawer]);

  const openMonthPickerModal = () => {
    setDraftMonthSelection({ month: activeMonth, year: activeYear });
    setDraftYear(activeYear);
    setShowMonthModal(true);
  };

  const handleConfirmMonthModal = () => {
    onChangeMonthYear(draftMonthSelection.month, draftMonthSelection.year);
    setShowMonthModal(false);
  };

  const handleJumpToToday = useCallback(() => {
    const freshNow = new Date();
    const targetDay = freshNow.getDate();
    const targetMonth = freshNow.getMonth() + 1;
    const targetYear = freshNow.getFullYear();
    setNowDateObj(freshNow);
    shouldAlignDayLeftRef.current = true;
    if (targetMonth !== activeMonth || targetYear !== activeYear) {
      pendingSelectDayRef.current = targetDay;
      onChangeMonthYear(targetMonth, targetYear);
    } else {
      setSelectedDay(targetDay);
    }
  }, [activeMonth, activeYear, onChangeMonthYear]);

  const stripDays = useMemo(() => {
    const firstWeekday = calendarDays[0]?.weekdayIndex ?? 0; // 0=Sun..6=Sat
    const leadingFromMonday = (firstWeekday + 6) % 7;
    const prevMonth = activeMonth === 1 ? 12 : activeMonth - 1;
    const prevYear = activeMonth === 1 ? activeYear - 1 : activeYear;
    const prevMonthCal =
      leadingFromMonday > 0 ? getMonthCalendarDays(prevYear, prevMonth) : [];
    const leadingPrevDays =
      leadingFromMonday > 0
        ? prevMonthCal.slice(-leadingFromMonday).map((d) => ({
            ...d,
            isPrevMonth: true as const,
            isNextMonth: false as const,
            month: prevMonth,
            year: prevYear,
          }))
        : [];
    const currentMonthDays = calendarDays.map((d) => ({
      ...d,
      isPrevMonth: false as const,
      isNextMonth: false as const,
      month: activeMonth,
      year: activeYear,
    }));
    const nextMonth = activeMonth === 12 ? 1 : activeMonth + 1;
    const nextYear = activeMonth === 12 ? activeYear + 1 : activeYear;
    const lastWeekday = calendarDays[calendarDays.length - 1]?.weekdayIndex ?? 0;
    const remainingWeekDays = (7 - lastWeekday) % 7;
    const trailingCount = Math.max(remainingWeekDays, 7);
    const nextMonthCal = getMonthCalendarDays(nextYear, nextMonth);
    const trailingNextDays = nextMonthCal.slice(0, trailingCount).map((d) => ({
      ...d,
      isPrevMonth: false as const,
      isNextMonth: true as const,
      month: nextMonth,
      year: nextYear,
    }));
    return [...leadingPrevDays, ...currentMonthDays, ...trailingNextDays];
  }, [calendarDays, activeMonth, activeYear]);

  const shouldAlignDayLeftRef = useRef(true);
  const pendingSelectDayRef = useRef<number | null>(null);
  const prevRealYmRef = useRef<number>(todayYear * 12 + todayMonth);

  useEffect(() => {
    const realYm = todayYear * 12 + todayMonth;
    const activeYm = activeYear * 12 + activeMonth;
    const realMonthChanged = prevRealYmRef.current !== realYm;
    prevRealYmRef.current = realYm;

    if (
      activeYm < realYm &&
      (realMonthChanged || !hasManualAttendanceMonthOverride(user?.uid, nowDateObj))
    ) {
      pendingSelectDayRef.current = todayDate;
      onChangeMonthYear(todayMonth, todayYear, true);
    }
  }, [
    todayYear,
    todayMonth,
    todayDate,
    activeYear,
    activeMonth,
    user?.uid,
    nowDateObj,
    onChangeMonthYear,
  ]);

  useEffect(() => {
    shouldAlignDayLeftRef.current = true;
    const targetDay =
      pendingSelectDayRef.current ?? (isCurrentMonthYear ? todayDate : 1);
    pendingSelectDayRef.current = null;
    setSelectedDay(targetDay);
  }, [activeMonth, activeYear, isCurrentMonthYear, todayDate]);

  useEffect(() => {
    const uid = user?.uid;
    setCustomHolidayError(null);
    if (!uid) {
      setCustomEntries([]);
      return;
    }
    setCustomEntries(loadCachedCustomHolidays(uid));
    const unsub = subscribeUserCustomHolidays(
      uid,
      (entries) => {
        setCustomEntries(entries);
        setCustomHolidayError(null);
      },
      () => {
        setCustomHolidayError(
          'មិនអាចទាញថ្ងៃឈប់សម្រាកផ្ទាល់ខ្លួនពីគណនីបានទេ។ សូមពិនិត្យអ៊ីនធឺណិត ឬការភ្ជាប់គណនី Google។'
        );
      }
    );
    return () => unsub();
  }, [user?.uid]);

  useEffect(() => {
    let active = true;
    setOfficialHolidays(getInitialCambodiaHolidays(activeYear));
    setIsLoadingHolidays(true);
    fetchCambodiaHolidays(activeYear)
      .then((list) => {
        if (active) setOfficialHolidays(list);
      })
      .finally(() => {
        if (active) setIsLoadingHolidays(false);
      });
    return () => {
      active = false;
    };
  }, [activeYear]);

  const holidays = useMemo(
    () =>
      mergeWithCustomHolidays(
        officialHolidays,
        user?.uid ? customEntries : [],
        activeYear
      ),
    [officialHolidays, customEntries, activeYear, user?.uid]
  );

  const prevMonthHolidays = useMemo(() => {
    if (activeMonth !== 1) return holidays;
    return mergeWithCustomHolidays(
      getInitialCambodiaHolidays(activeYear - 1),
      user?.uid ? customEntries : [],
      activeYear - 1
    );
  }, [activeMonth, activeYear, holidays, customEntries, user?.uid]);

  const nextMonthHolidays = useMemo(() => {
    if (activeMonth !== 12) return holidays;
    return mergeWithCustomHolidays(
      getInitialCambodiaHolidays(activeYear + 1),
      user?.uid ? customEntries : [],
      activeYear + 1
    );
  }, [activeMonth, activeYear, holidays, customEntries, user?.uid]);

  const handleRefreshHolidays = () => {
    setIsLoadingHolidays(true);
    fetchCambodiaHolidays(activeYear, true)
      .then((list) => setOfficialHolidays(list))
      .finally(() => setIsLoadingHolidays(false));
  };

  const formatCustomHolidayError = (err: unknown, fallback: string): string => {
    const raw = err instanceof Error ? err.message : String(err || '');
    if (raw.includes('Quota exceeded')) {
      return 'កូតាប្រើប្រាស់មូលដ្ឋានទិន្នន័យប្រចាំថ្ងៃពេញហើយ (Quota exceeded)។ សូមព្យាយាមម្តងទៀតនៅថ្ងៃស្អែក។';
    }
    if (raw.includes('the client is offline') || raw.includes('unavailable')) {
      return 'មិនអាចភ្ជាប់អ៊ីនធឺណិតទៅមូលដ្ឋានទិន្នន័យបានទេ។ សូមពិនិត្យអ៊ីនធឺណិត រួចសាកល្បងម្តងទៀត។';
    }
    if (raw.includes('Missing or insufficient permissions') || raw.includes('permission-denied')) {
      return 'មិនមានសិទ្ធិរក្សាទុកក្នុងគណនីនេះទេ។ សូមប្រាកដថាបានបញ្ជាក់អ៊ីមែលរួច ឬចូលគណនីម្តងទៀត។';
    }
    return fallback;
  };

  const handleAddCustomHoliday = async (params: {
    startDate: string;
    endDate?: string;
    title: string;
  }): Promise<boolean> => {
    if (!user?.uid) {
      setCustomHolidayError(
        'សូមចូលគណនី ឬបង្កើតគណនីជាមុនសិន ដើម្បីកត់ត្រាថ្ងៃឈប់សម្រាកតាមគណនី។'
      );
      return false;
    }
    if (!user.emailVerified) {
      setCustomHolidayError(
        'សូមបញ្ជាក់អ៊ីមែលរបស់អ្នកជាមុនសិន មុននឹងរក្សាទុកថ្ងៃឈប់សម្រាកទៅ Cloud។'
      );
      return false;
    }
    setIsSavingCustomHoliday(true);
    setCustomHolidayError(null);
    try {
      await addUserCustomHolidays(user.uid, params, customEntries);
      return true;
    } catch (err) {
      setCustomHolidayError(
        formatCustomHolidayError(
          err,
          'មិនអាចរក្សាទុកថ្ងៃឈប់សម្រាកទៅគណនីបានទេ។ សូមសាកល្បងម្តងទៀត។'
        )
      );
      return false;
    } finally {
      setIsSavingCustomHoliday(false);
    }
  };

  const handleDeleteCustomHoliday = async (id: string): Promise<void> => {
    if (!user?.uid) {
      setCustomHolidayError('សូមចូលគណនីជាមុនសិន។');
      return;
    }
    if (!user.emailVerified) {
      setCustomHolidayError('សូមបញ្ជាក់អ៊ីមែលរបស់អ្នកជាមុនសិន។');
      return;
    }
    setDeletingCustomId(id);
    setCustomHolidayError(null);
    try {
      await removeUserCustomHoliday(user.uid, id);
    } catch (err) {
      setCustomHolidayError(
        formatCustomHolidayError(
          err,
          'មិនអាចលុបថ្ងៃឈប់សម្រាកពីគណនីបានទេ។ សូមសាកល្បងម្តងទៀត។'
        )
      );
    } finally {
      setDeletingCustomId(null);
    }
  };

  const activeDay = Math.min(selectedDay, calendarDays.length);

  useEffect(() => {
    if (viewMode !== 'mobile' || showCalendarView) return;
    const container = dayScrollerRef.current;
    if (!container) return;
    const btn = container.querySelector<HTMLButtonElement>(
      `button[data-day="${activeDay}"][data-current-month="true"]`
    );
    if (!btn) return;
    const containerRect = container.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    const btnLeft = btnRect.left - containerRect.left + container.scrollLeft;
    const btnRight = btnLeft + btnRect.width;

    if (shouldAlignDayLeftRef.current) {
      shouldAlignDayLeftRef.current = false;
      container.scrollLeft = activeDay === 1 ? 0 : btnLeft;
      return;
    }

    const viewLeft = container.scrollLeft;
    const viewRight = viewLeft + container.clientWidth;
    if (btnLeft < viewLeft) {
      container.scrollTo({ left: btnLeft, behavior: 'smooth' });
    } else if (btnRight > viewRight) {
      container.scrollTo({
        left: btnRight - container.clientWidth,
        behavior: 'smooth',
      });
    }
  }, [activeDay, viewMode, showCalendarView, activeMonth, activeYear]);

  const activeDayInfo = calendarDays[activeDay - 1] || calendarDays[0];
  const activeWeekdayFull =
    KHMER_FULL_WEEKDAYS[activeDayInfo?.weekdayIndex ?? 0] || '';
  const activeDateFormatted = `${activeWeekdayFull}_${String(activeDay).padStart(
    2,
    '0'
  )}-${String(activeMonth).padStart(2, '0')}-${activeYear}`;
  const monthLabel =
    KHMER_MONTHS.find((m) => m.value === activeMonth)?.label || '';
  const activeKhmerDateCardTitle = `ថ្ងៃ${activeWeekdayFull} ${toKhmerDigits(
    activeDay
  )} ${monthLabel} ${toKhmerDigits(activeYear)}`;
  const isSelectedToday = isCurrentMonthYear && activeDay === todayDate;
  const activeDateObj = useMemo(
    () => new Date(activeYear, activeMonth - 1, activeDay),
    [activeYear, activeMonth, activeDay]
  );
  const activeIsHolyDay = useMemo(
    () => isKhmerBuddhistHolyDay(activeDateObj),
    [activeDateObj]
  );
  const activeHoliday = useMemo(
    () => getHolidayByDate(holidays, activeYear, activeMonth, activeDay),
    [holidays, activeYear, activeMonth, activeDay]
  );
  const isDayOff = Boolean(activeDayInfo?.isSunday || activeHoliday);
  const monthHolidays = useMemo(
    () => getHolidaysInMonth(holidays, activeYear, activeMonth),
    [holidays, activeYear, activeMonth]
  );

  const dailySummary = useMemo(
    () => computeDailyAttendanceSummary(students, attendance, activeDay),
    [students, attendance, activeDay]
  );

  const hasMarkedAbsenceToday = useMemo(
    () =>
      students.some((stu) => {
        const mark = attendance[stu.id]?.[activeDay];
        return mark === 'ច្ប' || mark === 'អច្ប';
      }),
    [students, attendance, activeDay]
  );

  const holidayDaySet = useMemo(
    () => new Set(monthHolidays.map((h) => h.day)),
    [monthHolidays]
  );

  const reportStats = useMemo(
    () =>
      computeMonthlyAttendanceReportStats(
        students,
        attendance,
        calendarDays,
        holidayDaySet
      ),
    [students, attendance, calendarDays, holidayDaySet]
  );

  const officialFooterDate = useMemo(
    () => formatKhmerOfficialDate(nowDateObj),
    [nowDateObj]
  );
  const pad2Stat = (n: number) => String(n).padStart(2, '0');
  const shortSchoolName = getShortSchoolLocationName(settings.schoolName);
  const locationSolarLine = shortSchoolName
    ? `${shortSchoolName} ,${officialFooterDate.solarLine}`
    : officialFooterDate.solarLine;

  const maleStudentsCount = useMemo(
    () => students.filter((s) => s.gender === 'ប្រុស').length,
    [students]
  );
  const districtAdminLine =
    settings.districtAdmin?.trim() || 'រដ្ឋបាលស្រុក/ក្រុង/ខណ្ឌ ........................';
  const educationOfficeLine =
    settings.educationOffice?.trim() || 'ការិយាល័យអប់រំ យុវជន និងកីឡា ........................';
  const schoolHeaderLine =
    settings.schoolName?.trim() || 'សាលាបឋមសិក្សា ........................';
  const rawClassName = settings.className?.trim() || '';
  const classHeaderDisplay = rawClassName
    ? rawClassName.startsWith('ថ្នាក់')
      ? toKhmerDigits(rawClassName)
      : `ថ្នាក់ទី ${toKhmerDigits(rawClassName)}`
    : 'ថ្នាក់ទី ........';

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q)
    );
  }, [students, searchQuery]);


  const activeStripIndex = useMemo(() => {
    const idx = stripDays.findIndex(
      (d) => !d.isPrevMonth && !d.isNextMonth && d.day === activeDay
    );
    return idx >= 0 ? idx : 0;
  }, [stripDays, activeDay]);

  const [desktopWindowStart, setDesktopWindowStart] = useState<number>(() => activeStripIndex);

  useEffect(() => {
    setDesktopWindowStart((prev) => {
      const maxStart = Math.max(0, stripDays.length - 7);
      if (activeStripIndex < prev || activeStripIndex > prev + 6) {
        return Math.min(activeStripIndex, maxStart);
      }
      return Math.min(prev, maxStart);
    });
  }, [activeStripIndex, stripDays.length, activeMonth, activeYear]);

  const desktopSevenDays = useMemo(() => {
    const maxStart = Math.max(0, stripDays.length - 7);
    const safeStart = Math.max(0, Math.min(desktopWindowStart, maxStart));
    return stripDays.slice(safeStart, safeStart + 7);
  }, [stripDays, desktopWindowStart]);

  const handleStepDesktopDay = useCallback(
    (delta: -1 | 1) => {
      if (delta === -1) {
        if (activeDay > 1) {
          setSelectedDay(activeDay - 1);
        } else {
          const prevMonth = activeMonth === 1 ? 12 : activeMonth - 1;
          const prevYear = activeMonth === 1 ? activeYear - 1 : activeYear;
          const daysInPrev = getMonthCalendarDays(prevYear, prevMonth).length;
          pendingSelectDayRef.current = daysInPrev;
          onChangeMonthYear(prevMonth, prevYear);
        }
      } else {
        if (activeDay < calendarDays.length) {
          setSelectedDay(activeDay + 1);
        } else {
          const nextMonth = activeMonth === 12 ? 1 : activeMonth + 1;
          const nextYear = activeMonth === 12 ? activeYear + 1 : activeYear;
          pendingSelectDayRef.current = 1;
          onChangeMonthYear(nextMonth, nextYear);
        }
      }
    },
    [activeDay, activeMonth, activeYear, calendarDays.length, onChangeMonthYear]
  );

  const activeKhmerDateShortTitle = `${activeWeekdayFull} ${toKhmerDigits(
    activeDay
  )} ${monthLabel} ${toKhmerDigits(activeYear)}`;

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* ==================== DESKTOP HEADER TOOLBAR (lg+) ==================== */}
      <div className="hidden lg:flex items-center justify-between gap-4 pb-1">
        {/* Left: Selected Date */}
        <div className="min-w-0 shrink-0">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isSelectedToday ? 'ថ្ងៃនេះ៖' : 'ថ្ងៃដែលបានជ្រើស៖'}
          </div>
          <button
            type="button"
            onClick={openMonthPickerModal}
            title="ជ្រើសរើសខែ និងឆ្នាំ"
            className="text-left text-base xl:text-[17px] font-bold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-400 transition-colors leading-snug whitespace-nowrap cursor-pointer"
          >
            {activeKhmerDateShortTitle}
          </button>
          {(activeDayInfo?.isSunday || activeHoliday || activeIsHolyDay) && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[11px] font-semibold">
              {activeDayInfo?.isSunday && (
                <span className="text-rose-600 dark:text-rose-400">
                  ថ្ងៃអាទិត្យ
                </span>
              )}
              {activeHoliday && (
                <span
                  className={
                    activeHoliday.isCustom && !activeHoliday.hasOfficialHoliday
                      ? 'text-orange-600 dark:text-orange-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }
                >
                  {activeHoliday.khmerName}
                </span>
              )}
              {activeIsHolyDay && (
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  <span>ថ្ងៃសីល</span>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Center: < + 7-Day Strip + > */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleStepDesktopDay(-1)}
            aria-label="ថ្ងៃមុន"
            title="ថ្ងៃមុន"
            className="w-8 h-8 rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5">
            {desktopSevenDays.map((d) => {
              const isOtherMonth = d.isPrevMonth || d.isNextMonth;
              const isSelected = !isOtherMonth && d.day === activeDay;
              const isToday =
                d.day === todayDate &&
                d.month === todayMonth &&
                d.year === todayYear;
              const tileHolidays = d.isPrevMonth
                ? prevMonthHolidays
                : d.isNextMonth
                ? nextMonthHolidays
                : holidays;
              const holiday = getHolidayByDate(
                tileHolidays,
                d.year,
                d.month,
                d.day
              );
              const isCustomOnly = Boolean(
                holiday?.isCustom && !holiday.hasOfficialHoliday
              );

              let pillClass =
                'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-200/90 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-500';
              if (isOtherMonth) {
                pillClass =
                  'bg-slate-50/70 dark:bg-slate-800/45 text-slate-400 dark:text-slate-500 border-slate-200/60 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800';
              } else if (isSelected) {
                pillClass =
                  'bg-[#0c2352] dark:bg-[#163b82] text-white border-[#0c2352] dark:border-blue-400 shadow-sm';
              } else if (isCustomOnly) {
                pillClass = `bg-orange-50/95 dark:bg-orange-950/45 text-orange-700 dark:text-orange-300 border-orange-300 dark:border-orange-700 hover:bg-orange-100 ${
                  isToday ? 'ring-2 ring-[#0c2352] dark:ring-blue-400' : ''
                }`;
              } else if (d.isSunday || holiday) {
                pillClass = `bg-rose-50/95 dark:bg-rose-950/45 text-rose-600 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/70 hover:bg-rose-100/80 dark:hover:bg-rose-900/50 ${
                  isToday ? 'ring-2 ring-[#0c2352] dark:ring-blue-400' : ''
                }`;
              } else if (isToday) {
                pillClass =
                  'bg-blue-50/85 dark:bg-blue-950/45 text-[#0c2352] dark:text-blue-200 border-[#0c2352]/70 dark:border-blue-400/70 ring-1 ring-[#0c2352]/40 dark:ring-blue-400/50';
              }

              return (
                <button
                  key={`desk-${d.year}-${d.month}-${d.day}`}
                  type="button"
                  onClick={() => {
                    if (isOtherMonth) {
                      pendingSelectDayRef.current = d.day;
                      onChangeMonthYear(d.month, d.year);
                    } else {
                      setSelectedDay(d.day);
                    }
                  }}
                  title={holiday?.khmerName || undefined}
                  className={`w-[46px] h-[52px] rounded-xl border flex flex-col items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0 ${pillClass}`}
                >
                  <span className="text-[11px] font-medium leading-none mb-1">
                    {d.khmerDay}
                  </span>
                  <span className="text-[15px] font-bold leading-none">
                    {toKhmerDigits(d.day)}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => handleStepDesktopDay(1)}
            aria-label="ថ្ងៃបន្ទាប់"
            title="ថ្ងៃបន្ទាប់"
            className="w-8 h-8 rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {!isSelectedToday && (
            <button
              type="button"
              onClick={handleJumpToToday}
              className="ml-1 h-8 px-2.5 rounded-lg bg-[#0c2352] hover:bg-[#12316e] dark:bg-[#163b82] dark:hover:bg-[#1e4aa1] text-white text-xs font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0"
            >
              ថ្ងៃនេះ
            </button>
          )}
        </div>

        {/* Right: Segmented Mode Switch + Download */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div
            role="group"
            aria-label="របៀបបញ្ចូលវត្តមាន"
            className="p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 inline-flex items-center"
          >
            <button
              type="button"
              onClick={() => setViewMode('mobile')}
              className={`h-8 px-3 rounded-lg text-xs whitespace-nowrap transition-all cursor-pointer ${
                viewMode === 'mobile'
                  ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 font-bold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 font-semibold hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              បញ្ចូលរហ័ស
            </button>
            <button
              type="button"
              onClick={() => setViewMode('sheet')}
              className={`h-8 px-3 rounded-lg text-xs whitespace-nowrap transition-all cursor-pointer ${
                viewMode === 'sheet'
                  ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 font-bold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 font-semibold hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              តារាង Sheet
            </button>
          </div>

          {onDownloadReport && (
            <button
              type="button"
              onClick={onDownloadReport}
              disabled={isDownloadingReport}
              className="h-10 px-3.5 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-300 text-xs font-bold inline-flex items-center gap-1.5 shadow-xs whitespace-nowrap disabled:opacity-60 transition-colors cursor-pointer shrink-0"
            >
              {isDownloadingReport ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Download className="w-4 h-4 shrink-0" />
              )}
              <span>ទាញយក</span>
            </button>
          )}
        </div>
      </div>

      {/* ==================== DESKTOP QUICK-ENTRY 2-COLUMN WORKSPACE (lg+) ==================== */}
      {viewMode === 'mobile' && (
        <div className="hidden lg:grid grid-cols-[minmax(0,1fr)_316px] xl:grid-cols-[minmax(0,1fr)_336px] gap-5 items-start">
          {/* Left Main Column: Summary Strip + Student Attendance Table */}
          <div className="min-w-0 space-y-4">
            {/* Single-Row Summary Bar */}
            <div className="surface-card rounded-2xl px-4 py-3 flex items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                <div className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
                  <span className="text-lg font-bold font-mono-num text-slate-900 dark:text-slate-100 leading-none">
                    {students.length}
                  </span>
                  <span className="font-medium text-slate-500 dark:text-slate-400">
                    សិស្សសរុប
                  </span>
                </div>

                <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />

                <div className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                  <span className="text-lg font-bold font-mono-num text-emerald-600 dark:text-emerald-400 leading-none">
                    {isDayOff ? 0 : dailySummary.present}
                  </span>
                  <span className="font-medium text-slate-500 dark:text-slate-400">
                    មករៀន
                  </span>
                </div>

                <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />

                <div className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                  <span className="text-lg font-bold font-mono-num text-amber-600 dark:text-amber-400 leading-none">
                    {dailySummary.excused}
                  </span>
                  <span className="font-medium text-slate-500 dark:text-slate-400">
                    ច្បាប់
                  </span>
                </div>

                <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />

                <div className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                  <span className="text-lg font-bold font-mono-num text-rose-600 dark:text-rose-400 leading-none">
                    {dailySummary.unexcused}
                  </span>
                  <span className="font-medium text-slate-500 dark:text-slate-400">
                    អត់ច្បាប់
                  </span>
                </div>

                {!isDayOff && dailySummary.late > 0 && (
                  <>
                    <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
                    <div className="inline-flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-sky-500 shrink-0" />
                      <span className="text-lg font-bold font-mono-num text-sky-600 dark:text-sky-400 leading-none">
                        {dailySummary.late}
                      </span>
                      <span className="font-medium text-slate-500 dark:text-slate-400">
                        យឺត
                      </span>
                    </div>
                  </>
                )}
              </div>

              <div className="shrink-0 flex flex-col items-end gap-1.5 min-w-[144px]">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 font-mono-num">
                  បានកត់ត្រា {isDayOff ? 0 : students.length} / {students.length}
                </div>
                <div className="w-36 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
                    style={{
                      width: `${students.length > 0 && !isDayOff ? 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Table Card */}
            <div className="surface-card rounded-2xl overflow-hidden">
              {/* Card Toolbar: Search + Autosave + Mark All Present */}
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="relative w-64 xl:w-72">
                  <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ស្វែងរកឈ្មោះ ឬអត្តលេខ..."
                    className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200/80 dark:border-slate-700 bg-slate-100/75 dark:bg-slate-800/80 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                    {autoSaveState === 'saving' ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin" />
                        <span className="text-blue-600 dark:text-blue-400">
                          កំពុងរក្សាទុក...
                        </span>
                      </>
                    ) : (
                      <>
                        <Cloud className="w-3.5 h-3.5 shrink-0" />
                        <span>បានរក្សាទុកស្វ័យប្រវត្តិ</span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onClearDayAllPresent(activeDay)}
                    className={`h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer ${
                      hasMarkedAbsenceToday
                        ? 'border-blue-200 dark:border-blue-800/80 bg-blue-50 hover:bg-blue-100/85 dark:bg-blue-950/45 dark:hover:bg-blue-900/55 text-blue-600 dark:text-blue-300 shadow-xs'
                        : 'border-blue-600 dark:border-blue-500 bg-white dark:bg-slate-900 hover:bg-blue-50/70 dark:hover:bg-blue-950/40 text-blue-700 dark:text-blue-300 shadow-xs'
                    }`}
                  >
                    <CheckCheck
                      className={`w-4 h-4 shrink-0 ${
                        hasMarkedAbsenceToday
                          ? 'text-blue-500 dark:text-blue-400'
                          : 'text-blue-600 dark:text-blue-400'
                      }`}
                    />
                    <span>កំណត់មករៀនទាំងអស់</span>
                  </button>
                </div>
              </div>

              {students.length === 0 ? (
                <div className="p-10 text-center space-y-1.5">
                  <div className="text-base font-bold text-slate-700 dark:text-slate-200">
                    មិនទាន់មានទិន្នន័យសិស្ស
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {user
                      ? 'សូមចូលទៅផ្ទាំង «ព័ត៌មានសិស្ស» ដើម្បីបន្ថែមឈ្មោះសិស្ស។'
                      : 'សូមចូលគណនី ឬចូលទៅផ្ទាំង «ព័ត៌មានសិស្ស» ដើម្បីបន្ថែមឈ្មោះសិស្ស។'}
                  </p>
                </div>
              ) : (
                <div className="w-full overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 pl-4 pr-2 w-11">#</th>
                        <th className="py-2.5 px-2">សិស្ស</th>
                        <th className="py-2.5 pl-2 pr-4 text-right">ស្ថានភាពថ្ងៃនេះ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredStudents.map((stu) => {
                        const idx = students.findIndex((s) => s.id === stu.id);
                        const mark = attendance[stu.id]?.[activeDay] || '';
                        const leaveReason = attendanceReasons[stu.id]?.[activeDay] || '';
                        const totals = computeStudentAttendanceSummary(
                          stu.id,
                          attendance,
                          calendarDays.length
                        );

                        return (
                          <React.Fragment key={`desk-row-${stu.id}`}>
                            <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                              <td className="py-2.5 pl-4 pr-2 text-xs font-medium font-mono-num text-slate-500 dark:text-slate-400">
                                {idx + 1}
                              </td>
                              <td className="py-2.5 px-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <StudentAvatar
                                    name={stu.name}
                                    gender={stu.gender}
                                    photoUrl={studentPhotos[stu.id]}
                                    size="list"
                                  />
                                  <div className="min-w-0">
                                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                      {stu.name}
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num truncate">
                                      {stu.gender} · {totals.late > 0 ? `យ ${totals.late} · ` : ''}
                                      ច្បាប់ {totals.excused} · អត់ច្បាប់ {totals.unexcused}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 pl-2 pr-4">
                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onChangeMark(stu.id, activeDay, '')}
                                    className={`h-8 px-3 rounded-full border text-xs font-semibold inline-flex items-center justify-center whitespace-nowrap transition-all active:scale-95 cursor-pointer ${
                                      mark === '' && !isDayOff
                                        ? 'border-emerald-500 dark:border-emerald-500/80 bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                                    }`}
                                  >
                                    <span>មករៀន</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => onChangeMark(stu.id, activeDay, 'យ')}
                                    className={`h-8 px-3 rounded-full border text-xs font-semibold inline-flex items-center justify-center whitespace-nowrap transition-all active:scale-95 cursor-pointer ${
                                      mark === 'យ'
                                        ? 'border-sky-500 dark:border-sky-500/80 bg-sky-50/90 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                                    }`}
                                  >
                                    យឺត
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => onChangeMark(stu.id, activeDay, 'ច្ប')}
                                    className={`h-8 px-3 rounded-full border text-xs font-semibold inline-flex items-center justify-center whitespace-nowrap transition-all active:scale-95 cursor-pointer ${
                                      mark === 'ច្ប'
                                        ? 'border-amber-500 dark:border-amber-500/80 bg-amber-50/95 dark:bg-amber-950/55 text-amber-800 dark:text-amber-300'
                                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                                    }`}
                                  >
                                    ច្បាប់
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => onChangeMark(stu.id, activeDay, 'អច្ប')}
                                    className={`h-8 px-3 rounded-full border text-xs font-semibold inline-flex items-center justify-center whitespace-nowrap transition-all active:scale-95 cursor-pointer ${
                                      mark === 'អច្ប'
                                        ? 'border-rose-500 dark:border-rose-500/80 bg-rose-50/95 dark:bg-rose-950/55 text-rose-700 dark:text-rose-300'
                                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                                    }`}
                                  >
                                    អត់ច្បាប់
                                  </button>
                                </div>
                              </td>
                            </tr>

                            {mark === 'ច្ប' && (
                              <tr className="bg-amber-50/45 dark:bg-amber-950/20">
                                <td />
                                <td colSpan={2} className="py-2.5 px-2 pr-4">
                                  <div className="rounded-xl border border-amber-200/90 dark:border-amber-800/70 bg-white/95 dark:bg-slate-900/95 p-3 space-y-2">
                                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                                      <FileText className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                                      <span>
                                        មូលហេតុសុំច្បាប់ (ថ្ងៃទី {activeDay})
                                      </span>
                                    </div>
                                    <div className="relative flex items-center">
                                      <input
                                        type="text"
                                        value={leaveReason}
                                        maxLength={120}
                                        onChange={(e) =>
                                          onChangeLeaveReason(stu.id, activeDay, e.target.value)
                                        }
                                        placeholder="សរសេរមូលហេតុសុំច្បាប់ (ឧ. ធុរៈគ្រួសារ, ជូនដំណឹងតាមទូរស័ព្ទ...)"
                                        className="w-full h-9 px-3 pr-8 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                                      />
                                      {leaveReason && (
                                        <button
                                          type="button"
                                          onClick={() => onChangeLeaveReason(stu.id, activeDay, '')}
                                          aria-label="សម្អាតមូលហេតុសុំច្បាប់"
                                          className="absolute right-1.5 w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {LEAVE_REASON_PRESETS.map((preset) => {
                                        const isPresetSelected = leaveReason.trim() === preset;
                                        return (
                                          <button
                                            key={preset}
                                            type="button"
                                            onClick={() =>
                                              onChangeLeaveReason(stu.id, activeDay, preset)
                                            }
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                                              isPresetSelected
                                                ? 'bg-amber-500 text-white border-amber-500'
                                                : 'bg-white dark:bg-slate-800 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/70 hover:bg-amber-100/70 dark:hover:bg-amber-900/50'
                                            }`}
                                          >
                                            {preset}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Right Sidebar Column: Embedded Calendar & Holidays */}
          <aside className="min-w-0">
            <AttendanceCalendarView
              variant="sidebar"
              user={user}
              isLoggingIn={isLoggingIn}
              activeYear={activeYear}
              activeMonth={activeMonth}
              activeDay={activeDay}
              customEntries={customEntries}
              isSavingCustom={isSavingCustomHoliday}
              deletingCustomId={deletingCustomId}
              customError={customHolidayError}
              onSignIn={onSignIn}
              onClearCustomError={() => setCustomHolidayError(null)}
              onAddCustomHoliday={handleAddCustomHoliday}
              onDeleteCustomHoliday={handleDeleteCustomHoliday}
              onSelectDate={(yr, mo, dy) => {
                if (yr !== activeYear || mo !== activeMonth) {
                  pendingSelectDayRef.current = dy;
                  onChangeMonthYear(mo, yr);
                } else {
                  setSelectedDay(dy);
                }
              }}
              onOpenMonthPicker={openMonthPickerModal}
              onOpenAnnualHolidays={() => setShowAnnualHolidays(true)}
              onBack={closeCalendarDrawer}
            />
          </aside>
        </div>
      )}

      {/* ==================== MOBILE / TABLET LAYOUT (< lg, UNCHANGED) ==================== */}
      <div className="lg:hidden space-y-4">
          {/* Card 1: Date Header + Calendar Trigger + 7-Day Horizontal Strip */}
          <div className="w-full min-w-0 surface-card rounded-2xl p-3.5 sm:p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {isSelectedToday ? 'ថ្ងៃនេះ' : 'ថ្ងៃដែលបានជ្រើស'}
                </div>
                <button
                  type="button"
                  onClick={openMonthPickerModal}
                  title="ជ្រើសរើសខែ និងឆ្នាំ"
                  className="text-left text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 hover:text-[#0c2352] dark:hover:text-blue-400 transition-colors leading-snug mt-0.5 cursor-pointer"
                >
                  {activeKhmerDateCardTitle}
                </button>
                {(activeDayInfo?.isSunday || activeHoliday || activeIsHolyDay) && (
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-[11px] font-semibold">
                    {activeDayInfo?.isSunday && (
                      <span className="text-rose-600 dark:text-rose-400">
                        ថ្ងៃអាទិត្យ (ឈប់សម្រាក)
                      </span>
                    )}
                    {activeHoliday && (
                      <span
                        className={
                          activeHoliday.isCustom && !activeHoliday.hasOfficialHoliday
                            ? 'text-orange-600 dark:text-orange-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }
                      >
                        {activeHoliday.isCustom && !activeHoliday.hasOfficialHoliday
                          ? 'ថ្ងៃឈប់៖ '
                          : 'ថ្ងៃឈប់សម្រាក៖ '}
                        {activeHoliday.khmerName}
                      </span>
                    )}
                    {activeIsHolyDay && (
                      <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                        <span>ថ្ងៃសីល</span>
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!isSelectedToday && (
                  <button
                    type="button"
                    onClick={handleJumpToToday}
                    aria-label="ត្រឡប់មកថ្ងៃនេះ"
                    title="ត្រឡប់មកថ្ងៃបច្ចុប្បន្ន"
                    className="h-11 px-3 sm:px-3.5 rounded-xl bg-[#0c2352] hover:bg-[#12316e] dark:bg-[#163b82] dark:hover:bg-[#1e4aa1] text-white text-xs sm:text-sm font-bold shadow-xs flex items-center justify-center whitespace-nowrap transition-colors active:scale-95 cursor-pointer"
                  >
                    ថ្ងៃនេះ
                  </button>
                )}
                <button
                  type="button"
                  onClick={openCalendarDrawer}
                  aria-label="បើកប្រតិទិន"
                  title="ប្រតិទិន និងថ្ងៃឈប់សម្រាក"
                  className="w-11 h-11 rounded-xl bg-blue-50/90 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-800/70 text-[#0c2352] dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-900/60 flex items-center justify-center shrink-0 transition-colors active:scale-95 cursor-pointer"
                >
                  <Calendar className="w-5 h-5" />
                </button>
              </div>
            </div>

            {viewMode === 'mobile' && (
              <HorizontalScrollStrip
                scrollerRef={dayScrollerRef}
                className="pb-0.5"
                ariaLabel={`ជ្រើសរើសថ្ងៃក្នុងខែ${monthLabel}`}
              >
                {stripDays.map((d) => {
                  const isOtherMonth = d.isPrevMonth || d.isNextMonth;
                  const isSelected = !isOtherMonth && d.day === activeDay;
                  const isToday =
                    d.day === todayDate &&
                    d.month === todayMonth &&
                    d.year === todayYear;
                  const tileHolidays = d.isPrevMonth
                    ? prevMonthHolidays
                    : d.isNextMonth
                    ? nextMonthHolidays
                    : holidays;
                  const holiday = getHolidayByDate(
                    tileHolidays,
                    d.year,
                    d.month,
                    d.day
                  );
                  const isCustomOnly = Boolean(
                    holiday?.isCustom && !holiday.hasOfficialHoliday
                  );
                  const isHolyDay = isKhmerBuddhistHolyDay(
                    new Date(d.year, d.month - 1, d.day)
                  );
                  const tileMonthLabel =
                    isOtherMonth
                      ? `ខែ${KHMER_MONTHS.find((m) => m.value === d.month)?.label || ''}`
                      : '';
                  const buttonTitle = [
                    tileMonthLabel,
                    isToday ? 'ថ្ងៃបច្ចុប្បន្ន' : '',
                    holiday
                      ? holiday.khmerName
                      : d.isSunday
                      ? 'ថ្ងៃអាទិត្យ (ឈប់សម្រាក)'
                      : '',
                    isHolyDay ? 'ថ្ងៃសីល' : '',
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  let tileClass =
                    'bg-slate-50/85 dark:bg-slate-800/85 text-slate-800 dark:text-slate-200 border-slate-200/75 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-500';
                  if (isOtherMonth) {
                    tileClass =
                      'bg-slate-50/60 dark:bg-slate-800/45 text-slate-400 dark:text-slate-500 border-slate-100 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[#0c2352] dark:hover:text-blue-300';
                  } else if (isSelected) {
                    if (d.isSunday) {
                      tileClass =
                        'bg-gradient-to-b from-red-500 to-red-600 text-white border-red-600 shadow-sm';
                    } else if (isCustomOnly) {
                      tileClass =
                        'bg-gradient-to-b from-orange-400 to-orange-500 text-white border-orange-500 shadow-sm';
                    } else if (holiday) {
                      tileClass =
                        'bg-gradient-to-b from-rose-500 to-rose-600 text-white border-rose-600 shadow-sm';
                    } else {
                      tileClass =
                        'bg-[#0c2352] dark:bg-[#163b82] text-white border-[#0c2352] dark:border-blue-400/70 shadow-sm';
                    }
                  } else if (d.isSunday) {
                    tileClass =
                      'bg-red-50/90 dark:bg-red-950/45 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/70 hover:bg-red-100 dark:hover:bg-red-900/50';
                  } else if (isCustomOnly) {
                    tileClass =
                      'bg-orange-50/95 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800/70 hover:bg-orange-100 dark:hover:bg-orange-900/50';
                  } else if (holiday) {
                    tileClass =
                      'bg-rose-50/95 dark:bg-rose-950/45 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800/70 hover:bg-rose-100 dark:hover:bg-rose-900/50';
                  } else if (isToday) {
                    tileClass =
                      'bg-blue-50/70 dark:bg-blue-950/40 text-[#0c2352] dark:text-blue-200 border-[#0c2352]/40 dark:border-blue-400/60';
                  }

                  let dotClass = 'bg-transparent';
                  if (holiday) {
                    dotClass = isSelected
                      ? 'bg-white'
                      : isCustomOnly
                      ? 'bg-orange-400 dark:bg-orange-400'
                      : 'bg-rose-500 dark:bg-rose-400';
                  } else if (isHolyDay) {
                    dotClass = isSelected
                      ? 'bg-amber-300'
                      : 'bg-amber-500 dark:bg-amber-400';
                  } else if (isToday && !isSelected) {
                    dotClass = 'bg-emerald-500';
                  }

                  return (
                    <button
                      key={`${d.year}-${d.month}-${d.day}`}
                      data-day={d.day}
                      data-current-month={isOtherMonth ? 'false' : 'true'}
                      type="button"
                      onClick={() => {
                        if (isOtherMonth) {
                          pendingSelectDayRef.current = d.day;
                          onChangeMonthYear(d.month, d.year);
                        } else {
                          setSelectedDay(d.day);
                        }
                      }}
                      title={buttonTitle || undefined}
                      className={`min-w-[44px] w-[calc((100%-36px)/7)] min-h-[60px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center transition-all duration-150 active:scale-95 shrink-0 border relative cursor-pointer ${tileClass}`}
                    >
                      <span className="text-[11px] font-medium leading-none mb-1">
                        {d.khmerDay}
                      </span>
                      <span className="text-sm sm:text-base font-bold leading-none">
                        {toKhmerDigits(d.day)}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`mt-1 w-1.5 h-1.5 rounded-full ${dotClass}`}
                      />
                    </button>
                  );
                })}
              </HorizontalScrollStrip>
            )}
          </div>

          {/* Entry Mode Buttons (outside card) */}
          <div
            role="group"
            aria-label="របៀបបញ្ចូលវត្តមាន"
            className="grid grid-cols-2 gap-2.5 sm:gap-3"
          >
            <button
              type="button"
              onClick={() => setViewMode('mobile')}
              className={`min-h-[54px] px-3 py-2 rounded-2xl border flex flex-col items-center justify-center gap-1 transition-all active:scale-[0.98] cursor-pointer ${
                viewMode === 'mobile'
                  ? 'bg-[#0c2352] dark:bg-[#163b82] text-white border-[#0c2352] dark:border-blue-400/70 shadow-sm'
                  : 'bg-white/95 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 border-slate-200/85 dark:border-slate-700/85 shadow-xs hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-blue-300 dark:hover:border-blue-500'
              }`}
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span className="text-xs sm:text-sm font-semibold whitespace-nowrap">
                បញ្ចូលរហ័ស
              </span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('sheet')}
              className={`min-h-[54px] px-3 py-2 rounded-2xl border flex flex-col items-center justify-center gap-1 transition-all active:scale-[0.98] cursor-pointer ${
                viewMode === 'sheet'
                  ? 'bg-[#0c2352] dark:bg-[#163b82] text-white border-[#0c2352] dark:border-blue-400/70 shadow-sm'
                  : 'bg-white/95 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 border-slate-200/85 dark:border-slate-700/85 shadow-xs hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-blue-300 dark:hover:border-blue-500'
              }`}
            >
              <Table2
                className={`w-4 h-4 shrink-0 ${
                  viewMode === 'sheet' ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              />
              <span className="text-xs sm:text-sm font-semibold whitespace-nowrap">
                តារាង Sheet
              </span>
            </button>
          </div>

          {/* Card 2: Unified Mobile Attendance Summary (Donut + 2x2 Metrics) */}
          {viewMode === 'mobile' && (() => {
            const totalStudents = students.length;
            const presentCount = isDayOff ? 0 : dailySummary.present;
            const lateCount = isDayOff ? 0 : dailySummary.late;
            const excusedCount = dailySummary.excused;
            const unexcusedCount = dailySummary.unexcused;
            const toPct = (count: number) =>
              totalStudents > 0 ? Math.round((count / totalStudents) * 100) : 0;

            const presentPct = toPct(presentCount);
            const latePct = toPct(lateCount);
            const excusedPct = toPct(excusedCount);
            const unexcusedPct = toPct(unexcusedCount);

            const donutPresentOnly = Math.max(0, presentCount - lateCount);
            const donutRadius = 40;
            const donutCircumference = 2 * Math.PI * donutRadius;
            let donutOffset = 0;
            const donutSegments =
              totalStudents > 0
                ? [
                    { key: 'present', count: donutPresentOnly, color: '#10b981' },
                    { key: 'late', count: lateCount, color: '#d97706' },
                    { key: 'excused', count: excusedCount, color: '#9333ea' },
                    { key: 'unexcused', count: unexcusedCount, color: '#e11d48' },
                  ].map((item) => {
                    const len = (item.count / totalStudents) * donutCircumference;
                    const seg = {
                      ...item,
                      dashArray: `${len} ${donutCircumference - len}`,
                      dashOffset: -donutOffset,
                    };
                    donutOffset += len;
                    return seg;
                  })
                : [];

            return (
              <div className="w-full min-w-0 surface-card rounded-2xl p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <svg
                      viewBox="0 0 24 24"
                      className="w-[18px] h-[18px] text-[#1b4b8a] dark:text-blue-400 shrink-0"
                      aria-hidden="true"
                    >
                      <path
                        fill="currentColor"
                        d="M11 2.05A10 10 0 1 0 21.95 13H11V2.05Z"
                      />
                      <path
                        fill="currentColor"
                        d="M13 2.05V11h8.95A10.02 10.02 0 0 0 13 2.05Z"
                      />
                    </svg>
                    <h2 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                      សង្ខេបវត្តមាន
                    </h2>
                  </div>

                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/55 border border-emerald-100/80 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold whitespace-nowrap shrink-0">
                    មករៀន {presentPct}%
                  </span>
                </div>

                <div className="flex items-center gap-4 sm:gap-6">
                  <div className="relative w-[96px] h-[96px] sm:w-[104px] sm:h-[104px] shrink-0 flex items-center justify-center">
                    <svg
                      viewBox="0 0 100 100"
                      className="w-full h-full -rotate-90"
                      role="img"
                      aria-label={`សង្ខេបវត្តមាន មករៀន ${presentPct}%`}
                    >
                      <circle
                        cx="50"
                        cy="50"
                        r={donutRadius}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="11"
                        className="text-slate-100 dark:text-slate-800"
                      />
                      {donutSegments.map((seg) =>
                        seg.count > 0 ? (
                          <circle
                            key={seg.key}
                            cx="50"
                            cy="50"
                            r={donutRadius}
                            fill="none"
                            stroke={seg.color}
                            strokeWidth="11"
                            strokeDasharray={seg.dashArray}
                            strokeDashoffset={seg.dashOffset}
                            strokeLinecap="butt"
                            className="transition-all duration-300"
                          />
                        ) : null
                      )}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                      <span className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-none">
                        {toKhmerDigits(totalStudents)}
                      </span>
                      <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mt-1 leading-none">
                        នាក់
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 grid grid-cols-2 gap-x-3 gap-y-3 sm:gap-x-5 sm:gap-y-3.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center shrink-0">
                        <span className="w-[18px] h-[18px] rounded-full bg-emerald-600 dark:bg-emerald-500 text-white flex items-center justify-center">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 leading-tight truncate">
                          មករៀន
                        </div>
                        <div className="flex items-baseline gap-1.5 mt-0.5">
                          <span className="text-[15px] sm:text-base font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400 leading-none">
                            {presentCount}
                          </span>
                          <span className="text-[11px] font-medium font-mono-num text-slate-400 dark:text-slate-500 leading-none">
                            {presentPct}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-amber-50 dark:bg-amber-950/50 flex items-center justify-center shrink-0">
                        <span className="w-[18px] h-[18px] rounded-full bg-amber-600 dark:bg-amber-500 text-white flex items-center justify-center">
                          <Clock className="w-3 h-3 stroke-[2.5]" />
                        </span>
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 leading-tight truncate">
                          យឺត
                        </div>
                        <div className="flex items-baseline gap-1.5 mt-0.5">
                          <span className="text-[15px] sm:text-base font-extrabold font-mono-num text-amber-700 dark:text-amber-400 leading-none">
                            {lateCount}
                          </span>
                          <span className="text-[11px] font-medium font-mono-num text-slate-400 dark:text-slate-500 leading-none">
                            {latePct}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-purple-50 dark:bg-purple-950/50 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4 text-purple-700 dark:text-purple-400" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 leading-tight truncate">
                          ច្បាប់
                        </div>
                        <div className="flex items-baseline gap-1.5 mt-0.5">
                          <span className="text-[15px] sm:text-base font-extrabold font-mono-num text-purple-700 dark:text-purple-400 leading-none">
                            {excusedCount}
                          </span>
                          <span className="text-[11px] font-medium font-mono-num text-slate-400 dark:text-slate-500 leading-none">
                            {excusedPct}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center shrink-0">
                        <span className="w-[18px] h-[18px] rounded-full bg-rose-700 dark:bg-rose-500 text-white flex items-center justify-center">
                          <X className="w-3 h-3 stroke-[3]" />
                        </span>
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 leading-tight truncate">
                          អវត្តមាន
                        </div>
                        <div className="flex items-baseline gap-1.5 mt-0.5">
                          <span className="text-[15px] sm:text-base font-extrabold font-mono-num text-rose-700 dark:text-rose-400 leading-none">
                            {unexcusedCount}
                          </span>
                          <span className="text-[11px] font-medium font-mono-num text-slate-400 dark:text-slate-500 leading-none">
                            {unexcusedPct}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {viewMode === 'mobile' && (
            <>
              {/* Search & Bulk Action */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ស្វែងរកឈ្មោះ ឬអត្តលេខសិស្ស..."
                className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/90 shadow-xs text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="button"
              onClick={() => onClearDayAllPresent(activeDay)}
              className={`min-h-[46px] px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 shrink-0 whitespace-nowrap border transition-all active:scale-[0.98] ${
                hasMarkedAbsenceToday
                  ? 'border-blue-200 dark:border-blue-800/80 bg-blue-50 hover:bg-blue-100/85 dark:bg-blue-950/45 dark:hover:bg-blue-900/55 text-blue-700 dark:text-blue-300 shadow-xs'
                  : 'border-blue-600 dark:border-blue-500 bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 text-white shadow-sm'
              }`}
            >
              <CheckCheck
                className={`w-4.5 h-4.5 shrink-0 ${
                  hasMarkedAbsenceToday
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-white'
                }`}
              />
              <span>កំណត់មករៀនទាំងអស់ ({activeDateFormatted})</span>
            </button>
          </div>

          {/* Student List for Thumb Tapping */}
          {students.length === 0 ? (
            <div className="surface-card rounded-2xl p-8 text-center space-y-1.5">
              <div className="text-base font-bold text-slate-700 dark:text-slate-200">
                មិនទាន់មានទិន្នន័យសិស្ស
              </div>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {user
                  ? 'សូមចូលទៅផ្ទាំង «ព័ត៌មានសិស្ស» ដើម្បីបន្ថែមឈ្មោះសិស្ស។'
                  : 'សូមចូលគណនី ឬចូលទៅផ្ទាំង «ព័ត៌មានសិស្ស» ដើម្បីបន្ថែមឈ្មោះសិស្ស។'}
              </p>
            </div>
          ) : (
            <div className="surface-card rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredStudents.map((stu) => {
                const idx = students.findIndex((s) => s.id === stu.id);
                const mark = attendance[stu.id]?.[activeDay] || '';
                const leaveReason = attendanceReasons[stu.id]?.[activeDay] || '';
                const totals = computeStudentAttendanceSummary(
                  stu.id,
                  attendance,
                  calendarDays.length
                );

                return (
                  <div
                    key={stu.id}
                    className="px-2.5 sm:px-3.5 py-2.5 space-y-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="hidden sm:flex w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold font-mono-num items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <StudentAvatar
                          name={stu.name}
                          gender={stu.gender}
                          photoUrl={studentPhotos[stu.id]}
                          size="list"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {stu.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num truncate">
                            {totals.late > 0 ? `យ ${totals.late} · ` : ''}ច្ប {totals.excused} / អច្ប {totals.unexcused}
                          </div>
                        </div>
                      </div>

                      {/* 4-State Compact Single-Row Toggle */}
                      <div className="grid grid-cols-4 gap-1.5 sm:gap-2 p-1 sm:p-1.5 bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700 rounded-xl w-[172px] sm:w-[236px] shrink-0">
                        <button
                          type="button"
                          onClick={() => onChangeMark(stu.id, activeDay, '')}
                          aria-label="មករៀន"
                          title="មករៀន"
                          className={`min-h-[40px] sm:min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center transition-all duration-150 active:scale-[0.97] whitespace-nowrap ${
                            mark === '' && !isDayOff
                              ? 'bg-gradient-to-b from-emerald-500 to-emerald-600 text-white shadow-[0_2px_8px_-2px_rgba(16,185,129,0.45),inset_0_1px_0_rgba(255,255,255,0.22)]'
                              : isDayOff
                              ? 'text-slate-500 dark:text-slate-400 hover:bg-white/70 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          <Check className="w-4.5 h-4.5 stroke-[2.75]" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeMark(stu.id, activeDay, 'យ')}
                          aria-label="យឺត"
                          title="យឺត"
                          className={`min-h-[40px] sm:min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center transition-all duration-150 active:scale-[0.97] whitespace-nowrap ${
                            mark === 'យ'
                              ? 'bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow-[0_2px_8px_-2px_rgba(2,132,199,0.45),inset_0_1px_0_rgba(255,255,255,0.25)]'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          យ
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeMark(stu.id, activeDay, 'ច្ប')}
                          className={`min-h-[40px] sm:min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center transition-all duration-150 active:scale-[0.97] whitespace-nowrap ${
                            mark === 'ច្ប'
                              ? 'bg-gradient-to-b from-amber-400 to-amber-500 text-white shadow-[0_2px_8px_-2px_rgba(245,158,11,0.45),inset_0_1px_0_rgba(255,255,255,0.25)]'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          ច្ប
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeMark(stu.id, activeDay, 'អច្ប')}
                          className={`min-h-[40px] sm:min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center transition-all duration-150 active:scale-[0.97] whitespace-nowrap ${
                            mark === 'អច្ប'
                              ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-[0_2px_8px_-2px_rgba(225,29,72,0.45),inset_0_1px_0_rgba(255,255,255,0.22)]'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          អច្ប
                        </button>
                      </div>
                    </div>

                    {/* Inline Leave Reason Input when student is marked សុំច្បាប់ ('ច្ប') */}
                    {mark === 'ច្ប' && (
                      <div className="sm:pl-10">
                        <div className="rounded-xl border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/35 p-2.5 space-y-2">
                          <div className="flex items-center gap-2">
                            <FileText className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                            <span className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                              មូលហេតុសុំច្បាប់ (ថ្ងៃទី {activeDay})
                            </span>
                          </div>
                          <div className="relative flex items-center">
                            <input
                              type="text"
                              value={leaveReason}
                              maxLength={120}
                              onChange={(e) =>
                                onChangeLeaveReason(stu.id, activeDay, e.target.value)
                              }
                              placeholder="សរសេរមូលហេតុសុំច្បាប់ (ឧ. ធុរៈគ្រួសារ, ជូនដំណឹងតាមទូរស័ព្ទ...)"
                              aria-label={`មូលហេតុសុំច្បាប់របស់ ${stu.name} ថ្ងៃទី ${activeDay}`}
                              className="w-full min-h-[40px] px-3 pr-9 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                            {leaveReason && (
                              <button
                                type="button"
                                onClick={() => onChangeLeaveReason(stu.id, activeDay, '')}
                                aria-label="សម្អាតមូលហេតុសុំច្បាប់"
                                className="absolute right-1.5 w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {LEAVE_REASON_PRESETS.map((preset) => {
                              const isSelected = leaveReason.trim() === preset;
                              return (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() =>
                                    onChangeLeaveReason(stu.id, activeDay, preset)
                                  }
                                  className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                                    isSelected
                                      ? 'bg-amber-500 text-white border-amber-500'
                                      : 'bg-white dark:bg-slate-800 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/70 hover:bg-amber-100/70 dark:hover:bg-amber-900/50'
                                  }`}
                                >
                                  {preset}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
            </>
          )}
      </div>

      {viewMode === 'sheet' && (
        /* Exact Sheet 1 Matrix Preview matching Screenshot 1 */
        <div className="w-full min-w-0 surface-card rounded-2xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-800 dark:text-slate-100">
              ទម្រង់តារាង Google Sheet: អវត្តមានប្រចាំខែ ({monthLabel} {activeYear})
            </span>
            <span>ចុចលើប្រអប់ដើម្បីប្តូរ (ទទេ → យ → ច្ប → អច្ប)</span>
          </div>
          {/* Official Khmer Attendance Sheet Header */}
          <div className="px-4 py-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 space-y-2.5 text-slate-900 dark:text-slate-100">
            <div className="text-center space-y-0.5">
              <div className="text-sm sm:text-base font-bold tracking-wide">
                ព្រះរាជាណាចក្រកម្ពុជា
              </div>
              <div className="text-xs sm:text-sm font-bold">
                ជាតិ សាសនា ព្រះមហាក្សត្រ
              </div>
              <div
                aria-hidden="true"
                className="flex items-center justify-center gap-2 pt-1 text-[10px] text-slate-500 dark:text-slate-400"
              >
                <span className="h-px w-12 sm:w-16 bg-slate-400 dark:bg-slate-600" />
                <span>❖</span>
                <span className="h-px w-12 sm:w-16 bg-slate-400 dark:bg-slate-600" />
              </div>
            </div>

            <div className="text-xs sm:text-[13px] font-bold space-y-0.5 leading-relaxed">
              <div>{districtAdminLine}</div>
              <div>{educationOfficeLine}</div>
              <div>{schoolHeaderLine}</div>
            </div>

            <div className="text-center pt-1">
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
                បញ្ជីហៅឈ្មោះសិស្សប្រចាំខែ {monthLabel}
              </h3>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs sm:text-[13px] font-bold pt-0.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>{classHeaderDisplay}</span>
                <span>ប្រចាំខែ {monthLabel}</span>
                <span>ឆ្នាំសិក្សា {toKhmerDigits(settings.academicYear)}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  សិស្សសរុប {toKhmerDigits(pad2Stat(reportStats.totalStudents))} នាក់
                </span>
                <span>
                  ប្រុស {toKhmerDigits(pad2Stat(maleStudentsCount))} នាក់
                </span>
                <span>
                  ស្រី {toKhmerDigits(pad2Stat(reportStats.femaleStudents))} នាក់
                </span>
              </div>
            </div>
          </div>
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse text-xs text-slate-900 dark:text-slate-100">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold">
                  <th rowSpan={2} className="border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-center w-9">
                    ល.រ
                  </th>
                  <th rowSpan={2} className="border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-center w-20">
                    អត្តលេខ
                  </th>
                  <th
                    rowSpan={2}
                    className="border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-left min-w-[150px] sticky left-0 bg-slate-50 dark:bg-slate-800 z-10"
                  >
                    គោត្តនាម និងនាម
                  </th>
                  <th rowSpan={2} className="border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-center w-12">
                    ភេទ
                  </th>
                  {calendarDays.map((d) => {
                    const holiday = getHolidayByDate(
                      holidays,
                      activeYear,
                      activeMonth,
                      d.day
                    );
                    const isCustomOnly = Boolean(
                      holiday?.isCustom && !holiday.hasOfficialHoliday
                    );
                    return (
                      <th
                        key={`d-${d.day}`}
                        title={holiday?.khmerName}
                        className={`border border-slate-300 dark:border-slate-700 px-1 py-1 text-center font-mono-num min-w-[26px] ${
                          d.isSunday
                            ? 'bg-red-600 text-white'
                            : isCustomOnly
                            ? 'bg-orange-100/85 dark:bg-orange-950/60 text-orange-900 dark:text-orange-200'
                            : holiday
                            ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-900 dark:text-rose-200'
                            : ''
                        }`}
                      >
                        {d.day}
                      </th>
                    );
                  })}
                  <th rowSpan={2} className="border border-slate-300 dark:border-slate-700 w-3 bg-white dark:bg-slate-900" />
                  <th colSpan={3} className="border border-slate-300 dark:border-slate-700 px-2 py-1 text-center">
                    ចំនួនអវត្តមាន
                  </th>
                  <th rowSpan={2} className="border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-center min-w-[72px]">
                    ផ្សេងៗ
                  </th>
                </tr>
                <tr className="bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold">
                  {calendarDays.map((d) => {
                    const holiday = getHolidayByDate(
                      holidays,
                      activeYear,
                      activeMonth,
                      d.day
                    );
                    const isCustomOnly = Boolean(
                      holiday?.isCustom && !holiday.hasOfficialHoliday
                    );
                    return (
                      <th
                        key={`wk-${d.day}`}
                        title={holiday?.khmerName}
                        className={`border border-slate-300 dark:border-slate-700 px-1 py-1 text-center text-[11px] ${
                          d.isSunday
                            ? 'bg-red-600 text-white'
                            : isCustomOnly
                            ? 'bg-orange-100/85 dark:bg-orange-950/60 text-orange-900 dark:text-orange-200'
                            : holiday
                            ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-900 dark:text-rose-200'
                            : ''
                        }`}
                      >
                        {d.khmerDay}
                      </th>
                    );
                  })}
                  <th className="border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-center">ច្ប</th>
                  <th className="border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-center">អច្ប</th>
                  <th className="border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-center">សរុប</th>
                </tr>
              </thead>
              <tbody>
                {students.map((stu, idx) => {
                  const totals = computeStudentAttendanceSummary(
                    stu.id,
                    attendance,
                    calendarDays.length
                  );
                  return (
                    <tr key={stu.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-center font-mono-num">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-center font-mono-num">
                        {stu.studentCode}
                      </td>
                      <td className="border border-slate-300 dark:border-slate-700 px-2 py-1 text-left font-medium sticky left-0 bg-white dark:bg-slate-900 z-10 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <StudentAvatar
                            name={stu.name}
                            gender={stu.gender}
                            photoUrl={studentPhotos[stu.id]}
                            size="xs"
                          />
                          <span>{stu.name}</span>
                        </div>
                      </td>
                      <td className="border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-center">
                        {stu.gender}
                      </td>
                      {calendarDays.map((d) => {
                        const holiday = getHolidayByDate(
                          holidays,
                          activeYear,
                          activeMonth,
                          d.day
                        );
                        const isCustomOnly = Boolean(
                          holiday?.isCustom && !holiday.hasOfficialHoliday
                        );
                        const mark = attendance[stu.id]?.[d.day] || '';
                        const cellReason =
                          mark === 'ច្ប' ? (attendanceReasons[stu.id]?.[d.day] || '').trim() : '';
                        const nextMark: AttendanceMark =
                          mark === ''
                            ? 'យ'
                            : mark === 'យ'
                            ? 'ច្ប'
                            : mark === 'ច្ប'
                            ? 'អច្ប'
                            : '';
                        const cellTitle = [
                          holiday?.khmerName,
                          cellReason ? `មូលហេតុសុំច្បាប់៖ ${cellReason}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ');
                        return (
                          <td
                            key={d.day}
                            title={cellTitle || undefined}
                            onClick={() =>
                              !d.isSunday && onChangeMark(stu.id, d.day, nextMark)
                            }
                            className={`border border-slate-300 dark:border-slate-700 px-0.5 py-1 text-center text-[11px] font-semibold select-none relative ${
                              d.isSunday
                                ? 'bg-red-600 text-white'
                                : mark === 'យ'
                                ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 cursor-pointer'
                                : mark === 'ច្ប'
                                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 cursor-pointer'
                                : mark === 'អច្ប'
                                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 cursor-pointer'
                                : isCustomOnly
                                ? 'bg-orange-50/80 dark:bg-orange-950/40 text-orange-800 dark:text-orange-300 cursor-pointer hover:bg-orange-100/70 dark:hover:bg-orange-900/50'
                                : holiday
                                ? 'bg-rose-50/75 dark:bg-rose-950/45 text-rose-800 dark:text-rose-300 cursor-pointer hover:bg-rose-100/70 dark:hover:bg-rose-900/50'
                                : 'cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-950/50'
                            }`}
                          >
                            {d.isSunday ? '' : mark}
                            {!d.isSunday && cellReason && (
                              <span
                                aria-hidden="true"
                                className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-amber-600 dark:bg-amber-400"
                              />
                            )}
                          </td>
                        );
                      })}
                      <td className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                      <td className="border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-center font-mono-num">
                        {totals.excused}
                      </td>
                      <td className="border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-center font-mono-num">
                        {totals.unexcused}
                      </td>
                      <td className="border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-center font-mono-num font-bold">
                        {totals.totalAbsent}
                      </td>
                      <td className="border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-left text-slate-600 dark:text-slate-300">
                        {(() => {
                          const hasExcusedLeave = calendarDays.some(
                            (d) => !d.isSunday && attendance[stu.id]?.[d.day] === 'ច្ប'
                          );
                          return (
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[11px] leading-snug break-words">
                                {remarks[stu.id] || ''}
                              </span>
                              {hasExcusedLeave && (
                                <button
                                  type="button"
                                  onClick={() => setEditingLeaveStudentId(stu.id)}
                                  title="សរសេរ ឬកែមូលហេតុសុំច្បាប់"
                                  aria-label={`សរសេរមូលហេតុសុំច្បាប់របស់ ${stu.name}`}
                                  className="min-w-[26px] min-h-[26px] px-1.5 rounded-md border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 flex items-center gap-1 text-[10px] font-semibold shrink-0"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>មូលហេតុ</span>
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  );
                })}
                {/* Daily Summary Footer Row */}
                <tr className="bg-slate-50 dark:bg-slate-800 font-semibold text-slate-800 dark:text-slate-100">
                  <td colSpan={4} className="border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-center">
                    ចំនួនសិស្សមករៀនប្រចាំថ្ងៃ
                  </td>
                  {calendarDays.map((d) => {
                    const holiday = getHolidayByDate(
                      holidays,
                      activeYear,
                      activeMonth,
                      d.day
                    );
                    const isCustomOnly = Boolean(
                      holiday?.isCustom && !holiday.hasOfficialHoliday
                    );
                    const ds = computeDailyAttendanceSummary(students, attendance, d.day);
                    return (
                      <td
                        key={`sum-${d.day}`}
                        title={holiday?.khmerName}
                        className={`border border-slate-300 dark:border-slate-700 px-0.5 py-1 text-center font-mono-num text-[11px] ${
                          d.isSunday
                            ? 'bg-red-600 text-white'
                            : isCustomOnly
                            ? 'bg-orange-100/85 dark:bg-orange-950/60 text-orange-900 dark:text-orange-200'
                            : holiday
                            ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-900 dark:text-rose-200'
                            : ''
                        }`}
                      >
                        {d.isSunday ? '' : ds.present}
                      </td>
                    );
                  })}
                  <td className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                  <td className="border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-center font-mono-num">
                    {students.reduce(
                      (acc, s) =>
                        acc +
                        computeStudentAttendanceSummary(s.id, attendance, calendarDays.length)
                          .excused,
                      0
                    )}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-center font-mono-num">
                    {students.reduce(
                      (acc, s) =>
                        acc +
                        computeStudentAttendanceSummary(s.id, attendance, calendarDays.length)
                          .unexcused,
                      0
                    )}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-center font-mono-num font-bold">
                    {students.reduce(
                      (acc, s) =>
                        acc +
                        computeStudentAttendanceSummary(s.id, attendance, calendarDays.length)
                          .totalAbsent,
                      0
                    )}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-700" />
                </tr>
              </tbody>
            </table>
          </div>
          {/* Sheet Report Summary & Signature Footer */}
          <div className="px-4 py-4 sm:px-6 sm:py-5 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-4 text-xs sm:text-[13px] text-slate-900 dark:text-slate-100">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 leading-relaxed">
                <span className="inline-flex items-center gap-1.5 flex-wrap">
                  <span>-ចំនួនសិស្សក្នុងបញ្ជី</span>
                  <span className="font-mono-num font-bold">
                    {reportStats.totalStudents}
                  </span>
                  <span>នាក់</span>
                  <span className="ml-2">ស្រី</span>
                  <span className="font-mono-num font-bold">
                    {pad2Stat(reportStats.femaleStudents)}
                  </span>
                  <span>នាក់</span>
                </span>

                <span className="inline-flex items-center gap-1.5">
                  <span>-ចំនួនពេលសិស្សត្រូវមករៀន</span>
                  <span className="font-mono-num font-bold">
                    {reportStats.requiredSessions}
                  </span>
                </span>

                <span className="inline-flex items-center gap-1.5">
                  <span>-ចំនួនពេលអវត្តមាន</span>
                  <span className="font-mono-num font-bold">
                    {pad2Stat(reportStats.totalAbsences)}
                  </span>
                  <span>ដង</span>
                </span>

                <span className="inline-flex items-center gap-1.5">
                  <span>-ពេលសិស្សមករៀនពិតប្រាកដ</span>
                  <span className="font-mono-num font-bold">
                    {reportStats.actualSessions}
                  </span>
                  <span>ពេល</span>
                </span>

                <span className="inline-flex items-center gap-2">
                  <span>-ភាគរយអវត្តមាន</span>
                  <span className="inline-flex flex-col items-center leading-tight font-mono-num text-[11px] sm:text-xs">
                    <span className="px-1.5 border-b border-slate-800 dark:border-slate-300 font-semibold">
                      {pad2Stat(reportStats.totalAbsences)} × 100
                    </span>
                    <span className="px-1.5 font-semibold">
                      {reportStats.requiredSessions}
                    </span>
                  </span>
                  <span className="font-mono-num font-bold">
                    = {reportStats.absencePercent.toFixed(2)}%
                  </span>
                </span>
              </div>

              <div>
                <span className="inline-flex items-center gap-2">
                  <span>-បញ្ឈប់បញ្ជីក្នុងខែនេះនូវចំនួន</span>
                  <span className="font-mono-num font-bold">
                    {reportStats.schoolDaysCount}
                  </span>
                  <span>ពេល</span>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2 items-start">
              <div className="text-center space-y-1 sm:pt-7">
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  បានឃើញ និងឯកភាព
                </div>
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  នាយកសាលា
                </div>
              </div>

              <div className="text-center space-y-1">
                <div className="italic text-slate-800 dark:text-slate-200">
                  {officialFooterDate.lunarLine}
                </div>
                <div className="italic text-slate-800 dark:text-slate-200">
                  {locationSolarLine}
                </div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 pt-0.5">
                  គ្រូបន្ទុកថ្នាក់
                </div>
                {settings.teacherName?.trim() && (
                  <div className="font-bold text-slate-900 dark:text-slate-100 pt-10">
                    {settings.teacherName.trim()}
                  </div>
                )}
              </div>
            </div>
          </div>
          {monthHolidays.length > 0 && (
            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-700 bg-rose-50/50 dark:bg-rose-950/35 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-rose-900 dark:text-rose-200">
              <span className="font-bold">ថ្ងៃឈប់សម្រាកប្រចាំខែ{monthLabel}៖</span>
              {monthHolidays.map((h) => (
                <span key={h.date} className="font-medium">
                  <span className="font-mono-num font-bold">ទី {h.day}</span> — {h.khmerName}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Full-screen Slide-over Calendar Screen from Right Edge */}
      {isCalendarMounted && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ប្រតិទិន"
          className={`fixed inset-0 z-[45] app-canvas overflow-y-auto overscroll-contain transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isCalendarVisible ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <div className="w-full max-w-2xl mx-auto px-3.5 sm:px-6 pt-3.5 pb-8 sm:py-6 min-h-full">
            <AttendanceCalendarView
              user={user}
              isLoggingIn={isLoggingIn}
              activeYear={activeYear}
              activeMonth={activeMonth}
              activeDay={activeDay}
              customEntries={customEntries}
              isSavingCustom={isSavingCustomHoliday}
              deletingCustomId={deletingCustomId}
              customError={customHolidayError}
              onSignIn={onSignIn}
              onClearCustomError={() => setCustomHolidayError(null)}
              onAddCustomHoliday={handleAddCustomHoliday}
              onDeleteCustomHoliday={handleDeleteCustomHoliday}
              onSelectDate={(yr, mo, dy) => {
                if (yr !== activeYear || mo !== activeMonth) {
                  pendingSelectDayRef.current = dy;
                  onChangeMonthYear(mo, yr);
                } else {
                  setSelectedDay(dy);
                }
              }}
              onOpenMonthPicker={openMonthPickerModal}
              onOpenAnnualHolidays={() => setShowAnnualHolidays(true)}
              onBack={closeCalendarDrawer}
            />
          </div>
        </div>
      )}

      {/* Month & Year Picker Bottom-Sheet Modal */}
      {showMonthModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ជ្រើសរើសខែ"
          onClick={() => setShowMonthModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden p-5 space-y-4"
          >
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto -mt-1" />

            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                ជ្រើសរើសខែ និងឆ្នាំ
              </h3>
              <button
                type="button"
                onClick={() => setShowMonthModal(false)}
                aria-label="បិទ"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* Year Stepper */}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setDraftYear((y) => y - 1)}
                aria-label="ឆ្នាំមុន"
                className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4.5 h-4.5" />
              </button>
              <div className="text-base font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {draftYear}
              </div>
              <button
                type="button"
                onClick={() => setDraftYear((y) => y + 1)}
                aria-label="ឆ្នាំបន្ទាប់"
                className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* 3x4 Khmer Month Grid */}
            <div className="grid grid-cols-3 gap-2">
              {KHMER_MONTHS.map((m) => {
                const isSelected =
                  draftMonthSelection.month === m.value &&
                  draftMonthSelection.year === draftYear;
                return (
                  <button
                    key={m.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      setDraftMonthSelection({ month: m.value, year: draftYear })
                    }
                    className={`min-h-[44px] px-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all active:scale-95 cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-600 font-bold shadow-xs'
                        : 'bg-white dark:bg-slate-800/90 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-500'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleConfirmMonthModal}
              className="btn-primary w-full min-h-[46px] rounded-xl text-sm font-bold cursor-pointer"
            >
              យល់ព្រម
            </button>
          </div>
        </div>
      )}

      <AnnualHolidaysModal
        open={showAnnualHolidays}
        user={user}
        isLoggingIn={isLoggingIn}
        year={activeYear}
        activeMonth={activeMonth}
        activeDay={activeDay}
        holidays={holidays}
        customEntries={customEntries}
        isLoading={isLoadingHolidays}
        isSavingCustom={isSavingCustomHoliday}
        deletingCustomId={deletingCustomId}
        customError={customHolidayError}
        onSignIn={onSignIn}
        onRefresh={handleRefreshHolidays}
        onClearCustomError={() => setCustomHolidayError(null)}
        onAddCustomHoliday={handleAddCustomHoliday}
        onDeleteCustomHoliday={handleDeleteCustomHoliday}
        onSelectHolidayDate={(month, day) => {
          if (month !== activeMonth) {
            pendingSelectDayRef.current = day;
            onChangeMonthYear(month, activeYear);
          } else {
            setSelectedDay(day);
          }
        }}
        onClose={() => setShowAnnualHolidays(false)}
      />

      {/* Leave Reason Editor Modal (accessible from Sheet Table view) */}
      {editingLeaveStudentId &&
        (() => {
          const targetStudent = students.find((s) => s.id === editingLeaveStudentId);
          if (!targetStudent) return null;
          const leaveDays = calendarDays.filter(
            (d) => !d.isSunday && attendance[targetStudent.id]?.[d.day] === 'ច្ប'
          );
          return (
            <div
              className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="leave-reason-modal-title"
            >
              <div className="w-full sm:max-w-lg max-h-[88vh] flex flex-col bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden">
                <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <StudentAvatar
                      name={targetStudent.name}
                      gender={targetStudent.gender}
                      photoUrl={studentPhotos[targetStudent.id]}
                      size="md"
                    />
                    <div className="min-w-0">
                      <h3
                        id="leave-reason-modal-title"
                        className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate"
                      >
                        មូលហេតុសុំច្បាប់ — {targetStudent.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        ខែ{monthLabel} {activeYear} · ចំនួន {leaveDays.length} ថ្ងៃសុំច្បាប់ (ច្ប)
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingLeaveStudentId(null)}
                    aria-label="បិទផ្ទាំងមូលហេតុសុំច្បាប់"
                    className="min-w-[38px] min-h-[38px] -mr-1 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="overflow-y-auto p-4 sm:p-5 space-y-3 flex-1">
                  {leaveDays.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4">
                      មិនមានថ្ងៃសុំច្បាប់ (ច្ប) ក្នុងខែនេះទេ។
                    </p>
                  ) : (
                    leaveDays.map((d) => {
                      const val = attendanceReasons[targetStudent.id]?.[d.day] || '';
                      return (
                        <div
                          key={d.day}
                          className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/35 p-3 space-y-2"
                        >
                          <div className="text-xs font-bold text-amber-950 dark:text-amber-200 font-mono-num">
                            ថ្ងៃ{d.khmerDay} ទី {d.day} {monthLabel} {activeYear}
                          </div>
                          <input
                            type="text"
                            value={val}
                            maxLength={120}
                            onChange={(e) =>
                              onChangeLeaveReason(targetStudent.id, d.day, e.target.value)
                            }
                            placeholder="សរសេរមូលហេតុសុំច្បាប់..."
                            className="w-full min-h-[40px] px-3 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {LEAVE_REASON_PRESETS.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() =>
                                  onChangeLeaveReason(targetStudent.id, d.day, preset)
                                }
                                className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                                  val.trim() === preset
                                    ? 'bg-amber-500 text-white border-amber-500'
                                    : 'bg-white dark:bg-slate-800 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/70 hover:bg-amber-100/70 dark:hover:bg-amber-900/50'
                                }`}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex justify-end shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditingLeaveStudentId(null)}
                    className="btn-primary min-h-[40px] px-4 rounded-xl text-xs font-semibold"
                  >
                    រួចរាល់
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
};
