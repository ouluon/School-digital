import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Loader2,
  PenLine,
  Stamp,
  Trash2,
} from 'lucide-react';
import { ReportApprovalProvider } from '../contexts/ReportApprovalContext';
import { useUserProfileContext } from '../contexts/UserProfileContext';
import { SchoolRecord, TeacherDirectoryEntry } from '../services/adminPortal';
import {
  SchoolClassRecord,
  SchoolStudentRecord,
  TeacherGradebookSnapshot,
  loadTeacherStudentPhotos,
} from '../services/principalPortal';
import {
  REPORT_TYPE_META,
  ReportApprovalCategory,
  ReportApprovalRecord,
  ReportApprovalType,
  buildReportApprovalId,
  getReportTypeMeta,
  saveSchoolPrincipalStampConfig,
  signReportAsPrincipal,
  subscribeSchoolPrincipalStampConfig,
  unsignReportAsPrincipal,
} from '../services/reportApprovals';
import { StudentPhotosMap } from '../services/studentPhotos';
import { UserProfileData } from '../services/userProfile';
import {
  AttendanceByMonth,
  ClassSettings,
  DEFAULT_ACADEMIC_YEAR,
  DEFAULT_SEMESTER_1_MONTHS,
  DEFAULT_SEMESTER_2_MONTHS,
  DomainGradesByTerm,
  KHMER_MONTHS,
  MonthlyScoresByMonth,
  RemarksMap,
  ScoreMap,
  Student,
  getMonthKey,
} from '../types/gradebook';
import { getCalendarYearForAcademicMonth } from '../utils/calculations';
import { toKhmerDigits } from '../utils/khmerCalendar';
import { AttendanceReportView } from './AttendanceReportView';
import { MoreTab } from './MoreTab';
import { ScoreSheetReportView } from './ScoreSheetReportView';
import {
  DEFAULT_PRINCIPAL_SIGNATURE_STAMP_CONFIG,
  PrincipalSignatureStampConfig,
  loadPrincipalSignatureStampConfig,
  savePrincipalSignatureStampConfig,
} from './SignatureStampPositionControls';
import { StudyTrackingBookView } from './StudyTrackingBookView';

interface PrincipalReportApprovalViewProps {
  user: User;
  userProfile: UserProfileData | null;
  school: SchoolRecord;
  classes: SchoolClassRecord[];
  principalStudents: SchoolStudentRecord[];
  teachers: TeacherDirectoryEntry[];
  gradebooksByTeacher: Record<string, TeacherGradebookSnapshot>;
  reportApprovals: ReportApprovalRecord[];
  onApprovalChanged: (next: ReportApprovalRecord) => void;
  onShowToast: (text: string) => void;
}

function formatIsoDateKhmer(isoDate?: string, fallbackMs?: number): string {
  if (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const [y, m, d] = isoDate.split('-');
    return toKhmerDigits(`${d}/${m}/${y}`);
  }
  if (fallbackMs && Number.isFinite(fallbackMs)) {
    const dt = new Date(fallbackMs);
    if (!Number.isNaN(dt.getTime())) {
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      return toKhmerDigits(`${d}/${m}/${y}`);
    }
  }
  return '—';
}

function formatClassLabel(className?: string): string {
  const clean = (className || '').trim();
  if (!clean) return '—';
  return clean.replace(/^ថ្នាក់ទី\s*/i, '').replace(/^ថ្នាក់\s*/i, '');
}

function getMonthLabelKhmer(month: number): string {
  return KHMER_MONTHS.find((m) => m.value === month)?.label || String(month);
}

const ACADEMIC_MONTH_ORDER = [11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function getAcademicMonthsOrdered() {
  return ACADEMIC_MONTH_ORDER.map((value) => ({
    value,
    label: KHMER_MONTHS.find((m) => m.value === value)?.label || String(value),
  }));
}

function getAcademicYearOptionsFromData(classes: SchoolClassRecord[]): string[] {
  const set = new Set<string>();
  classes.forEach((c) => {
    if (c.academicYear) set.add(c.academicYear);
  });
  set.add(DEFAULT_ACADEMIC_YEAR);
  return Array.from(set);
}

interface TeacherReportBundle {
  settings: ClassSettings;
  students: Student[];
  studentPhotos: StudentPhotosMap;
  monthlyScoresByMonth: MonthlyScoresByMonth;
  semester1Scores: ScoreMap;
  semester2Scores: ScoreMap;
  annualScores: ScoreMap;
  domainGradesByTerm: DomainGradesByTerm;
  attendanceByMonth: AttendanceByMonth;
  remarks: RemarksMap;
  teacherDisplayName: string;
  teacherUid: string;
}

/**
 * Builds the exact same props that the teacher's dashboard passes into
 * MoreTab (ranking / honor), ScoreSheetReportView, AttendanceReportView,
 * and StudyTrackingBookView so the Principal sees the identical document.
 */
const APPROVAL_ACTION_TIMEOUT_MS = 15000;

function withTimeout<T>(
  promise: Promise<T>,
  ms = APPROVAL_ACTION_TIMEOUT_MS,
  message = 'ការភ្ជាប់អ៊ីនធឺណិតយឺត សូមព្យាយាមម្តងទៀត។'
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(message));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function buildTeacherReportBundle(params: {
  classRecord: SchoolClassRecord;
  school: SchoolRecord;
  teachers: TeacherDirectoryEntry[];
  principalStudents: SchoolStudentRecord[];
  gradebooksByTeacher: Record<string, TeacherGradebookSnapshot>;
  lazyPhotosByTeacher?: Record<string, StudentPhotosMap>;
  selectedYear: number;
  selectedMonth: number;
}): TeacherReportBundle {
  const {
    classRecord,
    school,
    teachers,
    principalStudents,
    gradebooksByTeacher,
    lazyPhotosByTeacher,
    selectedYear,
    selectedMonth,
  } = params;

  const teacher = teachers.find((t) => t.uid === classRecord.teacherUid) || null;
  const snap = classRecord.teacherUid
    ? gradebooksByTeacher[classRecord.teacherUid]
    : undefined;
  const gb = snap?.gradebook || null;
  const resolvedTeacherName =
    teacher?.displayName ||
    classRecord.teacherName ||
    gb?.settings?.teacherName ||
    '';

  const baseSettings: ClassSettings = gb?.settings
    ? {
        ...gb.settings,
        schoolName: gb.settings.schoolName?.trim() || school.name || '',
        className: gb.settings.className?.trim() || classRecord.name || '',
        teacherName: gb.settings.teacherName?.trim() || resolvedTeacherName,
        academicYear:
          gb.settings.academicYear?.trim() ||
          classRecord.academicYear ||
          DEFAULT_ACADEMIC_YEAR,
      }
    : {
        schoolName: school.name || '',
        className: classRecord.name || '',
        teacherName: resolvedTeacherName,
        academicYear: classRecord.academicYear || DEFAULT_ACADEMIC_YEAR,
        month: selectedMonth,
        year: selectedYear,
        monthlyMonth: selectedMonth,
        monthlyYear: selectedYear,
        attendanceMonth: selectedMonth,
        attendanceYear: selectedYear,
        semester: 1,
        maxScore: 10,
        semester1Months: [...DEFAULT_SEMESTER_1_MONTHS],
        semester2Months: [...DEFAULT_SEMESTER_2_MONTHS],
      };

  // Start with the teacher's exact student list so order & IDs stay 100% identical
  const students: Student[] = [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const studentPhotos: StudentPhotosMap = {
    ...(snap?.photos || {}),
    ...(classRecord.teacherUid && lazyPhotosByTeacher?.[classRecord.teacherUid]
      ? lazyPhotosByTeacher[classRecord.teacherUid]
      : {}),
  };

  if (gb && Array.isArray(gb.students)) {
    for (const gs of gb.students) {
      if (!gs || !gs.id) continue;
      seenIds.add(gs.id);
      const cleanName = (gs.name || '').trim().toLowerCase();
      if (cleanName) seenNames.add(cleanName);
      students.push(gs);
    }
  }

  // Merge any Principal-added students not yet present in teacher's gradebook
  const classPrincipalStudents = principalStudents.filter(
    (s) => s.classId === classRecord.id && !s.archived
  );
  const monthlyScoresByMonth: MonthlyScoresByMonth = {
    ...(gb?.monthlyScoresByMonth || {}),
  };
  const attendanceByMonth: AttendanceByMonth = {
    ...(gb?.attendanceByMonth || {}),
  };

  for (const ps of classPrincipalStudents) {
    const cleanName = (ps.name || '').trim().toLowerCase();
    const matchedTeacherStudent = !seenIds.has(ps.id) && cleanName
      ? students.find((s) => s.name.trim().toLowerCase() === cleanName)
      : undefined;

    const targetId = matchedTeacherStudent?.id || ps.id;

    if (ps.photoDataUrl && !studentPhotos[targetId]) {
      studentPhotos[targetId] = ps.photoDataUrl;
    }

    if (!seenIds.has(ps.id) && !matchedTeacherStudent) {
      seenIds.add(ps.id);
      if (cleanName) seenNames.add(cleanName);
      students.push({
        id: ps.id,
        studentCode: ps.studentCode || '',
        name: ps.name,
        gender: ps.gender,
        dob: ps.dob || '',
      });
    }

    if (ps.carriedMonthlyScoresByMonth) {
      for (const [mKey, scores] of Object.entries(ps.carriedMonthlyScoresByMonth)) {
        const existingMonth = { ...(monthlyScoresByMonth[mKey] || {}) };
        if (!existingMonth[targetId]) {
          existingMonth[targetId] = scores;
          monthlyScoresByMonth[mKey] = existingMonth;
        }
      }
    }

    if (ps.carriedAttendanceByMonth) {
      for (const [mKey, marks] of Object.entries(ps.carriedAttendanceByMonth)) {
        const existingMonth = { ...(attendanceByMonth[mKey] || {}) };
        if (!existingMonth[targetId]) {
          existingMonth[targetId] = marks;
          attendanceByMonth[mKey] = existingMonth;
        }
      }
    }
  }

  return {
    settings: baseSettings,
    students,
    studentPhotos,
    monthlyScoresByMonth,
    semester1Scores: gb?.semesterScoresByTerm?.semester1 || {},
    semester2Scores: gb?.semesterScoresByTerm?.semester2 || {},
    annualScores: gb?.semesterScoresByTerm?.annual || {},
    domainGradesByTerm: gb?.domainGradesByTerm || {},
    attendanceByMonth,
    remarks: gb?.remarks || {},
    teacherDisplayName: resolvedTeacherName,
    teacherUid: classRecord.teacherUid || '',
  };
}

export const PrincipalReportApprovalView: React.FC<
  PrincipalReportApprovalViewProps
> = ({
  user,
  userProfile,
  school,
  classes,
  principalStudents,
  teachers,
  gradebooksByTeacher,
  reportApprovals,
  onApprovalChanged,
  onShowToast,
}) => {
  const { openSignatureAndStampModal } = useUserProfileContext();

  const now = useMemo(() => new Date(), []);
  const [selectedCategory, setSelectedCategory] =
    useState<ReportApprovalCategory | null>(null);
  const [selectedReportType, setSelectedReportType] =
    useState<ReportApprovalType>('ranking');
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);

  const [includeStamp, setIncludeStamp] = useState(true);
  const [isSigning, setIsSigning] = useState(false);
  const [isUnsigning, setIsUnsigning] = useState(false);
  const [isStampEditorOpen, setIsStampEditorOpen] = useState(false);
  const [principalStampConfig, setPrincipalStampConfig] =
    useState<PrincipalSignatureStampConfig>(() =>
      loadPrincipalSignatureStampConfig(user.uid)
    );
  const stampSaveTimerRef = useRef<number | null>(null);
  const [lazyPhotosByTeacher, setLazyPhotosByTeacher] = useState<
    Record<string, StudentPhotosMap>
  >({});
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!school.id) return;
    const unsub = subscribeSchoolPrincipalStampConfig(
      school.id,
      (remoteCfg) => {
        if (!remoteCfg || stampSaveTimerRef.current !== null) return;
        setPrincipalStampConfig(remoteCfg);
        savePrincipalSignatureStampConfig(user.uid, remoteCfg);
      },
      () => {
        // Keep local cache on transient read errors
      }
    );
    return () => {
      unsub();
      if (stampSaveTimerRef.current !== null) {
        window.clearTimeout(stampSaveTimerRef.current);
        stampSaveTimerRef.current = null;
      }
    };
  }, [school.id, user.uid]);

  const scheduleSaveSchoolStampConfig = (
    next: PrincipalSignatureStampConfig,
    immediate = false
  ) => {
    if (!school.id || !user.uid) return;
    if (stampSaveTimerRef.current !== null) {
      window.clearTimeout(stampSaveTimerRef.current);
      stampSaveTimerRef.current = null;
    }
    const persist = () => {
      void saveSchoolPrincipalStampConfig({
        schoolId: school.id,
        updatedByUid: user.uid,
        config: next,
      }).catch(() => {
        // Keep local preview smooth if temporarily offline
      });
    };
    if (immediate) {
      persist();
    } else {
      stampSaveTimerRef.current = window.setTimeout(() => {
        stampSaveTimerRef.current = null;
        persist();
      }, 450);
    }
  };

  const updatePrincipalStampConfig = <
    K extends keyof PrincipalSignatureStampConfig,
  >(
    key: K,
    value: PrincipalSignatureStampConfig[K]
  ) => {
    setPrincipalStampConfig((prev) => {
      const next = { ...prev, [key]: value };
      savePrincipalSignatureStampConfig(user.uid, next);
      scheduleSaveSchoolStampConfig(next, false);
      return next;
    });
  };

  const resetPrincipalStampConfig = () => {
    const next = { ...DEFAULT_PRINCIPAL_SIGNATURE_STAMP_CONFIG };
    setPrincipalStampConfig(next);
    savePrincipalSignatureStampConfig(user.uid, next);
    scheduleSaveSchoolStampConfig(next, true);
  };

  const academicYears = useMemo(
    () => getAcademicYearOptionsFromData(classes),
    [classes]
  );

  const activeAcademicYear = academicYears[0] || DEFAULT_ACADEMIC_YEAR;

  const selectedYear = useMemo(
    () =>
      getCalendarYearForAcademicMonth(
        activeAcademicYear,
        selectedMonth,
        now.getFullYear()
      ),
    [activeAcademicYear, selectedMonth, now]
  );

  const academicMonths = useMemo(() => getAcademicMonthsOrdered(), []);

  const currentPeriodKey = useMemo(() => {
    if (selectedReportType === 'attendance_annual') {
      return `annual-${activeAcademicYear.replace(/[^0-9-]/g, '')}`;
    }
    return getMonthKey(selectedYear, selectedMonth);
  }, [selectedReportType, selectedYear, selectedMonth, activeAcademicYear]);

  const currentPeriodLabel = useMemo(() => {
    if (selectedReportType === 'attendance_annual') {
      return `ប្រចាំឆ្នាំ ${activeAcademicYear}`;
    }
    return `ខែ ${getMonthLabelKhmer(selectedMonth)} ${toKhmerDigits(selectedYear)}`;
  }, [selectedReportType, selectedMonth, selectedYear, activeAcademicYear]);

  const teacherByUid = useMemo(() => {
    const map = new Map<string, TeacherDirectoryEntry>();
    for (const t of teachers) {
      map.set(t.uid, t);
    }
    return map;
  }, [teachers]);

  const { approvalById, approvalByClassPeriod, approvalByTeacherPeriod } = useMemo(() => {
    const byId = new Map<string, ReportApprovalRecord>();
    const byClassPeriod = new Map<string, ReportApprovalRecord>();
    const byTeacherPeriod = new Map<string, ReportApprovalRecord>();
    for (const rec of reportApprovals) {
      byId.set(rec.id, rec);
      byClassPeriod.set(`${rec.classId}__${rec.reportType}__${rec.periodKey}`, rec);
      if (rec.teacherUid) {
        byTeacherPeriod.set(
          `${rec.teacherUid}__${rec.reportType}__${rec.periodKey}`,
          rec
        );
      }
    }
    return {
      approvalById: byId,
      approvalByClassPeriod: byClassPeriod,
      approvalByTeacherPeriod: byTeacherPeriod,
    };
  }, [reportApprovals]);

  const academicCount = useMemo(
    () => REPORT_TYPE_META.filter((r) => r.category === 'academic').length,
    []
  );
  const attendanceCount = useMemo(
    () =>
      REPORT_TYPE_META.filter((r) => r.category === 'attendance_tracking').length,
    []
  );

  const categoryPendingCounts = useMemo(() => {
    let academicPending = 0;
    let attendancePending = 0;
    for (const rec of reportApprovals) {
      if (rec.status !== 'pending') continue;
      const meta = getReportTypeMeta(rec.reportType);
      if (meta.category === 'academic') academicPending++;
      else attendancePending++;
    }
    return { academicPending, attendancePending };
  }, [reportApprovals]);

  const gradeOptions = useMemo(() => {
    const set = new Set<number>();
    classes.forEach((c) => {
      if (c.gradeLevel) set.add(c.gradeLevel);
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [classes]);

  const availableReportTypes = useMemo(() => {
    if (!selectedCategory) return REPORT_TYPE_META;
    return REPORT_TYPE_META.filter((r) => r.category === selectedCategory);
  }, [selectedCategory]);

  const tableRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classes
      .filter((cls) => {
        if (gradeFilter !== 'all' && String(cls.gradeLevel) !== gradeFilter) {
          return false;
        }
        if (q) {
          const tName = (
            teacherByUid.get(cls.teacherUid)?.displayName ||
            cls.teacherName ||
            ''
          ).toLowerCase();
          if (
            !cls.name.toLowerCase().includes(q) &&
            !tName.includes(q) &&
            !formatClassLabel(cls.name).toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .map((cls) => {
        const teacher = cls.teacherUid ? teacherByUid.get(cls.teacherUid) : undefined;
        const teacherName = teacher?.displayName || cls.teacherName || 'មិនទាន់ចាត់គ្រូ';
        const approvalId = buildReportApprovalId(
          cls.id,
          selectedReportType,
          currentPeriodKey
        );
        const approval =
          approvalById.get(approvalId) ||
          approvalByClassPeriod.get(
            `${cls.id}__${selectedReportType}__${currentPeriodKey}`
          ) ||
          (cls.teacherUid
            ? approvalByTeacherPeriod.get(
                `${cls.teacherUid}__${selectedReportType}__${currentPeriodKey}`
              )
            : undefined) ||
          null;
        const status: 'approved' | 'pending' | 'unsent' = approval?.principalSigned
          ? 'approved'
          : approval?.teacherSigned
          ? 'pending'
          : 'unsent';
        return {
          cls,
          teacherName,
          approval,
          status,
        };
      });
  }, [
    classes,
    teacherByUid,
    gradeFilter,
    searchQuery,
    selectedReportType,
    currentPeriodKey,
    approvalById,
    approvalByClassPeriod,
    approvalByTeacherPeriod,
  ]);

  const kpiCounts = useMemo(() => {
    let approved = 0;
    let pending = 0;
    let unsent = 0;
    for (const row of tableRows) {
      if (row.status === 'approved') approved++;
      else if (row.status === 'pending') pending++;
      else unsent++;
    }
    return { total: tableRows.length, approved, pending, unsent };
  }, [tableRows]);

  const selectedClassRecord = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || null,
    [classes, selectedClassId]
  );

  // Lazy-load student photos ONLY when viewing the Honor Roll report for a specific teacher
  useEffect(() => {
    if (selectedReportType !== 'honor' || !selectedClassRecord?.teacherUid) {
      return;
    }
    const uid = selectedClassRecord.teacherUid;
    if (lazyPhotosByTeacher[uid]) return;
    let cancelled = false;
    void loadTeacherStudentPhotos(uid).then((photos) => {
      if (cancelled || !isMountedRef.current) return;
      setLazyPhotosByTeacher((prev) =>
        prev[uid] ? prev : { ...prev, [uid]: photos }
      );
    });
    return () => {
      cancelled = true;
    };
  }, [selectedReportType, selectedClassRecord?.teacherUid, lazyPhotosByTeacher]);

  const activeApproval = useMemo(() => {
    if (!selectedClassRecord) return null;
    const id = buildReportApprovalId(
      selectedClassRecord.id,
      selectedReportType,
      currentPeriodKey
    );
    return (
      approvalById.get(id) ||
      approvalByClassPeriod.get(
        `${selectedClassRecord.id}__${selectedReportType}__${currentPeriodKey}`
      ) ||
      (selectedClassRecord.teacherUid
        ? approvalByTeacherPeriod.get(
            `${selectedClassRecord.teacherUid}__${selectedReportType}__${currentPeriodKey}`
          )
        : undefined) ||
      null
    );
  }, [
    selectedClassRecord,
    selectedReportType,
    currentPeriodKey,
    approvalById,
    approvalByClassPeriod,
    approvalByTeacherPeriod,
  ]);

  const activeBundle = useMemo(() => {
    if (!selectedClassRecord) return null;
    return buildTeacherReportBundle({
      classRecord: selectedClassRecord,
      school,
      teachers,
      principalStudents,
      gradebooksByTeacher,
      lazyPhotosByTeacher,
      selectedYear,
      selectedMonth,
    });
  }, [
    selectedClassRecord,
    school,
    teachers,
    principalStudents,
    gradebooksByTeacher,
    lazyPhotosByTeacher,
    selectedYear,
    selectedMonth,
  ]);

  const handleOpenCategory = (category: ReportApprovalCategory) => {
    setSelectedCategory(category);
    const first = REPORT_TYPE_META.find((r) => r.category === category);
    if (first) setSelectedReportType(first.type);
    setSelectedClassId(null);
  };

  const handlePrincipalSign = async (target?: {
    reportType: ReportApprovalType;
    periodKey: string;
    periodLabel: string;
  }) => {
    if (!selectedClassRecord || !activeBundle || isSigning) return;

    const savedSig = userProfile?.principalSignatureDataUrl?.trim() || '';
    const savedStamp = userProfile?.stampDataUrl?.trim() || '';

    if (!savedSig && !savedStamp) {
      onShowToast('សូមបញ្ចូលហត្ថលេខា ឬត្រាសាលាជាមុនសិន។');
      openSignatureAndStampModal?.();
      return;
    }

    const rType = target?.reportType || selectedReportType;
    const pKey = target?.periodKey || currentPeriodKey;
    const pLabel = target?.periodLabel || currentPeriodLabel;
    const targetId = buildReportApprovalId(selectedClassRecord.id, rType, pKey);
    const existingApproval =
      approvalById.get(targetId) ||
      (rType === selectedReportType && pKey === currentPeriodKey
        ? activeApproval
        : null);

    setIsSigning(true);
    try {
      const updated = await withTimeout(
        signReportAsPrincipal({
          schoolId: school.id,
          classId: selectedClassRecord.id,
          className: selectedClassRecord.name,
          teacherUid: selectedClassRecord.teacherUid,
          teacherName: activeBundle.teacherDisplayName || '—',
          reportType: rType,
          periodKey: pKey,
          periodLabel: pLabel,
          principalUid: user.uid,
          principalName:
            userProfile?.displayName ||
            user.displayName ||
            user.email?.split('@')[0] ||
            'នាយកសាលា',
          principalSignatureDataUrl: savedSig,
          principalStampDataUrl: includeStamp ? savedStamp : '',
          existingApproval,
        })
      );
      if (!isMountedRef.current) return;
      onApprovalChanged(updated);
      onShowToast('បានចុះហត្ថលេខា និងអនុម័តរបាយការណ៍រួចរាល់។');
    } catch (err) {
      if (!isMountedRef.current) return;
      onShowToast(
        err instanceof Error
          ? err.message
          : 'មិនអាចចុះហត្ថលេខាលើរបាយការណ៍បានទេ។'
      );
    } finally {
      if (isMountedRef.current) {
        setIsSigning(false);
      }
    }
  };

  const handlePrincipalUnsign = async (targetApproval?: ReportApprovalRecord) => {
    const approvalToUnsign = targetApproval || activeApproval;
    if (!approvalToUnsign || isUnsigning) return;
    setIsUnsigning(true);
    try {
      const updated = await withTimeout(
        unsignReportAsPrincipal({
          schoolId: school.id,
          approval: approvalToUnsign,
        })
      );
      if (!isMountedRef.current) return;
      onApprovalChanged(updated);
      onShowToast('បានដកហត្ថលេខានាយកសាលាចេញពីរបាយការណ៍រួចរាល់។');
    } catch (err) {
      if (!isMountedRef.current) return;
      onShowToast(
        err instanceof Error ? err.message : 'មិនអាចដកហត្ថលេខាបានទេ។'
      );
    } finally {
      if (isMountedRef.current) {
        setIsUnsigning(false);
      }
    }
  };

  // =========================================================================
  // SCREEN 3: Exact Teacher Report Component (Read-Only + Principal Signing)
  // =========================================================================
  if (selectedCategory && selectedClassRecord && activeBundle) {
    const principalSigned = Boolean(activeApproval?.principalSigned);
    const activeMeta = getReportTypeMeta(selectedReportType);

    return (
      <div className="space-y-4">
        {/* Compact Principal Approval Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 shadow-2xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setIsStampEditorOpen(false);
                setSelectedClassId(null);
              }}
              className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>ត្រឡប់ទៅបញ្ជី</span>
            </button>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {activeMeta.label} · {formatClassLabel(selectedClassRecord.name)}
              </div>
              {activeBundle.teacherDisplayName && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  គ្រូបន្ទុកថ្នាក់៖ {activeBundle.teacherDisplayName}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {userProfile?.stampDataUrl && (
              <label className="inline-flex items-center gap-1.5 px-3 h-9 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeStamp}
                  onChange={(e) => setIncludeStamp(e.target.checked)}
                  className="rounded accent-rose-600"
                />
                <Stamp className="w-3.5 h-3.5 text-rose-500" />
                <span>បញ្ចូលត្រាសាលា</span>
              </label>
            )}

            {principalSigned ? (
              <button
                type="button"
                disabled={isUnsigning}
                onClick={() => void handlePrincipalUnsign()}
                className="h-9 px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isUnsigning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>ដកហត្ថលេខា</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isSigning}
                onClick={() => void handlePrincipalSign()}
                className="h-9 px-4 rounded-xl bg-[#0B3566] hover:bg-[#08284e] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-60"
              >
                {isSigning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <PenLine className="w-3.5 h-3.5" />
                )}
                <span>អនុម័ត និងចុះហត្ថលេខា</span>
              </button>
            )}

            {principalSigned && (
              <span className="h-9 px-3 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                <span>បានអនុម័ត</span>
              </span>
            )}
          </div>
        </div>

        {/* Exact Teacher Report Component wrapped in Principal Review Mode */}
        <ReportApprovalProvider
          mode="principal"
          schoolId={school.id}
          classId={selectedClassRecord.id}
          teacherUid={activeBundle.teacherUid}
          teacherName={activeBundle.teacherDisplayName}
          fallbackClassName={selectedClassRecord.name}
          overrideApprovals={reportApprovals}
          isPrincipalSigning={isSigning || isUnsigning}
          principalStampConfig={principalStampConfig}
          isPrincipalStampEditorOpen={isStampEditorOpen}
          onTogglePrincipalStampEditor={() => setIsStampEditorOpen((v) => !v)}
          onClosePrincipalStampEditor={() => setIsStampEditorOpen(false)}
          onUpdatePrincipalStampConfig={updatePrincipalStampConfig}
          onResetPrincipalStampConfig={resetPrincipalStampConfig}
          initialPeriodType={
            selectedReportType === 'attendance_annual' ? 'annual' : 'monthly'
          }
          initialMonth={selectedMonth}
          onPrincipalSign={handlePrincipalSign}
          onPrincipalUnsign={handlePrincipalUnsign}
        >
          {(selectedReportType === 'ranking' ||
            selectedReportType === 'honor') && (
            <MoreTab
              key={`${selectedClassRecord.id}-${selectedReportType}-${selectedMonth}`}
              viewMode={selectedReportType}
              onChangeViewMode={() => setSelectedClassId(null)}
              settings={activeBundle.settings}
              students={activeBundle.students}
              studentPhotos={activeBundle.studentPhotos}
              monthlyScoresByMonth={activeBundle.monthlyScoresByMonth}
              semester1Scores={activeBundle.semester1Scores}
              semester2Scores={activeBundle.semester2Scores}
              annualScores={activeBundle.annualScores}
              domainGradesByTerm={activeBundle.domainGradesByTerm}
              attendanceByMonth={activeBundle.attendanceByMonth}
              remarks={activeBundle.remarks}
              teacherDisplayName={activeBundle.teacherDisplayName}
              userId={activeBundle.teacherUid || null}
            />
          )}

          {selectedReportType === 'score_sheet' && (
            <ScoreSheetReportView
              key={`${selectedClassRecord.id}-score_sheet-${selectedMonth}`}
              onBack={() => setSelectedClassId(null)}
              settings={activeBundle.settings}
              students={activeBundle.students}
              monthlyScoresByMonth={activeBundle.monthlyScoresByMonth}
              semester1Scores={activeBundle.semester1Scores}
              semester2Scores={activeBundle.semester2Scores}
              annualScores={activeBundle.annualScores}
              domainGradesByTerm={activeBundle.domainGradesByTerm}
              remarks={activeBundle.remarks}
              teacherDisplayName={activeBundle.teacherDisplayName}
              userId={activeBundle.teacherUid || null}
            />
          )}

          {(selectedReportType === 'attendance_monthly_extract' ||
            selectedReportType === 'attendance_monthly_summary' ||
            selectedReportType === 'attendance_annual') && (
            <AttendanceReportView
              key={`${selectedClassRecord.id}-${selectedReportType}-${selectedMonth}`}
              reportType={
                selectedReportType === 'attendance_monthly_extract'
                  ? 'monthly-extract'
                  : selectedReportType === 'attendance_monthly_summary'
                  ? 'monthly-summary'
                  : 'annual'
              }
              onBack={() => setSelectedClassId(null)}
              settings={activeBundle.settings}
              students={activeBundle.students}
              attendanceByMonth={activeBundle.attendanceByMonth}
              remarks={activeBundle.remarks}
              teacherDisplayName={activeBundle.teacherDisplayName}
              userId={activeBundle.teacherUid || null}
            />
          )}

          {selectedReportType === 'study_tracking_book' && (
            <StudyTrackingBookView
              key={`${selectedClassRecord.id}-study_tracking_book-${selectedMonth}`}
              onBack={() => setSelectedClassId(null)}
              settings={activeBundle.settings}
              students={activeBundle.students}
              monthlyScoresByMonth={activeBundle.monthlyScoresByMonth}
              semester1Scores={activeBundle.semester1Scores}
              semester2Scores={activeBundle.semester2Scores}
              attendanceByMonth={activeBundle.attendanceByMonth}
              remarks={activeBundle.remarks}
              teacherDisplayName={activeBundle.teacherDisplayName}
              userId={activeBundle.teacherUid || null}
            />
          )}
        </ReportApprovalProvider>
      </div>
    );
  }

  // =========================================================================
  // SCREEN 2: Filter Bar, KPI Cards & Approval Table
  // =========================================================================
  if (selectedCategory) {
    const activeMeta = getReportTypeMeta(selectedReportType);

    return (
      <div className="space-y-4">
        {/* Back Header */}
        <div>
          <button
            type="button"
            onClick={() => {
              setSelectedCategory(null);
              setSelectedClassId(null);
            }}
            className="inline-flex items-center gap-1.5 text-xl font-extrabold text-slate-900 dark:text-slate-100 hover:text-[#0B3566] dark:hover:text-blue-400 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
            <span>របាយការណ៍</span>
          </button>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 ml-6">
            ចុះហត្ថលេខាលើរបាយការណ៍របស់គ្រូក្នុងសាលា · ឆ្នាំសិក្សា {toKhmerDigits(activeAcademicYear)}
          </p>
        </div>

        {/* Rounded Filter Bar */}
        <div className="rounded-2xl bg-slate-100/90 dark:bg-slate-800/70 p-3.5 grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="col-span-2 sm:col-span-1 lg:col-span-1 min-w-0">
            <label className="block text-[11.5px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              ប្រភេទរបាយការណ៍
            </label>
            <select
              value={selectedReportType}
              onChange={(e) =>
                setSelectedReportType(e.target.value as ReportApprovalType)
              }
              className="w-full h-10 px-3 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0B3566]/30"
            >
              {availableReportTypes.map((r) => (
                <option key={r.type} value={r.type}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          {selectedReportType !== 'attendance_annual' && (
            <div className="col-span-2 sm:col-span-1 lg:col-span-1 min-w-0">
              <label className="block text-[11.5px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                ខែ
              </label>
              <div className="relative">
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  className="w-full h-10 pl-3.5 pr-9 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-800 dark:text-slate-100 appearance-none focus:outline-none focus:ring-2 focus:ring-[#0B3566]/30 cursor-pointer"
                >
                  {academicMonths.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
              </div>
            </div>
          )}

          <div className="min-w-0">
            <label className="block text-[11.5px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              កម្រិតថ្នាក់
            </label>
            <div className="relative">
              <select
                value={gradeFilter}
                onChange={(e) => setGradeFilter(e.target.value)}
                className="w-full h-10 pl-3.5 pr-9 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-700 dark:text-slate-100 appearance-none focus:outline-none focus:ring-2 focus:ring-[#0B3566]/30 cursor-pointer"
              >
                <option value="all">ទាំងអស់</option>
                {gradeOptions.map((g) => (
                  <option key={g} value={String(g)}>
                    ថ្នាក់ទី {toKhmerDigits(g)}
                  </option>
                ))}
              </select>
              <ChevronDown
                aria-hidden="true"
                className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
            </div>
          </div>

          <div className="min-w-0">
            <label className="block text-[11.5px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              ស្វែងរក
            </label>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ស្វែងរកថ្នាក់ ឬគ្រូ..."
              className="w-full h-10 px-3.5 rounded-full border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B3566]/30"
            />
          </div>
        </div>

        {/* Centered Moul Title */}
        <h2 className="text-center font-['Moul','Hanuman',serif] font-normal text-lg sm:text-xl text-slate-800 dark:text-slate-100 pt-1">
          របាយការណ៍ ៖ &nbsp;{activeMeta.label}
        </h2>

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-2xs">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
              <span className="w-2 h-2 rounded-full bg-[#0B3566]" />
              <span>សរុប</span>
            </div>
            <div className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {toKhmerDigits(kpiCounts.total)}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-2xs">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>រួចរាល់</span>
            </div>
            <div className="mt-1.5 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
              {toKhmerDigits(kpiCounts.approved)}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-2xs">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span>រង់ចាំ</span>
            </div>
            <div className="mt-1.5 text-2xl font-extrabold text-amber-600 dark:text-amber-400">
              {toKhmerDigits(kpiCounts.pending)}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-2xs">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span className="w-2 h-2 rounded-full bg-slate-400" />
              <span>មិនទាន់ស្នើ</span>
            </div>
            <div className="mt-1.5 text-2xl font-extrabold text-slate-600 dark:text-slate-300">
              {toKhmerDigits(kpiCounts.unsent)}
            </div>
          </div>
        </div>

        {/* Mobile Class Approval Cards */}
        <div className="md:hidden space-y-2.5">
          {tableRows.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
              មិនមានថ្នាក់រៀនត្រូវនឹងការស្វែងរកទេ។
            </div>
          ) : (
            tableRows.map((row, idx) => {
              const badge =
                row.status === 'approved'
                  ? {
                      label: 'រួចរាល់',
                      dot: 'bg-emerald-500',
                      cls: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
                    }
                  : row.status === 'pending'
                  ? {
                      label: 'រង់ចាំ',
                      dot: 'bg-amber-500',
                      cls: 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
                    }
                  : {
                      label: 'មិនទាន់ស្នើ',
                      dot: 'bg-slate-400',
                      cls: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
                    };

              return (
                <button
                  key={row.cls.id}
                  type="button"
                  onClick={() => setSelectedClassId(row.cls.id)}
                  className="w-full text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-800 p-4 shadow-2xs hover:border-blue-200 dark:hover:border-blue-800/70 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-slate-900 dark:text-slate-100 leading-snug truncate">
                        {toKhmerDigits(idx + 1)}. {formatClassLabel(row.cls.name)}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {row.teacherName}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold shrink-0 ${badge.cls}`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${badge.dot}`}
                      />
                      <span>{badge.label}</span>
                    </span>
                  </div>

                  <div className="border-t border-dashed border-slate-200 dark:border-slate-700/80 my-3" />

                  <div className="flex items-center justify-between gap-4">
                    <div className="text-left min-w-0">
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        គ្រូ
                      </div>
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mt-0.5">
                        {row.approval?.teacherSigned
                          ? formatIsoDateKhmer(
                              row.approval.teacherSignedAt,
                              row.approval.updatedAtMs
                            )
                          : '—'}
                      </div>
                    </div>
                    <div className="text-right min-w-0">
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        នាយក
                      </div>
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mt-0.5">
                        {row.approval?.principalSigned
                          ? formatIsoDateKhmer(
                              row.approval.principalSignedAt,
                              row.approval.updatedAtMs
                            )
                          : '—'}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Desktop Navy Header Approval Table */}
        <div className="hidden md:block rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse">
              <thead>
                <tr className="bg-[#0B3566] text-white text-xs font-bold">
                  <th className="py-3.5 px-4 text-center w-16">ល.រ</th>
                  <th className="py-3.5 px-4 text-left">ថ្នាក់រៀន</th>
                  <th className="py-3.5 px-4 text-left">គ្រូបានចុះហត្ថលេខា</th>
                  <th className="py-3.5 px-4 text-left">នាយកបានចុះហត្ថលេខា</th>
                  <th className="py-3.5 px-4 text-center w-36">ស្ថានភាព</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tableRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      មិនមានថ្នាក់រៀនត្រូវនឹងការស្វែងរកទេ។
                    </td>
                  </tr>
                ) : (
                  tableRows.map((row, idx) => {
                    const badge =
                      row.status === 'approved'
                        ? {
                            label: 'រួចរាល់',
                            dot: 'bg-emerald-500',
                            cls: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
                          }
                        : row.status === 'pending'
                        ? {
                            label: 'រង់ចាំ',
                            dot: 'bg-amber-500',
                            cls: 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
                          }
                        : {
                            label: 'មិនទាន់ស្នើ',
                            dot: 'bg-slate-400',
                            cls: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
                          };

                    return (
                      <tr
                        key={row.cls.id}
                        onClick={() => setSelectedClassId(row.cls.id)}
                        className="hover:bg-blue-50/50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-4 text-center text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300">
                          {toKhmerDigits(idx + 1)}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                            {formatClassLabel(row.cls.name)}
                          </div>
                          <div className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {row.teacherName}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                          {row.approval?.teacherSigned
                            ? formatIsoDateKhmer(
                                row.approval.teacherSignedAt,
                                row.approval.updatedAtMs
                              )
                            : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                          {row.approval?.principalSigned
                            ? formatIsoDateKhmer(
                                row.approval.principalSignedAt,
                                row.approval.updatedAtMs
                              )
                            : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${badge.cls}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${badge.dot}`}
                            />
                            <span>{badge.label}</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SCREEN 1: Category Cards Overview
  // =========================================================================
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
          <BarChart3 className="w-5 h-5" />
        </span>
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
            របាយការណ៍ត្រូវអនុម័ត
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            ជ្រើសរើសប្រភេទរបាយការណ៍ដែលត្រូវអនុម័ត
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Card 1: Academic Reports (Purple) */}
        <button
          type="button"
          onClick={() => handleOpenCategory('academic')}
          className="text-left group rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 border-t-[3px] border-t-violet-600 p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="w-11 h-11 rounded-2xl bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                <FileText className="w-5 h-5" />
              </span>
              <div className="flex items-center gap-1.5">
                {categoryPendingCounts.academicPending > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
                    រង់ចាំ {toKhmerDigits(categoryPendingCounts.academicPending)}
                  </span>
                )}
                <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-bold">
                  ប្រភេទ {toKhmerDigits(academicCount)}
                </span>
              </div>
            </div>

            <h3 className="mt-4 text-sm sm:text-base font-extrabold text-violet-700 dark:text-violet-400">
              របាយការណ៍លទ្ធផលសិក្សា
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              ពិនិត្យ និងចុះហត្ថលេខាលើតារាងចំណាត់ថ្នាក់ តារាងកិត្តិយស តារាងស្រង់ពិន្ទុ និងសៀវភៅតាមដានការសិក្សារបស់គ្រូ។
            </p>
          </div>

          <div className="mt-5 inline-flex items-center gap-1 text-xs sm:text-sm font-extrabold text-[#0B3566] dark:text-blue-400 group-hover:translate-x-0.5 transition-transform">
            <span>បើករបាយការណ៍</span>
            <ChevronRight className="w-4 h-4" />
          </div>
        </button>

        {/* Card 2: Attendance & Tracking Reports (Teal) */}
        <button
          type="button"
          onClick={() => handleOpenCategory('attendance_tracking')}
          className="text-left group rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 border-t-[3px] border-t-teal-500 p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="w-11 h-11 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                <ClipboardCheck className="w-5 h-5" />
              </span>
              <div className="flex items-center gap-1.5">
                {categoryPendingCounts.attendancePending > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
                    រង់ចាំ {toKhmerDigits(categoryPendingCounts.attendancePending)}
                  </span>
                )}
                <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-bold">
                  ប្រភេទ {toKhmerDigits(attendanceCount)}
                </span>
              </div>
            </div>

            <h3 className="mt-4 text-sm sm:text-base font-extrabold text-teal-700 dark:text-teal-400">
              វត្តមាន និងតាមដាន
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              ពិនិត្យ និងចុះហត្ថលេខាលើរបាយការណ៍អវត្តមានប្រចាំខែ សង្ខេបខែ និងប្រចាំឆ្នាំរបស់សិស្ស។
            </p>
          </div>

          <div className="mt-5 inline-flex items-center gap-1 text-xs sm:text-sm font-extrabold text-[#0B3566] dark:text-blue-400 group-hover:translate-x-0.5 transition-transform">
            <span>បើករបាយការណ៍</span>
            <ChevronRight className="w-4 h-4" />
          </div>
        </button>
      </div>

      {classes.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/50 p-6 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          មិនទាន់មានថ្នាក់រៀនក្នុងសាលានេះទេ។ សូមបង្កើតថ្នាក់រៀននៅផ្ទាំង «ថ្នាក់» ជាមុនសិន។
        </div>
      )}
    </div>
  );
};
