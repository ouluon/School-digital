import React from 'react';
import { Clock, Loader2, Pencil, X } from 'lucide-react';
import { useReportApprovalContext } from '../contexts/ReportApprovalContext';
import { ReportApprovalRecord, ReportApprovalType } from '../services/reportApprovals';
import {
  isValidProfileSignatureUrl,
  isValidProfileStampUrl,
} from '../services/userProfile';

/**
 * Computes the exact CSS pixel dimension of an official 3.4cm × 3.4cm
 * (34mm × 34mm) Cambodian school stamp for a given A4 report canvas width
 * and page margins, so live previews and printed PDFs match to the millimeter.
 */
export function calcPrincipalStampSizePx(params: {
  orientation: 'portrait' | 'landscape';
  widthPx: number;
  marginLeftMm: number;
  marginRightMm: number;
}): number {
  const pageWidthMm = params.orientation === 'landscape' ? 297 : 210;
  const printableWidthMm = Math.max(
    80,
    pageWidthMm - Math.max(0, params.marginLeftMm) - Math.max(0, params.marginRightMm)
  );
  return Math.round((34 / printableWidthMm) * params.widthPx);
}

interface PrincipalApprovalSlotProps {
  reportType: ReportApprovalType;
  periodKey?: string;
  periodLabel?: string;
  gapHeightPx: number;
  /** Exact pixel width/height corresponding to 3.4cm × 3.4cm on the A4 sheet */
  stampSizePx?: number;
  /** How far above the slot (in px) the stamp's top edge rises behind "បានឃើញ និងឯកភាព" */
  stampOffsetTopPx?: number;
  stampScale?: number;
  stampOffsetX?: number;
  stampOffsetY?: number;
  principalSigScale?: number;
  principalSigOffsetX?: number;
  principalSigOffsetY?: number;
  maxSigHeightPx?: number;
  maxSigWidthPx?: number;
  compact?: boolean;
  hasDirectorName?: boolean;
}

/**
 * Displays right below "បានឃើញ និងឯកភាព / នាយកសាលា" inside the live report
 * preview across all reports in Tab "ផ្សេងៗ":
 *  - Official layout matching Cambodian school documents:
 *      • 3.4cm × 3.4cm round stamp behind the left side of "បានឃើញ និងឯកភាព" / "នាយកសាលា" (z-0)
 *      • Text lines in front (z-2 — set on parent director block lines)
 *      • Principal's blue signature just below "នាយកសាលា", overlapping the lower-right of the stamp (z-3)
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
  stampSizePx,
  stampOffsetTopPx,
  stampScale = 100,
  stampOffsetX = 0,
  stampOffsetY = 0,
  principalSigScale = 100,
  principalSigOffsetX = 0,
  principalSigOffsetY = 0,
  maxSigHeightPx,
  maxSigWidthPx,
  compact = false,
  hasDirectorName = false,
}) => {
  const {
    getApproval,
    isPrincipalReviewMode,
    isPrincipalSigning,
    principalStampConfig,
    principalSign,
    principalUnsign,
  } = useReportApprovalContext();
  const approval = getApproval(reportType, periodKey);

  const activeCfg = isPrincipalReviewMode ? principalStampConfig : undefined;
  const effGapHeightPx = activeCfg
    ? compact
      ? Math.max(10, activeCfg.directorNameGapPx - 15)
      : activeCfg.directorNameGapPx
    : gapHeightPx;
  const effStampScale = activeCfg?.stampScale ?? stampScale;
  const effStampOffsetX = activeCfg?.stampOffsetX ?? stampOffsetX;
  const effStampOffsetY = activeCfg?.stampOffsetY ?? stampOffsetY;
  const effSigScale = activeCfg?.principalSigScale ?? principalSigScale;
  const effSigOffsetX = activeCfg?.principalSigOffsetX ?? principalSigOffsetX;
  const effSigOffsetY = activeCfg?.principalSigOffsetY ?? principalSigOffsetY;

  const safeGap = Math.max(compact ? 18 : 28, Math.round(effGapHeightPx));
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
    // Official stamp size: 3.4cm × 3.4cm scaled by user's stampScale (%)
    const baseStamp = Math.round(stampSizePx ?? 136);
    const resolvedStamp = Math.max(
      40,
      Math.round(baseStamp * (Math.max(50, Math.min(180, effStampScale)) / 100))
    );
    const resolvedStampTop =
      -Math.round(stampOffsetTopPx ?? (compact ? 40 : 48)) + Math.round(effStampOffsetY);
    const resolvedStampMarginLeft =
      -Math.round(baseStamp * 0.78) +
      Math.round((baseStamp - resolvedStamp) / 2) +
      Math.round(effStampOffsetX);

    // Signature sits below "នាយកសាលា", overlapping the lower-right rim of the stamp
    const sigFactor = Math.max(50, Math.min(180, effSigScale)) / 100;
    const resolvedSigH = Math.max(
      20,
      Math.round((maxSigHeightPx ?? (compact ? 62 : 78)) * sigFactor)
    );
    const resolvedSigW = Math.max(
      40,
      Math.round((maxSigWidthPx ?? (compact ? 155 : 195)) * sigFactor)
    );
    const resolvedSigTop = (compact ? -2 : 4) + Math.round(effSigOffsetY);
    const resolvedSigShiftX =
      Math.round(baseStamp * 0.24) + Math.round(effSigOffsetX);

    return (
      <div
        style={{ height: `${safeGap}px` }}
        className={`relative overflow-visible ${
          isPrincipalReviewMode ? 'group' : 'pointer-events-none'
        }`}
      >
        {/* 3.4cm × 3.4cm Official Stamp (z-0, behind "បានឃើញ និងឯកភាព" & signature) */}
        {stampUrl && (
          <img
            src={stampUrl}
            alt="ត្រាសាលា"
            style={{
              position: 'absolute',
              top: `${resolvedStampTop}px`,
              left: '50%',
              marginLeft: `${resolvedStampMarginLeft}px`,
              width: `${resolvedStamp}px`,
              height: `${resolvedStamp}px`,
              objectFit: 'contain',
              opacity: 0.88,
              zIndex: 0,
            }}
            className="pointer-events-none select-none block max-w-none"
          />
        )}

        {/* Principal Signature (z-3, in front of stamp, overlapping lower-right) */}
        {sigUrl && (
          <div
            style={{
              top: `${resolvedSigTop}px`,
              marginLeft: `${resolvedSigShiftX}px`,
              zIndex: 3,
            }}
            className="absolute left-0 right-0 flex justify-center pointer-events-none"
          >
            <img
              src={sigUrl}
              alt="ហត្ថលេខានាយកសាលា"
              style={{
                maxHeight: `${resolvedSigH}px`,
                maxWidth: `${resolvedSigW}px`,
              }}
              className="w-auto h-auto object-contain select-none block max-w-none"
            />
          </div>
        )}

        {isPrincipalReviewMode && approval && principalUnsign && (
          <button
            type="button"
            disabled={isPrincipalSigning}
            onClick={() => void principalUnsign(approval)}
            title="ដកហត្ថលេខានាយកសាលាចេញ"
            aria-label="ដកហត្ថលេខានាយកសាលាចេញ"
            style={{ top: `${Math.max(0, resolvedSigTop - 4)}px` }}
            className="absolute right-1/2 translate-x-[112px] z-20 opacity-0 group-hover:opacity-100 focus:opacity-100 w-5 h-5 rounded-full bg-white/95 border border-rose-200 text-rose-600 shadow-xs flex items-center justify-center transition-opacity cursor-pointer disabled:opacity-50"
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
 * Generates clean HTML for the Principal's 3.4cm × 3.4cm round school stamp
 * and signature inside PDF exports (matching the live preview identically).
 *
 * Uses zero CSS transforms (pure absolute + margin-left) so html2canvas
 * renders the exact position and scale faithfully.
 * When unsigned, renders only the empty gap matching gapHeightPx so PDFs never
 * include the "រង់ចាំអនុម័ត" badge.
 */
export function buildPrincipalApprovalPdfGapHtml(
  approval: ReportApprovalRecord | null | undefined,
  gapHeightPx: number,
  options?: {
    stampSizePx?: number;
    stampOffsetTopPx?: number;
    stampScale?: number;
    stampOffsetX?: number;
    stampOffsetY?: number;
    principalSigScale?: number;
    principalSigOffsetX?: number;
    principalSigOffsetY?: number;
    maxSigHeightPx?: number;
    maxSigWidthPx?: number;
    padTopPx?: number;
    compact?: boolean;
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

  const compact = Boolean(options?.compact);
  const baseStamp = Math.round(options?.stampSizePx ?? 136);
  const stampScaleFactor =
    Math.max(50, Math.min(180, options?.stampScale ?? 100)) / 100;
  const stampSize = Math.max(40, Math.round(baseStamp * stampScaleFactor));
  const stampTop =
    -Math.round(options?.stampOffsetTopPx ?? (compact ? 40 : 48)) +
    Math.round(options?.stampOffsetY ?? 0);
  const stampMarginLeft =
    -Math.round(baseStamp * 0.78) +
    Math.round((baseStamp - stampSize) / 2) +
    Math.round(options?.stampOffsetX ?? 0);

  const sigScaleFactor =
    Math.max(50, Math.min(180, options?.principalSigScale ?? 100)) / 100;
  const maxSigH = Math.max(
    20,
    Math.round((options?.maxSigHeightPx ?? (compact ? 62 : 78)) * sigScaleFactor)
  );
  const maxSigW = Math.max(
    40,
    Math.round((options?.maxSigWidthPx ?? (compact ? 155 : 195)) * sigScaleFactor)
  );
  const sigTop =
    Math.round(options?.padTopPx ?? (compact ? 0 : 6)) +
    Math.round(options?.principalSigOffsetY ?? 0);
  const sigShiftLeft =
    Math.round(baseStamp * 0.24) + Math.round(options?.principalSigOffsetX ?? 0);

  const stampHtml = stampUrl
    ? `<img src="${stampUrl}" alt="" style="position:absolute;top:${stampTop}px;left:50%;margin-left:${stampMarginLeft}px;width:${stampSize}px;height:${stampSize}px;object-fit:contain;opacity:0.88;z-index:0;display:block;max-width:none;" />`
    : '';
  const sigHtml = sigUrl
    ? `<div style="position:absolute;left:0;right:0;top:${sigTop}px;margin-left:${sigShiftLeft}px;text-align:center;z-index:3;pointer-events:none;"><img src="${sigUrl}" alt="" style="max-height:${maxSigH}px;max-width:${maxSigW}px;width:auto;height:auto;object-fit:contain;display:inline-block;margin:0 auto;" /></div>`
    : '';

  return `<div style="position:relative;height:${safeGap}px;overflow:visible;">${stampHtml}${sigHtml}</div>`;
}
