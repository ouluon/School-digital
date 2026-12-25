import React from 'react';
import { Pencil, X } from 'lucide-react';
import { useUserProfileContext } from '../contexts/UserProfileContext';
import { isValidProfileSignatureUrl } from '../services/userProfile';

interface TeacherSignatureSlotProps {
  signed: boolean;
  onToggleSigned: (next: boolean) => void;
  gapHeightPx: number;
  maxImgHeightPx?: number;
  maxImgWidthPx?: number;
  offsetTopPx?: number;
  compact?: boolean;
}

/**
 * Interactive signature slot displayed strictly inside the live report preview
 * right below "គ្រូបន្ទុកថ្នាក់" and above the teacher's name.
 * Never rendered into PDF exports (PDF uses buildTeacherSignaturePdfGapHtml).
 */
export const TeacherSignatureSlot: React.FC<TeacherSignatureSlotProps> = ({
  signed,
  onToggleSigned,
  gapHeightPx,
  maxImgHeightPx,
  maxImgWidthPx,
  offsetTopPx,
  compact = false,
}) => {
  const { profile, openSignaturePad } = useUserProfileContext();
  const savedSignature =
    profile?.signatureDataUrl && isValidProfileSignatureUrl(profile.signatureDataUrl)
      ? profile.signatureDataUrl
      : '';

  const effectiveGap = Math.max(compact ? 18 : 26, gapHeightPx);
  const resolvedMaxImgH = Math.max(
    compact ? 32 : 44,
    maxImgHeightPx ?? Math.min(72, Math.max(46, effectiveGap + 24))
  );
  const resolvedMaxImgW = maxImgWidthPx ?? (compact ? 148 : 195);
  const resolvedOffsetTop = offsetTopPx ?? (compact ? 4 : 6);

  const handleSignClick = () => {
    if (savedSignature) {
      onToggleSigned(true);
      return;
    }
    openSignaturePad(() => {
      onToggleSigned(true);
    });
  };

  if (signed && savedSignature) {
    return (
      <div
        style={{ height: `${effectiveGap}px` }}
        className="relative flex items-center justify-center overflow-visible group"
      >
        <img
          src={savedSignature}
          alt="ហត្ថលេខាគ្រូបន្ទុកថ្នាក់"
          style={{
            maxHeight: `${resolvedMaxImgH}px`,
            maxWidth: `${resolvedMaxImgW}px`,
            position: 'relative',
            top: `${resolvedOffsetTop}px`,
          }}
          className="w-auto object-contain select-none pointer-events-none"
        />
        <button
          type="button"
          onClick={() => onToggleSigned(false)}
          title="ដកហត្ថលេខាចេញពីរបាយការណ៍នេះ"
          aria-label="ដកហត្ថលេខាចេញ"
          className="absolute -top-1 right-1/2 translate-x-[96px] opacity-0 group-hover:opacity-100 focus:opacity-100 w-5 h-5 rounded-full bg-white/95 border border-rose-200 text-rose-600 shadow-xs flex items-center justify-center transition-opacity cursor-pointer"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    );
  }

  return (
    <div
      style={{ height: `${effectiveGap}px` }}
      className="flex items-center justify-center"
    >
      <button
        type="button"
        onClick={handleSignClick}
        className={`rounded-full bg-[#eef2ff] hover:bg-[#e0e7ff] border border-[#dbeafe] text-[#4f6ef7] font-['Hanuman',sans-serif] font-semibold inline-flex items-center gap-1 shadow-2xs transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-2 py-0.5 text-[9.5px]' : 'px-3 py-1 text-[11px]'
        }`}
      >
        <Pencil className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
        <span>ចុះហត្ថលេខា</span>
      </button>
    </div>
  );
};

/**
 * Generates clean HTML for the teacher's signature inside PDF exports.
 * Shows ONLY the transparent signature image when signed, otherwise renders
 * the plain empty vertical spacer gap (never renders a button in PDFs).
 */
export function buildTeacherSignaturePdfGapHtml(
  signed: boolean,
  signatureDataUrl: string | undefined,
  gapHeightPx: number,
  maxImgHeightPx?: number,
  options?: { maxImgWidthPx?: number; offsetTopPx?: number }
): string {
  const safeGap = Math.max(10, Math.round(gapHeightPx));
  const safeSig =
    signed && signatureDataUrl && isValidProfileSignatureUrl(signatureDataUrl)
      ? signatureDataUrl
      : '';

  if (!safeSig) {
    return `<div style="height:${safeGap}px;"></div>`;
  }

  const maxH = Math.max(
    32,
    Math.round(maxImgHeightPx ?? Math.min(72, Math.max(46, safeGap + 24)))
  );
  const maxW = Math.round(options?.maxImgWidthPx ?? 195);
  const offsetTop = Math.round(options?.offsetTopPx ?? 8);
  return `<div style="height:${safeGap}px;display:flex;align-items:center;justify-content:center;overflow:visible;"><img src="${safeSig}" alt="" style="position:relative;top:${offsetTop}px;max-height:${maxH}px;max-width:${maxW}px;width:auto;height:auto;object-fit:contain;display:block;margin:0 auto;" /></div>`;
}
