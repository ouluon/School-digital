import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  KeyRound,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  ActiveUserQrPass,
  downloadAccountQrCardPng,
  formatQrTeacherLabel,
  generateOrRotateUserQrPass,
  loadUserQrPass,
  renderQrDataUrl,
  revokeUserQrPass,
} from '../services/qrAuth';

interface AccountQrCardProps {
  user: User;
  displayName?: string | null;
  gender?: string | null;
  teachingClassName?: string | null;
  schoolName?: string | null;
  variant?: 'default' | 'compact';
}

export const AccountQrCard: React.FC<AccountQrCardProps> = ({
  user,
  displayName,
  gender,
  teachingClassName,
  schoolName,
  variant = 'default',
}) => {
  const [qrPass, setQrPass] = useState<ActiveUserQrPass | null>(null);
  const [qrImageUrl, setQrImageUrl] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isMutating, setIsMutating] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [needsPasswordPrompt, setNeedsPasswordPrompt] = useState<boolean>(false);
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!user.uid || !user.emailVerified) {
      setQrPass(null);
      setQrImageUrl('');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    void loadUserQrPass(user)
      .then(async (loaded) => {
        if (!active) return;
        setQrPass(loaded);
        if (loaded) {
          const url = await renderQrDataUrl(loaded.payload);
          if (!active) return;
          setQrImageUrl(url);
        } else {
          setQrImageUrl('');
        }
      })
      .catch(() => {
        if (!active) return;
        setErrorMessage('មិនអាចទាញយកព័ត៌មាន QR Code បានទេ។ សូមសាកល្បងម្តងទៀត។');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  if (!user.emailVerified) return null;

  const handleGenerateOrRotate = async (suppliedPassword?: string) => {
    if (isMutating) return;
    setIsMutating(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const nextPass = await generateOrRotateUserQrPass(user, {
        currentPassword: suppliedPassword,
      });
      const url = await renderQrDataUrl(nextPass.payload);
      setQrPass(nextPass);
      setQrImageUrl(url);
      setNeedsPasswordPrompt(false);
      setPasswordInput('');
      setStatusMessage(
        qrPass
          ? 'បានបង្កើត QR Code ថ្មីរួចរាល់ (QR ចាស់ត្រូវបានបិទ)។'
          : 'បានបង្កើត QR Code គណនីរួចរាល់! អ្នកអាចទាញយកទុកប្រើប្រាស់បាន។'
      );
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'qr/password-required') {
        setNeedsPasswordPrompt(true);
        setErrorMessage(null);
      } else {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'មិនអាចបង្កើត QR Code បានទេ។ សូមសាកល្បងម្តងទៀត។'
        );
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordInput) {
      setErrorMessage('សូមបញ្ចូលពាក្យសម្ងាត់របស់អ្នក។');
      return;
    }
    await handleGenerateOrRotate(passwordInput);
  };

  const handleDownload = async () => {
    if (!qrPass || isDownloading) return;
    setIsDownloading(true);
    setErrorMessage(null);
    try {
      await downloadAccountQrCardPng({
        payload: qrPass.payload,
        displayName: displayName || user.displayName,
        email: user.email,
        gender,
        className: teachingClassName,
        schoolName,
      });
      setStatusMessage('បានទាញយករូបភាព QR Code រួចរាល់។');
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'មិនអាចទាញយករូបភាព QR Code បានទេ។'
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleRevoke = async () => {
    if (!qrPass || isMutating) return;
    setIsMutating(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await revokeUserQrPass(user);
      setQrPass(null);
      setQrImageUrl('');
      setNeedsPasswordPrompt(false);
      setStatusMessage('បានបិទដំណើរការ QR Code របស់គណនីរួចរាល់។');
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'មិនអាចបិទ QR Code បានទេ។'
      );
    } finally {
      setIsMutating(false);
    }
  };

  const qrPreviewDim = variant === 'compact' ? 'w-36 h-36' : 'w-44 h-44';

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/90 p-3.5 space-y-3">
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/70 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
            <QrCode className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              QR Code សម្រាប់ចូលគណនី
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mt-0.5">
              ទាញយក QR Code នេះ ដើម្បីស្កេនចូលគណនីរហ័សនៅលើឧបករណ៍ផ្សេង
            </p>
          </div>
        </div>
        {qrPass && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
            <ShieldCheck className="w-3 h-3" />
            <span>សកម្ម</span>
          </span>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{errorMessage}</span>
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{statusMessage}</span>
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-5 text-xs text-slate-500 dark:text-slate-400 gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
          <span>កំពុងពិនិត្យ QR Code គណនី...</span>
        </div>
      ) : needsPasswordPrompt ? (
        <div className="rounded-xl border border-blue-200/80 dark:border-blue-800/70 bg-blue-50/50 dark:bg-blue-950/30 p-3 space-y-2.5">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>បញ្ចូលពាក្យសម្ងាត់របស់អ្នក ដើម្បីបង្កើត QR Code</span>
          </p>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handlePasswordSubmit(e);
                }
              }}
              placeholder="ពាក្យសម្ងាត់គណនីបច្ចុប្បន្ន..."
              autoComplete="current-password"
              disabled={isMutating}
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setNeedsPasswordPrompt(false);
                setPasswordInput('');
                setErrorMessage(null);
              }}
              disabled={isMutating}
              className="btn-secondary min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer"
            >
              បោះបង់
            </button>
            <button
              type="button"
              onClick={(e) => void handlePasswordSubmit(e)}
              disabled={isMutating || !passwordInput}
              className="btn-primary min-h-[36px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {isMutating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>បញ្ជាក់ និងបង្កើត QR</span>
            </button>
          </div>
        </div>
      ) : qrPass && qrImageUrl ? (
        <div className="flex flex-col sm:flex-row items-center gap-4">
          {/* Always crisp #ffffff background so cameras scan accurately in dark mode too */}
          <div className="p-2.5 rounded-2xl bg-white border border-slate-200 shadow-xs shrink-0">
            <img
              src={qrImageUrl}
              alt="QR Code គណនី School Digital"
              className={`${qrPreviewDim} block select-none`}
            />
          </div>

          <div className="flex-1 w-full space-y-2.5">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-100 text-center sm:text-left">
              {formatQrTeacherLabel({
                displayName: displayName || user.displayName,
                gender,
                className: teachingClassName,
              })}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed text-center sm:text-left">
              សូមរក្សាទុករូបភាព QR Code នេះជាការសម្ងាត់។ ប្រសិនបើសង្ស័យថាអ្នកដទៃបានឃើញ សូមចុច «បង្កើត QR ថ្មី» ដើម្បីបិទ QR ចាស់ភ្លាមៗ។
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={isDownloading || isMutating}
                className="btn-primary min-h-[38px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isDownloading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>ទាញយក QR Code</span>
              </button>

              <button
                type="button"
                onClick={() => void handleGenerateOrRotate()}
                disabled={isMutating}
                className="btn-secondary min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isMutating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>បង្កើត QR ថ្មី</span>
              </button>

              <button
                type="button"
                onClick={() => void handleRevoke()}
                disabled={isMutating}
                className="min-h-[38px] px-3 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>បិទ QR</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 p-3">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            បង្កើត QR Code ផ្ទាល់ខ្លួនរបស់អ្នក ដើម្បីទាញយក និងស្កេនចូលគណនីបានរហ័ស។
          </p>
          <button
            type="button"
            onClick={() => void handleGenerateOrRotate()}
            disabled={isMutating}
            className="btn-primary min-h-[38px] px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
          >
            {isMutating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <QrCode className="w-3.5 h-3.5" />
            )}
            <span>បង្កើត QR Code គណនី</span>
          </button>
        </div>
      )}
    </div>
  );
};
