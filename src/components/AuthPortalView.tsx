import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import jsQR from 'jsqr';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  Hourglass,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Moon,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Sun,
  User as UserIcon,
  VideoOff,
  X,
} from 'lucide-react';
import { canUseRedirectFlow, isInAppBrowser, isInIframe } from '../services/googleAuth';
import { decodeQrFromImageFile } from '../services/qrAuth';
import { ThemeMode } from '../utils/theme';
import { AccountApprovalStatus } from '../constants/admin';

export type AuthPortalScreen =
  | 'signin'
  | 'signup'
  | 'reset'
  | 'qr-scan'
  | 'verify-email'
  | 'pending-approval';

interface AuthPortalViewProps {
  initialScreen?: AuthPortalScreen;
  user: User | null;
  pendingApprovalInfo?: {
    displayName: string;
    email: string;
    schoolCode: string;
    schoolName: string;
    status: AccountApprovalStatus;
  } | null;
  allowPublicSignup: boolean;
  themeMode: ThemeMode;
  onToggleTheme: () => void;
  isGoogleLoading?: boolean;
  isCheckingVerification?: boolean;
  isResendingVerification?: boolean;
  isCheckingApproval?: boolean;
  externalBanner?: {
    type: 'success' | 'error' | 'warning';
    text: string;
    isAuthHelp?: boolean;
  } | null;
  onDismissExternalBanner?: () => void;
  onEmailSignIn: (params: {
    email: string;
    password: string;
    rememberMe: boolean;
  }) => Promise<void>;
  onEmailSignUp: (params: {
    displayName: string;
    email: string;
    password: string;
    schoolCode: string;
  }) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
  onCheckRegisteredEmail: (email: string) => Promise<boolean>;
  onQrSignIn: (rawQrText: string) => Promise<void>;
  onGoogleSignIn: () => void;
  onGoogleRedirect?: () => void;
  onRefreshVerification: () => Promise<void>;
  onResendVerification: () => Promise<void>;
  onCheckApprovalStatus: () => Promise<void>;
  onBindSchoolCode?: (schoolCode: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}

type EmailLookupStatus =
  | 'idle'
  | 'checking'
  | 'registered'
  | 'unregistered'
  | 'error';

const REMEMBER_EMAIL_KEY = 'khmer_classbook_remember_email_v1';

function computePasswordStrength(pw: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  barColor: string;
  textColor: string;
} {
  if (!pw) {
    return {
      score: 0,
      label: 'យ៉ាងតិច ៦ តួអក្សរ',
      barColor: 'bg-slate-200 dark:bg-slate-700',
      textColor: 'text-slate-500 dark:text-slate-400',
    };
  }
  let points = 0;
  if (pw.length >= 6) points++;
  if (pw.length >= 8) points++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) points++;
  if (/[0-9]/.test(pw) || /[^a-zA-Z0-9]/.test(pw)) points++;

  if (pw.length < 6 || points <= 1) {
    return {
      score: 1,
      label: 'ខ្សោយ · ត្រូវមានយ៉ាងតិច ៦ តួអក្សរ',
      barColor: 'bg-rose-500',
      textColor: 'text-rose-600 dark:text-rose-400',
    };
  }
  if (points === 2) {
    return {
      score: 2,
      label: 'មធ្យម · យ៉ាងតិច ៦ តួអក្សរ',
      barColor: 'bg-amber-500',
      textColor: 'text-amber-600 dark:text-amber-400',
    };
  }
  if (points === 3) {
    return {
      score: 3,
      label: 'ពាក្យសម្ងាត់ល្អ · យ៉ាងតិច ៦ តួអក្សរ',
      barColor: 'bg-emerald-500',
      textColor: 'text-emerald-600 dark:text-emerald-400',
    };
  }
  return {
    score: 4,
    label: 'ពាក្យសម្ងាត់រឹងមាំ · សុវត្ថិភាពខ្ពស់',
    barColor: 'bg-emerald-600',
    textColor: 'text-emerald-600 dark:text-emerald-400',
  };
}

function GoogleLogoSvg() {
  return (
    <svg className="w-4.5 h-4.5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export const AuthPortalView: React.FC<AuthPortalViewProps> = ({
  initialScreen = 'signin',
  user,
  pendingApprovalInfo,
  allowPublicSignup,
  themeMode,
  onToggleTheme,
  isGoogleLoading = false,
  isCheckingVerification = false,
  isResendingVerification = false,
  isCheckingApproval = false,
  externalBanner,
  onDismissExternalBanner,
  onEmailSignIn,
  onEmailSignUp,
  onResetPassword,
  onCheckRegisteredEmail,
  onQrSignIn,
  onGoogleSignIn,
  onGoogleRedirect,
  onRefreshVerification,
  onResendVerification,
  onCheckApprovalStatus,
  onBindSchoolCode,
  onSignOut,
}) => {
  const [screen, setScreen] = useState<AuthPortalScreen>(initialScreen);
  const [pendingBindCode, setPendingBindCode] = useState('');
  const [isBindingSchoolCode, setIsBindingSchoolCode] = useState(false);
  const [bindCodeError, setBindCodeError] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem(REMEMBER_EMAIL_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [acceptTerms, setAcceptTerms] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showSchoolCodeHelp, setShowSchoolCodeHelp] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [showAdminContact, setShowAdminContact] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resetSentEmail, setResetSentEmail] = useState<string | null>(null);
  const [resendCooldownSec, setResendCooldownSec] = useState<number>(0);
  const [resetLookupStatus, setResetLookupStatus] =
    useState<EmailLookupStatus>('idle');
  const [resetLookupError, setResetLookupError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scanRafRef = useRef<number | null>(null);
  const qrFileInputRef = useRef<HTMLInputElement | null>(null);
  const qrAuthInFlightRef = useRef<boolean>(false);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [isQrAuthenticating, setIsQrAuthenticating] = useState(false);

  const stopCamera = useCallback(() => {
    if (scanRafRef.current !== null) {
      cancelAnimationFrame(scanRafRef.current);
      scanRafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    setIsCameraStarting(false);
  }, []);

  useEffect(() => {
    setScreen(initialScreen);
    setErrorMsg(null);
  }, [initialScreen]);

  useEffect(() => {
    if (screen !== 'qr-scan') {
      stopCamera();
    }
  }, [screen, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Debounced lookup checking whether email belongs to a registered School Digital account
  useEffect(() => {
    if (screen !== 'reset') {
      setResetLookupStatus('idle');
      setResetLookupError(null);
      return;
    }

    const trimmedEmail = email.trim().toLowerCase();
    setResetLookupError(null);

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setResetLookupStatus('idle');
      return;
    }

    let cancelled = false;
    setResetLookupStatus('checking');

    const timer = setTimeout(() => {
      void onCheckRegisteredEmail(trimmedEmail)
        .then((isRegistered) => {
          if (cancelled) return;
          setResetLookupStatus(isRegistered ? 'registered' : 'unregistered');
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setResetLookupStatus('error');
          setResetLookupError(
            err instanceof Error
              ? err.message
              : 'មិនអាចផ្ទៀងផ្ទាត់អ៊ីមែលបានទេ។ សូមព្យាយាមម្តងទៀត។'
          );
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [screen, email, onCheckRegisteredEmail]);

  // Start 45s cooldown when entering verify-email screen
  useEffect(() => {
    if (screen === 'verify-email') {
      setResendCooldownSec(45);
    } else {
      setResendCooldownSec(0);
    }
  }, [screen]);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const t = setTimeout(() => {
      setResendCooldownSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(t);
  }, [resendCooldownSec]);

  // Automatically re-check verification status when returning from email tab
  useEffect(() => {
    if (screen !== 'verify-email') return;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void onRefreshVerification();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [screen, onRefreshVerification]);

  const submitScannedQrPayload = useCallback(
    async (rawQrText: string) => {
      if (qrAuthInFlightRef.current) return;
      qrAuthInFlightRef.current = true;
      setIsQrAuthenticating(true);
      setErrorMsg(null);
      try {
        await onQrSignIn(rawQrText);
      } catch (err: unknown) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'មិនអាចចូលគណនីតាម QR Code នេះបានទេ។'
        );
      } finally {
        qrAuthInFlightRef.current = false;
        setIsQrAuthenticating(false);
      }
    },
    [onQrSignIn]
  );

  useEffect(() => {
    if (!isCameraActive || screen !== 'qr-scan') return;
    const videoEl = videoRef.current;
    const stream = streamRef.current;
    if (!videoEl || !stream) return;

    let cancelled = false;
    videoEl.srcObject = stream;
    void videoEl.play().catch(() => {
      if (!cancelled) {
        stopCamera();
        setErrorMsg('មិនអាចចាក់រូបភាពកាមេរ៉ាបានទេ។ សូមសាកល្បងជ្រើសរូបភាព QR ជំនួសវិញ។');
      }
    });

    if (!scanCanvasRef.current) {
      scanCanvasRef.current = document.createElement('canvas');
    }

    let lastScanAt = 0;
    let frameIndex = 0;

    const tick = (now: number) => {
      if (cancelled) return;
      if (
        !qrAuthInFlightRef.current &&
        videoEl.readyState >= 2 &&
        videoEl.videoWidth > 0 &&
        videoEl.videoHeight > 0 &&
        now - lastScanAt >= 120
      ) {
        lastScanAt = now;
        frameIndex += 1;

        const maxDim = 640;
        const vw = videoEl.videoWidth;
        const vh = videoEl.videoHeight;
        const scale = Math.min(1, maxDim / Math.max(vw, vh));
        const cw = Math.max(1, Math.round(vw * scale));
        const ch = Math.max(1, Math.round(vh * scale));

        const canvas = scanCanvasRef.current;
        if (canvas) {
          if (canvas.width !== cw) canvas.width = cw;
          if (canvas.height !== ch) canvas.height = ch;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(videoEl, 0, 0, cw, ch);
            const imgData = ctx.getImageData(0, 0, cw, ch);
            const detected = jsQR(imgData.data, cw, ch, {
              inversionAttempts: frameIndex % 4 === 0 ? 'attemptBoth' : 'dontInvert',
            });
            if (detected?.data) {
              stopCamera();
              void submitScannedQrPayload(detected.data);
              return;
            }
          }
        }
      }
      scanRafRef.current = requestAnimationFrame(tick);
    };

    scanRafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (scanRafRef.current !== null) {
        cancelAnimationFrame(scanRafRef.current);
        scanRafRef.current = null;
      }
    };
  }, [isCameraActive, screen, stopCamera, submitScannedQrPayload]);

  const handleToggleCamera = async () => {
    if (isQrAuthenticating) return;
    if (isCameraActive || isCameraStarting) {
      stopCamera();
      return;
    }

    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        'កម្មវិធីរុករកនេះមិនគាំទ្រការបើកកាមេរ៉ាដោយផ្ទាល់ទេ។ សូមចុច «ជ្រើសរើសរូបភាព QR» ជំនួសវិញ។'
      );
      return;
    }

    setIsCameraStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setIsCameraActive(true);
    } catch (err: unknown) {
      stopCamera();
      const errName =
        typeof err === 'object' && err !== null && 'name' in err
          ? String((err as { name?: unknown }).name || '')
          : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setErrorMsg(
          'អ្នកមិនទាន់បានអនុញ្ញាតសិទ្ធិប្រើកាមេរ៉ាទេ។ សូមអនុញ្ញាតកាមេរ៉ាក្នុង Browser ឬចុច «ជ្រើសរើសរូបភាព QR»។'
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setErrorMsg(
          'រកមិនឃើញកាមេរ៉ានៅលើឧបករណ៍នេះទេ។ សូមប្រើប៊ូតុង «ជ្រើសរើសរូបភាព QR» ជំនួសវិញ។'
        );
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        setErrorMsg(
          'កាមេរ៉ាកំពុងត្រូវបានប្រើប្រាស់ដោយកម្មវិធីផ្សេង។ សូមបិទកម្មវិធីនោះ ឬជ្រើសរូបភាព QR ជំនួសវិញ។'
        );
      } else {
        setErrorMsg(
          'មិនអាចបើកកាមេរ៉ាបានទេ។ សូមប្រើប៊ូតុង «ជ្រើសរើសរូបភាព QR» ជំនួសវិញ។'
        );
      }
    } finally {
      setIsCameraStarting(false);
    }
  };

  const handleQrImageSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    stopCamera();
    setErrorMsg(null);
    setIsQrAuthenticating(true);
    try {
      const decodedPayload = await decodeQrFromImageFile(file);
      await onQrSignIn(decodedPayload);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'មិនអាចអាន QR Code ពីរូបភាពនេះបានទេ។'
      );
    } finally {
      setIsQrAuthenticating(false);
    }
  };

  const strength = useMemo(() => computePasswordStrength(password), [password]);

  const switchScreen = (next: AuthPortalScreen) => {
    if (next !== 'qr-scan') {
      stopCamera();
    }
    setScreen(next);
    setErrorMsg(null);
    setResetSentEmail(null);
    setPassword('');
    setShowPassword(false);
    onDismissExternalBanner?.();
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg('សូមបញ្ចូលអាសយដ្ឋានអ៊ីមែលរបស់អ្នក។');
      return;
    }
    if (!password) {
      setErrorMsg('សូមបញ្ចូលពាក្យសម្ងាត់របស់អ្នក។');
      return;
    }

    setIsSubmitting(true);
    try {
      try {
        if (rememberMe) {
          localStorage.setItem(REMEMBER_EMAIL_KEY, cleanEmail);
        } else {
          localStorage.removeItem(REMEMBER_EMAIL_KEY);
        }
      } catch {
        // ignore storage errors
      }
      await onEmailSignIn({ email: cleanEmail, password, rememberMe });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចចូលគណនីបានទេ។');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);

    const cleanName = displayName.trim();
    const cleanEmail = email.trim();
    const cleanCode = schoolCode.trim().toUpperCase();

    if (!cleanName) {
      setErrorMsg('សូមបញ្ចូលឈ្មោះគ្រូបន្ទុកថ្នាក់។');
      return;
    }
    if (!cleanEmail) {
      setErrorMsg('សូមបញ្ចូលអាសយដ្ឋានអ៊ីមែលរបស់អ្នក។');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៦ តួអក្សរ។');
      return;
    }
    if (!allowPublicSignup && !cleanCode) {
      setErrorMsg(
        'ការចុះឈ្មោះសាធារណៈត្រូវបានបិទ។ សូមបញ្ចូលកូដសាលា (ពី Admin) ឬប្រើអ៊ីមែលដែល Admin បានអញ្ជើញ។'
      );
      return;
    }
    if (!acceptTerms) {
      setErrorMsg('សូមធីកយល់ព្រមតាមលក្ខខណ្ឌប្រើប្រាស់ជាមុនសិន។');
      return;
    }

    setIsSubmitting(true);
    try {
      await onEmailSignUp({
        displayName: cleanName,
        email: cleanEmail,
        password,
        schoolCode: cleanCode,
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចបង្កើតគណនីបានទេ។');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || resetLookupStatus !== 'registered') return;
    setErrorMsg(null);

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg('សូមបញ្ចូលអាសយដ្ឋានអ៊ីមែលរបស់អ្នក។');
      return;
    }

    setIsSubmitting(true);
    try {
      const stillRegistered = await onCheckRegisteredEmail(cleanEmail);
      if (!stillRegistered) {
        setResetLookupStatus('unregistered');
        return;
      }
      await onResetPassword(cleanEmail);
      setResetSentEmail(cleanEmail);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'មិនអាចផ្ញើអ៊ីមែលកំណត់ពាក្យសម្ងាត់ថ្មីបានទេ។'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendClick = async () => {
    if (resendCooldownSec > 0 || isResendingVerification) return;
    setErrorMsg(null);
    try {
      await onResendVerification();
      setResendCooldownSec(45);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចផ្ញើតំណបញ្ជាក់ម្តងទៀតបានទេ។'
      );
    }
  };

  const renderStepper = (currentStep: 2 | 3) => (
    <div className="w-full max-w-[380px] mx-auto mb-6">
      <div className="flex items-start justify-between gap-2">
        {/* Step 1 */}
        <div className="flex flex-col items-center text-center flex-1">
          <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs">
            <Check className="w-4 h-4 stroke-[2.75]" />
          </div>
          <span className="mt-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            បង្កើតគណនី
          </span>
        </div>

        <div className="h-[2px] flex-1 bg-emerald-400/80 mt-4 -mx-3" />

        {/* Step 2 */}
        <div className="flex flex-col items-center text-center flex-1">
          {currentStep > 2 ? (
            <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs">
              <Check className="w-4 h-4 stroke-[2.75]" />
            </div>
          ) : (
            <div className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shadow-sm shadow-blue-600/30">
              2
            </div>
          )}
          <span
            className={`mt-1.5 text-[11px] font-semibold ${
              currentStep > 2
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-blue-700 dark:text-blue-400'
            }`}
          >
            បញ្ជាក់អ៊ីមែល
          </span>
        </div>

        <div
          className={`h-[2px] flex-1 mt-4 -mx-3 ${
            currentStep === 3
              ? 'bg-blue-500/70'
              : 'bg-slate-200 dark:bg-slate-700'
          }`}
        />

        {/* Step 3 */}
        <div className="flex flex-col items-center text-center flex-1">
          <div
            className={`w-8 h-8 rounded-full text-xs font-bold flex items-center justify-center ${
              currentStep === 3
                ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            3
          </div>
          <span
            className={`mt-1.5 text-[11px] font-semibold ${
              currentStep === 3
                ? 'text-blue-700 dark:text-blue-400'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            Admin អនុម័ត
          </span>
        </div>
      </div>
    </div>
  );

  const activeError = errorMsg || (externalBanner?.type === 'error' ? externalBanner.text : null);
  const activeNotice = externalBanner && externalBanner.type !== 'error' ? externalBanner : null;

  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-[#edf3ff] via-[#f6f9ff] to-[#eef2ff] dark:from-[#090f1d] dark:via-[#0d1527] dark:to-[#0b1120] text-slate-900 dark:text-slate-100 flex flex-col justify-between px-4 py-6 sm:py-10 relative overflow-x-clip">
      {/* Top Right Theme Toggle */}
      <div className="w-full max-w-5xl mx-auto flex justify-end">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={
            themeMode === 'dark' ? 'ប្តូរទៅរចនាបថភ្លឺ' : 'ប្តូរទៅរចនាបថងងឹត'
          }
          title={
            themeMode === 'dark' ? 'ប្តូរទៅរចនាបថភ្លឺ' : 'ប្តូរទៅរចនាបថងងឹត'
          }
          className="w-10 h-10 rounded-full border border-slate-200/90 dark:border-slate-700 bg-white/90 dark:bg-slate-800/90 hover:bg-white dark:hover:bg-slate-700 text-slate-700 dark:text-amber-300 shadow-xs flex items-center justify-center transition-all cursor-pointer"
        >
          {themeMode === 'dark' ? (
            <Sun className="w-4.5 h-4.5" />
          ) : (
            <Moon className="w-4.5 h-4.5" />
          )}
        </button>
      </div>

      {/* Main Centered Container */}
      <main className="w-full max-w-[430px] mx-auto my-auto py-4">
        {/* SCREEN 1: SIGN IN */}
        {screen === 'signin' && (
          <div className="space-y-5">
            {/* Brand Lockup */}
            <div className="flex flex-col items-center text-center">
              <img
                src="/assets/aistudio/Gemini_Generated_Image_32m1mh32m1mh32m1_fc5b9cee.jpg"
                alt="School Digital"
                className="w-16 h-16 rounded-full object-cover ring-2 ring-slate-200 dark:ring-slate-700 shadow-md mb-3"
              />
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                School Digital
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                កម្មវិធីសម្រាប់គ្រូបន្ទុកថ្នាក់
              </p>
            </div>

            {/* White Auth Card */}
            <div className="bg-white/95 dark:bg-slate-900/95 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-[0_14px_40px_-18px_rgba(30,58,138,0.22)] dark:shadow-black/50 p-5 sm:p-7 space-y-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                ចូលគណនី
              </h2>

              {/* External / Auth Feedback Banner */}
              {(activeError || activeNotice) && (
                <div
                  role="alert"
                  className={`rounded-2xl border px-3.5 py-2.5 text-xs font-medium space-y-2 ${
                    activeError
                      ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200'
                      : activeNotice?.type === 'warning'
                      ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100'
                      : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-100'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">
                      {activeError || activeNotice?.text}
                    </span>
                  </div>
                  {externalBanner?.isAuthHelp && (
                    <div className="flex flex-wrap items-center gap-2 pl-6">
                      {canUseRedirectFlow() ? (
                        <button
                          type="button"
                          onClick={onGoogleRedirect}
                          disabled={isGoogleLoading}
                          className="btn-secondary min-h-[34px] px-3 rounded-xl text-[11px] font-semibold cursor-pointer"
                        >
                          ចូលតាមទំព័រផ្ទាល់ (Redirect)
                        </button>
                      ) : isInIframe() ? (
                        <a
                          href={typeof window !== 'undefined' ? window.location.href : '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-secondary min-h-[34px] px-3 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <span>បើកក្នុង Tab ថ្មី</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : null}
                      {isInAppBrowser() && (
                        <span className="text-[11px] opacity-85">
                          គន្លឹះ៖ ចុច ⋮ រួចជ្រើស «Open in Chrome / Safari»
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Email / Password Form */}
              <form onSubmit={handleSignInSubmit} className="space-y-3.5">
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    អ៊ីមែល
                  </span>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="teacher@example.com"
                      autoComplete="email"
                      inputMode="email"
                      disabled={isSubmitting}
                      required
                      className="w-full min-h-[46px] pl-10 pr-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 text-sm font-mono-num text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    ពាក្យសម្ងាត់
                  </span>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="current-password"
                      disabled={isSubmitting}
                      required
                      className="w-full min-h-[46px] pl-10 pr-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? 'លាក់ពាក្យសម្ងាត់' : 'បង្ហាញពាក្យសម្ងាត់'
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </label>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
                    />
                    <span>ចងចាំខ្ញុំ</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => switchScreen('reset')}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    ភ្លេចពាក្យសម្ងាត់?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || isGoogleLoading}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-gradient-to-b from-[#2563eb] to-[#1d4ed8] hover:brightness-105 text-white text-sm font-bold shadow-md shadow-blue-600/25 flex items-center justify-center gap-2 transition-all active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{isSubmitting ? 'កំពុងចូលគណនី...' : 'ចូលគណនី'}</span>
                </button>
              </form>

              <div className="relative flex items-center py-0.5">
                <div className="flex-1 border-t border-slate-200 dark:border-slate-700" />
                <span className="px-3 text-xs text-slate-400 dark:text-slate-500">
                  ឬ
                </span>
                <div className="flex-1 border-t border-slate-200 dark:border-slate-700" />
              </div>

              {/* Scan QR & Google Sign-In Options */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => switchScreen('qr-scan')}
                  disabled={isGoogleLoading || isSubmitting}
                  className="w-full min-h-[44px] px-4 rounded-xl border border-blue-200/90 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100/80 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 text-sm font-semibold flex items-center justify-center gap-2 shadow-xs transition-all active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                >
                  <QrCode className="w-4 h-4 shrink-0" />
                  <span>Scan QR</span>
                </button>

                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  disabled={isGoogleLoading || isSubmitting}
                  className="w-full min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center justify-center gap-2.5 shadow-xs transition-all active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                >
                  {isGoogleLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  ) : (
                    <GoogleLogoSvg />
                  )}
                  <span>
                    {isGoogleLoading ? 'កំពុងភ្ជាប់ Google...' : 'បន្តជាមួយ Google'}
                  </span>
                </button>
              </div>
            </div>

            <div className="text-center text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              មិនទាន់មានគណនី?{' '}
              <button
                type="button"
                onClick={() => switchScreen('signup')}
                className="font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                បង្កើតគណនីគ្រូ
              </button>
            </div>
          </div>
        )}

        {/* SCREEN 2: SIGN UP STEP 1 / 3 */}
        {screen === 'signup' && (
          <div className="space-y-4">
            {/* Header & 3-segment Progress */}
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => switchScreen('signin')}
                  disabled={isSubmitting}
                  aria-label="ត្រឡប់ក្រោយ"
                  className="w-9 h-9 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-tight">
                    បង្កើតគណនីគ្រូ
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    ជំហាន 1 / 3 · ព័ត៌មានរបស់អ្នក
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <div className="h-1.5 rounded-full bg-blue-600" />
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800" />
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800" />
              </div>
            </div>

            <div className="bg-white/95 dark:bg-slate-900/95 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-[0_14px_40px_-18px_rgba(30,58,138,0.22)] dark:shadow-black/50 p-5 sm:p-6 space-y-4">
              {activeError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-xs font-medium text-rose-900 dark:text-rose-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{activeError}</span>
                </div>
              )}

              {!allowPublicSignup && (
                <div className="rounded-xl border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/40 px-3 py-2 text-[11px] font-medium text-amber-900 dark:text-amber-200">
                  ការចុះឈ្មោះសាធារណៈត្រូវបានកំណត់៖ សូមបញ្ចូលកូដសាលាពី Admin ឬប្រើអ៊ីមែលដែលបានអញ្ជើញ។
                </div>
              )}

              <form onSubmit={handleSignUpSubmit} className="space-y-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    ឈ្មោះគ្រូបន្ទុកថ្នាក់
                  </span>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="ឧ. អ៊ូ លួន"
                      autoComplete="name"
                      disabled={isSubmitting}
                      required
                      className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    អ៊ីមែល
                  </span>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="teacher@example.com"
                      autoComplete="email"
                      inputMode="email"
                      disabled={isSubmitting}
                      required
                      className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 text-sm font-mono-num text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </label>

                <div className="space-y-1.5">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      ពាក្យសម្ងាត់
                    </span>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="យ៉ាងតិច ៦ តួអក្សរ"
                        autoComplete="new-password"
                        disabled={isSubmitting}
                        required
                        className="w-full min-h-[44px] pl-10 pr-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword ? 'លាក់ពាក្យសម្ងាត់' : 'បង្ហាញពាក្យសម្ងាត់'
                        }
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </label>
                  {/* 4-bar strength indicator */}
                  <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                    {[1, 2, 3, 4].map((seg) => (
                      <div
                        key={seg}
                        className={`h-1 rounded-full transition-colors ${
                          strength.score >= seg
                            ? strength.barColor
                            : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                  <p className={`text-[11px] font-medium ${strength.textColor}`}>
                    {strength.label}
                  </p>
                </div>

                <div className="space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    កូដសាលា (ពី Admin){!allowPublicSignup ? ' *' : ''}
                  </span>
                  <div className="relative">
                    <BookOpen className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={schoolCode}
                      onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                      placeholder="ឧ. CHK-2026"
                      disabled={isSubmitting}
                      className="w-full min-h-[44px] pl-10 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 text-sm font-mono-num uppercase text-slate-900 dark:text-slate-100 placeholder:normal-case placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSchoolCodeHelp((prev) => !prev)}
                      aria-label="ព័ត៌មានអំពីកូដសាលា"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                    >
                      <HelpCircle className="w-4 h-4" />
                    </button>
                  </div>
                  {showSchoolCodeHelp && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 rounded-lg px-2.5 py-1.5 border border-slate-200/80 dark:border-slate-700">
                      សូមសួរ Admin សាលារបស់អ្នកសម្រាប់កូដសាលា (ឧ. CHK-2026) ដើម្បីភ្ជាប់ថ្នាក់រៀនដោយស្វ័យប្រវត្តិ។
                    </p>
                  )}
                </div>

                <div className="flex items-start gap-2 pt-0.5">
                  <input
                    id="accept-terms-checkbox"
                    type="checkbox"
                    checked={acceptTerms}
                    onChange={(e) => setAcceptTerms(e.target.checked)}
                    className="w-4 h-4 mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <label
                    htmlFor="accept-terms-checkbox"
                    className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed select-none"
                  >
                    ខ្ញុំយល់ព្រមតាម{' '}
                    <button
                      type="button"
                      onClick={() => setShowTermsModal(true)}
                      className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      លក្ខខណ្ឌប្រើប្រាស់
                    </button>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || isGoogleLoading}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-gradient-to-b from-[#2563eb] to-[#1d4ed8] hover:brightness-105 text-white text-sm font-bold shadow-md shadow-blue-600/25 flex items-center justify-center gap-2 transition-all active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{isSubmitting ? 'កំពុងបង្កើតគណនី...' : 'បន្ត'}</span>
                </button>
              </form>

              <div className="relative flex items-center py-0.5">
                <div className="flex-1 border-t border-slate-200 dark:border-slate-700" />
                <span className="px-3 text-xs text-slate-400 dark:text-slate-500">ឬ</span>
                <div className="flex-1 border-t border-slate-200 dark:border-slate-700" />
              </div>

              <button
                type="button"
                onClick={onGoogleSignIn}
                disabled={isGoogleLoading || isSubmitting}
                className="w-full min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center justify-center gap-2.5 shadow-xs transition-all cursor-pointer disabled:opacity-60"
              >
                {isGoogleLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                ) : (
                  <GoogleLogoSvg />
                )}
                <span>បង្កើតជាមួយ Google</span>
              </button>
            </div>

            <div className="text-center text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              មានគណនីរួចហើយ?{' '}
              <button
                type="button"
                onClick={() => switchScreen('signin')}
                className="font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                ចូលគណនី
              </button>
            </div>
          </div>
        )}

        {/* RESET PASSWORD SCREEN */}
        {screen === 'reset' && (() => {
          const canSendReset = resetLookupStatus === 'registered' && !isSubmitting;
          return (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => switchScreen('signin')}
                disabled={isSubmitting}
                aria-label="ត្រឡប់ក្រោយ"
                className="w-9 h-9 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                  កំណត់ពាក្យសម្ងាត់ថ្មី
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  បញ្ចូលអ៊ីមែលដែលធ្លាប់បានចុះឈ្មោះក្នុង School Digital ដើម្បីទទួលតំណផ្លាស់ប្តូរពាក្យសម្ងាត់
                </p>
              </div>
            </div>

            <div className="bg-white/95 dark:bg-slate-900/95 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-[0_14px_40px_-18px_rgba(30,58,138,0.22)] p-6 space-y-4">
              {activeError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-xs font-medium text-rose-900 dark:text-rose-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{activeError}</span>
                </div>
              )}

              {resetSentEmail && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:text-emerald-200 flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    បានផ្ញើតំណកំណត់ពាក្យសម្ងាត់ថ្មីទៅកាន់{' '}
                    <strong>{resetSentEmail}</strong> រួចរាល់។ សូមពិនិត្យ Inbox ឬ Spam។
                  </span>
                </div>
              )}

              <form onSubmit={handleResetSubmit} className="space-y-3.5">
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    អ៊ីមែល
                  </span>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (resetSentEmail) setResetSentEmail(null);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="teacher@example.com"
                      autoComplete="email"
                      inputMode="email"
                      disabled={isSubmitting}
                      required
                      className="w-full min-h-[46px] pl-10 pr-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </label>

                {resetLookupStatus === 'checking' && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>កំពុងផ្ទៀងផ្ទាត់អ៊ីមែលក្នុងប្រព័ន្ធ...</span>
                  </p>
                )}

                {resetLookupStatus === 'registered' && (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>រកឃើញគណនីក្នុង School Digital · អាចផ្ញើតំណកំណត់ពាក្យសម្ងាត់ថ្មីបាន</span>
                  </p>
                )}

                {resetLookupStatus === 'unregistered' && (
                  <div
                    role="status"
                    className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/50 px-3 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200 space-y-1.5"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                      <span>
                        អ៊ីមែលនេះមិនធ្លាប់បានបង្កើតគណនីជាមួយកម្មវិធី School Digital ទេ។
                        មិនអាចផ្ញើតំណកំណត់ពាក្យសម្ងាត់ថ្មីបានឡើយ។
                      </span>
                    </div>
                    {allowPublicSignup && (
                      <div className="pl-6">
                        <button
                          type="button"
                          onClick={() => switchScreen('signup')}
                          className="font-bold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          បង្កើតគណនីគ្រូថ្មី
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {resetLookupStatus === 'error' && resetLookupError && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400 flex items-start gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{resetLookupError}</span>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={!canSendReset}
                  aria-disabled={!canSendReset}
                  className={`w-full min-h-[46px] px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
                    canSendReset
                      ? 'bg-gradient-to-b from-[#2563eb] to-[#1d4ed8] text-white shadow-md shadow-blue-600/25 hover:brightness-105 cursor-pointer'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300/80 dark:border-slate-700 shadow-none cursor-not-allowed'
                  }`}
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <KeyRound className="w-4 h-4" />
                  )}
                  <span>
                    {isSubmitting ? 'កំពុងផ្ញើ...' : 'ផ្ញើតំណកំណត់ពាក្យសម្ងាត់ថ្មី'}
                  </span>
                </button>
              </form>
            </div>
          </div>
          );
        })()}

        {/* QR SCAN LOGIN SCREEN */}
        {screen === 'qr-scan' && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => switchScreen('signin')}
                disabled={isQrAuthenticating}
                aria-label="ត្រឡប់ក្រោយ"
                className="w-9 h-9 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                  ចូលគណនីដោយ Scan QR
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  ស្កេនតាមកាមេរ៉ា ឬជ្រើសរើសរូបភាព QR Code ពីព័ត៌មានគណនី
                </p>
              </div>
            </div>

            <div className="bg-white/95 dark:bg-slate-900/95 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-[0_14px_40px_-18px_rgba(30,58,138,0.22)] dark:shadow-black/50 p-5 sm:p-6 space-y-4">
              {activeError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-xs font-medium text-rose-900 dark:text-rose-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{activeError}</span>
                </div>
              )}

              {isQrAuthenticating && (
                <div
                  role="status"
                  className="rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/50 px-3.5 py-2.5 text-xs font-semibold text-blue-800 dark:text-blue-200 flex items-center gap-2"
                >
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>កំពុងផ្ទៀងផ្ទាត់ QR Code និងចូលគណនី...</span>
                </div>
              )}

              {/* Camera Viewport / QR Placeholder */}
              <div className="relative aspect-square max-h-[280px] w-full mx-auto rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 flex items-center justify-center">
                {isCameraActive ? (
                  <>
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className="w-full h-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 flex items-center justify-center"
                    >
                      <div className="w-48 h-48 rounded-2xl border-2 border-blue-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.42)]" />
                    </div>
                    <div className="pointer-events-none absolute bottom-3 inset-x-3 text-center">
                      <span className="inline-block px-3 py-1 rounded-lg bg-slate-900/75 text-white text-[11px] font-medium backdrop-blur-xs">
                        តម្រង់ QR Code ឱ្យនៅចំកណ្តាលស៊ុម
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="w-full h-full bg-slate-50 dark:bg-slate-800/80 flex flex-col items-center justify-center p-5 text-center space-y-2.5">
                    <div className="w-16 h-16 rounded-2xl bg-blue-100/90 dark:bg-blue-950/70 border border-blue-200/80 dark:border-blue-800/70 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                      <QrCode className="w-8 h-8" />
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                      ត្រៀមស្កេន QR Code គណនី
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed max-w-[260px]">
                      ជ្រើសរើស «បើកកាមេរ៉ា» ដើម្បីស្កេនផ្ទាល់ ឬ «ជ្រើសរើសរូបភាព QR» ដែលបានទាញយក។
                    </p>
                  </div>
                )}
              </div>

              <input
                ref={qrFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/*"
                onChange={(e) => void handleQrImageSelected(e)}
                className="hidden"
              />

              {/* Two Action Buttons: Open Camera & Choose QR Image */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleToggleCamera()}
                  disabled={isQrAuthenticating || isCameraStarting}
                  className={`min-h-[46px] px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.99] disabled:opacity-60 cursor-pointer ${
                    isCameraActive
                      ? 'bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60'
                      : 'bg-gradient-to-b from-[#2563eb] to-[#1d4ed8] hover:brightness-105 text-white shadow-md shadow-blue-600/25'
                  }`}
                >
                  {isCameraStarting ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : isCameraActive ? (
                    <VideoOff className="w-4 h-4 shrink-0" />
                  ) : (
                    <Camera className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {isCameraStarting
                      ? 'កំពុងបើកកាមេរ៉ា...'
                      : isCameraActive
                      ? 'បិទកាមេរ៉ា'
                      : 'បើកកាមេរ៉ា'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => qrFileInputRef.current?.click()}
                  disabled={isQrAuthenticating}
                  className="min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-xs transition-all active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>ជ្រើសរើសរូបភាព QR</span>
                </button>
              </div>

              <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 leading-relaxed pt-0.5">
                គន្លឹះ៖ អ្នកអាចបង្កើត និងទាញយក QR Code គណនីនៅក្នុងម៉ឺនុយ «ព័ត៌មានគណនី» ពេលចូលគណនីរួច។
              </p>
            </div>
          </div>
        )}

        {/* SCREEN 3: STEP 2 / 3 EMAIL VERIFICATION */}
        {screen === 'verify-email' && (
          <div className="text-center space-y-5">
            {renderStepper(2)}

            <div className="w-16 h-16 rounded-full bg-blue-100/90 dark:bg-blue-950/80 border border-blue-200/80 dark:border-blue-800/70 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
              <Mail className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                ពិនិត្យអ៊ីមែលរបស់អ្នក
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                យើងបានផ្ញើតំណបញ្ជាក់ទៅ{' '}
                <strong className="font-mono-num text-slate-900 dark:text-white block mt-0.5">
                  {user?.email || email}
                </strong>
                ចុចតំណនោះដើម្បីបើកគណនី
              </p>
            </div>

            {activeError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-xs font-medium text-rose-900 dark:text-rose-200 text-left flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{activeError}</span>
              </div>
            )}

            {activeNotice && (
              <div
                role="status"
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium text-left flex items-start gap-2 ${
                  activeNotice.type === 'warning'
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200'
                    : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{activeNotice.text}</span>
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => void onRefreshVerification()}
                disabled={isCheckingVerification}
                className="w-full min-h-[46px] px-4 rounded-xl bg-gradient-to-b from-[#2563eb] to-[#1d4ed8] hover:brightness-105 text-white text-sm font-bold shadow-md shadow-blue-600/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isCheckingVerification ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>
                  {isCheckingVerification
                    ? 'កំពុងពិនិត្យ...'
                    : 'បានបញ្ជាក់រួចហើយ (ពិនិត្យ)'}
                </span>
              </button>

              <a
                href="https://mail.google.com"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-xs"
              >
                <span>បើកកម្មវិធីអ៊ីមែល</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              <button
                type="button"
                onClick={() => void handleResendClick()}
                disabled={resendCooldownSec > 0 || isResendingVerification}
                className="w-full min-h-[44px] px-4 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/70 hover:bg-white dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {isResendingVerification && (
                  <Loader2 className="w-4 h-4 animate-spin" />
                )}
                <span className="font-mono-num">
                  {resendCooldownSec > 0
                    ? `ផ្ញើម្តងទៀត (00:${String(resendCooldownSec).padStart(2, '0')})`
                    : 'ផ្ញើតំណបញ្ជាក់ម្តងទៀត'}
                </span>
              </button>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400">
              មិនឃើញអ៊ីមែល? ពិនិត្យក្នុង Spam ឬ{' '}
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                ប្តូរអ៊ីមែល
              </button>
            </div>
          </div>
        )}

        {/* SCREEN 4: STEP 3 / 3 PENDING ADMIN APPROVAL (OR DISABLED) */}
        {screen === 'pending-approval' && (
          <div className="text-center space-y-5">
            {renderStepper(3)}

            {pendingApprovalInfo?.status === 'disabled' ? (
              <div className="w-16 h-16 rounded-full bg-rose-100/90 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800/70 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-7 h-7" />
              </div>
            ) : (
              <div className="w-16 h-16 rounded-full bg-amber-100/90 dark:bg-amber-950/70 border border-amber-200 dark:border-amber-800/70 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto">
                <Hourglass className="w-7 h-7" />
              </div>
            )}

            <div className="space-y-1.5">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                {pendingApprovalInfo?.status === 'disabled'
                  ? 'គណនីត្រូវបានផ្អាកបណ្តោះអាសន្ន'
                  : 'រង់ចាំ Admin អនុម័ត'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {pendingApprovalInfo?.status === 'disabled'
                  ? 'គណនីរបស់អ្នកត្រូវបានបិទការចូលប្រើដោយអ្នកគ្រប់គ្រងប្រព័ន្ធ។ សូមទាក់ទង Admin សាលាសម្រាប់ព័ត៌មានបន្ថែម។'
                  : 'គណនីរបស់អ្នកត្រូវបានបញ្ជាក់អ៊ីមែលរួចហើយ។ Admin សាលានឹងពិនិត្យ ហើយបើកសិទ្ធិចូលប្រើជូនអ្នក។'}
              </p>
            </div>

            {activeNotice && (
              <div
                role="status"
                className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200 text-left"
              >
                {activeNotice.text}
              </div>
            )}

            {/* Submitted Info Card */}
            <div className="bg-white/95 dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm p-4 text-left space-y-2.5">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 pb-1 border-b border-slate-100 dark:border-slate-800">
                ព័ត៌មានដែលបានដាក់ស្នើ
              </div>
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-500 dark:text-slate-400">ឈ្មោះ</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {pendingApprovalInfo?.displayName ||
                    user?.displayName ||
                    'គ្រូបន្ទុកថ្នាក់'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-500 dark:text-slate-400">អ៊ីមែល</span>
                <span className="font-mono-num font-medium text-slate-800 dark:text-slate-200 truncate">
                  {pendingApprovalInfo?.email || user?.email || ''}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  កូដសាលា / សាលា
                </span>
                <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {pendingApprovalInfo?.schoolCode ||
                    pendingApprovalInfo?.schoolName ||
                    'មិនទាន់ភ្ជាប់សាលា'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-500 dark:text-slate-400">ស្ថានភាព</span>
                <span
                  className={`font-bold ${
                    pendingApprovalInfo?.status === 'disabled'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {pendingApprovalInfo?.status === 'disabled'
                    ? 'បានបិទ'
                    : 'រង់ចាំអនុម័ត'}
                </span>
              </div>
            </div>

            {pendingApprovalInfo?.status !== 'disabled' &&
              !pendingApprovalInfo?.schoolCode &&
              onBindSchoolCode && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const clean = pendingBindCode.trim().toUpperCase();
                    if (!clean || isBindingSchoolCode) return;
                    setIsBindingSchoolCode(true);
                    setBindCodeError(null);
                    void onBindSchoolCode(clean)
                      .then(() => {
                        setPendingBindCode('');
                      })
                      .catch((err: unknown) => {
                        setBindCodeError(
                          err instanceof Error
                            ? err.message
                            : 'មិនអាចភ្ជាប់កូដសាលាបានទេ។'
                        );
                      })
                      .finally(() => {
                        setIsBindingSchoolCode(false);
                      });
                  }}
                  className="bg-white/95 dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm p-4 text-left space-y-2.5"
                >
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    ភ្ជាប់កូដសាលារៀន (ប្រសិនបើមានកូដពីនាយកសាលា)
                  </div>
                  {bindCodeError && (
                    <div className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      {bindCodeError}
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={pendingBindCode}
                      onChange={(e) =>
                        setPendingBindCode(e.target.value.toUpperCase())
                      }
                      placeholder="បញ្ចូលកូដសាលា ឧ. SCH-2026"
                      className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono-num uppercase text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="submit"
                      disabled={isBindingSchoolCode || !pendingBindCode.trim()}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-xs font-bold shrink-0 disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                    >
                      {isBindingSchoolCode && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>ភ្ជាប់សាលា</span>
                    </button>
                  </div>
                </form>
              )}

            <button
              type="button"
              onClick={() => void onCheckApprovalStatus()}
              disabled={isCheckingApproval}
              className="w-full min-h-[46px] px-4 rounded-xl bg-gradient-to-b from-[#2563eb] to-[#1d4ed8] hover:brightness-105 text-white text-sm font-bold shadow-md shadow-blue-600/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {isCheckingApproval ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>
                {isCheckingApproval ? 'កំពុងពិនិត្យ...' : 'ពិនិត្យស្ថានភាព'}
              </span>
            </button>

            <div className="space-y-2">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5 flex-wrap">
                <span>ត្រូវការជំនួយ?</span>
                <button
                  type="button"
                  onClick={() => setShowAdminContact((prev) => !prev)}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  ទាក់ទង Admin សាលា
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="font-semibold text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  <span>ចាកចេញ</span>
                </button>
              </div>

              {showAdminContact && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                  <div>អ៊ីមែល Admin ប្រព័ន្ធ៖</div>
                  <div className="font-mono-num font-semibold text-blue-700 dark:text-blue-400">
                    ouluon87@gmail.com · ouluonit@gmail.com
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Bottom Cloud Note */}
      <footer className="w-full max-w-md mx-auto text-center pt-4">
        <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <Cloud className="w-3.5 h-3.5" />
          <span>ទិន្នន័យរក្សាទុកលើ Cloud ប្រើបានគ្រប់ Browser</span>
        </div>
      </footer>

      {/* Terms Modal */}
      {showTermsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="terms-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3
                id="terms-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                លក្ខខណ្ឌប្រើប្រាស់ School Digital
              </h3>
              <button
                type="button"
                onClick={() => setShowTermsModal(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
              <p>
                ១. គណនីគ្រូបន្ទុកថ្នាក់ប្រើសម្រាប់កត់ត្រាវត្តមាន និងពិន្ទុសិស្សក្នុងសាលារៀនរបស់អ្នកតែប៉ុណ្ណោះ។
              </p>
              <p>
                ២. ទិន្នន័យសិស្ស និងពិន្ទុរបស់ថ្នាក់នីមួយៗត្រូវបានការពារ និងរក្សាទុកដាច់ដោយឡែកតាមគណនីនីមួយៗ។
              </p>
              <p>
                ៣. គណនីដែលទើបចុះឈ្មោះថ្មីត្រូវបញ្ជាក់អ៊ីមែល និងទទួលការអនុម័តពី Admin សាលាមុនពេលចូលប្រើពេញលេញ។
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setAcceptTerms(true);
                setShowTermsModal(false);
              }}
              className="w-full min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>យល់ព្រម និងបិទ</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
