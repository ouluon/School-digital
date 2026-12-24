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
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { auth } from './googleAuth';

const LOCAL_STUDENT_PHOTOS_PREFIX = 'khmer_classbook_student_photos_v1_';
export const STUDENT_PHOTOS_GUEST_CACHE_KEY = `${LOCAL_STUDENT_PHOTOS_PREFIX}guest`;

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const STUDENT_PHOTO_DATA_URL_REGEX =
  /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export const STUDENT_PHOTO_LIMITS = {
  ID_MAX: 128,
  PHOTO_DATA_URL_MAX: 45000,
  TARGET_COMPRESSED_MAX: 38000,
  MAX_PHOTOS: 200,
} as const;

export type StudentPhotosMap = Record<string, string>;

const photoCreatedAtCache = new Map<string, Timestamp>();

function isValidId(value?: string | null): value is string {
  return Boolean(
    value &&
      value.length >= 1 &&
      value.length <= STUDENT_PHOTO_LIMITS.ID_MAX &&
      ID_REGEX.test(value)
  );
}

export function isValidStudentPhotoDataUrl(value?: string | null): boolean {
  if (!value) return true;
  if (value.length > STUDENT_PHOTO_LIMITS.PHOTO_DATA_URL_MAX) return false;
  return STUDENT_PHOTO_DATA_URL_REGEX.test(value);
}

export function sanitizeStudentPhotosMap(raw: unknown): StudentPhotosMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: StudentPhotosMap = {};
  let count = 0;
  for (const [studentId, photoVal] of Object.entries(
    raw as Record<string, unknown>
  )) {
    if (!isValidId(studentId) || typeof photoVal !== 'string') continue;
    const trimmed = photoVal.trim();
    if (!trimmed || !isValidStudentPhotoDataUrl(trimmed)) continue;
    out[studentId] = trimmed;
    count++;
    if (count >= STUDENT_PHOTO_LIMITS.MAX_PHOTOS) break;
  }
  return out;
}

export function getStudentPhotosStorageKey(uid?: string | null): string {
  return isValidId(uid)
    ? `${LOCAL_STUDENT_PHOTOS_PREFIX}${uid}`
    : STUDENT_PHOTOS_GUEST_CACHE_KEY;
}

export function loadLocalStudentPhotos(uid?: string | null): StudentPhotosMap {
  try {
    const raw = localStorage.getItem(getStudentPhotosStorageKey(uid));
    if (!raw) return {};
    return sanitizeStudentPhotosMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveLocalStudentPhotos(
  uid: string | null | undefined,
  photos: StudentPhotosMap
): void {
  try {
    const clean = sanitizeStudentPhotosMap(photos);
    const key = getStudentPhotosStorageKey(uid);
    if (Object.keys(clean).length === 0) {
      localStorage.removeItem(key);
      return;
    }
    localStorage.setItem(key, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors
  }
}

export async function loadStudentPhotosFromCloud(
  uid: string
): Promise<StudentPhotosMap> {
  if (!isValidId(uid) || !auth.currentUser || auth.currentUser.uid !== uid) return {};

  const collectionPath = `users/${uid}/studentPhotos`;
  const photosQuery = query(
    collection(db, 'users', uid, 'studentPhotos'),
    where('userId', '==', uid),
    limit(STUDENT_PHOTO_LIMITS.MAX_PHOTOS)
  );

  try {
    const snapshot = await getDocs(photosQuery);
    const out: StudentPhotosMap = {};
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      const studentId =
        typeof data.studentId === 'string' && isValidId(data.studentId)
          ? data.studentId
          : docSnap.id;
      const photoDataUrl =
        typeof data.photoDataUrl === 'string' ? data.photoDataUrl.trim() : '';
      if (
        isValidId(studentId) &&
        photoDataUrl &&
        isValidStudentPhotoDataUrl(photoDataUrl)
      ) {
        out[studentId] = photoDataUrl;
        if (data.createdAt instanceof Timestamp) {
          photoCreatedAtCache.set(`${uid}:${studentId}`, data.createdAt);
        }
      }
    });
    return out;
  } catch (error) {
    if (!auth.currentUser || auth.currentUser.uid !== uid) return {};
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }
}

export async function saveStudentPhotoToCloud(
  uid: string,
  studentId: string,
  photoDataUrl: string
): Promise<void> {
  if (
    !isValidId(uid) ||
    !isValidId(studentId) ||
    !auth.currentUser ||
    auth.currentUser.uid !== uid
  ) {
    return;
  }

  const trimmed = photoDataUrl.trim();
  if (!trimmed) {
    await deleteStudentPhotoFromCloud(uid, studentId);
    return;
  }
  if (!isValidStudentPhotoDataUrl(trimmed)) {
    throw new Error('ទម្រង់ ឬទំហំរូបថតសិស្សមិនត្រឹមត្រូវទេ។');
  }

  const docPath = `users/${uid}/studentPhotos/${studentId}`;
  const photoRef = doc(db, 'users', uid, 'studentPhotos', studentId);
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const cacheKey = `${uid}:${studentId}`;

  let cachedCreatedAt = photoCreatedAtCache.get(cacheKey);
  if (!cachedCreatedAt) {
    try {
      const existingSnap = await getDoc(photoRef);
      if (existingSnap.exists()) {
        const rawCreated = existingSnap.data().createdAt;
        if (rawCreated instanceof Timestamp) {
          cachedCreatedAt = rawCreated;
          photoCreatedAtCache.set(cacheKey, rawCreated);
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, docPath);
    }
  }

  if (cachedCreatedAt) {
    try {
      await updateDoc(photoRef, {
        photoDataUrl: trimmed,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }

  let userExists = false;
  try {
    const userSnap = await getDoc(userRef);
    userExists = userSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  try {
    if (!userExists) {
      const batch = writeBatch(db);
      batch.set(userRef, {
        uid,
        createdAt: serverTimestamp(),
      });
      batch.set(photoRef, {
        userId: uid,
        studentId,
        photoDataUrl: trimmed,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await setDoc(photoRef, {
        userId: uid,
        studentId,
        photoDataUrl: trimmed,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const createdSnap = await getDoc(photoRef);
    if (
      createdSnap.exists() &&
      createdSnap.data().createdAt instanceof Timestamp
    ) {
      photoCreatedAtCache.set(
        cacheKey,
        createdSnap.data().createdAt as Timestamp
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function deleteStudentPhotoFromCloud(
  uid: string,
  studentId: string
): Promise<void> {
  if (
    !isValidId(uid) ||
    !isValidId(studentId) ||
    !auth.currentUser ||
    auth.currentUser.uid !== uid
  ) {
    return;
  }

  const docPath = `users/${uid}/studentPhotos/${studentId}`;
  const photoRef = doc(db, 'users', uid, 'studentPhotos', studentId);

  let exists = false;
  try {
    const snap = await getDoc(photoRef);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  if (!exists) {
    photoCreatedAtCache.delete(`${uid}:${studentId}`);
    return;
  }

  try {
    await deleteDoc(photoRef);
    photoCreatedAtCache.delete(`${uid}:${studentId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      const reader = new FileReader();
      reader.onload = () => {
        const fallbackImg = new Image();
        fallbackImg.onload = () => resolve(fallbackImg);
        fallbackImg.onerror = () =>
          reject(new Error('មិនអាចអានឯកសាររូបភាពនេះបានទេ។'));
        fallbackImg.src = String(reader.result || '');
      };
      reader.onerror = () =>
        reject(new Error('មិនអាចអានឯកសាររូបភាពនេះបានទេ។'));
      reader.readAsDataURL(file);
    };
    img.src = objectUrl;
  });
}

export async function compressStudentPhoto(file: File): Promise<string> {
  const looksLikeImage =
    file.type.startsWith('image/') ||
    /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name);
  if (!looksLikeImage) {
    throw new Error('សូមជ្រើសរើសឯកសាររូបភាព (JPG, PNG ឬ WebP)។');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('ទំហំរូបភាពធំពេក (> 20MB)។ សូមជ្រើសរើសរូបភាពតូចជាងនេះ។');
  }

  const img = await loadImageElement(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  if (!srcWidth || !srcHeight) {
    throw new Error('រូបភាពមិនត្រឹមត្រូវទេ។ សូមសាកល្បងរូបភាពផ្សេងទៀត។');
  }

  const cropSize = Math.min(srcWidth, srcHeight);
  const sx = Math.floor((srcWidth - cropSize) / 2);
  const sy = Math.floor((srcHeight - cropSize) / 2);

  const attempts: { size: number; quality: number }[] = [
    { size: 192, quality: 0.82 },
    { size: 160, quality: 0.72 },
    { size: 144, quality: 0.62 },
    { size: 128, quality: 0.54 },
  ];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('កម្មវិធី Browser មិនគាំទ្រការបំលែងរូបភាពទេ។');
  }

  for (const attempt of attempts) {
    canvas.width = attempt.size;
    canvas.height = attempt.size;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, attempt.size, attempt.size);
    ctx.drawImage(
      img,
      sx,
      sy,
      cropSize,
      cropSize,
      0,
      0,
      attempt.size,
      attempt.size
    );
    const dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
    if (
      dataUrl.length <= STUDENT_PHOTO_LIMITS.TARGET_COMPRESSED_MAX &&
      STUDENT_PHOTO_DATA_URL_REGEX.test(dataUrl)
    ) {
      return dataUrl;
    }
  }

  throw new Error(
    'ទំហំរូបភាពនៅតែធំពេកបន្ទាប់ពីបង្រួម។ សូមជ្រើសរើសរូបភាពផ្សេងទៀត។'
  );
}
