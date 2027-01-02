import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  PrincipalSignatureStampConfig,
  normalizePrincipalSignatureStampConfig,
} from '../components/SignatureStampPositionControls';

export type ReportApprovalType =
  | 'ranking'
  | 'honor'
  | 'score_sheet'
  | 'attendance_monthly_extract'
  | 'attendance_monthly_summary'
  | 'attendance_annual'
  | 'study_tracking_book';

export type ReportApprovalCategory = 'academic' | 'attendance_tracking';

export type ReportApprovalStatus = 'draft' | 'pending' | 'approved';

export interface ReportApprovalRecord {
  id: string;
  schoolId: string;
  classId: string;
  className: string;
  teacherUid: string;
  teacherName: string;
  reportType: ReportApprovalType;
  periodKey: string;
  periodLabel: string;
  teacherSigned: boolean;
  teacherSignedAt: string; // YYYY-MM-DD or ''
  teacherSignatureDataUrl: string;
  principalSigned: boolean;
  principalUid: string;
  principalName: string;
  principalSignedAt: string; // YYYY-MM-DD or ''
  principalSignatureDataUrl: string;
  principalStampDataUrl: string;
  status: ReportApprovalStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ReportTypeMeta {
  type: ReportApprovalType;
  category: ReportApprovalCategory;
  label: string;
  shortLabel: string;
}

export const REPORT_TYPE_META: ReportTypeMeta[] = [
  {
    type: 'ranking',
    category: 'academic',
    label: 'តារាងចំណាត់ថ្នាក់',
    shortLabel: 'ចំណាត់ថ្នាក់',
  },
  {
    type: 'honor',
    category: 'academic',
    label: 'តារាងកិត្តិយស',
    shortLabel: 'កិត្តិយស',
  },
  {
    type: 'score_sheet',
    category: 'academic',
    label: 'តារាងស្រង់ពិន្ទុ',
    shortLabel: 'ស្រង់ពិន្ទុ',
  },
  {
    type: 'attendance_monthly_extract',
    category: 'attendance_tracking',
    label: 'របាយការណ៍អវត្តមានប្រចាំខែ',
    shortLabel: 'អវត្តមានប្រចាំខែ',
  },
  {
    type: 'attendance_monthly_summary',
    category: 'attendance_tracking',
    label: 'របាយការណ៍អវត្តមានសង្ខេបខែ',
    shortLabel: 'អវត្តមានសង្ខេបខែ',
  },
  {
    type: 'attendance_annual',
    category: 'attendance_tracking',
    label: 'របាយការណ៍អវត្តមានប្រចាំឆ្នាំ',
    shortLabel: 'អវត្តមានប្រចាំឆ្នាំ',
  },
  {
    type: 'study_tracking_book',
    category: 'academic',
    label: 'សៀវភៅតាមដានការសិក្សា',
    shortLabel: 'សៀវភៅតាមដាន',
  },
];

export function getReportTypeMeta(type: ReportApprovalType): ReportTypeMeta {
  return (
    REPORT_TYPE_META.find((item) => item.type === type) || REPORT_TYPE_META[0]
  );
}

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const PNG_DATA_URL_REGEX = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

function isValidId(val?: string | null): val is string {
  return Boolean(val && val.length >= 1 && val.length <= 128 && ID_REGEX.test(val));
}

function sanitizePeriodKey(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  return cleaned || 'current';
}

function sanitizeIsoDate(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  return DATE_REGEX.test(trimmed) ? trimmed : '';
}

function sanitizePngDataUrl(raw?: string | null, maxLen = 120000): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.length > maxLen) return '';
  return PNG_DATA_URL_REGEX.test(trimmed) ? trimmed : '';
}

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function tsToMs(val: unknown): number {
  return val instanceof Timestamp ? val.toMillis() : Date.now();
}

export function buildReportApprovalId(
  classId: string,
  reportType: ReportApprovalType,
  periodKey: string
): string {
  const safeClass = classId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 44);
  const safePeriod = sanitizePeriodKey(periodKey).slice(0, 32);
  return `${safeClass}__${reportType}__${safePeriod}`.slice(0, 128);
}

function mapApprovalDoc(
  id: string,
  schoolIdFallback: string,
  raw: Record<string, unknown>
): ReportApprovalRecord {
  const reportType: ReportApprovalType =
    raw.reportType === 'ranking' ||
    raw.reportType === 'honor' ||
    raw.reportType === 'score_sheet' ||
    raw.reportType === 'attendance_monthly_extract' ||
    raw.reportType === 'attendance_monthly_summary' ||
    raw.reportType === 'attendance_annual' ||
    raw.reportType === 'study_tracking_book'
      ? raw.reportType
      : 'ranking';

  const status: ReportApprovalStatus =
    raw.status === 'approved' || raw.status === 'pending'
      ? raw.status
      : 'draft';

  return {
    id,
    schoolId: String(raw.schoolId || schoolIdFallback),
    classId: String(raw.classId || ''),
    className: String(raw.className || ''),
    teacherUid: String(raw.teacherUid || ''),
    teacherName: String(raw.teacherName || ''),
    reportType,
    periodKey: String(raw.periodKey || ''),
    periodLabel: String(raw.periodLabel || ''),
    teacherSigned: Boolean(raw.teacherSigned),
    teacherSignedAt: String(raw.teacherSignedAt || ''),
    teacherSignatureDataUrl: String(raw.teacherSignatureDataUrl || ''),
    principalSigned: Boolean(raw.principalSigned),
    principalUid: String(raw.principalUid || ''),
    principalName: String(raw.principalName || ''),
    principalSignedAt: String(raw.principalSignedAt || ''),
    principalSignatureDataUrl: String(raw.principalSignatureDataUrl || ''),
    principalStampDataUrl: String(raw.principalStampDataUrl || ''),
    status,
    createdAtMs: tsToMs(raw.createdAt),
    updatedAtMs: tsToMs(raw.updatedAt),
  };
}

export async function listSchoolReportApprovals(
  schoolId: string
): Promise<ReportApprovalRecord[]> {
  if (!isValidId(schoolId)) return [];
  const path = `schools/${schoolId}/reportApprovals`;
  try {
    const q = query(
      collection(db, 'schools', schoolId, 'reportApprovals'),
      where('schoolId', '==', schoolId),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      mapApprovalDoc(d.id, schoolId, d.data() as Record<string, unknown>)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function signReportAsPrincipal(params: {
  schoolId: string;
  classId: string;
  className: string;
  teacherUid: string;
  teacherName: string;
  reportType: ReportApprovalType;
  periodKey: string;
  periodLabel: string;
  principalUid: string;
  principalName: string;
  principalSignatureDataUrl: string;
  principalStampDataUrl?: string;
  existingApproval?: ReportApprovalRecord | null;
}): Promise<ReportApprovalRecord> {
  if (
    !isValidId(params.schoolId) ||
    !isValidId(params.classId) ||
    !isValidId(params.principalUid)
  ) {
    throw new Error('ព័ត៌មានសាលារៀន ឬគណនីនាយកមិនត្រឹមត្រូវទេ។');
  }

  const safePeriodKey = sanitizePeriodKey(params.periodKey);
  const approvalId = buildReportApprovalId(
    params.classId,
    params.reportType,
    safePeriodKey
  );
  const docPath = `schools/${params.schoolId}/reportApprovals/${approvalId}`;
  const docRef = doc(db, 'schools', params.schoolId, 'reportApprovals', approvalId);

  const safeTeacherUid = isValidId(params.teacherUid) ? params.teacherUid : '';
  const safeClassName = params.className.trim().slice(0, 100);
  const safeTeacherName = params.teacherName.trim().slice(0, 100);
  const safePeriodLabel = params.periodLabel.trim().slice(0, 100);
  const safePrincipalName = params.principalName.trim().slice(0, 100);
  const safeSig = sanitizePngDataUrl(params.principalSignatureDataUrl, 120000);
  const safeStamp = sanitizePngDataUrl(params.principalStampDataUrl, 140000);
  const signedDate = todayIsoDate();

  let exists = false;
  let existingRaw: Record<string, unknown> | null = null;
  const knownExisting =
    params.existingApproval && params.existingApproval.id === approvalId
      ? params.existingApproval
      : null;

  if (knownExisting) {
    exists = true;
    existingRaw = {
      teacherSigned: knownExisting.teacherSigned,
      teacherSignedAt: knownExisting.teacherSignedAt,
      teacherSignatureDataUrl: knownExisting.teacherSignatureDataUrl,
      createdAt: knownExisting.createdAtMs
        ? Timestamp.fromMillis(knownExisting.createdAtMs)
        : undefined,
    };
  } else {
    try {
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        exists = true;
        existingRaw = snap.data() as Record<string, unknown>;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, docPath);
    }
  }

  if (exists) {
    try {
      await updateDoc(docRef, {
        className: safeClassName,
        teacherUid: safeTeacherUid,
        teacherName: safeTeacherName,
        periodLabel: safePeriodLabel,
        principalSigned: true,
        principalUid: params.principalUid,
        principalName: safePrincipalName,
        principalSignedAt: signedDate,
        principalSignatureDataUrl: safeSig,
        principalStampDataUrl: safeStamp,
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      return mapApprovalDoc(approvalId, params.schoolId, {
        ...(existingRaw || {}),
        schoolId: params.schoolId,
        classId: params.classId,
        className: safeClassName,
        teacherUid: safeTeacherUid,
        teacherName: safeTeacherName,
        reportType: params.reportType,
        periodKey: safePeriodKey,
        periodLabel: safePeriodLabel,
        principalSigned: true,
        principalUid: params.principalUid,
        principalName: safePrincipalName,
        principalSignedAt: signedDate,
        principalSignatureDataUrl: safeSig,
        principalStampDataUrl: safeStamp,
        status: 'approved',
      });
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (!knownExisting || code !== 'not-found') {
        handleFirestoreError(err, OperationType.UPDATE, docPath);
      }
    }
  }

  const createPayload = {
    schoolId: params.schoolId,
    classId: params.classId,
    className: safeClassName,
    teacherUid: safeTeacherUid,
    teacherName: safeTeacherName,
    reportType: params.reportType,
    periodKey: safePeriodKey,
    periodLabel: safePeriodLabel,
    teacherSigned: false,
    teacherSignedAt: '',
    teacherSignatureDataUrl: '',
    principalSigned: true,
    principalUid: params.principalUid,
    principalName: safePrincipalName,
    principalSignedAt: signedDate,
    principalSignatureDataUrl: safeSig,
    principalStampDataUrl: safeStamp,
    status: 'approved' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(docRef, createPayload);
    return mapApprovalDoc(approvalId, params.schoolId, {
      ...createPayload,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}

export async function unsignReportAsPrincipal(params: {
  schoolId: string;
  approval: ReportApprovalRecord;
}): Promise<ReportApprovalRecord> {
  if (!isValidId(params.schoolId) || !isValidId(params.approval.id)) {
    throw new Error('ព័ត៌មានរបាយការណ៍មិនត្រឹមត្រូវទេ។');
  }
  const docPath = `schools/${params.schoolId}/reportApprovals/${params.approval.id}`;
  const docRef = doc(
    db,
    'schools',
    params.schoolId,
    'reportApprovals',
    params.approval.id
  );
  const nextStatus: ReportApprovalStatus = params.approval.teacherSigned
    ? 'pending'
    : 'draft';

  try {
    await updateDoc(docRef, {
      principalSigned: false,
      principalUid: '',
      principalName: '',
      principalSignedAt: '',
      principalSignatureDataUrl: '',
      principalStampDataUrl: '',
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    return {
      ...params.approval,
      principalSigned: false,
      principalUid: '',
      principalName: '',
      principalSignedAt: '',
      principalSignatureDataUrl: '',
      principalStampDataUrl: '',
      status: nextStatus,
      updatedAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

/**
 * Optional helper for teachers when they sign a report so the Principal
 * immediately sees the teacher's signature and pending status in real time.
 */
export async function syncTeacherSignatureToSchoolApproval(params: {
  schoolId: string;
  classId: string;
  className: string;
  teacherUid: string;
  teacherName: string;
  reportType: ReportApprovalType;
  periodKey: string;
  periodLabel: string;
  teacherSigned: boolean;
  teacherSignatureDataUrl?: string;
}): Promise<void> {
  if (
    !isValidId(params.schoolId) ||
    !isValidId(params.classId) ||
    !isValidId(params.teacherUid)
  ) {
    return;
  }

  const safePeriodKey = sanitizePeriodKey(params.periodKey);
  const approvalId = buildReportApprovalId(
    params.classId,
    params.reportType,
    safePeriodKey
  );
  const docPath = `schools/${params.schoolId}/reportApprovals/${approvalId}`;
  const docRef = doc(db, 'schools', params.schoolId, 'reportApprovals', approvalId);

  const safeClassName = params.className.trim().slice(0, 100);
  const safeTeacherName = params.teacherName.trim().slice(0, 100);
  const safePeriodLabel = params.periodLabel.trim().slice(0, 100);
  const safeSig = params.teacherSigned
    ? sanitizePngDataUrl(params.teacherSignatureDataUrl, 120000)
    : '';
  const safeDate = params.teacherSigned ? sanitizeIsoDate(todayIsoDate()) : '';

  let exists = false;
  let principalAlreadySigned = false;
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      exists = true;
      principalAlreadySigned = Boolean(snap.data()?.principalSigned);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, docPath);
  }

  if (exists) {
    const nextStatus: ReportApprovalStatus = principalAlreadySigned
      ? 'approved'
      : params.teacherSigned
      ? 'pending'
      : 'draft';
    try {
      await updateDoc(docRef, {
        className: safeClassName,
        teacherName: safeTeacherName,
        periodLabel: safePeriodLabel,
        teacherSigned: params.teacherSigned,
        teacherSignedAt: safeDate,
        teacherSignatureDataUrl: safeSig,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
    return;
  }

  try {
    await setDoc(docRef, {
      schoolId: params.schoolId,
      classId: params.classId,
      className: safeClassName,
      teacherUid: params.teacherUid,
      teacherName: safeTeacherName,
      reportType: params.reportType,
      periodKey: safePeriodKey,
      periodLabel: safePeriodLabel,
      teacherSigned: params.teacherSigned,
      teacherSignedAt: safeDate,
      teacherSignatureDataUrl: safeSig,
      principalSigned: false,
      principalUid: '',
      principalName: '',
      principalSignedAt: '',
      principalSignatureDataUrl: '',
      principalStampDataUrl: '',
      status: params.teacherSigned ? 'pending' : 'draft',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}

function normalizeClassMatchKey(raw?: string | null): string {
  return String(raw || '')
    .replace(/[០-៩]/g, (ch) => String(ch.charCodeAt(0) - 0x17e0))
    .replace(/^ថ្នាក់ទី\s*/i, '')
    .replace(/^ថ្នាក់\s*/i, '')
    .replace(/[()\s\-_/]/g, '')
    .toLowerCase();
}

export async function resolveTeacherSchoolClassId(
  schoolId: string,
  teacherUid: string,
  fallbackClassName?: string
): Promise<{ id: string; name: string } | null> {
  if (!isValidId(schoolId) || !isValidId(teacherUid)) return null;
  const q = query(
    collection(db, 'schools', schoolId, 'schoolClasses'),
    where('schoolId', '==', schoolId),
    limit(100)
  );
  const snap = await getDocs(q);
  const normalizedFallback = normalizeClassMatchKey(fallbackClassName);

  let fallbackMatch: { id: string; name: string } | null = null;
  for (const d of snap.docs) {
    const raw = d.data();
    const clsName = String(raw.name || '');
    if (String(raw.teacherUid || '') === teacherUid) {
      return { id: d.id, name: clsName };
    }
    if (
      normalizedFallback &&
      normalizeClassMatchKey(clsName) === normalizedFallback &&
      !fallbackMatch
    ) {
      fallbackMatch = { id: d.id, name: clsName };
    }
  }
  return fallbackMatch;
}

export function subscribeSchoolReportApprovals(
  schoolId: string,
  onChange: (records: ReportApprovalRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!isValidId(schoolId)) {
    return () => {};
  }
  const q = query(
    collection(db, 'schools', schoolId, 'reportApprovals'),
    where('schoolId', '==', schoolId),
    limit(300)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) =>
        mapApprovalDoc(d.id, schoolId, d.data() as Record<string, unknown>)
      );
      onChange(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeTeacherReportApprovals(
  schoolId: string,
  teacherUid: string,
  onChange: (records: ReportApprovalRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!isValidId(schoolId) || !isValidId(teacherUid)) {
    return () => {};
  }
  const q = query(
    collection(db, 'schools', schoolId, 'reportApprovals'),
    where('schoolId', '==', schoolId),
    where('teacherUid', '==', teacherUid),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) =>
        mapApprovalDoc(d.id, schoolId, d.data() as Record<string, unknown>)
      );
      onChange(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

const PRINCIPAL_STAMP_CONFIG_DOC_ID = 'principalStamp';

export function subscribeSchoolPrincipalStampConfig(
  schoolId: string,
  onChange: (config: PrincipalSignatureStampConfig | null, updatedAtMs: number) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!isValidId(schoolId)) {
    return () => {};
  }
  const docRef = doc(
    db,
    'schools',
    schoolId,
    'schoolConfigs',
    PRINCIPAL_STAMP_CONFIG_DOC_ID
  );
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        onChange(null, 0);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      const updatedAtMs =
        data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : 0;
      onChange(
        normalizePrincipalSignatureStampConfig(
          data as Partial<PrincipalSignatureStampConfig>
        ),
        updatedAtMs
      );
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function saveSchoolPrincipalStampConfig(params: {
  schoolId: string;
  updatedByUid: string;
  config: PrincipalSignatureStampConfig;
}): Promise<void> {
  if (!isValidId(params.schoolId) || !isValidId(params.updatedByUid)) {
    return;
  }
  const normalized = normalizePrincipalSignatureStampConfig(params.config);
  const docPath = `schools/${params.schoolId}/schoolConfigs/${PRINCIPAL_STAMP_CONFIG_DOC_ID}`;
  const docRef = doc(
    db,
    'schools',
    params.schoolId,
    'schoolConfigs',
    PRINCIPAL_STAMP_CONFIG_DOC_ID
  );

  let exists = false;
  try {
    const snap = await getDoc(docRef);
    exists = snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, docPath);
  }

  if (exists) {
    try {
      await updateDoc(docRef, {
        stampScale: normalized.stampScale,
        stampOffsetX: normalized.stampOffsetX,
        stampOffsetY: normalized.stampOffsetY,
        principalSigScale: normalized.principalSigScale,
        principalSigOffsetX: normalized.principalSigOffsetX,
        principalSigOffsetY: normalized.principalSigOffsetY,
        directorNameScale: normalized.directorNameScale,
        directorNameGapPx: normalized.directorNameGapPx,
        directorNameOffsetX: normalized.directorNameOffsetX,
        updatedByUid: params.updatedByUid,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
    return;
  }

  try {
    await setDoc(docRef, {
      schoolId: params.schoolId,
      configId: PRINCIPAL_STAMP_CONFIG_DOC_ID,
      stampScale: normalized.stampScale,
      stampOffsetX: normalized.stampOffsetX,
      stampOffsetY: normalized.stampOffsetY,
      principalSigScale: normalized.principalSigScale,
      principalSigOffsetX: normalized.principalSigOffsetX,
      principalSigOffsetY: normalized.principalSigOffsetY,
      directorNameScale: normalized.directorNameScale,
      directorNameGapPx: normalized.directorNameGapPx,
      directorNameOffsetX: normalized.directorNameOffsetX,
      updatedByUid: params.updatedByUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}
