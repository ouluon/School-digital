import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Printer,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  ClassSettings,
  DOMAIN_GRADES,
  DomainGradesByTerm,
  KHMER_MONTHS,
  MonthlyScoresByMonth,
  RemarksMap,
  ScoreMap,
  Student,
  getMonthlyScoresMonthYear,
  getResolvedMonthlySubjectGroups,
  getResolvedSemesterExamSubjects,
} from '../types/gradebook';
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
  isIosDevice,
  isIosThirdPartyBrowser,
  shareFileViaNativeSheet,
  triggerExcelDownload,
} from '../services/excelExport';
import { useCloudDocConfigSync } from '../hooks/useCloudDocConfigSync';

export type ScoreSheetPeriodType = 'monthly' | 'semester1' | 'semester2';

interface ScoreSheetReportViewProps {
  onBack: () => void;
  settings: ClassSettings;
  students: Student[];
  monthlyScoresByMonth: MonthlyScoresByMonth;
  semester1Scores: ScoreMap;
  semester2Scores: ScoreMap;
  annualScores: ScoreMap;
  domainGradesByTerm?: DomainGradesByTerm;
  remarks: RemarksMap;
  teacherDisplayName?: string;
  userId?: string | null;
}

interface ScoreSheetDocConfig extends SignatureStampAdjustValues {
  rowPaddingY: number;
  headerHeightPx: number;
  tableFontSize: number;
  headerBgMode: 'white' | 'tinted';
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  customTitle: string;
  customAcademicYear: string;
  customDistrictLine: string;
  customOfficeLine: string;
  customSchoolLine: string;
  customClassLine: string;
  customLunarDate: string;
  customSolarDate: string;
  showDistribution: boolean;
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

const STORAGE_KEY = 'khmer_classbook_score_sheet_doc_config_v1';
const SHEET_WIDTH_PX = 1120;
const ACADEMIC_MONTH_ORDER = [11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const DEFAULT_CONFIG: ScoreSheetDocConfig = {
  rowPaddingY: 4,
  headerHeightPx: 92,
  tableFontSize: 10.5,
  headerBgMode: 'white',
  marginTopMm: 8,
  marginBottomMm: 8,
  marginLeftMm: 7,
  marginRightMm: 7,
  customTitle: '',
  customAcademicYear: '',
  customDistrictLine: '',
  customOfficeLine: '',
  customSchoolLine: '',
  customClassLine: '',
  customLunarDate: '',
  customSolarDate: '',
  showDistribution: true,
  showDirectorBlock: true,
  directorLine1: 'បានឃើញ និងឯកភាព',
  directorTitle: 'នាយកសាលា',
  directorName: '',
  teacherTitle: 'គ្រូបន្ទុកថ្នាក់',
  customTeacherName: '',
  directorNameGapPx: 40,
  directorNameOffsetX: 0,
  teacherNameGapPx: 40,
  teacherNameOffsetX: 0,
  teacherSigned: false,
  footerFontSize: 12,
  ...DEFAULT_SIGNATURE_STAMP_ADJUST,
};

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function normalizeScoreSheetConfig(
  parsed: Partial<ScoreSheetDocConfig>
): ScoreSheetDocConfig {
  return {
    rowPaddingY: clampNum(parsed.rowPaddingY, 2, 12, DEFAULT_CONFIG.rowPaddingY),
    headerHeightPx: clampNum(parsed.headerHeightPx, 68, 130, DEFAULT_CONFIG.headerHeightPx),
    tableFontSize: clampNum(parsed.tableFontSize, 8, 13, DEFAULT_CONFIG.tableFontSize),
    headerBgMode: parsed.headerBgMode === 'tinted' ? 'tinted' : 'white',
    marginTopMm: clampNum(parsed.marginTopMm, 3, 22, DEFAULT_CONFIG.marginTopMm),
    marginBottomMm: clampNum(parsed.marginBottomMm, 3, 22, DEFAULT_CONFIG.marginBottomMm),
    marginLeftMm: clampNum(parsed.marginLeftMm, 3, 22, DEFAULT_CONFIG.marginLeftMm),
    marginRightMm: clampNum(parsed.marginRightMm, 3, 22, DEFAULT_CONFIG.marginRightMm),
    customTitle: typeof parsed.customTitle === 'string' ? parsed.customTitle : '',
    customAcademicYear:
      typeof parsed.customAcademicYear === 'string' ? parsed.customAcademicYear : '',
    customDistrictLine:
      typeof parsed.customDistrictLine === 'string' ? parsed.customDistrictLine : '',
    customOfficeLine:
      typeof parsed.customOfficeLine === 'string' ? parsed.customOfficeLine : '',
    customSchoolLine:
      typeof parsed.customSchoolLine === 'string' ? parsed.customSchoolLine : '',
    customClassLine: typeof parsed.customClassLine === 'string' ? parsed.customClassLine : '',
    customLunarDate: typeof parsed.customLunarDate === 'string' ? parsed.customLunarDate : '',
    customSolarDate: typeof parsed.customSolarDate === 'string' ? parsed.customSolarDate : '',
    showDistribution:
      typeof parsed.showDistribution === 'boolean'
        ? parsed.showDistribution
        : DEFAULT_CONFIG.showDistribution,
    showDirectorBlock:
      typeof parsed.showDirectorBlock === 'boolean'
        ? parsed.showDirectorBlock
        : DEFAULT_CONFIG.showDirectorBlock,
    directorLine1:
      typeof parsed.directorLine1 === 'string'
        ? parsed.directorLine1
        : DEFAULT_CONFIG.directorLine1,
    directorTitle:
      typeof parsed.directorTitle === 'string'
        ? parsed.directorTitle
        : DEFAULT_CONFIG.directorTitle,
    directorName: typeof parsed.directorName === 'string' ? parsed.directorName : '',
    teacherTitle:
      typeof parsed.teacherTitle === 'string'
        ? parsed.teacherTitle
        : DEFAULT_CONFIG.teacherTitle,
    customTeacherName:
      typeof parsed.customTeacherName === 'string' ? parsed.customTeacherName : '',
    directorNameGapPx: clampNum(
      parsed.directorNameGapPx,
      8,
      110,
      DEFAULT_CONFIG.directorNameGapPx
    ),
    directorNameOffsetX: clampNum(
      parsed.directorNameOffsetX,
      -100,
      100,
      DEFAULT_CONFIG.directorNameOffsetX
    ),
    teacherNameGapPx: clampNum(
      parsed.teacherNameGapPx,
      8,
      110,
      DEFAULT_CONFIG.teacherNameGapPx
    ),
    teacherNameOffsetX: clampNum(
      parsed.teacherNameOffsetX,
      -100,
      100,
      DEFAULT_CONFIG.teacherNameOffsetX
    ),
    teacherSigned:
      typeof parsed.teacherSigned === 'boolean'
        ? parsed.teacherSigned
        : DEFAULT_CONFIG.teacherSigned,
    footerFontSize: clampNum(parsed.footerFontSize, 10, 15, DEFAULT_CONFIG.footerFontSize),
    ...normalizeSignatureStampAdjust(parsed),
  };
}

function loadConfig(): ScoreSheetDocConfig {
  if (typeof window === 'undefined') return DEFAULT_CONFIG;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    return normalizeScoreSheetConfig(JSON.parse(raw) as Partial<ScoreSheetDocConfig>);
  } catch {
    return DEFAULT_CONFIG;
  }
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatScoreCell(val: number | undefined, mode: 'monthly' | 'semester'): string {
  if (typeof val !== 'number' || Number.isNaN(val)) return '';
  if (mode === 'semester' && Number.isInteger(val) && val === 10) return '10';
  return val.toFixed(2);
}

interface DistributionBand {
  label: string;
  count: number;
  femaleCount: number;
  percent: number;
}

function computeDistributionBands(
  students: Student[],
  getAverage: (studentId: string) => number,
  maxScore: 10 | 100
): DistributionBand[] {
  const total = students.length;
  const scale = maxScore === 100 ? 10 : 1;
  const defs: Array<{ label: string; match: (avg: number) => boolean }> =
    maxScore === 100
      ? [
          { label: '50.00 - 64.99', match: (v) => v >= 50 && v < 65 },
          { label: '65.00 - 79.99', match: (v) => v >= 65 && v < 80 },
          { label: '80.00 - 94.99', match: (v) => v >= 80 && v < 95 },
          { label: '95.00 - 100.00', match: (v) => v >= 95 },
          { label: 'ក្រោម 50.00', match: (v) => v < 50 },
        ]
      : [
          { label: '5.00 - 6.49', match: (v) => v >= 5 * scale && v < 6.5 * scale },
          { label: '6.50 - 7.99', match: (v) => v >= 6.5 * scale && v < 8 * scale },
          { label: '8.00 - 9.49', match: (v) => v >= 8 * scale && v < 9.5 * scale },
          { label: '9.50 - 10.00', match: (v) => v >= 9.5 * scale },
          { label: 'ក្រោម 5.00', match: (v) => v < 5 * scale },
        ];

  return defs.map((def) => {
    let count = 0;
    let femaleCount = 0;
    for (const stu of students) {
      const avg = getAverage(stu.id);
      if (def.match(avg)) {
        count++;
        if (stu.gender === 'ស្រី') femaleCount++;
      }
    }
    const percent = total > 0 ? Math.round((count * 100) / total) : 0;
    return { label: def.label, count, femaleCount, percent };
  });
}

const ScaledLandscapeSheet: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [contentHeight, setContentHeight] = useState(760);

  useEffect(() => {
    const update = () => {
      if (containerRef.current) {
        const w = containerRef.current.clientWidth;
        if (w > 0) {
          setScale(Math.min(1, w / SHEET_WIDTH_PX));
        }
      }
      if (contentRef.current) {
        const h = contentRef.current.offsetHeight;
        if (h > 0) setContentHeight(h);
      }
    };
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (ro) {
      if (containerRef.current) ro.observe(containerRef.current);
      if (contentRef.current) ro.observe(contentRef.current);
    }
    window.addEventListener('resize', update);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <div ref={containerRef} className="w-full overflow-hidden">
      <div
        style={{
          height: `${Math.ceil(contentHeight * scale)}px`,
          width: `${Math.ceil(SHEET_WIDTH_PX * scale)}px`,
        }}
        className="relative mx-auto"
      >
        <div
          ref={contentRef}
          style={{
            width: `${SHEET_WIDTH_PX}px`,
            transform: `scale(${scale})`,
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

/** Rotates Khmer text -90deg safely (avoids html2canvas writing-mode ligature bugs). */
const VerticalHeaderText: React.FC<{
  label: string;
  heightPx: number;
  fontSizePx: number;
  bold?: boolean;
  colorClass?: string;
}> = ({ label, heightPx, fontSizePx, bold = false, colorClass = '' }) => {
  return (
    <div
      style={{ height: `${heightPx}px` }}
      className="w-full flex items-center justify-center overflow-hidden"
    >
      <span
        style={{
          transform: 'rotate(-90deg)',
          transformOrigin: 'center center',
          width: `${Math.max(46, heightPx - 6)}px`,
          flexShrink: 0,
          fontSize: `${fontSizePx}px`,
          lineHeight: 1.25,
          textAlign: 'center',
          display: 'inline-block',
        }}
        className={`${bold ? 'font-bold' : 'font-normal'} ${colorClass}`}
      >
        {label}
      </span>
    </div>
  );
};

function buildVerticalHeaderHtml(
  label: string,
  heightPx: number,
  fontSizePx: number,
  extraStyle = ''
): string {
  const innerWidth = Math.max(46, heightPx - 6);
  const weight = /font-weight\s*:\s*700|bold/i.test(extraStyle) ? '700' : '400';
  const colorMatch = extraStyle.match(/color\s*:\s*([^;]+)/i);
  const color = colorMatch ? colorMatch[1].trim() : '#0f172a';
  return `<div data-pdf-vertical="1" data-label="${escapeHtml(label)}" data-font-size="${fontSizePx}" data-font-weight="${weight}" data-color="${escapeHtml(color)}" style="width:100%;height:${heightPx}px;display:flex;align-items:center;justify-content:center;overflow:hidden;">
    <span style="transform:rotate(-90deg);transform-origin:center center;width:${innerWidth}px;flex-shrink:0;font-size:${fontSizePx}px;line-height:1.25;text-align:center;display:inline-block;${extraStyle}">${escapeHtml(
    label
  )}</span>
  </div>`;
}

function buildCurlyBraceSvg(heightPx: number): string {
  const h = Math.max(76, heightPx);
  const mid = h / 2;
  return `<svg width="14" height="${h}" viewBox="0 0 14 ${h}" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block;flex-shrink:0;">
    <path d="M12 2 C7 2, 7 8, 7 15 L7 ${mid - 7} C7 ${mid - 2.5}, 4.5 ${mid}, 2 ${mid} C4.5 ${mid}, 7 ${mid + 2.5}, 7 ${mid + 7} L7 ${h - 15} C7 ${h - 8}, 7 ${h - 2}, 12 ${h - 2}" stroke="#0f172a" stroke-width="1.25" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

export const ScoreSheetReportView: React.FC<ScoreSheetReportViewProps> = ({
  onBack,
  settings,
  students,
  monthlyScoresByMonth,
  semester1Scores,
  semester2Scores,
  annualScores,
  domainGradesByTerm = {},
  remarks,
  teacherDisplayName,
  userId,
}) => {
  const { profile: teacherProfile } = useUserProfileContext();
  const {
    getApproval,
    syncTeacherSignature,
    isPrincipalReviewMode,
    initialPeriodType,
    initialMonth,
  } = useReportApprovalContext();
  const defaultMonthly = getMonthlyScoresMonthYear(settings);
  const [periodType, setPeriodType] = useState<ScoreSheetPeriodType>(
    initialPeriodType === 'semester1' || initialPeriodType === 'semester2'
      ? initialPeriodType
      : 'monthly'
  );
  const [selectedMonth, setSelectedMonth] = useState<number>(
    initialMonth ?? defaultMonthly.month
  );
  const [docConfig, setDocConfig] = useState<ScoreSheetDocConfig>(() =>
    isPrincipalReviewMode ? { ...DEFAULT_CONFIG } : loadConfig()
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
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(docConfig));
    } catch {
      // Ignore storage quota errors
    }
  }, [docConfig, isPrincipalReviewMode]);

  useCloudDocConfigSync<ScoreSheetDocConfig>({
    userId,
    configId: 'score_sheet',
    config: docConfig,
    defaultConfig: DEFAULT_CONFIG,
    enabled: Boolean(userId),
    readOnly: isPrincipalReviewMode,
    normalize: normalizeScoreSheetConfig,
    onApplyRemote: setDocConfig,
  });

  useEffect(() => {
    if (initialMonth !== undefined) {
      setSelectedMonth(initialMonth);
      return;
    }
    setSelectedMonth(defaultMonthly.month);
  }, [defaultMonthly.month, initialMonth]);

  useEffect(() => {
    return () => {
      if (pdfPreviewModal.blobUrl) URL.revokeObjectURL(pdfPreviewModal.blobUrl);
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

  const updateDocConfig = <K extends keyof ScoreSheetDocConfig>(
    key: K,
    value: ScoreSheetDocConfig[K]
  ) => {
    setDocConfig((prev) => ({ ...prev, [key]: value }));
  };

  const resetDocConfig = () => setDocConfig(DEFAULT_CONFIG);

  const rawClassName = settings.className?.trim() || '';
  const defaultClassLabel = rawClassName
    ? rawClassName.startsWith('ថ្នាក់')
      ? toKhmerDigits(rawClassName)
      : `ថ្នាក់ទី ${toKhmerDigits(rawClassName)}`
    : 'ថ្នាក់ទី ........';

  const defaultDistrictLine =
    settings.districtAdmin?.trim() || 'រដ្ឋបាលស្រុក........................';
  const defaultOfficeLine =
    settings.educationOffice?.trim() || 'ការិយាល័យអប់រំ យុវជន និងកីឡា........................';
  const defaultSchoolLine =
    settings.schoolName?.trim() || 'សាលាបឋមសិក្សា ........................';
  const baseTeacherName = teacherDisplayName?.trim() || settings.teacherName?.trim() || '';

  const khmerOfficialDate = useMemo(() => formatKhmerOfficialDate(new Date()), []);
  const shortSchoolName = getShortSchoolLocationName(settings.schoolName);
  const defaultSolarLine = shortSchoolName
    ? `${shortSchoolName}, ${khmerOfficialDate.solarLine}`
    : khmerOfficialDate.solarLine;

  const selectedMonthLabel =
    KHMER_MONTHS.find((m) => m.value === selectedMonth)?.label || `${selectedMonth}`;
  const academicYearKhmer = toKhmerDigits(settings.academicYear);

  const defaultTitle =
    periodType === 'monthly'
      ? `តារាងស្រង់ពិន្ទុប្រចាំខែ ${selectedMonthLabel}`
      : periodType === 'semester1'
      ? 'តារាងស្រង់ពិន្ទុប្រចាំឆមាសទី១'
      : 'តារាងស្រង់ពិន្ទុប្រចាំឆមាសទី២ និងប្រចាំឆ្នាំ';

  const periodSubtitleLabel =
    periodType === 'monthly'
      ? `ប្រចាំខែ ${selectedMonthLabel}`
      : periodType === 'semester1'
      ? 'ប្រចាំឆមាសទី១'
      : 'ប្រចាំឆមាសទី២ និងប្រចាំឆ្នាំ';

  const resolvedTitle = docConfig.customTitle.trim() || defaultTitle;
  const resolvedAcademicYear = docConfig.customAcademicYear.trim() || academicYearKhmer;
  const resolvedDistrictLine = docConfig.customDistrictLine.trim() || defaultDistrictLine;
  const resolvedOfficeLine = docConfig.customOfficeLine.trim() || defaultOfficeLine;
  const resolvedSchoolLine = docConfig.customSchoolLine.trim() || defaultSchoolLine;
  const resolvedClassLine = docConfig.customClassLine.trim() || defaultClassLabel;
  const resolvedLunarDate = docConfig.customLunarDate.trim() || khmerOfficialDate.lunarLine;
  const resolvedSolarDate =
    getShortSchoolLocationName(docConfig.customSolarDate) || defaultSolarLine;
  const resolvedDirectorLine1 = docConfig.directorLine1.trim() || 'បានឃើញ និងឯកភាព';
  const resolvedDirectorTitle = docConfig.directorTitle.trim() || 'នាយកសាលា';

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

  const scoreSheetApproval = getApproval('score_sheet', approvalPeriodKey);
  const resolvedDirectorName = docConfig.directorName.trim();
  const resolvedTeacherTitle = docConfig.teacherTitle.trim() || 'គ្រូបន្ទុកថ្នាក់';
  const resolvedSignTeacherName = docConfig.customTeacherName.trim() || baseTeacherName;

  const totalStudents = students.length;
  const femaleStudents = useMemo(
    () => students.filter((s) => s.gender === 'ស្រី').length,
    [students]
  );
  const maleStudents = Math.max(0, totalStudents - femaleStudents);
  const passThreshold = settings.maxScore === 100 ? 50 : 5;

  const monthOptions = useMemo(() => {
    return ACADEMIC_MONTH_ORDER.map((m) => {
      const label = KHMER_MONTHS.find((km) => km.value === m)?.label || `${m}`;
      const calYear = getCalendarYearForAcademicMonth(settings.academicYear, m, settings.year);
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

  // Subject groups for Monthly template (academic only, matching official PDF 1)
  const monthlySubjectGroups = useMemo(
    () => getResolvedMonthlySubjectGroups(settings).filter((g) => !g.isCompetencyGroup),
    [settings]
  );
  const monthlyLeafSubjects = useMemo(
    () => monthlySubjectGroups.flatMap((g) => g.subjects),
    [monthlySubjectGroups]
  );

  // Semester exam subjects (matching official PDF 2 & 3)
  const semesterExamSubjects = useMemo(
    () => getResolvedSemesterExamSubjects(settings),
    [settings]
  );

  // Monthly calculations
  const monthlyData = useMemo(() => {
    const targetYear = getCalendarYearForAcademicMonth(
      settings.academicYear,
      selectedMonth,
      settings.year
    );
    const scoreMap = monthlyScoresByMonth[`${targetYear}-${selectedMonth}`] || {};
    const results = computeMonthlyResults(students, scoreMap, settings.maxScore);
    const distribution = computeDistributionBands(
      students,
      (id) => results[id]?.average ?? 0,
      settings.maxScore
    );
    return { scoreMap, results, distribution };
  }, [students, monthlyScoresByMonth, settings.academicYear, settings.year, settings.maxScore, selectedMonth]);

  // Semester 1, Semester 2, and Annual calculations
  const semesterData = useMemo(() => {
    const { results: sem1CombinedMonthly } = computeCombinedMonthlyResults(
      students,
      monthlyScoresByMonth,
      settings.academicYear,
      settings.year,
      settings.semester1Months,
      settings.maxScore
    );
    const sem1Results = computeSemesterResults(
      students,
      semester1Scores,
      sem1CombinedMonthly,
      settings.maxScore
    );
    const { results: sem2CombinedMonthly } = computeCombinedMonthlyResults(
      students,
      monthlyScoresByMonth,
      settings.academicYear,
      settings.year,
      settings.semester2Months,
      settings.maxScore
    );
    const sem2Results = computeSemesterResults(
      students,
      semester2Scores,
      sem2CombinedMonthly,
      settings.maxScore
    );
    const annualResults = computeAnnualResults(
      students,
      sem1Results,
      sem2Results,
      annualScores,
      settings.maxScore
    );

    const sem1Distribution = computeDistributionBands(
      students,
      (id) => sem1Results[id]?.semesterAverage ?? 0,
      settings.maxScore
    );
    const annualDistribution = computeDistributionBands(
      students,
      (id) => annualResults[id]?.annualAverage ?? 0,
      settings.maxScore
    );

    return {
      sem1Results,
      sem2Results,
      annualResults,
      sem1Distribution,
      annualDistribution,
      sem1Domains: domainGradesByTerm['1'] || {},
      sem2Domains: domainGradesByTerm['2'] || {},
      annualDomains: domainGradesByTerm['annual'] || {},
    };
  }, [
    students,
    monthlyScoresByMonth,
    semester1Scores,
    semester2Scores,
    annualScores,
    domainGradesByTerm,
    settings.academicYear,
    settings.year,
    settings.semester1Months,
    settings.semester2Months,
    settings.maxScore,
  ]);

  const activeDistribution =
    periodType === 'monthly'
      ? monthlyData.distribution
      : periodType === 'semester1'
      ? semesterData.sem1Distribution
      : semesterData.annualDistribution;

  const headerBgHex = docConfig.headerBgMode === 'tinted' ? '#f8fafc' : '#ffffff';
  const thFontPx = Math.max(7.5, Number((docConfig.tableFontSize - 1).toFixed(1)));
  const groupFontPx = Math.max(8.5, Number((docConfig.tableFontSize - 0.5).toFixed(1)));
  const tdFontPx = docConfig.tableFontSize;
  const padY = docConfig.rowPaddingY;
  const vhPx = docConfig.headerHeightPx;

  const buildExportHtml = (): string => {
    const wrapThText = (label: string, _sizePx?: number, _isMoul?: boolean) => label;

    const thCell = (content: string, extraStyle = '') =>
      `<th style="border:1px solid #000000;background:${headerBgHex};padding:3px 2px;text-align:center;vertical-align:middle;font-size:${thFontPx}px;line-height:1.35;${extraStyle}">${content}</th>`;

    const tdCell = (content: string, extraStyle = '') =>
      `<td style="border:1px solid #000000;padding:${padY}px 2px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;${extraStyle}">${content}</td>`;

    const nameTdCell = (name: string) =>
      `<td style="border:1px solid #000000;padding:${padY}px 5px;text-align:left;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;white-space:nowrap;">${escapeHtml(
        name
      )}</td>`;

    const remarkTdCell = (text: string) =>
      `<td style="border:1px solid #000000;padding:${padY}px 3px;text-align:left;vertical-align:middle;font-size:${Math.max(
        8.5,
        tdFontPx - 1.5
      )}px;line-height:1.35;overflow-wrap:break-word;">${escapeHtml(text)}</td>`;

    let tableInnerHtml = '';

    if (periodType === 'monthly') {
      const colWidths = [
        `<col style="width:30px;" />`,
        `<col style="width:125px;" />`,
        `<col style="width:34px;" />`,
        ...monthlyLeafSubjects.map(() => `<col />`),
        `<col style="width:42px;" />`,
        `<col style="width:42px;" />`,
        `<col style="width:36px;" />`,
        `<col style="width:30px;" />`,
        `<col style="width:52px;" />`,
      ].join('');

      const row1Groups = monthlySubjectGroups
        .map((grp) => {
          if (grp.standalone || grp.subjects.length === 1) {
            return thCell(
              buildVerticalHeaderHtml(grp.label, vhPx + 24, thFontPx),
              'vertical-align:middle;'
            ).replace('<th ', '<th rowspan="2" ');
          }
          return thCell(
            wrapThText(escapeHtml(grp.label), groupFontPx),
            `font-size:${groupFontPx}px;font-weight:700;padding:5px 2px;`
          ).replace('<th ', `<th colspan="${grp.subjects.length}" `);
        })
        .join('');

      const row2Subs = monthlySubjectGroups
        .filter((grp) => !(grp.standalone || grp.subjects.length === 1))
        .flatMap((grp) => grp.subjects)
        .map((sub) => thCell(buildVerticalHeaderHtml(sub.label, vhPx, thFontPx)))
        .join('');

      const rowsHtml =
        students.length === 0
          ? `<tr><td colspan="${monthlyLeafSubjects.length + 8}" style="border:1px solid #000000;padding:18px;text-align:center;font-size:12px;color:#64748b;">មិនទាន់មានទិន្នន័យសិស្សទេ</td></tr>`
          : students
              .map((stu, idx) => {
                const stuScores = monthlyData.scoreMap[stu.id] || {};
                const res = monthlyData.results[stu.id];
                const avg = res?.average ?? 0;
                const passed = avg >= passThreshold;
                const grade = res?.grade ?? 'F';
                const totalStr = (res?.total ?? 0).toFixed(2);
                const subCells = monthlyLeafSubjects
                  .map((sub) => tdCell(formatScoreCell(stuScores[sub.key], 'monthly')))
                  .join('');
                return `<tr>
                  ${tdCell(String(idx + 1))}
                  ${nameTdCell(stu.name)}
                  ${tdCell(escapeHtml(stu.gender))}
                  ${subCells}
                  ${tdCell(totalStr)}
                  ${tdCell(avg.toFixed(2), `font-weight:700;color:${passed ? '#0f172a' : '#dc2626'};`)}
                  ${tdCell(String(res?.rank ?? 1), 'font-weight:700;color:#dc2626;')}
                  ${tdCell(escapeHtml(grade), `font-weight:700;color:${grade === 'F' ? '#dc2626' : '#0f172a'};`)}
                  ${remarkTdCell(remarks[stu.id] || '')}
                </tr>`;
              })
              .join('');

      tableInnerHtml = `
        <table style="width:100%;table-layout:fixed;border-collapse:collapse;">
          <colgroup>${colWidths}</colgroup>
          <thead>
            <tr>
              <th rowspan="2" style="border:1px solid #000000;background:${headerBgHex};padding:2px;text-align:center;vertical-align:middle;">${buildVerticalHeaderHtml('លេខរៀង', vhPx + 24, thFontPx, 'font-weight:700;')}</th>
              <th rowspan="2" style="border:1px solid #000000;background:${headerBgHex};padding:4px;text-align:center;vertical-align:middle;font-size:${groupFontPx}px;font-weight:700;">${wrapThText('គោត្តនាម និងនាម', groupFontPx)}</th>
              <th rowspan="2" style="border:1px solid #000000;background:${headerBgHex};padding:2px;text-align:center;vertical-align:middle;font-size:${thFontPx}px;font-weight:700;">${wrapThText('ភេទ', thFontPx)}</th>
              ${row1Groups}
              <th colspan="4" style="border:1px solid #000000;background:${headerBgHex};padding:5px 2px;text-align:center;vertical-align:middle;font-size:${groupFontPx}px;font-weight:700;">${wrapThText('លទ្ធផលប្រចាំខែ', groupFontPx)}</th>
              <th rowspan="2" style="border:1px solid #000000;background:${headerBgHex};padding:2px;text-align:center;vertical-align:middle;">${buildVerticalHeaderHtml('សេចក្តីផ្សេងៗ', vhPx + 24, thFontPx, 'font-weight:700;')}</th>
            </tr>
            <tr>
              ${row2Subs}
              ${thCell(buildVerticalHeaderHtml('ពិន្ទុសរុប', vhPx, thFontPx, 'font-weight:700;'))}
              ${thCell(buildVerticalHeaderHtml('មធ្យមភាគ', vhPx, thFontPx, 'font-weight:700;'))}
              ${thCell(buildVerticalHeaderHtml('ចំណាត់ថ្នាក់', vhPx, thFontPx, 'font-weight:700;'))}
              ${thCell(buildVerticalHeaderHtml('និទ្ទេស', vhPx, thFontPx, 'font-weight:700;'))}
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;
    } else if (periodType === 'semester1') {
      const semSpan = semesterExamSubjects.length + 5 + DOMAIN_GRADES.length;
      const colWidths = [
        `<col style="width:28px;" />`,
        `<col style="width:128px;" />`,
        `<col style="width:34px;" />`,
        ...semesterExamSubjects.map(() => `<col />`),
        `<col style="width:42px;" />`,
        `<col style="width:42px;" />`,
        `<col style="width:42px;" />`,
        `<col style="width:34px;" />`,
        `<col style="width:30px;" />`,
        ...DOMAIN_GRADES.map(() => `<col style="width:36px;" />`),
        `<col style="width:52px;" />`,
      ].join('');

      const examLeaf = semesterExamSubjects
        .map((sub) => thCell(buildVerticalHeaderHtml(sub.label, vhPx, thFontPx)))
        .join('');
      const domLeaf = DOMAIN_GRADES.map((dom) =>
        thCell(buildVerticalHeaderHtml(dom.label, vhPx, thFontPx))
      ).join('');

      const rowsHtml =
        students.length === 0
          ? `<tr><td colspan="${semSpan + 4}" style="border:1px solid #000000;padding:18px;text-align:center;font-size:12px;color:#64748b;">មិនទាន់មានទិន្នន័យសិស្សទេ</td></tr>`
          : students
              .map((stu, idx) => {
                const stuScores = semester1Scores[stu.id] || {};
                const res = semesterData.sem1Results[stu.id];
                const domMap = semesterData.sem1Domains[stu.id] || {};
                const semAvg = res?.semesterAverage ?? 0;
                const examCells = semesterExamSubjects
                  .map((sub) => tdCell(formatScoreCell(stuScores[sub.key], 'semester')))
                  .join('');
                const domCells = DOMAIN_GRADES.map((dom) =>
                  tdCell(escapeHtml(domMap[dom.key] || ''))
                ).join('');
                return `<tr>
                  ${tdCell(String(idx + 1))}
                  ${nameTdCell(stu.name)}
                  ${tdCell(escapeHtml(stu.gender))}
                  ${examCells}
                  ${tdCell((res?.examAverage ?? 0).toFixed(2), 'font-weight:700;color:#dc2626;')}
                  ${tdCell((res?.monthlyAverage ?? 0).toFixed(2), 'font-weight:700;color:#dc2626;')}
                  ${tdCell(semAvg.toFixed(2), 'font-weight:700;color:#dc2626;')}
                  ${tdCell(String(res?.rank ?? 1), 'font-weight:700;color:#0f172a;')}
                  ${tdCell(escapeHtml(res?.grade ?? 'F'), `font-weight:700;color:${(res?.grade ?? 'F') === 'F' ? '#dc2626' : '#0f172a'};`)}
                  ${domCells}
                  ${remarkTdCell(remarks[stu.id] || '')}
                </tr>`;
              })
              .join('');

      tableInnerHtml = `
        <table style="width:100%;table-layout:fixed;border-collapse:collapse;">
          <colgroup>${colWidths}</colgroup>
          <thead>
            <tr>
              <th rowspan="3" style="border:1px solid #000000;background:${headerBgHex};padding:2px;text-align:center;vertical-align:middle;">${buildVerticalHeaderHtml('លេខរៀង', vhPx + 42, thFontPx, 'font-weight:700;')}</th>
              <th rowspan="3" style="border:1px solid #000000;background:${headerBgHex};padding:4px;text-align:center;vertical-align:middle;font-size:${groupFontPx}px;font-weight:700;">${wrapThText('គោត្តនាម និងនាម', groupFontPx)}</th>
              <th rowspan="3" style="border:1px solid #000000;background:${headerBgHex};padding:2px;text-align:center;vertical-align:middle;font-size:${thFontPx}px;font-weight:700;">${wrapThText('ភេទ', thFontPx)}</th>
              <th colspan="${semSpan}" style="border:1px solid #000000;background:${headerBgHex};padding:5px 4px;text-align:center;vertical-align:middle;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${Math.max(10, groupFontPx)}px;">${wrapThText('ឆមាសទី១', Math.max(10, groupFontPx), true)}</th>
              <th rowspan="3" style="border:1px solid #000000;background:${headerBgHex};padding:2px;text-align:center;vertical-align:middle;">${buildVerticalHeaderHtml('សេចក្តីផ្សេងៗ', vhPx + 42, thFontPx, 'font-weight:700;')}</th>
            </tr>
            <tr>
              <th colspan="${semesterExamSubjects.length}" style="border:1px solid #000000;background:${headerBgHex};padding:5px 2px;text-align:center;vertical-align:middle;font-size:${groupFontPx}px;font-weight:700;">${wrapThText('ពិន្ទុប្រឡងឆមាស', groupFontPx)}</th>
              <th colspan="5" style="border:1px solid #000000;background:${headerBgHex};padding:5px 2px;text-align:center;vertical-align:middle;font-size:${groupFontPx}px;font-weight:700;">${wrapThText('លទ្ធផលប្រចាំឆមាស', groupFontPx)}</th>
              <th colspan="${DOMAIN_GRADES.length}" style="border:1px solid #000000;background:${headerBgHex};padding:5px 2px;text-align:center;vertical-align:middle;font-size:${groupFontPx}px;font-weight:700;">${wrapThText('និទ្ទេសតាមផ្នែក', groupFontPx)}</th>
            </tr>
            <tr>
              ${examLeaf}
              ${thCell(buildVerticalHeaderHtml('ម. ប្រឡងឆមាស', vhPx, thFontPx, 'color:#dc2626;font-weight:700;'))}
              ${thCell(buildVerticalHeaderHtml('ម. ប្រចាំខែ', vhPx, thFontPx, 'color:#dc2626;font-weight:700;'))}
              ${thCell(buildVerticalHeaderHtml('ម. ប្រចាំឆមាស', vhPx, thFontPx, 'color:#dc2626;font-weight:700;'))}
              ${thCell(buildVerticalHeaderHtml('ចំណាត់ថ្នាក់', vhPx, thFontPx, 'font-weight:700;'))}
              ${thCell(buildVerticalHeaderHtml('និទ្ទេស', vhPx, thFontPx, 'font-weight:700;'))}
              ${domLeaf}
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;
    } else {
      // Semester 2 & Annual (Template 3)
      const semSpan = semesterExamSubjects.length + 5 + DOMAIN_GRADES.length;
      const annualSpan = 3 + DOMAIN_GRADES.length;
      const colWidths = [
        `<col style="width:26px;" />`,
        `<col style="width:118px;" />`,
        `<col style="width:32px;" />`,
        ...semesterExamSubjects.map(() => `<col />`),
        `<col style="width:37px;" />`,
        `<col style="width:37px;" />`,
        `<col style="width:37px;" />`,
        `<col style="width:29px;" />`,
        `<col style="width:25px;" />`,
        ...DOMAIN_GRADES.map(() => `<col style="width:29px;" />`),
        `<col style="width:37px;" />`,
        `<col style="width:29px;" />`,
        `<col style="width:25px;" />`,
        ...DOMAIN_GRADES.map(() => `<col style="width:29px;" />`),
        `<col style="width:44px;" />`,
      ].join('');

      const examLeaf = semesterExamSubjects
        .map((sub) => thCell(buildVerticalHeaderHtml(sub.label, vhPx, thFontPx)))
        .join('');
      const domLeaf = DOMAIN_GRADES.map((dom) =>
        thCell(buildVerticalHeaderHtml(dom.label, vhPx, thFontPx))
      ).join('');
      const annualDomHeaders = DOMAIN_GRADES.map((dom) =>
        `<th rowspan="2" style="border:1px solid #000000;background:${headerBgHex};padding:2px;text-align:center;vertical-align:middle;">${buildVerticalHeaderHtml(dom.label, vhPx + 22, thFontPx)}</th>`
      ).join('');

      const rowsHtml =
        students.length === 0
          ? `<tr><td colspan="${semSpan + annualSpan + 4}" style="border:1px solid #000000;padding:18px;text-align:center;font-size:12px;color:#64748b;">មិនទាន់មានទិន្នន័យសិស្សទេ</td></tr>`
          : students
              .map((stu, idx) => {
                const stuScores = semester2Scores[stu.id] || {};
                const s2 = semesterData.sem2Results[stu.id];
                const ann = semesterData.annualResults[stu.id];
                const s2Dom = semesterData.sem2Domains[stu.id] || {};
                const annDom = semesterData.annualDomains[stu.id] || {};
                const examCells = semesterExamSubjects
                  .map((sub) => tdCell(formatScoreCell(stuScores[sub.key], 'semester')))
                  .join('');
                const s2DomCells = DOMAIN_GRADES.map((dom) =>
                  tdCell(escapeHtml(s2Dom[dom.key] || ''))
                ).join('');
                const annDomCells = DOMAIN_GRADES.map((dom) =>
                  tdCell(escapeHtml(annDom[dom.key] || ''))
                ).join('');
                return `<tr>
                  ${tdCell(String(idx + 1))}
                  ${nameTdCell(stu.name)}
                  ${tdCell(escapeHtml(stu.gender))}
                  ${examCells}
                  ${tdCell((s2?.examAverage ?? 0).toFixed(2), 'font-weight:700;color:#dc2626;')}
                  ${tdCell((s2?.monthlyAverage ?? 0).toFixed(2), 'font-weight:700;color:#dc2626;')}
                  ${tdCell((s2?.semesterAverage ?? 0).toFixed(2), 'font-weight:700;color:#dc2626;')}
                  ${tdCell(String(s2?.rank ?? 1), 'font-weight:700;color:#0f172a;')}
                  ${tdCell(escapeHtml(s2?.grade ?? 'F'), `font-weight:700;color:${(s2?.grade ?? 'F') === 'F' ? '#dc2626' : '#0f172a'};`)}
                  ${s2DomCells}
                  ${tdCell((ann?.annualAverage ?? 0).toFixed(2), 'font-weight:700;color:#dc2626;')}
                  ${tdCell(String(ann?.rank ?? 1), 'font-weight:700;color:#0f172a;')}
                  ${tdCell(escapeHtml(ann?.grade ?? 'F'), `font-weight:700;color:${(ann?.grade ?? 'F') === 'F' ? '#dc2626' : '#0f172a'};`)}
                  ${annDomCells}
                  ${remarkTdCell(remarks[stu.id] || '')}
                </tr>`;
              })
              .join('');

      tableInnerHtml = `
        <table style="width:100%;table-layout:fixed;border-collapse:collapse;">
          <colgroup>${colWidths}</colgroup>
          <thead>
            <tr>
              <th rowspan="3" style="border:1px solid #000000;background:${headerBgHex};padding:2px;text-align:center;vertical-align:middle;">${buildVerticalHeaderHtml('លេខរៀង', vhPx + 42, thFontPx, 'font-weight:700;')}</th>
              <th rowspan="3" style="border:1px solid #000000;background:${headerBgHex};padding:4px;text-align:center;vertical-align:middle;font-size:${groupFontPx}px;font-weight:700;">${wrapThText('គោត្តនាម និងនាម', groupFontPx)}</th>
              <th rowspan="3" style="border:1px solid #000000;background:${headerBgHex};padding:2px;text-align:center;vertical-align:middle;font-size:${thFontPx}px;font-weight:700;">${wrapThText('ភេទ', thFontPx)}</th>
              <th colspan="${semSpan}" style="border:1px solid #000000;background:${headerBgHex};padding:5px 4px;text-align:center;vertical-align:middle;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${Math.max(10, groupFontPx)}px;">${wrapThText('ឆមាសទី២', Math.max(10, groupFontPx), true)}</th>
              <th colspan="${annualSpan}" style="border:1px solid #000000;background:${headerBgHex};padding:5px 4px;text-align:center;vertical-align:middle;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${Math.max(10, groupFontPx)}px;">${wrapThText('ប្រចាំឆ្នាំ', Math.max(10, groupFontPx), true)}</th>
              <th rowspan="3" style="border:1px solid #000000;background:${headerBgHex};padding:2px;text-align:center;vertical-align:middle;">${buildVerticalHeaderHtml('សេចក្តីផ្សេងៗ', vhPx + 42, thFontPx, 'font-weight:700;')}</th>
            </tr>
            <tr>
              <th colspan="${semesterExamSubjects.length}" style="border:1px solid #000000;background:${headerBgHex};padding:5px 2px;text-align:center;vertical-align:middle;font-size:${groupFontPx}px;font-weight:700;">${wrapThText('ពិន្ទុប្រឡងឆមាស', groupFontPx)}</th>
              <th colspan="5" style="border:1px solid #000000;background:${headerBgHex};padding:5px 2px;text-align:center;vertical-align:middle;font-size:${groupFontPx}px;font-weight:700;">${wrapThText('លទ្ធផលប្រចាំឆមាស', groupFontPx)}</th>
              <th colspan="${DOMAIN_GRADES.length}" style="border:1px solid #000000;background:${headerBgHex};padding:5px 2px;text-align:center;vertical-align:middle;font-size:${groupFontPx}px;font-weight:700;">${wrapThText('និទ្ទេសតាមផ្នែក', groupFontPx)}</th>
              <th rowspan="2" style="border:1px solid #000000;background:${headerBgHex};padding:2px;text-align:center;vertical-align:middle;">${buildVerticalHeaderHtml('មធ្យមភាគ', vhPx + 22, thFontPx, 'font-weight:700;')}</th>
              <th rowspan="2" style="border:1px solid #000000;background:${headerBgHex};padding:2px;text-align:center;vertical-align:middle;">${buildVerticalHeaderHtml('ចំណាត់ថ្នាក់', vhPx + 22, thFontPx, 'font-weight:700;')}</th>
              <th rowspan="2" style="border:1px solid #000000;background:${headerBgHex};padding:2px;text-align:center;vertical-align:middle;">${buildVerticalHeaderHtml('និទ្ទេស', vhPx + 22, thFontPx, 'font-weight:700;')}</th>
              ${annualDomHeaders}
            </tr>
            <tr>
              ${examLeaf}
              ${thCell(buildVerticalHeaderHtml('ម. ប្រឡងឆមាស', vhPx, thFontPx, 'color:#dc2626;font-weight:700;'))}
              ${thCell(buildVerticalHeaderHtml('ម. ប្រចាំខែ', vhPx, thFontPx, 'color:#dc2626;font-weight:700;'))}
              ${thCell(buildVerticalHeaderHtml('ម. ប្រចាំឆមាស', vhPx, thFontPx, 'color:#dc2626;font-weight:700;'))}
              ${thCell(buildVerticalHeaderHtml('ចំណាត់ថ្នាក់', vhPx, thFontPx, 'font-weight:700;'))}
              ${thCell(buildVerticalHeaderHtml('និទ្ទេស', vhPx, thFontPx, 'font-weight:700;'))}
              ${domLeaf}
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;
    }

    const braceHeight = Math.max(76, Math.round(docConfig.footerFontSize * 8.5 + 4));
    const distributionHtml = docConfig.showDistribution
      ? `<div data-pdf-distribution="1" style="display:table;border-collapse:collapse;font-size:${docConfig.footerFontSize}px;line-height:1.7;">
          <div style="display:table-cell;vertical-align:middle;padding-right:8px;font-weight:700;white-space:nowrap;">
            <span data-pdf-dist-label-inner="1" style="display:inline-block;line-height:1.4;">សរុបសិស្សបានមធ្យមភាគ</span>
          </div>
          <div style="display:table-cell;vertical-align:middle;padding-right:8px;width:22px;">
            <div data-pdf-brace="1" data-height="${braceHeight}" style="width:14px;height:${braceHeight}px;line-height:0;font-size:0;">
              ${buildCurlyBraceSvg(braceHeight)}
            </div>
          </div>
          <div data-pdf-dist-rows="1" style="display:table-cell;vertical-align:middle;">
            <div data-pdf-dist-rows-inner="1" style="display:flex;flex-direction:column;gap:1px;">
              ${activeDistribution
                .map(
                  (b) => `<div style="display:flex;align-items:center;gap:10px;white-space:nowrap;">
                    <span style="min-width:84px;display:inline-block;">${escapeHtml(b.label)}</span>
                    <span>មាន</span>
                    <span style="min-width:18px;text-align:right;display:inline-block;">${b.count}</span>
                    <span>នាក់</span>
                    <span>ស្រី</span>
                    <span style="min-width:18px;text-align:right;display:inline-block;">${b.femaleCount}</span>
                    <span>នាក់</span>
                    <span style="min-width:34px;text-align:right;display:inline-block;">${b.percent}%</span>
                  </div>`
                )
                .join('')}
            </div>
          </div>
        </div>`
      : '<div></div>';

    const directorHtml = docConfig.showDirectorBlock
      ? `<div style="position:relative;isolation:isolate;text-align:center;min-width:200px;padding-top:8px;padding-bottom:6px;overflow:visible;">
          <div style="position:relative;z-index:2;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${Math.max(10, docConfig.footerFontSize - 0.5)}px;line-height:1.65;">${escapeHtml(resolvedDirectorLine1)}</div>
          <div style="position:relative;z-index:2;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${Math.max(10, docConfig.footerFontSize - 0.5)}px;line-height:1.65;margin-top:3px;">${escapeHtml(resolvedDirectorTitle)}</div>
          ${buildPrincipalApprovalPdfGapHtml(
            scoreSheetApproval,
            docConfig.directorNameGapPx,
            {
              stampSizePx: calcPrincipalStampSizePx({
                orientation: 'landscape',
                widthPx: SHEET_WIDTH_PX,
                marginLeftMm: docConfig.marginLeftMm,
                marginRightMm: docConfig.marginRightMm,
              }),
              stampOffsetTopPx: Math.round(Math.max(10, docConfig.footerFontSize - 0.5) * 3.8 + 6),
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
              ? `<div style="position:relative;z-index:2;font-family:'Khmer OS Muol Light','Moul','Hanuman',serif;font-weight:400;color:#dc2626;font-size:${docConfig.footerFontSize + 1}px;line-height:1.85;left:${docConfig.directorNameOffsetX}px;padding-bottom:8px;">${escapeHtml(resolvedDirectorName)}</div>`
              : ''
          }
        </div>`
      : '<div></div>';

    return `
      <div style="background:#ffffff;color:#0f172a;padding:6px 0 28px 0;font-family:'Hanuman','Khmer OS Siemreap',sans-serif;">
        <div style="text-align:center;margin-bottom:4px;">
          <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:14px;line-height:1.65;">ព្រះរាជាណាចក្រកម្ពុជា</div>
          <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:13px;line-height:1.65;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
          ${getMottoDividerHtml({ width: 132, height: 8.8, marginTop: 12 })}
        </div>

        <div style="display:grid;grid-template-columns:270px minmax(0,1fr) 270px;align-items:center;gap:12px;margin-bottom:8px;">
          <div style="text-align:left;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:10.5px;line-height:1.85;">
            <div>${escapeHtml(resolvedDistrictLine)}</div>
            <div>${escapeHtml(resolvedOfficeLine)}</div>
            <div>${escapeHtml(resolvedSchoolLine)}</div>
          </div>
          <div style="text-align:center;padding:0 8px;">
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:19px;line-height:1.6;">${escapeHtml(resolvedTitle)}</div>
          </div>
          <div></div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:8px;padding:0 10px;font-size:11.5px;line-height:1.65;">
          <div style="display:flex;align-items:center;gap:22px;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;">
            <span style="display:inline-block;line-height:1.65;">${escapeHtml(resolvedClassLine)}</span>
            ${
              periodType === 'monthly'
                ? `<span style="display:inline-block;line-height:1.65;">ប្រចាំខែ ${escapeHtml(selectedMonthLabel)}</span>`
                : ''
            }
            <span style="display:inline-block;line-height:1.65;">ឆ្នាំសិក្សា ${escapeHtml(resolvedAcademicYear)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:18px;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;">
            <span style="display:inline-block;line-height:1.65;">សិស្សសរុប ${escapeHtml(toKhmerDigits(pad2(totalStudents)))} នាក់</span>
            <span style="display:inline-block;line-height:1.65;">ប្រុស ${escapeHtml(toKhmerDigits(pad2(maleStudents)))} នាក់</span>
            <span style="display:inline-block;line-height:1.65;">ស្រី ${escapeHtml(toKhmerDigits(pad2(femaleStudents)))} នាក់</span>
          </div>
        </div>

        <div data-pdf-thin-frame="1" style="border:1px solid #000000;padding:2px;background:#ffffff;">
          <div data-pdf-inner-frame="1" style="border:1px solid #000000;">
            ${tableInnerHtml}
          </div>
        </div>

        <div class="pdf-keep-together" style="display:flex;align-items:flex-start;justify-content:space-between;gap:20px;margin-top:6px;padding:0 18px 8px 18px;">
          ${directorHtml}
          <div style="text-align:center;min-width:260px;padding-bottom:6px;">
            <div style="font-size:${docConfig.footerFontSize}px;line-height:1.65;">${escapeHtml(resolvedLunarDate)}</div>
            <div style="font-size:${docConfig.footerFontSize}px;line-height:1.65;margin-top:2px;">${escapeHtml(resolvedSolarDate)}</div>
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:${Math.max(10, docConfig.footerFontSize - 0.5)}px;line-height:1.65;margin-top:4px;">${escapeHtml(resolvedTeacherTitle)}</div>
            ${buildTeacherSignaturePdfGapHtml(
              isPrincipalReviewMode
                ? Boolean(scoreSheetApproval?.teacherSigned)
                : docConfig.teacherSigned,
              isPrincipalReviewMode
                ? scoreSheetApproval?.teacherSignatureDataUrl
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
                ? `<div style="font-weight:700;font-size:${docConfig.footerFontSize + 1}px;line-height:1.85;position:relative;left:${docConfig.teacherNameOffsetX}px;padding-bottom:8px;">${escapeHtml(resolvedSignTeacherName)}</div>`
                : ''
            }
          </div>
          ${distributionHtml}
        </div>
      </div>
    `;
  };

  const handleOpenPdfPreview = async () => {
    if (pdfPreviewModal.loading) return;
    const slug =
      periodType === 'monthly'
        ? `score-sheet-month-${selectedMonth}.pdf`
        : periodType === 'semester1'
        ? 'score-sheet-semester-1.pdf'
        : 'score-sheet-semester-2-annual.pdf';
    const marginsMm: PdfMarginsMm = {
      top: docConfig.marginTopMm,
      right: docConfig.marginRightMm,
      bottom: docConfig.marginBottomMm,
      left: docConfig.marginLeftMm,
    };

    setPdfPreviewModal((prev) => {
      if (prev.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return {
        open: true,
        loading: true,
        title: resolvedTitle,
        filename: slug,
        blob: null,
        blobUrl: null,
        pageDataUrls: [],
        marginsMm,
        downloaded: false,
        showDirectLinkNotice: false,
        error: null,
      };
    });

    try {
      const result = await renderCustomHtmlPdfPreview({
        html: buildExportHtml(),
        widthPx: SHEET_WIDTH_PX,
        orientation: 'landscape',
        marginsMm,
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
      if (outcome === 'cancelled') return;
      if (isIosThirdPartyBrowser()) {
        setPdfPreviewModal((prev) => ({ ...prev, showDirectLinkNotice: true }));
        return;
      }
      triggerExcelDownload(blob, filename);
      setPdfPreviewModal((prev) => ({ ...prev, showDirectLinkNotice: true }));
      return;
    }

    triggerExcelDownload(blob, filename);
    setPdfPreviewModal((prev) => ({ ...prev, downloaded: true }));
  };

  const handlePrintScoreSheetPdf = () => {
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

    const topMm = pdfPreviewModal.marginsMm?.top ?? 8;
    const rightMm = pdfPreviewModal.marginsMm?.right ?? 7;
    const bottomMm = pdfPreviewModal.marginsMm?.bottom ?? 8;
    const leftMm = pdfPreviewModal.marginsMm?.left ?? 7;
    const printMarginsCss = `${topMm}mm ${rightMm}mm ${bottomMm}mm ${leftMm}mm`;

    doc.open();
    doc.write(`<!doctype html>
<html lang="km">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(pdfPreviewModal.title)}</title>
    <style>
      @page { size: A4 landscape; margin: ${printMarginsCss}; }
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
        // Fallback cleanup timer handles print failures silently
      } finally {
        setTimeout(cleanup, 60000);
      }
    };

    void triggerPrint();
  };

  const closePdfPreviewModal = () => {
    setPdfPreviewModal((prev) => {
      if (prev.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return {
        ...prev,
        open: false,
        loading: false,
        blob: null,
        blobUrl: null,
        pageDataUrls: [],
        marginsMm: null,
        downloaded: false,
        showDirectLinkNotice: false,
        error: null,
      };
    });
  };

  // ==================== LIVE SHEET PREVIEW ====================
  const liveSheetPaper = (
    <div
      style={{
        paddingTop: `${Math.round(docConfig.marginTopMm * 2.8)}px`,
        paddingRight: `${Math.round(docConfig.marginRightMm * 2.8)}px`,
        paddingBottom: `${Math.round(docConfig.marginBottomMm * 2.8)}px`,
        paddingLeft: `${Math.round(docConfig.marginLeftMm * 2.8)}px`,
      }}
      className="w-[1120px] min-h-[680px] bg-white text-slate-900 shadow-xs border border-slate-200/80 font-['Hanuman','Khmer_OS_Siemreap',sans-serif]"
    >
      {/* Top Motto */}
      <div className="text-center mb-1">
        <div className="font-['Moul','Hanuman',serif] font-normal text-[14px] leading-[1.65]">
          ព្រះរាជាណាចក្រកម្ពុជា
        </div>
        <div className="font-['Moul','Hanuman',serif] font-normal text-[13px] leading-[1.65]">
          ជាតិ សាសនា ព្រះមហាក្សត្រ
        </div>
        <MottoDivider width={154} height={10} className="mt-1" />
      </div>

      {/* Admin Info + Dead-Centered Title */}
      <div className="grid grid-cols-[270px_minmax(0,1fr)_270px] items-center gap-3 mb-2">
        <div className="text-left font-['Moul','Hanuman',serif] font-normal text-[10.5px] leading-[1.85]">
          <div>{resolvedDistrictLine}</div>
          <div>{resolvedOfficeLine}</div>
          <div>{resolvedSchoolLine}</div>
        </div>
        <div className="text-center px-2">
          <div className="font-['Moul','Hanuman',serif] font-normal text-[19px] leading-[1.6]">
            {resolvedTitle}
          </div>
        </div>
        <div />
      </div>

      {/* Sub-info Row */}
      <div className="flex items-center justify-between gap-4 mb-2 px-2.5 text-[11.5px] leading-[1.65]">
        <div className="flex items-center gap-5 font-['Moul','Hanuman',serif] font-normal">
          <span className="inline-block leading-[1.65]">{resolvedClassLine}</span>
          {periodType === 'monthly' && (
            <span className="inline-block leading-[1.65]">ប្រចាំខែ {selectedMonthLabel}</span>
          )}
          <span className="inline-block leading-[1.65]">
            ឆ្នាំសិក្សា {resolvedAcademicYear}
          </span>
        </div>
        <div className="flex items-center gap-4 font-['Moul','Hanuman',serif] font-normal">
          <span className="inline-block leading-[1.65]">
            សិស្សសរុប {toKhmerDigits(pad2(totalStudents))} នាក់
          </span>
          <span className="inline-block leading-[1.65]">
            ប្រុស {toKhmerDigits(pad2(maleStudents))} នាក់
          </span>
          <span className="inline-block leading-[1.65]">
            ស្រី {toKhmerDigits(pad2(femaleStudents))} នាក់
          </span>
        </div>
      </div>

      {/* Official Double-Bordered Table */}
      <div className="border-2 border-slate-900 p-[2px] bg-white">
        <div className="border border-slate-900">
          {periodType === 'monthly' && (
            <table className="w-full table-fixed border-collapse leading-[1.35]">
              <colgroup>
                <col className="w-[30px]" />
                <col className="w-[125px]" />
                <col className="w-[34px]" />
                {monthlyLeafSubjects.map((sub) => (
                  <col key={sub.key} />
                ))}
                <col className="w-[42px]" />
                <col className="w-[42px]" />
                <col className="w-[36px]" />
                <col className="w-[30px]" />
                <col className="w-[52px]" />
              </colgroup>
              <thead>
                <tr>
                  <th
                    rowSpan={2}
                    style={{ background: headerBgHex }}
                    className="border border-slate-800 p-0.5 text-center align-middle"
                  >
                    <VerticalHeaderText
                      label="លេខរៀង"
                      heightPx={vhPx + 24}
                      fontSizePx={thFontPx}
                      bold
                    />
                  </th>
                  <th
                    rowSpan={2}
                    style={{ background: headerBgHex, fontSize: `${groupFontPx}px` }}
                    className="border border-slate-800 p-1 text-center align-middle font-bold"
                  >
                    គោត្តនាម និងនាម
                  </th>
                  <th
                    rowSpan={2}
                    style={{ background: headerBgHex, fontSize: `${thFontPx}px` }}
                    className="border border-slate-800 p-0.5 text-center align-middle font-bold"
                  >
                    ភេទ
                  </th>
                  {monthlySubjectGroups.map((grp) =>
                    grp.standalone || grp.subjects.length === 1 ? (
                      <th
                        key={grp.key}
                        rowSpan={2}
                        style={{ background: headerBgHex }}
                        className="border border-slate-800 p-0.5 text-center align-middle"
                      >
                        <VerticalHeaderText
                          label={grp.label}
                          heightPx={vhPx + 24}
                          fontSizePx={thFontPx}
                        />
                      </th>
                    ) : (
                      <th
                        key={grp.key}
                        colSpan={grp.subjects.length}
                        style={{ background: headerBgHex, fontSize: `${groupFontPx}px` }}
                        className="border border-slate-800 py-1 px-0.5 text-center align-middle font-bold"
                      >
                        {grp.label}
                      </th>
                    )
                  )}
                  <th
                    colSpan={4}
                    style={{ background: headerBgHex, fontSize: `${groupFontPx}px` }}
                    className="border border-slate-800 py-1 px-0.5 text-center align-middle font-bold"
                  >
                    លទ្ធផលប្រចាំខែ
                  </th>
                  <th
                    rowSpan={2}
                    style={{ background: headerBgHex }}
                    className="border border-slate-800 p-0.5 text-center align-middle"
                  >
                    <VerticalHeaderText
                      label="សេចក្តីផ្សេងៗ"
                      heightPx={vhPx + 24}
                      fontSizePx={thFontPx}
                      bold
                    />
                  </th>
                </tr>
                <tr>
                  {monthlySubjectGroups
                    .filter((grp) => !(grp.standalone || grp.subjects.length === 1))
                    .flatMap((grp) => grp.subjects)
                    .map((sub) => (
                      <th
                        key={sub.key}
                        style={{ background: headerBgHex }}
                        className="border border-slate-800 p-0.5 text-center align-middle"
                      >
                        <VerticalHeaderText
                          label={sub.label}
                          heightPx={vhPx}
                          fontSizePx={thFontPx}
                        />
                      </th>
                    ))}
                  {['ពិន្ទុសរុប', 'មធ្យមភាគ', 'ចំណាត់ថ្នាក់', 'និទ្ទេស'].map((lbl) => (
                    <th
                      key={lbl}
                      style={{ background: headerBgHex }}
                      className="border border-slate-800 p-0.5 text-center align-middle"
                    >
                      <VerticalHeaderText label={lbl} heightPx={vhPx} fontSizePx={thFontPx} bold />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {students.length === 0 ? (
                  <tr>
                    <td
                      colSpan={monthlyLeafSubjects.length + 8}
                      className="border border-slate-700 py-6 text-center text-xs text-slate-500"
                    >
                      មិនទាន់មានទិន្នន័យសិស្សទេ
                    </td>
                  </tr>
                ) : (
                  students.map((stu, idx) => {
                    const stuScores = monthlyData.scoreMap[stu.id] || {};
                    const res = monthlyData.results[stu.id];
                    const avg = res?.average ?? 0;
                    const passed = avg >= passThreshold;
                    const grade = res?.grade ?? 'F';
                    return (
                      <tr key={stu.id}>
                        <td
                          style={{ padding: `${padY}px 2px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num"
                        >
                          {idx + 1}
                        </td>
                        <td
                          style={{ padding: `${padY}px 5px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-left align-middle whitespace-nowrap overflow-hidden text-ellipsis"
                        >
                          {stu.name}
                        </td>
                        <td
                          style={{ padding: `${padY}px 2px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle"
                        >
                          {stu.gender}
                        </td>
                        {monthlyLeafSubjects.map((sub) => (
                          <td
                            key={sub.key}
                            style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                            className="border border-slate-700 text-center align-middle font-mono-num"
                          >
                            {formatScoreCell(stuScores[sub.key], 'monthly')}
                          </td>
                        ))}
                        <td
                          style={{ padding: `${padY}px 2px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num"
                        >
                          {(res?.total ?? 0).toFixed(2)}
                        </td>
                        <td
                          style={{ padding: `${padY}px 2px`, fontSize: `${tdFontPx}px` }}
                          className={`border border-slate-700 text-center align-middle font-mono-num font-bold ${
                            passed ? 'text-slate-900' : 'text-red-600'
                          }`}
                        >
                          {avg.toFixed(2)}
                        </td>
                        <td
                          style={{ padding: `${padY}px 2px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num font-bold text-red-600"
                        >
                          {res?.rank ?? 1}
                        </td>
                        <td
                          style={{ padding: `${padY}px 2px`, fontSize: `${tdFontPx}px` }}
                          className={`border border-slate-700 text-center align-middle font-bold ${
                            grade === 'F' ? 'text-red-600' : 'text-slate-900'
                          }`}
                        >
                          {grade}
                        </td>
                        <td
                          style={{
                            padding: `${padY}px 3px`,
                            fontSize: `${Math.max(8.5, tdFontPx - 1.5)}px`,
                          }}
                          className="border border-slate-700 text-left align-middle break-words"
                        >
                          {remarks[stu.id] || ''}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {periodType === 'semester1' && (
            <table className="w-full table-fixed border-collapse leading-[1.35]">
              <colgroup>
                <col className="w-[28px]" />
                <col className="w-[128px]" />
                <col className="w-[34px]" />
                {semesterExamSubjects.map((sub) => (
                  <col key={sub.key} />
                ))}
                <col className="w-[42px]" />
                <col className="w-[42px]" />
                <col className="w-[42px]" />
                <col className="w-[34px]" />
                <col className="w-[30px]" />
                {DOMAIN_GRADES.map((dom) => (
                  <col key={dom.key} className="w-[36px]" />
                ))}
                <col className="w-[52px]" />
              </colgroup>
              <thead>
                <tr>
                  <th
                    rowSpan={3}
                    style={{ background: headerBgHex }}
                    className="border border-slate-800 p-0.5 text-center align-middle"
                  >
                    <VerticalHeaderText
                      label="លេខរៀង"
                      heightPx={vhPx + 42}
                      fontSizePx={thFontPx}
                      bold
                    />
                  </th>
                  <th
                    rowSpan={3}
                    style={{ background: headerBgHex, fontSize: `${groupFontPx}px` }}
                    className="border border-slate-800 p-1 text-center align-middle font-bold"
                  >
                    គោត្តនាម និងនាម
                  </th>
                  <th
                    rowSpan={3}
                    style={{ background: headerBgHex, fontSize: `${thFontPx}px` }}
                    className="border border-slate-800 p-0.5 text-center align-middle font-bold"
                  >
                    ភេទ
                  </th>
                  <th
                    colSpan={semesterExamSubjects.length + 5 + DOMAIN_GRADES.length}
                    style={{
                      background: headerBgHex,
                      fontSize: `${Math.max(10, groupFontPx)}px`,
                    }}
                    className="border border-slate-800 py-1 text-center align-middle font-['Moul','Hanuman',serif] font-normal"
                  >
                    ឆមាសទី១
                  </th>
                  <th
                    rowSpan={3}
                    style={{ background: headerBgHex }}
                    className="border border-slate-800 p-0.5 text-center align-middle"
                  >
                    <VerticalHeaderText
                      label="សេចក្តីផ្សេងៗ"
                      heightPx={vhPx + 42}
                      fontSizePx={thFontPx}
                      bold
                    />
                  </th>
                </tr>
                <tr>
                  <th
                    colSpan={semesterExamSubjects.length}
                    style={{ background: headerBgHex, fontSize: `${groupFontPx}px` }}
                    className="border border-slate-800 py-1 text-center align-middle font-bold"
                  >
                    ពិន្ទុប្រឡងឆមាស
                  </th>
                  <th
                    colSpan={5}
                    style={{ background: headerBgHex, fontSize: `${groupFontPx}px` }}
                    className="border border-slate-800 py-1 text-center align-middle font-bold"
                  >
                    លទ្ធផលប្រចាំឆមាស
                  </th>
                  <th
                    colSpan={DOMAIN_GRADES.length}
                    style={{ background: headerBgHex, fontSize: `${groupFontPx}px` }}
                    className="border border-slate-800 py-1 text-center align-middle font-bold"
                  >
                    និទ្ទេសតាមផ្នែក
                  </th>
                </tr>
                <tr>
                  {semesterExamSubjects.map((sub) => (
                    <th
                      key={sub.key}
                      style={{ background: headerBgHex }}
                      className="border border-slate-800 p-0.5 text-center align-middle"
                    >
                      <VerticalHeaderText
                        label={sub.label}
                        heightPx={vhPx}
                        fontSizePx={thFontPx}
                      />
                    </th>
                  ))}
                  {['ម. ប្រឡងឆមាស', 'ម. ប្រចាំខែ', 'ម. ប្រចាំឆមាស'].map((lbl) => (
                    <th
                      key={lbl}
                      style={{ background: headerBgHex }}
                      className="border border-slate-800 p-0.5 text-center align-middle"
                    >
                      <VerticalHeaderText
                        label={lbl}
                        heightPx={vhPx}
                        fontSizePx={thFontPx}
                        bold
                        colorClass="text-red-600"
                      />
                    </th>
                  ))}
                  {['ចំណាត់ថ្នាក់', 'និទ្ទេស'].map((lbl) => (
                    <th
                      key={lbl}
                      style={{ background: headerBgHex }}
                      className="border border-slate-800 p-0.5 text-center align-middle"
                    >
                      <VerticalHeaderText label={lbl} heightPx={vhPx} fontSizePx={thFontPx} bold />
                    </th>
                  ))}
                  {DOMAIN_GRADES.map((dom) => (
                    <th
                      key={dom.key}
                      style={{ background: headerBgHex }}
                      className="border border-slate-800 p-0.5 text-center align-middle"
                    >
                      <VerticalHeaderText
                        label={dom.label}
                        heightPx={vhPx}
                        fontSizePx={thFontPx}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {students.length === 0 ? (
                  <tr>
                    <td
                      colSpan={semesterExamSubjects.length + 5 + DOMAIN_GRADES.length + 4}
                      className="border border-slate-700 py-6 text-center text-xs text-slate-500"
                    >
                      មិនទាន់មានទិន្នន័យសិស្សទេ
                    </td>
                  </tr>
                ) : (
                  students.map((stu, idx) => {
                    const stuScores = semester1Scores[stu.id] || {};
                    const res = semesterData.sem1Results[stu.id];
                    const domMap = semesterData.sem1Domains[stu.id] || {};
                    const grade = res?.grade ?? 'F';
                    return (
                      <tr key={stu.id}>
                        <td
                          style={{ padding: `${padY}px 2px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num"
                        >
                          {idx + 1}
                        </td>
                        <td
                          style={{ padding: `${padY}px 5px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-left align-middle whitespace-nowrap overflow-hidden text-ellipsis"
                        >
                          {stu.name}
                        </td>
                        <td
                          style={{ padding: `${padY}px 2px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle"
                        >
                          {stu.gender}
                        </td>
                        {semesterExamSubjects.map((sub) => (
                          <td
                            key={sub.key}
                            style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                            className="border border-slate-700 text-center align-middle font-mono-num"
                          >
                            {formatScoreCell(stuScores[sub.key], 'semester')}
                          </td>
                        ))}
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num font-bold text-red-600"
                        >
                          {(res?.examAverage ?? 0).toFixed(2)}
                        </td>
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num font-bold text-red-600"
                        >
                          {(res?.monthlyAverage ?? 0).toFixed(2)}
                        </td>
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num font-bold text-red-600"
                        >
                          {(res?.semesterAverage ?? 0).toFixed(2)}
                        </td>
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num font-bold"
                        >
                          {res?.rank ?? 1}
                        </td>
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className={`border border-slate-700 text-center align-middle font-bold ${
                            grade === 'F' ? 'text-red-600' : 'text-slate-900'
                          }`}
                        >
                          {grade}
                        </td>
                        {DOMAIN_GRADES.map((dom) => (
                          <td
                            key={dom.key}
                            style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                            className="border border-slate-700 text-center align-middle"
                          >
                            {domMap[dom.key] || ''}
                          </td>
                        ))}
                        <td
                          style={{
                            padding: `${padY}px 3px`,
                            fontSize: `${Math.max(8.5, tdFontPx - 1.5)}px`,
                          }}
                          className="border border-slate-700 text-left align-middle break-words"
                        >
                          {remarks[stu.id] || ''}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {periodType === 'semester2' && (
            <table className="w-full table-fixed border-collapse leading-[1.35]">
              <colgroup>
                <col className="w-[26px]" />
                <col className="w-[118px]" />
                <col className="w-[32px]" />
                {semesterExamSubjects.map((sub) => (
                  <col key={sub.key} />
                ))}
                <col className="w-[37px]" />
                <col className="w-[37px]" />
                <col className="w-[37px]" />
                <col className="w-[29px]" />
                <col className="w-[25px]" />
                {DOMAIN_GRADES.map((dom) => (
                  <col key={`s2-${dom.key}`} className="w-[29px]" />
                ))}
                <col className="w-[37px]" />
                <col className="w-[29px]" />
                <col className="w-[25px]" />
                {DOMAIN_GRADES.map((dom) => (
                  <col key={`ann-${dom.key}`} className="w-[29px]" />
                ))}
                <col className="w-[44px]" />
              </colgroup>
              <thead>
                <tr>
                  <th
                    rowSpan={3}
                    style={{ background: headerBgHex }}
                    className="border border-slate-800 p-0.5 text-center align-middle"
                  >
                    <VerticalHeaderText
                      label="លេខរៀង"
                      heightPx={vhPx + 42}
                      fontSizePx={thFontPx}
                      bold
                    />
                  </th>
                  <th
                    rowSpan={3}
                    style={{ background: headerBgHex, fontSize: `${groupFontPx}px` }}
                    className="border border-slate-800 p-1 text-center align-middle font-bold"
                  >
                    គោត្តនាម និងនាម
                  </th>
                  <th
                    rowSpan={3}
                    style={{ background: headerBgHex, fontSize: `${thFontPx}px` }}
                    className="border border-slate-800 p-0.5 text-center align-middle font-bold"
                  >
                    ភេទ
                  </th>
                  <th
                    colSpan={semesterExamSubjects.length + 5 + DOMAIN_GRADES.length}
                    style={{
                      background: headerBgHex,
                      fontSize: `${Math.max(10, groupFontPx)}px`,
                    }}
                    className="border border-slate-800 py-1 text-center align-middle font-['Moul','Hanuman',serif] font-normal"
                  >
                    ឆមាសទី២
                  </th>
                  <th
                    colSpan={3 + DOMAIN_GRADES.length}
                    style={{
                      background: headerBgHex,
                      fontSize: `${Math.max(10, groupFontPx)}px`,
                    }}
                    className="border border-slate-800 py-1 text-center align-middle font-['Moul','Hanuman',serif] font-normal"
                  >
                    ប្រចាំឆ្នាំ
                  </th>
                  <th
                    rowSpan={3}
                    style={{ background: headerBgHex }}
                    className="border border-slate-800 p-0.5 text-center align-middle"
                  >
                    <VerticalHeaderText
                      label="សេចក្តីផ្សេងៗ"
                      heightPx={vhPx + 42}
                      fontSizePx={thFontPx}
                      bold
                    />
                  </th>
                </tr>
                <tr>
                  <th
                    colSpan={semesterExamSubjects.length}
                    style={{ background: headerBgHex, fontSize: `${groupFontPx}px` }}
                    className="border border-slate-800 py-1 text-center align-middle font-bold"
                  >
                    ពិន្ទុប្រឡងឆមាស
                  </th>
                  <th
                    colSpan={5}
                    style={{ background: headerBgHex, fontSize: `${groupFontPx}px` }}
                    className="border border-slate-800 py-1 text-center align-middle font-bold"
                  >
                    លទ្ធផលប្រចាំឆមាស
                  </th>
                  <th
                    colSpan={DOMAIN_GRADES.length}
                    style={{ background: headerBgHex, fontSize: `${groupFontPx}px` }}
                    className="border border-slate-800 py-1 text-center align-middle font-bold"
                  >
                    និទ្ទេសតាមផ្នែក
                  </th>
                  {['មធ្យមភាគ', 'ចំណាត់ថ្នាក់', 'និទ្ទេស'].map((lbl) => (
                    <th
                      key={`ann-h-${lbl}`}
                      rowSpan={2}
                      style={{ background: headerBgHex }}
                      className="border border-slate-800 p-0.5 text-center align-middle"
                    >
                      <VerticalHeaderText
                        label={lbl}
                        heightPx={vhPx + 22}
                        fontSizePx={thFontPx}
                        bold
                      />
                    </th>
                  ))}
                  {DOMAIN_GRADES.map((dom) => (
                    <th
                      key={`ann-dom-h-${dom.key}`}
                      rowSpan={2}
                      style={{ background: headerBgHex }}
                      className="border border-slate-800 p-0.5 text-center align-middle"
                    >
                      <VerticalHeaderText
                        label={dom.label}
                        heightPx={vhPx + 22}
                        fontSizePx={thFontPx}
                      />
                    </th>
                  ))}
                </tr>
                <tr>
                  {semesterExamSubjects.map((sub) => (
                    <th
                      key={sub.key}
                      style={{ background: headerBgHex }}
                      className="border border-slate-800 p-0.5 text-center align-middle"
                    >
                      <VerticalHeaderText
                        label={sub.label}
                        heightPx={vhPx}
                        fontSizePx={thFontPx}
                      />
                    </th>
                  ))}
                  {['ម. ប្រឡងឆមាស', 'ម. ប្រចាំខែ', 'ម. ប្រចាំឆមាស'].map((lbl) => (
                    <th
                      key={lbl}
                      style={{ background: headerBgHex }}
                      className="border border-slate-800 p-0.5 text-center align-middle"
                    >
                      <VerticalHeaderText
                        label={lbl}
                        heightPx={vhPx}
                        fontSizePx={thFontPx}
                        bold
                        colorClass="text-red-600"
                      />
                    </th>
                  ))}
                  {['ចំណាត់ថ្នាក់', 'និទ្ទេស'].map((lbl) => (
                    <th
                      key={lbl}
                      style={{ background: headerBgHex }}
                      className="border border-slate-800 p-0.5 text-center align-middle"
                    >
                      <VerticalHeaderText label={lbl} heightPx={vhPx} fontSizePx={thFontPx} bold />
                    </th>
                  ))}
                  {DOMAIN_GRADES.map((dom) => (
                    <th
                      key={`s2-dom-h-${dom.key}`}
                      style={{ background: headerBgHex }}
                      className="border border-slate-800 p-0.5 text-center align-middle"
                    >
                      <VerticalHeaderText
                        label={dom.label}
                        heightPx={vhPx}
                        fontSizePx={thFontPx}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {students.length === 0 ? (
                  <tr>
                    <td
                      colSpan={
                        semesterExamSubjects.length +
                        5 +
                        DOMAIN_GRADES.length +
                        3 +
                        DOMAIN_GRADES.length +
                        4
                      }
                      className="border border-slate-700 py-6 text-center text-xs text-slate-500"
                    >
                      មិនទាន់មានទិន្នន័យសិស្សទេ
                    </td>
                  </tr>
                ) : (
                  students.map((stu, idx) => {
                    const stuScores = semester2Scores[stu.id] || {};
                    const s2 = semesterData.sem2Results[stu.id];
                    const ann = semesterData.annualResults[stu.id];
                    const s2Dom = semesterData.sem2Domains[stu.id] || {};
                    const annDom = semesterData.annualDomains[stu.id] || {};
                    return (
                      <tr key={stu.id}>
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num"
                        >
                          {idx + 1}
                        </td>
                        <td
                          style={{ padding: `${padY}px 4px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-left align-middle whitespace-nowrap overflow-hidden text-ellipsis"
                        >
                          {stu.name}
                        </td>
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle"
                        >
                          {stu.gender}
                        </td>
                        {semesterExamSubjects.map((sub) => (
                          <td
                            key={sub.key}
                            style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                            className="border border-slate-700 text-center align-middle font-mono-num"
                          >
                            {formatScoreCell(stuScores[sub.key], 'semester')}
                          </td>
                        ))}
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num font-bold text-red-600"
                        >
                          {(s2?.examAverage ?? 0).toFixed(2)}
                        </td>
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num font-bold text-red-600"
                        >
                          {(s2?.monthlyAverage ?? 0).toFixed(2)}
                        </td>
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num font-bold text-red-600"
                        >
                          {(s2?.semesterAverage ?? 0).toFixed(2)}
                        </td>
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num font-bold"
                        >
                          {s2?.rank ?? 1}
                        </td>
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className={`border border-slate-700 text-center align-middle font-bold ${
                            (s2?.grade ?? 'F') === 'F' ? 'text-red-600' : 'text-slate-900'
                          }`}
                        >
                          {s2?.grade ?? 'F'}
                        </td>
                        {DOMAIN_GRADES.map((dom) => (
                          <td
                            key={`s2-${dom.key}`}
                            style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                            className="border border-slate-700 text-center align-middle"
                          >
                            {s2Dom[dom.key] || ''}
                          </td>
                        ))}
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num font-bold text-red-600"
                        >
                          {(ann?.annualAverage ?? 0).toFixed(2)}
                        </td>
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 text-center align-middle font-mono-num font-bold"
                        >
                          {ann?.rank ?? 1}
                        </td>
                        <td
                          style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                          className={`border border-slate-700 text-center align-middle font-bold ${
                            (ann?.grade ?? 'F') === 'F' ? 'text-red-600' : 'text-slate-900'
                          }`}
                        >
                          {ann?.grade ?? 'F'}
                        </td>
                        {DOMAIN_GRADES.map((dom) => (
                          <td
                            key={`ann-${dom.key}`}
                            style={{ padding: `${padY}px 1px`, fontSize: `${tdFontPx}px` }}
                            className="border border-slate-700 text-center align-middle"
                          >
                            {annDom[dom.key] || ''}
                          </td>
                        ))}
                        <td
                          style={{
                            padding: `${padY}px 2px`,
                            fontSize: `${Math.max(8, tdFontPx - 1.5)}px`,
                          }}
                          className="border border-slate-700 text-left align-middle break-words"
                        >
                          {remarks[stu.id] || ''}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* 3-Column Footer: Director | Teacher & Dates | Score Distribution */}
      <div className="flex items-start justify-between gap-5 mt-1.5 px-5 pb-2">
        {docConfig.showDirectorBlock ? (
          <div className="relative isolate overflow-visible text-center min-w-[200px] pt-2 pb-1.5">
            <div
              style={{ fontSize: `${Math.max(10, docConfig.footerFontSize - 0.5)}px` }}
              className="relative z-[2] font-['Moul','Hanuman',serif] font-normal leading-relaxed"
            >
              {resolvedDirectorLine1}
            </div>
            <div
              style={{ fontSize: `${Math.max(10, docConfig.footerFontSize - 0.5)}px` }}
              className="relative z-[2] font-['Moul','Hanuman',serif] font-normal leading-relaxed mt-0.5"
            >
              {resolvedDirectorTitle}
            </div>
            <PrincipalApprovalSlot
              reportType="score_sheet"
              periodKey={approvalPeriodKey}
              periodLabel={periodSubtitleLabel}
              gapHeightPx={docConfig.directorNameGapPx}
              stampSizePx={calcPrincipalStampSizePx({
                orientation: 'landscape',
                widthPx: SHEET_WIDTH_PX,
                marginLeftMm: docConfig.marginLeftMm,
                marginRightMm: docConfig.marginRightMm,
              })}
              stampOffsetTopPx={Math.round(Math.max(10, docConfig.footerFontSize - 0.5) * 3.8 + 6)}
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
                  fontSize: `${docConfig.footerFontSize + 1}px`,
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

        <div className="text-center min-w-[260px] pb-1.5">
          <div
            style={{ fontSize: `${docConfig.footerFontSize}px` }}
            className="leading-relaxed"
          >
            {resolvedLunarDate}
          </div>
          <div
            style={{ fontSize: `${docConfig.footerFontSize}px` }}
            className="leading-relaxed mt-0.5"
          >
            {resolvedSolarDate}
          </div>
          <div
            style={{ fontSize: `${Math.max(10, docConfig.footerFontSize - 0.5)}px` }}
            className="font-['Moul','Hanuman',serif] font-normal leading-relaxed mt-1"
          >
            {resolvedTeacherTitle}
          </div>
          <TeacherSignatureSlot
            signed={docConfig.teacherSigned}
            reportType="score_sheet"
            periodKey={approvalPeriodKey}
            onToggleSigned={(next) => {
              updateDocConfig('teacherSigned', next);
              void syncTeacherSignature({
                reportType: 'score_sheet',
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
                fontSize: `${docConfig.footerFontSize + 1}px`,
                position: 'relative',
                left: `${docConfig.teacherNameOffsetX}px`,
              }}
              className="font-bold leading-[1.85] pb-2"
            >
              {resolvedSignTeacherName}
            </div>
          )}
        </div>

        {docConfig.showDistribution ? (
          <div
            style={{ fontSize: `${docConfig.footerFontSize}px` }}
            className="flex items-center gap-2 leading-[1.7]"
          >
            <div className="font-bold whitespace-nowrap">សរុបសិស្សបានមធ្យមភាគ</div>
            <svg
              width="14"
              height={Math.max(76, Math.round(docConfig.footerFontSize * 8.5 + 4))}
              viewBox={`0 0 14 ${Math.max(76, Math.round(docConfig.footerFontSize * 8.5 + 4))}`}
              fill="none"
              className="shrink-0"
              aria-hidden="true"
            >
              {(() => {
                const h = Math.max(76, Math.round(docConfig.footerFontSize * 8.5 + 4));
                const mid = h / 2;
                return (
                  <path
                    d={`M12 2 C7 2, 7 8, 7 15 L7 ${mid - 7} C7 ${mid - 2.5}, 4.5 ${mid}, 2 ${mid} C4.5 ${mid}, 7 ${mid + 2.5}, 7 ${mid + 7} L7 ${h - 15} C7 ${h - 8}, 7 ${h - 2}, 12 ${h - 2}`}
                    stroke="#0f172a"
                    strokeWidth="1.25"
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                );
              })()}
            </svg>
            <div className="flex flex-col gap-0.5 font-mono-num">
              {activeDistribution.map((b) => (
                <div key={b.label} className="flex items-center gap-2.5 whitespace-nowrap">
                  <span className="min-w-[84px] inline-block">{b.label}</span>
                  <span>មាន</span>
                  <span className="min-w-[18px] text-right inline-block">{b.count}</span>
                  <span>នាក់</span>
                  <span>ស្រី</span>
                  <span className="min-w-[18px] text-right inline-block">{b.femaleCount}</span>
                  <span>នាក់</span>
                  <span className="min-w-[34px] text-right inline-block">{b.percent}%</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div />
        )}
      </div>
    </div>
  );

  // ==================== EDITOR PANEL ====================
  const docEditorTabsBar = (
    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
      {[
        { id: 'table' as const, label: 'តារាង' },
        { id: 'margins' as const, label: 'Margins' },
        { id: 'header-sign' as const, label: 'ក្បាល & ហត្ថលេខា' },
      ].map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => setDocEditorTab(tab.id)}
          className={`h-8 px-2 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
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

  const renderSliderControl = (opts: {
    label: string;
    valueLabel: string;
    value: number;
    min: number;
    max: number;
    step: number;
    onChange: (val: number) => void;
    leftSymbol?: string;
    rightSymbol?: string;
    resetAction?: () => void;
  }) => (
    <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-700 dark:text-slate-200">
        <span>{opts.label}</span>
        <div className="flex items-center gap-2">
          {opts.resetAction && (
            <button
              type="button"
              onClick={opts.resetAction}
              className="text-[10px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              កណ្តាល
            </button>
          )}
          <span className="font-mono-num text-blue-600 dark:text-blue-400">
            {opts.valueLabel}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => opts.onChange(Math.max(opts.min, Number((opts.value - opts.step).toFixed(1))))}
          className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
        >
          {opts.leftSymbol || '-'}
        </button>
        <input
          type="range"
          min={opts.min}
          max={opts.max}
          step={opts.step}
          value={opts.value}
          onChange={(e) => opts.onChange(Number(e.target.value))}
          className="w-full accent-blue-600 cursor-pointer"
        />
        <button
          type="button"
          onClick={() => opts.onChange(Math.min(opts.max, Number((opts.value + opts.step).toFixed(1))))}
          className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center cursor-pointer shrink-0"
        >
          {opts.rightSymbol || '+'}
        </button>
      </div>
    </div>
  );

  const docEditorContent = (
    <div className="space-y-3">
      {docEditorTab === 'table' && (
        <div className="space-y-2.5">
          {renderSliderControl({
            label: 'កម្ពស់ជួរតារាង (Row)',
            valueLabel: `${docConfig.rowPaddingY} px`,
            value: docConfig.rowPaddingY,
            min: 2,
            max: 12,
            step: 1,
            onChange: (v) => updateDocConfig('rowPaddingY', v),
          })}
          {renderSliderControl({
            label: 'កម្ពស់ក្បាលតារាងបញ្ឈរ',
            valueLabel: `${docConfig.headerHeightPx} px`,
            value: docConfig.headerHeightPx,
            min: 68,
            max: 130,
            step: 2,
            onChange: (v) => updateDocConfig('headerHeightPx', v),
          })}
          {renderSliderControl({
            label: 'ទំហំអក្សរក្នុងតារាង',
            valueLabel: `${docConfig.tableFontSize} px`,
            value: docConfig.tableFontSize,
            min: 8,
            max: 13,
            step: 0.5,
            onChange: (v) => updateDocConfig('tableFontSize', v),
          })}
          {renderSliderControl({
            label: 'ទំហំអក្សរផ្នែកហត្ថលេខា',
            valueLabel: `${docConfig.footerFontSize} px`,
            value: docConfig.footerFontSize,
            min: 10,
            max: 15,
            step: 0.5,
            onChange: (v) => updateDocConfig('footerFontSize', v),
          })}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-2">
            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
              ពណ៌ផ្ទៃក្បាលតារាង
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { id: 'white' as const, label: 'ស' },
                { id: 'tinted' as const, label: 'ប្រផេះស្រាល' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateDocConfig('headerBgMode', opt.id)}
                  className={`h-8 rounded-lg border text-xs font-bold cursor-pointer ${
                    docConfig.headerBgMode === opt.id
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {docEditorTab === 'margins' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { label: 'តូច (5mm)', vals: [5, 5, 5, 5] },
              { label: 'លំនាំដើម', vals: [8, 8, 7, 7] },
              { label: 'ធំ (12mm)', vals: [12, 12, 12, 12] },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() =>
                  setDocConfig((prev) => ({
                    ...prev,
                    marginTopMm: p.vals[0],
                    marginBottomMm: p.vals[1],
                    marginLeftMm: p.vals[2],
                    marginRightMm: p.vals[3],
                  }))
                }
                className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
          {renderSliderControl({
            label: 'គែមលើ (Top)',
            valueLabel: `${docConfig.marginTopMm} mm`,
            value: docConfig.marginTopMm,
            min: 3,
            max: 22,
            step: 1,
            onChange: (v) => updateDocConfig('marginTopMm', v),
          })}
          {renderSliderControl({
            label: 'គែមក្រោម (Bottom)',
            valueLabel: `${docConfig.marginBottomMm} mm`,
            value: docConfig.marginBottomMm,
            min: 3,
            max: 22,
            step: 1,
            onChange: (v) => updateDocConfig('marginBottomMm', v),
          })}
          {renderSliderControl({
            label: 'គែមឆ្វេង (Left)',
            valueLabel: `${docConfig.marginLeftMm} mm`,
            value: docConfig.marginLeftMm,
            min: 3,
            max: 22,
            step: 1,
            onChange: (v) => updateDocConfig('marginLeftMm', v),
          })}
          {renderSliderControl({
            label: 'គែមស្តាំ (Right)',
            valueLabel: `${docConfig.marginRightMm} mm`,
            value: docConfig.marginRightMm,
            min: 3,
            max: 22,
            step: 1,
            onChange: (v) => updateDocConfig('marginRightMm', v),
          })}
        </div>
      )}

      {docEditorTab === 'header-sign' && (
        <div className="space-y-3">
          {/* Signature Dates */}
          <div className="space-y-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  ថ្ងៃខែចុះហត្ថលេខា (ចន្ទគតិ)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateDocConfig('customLunarDate', khmerOfficialDate.lunarLine)}
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    បំពេញថ្ងៃនេះ
                  </button>
                  {docConfig.customLunarDate && (
                    <button
                      type="button"
                      onClick={() => updateDocConfig('customLunarDate', '')}
                      className="text-[11px] font-semibold text-slate-500 cursor-pointer"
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
                    onClick={() => updateDocConfig('customSolarDate', defaultSolarLine)}
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    បំពេញថ្ងៃនេះ
                  </button>
                  {docConfig.customSolarDate && (
                    <button
                      type="button"
                      onClick={() => updateDocConfig('customSolarDate', '')}
                      className="text-[11px] font-semibold text-slate-500 cursor-pointer"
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
                placeholder={defaultSolarLine}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Header fields */}
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1 col-span-2">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                ចំណងជើងឯកសារ
              </span>
              <input
                type="text"
                value={docConfig.customTitle}
                onChange={(e) => updateDocConfig('customTitle', e.target.value)}
                placeholder={defaultTitle}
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
                placeholder={defaultClassLabel}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <label className="block space-y-1 col-span-2">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                រដ្ឋបាលស្រុក/ក្រុង
              </span>
              <input
                type="text"
                value={docConfig.customDistrictLine}
                onChange={(e) => updateDocConfig('customDistrictLine', e.target.value)}
                placeholder={defaultDistrictLine}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <label className="block space-y-1 col-span-2">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                ការិយាល័យអប់រំ យុវជន និងកីឡា
              </span>
              <input
                type="text"
                value={docConfig.customOfficeLine}
                onChange={(e) => updateDocConfig('customOfficeLine', e.target.value)}
                placeholder={defaultOfficeLine}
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
                placeholder={defaultSchoolLine}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
          </div>

          {/* Toggles */}
          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={docConfig.showDistribution}
                onChange={(e) => updateDocConfig('showDistribution', e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>បង្ហាញសរុបសិស្សបានមធ្យមភាគ (៥ កម្រិត)</span>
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

          {/* Director & Teacher Names */}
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
                តួនាទី (គ្រូ)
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
                placeholder={baseTeacherName || 'ឈ្មោះគ្រូបន្ទុកថ្នាក់'}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
          </div>

          {/* Director & Teacher Name Positioning */}
          {docConfig.showDirectorBlock && (
            <div className="space-y-2 pt-1">
              {renderSliderControl({
                label: 'គម្លាតពីនាយកសាលា ទៅ ឈ្មោះ',
                valueLabel: `${docConfig.directorNameGapPx} px`,
                value: docConfig.directorNameGapPx,
                min: 8,
                max: 110,
                step: 2,
                onChange: (v) => updateDocConfig('directorNameGapPx', v),
              })}
              {renderSliderControl({
                label: 'រំកិលឈ្មោះនាយក (ឆ្វេង / ស្តាំ)',
                valueLabel:
                  docConfig.directorNameOffsetX === 0
                    ? '0 px'
                    : docConfig.directorNameOffsetX < 0
                    ? `← ${Math.abs(docConfig.directorNameOffsetX)} px`
                    : `${docConfig.directorNameOffsetX} px →`,
                value: docConfig.directorNameOffsetX,
                min: -100,
                max: 100,
                step: 2,
                leftSymbol: '←',
                rightSymbol: '→',
                onChange: (v) => updateDocConfig('directorNameOffsetX', v),
                resetAction:
                  docConfig.directorNameOffsetX !== 0
                    ? () => updateDocConfig('directorNameOffsetX', 0)
                    : undefined,
              })}
            </div>
          )}

          <div className="space-y-2 pt-1">
            {renderSliderControl({
              label: 'គម្លាតពីគ្រូបន្ទុកថ្នាក់ ទៅ ឈ្មោះ',
              valueLabel: `${docConfig.teacherNameGapPx} px`,
              value: docConfig.teacherNameGapPx,
              min: 8,
              max: 110,
              step: 2,
              onChange: (v) => updateDocConfig('teacherNameGapPx', v),
            })}
            {renderSliderControl({
              label: 'រំកិលឈ្មោះគ្រូ (ឆ្វេង / ស្តាំ)',
              valueLabel:
                docConfig.teacherNameOffsetX === 0
                  ? '0 px'
                  : docConfig.teacherNameOffsetX < 0
                  ? `← ${Math.abs(docConfig.teacherNameOffsetX)} px`
                  : `${docConfig.teacherNameOffsetX} px →`,
              value: docConfig.teacherNameOffsetX,
              min: -100,
              max: 100,
              step: 2,
              leftSymbol: '←',
              rightSymbol: '→',
              onChange: (v) => updateDocConfig('teacherNameOffsetX', v),
              resetAction:
                docConfig.teacherNameOffsetX !== 0
                  ? () => updateDocConfig('teacherNameOffsetX', 0)
                  : undefined,
            })}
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

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Top Sub-Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="ត្រឡប់ទៅរបាយការណ៍ពិន្ទុសិស្ស"
            className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-xs flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
              តារាងស្រង់ពិន្ទុ
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {periodSubtitleLabel} · {defaultClassLabel}
            </p>
          </div>
        </div>
      </div>

      {/* Unified Period & Actions Card */}
      <div className="surface-card rounded-2xl p-3.5 sm:p-4">
        <div className="flex items-center justify-between gap-2 mb-2">
          <label
            htmlFor="score-sheet-period-select"
            className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 leading-snug"
          >
            ជ្រើសរើស ប្រចាំខែ ឆមាសទី១ ឬឆមាសទី២ និងប្រចាំឆ្នាំ
          </label>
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
        <div className="relative max-w-sm">
          <Calendar className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            id="score-sheet-period-select"
            value={periodType === 'monthly' ? `monthly:${selectedMonth}` : periodType}
            onChange={(e) => {
              const val = e.target.value;
              if (val.startsWith('monthly:')) {
                const m = Number(val.slice('monthly:'.length));
                setPeriodType('monthly');
                if (!Number.isNaN(m)) setSelectedMonth(m);
              } else if (val === 'semester1' || val === 'semester2') {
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
              <option value="semester1">ប្រចាំឆមាសទី១</option>
              <option value="semester2">ប្រចាំឆមាសទី២ និងប្រចាំឆ្នាំ</option>
            </optgroup>
          </select>
          <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {/* Main Sheet Preview + Desktop Right-Side Editor */}
      <div
        className={
          isDocEditorOpen
            ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_380px] lg:gap-4 lg:items-start'
            : ''
        }
      >
        <div className="bg-slate-100/80 dark:bg-slate-900/50 text-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-700 shadow-sm overflow-hidden min-w-0">
          <div className="p-2 sm:p-4">
            <ScaledLandscapeSheet>{liveSheetPaper}</ScaledLandscapeSheet>
          </div>
        </div>

        {/* Desktop Right-Side Sticky Editor */}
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
                    onClick={resetDocConfig}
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
            <div className="flex-1 overflow-y-auto p-3.5">{docEditorContent}</div>
          </aside>
        )}
      </div>

      {/* Mobile Split-Screen Live Editor */}
      {isDocEditorOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="lg:hidden fixed inset-0 z-[105] flex flex-col bg-slate-900/60 backdrop-blur-xs">
            <div className="flex-1 min-h-0 flex flex-col justify-center p-2 overflow-auto">
              <div className="w-full max-w-lg mx-auto bg-white rounded-xl shadow-lg overflow-hidden p-1">
                <ScaledLandscapeSheet>{liveSheetPaper}</ScaledLandscapeSheet>
              </div>
            </div>
            <div className="h-[50dvh] bg-white dark:bg-slate-900 rounded-t-2xl shadow-2xl border-t border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden">
              <div className="px-3.5 pt-2.5 pb-2 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
                <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto" />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      កែប្រែឯកសារ
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={resetDocConfig}
                      className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>លំនាំដើម</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsDocEditorOpen(false)}
                      className="h-7 px-2.5 rounded-lg bg-blue-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      រួចរាល់
                    </button>
                  </div>
                </div>
                {docEditorTabsBar}
              </div>
              <div className="flex-1 overflow-y-auto p-3.5 pb-6">{docEditorContent}</div>
            </div>
          </div>,
          document.body
        )}

      {/* Full-Screen Landscape PDF Preview Modal */}
      {pdfPreviewModal.open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-slate-950/92 flex flex-col">
            <div className="px-3 sm:px-5 py-3 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-white truncate">
                  {pdfPreviewModal.title}
                </h3>
                <p className="text-[11px] text-slate-400 truncate">
                  ទម្រង់សន្លឹកផ្តេក A4 (Landscape)
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  disabled={pdfPreviewModal.loading || pdfPreviewModal.pageDataUrls.length === 0}
                  onClick={handlePrintScoreSheetPdf}
                  className="h-9 px-3 sm:px-3.5 rounded-xl border border-slate-500/80 bg-transparent hover:bg-white/10 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>បោះពុម្ព</span>
                </button>
                {pdfPreviewModal.blob && !pdfPreviewModal.loading && (
                  <button
                    type="button"
                    onClick={() => void handleDownloadFromPreviewModal()}
                    className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    {pdfPreviewModal.downloaded ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>រួចរាល់</span>
                      </>
                    ) : isIosDevice() ? (
                      <>
                        <Share2 className="w-4 h-4" />
                        <span>រក្សាទុក / ចែករំលែក PDF</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" />
                        <span>ទាញយក PDF</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={closePdfPreviewModal}
                  aria-label="បិទ"
                  className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {pdfPreviewModal.showDirectLinkNotice && pdfPreviewModal.blobUrl && (
              <div className="bg-amber-950/90 border-b border-amber-700/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100 shrink-0">
                <span>
                  ប្រសិនបើមិនអាចទាញយកផ្ទាល់លើទូរសព្ទ iPhone សូមចុចបើកឯកសារ PDF ខាងស្តាំ។
                </span>
                <a
                  href={pdfPreviewModal.blobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>បើក PDF</span>
                </a>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-5">
              {pdfPreviewModal.loading ? (
                <div className="min-h-[420px] flex flex-col items-center justify-center gap-3 text-slate-200">
                  <Loader2 className="w-9 h-9 animate-spin text-white" />
                  <span className="text-xs sm:text-sm font-semibold">
                    កំពុងរៀបចំទំព័រ PDF សន្លឹកផ្តេក...
                  </span>
                </div>
              ) : pdfPreviewModal.error ? (
                <div className="max-w-lg mx-auto mt-12 rounded-xl border border-rose-500/50 bg-rose-950/80 p-4 text-xs sm:text-sm text-rose-200 text-center">
                  {pdfPreviewModal.error}
                </div>
              ) : (
                pdfPreviewModal.pageDataUrls.map((src, pageIdx) => {
                  const topMm = pdfPreviewModal.marginsMm?.top ?? 8;
                  const rightMm = pdfPreviewModal.marginsMm?.right ?? 7;
                  const bottomMm = pdfPreviewModal.marginsMm?.bottom ?? 8;
                  const leftMm = pdfPreviewModal.marginsMm?.left ?? 7;
                  return (
                    <div key={`score-pdf-page-${pageIdx}`} className="space-y-3">
                      <div className="max-w-[1040px] mx-auto w-full">
                        <div
                          style={{
                            aspectRatio: '297 / 210',
                            paddingTop: `${(topMm / 297) * 100}%`,
                            paddingRight: `${(rightMm / 297) * 100}%`,
                            paddingBottom: `${(bottomMm / 297) * 100}%`,
                            paddingLeft: `${(leftMm / 297) * 100}%`,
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
