import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AttendanceByMonth,
  AttendanceMark,
  ClassSettings,
  DEFAULT_ACADEMIC_YEAR,
  Gender,
  MonthlyScoresByMonth,
  ScoreMap,
  Student,
  getMonthKey,
  normalizeAcademicYearString,
} from '../types/gradebook';

export type StudentAttendanceByMonth = Record<string, Record<number, AttendanceMark>>;
export type StudentMonthlyScoresByMonth = Record<
  string,
  Record<string, number | undefined>
>;
import {
  computeLetterGrade,
  computeMonthlyResults,
  computeStudentAttendanceSummary,
  getDaysInMonth,
} from '../utils/calculations';
import {
  SchoolRecord,
  TeacherDirectoryEntry,
  TeacherInvite,
  createSchool,
  listSchools,
  lookupSchoolByCode,
  sanitizeSchoolCode,
  updateTeacherDirectoryByAdmin,
} from './adminPortal';
import { db, handleFirestoreError, OperationType } from './firebase';
import { LoadedCloudGradebook } from './gradebookCloud';
import { createAnnouncement } from './notifications';
import { StudentPhotosMap } from './studentPhotos';

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const DATA_IMAGE_REGEX = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

function isValidId(id?: string | null): id is string {
  return Boolean(id && id.length >= 1 && id.length <= 128 && ID_REGEX.test(id));
}

function tsToMs(val: unknown): number {
  return val instanceof Timestamp ? val.toMillis() : Date.now();
}

export interface SchoolClassRecord {
  id: string;
  schoolId: string;
  name: string;
  gradeLevel: number;
  academicYear: string;
  shift: string;
  teacherUid: string;
  teacherName: string;
  status: 'active' | 'closed';
  createdByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SchoolStudentRecord {
  id: string;
  schoolId: string;
  classId: string;
  name: string;
  gender: Gender;
  dob: string;
  studentCode: string;
  guardianName: string;
  guardianPhone: string;
  photoDataUrl: string;
  archived: boolean;
  archivedAtMs?: number;
  carriedAttendanceByMonth?: StudentAttendanceByMonth;
  carriedMonthlyScoresByMonth?: StudentMonthlyScoresByMonth;
  createdByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type SchoolTaskType =
  | 'attendance'
  | 'scores'
  | 'report'
  | 'meeting'
  | 'other';

export type SchoolTaskTargetScope = 'all' | 'byClass' | 'selectTeachers';

export interface SchoolTaskRecord {
  id: string;
  schoolId: string;
  title: string;
  taskType: SchoolTaskType;
  targetScope: SchoolTaskTargetScope;
  targetGrades: number[];
  targetTeacherUids: string[];
  dueDate: string; // YYYY-MM-DD
  dueTime: string; // HH:MM
  description: string;
  notifyImmediately: boolean;
  remindBefore1Day: boolean;
  completedTeacherUids: string[];
  status: 'active' | 'completed';
  createdByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TeacherGradebookSnapshot {
  uid: string;
  gradebook: LoadedCloudGradebook | null;
  photos: StudentPhotosMap;
}

export interface ResolvedClassStudent {
  id: string;
  source: 'principal' | 'teacher_gradebook';
  principalRecord?: SchoolStudentRecord;
  teacherUid?: string;
  classId: string;
  className: string;
  name: string;
  gender: Gender;
  dob: string;
  studentCode: string;
  guardianName: string;
  guardianPhone: string;
  photoDataUrl: string;
  averageScore: number | null;
  letterGrade: string | null;
  todayAttendance: AttendanceMark;
  monthPresentCount: number;
  monthExcusedCount: number;
  monthUnexcusedCount: number;
  scoreMap: Record<string, number>;
  attendanceByMonth: StudentAttendanceByMonth;
  monthlyScoresByMonth: StudentMonthlyScoresByMonth;
}

export interface ResolvedClassSummary {
  classRecord: SchoolClassRecord;
  teacher: TeacherDirectoryEntry | null;
  students: ResolvedClassStudent[];
  totalStudents: number;
  femaleStudents: number;
  maleStudents: number;
  todayAttendanceRecorded: boolean;
  todayPresentCount: number;
  todayExcusedCount: number;
  todayUnexcusedCount: number;
  todayPresentPercent: number;
  scoredStudentCount: number;
  classAverageScore: number | null;
  activeAttendanceMonthKey: string;
  activeScoresMonthKey: string;
  gradebookSettings: ClassSettings | null;
}

export interface ResolvedTeacherRow {
  entry: TeacherDirectoryEntry;
  assignedClasses: SchoolClassRecord[];
  primaryClassName: string;
  attendanceRecordedToday: boolean;
  scoresEnteredThisMonth: boolean;
  studentCount: number;
}

export function inferGradeLevelFromClassName(className: string): number {
  const normalized = className
    .replace(/[០]/g, '0')
    .replace(/[១]/g, '1')
    .replace(/[២]/g, '2')
    .replace(/[៣]/g, '3')
    .replace(/[៤]/g, '4')
    .replace(/[៥]/g, '5')
    .replace(/[៦]/g, '6')
    .replace(/[៧]/g, '7')
    .replace(/[៨]/g, '8')
    .replace(/[៩]/g, '9');
  const match = normalized.match(/\b([1-9]|1[0-2])\b|ទី\s*([1-9]|1[0-2])/);
  if (match) {
    const val = Number(match[1] || match[2]);
    if (val >= 1 && val <= 12) return val;
  }
  return 1;
}

export function isSameCalendarDay(ms: number, refDate: Date = new Date()): boolean {
  if (!ms) return false;
  const d = new Date(ms);
  return (
    d.getFullYear() === refDate.getFullYear() &&
    d.getMonth() === refDate.getMonth() &&
    d.getDate() === refDate.getDate()
  );
}

// ---------- Schools Resolution ----------

export async function loadManagedSchoolsForPrincipal(params: {
  uid: string;
  isSystemAdmin: boolean;
  directorySchoolId?: string;
  directorySchoolCode?: string;
  directorySchoolName?: string;
}): Promise<SchoolRecord[]> {
  if (params.isSystemAdmin) {
    return listSchools();
  }
  const results: SchoolRecord[] = [];
  const fetchSchoolById = async (targetSchoolId: string): Promise<SchoolRecord | null> => {
    if (!isValidId(targetSchoolId)) return null;
    const path = `schools/${targetSchoolId}`;
    try {
      const snap = await getDoc(doc(db, 'schools', targetSchoolId));
      if (!snap.exists()) return null;
      const raw = snap.data();
      return {
        id: snap.id,
        name: String(raw.name || ''),
        code: String(raw.code || ''),
        classes: Array.isArray(raw.classes) ? raw.classes.map((c) => String(c)) : [],
        createdByUid: String(raw.createdByUid || ''),
        createdAtMs: tsToMs(raw.createdAt),
        updatedAtMs: tsToMs(raw.updatedAt),
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  };

  if (isValidId(params.directorySchoolId)) {
    const direct = await fetchSchoolById(params.directorySchoolId);
    if (direct) results.push(direct);
  }

  if (results.length === 0 && params.directorySchoolCode) {
    try {
      const codeInfo = await lookupSchoolByCode(params.directorySchoolCode);
      if (codeInfo?.schoolId) {
        const byCode = await fetchSchoolById(codeInfo.schoolId);
        if (byCode) results.push(byCode);
      }
    } catch {
      // ignore if lookup fails
    }
  }

  if (results.length === 0 && isValidId(params.uid)) {
    try {
      const q = query(
        collection(db, 'schools'),
        where('createdByUid', '==', params.uid),
        limit(20)
      );
      const snap = await getDocs(q);
      const owned: SchoolRecord[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          name: String(raw.name || ''),
          code: String(raw.code || ''),
          classes: Array.isArray(raw.classes) ? raw.classes.map((c) => String(c)) : [],
          createdByUid: String(raw.createdByUid || ''),
          createdAtMs: tsToMs(raw.createdAt),
          updatedAtMs: tsToMs(raw.updatedAt),
        };
      });
      const expectedName = (params.directorySchoolName || '').trim().toLowerCase();
      if (expectedName) {
        const matchedByName = owned.filter(
          (s) => s.name.trim().toLowerCase() === expectedName
        );
        results.push(...matchedByName);
      } else {
        results.push(...owned);
      }
    } catch {
      // ignore if empty
    }
  }
  return results;
}

export async function createPrincipalSchoolAndBind(params: {
  uid: string;
  schoolName: string;
  schoolCode: string;
}): Promise<SchoolRecord> {
  const created = await createSchool({
    adminUid: params.uid,
    name: params.schoolName,
    code: params.schoolCode,
    classes: [],
  });
  await updateTeacherDirectoryByAdmin(params.uid, {
    schoolId: created.id,
    schoolName: created.name,
    schoolCode: created.code,
  });
  return created;
}

// ---------- Teachers & Invites in School ----------

function mapTeacherDoc(d: { id: string; data: () => Record<string, unknown> }): TeacherDirectoryEntry {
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
        : ('teacher' as const),
    status:
      raw.status === 'active' || raw.status === 'disabled'
        ? raw.status
        : ('pending' as const),
    emailVerified: Boolean(raw.emailVerified),
    studentCount: typeof raw.studentCount === 'number' ? raw.studentCount : 0,
    inviteId: String(raw.inviteId || ''),
    createdAtMs: tsToMs(raw.createdAt),
    updatedAtMs: tsToMs(raw.updatedAt),
  };
}

export async function listSchoolTeachers(
  schoolId: string,
  schoolCode?: string
): Promise<TeacherDirectoryEntry[]> {
  if (!isValidId(schoolId)) return [];
  const path = 'teacherDirectory';
  try {
    const byIdQuery = query(
      collection(db, 'teacherDirectory'),
      where('schoolId', '==', schoolId),
      limit(200)
    );
    const cleanCode = sanitizeSchoolCode(schoolCode || '');
    const [byIdSnap, byCodeSnap] = await Promise.all([
      getDocs(byIdQuery),
      cleanCode.length >= 2
        ? getDocs(
            query(
              collection(db, 'teacherDirectory'),
              where('schoolCode', '==', cleanCode),
              limit(200)
            )
          ).catch(() => null)
        : Promise.resolve(null),
    ]);

    const merged = new Map<string, TeacherDirectoryEntry>();
    for (const d of byIdSnap.docs) {
      const mapped = mapTeacherDoc(d);
      merged.set(mapped.uid, mapped);
    }
    if (byCodeSnap) {
      for (const d of byCodeSnap.docs) {
        const mapped = mapTeacherDoc(d);
        if (!merged.has(mapped.uid)) {
          merged.set(mapped.uid, mapped);
        }
      }
    }

    return Array.from(merged.values()).sort((a, b) =>
      a.displayName.localeCompare(b.displayName, 'km')
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listSchoolInvites(
  schoolId: string
): Promise<TeacherInvite[]> {
  if (!isValidId(schoolId)) return [];
  const path = 'teacherInvites';
  try {
    const q = query(
      collection(db, 'teacherInvites'),
      where('schoolId', '==', schoolId),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          fullName: String(raw.fullName || ''),
          email: String(raw.email || ''),
          schoolId: String(raw.schoolId || ''),
          schoolName: String(raw.schoolName || ''),
          className: String(raw.className || ''),
          role:
            raw.role === 'school_admin'
              ? ('school_admin' as const)
              : ('teacher' as const),
          status:
            raw.status === 'accepted' || raw.status === 'revoked'
              ? (raw.status as 'accepted' | 'revoked')
              : ('pending' as const),
          invitedByUid: String(raw.invitedByUid || ''),
          sentCount: typeof raw.sentCount === 'number' ? raw.sentCount : 1,
          createdAtMs: tsToMs(raw.createdAt),
          updatedAtMs: tsToMs(raw.updatedAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function approveAndBindTeacherToSchool(params: {
  teacherUid: string;
  school: SchoolRecord;
  className?: string;
}): Promise<void> {
  if (!isValidId(params.teacherUid) || !isValidId(params.school.id)) return;
  const path = `teacherDirectory/${params.teacherUid}`;
  const patch: Record<string, unknown> = {
    schoolId: params.school.id,
    schoolName: params.school.name,
    schoolCode: params.school.code,
    status: 'active',
    updatedAt: serverTimestamp(),
  };
  if (typeof params.className === 'string' && params.className.trim()) {
    patch.className = params.className.trim().slice(0, 100);
  }
  try {
    await updateDoc(doc(db, 'teacherDirectory', params.teacherUid), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function pullSchoolTeachersToPrincipal(params: {
  school: SchoolRecord;
  teachers: TeacherDirectoryEntry[];
}): Promise<{ approvedCount: number; boundCount: number }> {
  let approvedCount = 0;
  let boundCount = 0;
  const candidates = params.teachers.filter(
    (t) =>
      t.role === 'teacher' &&
      t.status !== 'disabled' &&
      (t.status === 'pending' ||
        t.schoolId !== params.school.id ||
        t.schoolCode !== params.school.code ||
        t.schoolName !== params.school.name)
  );
  for (const t of candidates) {
    const wasPending = t.status === 'pending';
    const wasUnlinked = t.schoolId !== params.school.id;
    await approveAndBindTeacherToSchool({
      teacherUid: t.uid,
      school: params.school,
    });
    if (wasPending) approvedCount++;
    if (wasUnlinked) boundCount++;
  }
  return { approvedCount, boundCount };
}

const TEACHER_PHOTOS_CACHE_TTL_MS = 5 * 60 * 1000;
const teacherPhotosCache = new Map<
  string,
  { photos: StudentPhotosMap; fetchedAtMs: number }
>();

export function clearTeacherPhotosCache(): void {
  teacherPhotosCache.clear();
}

export async function loadTeacherStudentPhotos(
  teacherUid: string,
  forceRefresh = false
): Promise<StudentPhotosMap> {
  if (!isValidId(teacherUid)) return {};
  const cached = teacherPhotosCache.get(teacherUid);
  if (
    !forceRefresh &&
    cached &&
    Date.now() - cached.fetchedAtMs < TEACHER_PHOTOS_CACHE_TTL_MS
  ) {
    return cached.photos;
  }
  try {
    const pSnap = await getDocs(
      query(
        collection(db, 'users', teacherUid, 'studentPhotos'),
        where('userId', '==', teacherUid),
        limit(200)
      )
    );
    const map: StudentPhotosMap = {};
    for (const d of pSnap.docs) {
      const raw = d.data();
      if (typeof raw.photoDataUrl === 'string' && raw.photoDataUrl) {
        map[d.id] = raw.photoDataUrl;
      }
    }
    if (teacherPhotosCache.size >= 30) {
      const oldestKey = teacherPhotosCache.keys().next().value;
      if (oldestKey) teacherPhotosCache.delete(oldestKey);
    }
    teacherPhotosCache.set(teacherUid, { photos: map, fetchedAtMs: Date.now() });
    return map;
  } catch {
    return cached?.photos || {};
  }
}

export async function loadTeacherGradebookSnapshots(
  teacherUids: string[],
  options?: { includePhotos?: boolean }
): Promise<Record<string, TeacherGradebookSnapshot>> {
  const unique = Array.from(new Set(teacherUids.filter((u) => isValidId(u))));
  const includePhotos = options?.includePhotos === true;
  const out: Record<string, TeacherGradebookSnapshot> = {};
  await Promise.all(
    unique.map(async (uid) => {
      let gradebook: LoadedCloudGradebook | null = null;
      let photos: StudentPhotosMap = teacherPhotosCache.get(uid)?.photos || {};
      try {
        const gbSnap = await getDoc(doc(db, 'users', uid, 'gradebooks', 'default'));
        if (gbSnap.exists()) {
          const raw = gbSnap.data();
          gradebook = {
            settings: raw.settings as ClassSettings,
            students: Array.isArray(raw.students) ? (raw.students as Student[]) : [],
            attendanceByMonth: (raw.attendanceByMonth || {}) as AttendanceByMonth,
            attendanceReasonsByMonth: raw.attendanceReasonsByMonth || {},
            monthlyScoresByMonth: (raw.monthlyScoresByMonth || {}) as MonthlyScoresByMonth,
            competencyRubricsByMonth: raw.competencyRubricsByMonth || {},
            semesterScoresByTerm: raw.semesterScoresByTerm || {},
            competencyRubricsByTerm: raw.competencyRubricsByTerm || {},
            domainGradesByTerm: raw.domainGradesByTerm || {},
            remarks: raw.remarks || {},
            activeSheet: raw.activeSheet || null,
            updatedAtMs: tsToMs(raw.updatedAt),
          };
        }
      } catch {
        // Teacher may not have created gradebook yet or access temporarily unavailable
      }
      if (includePhotos) {
        photos = await loadTeacherStudentPhotos(uid);
      }
      out[uid] = { uid, gradebook, photos };
    })
  );
  return out;
}

// ---------- School Classes CRUD ----------

export async function listSchoolClasses(
  schoolId: string
): Promise<SchoolClassRecord[]> {
  if (!isValidId(schoolId)) return [];
  const path = `schools/${schoolId}/schoolClasses`;
  try {
    const q = query(
      collection(db, 'schools', schoolId, 'schoolClasses'),
      where('schoolId', '==', schoolId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          schoolId: String(raw.schoolId || schoolId),
          name: String(raw.name || ''),
          gradeLevel: typeof raw.gradeLevel === 'number' ? raw.gradeLevel : 1,
          academicYear: String(raw.academicYear || DEFAULT_ACADEMIC_YEAR),
          shift: String(raw.shift || 'វេនព្រឹក 07:00 - 11:00'),
          teacherUid: String(raw.teacherUid || ''),
          teacherName: String(raw.teacherName || ''),
          status: raw.status === 'closed' ? ('closed' as const) : ('active' as const),
          createdByUid: String(raw.createdByUid || ''),
          createdAtMs: tsToMs(raw.createdAt),
          updatedAtMs: tsToMs(raw.updatedAt),
        };
      })
      .sort(
        (a, b) =>
          a.gradeLevel - b.gradeLevel || a.name.localeCompare(b.name, 'km')
      );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createSchoolClass(params: {
  schoolId: string;
  name: string;
  gradeLevel: number;
  academicYear: string;
  shift: string;
  teacherUid?: string;
  teacherName?: string;
  createdByUid: string;
}): Promise<SchoolClassRecord> {
  if (!isValidId(params.schoolId) || !isValidId(params.createdByUid)) {
    throw new Error('ព័ត៌មានសាលារៀនមិនត្រឹមត្រូវទេ។');
  }
  const cleanName = params.name.trim().slice(0, 100);
  if (!cleanName) throw new Error('សូមបញ្ចូលឈ្មោះថ្នាក់រៀន។');

  const gradeLevel = Math.min(12, Math.max(1, Math.round(params.gradeLevel || 1)));
  const academicYear = normalizeAcademicYearString(
    params.academicYear || DEFAULT_ACADEMIC_YEAR
  ).slice(0, 30);
  const shift = params.shift.trim().slice(0, 100) || 'វេនព្រឹក 07:00 - 11:00';
  const teacherUid =
    params.teacherUid && isValidId(params.teacherUid) ? params.teacherUid : '';
  const teacherName = (params.teacherName || '').trim().slice(0, 100);

  const classRef = doc(collection(db, 'schools', params.schoolId, 'schoolClasses'));
  const path = `schools/${params.schoolId}/schoolClasses/${classRef.id}`;
  try {
    await setDoc(classRef, {
      schoolId: params.schoolId,
      name: cleanName,
      gradeLevel,
      academicYear,
      shift,
      teacherUid,
      teacherName,
      status: 'active',
      createdByUid: params.createdByUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      id: classRef.id,
      schoolId: params.schoolId,
      name: cleanName,
      gradeLevel,
      academicYear,
      shift,
      teacherUid,
      teacherName,
      status: 'active',
      createdByUid: params.createdByUid,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSchoolClass(
  schoolId: string,
  classId: string,
  patch: Partial<{
    name: string;
    gradeLevel: number;
    academicYear: string;
    shift: string;
    teacherUid: string;
    teacherName: string;
    status: 'active' | 'closed';
  }>
): Promise<void> {
  if (!isValidId(schoolId) || !isValidId(classId)) return;
  const path = `schools/${schoolId}/schoolClasses/${classId}`;
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.name === 'string') {
    const cleanName = patch.name.trim().slice(0, 100);
    if (!cleanName) throw new Error('សូមបញ្ចូលឈ្មោះថ្នាក់រៀន។');
    cleanPatch.name = cleanName;
  }
  if (typeof patch.gradeLevel === 'number') {
    cleanPatch.gradeLevel = Math.min(12, Math.max(1, Math.round(patch.gradeLevel)));
  }
  if (typeof patch.academicYear === 'string') {
    cleanPatch.academicYear = normalizeAcademicYearString(patch.academicYear).slice(0, 30);
  }
  if (typeof patch.shift === 'string') {
    cleanPatch.shift = patch.shift.trim().slice(0, 100);
  }
  if (typeof patch.teacherUid === 'string') {
    cleanPatch.teacherUid = isValidId(patch.teacherUid) ? patch.teacherUid : '';
  }
  if (typeof patch.teacherName === 'string') {
    cleanPatch.teacherName = patch.teacherName.trim().slice(0, 100);
  }
  if (patch.status === 'active' || patch.status === 'closed') {
    cleanPatch.status = patch.status;
  }

  try {
    await updateDoc(doc(db, 'schools', schoolId, 'schoolClasses', classId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSchoolClass(
  schoolId: string,
  classId: string
): Promise<void> {
  if (!isValidId(schoolId) || !isValidId(classId)) return;
  const path = `schools/${schoolId}/schoolClasses/${classId}`;
  try {
    await deleteDoc(doc(db, 'schools', schoolId, 'schoolClasses', classId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------- School Students CRUD ----------

export async function listSchoolStudents(
  schoolId: string
): Promise<SchoolStudentRecord[]> {
  if (!isValidId(schoolId)) return [];
  const path = `schools/${schoolId}/schoolStudents`;
  try {
    const q = query(
      collection(db, 'schools', schoolId, 'schoolStudents'),
      where('schoolId', '==', schoolId),
      limit(500)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          schoolId: String(raw.schoolId || schoolId),
          classId: String(raw.classId || ''),
          name: String(raw.name || ''),
          gender: raw.gender === 'ស្រី' ? ('ស្រី' as const) : ('ប្រុស' as const),
          dob: String(raw.dob || ''),
          studentCode: String(raw.studentCode || ''),
          guardianName: String(raw.guardianName || ''),
          guardianPhone: String(raw.guardianPhone || ''),
          photoDataUrl: String(raw.photoDataUrl || ''),
          archived: Boolean(raw.archived),
          archivedAtMs:
            typeof raw.archivedAtMs === 'number' ? raw.archivedAtMs : undefined,
          carriedAttendanceByMonth:
            (raw.carriedAttendanceByMonth as StudentAttendanceByMonth | undefined) ||
            undefined,
          carriedMonthlyScoresByMonth:
            (raw.carriedMonthlyScoresByMonth as StudentMonthlyScoresByMonth | undefined) ||
            undefined,
          createdByUid: String(raw.createdByUid || ''),
          createdAtMs: tsToMs(raw.createdAt),
          updatedAtMs: tsToMs(raw.updatedAt),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'km'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

function sanitizePhotoUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= 45000 && DATA_IMAGE_REGEX.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export async function createSchoolStudent(params: {
  schoolId: string;
  classId: string;
  name: string;
  gender: Gender;
  dob?: string;
  studentCode?: string;
  guardianName?: string;
  guardianPhone?: string;
  photoDataUrl?: string;
  createdByUid: string;
  customId?: string;
  carriedAttendanceByMonth?: StudentAttendanceByMonth;
  carriedMonthlyScoresByMonth?: StudentMonthlyScoresByMonth;
}): Promise<SchoolStudentRecord> {
  if (
    !isValidId(params.schoolId) ||
    !isValidId(params.classId) ||
    !isValidId(params.createdByUid)
  ) {
    throw new Error('ព័ត៌មានថ្នាក់ ឬសាលារៀនមិនត្រឹមត្រូវទេ។');
  }
  const cleanName = params.name.trim().slice(0, 100);
  if (!cleanName) throw new Error('សូមបញ្ចូលឈ្មោះពេញសិស្ស។');

  const stuRef =
    params.customId && isValidId(params.customId)
      ? doc(db, 'schools', params.schoolId, 'schoolStudents', params.customId)
      : doc(collection(db, 'schools', params.schoolId, 'schoolStudents'));
  const path = `schools/${params.schoolId}/schoolStudents/${stuRef.id}`;

  const photoDataUrl = sanitizePhotoUrl(params.photoDataUrl);
  const gender: Gender = params.gender === 'ស្រី' ? 'ស្រី' : 'ប្រុស';
  const dob = (params.dob || '').trim().slice(0, 32);
  const studentCode = (params.studentCode || '').trim().slice(0, 40);
  const guardianName = (params.guardianName || '').trim().slice(0, 100);
  const guardianPhone = (params.guardianPhone || '').trim().slice(0, 40);

  const payload: Record<string, unknown> = {
    schoolId: params.schoolId,
    classId: params.classId,
    name: cleanName,
    gender,
    dob,
    studentCode,
    guardianName,
    guardianPhone,
    photoDataUrl,
    archived: false,
    createdByUid: params.createdByUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (
    params.carriedAttendanceByMonth &&
    Object.keys(params.carriedAttendanceByMonth).length > 0
  ) {
    payload.carriedAttendanceByMonth = params.carriedAttendanceByMonth;
  }
  if (
    params.carriedMonthlyScoresByMonth &&
    Object.keys(params.carriedMonthlyScoresByMonth).length > 0
  ) {
    payload.carriedMonthlyScoresByMonth = params.carriedMonthlyScoresByMonth;
  }

  try {
    await setDoc(stuRef, payload);
    const now = Date.now();
    return {
      id: stuRef.id,
      schoolId: params.schoolId,
      classId: params.classId,
      name: cleanName,
      gender,
      dob,
      studentCode,
      guardianName,
      guardianPhone,
      photoDataUrl,
      archived: false,
      carriedAttendanceByMonth: params.carriedAttendanceByMonth,
      carriedMonthlyScoresByMonth: params.carriedMonthlyScoresByMonth,
      createdByUid: params.createdByUid,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSchoolStudent(
  schoolId: string,
  studentId: string,
  patch: Partial<{
    classId: string;
    name: string;
    gender: Gender;
    dob: string;
    studentCode: string;
    guardianName: string;
    guardianPhone: string;
    photoDataUrl: string;
    archived: boolean;
    archivedAtMs: number;
    carriedAttendanceByMonth: StudentAttendanceByMonth;
    carriedMonthlyScoresByMonth: StudentMonthlyScoresByMonth;
  }>
): Promise<void> {
  if (!isValidId(schoolId) || !isValidId(studentId)) return;
  const path = `schools/${schoolId}/schoolStudents/${studentId}`;
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof patch.classId === 'string' && isValidId(patch.classId)) {
    cleanPatch.classId = patch.classId;
  }
  if (typeof patch.name === 'string') {
    const cleanName = patch.name.trim().slice(0, 100);
    if (!cleanName) throw new Error('សូមបញ្ចូលឈ្មោះសិស្ស។');
    cleanPatch.name = cleanName;
  }
  if (patch.gender === 'ប្រុស' || patch.gender === 'ស្រី') {
    cleanPatch.gender = patch.gender;
  }
  if (typeof patch.dob === 'string') {
    cleanPatch.dob = patch.dob.trim().slice(0, 32);
  }
  if (typeof patch.studentCode === 'string') {
    cleanPatch.studentCode = patch.studentCode.trim().slice(0, 40);
  }
  if (typeof patch.guardianName === 'string') {
    cleanPatch.guardianName = patch.guardianName.trim().slice(0, 100);
  }
  if (typeof patch.guardianPhone === 'string') {
    cleanPatch.guardianPhone = patch.guardianPhone.trim().slice(0, 40);
  }
  if (typeof patch.photoDataUrl === 'string') {
    cleanPatch.photoDataUrl = sanitizePhotoUrl(patch.photoDataUrl);
  }
  if (typeof patch.archived === 'boolean') {
    cleanPatch.archived = patch.archived;
  }
  if (typeof patch.archivedAtMs === 'number' && patch.archivedAtMs >= 0) {
    cleanPatch.archivedAtMs = Math.round(patch.archivedAtMs);
  }
  if (patch.carriedAttendanceByMonth !== undefined) {
    cleanPatch.carriedAttendanceByMonth = patch.carriedAttendanceByMonth;
  }
  if (patch.carriedMonthlyScoresByMonth !== undefined) {
    cleanPatch.carriedMonthlyScoresByMonth = patch.carriedMonthlyScoresByMonth;
  }

  try {
    await updateDoc(doc(db, 'schools', schoolId, 'schoolStudents', studentId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSchoolStudent(
  schoolId: string,
  studentId: string
): Promise<void> {
  if (!isValidId(schoolId) || !isValidId(studentId)) return;
  const path = `schools/${schoolId}/schoolStudents/${studentId}`;
  try {
    await deleteDoc(doc(db, 'schools', schoolId, 'schoolStudents', studentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------- School Tasks CRUD ----------

export async function listSchoolTasks(
  schoolId: string
): Promise<SchoolTaskRecord[]> {
  if (!isValidId(schoolId)) return [];
  const path = `schools/${schoolId}/tasks`;
  try {
    const q = query(
      collection(db, 'schools', schoolId, 'tasks'),
      where('schoolId', '==', schoolId),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const raw = d.data();
        const taskType: SchoolTaskType =
          raw.taskType === 'attendance' ||
          raw.taskType === 'scores' ||
          raw.taskType === 'report' ||
          raw.taskType === 'meeting'
            ? raw.taskType
            : 'other';
        const targetScope: SchoolTaskTargetScope =
          raw.targetScope === 'byClass' || raw.targetScope === 'selectTeachers'
            ? raw.targetScope
            : 'all';

        return {
          id: d.id,
          schoolId: String(raw.schoolId || schoolId),
          title: String(raw.title || ''),
          taskType,
          targetScope,
          targetGrades: Array.isArray(raw.targetGrades)
            ? raw.targetGrades
                .map((g) => Number(g))
                .filter((g) => Number.isFinite(g) && g >= 1 && g <= 12)
            : [],
          targetTeacherUids: Array.isArray(raw.targetTeacherUids)
            ? raw.targetTeacherUids.map((u) => String(u)).filter(Boolean)
            : [],
          dueDate: String(raw.dueDate || ''),
          dueTime: String(raw.dueTime || '17:00'),
          description: String(raw.description || ''),
          notifyImmediately: Boolean(raw.notifyImmediately),
          remindBefore1Day: Boolean(raw.remindBefore1Day),
          completedTeacherUids: Array.isArray(raw.completedTeacherUids)
            ? raw.completedTeacherUids.map((u) => String(u)).filter(Boolean)
            : [],
          status: raw.status === 'completed' ? ('completed' as const) : ('active' as const),
          createdByUid: String(raw.createdByUid || ''),
          createdAtMs: tsToMs(raw.createdAt),
          updatedAtMs: tsToMs(raw.updatedAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createSchoolTask(params: {
  schoolId: string;
  title: string;
  taskType: SchoolTaskType;
  targetScope: SchoolTaskTargetScope;
  targetGrades: number[];
  targetTeacherUids: string[];
  dueDate: string;
  dueTime: string;
  description: string;
  notifyImmediately: boolean;
  remindBefore1Day: boolean;
  createdByUid: string;
  senderName: string;
  resolvedTargetTeachers: TeacherDirectoryEntry[];
}): Promise<SchoolTaskRecord> {
  if (!isValidId(params.schoolId) || !isValidId(params.createdByUid)) {
    throw new Error('ព័ត៌មានសាលារៀនមិនត្រឹមត្រូវទេ។');
  }
  const cleanTitle = params.title.trim().slice(0, 150);
  if (!cleanTitle) throw new Error('សូមបញ្ចូលចំណងជើងការងារ។');

  const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(params.dueDate)
    ? params.dueDate
    : new Date().toISOString().slice(0, 10);
  const dueTime = /^\d{2}:\d{2}$/.test(params.dueTime) ? params.dueTime : '17:00';

  const cleanGrades = Array.from(
    new Set(
      params.targetGrades
        .map((g) => Math.round(Number(g)))
        .filter((g) => g >= 1 && g <= 12)
    )
  ).slice(0, 12);
  const cleanUids = Array.from(
    new Set(params.targetTeacherUids.filter((u) => isValidId(u)))
  ).slice(0, 200);
  const cleanDesc = params.description.trim().slice(0, 1000);

  const taskRef = doc(collection(db, 'schools', params.schoolId, 'tasks'));
  const path = `schools/${params.schoolId}/tasks/${taskRef.id}`;

  try {
    await setDoc(taskRef, {
      schoolId: params.schoolId,
      title: cleanTitle,
      taskType: params.taskType,
      targetScope: params.targetScope,
      targetGrades: cleanGrades,
      targetTeacherUids: cleanUids,
      dueDate,
      dueTime,
      description: cleanDesc,
      notifyImmediately: Boolean(params.notifyImmediately),
      remindBefore1Day: Boolean(params.remindBefore1Day),
      completedTeacherUids: [],
      status: 'active',
      createdByUid: params.createdByUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (params.notifyImmediately) {
      const msg = [
        cleanDesc || 'មានការងារថ្មីដែលលោកគ្រូនាយកបានចាត់ជូន។',
        `ថ្ងៃកំណត់៖ ${dueDate} ម៉ោង ${dueTime}`,
      ].join('\n');

      if (params.targetScope === 'all') {
        void createAnnouncement({
          title: `ការងារថ្មី៖ ${cleanTitle}`,
          message: msg,
          priority: 'important',
          targetScope: 'all',
          senderUid: params.createdByUid,
          senderName: params.senderName,
        }).catch(() => {});
      } else {
        for (const teacher of params.resolvedTargetTeachers.slice(0, 40)) {
          void createAnnouncement({
            title: `ការងារថ្មី៖ ${cleanTitle}`,
            message: msg,
            priority: 'important',
            targetScope: 'user',
            targetUid: teacher.uid,
            targetName: teacher.displayName,
            senderUid: params.createdByUid,
            senderName: params.senderName,
          }).catch(() => {});
        }
      }
    }

    const now = Date.now();
    return {
      id: taskRef.id,
      schoolId: params.schoolId,
      title: cleanTitle,
      taskType: params.taskType,
      targetScope: params.targetScope,
      targetGrades: cleanGrades,
      targetTeacherUids: cleanUids,
      dueDate,
      dueTime,
      description: cleanDesc,
      notifyImmediately: Boolean(params.notifyImmediately),
      remindBefore1Day: Boolean(params.remindBefore1Day),
      completedTeacherUids: [],
      status: 'active',
      createdByUid: params.createdByUid,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSchoolTaskProgress(
  schoolId: string,
  taskId: string,
  patch: Partial<{
    completedTeacherUids: string[];
    status: 'active' | 'completed';
  }>
): Promise<void> {
  if (!isValidId(schoolId) || !isValidId(taskId)) return;
  const path = `schools/${schoolId}/tasks/${taskId}`;
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (Array.isArray(patch.completedTeacherUids)) {
    cleanPatch.completedTeacherUids = Array.from(
      new Set(patch.completedTeacherUids.filter((u) => isValidId(u)))
    ).slice(0, 200);
  }
  if (patch.status === 'active' || patch.status === 'completed') {
    cleanPatch.status = patch.status;
  }
  try {
    await updateDoc(doc(db, 'schools', schoolId, 'tasks', taskId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSchoolTask(
  schoolId: string,
  taskId: string
): Promise<void> {
  if (!isValidId(schoolId) || !isValidId(taskId)) return;
  const path = `schools/${schoolId}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'schools', schoolId, 'tasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------- Aggregation Helpers (No Mock Data — 100% Real Sync) ----------

function resolveLatestMonthKey(
  mapKeys: string[],
  fallbackKey: string
): string {
  if (mapKeys.includes(fallbackKey)) return fallbackKey;
  if (mapKeys.length === 0) return fallbackKey;
  const sorted = [...mapKeys].sort();
  return sorted[sorted.length - 1];
}

export function buildResolvedClassSummaries(params: {
  classes: SchoolClassRecord[];
  principalStudents: SchoolStudentRecord[];
  teachers: TeacherDirectoryEntry[];
  gradebooksByTeacher: Record<string, TeacherGradebookSnapshot>;
  now?: Date;
}): {
  classSummaries: ResolvedClassSummary[];
  teacherRows: ResolvedTeacherRow[];
  allStudents: ResolvedClassStudent[];
} {
  const now = params.now || new Date();
  const todayMonthKey = getMonthKey(now.getFullYear(), now.getMonth() + 1);
  const todayDay = now.getDate();

  const teacherByUid = new Map<string, TeacherDirectoryEntry>();
  for (const t of params.teachers) {
    teacherByUid.set(t.uid, t);
  }

  const principalStudentsByClass = new Map<string, SchoolStudentRecord[]>();
  const principalByTeacherStuId = new Map<string, SchoolStudentRecord>();
  for (const ps of params.principalStudents) {
    const arr = principalStudentsByClass.get(ps.classId) || [];
    arr.push(ps);
    principalStudentsByClass.set(ps.classId, arr);
    principalByTeacherStuId.set(`${ps.classId}:${ps.id}`, ps);
  }

  const classSummaries: ResolvedClassSummary[] = [];
  const allStudents: ResolvedClassStudent[] = [];

  for (const cls of params.classes) {
    const teacher = cls.teacherUid ? teacherByUid.get(cls.teacherUid) || null : null;
    const snap = cls.teacherUid ? params.gradebooksByTeacher[cls.teacherUid] : undefined;
    const gb = snap?.gradebook || null;
    const gbPhotos = snap?.photos || {};

    const classPrincipalRecords = principalStudentsByClass.get(cls.id) || [];
    const archivedPrincipalIds = new Set(
      classPrincipalRecords.filter((s) => s.archived).map((s) => s.id)
    );
    const archivedPrincipalNames = new Set(
      classPrincipalRecords
        .filter((s) => s.archived)
        .map((s) => s.name.trim().toLowerCase())
    );

    const activeAttKey = gb
      ? resolveLatestMonthKey(Object.keys(gb.attendanceByMonth || {}), todayMonthKey)
      : todayMonthKey;
    const activeScoresKey = gb
      ? resolveLatestMonthKey(Object.keys(gb.monthlyScoresByMonth || {}), todayMonthKey)
      : todayMonthKey;

    const gbAttendanceMap = gb?.attendanceByMonth?.[activeAttKey] || {};
    const gbTodayAttMap = gb?.attendanceByMonth?.[todayMonthKey] || {};
    const gbScoresMap: ScoreMap = gb?.monthlyScoresByMonth?.[activeScoresKey] || {};

    const [attYStr, attMStr] = activeAttKey.split('-');
    const attYear = Number(attYStr) || now.getFullYear();
    const attMonth = Number(attMStr) || now.getMonth() + 1;
    const attDaysCount = getDaysInMonth(attYear, attMonth);

    // Combine Principal-managed students & Live Teacher Gradebook students
    const combinedRaw: Array<{
      id: string;
      source: 'principal' | 'teacher_gradebook';
      principalRecord?: SchoolStudentRecord;
      gbStudent?: Student;
    }> = [];

    const seenNames = new Set<string>();
    const seenIds = new Set<string>();

    for (const ps of classPrincipalRecords) {
      if (ps.archived) continue;
      seenIds.add(ps.id);
      seenNames.add(ps.name.trim().toLowerCase());
      combinedRaw.push({
        id: ps.id,
        source: 'principal',
        principalRecord: ps,
      });
    }

    if (gb && Array.isArray(gb.students)) {
      for (const gs of gb.students) {
        if (archivedPrincipalIds.has(gs.id)) continue;
        const cleanName = (gs.name || '').trim().toLowerCase();
        if (archivedPrincipalNames.has(cleanName)) continue;
        if (seenIds.has(gs.id) || (cleanName && seenNames.has(cleanName))) {
          // Attach gradebook data to existing principal record match if name matched
          const existing = combinedRaw.find(
            (item) =>
              item.id === gs.id ||
              (item.principalRecord?.name.trim().toLowerCase() === cleanName &&
                cleanName !== '')
          );
          if (existing) {
            existing.gbStudent = gs;
          }
          continue;
        }
        seenIds.add(gs.id);
        if (cleanName) seenNames.add(cleanName);
        combinedRaw.push({
          id: gs.id,
          source: 'teacher_gradebook',
          gbStudent: gs,
        });
      }
    }

    // Build Student objects for computeMonthlyResults
    const syntheticStudents: Student[] = combinedRaw.map((item) => ({
      id: item.id,
      studentCode:
        item.principalRecord?.studentCode || item.gbStudent?.studentCode || '',
      name: item.principalRecord?.name || item.gbStudent?.name || '',
      gender:
        item.principalRecord?.gender || item.gbStudent?.gender || 'ប្រុស',
    }));

    // Merge scores for computeMonthlyResults
    const mergedScoreMap: ScoreMap = {};
    const mergedAttendanceMap: Record<string, Record<number, AttendanceMark>> = {};
    const mergedTodayMap: Record<string, Record<number, AttendanceMark>> = {};

    for (const item of combinedRaw) {
      const gbStuId = item.gbStudent?.id || item.id;
      const carriedScores =
        item.principalRecord?.carriedMonthlyScoresByMonth?.[activeScoresKey];
      const liveScores = gbScoresMap[gbStuId];
      if (liveScores || carriedScores) {
        mergedScoreMap[item.id] = { ...(carriedScores || {}), ...(liveScores || {}) };
      }

      const carriedAtt =
        item.principalRecord?.carriedAttendanceByMonth?.[activeAttKey];
      const liveAtt = gbAttendanceMap[gbStuId];
      if (liveAtt || carriedAtt) {
        mergedAttendanceMap[item.id] = { ...(carriedAtt || {}), ...(liveAtt || {}) };
      }

      const carriedTodayAtt =
        item.principalRecord?.carriedAttendanceByMonth?.[todayMonthKey];
      const liveTodayAtt = gbTodayAttMap[gbStuId];
      if (liveTodayAtt || carriedTodayAtt) {
        mergedTodayMap[item.id] = {
          ...(carriedTodayAtt || {}),
          ...(liveTodayAtt || {}),
        };
      }
    }

    const monthlyResults = computeMonthlyResults(
      syntheticStudents,
      mergedScoreMap,
      10
    );

    let todayExcusedCount = 0;
    let todayUnexcusedCount = 0;
    let hasAnyTodayMark = false;
    let scoredStudentCount = 0;
    let avgSum = 0;

    const resolvedStudents: ResolvedClassStudent[] = combinedRaw.map((item) => {
      const gbStu = item.gbStudent;
      const pr = item.principalRecord;
      const stuId = item.id;
      const gbStuId = gbStu?.id || stuId;

      const todayMark: AttendanceMark = mergedTodayMap[stuId]?.[todayDay] || '';
      if (todayMark !== '') {
        hasAnyTodayMark = true;
      }
      if (todayMark === 'ច្ប') {
        todayExcusedCount++;
      } else if (todayMark === 'អច្ប') {
        todayUnexcusedCount++;
      }

      const attSummary = computeStudentAttendanceSummary(
        stuId,
        mergedAttendanceMap,
        attDaysCount
      );
      const monthPresentCount = Math.max(0, attDaysCount - attSummary.totalAbsent);

      const mRes = monthlyResults[stuId];
      const hasScores = Boolean(mRes && mRes.enteredCount > 0);
      if (hasScores) {
        scoredStudentCount++;
        avgSum += mRes.academicAverage;
      }

      const fullAttendanceByMonth: StudentAttendanceByMonth = {
        ...(pr?.carriedAttendanceByMonth || {}),
      };
      if (gb?.attendanceByMonth) {
        for (const [mKey, mData] of Object.entries(gb.attendanceByMonth)) {
          if (mData?.[gbStuId]) {
            fullAttendanceByMonth[mKey] = {
              ...(fullAttendanceByMonth[mKey] || {}),
              ...mData[gbStuId],
            };
          }
        }
      }

      const fullScoresByMonth: StudentMonthlyScoresByMonth = {
        ...(pr?.carriedMonthlyScoresByMonth || {}),
      };
      if (gb?.monthlyScoresByMonth) {
        for (const [mKey, mData] of Object.entries(gb.monthlyScoresByMonth)) {
          if (mData?.[gbStuId]) {
            fullScoresByMonth[mKey] = {
              ...(fullScoresByMonth[mKey] || {}),
              ...mData[gbStuId],
            };
          }
        }
      }

      const cleanScoreMap: Record<string, number> = {};
      for (const [subKey, val] of Object.entries(mergedScoreMap[stuId] || {})) {
        if (typeof val === 'number' && !Number.isNaN(val)) {
          cleanScoreMap[subKey] = val;
        }
      }

      const resolved: ResolvedClassStudent = {
        id: stuId,
        source: item.source,
        principalRecord: pr,
        teacherUid: cls.teacherUid || undefined,
        classId: cls.id,
        className: cls.name,
        name: pr?.name || gbStu?.name || '',
        gender: pr?.gender || gbStu?.gender || 'ប្រុស',
        dob: pr?.dob || gbStu?.dob || '',
        studentCode: pr?.studentCode || gbStu?.studentCode || '',
        guardianName:
          pr?.guardianName || gbStu?.fatherName || gbStu?.motherName || '',
        guardianPhone: pr?.guardianPhone || '',
        photoDataUrl: pr?.photoDataUrl || gbPhotos[gbStuId] || '',
        averageScore: hasScores ? mRes.academicAverage : null,
        letterGrade: hasScores ? computeLetterGrade(mRes.academicAverage, 10) : null,
        todayAttendance: todayMark,
        monthPresentCount,
        monthExcusedCount: attSummary.excused,
        monthUnexcusedCount: attSummary.unexcused,
        scoreMap: cleanScoreMap,
        attendanceByMonth: fullAttendanceByMonth,
        monthlyScoresByMonth: fullScoresByMonth,
      };
      return resolved;
    });

    resolvedStudents.sort((a, b) => a.name.localeCompare(b.name, 'km'));

    const totalStudents = resolvedStudents.length;
    const femaleStudents = resolvedStudents.filter((s) => s.gender === 'ស្រី').length;
    const maleStudents = totalStudents - femaleStudents;
    const todayPresentCount = Math.max(
      0,
      totalStudents - todayExcusedCount - todayUnexcusedCount
    );

    const updatedToday = Boolean(gb && isSameCalendarDay(gb.updatedAtMs, now));
    const todayAttendanceRecorded =
      totalStudents > 0 && (hasAnyTodayMark || updatedToday);
    const todayPresentPercent =
      todayAttendanceRecorded && totalStudents > 0
        ? Math.round((todayPresentCount / totalStudents) * 100)
        : 0;

    classSummaries.push({
      classRecord: cls,
      teacher,
      students: resolvedStudents,
      totalStudents,
      femaleStudents,
      maleStudents,
      todayAttendanceRecorded,
      todayPresentCount,
      todayExcusedCount,
      todayUnexcusedCount,
      todayPresentPercent,
      scoredStudentCount,
      classAverageScore: scoredStudentCount > 0 ? avgSum / scoredStudentCount : null,
      activeAttendanceMonthKey: activeAttKey,
      activeScoresMonthKey: activeScoresKey,
      gradebookSettings: gb?.settings || null,
    });

    allStudents.push(...resolvedStudents);
  }

  // Build teacher directory rows
  const classesByTeacher = new Map<string, ResolvedClassSummary[]>();
  for (const cs of classSummaries) {
    if (cs.classRecord.teacherUid) {
      const arr = classesByTeacher.get(cs.classRecord.teacherUid) || [];
      arr.push(cs);
      classesByTeacher.set(cs.classRecord.teacherUid, arr);
    }
  }

  const teacherRows: ResolvedTeacherRow[] = params.teachers.map((entry) => {
    const owned = classesByTeacher.get(entry.uid) || [];
    const snap = params.gradebooksByTeacher[entry.uid];
    const gb = snap?.gradebook;
    const primaryClassName =
      owned.map((c) => c.classRecord.name).join(', ') ||
      entry.className ||
      gb?.settings?.className ||
      'មិនទាន់កំណត់ថ្នាក់';

    const attendanceRecordedToday =
      owned.length > 0
        ? owned.some((c) => c.todayAttendanceRecorded)
        : Boolean(
            gb &&
              gb.students.length > 0 &&
              (isSameCalendarDay(gb.updatedAtMs, now) ||
                Object.values(gb.attendanceByMonth?.[todayMonthKey] || {}).some(
                  (d) => (d?.[todayDay] || '') !== ''
                ))
          );

    const latestScoreKey = gb
      ? resolveLatestMonthKey(Object.keys(gb.monthlyScoresByMonth || {}), todayMonthKey)
      : todayMonthKey;
    const scoresEnteredThisMonth =
      owned.length > 0
        ? owned.some((c) => c.scoredStudentCount > 0)
        : Boolean(
            gb &&
              Object.values(gb.monthlyScoresByMonth?.[latestScoreKey] || {}).some(
                (stuScores) =>
                  Object.values(stuScores || {}).some(
                    (val) => typeof val === 'number' && !Number.isNaN(val)
                  )
              )
          );

    const studentCount =
      owned.length > 0
        ? owned.reduce((acc, c) => acc + c.totalStudents, 0)
        : gb?.students?.length ?? entry.studentCount ?? 0;

    return {
      entry,
      assignedClasses: owned.map((c) => c.classRecord),
      primaryClassName,
      attendanceRecordedToday,
      scoresEnteredThisMonth,
      studentCount,
    };
  });

  allStudents.sort((a, b) => a.name.localeCompare(b.name, 'km'));

  return {
    classSummaries,
    teacherRows,
    allStudents,
  };
}

export function resolveTaskTargetTeachers(
  task: SchoolTaskRecord,
  teachers: TeacherDirectoryEntry[],
  classes: SchoolClassRecord[]
): TeacherDirectoryEntry[] {
  const activeTeachers = teachers.filter((t) => t.status !== 'disabled');
  if (task.targetScope === 'all') {
    return activeTeachers;
  }
  if (task.targetScope === 'selectTeachers') {
    const uidSet = new Set(task.targetTeacherUids);
    return activeTeachers.filter((t) => uidSet.has(t.uid));
  }
  // byClass (grades 1..6)
  const gradeSet = new Set(task.targetGrades);
  const matchingTeacherUids = new Set<string>();
  for (const cls of classes) {
    if (gradeSet.has(cls.gradeLevel) && cls.teacherUid) {
      matchingTeacherUids.add(cls.teacherUid);
    }
  }
  // Also fallback match teacher.className grade if not yet linked to a SchoolClass
  for (const t of activeTeachers) {
    if (t.className && gradeSet.has(inferGradeLevelFromClassName(t.className))) {
      matchingTeacherUids.add(t.uid);
    }
  }
  return activeTeachers.filter((t) => matchingTeacherUids.has(t.uid));
}
