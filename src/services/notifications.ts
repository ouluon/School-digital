import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const TITLE_MAX_LEN = 120;
const MESSAGE_MAX_LEN = 1000;
const NAME_MAX_LEN = 100;
const READ_CACHE_PREFIX = 'khmer_classbook_notif_reads_v1_';

export type AnnouncementPriority = 'info' | 'important' | 'urgent';
export type AnnouncementTargetScope = 'all' | 'user';

export interface AdminAnnouncement {
  id: string;
  title: string;
  message: string;
  priority: AnnouncementPriority;
  targetScope: AnnouncementTargetScope;
  targetUid: string;
  targetName: string;
  senderUid: string;
  senderName: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CreateAnnouncementParams {
  title: string;
  message: string;
  priority: AnnouncementPriority;
  targetScope: AnnouncementTargetScope;
  targetUid?: string;
  targetName?: string;
  senderUid: string;
  senderName: string;
}

function isValidId(id?: string | null): id is string {
  return Boolean(id && id.length >= 1 && id.length <= 128 && ID_REGEX.test(id));
}

function tsToMs(value: unknown): number {
  return value instanceof Timestamp ? value.toMillis() : Date.now();
}

function mapAnnouncementDoc(
  id: string,
  raw: Record<string, unknown>
): AdminAnnouncement {
  const priority: AnnouncementPriority =
    raw.priority === 'urgent' || raw.priority === 'important'
      ? raw.priority
      : 'info';
  const targetScope: AnnouncementTargetScope =
    raw.targetScope === 'user' ? 'user' : 'all';

  return {
    id,
    title: String(raw.title || ''),
    message: String(raw.message || ''),
    priority,
    targetScope,
    targetUid: typeof raw.targetUid === 'string' ? raw.targetUid : '',
    targetName: typeof raw.targetName === 'string' ? raw.targetName : '',
    senderUid: String(raw.senderUid || ''),
    senderName: String(raw.senderName || 'Admin'),
    createdAtMs: tsToMs(raw.createdAt),
    updatedAtMs: tsToMs(raw.updatedAt),
  };
}

export function loadCachedNotificationReads(uid?: string | null): Set<string> {
  if (!isValidId(uid)) return new Set();
  try {
    const raw = localStorage.getItem(`${READ_CACHE_PREFIX}${uid}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

function saveCachedNotificationReads(uid: string, ids: Set<string>): void {
  if (!isValidId(uid)) return;
  try {
    localStorage.setItem(
      `${READ_CACHE_PREFIX}${uid}`,
      JSON.stringify(Array.from(ids).slice(0, 200))
    );
  } catch {
    // ignore storage quota issues
  }
}

export function subscribeAnnouncementsForUser(params: {
  uid: string;
  isSystemAdmin: boolean;
  onData: (items: AdminAnnouncement[]) => void;
  onError?: (err: Error) => void;
}): () => void {
  const { uid, isSystemAdmin, onData, onError } = params;
  if (!isValidId(uid)) {
    onData([]);
    return () => {};
  }

  if (isSystemAdmin) {
    const q = query(
      collection(db, 'announcements'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) =>
          mapAnnouncementDoc(d.id, d.data() as Record<string, unknown>)
        );
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        onData(list);
      },
      (err) => {
        onError?.(err);
      }
    );
  }

  let broadcastItems: AdminAnnouncement[] = [];
  let directItems: AdminAnnouncement[] = [];

  const emitMerged = () => {
    const merged = new Map<string, AdminAnnouncement>();
    for (const item of broadcastItems) merged.set(item.id, item);
    for (const item of directItems) merged.set(item.id, item);
    const sorted = Array.from(merged.values()).sort(
      (a, b) => b.createdAtMs - a.createdAtMs
    );
    onData(sorted);
  };

  const qAll = query(
    collection(db, 'announcements'),
    where('targetScope', '==', 'all'),
    limit(40)
  );
  const qDirect = query(
    collection(db, 'announcements'),
    where('targetUid', '==', uid),
    limit(25)
  );

  const unsubAll = onSnapshot(
    qAll,
    (snap) => {
      broadcastItems = snap.docs.map((d) =>
        mapAnnouncementDoc(d.id, d.data() as Record<string, unknown>)
      );
      emitMerged();
    },
    (err) => {
      onError?.(err);
    }
  );

  const unsubDirect = onSnapshot(
    qDirect,
    (snap) => {
      directItems = snap.docs.map((d) =>
        mapAnnouncementDoc(d.id, d.data() as Record<string, unknown>)
      );
      emitMerged();
    },
    (err) => {
      onError?.(err);
    }
  );

  return () => {
    unsubAll();
    unsubDirect();
  };
}

export function subscribeNotificationReads(
  uid: string,
  onData: (readIds: Set<string>) => void
): () => void {
  if (!isValidId(uid)) {
    onData(new Set());
    return () => {};
  }

  onData(loadCachedNotificationReads(uid));

  const q = query(
    collection(db, 'users', uid, 'notificationReads'),
    where('userId', '==', uid),
    limit(150)
  );

  return onSnapshot(
    q,
    (snap) => {
      const next = new Set<string>();
      for (const d of snap.docs) {
        next.add(d.id);
      }
      saveCachedNotificationReads(uid, next);
      onData(next);
    },
    () => {
      // Fall back silently to cached reads if offline/transiently denied
    }
  );
}

export async function createAnnouncement(
  params: CreateAnnouncementParams
): Promise<AdminAnnouncement> {
  if (!isValidId(params.senderUid)) {
    throw new Error('មិនមានអត្តសញ្ញាណ Admin ត្រឹមត្រូវទេ។');
  }
  const cleanTitle = params.title.trim().slice(0, TITLE_MAX_LEN);
  const cleanMessage = params.message.trim().slice(0, MESSAGE_MAX_LEN);
  const cleanSenderName =
    params.senderName.trim().slice(0, NAME_MAX_LEN) || 'Admin';

  if (!cleanTitle) {
    throw new Error('សូមបញ្ចូលចំណងជើងសារជូនដំណឹង។');
  }
  if (!cleanMessage) {
    throw new Error('សូមបញ្ចូលខ្លឹមសារសារជូនដំណឹង។');
  }

  const targetScope: AnnouncementTargetScope =
    params.targetScope === 'user' ? 'user' : 'all';
  const cleanTargetUid =
    targetScope === 'user' ? (params.targetUid || '').trim().slice(0, 128) : '';
  if (targetScope === 'user' && !isValidId(cleanTargetUid)) {
    throw new Error('សូមជ្រើសរើសអ្នកប្រើប្រាស់ដែលត្រូវផ្ញើសារជូនដំណឹង។');
  }

  const cleanTargetName =
    targetScope === 'user'
      ? (params.targetName || 'គ្រូបង្រៀន').trim().slice(0, NAME_MAX_LEN)
      : 'អ្នកប្រើប្រាស់ទាំងអស់';

  const priority: AnnouncementPriority =
    params.priority === 'urgent' || params.priority === 'important'
      ? params.priority
      : 'info';

  const ref = doc(collection(db, 'announcements'));
  const path = `announcements/${ref.id}`;
  try {
    await setDoc(ref, {
      title: cleanTitle,
      message: cleanMessage,
      priority,
      targetScope,
      targetUid: cleanTargetUid,
      targetName: cleanTargetName,
      senderUid: params.senderUid,
      senderName: cleanSenderName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      id: ref.id,
      title: cleanTitle,
      message: cleanMessage,
      priority,
      targetScope,
      targetUid: cleanTargetUid,
      targetName: cleanTargetName,
      senderUid: params.senderUid,
      senderName: cleanSenderName,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteAnnouncement(announcementId: string): Promise<void> {
  if (!isValidId(announcementId)) return;
  const path = `announcements/${announcementId}`;
  try {
    await deleteDoc(doc(db, 'announcements', announcementId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function markAnnouncementRead(
  uid: string,
  announcementId: string
): Promise<void> {
  if (!isValidId(uid) || !isValidId(announcementId)) return;
  const cached = loadCachedNotificationReads(uid);
  cached.add(announcementId);
  saveCachedNotificationReads(uid, cached);

  const path = `users/${uid}/notificationReads/${announcementId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'notificationReads', announcementId), {
      userId: uid,
      announcementId,
      readAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function markAllAnnouncementsRead(
  uid: string,
  announcementIds: string[]
): Promise<void> {
  if (!isValidId(uid)) return;
  const validIds = Array.from(
    new Set(announcementIds.filter((id) => isValidId(id)))
  ).slice(0, 50);
  if (validIds.length === 0) return;

  const cached = loadCachedNotificationReads(uid);
  for (const id of validIds) cached.add(id);
  saveCachedNotificationReads(uid, cached);

  const path = `users/${uid}/notificationReads`;
  try {
    const batch = writeBatch(db);
    for (const id of validIds) {
      batch.set(doc(db, 'users', uid, 'notificationReads', id), {
        userId: uid,
        announcementId: id,
        readAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
