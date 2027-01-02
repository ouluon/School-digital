import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  Bell,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Copy,
  Download,
  FileText,
  GraduationCap,
  Home,
  LayoutGrid,
  Loader2,
  Mail,
  MessageSquare,
  Moon,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  School,
  Search,
  Send,
  ShieldCheck,
  Sun,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { isSystemAdminEmail } from '../constants/admin';
import {
  SchoolRecord,
  TeacherDirectoryEntry,
  TeacherInvite,
  appendAuditLog,
  createTeacherInvite,
  deleteTeacherInvite,
  resendTeacherInvite,
  revokePendingInvitesForEmail,
} from '../services/adminPortal';
import { createAnnouncement } from '../services/notifications';
import {
  ResolvedClassStudent,
  ResolvedClassSummary,
  SchoolClassRecord,
  SchoolStudentRecord,
  SchoolTaskRecord,
  TeacherGradebookSnapshot,
  approveAndBindTeacherToSchool,
  buildResolvedClassSummaries,
  createPrincipalSchoolAndBind,
  createSchoolClass,
  createSchoolStudent,
  createSchoolTask,
  deleteSchoolClass,
  deleteSchoolStudent,
  deleteSchoolTask,
  inferGradeLevelFromClassName,
  listSchoolClasses,
  listSchoolInvites,
  listSchoolStudents,
  listSchoolTasks,
  listSchoolTeachers,
  loadManagedSchoolsForPrincipal,
  loadTeacherGradebookSnapshots,
  pullSchoolTeachersToPrincipal,
  resolveTaskTargetTeachers,
  updateSchoolClass,
  updateSchoolStudent,
  updateSchoolTaskProgress,
} from '../services/principalPortal';
import {
  REPORT_TYPE_META,
  ReportApprovalRecord,
  buildReportApprovalId,
  listSchoolReportApprovals,
  subscribeSchoolReportApprovals,
} from '../services/reportApprovals';
import { UserProfileData } from '../services/userProfile';
import {
  DEFAULT_ACADEMIC_YEAR,
  Gender,
  Student,
  getMonthKey,
} from '../types/gradebook';
import { formatKhmerOfficialDate, toKhmerDigits } from '../utils/khmerCalendar';
import { ThemeMode } from '../utils/theme';
import { NotificationBell } from './NotificationBell';
import { PrincipalClassDetailView } from './PrincipalClassDetailView';
import { PrincipalReportApprovalView } from './PrincipalReportApprovalView';
import {
  PrincipalAssignTeacherModal,
  PrincipalClassFormModal,
  PrincipalCreateSchoolModal,
  PrincipalCreateTaskModal,
  PrincipalInviteTeacherModal,
  PrincipalRemoveStudentModal,
  PrincipalStudentFormModal,
  PrincipalTaskReviewModal,
  PrincipalTransferStudentModal,
} from './PrincipalModals';
import { StudentAvatar } from './StudentAvatar';
import { UserProfileMenu } from './UserProfileMenu';
import { WorkspaceRoleDropdown } from './WorkspaceRoleDropdown';
import { AppFooter } from './AppFooter';

export type PrincipalTabKey = 'overview' | 'classes' | 'directory' | 'tasks';
type ClassGradeFilter = 'all' | '1-2' | '3-4' | '5-6';
type DirectoryMode = 'teachers' | 'students';
type TeacherStatusFilter = 'all' | 'pending' | 'no_attendance' | 'no_scores';
type StudentFilter = 'all' | 'female' | 'male';
type TaskStatusFilter = 'all' | 'active' | 'overdue' | 'completed';

interface PrincipalDashboardProps {
  user: User;
  userProfile: UserProfileData | null;
  directoryEntry: TeacherDirectoryEntry | null;
  hasToken: boolean;
  autoSaveState: 'idle' | 'saving' | 'saved_local' | 'saved_cloud' | 'synced_sheet';
  themeMode: ThemeMode;
  isSystemAdmin: boolean;
  isAdmin: boolean;
  defaultAcademicYear?: string;
  onToggleTheme: () => void;
  onSwitchWorkspaceMode: (mode: 'teacher' | 'principal' | 'admin') => void;
  onEditProfile: () => void;
  onOpenSchoolInfo: () => void;
  onOpenAccountSheets: () => void;
  onSignOut: () => void;
}

const AVATAR_TONES = [
  'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300',
  'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
  'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300',
  'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  'bg-violet-100 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300',
];

function avatarToneFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

function getSelectedSchoolStorageKey(uid: string): string {
  return `khmer_classbook_principal_school_v1_${uid}`;
}

function renderClassProgressRing(percent: number, recorded: boolean) {
  const size = 48;
  const stroke = 4.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = recorded ? Math.max(0, Math.min(100, percent)) : 0;
  const offset = circumference - (clamped / 100) * circumference;

  const ringColor = !recorded
    ? 'text-slate-300 dark:text-slate-600'
    : clamped >= 90
    ? 'text-emerald-500'
    : clamped >= 75
    ? 'text-amber-500'
    : 'text-rose-500';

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
          className={ringColor}
        />
      </svg>
      <span className="absolute text-[11px] font-bold font-mono-num text-slate-800 dark:text-slate-100">
        {clamped}%
      </span>
    </div>
  );
}

function getTaskDueDiffDays(dueDate: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return 0;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = dueDate.split('-').map(Number);
  const dueUtc = Date.UTC(y, m - 1, d);
  return Math.round((dueUtc - todayUtc) / 86400000);
}

interface PrincipalDashboardCacheEntry {
  schools: SchoolRecord[];
  selectedSchoolId: string;
  bySchool: Record<
    string,
    {
      classes: SchoolClassRecord[];
      principalStudents: SchoolStudentRecord[];
      teachers: TeacherDirectoryEntry[];
      schoolInvites: TeacherInvite[];
      tasks: SchoolTaskRecord[];
      reportApprovals: ReportApprovalRecord[];
      gradebooksByTeacher: Record<string, TeacherGradebookSnapshot>;
      updatedAtMs: number;
    }
  >;
}

const principalDashboardCacheByUid = new Map<string, PrincipalDashboardCacheEntry>();

function getOrCreatePrincipalCache(uid: string): PrincipalDashboardCacheEntry {
  const existing = principalDashboardCacheByUid.get(uid);
  if (existing) return existing;
  const fresh: PrincipalDashboardCacheEntry = {
    schools: [],
    selectedSchoolId: '',
    bySchool: {},
  };
  principalDashboardCacheByUid.set(uid, fresh);
  return fresh;
}

export const PrincipalDashboard: React.FC<PrincipalDashboardProps> = ({
  user,
  userProfile,
  directoryEntry,
  hasToken,
  autoSaveState,
  themeMode,
  isSystemAdmin,
  isAdmin,
  defaultAcademicYear = DEFAULT_ACADEMIC_YEAR,
  onToggleTheme,
  onSwitchWorkspaceMode,
  onEditProfile,
  onOpenSchoolInfo,
  onOpenAccountSheets,
  onSignOut,
}) => {
  const [activeTab, setActiveTab] = useState<PrincipalTabKey>('overview');
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);

  const initialSchoolId = useMemo(() => {
    if (!isSystemAdmin && directoryEntry?.schoolId) {
      return directoryEntry.schoolId;
    }
    const cached = principalDashboardCacheByUid.get(user.uid);
    if (cached?.selectedSchoolId) return cached.selectedSchoolId;
    try {
      return (
        localStorage.getItem(getSelectedSchoolStorageKey(user.uid)) ||
        directoryEntry?.schoolId ||
        ''
      );
    } catch {
      return directoryEntry?.schoolId || '';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.uid, isSystemAdmin, directoryEntry?.schoolId]);

  const initialCache = principalDashboardCacheByUid.get(user.uid);
  const initialSchoolData = initialSchoolId
    ? initialCache?.bySchool[initialSchoolId]
    : undefined;

  // School & data state (hydrated immediately from in-memory cache when switching back)
  const [schools, setSchools] = useState<SchoolRecord[]>(
    () => initialCache?.schools || []
  );
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(initialSchoolId);
  const [classes, setClasses] = useState<SchoolClassRecord[]>(
    () => initialSchoolData?.classes || []
  );
  const [principalStudents, setPrincipalStudents] = useState<SchoolStudentRecord[]>(
    () => initialSchoolData?.principalStudents || []
  );
  const [teachers, setTeachers] = useState<TeacherDirectoryEntry[]>(
    () => initialSchoolData?.teachers || []
  );
  const [schoolInvites, setSchoolInvites] = useState<TeacherInvite[]>(
    () => initialSchoolData?.schoolInvites || []
  );
  const [tasks, setTasks] = useState<SchoolTaskRecord[]>(
    () => initialSchoolData?.tasks || []
  );
  const [reportApprovals, setReportApprovals] = useState<ReportApprovalRecord[]>(
    () => initialSchoolData?.reportApprovals || []
  );
  const [tasksSubTab, setTasksSubTab] = useState<'approvals' | 'teacher_tasks'>(
    'approvals'
  );
  const [gradebooksByTeacher, setGradebooksByTeacher] = useState<
    Record<string, TeacherGradebookSnapshot>
  >(() => initialSchoolData?.gradebooksByTeacher || {});

  const [isLoading, setIsLoading] = useState(() => !initialSchoolData);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const isMountedRef = useRef(true);
  const refreshReqIdRef = useRef(0);
  const selectedSchoolIdRef = useRef(selectedSchoolId);
  selectedSchoolIdRef.current = selectedSchoolId;
  const reportApprovalsRef = useRef(reportApprovals);
  reportApprovalsRef.current = reportApprovals;
  const gradebooksByTeacherRef = useRef(gradebooksByTeacher);
  gradebooksByTeacherRef.current = gradebooksByTeacher;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      refreshReqIdRef.current += 1;
    };
  }, []);
  const [isPullingTeachers, setIsPullingTeachers] = useState(false);
  const [approvingUid, setApprovingUid] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Filter & Search states
  const [classSearch, setClassSearch] = useState('');
  const [classGradeFilter, setClassGradeFilter] = useState<ClassGradeFilter>('all');
  const [directoryMode, setDirectoryMode] = useState<DirectoryMode>('teachers');
  const [directorySearch, setDirectorySearch] = useState('');
  const [teacherStatusFilter, setTeacherStatusFilter] =
    useState<TeacherStatusFilter>('all');
  const [studentFilter, setStudentFilter] = useState<StudentFilter>('all');
  const [taskStatusFilter, setTaskStatusFilter] = useState<TaskStatusFilter>('all');

  // Menus & Modals
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);

  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClassRecord | null>(null);
  const [assignTeacherClass, setAssignTeacherClass] =
    useState<SchoolClassRecord | null>(null);

  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] =
    useState<ResolvedClassStudent | null>(null);
  const [studentDefaultClassId, setStudentDefaultClassId] = useState('');

  const [transferStudent, setTransferStudent] =
    useState<ResolvedClassStudent | null>(null);
  const [removeStudent, setRemoveStudent] =
    useState<ResolvedClassStudent | null>(null);

  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [taskPreselectTeacherUid, setTaskPreselectTeacherUid] = useState<
    string | undefined
  >(undefined);
  const [reviewingTask, setReviewingTask] = useState<SchoolTaskRecord | null>(null);
  const [createSchoolOpen, setCreateSchoolOpen] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);

  // Direct message modal to a teacher
  const [notifyTarget, setNotifyTarget] = useState<{
    uid: string;
    name: string;
  } | null>(null);
  const [notifyTitle, setNotifyTitle] = useState('');
  const [notifyMessage, setNotifyMessage] = useState('');
  const [isSendingNotify, setIsSendingNotify] = useState(false);

  const showToast = useCallback((text: string) => {
    setToastMsg(text);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const activeSchool = useMemo(
    () => schools.find((s) => s.id === selectedSchoolId) || schools[0] || null,
    [schools, selectedSchoolId]
  );

  const refreshSchoolData = useCallback(
    async (explicitSchoolId?: string, showSpinner = false) => {
      const reqId = ++refreshReqIdRef.current;
      const cacheEntry = getOrCreatePrincipalCache(user.uid);
      const currentSelected = explicitSchoolId || selectedSchoolIdRef.current;
      const hasCachedTarget = Boolean(
        currentSelected && cacheEntry.bySchool[currentSelected]
      );

      if (showSpinner) {
        setIsRefreshing(true);
      } else if (!hasCachedTarget) {
        setIsLoading(true);
      }
      setErrorMsg(null);
      try {
        const schoolList = await loadManagedSchoolsForPrincipal({
          uid: user.uid,
          isSystemAdmin,
          directorySchoolId: directoryEntry?.schoolId,
          directorySchoolCode: directoryEntry?.schoolCode,
          directorySchoolName: directoryEntry?.schoolName,
        });
        if (!isMountedRef.current || reqId !== refreshReqIdRef.current) return;
        setSchools(schoolList);
        cacheEntry.schools = schoolList;

        const dirSchoolIdValid =
          directoryEntry?.schoolId &&
          schoolList.some((s) => s.id === directoryEntry.schoolId)
            ? directoryEntry.schoolId
            : '';
        const selectedValid =
          selectedSchoolIdRef.current &&
          schoolList.some((s) => s.id === selectedSchoolIdRef.current)
            ? selectedSchoolIdRef.current
            : '';

        const targetId =
          explicitSchoolId ||
          (isSystemAdmin
            ? selectedValid || dirSchoolIdValid
            : dirSchoolIdValid || selectedValid) ||
          schoolList[0]?.id ||
          '';

        const resolvedSchool =
          schoolList.find((s) => s.id === targetId) || schoolList[0] || null;

        setSelectedSchoolId(targetId);
        cacheEntry.selectedSchoolId = targetId;
        if (targetId) {
          try {
            localStorage.setItem(getSelectedSchoolStorageKey(user.uid), targetId);
          } catch {
            // ignore
          }
        }

        if (!targetId) {
          setClasses([]);
          setPrincipalStudents([]);
          setTeachers([]);
          setSchoolInvites([]);
          setTasks([]);
          setReportApprovals([]);
          setGradebooksByTeacher({});
          setIsLoading(false);
          setIsRefreshing(false);
          return;
        }

        // Hydrate immediately if switching to a cached school
        const cachedSchool = cacheEntry.bySchool[targetId];
        if (cachedSchool && explicitSchoolId) {
          setClasses(cachedSchool.classes);
          setPrincipalStudents(cachedSchool.principalStudents);
          setTeachers(cachedSchool.teachers);
          setSchoolInvites(cachedSchool.schoolInvites);
          setTasks(cachedSchool.tasks);
          setReportApprovals(cachedSchool.reportApprovals);
          setGradebooksByTeacher(cachedSchool.gradebooksByTeacher);
          setIsLoading(false);
        }

        const canListInvites =
          isSystemAdmin ||
          (directoryEntry?.schoolId === targetId &&
            directoryEntry?.status === 'active');

        // Only run one-shot listSchoolReportApprovals on explicit manual refresh;
        // onSnapshot below already streams approvals in real time without double downloads.
        const [clsList, stuList, tchList, invList, tskList, manualApprovals] =
          await Promise.all([
            listSchoolClasses(targetId),
            listSchoolStudents(targetId),
            listSchoolTeachers(targetId, resolvedSchool?.code),
            canListInvites ? listSchoolInvites(targetId) : Promise.resolve([]),
            listSchoolTasks(targetId),
            showSpinner
              ? listSchoolReportApprovals(targetId).catch(() => null)
              : Promise.resolve(null),
          ]);

        if (!isMountedRef.current || reqId !== refreshReqIdRef.current) return;

        setClasses(clsList);
        setPrincipalStudents(stuList);
        setTeachers(tchList);
        setSchoolInvites(invList);
        setTasks(tskList);
        const nextApprovals =
          manualApprovals !== null
            ? manualApprovals
            : cachedSchool?.reportApprovals || reportApprovalsRef.current;
        if (manualApprovals !== null) {
          setReportApprovals(manualApprovals);
        }

        cacheEntry.bySchool[targetId] = {
          classes: clsList,
          principalStudents: stuList,
          teachers: tchList,
          schoolInvites: invList,
          tasks: tskList,
          reportApprovals: nextApprovals,
          gradebooksByTeacher:
            cachedSchool?.gradebooksByTeacher || gradebooksByTeacherRef.current,
          updatedAtMs: Date.now(),
        };

        // Unblock dashboard UI immediately once core school data arrives
        setIsLoading(false);

        const teacherUids = Array.from(
          new Set([
            ...clsList.map((c) => c.teacherUid).filter(Boolean),
            ...tchList.map((t) => t.uid).filter(Boolean),
          ])
        );

        // Fetch teacher gradebooks without blocking dashboard paint and without eager student photos
        const snapshots = await loadTeacherGradebookSnapshots(teacherUids, {
          includePhotos: false,
        });
        if (!isMountedRef.current || reqId !== refreshReqIdRef.current) return;

        setGradebooksByTeacher(snapshots);
        if (cacheEntry.bySchool[targetId]) {
          cacheEntry.bySchool[targetId].gradebooksByTeacher = snapshots;
          cacheEntry.bySchool[targetId].updatedAtMs = Date.now();
        }
      } catch (err) {
        if (!isMountedRef.current || reqId !== refreshReqIdRef.current) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'មិនអាចផ្ទុកទិន្នន័យសាលាបានទេ។'
        );
      } finally {
        if (isMountedRef.current && reqId === refreshReqIdRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [
      user.uid,
      isSystemAdmin,
      directoryEntry?.schoolId,
      directoryEntry?.schoolCode,
      directoryEntry?.schoolName,
      directoryEntry?.status,
    ]
  );

  useEffect(() => {
    if (
      !isSystemAdmin &&
      directoryEntry?.schoolId &&
      directoryEntry.schoolId !== selectedSchoolId
    ) {
      setSelectedSchoolId(directoryEntry.schoolId);
      setSelectedClassId(null);
    }
  }, [isSystemAdmin, directoryEntry?.schoolId, selectedSchoolId]);

  useEffect(() => {
    void refreshSchoolData(undefined, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    user.uid,
    directoryEntry?.schoolId,
    directoryEntry?.schoolCode,
    directoryEntry?.schoolName,
  ]);

  useEffect(() => {
    const targetSchoolId = activeSchool?.id || '';
    if (!targetSchoolId) return;
    const unsub = subscribeSchoolReportApprovals(
      targetSchoolId,
      (list) => {
        if (!isMountedRef.current) return;
        setReportApprovals(list);
        const entry = principalDashboardCacheByUid.get(user.uid);
        if (entry?.bySchool[targetSchoolId]) {
          entry.bySchool[targetSchoolId].reportApprovals = list;
        }
      },
      () => {
        // Keep current approvals on transient errors
      }
    );
    return () => unsub();
  }, [activeSchool?.id, user.uid]);

  const handleApprovalChanged = useCallback(
    (next: ReportApprovalRecord) => {
      setReportApprovals((prev) => {
        const exists = prev.some((r) => r.id === next.id);
        const updated = exists
          ? prev.map((r) => (r.id === next.id ? next : r))
          : [...prev, next];
        const entry = principalDashboardCacheByUid.get(user.uid);
        if (entry?.bySchool[next.schoolId]) {
          entry.bySchool[next.schoolId].reportApprovals = updated;
        }
        return updated;
      });
    },
    [user.uid]
  );

  const handleSelectSchool = (nextId: string) => {
    setSelectedSchoolId(nextId);
    setSelectedClassId(null);
    const entry = getOrCreatePrincipalCache(user.uid);
    entry.selectedSchoolId = nextId;
    try {
      localStorage.setItem(getSelectedSchoolStorageKey(user.uid), nextId);
    } catch {
      // ignore
    }
    void refreshSchoolData(nextId, true);
  };

  // Aggregated real metrics
  const { classSummaries, teacherRows, allStudents } = useMemo(
    () =>
      buildResolvedClassSummaries({
        classes,
        principalStudents,
        teachers,
        gradebooksByTeacher,
      }),
    [classes, principalStudents, teachers, gradebooksByTeacher]
  );

  const activeClassSummaries = useMemo(
    () => classSummaries.filter((c) => c.classRecord.status === 'active'),
    [classSummaries]
  );

  const selectedClassSummary = useMemo(
    () =>
      selectedClassId
        ? classSummaries.find((c) => c.classRecord.id === selectedClassId) || null
        : null,
    [classSummaries, selectedClassId]
  );

  const studentCountsByClass = useMemo(() => {
    const out: Record<string, number> = {};
    for (const cs of classSummaries) {
      out[cs.classRecord.id] = cs.totalStudents;
    }
    return out;
  }, [classSummaries]);

  // Overview KPIs
  const overviewStats = useMemo(() => {
    const totalClasses = activeClassSummaries.length;
    const activeTeachers = teacherRows.filter((t) => t.entry.status !== 'disabled');
    const totalTeachers = activeTeachers.length;
    const totalStudents = allStudents.length;

    const recordedClasses = activeClassSummaries.filter(
      (c) => c.todayAttendanceRecorded && c.totalStudents > 0
    );
    const sumStudentsInRecorded = recordedClasses.reduce(
      (acc, c) => acc + c.totalStudents,
      0
    );
    const sumPresentInRecorded = recordedClasses.reduce(
      (acc, c) => acc + c.todayPresentCount,
      0
    );
    const todayAttendancePercent =
      sumStudentsInRecorded > 0
        ? Math.round((sumPresentInRecorded / sumStudentsInRecorded) * 100)
        : 0;

    const classesMissingAttendance = activeClassSummaries.filter(
      (c) => c.totalStudents > 0 && !c.todayAttendanceRecorded
    );
    const teachersMissingScores = activeTeachers.filter(
      (t) => !t.scoresEnteredThisMonth
    );
    const pendingApprovals = teachers.filter((t) => t.status === 'pending');
    const pendingReportApprovals = reportApprovals.filter(
      (r) => r.status === 'pending' || (r.teacherSigned && !r.principalSigned)
    );
    const approvalMap = new Map<string, ReportApprovalRecord>();
    const approvalByKey = new Map<string, ReportApprovalRecord>();
    const pendingClassIdSet = new Set<string>();
    for (const rec of reportApprovals) {
      approvalMap.set(rec.id, rec);
      approvalByKey.set(`${rec.classId}__${rec.reportType}__${rec.periodKey}`, rec);
      if (
        !rec.principalSigned &&
        rec.status !== 'approved' &&
        (rec.status === 'pending' || rec.teacherSigned)
      ) {
        pendingClassIdSet.add(rec.classId);
      }
    }

    const activeClassNameById = new Map<string, string>();
    for (const c of activeClassSummaries) {
      activeClassNameById.set(c.classRecord.id, c.classRecord.name);
    }

    const nowDate = new Date();
    const currentMonthKey = getMonthKey(
      nowDate.getFullYear(),
      nowDate.getMonth() + 1
    );
    const currentAnnualKey = `annual-${(
      classes[0]?.academicYear ||
      defaultAcademicYear ||
      DEFAULT_ACADEMIC_YEAR
    ).replace(/[^0-9-]/g, '')}`;

    // A class remains listed until ALL 7 report types for the current period are approved
    // AND no pending/unapproved submissions remain for that class in any period.
    const unapprovedSet = new Set<string>();
    const unapprovedClassNames: string[] = [];
    const pushUnapproved = (name?: string | null) => {
      const clean = (name || '').trim();
      if (!clean || unapprovedSet.has(clean)) return;
      unapprovedSet.add(clean);
      unapprovedClassNames.push(clean);
    };

    for (const clsSummary of activeClassSummaries) {
      const clsId = clsSummary.classRecord.id;
      const clsName = clsSummary.classRecord.name;
      const hasPendingOrUnapprovedRec = pendingClassIdSet.has(clsId);
      const allCurrentReportsApproved = REPORT_TYPE_META.every((meta) => {
        const periodKey =
          meta.type === 'attendance_annual'
            ? currentAnnualKey
            : currentMonthKey;
        const expectedId = buildReportApprovalId(clsId, meta.type, periodKey);
        const rec =
          approvalMap.get(expectedId) ||
          approvalByKey.get(`${clsId}__${meta.type}__${periodKey}`);
        return Boolean(rec && (rec.status === 'approved' || rec.principalSigned));
      });

      if (hasPendingOrUnapprovedRec || !allCurrentReportsApproved) {
        pushUnapproved(clsName);
      }
    }

    // Also include any pending report whose class wasn't matched in activeClassSummaries
    for (const rec of pendingReportApprovals) {
      pushUnapproved(activeClassNameById.get(rec.classId) || rec.className);
    }

    const pendingReportClassNames = Array.from(
      new Set(
        pendingReportApprovals
          .map((r) =>
            (activeClassNameById.get(r.classId) || r.className || '').trim()
          )
          .filter(Boolean)
      )
    );
    const overdueTasks = tasks.filter(
      (t) => t.status !== 'completed' && getTaskDueDiffDays(t.dueDate) < 0
    );

    const attentionCount =
      (classesMissingAttendance.length > 0 ? 1 : 0) +
      (teachersMissingScores.length > 0 ? 1 : 0) +
      (overdueTasks.length > 0 ? 1 : 0) +
      (pendingReportApprovals.length > 0 ? 1 : 0) +
      (pendingApprovals.length > 0 ? 1 : 0);

    return {
      totalClasses,
      totalTeachers,
      totalStudents,
      todayAttendancePercent,
      classesMissingAttendance,
      teachersMissingScores,
      pendingApprovals,
      pendingReportApprovals,
      pendingReportClassNames,
      unapprovedClassNames,
      overdueTasks,
      attentionCount,
    };
  }, [
    activeClassSummaries,
    classes,
    defaultAcademicYear,
    teacherRows,
    allStudents,
    teachers,
    tasks,
    reportApprovals,
  ]);

  // Filtered Lists
  const filteredClasses = useMemo(() => {
    const q = classSearch.trim().toLowerCase();
    return classSummaries.filter((cs) => {
      if (classGradeFilter === '1-2' && cs.classRecord.gradeLevel > 2) return false;
      if (
        classGradeFilter === '3-4' &&
        (cs.classRecord.gradeLevel < 3 || cs.classRecord.gradeLevel > 4)
      ) {
        return false;
      }
      if (
        classGradeFilter === '5-6' &&
        (cs.classRecord.gradeLevel < 5 || cs.classRecord.gradeLevel > 6)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        cs.classRecord.name.toLowerCase().includes(q) ||
        cs.classRecord.teacherName.toLowerCase().includes(q) ||
        (cs.teacher?.displayName || '').toLowerCase().includes(q)
      );
    });
  }, [classSummaries, classGradeFilter, classSearch]);

  const filteredTeachers = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    return teacherRows.filter((tr) => {
      if (
        teacherStatusFilter === 'pending' &&
        tr.entry.status !== 'pending' &&
        (!activeSchool || tr.entry.schoolId === activeSchool.id)
      ) {
        return false;
      }
      if (teacherStatusFilter === 'no_attendance' && tr.attendanceRecordedToday) {
        return false;
      }
      if (teacherStatusFilter === 'no_scores' && tr.scoresEnteredThisMonth) {
        return false;
      }
      if (!q) return true;
      return (
        tr.entry.displayName.toLowerCase().includes(q) ||
        tr.primaryClassName.toLowerCase().includes(q) ||
        tr.entry.email.toLowerCase().includes(q)
      );
    });
  }, [teacherRows, teacherStatusFilter, directorySearch, activeSchool]);

  const pendingTeachersToApproveCount = useMemo(() => {
    return teachers.filter(
      (t) =>
        t.role === 'teacher' &&
        t.status !== 'disabled' &&
        (t.status === 'pending' ||
          (activeSchool ? t.schoolId !== activeSchool.id : false))
    ).length;
  }, [teachers, activeSchool]);

  const pendingSchoolInvites = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    return schoolInvites.filter((inv) => {
      if (inv.status !== 'pending') return false;
      if (!q) return true;
      return (
        inv.fullName.toLowerCase().includes(q) ||
        inv.email.toLowerCase().includes(q) ||
        inv.className.toLowerCase().includes(q)
      );
    });
  }, [schoolInvites, directorySearch]);

  const filteredStudents = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    return allStudents.filter((stu) => {
      if (studentFilter === 'female' && stu.gender !== 'ស្រី') return false;
      if (studentFilter === 'male' && stu.gender !== 'ប្រុស') return false;
      if (!q) return true;
      return (
        stu.name.toLowerCase().includes(q) ||
        stu.className.toLowerCase().includes(q) ||
        stu.guardianName.toLowerCase().includes(q)
      );
    });
  }, [allStudents, studentFilter, directorySearch]);

  const tasksWithMeta = useMemo(() => {
    return tasks.map((task) => {
      const targets = resolveTaskTargetTeachers(task, teachers, classes);
      const completedSet = new Set(task.completedTeacherUids);
      const completedCount = targets.filter((t) => completedSet.has(t.uid)).length;
      const diffDays = getTaskDueDiffDays(task.dueDate);
      const isCompleted =
        task.status === 'completed' ||
        (targets.length > 0 && completedCount >= targets.length);
      const isOverdue = !isCompleted && diffDays < 0;
      return {
        task,
        targets,
        completedCount,
        diffDays,
        isCompleted,
        isOverdue,
      };
    });
  }, [tasks, teachers, classes]);

  const filteredTasks = useMemo(() => {
    return tasksWithMeta.filter((item) => {
      if (taskStatusFilter === 'completed') return item.isCompleted;
      if (taskStatusFilter === 'overdue') return item.isOverdue;
      if (taskStatusFilter === 'active') return !item.isCompleted;
      return true;
    });
  }, [tasksWithMeta, taskStatusFilter]);

  const taskCounts = useMemo(
    () => ({
      all: tasksWithMeta.length,
      active: tasksWithMeta.filter((t) => !t.isCompleted).length,
      overdue: tasksWithMeta.filter((t) => t.isOverdue).length,
      completed: tasksWithMeta.filter((t) => t.isCompleted).length,
    }),
    [tasksWithMeta]
  );

  // Sync missing classes from teacher directory (useful helper for schools with existing teachers)
  const unlinkedTeachersWithClass = useMemo(() => {
    const assignedUids = new Set(classes.map((c) => c.teacherUid).filter(Boolean));
    return teachers
      .map((t) => {
        const resolvedClassName =
          t.className.trim() ||
          gradebooksByTeacher[t.uid]?.gradebook?.settings?.className?.trim() ||
          '';
        return { teacher: t, resolvedClassName };
      })
      .filter(
        ({ teacher, resolvedClassName }) =>
          teacher.status === 'active' &&
          resolvedClassName !== '' &&
          !assignedUids.has(teacher.uid)
      );
  }, [teachers, classes, gradebooksByTeacher]);

  const handleSyncClassesFromTeachers = async () => {
    if (!activeSchool || unlinkedTeachersWithClass.length === 0) return;
    setIsRefreshing(true);
    try {
      for (const { teacher: t, resolvedClassName } of unlinkedTeachersWithClass) {
        await createSchoolClass({
          schoolId: activeSchool.id,
          name: resolvedClassName,
          gradeLevel: inferGradeLevelFromClassName(resolvedClassName),
          academicYear: defaultAcademicYear,
          shift: 'វេនព្រឹក 07:00 - 11:00',
          teacherUid: t.uid,
          teacherName: t.displayName,
          createdByUid: user.uid,
        });
      }
      await refreshSchoolData(activeSchool.id, false);
      showToast(
        `បានបង្កើតថ្នាក់រៀនចំនួន ${toKhmerDigits(unlinkedTeachersWithClass.length)} ពីបញ្ជីគ្រូបង្រៀនរួចរាល់!`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចទាញថ្នាក់ពីគ្រូបានទេ។'
      );
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleApproveTeacher = async (teacher: TeacherDirectoryEntry) => {
    if (!activeSchool) return;
    setApprovingUid(teacher.uid);
    try {
      const inferredClass =
        teacher.className.trim() ||
        gradebooksByTeacher[teacher.uid]?.gradebook?.settings?.className?.trim() ||
        '';
      await approveAndBindTeacherToSchool({
        teacherUid: teacher.uid,
        school: activeSchool,
        className: inferredClass,
      });
      await createAnnouncement({
        title: 'គណនីត្រូវបានអនុម័តដោយនាយកសាលា',
        message: `គណនីរបស់អ្នកត្រូវបានអនុម័ត និងភ្ជាប់ចូលសាលា "${activeSchool.name}" រួចរាល់។`,
        priority: 'important',
        targetScope: 'user',
        targetUid: teacher.uid,
        targetName: teacher.displayName,
        senderUid: user.uid,
        senderName: principalDisplayName,
      });
      await refreshSchoolData(activeSchool.id, false);
      showToast(`បានអនុម័ត ${teacher.displayName} ចូលក្នុងសាលា ${activeSchool.name} រួចរាល់។`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចអនុម័តគ្រូបង្រៀនបានទេ។'
      );
    } finally {
      setApprovingUid(null);
    }
  };

  const handlePullTeachersAndClasses = async () => {
    if (!activeSchool || isPullingTeachers) return;
    setIsPullingTeachers(true);
    setErrorMsg(null);
    try {
      const latestTeachers = await listSchoolTeachers(activeSchool.id, activeSchool.code);
      const { approvedCount, boundCount } = await pullSchoolTeachersToPrincipal({
        school: activeSchool,
        teachers: latestTeachers,
      });

      const refreshedTeachers = await listSchoolTeachers(activeSchool.id, activeSchool.code);
      const refreshedClasses = await listSchoolClasses(activeSchool.id);
      const assignedUids = new Set(
        refreshedClasses.map((c) => c.teacherUid).filter(Boolean)
      );
      let syncedClassesCount = 0;
      for (const t of refreshedTeachers) {
        if (t.status !== 'active' || assignedUids.has(t.uid)) continue;
        const resolvedClass =
          t.className.trim() ||
          gradebooksByTeacher[t.uid]?.gradebook?.settings?.className?.trim() ||
          '';
        if (!resolvedClass) continue;
        await createSchoolClass({
          schoolId: activeSchool.id,
          name: resolvedClass,
          gradeLevel: inferGradeLevelFromClassName(resolvedClass),
          academicYear: defaultAcademicYear,
          shift: 'វេនព្រឹក 07:00 - 11:00',
          teacherUid: t.uid,
          teacherName: t.displayName,
          createdByUid: user.uid,
        });
        syncedClassesCount++;
      }

      await refreshSchoolData(activeSchool.id, false);
      const totalPulled = Math.max(approvedCount, boundCount);
      if (totalPulled > 0 || syncedClassesCount > 0) {
        const parts: string[] = [];
        if (approvedCount > 0) {
          parts.push(`អនុម័តគ្រូ ${toKhmerDigits(approvedCount)} នាក់`);
        } else if (boundCount > 0) {
          parts.push(`ភ្ជាប់គ្រូតាមកូដសាលា ${toKhmerDigits(boundCount)} នាក់`);
        }
        if (syncedClassesCount > 0) {
          parts.push(`ទាញថ្នាក់ ${toKhmerDigits(syncedClassesCount)}`);
        }
        showToast(`បានទាញទិន្នន័យគ្រូជោគជ័យ៖ ${parts.join(' · ')}!`);
      } else {
        showToast(
          `បានពិនិត្យបញ្ជីគ្រូ និងការអញ្ជើញរួចរាល់ (សរុប ${toKhmerDigits(
            refreshedTeachers.length
          )} នាក់)។`
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចទាញគ្រូពីកូដសាលា ឬការអញ្ជើញបានទេ។'
      );
    } finally {
      setIsPullingTeachers(false);
    }
  };

  const handleCreateInviteByPrincipal = async (payload: {
    fullName: string;
    email: string;
    className: string;
  }): Promise<TeacherInvite> => {
    if (!activeSchool) {
      throw new Error('មិនទាន់មានសាលារៀនភ្ជាប់ទេ។');
    }
    await revokePendingInvitesForEmail(payload.email);
    const created = await createTeacherInvite({
      adminUid: user.uid,
      fullName: payload.fullName,
      email: payload.email,
      schoolId: activeSchool.id,
      schoolName: activeSchool.name,
      className: payload.className,
      role: 'teacher',
    });
    void appendAuditLog({
      actorUid: user.uid,
      actorName: principalDisplayName,
      actorEmail: user.email || '',
      action: 'invite_teacher',
      targetLabel: payload.email,
      details: `នាយកសាលាអញ្ជើញគ្រូចូល ${activeSchool.name}`,
    });
    await refreshSchoolData(activeSchool.id, false);
    showToast(`បានផ្ញើការអញ្ជើញទៅ ${payload.fullName} រួចរាល់។`);
    return created;
  };

  // ---------- Handlers for CRUD Actions ----------

  const principalDisplayName =
    userProfile?.displayName ||
    user.displayName ||
    directoryEntry?.displayName ||
    'លោកនាយក';

  const isFemalePrincipal =
    userProfile?.gender === 'ស្រី' ||
    Boolean(userProfile?.roleTitle?.includes('នាយិកា'));
  const principalOverviewGreeting = isFemalePrincipal
    ? 'សួស្តី លោកស្រីនាយិកា'
    : 'សួស្តី លោកនាយក';

  const handleSaveClass = async (payload: {
    name: string;
    gradeLevel: number;
    academicYear: string;
    shift: string;
    teacherUid: string;
    teacherName: string;
  }) => {
    if (!activeSchool) return;
    if (editingClass) {
      await updateSchoolClass(activeSchool.id, editingClass.id, payload);
      showToast(`បានកែប្រែព័ត៌មាន ${payload.name} រួចរាល់។`);
    } else {
      await createSchoolClass({
        schoolId: activeSchool.id,
        ...payload,
        createdByUid: user.uid,
      });
      showToast(`បានបន្ថែម ${payload.name} រួចរាល់។`);
    }
    await refreshSchoolData(activeSchool.id, false);
  };

  const handleAssignTeacher = async (teacherUid: string, teacherName: string) => {
    if (!activeSchool || !assignTeacherClass) return;
    await updateSchoolClass(activeSchool.id, assignTeacherClass.id, {
      teacherUid,
      teacherName,
    });
    await refreshSchoolData(activeSchool.id, false);
    showToast(
      teacherName
        ? `បានកំណត់ ${teacherName} ជាគ្រូបន្ទុក ${assignTeacherClass.name}។`
        : `បានដកគ្រូបន្ទុកចេញពី ${assignTeacherClass.name}។`
    );
  };

  const handleToggleClassStatus = async (cls: SchoolClassRecord) => {
    if (!activeSchool) return;
    const nextStatus = cls.status === 'closed' ? 'active' : 'closed';
    await updateSchoolClass(activeSchool.id, cls.id, { status: nextStatus });
    await refreshSchoolData(activeSchool.id, false);
    showToast(
      nextStatus === 'closed'
        ? `បានបិទ ${cls.name} រួចរាល់។`
        : `បានបើក ${cls.name} ឡើងវិញ។`
    );
  };

  const handleDeleteClass = async (cls: SchoolClassRecord) => {
    if (!activeSchool) return;
    await deleteSchoolClass(activeSchool.id, cls.id);
    if (selectedClassId === cls.id) {
      setSelectedClassId(null);
    }
    await refreshSchoolData(activeSchool.id, false);
    showToast(`បានលុប ${cls.name} ចេញពីប្រព័ន្ធ។`);
  };

  const handleSaveSingleStudent = async (payload: {
    classId: string;
    name: string;
    gender: Gender;
    dob: string;
    guardianName: string;
    guardianPhone: string;
    photoDataUrl: string;
  }) => {
    if (!activeSchool) return;
    if (editingStudent && editingStudent.principalRecord) {
      await updateSchoolStudent(
        activeSchool.id,
        editingStudent.principalRecord.id,
        payload
      );
      showToast(`បានកែប្រែព័ត៌មានសិស្ស ${payload.name}។`);
    } else if (editingStudent) {
      // Promote live gradebook student into schoolStudents with Principal's edits
      await createSchoolStudent({
        schoolId: activeSchool.id,
        customId: editingStudent.id,
        ...payload,
        createdByUid: user.uid,
        carriedAttendanceByMonth: editingStudent.attendanceByMonth,
        carriedMonthlyScoresByMonth: editingStudent.monthlyScoresByMonth,
      });
      showToast(`បានរក្សាទុកព័ត៌មានសិស្ស ${payload.name}។`);
    } else {
      await createSchoolStudent({
        schoolId: activeSchool.id,
        ...payload,
        createdByUid: user.uid,
      });
      showToast(`បានបន្ថែមសិស្ស ${payload.name} រួចរាល់។`);
    }
    await refreshSchoolData(activeSchool.id, false);
  };

  const handleImportExcelStudents = async (
    classId: string,
    imported: Omit<Student, 'id'>[]
  ) => {
    if (!activeSchool) return;
    let addedCount = 0;
    for (const s of imported) {
      await createSchoolStudent({
        schoolId: activeSchool.id,
        classId,
        name: s.name,
        gender: s.gender,
        dob: s.dob || '',
        studentCode: s.studentCode || '',
        guardianName: s.fatherName || s.motherName || '',
        createdByUid: user.uid,
      });
      addedCount++;
    }
    await refreshSchoolData(activeSchool.id, false);
    showToast(`បាននាំចូលសិស្សចំនួន ${toKhmerDigits(addedCount)} នាក់រួចរាល់។`);
  };

  const handleConfirmTransferStudent = async (params: {
    student: ResolvedClassStudent;
    targetClass: SchoolClassRecord;
    carryHistory: boolean;
  }) => {
    if (!activeSchool) return;
    const { student, targetClass, carryHistory } = params;
    const carriedAtt = carryHistory ? student.attendanceByMonth : {};
    const carriedScores = carryHistory ? student.monthlyScoresByMonth : {};

    if (student.principalRecord) {
      await updateSchoolStudent(activeSchool.id, student.principalRecord.id, {
        classId: targetClass.id,
        carriedAttendanceByMonth: carriedAtt,
        carriedMonthlyScoresByMonth: carriedScores,
      });
    } else {
      // Archive reference in old class and create transferred record in new class
      await createSchoolStudent({
        schoolId: activeSchool.id,
        classId: student.classId,
        customId: student.id,
        name: student.name,
        gender: student.gender,
        dob: student.dob,
        guardianName: student.guardianName,
        guardianPhone: student.guardianPhone,
        photoDataUrl: student.photoDataUrl,
        createdByUid: user.uid,
      }).then((rec) =>
        updateSchoolStudent(activeSchool.id, rec.id, {
          archived: true,
          archivedAtMs: Date.now(),
        })
      );
      await createSchoolStudent({
        schoolId: activeSchool.id,
        classId: targetClass.id,
        name: student.name,
        gender: student.gender,
        dob: student.dob,
        studentCode: student.studentCode,
        guardianName: student.guardianName,
        guardianPhone: student.guardianPhone,
        photoDataUrl: student.photoDataUrl,
        carriedAttendanceByMonth: carriedAtt,
        carriedMonthlyScoresByMonth: carriedScores,
        createdByUid: user.uid,
      });
    }

    await refreshSchoolData(activeSchool.id, false);
    showToast(`បានផ្ទេរ ${student.name} ទៅ ${targetClass.name} រួចរាល់។`);
  };

  const handleConfirmRemoveStudent = async (params: {
    student: ResolvedClassStudent;
    mode: 'archive' | 'permanent';
  }) => {
    if (!activeSchool) return;
    const { student, mode } = params;

    if (student.principalRecord) {
      if (mode === 'permanent' && student.source === 'principal') {
        await deleteSchoolStudent(activeSchool.id, student.principalRecord.id);
      } else {
        await updateSchoolStudent(activeSchool.id, student.principalRecord.id, {
          archived: true,
          archivedAtMs: Date.now(),
        });
      }
    } else {
      // Create archived tombstone record so the teacher's live gradebook student is hidden from class
      const rec = await createSchoolStudent({
        schoolId: activeSchool.id,
        classId: student.classId,
        customId: student.id,
        name: student.name,
        gender: student.gender,
        dob: student.dob,
        studentCode: student.studentCode,
        guardianName: student.guardianName,
        guardianPhone: student.guardianPhone,
        photoDataUrl: student.photoDataUrl,
        createdByUid: user.uid,
      });
      await updateSchoolStudent(activeSchool.id, rec.id, {
        archived: true,
        archivedAtMs: Date.now(),
      });
    }

    await refreshSchoolData(activeSchool.id, false);
    showToast(
      mode === 'archive'
        ? `បានរក្សា ${student.name} ទុកក្នុងបណ្ណសារ។`
        : `បានលុប ${student.name} ចេញពីថ្នាក់រួចរាល់។`
    );
  };

  const handleCreateTask = async (payload: {
    title: string;
    taskType: any;
    targetScope: any;
    targetGrades: number[];
    targetTeacherUids: string[];
    dueDate: string;
    dueTime: string;
    description: string;
    notifyImmediately: boolean;
    remindBefore1Day: boolean;
  }) => {
    if (!activeSchool) return;
    const syntheticTask: SchoolTaskRecord = {
      id: 'temp',
      schoolId: activeSchool.id,
      ...payload,
      completedTeacherUids: [],
      status: 'active',
      createdByUid: user.uid,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
    const targetTeachers = resolveTaskTargetTeachers(
      syntheticTask,
      teachers,
      classes
    );

    await createSchoolTask({
      schoolId: activeSchool.id,
      ...payload,
      createdByUid: user.uid,
      senderName: principalDisplayName,
      resolvedTargetTeachers: targetTeachers,
    });

    void appendAuditLog({
      actorUid: user.uid,
      actorName: principalDisplayName,
      actorEmail: user.email || '',
      action: 'create_task',
      targetLabel: payload.title,
      details: `ចាត់ការងារទៅគ្រូ ${targetTeachers.length} នាក់`,
    });

    await refreshSchoolData(activeSchool.id, false);
    showToast('បានចាត់ការងារថ្មីជូនគ្រូបង្រៀនរួចរាល់!');
  };

  const handleUpdateTaskProgress = async (
    taskId: string,
    completedTeacherUids: string[],
    status: 'active' | 'completed'
  ) => {
    if (!activeSchool) return;
    await updateSchoolTaskProgress(activeSchool.id, taskId, {
      completedTeacherUids,
      status,
    });
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, completedTeacherUids, status } : t
      )
    );
    setReviewingTask((prev) =>
      prev && prev.id === taskId
        ? { ...prev, completedTeacherUids, status }
        : prev
    );
  };

  const handleSendTaskReminder = async (
    task: SchoolTaskRecord,
    pendingTeachers: TeacherDirectoryEntry[]
  ) => {
    for (const t of pendingTeachers.slice(0, 40)) {
      await createAnnouncement({
        title: `រំលឹកការងារ៖ ${task.title}`,
        message: `សូមជួយបំពេញការងារ "${task.title}" មុនថ្ងៃកំណត់ ${task.dueDate} ម៉ោង ${task.dueTime}។`,
        priority: 'important',
        targetScope: 'user',
        targetUid: t.uid,
        targetName: t.displayName,
        senderUid: user.uid,
        senderName: principalDisplayName,
      });
    }
    showToast(
      `បានផ្ញើសាររំលឹកទៅគ្រូ ${toKhmerDigits(pendingTeachers.length)} នាក់រួចរាល់។`
    );
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!activeSchool) return;
    await deleteSchoolTask(activeSchool.id, taskId);
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    showToast('បានលុបការងាររួចរាល់។');
  };

  const handleSendDirectNotify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifyTarget || !notifyTitle.trim() || !notifyMessage.trim()) return;
    setIsSendingNotify(true);
    try {
      await createAnnouncement({
        title: notifyTitle.trim(),
        message: notifyMessage.trim(),
        priority: 'important',
        targetScope: 'user',
        targetUid: notifyTarget.uid,
        targetName: notifyTarget.name,
        senderUid: user.uid,
        senderName: principalDisplayName,
      });
      setNotifyTarget(null);
      setNotifyTitle('');
      setNotifyMessage('');
      showToast(`បានផ្ញើសារជូនដំណឹងទៅកាន់ ${notifyTarget.name} រួចរាល់។`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចផ្ញើសារជូនដំណឹងបានទេ។'
      );
    } finally {
      setIsSendingNotify(false);
    }
  };

  const handleCreateSchool = async (name: string, code: string) => {
    const created = await createPrincipalSchoolAndBind({
      uid: user.uid,
      schoolName: name,
      schoolCode: code,
    });
    await refreshSchoolData(created.id, false);
    showToast(`បានបង្កើតសាលា "${created.name}" រួចរាល់!`);
  };

  const khmerDateInfo = useMemo(() => formatKhmerOfficialDate(new Date()), []);
  const academicYearDisplay =
    classes[0]?.academicYear || defaultAcademicYear || '2026-2027';

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip app-canvas text-slate-900 dark:text-slate-100 pb-16 lg:pb-0 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 w-full h-14 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 shadow-[0_1px_12px_-4px_rgba(15,23,42,0.06)]">
        <div className="w-full h-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => {
              setSelectedClassId(null);
              setActiveTab('overview');
            }}
            className="min-w-0 flex items-center gap-2 sm:gap-2.5 text-sm sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap text-left cursor-pointer"
          >
            <img
              src="/assets/aistudio/Gemini_Generated_Image_32m1mh32m1mh32m1_fc5b9cee.jpg"
              alt="School Digital"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover ring-1 ring-slate-200/90 dark:ring-slate-700 shadow-xs shrink-0"
            />
            <span className="truncate">School Digital</span>
          </button>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void refreshSchoolData(activeSchool?.id, true)}
              disabled={isRefreshing}
              title="ផ្ទុកទិន្នន័យឡើងវិញ"
              aria-label="ផ្ទុកទិន្នន័យឡើងវិញ"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
              />
            </button>

            <NotificationBell
              user={user}
              userProfile={userProfile}
              isAdmin={isAdmin}
            />

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                themeMode === 'dark' ? 'ប្តូរទៅរចនាបថភ្លឺ' : 'ប្តូរទៅរចនាបថងងឹត'
              }
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-700 dark:text-amber-300 flex items-center justify-center cursor-pointer"
            >
              {themeMode === 'dark' ? (
                <Sun className="w-4.5 h-4.5" />
              ) : (
                <Moon className="w-4.5 h-4.5" />
              )}
            </button>

            <WorkspaceRoleDropdown
              workspaceMode="principal"
              canOpenAdminPanel={isSystemAdmin}
              onSelectMode={onSwitchWorkspaceMode}
            />

            <UserProfileMenu
              user={user}
              hasToken={hasToken}
              autoSaveState={autoSaveState}
              onEditProfile={onEditProfile}
              onOpenSchoolInfo={onOpenSchoolInfo}
              onOpenAccountInfo={onOpenAccountSheets}
              onSignOut={onSignOut}
              isPrincipalMode={true}
              workspaceMode="principal"
            />
          </div>
        </div>
      </header>

      {/* Main Workspace Shell */}
      <div className="flex-1 w-full min-w-0 flex">
        {/* Desktop Left Sidebar */}
        <aside
          aria-label="ម៉ឺនុយនាយកសាលា"
          className="hidden lg:flex flex-col w-60 xl:w-64 shrink-0 sticky top-14 h-[calc(100vh-3.5rem)] bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-r border-slate-200/80 dark:border-slate-800 px-3.5 py-5 justify-between overflow-y-auto"
        >
          <div className="space-y-1.5">
            <div className="px-3 pb-2 text-xs font-semibold text-slate-400 dark:text-slate-500">
              ការគ្រប់គ្រងសាលារៀន
            </div>
            <nav aria-label="ម៉ឺនុយនាយកសាលា" className="space-y-1.5">
              {(
                [
                  {
                    key: 'overview',
                    label: 'ទិដ្ឋភាព',
                    Icon: LayoutGrid,
                    activeWrap:
                      'bg-blue-100/95 dark:bg-blue-900/50 text-blue-800 dark:text-blue-200 font-bold ring-1 ring-blue-300/90 dark:ring-blue-700/80 shadow-xs',
                    activeIconWrap:
                      'bg-blue-200/85 dark:bg-blue-800/70 text-blue-700 dark:text-blue-200',
                    activeDotCls: 'bg-blue-600 dark:bg-blue-400',
                    idleIconWrap:
                      'bg-blue-50 dark:bg-blue-950/50 text-[#0F4C81] dark:text-blue-400',
                  },
                  {
                    key: 'classes',
                    label: 'ថ្នាក់',
                    Icon: Home,
                    activeWrap:
                      'bg-sky-100/95 dark:bg-sky-900/50 text-sky-800 dark:text-sky-200 font-bold ring-1 ring-sky-300/90 dark:ring-sky-700/80 shadow-xs',
                    activeIconWrap:
                      'bg-sky-200/85 dark:bg-sky-800/70 text-sky-700 dark:text-sky-200',
                    activeDotCls: 'bg-sky-600 dark:bg-sky-400',
                    idleIconWrap:
                      'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400',
                  },
                  {
                    key: 'directory',
                    label: 'គ្រូ/សិស្ស',
                    Icon: Users,
                    activeWrap:
                      'bg-indigo-100/95 dark:bg-indigo-900/50 text-indigo-800 dark:text-indigo-200 font-bold ring-1 ring-indigo-300/90 dark:ring-indigo-700/80 shadow-xs',
                    activeIconWrap:
                      'bg-indigo-200/85 dark:bg-indigo-800/70 text-indigo-700 dark:text-indigo-200',
                    activeDotCls: 'bg-indigo-600 dark:bg-indigo-400',
                    idleIconWrap:
                      'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400',
                  },
                  {
                    key: 'tasks',
                    label: 'ការងារ',
                    Icon: ClipboardCheck,
                    activeWrap:
                      'bg-emerald-100/95 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 font-bold ring-1 ring-emerald-300/90 dark:ring-emerald-700/80 shadow-xs',
                    activeIconWrap:
                      'bg-emerald-200/85 dark:bg-emerald-800/70 text-emerald-700 dark:text-emerald-200',
                    activeDotCls: 'bg-emerald-600 dark:bg-emerald-400',
                    idleIconWrap:
                      'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400',
                  },
                ] as Array<{
                  key: PrincipalTabKey;
                  label: string;
                  Icon: React.ComponentType<{ className?: string }>;
                  activeWrap: string;
                  activeIconWrap: string;
                  activeDotCls: string;
                  idleIconWrap: string;
                }>
              ).map(({ key, label, Icon, activeWrap, activeIconWrap, activeDotCls, idleIconWrap }) => {
                const active = activeTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      setSelectedClassId(null);
                      setActiveTab(key);
                    }}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center gap-3 text-sm transition-all cursor-pointer text-left ${
                      active
                        ? activeWrap
                        : 'text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-100/80 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                        active ? activeIconWrap : idleIconWrap
                      }`}
                    >
                      <Icon className="w-4.5 h-4.5" />
                    </span>
                    <span className="truncate flex-1">{label}</span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className={`w-2 h-2 rounded-full shrink-0 ${activeDotCls}`}
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
            {activeSchool && (
              <div className="px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70">
                <div className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                  សាលារៀនបច្ចុប្បន្ន
                </div>
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate mt-0.5">
                  {activeSchool.name}
                </div>
                <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 mt-0.5">
                  កូដ៖ {activeSchool.code}
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => onSwitchWorkspaceMode('teacher')}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>ត្រឡប់ទៅផ្ទាំងគ្រូ</span>
            </button>
          </div>
        </aside>

        {/* Main Content Canvas */}
        <div className="flex-1 min-w-0 flex flex-col">
          <main className="w-full min-w-0 px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
          <div className="max-w-4xl mx-auto space-y-5">
            {toastMsg && (
              <div className="fixed top-16 right-4 z-50 px-4 py-3 rounded-2xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold shadow-xl border border-slate-700 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{toastMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="p-1 hover:bg-rose-100 dark:hover:bg-rose-900 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {isLoading ? (
              <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
                <Loader2 className="w-8 h-8 animate-spin text-[#0F4C81] dark:text-blue-400" />
                <span className="text-sm font-medium">កំពុងផ្ទុកទិន្នន័យសាលា...</span>
              </div>
            ) : !activeSchool ? (
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-4 shadow-xs">
                <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#0F4C81] dark:text-blue-400 flex items-center justify-center mx-auto">
                  <School className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    មិនទាន់មានសាលារៀនភ្ជាប់ជាមួយគណនីនេះទេ
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    បង្កើតព័ត៌មានសាលារៀនរបស់អ្នក ដើម្បីចាប់ផ្តើមគ្រប់គ្រងថ្នាក់ គ្រូបង្រៀន សិស្ស និងការងារប្រចាំថ្ងៃ។
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateSchoolOpen(true)}
                  className="min-h-[44px] px-5 rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>បង្កើតសាលារៀនថ្មី</span>
                </button>
              </div>
            ) : selectedClassSummary ? (
              /* CLASS DETAIL VIEW (Page 2 & Page 3 of PDF) */
              <PrincipalClassDetailView
                summary={selectedClassSummary}
                onBack={() => setSelectedClassId(null)}
                onOpenAddStudent={(classId) => {
                  setEditingStudent(null);
                  setStudentDefaultClassId(classId);
                  setStudentModalOpen(true);
                }}
                onOpenEditStudent={(stu) => {
                  setEditingStudent(stu);
                  setStudentDefaultClassId(stu.classId);
                  setStudentModalOpen(true);
                }}
                onOpenTransferStudent={(stu) => setTransferStudent(stu)}
                onOpenRemoveStudent={(stu) => setRemoveStudent(stu)}
                onOpenEditClass={(cls) => {
                  setEditingClass(cls);
                  setClassModalOpen(true);
                }}
                onOpenAssignTeacher={(cls) => setAssignTeacherClass(cls)}
                onToggleClassStatus={handleToggleClassStatus}
                onDeleteClass={handleDeleteClass}
                onNotifyTeacher={(uid, name) => {
                  setNotifyTarget({ uid, name });
                  setNotifyTitle('');
                  setNotifyMessage('');
                }}
              />
            ) : (
              <>
                {/* =================================================== */}
                {/* TAB 1: OVERVIEW (ទិដ្ឋភាព — PDF Page 1 Screen 1)   */}
                {/* =================================================== */}
                {activeTab === 'overview' && (
                  <div className="space-y-5">
                    {/* School Header Card (Deep Navy Blue matching PDF) */}
                    <div className="rounded-3xl bg-gradient-to-br from-[#0F4C81] to-[#135C9B] dark:from-[#0c2352] dark:to-[#133b80] text-white p-5 sm:p-6 shadow-md space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-blue-100/90">
                            {principalOverviewGreeting}
                          </div>
                          <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight mt-0.5 leading-snug">
                            {activeSchool.name}
                          </h1>
                          <p className="text-xs text-blue-100/85 mt-1 font-mono-num">
                            ឆ្នាំសិក្សា {toKhmerDigits(academicYearDisplay)} · កូដ{' '}
                            {activeSchool.code} · {khmerDateInfo.solarLine}
                          </p>
                        </div>

                        {isSystemAdmin && schools.length > 0 && (
                          <div className="flex items-center gap-2">
                            <select
                              value={activeSchool.id}
                              onChange={(e) => handleSelectSchool(e.target.value)}
                              aria-label="ជ្រើសរើសសាលារៀន"
                              className="min-h-[36px] px-3 rounded-xl bg-white/15 hover:bg-white/20 text-white text-xs font-semibold border border-white/25 focus:outline-none cursor-pointer"
                            >
                              {schools.map((s) => (
                                <option
                                  key={s.id}
                                  value={s.id}
                                  className="text-slate-900 bg-white"
                                >
                                  {s.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => setCreateSchoolOpen(true)}
                              title="បន្ថែមសាលារៀនថ្មី"
                              className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* 4 KPI Stat Cards inside white/elevated surface */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => setActiveTab('classes')}
                          className="bg-white dark:bg-slate-900 text-left rounded-2xl p-3.5 shadow-xs hover:shadow-md transition-shadow flex items-center gap-3 cursor-pointer"
                        >
                          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/70 text-[#0F4C81] dark:text-blue-400 flex items-center justify-center shrink-0">
                            <Building2 className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="text-lg sm:text-xl font-extrabold font-mono-num text-slate-900 dark:text-slate-100">
                              {overviewStats.totalClasses}
                            </div>
                            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              ថ្នាក់
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setDirectoryMode('teachers');
                            setActiveTab('directory');
                          }}
                          className="bg-white dark:bg-slate-900 text-left rounded-2xl p-3.5 shadow-xs hover:shadow-md transition-shadow flex items-center gap-3 cursor-pointer"
                        >
                          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                            <Users className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="text-lg sm:text-xl font-extrabold font-mono-num text-slate-900 dark:text-slate-100">
                              {overviewStats.totalTeachers}
                            </div>
                            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              គ្រូបង្រៀន
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setDirectoryMode('students');
                            setActiveTab('directory');
                          }}
                          className="bg-white dark:bg-slate-900 text-left rounded-2xl p-3.5 shadow-xs hover:shadow-md transition-shadow flex items-center gap-3 cursor-pointer"
                        >
                          <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
                            <GraduationCap className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="text-lg sm:text-xl font-extrabold font-mono-num text-slate-900 dark:text-slate-100">
                              {overviewStats.totalStudents.toLocaleString('en-US')}
                            </div>
                            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              សិស្ស
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setActiveTab('classes')}
                          className="bg-white dark:bg-slate-900 text-left rounded-2xl p-3.5 shadow-xs hover:shadow-md transition-shadow flex items-center gap-3 cursor-pointer"
                        >
                          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                            <Check className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="text-lg sm:text-xl font-extrabold font-mono-num text-emerald-600 dark:text-emerald-400">
                              {overviewStats.todayAttendancePercent}%
                            </div>
                            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              វត្តមានថ្ងៃនេះ
                            </div>
                          </div>
                        </button>
                      </div>
                    </div>

                    {/* Needs Attention Section ("ត្រូវការយកចិត្តទុកដាក់") */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          ត្រូវការយកចិត្តទុកដាក់
                        </h2>
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 text-xs font-bold font-mono-num">
                          {overviewStats.attentionCount}
                        </span>
                      </div>

                      <div className="space-y-2">
                        {overviewStats.classesMissingAttendance.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('classes')}
                            className="w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3 hover:border-amber-300 dark:hover:border-amber-700 transition-colors text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                                <Clock className="w-4.5 h-4.5" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                  {toKhmerDigits(
                                    overviewStats.classesMissingAttendance.length
                                  )}{' '}
                                  ថ្នាក់មិនទាន់ចុះវត្តមានសិស្ស
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {overviewStats.classesMissingAttendance
                                    .slice(0, 3)
                                    .map((c) => c.classRecord.name)
                                    .join(', ')}
                                  {overviewStats.classesMissingAttendance.length > 3
                                    ? '...'
                                    : ''}
                                </div>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                          </button>
                        )}

                        {overviewStats.teachersMissingScores.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setDirectoryMode('teachers');
                              setTeacherStatusFilter('no_scores');
                              setActiveTab('directory');
                            }}
                            className="w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3 hover:border-rose-300 dark:hover:border-rose-700 transition-colors text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                                <FileText className="w-4.5 h-4.5" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                  {toKhmerDigits(
                                    overviewStats.teachersMissingScores.length
                                  )}{' '}
                                  គ្រូមិនទាន់បញ្ចូលពិន្ទុខែ
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {overviewStats.teachersMissingScores
                                    .slice(0, 3)
                                    .map((t) => t.entry.displayName)
                                    .join(', ')}
                                </div>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                          </button>
                        )}

                        {/* Always-visible button directly below "គ្រូមិនទាន់បញ្ចូលពិន្ទុខែ" */}
                        <button
                          type="button"
                          onClick={() => {
                            setTasksSubTab('approvals');
                            setActiveTab('tasks');
                          }}
                          className="w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                              <ClipboardCheck className="w-4.5 h-4.5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                របាយការណ៍ត្រូវអនុម័ត
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {overviewStats.unapprovedClassNames.length > 0
                                  ? overviewStats.unapprovedClassNames.join(', ')
                                  : activeClassSummaries.length > 0
                                  ? 'បានអនុម័តគ្រប់ថ្នាក់រួចរាល់'
                                  : 'ចុចដើម្បីពិនិត្យ និងអនុម័តរបាយការណ៍'}
                              </div>
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>

                        {overviewStats.overdueTasks.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setTaskStatusFilter('overdue');
                              setActiveTab('tasks');
                            }}
                            className="w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3 hover:border-rose-300 transition-colors text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                                <AlertTriangle className="w-4.5 h-4.5" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                  {toKhmerDigits(overviewStats.overdueTasks.length)}{' '}
                                  ការងារហួសថ្ងៃកំណត់
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {overviewStats.overdueTasks[0]?.title}
                                </div>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                          </button>
                        )}

                        {overviewStats.pendingApprovals.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setDirectoryMode('teachers');
                                setTeacherStatusFilter('pending');
                                setActiveTab('directory');
                              }}
                              className="w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3 hover:border-blue-300 transition-colors text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                                  <UserPlus className="w-4.5 h-4.5" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                    {toKhmerDigits(
                                      overviewStats.pendingApprovals.length
                                    )}{' '}
                                    សំណើគ្រូថ្មីរង់ចាំអនុម័ត
                                  </div>
                                  <div className="text-xs text-slate-500 dark:text-slate-400">
                                    សូមពិនិត្យ និងអនុម័តគណនីនៅក្នុងផ្ទាំងគ្រូ
                                  </div>
                                </div>
                              </div>
                              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                            </button>
                          )}
                      </div>
                    </div>

                    {/* Daily Attendance Progress by Class ("វត្តមានសិស្សតាមថ្នាក់ថ្ងៃនេះ") */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          វត្តមានសិស្សតាមថ្នាក់ថ្ងៃនេះ
                        </h2>
                        {activeClassSummaries.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('classes')}
                            className="text-xs font-bold text-[#0F4C81] dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            មើលទាំងអស់ ›
                          </button>
                        )}
                      </div>

                      {activeClassSummaries.length === 0 ? (
                        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 text-center space-y-3">
                          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                            មិនទាន់មានថ្នាក់រៀននៅក្នុងសាលានេះទេ។
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingClass(null);
                                setClassModalOpen(true);
                              }}
                              className="min-h-[40px] px-4 rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                              <span>បន្ថែមថ្នាក់ដំបូង</span>
                            </button>
                            {unlinkedTeachersWithClass.length > 0 && (
                              <button
                                type="button"
                                onClick={() => void handleSyncClassesFromTeachers()}
                                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                ទាញថ្នាក់ពីគ្រូ ({toKhmerDigits(unlinkedTeachersWithClass.length)})
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3.5 shadow-xs">
                          {activeClassSummaries.map((cs) => {
                            const pct = cs.todayAttendanceRecorded
                              ? cs.todayPresentPercent
                              : 0;
                            const barColor = !cs.todayAttendanceRecorded
                              ? 'bg-slate-300 dark:bg-slate-700'
                              : pct >= 90
                              ? 'bg-emerald-500'
                              : pct >= 80
                              ? 'bg-[#0EA5E9]'
                              : 'bg-amber-500';
                            return (
                              <button
                                key={cs.classRecord.id}
                                type="button"
                                onClick={() => {
                                  setActiveTab('classes');
                                  setSelectedClassId(cs.classRecord.id);
                                }}
                                className="w-full flex items-center gap-3 text-left group cursor-pointer"
                              >
                                <span className="w-28 sm:w-36 text-xs font-bold text-slate-700 dark:text-slate-200 truncate group-hover:text-[#0F4C81] dark:group-hover:text-blue-400">
                                  {cs.classRecord.name}
                                </span>
                                <div className="flex-1 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all ${barColor}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="w-10 text-right text-xs font-bold font-mono-num text-slate-700 dark:text-slate-200">
                                  {pct}%
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* =================================================== */}
                {/* TAB 2: CLASSES (ថ្នាក់រៀន — PDF Page 1 Screen 2)     */}
                {/* =================================================== */}
                {activeTab === 'classes' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h1 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                        ថ្នាក់រៀន
                      </h1>
                      <div className="flex items-center gap-2">
                        {unlinkedTeachersWithClass.length > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleSyncClassesFromTeachers()}
                            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                          >
                            ទាញពីគ្រូ ({toKhmerDigits(unlinkedTeachersWithClass.length)})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingClass(null);
                            setClassModalOpen(true);
                          }}
                          className="min-h-[40px] px-3.5 rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>បន្ថែមថ្នាក់</span>
                        </button>
                      </div>
                    </div>

                    {/* Search */}
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={classSearch}
                        onChange={(e) => setClassSearch(e.target.value)}
                        placeholder="ស្វែងរកថ្នាក់ ឬគ្រូ..."
                        className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    {/* Grade Filter Chips */}
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                      {(
                        [
                          { key: 'all', label: `ទាំងអស់ ${classSummaries.length}` },
                          { key: '1-2', label: 'ថ្នាក់ទី ១-២' },
                          { key: '3-4', label: 'ថ្នាក់ទី ៣-៤' },
                          { key: '5-6', label: 'ថ្នាក់ទី ៥-៦' },
                        ] as Array<{ key: ClassGradeFilter; label: string }>
                      ).map((chip) => {
                        const active = classGradeFilter === chip.key;
                        return (
                          <button
                            key={chip.key}
                            type="button"
                            onClick={() => setClassGradeFilter(chip.key)}
                            className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                              active
                                ? 'bg-[#0F4C81] text-white shadow-xs'
                                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>

                    {filteredClasses.length === 0 ? (
                      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-3">
                        <School className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                        <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                          {classes.length === 0
                            ? 'មិនទាន់មានថ្នាក់រៀនទេ'
                            : 'រកមិនឃើញថ្នាក់ដែលត្រូវនឹងការស្វែងរក'}
                        </div>
                        {classes.length === 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingClass(null);
                              setClassModalOpen(true);
                            }}
                            className="min-h-[40px] px-4 rounded-xl bg-[#0F4C81] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                            <span>បង្កើតថ្នាក់រៀនថ្មី</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {filteredClasses.map((cs) => {
                          const cls = cs.classRecord;
                          const teacherName =
                            cs.teacher?.displayName ||
                            cls.teacherName ||
                            'មិនទាន់កំណត់គ្រូ';
                          return (
                            <button
                              key={cls.id}
                              type="button"
                              onClick={() => setSelectedClassId(cls.id)}
                              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex items-center justify-between gap-3.5 hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-sm transition-all text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                {renderClassProgressRing(
                                  cs.todayPresentPercent,
                                  cs.todayAttendanceRecorded
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {cls.name}
                                  </div>
                                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 font-mono-num">
                                    គ្រូ {teacherName} · {toKhmerDigits(cs.totalStudents)} សិស្ស
                                  </div>
                                  <div className="mt-1.5">
                                    <span
                                      className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                        cls.status === 'closed'
                                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                                          : cs.todayAttendanceRecorded
                                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                          : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                                      }`}
                                    >
                                      {cls.status === 'closed'
                                        ? 'បានបិទ'
                                        : cs.todayAttendanceRecorded
                                        ? 'បានចុះវត្តមាន'
                                        : 'មិនទាន់ចុះវត្តមាន'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <ChevronRight className="w-4.5 h-4.5 text-slate-400 shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* =================================================== */}
                {/* TAB 3: TEACHERS & STUDENTS (គ្រូ/សិស្ស — PDF P1 S3) */}
                {/* =================================================== */}
                {activeTab === 'directory' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <h1 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                        គ្រូ និងសិស្ស
                      </h1>
                      <div className="flex items-center gap-2">
                        {directoryMode === 'teachers' && (
                          <button
                            type="button"
                            onClick={() => void handlePullTeachersAndClasses()}
                            disabled={isPullingTeachers || isRefreshing}
                            title="ទាញគ្រូដែលបានអញ្ជើញ ឬចុះឈ្មោះតាមកូដសាលា"
                            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                          >
                            {isPullingTeachers ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Download className="w-4 h-4 text-[#0F4C81] dark:text-blue-400" />
                            )}
                            <span>ទាញគ្រូ</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (directoryMode === 'students') {
                              if (classes.length === 0) {
                                setEditingClass(null);
                                setClassModalOpen(true);
                                showToast('សូមបង្កើតថ្នាក់រៀនជាមុនសិន។');
                                return;
                              }
                              setEditingStudent(null);
                              setStudentDefaultClassId(classes[0].id);
                              setStudentModalOpen(true);
                            } else {
                              setInviteModalOpen(true);
                            }
                          }}
                          className="min-h-[40px] px-3.5 rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>
                            {directoryMode === 'teachers' ? 'អញ្ជើញគ្រូ' : 'បន្ថែម'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Segmented Toggle */}
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => setDirectoryMode('teachers')}
                        className={`min-h-[40px] rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                          directoryMode === 'teachers'
                            ? 'bg-indigo-100/95 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 ring-1 ring-indigo-300/90 dark:ring-indigo-700/80 shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        គ្រូបង្រៀន {teacherRows.length}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDirectoryMode('students')}
                        className={`min-h-[40px] rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                          directoryMode === 'students'
                            ? 'bg-indigo-100/95 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 ring-1 ring-indigo-300/90 dark:ring-indigo-700/80 shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        សិស្ស {allStudents.length.toLocaleString('en-US')}
                      </button>
                    </div>

                    {/* Search */}
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={directorySearch}
                        onChange={(e) => setDirectorySearch(e.target.value)}
                        placeholder={
                          directoryMode === 'teachers'
                            ? 'ស្វែងរកឈ្មោះគ្រូ ឬអ៊ីមែល...'
                            : 'ស្វែងរកឈ្មោះសិស្ស ឬថ្នាក់...'
                        }
                        className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    {directoryMode === 'teachers' ? (
                      <>
                        {/* Teacher Filter Chips */}
                        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                          {(
                            [
                              { key: 'all', label: 'ទាំងអស់' },
                              {
                                key: 'pending',
                                label: `រង់ចាំអនុម័ត ${
                                  pendingTeachersToApproveCount +
                                  schoolInvites.filter((i) => i.status === 'pending').length
                                }`,
                              },
                              {
                                key: 'no_attendance',
                                label: `មិនទាន់ចុះវត្តមាន ${
                                  teacherRows.filter((t) => !t.attendanceRecordedToday)
                                    .length
                                }`,
                              },
                              {
                                key: 'no_scores',
                                label: `មិនទាន់បញ្ចូលពិន្ទុ ${
                                  teacherRows.filter((t) => !t.scoresEnteredThisMonth)
                                    .length
                                }`,
                              },
                            ] as Array<{ key: TeacherStatusFilter; label: string }>
                          ).map((chip) => {
                            const active = teacherStatusFilter === chip.key;
                            return (
                              <button
                                key={chip.key}
                                type="button"
                                onClick={() => setTeacherStatusFilter(chip.key)}
                                className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                                  active
                                    ? 'bg-[#0F4C81] text-white shadow-xs'
                                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {chip.label}
                              </button>
                            );
                          })}
                        </div>

                        {filteredTeachers.length === 0 &&
                        (teacherStatusFilter !== 'all' &&
                        teacherStatusFilter !== 'pending'
                          ? true
                          : pendingSchoolInvites.length === 0) ? (
                          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-3">
                            <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                              {teacherRows.length === 0
                                ? 'មិនទាន់មានគ្រូបង្រៀននៅក្នុងសាលានេះទេ។ លោកនាយកអាចអញ្ជើញគ្រូ ឬឱ្យគ្រូចុះឈ្មោះតាមកូដសាលា រួចចុច «ទាញគ្រូ»។'
                                : 'រកមិនឃើញគ្រូបង្រៀនដែលត្រូវនឹងលក្ខខណ្ឌនេះទេ។'}
                            </div>
                            <div className="flex flex-wrap items-center justify-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handlePullTeachersAndClasses()}
                                disabled={isPullingTeachers}
                                className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>ទាញគ្រូតាមកូដសាលា</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setInviteModalOpen(true)}
                                className="min-h-[38px] px-3.5 rounded-xl bg-[#0F4C81] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                                <span>អញ្ជើញគ្រូថ្មី</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-4">
                            {filteredTeachers.length > 0 && (
                              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                                {filteredTeachers.map((tr) => {
                                  const initial =
                                    tr.entry.displayName.trim().charAt(0).toUpperCase() ||
                                    'គ';
                                  const menuOpen = openRowMenuId === `t_${tr.entry.uid}`;
                                  const needsApproveOrBind =
                                    tr.entry.role === 'teacher' &&
                                    tr.entry.status !== 'disabled' &&
                                    (tr.entry.status === 'pending' ||
                                      (activeSchool
                                        ? tr.entry.schoolId !== activeSchool.id
                                        : false));
                                  return (
                                    <div
                                      key={tr.entry.uid}
                                      className="px-4 py-3.5 flex items-center justify-between gap-3 relative"
                                    >
                                      <div className="flex items-center gap-3 min-w-0 flex-1">
                                        <div
                                          className={`w-10 h-10 rounded-full font-bold text-sm flex items-center justify-center shrink-0 ${avatarToneFor(
                                            tr.entry.uid
                                          )}`}
                                        >
                                          {initial}
                                        </div>
                                        <div className="min-w-0">
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                              {tr.entry.displayName}
                                            </span>
                                            {tr.entry.role === 'school_admin' && (
                                              <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[10px] font-bold shrink-0">
                                                នាយកសាលា
                                              </span>
                                            )}
                                            {tr.entry.status === 'pending' ? (
                                              <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-[10px] font-bold shrink-0">
                                                រង់ចាំអនុម័ត
                                              </span>
                                            ) : activeSchool &&
                                              tr.entry.schoolId !== activeSchool.id ? (
                                              <span className="px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-[10px] font-bold shrink-0">
                                                ចុះឈ្មោះតាមកូដសាលា
                                              </span>
                                            ) : null}
                                          </div>
                                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                            {tr.primaryClassName}
                                            {tr.entry.email ? ` · ${tr.entry.email}` : ''}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
                                        {needsApproveOrBind ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void handleApproveTeacher(tr.entry)
                                            }
                                            disabled={approvingUid === tr.entry.uid}
                                            className="min-h-[34px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs disabled:opacity-60 cursor-pointer"
                                          >
                                            {approvingUid === tr.entry.uid ? (
                                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                              <UserCheck className="w-3.5 h-3.5" />
                                            )}
                                            <span>អនុម័ត</span>
                                          </button>
                                        ) : (
                                          <>
                                            <div className="flex flex-col items-center">
                                              <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                                វត្តមាន
                                              </span>
                                              <span
                                                className={`w-6 h-6 mt-0.5 rounded-full flex items-center justify-center ${
                                                  tr.attendanceRecordedToday
                                                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                                                }`}
                                              >
                                                {tr.attendanceRecordedToday ? (
                                                  <Check className="w-3.5 h-3.5" />
                                                ) : (
                                                  <X className="w-3.5 h-3.5" />
                                                )}
                                              </span>
                                            </div>

                                            <div className="flex flex-col items-center">
                                              <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                                ពិន្ទុ
                                              </span>
                                              <span
                                                className={`w-6 h-6 mt-0.5 rounded-full flex items-center justify-center ${
                                                  tr.scoresEnteredThisMonth
                                                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                                                }`}
                                              >
                                                {tr.scoresEnteredThisMonth ? (
                                                  <Check className="w-3.5 h-3.5" />
                                                ) : (
                                                  <X className="w-3.5 h-3.5" />
                                                )}
                                              </span>
                                            </div>
                                          </>
                                        )}

                                        <div className="relative">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setOpenRowMenuId(
                                                menuOpen ? null : `t_${tr.entry.uid}`
                                              )
                                            }
                                            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                          >
                                            <MoreVertical className="w-4 h-4" />
                                          </button>
                                          {menuOpen && (
                                            <div className="absolute right-0 mt-1 w-52 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1 z-30">
                                              {needsApproveOrBind && (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setOpenRowMenuId(null);
                                                    void handleApproveTeacher(tr.entry);
                                                  }}
                                                  className="w-full px-3 py-2 text-left text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center gap-2 cursor-pointer"
                                                >
                                                  <UserCheck className="w-3.5 h-3.5" />
                                                  <span>អនុម័ត និងភ្ជាប់សាលា</span>
                                                </button>
                                              )}
                                              {tr.assignedClasses[0] && (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setOpenRowMenuId(null);
                                                    setActiveTab('classes');
                                                    setSelectedClassId(
                                                      tr.assignedClasses[0].id
                                                    );
                                                  }}
                                                  className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                                                >
                                                  <Home className="w-3.5 h-3.5" />
                                                  <span>មើលថ្នាក់រៀន</span>
                                                </button>
                                              )}
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setOpenRowMenuId(null);
                                                  setNotifyTarget({
                                                    uid: tr.entry.uid,
                                                    name: tr.entry.displayName,
                                                  });
                                                  setNotifyTitle('');
                                                  setNotifyMessage('');
                                                }}
                                                className="w-full px-3 py-2 text-left text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 flex items-center gap-2 cursor-pointer"
                                              >
                                                <MessageSquare className="w-3.5 h-3.5" />
                                                <span>ផ្ញើសារជូនដំណឹង</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setOpenRowMenuId(null);
                                                  setTaskPreselectTeacherUid(
                                                    tr.entry.uid
                                                  );
                                                  setCreateTaskOpen(true);
                                                }}
                                                className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                                              >
                                                <ClipboardList className="w-3.5 h-3.5" />
                                                <span>ចាត់ការងារថ្មី</span>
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

                            {(teacherStatusFilter === 'all' ||
                              teacherStatusFilter === 'pending') &&
                              pendingSchoolInvites.length > 0 && (
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between px-1">
                                    <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                      គ្រូដែលបានអញ្ជើញ (រង់ចាំចូលគណនី ·{' '}
                                      {toKhmerDigits(pendingSchoolInvites.length)})
                                    </h3>
                                  </div>
                                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                                    {pendingSchoolInvites.map((inv) => (
                                      <div
                                        key={inv.id}
                                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                                      >
                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                          <div className="w-9 h-9 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold text-xs flex items-center justify-center shrink-0">
                                            <Mail className="w-4 h-4" />
                                          </div>
                                          <div className="min-w-0">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                                {inv.fullName}
                                              </span>
                                              <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-bold">
                                                បានអញ្ជើញ · រង់ចាំចូល
                                              </span>
                                            </div>
                                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono-num">
                                              {inv.email}
                                              {inv.className ? ` · ${inv.className}` : ''}
                                            </div>
                                          </div>
                                        </div>

                                        <div className="flex items-center gap-1.5 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const msg = `សួស្តី ${inv.fullName}! សាលា "${activeSchool?.name}" (កូដ ${activeSchool?.code}) សូមអញ្ជើញអ្នកចូលប្រើ School Digital ដោយប្រើអ៊ីមែល ${inv.email}`;
                                              void navigator.clipboard
                                                ?.writeText(msg)
                                                .then(() =>
                                                  showToast('បានចម្លងព័ត៌មានអញ្ជើញរួចរាល់!')
                                                )
                                                .catch(() => undefined);
                                            }}
                                            title="ចម្លងសារអញ្ជើញ"
                                            className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                                          >
                                            <Copy className="w-3.5 h-3.5" />
                                            <span>ចម្លង</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              void resendTeacherInvite(inv)
                                                .then(() =>
                                                  refreshSchoolData(activeSchool?.id, false)
                                                )
                                                .then(() =>
                                                  showToast(
                                                    `បានរំលឹកការអញ្ជើញទៅ ${inv.fullName} រួចរាល់។`
                                                  )
                                                )
                                                .catch((err) =>
                                                  setErrorMsg(
                                                    err instanceof Error
                                                      ? err.message
                                                      : 'មិនអាចផ្ញើម្តងទៀតបានទេ។'
                                                  )
                                                );
                                            }}
                                            title="រំលឹកម្តងទៀត"
                                            className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                                          >
                                            រំលឹក
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              void deleteTeacherInvite(inv.id)
                                                .then(() =>
                                                  refreshSchoolData(activeSchool?.id, false)
                                                )
                                                .then(() =>
                                                  showToast('បានលុបការអញ្ជើញរួចរាល់។')
                                                )
                                                .catch((err) =>
                                                  setErrorMsg(
                                                    err instanceof Error
                                                      ? err.message
                                                      : 'មិនអាចលុបការអញ្ជើញបានទេ។'
                                                  )
                                                );
                                            }}
                                            title="លុបការអញ្ជើញ"
                                            className="w-8 h-8 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        {/* Student Filter Chips */}
                        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                          {(
                            [
                              { key: 'all', label: `ទាំងអស់ ${allStudents.length}` },
                              {
                                key: 'female',
                                label: `ស្រី ${
                                  allStudents.filter((s) => s.gender === 'ស្រី')
                                    .length
                                }`,
                              },
                              {
                                key: 'male',
                                label: `ប្រុស ${
                                  allStudents.filter((s) => s.gender === 'ប្រុស')
                                    .length
                                }`,
                              },
                            ] as Array<{ key: StudentFilter; label: string }>
                          ).map((chip) => {
                            const active = studentFilter === chip.key;
                            return (
                              <button
                                key={chip.key}
                                type="button"
                                onClick={() => setStudentFilter(chip.key)}
                                className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                                  active
                                    ? 'bg-[#0F4C81] text-white shadow-xs'
                                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {chip.label}
                              </button>
                            );
                          })}
                        </div>

                        {filteredStudents.length === 0 ? (
                          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-8 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                            មិនទាន់មានទិន្នន័យសិស្ស
                          </div>
                        ) : (
                          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                            {filteredStudents.map((stu) => {
                              const menuOpen =
                                openRowMenuId === `s_${stu.classId}_${stu.id}`;
                              return (
                                <div
                                  key={`${stu.classId}_${stu.id}`}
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
                                        {stu.className} · {stu.gender}
                                        {stu.averageScore !== null
                                          ? ` · មធ្យម ${stu.averageScore.toFixed(1)}`
                                          : ''}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="relative shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenRowMenuId(
                                          menuOpen
                                            ? null
                                            : `s_${stu.classId}_${stu.id}`
                                        )
                                      }
                                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                    >
                                      <MoreVertical className="w-4 h-4" />
                                    </button>
                                    {menuOpen && (
                                      <div className="absolute right-0 mt-1 w-44 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1 z-30">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenRowMenuId(null);
                                            setActiveTab('classes');
                                            setSelectedClassId(stu.classId);
                                          }}
                                          className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                                        >
                                          <Home className="w-3.5 h-3.5" />
                                          <span>មើលក្នុងថ្នាក់</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenRowMenuId(null);
                                            setEditingStudent(stu);
                                            setStudentDefaultClassId(stu.classId);
                                            setStudentModalOpen(true);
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
                                            setTransferStudent(stu);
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
                                            setRemoveStudent(stu);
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
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* =================================================== */}
                {/* TAB 4: TASKS (ការងាររបស់គ្រូ — PDF Page 1 Screen 4) */}
                {/* =================================================== */}
                {activeTab === 'tasks' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h1 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                        ការងារ
                      </h1>
                      {tasksSubTab === 'teacher_tasks' && (
                        <button
                          type="button"
                          onClick={() => {
                            setTaskPreselectTeacherUid(undefined);
                            setCreateTaskOpen(true);
                          }}
                          className="min-h-[40px] px-3.5 rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>ចាត់ការងារ</span>
                        </button>
                      )}
                    </div>

                    {/* Segmented 2-Tab Pill Bar (Screenshot 1) */}
                    <div className="flex justify-center">
                      <div
                        role="tablist"
                        aria-label="ប្រភេទការងារ"
                        className="w-full max-w-[540px] p-1 rounded-full bg-slate-200/80 dark:bg-slate-800 border border-slate-300/80 dark:border-slate-700 grid grid-cols-2 gap-1"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={tasksSubTab === 'approvals'}
                          onClick={() => setTasksSubTab('approvals')}
                          className={`min-h-[42px] px-4 rounded-full text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
                            tasksSubTab === 'approvals'
                              ? 'bg-[#b3c5e4] dark:bg-blue-900/80 text-slate-900 dark:text-white shadow-xs border border-blue-300/60 dark:border-blue-700'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          ការងារត្រូវអនុម័ត
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={tasksSubTab === 'teacher_tasks'}
                          onClick={() => setTasksSubTab('teacher_tasks')}
                          className={`min-h-[42px] px-4 rounded-full text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
                            tasksSubTab === 'teacher_tasks'
                              ? 'bg-[#b3c5e4] dark:bg-blue-900/80 text-slate-900 dark:text-white shadow-xs border border-blue-300/60 dark:border-blue-700'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          ការងាររបស់គ្រូ
                        </button>
                      </div>
                    </div>

                    {tasksSubTab === 'approvals' && activeSchool ? (
                      <PrincipalReportApprovalView
                        user={user}
                        userProfile={userProfile}
                        school={activeSchool}
                        classes={classes}
                        principalStudents={principalStudents}
                        teachers={teachers}
                        gradebooksByTeacher={gradebooksByTeacher}
                        reportApprovals={reportApprovals}
                        onApprovalChanged={handleApprovalChanged}
                        onShowToast={showToast}
                      />
                    ) : (
                      <>

                    {/* Status Filter Chips */}
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                      {(
                        [
                          { key: 'all', label: `ទាំងអស់ ${taskCounts.all}` },
                          {
                            key: 'active',
                            label: `កំពុងដំណើរការ ${taskCounts.active}`,
                          },
                          { key: 'overdue', label: `ហួសកំណត់ ${taskCounts.overdue}` },
                          {
                            key: 'completed',
                            label: `រួចរាល់ ${taskCounts.completed}`,
                          },
                        ] as Array<{ key: TaskStatusFilter; label: string }>
                      ).map((chip) => {
                        const active = taskStatusFilter === chip.key;
                        return (
                          <button
                            key={chip.key}
                            type="button"
                            onClick={() => setTaskStatusFilter(chip.key)}
                            className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                              active
                                ? 'bg-[#0F4C81] text-white shadow-xs'
                                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>

                    {filteredTasks.length === 0 ? (
                      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-3">
                        <ClipboardList className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                        <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                          {tasks.length === 0
                            ? 'មិនទាន់មានការងារដែលបានចាត់ជូនគ្រូទេ'
                            : 'គ្មានការងារក្នុងក្រុមនេះទេ'}
                        </div>
                        {tasks.length === 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setTaskPreselectTeacherUid(undefined);
                              setCreateTaskOpen(true);
                            }}
                            className="min-h-[40px] px-4 rounded-xl bg-[#0F4C81] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                            <span>ចាត់ការងារដំបូង</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredTasks.map(
                          ({
                            task,
                            targets,
                            completedCount,
                            diffDays,
                            isCompleted,
                            isOverdue,
                          }) => {
                            const totalTargets = Math.max(targets.length, 0);
                            const pct =
                              totalTargets > 0
                                ? Math.round((completedCount / totalTargets) * 100)
                                : isCompleted
                                ? 100
                                : 0;

                            const statusBadge = isCompleted
                              ? {
                                  label: 'រួចរាល់',
                                  cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
                                }
                              : isOverdue
                              ? {
                                  label: `ហួសកំណត់ ${toKhmerDigits(
                                    Math.abs(diffDays)
                                  )} ថ្ងៃ`,
                                  cls: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300',
                                }
                              : diffDays === 0
                              ? {
                                  label: 'កំណត់ថ្ងៃនេះ',
                                  cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
                                }
                              : {
                                  label: `កំណត់ ${toKhmerDigits(diffDays)} ថ្ងៃ`,
                                  cls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300',
                                };

                            const barColor = isCompleted
                              ? 'bg-emerald-500'
                              : isOverdue
                              ? 'bg-rose-500'
                              : 'bg-[#0F4C81] dark:bg-blue-500';

                            const targetSummary =
                              task.targetScope === 'all'
                                ? 'គ្រូបន្ទុកថ្នាក់ទាំងអស់'
                                : task.targetScope === 'byClass'
                                ? `ថ្នាក់ទី ${task.targetGrades
                                    .map((g) => toKhmerDigits(g))
                                    .join(', ')}`
                                : targets.length > 0
                                ? targets
                                    .slice(0, 2)
                                    .map((t) => t.displayName)
                                    .join(', ') +
                                  (targets.length > 2
                                    ? ` +${toKhmerDigits(targets.length - 2)}`
                                    : '')
                                : 'គ្រូដែលបានជ្រើស';

                            return (
                              <div
                                key={task.id}
                                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3 shadow-xs"
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                                      {task.title}
                                    </h3>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                      {targetSummary}
                                    </p>
                                  </div>
                                  <span
                                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${statusBadge.cls}`}
                                  >
                                    {statusBadge.label}
                                  </span>
                                </div>

                                <div className="space-y-1.5">
                                  <div className="flex justify-end text-xs font-bold font-mono-num text-slate-700 dark:text-slate-300">
                                    {completedCount}/{totalTargets}
                                  </div>
                                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                    <div
                                      className={`h-full rounded-full transition-all ${barColor}`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>

                                <div className="pt-1 flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <div className="flex -space-x-1.5">
                                      {targets.slice(0, 4).map((t) => (
                                        <span
                                          key={t.uid}
                                          className={`w-6 h-6 rounded-full border-2 border-white dark:border-slate-900 text-[10px] font-bold flex items-center justify-center ${avatarToneFor(
                                            t.uid
                                          )}`}
                                        >
                                          {t.displayName.trim().charAt(0).toUpperCase() ||
                                            'គ'}
                                        </span>
                                      ))}
                                    </div>
                                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 font-mono-num">
                                      {toKhmerDigits(totalTargets)} គ្រូ
                                    </span>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => setReviewingTask(task)}
                                    className="text-xs font-bold text-[#0F4C81] dark:text-blue-400 hover:underline flex items-center gap-0.5 cursor-pointer"
                                  >
                                    <span>ពិនិត្យ</span>
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          }
                        )}
                      </div>
                    )}
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
          </main>
          <AppFooter />
        </div>
      </div>

      {/* Mobile Fixed Bottom Navigation (matches PDF 4 tabs) */}
      <nav
        aria-label="ម៉ឺនុយនាយកសាលាលើទូរសព្ទ"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-[68px] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800 grid grid-cols-4 items-center gap-1 px-2 py-1.5 shadow-[0_-4px_16px_-6px_rgba(15,23,42,0.1)]"
      >
        {(
          [
            {
              key: 'overview',
              label: 'ទិដ្ឋភាព',
              Icon: LayoutGrid,
              activeCls:
                'bg-blue-100/95 dark:bg-blue-900/55 text-blue-800 dark:text-blue-200 ring-1 ring-blue-300/90 dark:ring-blue-700/80 shadow-xs',
              activeIconCls: 'text-blue-700 dark:text-blue-300',
              idleIconCls: 'text-[#0F4C81] dark:text-blue-400',
            },
            {
              key: 'classes',
              label: 'ថ្នាក់',
              Icon: Home,
              activeCls:
                'bg-sky-100/95 dark:bg-sky-900/55 text-sky-800 dark:text-sky-200 ring-1 ring-sky-300/90 dark:ring-sky-700/80 shadow-xs',
              activeIconCls: 'text-sky-700 dark:text-sky-300',
              idleIconCls: 'text-sky-600 dark:text-sky-400',
            },
            {
              key: 'directory',
              label: 'គ្រូ/សិស្ស',
              Icon: Users,
              activeCls:
                'bg-indigo-100/95 dark:bg-indigo-900/55 text-indigo-800 dark:text-indigo-200 ring-1 ring-indigo-300/90 dark:ring-indigo-700/80 shadow-xs',
              activeIconCls: 'text-indigo-700 dark:text-indigo-300',
              idleIconCls: 'text-indigo-600 dark:text-indigo-400',
            },
            {
              key: 'tasks',
              label: 'ការងារ',
              Icon: ClipboardCheck,
              activeCls:
                'bg-emerald-100/95 dark:bg-emerald-900/55 text-emerald-800 dark:text-emerald-200 ring-1 ring-emerald-300/90 dark:ring-emerald-700/80 shadow-xs',
              activeIconCls: 'text-emerald-700 dark:text-emerald-300',
              idleIconCls: 'text-emerald-600 dark:text-emerald-400',
            },
          ] as Array<{
            key: PrincipalTabKey;
            label: string;
            Icon: React.ComponentType<{ className?: string }>;
            activeCls: string;
            activeIconCls: string;
            idleIconCls: string;
          }>
        ).map(({ key, label, Icon, activeCls, activeIconCls, idleIconCls }) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                setSelectedClassId(null);
                setActiveTab(key);
              }}
              className={`h-13 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-all active:scale-95 cursor-pointer ${
                active
                  ? activeCls
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? activeIconCls : idleIconCls}`} />
              <span className="leading-none">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <PrincipalClassFormModal
        open={classModalOpen}
        editingClass={editingClass}
        teachers={teachers}
        defaultAcademicYear={defaultAcademicYear}
        onClose={() => {
          setClassModalOpen(false);
          setEditingClass(null);
        }}
        onSave={handleSaveClass}
      />

      <PrincipalAssignTeacherModal
        open={Boolean(assignTeacherClass)}
        classRecord={assignTeacherClass}
        teachers={teachers}
        onClose={() => setAssignTeacherClass(null)}
        onAssign={handleAssignTeacher}
      />

      <PrincipalStudentFormModal
        open={studentModalOpen}
        editingStudent={editingStudent}
        defaultClassId={studentDefaultClassId}
        classes={classes}
        onClose={() => {
          setStudentModalOpen(false);
          setEditingStudent(null);
        }}
        onSaveSingle={handleSaveSingleStudent}
        onImportExcel={handleImportExcelStudents}
      />

      <PrincipalTransferStudentModal
        open={Boolean(transferStudent)}
        student={transferStudent}
        classes={classes}
        studentCountsByClass={studentCountsByClass}
        onClose={() => setTransferStudent(null)}
        onConfirmTransfer={handleConfirmTransferStudent}
      />

      <PrincipalRemoveStudentModal
        open={Boolean(removeStudent)}
        student={removeStudent}
        onClose={() => setRemoveStudent(null)}
        onConfirmRemove={handleConfirmRemoveStudent}
      />

      <PrincipalCreateTaskModal
        open={createTaskOpen}
        teachers={teachers}
        preselectedTeacherUid={taskPreselectTeacherUid}
        onClose={() => {
          setCreateTaskOpen(false);
          setTaskPreselectTeacherUid(undefined);
        }}
        onCreateTask={handleCreateTask}
      />

      <PrincipalTaskReviewModal
        open={Boolean(reviewingTask)}
        task={reviewingTask}
        teachers={teachers}
        classes={classes}
        onClose={() => setReviewingTask(null)}
        onUpdateProgress={handleUpdateTaskProgress}
        onSendReminder={handleSendTaskReminder}
        onDeleteTask={handleDeleteTask}
      />

      <PrincipalCreateSchoolModal
        open={createSchoolOpen}
        defaultSchoolName={directoryEntry?.schoolName || ''}
        onClose={() => setCreateSchoolOpen(false)}
        onCreate={handleCreateSchool}
      />

      <PrincipalInviteTeacherModal
        open={inviteModalOpen}
        school={activeSchool}
        classes={classes}
        onClose={() => setInviteModalOpen(false)}
        onCreateInvite={handleCreateInviteByPrincipal}
      />

      {/* Direct Teacher Notification Modal */}
      {notifyTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 dark:bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  ផ្ញើសារជូនដំណឹង
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  ទៅកាន់ {notifyTarget.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNotifyTarget(null)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSendDirectNotify} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  ចំណងជើង *
                </label>
                <input
                  type="text"
                  value={notifyTitle}
                  onChange={(e) => setNotifyTitle(e.target.value)}
                  placeholder="ឧ. រំលឹកបញ្ចូលពិន្ទុប្រចាំខែ"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  ខ្លឹមសារ *
                </label>
                <textarea
                  rows={3}
                  value={notifyMessage}
                  onChange={(e) => setNotifyMessage(e.target.value)}
                  placeholder="សូមបញ្ចូលសារជូនដំណឹង..."
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                />
              </div>
              <div className="pt-1 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setNotifyTarget(null)}
                  className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  បោះបង់
                </button>
                <button
                  type="submit"
                  disabled={
                    isSendingNotify || !notifyTitle.trim() || !notifyMessage.trim()
                  }
                  className="flex-1 min-h-[42px] rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {isSendingNotify ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>ផ្ញើសារ</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
