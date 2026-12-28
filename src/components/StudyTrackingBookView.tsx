import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Printer,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import {
  AttendanceByMonth,
  ClassSettings,
  KHMER_MONTHS,
  MonthlyScoresByMonth,
  RemarksMap,
  ScoreMap,
  Student,
  getMonthKey,
  getMonthlyScoresMonthYear,
  getResolvedMonthlySubjectGroups,
  getResolvedSemesterExamSubjects,
} from '../types/gradebook';
import {
  computeCombinedMonthlyResults,
  computeLetterGrade,
  computeMonthlyResults,
  computeSemesterResults,
  computeStudentAttendanceSummary,
  getCalendarYearForAcademicMonth,
  getDaysInMonth,
} from '../utils/calculations';
import {
  formatKhmerOfficialDate,
  getShortSchoolLocationName,
  toKhmerDigits,
} from '../utils/khmerCalendar';
import {
  TeacherSignatureSlot,
  buildTeacherSignaturePdfGapHtml,
} from './TeacherSignatureSlot';
import { MottoDivider, getMottoDividerHtml } from './MottoDivider';
import { useCloudDocConfigSync } from '../hooks/useCloudDocConfigSync';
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
  PdfMarginsMm,
  renderCustomHtmlPagesPdfPreview,
} from '../services/pdfExport';
import {
  isIosDevice,
  isIosThirdPartyBrowser,
  shareFileViaNativeSheet,
  triggerExcelDownload,
} from '../services/excelExport';

export type BookletPeriodType = 'monthly' | 'semester1' | 'semester2';

interface StudyTrackingDocConfig extends SignatureStampAdjustValues {
  ministryLine: string;
  customSchoolName: string;
  teacherPhone: string;
  bookletTitle: string;
  customClassLine: string;
  customAcademicYear: string;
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
  parentFeedbackTitle: string;
  remarkLabel: string;
  remarkMode: 'auto' | 'blank';
  customTeacherRemarks: Record<string, string>;
  borderColor: string;
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  tableFontSize: number;
  coverScale: number;
}

const STUDY_TRACKING_CONFIG_STORAGE_KEY = 'khmer_classbook_study_tracking_doc_config_v1';
const BOOKLET_WIDTH_PX = 1120;
const BOOKLET_HEIGHT_PX = 776;
const A4_LANDSCAPE_HEIGHT_PX = Math.round((BOOKLET_WIDTH_PX * 210) / 297);
const ACADEMIC_MONTH_ORDER = [11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const GRADE_COLUMNS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

const GRADE_COLORS: Record<(typeof GRADE_COLUMNS)[number], string> = {
  A: '#16a34a',
  B: '#2563eb',
  C: '#ea580c',
  D: '#dc2626',
  E: '#0f172a',
  F: '#dc2626',
};

const DEFAULT_STUDY_TRACKING_CONFIG: StudyTrackingDocConfig = {
  ministryLine: 'ក្រសួងអប់រំ យុវជន និងកីឡា',
  customSchoolName: '',
  teacherPhone: '',
  bookletTitle: 'សៀវភៅតាមដានការសិក្សា',
  customClassLine: '',
  customAcademicYear: '',
  customLunarDate: '',
  customSolarDate: '',
  showDirectorBlock: true,
  directorLine1: 'បានឃើញ និងឯកភាព',
  directorTitle: 'នាយកសាលា',
  directorName: '',
  directorNameGapPx: 38,
  directorNameOffsetX: 0,
  teacherTitle: 'គ្រូបន្ទុកថ្នាក់',
  customTeacherName: '',
  teacherNameGapPx: 38,
  teacherNameOffsetX: 0,
  teacherSigned: false,
  parentFeedbackTitle: 'មតិរបស់មាតាបិតាឬអាណាព្យាបាល',
  remarkLabel: 'មូលវិចារគ្រូបន្ទុកថ្នាក់',
  remarkMode: 'auto',
  customTeacherRemarks: {},
  borderColor: '#0b2e64',
  marginTopMm: 5,
  marginBottomMm: 5,
  marginLeftMm: 5,
  marginRightMm: 5,
  tableFontSize: 10.5,
  coverScale: 100,
  ...DEFAULT_SIGNATURE_STAMP_ADJUST,
};

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function normalizeStudyTrackingDocConfig(
  parsed: Partial<StudyTrackingDocConfig>
): StudyTrackingDocConfig {
  const str = (val: unknown, fallback = '') => (typeof val === 'string' ? val : fallback);
  const rawBorder = str(parsed.borderColor, DEFAULT_STUDY_TRACKING_CONFIG.borderColor);
  const safeBorder = /^#[0-9a-fA-F]{6}$/.test(rawBorder)
    ? rawBorder
    : DEFAULT_STUDY_TRACKING_CONFIG.borderColor;
  return {
    ministryLine: str(parsed.ministryLine, DEFAULT_STUDY_TRACKING_CONFIG.ministryLine),
    customSchoolName: str(parsed.customSchoolName),
    teacherPhone: str(parsed.teacherPhone),
    bookletTitle: str(parsed.bookletTitle, DEFAULT_STUDY_TRACKING_CONFIG.bookletTitle),
    customClassLine: str(parsed.customClassLine),
    customAcademicYear: str(parsed.customAcademicYear),
    customLunarDate: str(parsed.customLunarDate),
    customSolarDate: str(parsed.customSolarDate),
    showDirectorBlock:
      typeof parsed.showDirectorBlock === 'boolean'
        ? parsed.showDirectorBlock
        : DEFAULT_STUDY_TRACKING_CONFIG.showDirectorBlock,
    directorLine1: str(parsed.directorLine1, DEFAULT_STUDY_TRACKING_CONFIG.directorLine1),
    directorTitle: str(parsed.directorTitle, DEFAULT_STUDY_TRACKING_CONFIG.directorTitle),
    directorName: str(parsed.directorName),
    directorNameGapPx: clampNum(
      parsed.directorNameGapPx,
      6,
      100,
      DEFAULT_STUDY_TRACKING_CONFIG.directorNameGapPx
    ),
    directorNameOffsetX: clampNum(
      parsed.directorNameOffsetX,
      -80,
      80,
      DEFAULT_STUDY_TRACKING_CONFIG.directorNameOffsetX
    ),
    teacherTitle: str(parsed.teacherTitle, DEFAULT_STUDY_TRACKING_CONFIG.teacherTitle),
    customTeacherName: str(parsed.customTeacherName),
    teacherNameGapPx: clampNum(
      parsed.teacherNameGapPx,
      6,
      100,
      DEFAULT_STUDY_TRACKING_CONFIG.teacherNameGapPx
    ),
    teacherNameOffsetX: clampNum(
      parsed.teacherNameOffsetX,
      -80,
      80,
      DEFAULT_STUDY_TRACKING_CONFIG.teacherNameOffsetX
    ),
    teacherSigned:
      typeof parsed.teacherSigned === 'boolean'
        ? parsed.teacherSigned
        : DEFAULT_STUDY_TRACKING_CONFIG.teacherSigned,
    ...normalizeSignatureStampAdjust(parsed),
    parentFeedbackTitle: str(
      parsed.parentFeedbackTitle,
      DEFAULT_STUDY_TRACKING_CONFIG.parentFeedbackTitle
    ),
    remarkLabel: str(parsed.remarkLabel, DEFAULT_STUDY_TRACKING_CONFIG.remarkLabel),
    remarkMode: parsed.remarkMode === 'blank' ? 'blank' : 'auto',
    customTeacherRemarks: (() => {
      const raw = parsed.customTeacherRemarks;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
      const out: Record<string, string> = {};
      let count = 0;
      for (const [k, v] of Object.entries(raw)) {
        if (count >= 200) break;
        if (typeof k === 'string' && k.trim().length > 0 && k.length <= 180 && typeof v === 'string') {
          const trimmed = v.trim().slice(0, 200);
          if (trimmed) {
            out[k] = trimmed;
            count++;
          }
        }
      }
      return out;
    })(),
    borderColor: safeBorder,
    marginTopMm: clampNum(parsed.marginTopMm, 3, 20, DEFAULT_STUDY_TRACKING_CONFIG.marginTopMm),
    marginBottomMm: clampNum(
      parsed.marginBottomMm,
      3,
      20,
      DEFAULT_STUDY_TRACKING_CONFIG.marginBottomMm
    ),
    marginLeftMm: clampNum(parsed.marginLeftMm, 3, 20, DEFAULT_STUDY_TRACKING_CONFIG.marginLeftMm),
    marginRightMm: clampNum(
      parsed.marginRightMm,
      3,
      20,
      DEFAULT_STUDY_TRACKING_CONFIG.marginRightMm
    ),
    tableFontSize: clampNum(
      parsed.tableFontSize,
      8.5,
      12.5,
      DEFAULT_STUDY_TRACKING_CONFIG.tableFontSize
    ),
    coverScale: clampNum(parsed.coverScale, 85, 115, DEFAULT_STUDY_TRACKING_CONFIG.coverScale),
  };
}

function loadLocalStudyTrackingConfig(): StudyTrackingDocConfig {
  if (typeof window === 'undefined') return DEFAULT_STUDY_TRACKING_CONFIG;
  try {
    const raw = window.localStorage.getItem(STUDY_TRACKING_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_STUDY_TRACKING_CONFIG;
    return normalizeStudyTrackingDocConfig(JSON.parse(raw) as Partial<StudyTrackingDocConfig>);
  } catch {
    return DEFAULT_STUDY_TRACKING_CONFIG;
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

function pad2Khmer(n: number): string {
  return toKhmerDigits(String(Math.max(0, Math.floor(n))).padStart(2, '0'));
}

function formatScoreCell(val: number | undefined): string {
  if (typeof val !== 'number' || Number.isNaN(val)) return '';
  if (Number.isInteger(val)) return String(val);
  return Number(val.toFixed(2)).toString();
}

function formatClassShortLabel(rawClassName: string): string {
  const cleaned = rawClassName.trim().replace(/^ថ្នាក់ទី\s*/, '').trim();
  if (!cleaned) return '.......';
  return toKhmerDigits(cleaned);
}

function ensureKhmerPeriod(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (/[។៕!?….]$/.test(trimmed)) return trimmed;
  return `${trimmed}។`;
}

const GOOD_REMARKS = [
  'ខិតខំរៀនសូត្រ និងគោរពវិន័យសាលាបានល្អ',
  'យកចិត្តទុកដាក់រៀនសូត្រ និងមានសីលធម៌ល្អ',
  'រៀនពូកែ ក្លាហាន និងចេះជួយមិត្តភក្តិបានល្អ',
  'មានការតស៊ូព្យាយាមរៀនសូត្រ និងធ្វើកិច្ចការបានល្អ',
  'គោរពគ្រូបង្រៀន មានសណ្ដាប់ធ្នាប់ និងរៀនសូត្របានល្អ',
];

const FAIR_REMARKS = [
  'មានការយកចិត្តទុកដាក់រៀនសូត្រ គួរខិតខំបន្ថែមទៀត',
  'ការសិក្សាស្ថិតក្នុងកម្រិតបង្គួរ សូមព្យាយាមបន្ថែម',
  'គោរពវិន័យបានល្អ គួររំលឹកមេរៀនបន្ថែមនៅផ្ទះ',
  'មានសីលធម៌ល្អ សូមខិតខំប្រឹងប្រែងរៀនសូត្របន្ថែម',
];

const WEAK_REMARKS = [
  'មិនសូវយកចិត្តទុកដាក់ក្នុងការរៀនសូត្រ',
  'ពុំសូវយកចិត្តទុកដាក់ស្ដាប់គ្រូពន្យល់',
  'គួរខិតខំរំលឹកមេរៀន និងធ្វើកិច្ចការផ្ទះបន្ថែម',
  'ត្រូវយកចិត្តទុកដាក់រៀនសូត្រ និងស្ដាប់គ្រូបន្ថែមទៀត',
  'សូមមាតាបិតាជួយតាមដានការសិក្សារបស់កូននៅផ្ទះផង',
];

function stableTextHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function buildWeakSubjectRemark(label: string): string {
  const clean = label.trim();
  if (/អាន|អំណាន/.test(clean)) {
    return 'សូមមាតាបិតាជួយបង្រៀនអានបន្ថែមនៅផ្ទះផង';
  }
  if (/សរសេរ|តែងសេច/.test(clean)) {
    return 'សូមមាតាបិតាជួយបង្រៀនសរសេរបន្ថែមនៅផ្ទះផង';
  }
  if (/ស្ដាប់|ស្តាប់|និយាយ/.test(clean)) {
    return 'សូមមាតាបិតាជួយហ្វឹកហាត់ស្ដាប់ និងនិយាយបន្ថែមនៅផ្ទះ';
  }
  if (/គណិត|ចំនួន|រង្វាស់|ធរណី|ពីជ|ស្ថិតិ/.test(clean)) {
    return 'សូមមាតាបិតាជួយបង្រៀនគណិតវិទ្យាបន្ថែមនៅផ្ទះផង';
  }
  return `សូមមាតាបិតាជួយបង្រៀន${clean}បន្ថែមនៅផ្ទះផង`;
}

function generateAutoTeacherRemark(params: {
  studentId: string;
  periodSeed: string;
  grade: string;
  maxScore: number;
  rows: BookletTableRowDef[];
  scores: Record<string, number | undefined>;
}): string {
  const { studentId, periodSeed, grade, maxScore, rows, scores } = params;
  const safeMax = maxScore > 0 ? maxScore : 10;
  const weakThreshold = safeMax * 0.5;

  let hasAnyScore = false;
  const weakItems: Array<{ label: string; score: number; isReading: boolean }> = [];

  for (const row of rows) {
    if (!row.subjectKey) continue;
    const val = scores[row.subjectKey];
    if (typeof val !== 'number' || Number.isNaN(val)) continue;
    hasAnyScore = true;
    if (val < weakThreshold) {
      const label = (row.subLabel || row.groupLabel || '').trim();
      if (label) {
        weakItems.push({
          label,
          score: val,
          isReading: /អាន|អំណាន/.test(label),
        });
      }
    }
  }

  if (!hasAnyScore) {
    return 'សូមខិតខំយកចិត្តទុកដាក់ក្នុងការរៀនសូត្រ';
  }

  // Prioritize specific parent-support remark if student scored weakly in reading or another subject
  if (weakItems.length > 0) {
    const readingWeak = weakItems.find((w) => w.isReading);
    if (readingWeak) {
      return buildWeakSubjectRemark(readingWeak.label);
    }
    weakItems.sort((a, b) => a.score - b.score);
    return buildWeakSubjectRemark(weakItems[0].label);
  }

  const hash = stableTextHash(`${studentId}::${periodSeed}`);
  if (grade === 'A' || grade === 'B') {
    return GOOD_REMARKS[hash % GOOD_REMARKS.length];
  }
  if (grade === 'C') {
    return FAIR_REMARKS[hash % FAIR_REMARKS.length];
  }
  return WEAK_REMARKS[hash % WEAK_REMARKS.length];
}

interface BookletTableRowDef {
  no?: string;
  noRowSpan?: number;
  groupLabel?: string;
  groupRowSpan?: number;
  groupColSpan?: number;
  subLabel?: string;
  subShaded?: boolean;
  subjectKey?: string;
  isStandalone?: boolean;
}

const ScaledLandscapeBooklet: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setScale(Math.min(1, w / BOOKLET_WIDTH_PX));
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={wrapRef} className="w-full overflow-hidden">
      <div
        className="mx-auto relative"
        style={{
          width: `${Math.round(BOOKLET_WIDTH_PX * scale)}px`,
          height: `${Math.round(A4_LANDSCAPE_HEIGHT_PX * scale)}px`,
        }}
      >
        <div
          style={{
            width: `${BOOKLET_WIDTH_PX}px`,
            height: `${A4_LANDSCAPE_HEIGHT_PX}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
};

interface StudyTrackingBookViewProps {
  onBack: () => void;
  settings: ClassSettings;
  students: Student[];
  monthlyScoresByMonth: MonthlyScoresByMonth;
  semester1Scores: ScoreMap;
  semester2Scores: ScoreMap;
  attendanceByMonth?: AttendanceByMonth;
  remarks: RemarksMap;
  teacherDisplayName?: string;
  userId?: string | null;
}

export const StudyTrackingBookView: React.FC<StudyTrackingBookViewProps> = ({
  onBack,
  settings,
  students,
  monthlyScoresByMonth,
  semester1Scores,
  semester2Scores,
  attendanceByMonth = {},
  remarks,
  teacherDisplayName,
  userId,
}) => {
  const { profile } = useUserProfileContext();
  const {
    getApproval,
    syncTeacherSignature,
    isPrincipalReviewMode,
    initialPeriodType,
    initialMonth,
  } = useReportApprovalContext();
  const initialPeriod = getMonthlyScoresMonthYear(settings);

  const [periodType, setPeriodType] = useState<BookletPeriodType>(
    initialPeriodType === 'semester1' || initialPeriodType === 'semester2'
      ? initialPeriodType
      : 'monthly'
  );
  const [selectedMonth, setSelectedMonth] = useState<number>(
    initialMonth ?? initialPeriod.month
  );
  const [selectedStudentId, setSelectedStudentId] = useState<string>(students[0]?.id || '');

  const [docConfig, setDocConfig] = useState<StudyTrackingDocConfig>(() =>
    isPrincipalReviewMode
      ? { ...DEFAULT_STUDY_TRACKING_CONFIG }
      : loadLocalStudyTrackingConfig()
  );
  const [isDocEditorOpen, setIsDocEditorOpen] = useState(false);
  const [docEditorTab, setDocEditorTab] = useState<'cover' | 'remarks' | 'signatures' | 'margins'>(
    'cover'
  );

  const [pdfModal, setPdfModal] = useState<{
    open: boolean;
    loading: boolean;
    progressDone: number;
    progressTotal: number;
    error: string | null;
    title: string;
    filename: string;
    scope: 'single' | 'all';
    blob: Blob | null;
    previewUrl: string | null;
    pageDataUrls: string[];
    marginsMm: PdfMarginsMm;
  }>({
    open: false,
    loading: false,
    progressDone: 0,
    progressTotal: 1,
    error: null,
    title: '',
    filename: '',
    scope: 'single',
    blob: null,
    previewUrl: null,
    pageDataUrls: [],
    marginsMm: { top: 5, right: 5, bottom: 5, left: 5 },
  });

  // Sync student selection when roster changes
  useEffect(() => {
    if (students.length === 0) {
      if (selectedStudentId !== '') setSelectedStudentId('');
      return;
    }
    if (!students.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(students[0].id);
    }
  }, [students, selectedStudentId]);

  // Honor initial month when opening in Principal review mode
  useEffect(() => {
    if (initialMonth !== undefined) {
      setSelectedMonth(initialMonth);
    }
  }, [initialMonth]);

  // Persist locally (Teacher mode only)
  useEffect(() => {
    if (isPrincipalReviewMode) return;
    try {
      window.localStorage.setItem(STUDY_TRACKING_CONFIG_STORAGE_KEY, JSON.stringify(docConfig));
    } catch {
      // ignore storage errors
    }
  }, [docConfig, isPrincipalReviewMode]);

  // Sync across devices (PC / Tablet / Phone) via Firestore
  useCloudDocConfigSync<StudyTrackingDocConfig>({
    userId,
    configId: 'study_tracking_book',
    config: docConfig,
    defaultConfig: DEFAULT_STUDY_TRACKING_CONFIG,
    readOnly: isPrincipalReviewMode,
    normalize: normalizeStudyTrackingDocConfig,
    onApplyRemote: (remote) => setDocConfig(remote),
  });

  // Revoke object URL on unmount or close
  useEffect(() => {
    return () => {
      if (pdfModal.previewUrl) URL.revokeObjectURL(pdfModal.previewUrl);
    };
  }, [pdfModal.previewUrl]);

  const updateDocConfig = <K extends keyof StudyTrackingDocConfig>(
    key: K,
    value: StudyTrackingDocConfig[K]
  ) => {
    setDocConfig((prev) => ({ ...prev, [key]: value }));
  };

  const selectedMonthInfo = useMemo(
    () => KHMER_MONTHS.find((m) => m.value === selectedMonth) || KHMER_MONTHS[0],
    [selectedMonth]
  );

  const selectedMonthYear = useMemo(
    () => getCalendarYearForAcademicMonth(settings.academicYear, selectedMonth, settings.year),
    [settings.academicYear, selectedMonth, settings.year]
  );

  const officialDate = useMemo(() => formatKhmerOfficialDate(new Date()), []);
  const locationName = useMemo(
    () => getShortSchoolLocationName(settings.schoolName),
    [settings.schoolName]
  );

  const resolvedSchoolName =
    docConfig.customSchoolName.trim() || settings.schoolName.trim() || 'សាលាបឋមសិក្សា';
  const resolvedClassLabel =
    docConfig.customClassLine.trim() || formatClassShortLabel(settings.className);
  const resolvedAcademicYear = toKhmerDigits(
    docConfig.customAcademicYear.trim() || settings.academicYear
  );
  const resolvedTeacherPhone = toKhmerDigits(
    docConfig.teacherPhone.trim() || profile?.phone?.trim() || ''
  );
  const resolvedTeacherName =
    docConfig.customTeacherName.trim() || teacherDisplayName?.trim() || '';
  const resolvedLunarDate = docConfig.customLunarDate.trim() || officialDate.lunarLine;
  const resolvedSolarDate =
    docConfig.customSolarDate.trim() ||
    (locationName ? `${locationName} ,${officialDate.solarLine}` : officialDate.solarLine);

  const periodTitleBlack =
    periodType === 'monthly' ? 'ពិន្ទុ និងចំណាត់ថ្នាក់ប្រចាំខែ' : 'ពិន្ទុ និងចំណាត់ថ្នាក់';
  const periodTitleRed =
    periodType === 'monthly'
      ? selectedMonthInfo.label
      : periodType === 'semester1'
      ? 'ឆមាសទី១'
      : 'ឆមាសទី២';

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
    return `sem2-${(settings.academicYear || '').replace(/[^0-9-]/g, '') || settings.year}`;
  }, [periodType, settings.academicYear, settings.year, selectedMonth]);

  const trackingBookApproval = getApproval('study_tracking_book', approvalPeriodKey);

  // Compute table rows structure matching the 2 reference screenshots
  const tableRows: BookletTableRowDef[] = useMemo(() => {
    if (periodType === 'monthly') {
      const groups = getResolvedMonthlySubjectGroups(settings).filter((g) => !g.isCompetencyGroup);
      const out: BookletTableRowDef[] = [];
      groups.forEach((grp, gIdx) => {
        const noStr = toKhmerDigits(gIdx + 1);
        if (grp.standalone && grp.subjects.length === 1) {
          out.push({
            no: noStr,
            noRowSpan: 1,
            groupLabel: grp.subjects[0].label,
            groupColSpan: 2,
            subjectKey: grp.subjects[0].key,
            isStandalone: true,
          });
        } else {
          const groupLabel = grp.key === 'health' ? 'អប់រំកាយ សុខភាព កីឡា' : grp.label;
          grp.subjects.forEach((sub, sIdx) => {
            out.push({
              no: sIdx === 0 ? noStr : undefined,
              noRowSpan: sIdx === 0 ? grp.subjects.length : undefined,
              groupLabel: sIdx === 0 ? groupLabel : undefined,
              groupRowSpan: sIdx === 0 ? grp.subjects.length : undefined,
              subLabel: sub.label,
              subjectKey: sub.key,
            });
          });
        }
      });
      return out;
    }

    // Semester 1 & Semester 2 layout matching Screenshot 2
    const semSubjects = getResolvedSemesterExamSubjects(settings);
    const labelOf = (key: string, fallback: string) =>
      semSubjects.find((s) => s.key === key)?.label || fallback;

    return [
      // 1. ភាសាខ្មែរ (4 rows)
      {
        no: '១',
        noRowSpan: 4,
        groupLabel: 'ភាសាខ្មែរ',
        groupRowSpan: 4,
        subLabel: labelOf('sem_read', 'អំណាន'),
        subjectKey: 'sem_read',
      },
      { subLabel: labelOf('sem_listen_speak', 'ស្តាប់ និងនិយាយ'), subjectKey: 'sem_listen_speak' },
      { subLabel: labelOf('sem_dictation', 'សរសេរតាមអាន'), subjectKey: 'sem_dictation' },
      { subLabel: labelOf('sem_essay', 'តែងសេចក្តី'), subjectKey: 'sem_essay' },
      // 2. គណិតវិទ្យា (shaded sub-cell)
      {
        no: '២',
        noRowSpan: 1,
        groupLabel: labelOf('sem_math', 'គណិតវិទ្យា'),
        subShaded: true,
        subjectKey: 'sem_math',
      },
      // 3. វិទ្យាសាស្ត្រ (shaded sub-cell)
      {
        no: '៣',
        noRowSpan: 1,
        groupLabel: labelOf('sem_science', 'វិទ្យាសាស្ត្រ'),
        subShaded: true,
        subjectKey: 'sem_science',
      },
      // 4. សិក្សាសង្គម (4 rows)
      {
        no: '៤',
        noRowSpan: 4,
        groupLabel: 'សិក្សាសង្គម',
        groupRowSpan: 4,
        subLabel: labelOf('sem_moral', 'សីលធម៌-ពលរដ្ឋវិជ្ជា'),
        subjectKey: 'sem_moral',
      },
      { subLabel: labelOf('sem_geo', 'ភូមិវិទ្យា'), subjectKey: 'sem_geo' },
      { subLabel: labelOf('sem_hist', 'ប្រវត្តិវិទ្យា'), subjectKey: 'sem_hist' },
      { subLabel: labelOf('sem_art', 'គេហវិទ្យា-អប់រំសិល្បៈ'), subjectKey: 'sem_art' },
      // 5. អប់រំកាយ សុខភាព កីឡា (2 rows: active + shaded row)
      {
        no: '៥',
        noRowSpan: 2,
        groupLabel: 'អប់រំកាយ សុខភាព កីឡា',
        groupRowSpan: 2,
        subLabel: labelOf('sem_pe_health', 'អប់រំកាយ-សុខភាព'),
        subjectKey: 'sem_pe_health',
      },
      { subShaded: true },
      // 6. អប់រំបំណិនជីវិត
      {
        no: '៦',
        noRowSpan: 1,
        groupLabel: labelOf('sem_life', 'អប់រំបំណិនជីវិត'),
        groupColSpan: 2,
        subjectKey: 'sem_life',
        isStandalone: true,
      },
      // 7. ភាសាបរទេស
      {
        no: '៧',
        noRowSpan: 1,
        groupLabel: labelOf('sem_foreign', 'ភាសាបរទេស'),
        groupColSpan: 2,
        subjectKey: 'sem_foreign',
        isStandalone: true,
      },
    ];
  }, [periodType, settings]);

  // Compute all students' scores, averages, ranks, grades, and absences for selected period
  const periodMetrics = useMemo(() => {
    const scoreMapForPeriod: ScoreMap =
      periodType === 'monthly'
        ? monthlyScoresByMonth[getMonthKey(selectedMonthYear, selectedMonth)] || {}
        : periodType === 'semester1'
        ? semester1Scores
        : semester2Scores;

    if (periodType === 'monthly') {
      const monthlyRes = computeMonthlyResults(students, scoreMapForPeriod, settings.maxScore);
      const attKey = getMonthKey(selectedMonthYear, selectedMonth);
      const attMap = attendanceByMonth[attKey] || {};
      const daysCount = getDaysInMonth(selectedMonthYear, selectedMonth);

      const byStudentId: Record<
        string,
        { total: number; average: number; rank: number; grade: string; excused: number; unexcused: number }
      > = {};

      for (const stu of students) {
        const res = monthlyRes[stu.id];
        const att = computeStudentAttendanceSummary(stu.id, attMap, daysCount);
        byStudentId[stu.id] = {
          total: res?.total ?? 0,
          average: res?.average ?? 0,
          rank: res?.rank ?? 1,
          grade: res?.grade ?? 'F',
          excused: att.excused,
          unexcused: att.unexcused,
        };
      }
      return { scoreMap: scoreMapForPeriod, byStudentId };
    }

    const semMonths =
      periodType === 'semester1' ? settings.semester1Months : settings.semester2Months;
    const combinedMonthly = computeCombinedMonthlyResults(
      students,
      monthlyScoresByMonth,
      settings.academicYear,
      settings.year,
      semMonths,
      settings.maxScore
    );
    const semRes = computeSemesterResults(
      students,
      scoreMapForPeriod,
      combinedMonthly.results,
      settings.maxScore
    );
    const semExamKeys = getResolvedSemesterExamSubjects(settings).map((s) => s.key);

    const byStudentId: Record<
      string,
      { total: number; average: number; rank: number; grade: string; excused: number; unexcused: number }
    > = {};

    for (const stu of students) {
      const stuScores = scoreMapForPeriod[stu.id] || {};
      let examTotal = 0;
      for (const k of semExamKeys) {
        const v = stuScores[k];
        if (typeof v === 'number' && !Number.isNaN(v)) examTotal += v;
      }

      let excusedSum = 0;
      let unexcusedSum = 0;
      for (const m of semMonths) {
        const y = getCalendarYearForAcademicMonth(settings.academicYear, m, settings.year);
        const attMap = attendanceByMonth[getMonthKey(y, m)] || {};
        const att = computeStudentAttendanceSummary(stu.id, attMap, getDaysInMonth(y, m));
        excusedSum += att.excused;
        unexcusedSum += att.unexcused;
      }

      const res = semRes[stu.id];
      byStudentId[stu.id] = {
        total: examTotal,
        average: res?.semesterAverage ?? 0,
        rank: res?.rank ?? 1,
        grade: res?.grade ?? 'F',
        excused: excusedSum,
        unexcused: unexcusedSum,
      };
    }

    return { scoreMap: scoreMapForPeriod, byStudentId };
  }, [
    periodType,
    selectedMonth,
    selectedMonthYear,
    students,
    monthlyScoresByMonth,
    semester1Scores,
    semester2Scores,
    attendanceByMonth,
    settings,
  ]);

  const currentStudentIndex = students.findIndex((s) => s.id === selectedStudentId);
  const activeStudent = currentStudentIndex >= 0 ? students[currentStudentIndex] : students[0];

  const handleStepStudent = (delta: number) => {
    if (students.length === 0) return;
    const base = currentStudentIndex >= 0 ? currentStudentIndex : 0;
    const nextIdx = (base + delta + students.length) % students.length;
    setSelectedStudentId(students[nextIdx].id);
  };

  // HTML builder for exact PDF page export (1 student = 1 landscape A4 spread)
  const buildStudentBookletPageHtml = (student: Student): string => {
    const stuScores = periodMetrics.scoreMap[student.id] || {};
    const stats = periodMetrics.byStudentId[student.id] || {
      total: 0,
      average: 0,
      rank: 1,
      grade: 'F',
      excused: 0,
      unexcused: 0,
    };
    const periodSeed =
      periodType === 'monthly' ? `m-${selectedMonth}-${selectedMonthYear}` : periodType;
    const remarkOverrideKey = `${periodSeed}__${student.id}`;
    const customOverrideRemark = (docConfig.customTeacherRemarks[remarkOverrideKey] || '').trim();
    const stuRemark =
      docConfig.remarkMode === 'blank'
        ? ''
        : customOverrideRemark ||
          (remarks[student.id] || '').trim() ||
          generateAutoTeacherRemark({
            studentId: student.id,
            periodSeed,
            grade: stats.grade,
            maxScore: settings.maxScore,
            rows: tableRows,
            scores: stuScores,
          });
    const resolvedRemarkLabel =
      docConfig.remarkLabel.trim() || DEFAULT_STUDY_TRACKING_CONFIG.remarkLabel;
    const borderCol = docConfig.borderColor;
    const tblFont = docConfig.tableFontSize;
    const covScale = docConfig.coverScale / 100;
    const moulStyle = `font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;`;
    const bodyStyle = `font-family:'Hanuman','Khmer OS Siemreap',sans-serif;`;
    const rowPadY = periodType === 'monthly' ? 2.2 : 5.5;
    const cellLineHeight = periodType === 'monthly' ? '1.25' : '1.38';
    const rowHeightPx = periodType === 'monthly' ? 21 : 28;

    const rowsHtml = tableRows
      .map((row) => {
        const scoreVal = row.subjectKey ? stuScores[row.subjectKey] : undefined;
        const hasScore = typeof scoreVal === 'number' && !Number.isNaN(scoreVal);
        const rowGrade = hasScore ? computeLetterGrade(scoreVal, settings.maxScore) : '';
        const noCell = row.no
          ? `<td rowspan="${row.noRowSpan || 1}" style="width:28px;text-align:center;font-size:${tblFont}px;padding:${rowPadY}px 2px;vertical-align:middle;${bodyStyle}line-height:${cellLineHeight};">${escapeHtml(row.no)}</td>`
          : '';
        const groupCell = row.groupLabel
          ? `<td rowspan="${row.groupRowSpan || 1}" colspan="${row.groupColSpan || 1}" style="text-align:center;font-size:${tblFont}px;padding:${rowPadY}px 4px;vertical-align:middle;${bodyStyle}line-height:${cellLineHeight};">${escapeHtml(row.groupLabel)}</td>`
          : '';
        const subCell =
          !row.isStandalone
            ? row.subShaded
              ? `<td style="background:#cbd5e1;padding:${rowPadY}px 5px;font-size:${tblFont}px;line-height:${cellLineHeight};">&nbsp;</td>`
              : `<td style="text-align:left;padding:${rowPadY}px 5px;font-size:${tblFont}px;vertical-align:middle;${bodyStyle}line-height:${cellLineHeight};white-space:nowrap;">${escapeHtml(row.subLabel || '')}</td>`
            : '';
        const gradeCells = GRADE_COLUMNS.map(
          (g) =>
            `<td style="width:27px;text-align:center;font-size:${tblFont + 0.5}px;font-weight:700;color:#0f172a;padding:${rowPadY}px 1px;vertical-align:middle;line-height:${cellLineHeight};">${rowGrade === g ? '&#10003;' : ''}</td>`
        ).join('');
        return `<tr style="height:${rowHeightPx}px;">
          ${noCell}
          ${groupCell}
          ${subCell}
          <td style="width:48px;text-align:center;font-size:${tblFont}px;font-weight:700;padding:${rowPadY}px 2px;vertical-align:middle;line-height:${cellLineHeight};">${escapeHtml(formatScoreCell(scoreVal))}</td>
          ${gradeCells}
          <td style="width:76px;padding:${rowPadY}px 3px;"></td>
        </tr>`;
      })
      .join('');

    const studentCodeDisplay = student.studentCode
      ? toKhmerDigits(student.studentCode)
      : '........';

    const directorHtml = docConfig.showDirectorBlock
      ? `<div style="position:relative;isolation:isolate;text-align:center;min-width:170px;overflow:visible;">
          <div style="position:relative;z-index:2;${moulStyle}font-size:11px;line-height:1.65;">${escapeHtml(docConfig.directorLine1)}</div>
          <div style="position:relative;z-index:2;${moulStyle}font-size:11px;line-height:1.65;">${escapeHtml(docConfig.directorTitle)}</div>
          ${buildPrincipalApprovalPdfGapHtml(
            trackingBookApproval,
            Math.max(10, docConfig.directorNameGapPx - 15),
            {
              stampSizePx: calcPrincipalStampSizePx({
                orientation: 'landscape',
                widthPx: BOOKLET_WIDTH_PX,
                marginLeftMm: docConfig.marginLeftMm,
                marginRightMm: docConfig.marginRightMm,
              }),
              stampOffsetTopPx: 40,
              stampScale: docConfig.stampScale,
              stampOffsetX: docConfig.stampOffsetX,
              stampOffsetY: docConfig.stampOffsetY,
              principalSigScale: docConfig.principalSigScale,
              principalSigOffsetX: docConfig.principalSigOffsetX,
              principalSigOffsetY: docConfig.principalSigOffsetY,
              maxSigHeightPx: 58,
              maxSigWidthPx: 145,
              padTopPx: 0,
              compact: true,
            }
          )}
          ${
            docConfig.directorName.trim()
              ? `<div style="position:relative;z-index:2;font-family:'Khmer OS Muol Light','Moul','Hanuman',serif;font-weight:400;color:#dc2626;font-size:13.5px;line-height:1.65;transform:translateX(${docConfig.directorNameOffsetX}px);">${escapeHtml(docConfig.directorName.trim())}</div>`
              : ''
          }
        </div>`
      : `<div style="min-width:170px;"></div>`;

    const remarkLineHtml =
      docConfig.remarkMode === 'blank'
        ? `<span style="display:inline-block;border-bottom:1px dotted #334155;width:100%;min-width:260px;">&nbsp;</span>`
        : `<span style="display:inline-block;color:#1d4ed8;text-align:left;white-space:nowrap;" data-pdf-autofit="1">${escapeHtml(ensureKhmerPeriod(stuRemark))}</span>`;

    return `
      <div style="width:${BOOKLET_WIDTH_PX}px;height:${BOOKLET_HEIGHT_PX}px;background:#ffffff;border:3px solid ${borderCol};display:flex;flex-direction:row;overflow:hidden;${bodyStyle}color:#0f172a;-webkit-text-size-adjust:100%;text-size-adjust:100%;">
        <!-- LEFT HALF: FRONT COVER -->
        <div style="width:50%;height:100%;border-right:2.5px solid ${borderCol};padding:28px 30px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;text-align:center;box-sizing:border-box;">
          <div>
            <div style="${moulStyle}font-size:${(14.5 * covScale).toFixed(1)}px;color:#173d7a;line-height:1.65;">ព្រះរាជាណាចក្រកម្ពុជា</div>
            <div style="${moulStyle}font-size:${(13.5 * covScale).toFixed(1)}px;color:#173d7a;line-height:1.65;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
            ${getMottoDividerHtml({ width: 138, height: 9.2, marginTop: 10 })}
          </div>

          <div style="width:100%;display:flex;flex-direction:column;align-items:center;margin-top:${Math.round(68 * covScale)}px;">
            <div style="width:100%;display:flex;flex-direction:column;align-items:center;gap:${Math.round(16 * covScale)}px;">
              <div style="${moulStyle}font-size:${(19 * covScale).toFixed(1)}px;color:#1e4a8d;line-height:1.65;">${escapeHtml(docConfig.ministryLine)}</div>
              <div style="${moulStyle}font-size:${(23 * covScale).toFixed(1)}px;color:#173d7a;line-height:1.65;max-width:100%;" data-pdf-autofit="1">${escapeHtml(resolvedSchoolName)}</div>
              <div style="${bodyStyle}font-size:${(14.5 * covScale).toFixed(1)}px;font-weight:700;color:#173d7a;letter-spacing:0.3px;">
                លេខទូរសព្ទគ្រូបន្ទុកថ្នាក់&nbsp;&nbsp;<span style="letter-spacing:0.8px;">${escapeHtml(resolvedTeacherPhone || '....................')}</span>
              </div>
            </div>

            <div style="${moulStyle}font-size:${(28 * covScale).toFixed(1)}px;color:#173d7a;line-height:1.65;white-space:nowrap;margin:${Math.round(36 * covScale)}px 0;" data-pdf-autofit="1">${escapeHtml(docConfig.bookletTitle)}</div>

            <div style="width:100%;display:flex;flex-direction:column;align-items:center;gap:${Math.round(16 * covScale)}px;">
              <div style="display:flex;align-items:baseline;justify-content:center;gap:14px;flex-wrap:wrap;">
                <span style="${bodyStyle}font-size:${(15 * covScale).toFixed(1)}px;font-weight:700;color:#173d7a;">របស់សិស្សឈ្មោះ</span>
                <span style="${moulStyle}font-size:${(17.5 * covScale).toFixed(1)}px;color:#dc2626;" data-pdf-autofit="1">${escapeHtml(student.name)}</span>
                <span style="${bodyStyle}font-size:${(14 * covScale).toFixed(1)}px;font-weight:700;color:#173d7a;">អត្តលេខ&nbsp;&nbsp;${escapeHtml(studentCodeDisplay)}</span>
              </div>
              <div style="${bodyStyle}font-size:${(17.5 * covScale).toFixed(1)}px;font-weight:700;color:#173d7a;">
                ថ្នាក់ទី&nbsp;&nbsp;:&nbsp;&nbsp;&nbsp;<span style="${moulStyle}font-size:${(18.5 * covScale).toFixed(1)}px;">${escapeHtml(resolvedClassLabel)}</span>
              </div>
              <div style="${bodyStyle}font-size:${(17.5 * covScale).toFixed(1)}px;font-weight:700;color:#173d7a;">
                ឆ្នាំសិក្សា&nbsp;&nbsp;:&nbsp;&nbsp;&nbsp;<span style="font-weight:700;">${escapeHtml(resolvedAcademicYear)}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- RIGHT HALF: SCORE & RANKING PAGE -->
        <div style="width:50%;height:100%;padding:6px 14px 6px 14px;display:flex;flex-direction:column;justify-content:flex-start;box-sizing:border-box;overflow:hidden;">
          <div data-pdf-autofit-height="1" style="width:100%;flex-shrink:0;display:flex;flex-direction:column;justify-content:flex-start;">
          <div>
            <div style="text-align:center;margin-bottom:12px;${moulStyle}font-size:13.5px;line-height:1.6;">
              <span style="color:#0f172a;">${escapeHtml(periodTitleBlack)}&nbsp;</span><span style="color:#dc2626;">${escapeHtml(periodTitleRed)}</span>
            </div>

            <table style="width:100%;border-collapse:collapse;border:1px solid #0f172a;table-layout:auto;">
              <thead>
                <tr>
                  <th rowspan="2" style="width:28px;font-size:${tblFont - 0.5}px;padding:2.5px 2px;text-align:center;font-weight:700;${bodyStyle}line-height:1.25;">ល.រ</th>
                  <th rowspan="2" colspan="2" style="font-size:${tblFont + 0.5}px;padding:2.5px 6px;text-align:center;font-weight:700;${bodyStyle}line-height:1.25;">មុខវិជ្ជា</th>
                  <th rowspan="2" style="width:48px;font-size:${tblFont}px;padding:2.5px 2px;text-align:center;font-weight:700;${bodyStyle}line-height:1.25;">ពិន្ទុ</th>
                  <th colspan="6" style="font-size:${tblFont}px;padding:1.5px 2px;text-align:center;font-weight:700;${bodyStyle}line-height:1.2;">និទ្ទេស</th>
                  <th rowspan="2" style="width:76px;font-size:${tblFont - 1}px;padding:2px 2px;text-align:center;font-weight:700;${bodyStyle}line-height:1.25;">ចំណុចត្រូវជួយ<br/>ពង្រឹងបន្ថែម</th>
                </tr>
                <tr>
                  ${GRADE_COLUMNS.map(
                    (g) =>
                      `<th style="width:27px;font-size:${tblFont}px;font-weight:800;color:${GRADE_COLORS[g]};padding:1.5px 1px;text-align:center;font-family:Arial,Helvetica,sans-serif;line-height:1.15;">${g}</th>`
                  ).join('')}
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>

          <!-- SUMMARY & SIGNATURES -->
          <div style="margin-top:4px;display:flex;flex-direction:column;gap:2px;font-size:11px;line-height:1.4;color:#0f172a;${bodyStyle}">
            <div style="display:flex;align-items:baseline;justify-content:center;gap:18px;flex-wrap:wrap;font-size:11px;line-height:1.4;">
              <span style="font-size:11px;">ពិន្ទុសរុប&nbsp;&nbsp;<strong style="font-family:Arial,Helvetica,sans-serif;font-size:12px;">${stats.total.toFixed(2)}</strong></span>
              <span style="font-size:11px;">មធ្យមភាគ&nbsp;&nbsp;<strong style="font-family:Arial,Helvetica,sans-serif;font-size:12px;">${stats.average.toFixed(2)}</strong></span>
              <span style="font-size:11px;">ចំណាត់ថ្នាក់&nbsp;&nbsp;<strong style="font-family:Arial,Helvetica,sans-serif;font-size:12.5px;color:#dc2626;">${stats.rank}</strong></span>
              <span style="font-size:11px;">និទ្ទេស&nbsp;&nbsp;<strong style="font-family:Arial,Helvetica,sans-serif;font-size:12.5px;">${escapeHtml(stats.grade)}</strong></span>
            </div>

            <div style="display:flex;align-items:baseline;justify-content:center;flex-wrap:wrap;text-align:center;font-size:11px;line-height:1.4;${bodyStyle}">
              <span style="font-size:11px;">អវត្តមាន៖&nbsp;&nbsp;មានច្បាប់&nbsp;&nbsp;<strong style="font-size:11px;">${pad2Khmer(stats.excused)}</strong>&nbsp;&nbsp;ដង&nbsp;&nbsp;&nbsp;&nbsp;ឥតច្បាប់&nbsp;&nbsp;<strong style="font-size:11px;">${pad2Khmer(stats.unexcused)}</strong>&nbsp;&nbsp;ដង</span>
            </div>

            <div style="display:flex;align-items:baseline;gap:6px;padding:0 4px;margin-top:8px;margin-bottom:7px;font-size:11px;line-height:1.4;${bodyStyle}">
              <span style="white-space:nowrap;font-size:11px;">${escapeHtml(resolvedRemarkLabel)} ៖</span>
              <span style="flex:1;min-width:0;font-size:11px;">${remarkLineHtml}</span>
            </div>

            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:1px 8px 0 8px;">
              <div style="padding-top:4px;">${directorHtml}</div>
              <div style="text-align:center;min-width:210px;">
                <div style="font-size:10.5px;line-height:1.4;">${escapeHtml(resolvedLunarDate)}</div>
                <div style="font-size:10.5px;line-height:1.4;">${escapeHtml(resolvedSolarDate)}</div>
                <div style="${moulStyle}font-size:11px;line-height:1.55;">${escapeHtml(docConfig.teacherTitle)}</div>
                ${buildTeacherSignaturePdfGapHtml(
                  isPrincipalReviewMode
                    ? Boolean(trackingBookApproval?.teacherSigned)
                    : docConfig.teacherSigned,
                  isPrincipalReviewMode
                    ? trackingBookApproval?.teacherSignatureDataUrl
                    : profile?.signatureDataUrl,
                  Math.max(10, docConfig.teacherNameGapPx - 15),
                  44,
                  {
                    maxImgWidthPx: 175,
                    padTopPx: 8,
                    sigScale: docConfig.teacherSigScale,
                    sigOffsetX: docConfig.teacherSigOffsetX,
                    sigOffsetY: docConfig.teacherSigOffsetY,
                  }
                )}
                ${
                  resolvedTeacherName
                    ? `<div style="${bodyStyle}font-size:11.5px;font-weight:700;transform:translateX(${docConfig.teacherNameOffsetX}px);">${escapeHtml(resolvedTeacherName)}</div>`
                    : ''
                }
              </div>
            </div>

            <div style="text-align:center;padding:0 18px 2px 18px;margin-top:2px;">
              <div style="font-size:11.5px;font-weight:700;line-height:1.35;margin-bottom:4px;">${escapeHtml(docConfig.parentFeedbackTitle)}</div>
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:11.5px;line-height:1.35;color:#1e293b;letter-spacing:1px;white-space:nowrap;padding-bottom:1px;margin-top:4px;">${'.'.repeat(98)}</div>
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:11.5px;line-height:1.35;color:#1e293b;letter-spacing:1px;white-space:nowrap;padding-bottom:1px;margin-top:10px;">${'.'.repeat(98)}</div>
            </div>
          </div>
          </div>
        </div>
      </div>
    `;
  };

  const openPdfExport = async (scope: 'single' | 'all') => {
    const targets = scope === 'all' ? students : activeStudent ? [activeStudent] : [];
    if (targets.length === 0) return;

    const marginsMm: PdfMarginsMm = {
      top: docConfig.marginTopMm,
      right: docConfig.marginRightMm,
      bottom: docConfig.marginBottomMm,
      left: docConfig.marginLeftMm,
    };
    const periodSlug =
      periodType === 'monthly'
        ? `month-${selectedMonth}`
        : periodType === 'semester1'
        ? 'semester-1'
        : 'semester-2';
    const title =
      scope === 'all'
        ? `សៀវភៅតាមដានការសិក្សា - ${periodTitleRed} (${toKhmerDigits(targets.length)} នាក់)`
        : `សៀវភៅតាមដានការសិក្សា - ${targets[0].name} (${periodTitleRed})`;
    const filename =
      scope === 'all'
        ? `study-tracking-book-all-${periodSlug}.pdf`
        : `study-tracking-book-${targets[0].studentCode || 'student'}-${periodSlug}.pdf`;

    if (pdfModal.previewUrl) {
      URL.revokeObjectURL(pdfModal.previewUrl);
    }

    setPdfModal({
      open: true,
      loading: true,
      progressDone: 0,
      progressTotal: targets.length,
      error: null,
      title,
      filename,
      scope,
      blob: null,
      previewUrl: null,
      pageDataUrls: [],
      marginsMm,
    });

    try {
      const pagesHtml = targets.map((stu) => buildStudentBookletPageHtml(stu));
      const { blob, pageDataUrls } = await renderCustomHtmlPagesPdfPreview({
        pagesHtml,
        widthPx: BOOKLET_WIDTH_PX,
        orientation: 'landscape',
        marginsMm,
        onProgress: (done, total) => {
          setPdfModal((prev) => ({
            ...prev,
            progressDone: done,
            progressTotal: total,
          }));
        },
      });
      const previewUrl = URL.createObjectURL(blob);
      setPdfModal((prev) => ({
        ...prev,
        loading: false,
        blob,
        previewUrl,
        pageDataUrls,
      }));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'មិនអាចបង្កើតឯកសារ PDF បានទេ។ សូមព្យាយាមម្តងទៀត។';
      setPdfModal((prev) => ({
        ...prev,
        loading: false,
        error: message,
      }));
    }
  };

  const handleClosePdfModal = () => {
    if (pdfModal.previewUrl) {
      URL.revokeObjectURL(pdfModal.previewUrl);
    }
    setPdfModal((prev) => ({
      ...prev,
      open: false,
      loading: false,
      blob: null,
      previewUrl: null,
      pageDataUrls: [],
      error: null,
    }));
  };

  const handleDownloadPdf = async () => {
    if (!pdfModal.blob) return;
    if (isIosDevice() || isIosThirdPartyBrowser()) {
      const pdfFile = new File([pdfModal.blob], pdfModal.filename, { type: 'application/pdf' });
      const outcome = await shareFileViaNativeSheet(pdfFile, pdfModal.title || pdfModal.filename);
      if (outcome === 'shared') return;
    }
    triggerExcelDownload(pdfModal.blob, pdfModal.filename);
  };

  const handleSharePdf = async () => {
    if (!pdfModal.blob) return;
    const pdfFile = new File([pdfModal.blob], pdfModal.filename, { type: 'application/pdf' });
    const outcome = await shareFileViaNativeSheet(pdfFile, pdfModal.title || pdfModal.filename);
    if (outcome !== 'shared') {
      triggerExcelDownload(pdfModal.blob, pdfModal.filename);
    }
  };

  const handlePrintPdf = () => {
    if (pdfModal.pageDataUrls.length === 0) return;
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument;
    if (!doc) return;
    const imgsHtml = pdfModal.pageDataUrls
      .map(
        (src) =>
          `<div class="page"><img src="${src}" alt="page" /></div>`
      )
      .join('');
    const topMm = pdfModal.marginsMm?.top ?? 5;
    const rightMm = pdfModal.marginsMm?.right ?? 5;
    const bottomMm = pdfModal.marginsMm?.bottom ?? 5;
    const leftMm = pdfModal.marginsMm?.left ?? 5;
    doc.open();
    doc.write(`<!doctype html><html><head><style>
      @page { size: A4 landscape; margin: 0; }
      html, body { margin: 0; padding: 0; background: #fff; }
      .page { page-break-after: always; width: 297mm; height: 210mm; padding: ${topMm}mm ${rightMm}mm ${bottomMm}mm ${leftMm}mm; box-sizing: border-box; display: flex; align-items: center; justify-content: center; overflow: hidden; }
      .page:last-child { page-break-after: auto; }
      img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; }
    </style></head><body>${imgsHtml}</body></html>`);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 2000);
    }, 350);
  };

  // Live React preview of the active student's booklet spread
  const renderLiveBooklet = () => {
    if (!activeStudent) {
      return (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          មិនទាន់មានឈ្មោះសិស្សក្នុងបញ្ជីនៅឡើយទេ។ សូមបញ្ចូលឈ្មោះសិស្សជាមុនសិន។
        </div>
      );
    }

    const stuScores = periodMetrics.scoreMap[activeStudent.id] || {};
    const stats = periodMetrics.byStudentId[activeStudent.id] || {
      total: 0,
      average: 0,
      rank: 1,
      grade: 'F',
      excused: 0,
      unexcused: 0,
    };
    const periodSeed =
      periodType === 'monthly' ? `m-${selectedMonth}-${selectedMonthYear}` : periodType;
    const remarkOverrideKey = `${periodSeed}__${activeStudent.id}`;
    const customOverrideRemark = (docConfig.customTeacherRemarks[remarkOverrideKey] || '').trim();
    const stuRemark =
      docConfig.remarkMode === 'blank'
        ? ''
        : customOverrideRemark ||
          (remarks[activeStudent.id] || '').trim() ||
          generateAutoTeacherRemark({
            studentId: activeStudent.id,
            periodSeed,
            grade: stats.grade,
            maxScore: settings.maxScore,
            rows: tableRows,
            scores: stuScores,
          });
    const resolvedRemarkLabel =
      docConfig.remarkLabel.trim() || DEFAULT_STUDY_TRACKING_CONFIG.remarkLabel;
    const rowHeightClass = periodType === 'monthly' ? 'h-[21px]' : 'h-[28px]';
    const rowPadY = periodType === 'monthly' ? 2.2 : 5.5;
    const cellLineHeightClass = periodType === 'monthly' ? 'leading-[1.25]' : 'leading-[1.38]';
    const tblFont = docConfig.tableFontSize;
    const covScale = docConfig.coverScale / 100;
    const studentCodeDisplay = activeStudent.studentCode
      ? toKhmerDigits(activeStudent.studentCode)
      : '........';

    const pxPerMm = BOOKLET_WIDTH_PX / 297;
    const padTopPx = docConfig.marginTopMm * pxPerMm;
    const padRightPx = docConfig.marginRightMm * pxPerMm;
    const padBottomPx = docConfig.marginBottomMm * pxPerMm;
    const padLeftPx = docConfig.marginLeftMm * pxPerMm;
    const innerW = Math.max(40, BOOKLET_WIDTH_PX - padLeftPx - padRightPx);
    const innerH = Math.max(40, A4_LANDSCAPE_HEIGHT_PX - padTopPx - padBottomPx);
    const fitScale = Math.min(innerW / BOOKLET_WIDTH_PX, innerH / BOOKLET_HEIGHT_PX);

    return (
      <ScaledLandscapeBooklet>
        <div
          style={{
            width: `${BOOKLET_WIDTH_PX}px`,
            height: `${A4_LANDSCAPE_HEIGHT_PX}px`,
            paddingTop: `${padTopPx}px`,
            paddingRight: `${padRightPx}px`,
            paddingBottom: `${padBottomPx}px`,
            paddingLeft: `${padLeftPx}px`,
          }}
          className="bg-white shadow-lg flex items-center justify-center box-border overflow-hidden"
        >
          <div
            style={{
              width: `${Math.round(BOOKLET_WIDTH_PX * fitScale)}px`,
              height: `${Math.round(BOOKLET_HEIGHT_PX * fitScale)}px`,
              position: 'relative',
              flexShrink: 0,
            }}
          >
            <div
              style={{
                width: `${BOOKLET_WIDTH_PX}px`,
                height: `${BOOKLET_HEIGHT_PX}px`,
                borderColor: docConfig.borderColor,
                transform: `scale(${fitScale})`,
                transformOrigin: 'top left',
              }}
              className="bg-white border-[3px] flex flex-row overflow-hidden text-slate-900 font-['Hanuman','Khmer_OS_Siemreap',sans-serif]"
            >
          {/* LEFT HALF: FRONT COVER */}
          <div
            style={{ borderRightColor: docConfig.borderColor }}
            className="w-1/2 h-full border-r-[2.5px] px-7 py-7 flex flex-col items-center justify-start text-center box-border"
          >
            <div>
              <div
                style={{ fontSize: `${(14.5 * covScale).toFixed(1)}px` }}
                className="font-['Moul','Hanuman',serif] font-normal text-[#173d7a] leading-[1.65]"
              >
                ព្រះរាជាណាចក្រកម្ពុជា
              </div>
              <div
                style={{ fontSize: `${(13.5 * covScale).toFixed(1)}px` }}
                className="font-['Moul','Hanuman',serif] font-normal text-[#173d7a] leading-[1.65]"
              >
                ជាតិ សាសនា ព្រះមហាក្សត្រ
              </div>
              <MottoDivider width={145} height={9.6} className="mt-1.5" />
            </div>

            <div
              style={{ marginTop: `${Math.round(68 * covScale)}px` }}
              className="w-full flex flex-col items-center"
            >
              <div
                style={{ gap: `${Math.round(16 * covScale)}px` }}
                className="w-full flex flex-col items-center"
              >
                <div
                  style={{ fontSize: `${(19 * covScale).toFixed(1)}px` }}
                  className="font-['Moul','Hanuman',serif] font-normal text-[#1e4a8d] leading-[1.65]"
                >
                  {docConfig.ministryLine}
                </div>
                <div
                  style={{ fontSize: `${(23 * covScale).toFixed(1)}px` }}
                  className="font-['Moul','Hanuman',serif] font-normal text-[#173d7a] leading-[1.65] max-w-full px-2"
                >
                  {resolvedSchoolName}
                </div>
                <div
                  style={{ fontSize: `${(14.5 * covScale).toFixed(1)}px` }}
                  className="font-bold text-[#173d7a] tracking-wide"
                >
                  លេខទូរសព្ទគ្រូបន្ទុកថ្នាក់&nbsp;&nbsp;
                  <span className="tracking-wider">
                    {resolvedTeacherPhone || '....................'}
                  </span>
                </div>
              </div>

              <div
                style={{
                  fontSize: `${(28 * covScale).toFixed(1)}px`,
                  marginTop: `${Math.round(36 * covScale)}px`,
                  marginBottom: `${Math.round(36 * covScale)}px`,
                }}
                className="font-['Moul','Hanuman',serif] font-normal text-[#173d7a] leading-[1.65]"
              >
                {docConfig.bookletTitle}
              </div>

              <div
                style={{ gap: `${Math.round(16 * covScale)}px` }}
                className="w-full flex flex-col items-center"
              >
                <div className="flex items-baseline justify-center gap-3.5 flex-wrap">
                  <span
                    style={{ fontSize: `${(15 * covScale).toFixed(1)}px` }}
                    className="font-bold text-[#173d7a]"
                  >
                    របស់សិស្សឈ្មោះ
                  </span>
                  <span
                    style={{ fontSize: `${(17.5 * covScale).toFixed(1)}px` }}
                    className="font-['Moul','Hanuman',serif] font-normal text-red-600"
                  >
                    {activeStudent.name}
                  </span>
                  <span
                    style={{ fontSize: `${(14 * covScale).toFixed(1)}px` }}
                    className="font-bold text-[#173d7a]"
                  >
                    អត្តលេខ&nbsp;&nbsp;{studentCodeDisplay}
                  </span>
                </div>

                <div
                  style={{ fontSize: `${(17.5 * covScale).toFixed(1)}px` }}
                  className="font-bold text-[#173d7a]"
                >
                  ថ្នាក់ទី&nbsp;&nbsp;:&nbsp;&nbsp;&nbsp;
                  <span
                    style={{ fontSize: `${(18.5 * covScale).toFixed(1)}px` }}
                    className="font-['Moul','Hanuman',serif] font-normal"
                  >
                    {resolvedClassLabel}
                  </span>
                </div>

                <div
                  style={{ fontSize: `${(17.5 * covScale).toFixed(1)}px` }}
                  className="font-bold text-[#173d7a]"
                >
                  ឆ្នាំសិក្សា&nbsp;&nbsp;:&nbsp;&nbsp;&nbsp;{resolvedAcademicYear}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT HALF: SCORE & RANKING SHEET */}
          <div className="w-1/2 h-full px-3.5 pt-[6px] pb-1.5 flex flex-col justify-start box-border">
            <div>
              <div className="text-center mb-3 font-['Moul','Hanuman',serif] font-normal text-[13.5px] leading-[1.6]">
                <span className="text-slate-900">{periodTitleBlack} </span>
                <span className="text-red-600">{periodTitleRed}</span>
              </div>

              <table className="w-full border-collapse border border-slate-900">
                <thead>
                  <tr>
                    <th
                      rowSpan={2}
                      style={{ fontSize: `${tblFont - 0.5}px` }}
                      className="w-[28px] border border-slate-900 px-0.5 py-0.5 text-center font-bold leading-tight"
                    >
                      ល.រ
                    </th>
                    <th
                      rowSpan={2}
                      colSpan={2}
                      style={{ fontSize: `${tblFont + 0.5}px` }}
                      className="border border-slate-900 px-1.5 py-0.5 text-center font-bold leading-tight"
                    >
                      មុខវិជ្ជា
                    </th>
                    <th
                      rowSpan={2}
                      style={{ fontSize: `${tblFont}px` }}
                      className="w-[48px] border border-slate-900 px-0.5 py-0.5 text-center font-bold leading-tight"
                    >
                      ពិន្ទុ
                    </th>
                    <th
                      colSpan={6}
                      style={{ fontSize: `${tblFont}px` }}
                      className="border border-slate-900 px-0.5 py-0.5 text-center font-bold leading-tight"
                    >
                      និទ្ទេស
                    </th>
                    <th
                      rowSpan={2}
                      style={{ fontSize: `${tblFont - 1}px` }}
                      className="w-[76px] border border-slate-900 px-0.5 py-0.5 text-center font-bold leading-tight"
                    >
                      ចំណុចត្រូវជួយ
                      <br />
                      ពង្រឹងបន្ថែម
                    </th>
                  </tr>
                  <tr>
                    {GRADE_COLUMNS.map((g) => (
                      <th
                        key={g}
                        style={{
                          fontSize: `${tblFont}px`,
                          color: GRADE_COLORS[g],
                        }}
                        className="w-[27px] border border-slate-900 px-0.5 py-0.5 text-center font-extrabold font-sans"
                      >
                        {g}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tableRows.map((row, idx) => {
                    const scoreVal = row.subjectKey ? stuScores[row.subjectKey] : undefined;
                    const hasScore = typeof scoreVal === 'number' && !Number.isNaN(scoreVal);
                    const rowGrade = hasScore
                      ? computeLetterGrade(scoreVal, settings.maxScore)
                      : '';
                    return (
                      <tr key={`row-${idx}`} className={rowHeightClass}>
                        {row.no && (
                          <td
                            rowSpan={row.noRowSpan || 1}
                            style={{
                              fontSize: `${tblFont}px`,
                              paddingTop: `${rowPadY}px`,
                              paddingBottom: `${rowPadY}px`,
                            }}
                            className="w-[28px] border border-slate-900 px-0.5 text-center align-middle"
                          >
                            {row.no}
                          </td>
                        )}
                        {row.groupLabel && (
                          <td
                            rowSpan={row.groupRowSpan || 1}
                            colSpan={row.groupColSpan || 1}
                            style={{
                              fontSize: `${tblFont}px`,
                              paddingTop: `${rowPadY}px`,
                              paddingBottom: `${rowPadY}px`,
                            }}
                            className={`border border-slate-900 px-1 text-center align-middle ${cellLineHeightClass}`}
                          >
                            {row.groupLabel}
                          </td>
                        )}
                        {!row.isStandalone &&
                          (row.subShaded ? (
                            <td className="border border-slate-900 bg-slate-300 px-1">&nbsp;</td>
                          ) : (
                            <td
                              style={{
                                fontSize: `${tblFont}px`,
                                paddingTop: `${rowPadY}px`,
                                paddingBottom: `${rowPadY}px`,
                              }}
                              className={`border border-slate-900 px-1.5 text-left align-middle whitespace-nowrap ${cellLineHeightClass}`}
                            >
                              {row.subLabel}
                            </td>
                          ))}
                        <td
                          style={{
                            fontSize: `${tblFont}px`,
                            paddingTop: `${rowPadY}px`,
                            paddingBottom: `${rowPadY}px`,
                          }}
                          className="w-[48px] border border-slate-900 px-0.5 text-center font-bold align-middle"
                        >
                          {formatScoreCell(scoreVal)}
                        </td>
                        {GRADE_COLUMNS.map((g) => (
                          <td
                            key={`${idx}-${g}`}
                            style={{ fontSize: `${tblFont + 0.5}px` }}
                            className="w-[27px] border border-slate-900 px-0.5 text-center font-bold align-middle"
                          >
                            {rowGrade === g ? '✓' : ''}
                          </td>
                        ))}
                        <td className="w-[76px] border border-slate-900 px-1" />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Summary & Signatures */}
            <div className="mt-1.5 flex flex-col gap-[3px] text-[11px] leading-[1.4] text-slate-900">
              <div className="flex items-baseline justify-center gap-4 flex-wrap">
                <span>
                  ពិន្ទុសរុប&nbsp;&nbsp;
                  <strong className="font-sans text-[12px]">{stats.total.toFixed(2)}</strong>
                </span>
                <span>
                  មធ្យមភាគ&nbsp;&nbsp;
                  <strong className="font-sans text-[12px]">{stats.average.toFixed(2)}</strong>
                </span>
                <span>
                  ចំណាត់ថ្នាក់&nbsp;&nbsp;
                  <strong className="font-sans text-[12.5px] text-red-600">{stats.rank}</strong>
                </span>
                <span>
                  និទ្ទេស&nbsp;&nbsp;
                  <strong className="font-sans text-[12.5px]">{stats.grade}</strong>
                </span>
              </div>

              <div className="text-center">
                អវត្តមាន៖&nbsp;&nbsp;មានច្បាប់&nbsp;&nbsp;
                <strong>{pad2Khmer(stats.excused)}</strong>&nbsp;&nbsp;ដង&nbsp;&nbsp;&nbsp;&nbsp;
                ឥតច្បាប់&nbsp;&nbsp;<strong>{pad2Khmer(stats.unexcused)}</strong>&nbsp;&nbsp;ដង
              </div>

              <div className="flex items-baseline gap-1.5 px-1 mt-2 mb-[7px]">
                <span className="whitespace-nowrap">{resolvedRemarkLabel} ៖</span>
                {docConfig.remarkMode === 'blank' ? (
                  <span className="flex-1 min-w-0 border-b border-dotted border-slate-700">&nbsp;</span>
                ) : (
                  <span className="flex-1 min-w-0 text-blue-700 truncate">
                    {ensureKhmerPeriod(stuRemark)}
                  </span>
                )}
              </div>

              <div className="flex items-start justify-between gap-2 px-2 pt-0.5">
                {docConfig.showDirectorBlock ? (
                  <div className="relative isolate overflow-visible text-center min-w-[170px] pt-1">
                    <div className="relative z-[2] font-['Moul','Hanuman',serif] font-normal text-[11px] leading-snug">
                      {docConfig.directorLine1}
                    </div>
                    <div className="relative z-[2] font-['Moul','Hanuman',serif] font-normal text-[11px] leading-snug">
                      {docConfig.directorTitle}
                    </div>
                    <PrincipalApprovalSlot
                      reportType="study_tracking_book"
                      periodKey={approvalPeriodKey}
                      periodLabel={periodTitleRed}
                      gapHeightPx={Math.max(10, docConfig.directorNameGapPx - 15)}
                      stampSizePx={calcPrincipalStampSizePx({
                        orientation: 'landscape',
                        widthPx: BOOKLET_WIDTH_PX,
                        marginLeftMm: docConfig.marginLeftMm,
                        marginRightMm: docConfig.marginRightMm,
                      })}
                      stampOffsetTopPx={36}
                      stampScale={docConfig.stampScale}
                      stampOffsetX={docConfig.stampOffsetX}
                      stampOffsetY={docConfig.stampOffsetY}
                      principalSigScale={docConfig.principalSigScale}
                      principalSigOffsetX={docConfig.principalSigOffsetX}
                      principalSigOffsetY={docConfig.principalSigOffsetY}
                      maxSigHeightPx={58}
                      maxSigWidthPx={145}
                      compact
                      hasDirectorName={Boolean(docConfig.directorName.trim())}
                    />
                    {docConfig.directorName.trim() && (
                      <div
                        style={{
                          fontFamily: "'Khmer OS Muol Light','Moul','Hanuman',serif",
                          color: '#dc2626',
                          transform: `translateX(${docConfig.directorNameOffsetX}px)`,
                        }}
                        className="relative z-[2] text-[13.5px] leading-[1.65] font-normal"
                      >
                        {docConfig.directorName.trim()}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="min-w-[170px]" />
                )}

                <div className="text-center min-w-[210px]">
                  <div className="text-[10.5px] leading-[1.4]">{resolvedLunarDate}</div>
                  <div className="text-[10.5px] leading-[1.4]">{resolvedSolarDate}</div>
                  <div className="font-['Moul','Hanuman',serif] font-normal text-[11px] leading-[1.55]">
                    {docConfig.teacherTitle}
                  </div>
                  <TeacherSignatureSlot
                    signed={docConfig.teacherSigned}
                    reportType="study_tracking_book"
                    periodKey={approvalPeriodKey}
                    onToggleSigned={(next) => {
                      updateDocConfig('teacherSigned', next);
                      void syncTeacherSignature({
                        reportType: 'study_tracking_book',
                        periodKey: approvalPeriodKey,
                        periodLabel: periodTitleRed,
                        teacherSigned: next,
                        teacherSignatureDataUrl: next
                          ? profile?.signatureDataUrl
                          : '',
                      });
                    }}
                    gapHeightPx={Math.max(10, docConfig.teacherNameGapPx - 15)}
                    maxImgHeightPx={44}
                    maxImgWidthPx={175}
                    padTopPx={1}
                    sigScale={docConfig.teacherSigScale}
                    sigOffsetX={docConfig.teacherSigOffsetX}
                    sigOffsetY={docConfig.teacherSigOffsetY}
                    compact
                  />
                  {resolvedTeacherName && (
                    <div
                      style={{
                        transform: `translateX(${docConfig.teacherNameOffsetX}px)`,
                      }}
                      className="text-[11.5px] font-bold"
                    >
                      {resolvedTeacherName}
                    </div>
                  )}
                </div>
              </div>

              <div className="text-center px-[18px] pb-0.5 mt-0.5">
                <div className="text-[11.5px] font-bold leading-[1.35] mb-1">
                  {docConfig.parentFeedbackTitle}
                </div>
                <div className="font-sans text-[11.5px] leading-[1.35] text-slate-800 tracking-[1px] whitespace-nowrap pb-[1px] mt-1">
                  {'.'.repeat(98)}
                </div>
                <div className="font-sans text-[11.5px] leading-[1.35] text-slate-800 tracking-[1px] whitespace-nowrap pb-[1px] mt-2.5">
                  {'.'.repeat(98)}
                </div>
              </div>
            </div>
          </div>
            </div>
          </div>
        </div>
      </ScaledLandscapeBooklet>
    );
  };

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Header Bar */}
      <div className="flex items-center gap-3 px-0.5">
        <button
          type="button"
          onClick={onBack}
          aria-label="ត្រឡប់ទៅរបាយការណ៍ពិន្ទុសិស្ស"
          className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-xs flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 leading-tight flex items-center gap-2 truncate">
            <BookOpen className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="truncate">សៀវភៅតាមដានការសិក្សា</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {settings.className} · {settings.academicYear} · សន្លឹកផ្ដេក A4 (១សិស្ស/១ទំព័រ)
          </p>
        </div>
      </div>

      {/* Unified Period, Student & Actions Toolbar Card */}
      <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 sm:px-5 sm:py-3 shadow-xs flex flex-col lg:flex-row lg:items-start lg:justify-between gap-2.5 sm:gap-3.5">
        {/* Compact Action Pill Buttons (top-right inside card) */}
        <div className="order-first lg:order-last flex items-center justify-end flex-nowrap gap-1.5 shrink-0 lg:self-start">
          {!isPrincipalReviewMode && (
            <button
              type="button"
              onClick={() => setIsDocEditorOpen(true)}
              aria-label="កែប្រែឯកសារ"
              className={`h-7 px-2 sm:px-2.5 rounded-full border text-[10.5px] sm:text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs transition-colors whitespace-nowrap cursor-pointer ${
                isDocEditorOpen
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                  : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3 shrink-0" />
              <span className="sm:hidden">កែប្រែ</span>
              <span className="hidden sm:inline">កែប្រែឯកសារ</span>
            </button>
          )}

          <button
            type="button"
            disabled={!activeStudent}
            onClick={() => openPdfExport('single')}
            aria-label="មើល និងទាញយក PDF"
            className="h-7 px-2 sm:px-2.5 rounded-full border border-slate-700 dark:border-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-[10.5px] sm:text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-3 h-3 shrink-0" />
            <span className="sm:hidden">មើល/PDF</span>
            <span className="hidden sm:inline">មើល និងទាញយក PDF</span>
          </button>

          <button
            type="button"
            disabled={students.length === 0}
            onClick={() => openPdfExport('all')}
            aria-label={`ទាំងអស់ (${toKhmerDigits(students.length)})`}
            className="h-7 px-2 sm:px-2.5 rounded-full border border-slate-700 dark:border-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-[10.5px] sm:text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Users className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="sm:hidden">ទាំងអស់</span>
            <span className="hidden sm:inline">ទាំងអស់ ({toKhmerDigits(students.length)})</span>
          </button>
        </div>

        {/* Selectors */}
        <div className="flex flex-col sm:flex-row sm:items-end gap-3 sm:gap-5 min-w-0 lg:pt-0.5">
          {/* Combined Month / Semester Dropdown */}
          <div className="space-y-1 w-full max-w-[260px] sm:w-auto sm:max-w-none shrink-0">
            <label
              htmlFor="study-tracking-period-select"
              className="block text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-300 px-0.5"
            >
              ជ្រើសរើសខែ ឬឆមាស
            </label>
            <div className="relative inline-flex items-center w-full sm:w-auto min-w-[148px] h-9 sm:h-10 rounded-full border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 shadow-2xs">
              <Calendar className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mr-2" />
              <select
                id="study-tracking-period-select"
                value={periodType === 'monthly' ? `month-${selectedMonth}` : periodType}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'semester1') {
                    setPeriodType('semester1');
                  } else if (val === 'semester2') {
                    setPeriodType('semester2');
                  } else if (val.startsWith('month-')) {
                    const mNum = Number(val.replace('month-', ''));
                    if (Number.isFinite(mNum)) {
                      setPeriodType('monthly');
                      setSelectedMonth(mNum);
                    }
                  }
                }}
                className="w-full bg-transparent text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 outline-none cursor-pointer pr-1"
              >
                <optgroup label="ប្រចាំខែ">
                  {ACADEMIC_MONTH_ORDER.map((mNum) => {
                    const m = KHMER_MONTHS.find((x) => x.value === mNum);
                    return (
                      <option
                        key={mNum}
                        value={`month-${mNum}`}
                        className="text-slate-900 bg-white"
                      >
                        ខែ{m?.label || mNum}
                      </option>
                    );
                  })}
                </optgroup>
                <optgroup label="ប្រចាំឆមាស">
                  <option value="semester1" className="text-slate-900 bg-white">
                    ឆមាសទី១
                  </option>
                  <option value="semester2" className="text-slate-900 bg-white">
                    ឆមាសទី២
                  </option>
                </optgroup>
              </select>
            </div>
          </div>

          {/* Student Switcher (compact width) */}
          {students.length > 0 && (
            <div className="space-y-1 min-w-0 w-full max-w-[260px] sm:w-[235px] sm:max-w-none shrink-0">
              <label
                htmlFor="study-tracking-student-select"
                className="block text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-300 px-0.5"
              >
                ជ្រើសរើសឈ្មោះសិស្ស
              </label>
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => handleStepStudent(-1)}
                  aria-label="សិស្សមុន"
                  className="w-8 h-9 sm:w-9 sm:h-10 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center shrink-0 cursor-pointer shadow-2xs transition-colors"
                >
                  <ChevronLeft className="w-4 h-4 text-slate-700 dark:text-slate-200" />
                </button>
                <div className="flex-1 min-w-0 h-9 sm:h-10 rounded-full border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 flex items-center shadow-2xs">
                  <select
                    id="study-tracking-student-select"
                    value={activeStudent?.id || ''}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="w-full min-w-0 bg-transparent text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 outline-none cursor-pointer truncate"
                  >
                    {students.map((stu, idx) => (
                      <option key={stu.id} value={stu.id} className="text-slate-900 bg-white">
                        {toKhmerDigits(idx + 1)}. {stu.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => handleStepStudent(1)}
                  aria-label="សិស្សបន្ទាប់"
                  className="w-8 h-9 sm:w-9 sm:h-10 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center shrink-0 cursor-pointer shadow-2xs transition-colors"
                >
                  <ChevronRight className="w-4 h-4 text-slate-700 dark:text-slate-200" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Live Booklet Spread Preview + Side-Docked Editor */}
      <div
        className={
          isDocEditorOpen
            ? 'space-y-3 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_380px] lg:gap-4 lg:items-start'
            : ''
        }
      >
        <div
          className={`rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-950/60 p-2 sm:p-4 min-w-0 ${
            isDocEditorOpen ? 'sticky top-2 z-20 lg:static shadow-md lg:shadow-none' : ''
          }`}
        >
          {renderLiveBooklet()}
        </div>

        {/* Side-Docked Live Document Editor */}
        {isDocEditorOpen && (
          <aside className="rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg flex flex-col overflow-hidden max-h-[62dvh] lg:max-h-[calc(100dvh-2rem)] lg:sticky lg:top-4">
            <div className="flex items-center justify-between gap-2 px-3.5 py-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100 text-sm min-w-0">
                <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="truncate">កែប្រែឯកសារ</span>
              </div>
              <button
                type="button"
                onClick={() => setIsDocEditorOpen(false)}
                aria-label="បិទផ្ទាំងកែប្រែ"
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

              {/* Editor Tabs */}
              <div className="grid grid-cols-4 gap-1 p-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 shrink-0">
                {(
                  [
                    { id: 'cover', label: 'ក្របមុខ' },
                    { id: 'remarks', label: 'មូលវិចារ' },
                    { id: 'signatures', label: 'ហត្ថលេខា' },
                    { id: 'margins', label: 'គែមក្រដាស' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDocEditorTab(t.id)}
                    className={`rounded-lg py-1.5 px-1.5 text-xs font-bold transition-colors cursor-pointer truncate ${
                      docEditorTab === t.id
                        ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs sm:text-sm">
                {docEditorTab === 'cover' && (
                  <>
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 dark:text-slate-200">
                        ឈ្មោះក្រសួង
                      </label>
                      <input
                        type="text"
                        value={docConfig.ministryLine}
                        onChange={(e) => updateDocConfig('ministryLine', e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 dark:text-slate-200">
                        ឈ្មោះសាលា (ទុកទទេដើម្បីប្រើតាមការកំណត់ថ្នាក់)
                      </label>
                      <input
                        type="text"
                        placeholder={settings.schoolName || 'សាលាបឋមសិក្សា...'}
                        value={docConfig.customSchoolName}
                        onChange={(e) => updateDocConfig('customSchoolName', e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 dark:text-slate-200">
                        លេខទូរសព្ទគ្រូបន្ទុកថ្នាក់
                      </label>
                      <input
                        type="text"
                        placeholder={profile?.phone || '012 345 678'}
                        value={docConfig.teacherPhone}
                        onChange={(e) => updateDocConfig('teacherPhone', e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 dark:text-slate-200">
                        ចំណងជើងសៀវភៅ
                      </label>
                      <input
                        type="text"
                        value={docConfig.bookletTitle}
                        onChange={(e) => updateDocConfig('bookletTitle', e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="font-bold text-slate-700 dark:text-slate-200">
                          ថ្នាក់ទី
                        </label>
                        <input
                          type="text"
                          placeholder={formatClassShortLabel(settings.className)}
                          value={docConfig.customClassLine}
                          onChange={(e) => updateDocConfig('customClassLine', e.target.value)}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none focus:border-blue-500"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="font-bold text-slate-700 dark:text-slate-200">
                          ឆ្នាំសិក្សា
                        </label>
                        <input
                          type="text"
                          placeholder={toKhmerDigits(settings.academicYear)}
                          value={docConfig.customAcademicYear}
                          onChange={(e) => updateDocConfig('customAcademicYear', e.target.value)}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 dark:text-slate-200">
                        ចំណងជើងមតិអាណាព្យាបាល
                      </label>
                      <input
                        type="text"
                        value={docConfig.parentFeedbackTitle}
                        onChange={(e) => updateDocConfig('parentFeedbackTitle', e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="flex justify-between font-bold text-slate-700 dark:text-slate-200">
                          <span>ទំហំអក្សរតារាង</span>
                          <span className="text-blue-600">{docConfig.tableFontSize}px</span>
                        </div>
                        <input
                          type="range"
                          min={8.5}
                          max={12}
                          step={0.5}
                          value={docConfig.tableFontSize}
                          onChange={(e) =>
                            updateDocConfig('tableFontSize', Number(e.target.value))
                          }
                          className="w-full accent-blue-600"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between font-bold text-slate-700 dark:text-slate-200">
                          <span>ទំហំអក្សរក្របមុខ</span>
                          <span className="text-blue-600">{docConfig.coverScale}%</span>
                        </div>
                        <input
                          type="range"
                          min={85}
                          max={115}
                          step={5}
                          value={docConfig.coverScale}
                          onChange={(e) => updateDocConfig('coverScale', Number(e.target.value))}
                          className="w-full accent-blue-600"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <label className="font-bold text-slate-700 dark:text-slate-200">
                        ពណ៌ស៊ុមក្របសៀវភៅ
                      </label>
                      <input
                        type="color"
                        value={docConfig.borderColor}
                        onChange={(e) => updateDocConfig('borderColor', e.target.value)}
                        className="w-10 h-8 rounded border border-slate-300 cursor-pointer"
                      />
                    </div>
                  </>
                )}

                {docEditorTab === 'remarks' &&
                  (() => {
                    const edPeriodSeed =
                      periodType === 'monthly'
                        ? `m-${selectedMonth}-${selectedMonthYear}`
                        : periodType;
                    const edStu = activeStudent;
                    const edKey = edStu ? `${edPeriodSeed}__${edStu.id}` : '';
                    const edCustomVal = edKey ? docConfig.customTeacherRemarks[edKey] || '' : '';
                    const edStuScores = edStu ? periodMetrics.scoreMap[edStu.id] || {} : {};
                    const edStats = edStu
                      ? periodMetrics.byStudentId[edStu.id] || {
                          total: 0,
                          average: 0,
                          rank: 1,
                          grade: 'F',
                          excused: 0,
                          unexcused: 0,
                        }
                      : null;
                    const edAutoRemark =
                      edStu && edStats
                        ? (remarks[edStu.id] || '').trim() ||
                          generateAutoTeacherRemark({
                            studentId: edStu.id,
                            periodSeed: edPeriodSeed,
                            grade: edStats.grade,
                            maxScore: settings.maxScore,
                            rows: tableRows,
                            scores: edStuScores,
                          })
                        : '';
                    const setCustomRemarkForActive = (text: string) => {
                      if (!edKey) return;
                      setDocConfig((prev) => {
                        const next = { ...prev.customTeacherRemarks };
                        const trimmed = text.slice(0, 200);
                        if (trimmed.trim()) {
                          next[edKey] = trimmed;
                        } else {
                          delete next[edKey];
                        }
                        return { ...prev, customTeacherRemarks: next };
                      });
                    };
                    const totalOverrides = Object.keys(docConfig.customTeacherRemarks).length;
                    const quickTemplates = [
                      'ខិតខំរៀនសូត្រ និងគោរពវិន័យសាលាបានល្អ',
                      'យកចិត្តទុកដាក់រៀនសូត្រ និងមានសីលធម៌ល្អ',
                      'មិនសូវយកចិត្តទុកដាក់ក្នុងការរៀនសូត្រ',
                      'ពុំសូវយកចិត្តទុកដាក់ស្ដាប់គ្រូពន្យល់',
                      'សូមមាតាបិតាជួយបង្រៀនអានបន្ថែមនៅផ្ទះផង',
                      'សូមមាតាបិតាជួយតាមដានការសិក្សារបស់កូននៅផ្ទះផង',
                    ];

                    return (
                      <div className="space-y-3">
                        <div className="space-y-1">
                          <label className="font-bold text-slate-700 dark:text-slate-200">
                            ចំណងជើងមូលវិចារ
                          </label>
                          <input
                            type="text"
                            value={docConfig.remarkLabel}
                            onChange={(e) => updateDocConfig('remarkLabel', e.target.value)}
                            placeholder="មូលវិចារគ្រូបន្ទុកថ្នាក់"
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none focus:border-blue-500"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <span className="block font-bold text-slate-700 dark:text-slate-200">
                            របៀបបង្ហាញមូលវិចារ
                          </span>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => updateDocConfig('remarkMode', 'auto')}
                              className={`rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer transition-colors ${
                                docConfig.remarkMode === 'auto'
                                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              ស្វ័យប្រវត្តិ / កែផ្ទាល់
                            </button>
                            <button
                              type="button"
                              onClick={() => updateDocConfig('remarkMode', 'blank')}
                              className={`rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer transition-colors ${
                                docConfig.remarkMode === 'blank'
                                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              ទុកទទេ (បន្ទាត់ចុចៗ)
                            </button>
                          </div>
                        </div>

                        {docConfig.remarkMode === 'auto' && edStu && (
                          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <label
                                  htmlFor="study-tracking-remark-student"
                                  className="font-bold text-slate-700 dark:text-slate-200"
                                >
                                  ជ្រើសរើសសិស្ស ({periodTitleRed})
                                </label>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    edCustomVal.trim()
                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
                                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
                                  }`}
                                >
                                  {edCustomVal.trim() ? 'បានកែផ្ទាល់' : 'ស្វ័យប្រវត្តិ'}
                                </span>
                              </div>
                              <select
                                id="study-tracking-remark-student"
                                value={edStu.id}
                                onChange={(e) => setSelectedStudentId(e.target.value)}
                                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500"
                              >
                                {students.map((stu, idx) => {
                                  const hasCustom = Boolean(
                                    (
                                      docConfig.customTeacherRemarks[
                                        `${edPeriodSeed}__${stu.id}`
                                      ] || ''
                                    ).trim()
                                  );
                                  return (
                                    <option
                                      key={stu.id}
                                      value={stu.id}
                                      className="text-slate-900 bg-white"
                                    >
                                      {toKhmerDigits(idx + 1)}. {stu.name}
                                      {hasCustom ? ' ★' : ''}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>

                            <div className="space-y-1">
                              <label className="font-bold text-slate-700 dark:text-slate-200">
                                មូលវិចារសម្រាប់ «{edStu.name}»
                              </label>
                              <textarea
                                rows={2}
                                maxLength={200}
                                value={edCustomVal}
                                onChange={(e) => setCustomRemarkForActive(e.target.value)}
                                placeholder={edAutoRemark}
                                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 resize-none"
                              />
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => setCustomRemarkForActive(edAutoRemark)}
                                  className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                >
                                  យកឃ្លាស្វ័យប្រវត្តិមកកែ
                                </button>
                                {edCustomVal.trim() && (
                                  <button
                                    type="button"
                                    onClick={() => setCustomRemarkForActive('')}
                                    className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                                  >
                                    កំណត់ជាស្វ័យប្រវត្តិវិញ
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                ឃ្លាគំរូរហ័ស (ចុចដើម្បីជ្រើសរើស)
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {quickTemplates.map((tpl) => (
                                  <button
                                    key={tpl}
                                    type="button"
                                    onClick={() => setCustomRemarkForActive(tpl)}
                                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200 text-left cursor-pointer transition-colors"
                                  >
                                    {tpl}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {totalOverrides > 0 && (
                              <div className="pt-1 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  បានកែផ្ទាល់ {toKhmerDigits(totalOverrides)} ករណី
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateDocConfig('customTeacherRemarks', {})}
                                  className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                                >
                                  សម្អាតទាំងអស់
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                {docEditorTab === 'signatures' && (
                  <>
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 dark:text-slate-200">
                        ថ្ងៃខែឆ្នាំចន្ទគតិ
                      </label>
                      <input
                        type="text"
                        placeholder={officialDate.lunarLine}
                        value={docConfig.customLunarDate}
                        onChange={(e) => updateDocConfig('customLunarDate', e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 dark:text-slate-200">
                        ថ្ងៃខែឆ្នាំសុរិយគតិ
                      </label>
                      <input
                        type="text"
                        placeholder={
                          locationName
                            ? `${locationName} ,${officialDate.solarLine}`
                            : officialDate.solarLine
                        }
                        value={docConfig.customSolarDate}
                        onChange={(e) => updateDocConfig('customSolarDate', e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="flex items-center justify-between py-1">
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        បង្ហាញហត្ថលេខានាយកសាលា
                      </span>
                      <input
                        type="checkbox"
                        checked={docConfig.showDirectorBlock}
                        onChange={(e) => updateDocConfig('showDirectorBlock', e.target.checked)}
                        className="w-4 h-4 accent-blue-600 cursor-pointer"
                      />
                    </div>
                    {docConfig.showDirectorBlock && (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                        <input
                          type="text"
                          placeholder="បានឃើញ និងឯកភាព"
                          value={docConfig.directorLine1}
                          onChange={(e) => updateDocConfig('directorLine1', e.target.value)}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="នាយកសាលា"
                            value={docConfig.directorTitle}
                            onChange={(e) => updateDocConfig('directorTitle', e.target.value)}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                          />
                          <input
                            type="text"
                            placeholder="ឈ្មោះនាយកសាលា"
                            value={docConfig.directorName}
                            onChange={(e) => updateDocConfig('directorName', e.target.value)}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <div className="flex justify-between">
                              <span>គម្លាតឈ្មោះ</span>
                              <span>{docConfig.directorNameGapPx}px</span>
                            </div>
                            <input
                              type="range"
                              min={6}
                              max={90}
                              value={docConfig.directorNameGapPx}
                              onChange={(e) =>
                                updateDocConfig('directorNameGapPx', Number(e.target.value))
                              }
                              className="w-full accent-blue-600"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between">
                              <span>ទីតាំងឆ្វេង/ស្ដាំ</span>
                              <span>{docConfig.directorNameOffsetX}px</span>
                            </div>
                            <input
                              type="range"
                              min={-80}
                              max={80}
                              value={docConfig.directorNameOffsetX}
                              onChange={(e) =>
                                updateDocConfig('directorNameOffsetX', Number(e.target.value))
                              }
                              className="w-full accent-blue-600"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="គ្រូបន្ទុកថ្នាក់"
                          value={docConfig.teacherTitle}
                          onChange={(e) => updateDocConfig('teacherTitle', e.target.value)}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                        />
                        <input
                          type="text"
                          placeholder={teacherDisplayName || 'ឈ្មោះគ្រូបន្ទុកថ្នាក់'}
                          value={docConfig.customTeacherName}
                          onChange={(e) => updateDocConfig('customTeacherName', e.target.value)}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <div className="flex justify-between">
                            <span>គម្លាតឈ្មោះ</span>
                            <span>{docConfig.teacherNameGapPx}px</span>
                          </div>
                          <input
                            type="range"
                            min={6}
                            max={90}
                            value={docConfig.teacherNameGapPx}
                            onChange={(e) =>
                              updateDocConfig('teacherNameGapPx', Number(e.target.value))
                            }
                            className="w-full accent-blue-600"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between">
                            <span>ទីតាំងឆ្វេង/ស្ដាំ</span>
                            <span>{docConfig.teacherNameOffsetX}px</span>
                          </div>
                          <input
                            type="range"
                            min={-80}
                            max={80}
                            value={docConfig.teacherNameOffsetX}
                            onChange={(e) =>
                              updateDocConfig('teacherNameOffsetX', Number(e.target.value))
                            }
                            className="w-full accent-blue-600"
                          />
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
                  </>
                )}

                {docEditorTab === 'margins' && (
                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        { key: 'marginTopMm', label: 'គែមលើ (Top)' },
                        { key: 'marginBottomMm', label: 'គែមក្រោម (Bottom)' },
                        { key: 'marginLeftMm', label: 'គែមឆ្វេង (Left)' },
                        { key: 'marginRightMm', label: 'គែមស្ដាំ (Right)' },
                      ] as const
                    ).map((m) => (
                      <div
                        key={m.key}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 space-y-1.5"
                      >
                        <div className="flex justify-between text-xs font-bold">
                          <span>{m.label}</span>
                          <span className="text-blue-600">{docConfig[m.key]} mm</span>
                        </div>
                        <input
                          type="range"
                          min={3}
                          max={20}
                          step={1}
                          value={docConfig[m.key]}
                          onChange={(e) => updateDocConfig(m.key, Number(e.target.value))}
                          className="w-full accent-blue-600"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between px-3.5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
                <button
                  type="button"
                  onClick={() => setDocConfig(DEFAULT_STUDY_TRACKING_CONFIG)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>កំណត់ឡើងវិញ</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsDocEditorOpen(false)}
                  className="rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-1.5 text-xs sm:text-sm font-bold text-white cursor-pointer"
                >
                  រួចរាល់
                </button>
              </div>
          </aside>
        )}
      </div>

      {/* PDF Preview Modal */}
      {pdfModal.open &&
        createPortal(
          <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/92 backdrop-blur-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-3 border-b border-slate-800 bg-slate-900/95 text-white shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-blue-400 shrink-0" />
                <span className="text-xs sm:text-sm font-bold truncate">{pdfModal.title}</span>
              </div>
              <div className="flex items-center gap-2">
                {!pdfModal.loading && !pdfModal.error && (
                  <>
                    <button
                      type="button"
                      onClick={handlePrintPdf}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">បោះពុម្ព</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSharePdf}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">ចែករំលែក</span>
                    </button>
                    {pdfModal.previewUrl && !isIosDevice() && (
                      <a
                        href={pdfModal.previewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 text-xs font-semibold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">បើកផ្ទាំងថ្មី</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>ទាញយក PDF</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleClosePdfModal}
                  aria-label="បិទ"
                  className="w-8 h-8 rounded-full hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-5">
              {pdfModal.loading ? (
                <div className="flex flex-col items-center justify-center gap-3 text-slate-200 mt-20">
                  <Loader2 className="w-8 h-8 animate-spin text-blue-400" />
                  <span className="text-xs sm:text-sm font-semibold">
                    កំពុងរៀបចំសៀវភៅតាមដានការសិក្សា PDF... (
                    {toKhmerDigits(pdfModal.progressDone)} / {toKhmerDigits(pdfModal.progressTotal)})
                  </span>
                </div>
              ) : pdfModal.error ? (
                <div className="max-w-lg mx-auto mt-12 rounded-xl border border-rose-500/50 bg-rose-950/80 p-4 text-xs sm:text-sm text-rose-200 text-center">
                  {pdfModal.error}
                </div>
              ) : (
                pdfModal.pageDataUrls.map((src, idx) => {
                  const topMm = pdfModal.marginsMm?.top ?? 5;
                  const rightMm = pdfModal.marginsMm?.right ?? 5;
                  const bottomMm = pdfModal.marginsMm?.bottom ?? 5;
                  const leftMm = pdfModal.marginsMm?.left ?? 5;
                  return (
                    <div key={`book-page-${idx}`} className="space-y-2">
                      <div
                        style={{
                          aspectRatio: '297 / 210',
                          paddingTop: `${(topMm / 297) * 100}%`,
                          paddingRight: `${(rightMm / 297) * 100}%`,
                          paddingBottom: `${(bottomMm / 297) * 100}%`,
                          paddingLeft: `${(leftMm / 297) * 100}%`,
                        }}
                        className="max-w-[960px] mx-auto w-full bg-white rounded-xl shadow-2xl overflow-hidden flex items-center justify-center box-border"
                      >
                        <img
                          src={src}
                          alt={`${pdfModal.title} - ទំព័រ ${idx + 1}`}
                          loading="lazy"
                          decoding="async"
                          className="max-w-full max-h-full object-contain block"
                        />
                      </div>
                      <div className="text-center text-xs font-semibold text-slate-300">
                        {toKhmerDigits(idx + 1)} / {toKhmerDigits(pdfModal.pageDataUrls.length)}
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
