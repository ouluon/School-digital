import React from 'react';
import { Clock, Loader2, Pencil, X } from 'lucide-react';
import { useReportApprovalContext } from '../contexts/ReportApprovalContext';
import { ReportApprovalRecord, ReportApprovalType } from '../services/reportApprovals';
import {
  isValidProfileSignatureUrl,
  isValidProfileStampUrl,
} from '../services/userProfile';

interface PrincipalApprovalSlotProps {
  reportType: ReportApprovalType;
  periodKey?: string;
  periodLabel?: string;
  gapHeightPx: number;
  maxSigHeightPx?: number;
  maxSigWidthPx?: number;
  maxStampSizePx?: number;
  compact?: boolean;
  hasDirectorName?: boolean;
}

/**
 * Displays right below "បានឃើញ និងឯកភាព / នាយកសាលា" inside the live report
 * preview across all reports in Tab "ផ្សេងៗ":
 *  - When the Principal has signed & stamped this report: renders their real
 *    transparent signature overlaid with the official school stamp.
 *    (In Principal review mode, hovering also exposes a quick remove button.)
 *  - When not yet signed:
 *      • In Teacher mode: displays a subtle "រង់ចាំអនុម័ត" indicator.
 *      • In Principal review mode: displays an interactive "ចុះហត្ថលេខា" button.
 *  - Never renders any badge/button into exported PDFs.
 */
export const PrincipalApprovalSlot: React.FC<PrincipalApprovalSlotProps> = ({
  reportType,
  periodKey,
  periodLabel,
  gapHeightPx,
  maxSigHeightPx,
  maxSigWidthPx,
  maxStampSizePx,
  compact = false,
  hasDirectorName = false,
}) => {
  const {
    getApproval,
    isPrincipalReviewMode,
    isPrincipalSigning,
    principalSign,
    principalUnsign,
  } = useReportApprovalContext();
  const approval = getApproval(reportType, periodKey);

  const safeGap = Math.max(compact ? 18 : 28, Math.round(gapHeightPx));
  const sigUrl =
    approval?.principalSigned &&
    approval.principalSignatureDataUrl &&
    isValidProfileSignatureUrl(approval.principalSignatureDataUrl)
      ? approval.principalSignatureDataUrl
      : '';
  const stampUrl =
    approval?.principalSigned &&
    approval.principalStampDataUrl &&
    isValidProfileStampUrl(approval.principalStampDataUrl)
      ? approval.principalStampDataUrl
      : '';

  const isApproved = Boolean(approval?.principalSigned && (sigUrl || stampUrl));

  if (isApproved) {
    const resolvedSigH = Math.round(maxSigHeightPx ?? (compact ? 42 : 76));
    const resolvedSigW = Math.round(maxSigWidthPx ?? (compact ? 115 : 165));
    const resolvedStamp = Math.round(maxStampSizePx ?? (compact ? 58 : 98));
    const padTop = compact ? 1 : 6;

    return (
      <div
        style={{ height: `${safeGap}px` }}
        className={`relative overflow-visible ${
          isPrincipalReviewMode ? 'group' : 'pointer-events-none'
        }`}
      >
        <div
          style={{ top: `${padTop}px`, height: `${Math.max(resolvedSigH + 10, resolvedStamp)}px` }}
          className="absolute left-0 right-0 flex items-center justify-center z-10 pointer-events-none"
        >
          {stampUrl && (
            <img
              src={stampUrl}
              alt="ត្រាសាលា"
              style={{
                maxHeight: `${resolvedStamp}px`,
                maxWidth: `${resolvedStamp}px`,
              }}
              className="absolute left-[28%] top-1/2 -translate-x-1/2 -translate-y-1/2 w-auto h-auto object-contain opacity-90 select-none block"
            />
          )}
          {sigUrl && (
            <img
              src={sigUrl}
              alt="ហត្ថលេខានាយកសាលា"
              style={{
                maxHeight: `${resolvedSigH}px`,
                maxWidth: `${resolvedSigW}px`,
              }}
              className="relative z-10 w-auto h-auto object-contain select-none block"
            />
          )}
        </div>
        {isPrincipalReviewMode && approval && principalUnsign && (
          <button
            type="button"
            disabled={isPrincipalSigning}
            onClick={() => void principalUnsign(approval)}
            title="ដកហត្ថលេខានាយកសាលាចេញ"
            aria-label="ដកហត្ថលេខានាយកសាលាចេញ"
            style={{ top: `${Math.max(0, padTop - 4)}px` }}
            className="absolute right-1/2 translate-x-[96px] z-20 opacity-0 group-hover:opacity-100 focus:opacity-100 w-5 h-5 rounded-full bg-white/95 border border-rose-200 text-rose-600 shadow-xs flex items-center justify-center transition-opacity cursor-pointer disabled:opacity-50"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>
    );
  }

  if (isPrincipalReviewMode && principalSign && periodKey) {
    return (
      <div
        style={{ height: `${safeGap}px` }}
        className={`flex items-center justify-center ${
          !hasDirectorName ? 'pb-1' : ''
        }`}
      >
        <button
          type="button"
          disabled={isPrincipalSigning}
          onClick={() =>
            void principalSign({
              reportType,
              periodKey,
              periodLabel: periodLabel || periodKey,
            })
          }
          className={`rounded-full bg-[#eef2ff] hover:bg-[#e0e7ff] border border-[#dbeafe] text-[#4f6ef7] font-['Hanuman',sans-serif] font-semibold inline-flex items-center gap-1 shadow-2xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
            compact ? 'px-2 py-0.5 text-[9.5px]' : 'px-3 py-1 text-[11px]'
          }`}
        >
          {isPrincipalSigning ? (
            <Loader2 className={compact ? 'w-2.5 h-2.5 animate-spin' : 'w-3 h-3 animate-spin'} />
          ) : (
            <Pencil className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
          )}
          <span>ចុះហត្ថលេខា</span>
        </button>
      </div>
    );
  }

  return (
    <div
      style={{ height: `${safeGap}px` }}
      className={`flex items-center justify-center ${
        !hasDirectorName ? 'pb-1' : ''
      }`}
    >
      <span
        className={`rounded-full bg-amber-50 border border-amber-200/90 text-amber-700 font-['Hanuman',sans-serif] font-semibold inline-flex items-center gap-1 shadow-2xs whitespace-nowrap ${
          compact ? 'px-2 py-0.5 text-[9px]' : 'px-2.5 py-0.5 text-[10.5px]'
        }`}
      >
        <Clock className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
        <span>រង់ចាំអនុម័ត</span>
      </span>
    </div>
  );
};

/**
 * Generates clean HTML for the Principal's signature and stamp inside PDF exports.
 * When unsigned, renders only the empty gap matching gapHeightPx so PDFs never
 * include the "រង់ចាំអនុម័ត" badge.
 */
export function buildPrincipalApprovalPdfGapHtml(
  approval: ReportApprovalRecord | null | undefined,
  gapHeightPx: number,
  options?: {
    maxSigHeightPx?: number;
    maxSigWidthPx?: number;
    maxStampSizePx?: number;
    padTopPx?: number;
  }
): string {
  const safeGap = Math.max(8, Math.round(gapHeightPx));
  const sigUrl =
    approval?.principalSigned &&
    approval.principalSignatureDataUrl &&
    isValidProfileSignatureUrl(approval.principalSignatureDataUrl)
      ? approval.principalSignatureDataUrl
      : '';
  const stampUrl =
    approval?.principalSigned &&
    approval.principalStampDataUrl &&
    isValidProfileStampUrl(approval.principalStampDataUrl)
      ? approval.principalStampDataUrl
      : '';

  if (!sigUrl && !stampUrl) {
    return `<div style="height:${safeGap}px;"></div>`;
  }

  const maxSigH = Math.round(options?.maxSigHeightPx ?? 74);
  const maxSigW = Math.round(options?.maxSigWidthPx ?? 165);
  const maxStamp = Math.round(options?.maxStampSizePx ?? 98);
  const topPx = Math.round(options?.padTopPx ?? 8);
  const layerH = Math.max(maxSigH + 8, maxStamp);

  const stampHtml = stampUrl
    ? `<img src="${stampUrl}" alt="" style="position:absolute;left:22%;top:50%;margin-top:-${Math.round(
        maxStamp / 2
      )}px;max-height:${maxStamp}px;max-width:${maxStamp}px;width:auto;height:auto;object-fit:contain;opacity:0.9;display:block;" />`
    : '';
  const sigHtml = sigUrl
    ? `<img src="${sigUrl}" alt="" style="position:relative;z-index:2;max-height:${maxSigH}px;max-width:${maxSigW}px;width:auto;height:auto;object-fit:contain;display:inline-block;margin:0 auto;" />`
    : '';

  return `<div style="position:relative;height:${safeGap}px;overflow:visible;"><div style="position:absolute;left:0;right:0;top:${topPx}px;height:${layerH}px;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:1;">${stampHtml}${sigHtml}</div></div>`;
}
