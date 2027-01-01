import { User } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { registerVerifiedEmailAccountCheck } from './adminPortal';
import { db } from './firebase';
import {
  GoogleAuthError,
  signInWithQrCredentials,
  verifyAndPrepareQrAuthCredential,
} from './googleAuth';
import { toKhmerDigits } from '../utils/khmerCalendar';

const APP_QR_LOGO_SRC = '/pwa-192x192.png';
let cachedQrLogoPromise: Promise<HTMLImageElement | null> | null = null;

function loadAppLogoImage(): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  if (cachedQrLogoPromise) return cachedQrLogoPromise;

  cachedQrLogoPromise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => {
      cachedQrLogoPromise = null;
      resolve(null);
    };
    img.src = APP_QR_LOGO_SRC;
  });

  return cachedQrLogoPromise;
}

export function formatQrTeacherLabel(params: {
  displayName?: string | null;
  gender?: string | null;
  className?: string | null;
}): string {
  const rawName = (params.displayName || '').trim();
  const isGenericName =
    !rawName ||
    rawName === 'គ្រូបន្ទុកថ្នាក់' ||
    rawName === 'គណនីគ្រូបន្ទុកថ្នាក់' ||
    rawName === 'សូមស្វាគមន៍';
  const hasHonorific = /^(លោកគ្រូ|អ្នកគ្រូ)/.test(rawName);
  const honorific =
    params.gender === 'ប្រុស'
      ? 'លោកគ្រូ '
      : params.gender === 'ស្រី'
      ? 'អ្នកគ្រូ '
      : '';

  const teacherPart = rawName
    ? isGenericName || hasHonorific
      ? rawName
      : `${honorific}${rawName}`
    : 'គ្រូបន្ទុកថ្នាក់';

  const rawClass = (params.className || '')
    .trim()
    .replace(/^ថ្នាក់ទី\s*/, '')
    .replace(/^ថ្នាក់\s*/, '')
    .trim();
  const formattedClass = rawClass
    ? toKhmerDigits(rawClass).replace(/\s*\(\s*/g, ' (').replace(/\s*\)\s*/g, ')').trim()
    : '';

  if (formattedClass && !teacherPart.includes(formattedClass)) {
    return `${teacherPart} - ${formattedClass}`;
  }
  return teacherPart;
}

export const QR_PASS_PREFIX = 'SDQR1';
const QR_PASS_DOC_ID = 'active';
const TOKEN_ID_REGEX = /^[a-zA-Z0-9_-]{32,64}$/;
const QR_KEY_REGEX = /^[a-zA-Z0-9_-]{32,128}$/;

export type QrPassAuthMode = 'qr_credential' | 'user_password';

export interface ActiveUserQrPass {
  tokenId: string;
  qrKey: string;
  payload: string;
  authMode: QrPassAuthMode;
  updatedAtMs: number;
}

interface EncryptedCredEnvelope {
  e: string;
  p: string;
  m: QrPassAuthMode;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array {
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomBase64UrlBytes(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

async function importAesKeyFromQrKey(
  qrKey: string,
  usage: KeyUsage[]
): Promise<CryptoKey> {
  if (!globalThis.crypto?.subtle) {
    throw new GoogleAuthError(
      'កម្មវិធីរុករកនេះមិនគាំទ្រការអ៊ិនគ្រីបសុវត្ថិភាព QR Code (WebCrypto) ទេ។',
      'qr/crypto-unsupported'
    );
  }
  const rawKeyBytes = fromBase64Url(qrKey);
  const keyDigest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    rawKeyBytes as BufferSource
  );
  return globalThis.crypto.subtle.importKey(
    'raw',
    keyDigest,
    { name: 'AES-GCM' },
    false,
    usage
  );
}

async function encryptQrCredentials(
  qrKey: string,
  envelope: EncryptedCredEnvelope
): Promise<{ iv: string; encryptedCred: string }> {
  const aesKey = await importAesKeyFromQrKey(qrKey, ['encrypt']);
  const ivBytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(ivBytes);
  const plaintext = new TextEncoder().encode(JSON.stringify(envelope));
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes },
    aesKey,
    plaintext
  );
  return {
    iv: toBase64Url(ivBytes),
    encryptedCred: toBase64Url(new Uint8Array(ciphertext)),
  };
}

async function decryptQrCredentials(
  qrKey: string,
  iv: string,
  encryptedCred: string
): Promise<EncryptedCredEnvelope> {
  const aesKey = await importAesKeyFromQrKey(qrKey, ['decrypt']);
  const ivBytes = fromBase64Url(iv);
  const cipherBytes = fromBase64Url(encryptedCred);
  const decrypted = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivBytes as BufferSource },
    aesKey,
    cipherBytes as BufferSource
  );
  const parsed = JSON.parse(
    new TextDecoder().decode(decrypted)
  ) as Partial<EncryptedCredEnvelope>;
  if (
    typeof parsed.e !== 'string' ||
    !parsed.e ||
    typeof parsed.p !== 'string' ||
    !parsed.p
  ) {
    throw new Error('Malformed decrypted QR envelope');
  }
  return {
    e: parsed.e,
    p: parsed.p,
    m:
      parsed.m === 'qr_credential' || parsed.m === 'user_password'
        ? parsed.m
        : 'user_password',
  };
}

export function buildQrLoginPayload(tokenId: string, qrKey: string): string {
  return `${QR_PASS_PREFIX}.${tokenId}.${qrKey}`;
}

export function parseQrLoginPayload(
  rawText: string
): { tokenId: string; qrKey: string } | null {
  const trimmed = rawText.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3) return null;
  const [prefix, tokenId, qrKey] = parts;
  if (prefix !== QR_PASS_PREFIX) return null;
  if (!TOKEN_ID_REGEX.test(tokenId) || !QR_KEY_REGEX.test(qrKey)) {
    return null;
  }
  return { tokenId, qrKey };
}

export async function loadUserQrPass(
  user: User
): Promise<ActiveUserQrPass | null> {
  if (!user.uid || !user.emailVerified) return null;
  const userQrRef = doc(db, 'users', user.uid, 'qrPasses', QR_PASS_DOC_ID);
  const snap = await getDoc(userQrRef);
  if (!snap.exists()) return null;

  const data = snap.data();
  const tokenId = typeof data?.tokenId === 'string' ? data.tokenId : '';
  const qrKey = typeof data?.qrKey === 'string' ? data.qrKey : '';
  const authMode: QrPassAuthMode =
    data?.authMode === 'qr_credential' ? 'qr_credential' : 'user_password';

  if (!TOKEN_ID_REGEX.test(tokenId) || !QR_KEY_REGEX.test(qrKey)) {
    return null;
  }

  // Verify the corresponding public lookup envelope still exists and is active
  const passSnap = await getDoc(doc(db, 'qrLoginPasses', tokenId));
  if (!passSnap.exists() || passSnap.data()?.active !== true) {
    return null;
  }

  const updatedAtMs =
    data?.updatedAt && typeof data.updatedAt.toMillis === 'function'
      ? data.updatedAt.toMillis()
      : Date.now();

  return {
    tokenId,
    qrKey,
    payload: buildQrLoginPayload(tokenId, qrKey),
    authMode,
    updatedAtMs,
  };
}

export async function generateOrRotateUserQrPass(
  user: User,
  options?: { currentPassword?: string }
): Promise<ActiveUserQrPass> {
  if (!user.uid || !user.emailVerified) {
    throw new GoogleAuthError(
      'សូមបញ្ជាក់អ៊ីមែលរបស់អ្នកជាមុនសិន មុននឹងបង្កើត QR Code ចូលគណនី។',
      'qr/email-not-verified'
    );
  }

  const userRootRef = doc(db, 'users', user.uid);
  const userQrRef = doc(db, 'users', user.uid, 'qrPasses', QR_PASS_DOC_ID);
  const [userRootSnap, existingQrSnap] = await Promise.all([
    getDoc(userRootRef),
    getDoc(userQrRef),
  ]);

  let previousMode: QrPassAuthMode | undefined;
  let oldTokenId: string | null = null;
  let oldQrSecret: string | null = null;
  let oldPassExists = false;

  if (existingQrSnap.exists()) {
    const prevData = existingQrSnap.data();
    if (
      prevData?.authMode === 'qr_credential' ||
      prevData?.authMode === 'user_password'
    ) {
      previousMode = prevData.authMode;
    }
    if (
      typeof prevData?.tokenId === 'string' &&
      TOKEN_ID_REGEX.test(prevData.tokenId)
    ) {
      oldTokenId = prevData.tokenId;
      const oldPassSnap = await getDoc(doc(db, 'qrLoginPasses', oldTokenId));
      oldPassExists = oldPassSnap.exists();
      if (
        oldPassExists &&
        previousMode === 'qr_credential' &&
        typeof prevData?.qrKey === 'string' &&
        QR_KEY_REGEX.test(prevData.qrKey)
      ) {
        try {
          const oldPassData = oldPassSnap.data();
          if (
            typeof oldPassData?.iv === 'string' &&
            typeof oldPassData?.encryptedCred === 'string'
          ) {
            const decrypted = await decryptQrCredentials(
              prevData.qrKey,
              oldPassData.iv,
              oldPassData.encryptedCred
            );
            oldQrSecret = decrypted.p;
          }
        } catch {
          oldQrSecret = null;
        }
      }
    }
  }

  const cred = await verifyAndPrepareQrAuthCredential(user, {
    currentPassword: options?.currentPassword,
    modeOverride: previousMode === 'qr_credential' ? 'qr_credential' : undefined,
    oldQrSecret,
  });

  // 24 bytes -> 32 base64url chars; 32 bytes -> 43 base64url chars
  const tokenId = randomBase64UrlBytes(24);
  const qrKey = randomBase64UrlBytes(32);
  const { iv, encryptedCred } = await encryptQrCredentials(qrKey, {
    e: cred.email,
    p: cred.secret,
    m: cred.authMode,
  });

  const batch = writeBatch(db);

  if (!userRootSnap.exists()) {
    batch.set(userRootRef, {
      uid: user.uid,
      createdAt: serverTimestamp(),
    });
  }

  if (oldTokenId && oldPassExists && oldTokenId !== tokenId) {
    batch.delete(doc(db, 'qrLoginPasses', oldTokenId));
  }

  batch.set(doc(db, 'qrLoginPasses', tokenId), {
    tokenId,
    userId: user.uid,
    iv,
    encryptedCred,
    authMode: cred.authMode,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (existingQrSnap.exists()) {
    batch.update(userQrRef, {
      tokenId,
      qrKey,
      authMode: cred.authMode,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(userQrRef, {
      userId: user.uid,
      tokenId,
      qrKey,
      authMode: cred.authMode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  void registerVerifiedEmailAccountCheck(cred.email);

  return {
    tokenId,
    qrKey,
    payload: buildQrLoginPayload(tokenId, qrKey),
    authMode: cred.authMode,
    updatedAtMs: Date.now(),
  };
}

export async function revokeUserQrPass(user: User): Promise<void> {
  if (!user.uid || !user.emailVerified) return;
  const userQrRef = doc(db, 'users', user.uid, 'qrPasses', QR_PASS_DOC_ID);
  const snap = await getDoc(userQrRef);
  if (!snap.exists()) return;

  const tokenId = snap.data()?.tokenId;
  if (typeof tokenId === 'string' && TOKEN_ID_REGEX.test(tokenId)) {
    const passRef = doc(db, 'qrLoginPasses', tokenId);
    const passSnap = await getDoc(passRef);
    if (passSnap.exists()) {
      await deleteDoc(passRef);
    }
  }
  await deleteDoc(userQrRef);
}

export async function authenticateWithScannedQrCode(
  rawQrText: string
): Promise<User> {
  const parsed = parseQrLoginPayload(rawQrText);
  if (!parsed) {
    throw new GoogleAuthError(
      'QR Code នេះមិនមែនជា QR Code គណនី School Digital ត្រឹមត្រូវទេ។',
      'qr/invalid-format'
    );
  }

  const passSnap = await getDoc(doc(db, 'qrLoginPasses', parsed.tokenId));
  if (!passSnap.exists()) {
    throw new GoogleAuthError(
      'QR Code នេះត្រូវបានបិទដំណើរការ ឬជំនួសដោយ QR Code ថ្មីរួចហើយ។',
      'qr/not-found'
    );
  }

  const data = passSnap.data();
  if (
    data?.active !== true ||
    typeof data?.iv !== 'string' ||
    typeof data?.encryptedCred !== 'string'
  ) {
    throw new GoogleAuthError(
      'QR Code នេះមិនមានសុពលភាពទៀតទេ។',
      'qr/inactive'
    );
  }

  let envelope: EncryptedCredEnvelope;
  try {
    envelope = await decryptQrCredentials(
      parsed.qrKey,
      data.iv,
      data.encryptedCred
    );
  } catch {
    throw new GoogleAuthError(
      'មិនអាចផ្ទៀងផ្ទាត់ QR Code នេះបានទេ។ សូមទាញយក QR Code ថ្មីពីព័ត៌មានគណនី។',
      'qr/decrypt-failed'
    );
  }

  return signInWithQrCredentials({
    email: envelope.e,
    secret: envelope.p,
  });
}

export async function renderQrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: 360,
    margin: 3,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export async function downloadAccountQrCardPng(params: {
  payload: string;
  displayName?: string | null;
  email?: string | null;
  gender?: string | null;
  className?: string | null;
  schoolName?: string | null;
}): Promise<void> {
  const width = 640;
  const height = 780;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('មិនអាចបង្កើតរូបភាព QR Code បានទេ។');
  }

  // Ensure Khmer Muol web font is loaded before painting onto canvas
  if (typeof document !== 'undefined' && document.fonts?.load) {
    try {
      await Promise.race([
        Promise.allSettled([
          document.fonts.load('400 21px "Khmer OS Muol Light"'),
          document.fonts.load('400 21px "Moul"'),
        ]),
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]);
    } catch {
      // Proceed with fallback fonts if Font Loading API fails
    }
  }

  // Crisp light card surface
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, width, height);

  // Inner white card container
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(28, 28, width - 56, height - 56, 28);
  ctx.fill();
  ctx.stroke();

  // Blue header band inside card
  const headerTop = 28;
  const headerHeight = 122;
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.roundRect(28, headerTop, width - 56, headerHeight, [28, 28, 0, 0]);
  ctx.fill();

  // App logo placed on the top-left corner of the blue header band
  const logo = await loadAppLogoImage();
  const logoSize = 78;
  const logoX = 28 + 22;
  if (logo) {
    const logoCenterX = logoX + logoSize / 2;
    const logoCenterY = headerTop + headerHeight / 2;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // Crisp white circular ring around the badge
    ctx.beginPath();
    ctx.arc(logoCenterX, logoCenterY, logoSize / 2 + 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(logoCenterX, logoCenterY, logoSize / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(
      logo,
      logoX,
      logoCenterY - logoSize / 2,
      logoSize,
      logoSize
    );
    ctx.restore();
  }

  // Centered app title and school name (Khmer OS Muol Light) inside the blue header band
  const cleanSchoolName = (params.schoolName || '').trim();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 30px "Noto Sans Khmer", "Battambang", sans-serif';

  if (cleanSchoolName) {
    ctx.fillText('School Digital', width / 2, 74);

    // Keep centered school name clear of the left logo badge
    const maxSchoolWidth = logo
      ? (width / 2 - (logoX + logoSize + 18)) * 2
      : width - 104;
    let schoolFontSize = 21;
    const schoolFontFamily =
      '"Khmer OS Muol Light", "Moul", "Hanuman", serif';
    ctx.fillStyle = '#ffffff';
    ctx.font = `400 ${schoolFontSize}px ${schoolFontFamily}`;
    while (
      schoolFontSize > 13 &&
      ctx.measureText(cleanSchoolName).width > maxSchoolWidth
    ) {
      schoolFontSize -= 1;
      ctx.font = `400 ${schoolFontSize}px ${schoolFontFamily}`;
    }
    ctx.fillText(cleanSchoolName, width / 2, 120, maxSchoolWidth);
  } else {
    ctx.textBaseline = 'middle';
    ctx.fillText('School Digital', width / 2, headerTop + headerHeight / 2);
    ctx.textBaseline = 'alphabetic';
  }

  // Teacher label with honorific and class name
  const teacherLabel = formatQrTeacherLabel({
    displayName: params.displayName,
    gender: params.gender,
    className: params.className,
  });
  const cleanEmail = (params.email || '').trim();

  const maxNameWidth = width - 104;
  let nameFontSize = 24;
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 ${nameFontSize}px "Noto Sans Khmer", "Battambang", sans-serif`;
  while (
    nameFontSize > 16 &&
    ctx.measureText(teacherLabel).width > maxNameWidth
  ) {
    nameFontSize -= 1;
    ctx.font = `700 ${nameFontSize}px "Noto Sans Khmer", "Battambang", sans-serif`;
  }
  ctx.fillText(teacherLabel, width / 2, 194, maxNameWidth);

  if (cleanEmail) {
    ctx.fillStyle = '#475569';
    ctx.font = '500 16px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(cleanEmail.slice(0, 56), width / 2, 226, maxNameWidth);
  }

  // Pure white QR code frame with quiet border (clean, unobstructed QR modules)
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, params.payload, {
    width: 360,
    margin: 4,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });

  const qrBoxSize = 392;
  const qrBoxX = (width - qrBoxSize) / 2;
  const qrBoxY = 256;

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 20);
  ctx.fill();
  ctx.stroke();

  ctx.drawImage(qrCanvas, (width - 360) / 2, qrBoxY + 16, 360, 360);

  // Security & scan instruction footer
  ctx.fillStyle = '#1e293b';
  ctx.font = '600 16px "Noto Sans Khmer", "Battambang", sans-serif';
  ctx.fillText('ស្កេន ឬជ្រើសរូបភាព QR នេះក្នុងផ្ទាំងចូលគណនី', width / 2, 692);

  ctx.fillStyle = '#b45309';
  ctx.font = '500 14px "Noto Sans Khmer", "Battambang", sans-serif';
  ctx.fillText(
    'សូមរក្សាទុក QR Code នេះជាការសម្ងាត់ កុំចែករំលែកឱ្យអ្នកដទៃ',
    width / 2,
    724
  );

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png')
  );
  if (!blob) {
    throw new Error('មិនអាចទាញយករូបភាព QR Code បានទេ។');
  }

  const safeSlug = teacherLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '');
  const filename = `school-digital-qr${safeSlug ? `-${safeSlug}` : ''}.png`;
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function tryJsQrOnRegion(
  source: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  targetSize: number
): string | null {
  if (sw <= 0 || sh <= 0) return null;
  const scale = Math.min(1, targetSize / Math.max(sw, sh));
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, dw, dh);
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, dw, dh);

  const imgData = ctx.getImageData(0, 0, dw, dh);
  const decoded = jsQR(imgData.data, dw, dh, {
    inversionAttempts: 'attemptBoth',
  });
  return decoded?.data ? decoded.data.trim() : null;
}

export async function decodeQrFromImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('សូមជ្រើសរើសឯកសាររូបភាព (PNG, JPG, WebP) ប៉ុណ្ណោះ។');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('ទំហំរូបភាពធំពេក (លើស 12MB)។ សូមជ្រើសរូបភាពតូចជាងនេះ។');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error('មិនអាចបើករូបភាពនេះបានទេ។ សូមសាកល្បងរូបភាពផ្សេង។'));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;

    // 1. Native BarcodeDetector fallback if supported by browser
    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        const DetectorCtor = (
          window as unknown as {
            BarcodeDetector: new (opts: { formats: string[] }) => {
              detect: (
                src: ImageBitmapSource
              ) => Promise<Array<{ rawValue?: string }>>;
            };
          }
        ).BarcodeDetector;
        const detector = new DetectorCtor({ formats: ['qr_code'] });
        const detected = await detector.detect(img);
        const match = detected.find((item) => Boolean(item.rawValue));
        if (match?.rawValue) {
          return match.rawValue.trim();
        }
      } catch {
        // Fallback to multi-scale jsQR below
      }
    }

    // 2. Multi-resolution full-frame passes (handles large phone screenshots + downloaded cards)
    for (const targetDim of [1400, 900, 600]) {
      const res = tryJsQrOnRegion(img, 0, 0, natW, natH, targetDim);
      if (res) return res;
    }

    // 3. Center crop fallback for cards / tall screenshots
    const minSide = Math.min(natW, natH);
    const cropX = Math.max(0, Math.round((natW - minSide) / 2));
    const cropY = Math.max(0, Math.round((natH - minSide) / 2));
    const centerRes = tryJsQrOnRegion(img, cropX, cropY, minSide, minSide, 900);
    if (centerRes) return centerRes;

    throw new Error(
      'រកមិនឃើញ QR Code ក្នុងរូបភាពនេះទេ។ សូមជ្រើសរូបភាព QR Code ច្បាស់ជាងនេះ។'
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
