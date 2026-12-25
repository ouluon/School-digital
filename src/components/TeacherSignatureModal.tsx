import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CornerDownLeft,
  Eraser,
  Loader2,
  Pencil,
  Signature,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  SIGNATURE_INK_OPTIONS,
  SignatureInkId,
  SignaturePoint,
  SignatureStroke,
  drawStrokesOnContext,
  extractSignatureAlphaMaskFromFile,
  getSignatureInkHex,
  renderStrokesToTransparentPng,
  tintAlphaMaskToTransparentPng,
} from '../utils/signatureImage';

interface TeacherSignatureOverviewModalProps {
  open: boolean;
  signatureDataUrl?: string;
  onClose: () => void;
  onOpenPad: () => void;
  onRemoveSignature: () => Promise<void>;
}

export const TeacherSignatureOverviewModal: React.FC<
  TeacherSignatureOverviewModalProps
> = ({ open, signatureDataUrl, onClose, onOpenPad, onRemoveSignature }) => {
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const hasSignature = Boolean(signatureDataUrl && signatureDataUrl.trim());

  const handleRemove = async () => {
    if (removing) return;
    setRemoving(true);
    try {
      await onRemoveSignature();
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ហត្ថលេខា"
        className="relative w-full max-w-[440px] rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 shadow-2xl p-6 sm:p-7 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="បិទ"
          className="absolute right-4 top-4 w-8 h-8 rounded-full text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <h3 className="text-[22px] font-['Moul','Hanuman',serif] font-normal text-slate-900 dark:text-slate-100">
          ហត្ថលេខា
        </h3>
        <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300 max-w-[340px] mx-auto">
          ហត្ថលេខារបស់អ្នកនឹងបញ្ចូលក្នុងរបាយការណ៍ដែលអ្នកចុះហត្ថលេខា។
        </p>

        {/* Preview Box */}
        <div className="mt-5 h-[196px] w-full rounded-2xl border-2 border-dashed border-slate-300/90 dark:border-slate-600 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col items-center justify-center px-5 overflow-hidden">
          {hasSignature ? (
            <img
              src={signatureDataUrl}
              alt="ហត្ថលេខាគ្រូ"
              className="max-h-[146px] max-w-[92%] object-contain select-none"
            />
          ) : (
            <div className="flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400">
              <Signature className="w-10 h-10 text-slate-400 dark:text-slate-500 stroke-[1.7]" />
              <span className="text-sm font-medium">
                មិនទាន់មានហត្ថលេខានៅឡើយទេ។
              </span>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="mt-5 flex items-center justify-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onOpenPad}
            className="h-11 px-6 rounded-full bg-[#5b55d6] hover:bg-[#4c46c2] active:scale-[0.98] text-white text-sm font-bold inline-flex items-center gap-2 shadow-sm transition-all cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
            <span>{hasSignature ? 'កែប្រែហត្ថលេខា' : 'បន្ថែមហត្ថលេខា'}</span>
          </button>

          {hasSignature && (
            <button
              type="button"
              onClick={() => void handleRemove()}
              disabled={removing}
              className="h-11 px-4 rounded-full border border-rose-200 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 text-sm font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              {removing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              <span>លុប</span>
            </button>
          )}
        </div>

        <p className="mt-5 text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400 max-w-[360px] mx-auto">
          គូរដោយប្រើកណ្តុរ ឬម្រាមដៃ ឬផ្ទុកឡើងរូបថតហត្ថលេខារបស់អ្នក។
          ផ្ទៃខាងក្រោយនឹងត្រូវលុបចេញដោយស្វ័យប្រវត្តិ។
        </p>
      </div>
    </div>
  );
};

interface TeacherSignaturePadModalProps {
  open: boolean;
  onClose: () => void;
  onSaveSignature: (dataUrl: string) => Promise<void>;
}

export const TeacherSignaturePadModal: React.FC<
  TeacherSignaturePadModalProps
> = ({ open, onClose, onSaveSignature }) => {
  const [activeTab, setActiveTab] = useState<'draw' | 'upload'>('draw');
  const [inkId, setInkId] = useState<SignatureInkId>('blue');
  const [strokes, setStrokes] = useState<SignatureStroke[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);

  const [uploadMask, setUploadMask] = useState<HTMLCanvasElement | null>(null);
  const [uploadPreviewUrl, setUploadPreviewUrl] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [processingUpload, setProcessingUpload] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const currentStrokeRef = useRef<SignatureStroke | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const inkHex = getSignatureInkHex(inkId);

  // Reset transient state each time modal opens
  useEffect(() => {
    if (!open) return;
    setActiveTab('draw');
    setInkId('blue');
    setStrokes([]);
    setUploadMask(null);
    setUploadPreviewUrl('');
    setErrorMsg('');
    setSaving(false);
  }, [open]);

  // Escape key closes modal
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  const redrawCanvas = useCallback(
    (strokeList: SignatureStroke[], colorHex: string) => {
      const canvas = canvasRef.current;
      const box = canvasBoxRef.current;
      if (!canvas || !box) return;

      const rect = box.getBoundingClientRect();
      const width = Math.max(10, Math.round(rect.width));
      const height = Math.max(10, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      drawStrokesOnContext(ctx, strokeList, colorHex, 3.2);
    },
    []
  );

  useEffect(() => {
    if (!open || activeTab !== 'draw') return;
    const raf = window.requestAnimationFrame(() => redrawCanvas(strokes, inkHex));
    const onResize = () => redrawCanvas(strokes, inkHex);
    window.addEventListener('resize', onResize);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [open, activeTab, strokes, inkHex, redrawCanvas]);

  // Live-recolor uploaded alpha mask when ink color changes
  useEffect(() => {
    if (!uploadMask) {
      setUploadPreviewUrl('');
      return;
    }
    try {
      const url = tintAlphaMaskToTransparentPng(uploadMask, inkHex);
      setUploadPreviewUrl(url);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'មិនអាចប្តូរពណ៌ហត្ថលេខាបានទេ។'
      );
    }
  }, [uploadMask, inkHex]);

  if (!open) return null;

  const getCanvasPoint = (
    e: React.PointerEvent<HTMLCanvasElement>
  ): SignaturePoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(rect.width, e.clientX - rect.left)),
      y: Math.max(0, Math.min(rect.height, e.clientY - rect.top)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setErrorMsg('');
    setIsDrawing(true);
    const pt = getCanvasPoint(e);
    const newStroke: SignatureStroke = { points: [pt] };
    currentStrokeRef.current = newStroke;
    const next = [...strokes, newStroke];
    redrawCanvas(next, inkHex);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !currentStrokeRef.current) return;
    e.preventDefault();
    const pt = getCanvasPoint(e);
    const pts = currentStrokeRef.current.points;
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.2) return;
    pts.push(pt);
    redrawCanvas([...strokes, currentStrokeRef.current], inkHex);
  };

  const finishStroke = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const finished = currentStrokeRef.current;
    currentStrokeRef.current = null;
    if (finished && finished.points.length > 0) {
      setStrokes((prev) => [...prev, { points: [...finished.points] }]);
    }
  };

  const handleUndo = () => {
    setErrorMsg('');
    setStrokes((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setErrorMsg('');
    setStrokes([]);
  };

  const processUploadFile = async (file: File | null | undefined) => {
    if (!file) return;
    setProcessingUpload(true);
    setErrorMsg('');
    try {
      const mask = await extractSignatureAlphaMaskFromFile(file);
      setUploadMask(mask);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'មិនអាចដំណើរការរូបភាពហត្ថលេខាបានទេ។'
      );
    } finally {
      setProcessingUpload(false);
    }
  };

  const handleSave = async () => {
    if (saving) return;
    setErrorMsg('');

    let finalDataUrl: string | null = null;
    try {
      if (activeTab === 'draw') {
        if (strokes.length === 0) {
          setErrorMsg('សូមគូរហត្ថលេខារបស់អ្នកជាមុនសិន។');
          return;
        }
        finalDataUrl = renderStrokesToTransparentPng(strokes, inkHex);
      } else {
        if (!uploadMask) {
          setErrorMsg('សូមជ្រើសរើស ឬថតរូបហត្ថលេខារបស់អ្នកជាមុនសិន។');
          return;
        }
        finalDataUrl = tintAlphaMaskToTransparentPng(uploadMask, inkHex);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'មិនអាចបង្កើតរូបភាពហត្ថលេខាបានទេ។'
      );
      return;
    }

    if (!finalDataUrl) {
      setErrorMsg('សូមបញ្ចូលហត្ថលេខារបស់អ្នកជាមុនសិន។');
      return;
    }

    setSaving(true);
    try {
      await onSaveSignature(finalDataUrl);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'មិនអាចរក្សាទុកហត្ថលេខាបានទេ។ សូមសាកល្បងម្តងទៀត។'
      );
    } finally {
      setSaving(false);
    }
  };

  const canSave =
    !saving &&
    !processingUpload &&
    (activeTab === 'draw' ? strokes.length > 0 : Boolean(uploadPreviewUrl));

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ហត្ថលេខា"
        className="w-full max-w-[460px] max-h-[94vh] overflow-y-auto rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-5 pb-3.5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            ហត្ថលេខា
          </h3>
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

        {/* Two Underline Tabs */}
        <div className="grid grid-cols-2 border-b border-slate-200 dark:border-slate-800 px-4">
          <button
            type="button"
            onClick={() => {
              setActiveTab('draw');
              setErrorMsg('');
            }}
            className={`py-3 text-sm font-bold transition-colors border-b-[3px] -mb-[1px] cursor-pointer ${
              activeTab === 'draw'
                ? 'border-[#5b55d6] text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            គូរ
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('upload');
              setErrorMsg('');
            }}
            className={`py-3 text-sm font-bold transition-colors border-b-[3px] -mb-[1px] cursor-pointer ${
              activeTab === 'upload'
                ? 'border-[#5b55d6] text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            ផ្ទុកឡើង
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6">
          {activeTab === 'draw' ? (
            <div>
              <div
                ref={canvasBoxRef}
                className="relative w-full h-[210px] rounded-2xl border-2 border-dashed border-slate-300/90 dark:border-slate-600 bg-white dark:bg-slate-50 overflow-hidden"
              >
                <canvas
                  ref={canvasRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={finishStroke}
                  onPointerCancel={finishStroke}
                  onPointerLeave={finishStroke}
                  className="block w-full h-full cursor-crosshair touch-none"
                />
              </div>

              <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-400">
                សូមចុះហត្ថលេខាក្នុងប្រអប់ដោយប្រើកណ្តុរ ឬម្រាមដៃ។
              </p>

              <div className="mt-3.5 flex items-center gap-5">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={strokes.length === 0}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-[#5b55d6] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                >
                  <Undo2 className="w-4 h-4" />
                  <span>ត្រលប់ដូចដើម</span>
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  disabled={strokes.length === 0}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-rose-600 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                >
                  <Eraser className="w-4 h-4" />
                  <span>សម្អាត</span>
                </button>
              </div>
            </div>
          ) : (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  void processUploadFile(file);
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
                  void processUploadFile(file);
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
                  void processUploadFile(file);
                }}
                className={`w-full min-h-[178px] rounded-2xl border-2 border-dashed transition-colors flex flex-col items-center justify-center p-5 text-center cursor-pointer ${
                  isDragging
                    ? 'border-[#5b55d6] bg-indigo-50/70 dark:bg-indigo-950/30'
                    : 'border-slate-200 dark:border-slate-600 bg-slate-50/90 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-500'
                }`}
              >
                {processingUpload ? (
                  <div className="flex flex-col items-center gap-2 text-slate-600 dark:text-slate-300">
                    <Loader2 className="w-7 h-7 animate-spin text-[#5b55d6]" />
                    <span className="text-xs font-semibold">
                      កំពុងលុបផ្ទៃខាងក្រោយ និងកាត់ហត្ថលេខា...
                    </span>
                  </div>
                ) : uploadPreviewUrl ? (
                  <div className="flex flex-col items-center gap-2.5 w-full">
                    <div className="w-full h-[112px] rounded-xl bg-white border border-slate-200/80 flex items-center justify-center p-3">
                      <img
                        src={uploadPreviewUrl}
                        alt="មើលហត្ថលេខាជាមុន"
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                    <span className="text-xs font-semibold text-[#5b55d6]">
                      ចុចទីនេះដើម្បីជ្រើសរើសរូបភាពថ្មី
                    </span>
                  </div>
                ) : (
                  <>
                    <CornerDownLeft className="w-8 h-8 text-slate-400 dark:text-slate-500 -rotate-90 mb-2.5" />
                    <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                      ដាក់រូបភាពនៅទីនេះ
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
                  disabled={processingUpload}
                  className="h-10 px-5 rounded-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold inline-flex items-center gap-2 shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Camera className="w-4 h-4" />
                  <span>ថតរូបឥឡូវ</span>
                </button>
              </div>

              <ul className="mt-4 space-y-1.5 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300 list-disc pl-5">
                <li>ចុះហត្ថលេខាលើក្រដាសសធម្មតា ដោយប្រើប៊ិចពណ៌ខ្មៅ ឬខៀវ។</li>
                <li>ថតពីលើត្រង់ ក្នុងកន្លែងមានពន្លឺគ្រប់គ្រាន់។</li>
                <li>
                  ថតឱ្យជិត ដើម្បីឱ្យហត្ថលេខាពេញរូប។
                  ផ្នែកដែលនៅសល់នឹងត្រូវកាត់ចេញដោយស្វ័យប្រវត្តិ។
                </li>
              </ul>
            </div>
          )}

          {/* Ink Color Selector */}
          <div className="mt-5 flex items-center gap-2 sm:gap-2.5 flex-wrap">
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300 mr-1">
              ពណ៌ប៊ិច
            </span>
            {SIGNATURE_INK_OPTIONS.map((opt) => {
              const selected = opt.id === inkId;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setInkId(opt.id)}
                  className={`h-9 px-3.5 rounded-full border text-sm font-semibold inline-flex items-center gap-2 transition-all cursor-pointer ${
                    selected
                      ? 'border-[#5b55d6] bg-indigo-50/70 dark:bg-indigo-950/40 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: opt.hex }}
                    className="w-4 h-4 rounded-full shrink-0"
                  />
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

          {/* Footer Buttons */}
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
              disabled={!canSave}
              className="h-10 px-6 rounded-full bg-[#5b55d6] hover:bg-[#4c46c2] active:scale-[0.98] text-white text-sm font-bold inline-flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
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
