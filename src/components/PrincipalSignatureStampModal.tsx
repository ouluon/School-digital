import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CornerDownLeft,
  Loader2,
  Pencil,
  Signature,
  Stamp,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  STAMP_COLOR_OPTIONS,
  StampColorMode,
  extractStampCutoutFromFile,
  renderStampCutoutToTransparentPng,
} from '../utils/signatureImage';

interface PrincipalStampUploadModalProps {
  open: boolean;
  onClose: () => void;
  onSaveStamp: (dataUrl: string) => Promise<void>;
}

const PrincipalStampUploadModal: React.FC<PrincipalStampUploadModalProps> = ({
  open,
  onClose,
  onSaveStamp,
}) => {
  const [cutoutCanvas, setCutoutCanvas] = useState<HTMLCanvasElement | null>(null);
  const [colorMode, setColorMode] = useState<StampColorMode>('original');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setCutoutCanvas(null);
    setColorMode('original');
    setPreviewUrl('');
    setIsDragging(false);
    setProcessing(false);
    setSaving(false);
    setErrorMsg('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  useEffect(() => {
    if (!cutoutCanvas) {
      setPreviewUrl('');
      return;
    }
    try {
      const url = renderStampCutoutToTransparentPng(cutoutCanvas, colorMode);
      setPreviewUrl(url);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'មិនអាចប្តូរពណ៌ត្រាបានទេ។ សូមសាកល្បងរូបភាពផ្សេងទៀត។'
      );
    }
  }, [cutoutCanvas, colorMode]);

  if (!open) return null;

  const processFile = async (file: File | null | undefined) => {
    if (!file) return;
    setProcessing(true);
    setErrorMsg('');
    try {
      const cutout = await extractStampCutoutFromFile(file);
      setCutoutCanvas(cutout);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'មិនអាចដំណើរការរូបភាពត្រាបានទេ។'
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleSave = async () => {
    if (saving || !cutoutCanvas) return;
    setErrorMsg('');
    let finalUrl = '';
    try {
      finalUrl = renderStampCutoutToTransparentPng(cutoutCanvas, colorMode);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'មិនអាចបង្កើតរូបភាពត្រាបានទេ។'
      );
      return;
    }

    setSaving(true);
    try {
      await onSaveStamp(finalUrl);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'មិនអាចរក្សាទុកត្រាបានទេ។ សូមសាកល្បងម្តងទៀត។'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[82] bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="បញ្ចូលត្រាសាលា"
        className="w-full max-w-[460px] max-h-[94vh] overflow-y-auto rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 pt-5 pb-3.5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <Stamp className="w-4 h-4" />
            </span>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              ត្រាសាលា
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!saving) onClose();
            }}
            aria-label="បិទ"
            className="w-8 h-8 rounded-full text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              void processFile(file);
              e.target.value = '';
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              void processFile(file);
              e.target.value = '';
            }}
          />

          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              void processFile(file);
            }}
            className={`w-full min-h-[200px] rounded-2xl border-2 border-dashed transition-colors flex flex-col items-center justify-center p-5 text-center cursor-pointer ${
              isDragging
                ? 'border-rose-500 bg-rose-50/60 dark:bg-rose-950/30'
                : 'border-slate-200 dark:border-slate-600 bg-slate-50/90 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-500'
            }`}
          >
            {processing ? (
              <div className="flex flex-col items-center gap-2 text-slate-600 dark:text-slate-300">
                <Loader2 className="w-7 h-7 animate-spin text-rose-600" />
                <span className="text-xs font-semibold">
                  កំពុងលុបផ្ទៃខាងក្រោយ និងកាត់រូបត្រា...
                </span>
              </div>
            ) : previewUrl ? (
              <div className="flex flex-col items-center gap-2.5 w-full">
                <div
                  className="w-full h-[156px] rounded-xl border border-slate-200/80 dark:border-slate-700 flex items-center justify-center p-3"
                  style={{
                    backgroundImage:
                      'linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)',
                    backgroundSize: '16px 16px',
                    backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <img
                    src={previewUrl}
                    alt="មើលត្រាជាមុន"
                    className="max-h-full max-w-full object-contain select-none"
                  />
                </div>
                <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  ចុចទីនេះដើម្បីជ្រើសរើសរូបភាពថ្មី
                </span>
              </div>
            ) : (
              <>
                <CornerDownLeft className="w-8 h-8 text-slate-400 dark:text-slate-500 -rotate-90 mb-2.5" />
                <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  ដាក់រូបភាពត្រានៅទីនេះ
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  ឬចុចដើម្បីជ្រើសរើសពីឧបករណ៍របស់អ្នក
                </div>
              </>
            )}
          </div>

          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={processing}
              className="h-10 px-5 rounded-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold inline-flex items-center gap-2 shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <Camera className="w-4 h-4" />
              <span>ថតរូបឥឡូវ</span>
            </button>
          </div>

          <ul className="mt-4 space-y-1.5 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300 list-disc pl-5">
            <li>បោះត្រាលើក្រដាសសធម្មតា រួចថតឱ្យត្រង់ក្នុងកន្លែងមានពន្លឺគ្រប់គ្រាន់។</li>
            <li>ផ្ទៃខាងក្រោយស ឬស្រមោលនឹងត្រូវលុបចេញដោយស្វ័យប្រវត្តិ។</li>
            <li>អ្នកអាចរក្សាពណ៌ដើម ឬប្តូរពណ៌ត្រាខាងក្រោមបាន។</li>
          </ul>

          {/* Stamp Color Mode Selector */}
          <div className="mt-5 flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300 mr-1">
              ពណ៌ត្រា
            </span>
            {STAMP_COLOR_OPTIONS.map((opt) => {
              const selected = opt.id === colorMode;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setColorMode(opt.id)}
                  className={`h-9 px-3.5 rounded-full border text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-all cursor-pointer ${
                    selected
                      ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/40 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  {opt.hex ? (
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: opt.hex }}
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="w-3.5 h-3.5 rounded-full shrink-0 bg-gradient-to-br from-rose-500 via-blue-600 to-indigo-700"
                    />
                  )}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {errorMsg && (
            <div className="mt-3.5 px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="mt-6 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (!saving) onClose();
              }}
              className="h-10 px-5 rounded-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold transition-colors cursor-pointer"
            >
              បោះបង់
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || processing || !previewUrl}
              className="h-10 px-6 rounded-full bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white text-sm font-bold inline-flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>រក្សាទុក</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface PrincipalSignatureStampModalProps {
  open: boolean;
  signatureDataUrl?: string;
  stampDataUrl?: string;
  onClose: () => void;
  onOpenSignaturePad: () => void;
  onRemoveSignature: () => Promise<void>;
  onSaveStamp: (dataUrl: string) => Promise<void>;
  onRemoveStamp: () => Promise<void>;
}

export const PrincipalSignatureStampModal: React.FC<
  PrincipalSignatureStampModalProps
> = ({
  open,
  signatureDataUrl,
  stampDataUrl,
  onClose,
  onOpenSignaturePad,
  onRemoveSignature,
  onSaveStamp,
  onRemoveStamp,
}) => {
  const [stampUploaderOpen, setStampUploaderOpen] = useState(false);
  const [removingSig, setRemovingSig] = useState(false);
  const [removingStamp, setRemovingStamp] = useState(false);

  useEffect(() => {
    if (!open || stampUploaderOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, stampUploaderOpen, onClose]);

  useEffect(() => {
    if (!open) setStampUploaderOpen(false);
  }, [open]);

  if (!open) return null;

  const hasSignature = Boolean(signatureDataUrl && signatureDataUrl.trim());
  const hasStamp = Boolean(stampDataUrl && stampDataUrl.trim());

  const handleRemoveSig = async () => {
    if (removingSig) return;
    setRemovingSig(true);
    try {
      await onRemoveSignature();
    } finally {
      setRemovingSig(false);
    }
  };

  const handleRemoveStamp = async () => {
    if (removingStamp) return;
    setRemovingStamp(true);
    try {
      await onRemoveStamp();
    } finally {
      setRemovingStamp(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ហត្ថលេខា និងត្រា"
          className="relative w-full max-w-[780px] max-h-[92vh] overflow-y-auto rounded-[26px] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 shadow-2xl p-5 sm:p-7"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="បិទ"
            className="absolute right-4 top-4 w-9 h-9 rounded-full text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="text-center pr-8 sm:pr-0">
            <h3 className="text-[22px] font-['Moul','Hanuman',serif] font-normal text-slate-900 dark:text-slate-100">
              ហត្ថលេខា និងត្រា
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300 max-w-[520px] mx-auto">
              បញ្ចូលហត្ថលេខា និងត្រាសាលាដាច់ដោយឡែកពីគ្នា ដើម្បីប្រើប្រាស់ពេលអនុម័ត និងចុះហត្ថលេខាលើរបាយការណ៍របស់គ្រូ។
              ផ្ទៃខាងក្រោយនឹងត្រូវលុបចេញដោយស្វ័យប្រវត្តិ។
            </p>
          </div>

          {/* Two Separate Boxes */}
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
            {/* Box 1: Signature */}
            <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 p-4 sm:p-5 flex flex-col">
              <div className="flex items-center gap-2.5 mb-3">
                <span className="w-9 h-9 rounded-xl bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                  <Signature className="w-5 h-5" />
                </span>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    ហត្ថលេខានាយកសាលា
                  </h4>
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    គូរផ្ទាល់ ឬផ្ទុកឡើងរូបថត
                  </p>
                </div>
              </div>

              <div className="flex-1 min-h-[178px] rounded-2xl border-2 border-dashed border-slate-300/90 dark:border-slate-600 bg-white dark:bg-slate-900/60 flex flex-col items-center justify-center px-4 py-3 overflow-hidden">
                {hasSignature ? (
                  <img
                    src={signatureDataUrl}
                    alt="ហត្ថលេខានាយកសាលា"
                    className="max-h-[136px] max-w-[92%] object-contain select-none"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2.5 text-slate-400 dark:text-slate-500 text-center">
                    <Signature className="w-9 h-9 stroke-[1.7]" />
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      មិនទាន់មានហត្ថលេខានៅឡើយទេ
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center justify-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={onOpenSignaturePad}
                  className="h-10 px-5 rounded-full bg-[#5b55d6] hover:bg-[#4c46c2] active:scale-[0.98] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{hasSignature ? 'កែប្រែហត្ថលេខា' : 'បន្ថែមហត្ថលេខា'}</span>
                </button>
                {hasSignature && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveSig()}
                    disabled={removingSig}
                    className="h-10 px-3.5 rounded-full border border-rose-200 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {removingSig ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>លុប</span>
                  </button>
                )}
              </div>
            </div>

            {/* Box 2: Official Stamp */}
            <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 p-4 sm:p-5 flex flex-col">
              <div className="flex items-center gap-2.5 mb-3">
                <span className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Stamp className="w-5 h-5" />
                </span>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    ត្រាសាលា
                  </h4>
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    ផ្ទុកឡើង ឬថតរូបត្រា (លុបផ្ទៃស្វ័យប្រវត្តិ)
                  </p>
                </div>
              </div>

              <div className="flex-1 min-h-[178px] rounded-2xl border-2 border-dashed border-slate-300/90 dark:border-slate-600 bg-white dark:bg-slate-900/60 flex flex-col items-center justify-center px-4 py-3 overflow-hidden">
                {hasStamp ? (
                  <img
                    src={stampDataUrl}
                    alt="ត្រាសាលា"
                    className="max-h-[144px] max-w-[92%] object-contain select-none"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2.5 text-slate-400 dark:text-slate-500 text-center">
                    <Stamp className="w-9 h-9 stroke-[1.7]" />
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      មិនទាន់មានត្រានៅឡើយទេ
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center justify-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setStampUploaderOpen(true)}
                  className="h-10 px-5 rounded-full bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{hasStamp ? 'កែប្រែត្រា' : 'បន្ថែមត្រា'}</span>
                </button>
                {hasStamp && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveStamp()}
                    disabled={removingStamp}
                    className="h-10 px-3.5 rounded-full border border-rose-200 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {removingStamp ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>លុប</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <p className="mt-5 text-center text-[12px] text-slate-500 dark:text-slate-400">
            ហត្ថលេខា និងត្រាដែលបានរក្សាទុក នឹងត្រូវប្រើដោយស្វ័យប្រវត្តិនៅពេលចុច «ចុះហត្ថលេខា» លើរបាយការណ៍របស់គ្រូ។
          </p>
        </div>
      </div>

      <PrincipalStampUploadModal
        open={stampUploaderOpen}
        onClose={() => setStampUploaderOpen(false)}
        onSaveStamp={onSaveStamp}
      />
    </>
  );
};
