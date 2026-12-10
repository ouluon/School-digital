import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  ChevronDown,
  ChevronLeft,
  Edit3,
  Lock,
  MessageSquare,
  MoreVertical,
  Pencil,
  Phone,
  Plus,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  ACADEMIC_MONTHLY_SUBJECTS,
  KHMER_MONTHS,
  MONTHLY_SUBJECT_GROUPS,
  Student,
} from '../types/gradebook';
import {
  computeLetterGrade,
  getDaysInMonth,
  getMonthCalendarDays,
} from '../utils/calculations';
import { toKhmerDigits } from '../utils/khmerCalendar';
import {
  ResolvedClassStudent,
  ResolvedClassSummary,
  SchoolClassRecord,
} from '../services/principalPortal';
import { StudentAvatar } from './StudentAvatar';

export type ClassDetailSubTab = 'students' | 'attendance' | 'scores' | 'info';

interface PrincipalClassDetailViewProps {
  summary: ResolvedClassSummary;
  onBack: () => void;
  onOpenAddStudent: (classId: string) => void;
  onOpenEditStudent: (student: ResolvedClassStudent) => void;
  onOpenTransferStudent: (student: ResolvedClassStudent) => void;
  onOpenRemoveStudent: (student: ResolvedClassStudent) => void;
  onOpenEditClass: (cls: SchoolClassRecord) => void;
  onOpenAssignTeacher: (cls: SchoolClassRecord) => void;
  onToggleClassStatus: (cls: SchoolClassRecord) => Promise<void>;
  onDeleteClass: (cls: SchoolClassRecord) => Promise<void>;
  onNotifyTeacher: (teacherUid: string, teacherName: string, email?: string) => void;
}

function renderProgressRing(
  percent: number,
  size = 60,
  stroke = 5.5,
  colorClass = 'text-emerald-500'
) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg className="-rotate-90" width={size} height={size}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-slate-100 dark:text-slate-800"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={colorClass}
        />
      </svg>
      <span className="absolute text-xs font-bold font-mono-num text-slate-900 dark:text-slate-100">
        {clamped}%
      </span>
    </div>
  );
}

function getGradeBadgeTone(grade: string | null): string {
  if (grade === 'A') return 'bg-emerald-500 text-white';
  if (grade === 'B') return 'bg-blue-600 text-white';
  if (grade === 'C') return 'bg-amber-500 text-white';
  if (grade === 'D' || grade === 'E') return 'bg-orange-500 text-white';
  if (grade === 'F') return 'bg-rose-500 text-white';
  return 'bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-300';
}

export const PrincipalClassDetailView: React.FC<PrincipalClassDetailViewProps> = ({
  summary,
  onBack,
  onOpenAddStudent,
  onOpenEditStudent,
  onOpenTransferStudent,
  onOpenRemoveStudent,
  onOpenEditClass,
  onOpenAssignTeacher,
  onToggleClassStatus,
  onDeleteClass,
  onNotifyTeacher,
}) => {
  const { classRecord, teacher, students } = summary;
  const [subTab, setSubTab] = useState<ClassDetailSubTab>('students');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [confirmDeleteClass, setConfirmDeleteClass] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  // Attendance subtab state
  const [attYearStr, attMonthStr] = summary.activeAttendanceMonthKey.split('-');
  const attYear = Number(attYearStr) || new Date().getFullYear();
  const attMonth = Number(attMonthStr) || new Date().getMonth() + 1;
  const attMonthLabel =
    KHMER_MONTHS.find((m) => m.value === attMonth)?.label || `${attMonth}`;
  const calendarDays = useMemo(
    () => getMonthCalendarDays(attYear, attMonth),
    [attYear, attMonth]
  );
  const [selectedDay, setSelectedDay] = useState<number>(() => {
    const today = new Date();
    if (today.getFullYear() === attYear && today.getMonth() + 1 === attMonth) {
      return today.getDate();
    }
    return 1;
  });

  // Scores subtab state
  const [scoresYearStr, scoresMonthStr] = summary.activeScoresMonthKey.split('-');
  const scoresYear = Number(scoresYearStr) || new Date().getFullYear();
  const scoresMonth = Number(scoresMonthStr) || new Date().getMonth() + 1;
  const scoresMonthLabel =
    KHMER_MONTHS.find((m) => m.value === scoresMonth)?.label || `${scoresMonth}`;
  const [selectedSubjectKey, setSelectedSubjectKey] = useState<string>('average');

  const subjectOptions = useMemo(() => {
    const list: Array<{ key: string; label: string }> = [
      { key: 'average', label: `ខែ${scoresMonthLabel} · មធ្យមភាគទូទៅ` },
    ];
    for (const grp of MONTHLY_SUBJECT_GROUPS) {
      for (const sub of grp.subjects) {
        if (grp.standalone) {
          list.push({
            key: sub.key,
            label: `ខែ${scoresMonthLabel} · ${sub.label}`,
          });
        } else {
          list.push({
            key: sub.key,
            label: `ខែ${scoresMonthLabel} · ${grp.label} › ${sub.label}`,
          });
        }
      }
    }
    return list;
  }, [scoresMonthLabel]);

  // Compute monthly attendance stats across this class
  const monthlyAttStats = useMemo(() => {
    const daysCount = getDaysInMonth(attYear, attMonth);
    const activeSchoolDays = calendarDays.filter((d) => !d.isSunday).length;
    const totalStudents = students.length;

    let totalExcused = 0;
    let totalUnexcused = 0;
    let totalPresent = 0;
    const recordedDaysSet = new Set<number>();

    for (const stu of students) {
      const mData = stu.attendanceByMonth[summary.activeAttendanceMonthKey] || {};
      totalExcused += stu.monthExcusedCount;
      totalUnexcused += stu.monthUnexcusedCount;
      for (const [dayKey, mark] of Object.entries(mData)) {
        if (mark) recordedDaysSet.add(Number(dayKey));
      }
    }

    const effectiveDays = Math.max(recordedDaysSet.size, activeSchoolDays > 0 && summary.todayAttendanceRecorded ? 1 : 0);
    const possibleMarks = totalStudents * (recordedDaysSet.size || activeSchoolDays || 1);
    totalPresent = Math.max(0, possibleMarks - totalExcused - totalUnexcused);
    const percent =
      possibleMarks > 0 && (recordedDaysSet.size > 0 || summary.todayAttendanceRecorded)
        ? Math.round((totalPresent / possibleMarks) * 100)
        : 0;

    // Follow-up list: students with any absence in the active month
    const followUpStudents = students
      .filter((s) => s.monthExcusedCount + s.monthUnexcusedCount > 0)
      .sort(
        (a, b) =>
          b.monthUnexcusedCount * 3 +
          b.monthExcusedCount -
          (a.monthUnexcusedCount * 3 + a.monthExcusedCount)
      );

    // Selected day breakdown
    let dayPresent = 0;
    let dayExcused = 0;
    let dayUnexcused = 0;
    for (const stu of students) {
      const m =
        stu.attendanceByMonth[summary.activeAttendanceMonthKey]?.[selectedDay] || '';
      if (m === 'ច្ប') dayExcused++;
      else if (m === 'អច្ប') dayUnexcused++;
      else dayPresent++;
    }

    return {
      percent,
      recordedDaysCount: effectiveDays,
      totalPresent,
      totalExcused,
      totalUnexcused,
      followUpStudents,
      dayPresent,
      dayExcused,
      dayUnexcused,
      daysCount,
    };
  }, [
    attYear,
    attMonth,
    calendarDays,
    students,
    summary.activeAttendanceMonthKey,
    summary.todayAttendanceRecorded,
    selectedDay,
  ]);

  // Compute score subtab values
  const scoreViewStats = useMemo(() => {
    const rows = students.map((stu) => {
      const val =
        selectedSubjectKey === 'average'
          ? stu.averageScore
          : typeof stu.scoreMap[selectedSubjectKey] === 'number'
          ? stu.scoreMap[selectedSubjectKey]
          : null;
      const grade = val !== null ? computeLetterGrade(val, 10) : null;
      return {
        student: stu,
        score: val,
        grade,
      };
    });

    const validScores = rows
      .map((r) => r.score)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const avg =
      validScores.length > 0
        ? validScores.reduce((a, b) => a + b, 0) / validScores.length
        : null;
    const max = validScores.length > 0 ? Math.max(...validScores) : null;
    const min = validScores.length > 0 ? Math.min(...validScores) : null;

    return {
      rows,
      enteredCount: validScores.length,
      avg,
      max,
      min,
    };
  }, [students, selectedSubjectKey]);

  const teacherDisplay =
    teacher?.displayName || classRecord.teacherName || 'មិនទាន់កំណត់គ្រូបន្ទុក';
  const teacherInitial = teacherDisplay.trim().charAt(0).toUpperCase() || 'គ';

  const handleToggleStatus = async () => {
    setBusyAction(true);
    try {
      await onToggleClassStatus(classRecord);
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmDeleteClass = async () => {
    setBusyAction(true);
    try {
      await onDeleteClass(classRecord);
    } finally {
      setBusyAction(false);
      setConfirmDeleteClass(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Detail Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="ត្រឡប់ទៅបញ្ជីថ្នាក់"
            className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-xs shrink-0 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
                {classRecord.name}
              </h1>
              {classRecord.status === 'closed' && (
                <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  បានបិទ
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
              ឆ្នាំសិក្សា {toKhmerDigits(classRecord.academicYear)}
            </p>
          </div>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setHeaderMenuOpen((v) => !v)}
            aria-label="ជម្រើសថ្នាក់"
            className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <MoreVertical className="w-4.5 h-4.5" />
          </button>
          {headerMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-48 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-30">
              <button
                type="button"
                onClick={() => {
                  setHeaderMenuOpen(false);
                  onOpenEditClass(classRecord);
                }}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>កែព័ត៌មានថ្នាក់</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHeaderMenuOpen(false);
                  onOpenAssignTeacher(classRecord);
                }}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>ប្តូរគ្រូបន្ទុក</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHeaderMenuOpen(false);
                  setSubTab('info');
                }}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>បិទ ឬលុបថ្នាក់</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Summary Hero Card (Homeroom Teacher + 4 Mini KPIs) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-100 dark:border-indigo-800/60 text-indigo-700 dark:text-indigo-300 font-bold flex items-center justify-center text-sm shrink-0">
              {teacherInitial}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                គ្រូបន្ទុកថ្នាក់
              </div>
              <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {teacherDisplay}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {teacher ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpenAssignTeacher(classRecord)}
                  title="ប្តូរគ្រូបន្ទុក"
                  className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onNotifyTeacher(teacher.uid, teacher.displayName, teacher.email)
                  }
                  title="ផ្ញើសារ ឬចាត់ការងារជូនគ្រូ"
                  className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 flex items-center justify-center cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAssignTeacher(classRecord)}
                className="min-h-[36px] px-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-bold cursor-pointer"
              >
                + កំណត់គ្រូ
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-center">
          <div>
            <div className="text-base sm:text-lg font-bold font-mono-num text-slate-900 dark:text-slate-100">
              {summary.totalStudents}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              សិស្ស
            </div>
          </div>
          <div>
            <div className="text-base sm:text-lg font-bold font-mono-num text-slate-900 dark:text-slate-100">
              {summary.femaleStudents} / {summary.maleStudents}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              ស្រី / ប្រុស
            </div>
          </div>
          <div>
            <div
              className={`text-base sm:text-lg font-bold font-mono-num ${
                summary.todayAttendanceRecorded
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {summary.todayAttendanceRecorded
                ? `${summary.todayPresentPercent}%`
                : '0%'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              វត្តមានថ្ងៃនេះ
            </div>
          </div>
          <div>
            <div className="text-base sm:text-lg font-bold font-mono-num text-blue-600 dark:text-blue-400">
              {summary.scoredStudentCount}/{summary.totalStudents}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              ពិន្ទុខែ
            </div>
          </div>
        </div>
      </div>

      {/* 4 Subtabs Strip */}
      <div className="p-1 rounded-2xl bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 grid grid-cols-4 gap-1">
        {(
          [
            {
              key: 'students',
              label: 'សិស្ស',
              activeCls:
                'bg-blue-100/95 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200 ring-1 ring-blue-300/90 dark:ring-blue-700/80 shadow-xs',
            },
            {
              key: 'attendance',
              label: 'វត្តមាន',
              activeCls:
                'bg-sky-100/95 dark:bg-sky-900/60 text-sky-800 dark:text-sky-200 ring-1 ring-sky-300/90 dark:ring-sky-700/80 shadow-xs',
            },
            {
              key: 'scores',
              label: 'ពិន្ទុ',
              activeCls:
                'bg-emerald-100/95 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 ring-1 ring-emerald-300/90 dark:ring-emerald-700/80 shadow-xs',
            },
            {
              key: 'info',
              label: 'ព័ត៌មាន',
              activeCls:
                'bg-indigo-100/95 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 ring-1 ring-indigo-300/90 dark:ring-indigo-700/80 shadow-xs',
            },
          ] as Array<{ key: ClassDetailSubTab; label: string; activeCls: string }>
        ).map((tab) => {
          const active = subTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSubTab(tab.key)}
              className={`min-h-[38px] px-2 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
                active
                  ? tab.activeCls
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* SUBTAB 1: STUDENTS */}
      {subTab === 'students' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
              សិស្ស {toKhmerDigits(students.length)} នាក់
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenAddStudent(classRecord.id)}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>នាំចូល</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAddStudent(classRecord.id)}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>បន្ថែម</span>
              </button>
            </div>
          </div>

          {students.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-3">
              <Users className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                មិនទាន់មានទិន្នន័យសិស្ស
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                បន្ថែមសិស្សម្នាក់ៗ ឬនាំចូលបញ្ជីសិស្សពីឯកសារ Excel សម្រាប់ថ្នាក់នេះ
              </p>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {students.map((stu) => {
                const attTag = !summary.todayAttendanceRecorded
                  ? {
                      label: 'មិនទាន់ចុះ',
                      cls: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400',
                    }
                  : stu.todayAttendance === 'អច្ប'
                  ? {
                      label: 'អត់ច្បាប់',
                      cls: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300',
                    }
                  : stu.todayAttendance === 'យ'
                  ? {
                      label: 'យឺត',
                      cls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300',
                    }
                  : stu.todayAttendance === 'ច្ប'
                  ? {
                      label: 'ច្បាប់',
                      cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
                    }
                  : {
                      label: 'មករៀន',
                      cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
                    };

                const menuOpen = openRowMenuId === stu.id;

                return (
                  <div
                    key={stu.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 relative"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <StudentAvatar
                        name={stu.name}
                        gender={stu.gender}
                        photoUrl={stu.photoDataUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {stu.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono-num">
                          {stu.gender} · មធ្យម{' '}
                          {stu.averageScore !== null
                            ? stu.averageScore.toFixed(1)
                            : '—'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${attTag.cls}`}
                      >
                        {attTag.label}
                      </span>

                      <div className="relative">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenRowMenuId(menuOpen ? null : stu.id)
                          }
                          aria-label={`ជម្រើសសម្រាប់ ${stu.name}`}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                        {menuOpen && (
                          <div className="absolute right-0 mt-1 w-44 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1 z-30">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                onOpenEditStudent(stu);
                              }}
                              className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>កែព័ត៌មាន</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                onOpenTransferStudent(stu);
                              }}
                              className="w-full px-3 py-2 text-left text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 flex items-center gap-2 cursor-pointer"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                              <span>ផ្ទេរថ្នាក់</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                onOpenRemoveStudent(stu);
                              }}
                              className="w-full px-3 py-2 text-left text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>លុបចេញពីថ្នាក់</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: ATTENDANCE */}
      {subTab === 'attendance' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-4">
            <div className="flex items-center gap-4">
              {renderProgressRing(
                monthlyAttStats.percent,
                64,
                6,
                monthlyAttStats.percent >= 85
                  ? 'text-emerald-500'
                  : 'text-amber-500'
              )}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  វត្តមានខែ{attMonthLabel} {attYear}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  បានចុះ៖ {toKhmerDigits(monthlyAttStats.recordedDaysCount)} ថ្ងៃ
                </div>
                <div className="grid grid-cols-3 gap-2 mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="text-sm font-bold font-mono-num text-emerald-600 dark:text-emerald-400">
                      {monthlyAttStats.dayPresent}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      មករៀន
                    </div>
                  </div>
                  <div>
                    <div className="text-sm font-bold font-mono-num text-amber-600 dark:text-amber-400">
                      {monthlyAttStats.dayExcused}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      ច្បាប់
                    </div>
                  </div>
                  <div>
                    <div className="text-sm font-bold font-mono-num text-rose-600 dark:text-rose-400">
                      {monthlyAttStats.dayUnexcused}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      អត់ច្បាប់
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Horizontal Day Selector Strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {calendarDays.map((cd) => {
                const active = cd.day === selectedDay;
                return (
                  <button
                    key={cd.day}
                    type="button"
                    onClick={() => setSelectedDay(cd.day)}
                    className={`min-w-[44px] py-2 rounded-xl flex flex-col items-center justify-center transition-all shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#0F4C81] text-white shadow-xs'
                        : cd.isSunday
                        ? 'bg-rose-50/70 dark:bg-rose-950/30 text-rose-500 dark:text-rose-400'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <span className="text-[10px] opacity-80">{cd.khmerDay}</span>
                    <span className="text-xs font-bold font-mono-num mt-0.5">
                      {cd.day}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Students to follow up */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-400">
              សិស្សត្រូវតាមដាន
            </h3>
            {monthlyAttStats.followUpStudents.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                មិនមានសិស្សអវត្តមាននៅក្នុងខែ{attMonthLabel}នេះទេ។
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {monthlyAttStats.followUpStudents.map((stu) => {
                  const isWatch = stu.monthUnexcusedCount > 0;
                  return (
                    <div
                      key={stu.id}
                      className="px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <StudentAvatar
                          name={stu.name}
                          gender={stu.gender}
                          photoUrl={stu.photoDataUrl}
                          size="md"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {stu.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                            ច្បាប់ {toKhmerDigits(stu.monthExcusedCount)} · អត់ច្បាប់{' '}
                            {toKhmerDigits(stu.monthUnexcusedCount)}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                          isWatch
                            ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                            : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {isWatch
                          ? `អត់ច្បាប់ ${toKhmerDigits(stu.monthUnexcusedCount)}`
                          : `ច្បាប់ ${toKhmerDigits(stu.monthExcusedCount)}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: SCORES (Read-Only) */}
      {subTab === 'scores' && (
        <div className="space-y-4">
          {/* Subject Dropdown Selector */}
          <div className="relative">
            <select
              value={selectedSubjectKey}
              onChange={(e) => setSelectedSubjectKey(e.target.value)}
              className="w-full min-h-[44px] pl-4 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-bold text-[#0F4C81] dark:text-blue-300 appearance-none shadow-xs focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
            >
              {subjectOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* 4 Summary Tiles */}
          <div className="grid grid-cols-4 gap-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 text-center shadow-xs">
            <div>
              <div className="text-base sm:text-lg font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {scoreViewStats.avg !== null ? scoreViewStats.avg.toFixed(1) : '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                មធ្យម
              </div>
            </div>
            <div>
              <div className="text-base sm:text-lg font-bold font-mono-num text-emerald-600 dark:text-emerald-400">
                {scoreViewStats.max !== null ? scoreViewStats.max.toFixed(1) : '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                ខ្ពស់បំផុត
              </div>
            </div>
            <div>
              <div className="text-base sm:text-lg font-bold font-mono-num text-amber-600 dark:text-amber-400">
                {scoreViewStats.min !== null ? scoreViewStats.min.toFixed(1) : '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                ទាបបំផុត
              </div>
            </div>
            <div>
              <div className="text-base sm:text-lg font-bold font-mono-num text-blue-600 dark:text-blue-400">
                {scoreViewStats.enteredCount}/{students.length}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                បានបញ្ចូល
              </div>
            </div>
          </div>

          {/* Read-Only Student Scores */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                ពិន្ទុសិស្ស
              </h3>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <Lock className="w-3 h-3" />
                <span>មើលបានតែប៉ុណ្ណោះ</span>
              </span>
            </div>

            {students.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
                មិនទាន់មានទិន្នន័យសិស្ស
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {scoreViewStats.rows.map(({ student, score, grade }) => (
                  <div
                    key={student.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <StudentAvatar
                        name={student.name}
                        gender={student.gender}
                        photoUrl={student.photoDataUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {student.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {student.gender}
                        </div>
                      </div>
                    </div>

                    <div className="relative shrink-0">
                      <div className="min-w-[56px] h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 flex items-center justify-center text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                        {score !== null
                          ? Number.isInteger(score)
                            ? score
                            : score.toFixed(1)
                          : '—'}
                      </div>
                      {grade && (
                        <span
                          className={`absolute -top-1.5 -right-1.5 w-4.5 h-4.5 rounded-full text-[10px] font-bold flex items-center justify-center shadow-xs ${getGradeBadgeTone(
                            grade
                          )}`}
                        >
                          {grade}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 4: INFO */}
      {subTab === 'info' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            <div className="px-4 py-3.5 flex items-center justify-between text-sm">
              <span className="text-slate-500 dark:text-slate-400">ឈ្មោះថ្នាក់</span>
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {classRecord.name}
              </span>
            </div>
            <div className="px-4 py-3.5 flex items-center justify-between text-sm">
              <span className="text-slate-500 dark:text-slate-400">កម្រិត</span>
              <span className="font-bold text-slate-900 dark:text-slate-100">
                ទី {toKhmerDigits(classRecord.gradeLevel)}
              </span>
            </div>
            <div className="px-4 py-3.5 flex items-center justify-between text-sm">
              <span className="text-slate-500 dark:text-slate-400">ឆ្នាំសិក្សា</span>
              <span className="font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {classRecord.academicYear}
              </span>
            </div>
            <div className="px-4 py-3.5 flex items-center justify-between text-sm">
              <span className="text-slate-500 dark:text-slate-400">គ្រូបន្ទុក</span>
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {teacherDisplay}
              </span>
            </div>
            <div className="px-4 py-3.5 flex items-center justify-between text-sm">
              <span className="text-slate-500 dark:text-slate-400">វេនសិក្សា</span>
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {classRecord.shift || 'វេនព្រឹក 07:00 - 11:00'}
              </span>
            </div>
            <div className="px-4 py-3.5 flex items-center justify-between text-sm">
              <span className="text-slate-500 dark:text-slate-400">ចំនួនសិស្ស</span>
              <span className="font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {toKhmerDigits(summary.totalStudents)} នាក់ (ស្រី{' '}
                {toKhmerDigits(summary.femaleStudents)})
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onOpenEditClass(classRecord)}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Edit3 className="w-4 h-4" />
              <span>កែព័ត៌មាន</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenAssignTeacher(classRecord)}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-bold text-[#0F4C81] dark:text-blue-300 hover:bg-blue-50/60 dark:hover:bg-blue-950/40 flex items-center justify-center gap-2 cursor-pointer"
            >
              <ArrowRightLeft className="w-4 h-4" />
              <span>ប្តូរគ្រូបន្ទុក</span>
            </button>
          </div>

          {/* Danger Zone */}
          <div className="p-4 rounded-2xl border border-rose-200/90 dark:border-rose-900/70 bg-rose-50/50 dark:bg-rose-950/20 space-y-3">
            <div>
              <div className="text-sm font-bold text-rose-700 dark:text-rose-300">
                តំបន់គ្រោះថ្នាក់
              </div>
              <p className="text-xs text-rose-600/90 dark:text-rose-400 mt-0.5">
                បិទថ្នាក់ពេលបញ្ចប់ឆ្នាំសិក្សា ឬលុបបើបង្កើតខុស
              </p>
            </div>

            {!confirmDeleteClass ? (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleToggleStatus()}
                  disabled={busyAction}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                >
                  {classRecord.status === 'closed' ? 'បើកថ្នាក់ឡើងវិញ' : 'បិទថ្នាក់'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteClass(true)}
                  disabled={busyAction}
                  className="min-h-[42px] px-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>លុបថ្នាក់</span>
                </button>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 space-y-2.5">
                <div className="flex items-start gap-2 text-xs font-medium text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    តើអ្នកពិតជាចង់លុប {classRecord.name} ចេញពីប្រព័ន្ធមែនទេ?
                  </span>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteClass(false)}
                    disabled={busyAction}
                    className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    បោះបង់
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmDeleteClass()}
                    disabled={busyAction}
                    className="min-h-[36px] px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                  >
                    {busyAction ? 'កំពុងលុប...' : 'បញ្ជាក់ការលុប'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
