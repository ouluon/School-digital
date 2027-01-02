import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Activity,
  AlertCircle,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Copy,
  FileSpreadsheet,
  Home,
  LayoutGrid,
  Loader2,
  Mail,
  Moon,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  School,
  Search,
  Send,
  Shield,
  ShieldCheck,
  Sun,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  AuditLogEntry,
  DEFAULT_SECURITY_CONFIG,
  SchoolRecord,
  SystemSecurityConfig,
  TeacherDirectoryEntry,
  TeacherInvite,
  appendAuditLog,
  createSchool,
  createTeacherInvite,
  deleteRegisteredAccountCheckByAdmin,
  deleteSchool,
  deleteTeacherDirectoryByAdmin,
  deleteTeacherInvite,
  getSystemSecurityConfig,
  listAllInvites,
  listAuditLogs,
  listSchools,
  listTeacherDirectory,
  resendTeacherInvite,
  revokePendingInvitesForEmail,
  sanitizeSchoolCode,
  saveSystemSecurityConfig,
  syncRegisteredAccountChecksForEmails,
  updateSchoolClasses,
  updateTeacherDirectoryByAdmin,
} from '../services/adminPortal';
import {
  AppRole,
  AccountApprovalStatus,
  SYSTEM_ADMIN_EMAILS,
  isSystemAdminEmail,
} from '../constants/admin';
import { UserProfileData } from '../services/userProfile';
import { ThemeMode } from '../utils/theme';
import { NotificationBell } from './NotificationBell';
import { UserProfileMenu } from './UserProfileMenu';
import { WorkspaceRoleDropdown } from './WorkspaceRoleDropdown';
import { AppFooter } from './AppFooter';

type AdminTab = 'overview' | 'teachers' | 'schools' | 'security';
type TeacherFilter = 'all' | 'active' | 'pending' | 'disabled';

interface AdminDashboardProps {
  user: User;
  userProfile: UserProfileData | null;
  hasToken: boolean;
  autoSaveState: 'idle' | 'saving' | 'saved_local' | 'saved_cloud' | 'synced_sheet';
  themeMode: ThemeMode;
  onToggleTheme: () => void;
  onSwitchToTeacherView: () => void;
  onSwitchToPrincipalView?: () => void;
  onEditProfile: () => void;
  onOpenSchoolInfo: () => void;
  onOpenAccountSheets: () => void;
  onSignOut: () => void;
  onSecurityConfigUpdated?: (config: SystemSecurityConfig) => void;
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

function formatKhmerRelativeTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'ថ្មីៗនេះ';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} នាទី`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} ម៉ោង`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} ថ្ងៃមុន`;
  return new Date(ms).toLocaleDateString('km-KH');
}

function formatClockTime(ms?: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface AdminDashboardCacheEntry {
  teachers: TeacherDirectoryEntry[];
  invites: TeacherInvite[];
  schools: SchoolRecord[];
  auditLogs: AuditLogEntry[];
  securityConfig: SystemSecurityConfig;
  updatedAtMs: number;
}

const adminDashboardCacheByUid = new Map<string, AdminDashboardCacheEntry>();

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  userProfile,
  hasToken,
  autoSaveState,
  themeMode,
  onToggleTheme,
  onSwitchToTeacherView,
  onSwitchToPrincipalView,
  onEditProfile,
  onOpenSchoolInfo,
  onOpenAccountSheets,
  onSignOut,
  onSecurityConfigUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [teacherFilter, setTeacherFilter] = useState<TeacherFilter>('all');
  const [teacherSearch, setTeacherSearch] = useState('');

  const initialCache = adminDashboardCacheByUid.get(user.uid);
  const [isLoading, setIsLoading] = useState(() => !initialCache);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [teachers, setTeachers] = useState<TeacherDirectoryEntry[]>(
    () => initialCache?.teachers || []
  );
  const [invites, setInvites] = useState<TeacherInvite[]>(
    () => initialCache?.invites || []
  );
  const [schools, setSchools] = useState<SchoolRecord[]>(
    () => initialCache?.schools || []
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(
    () => initialCache?.auditLogs || []
  );
  const [securityConfig, setSecurityConfig] = useState<SystemSecurityConfig>(
    () => initialCache?.securityConfig || DEFAULT_SECURITY_CONFIG
  );

  const isMountedRef = useRef(true);
  const loadReqIdRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      loadReqIdRef.current += 1;
    };
  }, []);

  // Action menus & modals
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Invite Modal
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteFullName, setInviteFullName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteSchoolSelection, setInviteSchoolSelection] = useState('');
  const [inviteCustomSchoolName, setInviteCustomSchoolName] = useState('');
  const [inviteClassName, setInviteClassName] = useState('');
  const [inviteRole, setInviteRole] = useState<'teacher' | 'school_admin'>('teacher');
  const [isSubmittingInvite, setIsSubmittingInvite] = useState(false);
  const [createdInvitePreview, setCreatedInvitePreview] =
    useState<TeacherInvite | null>(null);

  // Edit Teacher Modal
  const [editingTeacher, setEditingTeacher] =
    useState<TeacherDirectoryEntry | null>(null);
  const [editTeacherSchoolName, setEditTeacherSchoolName] = useState('');
  const [editTeacherSchoolId, setEditTeacherSchoolId] = useState('');
  const [editTeacherClassName, setEditTeacherClassName] = useState('');
  const [editTeacherRole, setEditTeacherRole] = useState<AppRole>('teacher');
  const [isSavingTeacherEdit, setIsSavingTeacherEdit] = useState(false);

  // School Modal
  const [schoolModalOpen, setSchoolModalOpen] = useState(false);
  const [editingSchool, setEditingSchool] = useState<SchoolRecord | null>(null);
  const [schoolNameInput, setSchoolNameInput] = useState('');
  const [schoolCodeInput, setSchoolCodeInput] = useState('');
  const [schoolClassesInput, setSchoolClassesInput] = useState('');
  const [isSavingSchool, setIsSavingSchool] = useState(false);

  // Security detail modals
  const [adminsModalOpen, setAdminsModalOpen] = useState(false);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [savingSecurityKey, setSavingSecurityKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const onSecurityConfigUpdatedRef = useRef(onSecurityConfigUpdated);
  onSecurityConfigUpdatedRef.current = onSecurityConfigUpdated;

  const actorName =
    userProfile?.displayName ||
    user.displayName ||
    user.email?.split('@')[0] ||
    'Admin';

  const showToast = useCallback((text: string) => {
    setToastMsg(text);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [openMenuId]);

  const loadAllAdminData = useCallback(
    async (silent = false) => {
      const reqId = ++loadReqIdRef.current;
      const hasCache = adminDashboardCacheByUid.has(user.uid);
      if (silent) {
        setIsRefreshing(true);
      } else if (!hasCache) {
        setIsLoading(true);
      }
      setErrorMsg(null);
      try {
        const [dirList, inviteList, schoolList, logList, secCfg] = await Promise.all([
          listTeacherDirectory(),
          listAllInvites(),
          listSchools(),
          listAuditLogs(50),
          getSystemSecurityConfig(),
        ]);
        if (!isMountedRef.current || reqId !== loadReqIdRef.current) return;

        setTeachers(dirList);
        void syncRegisteredAccountChecksForEmails([
          ...dirList.map((t) => t.email),
          ...SYSTEM_ADMIN_EMAILS,
        ]);
        setInvites(inviteList);
        setSchools(schoolList);
        setAuditLogs(logList);
        setSecurityConfig(secCfg);
        adminDashboardCacheByUid.set(user.uid, {
          teachers: dirList,
          invites: inviteList,
          schools: schoolList,
          auditLogs: logList,
          securityConfig: secCfg,
          updatedAtMs: Date.now(),
        });
        onSecurityConfigUpdatedRef.current?.(secCfg);
      } catch (err: unknown) {
        if (!isMountedRef.current || reqId !== loadReqIdRef.current) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'មិនអាចផ្ទុកទិន្នន័យ Admin បានទេ។ សូមព្យាយាមម្តងទៀត។'
        );
      } finally {
        if (isMountedRef.current && reqId === loadReqIdRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [user.uid]
  );

  useEffect(() => {
    void loadAllAdminData(false);
  }, [loadAllAdminData]);

  const pendingInvites = useMemo(
    () => invites.filter((inv) => inv.status === 'pending'),
    [invites]
  );

  const pendingApprovals = useMemo(
    () => teachers.filter((t) => t.status === 'pending'),
    [teachers]
  );

  const activeTeachers = useMemo(
    () => teachers.filter((t) => t.status === 'active'),
    [teachers]
  );

  const disabledTeachers = useMemo(
    () => teachers.filter((t) => t.status === 'disabled'),
    [teachers]
  );

  const totalStudentsCount = useMemo(
    () => teachers.reduce((sum, item) => sum + (item.studentCount || 0), 0),
    [teachers]
  );

  const combinedCounts = useMemo(
    () => ({
      all: teachers.length + pendingInvites.length,
      active: activeTeachers.length,
      pending: pendingApprovals.length + pendingInvites.length,
      disabled: disabledTeachers.length,
    }),
    [
      teachers.length,
      pendingInvites.length,
      activeTeachers.length,
      pendingApprovals.length,
      disabledTeachers.length,
    ]
  );

  const filteredDirectoryRows = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    return teachers.filter((t) => {
      if (teacherFilter === 'active' && t.status !== 'active') return false;
      if (teacherFilter === 'pending' && t.status !== 'pending') return false;
      if (teacherFilter === 'disabled' && t.status !== 'disabled') return false;
      if (!q) return true;
      return (
        t.displayName.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.schoolName.toLowerCase().includes(q) ||
        t.className.toLowerCase().includes(q)
      );
    });
  }, [teachers, teacherFilter, teacherSearch]);

  const filteredPendingInvites = useMemo(() => {
    if (teacherFilter === 'active' || teacherFilter === 'disabled') return [];
    const q = teacherSearch.trim().toLowerCase();
    return pendingInvites.filter((inv) => {
      if (!q) return true;
      return (
        inv.fullName.toLowerCase().includes(q) ||
        inv.email.toLowerCase().includes(q) ||
        inv.schoolName.toLowerCase().includes(q) ||
        inv.className.toLowerCase().includes(q)
      );
    });
  }, [pendingInvites, teacherFilter, teacherSearch]);

  const adminUsers = useMemo(
    () =>
      teachers.filter(
        (t) =>
          isSystemAdminEmail(t.email) ||
          t.role === 'system_admin' ||
          t.role === 'school_admin'
      ),
    [teachers]
  );

  const handleCopyText = async (key: string, text: string, successText: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast(successText);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      showToast('មិនអាចចម្លងបានទេ សូមចម្លងដោយដៃ។');
    }
  };

  const handleApproveTeacher = async (teacher: TeacherDirectoryEntry) => {
    setBusyActionId(teacher.uid);
    try {
      await updateTeacherDirectoryByAdmin(teacher.uid, { status: 'active' });
      await appendAuditLog({
        actorUid: user.uid,
        actorName,
        actorEmail: user.email || '',
        action: 'approve_teacher',
        targetLabel: teacher.displayName || teacher.email,
        details: `អនុម័តគណនីគ្រូ ${teacher.displayName || teacher.email}`,
      });
      showToast(`បានអនុម័តគណនី ${teacher.displayName || teacher.email} រួចរាល់`);
      await loadAllAdminData(true);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចអនុម័តគណនីបានទេ។'
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSetTeacherStatus = async (
    teacher: TeacherDirectoryEntry,
    status: AccountApprovalStatus
  ) => {
    if (isSystemAdminEmail(teacher.email) && status !== 'active') {
      showToast('មិនអាចផ្អាកគណនី Admin ប្រព័ន្ធបានទេ');
      return;
    }
    setBusyActionId(teacher.uid);
    try {
      await updateTeacherDirectoryByAdmin(teacher.uid, { status });
      await appendAuditLog({
        actorUid: user.uid,
        actorName,
        actorEmail: user.email || '',
        action: status === 'disabled' ? 'disable_teacher' : 'enable_teacher',
        targetLabel: teacher.displayName || teacher.email,
        details:
          status === 'disabled'
            ? `បានបិទគណនី ${teacher.displayName || teacher.email}`
            : `បានបើកដំណើរការគណនី ${teacher.displayName || teacher.email}`,
      });
      showToast(
        status === 'disabled'
          ? `បានបិទគណនី ${teacher.displayName || teacher.email}`
          : `បានបើកដំណើរការ ${teacher.displayName || teacher.email}`
      );
      await loadAllAdminData(true);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចកែប្រែស្ថានភាពគណនីបានទេ។'
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDeleteTeacher = async (teacher: TeacherDirectoryEntry) => {
    if (isSystemAdminEmail(teacher.email) || teacher.uid === user.uid) {
      showToast('មិនអាចលុបគណនី Admin ប្រព័ន្ធបានទេ');
      return;
    }
    setBusyActionId(teacher.uid);
    try {
      await deleteTeacherDirectoryByAdmin(teacher.uid);
      void deleteRegisteredAccountCheckByAdmin(teacher.email);
      await appendAuditLog({
        actorUid: user.uid,
        actorName,
        actorEmail: user.email || '',
        action: 'delete_teacher_directory',
        targetLabel: teacher.displayName || teacher.email,
        details: `លុបឈ្មោះគ្រូ ${teacher.displayName || teacher.email} ពីបញ្ជី`,
      });
      showToast(`បានលុប ${teacher.displayName || teacher.email} ពីបញ្ជី`);
      await loadAllAdminData(true);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចលុបបានទេ។');
    } finally {
      setBusyActionId(null);
    }
  };

  const openEditTeacherModal = (teacher: TeacherDirectoryEntry) => {
    setEditingTeacher(teacher);
    const matched = schools.find(
      (s) =>
        s.id === teacher.schoolId ||
        (teacher.schoolName &&
          s.name.trim().toLowerCase() === teacher.schoolName.trim().toLowerCase())
    );
    setEditTeacherSchoolId(matched?.id || (teacher.schoolName ? '__custom__' : schools[0]?.id || ''));
    setEditTeacherSchoolName(matched?.name || teacher.schoolName || '');
    setEditTeacherClassName(teacher.className || '');
    setEditTeacherRole(teacher.role);
  };

  const handleSaveTeacherEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeacher || isSavingTeacherEdit) return;
    setIsSavingTeacherEdit(true);
    try {
      const nextRole: AppRole = isSystemAdminEmail(editingTeacher.email)
        ? 'system_admin'
        : editTeacherRole;
      const trimmedSchoolName = editTeacherSchoolName.trim();
      let matchedSchool = schools.find(
        (s) =>
          s.id === editTeacherSchoolId ||
          (trimmedSchoolName &&
            s.name.trim().toLowerCase() === trimmedSchoolName.toLowerCase())
      );
      if (!matchedSchool && nextRole === 'school_admin' && trimmedSchoolName) {
        matchedSchool = await createSchool({
          adminUid: user.uid,
          name: trimmedSchoolName,
          code: `SCH-${Date.now().toString().slice(-5)}`,
          classes: [],
        });
      }
      const nextSchoolId = matchedSchool?.id || '';
      const nextSchoolName = matchedSchool?.name || trimmedSchoolName;
      const nextSchoolCode = matchedSchool?.code || '';
      await updateTeacherDirectoryByAdmin(editingTeacher.uid, {
        schoolId: nextSchoolId,
        schoolName: nextSchoolName,
        schoolCode: nextSchoolCode,
        className: editTeacherClassName.trim(),
        role: nextRole,
        ...(nextRole === 'school_admin' && editingTeacher.status === 'pending'
          ? { status: 'active' }
          : {}),
      });
      await appendAuditLog({
        actorUid: user.uid,
        actorName,
        actorEmail: user.email || '',
        action: 'update_teacher_assignment',
        targetLabel: editingTeacher.displayName || editingTeacher.email,
        details: `កែប្រែព័ត៌មាន ${editingTeacher.displayName || editingTeacher.email} (${
          nextRole === 'school_admin' ? 'នាយកសាលា' : 'គ្រូបន្ទុកថ្នាក់'
        } · ${nextSchoolName || '—'} · ${editTeacherClassName || '—'})`,
      });
      setEditingTeacher(null);
      showToast('បានរក្សាទុកព័ត៌មាន និងតួនាទីរួចរាល់');
      await loadAllAdminData(true);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចរក្សាទុកបានទេ។');
    } finally {
      setIsSavingTeacherEdit(false);
    }
  };

  const handleQuickChangeRole = async (
    teacher: TeacherDirectoryEntry,
    nextRole: 'teacher' | 'school_admin'
  ) => {
    if (isSystemAdminEmail(teacher.email)) {
      showToast('មិនអាចប្តូរតួនាទី Admin ប្រព័ន្ធបានទេ');
      return;
    }
    if (nextRole === 'school_admin' && !teacher.schoolId) {
      setEditingTeacher(teacher);
      setEditTeacherSchoolId(schools[0]?.id || '');
      setEditTeacherSchoolName(schools[0]?.name || teacher.schoolName || '');
      setEditTeacherClassName(teacher.className || '');
      setEditTeacherRole('school_admin');
      showToast('សូមជ្រើសរើសសាលាសម្រាប់នាយកសាលានេះជាមុនសិន');
      return;
    }
    setBusyActionId(teacher.uid);
    try {
      await updateTeacherDirectoryByAdmin(teacher.uid, {
        role: nextRole,
        ...(nextRole === 'school_admin' && teacher.status === 'pending'
          ? { status: 'active' }
          : {}),
      });
      const roleLabel =
        nextRole === 'school_admin' ? 'នាយកសាលា' : 'គ្រូបន្ទុកថ្នាក់';
      await appendAuditLog({
        actorUid: user.uid,
        actorName,
        actorEmail: user.email || '',
        action: 'change_teacher_role',
        targetLabel: teacher.displayName || teacher.email,
        details: `ប្តូរតួនាទី ${teacher.displayName || teacher.email} ទៅជា ${roleLabel}`,
      });
      showToast(
        `បានប្តូរ ${teacher.displayName || teacher.email} ទៅជា «${roleLabel}» រួចរាល់`
      );
      await loadAllAdminData(true);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចប្តូរតួនាទីបានទេ។'
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const openInviteModal = () => {
    setInviteFullName('');
    setInviteEmail('');
    setInviteSchoolSelection(schools[0]?.id || '__custom__');
    setInviteCustomSchoolName('');
    setInviteClassName(schools[0]?.classes[0] || '');
    setInviteRole('teacher');
    setCreatedInvitePreview(null);
    setInviteModalOpen(true);
  };

  const selectedInviteSchool = useMemo(
    () => schools.find((s) => s.id === inviteSchoolSelection) || null,
    [schools, inviteSchoolSelection]
  );

  const handleSubmitInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingInvite) return;
    setErrorMsg(null);
    setIsSubmittingInvite(true);
    try {
      const customName = inviteCustomSchoolName.trim();
      let matchedSchool =
        selectedInviteSchool ||
        (customName
          ? schools.find(
              (s) => s.name.trim().toLowerCase() === customName.toLowerCase()
            ) || null
          : null);

      if (!matchedSchool && inviteRole === 'school_admin' && customName) {
        matchedSchool = await createSchool({
          adminUid: user.uid,
          name: customName,
          code: `SCH-${Date.now().toString().slice(-5)}`,
          classes: [],
        });
      }

      const schoolId = matchedSchool?.id || '';
      const schoolName = matchedSchool?.name || customName;
      const schoolCode = matchedSchool?.code || '';
      const normalizedEmail = inviteEmail.trim().toLowerCase();

      // Always revoke any older pending invites for this email so the newest invite wins cleanly
      await revokePendingInvitesForEmail(normalizedEmail);

      const existingAccount = teachers.find(
        (t) =>
          t.email.trim().toLowerCase() === normalizedEmail &&
          !isSystemAdminEmail(t.email)
      );

      if (existingAccount) {
        await updateTeacherDirectoryByAdmin(existingAccount.uid, {
          ...(inviteFullName.trim() ? { displayName: inviteFullName.trim() } : {}),
          role: inviteRole,
          status: 'active',
          schoolId,
          schoolName,
          schoolCode,
          ...(inviteClassName.trim() ? { className: inviteClassName.trim() } : {}),
        });
        const roleLabel =
          inviteRole === 'school_admin' ? 'នាយកសាលា' : 'គ្រូបន្ទុកថ្នាក់';
        await appendAuditLog({
          actorUid: user.uid,
          actorName,
          actorEmail: user.email || '',
          action: 'assign_role_existing_account',
          targetLabel: existingAccount.displayName || existingAccount.email,
          details: `កំណត់តួនាទី ${existingAccount.email} ទៅជា ${roleLabel} (${schoolName || '—'})`,
        });
        setInviteModalOpen(false);
        showToast(
          `គណនី ${existingAccount.displayName || existingAccount.email} ត្រូវបានកំណត់ជា «${roleLabel}» នៅ ${schoolName || 'សាលា'} រួចរាល់`
        );
        await loadAllAdminData(true);
        return;
      }

      const created = await createTeacherInvite({
        adminUid: user.uid,
        fullName: inviteFullName,
        email: inviteEmail,
        schoolId,
        schoolName,
        className: inviteClassName,
        role: inviteRole,
      });
      await appendAuditLog({
        actorUid: user.uid,
        actorName,
        actorEmail: user.email || '',
        action: 'invite_teacher',
        targetLabel: created.fullName,
        details: `បានអញ្ជើញ ${created.fullName} (${created.email}) ជា ${
          inviteRole === 'school_admin' ? 'នាយកសាលា' : 'គ្រូបន្ទុកថ្នាក់'
        }`,
      });
      setCreatedInvitePreview(created);
      showToast(`បានបង្កើតការអញ្ជើញសម្រាប់ ${created.fullName} រួចរាល់`);
      await loadAllAdminData(true);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចបង្កើតការអញ្ជើញបានទេ។'
      );
    } finally {
      setIsSubmittingInvite(false);
    }
  };

  const handleResendInvite = async (invite: TeacherInvite) => {
    setBusyActionId(invite.id);
    try {
      await resendTeacherInvite(invite);
      await appendAuditLog({
        actorUid: user.uid,
        actorName,
        actorEmail: user.email || '',
        action: 'resend_invite',
        targetLabel: invite.fullName,
        details: `ផ្ញើការអញ្ជើញម្តងទៀតទៅ ${invite.email}`,
      });
      showToast(`បានកត់ត្រាការផ្ញើម្តងទៀតសម្រាប់ ${invite.fullName}`);
      await loadAllAdminData(true);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចផ្ញើម្តងទៀតបានទេ។'
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDeleteInvite = async (invite: TeacherInvite) => {
    setBusyActionId(invite.id);
    try {
      await deleteTeacherInvite(invite.id);
      await appendAuditLog({
        actorUid: user.uid,
        actorName,
        actorEmail: user.email || '',
        action: 'revoke_invite',
        targetLabel: invite.fullName,
        details: `បានបោះបង់ការអញ្ជើញ ${invite.email}`,
      });
      showToast(`បានលុបការអញ្ជើញ ${invite.fullName}`);
      await loadAllAdminData(true);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចលុបបានទេ។');
    } finally {
      setBusyActionId(null);
    }
  };

  const openCreateSchoolModal = () => {
    setEditingSchool(null);
    setSchoolNameInput('');
    setSchoolCodeInput(`SCH-${new Date().getFullYear()}`);
    setSchoolClassesInput('ថ្នាក់ទី ១ (ក), ថ្នាក់ទី ២ (ក), ថ្នាក់ទី ៣ (ក)');
    setSchoolModalOpen(true);
  };

  const openEditSchoolModal = (school: SchoolRecord) => {
    setEditingSchool(school);
    setSchoolNameInput(school.name);
    setSchoolCodeInput(school.code);
    setSchoolClassesInput(school.classes.join(', '));
    setSchoolModalOpen(true);
  };

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingSchool) return;
    setErrorMsg(null);
    setIsSavingSchool(true);
    try {
      const classes = schoolClassesInput
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (editingSchool) {
        await updateSchoolClasses({
          school: editingSchool,
          name: schoolNameInput,
          classes,
        });
        await appendAuditLog({
          actorUid: user.uid,
          actorName,
          actorEmail: user.email || '',
          action: 'update_school',
          targetLabel: schoolNameInput.trim(),
          details: `កែប្រែសាលា ${schoolNameInput.trim()} (${editingSchool.code})`,
        });
        showToast('បានកែប្រែព័ត៌មានសាលារួចរាល់');
      } else {
        const created = await createSchool({
          adminUid: user.uid,
          name: schoolNameInput,
          code: schoolCodeInput,
          classes,
        });
        await appendAuditLog({
          actorUid: user.uid,
          actorName,
          actorEmail: user.email || '',
          action: 'create_school',
          targetLabel: created.name,
          details: `បន្ថែមសាលា ${created.name} (កូដ ${created.code})`,
        });
        showToast(`បានបង្កើតសាលា ${created.name} (កូដ ${created.code})`);
      }
      setSchoolModalOpen(false);
      await loadAllAdminData(true);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចរក្សាទុកសាលាបានទេ។'
      );
    } finally {
      setIsSavingSchool(false);
    }
  };

  const handleDeleteSchool = async (school: SchoolRecord) => {
    setBusyActionId(school.id);
    try {
      await deleteSchool(school);
      await appendAuditLog({
        actorUid: user.uid,
        actorName,
        actorEmail: user.email || '',
        action: 'delete_school',
        targetLabel: school.name,
        details: `បានលុបសាលា ${school.name} (${school.code})`,
      });
      showToast(`បានលុបសាលា ${school.name}`);
      await loadAllAdminData(true);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចលុបសាលាបានទេ។');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleToggleSecurityOption = async (
    key: 'allowPublicSignup' | 'requireAdmin2FA' | 'restrictInvitedGoogleOnly'
  ) => {
    if (savingSecurityKey) return;
    const prevConfig = securityConfig;
    const nextConfig: SystemSecurityConfig = {
      ...prevConfig,
      [key]: !prevConfig[key],
      updatedAtMs: Date.now(),
    };
    setSecurityConfig(nextConfig);
    setSavingSecurityKey(key);
    try {
      await saveSystemSecurityConfig(user.uid, {
        allowPublicSignup: nextConfig.allowPublicSignup,
        requireAdmin2FA: nextConfig.requireAdmin2FA,
        restrictInvitedGoogleOnly: nextConfig.restrictInvitedGoogleOnly,
      });
      onSecurityConfigUpdatedRef.current?.(nextConfig);
      const labelMap: Record<typeof key, string> = {
        allowPublicSignup: 'ការចុះឈ្មោះសាធារណៈ',
        requireAdmin2FA: 'ទាមទារ 2FA សម្រាប់ Admin',
        restrictInvitedGoogleOnly: 'អនុញ្ញាតតែ Google ដែលបានអញ្ជើញ',
      };
      await appendAuditLog({
        actorUid: user.uid,
        actorName,
        actorEmail: user.email || '',
        action: 'update_security_config',
        targetLabel: labelMap[key],
        details: `${nextConfig[key] ? 'បើក' : 'បិទ'} ${labelMap[key]}`,
      });
      void listAuditLogs(50)
        .then((logs) => setAuditLogs(logs))
        .catch(() => {});
      showToast('បានរក្សាទុកការកំណត់សុវត្ថិភាពរួចរាល់');
    } catch (err: unknown) {
      setSecurityConfig(prevConfig);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'មិនអាចរក្សាទុកការកំណត់សុវត្ថិភាពបានទេ។'
      );
    } finally {
      setSavingSecurityKey(null);
    }
  };

  const buildInviteShareText = (invite: TeacherInvite) => {
    const url = typeof window !== 'undefined' ? window.location.origin : '';
    return `សួស្តីលោកគ្រូ/អ្នកគ្រូ ${invite.fullName},\nអ្នកត្រូវបានអញ្ជើញឱ្យចូលប្រើ School Digital${
      invite.schoolName ? ` (${invite.schoolName})` : ''
    }${invite.className ? ` · ${invite.className}` : ''} ដោយប្រើអ៊ីមែល៖ ${
      invite.email
    }\nសូមចូលប្រើនៅ៖ ${url}`;
  };

  const openMailtoForInvite = (invite: TeacherInvite) => {
    const subject = encodeURIComponent(
      `អញ្ជើញចូលប្រើ School Digital — ${invite.schoolName || 'គណនីគ្រូបង្រៀន'}`
    );
    const body = encodeURIComponent(buildInviteShareText(invite));
    window.location.href = `mailto:${invite.email}?subject=${subject}&body=${body}`;
  };

  const navItems: Array<{
    key: AdminTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { key: 'overview', label: 'ផ្ទាំងគ្រប់គ្រង', Icon: LayoutGrid },
    {
      key: 'teachers',
      label: 'គ្រូបង្រៀន',
      Icon: Users,
      badge: combinedCounts.pending > 0 ? combinedCounts.pending : undefined,
    },
    { key: 'schools', label: 'សាលា/ថ្នាក់', Icon: School },
    { key: 'security', label: 'សុវត្ថិភាព', Icon: ShieldCheck },
  ];

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip text-slate-900 dark:text-slate-100 pb-16 lg:pb-0 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 w-full h-14 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 shadow-[0_1px_12px_-4px_rgba(15,23,42,0.06)] dark:shadow-[0_1px_12px_-4px_rgba(0,0,0,0.45)]">
        <div className="w-full h-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Switch to Teacher Home + Brand + ADMIN badge */}
          <div className="min-w-0 flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={onSwitchToTeacherView}
              title="ត្រឡប់ទៅផ្ទាំងគ្រូបង្រៀន"
              aria-label="ត្រឡប់ទៅផ្ទាំងគ្រូបង្រៀន"
              className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/70 border border-blue-200/80 dark:border-blue-800/70 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/70 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <Home className="w-4.5 h-4.5" />
            </button>
            <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
              School Digital
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-amber-100/90 text-amber-800 border border-amber-200/90 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800/60 shrink-0">
              ADMIN
            </span>
          </div>

          {/* Right: Notification + Theme Toggle + Role Dropdown + UserProfileMenu */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <NotificationBell
              user={user}
              userProfile={userProfile}
              isAdmin
            />

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                themeMode === 'dark' ? 'ប្តូរទៅរចនាបថភ្លឺ' : 'ប្តូរទៅរចនាបថងងឹត'
              }
              title={
                themeMode === 'dark' ? 'ប្តូរទៅរចនាបថភ្លឺ' : 'ប្តូរទៅរចនាបថងងឹត'
              }
              className="w-10 h-10 rounded-full border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-700 dark:text-amber-300 active:scale-95 transition-all shadow-xs flex items-center justify-center shrink-0 cursor-pointer"
            >
              {themeMode === 'dark' ? (
                <Sun className="w-4.5 h-4.5" />
              ) : (
                <Moon className="w-4.5 h-4.5" />
              )}
            </button>

            <WorkspaceRoleDropdown
              workspaceMode="admin"
              canOpenAdminPanel
              onSelectMode={(mode) => {
                if (mode === 'teacher') onSwitchToTeacherView();
                else if (mode === 'principal') onSwitchToPrincipalView?.();
              }}
            />

            <UserProfileMenu
              user={user}
              hasToken={hasToken}
              autoSaveState={autoSaveState}
              onEditProfile={onEditProfile}
              onOpenSchoolInfo={onOpenSchoolInfo}
              onOpenAccountInfo={onOpenAccountSheets}
              onSignOut={onSignOut}
              workspaceMode="admin"
            />
          </div>
        </div>
      </header>

      {/* Shell: Sidebar + Main */}
      <div className="flex-1 w-full min-w-0 flex">
        {/* Desktop Sidebar */}
        <aside
          aria-label="ម៉ឺនុយ Admin"
          className="hidden lg:flex flex-col w-60 xl:w-64 shrink-0 sticky top-14 h-[calc(100vh-3.5rem)] bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-r border-slate-200/80 dark:border-slate-800 px-3.5 py-5 justify-between overflow-y-auto"
        >
          <div className="space-y-1.5">
            <div className="px-3 pb-2 text-xs font-semibold text-slate-400 dark:text-slate-500">
              ការគ្រប់គ្រងប្រព័ន្ធ
            </div>
            <nav aria-label="ម៉ឺនុយ Admin" className="space-y-1.5">
              {navItems.map(({ key, label, Icon, badge }) => {
                const isActive = activeTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveTab(key)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-sm transition-all cursor-pointer text-left ${
                      isActive
                        ? 'bg-blue-50/95 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold shadow-[inset_0_0_0_1px_rgba(37,99,235,0.22)]'
                        : 'text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-100/80 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isActive
                            ? 'bg-blue-100 dark:bg-blue-900/70 text-blue-600 dark:text-blue-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <Icon className="w-4.5 h-4.5" />
                      </span>
                      <span className="truncate">{label}</span>
                    </span>
                    {badge !== undefined && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold font-mono-num bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="pt-4 mt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
            <button
              type="button"
              onClick={onSwitchToTeacherView}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="truncate">ត្រឡប់ទៅផ្ទាំងគ្រូបង្រៀន</span>
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <div className="flex-1 min-w-0 flex flex-col">
          <main className="w-full min-w-0 max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-8 py-5 space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 text-xs sm:text-sm font-medium text-rose-900 dark:text-rose-200 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-xs underline shrink-0 cursor-pointer"
              >
                បិទ
              </button>
            </div>
          )}

          {isLoading ? (
            <div className="surface-card rounded-3xl p-10 flex flex-col items-center justify-center gap-3 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600 dark:text-blue-400" />
              <span>កំពុងផ្ទុកទិន្នន័យគ្រប់គ្រងប្រព័ន្ធ...</span>
            </div>
          ) : (
            <>
              {/* TAB 1: OVERVIEW */}
              {activeTab === 'overview' && (
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                        សួស្តី អ្នកគ្រប់គ្រងប្រព័ន្ធ
                      </p>
                      <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                        ទិដ្ឋភាពទូទៅ
                      </h1>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void loadAllAdminData(true)}
                        disabled={isRefreshing}
                        title="ផ្ទុកឡើងវិញ"
                        className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={openInviteModal}
                        className="min-h-[38px] px-3.5 rounded-xl btn-primary text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>អញ្ជើញគ្រូ</span>
                      </button>
                    </div>
                  </div>

                  {/* 4 KPI Cards */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        setTeacherFilter('all');
                        setActiveTab('teachers');
                      }}
                      className="text-left rounded-2xl border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/75 dark:bg-blue-950/35 p-4 hover:border-blue-300 transition-colors cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-xl bg-white dark:bg-blue-900/60 border border-blue-100 dark:border-blue-800 text-blue-600 dark:text-blue-300 flex items-center justify-center mb-2.5">
                        <Users className="w-4.5 h-4.5" />
                      </div>
                      <div className="text-2xl font-bold font-mono-num text-blue-700 dark:text-blue-300">
                        {teachers.length}
                      </div>
                      <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                        គ្រូបង្រៀន
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('schools')}
                      className="text-left rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/75 dark:bg-emerald-950/35 p-4 hover:border-emerald-300 transition-colors cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-xl bg-white dark:bg-emerald-900/60 border border-emerald-100 dark:border-emerald-800 text-emerald-600 dark:text-emerald-300 flex items-center justify-center mb-2.5">
                        <School className="w-4.5 h-4.5" />
                      </div>
                      <div className="text-2xl font-bold font-mono-num text-emerald-700 dark:text-emerald-300">
                        {schools.length}
                      </div>
                      <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                        សាលា
                      </div>
                    </button>

                    <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center mb-2.5">
                        <Users className="w-4.5 h-4.5" />
                      </div>
                      <div className="text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
                        {totalStudentsCount.toLocaleString()}
                      </div>
                      <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                        សិស្ស
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setTeacherFilter('pending');
                        setActiveTab('teachers');
                      }}
                      className="text-left rounded-2xl border border-amber-200/85 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/35 p-4 hover:border-amber-300 transition-colors cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-xl bg-white dark:bg-amber-900/60 border border-amber-100 dark:border-amber-800 text-amber-600 dark:text-amber-300 flex items-center justify-center mb-2.5">
                        <Mail className="w-4.5 h-4.5" />
                      </div>
                      <div className="text-2xl font-bold font-mono-num text-amber-700 dark:text-amber-300">
                        {combinedCounts.pending}
                      </div>
                      <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                        ការអញ្ជើញរង់ចាំ
                      </div>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Pending Invites & Approvals */}
                    <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                          ការអញ្ជើញដែលមិនទាន់ទទួល
                        </h2>
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold font-mono-num bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                          {combinedCounts.pending}
                        </span>
                      </div>

                      {combinedCounts.pending === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-6 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                          មិនមានសំណើ ឬការអញ្ជើញដែលកំពុងរង់ចាំទេ។
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {pendingApprovals.map((teacher) => (
                            <div
                              key={`appr-${teacher.uid}`}
                              className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`w-9 h-9 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${avatarToneFor(
                                    teacher.displayName || teacher.email
                                  )}`}
                                >
                                  {(teacher.displayName || teacher.email || 'T')
                                    .charAt(0)
                                    .toUpperCase()}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {teacher.displayName || 'គ្រូបង្រៀនថ្មី'}
                                  </div>
                                  <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 truncate">
                                    {teacher.email} ·{' '}
                                    {teacher.schoolCode ||
                                      teacher.schoolName ||
                                      'រង់ចាំអនុម័ត'}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={busyActionId === teacher.uid}
                                  onClick={() => void handleApproveTeacher(teacher)}
                                  className="min-h-[34px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                >
                                  {busyActionId === teacher.uid ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <UserCheck className="w-3.5 h-3.5" />
                                  )}
                                  <span>អនុម័ត</span>
                                </button>
                              </div>
                            </div>
                          ))}

                          {pendingInvites.map((inv) => (
                            <div
                              key={`inv-${inv.id}`}
                              className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`w-9 h-9 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${avatarToneFor(
                                    inv.fullName || inv.email
                                  )}`}
                                >
                                  {(inv.fullName || inv.email || 'T')
                                    .charAt(0)
                                    .toUpperCase()}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {inv.fullName}
                                  </div>
                                  <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 truncate">
                                    {inv.email} ·{' '}
                                    {formatKhmerRelativeTime(inv.createdAtMs)}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={busyActionId === inv.id}
                                onClick={() => void handleResendInvite(inv)}
                                className="min-h-[34px] px-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                              >
                                ផ្ញើម្តងទៀត
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    {/* Recent Activity */}
                    <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                          សកម្មភាពថ្មីៗ
                        </h2>
                        <button
                          type="button"
                          onClick={() => setAuditModalOpen(true)}
                          className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          មើលទាំងអស់
                        </button>
                      </div>

                      {auditLogs.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-6 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                          មិនទាន់មានកំណត់ត្រាសកម្មភាពនៅឡើយទេ។
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {auditLogs.slice(0, 7).map((log) => (
                            <div
                              key={log.id}
                              className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                                  <Activity className="w-4 h-4" />
                                </span>
                                <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 truncate">
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {log.actorName}:
                                  </span>{' '}
                                  {log.details || log.action}
                                </div>
                              </div>
                              <span className="text-[11px] font-mono-num text-slate-400 dark:text-slate-500 shrink-0">
                                {formatKhmerRelativeTime(log.createdAtMs)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                </div>
              )}

              {/* TAB 2: TEACHERS */}
              {activeTab === 'teachers' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                      គ្រូបង្រៀន
                    </h1>
                    <button
                      type="button"
                      onClick={openInviteModal}
                      className="min-h-[40px] px-4 rounded-xl btn-primary text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>អញ្ជើញគ្រូ</span>
                    </button>
                  </div>

                  {/* Search */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={teacherSearch}
                      onChange={(e) => setTeacherSearch(e.target.value)}
                      placeholder="ស្វែងរកឈ្មោះ ឬអ៊ីមែលគ្រូ..."
                      className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  {/* Filter Pills */}
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    {(
                      [
                        { key: 'all', label: 'ទាំងអស់', count: combinedCounts.all },
                        { key: 'active', label: 'សកម្ម', count: combinedCounts.active },
                        { key: 'pending', label: 'រង់ចាំ', count: combinedCounts.pending },
                        { key: 'disabled', label: 'បានបិទ', count: combinedCounts.disabled },
                      ] as const
                    ).map((pill) => {
                      const selected = teacherFilter === pill.key;
                      return (
                        <button
                          key={pill.key}
                          type="button"
                          onClick={() => setTeacherFilter(pill.key)}
                          className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                            selected
                              ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span>{pill.label}</span>
                          <span className="font-mono-num">{pill.count}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Combined List Card */}
                  <div className="surface-card rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredDirectoryRows.length === 0 &&
                    filteredPendingInvites.length === 0 ? (
                      <div className="py-10 px-4 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                        មិនមានទិន្នន័យគ្រូបង្រៀនដែលត្រូវនឹងលក្ខខណ្ឌស្វែងរកទេ។
                      </div>
                    ) : (
                      <>
                        {filteredDirectoryRows.map((teacher) => {
                          const isSysAdmin = isSystemAdminEmail(teacher.email);
                          const statusBadge =
                            teacher.status === 'active'
                              ? {
                                  label: 'សកម្ម',
                                  cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
                                }
                              : teacher.status === 'disabled'
                              ? {
                                  label: 'បានបិទ',
                                  cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60',
                                }
                              : {
                                  label: 'រង់ចាំអនុម័ត',
                                  cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
                                };

                          return (
                            <div
                              key={teacher.uid}
                              className="p-3.5 sm:px-5 flex items-center justify-between gap-3 relative"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`w-10 h-10 rounded-full font-bold text-sm flex items-center justify-center shrink-0 ${avatarToneFor(
                                    teacher.displayName || teacher.email
                                  )}`}
                                >
                                  {(teacher.displayName || teacher.email || 'T')
                                    .charAt(0)
                                    .toUpperCase()}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                      {teacher.displayName || teacher.email}
                                    </span>
                                    {(isSysAdmin ||
                                      teacher.role === 'system_admin') && (
                                      <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 shrink-0">
                                        Admin ប្រព័ន្ធ
                                      </span>
                                    )}
                                    {!isSysAdmin &&
                                      teacher.role === 'school_admin' && (
                                        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200/80 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800/60 shrink-0">
                                          នាយកសាលា
                                        </span>
                                      )}
                                  </div>
                                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                    {teacher.schoolName || 'មិនទាន់កំណត់សាលា'} ·{' '}
                                    {teacher.className || 'មិនទាន់កំណត់ថ្នាក់'}
                                  </div>
                                  <div className="text-[11px] font-mono-num text-slate-400 dark:text-slate-500 truncate">
                                    {teacher.email}
                                    {teacher.studentCount > 0
                                      ? ` · ${teacher.studentCount} សិស្ស`
                                      : ''}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {teacher.status === 'pending' ? (
                                  <button
                                    type="button"
                                    disabled={busyActionId === teacher.uid}
                                    onClick={() => void handleApproveTeacher(teacher)}
                                    className="min-h-[32px] px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                  >
                                    {busyActionId === teacher.uid ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Check className="w-3 h-3" />
                                    )}
                                    <span>អនុម័ត</span>
                                  </button>
                                ) : (
                                  <span
                                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${statusBadge.cls}`}
                                  >
                                    {statusBadge.label}
                                  </span>
                                )}

                                <div className="relative">
                                  <button
                                    type="button"
                                    aria-label="ជម្រើសគ្រប់គ្រង"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenMenuId((prev) =>
                                        prev === teacher.uid ? null : teacher.uid
                                      );
                                    }}
                                    className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center cursor-pointer"
                                  >
                                    <MoreVertical className="w-4 h-4" />
                                  </button>

                                  {openMenuId === teacher.uid && (
                                    <div
                                      onClick={(e) => e.stopPropagation()}
                                      className="absolute right-0 mt-1 w-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-30 p-1.5 space-y-0.5 text-xs font-medium"
                                    >
                                      {teacher.status !== 'active' && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuId(null);
                                            void handleApproveTeacher(teacher);
                                          }}
                                          className="w-full px-3 py-2 rounded-lg text-left text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 flex items-center gap-2 cursor-pointer"
                                        >
                                          <UserCheck className="w-3.5 h-3.5" />
                                          <span>អនុម័ត / បើកគណនី</span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuId(null);
                                          openEditTeacherModal(teacher);
                                        }}
                                        className="w-full px-3 py-2 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                        <span>កែប្រែសាលា / តួនាទី</span>
                                      </button>
                                      {!isSysAdmin && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuId(null);
                                            void handleQuickChangeRole(
                                              teacher,
                                              teacher.role === 'school_admin'
                                                ? 'teacher'
                                                : 'school_admin'
                                            );
                                          }}
                                          className={`w-full px-3 py-2 rounded-lg text-left flex items-center gap-2 cursor-pointer ${
                                            teacher.role === 'school_admin'
                                              ? 'text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50'
                                              : 'text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/50'
                                          }`}
                                        >
                                          <Building2 className="w-3.5 h-3.5 shrink-0" />
                                          <span>
                                            {teacher.role === 'school_admin'
                                              ? 'ប្តូរជាគ្រូបន្ទុកថ្នាក់'
                                              : 'តែងតាំងជានាយកសាលា'}
                                          </span>
                                        </button>
                                      )}
                                      {!isSysAdmin && teacher.status === 'active' && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuId(null);
                                            void handleSetTeacherStatus(
                                              teacher,
                                              'disabled'
                                            );
                                          }}
                                          className="w-full px-3 py-2 rounded-lg text-left text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/50 flex items-center gap-2 cursor-pointer"
                                        >
                                          <Shield className="w-3.5 h-3.5" />
                                          <span>ផ្អាកគណនី</span>
                                        </button>
                                      )}
                                      {!isSysAdmin && teacher.uid !== user.uid && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuId(null);
                                            void handleDeleteTeacher(teacher);
                                          }}
                                          className="w-full px-3 py-2 rounded-lg text-left text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center gap-2 cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                          <span>លុបចេញពីបញ្ជី</span>
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        {filteredPendingInvites.map((inv) => (
                          <div
                            key={`invrow-${inv.id}`}
                            className="p-3.5 sm:px-5 flex items-center justify-between gap-3 relative bg-amber-50/20 dark:bg-amber-950/10"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-10 h-10 rounded-full font-bold text-sm flex items-center justify-center shrink-0 ${avatarToneFor(
                                  inv.fullName || inv.email
                                )}`}
                              >
                                {(inv.fullName || inv.email || 'T')
                                  .charAt(0)
                                  .toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {inv.fullName}
                                  </span>
                                  {inv.role === 'school_admin' && (
                                    <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200/80 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800/60 shrink-0">
                                      នាយកសាលា
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  {inv.schoolName || 'មិនទាន់កំណត់សាលា'} ·{' '}
                                  {inv.className || 'មិនទាន់កំណត់ថ្នាក់'}
                                </div>
                                <div className="text-[11px] font-mono-num text-slate-400 dark:text-slate-500 truncate">
                                  {inv.email}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold border bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60">
                                បានអញ្ជើញ
                              </span>
                              <div className="relative">
                                <button
                                  type="button"
                                  aria-label="ជម្រើសការអញ្ជើញ"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenMenuId((prev) =>
                                      prev === `inv-${inv.id}` ? null : `inv-${inv.id}`
                                    );
                                  }}
                                  className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center cursor-pointer"
                                >
                                  <MoreVertical className="w-4 h-4" />
                                </button>
                                {openMenuId === `inv-${inv.id}` && (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="absolute right-0 mt-1 w-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-30 p-1.5 space-y-0.5 text-xs font-medium"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        void handleResendInvite(inv);
                                      }}
                                      className="w-full px-3 py-2 rounded-lg text-left text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 flex items-center gap-2 cursor-pointer"
                                    >
                                      <Send className="w-3.5 h-3.5" />
                                      <span>ផ្ញើម្តងទៀត</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        void handleCopyText(
                                          `inv-${inv.id}`,
                                          buildInviteShareText(inv),
                                          'បានចម្លងព័ត៌មានអញ្ជើញរួចរាល់'
                                        );
                                      }}
                                      className="w-full px-3 py-2 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>ចម្លងសារអញ្ជើញ</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        openMailtoForInvite(inv);
                                      }}
                                      className="w-full px-3 py-2 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                                    >
                                      <Mail className="w-3.5 h-3.5" />
                                      <span>ផ្ញើតាមកម្មវិធីអ៊ីមែល</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        void handleDeleteInvite(inv);
                                      }}
                                      className="w-full px-3 py-2 rounded-lg text-left text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center gap-2 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>បោះបង់ការអញ្ជើញ</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: SCHOOLS & CLASSES */}
              {activeTab === 'schools' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                        សាលារៀន និងថ្នាក់រៀន
                      </h1>
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                        បង្កើតកូដសាលា (ឧ. CHK-2026) ដើម្បីឱ្យគ្រូថ្មីប្រើពេលបង្កើតគណនី
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={openCreateSchoolModal}
                      className="min-h-[40px] px-4 rounded-xl btn-primary text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>បន្ថែមសាលា</span>
                    </button>
                  </div>

                  {schools.length === 0 ? (
                    <div className="surface-card rounded-2xl p-8 text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
                        <School className="w-6 h-6" />
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        មិនទាន់មានសាលារៀននៅឡើយទេ
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                        បន្ថែមសាលា និងកូដសាលាដំបូង ដើម្បីងាយស្រួលជ្រើសរើសពេលអញ្ជើញគ្រូ និងចុះឈ្មោះគ្រូថ្មី។
                      </p>
                      <button
                        type="button"
                        onClick={openCreateSchoolModal}
                        className="min-h-[40px] px-4 rounded-xl btn-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>បន្ថែមសាលាដំបូង</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {schools.map((school) => {
                        const teacherCount = teachers.filter(
                          (t) =>
                            t.schoolId === school.id ||
                            t.schoolCode === school.code ||
                            t.schoolName === school.name
                        ).length;
                        return (
                          <div
                            key={school.id}
                            className="surface-card rounded-2xl p-4 sm:p-5 space-y-3"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                                  {school.name}
                                </h2>
                                <div className="flex items-center flex-wrap gap-2 mt-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopyText(
                                        `code-${school.id}`,
                                        school.code,
                                        `បានចម្លងកូដសាលា ${school.code}`
                                      )
                                    }
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/60 text-xs font-mono-num font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 cursor-pointer"
                                  >
                                    <span>កូដ៖ {school.code}</span>
                                    {copiedKey === `code-${school.id}` ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                                    {teacherCount} គ្រូ
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openEditSchoolModal(school)}
                                  title="កែប្រែសាលា"
                                  className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busyActionId === school.id}
                                  onClick={() => void handleDeleteSchool(school)}
                                  title="លុបសាលា"
                                  className="w-8 h-8 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-500 flex items-center justify-center cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                                ថ្នាក់រៀន ({school.classes.length})
                              </div>
                              {school.classes.length === 0 ? (
                                <span className="text-xs text-slate-400">
                                  មិនទាន់បានបន្ថែមថ្នាក់រៀន
                                </span>
                              ) : (
                                <div className="flex flex-wrap gap-1.5">
                                  {school.classes.map((cls) => (
                                    <span
                                      key={cls}
                                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300"
                                    >
                                      {cls}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: SECURITY & PERMISSIONS */}
              {activeTab === 'security' && (
                <div className="space-y-5 max-w-3xl">
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                    សុវត្ថិភាព និងសិទ្ធិ
                  </h1>

                  {/* Group 1: Access Toggles */}
                  <section className="space-y-2">
                    <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-1">
                      ការចូលប្រើ
                    </h2>
                    <div className="surface-card rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
                      {/* Toggle 1: allowPublicSignup */}
                      <div className="p-4 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            បើកការចុះឈ្មោះសាធារណៈ
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            បិទ៖ តែគ្រូដែលបានអញ្ជើញ ឬមានកូដសាលាអាចចុះឈ្មោះបាន
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={securityConfig.allowPublicSignup}
                          disabled={savingSecurityKey === 'allowPublicSignup'}
                          onClick={() =>
                            void handleToggleSecurityOption('allowPublicSignup')
                          }
                          className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
                            securityConfig.allowPublicSignup
                              ? 'bg-emerald-500'
                              : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                              securityConfig.allowPublicSignup
                                ? 'translate-x-5'
                                : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      {/* Toggle 2: requireAdmin2FA */}
                      <div className="p-4 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            ទាមទារ 2FA សម្រាប់ Admin
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            ការពារគណនីអ្នកគ្រប់គ្រង
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={securityConfig.requireAdmin2FA}
                          disabled={savingSecurityKey === 'requireAdmin2FA'}
                          onClick={() =>
                            void handleToggleSecurityOption('requireAdmin2FA')
                          }
                          className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
                            securityConfig.requireAdmin2FA
                              ? 'bg-emerald-500'
                              : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                              securityConfig.requireAdmin2FA
                                ? 'translate-x-5'
                                : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      {/* Toggle 3: restrictInvitedGoogleOnly */}
                      <div className="p-4 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            អនុញ្ញាតតែ Google ដែលបានអញ្ជើញ
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            ទប់ស្កាត់អ៊ីមែលថ្មីដែលគ្មានការអញ្ជើញ
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={securityConfig.restrictInvitedGoogleOnly}
                          disabled={
                            savingSecurityKey === 'restrictInvitedGoogleOnly'
                          }
                          onClick={() =>
                            void handleToggleSecurityOption(
                              'restrictInvitedGoogleOnly'
                            )
                          }
                          className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
                            securityConfig.restrictInvitedGoogleOnly
                              ? 'bg-emerald-500'
                              : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                              securityConfig.restrictInvitedGoogleOnly
                                ? 'translate-x-5'
                                : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Group 2: Roles */}
                  <section className="space-y-2">
                    <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-1">
                      តួនាទី
                    </h2>
                    <div className="surface-card rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
                      <button
                        type="button"
                        onClick={() => setAdminsModalOpen(true)}
                        className="w-full p-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                            <ShieldCheck className="w-4.5 h-4.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              Admin ប្រព័ន្ធ និង នាយកសាលា
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              គ្រប់គ្រងគ្រប់សាលា (ouluon87@gmail.com, ouluonit@gmail.com)
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold font-mono-num bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                            {Math.max(2, adminUsers.length)}
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setTeacherFilter('active');
                          setActiveTab('teachers');
                        }}
                        className="w-full p-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                            <Users className="w-4.5 h-4.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              គ្រូបន្ទុកថ្នាក់
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              បញ្ចូលវត្តមាន និងពិន្ទុ
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold font-mono-num bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
                            {activeTeachers.length}
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </div>
                      </button>
                    </div>
                  </section>

                  {/* Group 3: System */}
                  <section className="space-y-2">
                    <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-1">
                      ប្រព័ន្ធ
                    </h2>
                    <div className="surface-card rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
                      <button
                        type="button"
                        onClick={onOpenAccountSheets}
                        className="w-full p-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                            <FileSpreadsheet className="w-4.5 h-4.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              Google Sheets
                            </div>
                            <div className="text-xs font-mono-num text-slate-500 dark:text-slate-400 truncate">
                              {hasToken
                                ? `ភ្ជាប់ចរាចរណ៍ · ធ្វើសមកាលកម្មថ្ងៃនេះ ${formatClockTime(
                                    Date.now()
                                  )}`
                                : 'សូមភ្ជាប់ Google Drive/Sheets នៅពេលត្រូវការនាំចេញ'}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                              hasToken
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {hasToken ? 'ភ្ជាប់' : 'មិនទាន់ភ្ជាប់'}
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAuditModalOpen(true)}
                        className="w-full p-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                            <ClipboardList className="w-4.5 h-4.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              កំណត់ត្រាសកម្មភាព (Audit log)
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              ឃើញអ្នកណាកែអ្វី ពេលណា ({auditLogs.length} កំណត់ត្រា)
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>
                    </div>
                  </section>
                </div>
              )}
            </>
          )}
          </main>
          <AppFooter />
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="ម៉ឺនុយ Admin ចម្បង"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-4 items-center px-1"
      >
        {navItems.map(({ key, label, Icon, badge }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`relative h-12 mx-0.5 px-1 rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                isActive
                  ? 'text-blue-700 dark:text-blue-300 bg-blue-50/90 dark:bg-blue-950/60'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-semibold leading-none whitespace-nowrap">
                {label}
              </span>
              {badge !== undefined && (
                <span className="absolute top-1 right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold font-mono-num flex items-center justify-center">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* INVITE TEACHER MODAL (Screenshot Panel 3) */}
      {inviteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="invite-teacher-title"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h3
                id="invite-teacher-title"
                className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2"
              >
                <UserPlus className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <span>អញ្ជើញគ្រូបង្រៀន</span>
              </h3>
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createdInvitePreview ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/40 p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-emerald-800 dark:text-emerald-200">
                    <CheckCircle2 className="w-4.5 h-4.5 shrink-0" />
                    <span>បានអញ្ជើញ {createdInvitePreview.fullName} រួចរាល់!</span>
                  </div>
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
                    នៅពេលគ្រូបង្រៀនចូលគណនីដោយអ៊ីមែល{' '}
                    <strong className="font-mono-num">
                      {createdInvitePreview.email}
                    </strong>{' '}
                    គណនីនឹងត្រូវបានបើកសិទ្ធិប្រើប្រាស់ដោយស្វ័យប្រវត្តិ។
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        'new-inv',
                        buildInviteShareText(createdInvitePreview),
                        'បានចម្លងសារអញ្ជើញរួចរាល់'
                      )
                    }
                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>ចម្លងសារអញ្ជើញ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openMailtoForInvite(createdInvitePreview)}
                    className="flex-1 min-h-[42px] px-3 rounded-xl btn-primary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>ផ្ញើតាម Email</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  className="w-full min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  បិទ
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitInvite} className="space-y-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    ឈ្មោះពេញ
                  </span>
                  <input
                    type="text"
                    value={inviteFullName}
                    onChange={(e) => setInviteFullName(e.target.value)}
                    placeholder="ឧ. សុខ ដារ៉ា"
                    required
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    អ៊ីមែល Google
                  </span>
                  <input
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="dara@gmail.com"
                    required
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    សាលា
                  </span>
                  <select
                    value={inviteSchoolSelection}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setInviteSchoolSelection(nextId);
                      const found = schools.find((s) => s.id === nextId);
                      if (found && found.classes.length > 0) {
                        setInviteClassName(found.classes[0]);
                      } else {
                        setInviteClassName('');
                      }
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {schools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                    <option value="__custom__">បញ្ចូលឈ្មោះសាលាផ្ទាល់...</option>
                  </select>
                </label>

                {inviteSchoolSelection === '__custom__' && (
                  <input
                    type="text"
                    value={inviteCustomSchoolName}
                    onChange={(e) => setInviteCustomSchoolName(e.target.value)}
                    placeholder="បញ្ចូលឈ្មោះសាលា..."
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {inviteRole === 'school_admin'
                      ? 'ថ្នាក់ (មិនចាំបាច់សម្រាប់នាយកសាលា)'
                      : 'ថ្នាក់'}
                  </span>
                  {selectedInviteSchool && selectedInviteSchool.classes.length > 0 ? (
                    <select
                      value={inviteClassName}
                      onChange={(e) => setInviteClassName(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="">
                        {inviteRole === 'school_admin'
                          ? 'មិនទាន់កំណត់ថ្នាក់ (នាយកសាលា)'
                          : 'ជ្រើសរើសថ្នាក់'}
                      </option>
                      {selectedInviteSchool.classes.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={inviteClassName}
                      onChange={(e) => setInviteClassName(e.target.value)}
                      placeholder={
                        inviteRole === 'school_admin'
                          ? 'មិនបាច់បំពេញ (ប្រសិនបើជានាយកសាលា)'
                          : 'ឧ. ថ្នាក់ទី ៤ (ខ)'
                      }
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  )}
                </label>

                <div className="space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    តួនាទី
                  </span>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setInviteRole('teacher')}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        inviteRole === 'teacher'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      គ្រូបន្ទុកថ្នាក់
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInviteRole('school_admin');
                        setInviteClassName('');
                      }}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        inviteRole === 'school_admin'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      នាយកសាលា
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/40 px-3.5 py-2.5 text-[11px] font-medium text-blue-900 dark:text-blue-200 leading-relaxed">
                  {inviteRole === 'school_admin'
                    ? 'គណនីដែលបានអញ្ជើញជា «នាយកសាលា» នឹងទទួលបានសិទ្ធិបើកផ្ទាំងនាយកសាលាដោយស្វ័យប្រវត្តិពេលចូលគណនីតាមអ៊ីមែលនេះ។'
                    : securityConfig.allowPublicSignup
                    ? 'គ្រូដែលបានអញ្ជើញនឹងត្រូវបានអនុម័តដោយស្វ័យប្រវត្តិពេលចូលគណនីតាមអ៊ីមែលនេះ។'
                    : 'គ្មានការចុះឈ្មោះសាធារណៈទេ។ គ្រូអាចចូលបានតែតាមការអញ្ជើញពី Admin ប៉ុណ្ណោះ។'}
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingInvite}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-gradient-to-b from-[#2563eb] to-[#1d4ed8] text-white text-sm font-bold shadow-md shadow-blue-600/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isSubmittingInvite ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Mail className="w-4 h-4" />
                  )}
                  <span>
                    {isSubmittingInvite ? 'កំពុងអញ្ជើញ...' : 'ធ្វើការអញ្ជើញ'}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* EDIT TEACHER MODAL */}
      {editingTeacher && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveTeacherEdit}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                កែប្រែព័ត៌មានគ្រូ
              </h3>
              <button
                type="button"
                onClick={() => setEditingTeacher(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400">
              {editingTeacher.displayName} ({editingTeacher.email})
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                សាលា
              </span>
              <select
                value={editTeacherSchoolId || '__custom__'}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setEditTeacherSchoolId(nextId);
                  if (nextId === '__custom__') {
                    return;
                  }
                  const matched = schools.find((s) => s.id === nextId);
                  if (matched) {
                    setEditTeacherSchoolName(matched.name);
                  }
                }}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
                <option value="__custom__">បញ្ចូលឈ្មោះសាលាផ្ទាល់...</option>
              </select>
            </label>

            {(editTeacherSchoolId === '__custom__' || !editTeacherSchoolId) && (
              <input
                type="text"
                value={editTeacherSchoolName}
                onChange={(e) => setEditTeacherSchoolName(e.target.value)}
                placeholder="ឧ. សាលាបឋមសិក្សា..."
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            )}

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                ថ្នាក់បន្ទុក
              </span>
              <input
                type="text"
                value={editTeacherClassName}
                onChange={(e) => setEditTeacherClassName(e.target.value)}
                placeholder="ឧ. ថ្នាក់ទី ៤ (ខ)"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            {!isSystemAdminEmail(editingTeacher.email) && (
              <div className="space-y-1">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  តួនាទី
                </span>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setEditTeacherRole('teacher')}
                    className={`min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer ${
                      editTeacherRole === 'teacher'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    គ្រូបន្ទុកថ្នាក់
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditTeacherRole('school_admin')}
                    className={`min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer ${
                      editTeacherRole === 'school_admin'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    នាយកសាលា
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTeacher(null)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                disabled={isSavingTeacherEdit}
                className="min-h-[40px] px-4 rounded-xl btn-primary text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSavingTeacherEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>រក្សាទុក</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CREATE / EDIT SCHOOL MODAL */}
      {schoolModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveSchool}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingSchool ? 'កែប្រែព័ត៌មានសាលា' : 'បន្ថែមសាលារៀនថ្មី'}
              </h3>
              <button
                type="button"
                onClick={() => setSchoolModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                ឈ្មោះសាលា
              </span>
              <input
                type="text"
                value={schoolNameInput}
                onChange={(e) => setSchoolNameInput(e.target.value)}
                placeholder="ឧ. សាលាបឋមសិក្សា ចតុមុខ"
                required
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                កូដសាលា (សម្រាប់គ្រូបញ្ចូលពេលបង្កើតគណនី)
              </span>
              <input
                type="text"
                value={schoolCodeInput}
                onChange={(e) => setSchoolCodeInput(sanitizeSchoolCode(e.target.value))}
                disabled={Boolean(editingSchool)}
                placeholder="ឧ. CHK-2026"
                required
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num uppercase disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                ថ្នាក់រៀន (ញែកដោយសញ្ញាក្បៀស ,)
              </span>
              <textarea
                rows={3}
                value={schoolClassesInput}
                onChange={(e) => setSchoolClassesInput(e.target.value)}
                placeholder="ថ្នាក់ទី ១ (ក), ថ្នាក់ទី ២ (ក), ថ្នាក់ទី ៣ (ក)"
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSchoolModalOpen(false)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                disabled={isSavingSchool}
                className="min-h-[40px] px-4 rounded-xl btn-primary text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSavingSchool && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{editingSchool ? 'រក្សាទុក' : 'បង្កើតសាលា'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADMINS LIST MODAL */}
      {adminsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                បញ្ជី Admin និងនាយកសាលា
              </h3>
              <button
                type="button"
                onClick={() => setAdminsModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/40 p-3 space-y-1">
                <div className="font-bold text-amber-900 dark:text-amber-200">
                  Admin គោលប្រព័ន្ធ (Root Admins)
                </div>
                <div className="font-mono-num text-amber-800 dark:text-amber-300">
                  • ouluon87@gmail.com
                </div>
                <div className="font-mono-num text-amber-800 dark:text-amber-300">
                  • ouluonit@gmail.com
                </div>
              </div>
              {adminUsers
                .filter((u) => !isSystemAdminEmail(u.email))
                .map((u) => (
                  <div
                    key={u.uid}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">
                        {u.displayName}
                      </div>
                      <div className="font-mono-num text-slate-500 truncate">
                        {u.email}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60 font-semibold shrink-0">
                      នាយកសាលា
                    </span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* AUDIT LOGS MODAL */}
      {auditModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 flex flex-col max-h-[82vh]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                កំណត់ត្រាសកម្មភាព (Audit log)
              </h3>
              <button
                type="button"
                onClick={() => setAuditModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 mt-2">
              {auditLogs.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  មិនទាន់មានកំណត់ត្រាសកម្មភាពនៅឡើយទេ។
                </div>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="py-3 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {log.actorName}{' '}
                        {log.actorEmail && (
                          <span className="font-normal font-mono-num text-slate-400">
                            ({log.actorEmail})
                          </span>
                        )}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                        {log.details || log.action}
                      </div>
                    </div>
                    <div className="text-[11px] font-mono-num text-slate-400 shrink-0">
                      {formatKhmerRelativeTime(log.createdAtMs)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-5 right-4 z-50 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-white/95 dark:bg-slate-900/95 shadow-xl px-4 py-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-2 animate-toast-enter"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
};
