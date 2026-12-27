import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  LayoutTemplate,
  ListOrdered,
  Loader2,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  Table2,
  Trophy,
  X,
} from 'lucide-react';
import {
  AttendanceByMonth,
  ClassSettings,
  DomainGradesByTerm,
  KHMER_MONTHS,
  MonthlyScoresByMonth,
  RemarksMap,
  ScoreMap,
  Student,
  getMonthlyScoresMonthYear,
} from '../types/gradebook';
import { ScoreSheetReportView } from './ScoreSheetReportView';
import { AttendanceReportView } from './AttendanceReportView';
import { StudyTrackingBookView } from './StudyTrackingBookView';
import { MottoDivider, getMottoDividerHtml } from './MottoDivider';
import {
  TeacherSignatureSlot,
  buildTeacherSignaturePdfGapHtml,
} from './TeacherSignatureSlot';
import { useUserProfileContext } from '../contexts/UserProfileContext';
import { useReportApprovalContext } from '../contexts/ReportApprovalContext';
import {
  PrincipalApprovalSlot,
  buildPrincipalApprovalPdfGapHtml,
  calcPrincipalStampSizePx,
} from './PrincipalApprovalSlot';
import {
  DEFAULT_SIGNATURE_STAMP_ADJUST,
  SignatureStampAdjustValues,
  SignatureStampPositionControls,
  normalizeSignatureStampAdjust,
} from './SignatureStampPositionControls';
import {
  GOLDEN_FRAME_BOTTOM_PAD,
  GOLDEN_FRAME_SIDE_PAD,
  GoldenFrameBackdropSvg,
  HONOR_TEMPLATE_OPTIONS,
  HonorGradeMedalSvg,
  HonorKbachBannerBg,
  HonorLaurelRankBadge,
  HonorLotusWatermarkBg,
  HonorTemplateStyle,
  buildGoldenFrameBackdropSvgString,
  buildHonorGradeMedalSvgString,
  buildKbachBannerFrameSvgString,
  buildKhmerLotusWatermarkLayerHtml,
  buildLaurelWreathHtml,
  isHonorTemplateStyle,
} from './honorTemplates';
import { StudentPhotosMap } from '../services/studentPhotos';
import { useCloudDocConfigSync } from '../hooks/useCloudDocConfigSync';
import {
  computeAnnualResults,
  computeCombinedMonthlyResults,
  computeMonthlyResults,
  computeSemesterResults,
  getCalendarYearForAcademicMonth,
} from '../utils/calculations';
import {
  formatKhmerOfficialDate,
  getShortSchoolLocationName,
  toKhmerDigits,
} from '../utils/khmerCalendar';
import { PdfMarginsMm, renderCustomHtmlPdfPreview } from '../services/pdfExport';
import {
  isIosDevice,
  isIosThirdPartyBrowser,
  shareFileViaNativeSheet,
  triggerExcelDownload,
} from '../services/excelExport';

export type MoreViewMode =
  | 'overview'
  | 'reports-menu'
  | 'ranking'
  | 'honor'
  | 'score-sheet'
  | 'study-tracking-book'
  | 'attendance-reports-menu'
  | 'attendance-monthly-summary'
  | 'attendance-monthly-extract'
  | 'attendance-annual';
export type ReportPeriodType = 'monthly' | 'semester1' | 'semester2' | 'annual';

interface MoreTabProps {
  viewMode: MoreViewMode;
  onChangeViewMode: (mode: MoreViewMode) => void;
  settings: ClassSettings;
  students: Student[];
  studentPhotos?: StudentPhotosMap;
  monthlyScoresByMonth: MonthlyScoresByMonth;
  semester1Scores: ScoreMap;
  semester2Scores: ScoreMap;
  annualScores: ScoreMap;
  domainGradesByTerm?: DomainGradesByTerm;
  attendanceByMonth?: AttendanceByMonth;
  remarks: RemarksMap;
  teacherDisplayName?: string;
  userId?: string | null;
}

interface RankedStudentRow {
  index: number;
  student: Student;
  average: number;
  rank: number;
  grade: string;
  passed: boolean;
  remark: string;
}

interface RankingDocConfig extends SignatureStampAdjustValues {
  rowPaddingY: number;
  tableFontSize: number;
  tableGapPx: number;
  headerBgMode: 'tinted' | 'white';
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  customTitle: string;
  customAcademicYear: string;
  customClusterLine: string;
  customSchoolLine: string;
  customClassLine: string;
  customLunarDate: string;
  customSolarDate: string;
  showSummary: boolean;
  showDirectorBlock: boolean;
  directorLine1: string;
  directorTitle: string;
  directorName: string;
  teacherTitle: string;
  customTeacherName: string;
  directorNameGapPx: number;
  directorNameOffsetX: number;
  teacherNameGapPx: number;
  teacherNameOffsetX: number;
  teacherSigned: boolean;
  footerFontSize: number;
}

const RANKING_DOC_CONFIG_STORAGE_KEY = 'khmer_classbook_ranking_doc_config_v1';

const DEFAULT_RANKING_DOC_CONFIG: RankingDocConfig = {
  rowPaddingY: 5,
  tableFontSize: 13,
  tableGapPx: 4,
  headerBgMode: 'tinted',
  marginTopMm: 11,
  marginBottomMm: 11,
  marginLeftMm: 10,
  marginRightMm: 10,
  customTitle: '',
  customAcademicYear: '',
  customClusterLine: '',
  customSchoolLine: '',
  customClassLine: '',
  customLunarDate: '',
  customSolarDate: '',
  showSummary: true,
  showDirectorBlock: true,
  directorLine1: 'បានឃើញ និងឯកភាព',
  directorTitle: 'នាយកសាលា',
  directorName: '',
  teacherTitle: 'គ្រូបន្ទុកថ្នាក់',
  customTeacherName: '',
  directorNameGapPx: 42,
  directorNameOffsetX: 0,
  teacherNameGapPx: 42,
  teacherNameOffsetX: 0,
  teacherSigned: false,
  footerFontSize: 14.5,
  ...DEFAULT_SIGNATURE_STAMP_ADJUST,
};

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function normalizeRankingDocConfig(parsed: Partial<RankingDocConfig>): RankingDocConfig {
  return {
    rowPaddingY: clampNumber(parsed.rowPaddingY, 2, 14, DEFAULT_RANKING_DOC_CONFIG.rowPaddingY),
    tableFontSize: clampNumber(
      parsed.tableFontSize,
      10,
      15,
      DEFAULT_RANKING_DOC_CONFIG.tableFontSize
    ),
    tableGapPx: clampNumber(parsed.tableGapPx, 0, 24, DEFAULT_RANKING_DOC_CONFIG.tableGapPx),
    headerBgMode: parsed.headerBgMode === 'white' ? 'white' : 'tinted',
    marginTopMm: clampNumber(parsed.marginTopMm, 3, 25, DEFAULT_RANKING_DOC_CONFIG.marginTopMm),
    marginBottomMm: clampNumber(
      parsed.marginBottomMm,
      3,
      25,
      DEFAULT_RANKING_DOC_CONFIG.marginBottomMm
    ),
    marginLeftMm: clampNumber(
      parsed.marginLeftMm,
      3,
      25,
      DEFAULT_RANKING_DOC_CONFIG.marginLeftMm
    ),
    marginRightMm: clampNumber(
      parsed.marginRightMm,
      3,
      25,
      DEFAULT_RANKING_DOC_CONFIG.marginRightMm
    ),
    customTitle: typeof parsed.customTitle === 'string' ? parsed.customTitle : '',
    customAcademicYear:
      typeof parsed.customAcademicYear === 'string' ? parsed.customAcademicYear : '',
    customClusterLine:
      typeof parsed.customClusterLine === 'string' ? parsed.customClusterLine : '',
    customSchoolLine: typeof parsed.customSchoolLine === 'string' ? parsed.customSchoolLine : '',
    customClassLine: typeof parsed.customClassLine === 'string' ? parsed.customClassLine : '',
    customLunarDate: typeof parsed.customLunarDate === 'string' ? parsed.customLunarDate : '',
    customSolarDate: typeof parsed.customSolarDate === 'string' ? parsed.customSolarDate : '',
    showSummary:
      typeof parsed.showSummary === 'boolean'
        ? parsed.showSummary
        : DEFAULT_RANKING_DOC_CONFIG.showSummary,
    showDirectorBlock:
      typeof parsed.showDirectorBlock === 'boolean'
        ? parsed.showDirectorBlock
        : DEFAULT_RANKING_DOC_CONFIG.showDirectorBlock,
    directorLine1:
      typeof parsed.directorLine1 === 'string'
        ? parsed.directorLine1
        : DEFAULT_RANKING_DOC_CONFIG.directorLine1,
    directorTitle:
      typeof parsed.directorTitle === 'string'
        ? parsed.directorTitle
        : DEFAULT_RANKING_DOC_CONFIG.directorTitle,
    directorName: typeof parsed.directorName === 'string' ? parsed.directorName : '',
    teacherTitle:
      typeof parsed.teacherTitle === 'string'
        ? parsed.teacherTitle
        : DEFAULT_RANKING_DOC_CONFIG.teacherTitle,
    customTeacherName:
      typeof parsed.customTeacherName === 'string' ? parsed.customTeacherName : '',
    directorNameGapPx: clampNumber(
      parsed.directorNameGapPx,
      8,
      120,
      DEFAULT_RANKING_DOC_CONFIG.directorNameGapPx
    ),
    directorNameOffsetX: clampNumber(
      parsed.directorNameOffsetX,
      -100,
      100,
      DEFAULT_RANKING_DOC_CONFIG.directorNameOffsetX
    ),
    teacherNameGapPx: clampNumber(
      parsed.teacherNameGapPx,
      8,
      120,
      DEFAULT_RANKING_DOC_CONFIG.teacherNameGapPx
    ),
    teacherNameOffsetX: clampNumber(
      parsed.teacherNameOffsetX,
      -100,
      100,
      DEFAULT_RANKING_DOC_CONFIG.teacherNameOffsetX
    ),
    teacherSigned:
      typeof parsed.teacherSigned === 'boolean'
        ? parsed.teacherSigned
        : DEFAULT_RANKING_DOC_CONFIG.teacherSigned,
    footerFontSize: clampNumber(
      parsed.footerFontSize,
      12,
      17,
      DEFAULT_RANKING_DOC_CONFIG.footerFontSize
    ),
    ...normalizeSignatureStampAdjust(parsed),
  };
}

function loadRankingDocConfig(): RankingDocConfig {
  if (typeof window === 'undefined') return DEFAULT_RANKING_DOC_CONFIG;
  try {
    const raw = window.localStorage.getItem(RANKING_DOC_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_RANKING_DOC_CONFIG;
    return normalizeRankingDocConfig(JSON.parse(raw) as Partial<RankingDocConfig>);
  } catch {
    return DEFAULT_RANKING_DOC_CONFIG;
  }
}

interface HonorDocConfig extends SignatureStampAdjustValues {
  templateStyle: HonorTemplateStyle;
  nameFontSize: number;
  nameBoxWidth: number;
  photoWidth: number;
  photoNameGapPx: number;
  rowGapPx: number;
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  customTitle: string;
  customAcademicYear: string;
  customClusterLine: string;
  customSchoolLine: string;
  customClassLine: string;
  customLunarDate: string;
  customSolarDate: string;
  showDirectorBlock: boolean;
  directorLine1: string;
  directorTitle: string;
  directorName: string;
  directorNameGapPx: number;
  directorNameOffsetX: number;
  teacherTitle: string;
  customTeacherName: string;
  teacherNameGapPx: number;
  teacherNameOffsetX: number;
  teacherSigned: boolean;
  footerFontSize: number;
}

const HONOR_DOC_CONFIG_STORAGE_KEY = 'khmer_classbook_honor_doc_config_v1';

const DEFAULT_HONOR_DOC_CONFIG: HonorDocConfig = {
  templateStyle: 'classic_photo',
  nameFontSize: 16.5,
  nameBoxWidth: 290,
  photoWidth: 96,
  photoNameGapPx: 20,
  rowGapPx: 46,
  marginTopMm: 7,
  marginBottomMm: 7,
  marginLeftMm: 7,
  marginRightMm: 7,
  customTitle: '',
  customAcademicYear: '',
  customClusterLine: '',
  customSchoolLine: '',
  customClassLine: '',
  customLunarDate: '',
  customSolarDate: '',
  showDirectorBlock: true,
  directorLine1: 'បានឃើញ និងឯកភាព',
  directorTitle: 'នាយកសាលា',
  directorName: '',
  directorNameGapPx: 42,
  directorNameOffsetX: 0,
  teacherTitle: 'គ្រូបន្ទុកថ្នាក់',
  customTeacherName: '',
  teacherNameGapPx: 42,
  teacherNameOffsetX: 0,
  teacherSigned: false,
  footerFontSize: 12,
  ...DEFAULT_SIGNATURE_STAMP_ADJUST,
};

function normalizeHonorDocConfig(parsed: Partial<HonorDocConfig>): HonorDocConfig {
  const str = (val: unknown, fallback = '') => (typeof val === 'string' ? val : fallback);
  return {
    templateStyle: isHonorTemplateStyle(parsed.templateStyle)
      ? parsed.templateStyle
      : DEFAULT_HONOR_DOC_CONFIG.templateStyle,
    nameFontSize: clampNumber(parsed.nameFontSize, 12, 22, DEFAULT_HONOR_DOC_CONFIG.nameFontSize),
    nameBoxWidth: clampNumber(
      parsed.nameBoxWidth,
      220,
      345,
      DEFAULT_HONOR_DOC_CONFIG.nameBoxWidth
    ),
    photoWidth: clampNumber(parsed.photoWidth, 72, 124, DEFAULT_HONOR_DOC_CONFIG.photoWidth),
    photoNameGapPx: clampNumber(
      parsed.photoNameGapPx,
      8,
      36,
      DEFAULT_HONOR_DOC_CONFIG.photoNameGapPx
    ),
    rowGapPx: clampNumber(parsed.rowGapPx, 28, 68, DEFAULT_HONOR_DOC_CONFIG.rowGapPx),
    marginTopMm: clampNumber(parsed.marginTopMm, 3, 25, DEFAULT_HONOR_DOC_CONFIG.marginTopMm),
    marginBottomMm: clampNumber(
      parsed.marginBottomMm,
      3,
      25,
      DEFAULT_HONOR_DOC_CONFIG.marginBottomMm
    ),
    marginLeftMm: clampNumber(parsed.marginLeftMm, 3, 25, DEFAULT_HONOR_DOC_CONFIG.marginLeftMm),
    marginRightMm: clampNumber(
      parsed.marginRightMm,
      3,
      25,
      DEFAULT_HONOR_DOC_CONFIG.marginRightMm
    ),
    customTitle: str(parsed.customTitle),
    customAcademicYear: str(parsed.customAcademicYear),
    customClusterLine: str(parsed.customClusterLine),
    customSchoolLine: str(parsed.customSchoolLine),
    customClassLine: str(parsed.customClassLine),
    customLunarDate: str(parsed.customLunarDate),
    customSolarDate: str(parsed.customSolarDate),
    showDirectorBlock:
      typeof parsed.showDirectorBlock === 'boolean'
        ? parsed.showDirectorBlock
        : DEFAULT_HONOR_DOC_CONFIG.showDirectorBlock,
    directorLine1: str(parsed.directorLine1, DEFAULT_HONOR_DOC_CONFIG.directorLine1),
    directorTitle: str(parsed.directorTitle, DEFAULT_HONOR_DOC_CONFIG.directorTitle),
    directorName: str(parsed.directorName),
    directorNameGapPx: clampNumber(
      parsed.directorNameGapPx,
      8,
      120,
      DEFAULT_HONOR_DOC_CONFIG.directorNameGapPx
    ),
    directorNameOffsetX: clampNumber(
      parsed.directorNameOffsetX,
      -100,
      100,
      DEFAULT_HONOR_DOC_CONFIG.directorNameOffsetX
    ),
    teacherTitle: str(parsed.teacherTitle, DEFAULT_HONOR_DOC_CONFIG.teacherTitle),
    customTeacherName: str(parsed.customTeacherName),
    teacherNameGapPx: clampNumber(
      parsed.teacherNameGapPx,
      8,
      120,
      DEFAULT_HONOR_DOC_CONFIG.teacherNameGapPx
    ),
    teacherNameOffsetX: clampNumber(
      parsed.teacherNameOffsetX,
      -100,
      100,
      DEFAULT_HONOR_DOC_CONFIG.teacherNameOffsetX
    ),
    teacherSigned:
      typeof parsed.teacherSigned === 'boolean'
        ? parsed.teacherSigned
        : DEFAULT_HONOR_DOC_CONFIG.teacherSigned,
    footerFontSize: clampNumber(
      parsed.footerFontSize,
      9.5,
      15,
      DEFAULT_HONOR_DOC_CONFIG.footerFontSize
    ),
    ...normalizeSignatureStampAdjust(parsed),
  };
}

function loadHonorDocConfig(): HonorDocConfig {
  if (typeof window === 'undefined') return DEFAULT_HONOR_DOC_CONFIG;
  try {
    const raw = window.localStorage.getItem(HONOR_DOC_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_HONOR_DOC_CONFIG;
    return normalizeHonorDocConfig(JSON.parse(raw) as Partial<HonorDocConfig>);
  } catch {
    return DEFAULT_HONOR_DOC_CONFIG;
  }
}

const ACADEMIC_MONTH_ORDER = [11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function getGradeBadgeHex(grade: string): string {
  switch (grade) {
    case 'A':
      return '#15803d';
    case 'B':
      return '#1d4ed8';
    case 'C':
      return '#b45309';
    case 'D':
      return '#ea580c';
    case 'E':
      return '#e11d48';
    case 'F':
    default:
      return '#dc2626';
  }
}

function buildGoldSealPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number
): string {
  const coords: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI * i) / points - Math.PI / 2;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    coords.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return `${coords.join(' ')} Z`;
}

const GOLD_SEAL_PATH = buildGoldSealPath(36, 34, 31, 26.8, 26);

const HonorRosetteSvg: React.FC<{ rankText: string; className?: string }> = ({
  rankText,
  className = 'w-[72px] h-[92px]',
}) => (
  <svg viewBox="0 0 72 92" className={className} aria-hidden="true">
    {/* Red ribbon tails */}
    <path d="M23 52 L17 89 L27.5 79.5 L36 88 L36 52 Z" fill="#dc2626" />
    <path d="M49 52 L55 89 L44.5 79.5 L36 88 L36 52 Z" fill="#b91c1c" />
    {/* Serrated gold rosette */}
    <path d={GOLD_SEAL_PATH} fill="#facc15" stroke="#b45309" strokeWidth="1.2" />
    <circle cx="36" cy="34" r="23.5" fill="#fde047" stroke="#ca8a04" strokeWidth="1.2" />
    <circle cx="36" cy="34" r="20" fill="none" stroke="#92400e" strokeWidth="0.9" opacity="0.65" />
    <text
      x="36"
      y="44"
      textAnchor="middle"
      fill="#1e3a8a"
      stroke="#1e3a8a"
      strokeWidth="1.2"
      strokeLinejoin="round"
      paintOrder="stroke fill"
      fontSize="29"
      fontWeight="700"
      fontFamily="'Hanuman', 'Teachers', serif"
    >
      {rankText}
    </text>
  </svg>
);

function buildHonorRosetteSvgString(rankText: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 92" width="72" height="92" style="display:block;overflow:visible;">
    <path d="M23 52 L17 89 L27.5 79.5 L36 88 L36 52 Z" fill="#dc2626" />
    <path d="M49 52 L55 89 L44.5 79.5 L36 88 L36 52 Z" fill="#b91c1c" />
    <path d="${GOLD_SEAL_PATH}" fill="#facc15" stroke="#b45309" stroke-width="1.2" />
    <circle cx="36" cy="34" r="23.5" fill="#fde047" stroke="#ca8a04" stroke-width="1.2" />
    <circle cx="36" cy="34" r="20" fill="none" stroke="#92400e" stroke-width="0.9" opacity="0.65" />
    <text x="36" y="44" text-anchor="middle" fill="#1e3a8a" stroke="#1e3a8a" stroke-width="1.2" stroke-linejoin="round" paint-order="stroke fill" font-size="29" font-weight="700" font-family="'Hanuman','Teachers',serif">${escapeHtml(
      rankText
    )}</text>
  </svg>`;
}

const HonorAutoFitName: React.FC<{
  name: string;
  fontSize: number;
  isLeft: boolean;
  color?: string;
  padLeftClass?: string;
  padRightClass?: string;
}> = ({
  name,
  fontSize,
  isLeft,
  color = '#173673',
  padLeftClass,
  padRightClass,
}) => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLSpanElement | null>(null);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const textEl = textRef.current;
    if (!box || !textEl) return;

    const fit = () => {
      textEl.style.fontSize = `${fontSize}px`;
      const cs = window.getComputedStyle(box);
      const padL = parseFloat(cs.paddingLeft) || 0;
      const padR = parseFloat(cs.paddingRight) || 0;
      const availW = box.clientWidth - padL - padR;
      const neededW = textEl.scrollWidth;
      if (availW > 0 && neededW > availW) {
        const nextSize = Math.max(10, Number(((fontSize * availW) / neededW).toFixed(2)));
        textEl.style.fontSize = `${nextSize}px`;
      }
    };

    fit();
    let cancelled = false;
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) fit();
      });
    }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(box);
    return () => {
      cancelled = true;
      ro?.disconnect();
    };
  }, [name, fontSize]);

  const resolvedPadClass =
    padLeftClass || padRightClass
      ? `${padLeftClass || 'pl-3'} ${padRightClass || 'pr-3'}`
      : isLeft
      ? 'pl-2.5 pr-14'
      : 'pl-14 pr-2.5';

  return (
    <div
      ref={boxRef}
      className={`flex-1 min-w-0 h-full flex items-center justify-center overflow-visible ${resolvedPadClass}`}
    >
      <span
        ref={textRef}
        style={{ fontSize: `${fontSize}px`, lineHeight: 1.9, color }}
        className="text-center font-['Moul','Hanuman',serif] font-normal whitespace-nowrap overflow-visible"
      >
        {name}
      </span>
    </div>
  );
};

const ScaledRankingSheet: React.FC<{
  maxScale?: number;
  className?: string;
  children: React.ReactNode;
}> = ({ maxScale = 1, className = '', children }) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [metrics, setMetrics] = useState<{ scale: number; height: number }>({
    scale: 1,
    height: 780,
  });

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const update = () => {
      const availW = outer.clientWidth;
      const contentH = inner.scrollHeight || 780;
      if (availW <= 0) return;
      const nextScale = Math.min(maxScale, Math.max(0.25, availW / 780));
      setMetrics((prev) =>
        Math.abs(prev.scale - nextScale) < 0.005 && Math.abs(prev.height - contentH) < 2
          ? prev
          : { scale: nextScale, height: contentH }
      );
    };

    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (ro) {
      ro.observe(outer);
      ro.observe(inner);
    }
    window.addEventListener('resize', update);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [maxScale]);

  const scaledW = Math.round(780 * metrics.scale);
  const scaledH = Math.round(metrics.height * metrics.scale);

  return (
    <div ref={outerRef} className={`w-full overflow-hidden flex justify-center ${className}`}>
      <div
        style={{
          width: `${scaledW}px`,
          height: `${scaledH}px`,
          position: 'relative',
        }}
      >
        <div
          ref={innerRef}
          style={{
            width: '780px',
            transform: `scale(${metrics.scale})`,
            transformOrigin: 'top left',
            position: 'absolute',
            top: 0,
            left: 0,
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
};

export const MoreTab: React.FC<MoreTabProps> = ({
  viewMode,
  onChangeViewMode,
  settings,
  students,
  studentPhotos = {},
  monthlyScoresByMonth,
  semester1Scores,
  semester2Scores,
  annualScores,
  domainGradesByTerm,
  attendanceByMonth = {},
  remarks,
  teacherDisplayName,
  userId = null,
}) => {
  const { profile: teacherProfile } = useUserProfileContext();
  const {
    getApproval,
    syncTeacherSignature,
    isPrincipalReviewMode,
    initialPeriodType,
    initialMonth,
  } = useReportApprovalContext();
  const defaultMonthlyPeriod = getMonthlyScoresMonthYear(settings);
  const [periodType, setPeriodType] = useState<ReportPeriodType>(
    initialPeriodType || 'monthly'
  );
  const [selectedMonth, setSelectedMonth] = useState<number>(
    initialMonth ?? defaultMonthlyPeriod.month
  );
  const [docConfig, setDocConfig] = useState<RankingDocConfig>(() =>
    isPrincipalReviewMode ? { ...DEFAULT_RANKING_DOC_CONFIG } : loadRankingDocConfig()
  );
  const [honorDocConfig, setHonorDocConfig] = useState<HonorDocConfig>(() =>
    isPrincipalReviewMode ? { ...DEFAULT_HONOR_DOC_CONFIG } : loadHonorDocConfig()
  );
  const [isDocEditorOpen, setIsDocEditorOpen] = useState(false);
  const [docEditorTab, setDocEditorTab] = useState<'table' | 'margins' | 'header-sign'>('table');
  const [pdfPreviewModal, setPdfPreviewModal] = useState<{
    open: boolean;
    loading: boolean;
    title: string;
    filename: string;
    blob: Blob | null;
    blobUrl: string | null;
    pageDataUrls: string[];
    marginsMm: PdfMarginsMm | null;
    downloaded: boolean;
    showDirectLinkNotice: boolean;
    error: string | null;
  }>({
    open: false,
    loading: false,
    title: '',
    filename: '',
    blob: null,
    blobUrl: null,
    pageDataUrls: [],
    marginsMm: null,
    downloaded: false,
    showDirectLinkNotice: false,
    error: null,
  });

  useEffect(() => {
    if (isPrincipalReviewMode) return;
    try {
      window.localStorage.setItem(RANKING_DOC_CONFIG_STORAGE_KEY, JSON.stringify(docConfig));
    } catch {
      // Ignore storage quota errors
    }
  }, [docConfig, isPrincipalReviewMode]);

  useEffect(() => {
    if (isPrincipalReviewMode) return;
    try {
      window.localStorage.setItem(HONOR_DOC_CONFIG_STORAGE_KEY, JSON.stringify(honorDocConfig));
    } catch {
      // Ignore storage quota errors
    }
  }, [honorDocConfig, isPrincipalReviewMode]);

  useCloudDocConfigSync<RankingDocConfig>({
    userId,
    configId: 'ranking',
    config: docConfig,
    defaultConfig: DEFAULT_RANKING_DOC_CONFIG,
    enabled: Boolean(userId) && viewMode === 'ranking',
    readOnly: isPrincipalReviewMode,
    normalize: normalizeRankingDocConfig,
    onApplyRemote: setDocConfig,
  });

  useCloudDocConfigSync<HonorDocConfig>({
    userId,
    configId: 'honor',
    config: honorDocConfig,
    defaultConfig: DEFAULT_HONOR_DOC_CONFIG,
    enabled: Boolean(userId) && viewMode === 'honor',
    readOnly: isPrincipalReviewMode,
    normalize: normalizeHonorDocConfig,
    onApplyRemote: setHonorDocConfig,
  });

  useEffect(() => {
    if (initialMonth !== undefined) {
      setSelectedMonth(initialMonth);
      return;
    }
    setSelectedMonth(defaultMonthlyPeriod.month);
  }, [defaultMonthlyPeriod.month, initialMonth]);

  useEffect(() => {
    setPdfPreviewModal((prev) => {
      if (!prev.open) return prev;
      if (prev.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return { ...prev, open: false, blobUrl: null };
    });
  }, [viewMode, periodType, selectedMonth]);

  useEffect(() => {
    if (viewMode !== 'ranking') {
      setIsDocEditorOpen(false);
    }
  }, [viewMode]);

  useEffect(() => {
    return () => {
      if (pdfPreviewModal.blobUrl) {
        URL.revokeObjectURL(pdfPreviewModal.blobUrl);
      }
    };
  }, [pdfPreviewModal.blobUrl]);

  useEffect(() => {
    if (!pdfPreviewModal.open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPdfPreviewModal((prev) => {
          if (prev.blobUrl) URL.revokeObjectURL(prev.blobUrl);
          return { ...prev, open: false, blobUrl: null };
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pdfPreviewModal.open]);

  const rawClassName = settings.className?.trim() || '';
  const classDisplayLabel = rawClassName
    ? rawClassName.startsWith('ថ្នាក់')
      ? toKhmerDigits(rawClassName)
      : `ថ្នាក់ទី ${toKhmerDigits(rawClassName)}`
    : 'ថ្នាក់ទី ........';

  const clusterOrDistrictLine =
    settings.schoolCluster?.trim() ||
    settings.districtAdmin?.trim() ||
    'កម្រងសាលា ........................';
  const schoolLine =
    settings.schoolName?.trim() || 'សាលាបឋមសិក្សា ........................';
  const resolvedTeacherName =
    teacherDisplayName?.trim() || settings.teacherName?.trim() || '';

  const khmerOfficialDate = useMemo(() => formatKhmerOfficialDate(new Date()), []);
  const shortSchoolName = getShortSchoolLocationName(settings.schoolName);
  const locationSolarLine = shortSchoolName
    ? `${shortSchoolName} ,${khmerOfficialDate.solarLine}`
    : khmerOfficialDate.solarLine;

  const selectedMonthLabel =
    KHMER_MONTHS.find((m) => m.value === selectedMonth)?.label || `${selectedMonth}`;

  const periodSubtitleLabel = useMemo(() => {
    if (periodType === 'monthly') return `ប្រចាំខែ ${selectedMonthLabel}`;
    if (periodType === 'semester1') return 'ប្រចាំឆមាសទី ១';
    if (periodType === 'semester2') return 'ប្រចាំឆមាសទី ២';
    return 'ប្រចាំឆ្នាំ';
  }, [periodType, selectedMonthLabel]);

  const approvalPeriodKey = useMemo(() => {
    if (periodType === 'monthly') {
      const targetYear = getCalendarYearForAcademicMonth(
        settings.academicYear,
        selectedMonth,
        settings.year
      );
      return `${targetYear}-${String(selectedMonth).padStart(2, '0')}`;
    }
    if (periodType === 'semester1') {
      return `sem1-${(settings.academicYear || '').replace(/[^0-9-]/g, '') || settings.year}`;
    }
    if (periodType === 'semester2') {
      return `sem2-${(settings.academicYear || '').replace(/[^0-9-]/g, '') || settings.year}`;
    }
    return `annual-${(settings.academicYear || '').replace(/[^0-9-]/g, '') || settings.year}`;
  }, [periodType, settings.academicYear, settings.year, selectedMonth]);

  const rankingApproval = getApproval('ranking', approvalPeriodKey);
  const honorApproval = getApproval('honor', approvalPeriodKey);

  const academicYearKhmer = toKhmerDigits(settings.academicYear);

  const updateDocConfig = <K extends keyof RankingDocConfig>(
    key: K,
    value: RankingDocConfig[K]
  ) => {
    setDocConfig((prev) => ({ ...prev, [key]: value }));
  };

  const resetDocConfig = () => {
    setDocConfig(DEFAULT_RANKING_DOC_CONFIG);
  };

  const updateHonorDocConfig = <K extends keyof HonorDocConfig>(
    key: K,
    value: HonorDocConfig[K]
  ) => {
    setHonorDocConfig((prev) => ({ ...prev, [key]: value }));
  };

  const resetHonorDocConfig = () => {
    setHonorDocConfig(DEFAULT_HONOR_DOC_CONFIG);
  };

  const resolvedHonorTitle =
    honorDocConfig.customTitle.trim() || `តារាងកិត្តិយស${periodSubtitleLabel}`;
  const resolvedHonorAcademicYear =
    honorDocConfig.customAcademicYear.trim() || academicYearKhmer;
  const resolvedHonorClusterLine =
    honorDocConfig.customClusterLine.trim() || clusterOrDistrictLine;
  const resolvedHonorSchoolLine = honorDocConfig.customSchoolLine.trim() || schoolLine;
  const resolvedHonorClassLine = honorDocConfig.customClassLine.trim() || classDisplayLabel;
  const resolvedHonorLunarDate =
    honorDocConfig.customLunarDate.trim() || khmerOfficialDate.lunarLine;
  const resolvedHonorSolarDate =
    getShortSchoolLocationName(honorDocConfig.customSolarDate) || locationSolarLine;
  const resolvedHonorDirectorLine1 =
    honorDocConfig.directorLine1.trim() || 'បានឃើញ និងឯកភាព';
  const resolvedHonorDirectorTitle = honorDocConfig.directorTitle.trim() || 'នាយកសាលា';
  const resolvedHonorDirectorName = honorDocConfig.directorName.trim();
  const resolvedHonorTeacherTitle = honorDocConfig.teacherTitle.trim() || 'គ្រូបន្ទុកថ្នាក់';
  const resolvedHonorTeacherName =
    honorDocConfig.customTeacherName.trim() || resolvedTeacherName;
  const honorPhotoHeight = Math.round(honorDocConfig.photoWidth * 1.25);

  const resolvedDocTitle = docConfig.customTitle.trim() || `ចំណាត់ថ្នាក់${periodSubtitleLabel}`;
  const resolvedDocAcademicYear = docConfig.customAcademicYear.trim() || academicYearKhmer;
  const resolvedDocClusterLine = docConfig.customClusterLine.trim() || clusterOrDistrictLine;
  const resolvedDocSchoolLine = docConfig.customSchoolLine.trim() || schoolLine;
  const resolvedDocClassLine = docConfig.customClassLine.trim() || classDisplayLabel;
  const resolvedDocLunarDate = docConfig.customLunarDate.trim() || khmerOfficialDate.lunarLine;
  const resolvedDocSolarDate =
    getShortSchoolLocationName(docConfig.customSolarDate) || locationSolarLine;
  const resolvedDirectorLine1 = docConfig.directorLine1.trim() || 'បានឃើញ និងឯកភាព';
  const resolvedDirectorTitle = docConfig.directorTitle.trim() || 'នាយកសាលា';
  const resolvedDirectorName = docConfig.directorName.trim();
  const resolvedTeacherTitle = docConfig.teacherTitle.trim() || 'គ្រូបន្ទុកថ្នាក់';
  const resolvedSignTeacherName = docConfig.customTeacherName.trim() || resolvedTeacherName;

  const rankingThFontPx = Math.max(9.5, Number((docConfig.tableFontSize - 1.5).toFixed(1)));
  const rankingTdFontPx = docConfig.tableFontSize;
  const rankingSummaryFontPx = Math.min(
    18,
    Math.max(11.5, Number((docConfig.footerFontSize + 0.5).toFixed(1)))
  );
  const rankingSignHeaderFontPx = Math.max(
    11,
    Number((docConfig.footerFontSize - 1.5).toFixed(1))
  );
  const rankingHeaderBgHex = docConfig.headerBgMode === 'white' ? '#ffffff' : '#f8fafc';

  // Month options sorted in Cambodian academic order with indicator for months that have scores
  const monthOptions = useMemo(() => {
    return ACADEMIC_MONTH_ORDER.map((m) => {
      const label = KHMER_MONTHS.find((km) => km.value === m)?.label || `${m}`;
      const calYear = getCalendarYearForAcademicMonth(
        settings.academicYear,
        m,
        settings.year
      );
      const scoreMap = monthlyScoresByMonth[`${calYear}-${m}`];
      const hasScores = Boolean(
        scoreMap &&
          Object.values(scoreMap).some((stuScores) =>
            Object.values(stuScores).some((v) => typeof v === 'number' && !Number.isNaN(v))
          )
      );
      return { month: m, year: calYear, label, hasScores };
    });
  }, [settings.academicYear, settings.year, monthlyScoresByMonth]);

  // Compute student rows for the active period
  const computedRows = useMemo<RankedStudentRow[]>(() => {
    const passThreshold = settings.maxScore === 100 ? 50 : 5;

    if (periodType === 'monthly') {
      const targetYear = getCalendarYearForAcademicMonth(
        settings.academicYear,
        selectedMonth,
        settings.year
      );
      const scoreMap = monthlyScoresByMonth[`${targetYear}-${selectedMonth}`] || {};
      const resMap = computeMonthlyResults(students, scoreMap, settings.maxScore);
      return students.map((stu, idx) => {
        const res = resMap[stu.id];
        const avg = res?.average ?? 0;
        return {
          index: idx,
          student: stu,
          average: avg,
          rank: res?.rank ?? 1,
          grade: res?.grade ?? 'F',
          passed: avg >= passThreshold,
          remark: remarks[stu.id] || '',
        };
      });
    }

    const sem1Monthly = computeCombinedMonthlyResults(
      students,
      monthlyScoresByMonth,
      settings.academicYear,
      settings.year,
      settings.semester1Months,
      settings.maxScore
    );
    const sem1Res = computeSemesterResults(
      students,
      semester1Scores,
      sem1Monthly.results,
      settings.maxScore
    );

    if (periodType === 'semester1') {
      return students.map((stu, idx) => {
        const res = sem1Res[stu.id];
        const avg = res?.semesterAverage ?? 0;
        return {
          index: idx,
          student: stu,
          average: avg,
          rank: res?.rank ?? 1,
          grade: res?.grade ?? 'F',
          passed: avg >= passThreshold,
          remark: remarks[stu.id] || '',
        };
      });
    }

    const sem2Monthly = computeCombinedMonthlyResults(
      students,
      monthlyScoresByMonth,
      settings.academicYear,
      settings.year,
      settings.semester2Months,
      settings.maxScore
    );
    const sem2Res = computeSemesterResults(
      students,
      semester2Scores,
      sem2Monthly.results,
      settings.maxScore
    );

    if (periodType === 'semester2') {
      return students.map((stu, idx) => {
        const res = sem2Res[stu.id];
        const avg = res?.semesterAverage ?? 0;
        return {
          index: idx,
          student: stu,
          average: avg,
          rank: res?.rank ?? 1,
          grade: res?.grade ?? 'F',
          passed: avg >= passThreshold,
          remark: remarks[stu.id] || '',
        };
      });
    }

    const annRes = computeAnnualResults(
      students,
      sem1Res,
      sem2Res,
      annualScores,
      settings.maxScore
    );
    return students.map((stu, idx) => {
      const res = annRes[stu.id];
      const avg = res?.annualAverage ?? 0;
      return {
        index: idx,
        student: stu,
        average: avg,
        rank: res?.rank ?? 1,
        grade: res?.grade ?? 'F',
        passed: avg >= passThreshold,
        remark: remarks[stu.id] || '',
      };
    });
  }, [
    periodType,
    selectedMonth,
    settings.academicYear,
    settings.year,
    settings.maxScore,
    settings.semester1Months,
    settings.semester2Months,
    monthlyScoresByMonth,
    semester1Scores,
    semester2Scores,
    annualScores,
    students,
    remarks,
  ]);

  const rankingRows = useMemo(() => {
    return [...computedRows].sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (Math.abs(b.average - a.average) > 1e-9) return b.average - a.average;
      return a.index - b.index;
    });
  }, [computedRows]);

  const topFiveHonorRows = useMemo(() => {
    return [...computedRows]
      .sort((a, b) => {
        if (a.rank !== b.rank) return a.rank - b.rank;
        if (Math.abs(b.average - a.average) > 1e-9) return b.average - a.average;
        return a.index - b.index;
      })
      .slice(0, 5);
  }, [computedRows]);

  const activeHonorRows = topFiveHonorRows;

  const rankingSummary = useMemo(() => {
    const total = computedRows.length;
    const femaleTotal = computedRows.filter((r) => r.student.gender === 'ស្រី').length;
    const passedRows = computedRows.filter((r) => r.passed);
    const failedRows = computedRows.filter((r) => !r.passed);
    return {
      total,
      femaleTotal,
      passTotal: passedRows.length,
      passFemale: passedRows.filter((r) => r.student.gender === 'ស្រី').length,
      failTotal: failedRows.length,
      failFemale: failedRows.filter((r) => r.student.gender === 'ស្រី').length,
    };
  }, [computedRows]);

  const splitIndex = Math.ceil(rankingRows.length / 2);
  const leftRankingRows = rankingRows.slice(0, splitIndex);
  const rightRankingRows = rankingRows.slice(splitIndex);

  const buildRankingExportHtml = (): string => {
    const padY = docConfig.rowPaddingY;
    const tableOffsetFactor = 0.58;
    const thOffset = -(rankingThFontPx * tableOffsetFactor);
    const tdOffset = -(rankingTdFontPx * tableOffsetFactor);
    const remarkOffset = -(rankingThFontPx * tableOffsetFactor);

    const wrapTh = (label: string) =>
      `<div data-pdf-aligned="1" data-pdf-offset-factor="${tableOffsetFactor}" style="position:relative;top:${thOffset.toFixed(2)}px;line-height:1.35;">${label}</div>`;
    const wrapTd = (content: string) =>
      `<div data-pdf-aligned="1" data-pdf-offset-factor="${tableOffsetFactor}" style="position:relative;top:${tdOffset.toFixed(2)}px;line-height:1.35;overflow-wrap:break-word;word-break:break-word;">${content}</div>`;
    const wrapRemarkTd = (content: string) =>
      `<div data-pdf-aligned="1" data-pdf-offset-factor="${tableOffsetFactor}" style="position:relative;top:${remarkOffset.toFixed(2)}px;line-height:1.35;overflow-wrap:break-word;word-break:break-word;">${content}</div>`;

    const rankingColGroup = `
      <colgroup>
        <col style="width:7%;" />
        <col style="width:34%;" />
        <col style="width:9.5%;" />
        <col style="width:12%;" />
        <col style="width:13.5%;" />
        <col style="width:12%;" />
        <col style="width:12%;" />
      </colgroup>
    `;

    const headerCols = `
      <th style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;text-align:center;font-size:${rankingThFontPx}px;font-weight:700;overflow-wrap:break-word;">${wrapTh('ល.រ')}</th>
      <th style="border:1px solid #000000;padding:${padY}px 3px;vertical-align:middle;text-align:center;font-size:${rankingThFontPx}px;font-weight:700;overflow-wrap:break-word;">${wrapTh('គោត្តនាម និងនាម')}</th>
      <th style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;text-align:center;font-size:${rankingThFontPx}px;font-weight:700;overflow-wrap:break-word;">${wrapTh('ភេទ')}</th>
      <th style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;text-align:center;font-size:${rankingThFontPx}px;font-weight:700;overflow-wrap:break-word;">${wrapTh('ម.ភាគ')}</th>
      <th style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;text-align:center;font-size:${rankingThFontPx}px;font-weight:700;overflow-wrap:break-word;">${wrapTh('ចំ.ថ្នាក់')}</th>
      <th style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;text-align:center;font-size:${rankingThFontPx}px;font-weight:700;overflow-wrap:break-word;">${wrapTh('និទ្ទេស')}</th>
      <th style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;text-align:center;font-size:${rankingThFontPx}px;font-weight:700;overflow-wrap:break-word;">${wrapTh('ផ្សេងៗ')}</th>
    `;

    const buildHalfTable = (
      rows: RankedStudentRow[],
      startOrder: number,
      rowCount: number
    ): string => {
      const rowsHtml = Array.from({ length: rowCount }, (_, i) => {
        const row = rows[i];
        const orderNum = startOrder + i;
        if (!row) {
          return `<tr>
            <td style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;text-align:center;font-size:${rankingTdFontPx}px;">${wrapTd('&nbsp;')}</td>
            <td style="border:1px solid #000000;padding:${padY}px 3px;vertical-align:middle;font-size:${rankingTdFontPx}px;"></td>
            <td style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;font-size:${rankingTdFontPx}px;"></td>
            <td style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;font-size:${rankingTdFontPx}px;"></td>
            <td style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;font-size:${rankingTdFontPx}px;"></td>
            <td style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;font-size:${rankingTdFontPx}px;"></td>
            <td style="border:1px solid #000000;padding:${padY}px 2px;vertical-align:middle;font-size:${rankingThFontPx}px;"></td>
          </tr>`;
        }
        const avgColor = row.passed ? '#0f172a' : '#dc2626';
        const gradeColor = row.grade === 'F' ? '#dc2626' : '#0f172a';
        return `<tr>
          <td style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;text-align:center;font-size:${rankingTdFontPx}px;">${wrapTd(
            String(orderNum)
          )}</td>
          <td style="border:1px solid #000000;padding:${padY}px 3px;vertical-align:middle;text-align:left;font-size:${rankingTdFontPx}px;">${wrapTd(
            escapeHtml(row.student.name)
          )}</td>
          <td style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;text-align:center;font-size:${rankingTdFontPx}px;">${wrapTd(
            escapeHtml(row.student.gender)
          )}</td>
          <td style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;text-align:center;font-size:${rankingTdFontPx}px;color:${avgColor};">${wrapTd(
            row.average.toFixed(2)
          )}</td>
          <td style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;text-align:center;font-size:${rankingTdFontPx}px;font-weight:700;color:#dc2626;">${wrapTd(
            String(row.rank)
          )}</td>
          <td style="border:1px solid #000000;padding:${padY}px 1px;vertical-align:middle;text-align:center;font-size:${rankingTdFontPx}px;font-weight:700;color:${gradeColor};">${wrapTd(
            escapeHtml(row.grade)
          )}</td>
          <td style="border:1px solid #000000;padding:${padY}px 2px;vertical-align:middle;text-align:left;font-size:${rankingThFontPx}px;">${wrapRemarkTd(
            escapeHtml(row.remark)
          )}</td>
        </tr>`;
      }).join('');

      return `
        <table style="width:100%;table-layout:fixed;border-collapse:collapse;">
          ${rankingColGroup}
          <thead>
            <tr style="background:${rankingHeaderBgHex};">
              ${headerCols}
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      `;
    };

    const tablesSectionHtml =
      rankingRows.length === 0
        ? `<div style="border:1px solid #000000;padding:18px;text-align:center;font-size:12px;color:#64748b;">មិនទាន់មានទិន្នន័យសិស្សទេ</div>`
        : `<div style="display:flex;align-items:flex-start;gap:${docConfig.tableGapPx}px;width:100%;">
            <div style="flex:1;min-width:0;">${buildHalfTable(
              leftRankingRows,
              1,
              leftRankingRows.length
            )}</div>
            <div style="flex:1;min-width:0;">${buildHalfTable(
              rightRankingRows,
              splitIndex + 1,
              leftRankingRows.length
            )}</div>
          </div>`;

    const summaryHtml = docConfig.showSummary
      ? `
        <div class="pdf-keep-together" style="margin-top:16px;font-size:${rankingSummaryFontPx}px;line-height:1.9;padding-left:4px;">
          <div style="display:flex;gap:44px;">
            <span style="min-width:245px;">- សិស្សសរុប &nbsp;&nbsp; ${pad2(
              rankingSummary.total
            )} &nbsp; នាក់</span>
            <span>ស្រី &nbsp;&nbsp; ${pad2(rankingSummary.femaleTotal)} &nbsp; នាក់</span>
          </div>
          <div style="display:flex;gap:44px;">
            <span style="min-width:245px;">- សិស្សជាប់មធ្យមភាគសរុប &nbsp; ${pad2(
              rankingSummary.passTotal
            )} &nbsp; នាក់</span>
            <span>ស្រី &nbsp;&nbsp; ${pad2(rankingSummary.passFemale)} &nbsp; នាក់</span>
          </div>
          <div style="display:flex;gap:44px;">
            <span style="min-width:245px;">- សិស្សធ្លាក់មធ្យមភាគសរុប &nbsp; ${pad2(
              rankingSummary.failTotal
            )} &nbsp; នាក់</span>
            <span>ស្រី &nbsp;&nbsp; ${pad2(rankingSummary.failFemale)} &nbsp; នាក់</span>
          </div>
        </div>
      `
      : '';

    const directorHtml = docConfig.showDirectorBlock
      ? `
          <div style="position:relative;isolation:isolate;text-align:center;min-width:195px;padding-top:34px;padding-bottom:6px;overflow:visible;">
            <div style="position:relative;z-index:2;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${rankingSignHeaderFontPx}px;line-height:1.65;">${escapeHtml(
              resolvedDirectorLine1
            )}</div>
            <div style="position:relative;z-index:2;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${rankingSignHeaderFontPx}px;line-height:1.65;margin-top:5px;">${escapeHtml(
              resolvedDirectorTitle
            )}</div>
            ${buildPrincipalApprovalPdfGapHtml(
              rankingApproval,
              docConfig.directorNameGapPx,
              {
                stampSizePx: calcPrincipalStampSizePx({
                  orientation: 'portrait',
                  widthPx: 780,
                  marginLeftMm: docConfig.marginLeftMm,
                  marginRightMm: docConfig.marginRightMm,
                }),
                stampOffsetTopPx: Math.round(rankingSignHeaderFontPx * 3.8 + 8),
                stampScale: docConfig.stampScale,
                stampOffsetX: docConfig.stampOffsetX,
                stampOffsetY: docConfig.stampOffsetY,
                principalSigScale: docConfig.principalSigScale,
                principalSigOffsetX: docConfig.principalSigOffsetX,
                principalSigOffsetY: docConfig.principalSigOffsetY,
                padTopPx: 8,
              }
            )}
            ${
              resolvedDirectorName
                ? `<div style="position:relative;z-index:2;font-family:'Khmer OS Muol Light','Moul','Hanuman',serif;font-weight:400;color:#dc2626;font-size:${rankingSummaryFontPx}px;line-height:1.85;left:${docConfig.directorNameOffsetX}px;padding-bottom:8px;">${escapeHtml(
                    resolvedDirectorName
                  )}</div>`
                : ''
            }
          </div>
        `
      : '<div></div>';

    return `
      <div style="background:#ffffff;color:#0f172a;padding:6px 4px 32px 4px;font-family:'Hanuman','Khmer OS Siemreap',sans-serif;">
        <div style="text-align:center;margin-bottom:6px;">
          <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:14.5px;line-height:1.65;">ព្រះរាជាណាចក្រកម្ពុជា</div>
          <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:13.5px;line-height:1.65;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
          ${getMottoDividerHtml({ width: 138, height: 9.2, marginTop: 12 })}
        </div>

        <div style="text-align:left;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:11px;line-height:1.85;margin-bottom:8px;">
          <div>${escapeHtml(resolvedDocClusterLine)}</div>
          <div>${escapeHtml(resolvedDocSchoolLine)}</div>
          <div>${escapeHtml(resolvedDocClassLine)}</div>
        </div>

        <div style="text-align:center;margin:6px 0 14px 0;">
          <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:19px;line-height:1.5;">${escapeHtml(
            resolvedDocTitle
          )}</div>
          <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:12.5px;margin-top:4px;">ឆ្នាំសិក្សា ${escapeHtml(
            resolvedDocAcademicYear
          )}</div>
        </div>

        ${tablesSectionHtml}
        ${summaryHtml}

        <div class="pdf-keep-together" style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-top:20px;padding:0 12px 10px 12px;">
          ${directorHtml}
          <div style="text-align:center;min-width:240px;max-width:380px;overflow-wrap:break-word;padding-bottom:6px;">
            <div style="font-size:${docConfig.footerFontSize}px;line-height:1.65;">${escapeHtml(
              resolvedDocLunarDate
            )}</div>
            <div style="font-size:${docConfig.footerFontSize}px;line-height:1.65;margin-top:2px;">${escapeHtml(
              resolvedDocSolarDate
            )}</div>
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${rankingSignHeaderFontPx}px;line-height:1.65;margin-top:6px;">${escapeHtml(
              resolvedTeacherTitle
            )}</div>
            ${buildTeacherSignaturePdfGapHtml(
              isPrincipalReviewMode
                ? Boolean(rankingApproval?.teacherSigned)
                : docConfig.teacherSigned,
              isPrincipalReviewMode
                ? rankingApproval?.teacherSignatureDataUrl
                : teacherProfile?.signatureDataUrl,
              docConfig.teacherNameGapPx,
              undefined,
              {
                sigScale: docConfig.teacherSigScale,
                sigOffsetX: docConfig.teacherSigOffsetX,
                sigOffsetY: docConfig.teacherSigOffsetY,
              }
            )}
            ${
              resolvedSignTeacherName
                ? `<div style="font-weight:700;font-size:${rankingSummaryFontPx}px;line-height:1.85;position:relative;left:${docConfig.teacherNameOffsetX}px;padding-bottom:8px;">${escapeHtml(
                    resolvedSignTeacherName
                  )}</div>`
                : ''
            }
          </div>
        </div>
      </div>
    `;
  };

  const buildHonorExportHtml = (): string => {
    const titleText = resolvedHonorTitle;
    const tpl = honorDocConfig.templateStyle;
    const isLaurelTpl = tpl === 'laurel_gold_blue';
    const isGoldenTpl = tpl === 'golden_frame_top';
    const isKbachTpl = tpl === 'kbach_purple_rank';
    const hasLotusWatermark = isLaurelTpl || isGoldenTpl;
    const nameFontPx = honorDocConfig.nameFontSize;
    const moulPdfOffsetFactor = 0.56;
    const moulPdfOffsetPx = -(nameFontPx * moulPdfOffsetFactor);
    const photoW = honorDocConfig.photoWidth;
    const photoH = honorPhotoHeight;
    const photoGap = honorDocConfig.photoNameGapPx;
    const baseRowGap = honorDocConfig.rowGapPx;
    const rowGap = isGoldenTpl
      ? Math.max(24, Math.min(44, baseRowGap - 8))
      : isKbachTpl
      ? Math.max(26, Math.min(48, baseRowGap - 4))
      : isLaurelTpl
      ? Math.max(28, Math.min(54, baseRowGap))
      : baseRowGap;
    const footerFs = honorDocConfig.footerFontSize;
    const nameBoxW = honorDocConfig.nameBoxWidth;

    const renderHonorSlotHtml = (
      row: RankedStudentRow | undefined,
      orientation: 'center' | 'left' | 'right',
      slotIndex: number
    ) => {
      const slotWrapperStyle =
        orientation === 'center'
          ? `width:${isKbachTpl ? Math.max(300, nameBoxW + 22) : nameBoxW}px;max-width:100%;`
          : `flex:1;min-width:0;max-width:${isKbachTpl ? Math.max(300, nameBoxW + 22) : nameBoxW}px;`;

      if (!row) {
        const emptyH = isLaurelTpl ? 128 : isKbachTpl ? 142 : photoH + photoGap + 38;
        return `<div style="${slotWrapperStyle}height:${emptyH}px;"></div>`;
      }
      const photoUrl = studentPhotos[row.student.id];
      const rankKh = toKhmerDigits(row.rank);

      if (isLaurelTpl) {
        const wreathHtml = buildLaurelWreathHtml(slotIndex + 1, rankKh, -13);
        const gradeMedalSvg = buildHonorGradeMedalSvgString(row.grade, 'blue');
        return `
          <div style="display:flex;flex-direction:column;align-items:center;${slotWrapperStyle}">
            <div style="width:100%;display:flex;justify-content:center;padding-left:20px;margin-bottom:4px;">
              ${wreathHtml}
            </div>
            <div style="width:100%;height:42px;border-radius:9999px;border:2px solid #b86f18;background:linear-gradient(180deg,#fff7d6 0%,#fde68a 52%,#f5be4f 100%);box-shadow:0 3px 6px rgba(180,106,24,0.22);display:flex;align-items:center;position:relative;box-sizing:border-box;overflow:visible;">
              <div style="flex:1;min-width:0;height:100%;padding:0 16px 0 58px;display:flex;align-items:center;justify-content:center;text-align:center;overflow:visible;">
                <span data-pdf-aligned="1" data-pdf-offset-factor="${moulPdfOffsetFactor}" data-pdf-autofit="1" style="position:relative;top:${moulPdfOffsetPx.toFixed(
                  2
                )}px;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${nameFontPx}px;line-height:1.9;color:#9b5a04;white-space:nowrap;overflow:visible;">${escapeHtml(
          row.student.name
        )}</span>
              </div>
              <div style="position:absolute;top:-15px;left:-14px;width:70px;height:90px;z-index:2;pointer-events:none;">${gradeMedalSvg}</div>
            </div>
          </div>
        `;
      }

      if (isKbachTpl) {
        const bannerW = isKbachTpl ? Math.max(300, nameBoxW + 22) : nameBoxW;
        const kbachSvg = buildKbachBannerFrameSvgString(bannerW, 92);
        const kbachFontPx = nameFontPx + 1.5;
        const kbachOffsetPx = -(kbachFontPx * moulPdfOffsetFactor);
        return `
          <div style="display:flex;flex-direction:column;align-items:center;${slotWrapperStyle}">
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:46px;line-height:1.15;color:#0e2c6b;margin-bottom:4px;text-align:center;">${escapeHtml(
              rankKh
            )}</div>
            <div style="position:relative;width:100%;height:92px;display:flex;align-items:center;justify-content:center;">
              ${kbachSvg}
              <div style="position:relative;z-index:1;width:100%;padding:2px 40px 0 40px;display:flex;align-items:center;justify-content:center;text-align:center;overflow:visible;">
                <span data-pdf-aligned="1" data-pdf-offset-factor="${moulPdfOffsetFactor}" data-pdf-autofit="1" style="position:relative;top:${kbachOffsetPx.toFixed(
                  2
                )}px;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${kbachFontPx.toFixed(
          1
        )}px;line-height:1.85;color:#2c0f1d;white-space:nowrap;overflow:visible;">${escapeHtml(
          row.student.name
        )}</span>
              </div>
            </div>
          </div>
        `;
      }

      if (isGoldenTpl) {
        const isMedalLeft = orientation === 'center';
        const gradeMedalSvg = buildHonorGradeMedalSvgString(row.grade, 'red');
        const backdropSvg = buildGoldenFrameBackdropSvgString(photoW, photoH);
        const padStyle = isMedalLeft ? 'padding:0 16px 0 56px;' : 'padding:0 56px 0 16px;';
        const medalPosStyle = isMedalLeft ? 'left:-14px;' : 'right:-14px;';
        const totalFrameW = Math.round(photoW) + GOLDEN_FRAME_SIDE_PAD * 2;
        const totalFrameH = Math.round(photoH) + GOLDEN_FRAME_BOTTOM_PAD;
        return `
          <div style="display:flex;flex-direction:column;align-items:center;${slotWrapperStyle}">
            <div style="position:relative;width:${totalFrameW}px;height:${totalFrameH}px;margin-bottom:-1px;flex-shrink:0;">
              ${backdropSvg}
              <div style="position:absolute;left:${GOLDEN_FRAME_SIDE_PAD}px;top:0;z-index:1;width:${Math.round(
                photoW
              )}px;height:${Math.round(
                photoH
              )}px;border-radius:13px;border:2.5px solid #c67c19;box-shadow:inset 0 0 0 1px #f8d264;background:#ffffff;overflow:hidden;box-sizing:border-box;display:flex;align-items:center;justify-content:center;">
                ${
                  photoUrl
                    ? `<img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(
                        row.student.name
                      )}" style="width:100%;height:100%;object-fit:cover;display:block;" />`
                    : ''
                }
              </div>
            </div>
            <div style="position:relative;z-index:2;width:100%;height:42px;border-radius:9999px;border:3px solid #f09c56;background:#ffffff;box-shadow:0 2px 6px rgba(217,119,6,0.16);display:flex;align-items:center;box-sizing:border-box;overflow:visible;">
              <div style="flex:1;min-width:0;height:100%;${padStyle}display:flex;align-items:center;justify-content:center;text-align:center;overflow:visible;">
                <span data-pdf-aligned="1" data-pdf-offset-factor="${moulPdfOffsetFactor}" data-pdf-autofit="1" style="position:relative;top:${moulPdfOffsetPx.toFixed(
                  2
                )}px;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${nameFontPx}px;line-height:1.9;color:#8f4408;white-space:nowrap;overflow:visible;">${escapeHtml(
          row.student.name
        )}</span>
              </div>
              <div style="position:absolute;top:-15px;${medalPosStyle}width:70px;height:90px;z-index:3;pointer-events:none;">${gradeMedalSvg}</div>
            </div>
          </div>
        `;
      }

      // Default Template 1: classic_photo
      const medalSvg = buildHonorRosetteSvgString(rankKh);
      const isLeft = orientation === 'left';

      const gradePill = `<div style="width:40px;height:100%;border-radius:${
        isLeft ? '7px 0 0 7px' : '0 7px 7px 0'
      };background:#dc2626;display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden;"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 34" width="40" height="34" style="display:block;"><text x="20" y="24.5" text-anchor="middle" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="21" font-weight="800">${escapeHtml(
        row.grade
      )}</text></svg></div>`;

      const namePill = `<div style="flex:1;min-width:0;height:100%;padding:${
        isLeft ? '0 58px 0 10px' : '0 10px 0 58px'
      };display:flex;align-items:center;justify-content:center;text-align:center;overflow:visible;"><span data-pdf-aligned="1" data-pdf-offset-factor="${moulPdfOffsetFactor}" data-pdf-autofit="1" style="position:relative;top:${moulPdfOffsetPx.toFixed(
        2
      )}px;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${nameFontPx}px;line-height:1.9;color:#173673;white-space:nowrap;overflow:visible;">${escapeHtml(
        row.student.name
      )}</span></div>`;

      const medalOverlay = `<div style="position:absolute;top:-15px;${
        isLeft ? 'right:-12px;' : 'left:-12px;'
      }width:72px;height:92px;z-index:2;pointer-events:none;">${medalSvg}</div>`;

      const photoPad =
        orientation === 'left'
          ? 'padding-right:24px;'
          : orientation === 'right'
          ? 'padding-left:24px;'
          : '';

      const photoBox = `<div style="width:100%;display:flex;justify-content:center;${photoPad}">
        <div style="width:${photoW}px;height:${photoH}px;border-radius:10px;border:2px solid #1e3a8a;background:#ffffff;overflow:hidden;display:flex;align-items:center;justify-content:center;">
          ${
            photoUrl
              ? `<img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(
                  row.student.name
                )}" style="width:100%;height:100%;object-fit:cover;display:block;" />`
              : ''
          }
        </div>
      </div>`;

      const bannerInner = isLeft
        ? `${gradePill}${namePill}`
        : `${namePill}${gradePill}`;

      return `
        <div style="display:flex;flex-direction:column;align-items:center;${slotWrapperStyle}">
          ${photoBox}
          <div style="margin-top:${photoGap}px;width:100%;height:38px;border-radius:10px;border:2px solid #dc2626;background:#ffffff;display:flex;align-items:center;position:relative;box-sizing:border-box;overflow:visible;">
            ${bannerInner}
            ${medalOverlay}
          </div>
        </div>
      `;
    };

    const slot1 = activeHonorRows[0];
    const slot2 = activeHonorRows[1];
    const slot3 = activeHonorRows[2];
    const slot4 = activeHonorRows[3];
    const slot5 = activeHonorRows[4];

    const directorHtml = honorDocConfig.showDirectorBlock
      ? `<div style="position:relative;isolation:isolate;text-align:center;min-width:210px;padding-top:30px;padding-bottom:6px;overflow:visible;">
            <div style="position:relative;z-index:2;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${footerFs}px;line-height:1.65;">${escapeHtml(
              resolvedHonorDirectorLine1
            )}</div>
            <div style="position:relative;z-index:2;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${footerFs}px;line-height:1.65;margin-top:4px;">${escapeHtml(
              resolvedHonorDirectorTitle
            )}</div>
            ${buildPrincipalApprovalPdfGapHtml(
              honorApproval,
              honorDocConfig.directorNameGapPx,
              {
                stampSizePx: calcPrincipalStampSizePx({
                  orientation: 'portrait',
                  widthPx: 780,
                  marginLeftMm: honorDocConfig.marginLeftMm,
                  marginRightMm: honorDocConfig.marginRightMm,
                }),
                stampOffsetTopPx: Math.round(footerFs * 3.8 + 8),
                stampScale: honorDocConfig.stampScale,
                stampOffsetX: honorDocConfig.stampOffsetX,
                stampOffsetY: honorDocConfig.stampOffsetY,
                principalSigScale: honorDocConfig.principalSigScale,
                principalSigOffsetX: honorDocConfig.principalSigOffsetX,
                principalSigOffsetY: honorDocConfig.principalSigOffsetY,
                padTopPx: 8,
              }
            )}
            ${
              resolvedHonorDirectorName
                ? `<div style="position:relative;z-index:2;font-family:'Khmer OS Muol Light','Moul','Hanuman',serif;font-weight:400;color:#dc2626;font-size:${footerFs + 1}px;line-height:1.85;left:${honorDocConfig.directorNameOffsetX}px;padding-bottom:8px;">${escapeHtml(
                    resolvedHonorDirectorName
                  )}</div>`
                : ''
            }
          </div>`
      : '<div></div>';

    const watermarkHtml = hasLotusWatermark ? buildKhmerLotusWatermarkLayerHtml() : '';

    return `
      <div style="position:relative;overflow:hidden;background:#ffffff;color:#0f172a;padding:12px 14px 14px 14px;font-family:'Hanuman','Khmer OS Siemreap',sans-serif;">
        ${watermarkHtml}
        <div style="position:relative;z-index:1;">
          <div style="text-align:center;margin-bottom:4px;">
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:15px;line-height:1.65;">ព្រះរាជាណាចក្រកម្ពុជា</div>
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:14px;line-height:1.65;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
            ${getMottoDividerHtml({ width: 142, height: 9.5, marginTop: 12 })}
          </div>

          <div style="text-align:left;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:11.5px;line-height:1.85;margin-bottom:4px;">
            <div>${escapeHtml(resolvedHonorClusterLine)}</div>
            <div>${escapeHtml(resolvedHonorSchoolLine)}</div>
            <div>${escapeHtml(resolvedHonorClassLine)}</div>
          </div>

          <div style="text-align:center;margin:2px 0 18px 0;">
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:24.5px;color:#173673;line-height:1.5;">${escapeHtml(
              titleText
            )}</div>
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:15.5px;color:#173673;margin-top:4px;">ឆ្នាំសិក្សា ${escapeHtml(
              resolvedHonorAcademicYear
            )}</div>
          </div>

          ${
            activeHonorRows.length === 0
              ? `<div style="padding:48px 16px;text-align:center;font-size:13px;color:#64748b;">មិនទាន់មានទិន្នន័យសិស្សសម្រាប់បង្ហាញតារាងកិត្តិយសទេ</div>`
              : `<div style="display:flex;flex-direction:column;align-items:center;gap:${rowGap}px;padding-bottom:${
                  isLaurelTpl ? 46 : 34
                }px;">
                  <div style="display:flex;justify-content:center;width:100%;">
                    ${renderHonorSlotHtml(slot1, 'center', 0)}
                  </div>
                  ${
                    slot2 || slot3
                      ? `<div style="display:flex;justify-content:space-between;align-items:flex-start;width:100%;padding:0 12px;gap:20px;box-sizing:border-box;">
                          ${renderHonorSlotHtml(slot2, 'left', 1)}
                          ${renderHonorSlotHtml(slot3, 'right', 2)}
                        </div>`
                      : ''
                  }
                  ${
                    slot4 || slot5
                      ? `<div style="display:flex;justify-content:space-between;align-items:flex-start;width:100%;padding:0 12px;gap:20px;box-sizing:border-box;">
                          ${renderHonorSlotHtml(slot4, 'left', 3)}
                          ${renderHonorSlotHtml(slot5, 'right', 4)}
                        </div>`
                      : ''
                  }
                </div>`
          }

          <div class="pdf-keep-together" style="display:flex;justify-content:space-between;align-items:flex-start;margin-top:16px;padding:0 28px 20px 28px;">
            ${directorHtml}
            <div style="text-align:center;min-width:270px;padding-bottom:6px;">
              <div style="font-size:${footerFs}px;line-height:1.65;">${escapeHtml(resolvedHonorLunarDate)}</div>
              <div style="font-size:${footerFs}px;line-height:1.65;margin-top:3px;">${escapeHtml(
                resolvedHonorSolarDate
              )}</div>
              <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${footerFs}px;line-height:1.65;margin-top:4px;">${escapeHtml(
                resolvedHonorTeacherTitle
              )}</div>
              ${buildTeacherSignaturePdfGapHtml(
                isPrincipalReviewMode
                  ? Boolean(honorApproval?.teacherSigned)
                  : honorDocConfig.teacherSigned,
                isPrincipalReviewMode
                  ? honorApproval?.teacherSignatureDataUrl
                  : teacherProfile?.signatureDataUrl,
                honorDocConfig.teacherNameGapPx,
                undefined,
                {
                  sigScale: honorDocConfig.teacherSigScale,
                  sigOffsetX: honorDocConfig.teacherSigOffsetX,
                  sigOffsetY: honorDocConfig.teacherSigOffsetY,
                }
              )}
              ${
                resolvedHonorTeacherName
                  ? `<div style="font-weight:700;font-size:${footerFs + 1}px;line-height:1.85;position:relative;left:${honorDocConfig.teacherNameOffsetX}px;padding-bottom:8px;">${escapeHtml(
                      resolvedHonorTeacherName
                    )}</div>`
                  : ''
              }
            </div>
          </div>
        </div>
      </div>
    `;
  };

  const getPeriodSlug = () =>
    periodType === 'monthly'
      ? `month-${selectedMonth}`
      : periodType === 'semester1'
      ? 'semester-1'
      : periodType === 'semester2'
      ? 'semester-2'
      : 'annual';

  const openCustomPdfPreview = async (opts: {
    html: string;
    title: string;
    filename: string;
    widthPx?: number;
    orientation?: 'portrait' | 'landscape';
    marginsMm?: PdfMarginsMm;
  }) => {
    if (pdfPreviewModal.loading) return;
    setPdfPreviewModal((prev) => {
      if (prev.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return {
        open: true,
        loading: true,
        title: opts.title,
        filename: opts.filename,
        blob: null,
        blobUrl: null,
        pageDataUrls: [],
        marginsMm: opts.marginsMm ?? null,
        downloaded: false,
        showDirectLinkNotice: false,
        error: null,
      };
    });
    try {
      const result = await renderCustomHtmlPdfPreview({
        html: opts.html,
        widthPx: opts.widthPx ?? 780,
        orientation: opts.orientation ?? 'portrait',
        marginsMm: opts.marginsMm,
      });
      const blobUrl = URL.createObjectURL(result.blob);
      setPdfPreviewModal((prev) => {
        if (prev.blobUrl) URL.revokeObjectURL(prev.blobUrl);
        return {
          ...prev,
          loading: false,
          blob: result.blob,
          blobUrl,
          pageDataUrls: result.pageDataUrls,
        };
      });
    } catch (err) {
      setPdfPreviewModal((prev) => ({
        ...prev,
        loading: false,
        error:
          err instanceof Error
            ? err.message
            : 'មានបញ្ហាក្នុងការបង្កើតឯកសារ PDF។ សូមព្យាយាមម្តងទៀត។',
      }));
    }
  };

  const handleOpenPdfPreview = async () => {
    const isHonor = viewMode === 'honor';
    const periodSlug = getPeriodSlug();
    await openCustomPdfPreview({
      html: isHonor ? buildHonorExportHtml() : buildRankingExportHtml(),
      title: isHonor ? resolvedHonorTitle : resolvedDocTitle,
      filename: isHonor
        ? `honor-roll-${periodSlug}.pdf`
        : `ranking-table-${periodSlug}.pdf`,
      widthPx: 780,
      orientation: 'portrait',
      marginsMm: isHonor
        ? {
            top: honorDocConfig.marginTopMm,
            right: honorDocConfig.marginRightMm,
            bottom: honorDocConfig.marginBottomMm,
            left: honorDocConfig.marginLeftMm,
          }
        : {
            top: docConfig.marginTopMm,
            right: docConfig.marginRightMm,
            bottom: docConfig.marginBottomMm,
            left: docConfig.marginLeftMm,
          },
    });
  };

  const handleDownloadFromPreviewModal = async () => {
    if (!pdfPreviewModal.blob || pdfPreviewModal.loading) return;
    const { blob, filename, title } = pdfPreviewModal;

    if (isIosDevice()) {
      const pdfFile = new File([blob], filename, { type: 'application/pdf' });
      const outcome = await shareFileViaNativeSheet(pdfFile, title || filename);
      if (outcome === 'shared') {
        setPdfPreviewModal((prev) => ({
          ...prev,
          downloaded: true,
          showDirectLinkNotice: false,
        }));
        return;
      }
      if (outcome === 'cancelled') {
        return;
      }
      setPdfPreviewModal((prev) => ({
        ...prev,
        showDirectLinkNotice: true,
      }));
      triggerExcelDownload(blob, filename);
      return;
    }

    triggerExcelDownload(blob, filename);
    setPdfPreviewModal((prev) => ({ ...prev, downloaded: true }));
  };

  const handlePrintRankingPdf = () => {
    if (pdfPreviewModal.pageDataUrls.length === 0 || typeof document === 'undefined') {
      return;
    }
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.left = '0';
    iframe.style.top = '0';
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.border = '0';
    iframe.style.opacity = '0.001';
    iframe.style.pointerEvents = 'none';
    iframe.style.zIndex = '-9999';
    document.body.appendChild(iframe);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      cleanup();
      return;
    }

    const pagesHtml = pdfPreviewModal.pageDataUrls
      .map(
        (src, i) =>
          `<div class="print-page${
            i < pdfPreviewModal.pageDataUrls.length - 1 ? ' page-break' : ''
          }"><img src="${src}" alt="Page ${i + 1}" /></div>`
      )
      .join('');

    const printMarginsCss =
      viewMode === 'ranking'
        ? `${docConfig.marginTopMm}mm ${docConfig.marginRightMm}mm ${docConfig.marginBottomMm}mm ${docConfig.marginLeftMm}mm`
        : '7mm';

    doc.open();
    doc.write(`<!doctype html>
<html lang="km">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(pdfPreviewModal.title)}</title>
    <style>
      @page { size: A4 portrait; margin: ${printMarginsCss}; }
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; background: #ffffff; }
      .print-page { width: 100%; display: flex; justify-content: center; }
      .print-page img { width: 100%; height: auto; display: block; }
      .page-break { page-break-after: always; break-after: page; }
    </style>
  </head>
  <body>${pagesHtml}</body>
</html>`);
    doc.close();

    const triggerPrint = async () => {
      const imgs = Array.from(doc.querySelectorAll('img'));
      await Promise.all(
        imgs.map(
          (img) =>
            new Promise<void>((resolve) => {
              if (img.complete) {
                resolve();
                return;
              }
              img.onload = () => resolve();
              img.onerror = () => resolve();
            })
        )
      );
      try {
        win.addEventListener('afterprint', cleanup, { once: true });
        win.focus();
        win.print();
      } catch {
        cleanup();
      } finally {
        setTimeout(cleanup, 60000);
      }
    };

    setTimeout(() => {
      void triggerPrint();
    }, 150);
  };

  const renderHonorSlot = (
    row: RankedStudentRow | undefined,
    orientation: 'center' | 'left' | 'right',
    slotIndex: number
  ) => {
    const tpl = honorDocConfig.templateStyle;
    const slotWidthClass =
      orientation === 'center' ? 'w-full mx-auto' : 'flex-1 min-w-0';
    const slotWidthStyle: React.CSSProperties = {
      maxWidth: `${honorDocConfig.nameBoxWidth}px`,
    };

    if (!row) {
      return (
        <div
          style={slotWidthStyle}
          className={`hidden sm:block ${slotWidthClass}`}
          aria-hidden="true"
        />
      );
    }
    const photoUrl = studentPhotos[row.student.id];
    const rankKh = toKhmerDigits(row.rank);

    if (tpl === 'laurel_gold_blue') {
      return (
        <div style={slotWidthStyle} className={`flex flex-col items-center ${slotWidthClass}`}>
          <div className="w-full flex justify-center pl-5 mb-1">
            <HonorLaurelRankBadge rank={slotIndex + 1} rankKh={rankKh} />
          </div>
          <div
            style={{
              background: 'linear-gradient(180deg, #fff7d6 0%, #fde68a 52%, #f5be4f 100%)',
              boxShadow: '0 3px 6px rgba(180,106,24,0.22)',
            }}
            className="relative z-10 w-full h-[42px] rounded-full border-2 border-[#b86f18] flex items-center overflow-visible"
          >
            <HonorAutoFitName
              name={row.student.name}
              fontSize={honorDocConfig.nameFontSize}
              isLeft={false}
              color="#9b5a04"
              padLeftClass="pl-[58px]"
              padRightClass="pr-4"
            />
            <div className="absolute -top-[15px] -left-[14px] w-[70px] h-[90px] z-20 pointer-events-none">
              <HonorGradeMedalSvg
                gradeText={row.grade}
                ribbonVariant="blue"
                className="w-[70px] h-[90px]"
              />
            </div>
          </div>
        </div>
      );
    }

    if (tpl === 'kbach_purple_rank') {
      const kbachMaxW = Math.max(300, honorDocConfig.nameBoxWidth + 22);
      return (
        <div
          style={{ maxWidth: `${kbachMaxW}px` }}
          className={`flex flex-col items-center ${slotWidthClass}`}
        >
          <div className="font-['Moul','Hanuman',serif] font-normal text-[46px] leading-[1.15] text-[#0e2c6b] mb-1 text-center select-none">
            {rankKh}
          </div>
          <div className="relative w-full h-[92px] flex items-center justify-center">
            <HonorKbachBannerBg />
            <div className="relative z-10 w-full h-full pt-1 flex items-center justify-center">
              <HonorAutoFitName
                name={row.student.name}
                fontSize={honorDocConfig.nameFontSize + 1.5}
                isLeft={false}
                color="#2c0f1d"
                padLeftClass="pl-10"
                padRightClass="pr-10"
              />
            </div>
          </div>
        </div>
      );
    }

    if (tpl === 'golden_frame_top') {
      const isMedalLeft = orientation === 'center';
      const roundedPhotoW = Math.round(honorDocConfig.photoWidth);
      const roundedPhotoH = Math.round(honorPhotoHeight);
      return (
        <div style={slotWidthStyle} className={`flex flex-col items-center ${slotWidthClass}`}>
          <div
            style={{
              width: `${roundedPhotoW + GOLDEN_FRAME_SIDE_PAD * 2}px`,
              height: `${roundedPhotoH + GOLDEN_FRAME_BOTTOM_PAD}px`,
            }}
            className="relative shrink-0 -mb-[1px]"
          >
            <GoldenFrameBackdropSvg frameW={roundedPhotoW} frameH={roundedPhotoH} />
            <div
              style={{
                position: 'absolute',
                left: `${GOLDEN_FRAME_SIDE_PAD}px`,
                top: 0,
                width: `${roundedPhotoW}px`,
                height: `${roundedPhotoH}px`,
                boxShadow: 'inset 0 0 0 1px #f8d264',
              }}
              className="z-10 rounded-[13px] border-[2.5px] border-[#c67c19] bg-white overflow-hidden box-border flex items-center justify-center"
            >
              {photoUrl ? (
                <img
                  src={photoUrl}
                  alt={row.student.name}
                  className="w-full h-full object-cover"
                />
              ) : null}
            </div>
          </div>
          <div
            style={{ boxShadow: '0 2px 6px rgba(217,119,6,0.16)' }}
            className="relative z-20 w-full h-[42px] rounded-full border-[3px] border-[#f09c56] bg-white flex items-center overflow-visible"
          >
            <HonorAutoFitName
              name={row.student.name}
              fontSize={honorDocConfig.nameFontSize}
              isLeft={!isMedalLeft}
              color="#8f4408"
              padLeftClass={isMedalLeft ? 'pl-[56px]' : 'pl-4'}
              padRightClass={isMedalLeft ? 'pr-4' : 'pr-[56px]'}
            />
            <div
              className={`absolute -top-[15px] w-[70px] h-[90px] z-30 pointer-events-none ${
                isMedalLeft ? '-left-[14px]' : '-right-[14px]'
              }`}
            >
              <HonorGradeMedalSvg
                gradeText={row.grade}
                ribbonVariant="red"
                className="w-[70px] h-[90px]"
              />
            </div>
          </div>
        </div>
      );
    }

    // Default Template 1: classic_photo
    const isLeft = orientation === 'left';

    const gradeEl = (
      <span
        className={`w-10 h-full bg-[#dc2626] text-white font-['Teachers',Arial,sans-serif] font-extrabold text-[20px] leading-none flex items-center justify-center shrink-0 ${
          isLeft ? 'rounded-l-[7px]' : 'rounded-r-[7px]'
        }`}
      >
        {row.grade}
      </span>
    );

    const medalEl = (
      <div
        className={`absolute -top-[15px] w-[72px] h-[92px] z-10 pointer-events-none ${
          isLeft ? '-right-3' : '-left-3'
        }`}
      >
        <HonorRosetteSvg rankText={rankKh} className="w-[72px] h-[92px]" />
      </div>
    );

    const nameEl = (
      <HonorAutoFitName
        name={row.student.name}
        fontSize={honorDocConfig.nameFontSize}
        isLeft={isLeft}
      />
    );

    return (
      <div style={slotWidthStyle} className={`flex flex-col items-center ${slotWidthClass}`}>
        <div
          className={`w-full flex justify-center ${
            orientation === 'left'
              ? 'pr-6'
              : orientation === 'right'
              ? 'pl-6'
              : ''
          }`}
        >
          <div
            style={{
              width: `${honorDocConfig.photoWidth}px`,
              height: `${honorPhotoHeight}px`,
            }}
            className="rounded-[10px] border-2 border-[#1e3a8a] bg-white overflow-hidden flex items-center justify-center shadow-xs"
          >
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={row.student.name}
                className="w-full h-full object-cover"
              />
            ) : null}
          </div>
        </div>
        <div
          style={{ marginTop: `${honorDocConfig.photoNameGapPx}px` }}
          className="relative z-10 w-full h-[38px] rounded-[10px] border-2 border-[#dc2626] bg-white flex items-center shadow-sm overflow-visible"
        >
          {isLeft ? (
            <>
              {gradeEl}
              {nameEl}
            </>
          ) : (
            <>
              {nameEl}
              {gradeEl}
            </>
          )}
          {medalEl}
        </div>
      </div>
    );
  };

  // ==================== VIEW 1: MORE TAB OVERVIEW ("ផ្សេងៗ") ====================
  if (viewMode === 'overview') {
    return (
      <div className="w-full min-w-0 space-y-5">
        {/* Mobile & Tablet Heading */}
        <div className="lg:hidden px-0.5 space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl border bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border-purple-200/80 dark:border-purple-800/60 flex items-center justify-center shrink-0">
              <LayoutGrid className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight">
                ផ្សេងៗ
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate mt-0.5">
                របាយការណ៍ និងឧបករណ៍បន្ថែម · {classDisplayLabel}
              </p>
            </div>
          </div>
        </div>

        {/* Desktop Subtitle */}
        <div className="hidden lg:block px-0.5">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            របាយការណ៍ និងឧបករណ៍បន្ថែម · {classDisplayLabel}
          </p>
        </div>

        {/* Featured Gradient Card: របាយការណ៍ពិន្ទុសិស្ស */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => onChangeViewMode('reports-menu')}
            className="group relative w-full overflow-hidden rounded-2xl bg-gradient-to-br from-[#6d28d9] via-[#7c3aed] to-[#a855f7] p-5 sm:p-6 text-left text-white shadow-lg shadow-purple-700/20 dark:shadow-purple-950/50 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl active:scale-[0.99] cursor-pointer"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -top-10 w-40 h-40 rounded-full bg-white/10"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-14 -bottom-14 w-32 h-32 rounded-full bg-white/10"
            />

            <div className="relative flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/20 border border-white/25 backdrop-blur-xs flex items-center justify-center shrink-0">
                  <BarChart3 className="w-6 h-6 sm:w-7 sm:h-7 text-white" />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-white leading-snug">
                    របាយការណ៍ពិន្ទុសិស្ស
                  </h2>

                  <p className="text-xs sm:text-sm font-medium text-white/90 leading-snug">
                    របាយការណ៍ទាក់ទងនឹងពិន្ទុសិស្សមានចំនួន៤
                  </p>
                </div>
              </div>

              <span className="w-10 h-10 rounded-full bg-white text-[#6d28d9] flex items-center justify-center shrink-0 shadow-sm transition-transform duration-200 group-hover:translate-x-0.5">
                <ChevronRight className="w-5 h-5" />
              </span>
            </div>
          </button>

          {/* Featured Gradient Card: របាយការណ៍វត្តមានសិស្ស */}
          <button
            type="button"
            onClick={() => onChangeViewMode('attendance-reports-menu')}
            className="group relative w-full overflow-hidden rounded-2xl bg-gradient-to-br from-[#0f766e] via-[#0d9488] to-[#06b6d4] p-5 sm:p-6 text-left text-white shadow-lg shadow-teal-700/20 dark:shadow-teal-950/50 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl active:scale-[0.99] cursor-pointer"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -top-10 w-40 h-40 rounded-full bg-white/10"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-14 -bottom-14 w-32 h-32 rounded-full bg-white/10"
            />

            <div className="relative flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/20 border border-white/25 backdrop-blur-xs flex items-center justify-center shrink-0">
                  <ClipboardList className="w-6 h-6 sm:w-7 sm:h-7 text-white" />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-white leading-snug">
                    របាយការណ៍វត្តមានសិស្ស
                  </h2>

                  <p className="text-xs sm:text-sm font-medium text-white/90 leading-snug">
                    របាយការណ៍ទាក់ទងនឹងវត្តមានសិស្សមានចំនួន៣
                  </p>
                </div>
              </div>

              <span className="w-10 h-10 rounded-full bg-white text-[#0f766e] flex items-center justify-center shrink-0 shadow-sm transition-transform duration-200 group-hover:translate-x-0.5">
                <ChevronRight className="w-5 h-5" />
              </span>
            </div>
          </button>
        </div>
      </div>
    );
  }

  // ==================== VIEW 2: REPORTS MENU ("របាយការណ៍ពិន្ទុសិស្ស") ====================
  if (viewMode === 'reports-menu') {
    return (
      <div className="w-full min-w-0 space-y-5">
        {/* Sub-Header with Back Button */}
        <div className="flex items-center gap-3 px-0.5">
          <button
            type="button"
            onClick={() => onChangeViewMode('overview')}
            aria-label="ត្រឡប់ទៅផ្សេងៗ"
            className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-xs flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
              របាយការណ៍ពិន្ទុសិស្ស
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {classDisplayLabel} · {settings.academicYear}
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 px-0.5">
            ជ្រើសរើសប្រភេទតារាង
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Button 1: តារាងចំណាត់ថ្នាក់ */}
            <button
              type="button"
              onClick={() => onChangeViewMode('ranking')}
              className="group w-full rounded-2xl border-2 border-sky-400/90 dark:border-sky-500/75 bg-white dark:bg-slate-900 hover:bg-sky-50/40 dark:hover:bg-sky-950/25 p-4 sm:p-5 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.99] flex items-center justify-between gap-3.5 cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-sky-100/90 dark:bg-sky-950/70 border border-sky-200/80 dark:border-sky-800/70 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <ListOrdered className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 leading-snug truncate">
                    តារាងចំណាត់ថ្នាក់
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    ប្រចាំខែ ប្រចាំឆមាស និងប្រចាំឆ្នាំ
                  </div>
                </div>
              </div>

              <span className="w-9 h-9 rounded-full border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5">
                <ChevronRight className="w-4 h-4" />
              </span>
            </button>

            {/* Button 2: តារាងកិត្តិយស */}
            <button
              type="button"
              onClick={() => onChangeViewMode('honor')}
              className="group w-full rounded-2xl border-2 border-amber-400/90 dark:border-amber-500/75 bg-white dark:bg-slate-900 hover:bg-amber-50/40 dark:hover:bg-amber-950/25 p-4 sm:p-5 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.99] flex items-center justify-between gap-3.5 cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-amber-100/90 dark:bg-amber-950/70 border border-amber-200/80 dark:border-amber-800/70 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Trophy className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 leading-snug truncate">
                    តារាងកិត្តិយស
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    ប្រចាំខែ ប្រចាំឆមាស និងប្រចាំឆ្នាំ
                  </div>
                </div>
              </div>

              <span className="w-9 h-9 rounded-full border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5">
                <ChevronRight className="w-4 h-4" />
              </span>
            </button>

            {/* Button 3: តារាងស្រង់ពិន្ទុ */}
            <button
              type="button"
              onClick={() => onChangeViewMode('score-sheet')}
              className="group w-full rounded-2xl border-2 border-emerald-400/90 dark:border-emerald-500/75 bg-white dark:bg-slate-900 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/25 p-4 sm:p-5 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.99] flex items-center justify-between gap-3.5 cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-emerald-100/90 dark:bg-emerald-950/70 border border-emerald-200/80 dark:border-emerald-800/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Table2 className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 leading-snug truncate">
                    តារាងស្រង់ពិន្ទុ
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    ប្រចាំខែ ឆមាសទី១ ឆមាសទី២ និងប្រចាំឆ្នាំ
                  </div>
                </div>
              </div>

              <span className="w-9 h-9 rounded-full border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5">
                <ChevronRight className="w-4 h-4" />
              </span>
            </button>

            {/* Button 4: សៀវភៅតាមដានការសិក្សា */}
            <button
              type="button"
              onClick={() => onChangeViewMode('study-tracking-book')}
              className="group w-full rounded-2xl border-2 border-indigo-400/90 dark:border-indigo-500/75 bg-white dark:bg-slate-900 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/25 p-4 sm:p-5 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.99] flex items-center justify-between gap-3.5 cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-indigo-100/90 dark:bg-indigo-950/70 border border-indigo-200/80 dark:border-indigo-800/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <BookOpen className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 leading-snug truncate">
                    សៀវភៅតាមដានការសិក្សា
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    ប្រចាំខែ ឆមាសទី១ និងឆមាសទី២
                  </div>
                </div>
              </div>

              <span className="w-9 h-9 rounded-full border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5">
                <ChevronRight className="w-4 h-4" />
              </span>
            </button>
          </div>
        </div>

        {/* Auto-calc Info Banner */}
        <div className="rounded-2xl bg-blue-50/90 dark:bg-blue-950/35 border border-blue-200/75 dark:border-blue-800/60 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm text-blue-800 dark:text-blue-200">
          <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>ទិន្នន័យគណនាដោយស្វ័យប្រវត្តិពីពិន្ទុដែលបានស្រង់រួច</span>
        </div>
      </div>
    );
  }

  // ==================== VIEW 5: OFFICIAL LANDSCAPE SCORE SHEET ("តារាងស្រង់ពិន្ទុ") ====================
  if (viewMode === 'score-sheet') {
    return (
      <ScoreSheetReportView
        onBack={() => onChangeViewMode('reports-menu')}
        settings={settings}
        students={students}
        monthlyScoresByMonth={monthlyScoresByMonth}
        semester1Scores={semester1Scores}
        semester2Scores={semester2Scores}
        annualScores={annualScores}
        domainGradesByTerm={domainGradesByTerm}
        remarks={remarks}
        teacherDisplayName={teacherDisplayName}
        userId={userId}
      />
    );
  }

  // ==================== VIEW 5B: STUDY TRACKING BOOKLET ("សៀវភៅតាមដានការសិក្សា") ====================
  if (viewMode === 'study-tracking-book') {
    return (
      <StudyTrackingBookView
        onBack={() => onChangeViewMode('reports-menu')}
        settings={settings}
        students={students}
        monthlyScoresByMonth={monthlyScoresByMonth}
        semester1Scores={semester1Scores}
        semester2Scores={semester2Scores}
        attendanceByMonth={attendanceByMonth}
        remarks={remarks}
        teacherDisplayName={teacherDisplayName}
        userId={userId}
      />
    );
  }

  // ==================== VIEW 6: ATTENDANCE REPORTS MENU ("របាយការណ៍វត្តមានសិស្ស") ====================
  if (viewMode === 'attendance-reports-menu') {
    return (
      <div className="w-full min-w-0 space-y-5">
        {/* Sub-Header with Back Button */}
        <div className="flex items-center gap-3 px-0.5">
          <button
            type="button"
            onClick={() => onChangeViewMode('overview')}
            aria-label="ត្រឡប់ទៅផ្សេងៗ"
            className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-xs flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
              របាយការណ៍វត្តមានសិស្ស
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {classDisplayLabel} · {settings.academicYear}
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 px-0.5">
            ជ្រើសរើសប្រភេទតារាងវត្តមាន
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {/* Button 1: តារាងសរុបវត្តមានប្រចាំខែ (attendance-monthly-extract) */}
            <button
              type="button"
              onClick={() => onChangeViewMode('attendance-monthly-extract')}
              className="group w-full rounded-2xl border-2 border-amber-400/90 dark:border-amber-500/75 bg-white dark:bg-slate-900 hover:bg-amber-50/40 dark:hover:bg-amber-950/25 p-4 sm:p-5 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.99] flex items-center justify-between gap-3.5 cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-amber-100/90 dark:bg-amber-950/70 border border-amber-200/80 dark:border-amber-800/70 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <CalendarDays className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 leading-snug truncate">
                    តារាងសរុបវត្តមានប្រចាំខែ
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    សង្ខេបវត្តមានតាមខែនីមួយៗ
                  </div>
                </div>
              </div>

              <span className="w-9 h-9 rounded-full border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5">
                <ChevronRight className="w-4 h-4" />
              </span>
            </button>

            {/* Button 2: តារាងស្រង់វត្តមានប្រចាំខែ (attendance-monthly-summary) */}
            <button
              type="button"
              onClick={() => onChangeViewMode('attendance-monthly-summary')}
              className="group w-full rounded-2xl border-2 border-sky-400/90 dark:border-sky-500/75 bg-white dark:bg-slate-900 hover:bg-sky-50/40 dark:hover:bg-sky-950/25 p-4 sm:p-5 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.99] flex items-center justify-between gap-3.5 cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-sky-100/90 dark:bg-sky-950/70 border border-sky-200/80 dark:border-sky-800/70 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <ClipboardList className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 leading-snug truncate">
                    តារាងស្រង់វត្តមានប្រចាំខែ
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    បញ្ជីហៅឈ្មោះសិស្ស និងសរុបប្រចាំខែ
                  </div>
                </div>
              </div>

              <span className="w-9 h-9 rounded-full border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5">
                <ChevronRight className="w-4 h-4" />
              </span>
            </button>

            {/* Button 3: តារាងស្រង់វត្តមានប្រចាំឆ្នាំ */}
            <button
              type="button"
              onClick={() => onChangeViewMode('attendance-annual')}
              className="group w-full rounded-2xl border-2 border-emerald-400/90 dark:border-emerald-500/75 bg-white dark:bg-slate-900 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/25 p-4 sm:p-5 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.99] flex items-center justify-between gap-3.5 cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-emerald-100/90 dark:bg-emerald-950/70 border border-emerald-200/80 dark:border-emerald-800/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 leading-snug truncate">
                    តារាងស្រង់វត្តមានប្រចាំឆ្នាំ
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    ចំនួនអវត្តមានសិស្សតាមខែនីមួយៗ
                  </div>
                </div>
              </div>

              <span className="w-9 h-9 rounded-full border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5">
                <ChevronRight className="w-4 h-4" />
              </span>
            </button>
          </div>
        </div>

        {/* Auto-calc Info Banner */}
        <div className="rounded-2xl bg-teal-50/90 dark:bg-teal-950/35 border border-teal-200/75 dark:border-teal-800/60 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm text-teal-800 dark:text-teal-200">
          <FileText className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <span>ទិន្នន័យគណនាដោយស្វ័យប្រវត្តិពីបញ្ជីវត្តមានដែលបានស្រង់រួច</span>
        </div>
      </div>
    );
  }

  // ==================== VIEW 7: OFFICIAL ATTENDANCE REPORT VIEWS ====================
  if (
    viewMode === 'attendance-monthly-summary' ||
    viewMode === 'attendance-monthly-extract' ||
    viewMode === 'attendance-annual'
  ) {
    const reportType =
      viewMode === 'attendance-monthly-summary'
        ? 'monthly-summary'
        : viewMode === 'attendance-monthly-extract'
        ? 'monthly-extract'
        : 'annual';
    return (
      <AttendanceReportView
        reportType={reportType}
        onBack={() => onChangeViewMode('attendance-reports-menu')}
        settings={settings}
        students={students}
        attendanceByMonth={attendanceByMonth}
        remarks={remarks}
        teacherDisplayName={teacherDisplayName}
        userId={userId}
      />
    );
  }

  // ==================== VIEW 3 & 4: RANKING TABLE / HONOR ROLL REPORT ====================
  const isHonorView = viewMode === 'honor';

  const docEditorContent = (
    <div className="space-y-3">
      {docEditorTab === 'table' && (
        <div className="space-y-2.5">
          {/* Row Height (Expand / Shrink Row) */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
              <span>កម្ពស់ជួរតារាង (Row)</span>
              <span className="font-mono-num text-blue-600 dark:text-blue-400">
                {docConfig.rowPaddingY} px
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  updateDocConfig('rowPaddingY', Math.max(2, docConfig.rowPaddingY - 1))
                }
                className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
              >
                -
              </button>
              <input
                type="range"
                min={2}
                max={14}
                step={1}
                value={docConfig.rowPaddingY}
                onChange={(e) => updateDocConfig('rowPaddingY', Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer"
              />
              <button
                type="button"
                onClick={() =>
                  updateDocConfig('rowPaddingY', Math.min(14, docConfig.rowPaddingY + 1))
                }
                className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
              >
                +
              </button>
            </div>
          </div>

          {/* Table Font Size */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
              <span>ទំហំអក្សរក្នុងតារាង</span>
              <span className="font-mono-num text-blue-600 dark:text-blue-400">
                {docConfig.tableFontSize} px
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  updateDocConfig(
                    'tableFontSize',
                    Math.max(10, Number((docConfig.tableFontSize - 0.5).toFixed(1)))
                  )
                }
                className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
              >
                -
              </button>
              <input
                type="range"
                min={10}
                max={15}
                step={0.5}
                value={docConfig.tableFontSize}
                onChange={(e) => updateDocConfig('tableFontSize', Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer"
              />
              <button
                type="button"
                onClick={() =>
                  updateDocConfig(
                    'tableFontSize',
                    Math.min(15, Number((docConfig.tableFontSize + 0.5).toFixed(1)))
                  )
                }
                className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
              >
                +
              </button>
            </div>
          </div>

          {/* Split Table Gap */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
              <span>គម្លាតតារាងឆ្វេង-ស្តាំ</span>
              <span className="font-mono-num text-blue-600 dark:text-blue-400">
                {docConfig.tableGapPx} px
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  updateDocConfig('tableGapPx', Math.max(0, docConfig.tableGapPx - 2))
                }
                className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
              >
                -
              </button>
              <input
                type="range"
                min={0}
                max={24}
                step={1}
                value={docConfig.tableGapPx}
                onChange={(e) => updateDocConfig('tableGapPx', Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer"
              />
              <button
                type="button"
                onClick={() =>
                  updateDocConfig('tableGapPx', Math.min(24, docConfig.tableGapPx + 2))
                }
                className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
              >
                +
              </button>
            </div>
          </div>

          {/* Summary & Signature Font Size */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
              <span>ទំហំអក្សរខាងក្រោម &amp; ថ្ងៃខែ</span>
              <span className="font-mono-num text-blue-600 dark:text-blue-400">
                {docConfig.footerFontSize} px
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  updateDocConfig(
                    'footerFontSize',
                    Math.max(12, Number((docConfig.footerFontSize - 0.5).toFixed(1)))
                  )
                }
                className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
              >
                -
              </button>
              <input
                type="range"
                min={12}
                max={17}
                step={0.5}
                value={docConfig.footerFontSize}
                onChange={(e) => updateDocConfig('footerFontSize', Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer"
              />
              <button
                type="button"
                onClick={() =>
                  updateDocConfig(
                    'footerFontSize',
                    Math.min(17, Number((docConfig.footerFontSize + 0.5).toFixed(1)))
                  )
                }
                className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
              >
                +
              </button>
            </div>
          </div>

          {/* Table Header Shading */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-2">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
              ផ្ទៃក្បាលតារាង
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => updateDocConfig('headerBgMode', 'tinted')}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                  docConfig.headerBgMode === 'tinted'
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                ពណ៌ប្រផេះស្រាល
              </button>
              <button
                type="button"
                onClick={() => updateDocConfig('headerBgMode', 'white')}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                  docConfig.headerBgMode === 'white'
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                ពណ៌ស
              </button>
            </div>
          </div>
        </div>
      )}

      {docEditorTab === 'margins' && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-slate-600 dark:text-slate-300">
              គំរូរហ័ស (Presets)
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: 'តូច 5mm', top: 6, bottom: 6, left: 5, right: 5 },
                { label: 'ស្តង់ដារ 10mm', top: 11, bottom: 11, left: 10, right: 10 },
                { label: 'ទូលាយ 15mm', top: 16, bottom: 16, left: 15, right: 15 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    setDocConfig((prev) => ({
                      ...prev,
                      marginTopMm: preset.top,
                      marginBottomMm: preset.bottom,
                      marginLeftMm: preset.left,
                      marginRightMm: preset.right,
                    }))
                  }
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer text-center"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                { key: 'marginTopMm', label: 'គែមលើ (Top)' },
                { key: 'marginBottomMm', label: 'គែមក្រោម (Bottom)' },
                { key: 'marginLeftMm', label: 'គែមឆ្វេង (Left)' },
                { key: 'marginRightMm', label: 'គែមស្តាំ (Right)' },
              ] as const
            ).map((item) => (
              <div
                key={item.key}
                className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-1.5"
              >
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  {item.label}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateDocConfig(item.key, Math.max(3, docConfig[item.key] - 1))
                    }
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer"
                  >
                    -
                  </button>
                  <div className="flex-1 text-center text-xs font-bold font-mono-num text-slate-900 dark:text-slate-100">
                    {docConfig[item.key]} mm
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateDocConfig(item.key, Math.min(25, docConfig[item.key] + 1))
                    }
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {docEditorTab === 'header-sign' && (
        <div className="space-y-3">
          {/* Signature Dates First for Fast Access */}
          <div className="space-y-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  ថ្ងៃខែចុះហត្ថលេខា (ចន្ទគតិ)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateDocConfig('customLunarDate', khmerOfficialDate.lunarLine)
                    }
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    បំពេញថ្ងៃនេះ
                  </button>
                  {docConfig.customLunarDate && (
                    <button
                      type="button"
                      onClick={() => updateDocConfig('customLunarDate', '')}
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      ស្វ័យប្រវត្តិ
                    </button>
                  )}
                </div>
              </div>
              <input
                type="text"
                value={docConfig.customLunarDate}
                onChange={(e) => updateDocConfig('customLunarDate', e.target.value)}
                placeholder={khmerOfficialDate.lunarLine}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  ទីកន្លែង និងថ្ងៃខែ (សុរិយគតិ)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateDocConfig('customSolarDate', locationSolarLine)}
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    បំពេញថ្ងៃនេះ
                  </button>
                  {docConfig.customSolarDate && (
                    <button
                      type="button"
                      onClick={() => updateDocConfig('customSolarDate', '')}
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      ស្វ័យប្រវត្តិ
                    </button>
                  )}
                </div>
              </div>
              <input
                type="text"
                value={docConfig.customSolarDate}
                onChange={(e) => updateDocConfig('customSolarDate', e.target.value)}
                placeholder={locationSolarLine}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Title & Admin Header */}
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1 col-span-2">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                ចំណងជើងឯកសារ
              </span>
              <input
                type="text"
                value={docConfig.customTitle}
                onChange={(e) => updateDocConfig('customTitle', e.target.value)}
                placeholder={`ចំណាត់ថ្នាក់${periodSubtitleLabel}`}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                ឆ្នាំសិក្សា
              </span>
              <input
                type="text"
                value={docConfig.customAcademicYear}
                onChange={(e) => updateDocConfig('customAcademicYear', e.target.value)}
                placeholder={academicYearKhmer}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                ថ្នាក់
              </span>
              <input
                type="text"
                value={docConfig.customClassLine}
                onChange={(e) => updateDocConfig('customClassLine', e.target.value)}
                placeholder={classDisplayLabel}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <label className="block space-y-1 col-span-2">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                កម្រង / ការិយាល័យអប់រំ
              </span>
              <input
                type="text"
                value={docConfig.customClusterLine}
                onChange={(e) => updateDocConfig('customClusterLine', e.target.value)}
                placeholder={clusterOrDistrictLine}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <label className="block space-y-1 col-span-2">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                ឈ្មោះសាលា
              </span>
              <input
                type="text"
                value={docConfig.customSchoolLine}
                onChange={(e) => updateDocConfig('customSchoolLine', e.target.value)}
                placeholder={schoolLine}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
          </div>

          {/* Visibility toggles + Director / Teacher Signatures */}
          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={docConfig.showSummary}
                onChange={(e) => updateDocConfig('showSummary', e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>បង្ហាញសង្ខេប ៣ជួរក្រោមតារាង</span>
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={docConfig.showDirectorBlock}
                onChange={(e) => updateDocConfig('showDirectorBlock', e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>បង្ហាញហត្ថលេខានាយកសាលា</span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {docConfig.showDirectorBlock && (
              <>
                <label className="block space-y-1 col-span-2">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    ពាក្យឯកភាព
                  </span>
                  <input
                    type="text"
                    value={docConfig.directorLine1}
                    onChange={(e) => updateDocConfig('directorLine1', e.target.value)}
                    placeholder="បានឃើញ និងឯកភាព"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    តួនាទី (ខាងឆ្វេង)
                  </span>
                  <input
                    type="text"
                    value={docConfig.directorTitle}
                    onChange={(e) => updateDocConfig('directorTitle', e.target.value)}
                    placeholder="នាយកសាលា"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    ឈ្មោះនាយកសាលា
                  </span>
                  <input
                    type="text"
                    value={docConfig.directorName}
                    onChange={(e) => updateDocConfig('directorName', e.target.value)}
                    placeholder="បើមាន"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </label>
              </>
            )}
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                តួនាទី (ខាងស្តាំ)
              </span>
              <input
                type="text"
                value={docConfig.teacherTitle}
                onChange={(e) => updateDocConfig('teacherTitle', e.target.value)}
                placeholder="គ្រូបន្ទុកថ្នាក់"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                ឈ្មោះគ្រូ
              </span>
              <input
                type="text"
                value={docConfig.customTeacherName}
                onChange={(e) => updateDocConfig('customTeacherName', e.target.value)}
                placeholder={resolvedTeacherName || 'ឈ្មោះគ្រូបន្ទុកថ្នាក់'}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
          </div>

          {/* Signature Name Position & Spacing Controls */}
          <div className="space-y-2.5 pt-1">
            {docConfig.showDirectorBlock && (
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-2.5">
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  ទីតាំងឈ្មោះនាយកសាលា
                </div>

                {/* Director vertical gap */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <span>គម្លាតពីនាយកសាលា ទៅ ឈ្មោះ</span>
                    <span className="font-mono-num text-blue-600 dark:text-blue-400">
                      {docConfig.directorNameGapPx} px
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateDocConfig(
                          'directorNameGapPx',
                          Math.max(8, docConfig.directorNameGapPx - 2)
                        )
                      }
                      className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                    >
                      -
                    </button>
                    <input
                      type="range"
                      min={8}
                      max={120}
                      step={2}
                      value={docConfig.directorNameGapPx}
                      onChange={(e) =>
                        updateDocConfig('directorNameGapPx', Number(e.target.value))
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDocConfig(
                          'directorNameGapPx',
                          Math.min(120, docConfig.directorNameGapPx + 2)
                        )
                      }
                      className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Director horizontal offset */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <span>រំកិលឈ្មោះនាយក (ឆ្វេង / ស្តាំ)</span>
                    <div className="flex items-center gap-2">
                      {docConfig.directorNameOffsetX !== 0 && (
                        <button
                          type="button"
                          onClick={() => updateDocConfig('directorNameOffsetX', 0)}
                          className="text-[10px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                          កណ្តាល
                        </button>
                      )}
                      <span className="font-mono-num text-blue-600 dark:text-blue-400">
                        {docConfig.directorNameOffsetX === 0
                          ? '0 px'
                          : docConfig.directorNameOffsetX < 0
                          ? `← ${Math.abs(docConfig.directorNameOffsetX)} px`
                          : `${docConfig.directorNameOffsetX} px →`}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateDocConfig(
                          'directorNameOffsetX',
                          Math.max(-100, docConfig.directorNameOffsetX - 2)
                        )
                      }
                      aria-label="រំកិលឈ្មោះនាយកទៅឆ្វេង"
                      className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                    >
                      ←
                    </button>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      step={2}
                      value={docConfig.directorNameOffsetX}
                      onChange={(e) =>
                        updateDocConfig('directorNameOffsetX', Number(e.target.value))
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDocConfig(
                          'directorNameOffsetX',
                          Math.min(100, docConfig.directorNameOffsetX + 2)
                        )
                      }
                      aria-label="រំកិលឈ្មោះនាយកទៅស្តាំ"
                      className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                    >
                      →
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-2.5">
              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                ទីតាំងឈ្មោះគ្រូបន្ទុកថ្នាក់
              </div>

              {/* Teacher vertical gap */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <span>គម្លាតពីគ្រូបន្ទុកថ្នាក់ ទៅ ឈ្មោះ</span>
                  <span className="font-mono-num text-blue-600 dark:text-blue-400">
                    {docConfig.teacherNameGapPx} px
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateDocConfig(
                        'teacherNameGapPx',
                        Math.max(8, docConfig.teacherNameGapPx - 2)
                      )
                    }
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                  >
                    -
                  </button>
                  <input
                    type="range"
                    min={8}
                    max={120}
                    step={2}
                    value={docConfig.teacherNameGapPx}
                    onChange={(e) =>
                      updateDocConfig('teacherNameGapPx', Number(e.target.value))
                    }
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateDocConfig(
                        'teacherNameGapPx',
                        Math.min(120, docConfig.teacherNameGapPx + 2)
                      )
                    }
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Teacher horizontal offset */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <span>រំកិលឈ្មោះគ្រូ (ឆ្វេង / ស្តាំ)</span>
                  <div className="flex items-center gap-2">
                    {docConfig.teacherNameOffsetX !== 0 && (
                      <button
                        type="button"
                        onClick={() => updateDocConfig('teacherNameOffsetX', 0)}
                        className="text-[10px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                      >
                        កណ្តាល
                      </button>
                    )}
                    <span className="font-mono-num text-blue-600 dark:text-blue-400">
                      {docConfig.teacherNameOffsetX === 0
                        ? '0 px'
                        : docConfig.teacherNameOffsetX < 0
                        ? `← ${Math.abs(docConfig.teacherNameOffsetX)} px`
                        : `${docConfig.teacherNameOffsetX} px →`}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateDocConfig(
                        'teacherNameOffsetX',
                        Math.max(-100, docConfig.teacherNameOffsetX - 2)
                      )
                    }
                    aria-label="រំកិលឈ្មោះគ្រូទៅឆ្វេង"
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                  >
                    ←
                  </button>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={2}
                    value={docConfig.teacherNameOffsetX}
                    onChange={(e) =>
                      updateDocConfig('teacherNameOffsetX', Number(e.target.value))
                    }
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateDocConfig(
                        'teacherNameOffsetX',
                        Math.min(100, docConfig.teacherNameOffsetX + 2)
                      )
                    }
                    aria-label="រំកិលឈ្មោះគ្រូទៅស្តាំ"
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                  >
                    →
                  </button>
                </div>
              </div>
            </div>
            <SignatureStampPositionControls
              values={docConfig}
              onChange={(key, value) => updateDocConfig(key, value)}
              onReset={() =>
                setDocConfig((prev) => ({ ...prev, ...DEFAULT_SIGNATURE_STAMP_ADJUST }))
              }
              showDirectorControls={docConfig.showDirectorBlock}
            />
          </div>
        </div>
      )}
    </div>
  );

  const rankingSheetPaper = (
    <div
      style={{
        paddingTop: `${Math.round(docConfig.marginTopMm * 3.2)}px`,
        paddingRight: `${Math.round(docConfig.marginRightMm * 3.2)}px`,
        paddingBottom: `${Math.round(docConfig.marginBottomMm * 3.2)}px`,
        paddingLeft: `${Math.round(docConfig.marginLeftMm * 3.2)}px`,
      }}
      className="w-[780px] min-h-[780px] bg-white text-slate-900 shadow-xs border border-slate-200/80 font-['Hanuman','Khmer_OS_Siemreap',sans-serif]"
    >
      {/* Top Motto */}
      <div className="text-center mb-2">
        <div className="font-['Moul','Hanuman',serif] font-normal text-[15px] leading-relaxed">
          ព្រះរាជាណាចក្រកម្ពុជា
        </div>
        <div className="font-['Moul','Hanuman',serif] font-normal text-[14px] leading-relaxed">
          ជាតិ សាសនា ព្រះមហាក្សត្រ
        </div>
        <MottoDivider width={162} height={11} className="mt-1" />
      </div>

      {/* Left Admin Header */}
      <div className="text-left font-['Moul','Hanuman',serif] font-normal text-[11px] leading-[1.9] mb-2">
        <div>{resolvedDocClusterLine}</div>
        <div>{resolvedDocSchoolLine}</div>
        <div>{resolvedDocClassLine}</div>
      </div>

      {/* Main Title */}
      <div className="text-center my-3">
        <h3 className="font-['Moul','Hanuman',serif] font-normal text-[19px] text-slate-900 leading-snug">
          {resolvedDocTitle}
        </h3>
        <div className="font-['Moul','Hanuman',serif] font-normal text-[12.5px] text-slate-800 mt-1">
          ឆ្នាំសិក្សា {resolvedDocAcademicYear}
        </div>
      </div>

      {/* 2 Separate Side-by-Side Ranking Tables (Portrait Fit with Gap) */}
      {rankingRows.length === 0 ? (
        <div className="mt-3 border border-slate-700 px-4 py-8 text-center text-xs text-slate-500">
          មិនទាន់មានទិន្នន័យសិស្សទេ
        </div>
      ) : (
        <div
          style={{ gap: `${docConfig.tableGapPx}px` }}
          className="grid grid-cols-2 items-start mt-3"
        >
          {[
            { rows: leftRankingRows, startOrder: 1, sideKey: 'left' },
            { rows: rightRankingRows, startOrder: splitIndex + 1, sideKey: 'right' },
          ].map(({ rows, startOrder, sideKey }) => {
            const cellPadStyle = {
              paddingTop: `${Math.max(1, docConfig.rowPaddingY - 1)}px`,
              paddingBottom: `${docConfig.rowPaddingY + 2}px`,
            };
            const thStyle = {
              ...cellPadStyle,
              fontSize: `${rankingThFontPx}px`,
            };
            const tdStyle = {
              ...cellPadStyle,
              fontSize: `${rankingTdFontPx}px`,
            };
            return (
              <table key={sideKey} className="w-full table-fixed border-collapse text-slate-900">
                <colgroup>
                  <col style={{ width: '7%' }} />
                  <col style={{ width: '34%' }} />
                  <col style={{ width: '9.5%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '13.5%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '12%' }} />
                </colgroup>
                <thead>
                  <tr
                    style={{
                      backgroundColor: rankingHeaderBgHex,
                    }}
                  >
                    <th
                      style={thStyle}
                      className="border border-slate-700 px-0.5 align-middle text-center font-bold break-words"
                    >
                      ល.រ
                    </th>
                    <th
                      style={thStyle}
                      className="border border-slate-700 px-1 align-middle text-center font-bold break-words"
                    >
                      គោត្តនាម និងនាម
                    </th>
                    <th
                      style={thStyle}
                      className="border border-slate-700 px-0.5 align-middle text-center font-bold break-words"
                    >
                      ភេទ
                    </th>
                    <th
                      style={thStyle}
                      className="border border-slate-700 px-0.5 align-middle text-center font-bold break-words"
                    >
                      ម.ភាគ
                    </th>
                    <th
                      style={thStyle}
                      className="border border-slate-700 px-0.5 align-middle text-center font-bold break-words"
                    >
                      ចំ.ថ្នាក់
                    </th>
                    <th
                      style={thStyle}
                      className="border border-slate-700 px-0.5 align-middle text-center font-bold break-words"
                    >
                      និទ្ទេស
                    </th>
                    <th
                      style={thStyle}
                      className="border border-slate-700 px-0.5 align-middle text-center font-bold break-words"
                    >
                      ផ្សេងៗ
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: leftRankingRows.length }, (_, idx) => {
                    const row = rows[idx];
                    const orderNum = startOrder + idx;
                    if (!row) {
                      return (
                        <tr key={`${sideKey}-empty-${idx}`}>
                          <td
                            style={tdStyle}
                            className="border border-slate-700 px-0.5 align-middle text-center"
                          >
                            &nbsp;
                          </td>
                          <td
                            style={tdStyle}
                            className="border border-slate-700 px-1 align-middle"
                          />
                          <td
                            style={tdStyle}
                            className="border border-slate-700 px-0.5 align-middle"
                          />
                          <td
                            style={tdStyle}
                            className="border border-slate-700 px-0.5 align-middle"
                          />
                          <td
                            style={tdStyle}
                            className="border border-slate-700 px-0.5 align-middle"
                          />
                          <td
                            style={tdStyle}
                            className="border border-slate-700 px-0.5 align-middle"
                          />
                          <td
                            style={thStyle}
                            className="border border-slate-700 px-0.5 align-middle"
                          />
                        </tr>
                      );
                    }
                    return (
                      <tr key={`${sideKey}-${row.student.id}`}>
                        <td
                          style={tdStyle}
                          className="border border-slate-700 px-0.5 align-middle text-center font-mono-num tabular-nums"
                        >
                          {orderNum}
                        </td>
                        <td
                          style={tdStyle}
                          className="border border-slate-700 px-1 align-middle text-left break-words"
                        >
                          {row.student.name}
                        </td>
                        <td
                          style={tdStyle}
                          className="border border-slate-700 px-0.5 align-middle text-center break-words"
                        >
                          {row.student.gender}
                        </td>
                        <td
                          style={tdStyle}
                          className={`border border-slate-700 px-0.5 align-middle text-center font-mono-num tabular-nums ${
                            row.passed ? 'text-slate-900' : 'text-red-600'
                          }`}
                        >
                          {row.average.toFixed(2)}
                        </td>
                        <td
                          style={tdStyle}
                          className="border border-slate-700 px-0.5 align-middle text-center font-bold font-mono-num tabular-nums text-red-600"
                        >
                          {row.rank}
                        </td>
                        <td
                          style={tdStyle}
                          className={`border border-slate-700 px-0.5 align-middle text-center font-bold ${
                            row.grade === 'F' ? 'text-red-600' : 'text-slate-900'
                          }`}
                        >
                          {row.grade}
                        </td>
                        <td
                          style={thStyle}
                          className="border border-slate-700 px-0.5 align-middle text-left break-words"
                        >
                          {row.remark}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            );
          })}
        </div>
      )}

      {/* Summary Footer */}
      {docConfig.showSummary && (
        <div
          style={{ fontSize: `${rankingSummaryFontPx}px` }}
          className="mt-4 leading-[1.9] space-y-0.5 pl-1"
        >
          <div className="flex items-center gap-11">
            <span className="min-w-[245px] font-mono-num tabular-nums">
              - សិស្សសរុប &nbsp;&nbsp; {pad2(rankingSummary.total)} &nbsp; នាក់
            </span>
            <span className="font-mono-num tabular-nums">
              ស្រី &nbsp;&nbsp; {pad2(rankingSummary.femaleTotal)} &nbsp; នាក់
            </span>
          </div>
          <div className="flex items-center gap-11">
            <span className="min-w-[245px] font-mono-num tabular-nums">
              - សិស្សជាប់មធ្យមភាគសរុប &nbsp; {pad2(rankingSummary.passTotal)} &nbsp; នាក់
            </span>
            <span className="font-mono-num tabular-nums">
              ស្រី &nbsp;&nbsp; {pad2(rankingSummary.passFemale)} &nbsp; នាក់
            </span>
          </div>
          <div className="flex items-center gap-11">
            <span className="min-w-[245px] font-mono-num tabular-nums">
              - សិស្សធ្លាក់មធ្យមភាគសរុប &nbsp; {pad2(rankingSummary.failTotal)} &nbsp; នាក់
            </span>
            <span className="font-mono-num tabular-nums">
              ស្រី &nbsp;&nbsp; {pad2(rankingSummary.failFemale)} &nbsp; នាក់
            </span>
          </div>
        </div>
      )}

      {/* Signatures */}
      <div className="flex justify-between items-start mt-5 px-4">
        {docConfig.showDirectorBlock ? (
          <div className="relative isolate overflow-visible text-center min-w-[195px] pt-8">
            <div
              style={{ fontSize: `${rankingSignHeaderFontPx}px` }}
              className="relative z-[2] font-['Moul','Hanuman',serif] font-normal"
            >
              {resolvedDirectorLine1}
            </div>
            <div
              style={{ fontSize: `${rankingSignHeaderFontPx}px` }}
              className="relative z-[2] font-['Moul','Hanuman',serif] font-normal mt-1"
            >
              {resolvedDirectorTitle}
            </div>
            <PrincipalApprovalSlot
              reportType="ranking"
              periodKey={approvalPeriodKey}
              periodLabel={periodSubtitleLabel}
              gapHeightPx={docConfig.directorNameGapPx}
              stampSizePx={calcPrincipalStampSizePx({
                orientation: 'portrait',
                widthPx: 780,
                marginLeftMm: docConfig.marginLeftMm,
                marginRightMm: docConfig.marginRightMm,
              })}
              stampOffsetTopPx={Math.round(rankingSignHeaderFontPx * 3.8 + 8)}
              stampScale={docConfig.stampScale}
              stampOffsetX={docConfig.stampOffsetX}
              stampOffsetY={docConfig.stampOffsetY}
              principalSigScale={docConfig.principalSigScale}
              principalSigOffsetX={docConfig.principalSigOffsetX}
              principalSigOffsetY={docConfig.principalSigOffsetY}
              hasDirectorName={Boolean(resolvedDirectorName)}
            />
            {resolvedDirectorName && (
              <div
                style={{
                  fontFamily: "'Khmer OS Muol Light','Moul','Hanuman',serif",
                  fontSize: `${rankingSummaryFontPx}px`,
                  position: 'relative',
                  left: `${docConfig.directorNameOffsetX}px`,
                  color: '#dc2626',
                }}
                className="relative z-[2] font-normal leading-[1.85] pb-2"
              >
                {resolvedDirectorName}
              </div>
            )}
          </div>
        ) : (
          <div />
        )}
        <div className="text-center min-w-[285px] pb-1.5">
          <div
            style={{ fontSize: `${docConfig.footerFontSize}px` }}
            className="leading-relaxed"
          >
            {resolvedDocLunarDate}
          </div>
          <div
            style={{ fontSize: `${docConfig.footerFontSize}px` }}
            className="leading-relaxed mt-0.5"
          >
            {resolvedDocSolarDate}
          </div>
          <div
            style={{ fontSize: `${rankingSignHeaderFontPx}px` }}
            className="font-['Moul','Hanuman',serif] font-normal leading-relaxed mt-1.5"
          >
            {resolvedTeacherTitle}
          </div>
          <TeacherSignatureSlot
            signed={docConfig.teacherSigned}
            reportType="ranking"
            periodKey={approvalPeriodKey}
            onToggleSigned={(next) => {
              updateDocConfig('teacherSigned', next);
              void syncTeacherSignature({
                reportType: 'ranking',
                periodKey: approvalPeriodKey,
                periodLabel: periodSubtitleLabel,
                teacherSigned: next,
                teacherSignatureDataUrl: next
                  ? teacherProfile?.signatureDataUrl
                  : '',
              });
            }}
            gapHeightPx={docConfig.teacherNameGapPx}
            sigScale={docConfig.teacherSigScale}
            sigOffsetX={docConfig.teacherSigOffsetX}
            sigOffsetY={docConfig.teacherSigOffsetY}
          />
          {resolvedSignTeacherName && (
            <div
              style={{
                fontSize: `${rankingSummaryFontPx}px`,
                position: 'relative',
                left: `${docConfig.teacherNameOffsetX}px`,
              }}
              className="font-bold leading-[1.85] pb-2"
            >
              {resolvedSignTeacherName}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const docEditorTabsBar = (
    <div className="grid grid-cols-3 rounded-xl bg-slate-100 dark:bg-slate-800/90 p-1 gap-1">
      {(
        [
          { id: 'table', label: isHonorView ? 'ទម្រង់ និងរូបភាព' : 'តារាង និងជួរ' },
          { id: 'margins', label: 'គែមសន្លឹក' },
          { id: 'header-sign', label: 'ថ្ងៃខែ ហត្ថលេខា' },
        ] as const
      ).map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => setDocEditorTab(tab.id)}
          className={`px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer truncate ${
            docEditorTab === tab.id
              ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-2xs'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );

  const honorEditorContent = (
    <div className="space-y-3">
      {docEditorTab === 'table' && (
        <div className="space-y-2.5">
          {[
            {
              key: 'nameFontSize' as const,
              label: 'ទំហំអក្សរឈ្មោះសិស្ស',
              value: honorDocConfig.nameFontSize,
              min: 12,
              max: 22,
              step: 0.5,
              unit: 'px',
            },
            {
              key: 'nameBoxWidth' as const,
              label: 'ប្រវែងប្រអប់ឈ្មោះសិស្ស',
              value: honorDocConfig.nameBoxWidth,
              min: 220,
              max: 345,
              step: 5,
              unit: 'px',
            },
            {
              key: 'photoWidth' as const,
              label: 'ទំហំរូបថតសិស្ស',
              value: honorDocConfig.photoWidth,
              min: 72,
              max: 124,
              step: 2,
              unit: 'px',
            },
            {
              key: 'photoNameGapPx' as const,
              label: 'គម្លាតរូបថត និងប្រអប់ឈ្មោះ',
              value: honorDocConfig.photoNameGapPx,
              min: 8,
              max: 36,
              step: 2,
              unit: 'px',
            },
            {
              key: 'rowGapPx' as const,
              label: 'គម្លាតរវាងជួរសិស្ស',
              value: honorDocConfig.rowGapPx,
              min: 28,
              max: 68,
              step: 2,
              unit: 'px',
            },
          ].map((ctrl) => (
            <div
              key={ctrl.key}
              className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                <span>{ctrl.label}</span>
                <span className="font-mono-num text-blue-600 dark:text-blue-400">
                  {ctrl.value} {ctrl.unit}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateHonorDocConfig(
                      ctrl.key,
                      Math.max(ctrl.min, Number((ctrl.value - ctrl.step).toFixed(1)))
                    )
                  }
                  className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                >
                  -
                </button>
                <input
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={ctrl.value}
                  onChange={(e) => updateHonorDocConfig(ctrl.key, Number(e.target.value))}
                  className="w-full accent-blue-600 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateHonorDocConfig(
                      ctrl.key,
                      Math.min(ctrl.max, Number((ctrl.value + ctrl.step).toFixed(1)))
                    )
                  }
                  className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                >
                  +
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {docEditorTab === 'margins' && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-slate-600 dark:text-slate-300">
              គំរូរហ័ស (Presets)
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: 'តូច 5mm', top: 5, bottom: 5, left: 5, right: 5 },
                { label: 'ស្តង់ដារ 7mm', top: 7, bottom: 7, left: 7, right: 7 },
                { label: 'ទូលាយ 12mm', top: 12, bottom: 12, left: 12, right: 12 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    setHonorDocConfig((prev) => ({
                      ...prev,
                      marginTopMm: preset.top,
                      marginBottomMm: preset.bottom,
                      marginLeftMm: preset.left,
                      marginRightMm: preset.right,
                    }))
                  }
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer text-center"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                { key: 'marginTopMm', label: 'គែមលើ (Top)' },
                { key: 'marginBottomMm', label: 'គែមក្រោម (Bottom)' },
                { key: 'marginLeftMm', label: 'គែមឆ្វេង (Left)' },
                { key: 'marginRightMm', label: 'គែមស្តាំ (Right)' },
              ] as const
            ).map((item) => (
              <div
                key={item.key}
                className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-1.5"
              >
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  {item.label}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateHonorDocConfig(item.key, Math.max(3, honorDocConfig[item.key] - 1))
                    }
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer"
                  >
                    -
                  </button>
                  <div className="flex-1 text-center text-xs font-bold font-mono-num text-slate-900 dark:text-slate-100">
                    {honorDocConfig[item.key]} mm
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateHonorDocConfig(item.key, Math.min(25, honorDocConfig[item.key] + 1))
                    }
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {docEditorTab === 'header-sign' && (
        <div className="space-y-3">
          <div className="space-y-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  ថ្ងៃខែចុះហត្ថលេខា (ចន្ទគតិ)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateHonorDocConfig('customLunarDate', khmerOfficialDate.lunarLine)
                    }
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    បំពេញថ្ងៃនេះ
                  </button>
                  {honorDocConfig.customLunarDate && (
                    <button
                      type="button"
                      onClick={() => updateHonorDocConfig('customLunarDate', '')}
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      ស្វ័យប្រវត្តិ
                    </button>
                  )}
                </div>
              </div>
              <input
                type="text"
                value={honorDocConfig.customLunarDate}
                onChange={(e) => updateHonorDocConfig('customLunarDate', e.target.value)}
                placeholder={khmerOfficialDate.lunarLine}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  ទីកន្លែង និងថ្ងៃខែ (សុរិយគតិ)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateHonorDocConfig('customSolarDate', locationSolarLine)}
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    បំពេញថ្ងៃនេះ
                  </button>
                  {honorDocConfig.customSolarDate && (
                    <button
                      type="button"
                      onClick={() => updateHonorDocConfig('customSolarDate', '')}
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      ស្វ័យប្រវត្តិ
                    </button>
                  )}
                </div>
              </div>
              <input
                type="text"
                value={honorDocConfig.customSolarDate}
                onChange={(e) => updateHonorDocConfig('customSolarDate', e.target.value)}
                placeholder={locationSolarLine}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1 col-span-2">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                ចំណងជើងឯកសារ
              </span>
              <input
                type="text"
                value={honorDocConfig.customTitle}
                onChange={(e) => updateHonorDocConfig('customTitle', e.target.value)}
                placeholder={`តារាងកិត្តិយស${periodSubtitleLabel}`}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                ឆ្នាំសិក្សា
              </span>
              <input
                type="text"
                value={honorDocConfig.customAcademicYear}
                onChange={(e) => updateHonorDocConfig('customAcademicYear', e.target.value)}
                placeholder={academicYearKhmer}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                ថ្នាក់
              </span>
              <input
                type="text"
                value={honorDocConfig.customClassLine}
                onChange={(e) => updateHonorDocConfig('customClassLine', e.target.value)}
                placeholder={classDisplayLabel}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <label className="block space-y-1 col-span-2">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                កម្រង / ការិយាល័យអប់រំ
              </span>
              <input
                type="text"
                value={honorDocConfig.customClusterLine}
                onChange={(e) => updateHonorDocConfig('customClusterLine', e.target.value)}
                placeholder={clusterOrDistrictLine}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <label className="block space-y-1 col-span-2">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                ឈ្មោះសាលា
              </span>
              <input
                type="text"
                value={honorDocConfig.customSchoolLine}
                onChange={(e) => updateHonorDocConfig('customSchoolLine', e.target.value)}
                placeholder={schoolLine}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={honorDocConfig.showDirectorBlock}
                onChange={(e) => updateHonorDocConfig('showDirectorBlock', e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>បង្ហាញហត្ថលេខានាយកសាលា</span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {honorDocConfig.showDirectorBlock && (
              <>
                <label className="block space-y-1 col-span-2">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    ពាក្យឯកភាព
                  </span>
                  <input
                    type="text"
                    value={honorDocConfig.directorLine1}
                    onChange={(e) => updateHonorDocConfig('directorLine1', e.target.value)}
                    placeholder="បានឃើញ និងឯកភាព"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    តួនាទី (ខាងឆ្វេង)
                  </span>
                  <input
                    type="text"
                    value={honorDocConfig.directorTitle}
                    onChange={(e) => updateHonorDocConfig('directorTitle', e.target.value)}
                    placeholder="នាយកសាលា"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    ឈ្មោះនាយកសាលា
                  </span>
                  <input
                    type="text"
                    value={honorDocConfig.directorName}
                    onChange={(e) => updateHonorDocConfig('directorName', e.target.value)}
                    placeholder="ឈ្មោះនាយកសាលា"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </label>
              </>
            )}

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                តួនាទី (ខាងស្តាំ)
              </span>
              <input
                type="text"
                value={honorDocConfig.teacherTitle}
                onChange={(e) => updateHonorDocConfig('teacherTitle', e.target.value)}
                placeholder="គ្រូបន្ទុកថ្នាក់"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                ឈ្មោះគ្រូបន្ទុកថ្នាក់
              </span>
              <input
                type="text"
                value={honorDocConfig.customTeacherName}
                onChange={(e) => updateHonorDocConfig('customTeacherName', e.target.value)}
                placeholder={resolvedTeacherName || 'ឈ្មោះគ្រូបន្ទុកថ្នាក់'}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
          </div>

          {/* Signature Name Position & Spacing Controls */}
          <div className="space-y-2.5 pt-1">
            {honorDocConfig.showDirectorBlock && (
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-2.5">
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  ទីតាំងឈ្មោះនាយកសាលា
                </div>

                {/* Director vertical gap */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <span>គម្លាតពីនាយកសាលា ទៅ ឈ្មោះ</span>
                    <span className="font-mono-num text-blue-600 dark:text-blue-400">
                      {honorDocConfig.directorNameGapPx} px
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateHonorDocConfig(
                          'directorNameGapPx',
                          Math.max(8, honorDocConfig.directorNameGapPx - 2)
                        )
                      }
                      className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                    >
                      -
                    </button>
                    <input
                      type="range"
                      min={8}
                      max={120}
                      step={2}
                      value={honorDocConfig.directorNameGapPx}
                      onChange={(e) =>
                        updateHonorDocConfig('directorNameGapPx', Number(e.target.value))
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateHonorDocConfig(
                          'directorNameGapPx',
                          Math.min(120, honorDocConfig.directorNameGapPx + 2)
                        )
                      }
                      className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Director horizontal offset */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <span>រំកិលឈ្មោះនាយក (ឆ្វេង / ស្តាំ)</span>
                    <div className="flex items-center gap-2">
                      {honorDocConfig.directorNameOffsetX !== 0 && (
                        <button
                          type="button"
                          onClick={() => updateHonorDocConfig('directorNameOffsetX', 0)}
                          className="text-[10px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                          កណ្តាល
                        </button>
                      )}
                      <span className="font-mono-num text-blue-600 dark:text-blue-400">
                        {honorDocConfig.directorNameOffsetX === 0
                          ? '0 px'
                          : honorDocConfig.directorNameOffsetX < 0
                          ? `← ${Math.abs(honorDocConfig.directorNameOffsetX)} px`
                          : `${honorDocConfig.directorNameOffsetX} px →`}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateHonorDocConfig(
                          'directorNameOffsetX',
                          Math.max(-100, honorDocConfig.directorNameOffsetX - 2)
                        )
                      }
                      aria-label="រំកិលឈ្មោះនាយកទៅឆ្វេង"
                      className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                    >
                      ←
                    </button>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      step={2}
                      value={honorDocConfig.directorNameOffsetX}
                      onChange={(e) =>
                        updateHonorDocConfig('directorNameOffsetX', Number(e.target.value))
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateHonorDocConfig(
                          'directorNameOffsetX',
                          Math.min(100, honorDocConfig.directorNameOffsetX + 2)
                        )
                      }
                      aria-label="រំកិលឈ្មោះនាយកទៅស្តាំ"
                      className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                    >
                      →
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-2.5">
              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                ទីតាំងឈ្មោះគ្រូបន្ទុកថ្នាក់
              </div>

              {/* Teacher vertical gap */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <span>គម្លាតពីគ្រូបន្ទុកថ្នាក់ ទៅ ឈ្មោះ</span>
                  <span className="font-mono-num text-blue-600 dark:text-blue-400">
                    {honorDocConfig.teacherNameGapPx} px
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateHonorDocConfig(
                        'teacherNameGapPx',
                        Math.max(8, honorDocConfig.teacherNameGapPx - 2)
                      )
                    }
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                  >
                    -
                  </button>
                  <input
                    type="range"
                    min={8}
                    max={120}
                    step={2}
                    value={honorDocConfig.teacherNameGapPx}
                    onChange={(e) =>
                      updateHonorDocConfig('teacherNameGapPx', Number(e.target.value))
                    }
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateHonorDocConfig(
                        'teacherNameGapPx',
                        Math.min(120, honorDocConfig.teacherNameGapPx + 2)
                      )
                    }
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Teacher horizontal offset */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <span>រំកិលឈ្មោះគ្រូ (ឆ្វេង / ស្តាំ)</span>
                  <div className="flex items-center gap-2">
                    {honorDocConfig.teacherNameOffsetX !== 0 && (
                      <button
                        type="button"
                        onClick={() => updateHonorDocConfig('teacherNameOffsetX', 0)}
                        className="text-[10px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                      >
                        កណ្តាល
                      </button>
                    )}
                    <span className="font-mono-num text-blue-600 dark:text-blue-400">
                      {honorDocConfig.teacherNameOffsetX === 0
                        ? '0 px'
                        : honorDocConfig.teacherNameOffsetX < 0
                        ? `← ${Math.abs(honorDocConfig.teacherNameOffsetX)} px`
                        : `${honorDocConfig.teacherNameOffsetX} px →`}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateHonorDocConfig(
                        'teacherNameOffsetX',
                        Math.max(-100, honorDocConfig.teacherNameOffsetX - 2)
                      )
                    }
                    aria-label="រំកិលឈ្មោះគ្រូទៅឆ្វេង"
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                  >
                    ←
                  </button>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={2}
                    value={honorDocConfig.teacherNameOffsetX}
                    onChange={(e) =>
                      updateHonorDocConfig('teacherNameOffsetX', Number(e.target.value))
                    }
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateHonorDocConfig(
                        'teacherNameOffsetX',
                        Math.min(100, honorDocConfig.teacherNameOffsetX + 2)
                      )
                    }
                    aria-label="រំកិលឈ្មោះគ្រូទៅស្តាំ"
                    className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
                  >
                    →
                  </button>
                </div>
              </div>
            </div>
            <SignatureStampPositionControls
              values={honorDocConfig}
              onChange={(key, value) => updateHonorDocConfig(key, value)}
              onReset={() =>
                setHonorDocConfig((prev) => ({ ...prev, ...DEFAULT_SIGNATURE_STAMP_ADJUST }))
              }
              showDirectorControls={honorDocConfig.showDirectorBlock}
            />
          </div>

          <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
              <span>ទំហំអក្សរហត្ថលេខា</span>
              <span className="font-mono-num text-blue-600 dark:text-blue-400">
                {honorDocConfig.footerFontSize} px
              </span>
            </div>
            <input
              type="range"
              min={9.5}
              max={15}
              step={0.5}
              value={honorDocConfig.footerFontSize}
              onChange={(e) => updateHonorDocConfig('footerFontSize', Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
          </div>
        </div>
      )}
    </div>
  );

  const honorLiveIsLaurel = honorDocConfig.templateStyle === 'laurel_gold_blue';
  const honorLiveIsGolden = honorDocConfig.templateStyle === 'golden_frame_top';
  const honorLiveIsKbach = honorDocConfig.templateStyle === 'kbach_purple_rank';
  const honorLiveHasWatermark = honorLiveIsLaurel || honorLiveIsGolden;
  const honorLiveRowGap = honorLiveIsGolden
    ? Math.max(24, Math.min(44, honorDocConfig.rowGapPx - 8))
    : honorLiveIsKbach
    ? Math.max(26, Math.min(48, honorDocConfig.rowGapPx - 4))
    : honorLiveIsLaurel
    ? Math.max(28, Math.min(54, honorDocConfig.rowGapPx))
    : honorDocConfig.rowGapPx;

  const honorSheetPaper = (
    <div
      style={{
        paddingTop: `${Math.round(honorDocConfig.marginTopMm * 2.4)}px`,
        paddingRight: `${Math.round(honorDocConfig.marginRightMm * 2.4)}px`,
        paddingBottom: `${Math.round(honorDocConfig.marginBottomMm * 2.4)}px`,
        paddingLeft: `${Math.round(honorDocConfig.marginLeftMm * 2.4)}px`,
      }}
      className="relative overflow-hidden w-[780px] min-h-[780px] bg-white text-slate-900 font-['Hanuman','Khmer_OS_Siemreap',sans-serif]"
    >
      {honorLiveHasWatermark && <HonorLotusWatermarkBg />}
      <div className="relative z-10">
      {/* Top Motto */}
      <div className="text-center mb-2">
        <div className="font-['Moul','Hanuman',serif] font-normal text-[15px] leading-relaxed">
          ព្រះរាជាណាចក្រកម្ពុជា
        </div>
        <div className="font-['Moul','Hanuman',serif] font-normal text-[14px] leading-relaxed">
          ជាតិ សាសនា ព្រះមហាក្សត្រ
        </div>
        <MottoDivider width={166} height={11} className="mt-1" />
      </div>

      {/* Left Admin Header */}
      <div className="text-left font-['Moul','Hanuman',serif] font-normal text-[11.5px] leading-[1.9] mb-2">
        <div>{resolvedHonorClusterLine}</div>
        <div>{resolvedHonorSchoolLine}</div>
        <div>{resolvedHonorClassLine}</div>
      </div>

      {/* Main Title */}
      <div className="text-center my-3">
        <h3 className="font-['Moul','Hanuman',serif] font-normal text-[24.5px] text-[#173673] leading-snug">
          {resolvedHonorTitle}
        </h3>
        <div className="font-['Moul','Hanuman',serif] font-normal text-[15.5px] text-[#173673] mt-1.5">
          ឆ្នាំសិក្សា {resolvedHonorAcademicYear}
        </div>
      </div>

      {/* Pyramid 5 Students */}
      {activeHonorRows.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
          <Award className="w-8 h-8 text-amber-500/70" />
          <span>មិនទាន់មានទិន្នន័យសិស្សសម្រាប់បង្ហាញតារាងកិត្តិយសទេ</span>
        </div>
      ) : (
        <div
          style={{ gap: `${honorLiveRowGap}px` }}
          className={`flex flex-col items-center mt-5 ${honorLiveIsLaurel ? 'pb-12' : 'pb-9'}`}
        >
          {/* Row 1: Rank 1 Centered */}
          <div className="flex justify-center w-full">
            {renderHonorSlot(activeHonorRows[0], 'center', 0)}
          </div>

          {/* Row 2: Slot 2 & Slot 3 */}
          {(activeHonorRows[1] || activeHonorRows[2]) && (
            <div className="flex justify-between items-start w-full px-3 gap-5">
              {renderHonorSlot(activeHonorRows[1], 'left', 1)}
              {renderHonorSlot(activeHonorRows[2], 'right', 2)}
            </div>
          )}

          {/* Row 3: Slot 4 & Slot 5 */}
          {(activeHonorRows[3] || activeHonorRows[4]) && (
            <div className="flex justify-between items-start w-full px-3 gap-5">
              {renderHonorSlot(activeHonorRows[3], 'left', 3)}
              {renderHonorSlot(activeHonorRows[4], 'right', 4)}
            </div>
          )}
        </div>
      )}

      {/* Bottom Signatures */}
      <div className="flex justify-between items-start gap-6 mt-4 px-7 pb-5">
        {honorDocConfig.showDirectorBlock ? (
          <div className="relative isolate overflow-visible text-center min-w-[200px] pt-7">
            <div
              style={{ fontSize: `${honorDocConfig.footerFontSize}px` }}
              className="relative z-[2] font-['Moul','Hanuman',serif] font-normal"
            >
              {resolvedHonorDirectorLine1}
            </div>
            <div
              style={{ fontSize: `${honorDocConfig.footerFontSize}px` }}
              className="relative z-[2] font-['Moul','Hanuman',serif] font-normal mt-1"
            >
              {resolvedHonorDirectorTitle}
            </div>
            <PrincipalApprovalSlot
              reportType="honor"
              periodKey={approvalPeriodKey}
              periodLabel={periodSubtitleLabel}
              gapHeightPx={honorDocConfig.directorNameGapPx}
              stampSizePx={calcPrincipalStampSizePx({
                orientation: 'portrait',
                widthPx: 780,
                marginLeftMm: honorDocConfig.marginLeftMm,
                marginRightMm: honorDocConfig.marginRightMm,
              })}
              stampOffsetTopPx={Math.round(honorDocConfig.footerFontSize * 3.8 + 8)}
              stampScale={honorDocConfig.stampScale}
              stampOffsetX={honorDocConfig.stampOffsetX}
              stampOffsetY={honorDocConfig.stampOffsetY}
              principalSigScale={honorDocConfig.principalSigScale}
              principalSigOffsetX={honorDocConfig.principalSigOffsetX}
              principalSigOffsetY={honorDocConfig.principalSigOffsetY}
              hasDirectorName={Boolean(resolvedHonorDirectorName)}
            />
            {resolvedHonorDirectorName && (
              <div
                style={{
                  fontFamily: "'Khmer OS Muol Light','Moul','Hanuman',serif",
                  fontSize: `${honorDocConfig.footerFontSize + 1}px`,
                  position: 'relative',
                  left: `${honorDocConfig.directorNameOffsetX}px`,
                  color: '#dc2626',
                }}
                className="relative z-[2] font-normal"
              >
                {resolvedHonorDirectorName}
              </div>
            )}
          </div>
        ) : (
          <div />
        )}
        <div className="text-center min-w-[260px]">
          <div style={{ fontSize: `${honorDocConfig.footerFontSize}px` }}>
            {resolvedHonorLunarDate}
          </div>
          <div style={{ fontSize: `${honorDocConfig.footerFontSize}px` }} className="mt-0.5">
            {resolvedHonorSolarDate}
          </div>
          <div
            style={{ fontSize: `${honorDocConfig.footerFontSize}px` }}
            className="font-['Moul','Hanuman',serif] font-normal mt-1"
          >
            {resolvedHonorTeacherTitle}
          </div>
          <TeacherSignatureSlot
            signed={honorDocConfig.teacherSigned}
            reportType="honor"
            periodKey={approvalPeriodKey}
            onToggleSigned={(next) => {
              updateHonorDocConfig('teacherSigned', next);
              void syncTeacherSignature({
                reportType: 'honor',
                periodKey: approvalPeriodKey,
                periodLabel: periodSubtitleLabel,
                teacherSigned: next,
                teacherSignatureDataUrl: next
                  ? teacherProfile?.signatureDataUrl
                  : '',
              });
            }}
            gapHeightPx={honorDocConfig.teacherNameGapPx}
            sigScale={honorDocConfig.teacherSigScale}
            sigOffsetX={honorDocConfig.teacherSigOffsetX}
            sigOffsetY={honorDocConfig.teacherSigOffsetY}
          />
          {resolvedHonorTeacherName && (
            <div
              style={{
                fontSize: `${honorDocConfig.footerFontSize + 1}px`,
                position: 'relative',
                left: `${honorDocConfig.teacherNameOffsetX}px`,
              }}
              className="font-bold"
            >
              {resolvedHonorTeacherName}
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  );

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Top Sub-Header with Back + Export Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onChangeViewMode('reports-menu')}
            aria-label="ត្រឡប់ទៅរបាយការណ៍ពិន្ទុសិស្ស"
            className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-xs flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
              {isHonorView ? 'តារាងកិត្តិយស' : 'តារាងចំណាត់ថ្នាក់'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {periodSubtitleLabel} · {classDisplayLabel}
            </p>
          </div>
        </div>
      </div>

      {/* Unified Period & PDF Toolbar Card (Ranking Table & Honor Roll) */}
      <div className="surface-card rounded-2xl p-3.5 sm:p-4">
        <div className={`flex items-center gap-2 mb-2.5 ${isHonorView ? 'justify-end' : 'justify-between'}`}>
          {!isHonorView && (
            <label
              htmlFor="report-period-select"
              className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 leading-snug"
            >
              ជ្រើសរើស ប្រចាំខែ ឆមាស ឬ ប្រចាំឆ្នាំ
            </label>
          )}
          <div className="flex items-center gap-1.5 shrink-0">
            {!isPrincipalReviewMode && (
              <button
                type="button"
                onClick={() => setIsDocEditorOpen((v) => !v)}
                aria-expanded={isDocEditorOpen}
                className={`h-7 sm:h-8 px-2.5 sm:px-3 rounded-full border text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition-colors whitespace-nowrap cursor-pointer ${
                  isDocEditorOpen
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                    : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="sm:hidden">កែប្រែ</span>
                <span className="hidden sm:inline">កែប្រែឯកសារ</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleOpenPdfPreview()}
              disabled={pdfPreviewModal.loading}
              className="h-7 sm:h-8 px-2.5 sm:px-3.5 rounded-full border border-slate-700 dark:border-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer shrink-0"
            >
              {pdfPreviewModal.loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              <span className="sm:hidden">មើល/PDF</span>
              <span className="hidden sm:inline">មើល និងទាញយក PDF</span>
            </button>
          </div>
        </div>
        {isHonorView ? (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 max-w-2xl">
            <div className="min-w-0 space-y-1">
              <label
                htmlFor="report-period-select"
                className="block text-[11px] sm:text-xs font-bold text-slate-600 dark:text-slate-300 truncate px-0.5"
              >
                <span className="sm:hidden">ខែ ឆមាស ឬឆ្នាំ</span>
                <span className="hidden sm:inline">ជ្រើសរើសខែ ឆមាស ឬប្រចាំឆ្នាំ</span>
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-rose-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="report-period-select"
                  value={periodType === 'monthly' ? `monthly:${selectedMonth}` : periodType}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.startsWith('monthly:')) {
                      const m = Number(val.slice('monthly:'.length));
                      setPeriodType('monthly');
                      if (!Number.isNaN(m)) setSelectedMonth(m);
                    } else if (val === 'semester1' || val === 'semester2' || val === 'annual') {
                      setPeriodType(val);
                    }
                  }}
                  className="w-full h-10 pl-9 pr-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 appearance-none focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer truncate"
                >
                  <optgroup label="ប្រចាំខែ">
                    {monthOptions.map((opt) => (
                      <option key={opt.month} value={`monthly:${opt.month}`}>
                        ប្រចាំខែ {opt.label} ({toKhmerDigits(opt.year)}){opt.hasScores ? ' ✓' : ''}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="ឆមាស និងប្រចាំឆ្នាំ">
                    <option value="semester1">ប្រចាំឆមាសទី ១</option>
                    <option value="semester2">ប្រចាំឆមាសទី ២</option>
                    <option value="annual">ប្រចាំឆ្នាំ</option>
                  </optgroup>
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div className="min-w-0 space-y-1">
              <label
                htmlFor="honor-template-select"
                className="block text-[11px] sm:text-xs font-bold text-slate-600 dark:text-slate-300 truncate px-0.5"
              >
                ជ្រើសរើសគំរូ
              </label>
              <div className="relative">
                <LayoutTemplate className="w-4 h-4 text-amber-600 dark:text-amber-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="honor-template-select"
                  value={honorDocConfig.templateStyle}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (isHonorTemplateStyle(val)) {
                      updateHonorDocConfig('templateStyle', val);
                    }
                  }}
                  className="w-full h-10 pl-9 pr-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 appearance-none focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer truncate"
                >
                  {HONOR_TEMPLATE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>
        ) : (
          <div className="relative max-w-sm">
            <Calendar className="w-4 h-4 text-rose-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              id="report-period-select"
              value={periodType === 'monthly' ? `monthly:${selectedMonth}` : periodType}
              onChange={(e) => {
                const val = e.target.value;
                if (val.startsWith('monthly:')) {
                  const m = Number(val.slice('monthly:'.length));
                  setPeriodType('monthly');
                  if (!Number.isNaN(m)) setSelectedMonth(m);
                } else if (val === 'semester1' || val === 'semester2' || val === 'annual') {
                  setPeriodType(val);
                }
              }}
              className="w-full h-10 pl-9 pr-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 appearance-none focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
            >
              <optgroup label="ប្រចាំខែ">
                {monthOptions.map((opt) => (
                  <option key={opt.month} value={`monthly:${opt.month}`}>
                    ប្រចាំខែ {opt.label} ({toKhmerDigits(opt.year)}){opt.hasScores ? ' ✓' : ''}
                  </option>
                ))}
              </optgroup>
              <optgroup label="ឆមាស និងប្រចាំឆ្នាំ">
                <option value="semester1">ប្រចាំឆមាសទី ១</option>
                <option value="semester2">ប្រចាំឆមាសទី ២</option>
                <option value="annual">ប្រចាំឆ្នាំ</option>
              </optgroup>
            </select>
            <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        )}
      </div>

      {/* ==================== OFFICIAL SHEET PREVIEW ==================== */}
      <div
        className={
          isDocEditorOpen
            ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_380px] lg:gap-4 lg:items-start'
            : ''
        }
      >
        {/* Left / Main Sheet */}
        <div
          className={`${
            isHonorView
              ? 'bg-slate-100/80 dark:bg-slate-900/50'
              : 'bg-slate-100/80 dark:bg-slate-900/50'
          } text-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-700 shadow-sm overflow-hidden min-w-0`}
        >
          <div className="p-2 sm:p-4">
            <ScaledRankingSheet>
              <div className="w-[780px] bg-white rounded-xl shadow-xs overflow-hidden">
                {isHonorView ? honorSheetPaper : rankingSheetPaper}
              </div>
            </ScaledRankingSheet>
          </div>
        </div>

        {/* Desktop Right-Side Editor Card */}
        {isDocEditorOpen && (
          <aside className="hidden lg:flex lg:flex-col surface-card rounded-2xl border border-slate-200/90 dark:border-slate-700 shadow-sm lg:sticky lg:top-4 max-h-[calc(100dvh-2rem)] overflow-hidden">
            <div className="px-3.5 pt-3.5 pb-2.5 border-b border-slate-200/80 dark:border-slate-700/80 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    កែប្រែឯកសារ
                  </h3>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={isHonorView ? resetHonorDocConfig : resetDocConfig}
                    className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>លំនាំដើម</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsDocEditorOpen(false)}
                    aria-label="បិទផ្ទាំងកែប្រែ"
                    className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {docEditorTabsBar}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-3.5">
              {isHonorView ? honorEditorContent : docEditorContent}
            </div>
          </aside>
        )}

        {/* Mobile Split View: Top Shrunken Live Preview + Bottom Half-Screen Popup Editor */}
        {isDocEditorOpen &&
          typeof document !== 'undefined' &&
          createPortal(
            <div className="lg:hidden fixed inset-0 z-[110] flex flex-col bg-slate-100 dark:bg-slate-950">
              {/* Compact Top Bar */}
              <div className="h-11 px-3 flex items-center justify-between gap-2 bg-white/95 dark:bg-slate-900/95 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    មើលឯកសារផ្ទាល់
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleOpenPdfPreview()}
                    disabled={pdfPreviewModal.loading}
                    className="h-7 px-2.5 rounded-full border border-slate-700 dark:border-slate-300 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {pdfPreviewModal.loading ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <FileText className="w-3 h-3" />
                    )}
                    <span>មើល/PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsDocEditorOpen(false)}
                    className="h-7 px-2.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>រួចរាល់</span>
                  </button>
                </div>
              </div>

              {/* Top Half: Shrunken Live A4 Sheet Preview */}
              <div className="flex-1 min-h-0 overflow-y-auto p-2.5">
                <ScaledRankingSheet>
                  {isHonorView ? honorSheetPaper : rankingSheetPaper}
                </ScaledRankingSheet>
              </div>

              {/* Bottom Half: Popup Editor Card */}
              <div className="h-[50dvh] shrink-0 bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200/90 dark:border-slate-700 shadow-[0_-12px_36px_rgba(15,23,42,0.18)] flex flex-col overflow-hidden">
                <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600 mx-auto mt-2 mb-1 shrink-0" />
                <div className="px-3.5 pb-2 space-y-2 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      កែប្រែឯកសារ
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={isHonorView ? resetHonorDocConfig : resetDocConfig}
                        className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>លំនាំដើម</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsDocEditorOpen(false)}
                        aria-label="បិទផ្ទាំងកែប្រែ"
                        className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {docEditorTabsBar}
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-2.5 pb-6">
                  {isHonorView ? honorEditorContent : docEditorContent}
                </div>
              </div>
            </div>,
            document.body
          )}
      </div>

      {/* PDF Preview & Download Modal */}
      {pdfPreviewModal.open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex flex-col bg-[#0f172a]/95 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ranking-pdf-preview-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setPdfPreviewModal((prev) => {
                  if (prev.blobUrl) URL.revokeObjectURL(prev.blobUrl);
                  return { ...prev, open: false, blobUrl: null };
                });
              }
            }}
          >
            {/* Top Modal Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 shrink-0">
              <div className="min-w-0">
                <h3
                  id="ranking-pdf-preview-title"
                  className="text-base sm:text-lg font-bold text-white truncate"
                >
                  {pdfPreviewModal.title}
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 mt-0.5">
                  <span>
                    A4 បញ្ឈរ ·{' '}
                    {pdfPreviewModal.pageDataUrls.length > 0
                      ? `${toKhmerDigits(pdfPreviewModal.pageDataUrls.length)} ទំព័រ`
                      : 'កំពុងរៀបចំ'}
                  </span>
                  {pdfPreviewModal.downloaded && (
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>បានរក្សាទុករួចរាល់</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={
                    pdfPreviewModal.loading || pdfPreviewModal.pageDataUrls.length === 0
                  }
                  onClick={handlePrintRankingPdf}
                  className="h-9 sm:h-10 px-3.5 sm:px-4 rounded-full border border-slate-500/80 bg-transparent hover:bg-white/10 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>បោះពុម្ព</span>
                </button>

                <button
                  type="button"
                  disabled={!pdfPreviewModal.blob || pdfPreviewModal.loading}
                  onClick={() => void handleDownloadFromPreviewModal()}
                  className="h-9 sm:h-10 px-4 sm:px-5 rounded-full bg-white hover:bg-slate-100 text-slate-900 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>ទាញយក PDF</span>
                </button>

                {isIosDevice() && pdfPreviewModal.blobUrl && !pdfPreviewModal.loading && (
                  <a
                    href={pdfPreviewModal.blobUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    {...(!isIosThirdPartyBrowser()
                      ? { download: pdfPreviewModal.filename }
                      : {})}
                    className="h-9 sm:h-10 px-3.5 rounded-full border border-sky-400/70 bg-sky-500/20 hover:bg-sky-500/30 text-sky-100 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>បើកមើល</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setPdfPreviewModal((prev) => {
                      if (prev.blobUrl) URL.revokeObjectURL(prev.blobUrl);
                      return { ...prev, open: false, blobUrl: null };
                    })
                  }
                  aria-label="បិទផ្ទាំងមើល PDF"
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-slate-700/80 hover:bg-slate-600 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {pdfPreviewModal.showDirectLinkNotice && pdfPreviewModal.blobUrl && (
              <div className="mx-4 sm:mx-6 mb-2 rounded-xl border border-sky-400/50 bg-sky-950/80 px-4 py-2.5 text-xs text-sky-100 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <span>
                  បើកម្មវិធីរុករកលើ iPhone មិនទាញយកស្វ័យប្រវត្តិ សូមចុច «បើកមើល» ដើម្បីរក្សាទុក PDF ទៅក្នុង Files។
                </span>
                <a
                  href={pdfPreviewModal.blobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1 rounded-full bg-white text-slate-900 font-bold inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>បើកមើល PDF</span>
                </a>
              </div>
            )}

            {/* Center Scrollable Portrait A4 Paper View */}
            <div
              className="flex-1 overflow-y-auto px-3 sm:px-6 pb-8 pt-1 space-y-6"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setPdfPreviewModal((prev) => {
                    if (prev.blobUrl) URL.revokeObjectURL(prev.blobUrl);
                    return { ...prev, open: false, blobUrl: null };
                  });
                }
              }}
            >
              {pdfPreviewModal.loading ? (
                <div className="min-h-[420px] flex flex-col items-center justify-center gap-3 text-slate-200">
                  <Loader2 className="w-9 h-9 animate-spin text-white" />
                  <span className="text-xs sm:text-sm font-semibold">
                    កំពុងរៀបចំទំព័រ PDF សន្លឹកបញ្ឈរ...
                  </span>
                </div>
              ) : pdfPreviewModal.error ? (
                <div className="max-w-lg mx-auto mt-12 rounded-xl border border-rose-500/50 bg-rose-950/80 p-4 text-xs sm:text-sm text-rose-200 text-center">
                  {pdfPreviewModal.error}
                </div>
              ) : (
                pdfPreviewModal.pageDataUrls.map((src, pageIdx) => {
                  const previewTopMm = pdfPreviewModal.marginsMm?.top ?? 7;
                  const previewRightMm = pdfPreviewModal.marginsMm?.right ?? 7;
                  const previewBottomMm = pdfPreviewModal.marginsMm?.bottom ?? 7;
                  const previewLeftMm = pdfPreviewModal.marginsMm?.left ?? 7;
                  return (
                    <div key={`pdf-page-${pageIdx}`} className="space-y-3">
                      <div className="max-w-[740px] mx-auto w-full">
                        <div
                          style={{
                            aspectRatio: '210 / 297',
                            paddingTop: `${(previewTopMm / 210) * 100}%`,
                            paddingRight: `${(previewRightMm / 210) * 100}%`,
                            paddingBottom: `${(previewBottomMm / 210) * 100}%`,
                            paddingLeft: `${(previewLeftMm / 210) * 100}%`,
                          }}
                          className="w-full bg-white rounded-xl shadow-2xl overflow-hidden"
                        >
                          <img
                            src={src}
                            alt={`${pdfPreviewModal.title} - ទំព័រ ${pageIdx + 1}`}
                            className="w-full h-auto max-h-full object-contain mx-auto block"
                          />
                        </div>
                      </div>
                      <div className="text-center text-xs font-semibold text-slate-300">
                        {toKhmerDigits(pageIdx + 1)} /{' '}
                        {toKhmerDigits(pdfPreviewModal.pageDataUrls.length)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
