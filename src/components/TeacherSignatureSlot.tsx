import React from 'react';
import { Pencil, X } from 'lucide-react';
import { useReportApprovalContext } from '../contexts/ReportApprovalContext';
import { useUserProfileContext } from '../contexts/UserProfileContext';
import { ReportApprovalType } from '../services/reportApprovals';
import { isValidProfileSignatureUrl } from '../services/userProfile';

interface TeacherSignatureSlotProps {
  signed: boolean;
  onToggleSigned: (next: boolean, savedDataUrl?: string) => void;
  gapHeightPx: number;
  maxImgHeightPx?: number;
  maxImgWidthPx?: number;
  padTopPx?: number;
  sigScale?: number;
  sigOffsetX?: number;
  sigOffsetY?: number;
  compact?: boolean;
  reportType?: ReportApprovalType;
  periodKey?: string;
}

/**
 * Interactive signature slot displayed strictly inside the live report preview
 * right below "គ្រូបន្ទុកថ្នាក់" and above the teacher's name.
 *
 * In Teacher mode: lets the teacher sign / remove their own signature.
 * In Principal review mode: strictly read-only, displays the teacher's synced
 * signature from reportApprovals (never the Principal's own signature).
 *
 * The outer spacer height strictly equals gapHeightPx so adjusting the teacher
 * name spacing slider moves the name freely up/down without changing the
 * signature size or top clearance below "គ្រូបន្ទុកថ្នាក់".
 * Never rendered into PDF exports (PDF uses buildTeacherSignaturePdfGapHtml).
 */
export const TeacherSignatureSlot: React.FC<TeacherSignatureSlotProps> = ({
  signed,
  onToggleSigned,
  gapHeightPx,
  maxImgHeightPx,
  maxImgWidthPx,
  padTopPx,
  sigScale = 100,
  sigOffsetX = 0,
  sigOffsetY = 0,
  compact = false,
  reportType,
  periodKey,
}) => {
  const { profile, openSignaturePad } = useUserProfileContext();
  const {
    isPrincipalReviewMode,
    approvalsLoaded,
    getApproval,
    syncTeacherSignature,
  } = useReportApprovalContext();
  const backfilledKeyRef = React.useRef<string>('');

  const safeGap = Math.max(8, Math.round(gapHeightPx));
  const scaleFactor = Math.max(50, Math.min(180, sigScale)) / 100;
  const resolvedTopPx = Math.round(padTopPx ?? (compact ? 1 : 4)) + Math.round(sigOffsetY);
  const resolvedOffsetX = Math.round(sigOffsetX);
  const resolvedMaxImgH = Math.max(
    18,
    Math.round((maxImgHeightPx ?? (compact ? 44 : 72)) * scaleFactor)
  );
  const resolvedMaxImgW = Math.max(
    40,
    Math.round((maxImgWidthPx ?? (compact ? 175 : 225)) * scaleFactor)
  );

  // Principal review mode: strictly show the teacher's synced signature (read-only)
  if (isPrincipalReviewMode) {
    const approval = reportType ? getApproval(reportType, periodKey) : null;
    const teacherSigUrl =
      approval?.teacherSigned &&
      approval.teacherSignatureDataUrl &&
      isValidProfileSignatureUrl(approval.teacherSignatureDataUrl)
        ? approval.teacherSignatureDataUrl
        : '';

    if (teacherSigUrl) {
      return (
        <div
          style={{ height: `${safeGap}px` }}
          className="relative overflow-visible pointer-events-none"
        >
          <div
            style={{ top: `${resolvedTopPx}px`, marginLeft: `${resolvedOffsetX}px` }}
            className="absolute left-0 right-0 flex justify-center z-10"
          >
            <img
              src={teacherSigUrl}
              alt="ហត្ថលេខាគ្រូបន្ទុកថ្នាក់"
              style={{
                maxHeight: `${resolvedMaxImgH}px`,
                maxWidth: `${resolvedMaxImgW}px`,
              }}
              className="w-auto h-auto object-contain select-none block max-w-none"
            />
          </div>
        </div>
      );
    }

    return <div style={{ height: `${safeGap}px` }} />;
  }

  const savedSignature =
    profile?.signatureDataUrl && isValidProfileSignatureUrl(profile.signatureDataUrl)
      ? profile.signatureDataUrl
      : '';

  // Repair any approval previously marked teacherSigned with an empty image (e.g. from first-time draw)
  React.useEffect(() => {
    if (isPrincipalReviewMode || !approvalsLoaded || !reportType || !periodKey) return;
    if (!signed || !savedSignature) return;
    const approval = getApproval(reportType, periodKey);
    if (!approval || !approval.teacherSigned || approval.teacherSignatureDataUrl) return;
    const repairKey = `${approval.id}:${savedSignature.length}`;
    if (backfilledKeyRef.current === repairKey) return;
    backfilledKeyRef.current = repairKey;
    void syncTeacherSignature({
      reportType,
      periodKey,
      periodLabel: approval.periodLabel || periodKey,
      teacherSigned: true,
      teacherSignatureDataUrl: savedSignature,
    });
  }, [
    isPrincipalReviewMode,
    approvalsLoaded,
    reportType,
    periodKey,
    signed,
    savedSignature,
    getApproval,
    syncTeacherSignature,
  ]);

  const handleSignClick = () => {
    if (savedSignature) {
      onToggleSigned(true, savedSignature);
      return;
    }
    openSignaturePad((newDataUrl) => {
      onToggleSigned(true, newDataUrl);
    });
  };

  if (signed && savedSignature) {
    return (
      <div
        style={{ height: `${safeGap}px` }}
        className="relative overflow-visible group"
      >
        <div
          style={{ top: `${resolvedTopPx}px`, marginLeft: `${resolvedOffsetX}px` }}
          className="absolute left-0 right-0 flex justify-center pointer-events-none z-10"
        >
          <img
            src={savedSignature}
            alt="ហត្ថលេខាគ្រូបន្ទុកថ្នាក់"
            style={{
              maxHeight: `${resolvedMaxImgH}px`,
              maxWidth: `${resolvedMaxImgW}px`,
            }}
            className="w-auto h-auto object-contain select-none block max-w-none"
          />
        </div>
        <button
          type="button"
          onClick={() => onToggleSigned(false)}
          title="ដកហត្ថលេខាចេញពីរបាយការណ៍នេះ"
          aria-label="ដកហត្ថលេខាចេញ"
          style={{ top: `${Math.max(0, resolvedTopPx - 4)}px` }}
          className="absolute right-1/2 translate-x-[108px] z-20 opacity-0 group-hover:opacity-100 focus:opacity-100 w-5 h-5 rounded-full bg-white/95 border border-rose-200 text-rose-600 shadow-xs flex items-center justify-center transition-opacity cursor-pointer"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    );
  }

  return (
    <div
      style={{ height: `${Math.max(compact ? 18 : 26, safeGap)}px` }}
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
 * Uses a strictly fixed-height spacer matching gapHeightPx with an absolutely
 * positioned signature image (no CSS transform) so:
 *  1) Adjusting teacherNameGapPx moves the teacher's name freely up/down
 *     without ever resizing or shifting the signature.
 *  2) The signature keeps clear fixed padding below "គ្រូបន្ទុកថ្នាក់"
 *     and never protrudes upward onto Khmer subscripts.
 *  3) Never renders a button or placeholder in PDFs.
 */
export function buildTeacherSignaturePdfGapHtml(
  signed: boolean,
  signatureDataUrl: string | undefined,
  gapHeightPx: number,
  maxImgHeightPx?: number,
  options?: {
    maxImgWidthPx?: number;
    padTopPx?: number;
    padBottomPx?: number;
    sigScale?: number;
    sigOffsetX?: number;
    sigOffsetY?: number;
  }
): string {
  const safeGap = Math.max(8, Math.round(gapHeightPx));
  const safeSig =
    signed && signatureDataUrl && isValidProfileSignatureUrl(signatureDataUrl)
      ? signatureDataUrl
      : '';

  if (!safeSig) {
    return `<div style="height:${safeGap}px;"></div>`;
  }

  const scaleFactor = Math.max(50, Math.min(180, options?.sigScale ?? 100)) / 100;
  const maxH = Math.max(18, Math.round((maxImgHeightPx ?? 72) * scaleFactor));
  const maxW = Math.max(40, Math.round((options?.maxImgWidthPx ?? 225) * scaleFactor));
  const topPx = Math.round(options?.padTopPx ?? 16) + Math.round(options?.sigOffsetY ?? 0);
  const offsetX = Math.round(options?.sigOffsetX ?? 0);
  return `<div style="position:relative;height:${safeGap}px;overflow:visible;"><div style="position:absolute;left:0;right:0;top:${topPx}px;margin-left:${offsetX}px;text-align:center;z-index:1;pointer-events:none;"><img src="${safeSig}" alt="" style="max-height:${maxH}px;max-width:${maxW}px;width:auto;height:auto;object-fit:contain;display:inline-block;margin:0 auto;" /></div></div>`;
}
