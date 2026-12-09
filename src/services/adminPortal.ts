import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AccountApprovalStatus,
  AppRole,
  isSystemAdminEmail,
  normalizeEmail,
} from '../constants/admin';
import { db, handleFirestoreError, OperationType } from './firebase';

const UID_REGEX = /^[a-zA-Z0-9_-]+$/;
const SCHOOL_CODE_REGEX = /^[A-Z0-9_-]+$/;
const PENDING_SIGNUP_META_PREFIX = 'khmer_classbook_pending_signup_meta_v1_';
const REG_EMAIL_CHECKS_CACHE_KEY = 'khmer_classbook_reg_email_checks_v1';
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/;

export interface SystemSecurityConfig {
  allowPublicSignup: boolean;
  requireAdmin2FA: boolean;
  restrictInvitedGoogleOnly: boolean;
  updatedByUid?: string;
  updatedAtMs?: number;
}

export const DEFAULT_SECURITY_CONFIG: SystemSecurityConfig = {
  allowPublicSignup: true,
  requireAdmin2FA: true,
  restrictInvitedGoogleOnly: false,
};

export interface SchoolRecord {
  id: string;
  name: string;
  code: string;
  classes: string[];
  createdByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SchoolCodeInfo {
  code: string;
  schoolId: string;
  schoolName: string;
  active: boolean;
}

export interface TeacherDirectoryEntry {
  uid: string;
  displayName: string;
  email: string;
  schoolId: string;
  schoolName: string;
  schoolCode: string;
  className: string;
  role: AppRole;
  status: AccountApprovalStatus;
  emailVerified: boolean;
  studentCount: number;
  inviteId: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TeacherInvite {
  id: string;
  fullName: string;
  email: string;
  schoolId: string;
  schoolName: string;
  className: string;
  role: 'teacher' | 'school_admin';
  status: 'pending' | 'accepted' | 'revoked';
  invitedByUid: string;
  sentCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  action: string;
  targetLabel: string;
  details: string;
  createdAtMs: number;
}

export interface PendingSignupMeta {
  displayName: string;
  schoolCode: string;
  schoolId: string;
  schoolName: string;
}

function isValidId(id?: string | null): id is string {
  return Boolean(id && id.length >= 1 && id.length <= 128 && UID_REGEX.test(id));
}

export function sanitizeSchoolCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

function tsToMs(value: unknown): number {
  return value instanceof Timestamp ? value.toMillis() : Date.now();
}

export function savePendingSignupMeta(uid: string, meta: PendingSignupMeta): void {
  if (!isValidId(uid)) return;
  try {
    localStorage.setItem(`${PENDING_SIGNUP_META_PREFIX}${uid}`, JSON.stringify(meta));
  } catch {
    // ignore storage errors
  }
}

export function loadPendingSignupMeta(uid?: string | null): PendingSignupMeta | null {
  if (!isValidId(uid)) return null;
  try {
    const raw = localStorage.getItem(`${PENDING_SIGNUP_META_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingSignupMeta>;
    return {
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '',
      schoolCode: typeof parsed.schoolCode === 'string' ? parsed.schoolCode : '',
      schoolId: typeof parsed.schoolId === 'string' ? parsed.schoolId : '',
      schoolName: typeof parsed.schoolName === 'string' ? parsed.schoolName : '',
    };
  } catch {
    return null;
  }
}

export function clearPendingSignupMeta(uid?: string | null): void {
  if (!isValidId(uid)) return;
  try {
    localStorage.removeItem(`${PENDING_SIGNUP_META_PREFIX}${uid}`);
  } catch {
    // ignore storage errors
  }
}

// ---------- Registered Account Email Check (SHA-256 Zero-PII) ----------
export function isValidEmailSyntax(email?: string | null): boolean {
  const normalized = normalizeEmail(email);
  return Boolean(normalized && normalized.length <= 150 && BASIC_EMAIL_REGEX.test(normalized));
}

export async function hashEmailSha256(email: string): Promise<string> {
  const normalized = normalizeEmail(email);
  if (!normalized || !globalThis.crypto?.subtle) {
    throw new Error('កម្មវិធីរុករកមិនគាំទ្រការផ្ទៀងផ្ទាត់សុវត្ថិភាពអ៊ីមែល (SHA-256) ទេ។');
  }
  const bytes = new TextEncoder().encode(normalized);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function loadSyncedHashCache(): Record<string, true> {
  try {
    const raw = localStorage.getItem(REG_EMAIL_CHECKS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return {};
    const out: Record<string, true> = {};
    for (const item of parsed) {
      if (typeof item === 'string' && SHA256_HEX_REGEX.test(item)) {
        out[item] = true;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveSyncedHashCache(map: Record<string, true>): void {
  try {
    const keys = Object.keys(map).slice(-1000);
    localStorage.setItem(REG_EMAIL_CHECKS_CACHE_KEY, JSON.stringify(keys));
  } catch {
    // ignore storage errors
  }
}

export async function checkEmailRegisteredInApp(email: string): Promise<boolean> {
  const normalized = normalizeEmail(email);
  if (!isValidEmailSyntax(normalized)) return false;
  const emailHash = await hashEmailSha256(normalized);
  if (!SHA256_HEX_REGEX.test(emailHash)) return false;
  try {
    const snap = await getDoc(doc(db, 'registeredAccountChecks', emailHash));
    return snap.exists() && snap.data()?.registered === true;
  } catch {
    throw new Error('មិនអាចផ្ទៀងផ្ទាត់អ៊ីមែលបានទេ។ សូមពិនិត្យអ៊ីនធឺណិត ហើយព្យាយាមម្តងទៀត។');
  }
}

export async function registerVerifiedEmailAccountCheck(
  email?: string | null
): Promise<void> {
  const normalized = normalizeEmail(email);
  if (!isValidEmailSyntax(normalized)) return;
  try {
    const emailHash = await hashEmailSha256(normalized);
    if (!SHA256_HEX_REGEX.test(emailHash)) return;
    const cache = loadSyncedHashCache();
    if (cache[emailHash]) return;
    await setDoc(doc(db, 'registeredAccountChecks', emailHash), {
      registered: true,
      updatedAt: serverTimestamp(),
    });
    cache[emailHash] = true;
    saveSyncedHashCache(cache);
  } catch {
    // Non-blocking sync
  }
}

export async function syncRegisteredAccountChecksForEmails(
  emails: string[]
): Promise<void> {
  try {
    const uniqueNormalized = Array.from(
      new Set(emails.map((e) => normalizeEmail(e)).filter((e) => isValidEmailSyntax(e)))
    );
    if (uniqueNormalized.length === 0) return;

    const cache = loadSyncedHashCache();
    const pendingHashes: string[] = [];

    for (const email of uniqueNormalized) {
      const emailHash = await hashEmailSha256(email);
      if (SHA256_HEX_REGEX.test(emailHash) && !cache[emailHash]) {
        pendingHashes.push(emailHash);
      }
    }

    if (pendingHashes.length === 0) return;

    const chunkSize = 400;
    for (let i = 0; i < pendingHashes.length; i += chunkSize) {
      const chunk = pendingHashes.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const emailHash of chunk) {
        batch.set(doc(db, 'registeredAccountChecks', emailHash), {
          registered: true,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      for (const emailHash of chunk) {
        cache[emailHash] = true;
      }
    }
    saveSyncedHashCache(cache);
  } catch {
    // Non-blocking background backfill
  }
}

export async function deleteRegisteredAccountCheckByAdmin(
  email?: string | null
): Promise<void> {
  const normalized = normalizeEmail(email);
  if (!isValidEmailSyntax(normalized)) return;
  try {
    const emailHash = await hashEmailSha256(normalized);
    if (!SHA256_HEX_REGEX.test(emailHash)) return;
    await deleteDoc(doc(db, 'registeredAccountChecks', emailHash));
    const cache = loadSyncedHashCache();
    if (cache[emailHash]) {
      delete cache[emailHash];
      saveSyncedHashCache(cache);
    }
  } catch {
    // Non-blocking cleanup
  }
}

// ---------- Security Config ----------
export async function getSystemSecurityConfig(): Promise<SystemSecurityConfig> {
  const path = 'systemConfig/security';
  try {
    const snap = await getDoc(doc(db, 'systemConfig', 'security'));
    if (!snap.exists()) return DEFAULT_SECURITY_CONFIG;
    const raw = snap.data();
    return {
      allowPublicSignup:
        typeof raw.allowPublicSignup === 'boolean'
          ? raw.allowPublicSignup
          : DEFAULT_SECURITY_CONFIG.allowPublicSignup,
      requireAdmin2FA:
        typeof raw.requireAdmin2FA === 'boolean'
          ? raw.requireAdmin2FA
          : DEFAULT_SECURITY_CONFIG.requireAdmin2FA,
      restrictInvitedGoogleOnly:
        typeof raw.restrictInvitedGoogleOnly === 'boolean'
          ? raw.restrictInvitedGoogleOnly
          : DEFAULT_SECURITY_CONFIG.restrictInvitedGoogleOnly,
      updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : '',
      updatedAtMs: tsToMs(raw.updatedAt),
    };
  } catch {
    return DEFAULT_SECURITY_CONFIG;
  }
}

export async function saveSystemSecurityConfig(
  adminUid: string,
  config: Pick<
    SystemSecurityConfig,
    'allowPublicSignup' | 'requireAdmin2FA' | 'restrictInvitedGoogleOnly'
  >
): Promise<void> {
  if (!isValidId(adminUid)) return;
  const path = 'systemConfig/security';
  try {
    await setDoc(doc(db, 'systemConfig', 'security'), {
      allowPublicSignup: Boolean(config.allowPublicSignup),
      requireAdmin2FA: Boolean(config.requireAdmin2FA),
      restrictInvitedGoogleOnly: Boolean(config.restrictInvitedGoogleOnly),
      updatedByUid: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------- School Codes & Schools ----------
export async function lookupSchoolByCode(
  rawCode: string
): Promise<SchoolCodeInfo | null> {
  const code = sanitizeSchoolCode(rawCode);
  if (code.length < 2 || !SCHOOL_CODE_REGEX.test(code)) return null;
  const path = `schoolCodes/${code}`;
  try {
    const snap = await getDoc(doc(db, 'schoolCodes', code));
    if (!snap.exists()) return null;
    const raw = snap.data();
    if (raw.active === false) return null;
    return {
      code: String(raw.code || code),
      schoolId: String(raw.schoolId || ''),
      schoolName: String(raw.schoolName || ''),
      active: Boolean(raw.active),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listSchools(): Promise<SchoolRecord[]> {
  const path = 'schools';
  try {
    const q = query(collection(db, 'schools'), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const raw = d.data();
      return {
        id: d.id,
        name: String(raw.name || ''),
        code: String(raw.code || ''),
        classes: Array.isArray(raw.classes)
          ? raw.classes.map((c) => String(c))
          : [],
        createdByUid: String(raw.createdByUid || ''),
        createdAtMs: tsToMs(raw.createdAt),
        updatedAtMs: tsToMs(raw.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSchool(params: {
  adminUid: string;
  name: string;
  code: string;
  classes: string[];
}): Promise<SchoolRecord> {
  const cleanName = params.name.trim().slice(0, 150);
  const cleanCode = sanitizeSchoolCode(params.code);
  if (!cleanName) throw new Error('សូមបញ្ចូលឈ្មោះសាលា។');
  if (cleanCode.length < 2) {
    throw new Error('កូដសាលាត្រូវមានយ៉ាងតិច ២ តួអក្សរ (A-Z, 0-9, -)។');
  }

  const existingLookup = await lookupSchoolByCode(cleanCode);
  if (existingLookup) {
    throw new Error(`កូដសាលា ${cleanCode} ត្រូវបានប្រើរួចហើយ។`);
  }

  const schoolRef = doc(collection(db, 'schools'));
  const cleanClasses = params.classes
    .map((c) => c.trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 40);

  const path = `schools/${schoolRef.id}`;
  try {
    const batch = writeBatch(db);
    batch.set(schoolRef, {
      name: cleanName,
      code: cleanCode,
      classes: cleanClasses,
      createdByUid: params.adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'schoolCodes', cleanCode), {
      code: cleanCode,
      schoolId: schoolRef.id,
      schoolName: cleanName,
      active: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return {
      id: schoolRef.id,
      name: cleanName,
      code: cleanCode,
      classes: cleanClasses,
      createdByUid: params.adminUid,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSchoolClasses(params: {
  school: SchoolRecord;
  name: string;
  classes: string[];
}): Promise<void> {
  const cleanName = params.name.trim().slice(0, 150);
  if (!cleanName) throw new Error('សូមបញ្ចូលឈ្មោះសាលា។');
  const cleanClasses = params.classes
    .map((c) => c.trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 40);
  const path = `schools/${params.school.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'schools', params.school.id), {
      name: cleanName,
      code: params.school.code,
      classes: cleanClasses,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'schoolCodes', params.school.code), {
      code: params.school.code,
      schoolId: params.school.id,
      schoolName: cleanName,
      active: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSchool(school: SchoolRecord): Promise<void> {
  const path = `schools/${school.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'schools', school.id));
    if (school.code && SCHOOL_CODE_REGEX.test(school.code)) {
      batch.delete(doc(db, 'schoolCodes', school.code));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Teacher Invites ----------
export async function findPendingInviteForEmail(
  email?: string | null
): Promise<TeacherInvite | null> {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) return null;
  try {
    const q = query(
      collection(db, 'teacherInvites'),
      where('email', '==', cleanEmail)
    );
    const snap = await getDocs(q);
    const pending: TeacherInvite[] = [];
    for (const d of snap.docs) {
      const raw = d.data();
      if (raw.status === 'pending') {
        pending.push({
          id: d.id,
          fullName: String(raw.fullName || ''),
          email: String(raw.email || cleanEmail),
          schoolId: String(raw.schoolId || ''),
          schoolName: String(raw.schoolName || ''),
          className: String(raw.className || ''),
          role: raw.role === 'school_admin' ? 'school_admin' : 'teacher',
          status: 'pending',
          invitedByUid: String(raw.invitedByUid || ''),
          sentCount: typeof raw.sentCount === 'number' ? raw.sentCount : 1,
          createdAtMs: tsToMs(raw.createdAt),
          updatedAtMs: tsToMs(raw.updatedAt),
        });
      }
    }
    if (pending.length === 0) return null;
    pending.sort(
      (a, b) =>
        Math.max(b.updatedAtMs, b.createdAtMs) - Math.max(a.updatedAtMs, a.createdAtMs)
    );
    return pending[0];
  } catch {
    return null;
  }
}

export async function revokePendingInvitesForEmail(
  email?: string | null
): Promise<void> {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) return;
  try {
    const q = query(
      collection(db, 'teacherInvites'),
      where('email', '==', cleanEmail)
    );
    const snap = await getDocs(q);
    const updates = snap.docs
      .filter((d) => d.data().status === 'pending')
      .map((d) =>
        updateDoc(doc(db, 'teacherInvites', d.id), {
          status: 'revoked',
          updatedAt: serverTimestamp(),
        })
      );
    if (updates.length > 0) {
      await Promise.all(updates);
    }
  } catch {
    // Non-blocking cleanup
  }
}

export async function bindSelfTeacherSchoolByCode(
  uid: string,
  rawCode: string
): Promise<SchoolCodeInfo> {
  if (!isValidId(uid)) {
    throw new Error('គណនីមិនត្រឹមត្រូវទេ។');
  }
  const cleanCode = sanitizeSchoolCode(rawCode);
  const info = await lookupSchoolByCode(cleanCode);
  if (!info || !info.schoolId) {
    throw new Error(`កូដសាលា "${cleanCode || rawCode}" មិនត្រឹមត្រូវ ឬត្រូវបានបិទ។`);
  }
  const path = `teacherDirectory/${uid}`;
  try {
    await updateDoc(doc(db, 'teacherDirectory', uid), {
      schoolId: info.schoolId,
      schoolName: info.schoolName,
      schoolCode: info.code,
      updatedAt: serverTimestamp(),
    });
    return info;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listAllInvites(): Promise<TeacherInvite[]> {
  const path = 'teacherInvites';
  try {
    const q = query(collection(db, 'teacherInvites'), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const raw = d.data();
      return {
        id: d.id,
        fullName: String(raw.fullName || ''),
        email: String(raw.email || ''),
        schoolId: String(raw.schoolId || ''),
        schoolName: String(raw.schoolName || ''),
        className: String(raw.className || ''),
        role: raw.role === 'school_admin' ? 'school_admin' : 'teacher',
        status:
          raw.status === 'accepted' || raw.status === 'revoked'
            ? raw.status
            : 'pending',
        invitedByUid: String(raw.invitedByUid || ''),
        sentCount: typeof raw.sentCount === 'number' ? raw.sentCount : 1,
        createdAtMs: tsToMs(raw.createdAt),
        updatedAtMs: tsToMs(raw.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createTeacherInvite(params: {
  adminUid: string;
  fullName: string;
  email: string;
  schoolId?: string;
  schoolName?: string;
  className?: string;
  role: 'teacher' | 'school_admin';
}): Promise<TeacherInvite> {
  const cleanName = params.fullName.trim().slice(0, 100);
  const cleanEmail = normalizeEmail(params.email).slice(0, 150);
  if (!cleanName) throw new Error('សូមបញ្ចូលឈ្មោះពេញរបស់គ្រូ។');
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('សូមបញ្ចូលអាសយដ្ឋានអ៊ីមែលឱ្យបានត្រឹមត្រូវ។');
  }

  const inviteRef = doc(collection(db, 'teacherInvites'));
  const path = `teacherInvites/${inviteRef.id}`;
  try {
    await setDoc(inviteRef, {
      fullName: cleanName,
      email: cleanEmail,
      schoolId: (params.schoolId || '').trim().slice(0, 128),
      schoolName: (params.schoolName || '').trim().slice(0, 150),
      className: (params.className || '').trim().slice(0, 100),
      role: params.role,
      status: 'pending',
      invitedByUid: params.adminUid,
      sentCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: inviteRef.id,
      fullName: cleanName,
      email: cleanEmail,
      schoolId: (params.schoolId || '').trim().slice(0, 128),
      schoolName: (params.schoolName || '').trim().slice(0, 150),
      className: (params.className || '').trim().slice(0, 100),
      role: params.role,
      status: 'pending',
      invitedByUid: params.adminUid,
      sentCount: 1,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function resendTeacherInvite(invite: TeacherInvite): Promise<void> {
  const path = `teacherInvites/${invite.id}`;
  try {
    await updateDoc(doc(db, 'teacherInvites', invite.id), {
      sentCount: Math.min(100, (invite.sentCount || 1) + 1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeacherInvite(inviteId: string): Promise<void> {
  if (!isValidId(inviteId)) return;
  const path = `teacherInvites/${inviteId}`;
  try {
    await deleteDoc(doc(db, 'teacherInvites', inviteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Teacher Directory & Onboarding Access Check ----------
export async function getTeacherDirectoryEntry(
  uid: string
): Promise<TeacherDirectoryEntry | null> {
  if (!isValidId(uid)) return null;
  const path = `teacherDirectory/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'teacherDirectory', uid));
    if (!snap.exists()) return null;
    const raw = snap.data();
    return {
      uid: String(raw.uid || uid),
      displayName: String(raw.displayName || ''),
      email: String(raw.email || ''),
      schoolId: String(raw.schoolId || ''),
      schoolName: String(raw.schoolName || ''),
      schoolCode: String(raw.schoolCode || ''),
      className: String(raw.className || ''),
      role:
        raw.role === 'system_admin' || raw.role === 'school_admin'
          ? raw.role
          : 'teacher',
      status:
        raw.status === 'active' || raw.status === 'disabled'
          ? raw.status
          : 'pending',
      emailVerified: Boolean(raw.emailVerified),
      studentCount:
        typeof raw.studentCount === 'number' ? raw.studentCount : 0,
      inviteId: String(raw.inviteId || ''),
      createdAtMs: tsToMs(raw.createdAt),
      updatedAtMs: tsToMs(raw.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncSelfTeacherDirectoryOnAuth(params: {
  user: User;
  hasExistingCloudGradebook: boolean;
  localSettingsSchoolName?: string;
  localSettingsClassName?: string;
  localStudentCount?: number;
  signupMeta?: PendingSignupMeta | null;
}): Promise<{
  entry: TeacherDirectoryEntry | null;
  blockedByGoogleInvitePolicy?: boolean;
}> {
  const { user } = params;
  if (!user.emailVerified || !isValidId(user.uid)) {
    return { entry: null };
  }

  const email = normalizeEmail(user.email);
  void registerVerifiedEmailAccountCheck(email);
  const systemAdmin = isSystemAdminEmail(email);
  const existing = await getTeacherDirectoryEntry(user.uid);
  const pendingMeta = params.signupMeta || loadPendingSignupMeta(user.uid);

  const safeDisplayName = (
    pendingMeta?.displayName ||
    existing?.displayName ||
    user.displayName ||
    email.split('@')[0] ||
    'គ្រូបន្ទុកថ្នាក់'
  )
    .trim()
    .slice(0, 100);

  const safeStudentCount = Math.max(
    0,
    Math.min(
      500,
      Math.round(
        typeof params.localStudentCount === 'number'
          ? params.localStudentCount
          : existing?.studentCount || 0
      )
    )
  );

  // Check matching pending invite for this verified user
  const matchingInvite = await findPendingInviteForEmail(email);

  // Check Google invite-only restriction if this is a brand-new user without existing approval
  if (!systemAdmin && !existing && !matchingInvite && !params.hasExistingCloudGradebook) {
    const sec = await getSystemSecurityConfig();
    const usedGoogle = user.providerData?.some((p) => p.providerId === 'google.com');
    if (sec.restrictInvitedGoogleOnly && usedGoogle && !pendingMeta?.schoolCode) {
      return { entry: null, blockedByGoogleInvitePolicy: true };
    }
  }

  const path = `teacherDirectory/${user.uid}`;

  if (existing) {
    // If disabled by Admin, preserve disabled status
    if (existing.status === 'disabled' && !systemAdmin) {
      return { entry: existing };
    }

    // If non-disabled and has a matching invite, auto-activate and apply invited role/school
    if (matchingInvite && !systemAdmin) {
      try {
        const invitedRole: AppRole =
          matchingInvite.role === 'school_admin' ? 'school_admin' : 'teacher';
        const hasInviteSchool = Boolean(
          matchingInvite.schoolId || matchingInvite.schoolName
        );
        const nextSchoolId = matchingInvite.schoolId
          ? matchingInvite.schoolId
          : hasInviteSchool && matchingInvite.schoolName !== existing.schoolName
          ? ''
          : existing.schoolId;
        const nextSchoolName = matchingInvite.schoolName || existing.schoolName;
        const schoolChanged = Boolean(nextSchoolId && nextSchoolId !== existing.schoolId);
        const nextSchoolCode = schoolChanged ? '' : existing.schoolCode;
        const nextClassName = matchingInvite.className || existing.className;
        const batch = writeBatch(db);
        batch.update(doc(db, 'teacherDirectory', user.uid), {
          displayName: matchingInvite.fullName || safeDisplayName || existing.displayName,
          schoolId: nextSchoolId,
          schoolName: nextSchoolName,
          schoolCode: nextSchoolCode,
          className: nextClassName,
          role: invitedRole,
          status: 'active',
          emailVerified: true,
          inviteId: matchingInvite.id,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'teacherInvites', matchingInvite.id), {
          status: 'accepted',
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        clearPendingSignupMeta(user.uid);
        return {
          entry: {
            ...existing,
            displayName: matchingInvite.fullName || safeDisplayName || existing.displayName,
            schoolId: nextSchoolId,
            schoolName: nextSchoolName,
            schoolCode: nextSchoolCode,
            className: nextClassName,
            role: invitedRole,
            status: 'active',
            emailVerified: true,
            inviteId: matchingInvite.id,
            updatedAtMs: Date.now(),
          },
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }

    // Regular update of safe profile telemetry (keep role, status & Admin-assigned school intact)
    const nextRole: AppRole = systemAdmin ? 'system_admin' : existing.role;
    const nextStatus: AccountApprovalStatus = systemAdmin
      ? 'active'
      : existing.status;
    const localSchool = (params.localSettingsSchoolName || '').trim();
    const isPlaceholderLocalSchool = !localSchool || localSchool === 'សាលាបឋមសិក្សា';
    const existingSchoolName =
      existing.schoolName === 'សាលាបឋមសិក្សា' ? '' : existing.schoolName;
    const nextSchoolId = existing.schoolId || pendingMeta?.schoolId || '';
    const nextSchoolCode = existing.schoolCode || pendingMeta?.schoolCode || '';
    const nextSchoolName = (
      existingSchoolName ||
      pendingMeta?.schoolName ||
      (!isPlaceholderLocalSchool ? localSchool : '')
    )
      .trim()
      .slice(0, 150);
    const nextClassName = (
      existing.className ||
      params.localSettingsClassName ||
      ''
    )
      .trim()
      .slice(0, 100);

    try {
      await updateDoc(doc(db, 'teacherDirectory', user.uid), {
        displayName: existing.displayName || safeDisplayName,
        schoolId: nextSchoolId,
        schoolName: nextSchoolName,
        schoolCode: nextSchoolCode,
        className: nextClassName,
        ...(systemAdmin ? { role: nextRole, status: nextStatus } : {}),
        emailVerified: true,
        studentCount: safeStudentCount,
        updatedAt: serverTimestamp(),
      });
      clearPendingSignupMeta(user.uid);
      return {
        entry: {
          ...existing,
          displayName: existing.displayName || safeDisplayName,
          schoolId: nextSchoolId,
          schoolName: nextSchoolName,
          schoolCode: nextSchoolCode,
          className: nextClassName,
          role: nextRole,
          status: nextStatus,
          emailVerified: true,
          studentCount: safeStudentCount,
          updatedAtMs: Date.now(),
        },
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  // Create new directory record
  const resolvedRole: AppRole = systemAdmin
    ? 'system_admin'
    : matchingInvite?.role === 'school_admin'
    ? 'school_admin'
    : 'teacher';
  const resolvedStatus: AccountApprovalStatus =
    systemAdmin || matchingInvite || params.hasExistingCloudGradebook
      ? 'active'
      : 'pending';

  const resolvedSchoolId = matchingInvite?.schoolId || pendingMeta?.schoolId || '';
  const resolvedSchoolCode =
    matchingInvite?.schoolId && pendingMeta?.schoolId && matchingInvite.schoolId !== pendingMeta.schoolId
      ? ''
      : (pendingMeta?.schoolCode || '').trim().slice(0, 32);

  const payload = {
    uid: user.uid,
    displayName: (matchingInvite?.fullName || safeDisplayName).trim().slice(0, 100),
    email,
    schoolId: resolvedSchoolId,
    schoolName: (
      matchingInvite?.schoolName ||
      pendingMeta?.schoolName ||
      params.localSettingsSchoolName ||
      ''
    )
      .trim()
      .slice(0, 150),
    schoolCode: resolvedSchoolCode,
    className: (
      matchingInvite?.className ||
      params.localSettingsClassName ||
      ''
    )
      .trim()
      .slice(0, 100),
    role: resolvedRole,
    status: resolvedStatus,
    emailVerified: true,
    studentCount: safeStudentCount,
    inviteId: matchingInvite?.id || '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    if (matchingInvite) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'teacherDirectory', user.uid), payload);
      batch.update(doc(db, 'teacherInvites', matchingInvite.id), {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await setDoc(doc(db, 'teacherDirectory', user.uid), payload);
    }
    clearPendingSignupMeta(user.uid);

    return {
      entry: {
        uid: payload.uid,
        displayName: payload.displayName,
        email: payload.email,
        schoolId: payload.schoolId,
        schoolName: payload.schoolName,
        schoolCode: payload.schoolCode,
        className: payload.className,
        role: payload.role,
        status: payload.status,
        emailVerified: true,
        studentCount: payload.studentCount,
        inviteId: payload.inviteId,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listTeacherDirectory(): Promise<TeacherDirectoryEntry[]> {
  const path = 'teacherDirectory';
  try {
    const q = query(
      collection(db, 'teacherDirectory'),
      orderBy('updatedAt', 'desc')
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const raw = d.data();
      return {
        uid: String(raw.uid || d.id),
        displayName: String(raw.displayName || ''),
        email: String(raw.email || ''),
        schoolId: String(raw.schoolId || ''),
        schoolName: String(raw.schoolName || ''),
        schoolCode: String(raw.schoolCode || ''),
        className: String(raw.className || ''),
        role:
          raw.role === 'system_admin' || raw.role === 'school_admin'
            ? raw.role
            : 'teacher',
        status:
          raw.status === 'active' || raw.status === 'disabled'
            ? raw.status
            : 'pending',
        emailVerified: Boolean(raw.emailVerified),
        studentCount:
          typeof raw.studentCount === 'number' ? raw.studentCount : 0,
        inviteId: String(raw.inviteId || ''),
        createdAtMs: tsToMs(raw.createdAt),
        updatedAtMs: tsToMs(raw.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateTeacherDirectoryByAdmin(
  uid: string,
  patch: Partial<{
    displayName: string;
    schoolId: string;
    schoolName: string;
    schoolCode: string;
    className: string;
    role: AppRole;
    status: AccountApprovalStatus;
  }>
): Promise<void> {
  if (!isValidId(uid)) return;
  const path = `teacherDirectory/${uid}`;
  try {
    await updateDoc(doc(db, 'teacherDirectory', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeacherDirectoryByAdmin(uid: string): Promise<void> {
  if (!isValidId(uid)) return;
  const path = `teacherDirectory/${uid}`;
  try {
    await deleteDoc(doc(db, 'teacherDirectory', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Audit Logs ----------
export async function appendAuditLog(params: {
  actorUid: string;
  actorName: string;
  actorEmail?: string;
  action: string;
  targetLabel?: string;
  details?: string;
}): Promise<void> {
  if (!isValidId(params.actorUid)) return;
  const path = 'auditLogs';
  try {
    await addDoc(collection(db, 'auditLogs'), {
      actorUid: params.actorUid,
      actorName: (params.actorName || 'User').trim().slice(0, 100),
      actorEmail: normalizeEmail(params.actorEmail).slice(0, 150),
      action: params.action.trim().slice(0, 80),
      targetLabel: (params.targetLabel || '').trim().slice(0, 150),
      details: (params.details || '').trim().slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit logging
  }
}

export async function listAuditLogs(maxCount = 40): Promise<AuditLogEntry[]> {
  const path = 'auditLogs';
  try {
    const q = query(
      collection(db, 'auditLogs'),
      orderBy('createdAt', 'desc'),
      limit(Math.min(100, Math.max(1, maxCount)))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const raw = d.data();
      return {
        id: d.id,
        actorUid: String(raw.actorUid || ''),
        actorName: String(raw.actorName || ''),
        actorEmail: String(raw.actorEmail || ''),
        action: String(raw.action || ''),
        targetLabel: String(raw.targetLabel || ''),
        details: String(raw.details || ''),
        createdAtMs: tsToMs(raw.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
