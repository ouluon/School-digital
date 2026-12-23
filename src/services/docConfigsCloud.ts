import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export type DocConfigId =
  | 'ranking'
  | 'honor'
  | 'score_sheet'
  | 'study_tracking_book'
  | 'attendance_monthly_extract'
  | 'attendance_monthly_summary'
  | 'attendance_annual';

const ALLOWED_CONFIG_IDS = new Set<DocConfigId>([
  'ranking',
  'honor',
  'score_sheet',
  'study_tracking_book',
  'attendance_monthly_extract',
  'attendance_monthly_summary',
  'attendance_annual',
]);

const UID_REGEX = /^[a-zA-Z0-9_-]+$/;
const MAX_KEYS = 40;
const MAX_STRING_LEN = 300;

const createdAtCache = new Map<string, Timestamp>();

function isValidUid(uid?: string | null): uid is string {
  return Boolean(uid && uid.length >= 1 && uid.length <= 128 && UID_REGEX.test(uid));
}

function isValidConfigId(configId: string): configId is DocConfigId {
  return ALLOWED_CONFIG_IDS.has(configId as DocConfigId);
}

function isTransientError(error: unknown): boolean {
  const code = String((error as { code?: unknown })?.code || '').toLowerCase();
  const msg = String((error as { message?: unknown })?.message || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'cancelled' ||
    code === 'deadline-exceeded' ||
    msg.includes('client is offline') ||
    msg.includes('network')
  );
}

export function sanitizeDocConfigMap(raw: unknown): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_KEYS) break;
    if (!k || k.length > 64) continue;
    if (typeof v === 'string') {
      out[k] = v.slice(0, MAX_STRING_LEN);
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = v;
    } else if (typeof v === 'boolean') {
      out[k] = v;
    }
  }
  return out;
}

export function canonicalizeDocConfig(raw: unknown): string {
  const clean = sanitizeDocConfigMap(raw);
  const sorted: Record<string, string | number | boolean> = {};
  for (const key of Object.keys(clean).sort()) {
    sorted[key] = clean[key];
  }
  return JSON.stringify(sorted);
}

export function subscribeUserDocConfig(
  uid: string,
  configId: DocConfigId,
  onSnapshotData: (
    data: Record<string, string | number | boolean> | null,
    meta: { exists: boolean; hasPendingWrites: boolean; fromCache: boolean }
  ) => void
): () => void {
  if (!isValidUid(uid) || !isValidConfigId(configId)) {
    return () => {};
  }

  const docPath = `users/${uid}/docConfigs/${configId}`;
  const docRef = doc(db, 'users', uid, 'docConfigs', configId);
  const cacheKey = `${uid}::${configId}`;

  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        onSnapshotData(null, {
          exists: false,
          hasPendingWrites: snap.metadata.hasPendingWrites,
          fromCache: snap.metadata.fromCache,
        });
        return;
      }
      const raw = snap.data();
      if (raw.createdAt instanceof Timestamp) {
        createdAtCache.set(cacheKey, raw.createdAt);
      }
      onSnapshotData(sanitizeDocConfigMap(raw.config), {
        exists: true,
        hasPendingWrites: snap.metadata.hasPendingWrites,
        fromCache: snap.metadata.fromCache,
      });
    },
    (error) => {
      if (isTransientError(error)) return;
      try {
        handleFirestoreError(error, OperationType.GET, docPath);
      } catch (logged) {
        console.warn('[docConfigsCloud] listener failed:', logged);
      }
    }
  );
}

export async function saveUserDocConfigToCloud(
  uid: string,
  configId: DocConfigId,
  config: unknown
): Promise<boolean> {
  if (!isValidUid(uid) || !isValidConfigId(configId)) return false;

  const cleanConfig = sanitizeDocConfigMap(config);
  const docPath = `users/${uid}/docConfigs/${configId}`;
  const docRef = doc(db, 'users', uid, 'docConfigs', configId);
  const userRef = doc(db, 'users', uid);
  const cacheKey = `${uid}::${configId}`;

  let cachedCreatedAt = createdAtCache.get(cacheKey);
  if (!cachedCreatedAt) {
    try {
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists()) {
        const rawCreated = existingSnap.data().createdAt;
        if (rawCreated instanceof Timestamp) {
          cachedCreatedAt = rawCreated;
          createdAtCache.set(cacheKey, rawCreated);
        } else {
          // Document exists; still prefer update path if possible.
          await updateDoc(docRef, {
            config: cleanConfig,
            updatedAt: serverTimestamp(),
          });
          return true;
        }
      }
    } catch (error) {
      if (isTransientError(error)) return false;
      try {
        handleFirestoreError(error, OperationType.GET, docPath);
      } catch (logged) {
        console.warn('[docConfigsCloud] read before save failed:', logged);
      }
      return false;
    }
  }

  if (cachedCreatedAt) {
    try {
      await updateDoc(docRef, {
        config: cleanConfig,
        updatedAt: serverTimestamp(),
      });
      return true;
    } catch (error) {
      if (isTransientError(error)) return false;
      try {
        handleFirestoreError(error, OperationType.UPDATE, docPath);
      } catch (logged) {
        console.warn('[docConfigsCloud] update failed:', logged);
      }
      return false;
    }
  }

  let userExists = false;
  try {
    const userSnap = await getDoc(userRef);
    userExists = userSnap.exists();
  } catch (error) {
    if (isTransientError(error)) return false;
    try {
      handleFirestoreError(error, OperationType.GET, `users/${uid}`);
    } catch (logged) {
      console.warn('[docConfigsCloud] user doc check failed:', logged);
    }
    return false;
  }

  try {
    if (!userExists) {
      const batch = writeBatch(db);
      batch.set(userRef, {
        uid,
        createdAt: serverTimestamp(),
      });
      batch.set(docRef, {
        userId: uid,
        configId,
        config: cleanConfig,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await setDoc(docRef, {
        userId: uid,
        configId,
        config: cleanConfig,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const createdSnap = await getDoc(docRef);
    if (createdSnap.exists() && createdSnap.data().createdAt instanceof Timestamp) {
      createdAtCache.set(cacheKey, createdSnap.data().createdAt as Timestamp);
    }
    return true;
  } catch (error) {
    if (isTransientError(error)) return false;
    try {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    } catch (logged) {
      console.warn('[docConfigsCloud] create failed:', logged);
    }
    return false;
  }
}
