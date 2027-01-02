import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  CloudUpload,
  Download,
  ExternalLink,
  Home,
  LayoutDashboard,
  LayoutGrid,
  Loader2,
  LogOut,
  Mail,
  Moon,
  Sun,
  Users,
  X,
} from 'lucide-react';
import {
  AttendanceByMonth,
  AttendanceMark,
  AttendanceReasonsByMonth,
  ClassSettings,
  CompetencyRubricsByMonth,
  CompetencyRubricsByTerm,
  DEFAULT_SEMESTER_1_MONTHS,
  DEFAULT_SEMESTER_2_MONTHS,
  DomainGradesByTerm,
  Gender,
  KHMER_MONTHS,
  MONTHLY_SUBJECT_GROUPS,
  MonthlyScoresByMonth,
  RemarksMap,
  SEMESTER_EXAM_SUBJECTS,
  SemesterScoresByTerm,
  SpreadsheetInfo,
  Student,
  getAttendanceMonthYear,
  getMonthKey,
  getMonthlyScoresMonthYear,
  getMonthlySubjectLabelsScopeKey,
  getSemesterSubjectLabelsScopeKey,
  sanitizeCustomSemesterSubjectLabels,
  sanitizeCustomSemesterSubjectLabelsByTerm,
  sanitizeCustomSubjectLabels,
  sanitizeCustomSubjectLabelsByMonth,
  sanitizeHiddenAnnualCompetencyKeys,
  sanitizeHiddenMonthlySubjectKeys,
  sanitizeHiddenSemesterSubjectKeys,
  sortStudentsKhmer,
} from './types/gradebook';
import {
  CompetencyType,
  evaluateCompetencyRubric,
} from './constants/competencyRubrics';
import {
  auth,
  canUseRedirectFlow,
  clearAccessToken,
  emailSignIn,
  emailSignUp,
  getAccessToken,
  googleSignIn,
  googleSignInWithRedirect,
  initAuth,
  isInAppBrowser,
  isInIframe,
  logout,
  refreshVerifiedUser,
  resendVerificationEmail,
  sendPasswordReset,
  toFriendlyGoogleAuthError,
} from './services/googleAuth';
import {
  buildSyncPlan,
  createFormattedGradebookSheet,
  DriveSheetFile,
  GoogleApiError,
  listAppSpreadsheets,
  loadDataFromSpreadsheet,
  syncDataToSpreadsheet,
} from './services/googleSheets';
import {
  EXCEL_MIME_TYPE,
  ShareScope,
  buildShareFilename,
  generateLocalShareBlobs,
  isIosThirdPartyBrowser,
  parseAttendanceFromExcel,
  parseMonthlyScoresFromExcel,
  parseSemesterScoresFromExcel,
  shareFileViaNativeSheet,
  triggerExcelDownload,
} from './services/excelExport';
import {
  loadUserGradebookFromCloud,
  saveUserGradebookToCloud,
} from './services/gradebookCloud';
import { authenticateWithScannedQrCode } from './services/qrAuth';
import {
  loadLocalUserProfile,
  loadUserProfileFromCloud,
  saveLocalUserProfile,
  saveUserProfileToCloud,
  updateAuthProfileName,
  UserProfileData,
} from './services/userProfile';
import {
  deleteStudentPhotoFromCloud,
  loadLocalStudentPhotos,
  loadStudentPhotosFromCloud,
  saveLocalStudentPhotos,
  saveStudentPhotoToCloud,
  StudentPhotosMap,
} from './services/studentPhotos';
import { UserProfileProvider } from './contexts/UserProfileContext';
import { ReportApprovalProvider } from './contexts/ReportApprovalContext';
import {
  getCalendarYearForAcademicMonth,
  hasManualAttendanceMonthOverride,
  setManualAttendanceMonthOverride,
} from './utils/calculations';
import { toKhmerDigits } from './utils/khmerCalendar';
import { DashboardTab } from './components/DashboardTab';
import { AttendanceTab } from './components/AttendanceTab';
import {
  ScoresTab,
  ScoreEntryMode,
  ScoreScopeMode,
  ScoreViewMode,
} from './components/ScoresTab';
import { RosterAndSheetTab } from './components/RosterAndSheetTab';
import { MoreTab, MoreViewMode } from './components/MoreTab';
import { AuthPortalView } from './components/AuthPortalView';
import { AdminDashboard } from './components/AdminDashboard';
import { PrincipalDashboard } from './components/PrincipalDashboard';
import { AccountProfileModal } from './components/AccountProfileModal';
import { AccountSheetsModal } from './components/AccountSheetsModal';
import { SchoolClassInfoModal } from './components/SchoolClassInfoModal';
import {
  TeacherSignatureOverviewModal,
  TeacherSignaturePadModal,
} from './components/TeacherSignatureModal';
import { PrincipalSignatureStampModal } from './components/PrincipalSignatureStampModal';
import { NotificationBell } from './components/NotificationBell';
import { UserProfileMenu } from './components/UserProfileMenu';
import { WorkspaceRoleDropdown } from './components/WorkspaceRoleDropdown';
import { AppFooter } from './components/AppFooter';
import { ConfirmSyncModal, PendingSyncSummary } from './components/ConfirmSyncModal';
import { ExcelActionsMenu } from './components/ExcelActionsMenu';
import {
  AccountApprovalStatus,
  AppRole,
  isSystemAdminEmail,
} from './constants/admin';
import {
  DEFAULT_SECURITY_CONFIG,
  SystemSecurityConfig,
  TeacherDirectoryEntry,
  appendAuditLog,
  bindSelfTeacherSchoolByCode,
  checkEmailRegisteredInApp,
  clearPendingSignupMeta,
  findPendingInviteForEmail,
  getSystemSecurityConfig,
  getTeacherDirectoryEntry,
  loadPendingSignupMeta,
  lookupSchoolByCode,
  savePendingSignupMeta,
  syncSelfTeacherDirectoryOnAuth,
} from './services/adminPortal';
import {
  RecordToast,
  RecordToastCategory,
  RecordToastPhase,
  RecordToastState,
} from './components/RecordToast';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  ThemeMode,
  applyThemeMode,
  getInitialThemeMode,
  saveThemeMode,
} from './utils/theme';

type TabKey = 'dashboard' | 'attendance' | 'scores' | 'roster' | 'more';

const DRAFT_STORAGE_KEY_V2 = 'khmer_classbook_draft_v2';
const DRAFT_STORAGE_KEY_V1 = 'khmer_classbook_draft_v1';
const LAST_AUTH_UID_STORAGE_KEY = 'khmer_classbook_last_uid_v1';
const EXPLICIT_REDIRECT_LOGIN_KEY = 'khmer_classbook_explicit_redirect_login_v1';
const ACCESS_CACHE_PREFIX = 'khmer_classbook_access_v1_';
const WORKSPACE_MODE_PREFIX = 'khmer_classbook_workspace_mode_v1_';
const SCORES_SELECTION_PREFIX = 'khmer_classbook_scores_selection_v1_';

interface CachedAccessInfo {
  status: AccountApprovalStatus;
  role: AppRole;
  schoolName?: string;
  schoolCode?: string;
  className?: string;
}

function loadCachedAccessInfo(uid?: string | null): CachedAccessInfo | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(`${ACCESS_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedAccessInfo>;
    if (!parsed.status || !parsed.role) return null;
    return {
      status: parsed.status,
      role: parsed.role,
      schoolName: parsed.schoolName,
      schoolCode: parsed.schoolCode,
      className: parsed.className,
    };
  } catch {
    return null;
  }
}

function saveCachedAccessInfo(
  uid: string,
  entry: TeacherDirectoryEntry | null
): void {
  if (!uid) return;
  try {
    if (!entry) {
      localStorage.removeItem(`${ACCESS_CACHE_PREFIX}${uid}`);
      return;
    }
    const payload: CachedAccessInfo = {
      status: entry.status,
      role: entry.role,
      schoolName: entry.schoolName,
      schoolCode: entry.schoolCode,
      className: entry.className,
    };
    localStorage.setItem(`${ACCESS_CACHE_PREFIX}${uid}`, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

function loadWorkspaceMode(uid?: string | null): 'teacher' | 'principal' | 'admin' {
  if (!uid) return 'teacher';
  try {
    const raw = localStorage.getItem(`${WORKSPACE_MODE_PREFIX}${uid}`);
    if (raw === 'admin' || raw === 'principal') return raw;
    return 'teacher';
  } catch {
    return 'teacher';
  }
}

function saveWorkspaceMode(
  uid: string | null | undefined,
  mode: 'teacher' | 'principal' | 'admin'
): void {
  if (!uid) return;
  try {
    localStorage.setItem(`${WORKSPACE_MODE_PREFIX}${uid}`, mode);
  } catch {
    // ignore storage errors
  }
}

interface ScoresSelectionPrefs {
  entryMode: ScoreEntryMode;
  monthlyGroupKey: string;
  monthlySubjectKey: string;
  semesterSubKey: string;
}

function getDefaultScoresSelectionPrefs(): ScoresSelectionPrefs {
  return {
    entryMode: 'bySubject',
    monthlyGroupKey: MONTHLY_SUBJECT_GROUPS[0].key,
    monthlySubjectKey: MONTHLY_SUBJECT_GROUPS[0].subjects[0].key,
    semesterSubKey: SEMESTER_EXAM_SUBJECTS[0].key,
  };
}

function loadScoresSelectionPrefs(uid?: string | null): ScoresSelectionPrefs {
  const fallback = getDefaultScoresSelectionPrefs();
  try {
    const raw = localStorage.getItem(`${SCORES_SELECTION_PREFIX}${uid || 'guest'}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ScoresSelectionPrefs>;
    const entryMode: ScoreEntryMode =
      parsed.entryMode === 'byStudent' || parsed.entryMode === 'sheet'
        ? parsed.entryMode
        : 'bySubject';
    return {
      entryMode,
      monthlyGroupKey:
        typeof parsed.monthlyGroupKey === 'string' && parsed.monthlyGroupKey
          ? parsed.monthlyGroupKey
          : fallback.monthlyGroupKey,
      monthlySubjectKey:
        typeof parsed.monthlySubjectKey === 'string' && parsed.monthlySubjectKey
          ? parsed.monthlySubjectKey
          : fallback.monthlySubjectKey,
      semesterSubKey:
        typeof parsed.semesterSubKey === 'string' && parsed.semesterSubKey
          ? parsed.semesterSubKey
          : fallback.semesterSubKey,
    };
  } catch {
    return fallback;
  }
}

function saveScoresSelectionPrefs(
  uid: string | null | undefined,
  prefs: ScoresSelectionPrefs
): void {
  try {
    localStorage.setItem(
      `${SCORES_SELECTION_PREFIX}${uid || 'guest'}`,
      JSON.stringify(prefs)
    );
  } catch {
    // ignore storage errors
  }
}

function getLastKnownAuthUid(): string | null {
  try {
    const raw = localStorage.getItem(LAST_AUTH_UID_STORAGE_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

function saveLastKnownAuthUid(uid: string | null): void {
  try {
    if (uid) {
      localStorage.setItem(LAST_AUTH_UID_STORAGE_KEY, uid);
    } else {
      localStorage.removeItem(LAST_AUTH_UID_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

interface DraftState {
  settings: ClassSettings;
  students: Student[];
  attendanceByMonth: AttendanceByMonth;
  attendanceReasonsByMonth: AttendanceReasonsByMonth;
  monthlyScoresByMonth: MonthlyScoresByMonth;
  competencyRubricsByMonth: CompetencyRubricsByMonth;
  semesterScoresByTerm: SemesterScoresByTerm;
  competencyRubricsByTerm: CompetencyRubricsByTerm;
  domainGradesByTerm: DomainGradesByTerm;
  remarks: RemarksMap;
  activeSheet: SpreadsheetInfo | null;
  updatedAt?: number;
  pendingSheetSync?: boolean;
  hasLocalRecord?: boolean;
}

const now = new Date();
const defaultAcademicStart =
  now.getMonth() + 1 >= 11 ? now.getFullYear() : now.getFullYear() - 1;
const DEFAULT_SETTINGS: ClassSettings = {
  schoolName: 'សាលាបឋមសិក្សា',
  districtAdmin: '',
  educationOffice: '',
  schoolCluster: '',
  directorTitle: 'នាយកសាលា',
  directorName: '',
  className: '',
  teacherName: '',
  academicYear: `${defaultAcademicStart}-${defaultAcademicStart + 1}`,
  month: now.getMonth() + 1,
  year: now.getFullYear(),
  attendanceMonth: now.getMonth() + 1,
  attendanceYear: now.getFullYear(),
  monthlyMonth: now.getMonth() + 1,
  monthlyYear: now.getFullYear(),
  semester: 1,
  maxScore: 10,
  semester1Months: DEFAULT_SEMESTER_1_MONTHS,
  semester2Months: DEFAULT_SEMESTER_2_MONTHS,
};

function getDraftStorageKey(uid?: string | null): string {
  return uid ? `${DRAFT_STORAGE_KEY_V2}_${uid}` : DRAFT_STORAGE_KEY_V2;
}

function createFreshDraft(authedUser?: User | null): DraftState {
  return {
    settings: {
      ...DEFAULT_SETTINGS,
      teacherName: authedUser?.displayName || DEFAULT_SETTINGS.teacherName,
    },
    students: [],
    attendanceByMonth: {},
    attendanceReasonsByMonth: {},
    monthlyScoresByMonth: {},
    competencyRubricsByMonth: {},
    semesterScoresByTerm: {},
    competencyRubricsByTerm: {},
    domainGradesByTerm: {},
    remarks: {},
    activeSheet: null,
  };
}

function createSignedOutDraft(): DraftState {
  return {
    settings: { ...DEFAULT_SETTINGS },
    students: [],
    attendanceByMonth: {},
    attendanceReasonsByMonth: {},
    monthlyScoresByMonth: {},
    competencyRubricsByMonth: {},
    semesterScoresByTerm: {},
    competencyRubricsByTerm: {},
    domainGradesByTerm: {},
    remarks: {},
    activeSheet: null,
    updatedAt: 0,
    pendingSheetSync: false,
    hasLocalRecord: false,
  };
}

function normalizeLoadedSettings(
  rawSettings: Partial<ClassSettings> | undefined,
  uid?: string | null
): ClassSettings {
  const s = rawSettings || {};
  const baseMonth = typeof s.month === 'number' ? s.month : DEFAULT_SETTINGS.month;
  const baseYear = typeof s.year === 'number' ? s.year : DEFAULT_SETTINGS.year;
  const cleanCustomLabels = sanitizeCustomSubjectLabels(s.customSubjectLabels);
  const cleanCustomLabelsByMonth = sanitizeCustomSubjectLabelsByMonth(
    s.customSubjectLabelsByMonth
  );
  const cleanCustomSemesterLabels = sanitizeCustomSemesterSubjectLabels(
    s.customSemesterSubjectLabels
  );
  const cleanCustomSemesterLabelsByTerm = sanitizeCustomSemesterSubjectLabelsByTerm(
    s.customSemesterSubjectLabelsByTerm
  );
  const cleanHiddenMonthlySubjects = sanitizeHiddenMonthlySubjectKeys(
    s.hiddenMonthlySubjectKeys
  );
  const cleanHiddenSemesterSubjects = sanitizeHiddenSemesterSubjectKeys(
    s.hiddenSemesterSubjectKeys
  );
  const cleanHiddenAnnualCompetencies = sanitizeHiddenAnnualCompetencyKeys(
    s.hiddenAnnualCompetencyKeys
  );
  const normalized: ClassSettings = {
    ...DEFAULT_SETTINGS,
    ...s,
    districtAdmin: typeof s.districtAdmin === 'string' ? s.districtAdmin : '',
    educationOffice: typeof s.educationOffice === 'string' ? s.educationOffice : '',
    schoolCluster: typeof s.schoolCluster === 'string' ? s.schoolCluster : '',
    directorTitle:
      s.directorTitle === 'នាយិកាសាលា' || s.directorTitle === 'នាយិកា'
        ? 'នាយិកាសាលា'
        : 'នាយកសាលា',
    directorName: typeof s.directorName === 'string' ? s.directorName : '',
    maxScore: 10,
    attendanceMonth:
      typeof s.attendanceMonth === 'number' ? s.attendanceMonth : baseMonth,
    attendanceYear:
      typeof s.attendanceYear === 'number' ? s.attendanceYear : baseYear,
    monthlyMonth:
      typeof s.monthlyMonth === 'number' ? s.monthlyMonth : baseMonth,
    monthlyYear:
      typeof s.monthlyYear === 'number' ? s.monthlyYear : baseYear,
    semester1Months: Array.isArray(s.semester1Months)
      ? s.semester1Months
      : DEFAULT_SEMESTER_1_MONTHS,
    semester2Months: Array.isArray(s.semester2Months)
      ? s.semester2Months
      : DEFAULT_SEMESTER_2_MONTHS,
  };
  const now = new Date();
  const nowYear = now.getFullYear();
  const nowMonth = now.getMonth() + 1;
  const attMonthVal = normalized.attendanceMonth ?? nowMonth;
  const attYearVal = normalized.attendanceYear ?? nowYear;
  if (
    attYearVal * 12 + attMonthVal < nowYear * 12 + nowMonth &&
    !hasManualAttendanceMonthOverride(uid, now)
  ) {
    normalized.attendanceMonth = nowMonth;
    normalized.attendanceYear = nowYear;
  }
  if (Object.keys(cleanCustomLabels).length > 0) {
    normalized.customSubjectLabels = cleanCustomLabels;
  } else {
    delete normalized.customSubjectLabels;
  }
  if (Object.keys(cleanCustomLabelsByMonth).length > 0) {
    normalized.customSubjectLabelsByMonth = cleanCustomLabelsByMonth;
  } else {
    delete normalized.customSubjectLabelsByMonth;
  }
  if (Object.keys(cleanCustomSemesterLabels).length > 0) {
    normalized.customSemesterSubjectLabels = cleanCustomSemesterLabels;
  } else {
    delete normalized.customSemesterSubjectLabels;
  }
  if (Object.keys(cleanCustomSemesterLabelsByTerm).length > 0) {
    normalized.customSemesterSubjectLabelsByTerm = cleanCustomSemesterLabelsByTerm;
  } else {
    delete normalized.customSemesterSubjectLabelsByTerm;
  }
  if (cleanHiddenMonthlySubjects.length > 0) {
    normalized.hiddenMonthlySubjectKeys = cleanHiddenMonthlySubjects;
  } else {
    delete normalized.hiddenMonthlySubjectKeys;
  }
  if (cleanHiddenSemesterSubjects.length > 0) {
    normalized.hiddenSemesterSubjectKeys = cleanHiddenSemesterSubjects;
  } else {
    delete normalized.hiddenSemesterSubjectKeys;
  }
  if (cleanHiddenAnnualCompetencies.length > 0) {
    normalized.hiddenAnnualCompetencyKeys = cleanHiddenAnnualCompetencies;
  } else {
    delete normalized.hiddenAnnualCompetencyKeys;
  }
  return normalized;
}

function loadDraft(uid?: string | null, authedUser?: User | null): DraftState {
  try {
    const rawV2 = localStorage.getItem(getDraftStorageKey(uid));
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      const parsedUpdatedAt =
        typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0;
      if (!uid && parsedUpdatedAt <= 0) {
        return createSignedOutDraft();
      }
      return {
        settings: normalizeLoadedSettings(parsed.settings, uid),
        students: Array.isArray(parsed.students) ? sortStudentsKhmer(parsed.students) : [],
        attendanceByMonth: parsed.attendanceByMonth || {},
        attendanceReasonsByMonth: parsed.attendanceReasonsByMonth || {},
        monthlyScoresByMonth: parsed.monthlyScoresByMonth || {},
        competencyRubricsByMonth: parsed.competencyRubricsByMonth || {},
        semesterScoresByTerm: parsed.semesterScoresByTerm || {},
        competencyRubricsByTerm: parsed.competencyRubricsByTerm || {},
        domainGradesByTerm: parsed.domainGradesByTerm || {},
        remarks: parsed.remarks || {},
        activeSheet: parsed.activeSheet || null,
        updatedAt: parsedUpdatedAt,
        pendingSheetSync: Boolean(parsed.pendingSheetSync),
        hasLocalRecord: true,
      };
    }

    // For a logged-in account with no saved per-UID draft yet, start with a clean account workspace
    if (uid) {
      return {
        ...createFreshDraft(authedUser),
        updatedAt: 0,
        pendingSheetSync: false,
        hasLocalRecord: false,
      };
    }
  } catch {
    // ignore storage errors
  }
  return uid
    ? {
        ...createFreshDraft(authedUser),
        updatedAt: 0,
        pendingSheetSync: false,
        hasLocalRecord: false,
      }
    : createSignedOutDraft();
}

export default function App() {
  const initialCachedUid = useMemo(
    () => auth.currentUser?.uid || getLastKnownAuthUid(),
    []
  );
  const initialDraft = useMemo(
    () => loadDraft(initialCachedUid, auth.currentUser),
    [initialCachedUid]
  );
  const [draftOwnerUid, setDraftOwnerUid] = useState<string | null>(initialCachedUid);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => getInitialThemeMode());

  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [scoreScope, setScoreScope] = useState<ScoreScopeMode>('monthly');
  const [scoresViewMode, setScoresViewMode] = useState<ScoreViewMode>('overview');
  const [moreViewMode, setMoreViewMode] = useState<MoreViewMode>('overview');
  useEffect(() => {
    if (activeTab !== 'scores') {
      setScoresViewMode('overview');
    }
    if (activeTab !== 'more') {
      setMoreViewMode('overview');
    }
  }, [activeTab]);
  const [scoresPrefs, setScoresPrefs] = useState<ScoresSelectionPrefs>(() =>
    loadScoresSelectionPrefs(initialCachedUid)
  );
  useEffect(() => {
    setScoresPrefs(loadScoresSelectionPrefs(draftOwnerUid));
  }, [draftOwnerUid]);
  const [settings, setSettings] = useState<ClassSettings>(initialDraft.settings);
  const [students, setStudents] = useState<Student[]>(initialDraft.students);
  const [attendanceByMonth, setAttendanceByMonth] = useState<AttendanceByMonth>(
    initialDraft.attendanceByMonth
  );
  const [attendanceReasonsByMonth, setAttendanceReasonsByMonth] =
    useState<AttendanceReasonsByMonth>(initialDraft.attendanceReasonsByMonth);
  const [monthlyScoresByMonth, setMonthlyScoresByMonth] = useState<MonthlyScoresByMonth>(
    initialDraft.monthlyScoresByMonth
  );
  const [competencyRubricsByMonth, setCompetencyRubricsByMonth] =
    useState<CompetencyRubricsByMonth>(initialDraft.competencyRubricsByMonth);
  const [semesterScoresByTerm, setSemesterScoresByTerm] = useState<SemesterScoresByTerm>(
    initialDraft.semesterScoresByTerm
  );
  const [competencyRubricsByTerm, setCompetencyRubricsByTerm] =
    useState<CompetencyRubricsByTerm>(initialDraft.competencyRubricsByTerm);
  const [domainGradesByTerm, setDomainGradesByTerm] = useState<DomainGradesByTerm>(
    initialDraft.domainGradesByTerm
  );
  const [remarks, setRemarks] = useState<RemarksMap>(initialDraft.remarks);
  const [activeSheet, setActiveSheet] = useState<SpreadsheetInfo | null>(
    initialDraft.activeSheet
  );

  // Auth & Workspace state (tokens stored strictly in memory via googleAuth.ts)
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [isAuthReady, setIsAuthReady] = useState<boolean>(() => Boolean(auth.currentUser));
  const [userProfile, setUserProfile] = useState<UserProfileData | null>(() =>
    initialCachedUid ? loadLocalUserProfile(initialCachedUid) : null
  );
  const [studentPhotos, setStudentPhotos] = useState<StudentPhotosMap>(() =>
    loadLocalStudentPhotos(initialCachedUid)
  );
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isSchoolInfoModalOpen, setIsSchoolInfoModalOpen] = useState(false);
  const [isAccountSheetsModalOpen, setIsAccountSheetsModalOpen] = useState(false);
  const [isSignatureOverviewOpen, setIsSignatureOverviewOpen] = useState(false);
  const [isSignaturePadOpen, setIsSignaturePadOpen] = useState(false);
  const [isSignatureStampOpen, setIsSignatureStampOpen] = useState(false);
  const [isPrincipalSignaturePadOpen, setIsPrincipalSignaturePadOpen] = useState(false);
  const signatureSavedCallbackRef = useRef<((dataUrl: string) => void) | null>(null);
  const [authRefreshTick, setAuthRefreshTick] = useState(0);
  const [hasToken, setHasToken] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isHydratingAccount, setIsHydratingAccount] = useState(false);
  const [isCheckingVerification, setIsCheckingVerification] = useState(false);
  const [isResendingVerification, setIsResendingVerification] = useState(false);
  const [isCheckingApproval, setIsCheckingApproval] = useState(false);
  const [securityConfig, setSecurityConfig] = useState<SystemSecurityConfig>(
    DEFAULT_SECURITY_CONFIG
  );
  const [directoryEntry, setDirectoryEntry] =
    useState<TeacherDirectoryEntry | null>(null);
  const [cachedAccess, setCachedAccess] = useState<CachedAccessInfo | null>(() =>
    initialCachedUid ? loadCachedAccessInfo(initialCachedUid) : null
  );
  const [isAccessChecked, setIsAccessChecked] = useState<boolean>(() =>
    Boolean(
      auth.currentUser?.emailVerified &&
        isSystemAdminEmail(auth.currentUser?.email)
    )
  );
  const [workspaceMode, setWorkspaceMode] = useState<'teacher' | 'principal' | 'admin'>(() =>
    initialCachedUid ? loadWorkspaceMode(initialCachedUid) : 'teacher'
  );
  const [driveFiles, setDriveFiles] = useState<DriveSheetFile[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const isEmailVerified = Boolean(user?.emailVerified) && authRefreshTick >= 0;
  const isSystemAdmin = Boolean(
    user?.emailVerified && isSystemAdminEmail(user?.email)
  );
  const isAdmin = Boolean(
    user?.emailVerified &&
      (isSystemAdmin ||
        (directoryEntry?.role === 'school_admin' &&
          directoryEntry?.status === 'active') ||
        (!isAccessChecked &&
          cachedAccess?.role === 'school_admin' &&
          cachedAccess?.status === 'active'))
  );

  // Sync & Feedback state
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(
    Boolean(initialDraft.pendingSheetSync)
  );
  const [editVersion, setEditVersion] = useState(0);
  const [autoSaveState, setAutoSaveState] = useState<
    'idle' | 'saving' | 'saved_local' | 'saved_cloud' | 'synced_sheet'
  >(initialDraft.hasLocalRecord ? 'saved_local' : 'idle');
  const [pendingSync, setPendingSync] = useState<PendingSyncSummary | null>(null);
  const [pendingTitle, setPendingTitle] = useState<string>('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isPreparingShare, setIsPreparingShare] = useState(false);
  const [isImportingExcel, setIsImportingExcel] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
    isAuthHelp?: boolean;
  } | null>(null);
  const [topToast, setTopToast] = useState<{
    id: number;
    text: string;
  } | null>(null);
  const [recordToast, setRecordToast] = useState<RecordToastState | null>(null);
  const [isSignOutConfirmOpen, setIsSignOutConfirmOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  useEffect(() => {
    if (!isSignOutConfirmOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSigningOut) {
        setIsSignOutConfirmOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isSignOutConfirmOpen, isSigningOut]);

  useEffect(() => {
    if (!bannerMsg || bannerMsg.isAuthHelp) return;
    const delayMs = bannerMsg.type === 'success' ? 3500 : 4500;
    const timer = window.setTimeout(() => {
      setBannerMsg(null);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [bannerMsg]);

  useEffect(() => {
    applyThemeMode(themeMode);
  }, [themeMode]);

  useEffect(() => {
    void getSystemSecurityConfig()
      .then((cfg) => setSecurityConfig(cfg))
      .catch(() => {});
  }, []);

  const handleChangeTheme = (nextMode: ThemeMode) => {
    saveThemeMode(nextMode);
    applyThemeMode(nextMode);
    setThemeMode(nextMode);
  };

  const handleChangeWorkspaceMode = (nextMode: 'teacher' | 'principal' | 'admin') => {
    saveWorkspaceMode(user?.uid, nextMode);
    React.startTransition(() => {
      setWorkspaceMode(nextMode);
    });
  };

  const { month: attendanceMonth, year: attendanceYear } = getAttendanceMonthYear(settings);
  const { month: monthlyMonth, year: monthlyYear } = getMonthlyScoresMonthYear(settings);

  const attendanceMonthKey = getMonthKey(attendanceYear, attendanceMonth);
  const monthlyMonthKey = getMonthKey(monthlyYear, monthlyMonth);
  const currentTermKey = String(settings.semester);

  const currentAttendance = attendanceByMonth[attendanceMonthKey] || {};
  const currentAttendanceReasons = attendanceReasonsByMonth[attendanceMonthKey] || {};
  const currentMonthlyScores = monthlyScoresByMonth[monthlyMonthKey] || {};
  const currentCompetencyRubrics = competencyRubricsByMonth[monthlyMonthKey] || {};
  const currentSemesterScores = semesterScoresByTerm[currentTermKey] || {};
  const currentSemesterCompetencyRubrics = competencyRubricsByTerm[currentTermKey] || {};
  const currentDomainGrades = domainGradesByTerm[currentTermKey] || {};

  const activeUidRef = useRef<string | null>(null);
  const draftOwnerUidRef = useRef<string | null>(draftOwnerUid);
  draftOwnerUidRef.current = draftOwnerUid;
  const hydratedSessionRef = useRef<string | null>(null);
  const inFlightHydrationRef = useRef<Promise<void> | null>(null);
  const lastEditedAtRef = useRef<number>(initialDraft.updatedAt || 0);
  const pendingCloudSaveRef = useRef<boolean>(false);
  const cloudSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sheetSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordToastRef = useRef<RecordToastState | null>(null);
  recordToastRef.current = recordToast;
  const toastSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastPausedRef = useRef<boolean>(false);
  const toastIdSeqRef = useRef<number>(1);
  const topToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const topToastSeqRef = useRef<number>(1);
  const loginAuditLoggedUidRef = useRef<string | null>(null);

  const latestWorkspaceRef = useRef<{
    user: User | null;
    hasToken: boolean;
    settings: ClassSettings;
    students: Student[];
    attendanceByMonth: AttendanceByMonth;
    attendanceReasonsByMonth: AttendanceReasonsByMonth;
    monthlyScoresByMonth: MonthlyScoresByMonth;
    competencyRubricsByMonth: CompetencyRubricsByMonth;
    semesterScoresByTerm: SemesterScoresByTerm;
    competencyRubricsByTerm: CompetencyRubricsByTerm;
    domainGradesByTerm: DomainGradesByTerm;
    remarks: RemarksMap;
    activeSheet: SpreadsheetInfo | null;
    hasUnsavedChanges: boolean;
  }>({
    user,
    hasToken,
    settings,
    students,
    attendanceByMonth,
    attendanceReasonsByMonth,
    monthlyScoresByMonth,
    competencyRubricsByMonth,
    semesterScoresByTerm,
    competencyRubricsByTerm,
    domainGradesByTerm,
    remarks,
    activeSheet,
    hasUnsavedChanges,
  });

  latestWorkspaceRef.current = {
    user,
    hasToken,
    settings,
    students,
    attendanceByMonth,
    attendanceReasonsByMonth,
    monthlyScoresByMonth,
    competencyRubricsByMonth,
    semesterScoresByTerm,
    competencyRubricsByTerm,
    domainGradesByTerm,
    remarks,
    activeSheet,
    hasUnsavedChanges,
  };

  const applyWorkspaceDraft = (draft: DraftState, ownerUid: string | null) => {
    setDraftOwnerUid(ownerUid);
    setSettings(draft.settings);
    setStudents(sortStudentsKhmer(draft.students));
    setAttendanceByMonth(draft.attendanceByMonth);
    setAttendanceReasonsByMonth(draft.attendanceReasonsByMonth);
    setMonthlyScoresByMonth(draft.monthlyScoresByMonth);
    setCompetencyRubricsByMonth(draft.competencyRubricsByMonth);
    setSemesterScoresByTerm(draft.semesterScoresByTerm);
    setCompetencyRubricsByTerm(draft.competencyRubricsByTerm);
    setDomainGradesByTerm(draft.domainGradesByTerm);
    setRemarks(draft.remarks);
    setActiveSheet(draft.activeSheet);
    lastEditedAtRef.current = draft.updatedAt || 0;
  };

  const clearToastTimers = () => {
    if (toastSettleTimerRef.current) {
      clearTimeout(toastSettleTimerRef.current);
      toastSettleTimerRef.current = null;
    }
    if (toastDismissTimerRef.current) {
      clearTimeout(toastDismissTimerRef.current);
      toastDismissTimerRef.current = null;
    }
  };

  const scheduleToastDismiss = (delayMs = 2600) => {
    if (toastDismissTimerRef.current) {
      clearTimeout(toastDismissTimerRef.current);
      toastDismissTimerRef.current = null;
    }
    if (toastPausedRef.current) return;
    toastDismissTimerRef.current = setTimeout(() => {
      setRecordToast(null);
      toastDismissTimerRef.current = null;
    }, delayMs);
  };

  const dismissRecordToast = () => {
    clearToastTimers();
    toastPausedRef.current = false;
    setRecordToast(null);
  };

  const dismissTopToast = () => {
    if (topToastTimerRef.current) {
      clearTimeout(topToastTimerRef.current);
      topToastTimerRef.current = null;
    }
    setTopToast(null);
  };

  const showTopToast = (text: string, durationMs = 3000) => {
    if (topToastTimerRef.current) {
      clearTimeout(topToastTimerRef.current);
      topToastTimerRef.current = null;
    }
    setTopToast({
      id: topToastSeqRef.current++,
      text,
    });
    topToastTimerRef.current = setTimeout(() => {
      topToastTimerRef.current = null;
      setTopToast(null);
    }, durationMs);
  };

  const getAccountDisplayName = (authedUser: User): string => {
    const localProf = loadLocalUserProfile(authedUser.uid);
    return (
      localProf?.displayName?.trim() ||
      authedUser.displayName?.trim() ||
      authedUser.email?.trim() ||
      'គណនី'
    );
  };

  const notifyRecordingEdit = (category: RecordToastCategory, detail?: string) => {
    clearToastTimers();
    setRecordToast((prev) => ({
      id: prev ? prev.id : toastIdSeqRef.current++,
      category,
      phase: 'recording',
      detail,
    }));

    const willAutoCloudSave = Boolean(user?.uid && isEmailVerified);
    if (!willAutoCloudSave) {
      toastSettleTimerRef.current = setTimeout(() => {
        toastSettleTimerRef.current = null;
        setRecordToast((prev) =>
          prev ? { ...prev, phase: 'saved_local' } : null
        );
        scheduleToastDismiss(2500);
      }, 400);
    }
  };

  const handlePauseToastDismiss = () => {
    toastPausedRef.current = true;
    if (toastDismissTimerRef.current) {
      clearTimeout(toastDismissTimerRef.current);
      toastDismissTimerRef.current = null;
    }
  };

  const handleResumeToastDismiss = () => {
    toastPausedRef.current = false;
    if (recordToastRef.current && recordToastRef.current.phase !== 'recording') {
      scheduleToastDismiss(1800);
    }
  };

  const markDataEdited = (requiresSheetSync = true) => {
    lastEditedAtRef.current = Date.now();
    if (requiresSheetSync) {
      setHasUnsavedChanges(true);
    }
    setAutoSaveState('saving');
    setEditVersion((v) => v + 1);
  };

  const flushCloudAutoSave = async () => {
    const snap = latestWorkspaceRef.current;
    const uid = snap.user?.uid;
    if (!uid || !snap.user?.emailVerified) {
      pendingCloudSaveRef.current = false;
      setAutoSaveState('saved_local');
      return;
    }
    pendingCloudSaveRef.current = false;
    try {
      await saveUserGradebookToCloud(uid, {
        settings: snap.settings,
        students: snap.students,
        attendanceByMonth: snap.attendanceByMonth,
        attendanceReasonsByMonth: snap.attendanceReasonsByMonth,
        monthlyScoresByMonth: snap.monthlyScoresByMonth,
        competencyRubricsByMonth: snap.competencyRubricsByMonth,
        semesterScoresByTerm: snap.semesterScoresByTerm,
        competencyRubricsByTerm: snap.competencyRubricsByTerm,
        domainGradesByTerm: snap.domainGradesByTerm,
        remarks: snap.remarks,
        activeSheet: snap.activeSheet,
      });
      setAutoSaveState((prev) => (prev === 'synced_sheet' ? 'synced_sheet' : 'saved_cloud'));
    } catch {
      setAutoSaveState('saved_local');
    }
  };

  const flushSheetAutoSync = async () => {
    const snap = latestWorkspaceRef.current;
    const token = getAccessToken();
    if (!token || !snap.activeSheet || !snap.hasUnsavedChanges) return;
    try {
      const updated = await syncDataToSpreadsheet(
        token,
        snap.activeSheet.spreadsheetId,
        snap.settings,
        snap.students,
        snap.attendanceByMonth,
        snap.monthlyScoresByMonth,
        snap.semesterScoresByTerm,
        snap.domainGradesByTerm,
        snap.remarks
      );
      setActiveSheet(updated);
      setHasUnsavedChanges(false);
      setAutoSaveState('synced_sheet');
    } catch (err) {
      if (err instanceof GoogleApiError && (err.status === 401 || err.status === 403)) {
        clearAccessToken();
        setHasToken(false);
      }
    }
  };

  // Automatic debounced cloud + Google Sheet save whenever data is edited
  useEffect(() => {
    if (editVersion === 0) return;

    if (cloudSaveTimerRef.current) clearTimeout(cloudSaveTimerRef.current);
    if (sheetSyncTimerRef.current) clearTimeout(sheetSyncTimerRef.current);

    if (!user?.uid || !isEmailVerified) {
      pendingCloudSaveRef.current = false;
      setAutoSaveState('saved_local');
      return;
    }

    pendingCloudSaveRef.current = true;
    setAutoSaveState('saving');

    cloudSaveTimerRef.current = setTimeout(() => {
      void flushCloudAutoSave();
    }, 650);

    if (hasToken && activeSheet) {
      sheetSyncTimerRef.current = setTimeout(() => {
        void flushSheetAutoSync();
      }, 2000);
    }
  }, [editVersion, user?.uid, isEmailVerified, hasToken, activeSheet?.spreadsheetId]);

  // Flush pending cloud save immediately when minimizing or closing the app
  useEffect(() => {
    const flushNow = () => {
      if (pendingCloudSaveRef.current) {
        if (cloudSaveTimerRef.current) {
          clearTimeout(cloudSaveTimerRef.current);
          cloudSaveTimerRef.current = null;
        }
        void flushCloudAutoSave();
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushNow();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', flushNow);
    };
  }, []);

  // Synchronize active recording toast with auto-save completion
  useEffect(() => {
    if (!recordToastRef.current) return;
    if (
      autoSaveState !== 'saved_cloud' &&
      autoSaveState !== 'synced_sheet' &&
      autoSaveState !== 'saved_local'
    ) {
      return;
    }
    if (autoSaveState === 'saved_local' && toastSettleTimerRef.current) {
      return;
    }

    const nextPhase: RecordToastPhase =
      autoSaveState === 'synced_sheet'
        ? 'synced_sheet'
        : autoSaveState === 'saved_cloud'
        ? 'saved_cloud'
        : 'saved_local';

    setRecordToast((prev) => (prev ? { ...prev, phase: nextPhase } : null));
    scheduleToastDismiss(autoSaveState === 'synced_sheet' ? 2200 : 2800);
  }, [autoSaveState]);

  useEffect(() => {
    return () => {
      clearToastTimers();
      if (topToastTimerRef.current) {
        clearTimeout(topToastTimerRef.current);
        topToastTimerRef.current = null;
      }
    };
  }, []);

  // Save draft classroom edits locally per account immediately (no tokens stored)
  useEffect(() => {
    const targetUid = user?.uid ?? null;
    if (draftOwnerUid !== targetUid) return;
    try {
      const payload: DraftState = {
        settings,
        students,
        attendanceByMonth,
        attendanceReasonsByMonth,
        monthlyScoresByMonth,
        competencyRubricsByMonth,
        semesterScoresByTerm,
        competencyRubricsByTerm,
        domainGradesByTerm,
        remarks,
        activeSheet,
        updatedAt: lastEditedAtRef.current,
        pendingSheetSync: hasUnsavedChanges,
      };
      localStorage.setItem(getDraftStorageKey(targetUid), JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  }, [
    user?.uid,
    draftOwnerUid,
    settings,
    students,
    attendanceByMonth,
    attendanceReasonsByMonth,
    monthlyScoresByMonth,
    competencyRubricsByMonth,
    semesterScoresByTerm,
    competencyRubricsByTerm,
    domainGradesByTerm,
    remarks,
    activeSheet,
    hasUnsavedChanges,
  ]);

  const refreshDriveFiles = async (tokenOverride?: string): Promise<DriveSheetFile[]> => {
    const token = tokenOverride || getAccessToken();
    if (!token) return [];
    setIsLoadingFiles(true);
    try {
      const files = await listAppSpreadsheets(token);
      setDriveFiles(files);
      return files;
    } catch (err) {
      if (err instanceof GoogleApiError && (err.status === 401 || err.status === 403)) {
        clearAccessToken();
        setHasToken(false);
      }
      return [];
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const syncAccountWorkspaceOnAuth = async (
    authedUser: User,
    token: string | null
  ) => {
    const isAccountChange = activeUidRef.current !== authedUser.uid;
    let workingDraft: DraftState;

    if (isAccountChange) {
      activeUidRef.current = authedUser.uid;
      hydratedSessionRef.current = null;
      inFlightHydrationRef.current = null;
      if (cloudSaveTimerRef.current) clearTimeout(cloudSaveTimerRef.current);
      if (sheetSyncTimerRef.current) clearTimeout(sheetSyncTimerRef.current);
      pendingCloudSaveRef.current = false;

      workingDraft = loadDraft(authedUser.uid, authedUser);
      applyWorkspaceDraft(workingDraft, authedUser.uid);
      setUserProfile(loadLocalUserProfile(authedUser.uid));
      setStudentPhotos(loadLocalStudentPhotos(authedUser.uid));
      setDirectoryEntry(null);
      const nextCached = loadCachedAccessInfo(authedUser.uid);
      setCachedAccess(nextCached);
      setIsAccessChecked(
        authedUser.emailVerified && isSystemAdminEmail(authedUser.email)
      );
      setWorkspaceMode(loadWorkspaceMode(authedUser.uid));
      setHasUnsavedChanges(Boolean(workingDraft.pendingSheetSync));
      setPendingSync(null);
      setDriveFiles([]);
      setAutoSaveState(workingDraft.hasLocalRecord ? 'saved_local' : 'idle');
      dismissRecordToast();
    } else {
      workingDraft = {
        settings: latestWorkspaceRef.current.settings,
        students: latestWorkspaceRef.current.students,
        attendanceByMonth: latestWorkspaceRef.current.attendanceByMonth,
        attendanceReasonsByMonth: latestWorkspaceRef.current.attendanceReasonsByMonth,
        monthlyScoresByMonth: latestWorkspaceRef.current.monthlyScoresByMonth,
        competencyRubricsByMonth: latestWorkspaceRef.current.competencyRubricsByMonth,
        semesterScoresByTerm: latestWorkspaceRef.current.semesterScoresByTerm,
        competencyRubricsByTerm: latestWorkspaceRef.current.competencyRubricsByTerm,
        domainGradesByTerm: latestWorkspaceRef.current.domainGradesByTerm,
        remarks: latestWorkspaceRef.current.remarks,
        activeSheet: latestWorkspaceRef.current.activeSheet,
        updatedAt: lastEditedAtRef.current,
        pendingSheetSync: latestWorkspaceRef.current.hasUnsavedChanges,
        hasLocalRecord: true,
      };
    }

    const sessionKey = `${authedUser.uid}:${token || 'no-token'}`;
    if (!isAccountChange && hydratedSessionRef.current === sessionKey) {
      if (inFlightHydrationRef.current) {
        await inFlightHydrationRef.current;
      }
      return;
    }
    hydratedSessionRef.current = sessionKey;

    const isSessionStillActive = () =>
      activeUidRef.current === authedUser.uid && auth.currentUser?.uid === authedUser.uid;

    const runHydration = async () => {
      if (!isSessionStillActive()) return;
      if (token) {
        setIsLoadingFiles(true);
        setIsHydratingAccount(true);
      }
      try {
        // 1. Reconcile local profile & gradebook with Firestore cloud backup first
        const localProfile = loadLocalUserProfile(authedUser.uid);
        let cloudProfile: UserProfileData | null = null;
        try {
          if (!isSessionStillActive()) return;
          cloudProfile = await loadUserProfileFromCloud(authedUser.uid);
        } catch {
          cloudProfile = null;
        }
        if (!isSessionStillActive()) return;

        if (cloudProfile) {
          const localProfileTime = localProfile?.updatedAtMs || 0;
          if (!localProfile || (cloudProfile.updatedAtMs || 0) >= localProfileTime) {
            setUserProfile(cloudProfile);
            saveLocalUserProfile(authedUser.uid, cloudProfile);
          } else if (localProfileTime > (cloudProfile.updatedAtMs || 0) && authedUser.emailVerified) {
            setUserProfile(localProfile);
            try {
              await saveUserProfileToCloud(authedUser.uid, localProfile);
            } catch {
              // ignore secondary profile sync error during hydration
            }
          }
        } else if (localProfile) {
          setUserProfile(localProfile);
          if (authedUser.emailVerified) {
            try {
              await saveUserProfileToCloud(authedUser.uid, localProfile);
            } catch {
              // ignore secondary profile sync error during hydration
            }
          }
        }

        // Reconcile per-student roster photos from dedicated subcollection
        if (!isSessionStillActive()) return;
        try {
          const localPhotos = loadLocalStudentPhotos(authedUser.uid);
          const cloudPhotos = await loadStudentPhotosFromCloud(authedUser.uid);
          if (!isSessionStillActive()) return;
          const mergedPhotos: StudentPhotosMap = { ...localPhotos, ...cloudPhotos };
          setStudentPhotos(mergedPhotos);
          saveLocalStudentPhotos(authedUser.uid, mergedPhotos);
          if (authedUser.emailVerified) {
            for (const [stuId, dataUrl] of Object.entries(localPhotos)) {
              if (!cloudPhotos[stuId] && dataUrl && isSessionStillActive()) {
                void saveStudentPhotoToCloud(authedUser.uid, stuId, dataUrl).catch(
                  () => {}
                );
              }
            }
          }
        } catch {
          // keep local cached student photos when offline
        }

        if (!isSessionStillActive()) return;
        let cloudGradebook: Awaited<ReturnType<typeof loadUserGradebookFromCloud>> = null;
        try {
          cloudGradebook = await loadUserGradebookFromCloud(authedUser.uid);
        } catch {
          cloudGradebook = null;
        }
        if (!isSessionStillActive()) return;

        if (cloudGradebook) {
          const localTime = workingDraft.updatedAt || 0;
          if (!workingDraft.hasLocalRecord || cloudGradebook.updatedAtMs > localTime) {
            const mergedFromCloud: DraftState = {
              settings: normalizeLoadedSettings(
                cloudGradebook.settings,
                authedUser.uid
              ),
              students: Array.isArray(cloudGradebook.students)
                ? sortStudentsKhmer(cloudGradebook.students)
                : [],
              attendanceByMonth: cloudGradebook.attendanceByMonth,
              attendanceReasonsByMonth: cloudGradebook.attendanceReasonsByMonth,
              monthlyScoresByMonth: cloudGradebook.monthlyScoresByMonth,
              competencyRubricsByMonth: cloudGradebook.competencyRubricsByMonth,
              semesterScoresByTerm: cloudGradebook.semesterScoresByTerm,
              competencyRubricsByTerm: cloudGradebook.competencyRubricsByTerm,
              domainGradesByTerm: cloudGradebook.domainGradesByTerm,
              remarks: cloudGradebook.remarks,
              activeSheet: cloudGradebook.activeSheet,
              updatedAt: cloudGradebook.updatedAtMs,
              pendingSheetSync: workingDraft.pendingSheetSync,
              hasLocalRecord: true,
            };
            workingDraft = mergedFromCloud;
            applyWorkspaceDraft(mergedFromCloud, authedUser.uid);
            setAutoSaveState('saved_cloud');
          } else if (localTime > cloudGradebook.updatedAtMs && authedUser.emailVerified) {
            await saveUserGradebookToCloud(authedUser.uid, {
              settings: workingDraft.settings,
              students: workingDraft.students,
              attendanceByMonth: workingDraft.attendanceByMonth,
              attendanceReasonsByMonth: workingDraft.attendanceReasonsByMonth,
              monthlyScoresByMonth: workingDraft.monthlyScoresByMonth,
              competencyRubricsByMonth: workingDraft.competencyRubricsByMonth,
              semesterScoresByTerm: workingDraft.semesterScoresByTerm,
              competencyRubricsByTerm: workingDraft.competencyRubricsByTerm,
              domainGradesByTerm: workingDraft.domainGradesByTerm,
              remarks: workingDraft.remarks,
              activeSheet: workingDraft.activeSheet,
            });
            setAutoSaveState('saved_cloud');
          } else {
            setAutoSaveState(authedUser.emailVerified ? 'saved_cloud' : 'saved_local');
          }
        } else if (
          authedUser.emailVerified &&
          workingDraft.hasLocalRecord &&
          (workingDraft.updatedAt || 0) > 0
        ) {
          await saveUserGradebookToCloud(authedUser.uid, {
            settings: workingDraft.settings,
            students: workingDraft.students,
            attendanceByMonth: workingDraft.attendanceByMonth,
            attendanceReasonsByMonth: workingDraft.attendanceReasonsByMonth,
            monthlyScoresByMonth: workingDraft.monthlyScoresByMonth,
            competencyRubricsByMonth: workingDraft.competencyRubricsByMonth,
            semesterScoresByTerm: workingDraft.semesterScoresByTerm,
            competencyRubricsByTerm: workingDraft.competencyRubricsByTerm,
            domainGradesByTerm: workingDraft.domainGradesByTerm,
            remarks: workingDraft.remarks,
            activeSheet: workingDraft.activeSheet,
          });
          setAutoSaveState('saved_cloud');
        }

        // 1b. Sync teacher directory & enforce Admin onboarding / invite rules
        if (!isSessionStillActive()) return;
        if (authedUser.emailVerified) {
          try {
            const syncRes = await syncSelfTeacherDirectoryOnAuth({
              user: authedUser,
              hasExistingCloudGradebook: Boolean(cloudGradebook),
              localSettingsSchoolName: workingDraft.settings.schoolName,
              localSettingsClassName: workingDraft.settings.className,
              localStudentCount: workingDraft.students.length,
              signupMeta: loadPendingSignupMeta(authedUser.uid),
            });

            if (syncRes.blockedByGoogleInvitePolicy) {
              await logout();
              saveLastKnownAuthUid(null);
              activeUidRef.current = null;
              hydratedSessionRef.current = null;
              setUser(null);
              setHasToken(false);
              setDirectoryEntry(null);
              setCachedAccess(null);
              setIsAccessChecked(false);
              setBannerMsg({
                type: 'error',
                text: 'អ៊ីមែល Google នេះមិនទាន់ត្រូវបានអញ្ជើញដោយ Admin ទេ។ សូមទាក់ទង Admin ដើម្បីទទួលការអញ្ជើញ ឬបង្កើតគណនីដោយប្រើកូដសាលា។',
              });
              return;
            }

            const entry = syncRes.entry;
            setDirectoryEntry(entry);
            saveCachedAccessInfo(authedUser.uid, entry);
            if (entry) {
              setCachedAccess({
                status: entry.status,
                role: entry.role,
                schoolName: entry.schoolName,
                schoolCode: entry.schoolCode,
                className: entry.className,
              });
              const shouldSyncInvitedPrincipalSchool = Boolean(
                entry.schoolName && entry.inviteId && entry.role === 'school_admin'
              );
              if (
                (entry.schoolName &&
                  (workingDraft.settings.schoolName === DEFAULT_SETTINGS.schoolName ||
                    shouldSyncInvitedPrincipalSchool)) ||
                (entry.className && !workingDraft.settings.className)
              ) {
                setSettings((prev) => ({
                  ...prev,
                  schoolName:
                    entry.schoolName &&
                    (prev.schoolName === DEFAULT_SETTINGS.schoolName ||
                      shouldSyncInvitedPrincipalSchool)
                      ? entry.schoolName
                      : prev.schoolName,
                  className:
                    entry.className && !prev.className
                      ? entry.className
                      : prev.className,
                }));
              }
              if (
                entry.status === 'active' &&
                loginAuditLoggedUidRef.current !== authedUser.uid
              ) {
                loginAuditLoggedUidRef.current = authedUser.uid;
                void appendAuditLog({
                  actorUid: authedUser.uid,
                  actorName:
                    entry.displayName || getAccountDisplayName(authedUser),
                  actorEmail: authedUser.email || '',
                  action: 'login',
                  targetLabel: entry.schoolName || 'School Digital',
                  details: 'ចូលប្រើប្រាស់កម្មវិធី',
                });
              }
            }
          } catch {
            // Preserve cached/system-admin access on transient network issues
          } finally {
            setIsAccessChecked(true);
          }
        } else {
          setIsAccessChecked(true);
        }

        if (!token) {
          return;
        }

        // 2. Fetch Drive spreadsheets and reconcile with Google Sheets
        const files = await listAppSpreadsheets(token);
        setDriveFiles(files);

        const candidateIds: string[] = [];
        if (workingDraft.activeSheet?.spreadsheetId) {
          candidateIds.push(workingDraft.activeSheet.spreadsheetId);
        }
        if (files[0]?.id && !candidateIds.includes(files[0].id)) {
          candidateIds.push(files[0].id);
        }

        // If user already edited offline/cloud and has pending Sheet sync, push those edits to the active sheet instead of overwriting them
        if (workingDraft.pendingSheetSync && workingDraft.activeSheet) {
          try {
            const synced = await syncDataToSpreadsheet(
              token,
              workingDraft.activeSheet.spreadsheetId,
              workingDraft.settings,
              workingDraft.students,
              workingDraft.attendanceByMonth,
              workingDraft.monthlyScoresByMonth,
              workingDraft.semesterScoresByTerm,
              workingDraft.domainGradesByTerm,
              workingDraft.remarks
            );
            setActiveSheet(synced);
            setHasUnsavedChanges(false);
            setAutoSaveState('synced_sheet');
            return;
          } catch (syncErr) {
            if (
              syncErr instanceof GoogleApiError &&
              (syncErr.status === 401 || syncErr.status === 403)
            ) {
              clearAccessToken();
              setHasToken(false);
              return;
            }
          }
        }

        const shouldAutoLoadFromSheet = Boolean(
          candidateIds.length > 0 &&
            (!cloudGradebook ||
              isAccountChange ||
              !workingDraft.activeSheet ||
              !workingDraft.pendingSheetSync)
        );

        // Only overwrite local/cloud workspace from Sheet if we don't have newer unsaved local/cloud edits
        if (shouldAutoLoadFromSheet && !workingDraft.pendingSheetSync && !cloudGradebook) {
          let loadedResult: Awaited<ReturnType<typeof loadDataFromSpreadsheet>> | null = null;
          for (const targetSheetId of candidateIds) {
            try {
              loadedResult = await loadDataFromSpreadsheet(
                token,
                targetSheetId,
                workingDraft.settings
              );
              break;
            } catch (sheetErr) {
              if (
                sheetErr instanceof GoogleApiError &&
                (sheetErr.status === 401 || sheetErr.status === 403)
              ) {
                clearAccessToken();
                setHasToken(false);
                return;
              }
            }
          }

          if (loadedResult) {
            setActiveSheet(loadedResult.info);
            let nextSettings = workingDraft.settings;
            let nextStudents = workingDraft.students;
            let nextAtt = workingDraft.attendanceByMonth;
            const nextAttReasons = workingDraft.attendanceReasonsByMonth;
            let nextMon = workingDraft.monthlyScoresByMonth;
            let nextSem = workingDraft.semesterScoresByTerm;
            let nextDom = workingDraft.domainGradesByTerm;
            let nextRemarks = workingDraft.remarks;

            if (loadedResult.students.length > 0) {
              nextStudents = sortStudentsKhmer(loadedResult.students);
              nextAtt = loadedResult.attendanceByMonth;
              nextMon = loadedResult.monthlyScoresByMonth;
              nextSem = loadedResult.semesterScoresByTerm;
              nextDom = loadedResult.domainGradesByTerm;
              nextRemarks = loadedResult.remarks;

              setStudents(nextStudents);
              setAttendanceByMonth(nextAtt);
              setMonthlyScoresByMonth(nextMon);
              setSemesterScoresByTerm(nextSem);
              setDomainGradesByTerm(nextDom);
              setRemarks(nextRemarks);

              const parseMonthKey = (key: string) => {
                const [yStr, mStr] = key.split('-');
                const yNum = Number(yStr);
                const mNum = Number(mStr);
                return yNum > 0 && mNum >= 1 && mNum <= 12 ? { year: yNum, month: mNum } : null;
              };
              const attKeys = Object.keys(loadedResult.attendanceByMonth);
              const monKeys = Object.keys(loadedResult.monthlyScoresByMonth);
              const curAttPeriod = getAttendanceMonthYear(workingDraft.settings);
              const curMonPeriod = getMonthlyScoresMonthYear(workingDraft.settings);
              const curAttKey = getMonthKey(curAttPeriod.year, curAttPeriod.month);
              const curMonKey = getMonthKey(curMonPeriod.year, curMonPeriod.month);

              const nowForFocus = new Date();
              const isCurAttAtOrAheadOfToday =
                curAttPeriod.year * 12 + curAttPeriod.month >=
                nowForFocus.getFullYear() * 12 + (nowForFocus.getMonth() + 1);
              const nextAttFocus =
                !isCurAttAtOrAheadOfToday &&
                attKeys.length > 0 &&
                !loadedResult.attendanceByMonth[curAttKey]
                  ? parseMonthKey(attKeys[attKeys.length - 1])
                  : null;
              const nextMonFocus =
                monKeys.length > 0 && !loadedResult.monthlyScoresByMonth[curMonKey]
                  ? parseMonthKey(monKeys[monKeys.length - 1])
                  : null;

              nextSettings = {
                ...workingDraft.settings,
                teacherName:
                  workingDraft.settings.teacherName || authedUser.displayName || '',
                ...(nextAttFocus
                  ? {
                      attendanceMonth: nextAttFocus.month,
                      attendanceYear: nextAttFocus.year,
                    }
                  : {}),
                ...(nextMonFocus
                  ? {
                      monthlyMonth: nextMonFocus.month,
                      monthlyYear: nextMonFocus.year,
                      month: nextMonFocus.month,
                      year: nextMonFocus.year,
                    }
                  : {}),
              };
              setSettings(nextSettings);
            } else if (!workingDraft.settings.teacherName && authedUser.displayName) {
              nextSettings = {
                ...workingDraft.settings,
                teacherName: authedUser.displayName,
              };
              setSettings(nextSettings);
            }

            setHasUnsavedChanges(false);
            lastEditedAtRef.current = Date.now();
            if (user?.uid || authedUser.uid) {
              if (authedUser.emailVerified) {
                await saveUserGradebookToCloud(authedUser.uid, {
                  settings: nextSettings,
                  students: nextStudents,
                  attendanceByMonth: nextAtt,
                  attendanceReasonsByMonth: nextAttReasons,
                  monthlyScoresByMonth: nextMon,
                  competencyRubricsByMonth: workingDraft.competencyRubricsByMonth,
                  semesterScoresByTerm: nextSem,
                  competencyRubricsByTerm: workingDraft.competencyRubricsByTerm,
                  domainGradesByTerm: nextDom,
                  remarks: nextRemarks,
                  activeSheet: loadedResult.info,
                });
              }
            }
            setAutoSaveState('synced_sheet');
            return;
          } else if (isAccountChange) {
            setActiveSheet(null);
          }
        }
      } catch (err) {
        if (err instanceof GoogleApiError && (err.status === 401 || err.status === 403)) {
          clearAccessToken();
          setHasToken(false);
        }
      } finally {
        setIsLoadingFiles(false);
        setIsHydratingAccount(false);
        if (inFlightHydrationRef.current === promise) {
          inFlightHydrationRef.current = null;
        }
      }
    };

    const promise = runHydration();
    inFlightHydrationRef.current = promise;
    await promise;
  };

  useEffect(() => {
    const unsub = initAuth(
      (authedUser, token) => {
        saveLastKnownAuthUid(authedUser.uid);
        setUser(authedUser);
        setHasToken(Boolean(token));
        setIsAuthReady(true);
        setBannerMsg((prev) =>
          prev?.text === 'បានចាកចេញពីគណនីរួចរាល់។' ? null : prev
        );
        let fromExplicitRedirect = false;
        try {
          if (sessionStorage.getItem(EXPLICIT_REDIRECT_LOGIN_KEY) === '1') {
            sessionStorage.removeItem(EXPLICIT_REDIRECT_LOGIN_KEY);
            fromExplicitRedirect = true;
          }
        } catch {
          // ignore storage errors
        }
        void syncAccountWorkspaceOnAuth(authedUser, token).then(() => {
          if (fromExplicitRedirect) {
            showTopToast(
              `បានចូលគណនី ${getAccountDisplayName(authedUser)} ដោយជោគជ័យ`,
              3000
            );
          }
        });
      },
      (maybeUser) => {
        if (maybeUser) {
          saveLastKnownAuthUid(maybeUser.uid);
          setUser(maybeUser);
          setHasToken(false);
          setIsAuthReady(true);
          setBannerMsg((prev) =>
            prev?.text === 'បានចាកចេញពីគណនីរួចរាល់។' ? null : prev
          );
          void syncAccountWorkspaceOnAuth(maybeUser, null);
        } else {
          saveLastKnownAuthUid(null);
          setUser(null);
          setHasToken(false);
          setDirectoryEntry(null);
          setCachedAccess(null);
          setIsAccessChecked(false);
          loginAuditLoggedUidRef.current = null;
          if (activeUidRef.current !== null || draftOwnerUidRef.current !== null) {
            activeUidRef.current = null;
            hydratedSessionRef.current = null;
            setUserProfile(null);
            setStudentPhotos(loadLocalStudentPhotos(null));
            setIsProfileModalOpen(false);
            setDriveFiles([]);
            setPendingSync(null);
            setHasUnsavedChanges(false);
            const signedOutDraft = createSignedOutDraft();
            try {
              localStorage.removeItem(DRAFT_STORAGE_KEY_V1);
              localStorage.setItem(getDraftStorageKey(null), JSON.stringify(signedOutDraft));
            } catch {
              // ignore storage errors
            }
            applyWorkspaceDraft(signedOutDraft, null);
          }
          setIsAuthReady(true);
        }
      },
      (authErr) => {
        try {
          sessionStorage.removeItem(EXPLICIT_REDIRECT_LOGIN_KEY);
        } catch {
          // ignore storage errors
        }
        setIsAuthReady(true);
        setBannerMsg({
          type: authErr.isPopupClosed ? 'warning' : 'error',
          text: authErr.message,
          isAuthHelp: authErr.isPopupClosed || authErr.isPopupBlocked,
        });
      }
    );
    return () => unsub();
  }, []);

  const handleSignIn = async (forceSelectAccount = false) => {
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    setBannerMsg(null);
    dismissTopToast();
    try {
      const result = await googleSignIn({ forceSelectAccount });
      if (!result) {
        // Redirecting away cleanly
        return;
      }
      saveLastKnownAuthUid(result.user.uid);
      setUser(result.user);
      setHasToken(true);
      setIsAuthReady(true);
      await syncAccountWorkspaceOnAuth(result.user, result.accessToken);
      showTopToast(
        `បានចូលគណនី ${getAccountDisplayName(result.user)} ដោយជោគជ័យ`,
        3000
      );
    } catch (err: unknown) {
      const friendly = toFriendlyGoogleAuthError(err);
      setBannerMsg({
        type: friendly.isPopupClosed ? 'warning' : 'error',
        text: friendly.message,
        isAuthHelp: friendly.isPopupClosed || friendly.isPopupBlocked,
      });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignInRedirect = async () => {
    setIsLoggingIn(true);
    setBannerMsg(null);
    dismissTopToast();
    try {
      try {
        sessionStorage.setItem(EXPLICIT_REDIRECT_LOGIN_KEY, '1');
      } catch {
        // ignore storage errors
      }
      await googleSignInWithRedirect();
    } catch (err: unknown) {
      try {
        sessionStorage.removeItem(EXPLICIT_REDIRECT_LOGIN_KEY);
      } catch {
        // ignore storage errors
      }
      const friendly = toFriendlyGoogleAuthError(err);
      setBannerMsg({
        type: 'error',
        text: friendly.message,
      });
      setIsLoggingIn(false);
    }
  };

  const handleEmailSignUp = async (params: {
    displayName: string;
    email: string;
    password: string;
    schoolCode: string;
  }) => {
    dismissTopToast();
    setBannerMsg(null);
    const { user: signedUpUser, verificationSent } = await emailSignUp({
      displayName: params.displayName,
      email: params.email,
      password: params.password,
    });

    const cleanCode = params.schoolCode.trim().toUpperCase();
    try {
      const [matchingInvite, schoolInfo, secCfg] = await Promise.all([
        findPendingInviteForEmail(params.email),
        cleanCode ? lookupSchoolByCode(cleanCode) : Promise.resolve(null),
        getSystemSecurityConfig(),
      ]);
      setSecurityConfig(secCfg);

      if (cleanCode && !schoolInfo) {
        try {
          await signedUpUser.delete();
        } catch {
          await logout();
        }
        throw new Error(
          `កូដសាលា "${cleanCode}" មិនត្រឹមត្រូវ ឬត្រូវបានបិទ។ សូមពិនិត្យម្តងទៀត ឬទុកទទេប្រសិនបើគ្មាន។`
        );
      }

      if (!secCfg.allowPublicSignup && !matchingInvite && !schoolInfo) {
        try {
          await signedUpUser.delete();
        } catch {
          await logout();
        }
        throw new Error(
          'ការចុះឈ្មោះសាធារណៈត្រូវបានបិទដោយ Admin។ សូមបញ្ចូលកូដសាលាត្រឹមត្រូវ ឬប្រើអ៊ីមែលដែលបានអញ្ជើញ។'
        );
      }

      savePendingSignupMeta(signedUpUser.uid, {
        displayName: params.displayName.trim(),
        schoolCode: schoolInfo?.code || cleanCode || '',
        schoolId: schoolInfo?.schoolId || matchingInvite?.schoolId || '',
        schoolName: schoolInfo?.schoolName || matchingInvite?.schoolName || '',
      });
    } catch (err) {
      if (err instanceof Error) throw err;
      throw new Error('មិនអាចផ្ទៀងផ្ទាត់ព័ត៌មានចុះឈ្មោះបានទេ។');
    }

    saveLastKnownAuthUid(signedUpUser.uid);
    setUser(signedUpUser);
    setHasToken(false);
    setIsAuthReady(true);
    setAuthRefreshTick((t) => t + 1);
    await syncAccountWorkspaceOnAuth(signedUpUser, null);
    setBannerMsg({
      type: verificationSent ? 'success' : 'warning',
      text: verificationSent
        ? `បានបង្កើតគណនី ${signedUpUser.email} រួចរាល់! សូមបើកអ៊ីមែលរបស់អ្នក ហើយចុចតំណបញ្ជាក់។`
        : `បានបង្កើតគណនី ${signedUpUser.email} រួចរាល់ ប៉ុន្តែមិនអាចផ្ញើអ៊ីមែលបញ្ជាក់ភ្លាមៗបានទេ។ សូមចុច «ផ្ញើតំណបញ្ជាក់ម្តងទៀត»។`,
    });
  };

  const handleEmailSignIn = async (params: {
    email: string;
    password: string;
    rememberMe?: boolean;
  }) => {
    setBannerMsg(null);
    dismissTopToast();
    const signedInUser = await emailSignIn(params);
    saveLastKnownAuthUid(signedInUser.uid);
    setUser(signedInUser);
    setHasToken(false);
    setIsAuthReady(true);
    setAuthRefreshTick((t) => t + 1);
    await syncAccountWorkspaceOnAuth(signedInUser, null);
    showTopToast(
      `បានចូលគណនី ${getAccountDisplayName(signedInUser)} ដោយជោគជ័យ`,
      3000
    );
  };

  const handleQrSignIn = async (rawQrText: string) => {
    setBannerMsg(null);
    dismissTopToast();
    const signedInUser = await authenticateWithScannedQrCode(rawQrText);
    saveLastKnownAuthUid(signedInUser.uid);
    setUser(signedInUser);
    setHasToken(false);
    setIsAuthReady(true);
    setAuthRefreshTick((t) => t + 1);
    await syncAccountWorkspaceOnAuth(signedInUser, null);
    showTopToast(
      `បានចូលគណនី ${getAccountDisplayName(signedInUser)} ដោយជោគជ័យ`,
      3000
    );
  };

  const handleCheckRegisteredEmail = useCallback(
    (targetEmail: string) => checkEmailRegisteredInApp(targetEmail),
    []
  );

  const handleResetPassword = async (email: string) => {
    const isRegistered = await checkEmailRegisteredInApp(email);
    if (!isRegistered) {
      throw new Error(
        'អ៊ីមែលនេះមិនធ្លាប់បានបង្កើតគណនីជាមួយកម្មវិធី School Digital ទេ។'
      );
    }
    await sendPasswordReset(email);
  };

  const handleRefreshVerification = async () => {
    if (isCheckingVerification) return;
    setIsCheckingVerification(true);
    try {
      const refreshed = await refreshVerifiedUser();
      setUser(refreshed);
      setAuthRefreshTick((t) => t + 1);
      if (refreshed?.emailVerified) {
        hydratedSessionRef.current = null;
        await syncAccountWorkspaceOnAuth(refreshed, getAccessToken());
        await flushCloudAutoSave();
        setBannerMsg({
          type: 'success',
          text: `អ៊ីមែល ${refreshed.email} ត្រូវបានបញ្ជាក់រួចរាល់!`,
        });
      } else {
        setBannerMsg({
          type: 'warning',
          text: 'អ៊ីមែលមិនទាន់ត្រូវបានបញ្ជាក់នៅឡើយទេ។ សូមពិនិត្យ Inbox ឬ Spam រួចចុចតំណបញ្ជាក់ក្នុងអ៊ីមែលជាមុនសិន។',
        });
      }
    } catch (err: unknown) {
      const friendly = toFriendlyGoogleAuthError(err);
      setBannerMsg({ type: 'error', text: friendly.message });
    } finally {
      setIsCheckingVerification(false);
    }
  };

  const handleCheckApprovalStatus = async () => {
    if (!user?.uid || isCheckingApproval) return;
    setIsCheckingApproval(true);
    setBannerMsg(null);
    try {
      hydratedSessionRef.current = null;
      await syncAccountWorkspaceOnAuth(user, getAccessToken());
      const latestEntry = await import('./services/adminPortal').then((m) =>
        m.getTeacherDirectoryEntry(user.uid)
      );
      if (latestEntry) {
        setDirectoryEntry(latestEntry);
        saveCachedAccessInfo(user.uid, latestEntry);
        setCachedAccess({
          status: latestEntry.status,
          role: latestEntry.role,
          schoolName: latestEntry.schoolName,
          schoolCode: latestEntry.schoolCode,
          className: latestEntry.className,
        });
        if (latestEntry.status === 'active') {
          showTopToast(
            `គណនី ${getAccountDisplayName(user)} ត្រូវបានអនុម័តរួចរាល់!`,
            3000
          );
          return;
        }
        if (latestEntry.status === 'disabled') {
          setBannerMsg({
            type: 'error',
            text: 'គណនីរបស់អ្នកត្រូវបានបិទការចូលប្រើ។ សូមទាក់ទង Admin សាលា។',
          });
          return;
        }
      }
      setBannerMsg({
        type: 'warning',
        text: 'គណនីរបស់អ្នកកំពុងរង់ចាំ Admin អនុម័តនៅឡើយទេ។ សូមព្យាយាមពិនិត្យម្តងទៀតបន្តិចក្រោយ។',
      });
    } catch (err: unknown) {
      setBannerMsg({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'មិនអាចពិនិត្យស្ថានភាពគណនីបានទេ។',
      });
    } finally {
      setIsCheckingApproval(false);
    }
  };

  const handleBindPendingSchoolCode = async (rawCode: string) => {
    if (!user?.uid) return;
    const info = await bindSelfTeacherSchoolByCode(user.uid, rawCode);
    const updatedEntry = await getTeacherDirectoryEntry(user.uid);
    if (updatedEntry) {
      setDirectoryEntry(updatedEntry);
      saveCachedAccessInfo(user.uid, updatedEntry);
      setCachedAccess({
        status: updatedEntry.status,
        role: updatedEntry.role,
        schoolName: updatedEntry.schoolName,
        schoolCode: updatedEntry.schoolCode,
        className: updatedEntry.className,
      });
    }
    setBannerMsg({
      type: 'success',
      text: `បានភ្ជាប់ជាមួយសាលា "${info.schoolName}" (កូដ ${info.code}) រួចរាល់។ នាយកសាលាអាចទាញ និងអនុម័តគណនីរបស់អ្នកបានហើយ។`,
    });
  };

  const handleResendVerification = async () => {
    if (isResendingVerification) return;
    setIsResendingVerification(true);
    try {
      await resendVerificationEmail();
      setBannerMsg({
        type: 'success',
        text: `បានផ្ញើតំណបញ្ជាក់ទៅកាន់ ${user?.email || 'អ៊ីមែលរបស់អ្នក'} ម្តងទៀតរួចរាល់។ សូមពិនិត្យ Inbox ឬ Spam។`,
      });
    } catch (err: unknown) {
      const friendly = toFriendlyGoogleAuthError(err);
      setBannerMsg({ type: 'error', text: friendly.message });
    } finally {
      setIsResendingVerification(false);
    }
  };

  const executeSignOut = async () => {
    const signingOutUid = user?.uid;
    if (cloudSaveTimerRef.current) {
      clearTimeout(cloudSaveTimerRef.current);
      cloudSaveTimerRef.current = null;
    }
    if (sheetSyncTimerRef.current) {
      clearTimeout(sheetSyncTimerRef.current);
      sheetSyncTimerRef.current = null;
    }
    if (pendingCloudSaveRef.current && user?.uid && user.emailVerified) {
      await flushCloudAutoSave();
    }
    await logout();
    clearPendingSignupMeta(signingOutUid);
    saveLastKnownAuthUid(null);
    activeUidRef.current = null;
    hydratedSessionRef.current = null;
    pendingCloudSaveRef.current = false;
    loginAuditLoggedUidRef.current = null;
    setUser(null);
    setUserProfile(null);
    setStudentPhotos(loadLocalStudentPhotos(null));
    setDirectoryEntry(null);
    setCachedAccess(null);
    setIsAccessChecked(false);
    setWorkspaceMode('teacher');
    setIsProfileModalOpen(false);
    setHasToken(false);
    setAuthRefreshTick((t) => t + 1);
    setDriveFiles([]);
    setPendingSync(null);
    setHasUnsavedChanges(false);
    setAutoSaveState('idle');
    dismissRecordToast();
    const signedOutDraft = createSignedOutDraft();
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY_V1);
      localStorage.setItem(getDraftStorageKey(null), JSON.stringify(signedOutDraft));
    } catch {
      // ignore storage errors
    }
    applyWorkspaceDraft(signedOutDraft, null);
    setBannerMsg(null);
    showTopToast('បានចាកចេញពីគណនីរួចរាល់។', 3000);
  };

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSignOutConfirmOpen(true);
  };

  const handleConfirmSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await executeSignOut();
      setIsSignOutConfirmOpen(false);
    } finally {
      setIsSigningOut(false);
    }
  };

  const handleSaveUserProfile = async (
    nextProfile: UserProfileData,
    options: { syncToClassSettings: boolean }
  ) => {
    if (!user?.uid) return;

    const stampedProfile: UserProfileData = {
      ...nextProfile,
      signatureDataUrl:
        nextProfile.signatureDataUrl !== undefined
          ? nextProfile.signatureDataUrl
          : userProfile?.signatureDataUrl || '',
      principalSignatureDataUrl:
        nextProfile.principalSignatureDataUrl !== undefined
          ? nextProfile.principalSignatureDataUrl
          : userProfile?.principalSignatureDataUrl || '',
      stampDataUrl:
        nextProfile.stampDataUrl !== undefined
          ? nextProfile.stampDataUrl
          : userProfile?.stampDataUrl || '',
      updatedAtMs: Date.now(),
    };

    saveLocalUserProfile(user.uid, stampedProfile);
    setUserProfile(stampedProfile);

    try {
      await updateAuthProfileName(stampedProfile.displayName);
      setAuthRefreshTick((t) => t + 1);
    } catch {
      // Keep local/cloud profile saved even if Firebase Auth displayName update fails
    }

    if (options.syncToClassSettings) {
      setSettings((prev) => ({
        ...prev,
        teacherName: stampedProfile.displayName || prev.teacherName,
        schoolName: stampedProfile.schoolName?.trim()
          ? stampedProfile.schoolName.trim()
          : prev.schoolName,
      }));
      markDataEdited(true);
    }

    if (user.emailVerified) {
      await saveUserProfileToCloud(user.uid, stampedProfile);
      setBannerMsg({
        type: 'success',
        text: 'បានរក្សាទុកព័ត៌មានផ្ទាល់ខ្លួន និងរូបថត Profile ទៅលើ Cloud រួចរាល់។',
      });
    } else {
      setBannerMsg({
        type: 'success',
        text: 'បានរក្សាទុកព័ត៌មានផ្ទាល់ខ្លួន និងរូបថត Profile ក្នុងឧបករណ៍រួចរាល់។',
      });
    }
  };

  const handleOpenSignatureOverview = useCallback(() => {
    setIsSignatureOverviewOpen(true);
  }, []);

  const handleOpenSignaturePad = useCallback((onSaved?: (dataUrl: string) => void) => {
    signatureSavedCallbackRef.current = onSaved || null;
    setIsSignaturePadOpen(true);
  }, []);

  const handleOpenSignatureAndStamp = useCallback(() => {
    setIsSignatureStampOpen(true);
  }, []);

  const handleSavePrincipalSignature = useCallback(
    async (dataUrl: string) => {
      if (!user?.uid) return;
      const baseProfile: UserProfileData = userProfile || {
        displayName:
          user.displayName || settings.teacherName || user.email?.split('@')[0] || 'នាយកសាលា',
        schoolName: settings.schoolName || '',
      };
      const nextProfile: UserProfileData = {
        ...baseProfile,
        principalSignatureDataUrl: dataUrl,
        updatedAtMs: Date.now(),
      };
      saveLocalUserProfile(user.uid, nextProfile);
      setUserProfile(nextProfile);

      if (user.emailVerified) {
        await saveUserProfileToCloud(user.uid, nextProfile);
      }

      setBannerMsg({
        type: 'success',
        text: dataUrl
          ? 'បានរក្សាទុកហត្ថលេខានាយកសាលារួចរាល់។'
          : 'បានលុបហត្ថលេខានាយកសាលារួចរាល់។',
      });
    },
    [user, userProfile, settings.teacherName, settings.schoolName]
  );

  const handleSaveStamp = useCallback(
    async (dataUrl: string) => {
      if (!user?.uid) return;
      const baseProfile: UserProfileData = userProfile || {
        displayName:
          user.displayName || settings.teacherName || user.email?.split('@')[0] || 'នាយកសាលា',
        schoolName: settings.schoolName || '',
      };
      const nextProfile: UserProfileData = {
        ...baseProfile,
        stampDataUrl: dataUrl,
        updatedAtMs: Date.now(),
      };
      saveLocalUserProfile(user.uid, nextProfile);
      setUserProfile(nextProfile);

      if (user.emailVerified) {
        await saveUserProfileToCloud(user.uid, nextProfile);
      }

      setBannerMsg({
        type: 'success',
        text: dataUrl
          ? 'បានរក្សាទុកត្រាសាលារួចរាល់។'
          : 'បានលុបត្រាសាលារួចរាល់។',
      });
    },
    [user, userProfile, settings.teacherName, settings.schoolName]
  );

  const handleSaveTeacherSignature = useCallback(
    async (dataUrl: string) => {
      if (!user?.uid) return;
      const baseProfile: UserProfileData = userProfile || {
        displayName:
          user.displayName || settings.teacherName || user.email?.split('@')[0] || 'គ្រូបន្ទុកថ្នាក់',
        schoolName: settings.schoolName || '',
      };
      const nextProfile: UserProfileData = {
        ...baseProfile,
        signatureDataUrl: dataUrl,
        updatedAtMs: Date.now(),
      };
      saveLocalUserProfile(user.uid, nextProfile);
      setUserProfile(nextProfile);

      if (user.emailVerified) {
        await saveUserProfileToCloud(user.uid, nextProfile);
      }

      setBannerMsg({
        type: 'success',
        text: dataUrl
          ? 'បានរក្សាទុកហត្ថលេខាគ្រូរួចរាល់។'
          : 'បានលុបហត្ថលេខាគ្រូរួចរាល់។',
      });

      const cb = signatureSavedCallbackRef.current;
      signatureSavedCallbackRef.current = null;
      if (cb && dataUrl) cb(dataUrl);
    },
    [user, userProfile, settings.teacherName, settings.schoolName]
  );

  const signatureModalsNode = (
    <>
      <TeacherSignatureOverviewModal
        open={isSignatureOverviewOpen}
        signatureDataUrl={userProfile?.signatureDataUrl}
        onClose={() => setIsSignatureOverviewOpen(false)}
        onOpenPad={() => {
          signatureSavedCallbackRef.current = null;
          setIsSignaturePadOpen(true);
        }}
        onRemoveSignature={async () => {
          await handleSaveTeacherSignature('');
        }}
      />
      <TeacherSignaturePadModal
        open={isSignaturePadOpen}
        onClose={() => {
          signatureSavedCallbackRef.current = null;
          setIsSignaturePadOpen(false);
        }}
        onSaveSignature={handleSaveTeacherSignature}
      />
    </>
  );

  // Counts across all entered months and semesters for confirmation modal
  const countsSummary = useMemo(() => {
    let attendanceChangesCount = 0;
    Object.values(attendanceByMonth).forEach((monthMap) => {
      Object.values(monthMap).forEach((stuDays) => {
        Object.values(stuDays).forEach((mark) => {
          if (mark === 'យ' || mark === 'ច្ប' || mark === 'អច្ប') attendanceChangesCount++;
        });
      });
    });

    let monthlyScoreCount = 0;
    Object.values(monthlyScoresByMonth).forEach((monthMap) => {
      Object.values(monthMap).forEach((stuScores) => {
        Object.values(stuScores).forEach((val) => {
          if (typeof val === 'number') monthlyScoreCount++;
        });
      });
    });

    let semesterScoreCount = 0;
    Object.values(semesterScoresByTerm).forEach((termMap) => {
      Object.values(termMap).forEach((stuScores) => {
        Object.values(stuScores).forEach((val) => {
          if (typeof val === 'number') semesterScoreCount++;
        });
      });
    });

    return { attendanceChangesCount, monthlyScoreCount, semesterScoreCount };
  }, [attendanceByMonth, monthlyScoresByMonth, semesterScoresByTerm]);

  const openCreateSheetConfirm = (customTitle?: string) => {
    const activePeriod =
      activeTab === 'attendance'
        ? { month: attendanceMonth, year: attendanceYear }
        : { month: monthlyMonth, year: monthlyYear };
    const monthLabel =
      KHMER_MONTHS.find((m) => m.value === activePeriod.month)?.label || '';
    const classSuffix = settings.className.trim()
      ? ` ${settings.className.trim()}`
      : '';
    const title =
      customTitle ||
      `បញ្ជីពិន្ទុ និងអវត្តមាន${classSuffix} - ${monthLabel} ${activePeriod.year}`;
    const plan = buildSyncPlan(
      settings,
      attendanceByMonth,
      monthlyScoresByMonth,
      semesterScoresByTerm,
      domainGradesByTerm
    );
    setPendingTitle(title);
    setPendingSync({
      mode: 'create',
      title,
      studentCount: students.length,
      tabNames: plan.tabNames,
      ...countsSummary,
    });
  };

  const openUpdateSheetConfirm = () => {
    if (!activeSheet) {
      openCreateSheetConfirm();
      return;
    }
    const plan = buildSyncPlan(
      settings,
      attendanceByMonth,
      monthlyScoresByMonth,
      semesterScoresByTerm,
      domainGradesByTerm
    );
    setPendingSync({
      mode: 'update',
      title: activeSheet.title,
      spreadsheetId: activeSheet.spreadsheetId,
      studentCount: students.length,
      tabNames: plan.tabNames,
      ...countsSummary,
    });
  };

  const handleConfirmSync = async () => {
    if (!pendingSync) return;
    const token = getAccessToken();
    if (!token) {
      setPendingSync(null);
      setHasToken(false);
      setBannerMsg({
        type: 'error',
        text: 'សូមភ្ជាប់គណនី Google ម្តងទៀតដើម្បីរក្សាទុកទិន្នន័យ។',
      });
      return;
    }

    if (sheetSyncTimerRef.current) {
      clearTimeout(sheetSyncTimerRef.current);
      sheetSyncTimerRef.current = null;
    }
    setIsSyncing(true);
    setBannerMsg(null);
    try {
      if (pendingSync.mode === 'create') {
        const created = await createFormattedGradebookSheet(
          token,
          pendingTitle || pendingSync.title,
          settings,
          students,
          attendanceByMonth,
          monthlyScoresByMonth,
          semesterScoresByTerm,
          domainGradesByTerm,
          remarks
        );
        setActiveSheet(created);
        setHasUnsavedChanges(false);
        lastEditedAtRef.current = Date.now();
        if (user?.uid && user.emailVerified) {
          try {
            await saveUserGradebookToCloud(user.uid, {
              settings,
              students,
              attendanceByMonth,
              attendanceReasonsByMonth,
              monthlyScoresByMonth,
              competencyRubricsByMonth,
              semesterScoresByTerm,
              competencyRubricsByTerm,
              domainGradesByTerm,
              remarks,
              activeSheet: created,
            });
          } catch {
            // Cloud save errors are handled via Firebase telemetry
          }
        }
        setAutoSaveState('synced_sheet');
        await refreshDriveFiles(token);
        setBannerMsg({
          type: 'success',
          text: `បានបង្កើត និងផ្ទុកទិន្នន័យទៅ "${created.title}" ដោយជោគជ័យ!`,
        });
      } else if (activeSheet) {
        const updated = await syncDataToSpreadsheet(
          token,
          activeSheet.spreadsheetId,
          settings,
          students,
          attendanceByMonth,
          monthlyScoresByMonth,
          semesterScoresByTerm,
          domainGradesByTerm,
          remarks
        );
        setActiveSheet(updated);
        setHasUnsavedChanges(false);
        lastEditedAtRef.current = Date.now();
        if (user?.uid && user.emailVerified) {
          try {
            await saveUserGradebookToCloud(user.uid, {
              settings,
              students,
              attendanceByMonth,
              attendanceReasonsByMonth,
              monthlyScoresByMonth,
              competencyRubricsByMonth,
              semesterScoresByTerm,
              competencyRubricsByTerm,
              domainGradesByTerm,
              remarks,
              activeSheet: updated,
            });
          } catch {
            // Cloud save errors are handled via Firebase telemetry
          }
        }
        setAutoSaveState('synced_sheet');
        setBannerMsg({
          type: 'success',
          text: `បានផ្ទុកទិន្នន័យទៅ "${updated.title}" ដោយជោគជ័យ!`,
        });
      }
      setPendingSync(null);
    } catch (err: any) {
      if (err instanceof GoogleApiError && (err.status === 401 || err.status === 403)) {
        clearAccessToken();
        setHasToken(false);
        setPendingSync(null);
        setBannerMsg({
          type: 'error',
          text: 'សិទ្ធិចូលប្រើ Google Sheets បានផុតកំណត់។ សូមចុច Sign in with Google ម្តងទៀត។',
        });
      } else {
        setBannerMsg({
          type: 'error',
          text: err?.message || 'មានបញ្ហាក្នុងការផ្ទុកទិន្នន័យទៅ Google Sheets។',
        });
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleLoadSheetById = async (idOrUrl: string) => {
    const token = getAccessToken();
    if (!token) {
      setHasToken(false);
      return;
    }
    setIsLoadingFiles(true);
    setBannerMsg(null);
    try {
      const loaded = await loadDataFromSpreadsheet(token, idOrUrl, settings);
      setActiveSheet(loaded.info);
      const nextStudents =
        loaded.students.length > 0 ? sortStudentsKhmer(loaded.students) : students;
      const nextAtt =
        loaded.students.length > 0 ? loaded.attendanceByMonth : attendanceByMonth;
      const nextMon =
        loaded.students.length > 0 ? loaded.monthlyScoresByMonth : monthlyScoresByMonth;
      const nextSem =
        loaded.students.length > 0 ? loaded.semesterScoresByTerm : semesterScoresByTerm;
      const nextDom =
        loaded.students.length > 0 ? loaded.domainGradesByTerm : domainGradesByTerm;
      const nextRemarks = loaded.students.length > 0 ? loaded.remarks : remarks;

      if (loaded.students.length > 0) {
        setStudents(nextStudents);
        setAttendanceByMonth(nextAtt);
        setMonthlyScoresByMonth(nextMon);
        setSemesterScoresByTerm(nextSem);
        setDomainGradesByTerm(nextDom);
        setRemarks(nextRemarks);
      }
      setHasUnsavedChanges(false);
      lastEditedAtRef.current = Date.now();
      if (user?.uid && user.emailVerified) {
        try {
          await saveUserGradebookToCloud(user.uid, {
            settings,
            students: nextStudents,
            attendanceByMonth: nextAtt,
            attendanceReasonsByMonth,
            monthlyScoresByMonth: nextMon,
            competencyRubricsByMonth,
            semesterScoresByTerm: nextSem,
            competencyRubricsByTerm,
            domainGradesByTerm: nextDom,
            remarks: nextRemarks,
            activeSheet: loaded.info,
          });
        } catch {
          // ignore secondary cloud backup failure during load
        }
      }
      setAutoSaveState('synced_sheet');
      setBannerMsg({
        type: 'success',
        text: `បានទាញទិន្នន័យពី "${loaded.info.title}" (${loaded.students.length} សិស្ស)`,
      });
    } catch (err: any) {
      if (err instanceof GoogleApiError && (err.status === 401 || err.status === 403)) {
        clearAccessToken();
        setHasToken(false);
      }
      setBannerMsg({
        type: 'error',
        text: err?.message || 'មិនអាចទាញទិន្នន័យពី Google Sheet នេះបានទេ។',
      });
    } finally {
      setIsLoadingFiles(false);
    }
  };

  // Data mutation handlers
  const handleChangeAttendanceMark = (
    studentId: string,
    day: number,
    mark: AttendanceMark
  ) => {
    setAttendanceByMonth((prev) => ({
      ...prev,
      [attendanceMonthKey]: {
        ...(prev[attendanceMonthKey] || {}),
        [studentId]: {
          ...(prev[attendanceMonthKey]?.[studentId] || {}),
          [day]: mark,
        },
      },
    }));
    if (mark === '') {
      setAttendanceReasonsByMonth((prev) => {
        const existingDayReason = prev[attendanceMonthKey]?.[studentId]?.[day];
        if (!existingDayReason) return prev;
        const monthMap = { ...(prev[attendanceMonthKey] || {}) };
        const stuMap = { ...(monthMap[studentId] || {}) };
        delete stuMap[day];
        if (Object.keys(stuMap).length > 0) {
          monthMap[studentId] = stuMap;
        } else {
          delete monthMap[studentId];
        }
        return { ...prev, [attendanceMonthKey]: monthMap };
      });
    }
    markDataEdited(true);
    const studentName = students.find((s) => s.id === studentId)?.name;
    const markLabel =
      mark === 'យ'
        ? 'យឺត'
        : mark === 'ច្ប'
        ? 'មានច្បាប់'
        : mark === 'អច្ប'
        ? 'អត់ច្បាប់'
        : 'វត្តមាន';
    notifyRecordingEdit(
      'attendance',
      studentName
        ? `${studentName} · ថ្ងៃទី ${day} (${markLabel})`
        : `ថ្ងៃទី ${day} (${markLabel})`
    );
  };

  const handleChangeLeaveReason = (
    studentId: string,
    day: number,
    reason: string
  ) => {
    const clamped = reason.slice(0, 120);
    setAttendanceReasonsByMonth((prev) => {
      const monthMap = { ...(prev[attendanceMonthKey] || {}) };
      const stuMap = { ...(monthMap[studentId] || {}) };
      if (clamped.length > 0) {
        stuMap[day] = clamped;
        monthMap[studentId] = stuMap;
      } else {
        delete stuMap[day];
        if (Object.keys(stuMap).length > 0) {
          monthMap[studentId] = stuMap;
        } else {
          delete monthMap[studentId];
        }
      }
      return {
        ...prev,
        [attendanceMonthKey]: monthMap,
      };
    });
    markDataEdited(true);
    const studentName = students.find((s) => s.id === studentId)?.name;
    notifyRecordingEdit(
      'attendance',
      studentName
        ? `មូលហេតុ៖ ${studentName} · ថ្ងៃទី ${day}`
        : `មូលហេតុអវត្តមាន · ថ្ងៃទី ${day}`
    );
  };

  const handleClearDayAllPresent = (day: number) => {
    setAttendanceByMonth((prev) => {
      const monthMap = { ...(prev[attendanceMonthKey] || {}) };
      for (const stu of students) {
        monthMap[stu.id] = { ...(monthMap[stu.id] || {}), [day]: '' };
      }
      return { ...prev, [attendanceMonthKey]: monthMap };
    });
    setAttendanceReasonsByMonth((prev) => {
      const prevMonth = prev[attendanceMonthKey];
      if (!prevMonth) return prev;
      const nextMonth: Record<string, Record<number, string>> = {};
      for (const [stuId, dayMap] of Object.entries(prevMonth)) {
        if (!dayMap || !(day in dayMap)) {
          if (dayMap && Object.keys(dayMap).length > 0) nextMonth[stuId] = dayMap;
          continue;
        }
        const rest = { ...dayMap };
        delete rest[day];
        if (Object.keys(rest).length > 0) {
          nextMonth[stuId] = rest;
        }
      }
      return { ...prev, [attendanceMonthKey]: nextMonth };
    });
    markDataEdited(true);
    notifyRecordingEdit('attendance', `សម្អាតអវត្តមាន · ថ្ងៃទី ${day} (វត្តមានទាំងអស់)`);
  };

  const handleChangeMonthlyScore = (
    studentId: string,
    subjectKey: string,
    value: number | undefined
  ) => {
    setMonthlyScoresByMonth((prev) => ({
      ...prev,
      [monthlyMonthKey]: {
        ...(prev[monthlyMonthKey] || {}),
        [studentId]: {
          ...(prev[monthlyMonthKey]?.[studentId] || {}),
          [subjectKey]: value,
        },
      },
    }));
    markDataEdited(true);
    const studentName = students.find((s) => s.id === studentId)?.name;
    notifyRecordingEdit(
      'scores',
      studentName ? `ពិន្ទុប្រចាំខែ · ${studentName}` : 'ពិន្ទុប្រចាំខែ'
    );
  };

  const handleToggleAllKnowledge = (enable: boolean) => {
    setMonthlyScoresByMonth((prev) => {
      const monthMap = { ...(prev[monthlyMonthKey] || {}) };
      for (const stu of students) {
        const nextStu = { ...(monthMap[stu.id] || {}) };
        if (enable) {
          nextStu['comp_knowledge'] = 80;
        } else {
          delete nextStu['comp_knowledge'];
        }
        monthMap[stu.id] = nextStu;
      }
      return {
        ...prev,
        [monthlyMonthKey]: monthMap,
      };
    });
    markDataEdited(true);
    notifyRecordingEdit(
      'scores',
      enable ? 'វិជ្ជាសម្បទា 80% ទាំងអស់ (ប្រចាំខែ)' : 'លុបវិជ្ជាសម្បទា 80% ទាំងអស់'
    );
  };

  const handleSaveCompetencyRubric = (
    studentId: string,
    type: CompetencyType,
    nextScores: Record<string, number>
  ) => {
    const cleanScores: Record<string, number> = { ...nextScores };
    setCompetencyRubricsByMonth((prev) => {
      const monthMap = { ...(prev[monthlyMonthKey] || {}) };
      const stuEntry = { ...(monthMap[studentId] || {}) };
      if (Object.keys(cleanScores).length > 0) {
        stuEntry[type] = cleanScores;
      } else {
        delete stuEntry[type];
      }
      if (stuEntry.skills || stuEntry.attitude) {
        monthMap[studentId] = stuEntry;
      } else {
        delete monthMap[studentId];
      }
      return {
        ...prev,
        [monthlyMonthKey]: monthMap,
      };
    });

    const evalRes = evaluateCompetencyRubric(type, cleanScores);
    const subjectKey = type === 'skills' ? 'comp_skills' : 'comp_attitude';
    setMonthlyScoresByMonth((prev) => {
      const monthMap = { ...(prev[monthlyMonthKey] || {}) };
      const stuScores = { ...(monthMap[studentId] || {}) };
      if (evalRes.score10 === undefined) {
        delete stuScores[subjectKey];
      } else {
        stuScores[subjectKey] = evalRes.score10;
      }
      monthMap[studentId] = stuScores;
      return {
        ...prev,
        [monthlyMonthKey]: monthMap,
      };
    });

    markDataEdited(true);
    const studentName = students.find((s) => s.id === studentId)?.name;
    const typeLabel = type === 'skills' ? 'បំណិនសម្បទា' : 'ចរិយាសម្បទា';
    notifyRecordingEdit(
      'scores',
      studentName ? `${typeLabel} · ${studentName}` : typeLabel
    );
  };

  const handleClearMonthlySubjectColumn = (subjectKey: string) => {
    setMonthlyScoresByMonth((prev) => {
      const monthMap = { ...(prev[monthlyMonthKey] || {}) };
      for (const stuId of Object.keys(monthMap)) {
        if (monthMap[stuId] && subjectKey in monthMap[stuId]) {
          const nextStu = { ...monthMap[stuId] };
          delete nextStu[subjectKey];
          monthMap[stuId] = nextStu;
        }
      }
      return {
        ...prev,
        [monthlyMonthKey]: monthMap,
      };
    });

    if (subjectKey === 'comp_skills' || subjectKey === 'comp_attitude') {
      const rubricType: CompetencyType =
        subjectKey === 'comp_skills' ? 'skills' : 'attitude';
      setCompetencyRubricsByMonth((prev) => {
        const monthMap = { ...(prev[monthlyMonthKey] || {}) };
        for (const stuId of Object.keys(monthMap)) {
          const entry = monthMap[stuId];
          if (entry && entry[rubricType]) {
            const nextEntry = { ...entry };
            delete nextEntry[rubricType];
            if (nextEntry.skills || nextEntry.attitude) {
              monthMap[stuId] = nextEntry;
            } else {
              delete monthMap[stuId];
            }
          }
        }
        return {
          ...prev,
          [monthlyMonthKey]: monthMap,
        };
      });
    }

    markDataEdited(true);
    notifyRecordingEdit('scores', 'សម្អាតជួរឈរពិន្ទុប្រចាំខែ');
  };

  const handleChangeSemesterScore = (
    studentId: string,
    subjectKey: string,
    value: number | undefined
  ) => {
    setSemesterScoresByTerm((prev) => ({
      ...prev,
      [currentTermKey]: {
        ...(prev[currentTermKey] || {}),
        [studentId]: {
          ...(prev[currentTermKey]?.[studentId] || {}),
          [subjectKey]: value,
        },
      },
    }));
    markDataEdited(true);
    const studentName = students.find((s) => s.id === studentId)?.name;
    notifyRecordingEdit(
      'scores',
      studentName ? `ពិន្ទុឆមាស · ${studentName}` : 'ពិន្ទុឆមាស'
    );
  };

  const handleToggleAllSemesterKnowledge = (enable: boolean) => {
    setSemesterScoresByTerm((prev) => {
      const termMap = { ...(prev[currentTermKey] || {}) };
      for (const stu of students) {
        const nextStu = { ...(termMap[stu.id] || {}) };
        if (enable) {
          nextStu['comp_knowledge'] = 80;
        } else {
          delete nextStu['comp_knowledge'];
        }
        termMap[stu.id] = nextStu;
      }
      return {
        ...prev,
        [currentTermKey]: termMap,
      };
    });
    markDataEdited(true);
    notifyRecordingEdit(
      'scores',
      enable ? 'វិជ្ជាសម្បទា 80% ទាំងអស់ (ឆមាស)' : 'លុបវិជ្ជាសម្បទា 80% ទាំងអស់'
    );
  };

  const handleSaveSemesterCompetencyRubric = (
    studentId: string,
    type: CompetencyType,
    nextScores: Record<string, number>
  ) => {
    const cleanScores: Record<string, number> = { ...nextScores };
    setCompetencyRubricsByTerm((prev) => {
      const termMap = { ...(prev[currentTermKey] || {}) };
      const stuEntry = { ...(termMap[studentId] || {}) };
      if (Object.keys(cleanScores).length > 0) {
        stuEntry[type] = cleanScores;
      } else {
        delete stuEntry[type];
      }
      if (stuEntry.skills || stuEntry.attitude) {
        termMap[studentId] = stuEntry;
      } else {
        delete termMap[studentId];
      }
      return {
        ...prev,
        [currentTermKey]: termMap,
      };
    });

    const evalRes = evaluateCompetencyRubric(type, cleanScores);
    const subjectKey = type === 'skills' ? 'comp_skills' : 'comp_attitude';
    setSemesterScoresByTerm((prev) => {
      const termMap = { ...(prev[currentTermKey] || {}) };
      const stuScores = { ...(termMap[studentId] || {}) };
      if (evalRes.score10 === undefined) {
        delete stuScores[subjectKey];
      } else {
        stuScores[subjectKey] = evalRes.score10;
      }
      termMap[studentId] = stuScores;
      return {
        ...prev,
        [currentTermKey]: termMap,
      };
    });

    markDataEdited(true);
    const studentName = students.find((s) => s.id === studentId)?.name;
    const typeLabel = type === 'skills' ? 'បំណិនសម្បទា' : 'ចរិយាសម្បទា';
    notifyRecordingEdit(
      'scores',
      studentName ? `${typeLabel} (ឆមាស) · ${studentName}` : `${typeLabel} (ឆមាស)`
    );
  };

  const handleClearSemesterSubjectColumn = (subjectKey: string) => {
    setSemesterScoresByTerm((prev) => {
      const termMap = { ...(prev[currentTermKey] || {}) };
      for (const stuId of Object.keys(termMap)) {
        if (termMap[stuId] && subjectKey in termMap[stuId]) {
          const nextStu = { ...termMap[stuId] };
          delete nextStu[subjectKey];
          termMap[stuId] = nextStu;
        }
      }
      return {
        ...prev,
        [currentTermKey]: termMap,
      };
    });

    if (subjectKey === 'comp_skills' || subjectKey === 'comp_attitude') {
      const rubricType: CompetencyType =
        subjectKey === 'comp_skills' ? 'skills' : 'attitude';
      setCompetencyRubricsByTerm((prev) => {
        const termMap = { ...(prev[currentTermKey] || {}) };
        for (const stuId of Object.keys(termMap)) {
          const entry = termMap[stuId];
          if (entry && entry[rubricType]) {
            const nextEntry = { ...entry };
            delete nextEntry[rubricType];
            if (nextEntry.skills || nextEntry.attitude) {
              termMap[stuId] = nextEntry;
            } else {
              delete termMap[stuId];
            }
          }
        }
        return {
          ...prev,
          [currentTermKey]: termMap,
        };
      });
    }

    markDataEdited(true);
    notifyRecordingEdit('scores', 'សម្អាតជួរឈរពិន្ទុឆមាស');
  };

  const handleChangeDomainGrade = (
    studentId: string,
    domainKey: string,
    value: string
  ) => {
    setDomainGradesByTerm((prev) => ({
      ...prev,
      [currentTermKey]: {
        ...(prev[currentTermKey] || {}),
        [studentId]: {
          ...(prev[currentTermKey]?.[studentId] || {}),
          [domainKey]: value,
        },
      },
    }));
    markDataEdited(true);
    const studentName = students.find((s) => s.id === studentId)?.name;
    notifyRecordingEdit(
      'scores',
      studentName ? `និទ្ទេសតាមផ្នែក · ${studentName}` : 'និទ្ទេសតាមផ្នែក'
    );
  };

  const handleChangeAnnualScore = (
    studentId: string,
    subjectKey: string,
    value: number | undefined
  ) => {
    setSemesterScoresByTerm((prev) => ({
      ...prev,
      annual: {
        ...(prev.annual || {}),
        [studentId]: {
          ...(prev.annual?.[studentId] || {}),
          [subjectKey]: value,
        },
      },
    }));
    markDataEdited(true);
    const studentName = students.find((s) => s.id === studentId)?.name;
    notifyRecordingEdit(
      'scores',
      studentName ? `ពិន្ទុប្រចាំឆ្នាំ · ${studentName}` : 'ពិន្ទុប្រចាំឆ្នាំ'
    );
  };

  const handleToggleAllAnnualKnowledge = (enable: boolean) => {
    setSemesterScoresByTerm((prev) => {
      const annualMap = { ...(prev.annual || {}) };
      for (const stu of students) {
        const nextStu = { ...(annualMap[stu.id] || {}) };
        if (enable) {
          nextStu['comp_knowledge'] = 80;
        } else {
          delete nextStu['comp_knowledge'];
        }
        annualMap[stu.id] = nextStu;
      }
      return {
        ...prev,
        annual: annualMap,
      };
    });
    markDataEdited(true);
    notifyRecordingEdit(
      'scores',
      enable ? 'វិជ្ជាសម្បទា 80% ទាំងអស់ (ប្រចាំឆ្នាំ)' : 'លុបវិជ្ជាសម្បទា 80% ទាំងអស់'
    );
  };

  const handleSaveAnnualCompetencyRubric = (
    studentId: string,
    type: CompetencyType,
    nextScores: Record<string, number>
  ) => {
    const cleanScores: Record<string, number> = { ...nextScores };
    setCompetencyRubricsByTerm((prev) => {
      const annualMap = { ...(prev.annual || {}) };
      const stuEntry = { ...(annualMap[studentId] || {}) };
      if (Object.keys(cleanScores).length > 0) {
        stuEntry[type] = cleanScores;
      } else {
        delete stuEntry[type];
      }
      if (stuEntry.skills || stuEntry.attitude) {
        annualMap[studentId] = stuEntry;
      } else {
        delete annualMap[studentId];
      }
      return {
        ...prev,
        annual: annualMap,
      };
    });

    const evalRes = evaluateCompetencyRubric(type, cleanScores);
    const subjectKey = type === 'skills' ? 'comp_skills' : 'comp_attitude';
    setSemesterScoresByTerm((prev) => {
      const annualMap = { ...(prev.annual || {}) };
      const stuScores = { ...(annualMap[studentId] || {}) };
      if (evalRes.score10 === undefined) {
        delete stuScores[subjectKey];
      } else {
        stuScores[subjectKey] = evalRes.score10;
      }
      annualMap[studentId] = stuScores;
      return {
        ...prev,
        annual: annualMap,
      };
    });

    markDataEdited(true);
    const studentName = students.find((s) => s.id === studentId)?.name;
    const typeLabel = type === 'skills' ? 'បំណិនសម្បទា' : 'ចរិយាសម្បទា';
    notifyRecordingEdit(
      'scores',
      studentName
        ? `${typeLabel} (ប្រចាំឆ្នាំ) · ${studentName}`
        : `${typeLabel} (ប្រចាំឆ្នាំ)`
    );
  };

  const handleClearAnnualSubjectColumn = (subjectKey: string) => {
    setSemesterScoresByTerm((prev) => {
      const annualMap = { ...(prev.annual || {}) };
      for (const stuId of Object.keys(annualMap)) {
        if (annualMap[stuId] && subjectKey in annualMap[stuId]) {
          const nextStu = { ...annualMap[stuId] };
          delete nextStu[subjectKey];
          annualMap[stuId] = nextStu;
        }
      }
      return {
        ...prev,
        annual: annualMap,
      };
    });

    if (subjectKey === 'comp_skills' || subjectKey === 'comp_attitude') {
      const rubricType: CompetencyType =
        subjectKey === 'comp_skills' ? 'skills' : 'attitude';
      setCompetencyRubricsByTerm((prev) => {
        const annualMap = { ...(prev.annual || {}) };
        for (const stuId of Object.keys(annualMap)) {
          const entry = annualMap[stuId];
          if (entry && entry[rubricType]) {
            const nextEntry = { ...entry };
            delete nextEntry[rubricType];
            if (nextEntry.skills || nextEntry.attitude) {
              annualMap[stuId] = nextEntry;
            } else {
              delete annualMap[stuId];
            }
          }
        }
        return {
          ...prev,
          annual: annualMap,
        };
      });
    }

    markDataEdited(true);
    notifyRecordingEdit('scores', 'សម្អាតជួរឈរពិន្ទុប្រចាំឆ្នាំ');
  };

  const handleChangeAnnualDomainGrade = (
    studentId: string,
    domainKey: string,
    value: string
  ) => {
    setDomainGradesByTerm((prev) => ({
      ...prev,
      annual: {
        ...(prev.annual || {}),
        [studentId]: {
          ...(prev.annual?.[studentId] || {}),
          [domainKey]: value,
        },
      },
    }));
    markDataEdited(true);
    const studentName = students.find((s) => s.id === studentId)?.name;
    notifyRecordingEdit(
      'scores',
      studentName ? `និទ្ទេសប្រចាំឆ្នាំ · ${studentName}` : 'និទ្ទេសប្រចាំឆ្នាំ'
    );
  };

  const handleChangeRemark = (studentId: string, value: string) => {
    setRemarks((prev) => ({
      ...prev,
      [studentId]: value,
    }));
    markDataEdited(true);
    const studentName = students.find((s) => s.id === studentId)?.name;
    notifyRecordingEdit(
      'scores',
      studentName ? `សេចក្តីផ្សេងៗ · ${studentName}` : 'សេចក្តីផ្សេងៗ'
    );
  };

  const persistStudentPhoto = (studentId: string, photoDataUrl: string) => {
    const ownerUid = user?.uid || null;
    const cleanPhoto = photoDataUrl.trim();
    setStudentPhotos((prev) => {
      const next = { ...prev };
      if (cleanPhoto) {
        next[studentId] = cleanPhoto;
      } else {
        delete next[studentId];
      }
      saveLocalStudentPhotos(ownerUid, next);
      return next;
    });
    if (user?.uid && user.emailVerified) {
      void (
        cleanPhoto
          ? saveStudentPhotoToCloud(user.uid, studentId, cleanPhoto)
          : deleteStudentPhotoFromCloud(user.uid, studentId)
      ).catch(() => {
        setBannerMsg({
          type: 'warning',
          text: 'បានរក្សាទុករូបថតសិស្សលើឧបករណ៍ ប៉ុន្តែមិនទាន់អាច Sync ទៅ Cloud បានទេ។',
        });
      });
    }
  };

  const handleAddStudent = (
    studentData: Omit<Student, 'id'>,
    remark: string,
    photoDataUrl?: string
  ) => {
    const newId = `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newStu: Student = {
      id: newId,
      ...studentData,
    };
    setStudents((prev) => sortStudentsKhmer([...prev, newStu]));
    if (remark.trim()) {
      setRemarks((prev) => ({
        ...prev,
        [newId]: remark.trim(),
      }));
    }
    if (photoDataUrl?.trim()) {
      persistStudentPhoto(newId, photoDataUrl);
    }
    markDataEdited(true);
    setBannerMsg({
      type: 'success',
      text: `បានបន្ថែមសិស្សថ្មី "${newStu.name}" និងតម្រៀបតាមអក្ខរក្រមខ្មែររួចរាល់។`,
    });
  };

  const handleUpdateStudent = (
    studentId: string,
    updates: Omit<Student, 'id'> & { remark: string; photoDataUrl?: string }
  ) => {
    const { remark, photoDataUrl, ...studentFields } = updates;
    setStudents((prev) =>
      sortStudentsKhmer(
        prev.map((s) =>
          s.id === studentId
            ? {
                ...s,
                ...studentFields,
              }
            : s
        )
      )
    );
    setRemarks((prev) => ({
      ...prev,
      [studentId]: remark,
    }));
    if (photoDataUrl !== undefined) {
      persistStudentPhoto(studentId, photoDataUrl);
    }
    markDataEdited(true);
  };

  const handleDeleteStudent = (studentId: string) => {
    setStudents((prev) => prev.filter((s) => s.id !== studentId));
    if (studentPhotos[studentId]) {
      persistStudentPhoto(studentId, '');
    }
    markDataEdited(true);
  };

  const handleImportExcelStudents = (
    importedStudents: Omit<Student, 'id'>[],
    remarksByIndex: Record<number, string>
  ) => {
    const usedIds = new Set<string>();
    const normalizeNameKey = (n: string) => n.replace(/\s+/g, '').trim().toLowerCase();
    const baseTs = Date.now();

    const nextRemarks: RemarksMap = { ...remarks };
    const nextStudents: Student[] = importedStudents.map((item, idx) => {
      const match = students.find((existing) => {
        if (usedIds.has(existing.id)) return false;
        if (item.studentCode && existing.studentCode) {
          return existing.studentCode.trim() === item.studentCode.trim();
        }
        return normalizeNameKey(existing.name) === normalizeNameKey(item.name);
      });

      const id = match ? match.id : `stu-${baseTs}-${idx}`;
      usedIds.add(id);

      if (remarksByIndex[idx] !== undefined) {
        nextRemarks[id] = remarksByIndex[idx];
      }

      return {
        id,
        ...item,
      };
    });

    const sortedImported = sortStudentsKhmer(nextStudents);
    setStudents(sortedImported);
    setRemarks(nextRemarks);
    markDataEdited(true);
    setBannerMsg({
      type: 'success',
      text: `បាននាំចូលបញ្ជីឈ្មោះសិស្ស ${sortedImported.length} នាក់ពីឯកសារ Excel និងតម្រៀបតាមអក្ខរក្រមខ្មែររួចរាល់។`,
    });
  };

  const handleDownloadExcel = async (scope: ShareScope) => {
    setIsPreparingShare(true);
    setBannerMsg(null);
    try {
      const filename = buildShareFilename(scope, settings);
      const generated = await generateLocalShareBlobs({
        scope,
        settings,
        students,
        attendance: currentAttendance,
        monthlyScores: currentMonthlyScores,
        monthlyScoresByMonth,
        semesterScores: currentSemesterScores,
        domainGrades: currentDomainGrades,
        semesterScoresByTerm,
        domainGradesByTerm,
        competencyRubricsByMonth,
        competencyRubricsByTerm,
        remarks,
        userId: user?.uid,
      });

      const file = new File([generated.xlsxBlob], filename, {
        type: EXCEL_MIME_TYPE,
      });

      if (isIosThirdPartyBrowser()) {
        const outcome = await shareFileViaNativeSheet(file, file.name);
        if (outcome === 'shared') {
          setBannerMsg({
            type: 'success',
            text: `បានទាញយកឯកសារ "${filename}" រួចរាល់!`,
          });
          return;
        }
        if (outcome === 'cancelled') return;
      }

      triggerExcelDownload(file, file.name);
      setBannerMsg({
        type: 'success',
        text: `បានទាញយកឯកសារ "${filename}" រួចរាល់!`,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'មានបញ្ហាក្នុងការបង្កើតឯកសារ Excel។';
      setBannerMsg({ type: 'error', text: msg });
    } finally {
      setIsPreparingShare(false);
    }
  };

  const handleImportExcelByScope = async (scope: ShareScope, file: File) => {
    if (students.length === 0) {
      setBannerMsg({
        type: 'warning',
        text: 'សូមបន្ថែម ឬនាំចូលបញ្ជីឈ្មោះសិស្សជាមុនសិន មុនពេលបញ្ចូលទិន្នន័យពី File Excel។',
      });
      return;
    }

    setIsImportingExcel(true);
    setBannerMsg(null);
    try {
      if (scope === 'attendance') {
        const parsed = await parseAttendanceFromExcel(file, students, settings);
        setAttendanceByMonth((prev) => {
          const existing = prev[attendanceMonthKey] || {};
          const merged = { ...existing };
          for (const [stuId, dayMap] of Object.entries(parsed.attendance)) {
            merged[stuId] = { ...(existing[stuId] || {}), ...dayMap };
          }
          return { ...prev, [attendanceMonthKey]: merged };
        });
        if (Object.keys(parsed.remarks).length > 0) {
          setRemarks((prev) => ({ ...prev, ...parsed.remarks }));
        }
        markDataEdited(true);
        setBannerMsg({
          type: 'success',
          text: `បានបញ្ចូលវត្តមានពី File Excel (${parsed.matchedCount} នាក់) រួចរាល់!`,
        });
        return;
      }

      if (scope === 'monthly') {
        const parsed = await parseMonthlyScoresFromExcel(file, students, settings);
        setMonthlyScoresByMonth((prev) => {
          const existing = prev[monthlyMonthKey] || {};
          const merged = { ...existing };
          for (const [stuId, subMap] of Object.entries(parsed.scores)) {
            merged[stuId] = { ...(existing[stuId] || {}), ...subMap };
          }
          return { ...prev, [monthlyMonthKey]: merged };
        });
        if (Object.keys(parsed.remarks).length > 0) {
          setRemarks((prev) => ({ ...prev, ...parsed.remarks }));
        }
        markDataEdited(true);
        setBannerMsg({
          type: 'success',
          text: `បានបញ្ចូលពិន្ទុប្រចាំខែពី File Excel (${parsed.matchedCount} នាក់) រួចរាល់!`,
        });
        return;
      }

      const parsed = await parseSemesterScoresFromExcel(file, students, settings);
      setSemesterScoresByTerm((prev) => {
        const next = { ...prev };
        const existingSem = prev[currentTermKey] || {};
        const mergedSem = { ...existingSem };
        for (const [stuId, subMap] of Object.entries(parsed.semesterScores)) {
          mergedSem[stuId] = { ...(existingSem[stuId] || {}), ...subMap };
        }
        next[currentTermKey] = mergedSem;

        if (Object.keys(parsed.annualScores).length > 0) {
          const existingAnn = prev['annual'] || {};
          const mergedAnn = { ...existingAnn };
          for (const [stuId, subMap] of Object.entries(parsed.annualScores)) {
            mergedAnn[stuId] = { ...(existingAnn[stuId] || {}), ...subMap };
          }
          next['annual'] = mergedAnn;
        }
        return next;
      });

      if (
        Object.keys(parsed.domainGrades).length > 0 ||
        Object.keys(parsed.annualDomainGrades).length > 0
      ) {
        setDomainGradesByTerm((prev) => {
          const next = { ...prev };
          if (Object.keys(parsed.domainGrades).length > 0) {
            const existingDom = prev[currentTermKey] || {};
            const mergedDom = { ...existingDom };
            for (const [stuId, domMap] of Object.entries(parsed.domainGrades)) {
              mergedDom[stuId] = { ...(existingDom[stuId] || {}), ...domMap };
            }
            next[currentTermKey] = mergedDom;
          }
          if (Object.keys(parsed.annualDomainGrades).length > 0) {
            const existingAnnDom = prev['annual'] || {};
            const mergedAnnDom = { ...existingAnnDom };
            for (const [stuId, domMap] of Object.entries(parsed.annualDomainGrades)) {
              mergedAnnDom[stuId] = { ...(existingAnnDom[stuId] || {}), ...domMap };
            }
            next['annual'] = mergedAnnDom;
          }
          return next;
        });
      }

      if (Object.keys(parsed.remarks).length > 0) {
        setRemarks((prev) => ({ ...prev, ...parsed.remarks }));
      }
      markDataEdited(true);
      setBannerMsg({
        type: 'success',
        text: `បានបញ្ចូលពិន្ទុប្រឡងឆមាសពី File Excel (${parsed.matchedCount} នាក់) រួចរាល់!`,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'មានបញ្ហាក្នុងការអានឯកសារ Excel។';
      setBannerMsg({ type: 'error', text: msg });
    } finally {
      setIsImportingExcel(false);
    }
  };


  const activeTabHeader = useMemo(() => {
    switch (activeTab) {
      case 'dashboard':
        return {
          title: 'ផ្ទាំងគ្រប់គ្រង',
          Icon: LayoutDashboard,
          iconClass:
            'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border-indigo-200/80 dark:border-indigo-800/60',
        };
      case 'attendance':
        return {
          title: 'វត្តមានប្រចាំខែ',
          Icon: CalendarCheck,
          iconClass:
            'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border-blue-200/80 dark:border-blue-800/60',
        };
      case 'scores':
        return {
          title: 'ស្រង់ពិន្ទុ',
          Icon: ClipboardList,
          iconClass:
            'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-800/60',
        };
      case 'more':
        return {
          title: 'ផ្សេងៗ',
          Icon: LayoutGrid,
          iconClass:
            'bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border-purple-200/80 dark:border-purple-800/60',
        };
      case 'roster':
      default:
        return {
          title: 'ព័ត៌មានសិស្ស',
          Icon: Users,
          iconClass:
            'bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 border-violet-200/80 dark:border-violet-800/60',
        };
    }
  }, [activeTab]);
  const ActiveTabIcon = activeTabHeader.Icon;

  const topToastNode = topToast ? (
    <div
      className="fixed top-3 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-auto sm:min-w-[300px] sm:max-w-md z-50 pointer-events-none flex justify-center"
      aria-live="polite"
      aria-atomic="true"
    >
      <div
        key={topToast.id}
        role="status"
        className="pointer-events-auto animate-top-banner-enter w-full sm:w-auto rounded-2xl border border-emerald-200/95 dark:border-emerald-800/80 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-xl shadow-emerald-950/10 dark:shadow-black/40 px-4 py-2.5 flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-xl bg-emerald-50 dark:bg-emerald-950/80 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </span>
          <span className="text-xs sm:text-sm font-bold text-emerald-800 dark:text-emerald-200 truncate">
            {topToast.text}
          </span>
        </div>
        <button
          type="button"
          onClick={dismissTopToast}
          aria-label="បិទ"
          className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  ) : null;

  const signOutConfirmNode = isSignOutConfirmOpen ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-slate-950/80 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signout-confirm-title"
      onClick={() => {
        if (!isSigningOut) setIsSignOutConfirmOpen(false);
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4 animate-modal-enter"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200/80 dark:border-rose-800/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <LogOut className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <h3
              id="signout-confirm-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              បញ្ជាក់ការចាកចេញពីគណនី
            </h3>
            <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
              តើអ្នកពិតជាចង់ចាកចេញពីគណនី
              {user?.email ? (
                <>
                  {' '}
                  <span className="font-semibold font-mono-num text-slate-900 dark:text-slate-100">
                    {user.email}
                  </span>
                </>
              ) : null}{' '}
              មែនទេ?
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={isSigningOut}
            onClick={() => setIsSignOutConfirmOpen(false)}
            className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            បោះបង់
          </button>
          <button
            type="button"
            disabled={isSigningOut}
            onClick={() => void handleConfirmSignOut()}
            className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {isSigningOut ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <LogOut className="w-3.5 h-3.5" />
            )}
            <span>{isSigningOut ? 'កំពុងចាកចេញ...' : 'ចាកចេញ'}</span>
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (!isAuthReady) {
    return (
      <div
        className="min-h-screen w-full app-canvas flex flex-col items-center justify-center px-6 text-slate-800 dark:text-slate-100"
        aria-busy="true"
        aria-live="polite"
      >
        <div className="flex flex-col items-center gap-4">
          <img
            src="/assets/aistudio/Gemini_Generated_Image_32m1mh32m1mh32m1_fc5b9cee.jpg"
            alt="School Digital"
            className="w-16 h-16 rounded-full object-cover ring-2 ring-slate-200 dark:ring-slate-700 shadow-md"
          />
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-[#0c2352] dark:text-blue-400" />
            <span>កំពុងផ្ទុក...</span>
          </div>
        </div>
      </div>
    );
  }

  // Portal Gate 1: Unauthenticated User -> Full-Screen Login / Signup Portal
  if (!user) {
    return (
      <>
        <AuthPortalView
          initialScreen="signin"
          user={null}
          allowPublicSignup={securityConfig.allowPublicSignup}
          themeMode={themeMode}
          onToggleTheme={() =>
            handleChangeTheme(themeMode === 'dark' ? 'light' : 'dark')
          }
          isGoogleLoading={isLoggingIn}
          externalBanner={bannerMsg}
          onDismissExternalBanner={() => setBannerMsg(null)}
          onEmailSignIn={handleEmailSignIn}
          onEmailSignUp={handleEmailSignUp}
          onResetPassword={handleResetPassword}
          onCheckRegisteredEmail={handleCheckRegisteredEmail}
          onQrSignIn={handleQrSignIn}
          onGoogleSignIn={() => void handleSignIn(true)}
          onGoogleRedirect={handleSignInRedirect}
          onRefreshVerification={handleRefreshVerification}
          onResendVerification={handleResendVerification}
          onCheckApprovalStatus={handleCheckApprovalStatus}
          onSignOut={handleSignOut}
        />
        {topToastNode}
      </>
    );
  }

  // Portal Gate 2: Email Not Verified -> Step 2/3 Verification Screen
  if (!user.emailVerified) {
    return (
      <>
        <AuthPortalView
          initialScreen="verify-email"
          user={user}
          allowPublicSignup={securityConfig.allowPublicSignup}
          themeMode={themeMode}
          onToggleTheme={() =>
            handleChangeTheme(themeMode === 'dark' ? 'light' : 'dark')
          }
          isCheckingVerification={isCheckingVerification}
          isResendingVerification={isResendingVerification}
          externalBanner={bannerMsg}
          onDismissExternalBanner={() => setBannerMsg(null)}
          onEmailSignIn={handleEmailSignIn}
          onEmailSignUp={handleEmailSignUp}
          onResetPassword={handleResetPassword}
          onCheckRegisteredEmail={handleCheckRegisteredEmail}
          onQrSignIn={handleQrSignIn}
          onGoogleSignIn={() => void handleSignIn(true)}
          onGoogleRedirect={handleSignInRedirect}
          onRefreshVerification={handleRefreshVerification}
          onResendVerification={handleResendVerification}
          onCheckApprovalStatus={handleCheckApprovalStatus}
          onSignOut={handleSignOut}
        />
        {topToastNode}
        {signOutConfirmNode}
      </>
    );
  }

  const effectiveAccessStatus: AccountApprovalStatus | null = isSystemAdmin
    ? 'active'
    : directoryEntry?.status ?? cachedAccess?.status ?? null;

  // Portal Gate 3: Checking onboarding approval status on cold start
  if (!isSystemAdmin && !isAccessChecked && effectiveAccessStatus !== 'active') {
    return (
      <div
        className="min-h-screen w-full app-canvas flex flex-col items-center justify-center px-6 text-slate-800 dark:text-slate-100"
        aria-busy="true"
        aria-live="polite"
      >
        <div className="flex flex-col items-center gap-4">
          <img
            src="/assets/aistudio/Gemini_Generated_Image_32m1mh32m1mh32m1_fc5b9cee.jpg"
            alt="School Digital"
            className="w-16 h-16 rounded-full object-cover ring-2 ring-slate-200 dark:ring-slate-700 shadow-md"
          />
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-[#0c2352] dark:text-blue-400" />
            <span>កំពុងពិនិត្យសិទ្ធិគណនី...</span>
          </div>
        </div>
      </div>
    );
  }

  // Portal Gate 4: Pending Admin Approval or Disabled Account -> Step 3/3 Screen
  if (!isAdmin && effectiveAccessStatus !== 'active') {
    const pendingMeta = loadPendingSignupMeta(user.uid);
    return (
      <>
        <AuthPortalView
          initialScreen="pending-approval"
          user={user}
          pendingApprovalInfo={{
            displayName:
              directoryEntry?.displayName ||
              pendingMeta?.displayName ||
              userProfile?.displayName ||
              user.displayName ||
              'គ្រូបន្ទុកថ្នាក់',
            email: directoryEntry?.email || user.email || '',
            schoolCode:
              directoryEntry?.schoolCode ||
              cachedAccess?.schoolCode ||
              pendingMeta?.schoolCode ||
              '',
            schoolName:
              directoryEntry?.schoolName ||
              cachedAccess?.schoolName ||
              pendingMeta?.schoolName ||
              '',
            status: effectiveAccessStatus || 'pending',
          }}
          allowPublicSignup={securityConfig.allowPublicSignup}
          themeMode={themeMode}
          onToggleTheme={() =>
            handleChangeTheme(themeMode === 'dark' ? 'light' : 'dark')
          }
          isCheckingApproval={isCheckingApproval}
          externalBanner={bannerMsg}
          onDismissExternalBanner={() => setBannerMsg(null)}
          onEmailSignIn={handleEmailSignIn}
          onEmailSignUp={handleEmailSignUp}
          onResetPassword={handleResetPassword}
          onCheckRegisteredEmail={handleCheckRegisteredEmail}
          onQrSignIn={handleQrSignIn}
          onGoogleSignIn={() => void handleSignIn(true)}
          onGoogleRedirect={handleSignInRedirect}
          onRefreshVerification={handleRefreshVerification}
          onResendVerification={handleResendVerification}
          onCheckApprovalStatus={handleCheckApprovalStatus}
          onBindSchoolCode={handleBindPendingSchoolCode}
          onSignOut={handleSignOut}
        />
        {topToastNode}
        {signOutConfirmNode}
      </>
    );
  }

  // Principal Dashboard Workspace (School Leadership: Classes, Teachers, Students & Tasks)
  if (
    isAdmin &&
    (workspaceMode === 'principal' || (workspaceMode === 'admin' && !isSystemAdmin))
  ) {
    return (
      <UserProfileProvider
        value={{
          profile: userProfile,
          openProfileEditor: () => setIsProfileModalOpen(true),
          openSignatureOverview: handleOpenSignatureOverview,
          openSignaturePad: handleOpenSignaturePad,
          openSignatureAndStampModal: handleOpenSignatureAndStamp,
        }}
      >
        <PrincipalDashboard
          user={user}
          userProfile={userProfile}
          directoryEntry={directoryEntry}
          hasToken={hasToken}
          autoSaveState={autoSaveState}
          themeMode={themeMode}
          isSystemAdmin={isSystemAdmin}
          isAdmin={isAdmin}
          defaultAcademicYear={settings.academicYear}
          onToggleTheme={() =>
            handleChangeTheme(themeMode === 'dark' ? 'light' : 'dark')
          }
          onSwitchWorkspaceMode={handleChangeWorkspaceMode}
          onEditProfile={() => setIsProfileModalOpen(true)}
          onOpenSchoolInfo={() => setIsSchoolInfoModalOpen(true)}
          onOpenAccountSheets={() => setIsAccountSheetsModalOpen(true)}
          onSignOut={handleSignOut}
        />

        <AccountProfileModal
          open={isProfileModalOpen}
          user={user}
          initialProfile={userProfile}
          defaultSchoolName={settings.schoolName}
          defaultTeacherName={settings.teacherName}
          defaultClassName={settings.className}
          onClose={() => setIsProfileModalOpen(false)}
          onSave={handleSaveUserProfile}
        />

        <SchoolClassInfoModal
          open={isSchoolInfoModalOpen}
          settings={settings}
          onClose={() => setIsSchoolInfoModalOpen(false)}
          onSave={(next) => {
            setSettings(next);
            markDataEdited(true);
            setBannerMsg({
              type: 'success',
              text: 'បានរក្សាទុកព័ត៌មានសាលារៀន និងថ្នាក់រៀនរួចរាល់។',
            });
          }}
        />

        <AccountSheetsModal
          open={isAccountSheetsModalOpen}
          user={user}
          userProfile={userProfile}
          hasToken={hasToken}
          isLoggingIn={isLoggingIn}
          activeSheet={activeSheet}
          driveFiles={driveFiles}
          isLoadingFiles={isLoadingFiles}
          settings={settings}
          onClose={() => setIsAccountSheetsModalOpen(false)}
          onSignIn={() => void handleSignIn(false)}
          onSignInRedirect={handleSignInRedirect}
          onOpenAuthModal={() => void handleSignIn(false)}
          onEditProfile={() => setIsProfileModalOpen(true)}
          onResendVerification={handleResendVerification}
          onRefreshVerification={handleRefreshVerification}
          isCheckingVerification={isCheckingVerification}
          onSignOut={handleSignOut}
          onRefreshDriveFiles={() => refreshDriveFiles()}
          onRequestCreateSheet={(title) => openCreateSheetConfirm(title)}
          onLoadSheetById={handleLoadSheetById}
        />

        {topToastNode}
        {signOutConfirmNode}
        {signatureModalsNode}
        <PrincipalSignatureStampModal
          open={isSignatureStampOpen}
          signatureDataUrl={userProfile?.principalSignatureDataUrl}
          stampDataUrl={userProfile?.stampDataUrl}
          onClose={() => setIsSignatureStampOpen(false)}
          onOpenSignaturePad={() => {
            setIsPrincipalSignaturePadOpen(true);
          }}
          onRemoveSignature={async () => {
            await handleSavePrincipalSignature('');
          }}
          onSaveStamp={handleSaveStamp}
          onRemoveStamp={async () => {
            await handleSaveStamp('');
          }}
        />
        <TeacherSignaturePadModal
          open={isPrincipalSignaturePadOpen}
          onClose={() => setIsPrincipalSignaturePadOpen(false)}
          onSaveSignature={handleSavePrincipalSignature}
        />
        <OfflineIndicator />
      </UserProfileProvider>
    );
  }

  // Admin Dashboard Workspace (Switchable for System Admins: ouluon87@gmail.com, ouluonit@gmail.com)
  if (isSystemAdmin && workspaceMode === 'admin') {
    return (
      <UserProfileProvider
        value={{
          profile: userProfile,
          openProfileEditor: () => setIsProfileModalOpen(true),
          openSignatureOverview: handleOpenSignatureOverview,
          openSignaturePad: handleOpenSignaturePad,
        }}
      >
        <AdminDashboard
          user={user}
          userProfile={userProfile}
          hasToken={hasToken}
          autoSaveState={autoSaveState}
          themeMode={themeMode}
          onToggleTheme={() =>
            handleChangeTheme(themeMode === 'dark' ? 'light' : 'dark')
          }
          onSwitchToTeacherView={() => handleChangeWorkspaceMode('teacher')}
          onSwitchToPrincipalView={() => handleChangeWorkspaceMode('principal')}
          onEditProfile={() => setIsProfileModalOpen(true)}
          onOpenSchoolInfo={() => setIsSchoolInfoModalOpen(true)}
          onOpenAccountSheets={() => setIsAccountSheetsModalOpen(true)}
          onSignOut={handleSignOut}
          onSecurityConfigUpdated={setSecurityConfig}
        />

        <AccountProfileModal
          open={isProfileModalOpen}
          user={user}
          initialProfile={userProfile}
          defaultSchoolName={settings.schoolName}
          defaultTeacherName={settings.teacherName}
          defaultClassName={settings.className}
          onClose={() => setIsProfileModalOpen(false)}
          onSave={handleSaveUserProfile}
        />

        <SchoolClassInfoModal
          open={isSchoolInfoModalOpen}
          settings={settings}
          onClose={() => setIsSchoolInfoModalOpen(false)}
          onSave={(next) => {
            setSettings(next);
            markDataEdited(true);
            setBannerMsg({
              type: 'success',
              text: 'បានរក្សាទុកព័ត៌មានសាលារៀន និងថ្នាក់រៀនរួចរាល់។',
            });
          }}
        />

        <AccountSheetsModal
          open={isAccountSheetsModalOpen}
          user={user}
          userProfile={userProfile}
          hasToken={hasToken}
          isLoggingIn={isLoggingIn}
          activeSheet={activeSheet}
          driveFiles={driveFiles}
          isLoadingFiles={isLoadingFiles}
          settings={settings}
          onClose={() => setIsAccountSheetsModalOpen(false)}
          onSignIn={() => void handleSignIn(false)}
          onSignInRedirect={handleSignInRedirect}
          onOpenAuthModal={() => void handleSignIn(false)}
          onEditProfile={() => setIsProfileModalOpen(true)}
          onResendVerification={handleResendVerification}
          onRefreshVerification={handleRefreshVerification}
          isCheckingVerification={isCheckingVerification}
          onSignOut={handleSignOut}
          onRefreshDriveFiles={() => refreshDriveFiles()}
          onRequestCreateSheet={(title) => openCreateSheetConfirm(title)}
          onLoadSheetById={handleLoadSheetById}
        />

        {topToastNode}
        {signOutConfirmNode}
        {signatureModalsNode}
        <OfflineIndicator />
      </UserProfileProvider>
    );
  }

  return (
    <UserProfileProvider
      value={{
        profile: userProfile,
        openProfileEditor: () => setIsProfileModalOpen(true),
        openSignatureOverview: handleOpenSignatureOverview,
        openSignaturePad: handleOpenSignaturePad,
      }}
    >
    <ReportApprovalProvider
      schoolId={directoryEntry?.schoolId}
      teacherUid={user.uid}
      teacherName={userProfile?.displayName || settings.teacherName || user.displayName || ''}
      fallbackClassName={settings.className}
      enabled={Boolean(
        user.emailVerified &&
          directoryEntry?.schoolId &&
          directoryEntry?.status === 'active'
      )}
    >
    <div className="min-h-screen w-full max-w-full overflow-x-clip text-slate-900 dark:text-slate-100 pb-16 lg:pb-0 flex flex-col">
      {/* Top Bar (56px / 60px desktop height) */}
      <header className="sticky top-0 z-30 w-full h-14 lg:h-[60px] bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 shadow-[0_1px_12px_-4px_rgba(15,23,42,0.06)] dark:shadow-[0_1px_12px_-4px_rgba(0,0,0,0.45)]">
        <div className="w-full h-full px-3 sm:px-6 lg:px-0 flex items-center justify-between gap-2 sm:gap-4 lg:gap-0">
          {/* Brand Logo & Wordmark (matches left sidebar width on lg+) */}
          <div className="min-w-0 flex-1 sm:flex-none lg:w-60 xl:w-64 lg:h-full lg:px-5 lg:border-r lg:border-slate-200/80 lg:dark:border-slate-800 flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="min-w-0 flex items-center gap-2 sm:gap-2.5 text-sm sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap text-left hover:text-blue-700 dark:hover:text-blue-400 transition-colors cursor-pointer"
            >
              <img
                src="/assets/aistudio/Gemini_Generated_Image_32m1mh32m1mh32m1_fc5b9cee.jpg"
                alt=""
                aria-hidden="true"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover ring-1 ring-slate-200/90 dark:ring-slate-700 shadow-xs shrink-0"
              />
              <span className="truncate">School Digital</span>
            </button>
          </div>

          {/* Right Workspace Header Bar */}
          <div className="flex items-center justify-end lg:justify-between gap-2 lg:flex-1 lg:min-w-0 lg:px-6 shrink-0">
            {/* Desktop Active Page Title */}
            <h1 className="hidden lg:block text-lg xl:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.6] py-0.5 truncate">
              {activeTabHeader.title}
            </h1>

            {/* Header Controls */}
            <div className="flex items-center gap-2 shrink-0">
              {/* Desktop Class Selector & Academic Year */}
              <button
                type="button"
                onClick={() => setIsSchoolInfoModalOpen(true)}
                title="កែសម្រួលព័ត៌មានសាលារៀន និងថ្នាក់រៀន"
                className="hidden lg:inline-flex h-9 px-3 rounded-xl border border-blue-200/90 dark:border-blue-800/70 bg-blue-50/75 dark:bg-blue-950/40 hover:bg-blue-100/80 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 text-xs font-bold items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer shrink-0"
              >
                <Home className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {settings.className?.trim()
                    ? settings.className.trim().startsWith('ថ្នាក់')
                      ? toKhmerDigits(settings.className.trim())
                      : `ថ្នាក់ទី ${toKhmerDigits(settings.className.trim())}`
                    : 'កំណត់ថ្នាក់'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 opacity-75 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => setIsSchoolInfoModalOpen(true)}
                title="ឆ្នាំសិក្សា"
                className="hidden lg:inline-flex h-9 px-3 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-slate-100/85 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold font-mono-num items-center whitespace-nowrap transition-colors cursor-pointer shrink-0"
              >
                {settings.academicYear}
              </button>

              {activeTab === 'scores' && scoresViewMode !== 'detail' && (
                <div className="hidden lg:inline-flex shrink-0">
                  <ExcelActionsMenu
                    onDownloadExcel={() => void handleDownloadExcel(scoreScope)}
                    onImportExcel={(file) => void handleImportExcelByScope(scoreScope, file)}
                    isDownloading={isPreparingShare}
                    isImporting={isImportingExcel}
                    buttonClassName="h-9 w-9 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-xs inline-flex items-center justify-center disabled:opacity-60 cursor-pointer shrink-0 transition-colors"
                  />
                </div>
              )}

              {hasToken && (
                <button
                  type="button"
                  onClick={openUpdateSheetConfirm}
                  className="btn-primary min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <CloudUpload className="w-4 h-4" />
                  <span>
                    {activeSheet ? 'រក្សាទុក Sheet' : 'បង្កើត Sheet'}
                    {hasUnsavedChanges ? ' *' : ''}
                  </span>
                </button>
              )}
              <PWAInstallButton />
              <NotificationBell
                user={user}
                userProfile={userProfile}
                isAdmin={isAdmin}
              />
              <button
                type="button"
                onClick={() =>
                  handleChangeTheme(themeMode === 'dark' ? 'light' : 'dark')
                }
                aria-label={
                  themeMode === 'dark'
                    ? 'ប្តូរទៅរចនាបថភ្លឺ'
                    : 'ប្តូរទៅរចនាបថងងឹត'
                }
                title={
                  themeMode === 'dark'
                    ? 'ប្តូរទៅរចនាបថភ្លឺ'
                    : 'ប្តូរទៅរចនាបថងងឹត'
                }
                aria-pressed={themeMode === 'dark'}
                className="w-10 h-10 rounded-full border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-700 dark:text-amber-300 active:scale-95 transition-all shadow-xs flex items-center justify-center shrink-0 cursor-pointer"
              >
                {themeMode === 'dark' ? (
                  <Sun className="w-4.5 h-4.5" />
                ) : (
                  <Moon className="w-4.5 h-4.5" />
                )}
              </button>
              {isAdmin && (
                <WorkspaceRoleDropdown
                  workspaceMode={workspaceMode}
                  canOpenAdminPanel={isSystemAdmin}
                  onSelectMode={handleChangeWorkspaceMode}
                />
              )}
              <UserProfileMenu
                user={user}
                hasToken={hasToken}
                autoSaveState={autoSaveState}
                onEditProfile={() => setIsProfileModalOpen(true)}
                onOpenSchoolInfo={() => setIsSchoolInfoModalOpen(true)}
                onOpenAccountInfo={() => setIsAccountSheetsModalOpen(true)}
                onSignOut={handleSignOut}
                onRefreshVerification={handleRefreshVerification}
                onResendVerification={handleResendVerification}
                workspaceMode={workspaceMode}
              />
            </div>
          </div>
        </div>
      </header>

      {/* Workspace Shell: Left Sidebar (Desktop & Landscape Tablet lg+) + Main Content */}
      <div className="flex-1 w-full min-w-0 flex">
        {/* Left Vertical Sidebar Navigation (Desktop & Landscape Tablet lg+) */}
        <aside
          aria-label="ម៉ឺនុយចំហៀង"
          className="hidden lg:flex flex-col w-60 xl:w-64 shrink-0 sticky top-[60px] h-[calc(100vh-3.75rem)] bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-r border-slate-200/80 dark:border-slate-800 px-3.5 py-5 justify-between overflow-y-auto"
        >
          <div className="space-y-1.5">
            <nav aria-label="ម៉ឺនុយចម្បង" className="space-y-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                aria-current={activeTab === 'dashboard' ? 'page' : undefined}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center gap-3 text-sm transition-all duration-150 whitespace-nowrap cursor-pointer text-left ${
                  activeTab === 'dashboard'
                    ? 'bg-indigo-50/95 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold shadow-[inset_0_0_0_1px_rgba(99,102,241,0.22)] dark:shadow-[inset_0_0_0_1px_rgba(129,140,248,0.32)]'
                    : 'text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-100/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    activeTab === 'dashboard'
                      ? 'bg-indigo-100/90 dark:bg-indigo-900/70 text-indigo-600 dark:text-indigo-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-indigo-500 dark:text-indigo-400'
                  }`}
                >
                  <LayoutDashboard className="w-4.5 h-4.5" />
                </span>
                <span className="leading-[1.65] py-0.5 truncate">ផ្ទាំងគ្រប់គ្រង</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('attendance')}
                aria-current={activeTab === 'attendance' ? 'page' : undefined}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center gap-3 text-sm transition-all duration-150 whitespace-nowrap cursor-pointer text-left ${
                  activeTab === 'attendance'
                    ? 'bg-blue-50/95 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold shadow-[inset_0_0_0_1px_rgba(59,130,246,0.22)] dark:shadow-[inset_0_0_0_1px_rgba(96,165,250,0.32)]'
                    : 'text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-100/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    activeTab === 'attendance'
                      ? 'bg-blue-100/90 dark:bg-blue-900/70 text-blue-600 dark:text-blue-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-blue-500 dark:text-blue-400'
                  }`}
                >
                  <CalendarCheck className="w-4.5 h-4.5" />
                </span>
                <span className="leading-[1.65] py-0.5 truncate">វត្តមាន</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setScoresViewMode('overview');
                  setActiveTab('scores');
                }}
                aria-current={activeTab === 'scores' ? 'page' : undefined}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center gap-3 text-sm transition-all duration-150 whitespace-nowrap cursor-pointer text-left ${
                  activeTab === 'scores'
                    ? 'bg-emerald-50/95 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold shadow-[inset_0_0_0_1px_rgba(16,185,129,0.22)] dark:shadow-[inset_0_0_0_1px_rgba(52,211,153,0.32)]'
                    : 'text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-100/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    activeTab === 'scores'
                      ? 'bg-emerald-100/90 dark:bg-emerald-900/70 text-emerald-600 dark:text-emerald-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-emerald-500 dark:text-emerald-400'
                  }`}
                >
                  <ClipboardList className="w-4.5 h-4.5" />
                </span>
                <span className="leading-[1.65] py-0.5 truncate">ស្រង់ពិន្ទុ</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('roster')}
                aria-current={activeTab === 'roster' ? 'page' : undefined}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center gap-3 text-sm transition-all duration-150 whitespace-nowrap cursor-pointer text-left ${
                  activeTab === 'roster'
                    ? 'bg-violet-50/95 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 font-semibold shadow-[inset_0_0_0_1px_rgba(139,92,246,0.22)] dark:shadow-[inset_0_0_0_1px_rgba(167,139,250,0.32)]'
                    : 'text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-100/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    activeTab === 'roster'
                      ? 'bg-violet-100/90 dark:bg-violet-900/70 text-violet-600 dark:text-violet-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-violet-500 dark:text-violet-400'
                  }`}
                >
                  <Users className="w-4.5 h-4.5" />
                </span>
                <span className="leading-[1.65] py-0.5 truncate">ព័ត៌មានសិស្ស</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreViewMode('overview');
                  setActiveTab('more');
                }}
                aria-current={activeTab === 'more' ? 'page' : undefined}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center gap-3 text-sm transition-all duration-150 whitespace-nowrap cursor-pointer text-left ${
                  activeTab === 'more'
                    ? 'bg-purple-50/95 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-semibold shadow-[inset_0_0_0_1px_rgba(147,51,234,0.22)] dark:shadow-[inset_0_0_0_1px_rgba(192,132,252,0.32)]'
                    : 'text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-100/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    activeTab === 'more'
                      ? 'bg-purple-100/90 dark:bg-purple-900/70 text-purple-600 dark:text-purple-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-purple-500 dark:text-purple-400'
                  }`}
                >
                  <LayoutGrid className="w-4.5 h-4.5" />
                </span>
                <span className="leading-[1.65] py-0.5 truncate">ផ្សេងៗ</span>
              </button>
            </nav>
          </div>

          <div className="pt-4 mt-4 border-t border-slate-200/70 dark:border-slate-800/80 px-3 space-y-1 text-xs text-slate-500 dark:text-slate-400">
            {settings.schoolName?.trim() && (
              <div className="font-medium text-slate-700 dark:text-slate-300 truncate">
                {settings.schoolName.trim()}
              </div>
            )}
            <div className="flex items-center gap-1.5 truncate">
              {settings.className?.trim() && (
                <>
                  <span className="truncate">{settings.className.trim()}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="font-mono-num shrink-0">{settings.academicYear}</span>
            </div>
          </div>
        </aside>

        {/* Right Workspace Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Main Content Container */}
          <main className="w-full min-w-0 max-w-[1400px] mx-auto px-3.5 sm:px-6 lg:px-6 pt-4 lg:pt-5 pb-4 lg:pb-8 space-y-4">
        {/* Dynamic Page Heading (Mobile & Tablet only — Desktop shows title in Top Bar; ScoresTab & MoreTab own their mobile headers) */}
        {activeTab !== 'scores' && activeTab !== 'more' && (
          <div className="lg:hidden flex items-center justify-between gap-2.5 sm:gap-3 px-1 min-w-0">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div
                className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 ${activeTabHeader.iconClass}`}
                aria-hidden="true"
              >
                <ActiveTabIcon className="w-5 h-5 sm:w-6 sm:h-6" />
              </div>
              <h1 className="text-lg sm:text-2xl md:text-[26px] font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.6] py-0.5 text-balance min-w-0">
                {activeTabHeader.title}
              </h1>
            </div>

            {activeTab === 'attendance' && (
              <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                <span className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                  ឆ្នាំសិក្សា{' '}
                  <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                    {settings.academicYear}
                  </span>
                </span>
                <ExcelActionsMenu
                  variant="primary"
                  onDownloadExcel={() => void handleDownloadExcel('attendance')}
                  onImportExcel={(file) => void handleImportExcelByScope('attendance', file)}
                  isDownloading={isPreparingShare}
                  isImporting={isImportingExcel}
                />
              </div>
            )}
          </div>
        )}

        {/* Account Auto-Reload Progress Indicator */}
        {isHydratingAccount && (
          <div
            role="status"
            className="rounded-2xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/90 dark:bg-blue-950/50 px-4 py-2.5 text-xs sm:text-sm font-medium text-blue-900 dark:text-blue-100 flex items-center gap-2.5"
          >
            <Loader2 className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
            <span>
              កំពុងផ្ទុកទិន្នន័យគណនី {user?.displayName || user?.email || 'Google'} ឡើងវិញដោយស្វ័យប្រវត្តិ...
            </span>
          </div>
        )}

        {/* Email Verification Notice Banner */}
        {user && !isEmailVerified && (
          <div
            role="status"
            className="rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/40 px-4 py-3 text-xs sm:text-sm text-amber-950 dark:text-amber-100 space-y-2.5"
          >
            <div className="flex items-start gap-2.5">
              <Mail className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <div className="font-bold">
                  សូមបញ្ជាក់អ៊ីមែល ({user.email}) ដើម្បីបើកការរក្សាទុកលើ Cloud
                </div>
                <p className="text-xs text-amber-900 dark:text-amber-200/90 leading-relaxed">
                  បច្ចុប្បន្នទិន្នន័យកំពុងរក្សាទុកក្នុងឧបករណ៍ជាបណ្តោះអាសន្ន។ សូមបើក Inbox ឬ Spam ក្នុងអ៊ីមែលរបស់អ្នក ហើយចុចតំណបញ្ជាក់ រួចចុចប៊ូតុងខាងក្រោម។
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-6">
              <button
                type="button"
                onClick={handleRefreshVerification}
                disabled={isCheckingVerification}
                className="btn-primary min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5"
              >
                {isCheckingVerification ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {isCheckingVerification
                    ? 'កំពុងពិនិត្យ...'
                    : 'បានបញ្ជាក់រួចហើយ (ផ្ទុកឡើងវិញ)'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={isResendingVerification}
                className="btn-secondary min-h-[38px] px-3 rounded-xl text-xs font-semibold"
              >
                {isResendingVerification
                  ? 'កំពុងផ្ញើ...'
                  : 'ផ្ញើតំណបញ្ជាក់ម្តងទៀត'}
              </button>
            </div>
          </div>
        )}

        {/* Feedback Banner */}
        {bannerMsg && (
          <div
            role="status"
            className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm font-medium space-y-2.5 ${
              bannerMsg.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-100'
                : bannerMsg.type === 'warning'
                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100'
                : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-100'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2 min-w-0">
                {bannerMsg.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      bannerMsg.type === 'warning'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  />
                )}
                <span className="leading-relaxed">{bannerMsg.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setBannerMsg(null)}
                className="text-xs underline shrink-0"
              >
                បិទ
              </button>
            </div>

            {bannerMsg.isAuthHelp && (
              <div className="flex flex-wrap items-center gap-2 pl-6">
                <button
                  type="button"
                  onClick={() => void handleSignIn(false)}
                  disabled={isLoggingIn}
                  className="btn-secondary min-h-[36px] px-3 rounded-xl text-xs font-semibold"
                >
                  {isLoggingIn ? 'កំពុងភ្ជាប់...' : 'សាកល្បង Google ម្តងទៀត'}
                </button>
                {canUseRedirectFlow() ? (
                  <button
                    type="button"
                    onClick={handleSignInRedirect}
                    disabled={isLoggingIn}
                    className="btn-secondary min-h-[36px] px-3 rounded-xl text-xs font-semibold"
                  >
                    ចូលតាមទំព័រផ្ទាល់ (Redirect)
                  </button>
                ) : isInIframe() ? (
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary min-h-[36px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>បើកក្នុង Tab ថ្មីដើម្បី Sign in</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ) : null}
                {isInAppBrowser() && (
                  <span className="text-[11px] text-amber-800 dark:text-amber-200">
                    គន្លឹះ៖ ចុច ⋮ រួចជ្រើស «Open in Chrome / Safari»
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Active Tab View */}
        {activeTab === 'dashboard' && (
          <DashboardTab
            key={user?.uid || 'guest'}
            user={user}
            userProfile={userProfile}
            settings={settings}
            students={students}
            attendanceByMonth={attendanceByMonth}
            monthlyScoresByMonth={monthlyScoresByMonth}
            onNavigateTab={(tab) => {
              if (tab === 'monthly') {
                setScoreScope('monthly');
                setScoresViewMode('detail');
                setActiveTab('scores');
              } else if (tab === 'semester1') {
                if (settings.semester !== 1) {
                  setSettings((prev) => ({ ...prev, semester: 1 }));
                  markDataEdited(false);
                }
                setScoreScope('semester');
                setScoresViewMode('detail');
                setActiveTab('scores');
              } else if (tab === 'semester2') {
                if (settings.semester !== 2) {
                  setSettings((prev) => ({ ...prev, semester: 2 }));
                  markDataEdited(false);
                }
                setScoreScope('semester');
                setScoresViewMode('detail');
                setActiveTab('scores');
              } else {
                setActiveTab(tab);
              }
            }}
            onEditProfile={() => setIsProfileModalOpen(true)}
            onSignIn={() => void handleSignIn(false)}
          />
        )}

        {activeTab === 'attendance' && (
          <AttendanceTab
            key={user?.uid || 'guest'}
            user={user}
            isLoggingIn={isLoggingIn}
            settings={settings}
            students={students}
            studentPhotos={studentPhotos}
            attendance={currentAttendance}
            attendanceReasons={currentAttendanceReasons}
            remarks={remarks}
            onSignIn={() => void handleSignIn(false)}
            onChangeMark={handleChangeAttendanceMark}
            onChangeLeaveReason={handleChangeLeaveReason}
            onClearDayAllPresent={handleClearDayAllPresent}
            onChangeMonthYear={(month, year, isAutoRollover = false) => {
              if (!isAutoRollover) {
                setManualAttendanceMonthOverride(user?.uid, month, year);
              }
              setSettings((prev) => ({
                ...prev,
                attendanceMonth: month,
                attendanceYear: year,
              }));
              markDataEdited(false);
            }}
            onDownloadReport={() => void handleDownloadExcel('attendance')}
            onImportExcel={(file) => void handleImportExcelByScope('attendance', file)}
            isDownloadingReport={isPreparingShare}
            isImportingExcel={isImportingExcel}
            autoSaveState={autoSaveState}
          />
        )}

        {activeTab === 'scores' && (
          <ScoresTab
            key={user?.uid || 'guest'}
            scopeMode={scoreScope}
            onChangeScopeMode={setScoreScope}
            viewMode={scoresViewMode}
            onChangeViewMode={setScoresViewMode}
            entryMode={scoresPrefs.entryMode}
            onChangeEntryMode={(mode) =>
              setScoresPrefs((prev) => {
                const next = { ...prev, entryMode: mode };
                saveScoresSelectionPrefs(draftOwnerUid, next);
                return next;
              })
            }
            selectedMonthlyGroupKey={scoresPrefs.monthlyGroupKey}
            onChangeSelectedMonthlyGroupKey={(groupKey) =>
              setScoresPrefs((prev) => {
                const next = { ...prev, monthlyGroupKey: groupKey };
                saveScoresSelectionPrefs(draftOwnerUid, next);
                return next;
              })
            }
            selectedMonthlySubjectKey={scoresPrefs.monthlySubjectKey}
            onChangeSelectedMonthlySubjectKey={(subjectKey) =>
              setScoresPrefs((prev) => {
                const next = { ...prev, monthlySubjectKey: subjectKey };
                saveScoresSelectionPrefs(draftOwnerUid, next);
                return next;
              })
            }
            selectedSemesterSubKey={scoresPrefs.semesterSubKey}
            onChangeSelectedSemesterSubKey={(subKey) =>
              setScoresPrefs((prev) => {
                const next = { ...prev, semesterSubKey: subKey };
                saveScoresSelectionPrefs(draftOwnerUid, next);
                return next;
              })
            }
            settings={settings}
            students={students}
            studentPhotos={studentPhotos}
            monthlyScores={currentMonthlyScores}
            monthlyScoresByMonth={monthlyScoresByMonth}
            competencyRubrics={currentCompetencyRubrics}
            semesterScores={currentSemesterScores}
            semesterCompetencyRubrics={currentSemesterCompetencyRubrics}
            domainGrades={currentDomainGrades}
            semester1Scores={semesterScoresByTerm['1'] || {}}
            semester2Scores={semesterScoresByTerm['2'] || {}}
            semester1CompetencyRubrics={competencyRubricsByTerm['1'] || {}}
            semester2CompetencyRubrics={competencyRubricsByTerm['2'] || {}}
            annualScores={semesterScoresByTerm['annual'] || {}}
            annualCompetencyRubrics={competencyRubricsByTerm['annual'] || {}}
            annualDomainGrades={domainGradesByTerm['annual'] || {}}
            remarks={remarks}
            autoSaveState={autoSaveState}
            onDownloadReport={() => void handleDownloadExcel(scoreScope)}
            onImportExcel={(file) => void handleImportExcelByScope(scoreScope, file)}
            isDownloadingReport={isPreparingShare}
            isImportingExcel={isImportingExcel}
            onChangeMonthlyScore={handleChangeMonthlyScore}
            onToggleAllMonthlyKnowledge={handleToggleAllKnowledge}
            onSaveMonthlyCompetencyRubric={handleSaveCompetencyRubric}
            onChangeMonthYear={(month, year) => {
              setSettings((prev) => {
                const curMon = getMonthlyScoresMonthYear(prev);
                if (month !== curMon.month && year === curMon.year) {
                  const mappedYear = getCalendarYearForAcademicMonth(
                    prev.academicYear,
                    month,
                    year
                  );
                  return {
                    ...prev,
                    monthlyMonth: month,
                    monthlyYear: mappedYear,
                    month,
                    year: mappedYear,
                  };
                }
                return {
                  ...prev,
                  monthlyMonth: month,
                  monthlyYear: year,
                  month,
                  year,
                };
              });
              markDataEdited(false);
            }}
            onChangeCustomSubjectLabels={(nextLabels) => {
              const sanitized = sanitizeCustomSubjectLabels(nextLabels);
              setSettings((prev) => {
                const { month: m, year: y } = getMonthlyScoresMonthYear(prev);
                const scopeKey = getMonthlySubjectLabelsScopeKey(prev.academicYear, m, y);
                const nextByMonth = { ...(prev.customSubjectLabelsByMonth || {}) };
                if (Object.keys(sanitized).length > 0) {
                  nextByMonth[scopeKey] = sanitized;
                } else {
                  delete nextByMonth[scopeKey];
                }
                const next = { ...prev };
                delete next.customSubjectLabels;
                if (Object.keys(nextByMonth).length > 0) {
                  next.customSubjectLabelsByMonth = nextByMonth;
                } else {
                  delete next.customSubjectLabelsByMonth;
                }
                return next;
              });
              markDataEdited(true);
            }}
            onChangeHiddenMonthlySubjects={(nextHiddenKeys) => {
              const sanitized = sanitizeHiddenMonthlySubjectKeys(nextHiddenKeys);
              setSettings((prev) => {
                const next = { ...prev };
                if (sanitized.length > 0) {
                  next.hiddenMonthlySubjectKeys = sanitized;
                } else {
                  delete next.hiddenMonthlySubjectKeys;
                }
                return next;
              });
              markDataEdited(true);
            }}
            onClearMonthlySubjectColumn={handleClearMonthlySubjectColumn}
            onChangeSemester={(semester) => {
              setSettings((prev) => ({ ...prev, semester }));
              markDataEdited(false);
            }}
            onToggleSemesterMonth={(semester, month) => {
              setSettings((prev) => {
                const key = semester === 1 ? 'semester1Months' : 'semester2Months';
                const current = prev[key];
                const exists = current.includes(month);
                const updated = exists
                  ? current.filter((m) => m !== month)
                  : [...current, month];
                return { ...prev, [key]: updated };
              });
              markDataEdited(true);
            }}
            onChangeSemesterScore={handleChangeSemesterScore}
            onToggleAllSemesterKnowledge={handleToggleAllSemesterKnowledge}
            onSaveSemesterCompetencyRubric={handleSaveSemesterCompetencyRubric}
            onChangeDomainGrade={handleChangeDomainGrade}
            onChangeAnnualScore={handleChangeAnnualScore}
            onToggleAllAnnualKnowledge={handleToggleAllAnnualKnowledge}
            onSaveAnnualCompetencyRubric={handleSaveAnnualCompetencyRubric}
            onChangeAnnualDomainGrade={handleChangeAnnualDomainGrade}
            onChangeRemark={handleChangeRemark}
            onChangeCustomSemesterSubjectLabels={(nextLabels) => {
              const sanitized = sanitizeCustomSemesterSubjectLabels(nextLabels);
              setSettings((prev) => {
                const scopeKey = getSemesterSubjectLabelsScopeKey(
                  prev.academicYear,
                  prev.semester
                );
                const nextByTerm = { ...(prev.customSemesterSubjectLabelsByTerm || {}) };
                if (Object.keys(sanitized).length > 0) {
                  nextByTerm[scopeKey] = sanitized;
                } else {
                  delete nextByTerm[scopeKey];
                }
                const next = { ...prev };
                delete next.customSemesterSubjectLabels;
                if (Object.keys(nextByTerm).length > 0) {
                  next.customSemesterSubjectLabelsByTerm = nextByTerm;
                } else {
                  delete next.customSemesterSubjectLabelsByTerm;
                }
                return next;
              });
              markDataEdited(true);
            }}
            onChangeHiddenSemesterSubjects={(nextHiddenKeys) => {
              const sanitized = sanitizeHiddenSemesterSubjectKeys(nextHiddenKeys);
              setSettings((prev) => {
                const next = { ...prev };
                if (sanitized.length > 0) {
                  next.hiddenSemesterSubjectKeys = sanitized;
                } else {
                  delete next.hiddenSemesterSubjectKeys;
                }
                return next;
              });
              markDataEdited(true);
            }}
            onClearSemesterSubjectColumn={handleClearSemesterSubjectColumn}
            onChangeHiddenAnnualCompetencies={(nextHiddenKeys) => {
              const sanitized = sanitizeHiddenAnnualCompetencyKeys(nextHiddenKeys);
              setSettings((prev) => {
                const next = { ...prev };
                if (sanitized.length > 0) {
                  next.hiddenAnnualCompetencyKeys = sanitized;
                } else {
                  delete next.hiddenAnnualCompetencyKeys;
                }
                return next;
              });
              markDataEdited(true);
            }}
            onClearAnnualSubjectColumn={handleClearAnnualSubjectColumn}
          />
        )}

        {activeTab === 'roster' && (
          <RosterAndSheetTab
            key={user?.uid || 'guest'}
            user={user}
            settings={settings}
            students={students}
            studentPhotos={studentPhotos}
            attendance={currentAttendance}
            monthlyScores={currentMonthlyScores}
            monthlyScoresByMonth={monthlyScoresByMonth}
            semesterScores={currentSemesterScores}
            domainGrades={currentDomainGrades}
            remarks={remarks}
            onSignIn={() => void handleSignIn(false)}
            onOpenAuthModal={() => void handleSignIn(false)}
            onAddStudent={handleAddStudent}
            onUpdateStudent={handleUpdateStudent}
            onUpdateStudentPhoto={persistStudentPhoto}
            onDeleteStudent={handleDeleteStudent}
            onImportExcelStudents={handleImportExcelStudents}
            onNotify={(type, text) => setBannerMsg({ type, text })}
          />
        )}
        {activeTab === 'more' && (
          <MoreTab
            key={user?.uid || 'guest'}
            viewMode={moreViewMode}
            onChangeViewMode={setMoreViewMode}
            settings={settings}
            students={students}
            studentPhotos={studentPhotos}
            monthlyScoresByMonth={monthlyScoresByMonth}
            semester1Scores={semesterScoresByTerm['1'] || {}}
            semester2Scores={semesterScoresByTerm['2'] || {}}
            annualScores={semesterScoresByTerm['annual'] || {}}
            domainGradesByTerm={domainGradesByTerm}
            attendanceByMonth={attendanceByMonth}
            remarks={remarks}
            teacherDisplayName={userProfile?.displayName || settings.teacherName}
            userId={user?.uid || null}
          />
        )}
          </main>

          <AppFooter />
        </div>
      </div>

      {/* Mobile & Portrait Bottom Navigation Bar (64px height, Thumb Zone) */}
      <nav
        aria-label="ម៉ឺនុយចម្បង"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 shadow-[0_-4px_20px_-6px_rgba(15,23,42,0.08)] dark:shadow-[0_-4px_20px_-6px_rgba(0,0,0,0.45)] grid grid-cols-5 items-center px-1"
      >
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className={`h-[54px] mx-0.5 px-0.5 pt-1 pb-0.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 min-w-0 ${
            activeTab === 'dashboard'
              ? 'text-indigo-700 dark:text-indigo-300 bg-indigo-50/90 dark:bg-indigo-950/60 shadow-[inset_0_0_0_1px_rgba(99,102,241,0.2)] dark:shadow-[inset_0_0_0_1px_rgba(129,140,248,0.3)]'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <LayoutDashboard
            className={`w-5 h-5 shrink-0 ${
              activeTab === 'dashboard'
                ? 'text-indigo-600 dark:text-indigo-300'
                : 'text-indigo-500 dark:text-indigo-400'
            }`}
          />
          <span className="text-[9.5px] min-[400px]:text-[11px] font-semibold leading-[1.65] py-0.5 whitespace-nowrap max-w-full">
            ផ្ទាំងគ្រប់គ្រង
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('attendance')}
          className={`h-[54px] mx-0.5 px-0.5 pt-1 pb-0.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 min-w-0 ${
            activeTab === 'attendance'
              ? 'text-blue-700 dark:text-blue-300 bg-blue-50/90 dark:bg-blue-950/60 shadow-[inset_0_0_0_1px_rgba(59,130,246,0.18)] dark:shadow-[inset_0_0_0_1px_rgba(96,165,250,0.3)]'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <CalendarCheck
            className={`w-5 h-5 shrink-0 ${
              activeTab === 'attendance'
                ? 'text-blue-600 dark:text-blue-300'
                : 'text-blue-500 dark:text-blue-400'
            }`}
          />
          <span className="text-[9.5px] min-[400px]:text-[11px] font-semibold leading-[1.65] py-0.5 whitespace-nowrap max-w-full">
            វត្តមាន
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setScoresViewMode('overview');
            setActiveTab('scores');
          }}
          className={`h-[54px] mx-0.5 px-0.5 pt-1 pb-0.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 min-w-0 ${
            activeTab === 'scores'
              ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50/90 dark:bg-emerald-950/60 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.2)] dark:shadow-[inset_0_0_0_1px_rgba(52,211,153,0.3)]'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <ClipboardList
            className={`w-5 h-5 shrink-0 ${
              activeTab === 'scores'
                ? 'text-emerald-600 dark:text-emerald-300'
                : 'text-emerald-500 dark:text-emerald-400'
            }`}
          />
          <span className="text-[9.5px] min-[400px]:text-[11px] font-semibold leading-[1.65] py-0.5 whitespace-nowrap max-w-full">
            ស្រង់ពិន្ទុ
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('roster')}
          className={`h-[54px] mx-0.5 px-0.5 pt-1 pb-0.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 min-w-0 ${
            activeTab === 'roster'
              ? 'text-violet-700 dark:text-violet-300 bg-violet-50/90 dark:bg-violet-950/60 shadow-[inset_0_0_0_1px_rgba(139,92,246,0.2)] dark:shadow-[inset_0_0_0_1px_rgba(167,139,250,0.3)]'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Users
            className={`w-5 h-5 shrink-0 ${
              activeTab === 'roster'
                ? 'text-violet-600 dark:text-violet-300'
                : 'text-violet-500 dark:text-violet-400'
            }`}
          />
          <span className="text-[9.5px] min-[400px]:text-[11px] font-semibold leading-[1.65] py-0.5 whitespace-nowrap max-w-full">
            ព័ត៌មានសិស្ស
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMoreViewMode('overview');
            setActiveTab('more');
          }}
          className={`h-[54px] mx-0.5 px-0.5 pt-1 pb-0.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 min-w-0 ${
            activeTab === 'more'
              ? 'text-purple-700 dark:text-purple-300 bg-purple-50/90 dark:bg-purple-950/60 shadow-[inset_0_0_0_1px_rgba(147,51,234,0.2)] dark:shadow-[inset_0_0_0_1px_rgba(192,132,252,0.3)]'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <LayoutGrid
            className={`w-5 h-5 shrink-0 ${
              activeTab === 'more'
                ? 'text-purple-600 dark:text-purple-300'
                : 'text-purple-500 dark:text-purple-400'
            }`}
          />
          <span className="text-[9.5px] min-[400px]:text-[11px] font-semibold leading-[1.65] py-0.5 whitespace-nowrap max-w-full">
            ផ្សេងៗ
          </span>
        </button>
      </nav>

      {/* Explicit Confirmation Modal before Google Sheets Writes */}
      <ConfirmSyncModal
        open={Boolean(pendingSync)}
        summary={pendingSync}
        isSubmitting={isSyncing}
        onCancel={() => setPendingSync(null)}
        onConfirm={handleConfirmSync}
      />

      {/* Account Personal Info & Profile Photo Modal */}
      <AccountProfileModal
        open={isProfileModalOpen}
        user={user}
        initialProfile={userProfile}
        defaultSchoolName={settings.schoolName}
        defaultTeacherName={settings.teacherName}
        defaultClassName={settings.className}
        onClose={() => setIsProfileModalOpen(false)}
        onSave={handleSaveUserProfile}
      />

      {/* School & Class Info Modal */}
      <SchoolClassInfoModal
        open={isSchoolInfoModalOpen}
        settings={settings}
        onClose={() => setIsSchoolInfoModalOpen(false)}
        onSave={(next) => {
          setSettings(next);
          markDataEdited(true);
          setBannerMsg({
            type: 'success',
            text: 'បានរក្សាទុកព័ត៌មានសាលារៀន និងថ្នាក់រៀនរួចរាល់។',
          });
        }}
      />

      {/* Account & Google Sheets Modal */}
      <AccountSheetsModal
        open={isAccountSheetsModalOpen}
        user={user}
        userProfile={userProfile}
        hasToken={hasToken}
        isLoggingIn={isLoggingIn}
        activeSheet={activeSheet}
        driveFiles={driveFiles}
        isLoadingFiles={isLoadingFiles}
        settings={settings}
        onClose={() => setIsAccountSheetsModalOpen(false)}
        onSignIn={() => void handleSignIn(false)}
        onSignInRedirect={handleSignInRedirect}
        onOpenAuthModal={() => void handleSignIn(false)}
        onEditProfile={() => setIsProfileModalOpen(true)}
        onResendVerification={handleResendVerification}
        onRefreshVerification={handleRefreshVerification}
        isCheckingVerification={isCheckingVerification}
        onSignOut={handleSignOut}
        onRefreshDriveFiles={() => refreshDriveFiles()}
        onRequestCreateSheet={(title) => openCreateSheetConfirm(title)}
        onLoadSheetById={handleLoadSheetById}
      />

      {/* Top-Sliding Auth Notification (3 seconds) */}
      {topToastNode}

      {/* Sign-Out Confirmation Modal */}
      {signOutConfirmNode}

      {/* Teacher Signature Modals */}
      {signatureModalsNode}

      {/* Non-blocking Recording / Auto-Save Toast Notification */}
      <RecordToast
        toast={recordToast}
        onDismiss={dismissRecordToast}
        onPauseAutoDismiss={handlePauseToastDismiss}
        onResumeAutoDismiss={handleResumeToastDismiss}
      />

      {/* Offline Status Indicator */}
      <OfflineIndicator />
    </div>
    </ReportApprovalProvider>
    </UserProfileProvider>
  );
}
