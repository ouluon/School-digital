import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ClipboardList,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Printer,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  AttendanceByMonth,
  ClassSettings,
  KHMER_MONTHS,
  RemarksMap,
  Student,
  getAttendanceMonthYear,
  getMonthKey,
} from '../types/gradebook';
import {
  computeDailyAttendanceSummary,
  computeMonthlyAttendanceReportStats,
  computeStudentAttendanceSummary,
  getCalendarYearForAcademicMonth,
  getMonthCalendarDays,
} from '../utils/calculations';
import {
  formatKhmerOfficialDate,
  getShortSchoolLocationName,
  toKhmerDigits,
} from '../utils/khmerCalendar';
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
  PrincipalSignatureStampFields,
  SignatureStampAdjustValues,
  SignatureStampPositionControls,
  normalizeSignatureStampAdjust,
} from './SignatureStampPositionControls';
import { SignatureDatePickerButton } from './SignatureDatePickerButton';
import {
  CambodiaHoliday,
  fetchCambodiaHolidays,
  getHolidaysInMonth,
  getInitialCambodiaHolidays,
  loadCachedCustomHolidays,
  mergeWithCustomHolidays,
} from '../services/cambodiaHolidays';
import { PdfMarginsMm, renderCustomHtmlPdfPreview } from '../services/pdfExport';
import {
  isIosDevice,
  isIosThirdPartyBrowser,
  shareFileViaNativeSheet,
  triggerExcelDownload,
} from '../services/excelExport';
import { DocConfigId } from '../services/docConfigsCloud';
import {
  useCloudDocConfigSync,
  useSchoolPrincipalStampSync,
} from '../hooks/useCloudDocConfigSync';

export type AttendanceReportType = 'monthly-summary' | 'monthly-extract' | 'annual';

interface AttendanceReportViewProps {
  reportType: AttendanceReportType;
  onBack: () => void;
  settings: ClassSettings;
  students: Student[];
  attendanceByMonth: AttendanceByMonth;
  remarks: RemarksMap;
  teacherDisplayName?: string;
  userId?: string | null;
}

interface AttendanceDocConfig extends SignatureStampAdjustValues {
  rowPadY: number;
  tableFontSize: number;
  footerFontSize: number;
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  showDirectorBlock: boolean;
  showRemarksColumn: boolean;
  showClusterLine: boolean;
  customTitle: string;
  customAcademicYear: string;
  customDistrictLine: string;
  customOfficeLine: string;
  customClusterLine: string;
  customSchoolLine: string;
  customClassLine: string;
  customLunarDate: string;
  customSolarDate: string;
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
}

const STORAGE_KEY_PREFIX = 'khmer_classbook_attendance_report_cfg_v1_';
const ACADEMIC_MONTHS_ORDER = [11, 12, 1, 2, 3, 4, 5, 6, 7, 8];

const ScaledPortraitSheet: React.FC<{
  sheetWidth?: number;
  maxScale?: number;
  children: React.ReactNode;
}> = ({ sheetWidth = 794, maxScale = 1, children }) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [metrics, setMetrics] = useState<{ scale: number; height: number }>({
    scale: 1,
    height: 900,
  });

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const update = () => {
      const availW = outer.clientWidth;
      const contentH = inner.scrollHeight || 900;
      if (availW <= 0) return;
      const nextScale = Math.min(maxScale, Math.max(0.25, availW / sheetWidth));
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
  }, [sheetWidth, maxScale]);

  const scaledW = Math.round(sheetWidth * metrics.scale);
  const scaledH = Math.round(metrics.height * metrics.scale);

  return (
    <div ref={outerRef} className="w-full overflow-hidden flex justify-center">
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
            width: `${sheetWidth}px`,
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

function getDefaultDocConfig(reportType: AttendanceReportType): AttendanceDocConfig {
  const isPortrait = reportType === 'monthly-extract';
  return {
    rowPadY: isPortrait ? 6 : reportType === 'annual' ? 5 : 4,
    tableFontSize: isPortrait ? 12 : reportType === 'annual' ? 10 : 10,
    footerFontSize: isPortrait ? 11.5 : 10.5,
    marginTopMm: isPortrait ? 10 : 8,
    marginBottomMm: isPortrait ? 10 : 8,
    marginLeftMm: isPortrait ? 15 : 7,
    marginRightMm: isPortrait ? 15 : 7,
    showDirectorBlock: true,
    showRemarksColumn: true,
    showClusterLine: isPortrait,
    customTitle: '',
    customAcademicYear: '',
    customDistrictLine: '',
    customOfficeLine: '',
    customClusterLine: '',
    customSchoolLine: '',
    customClassLine: '',
    customLunarDate: '',
    customSolarDate: '',
    directorLine1: 'បានឃើញ និងឯកភាព',
    directorTitle: 'នាយកសាលា',
    directorName: '',
    directorNameGapPx: 44,
    directorNameOffsetX: 0,
    teacherTitle: 'គ្រូបន្ទុកថ្នាក់',
    customTeacherName: '',
    teacherNameGapPx: 44,
    teacherNameOffsetX: 0,
    teacherSigned: false,
    ...DEFAULT_SIGNATURE_STAMP_ADJUST,
  };
}

function normalizeAttendanceDocConfig(
  reportType: AttendanceReportType,
  parsed: Partial<AttendanceDocConfig>,
  needsPortraitMarginMigration = false
): AttendanceDocConfig {
  const defaults = getDefaultDocConfig(reportType);
  const num = (val: unknown, fallback: number, min: number, max: number) =>
    typeof val === 'number' && Number.isFinite(val)
      ? Math.min(max, Math.max(min, val))
      : fallback;
  const str = (val: unknown, fallback: string) =>
    typeof val === 'string' ? val : fallback;
  return {
    rowPadY: num(parsed.rowPadY, defaults.rowPadY, 2, 16),
    tableFontSize: num(parsed.tableFontSize, defaults.tableFontSize, 8, 15),
    footerFontSize: num(parsed.footerFontSize, defaults.footerFontSize, 8.5, 14.5),
    marginTopMm: num(parsed.marginTopMm, defaults.marginTopMm, 3, 25),
    marginBottomMm: num(parsed.marginBottomMm, defaults.marginBottomMm, 3, 25),
    marginLeftMm: needsPortraitMarginMigration
      ? 15
      : num(parsed.marginLeftMm, defaults.marginLeftMm, 3, 25),
    marginRightMm: needsPortraitMarginMigration
      ? 15
      : num(parsed.marginRightMm, defaults.marginRightMm, 3, 25),
    showDirectorBlock:
      typeof parsed.showDirectorBlock === 'boolean'
        ? parsed.showDirectorBlock
        : defaults.showDirectorBlock,
    showRemarksColumn:
      typeof parsed.showRemarksColumn === 'boolean'
        ? parsed.showRemarksColumn
        : defaults.showRemarksColumn,
    showClusterLine:
      typeof parsed.showClusterLine === 'boolean'
        ? parsed.showClusterLine
        : defaults.showClusterLine,
    customTitle: str(parsed.customTitle, defaults.customTitle),
    customAcademicYear: str(parsed.customAcademicYear, defaults.customAcademicYear),
    customDistrictLine: str(parsed.customDistrictLine, defaults.customDistrictLine),
    customOfficeLine: str(parsed.customOfficeLine, defaults.customOfficeLine),
    customClusterLine: str(parsed.customClusterLine, defaults.customClusterLine),
    customSchoolLine: str(parsed.customSchoolLine, defaults.customSchoolLine),
    customClassLine: str(parsed.customClassLine, defaults.customClassLine),
    customLunarDate: str(parsed.customLunarDate, defaults.customLunarDate),
    customSolarDate: str(parsed.customSolarDate, defaults.customSolarDate),
    directorLine1: str(parsed.directorLine1, defaults.directorLine1),
    directorTitle: str(parsed.directorTitle, defaults.directorTitle),
    directorName: str(parsed.directorName, defaults.directorName),
    directorNameGapPx: num(parsed.directorNameGapPx, defaults.directorNameGapPx, 10, 110),
    directorNameOffsetX: num(parsed.directorNameOffsetX, defaults.directorNameOffsetX, -120, 120),
    teacherTitle: str(parsed.teacherTitle, defaults.teacherTitle),
    customTeacherName: str(parsed.customTeacherName, defaults.customTeacherName),
    teacherNameGapPx: num(parsed.teacherNameGapPx, defaults.teacherNameGapPx, 10, 110),
    teacherNameOffsetX: num(parsed.teacherNameOffsetX, defaults.teacherNameOffsetX, -120, 120),
    teacherSigned:
      typeof parsed.teacherSigned === 'boolean'
        ? parsed.teacherSigned
        : defaults.teacherSigned,
    ...normalizeSignatureStampAdjust(parsed),
  };
}

function loadDocConfig(
  reportType: AttendanceReportType,
  persistMigration = true
): AttendanceDocConfig {
  const defaults = getDefaultDocConfig(reportType);
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${reportType}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AttendanceDocConfig>;
    const needsPortraitMarginMigration =
      reportType === 'monthly-extract' &&
      !window.localStorage.getItem(`${STORAGE_KEY_PREFIX}portrait_lr15_v1`);
    const result = normalizeAttendanceDocConfig(reportType, parsed, needsPortraitMarginMigration);
    if (needsPortraitMarginMigration && persistMigration) {
      window.localStorage.setItem(`${STORAGE_KEY_PREFIX}${reportType}`, JSON.stringify(result));
      window.localStorage.setItem(`${STORAGE_KEY_PREFIX}portrait_lr15_v1`, '1');
    }
    return result;
  } catch {
    return defaults;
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
  return String(n).padStart(2, '0');
}

function formatDobForReport(dob?: string): string {
  const raw = (dob || '').trim();
  if (!raw) return '';
  const isoMatch = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(raw);
  if (isoMatch) {
    return `${pad2(Number(isoMatch[3]))}-${pad2(Number(isoMatch[2]))}-${isoMatch[1]}`;
  }
  const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(raw);
  if (dmyMatch) {
    return `${pad2(Number(dmyMatch[1]))}-${pad2(Number(dmyMatch[2]))}-${dmyMatch[3]}`;
  }
  return raw;
}

function formatKhmerShortWeekday(weekdayIndex: number): string {
  const labels = ['អា', 'ច', 'អ', 'ព', 'ព្រ', 'សុ', 'ស'];
  return labels[weekdayIndex] ?? '';
}

function buildVerticalHeaderHtml(
  label: string,
  heightPx: number,
  fontSizePx: number,
  bold = false,
  color = '#0f172a',
  fillRowspan = false
): string {
  const weight = bold ? '700' : '400';
  const fillAttr = fillRowspan ? ' data-pdf-fill-rowspan="1"' : '';
  const heightCss = fillRowspan ? 'height:100%;min-height:48px;' : `height:${heightPx}px;`;
  // Keep placeholder out of horizontal table flow so rotated labels never widen narrow columns
  return `<div data-pdf-vertical="1"${fillAttr} data-label="${escapeHtml(label)}" data-font-size="${fontSizePx}" data-font-weight="${weight}" data-color="${escapeHtml(color)}" style="position:relative;width:100%;${heightCss}overflow:hidden;"></div>`;
}

export const AttendanceReportView: React.FC<AttendanceReportViewProps> = ({
  reportType,
  onBack,
  settings,
  students,
  attendanceByMonth,
  remarks,
  teacherDisplayName,
  userId,
}) => {
  const { profile: teacherProfile } = useUserProfileContext();
  const {
    schoolId: approvalSchoolId,
    getApproval,
    syncTeacherSignature,
    isPrincipalReviewMode,
    principalStampConfig,
    schoolPrincipalStampConfig,
    schoolPrincipalStampVersion,
    isPrincipalStampEditorOpen,
    onTogglePrincipalStampEditor,
    onClosePrincipalStampEditor,
    onUpdatePrincipalStampConfig,
    onResetPrincipalStampConfig,
    initialMonth,
  } = useReportApprovalContext();
  const activePrincipalCfg = isPrincipalReviewMode ? principalStampConfig : undefined;
  const showPrincipalStampEditor = Boolean(
    isPrincipalReviewMode &&
      isPrincipalStampEditorOpen &&
      activePrincipalCfg &&
      onUpdatePrincipalStampConfig &&
      onResetPrincipalStampConfig
  );
  const isPortrait = reportType === 'monthly-extract';
  const initialAtt = getAttendanceMonthYear(settings);
  const [selectedMonth, setSelectedMonth] = useState<number>(
    initialMonth ?? (initialAtt.month || 12)
  );
  const [docConfigState, setDocConfigState] = useState<{
    type: AttendanceReportType;
    config: AttendanceDocConfig;
  }>(() => ({
    type: reportType,
    config: isPrincipalReviewMode
      ? getDefaultDocConfig(reportType)
      : loadDocConfig(reportType, true),
  }));
  const docConfig =
    docConfigState.type === reportType
      ? docConfigState.config
      : isPrincipalReviewMode
      ? getDefaultDocConfig(reportType)
      : loadDocConfig(reportType, false);
  const setDocConfig = (
    action: AttendanceDocConfig | ((prev: AttendanceDocConfig) => AttendanceDocConfig)
  ) => {
    setDocConfigState((prev) => {
      const base = prev.type === reportType ? prev.config : loadDocConfig(reportType, false);
      const next = typeof action === 'function' ? action(base) : action;
      return { type: reportType, config: next };
    });
  };
  const [docEditorOpen, setDocEditorOpen] = useState(false);
  const [docEditorTab, setDocEditorTab] = useState<'table' | 'margins' | 'header-sign'>('table');
  const [holidaysByYear, setHolidaysByYear] = useState<Record<number, CambodiaHoliday[]>>({});
  const paperWrapRef = useRef<HTMLDivElement | null>(null);

  const [pdfPreviewModal, setPdfPreviewModal] = useState<{
    open: boolean;
    loading: boolean;
    title: string;
    filename: string;
    blob: Blob | null;
    blobUrl: string | null;
    pageDataUrls: string[];
    orientation: 'portrait' | 'landscape';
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
    orientation: isPortrait ? 'portrait' : 'landscape',
    marginsMm: null,
    downloaded: false,
    showDirectLinkNotice: false,
    error: null,
  });

  // Reload per-report persisted config when switching reportType
  useEffect(() => {
    setDocConfigState((prev) =>
      prev.type === reportType
        ? prev
        : {
            type: reportType,
            config: isPrincipalReviewMode
              ? getDefaultDocConfig(reportType)
              : loadDocConfig(reportType, true),
          }
    );
  }, [reportType, isPrincipalReviewMode]);

  // Honor initial month when opening in Principal review mode
  useEffect(() => {
    if (initialMonth !== undefined) {
      setSelectedMonth(initialMonth);
    }
  }, [initialMonth]);

  // Persist config changes only when state matches active reportType (Teacher mode only)
  useEffect(() => {
    if (isPrincipalReviewMode) return;
    if (typeof window === 'undefined') return;
    if (docConfigState.type !== reportType) return;
    try {
      window.localStorage.setItem(
        `${STORAGE_KEY_PREFIX}${reportType}`,
        JSON.stringify(docConfigState.config)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [docConfigState, reportType, isPrincipalReviewMode]);

  const cloudConfigId: DocConfigId =
    reportType === 'monthly-extract'
      ? 'attendance_monthly_extract'
      : reportType === 'monthly-summary'
      ? 'attendance_monthly_summary'
      : 'attendance_annual';
  const defaultReportConfig = useMemo(() => getDefaultDocConfig(reportType), [reportType]);

  useCloudDocConfigSync<AttendanceDocConfig>({
    userId,
    configId: cloudConfigId,
    config: docConfig,
    defaultConfig: defaultReportConfig,
    enabled: Boolean(userId) && docConfigState.type === reportType,
    readOnly: isPrincipalReviewMode,
    normalize: (raw) => normalizeAttendanceDocConfig(reportType, raw, false),
    onApplyRemote: (next) => {
      setDocConfigState({ type: reportType, config: next });
    },
  });

  useSchoolPrincipalStampSync({
    enabled: !isPrincipalReviewMode && docConfigState.type === reportType,
    schoolId: approvalSchoolId,
    userId,
    configId: cloudConfigId,
    remoteConfig: schoolPrincipalStampConfig,
    remoteVersion: schoolPrincipalStampVersion,
    onApplyPatch: (patch) => {
      setDocConfigState((prev) =>
        prev.type === reportType
          ? { type: prev.type, config: { ...prev.config, ...patch } }
          : prev
      );
    },
  });

  // Cleanup blob URL on unmount
  useEffect(() => {
    return () => {
      if (pdfPreviewModal.blobUrl) URL.revokeObjectURL(pdfPreviewModal.blobUrl);
    };
  }, [pdfPreviewModal.blobUrl]);

  // Lock body scroll while full-screen PDF preview modal is open
  useEffect(() => {
    if (!pdfPreviewModal.open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [pdfPreviewModal.open]);

  const selectedCalendarYear = useMemo(
    () =>
      getCalendarYearForAcademicMonth(
        settings.academicYear,
        selectedMonth,
        settings.year
      ),
    [settings.academicYear, selectedMonth, settings.year]
  );

  // Determine which calendar years are needed for holiday lookups
  const neededYears = useMemo(() => {
    if (reportType === 'annual') {
      const yrs = new Set<number>();
      for (const m of ACADEMIC_MONTHS_ORDER) {
        yrs.add(getCalendarYearForAcademicMonth(settings.academicYear, m, settings.year));
      }
      return Array.from(yrs);
    }
    return [selectedCalendarYear];
  }, [reportType, settings.academicYear, settings.year, selectedCalendarYear]);

  // Load official Cambodia holidays asynchronously (synchronous fallback is always ready)
  useEffect(() => {
    let active = true;
    for (const yr of neededYears) {
      if (holidaysByYear[yr]) continue;
      void fetchCambodiaHolidays(yr)
        .then((list) => {
          if (!active) return;
          setHolidaysByYear((prev) => (prev[yr] ? prev : { ...prev, [yr]: list }));
        })
        .catch(() => {
          // Keep synchronous fallback
        });
    }
    return () => {
      active = false;
    };
  }, [neededYears, holidaysByYear]);

  const customHolidayEntries = useMemo(
    () => (userId ? loadCachedCustomHolidays(userId) : []),
    [userId]
  );

  const getMonthHolidayData = useMemo(() => {
    return (year: number, month: number) => {
      const official = holidaysByYear[year] || getInitialCambodiaHolidays(year);
      const merged = mergeWithCustomHolidays(official, customHolidayEntries, year);
      const monthHolidays = getHolidaysInMonth(merged, year, month);
      const daySet = new Set<number>();
      const titleMap = new Map<number, string>();
      for (const h of monthHolidays) {
        daySet.add(h.day);
        if (!titleMap.has(h.day)) {
          titleMap.set(h.day, h.khmerName || h.englishName || 'ថ្ងៃឈប់សម្រាក');
        }
      }
      return { daySet, titleMap };
    };
  }, [holidaysByYear, customHolidayEntries]);

  const updateDocConfig = <K extends keyof AttendanceDocConfig>(
    key: K,
    value: AttendanceDocConfig[K]
  ) => {
    setDocConfig((prev) => ({ ...prev, [key]: value }));
  };

  const resetDocConfig = () => {
    setDocConfig(getDefaultDocConfig(reportType));
  };

  const selectedMonthLabel =
    KHMER_MONTHS.find((m) => m.value === selectedMonth)?.label || `${selectedMonth}`;
  const academicYearKhmer = toKhmerDigits(settings.academicYear);
  const classDisplayRaw = settings.className?.trim() || 'ថ្នាក់ទី...';
  const classShortForExtract = classDisplayRaw.replace(/^ថ្នាក់ទី\s*/, '').trim();

  const defaultDistrictLine =
    settings.districtAdmin?.trim() || 'រដ្ឋបាលស្រុក........................';
  const defaultOfficeLine =
    settings.educationOffice?.trim() || 'ការិយាល័យអប់រំ យុវជន និងកីឡា........................';
  const defaultClusterLine = settings.schoolCluster?.trim()
    ? `កម្រងសាលា ${settings.schoolCluster.trim()}`
    : '';
  const defaultSchoolLine =
    settings.schoolName?.trim() || 'សាលាបឋមសិក្សា ........................';
  const baseTeacherName = teacherDisplayName?.trim() || settings.teacherName?.trim() || '';

  const khmerOfficialDate = useMemo(() => formatKhmerOfficialDate(new Date()), []);
  const shortSchoolName = getShortSchoolLocationName(settings.schoolName);
  const defaultSolarLine = shortSchoolName
    ? `${shortSchoolName} ,${khmerOfficialDate.solarLine}`
    : khmerOfficialDate.solarLine;

  const defaultTitle =
    reportType === 'monthly-summary'
      ? `បញ្ជីហៅឈ្មោះសិស្សប្រចាំខែ ${selectedMonthLabel}`
      : reportType === 'monthly-extract'
      ? `សម្រង់វត្តមានសិស្សប្រចាំខែ ${selectedMonthLabel} ថ្នាក់ទី${classShortForExtract}`
      : `ចំនួនអវត្តមានសិស្សក្នុងឆ្នាំសិក្សា ${academicYearKhmer}`;

  const resolvedTitle = docConfig.customTitle.trim() || defaultTitle;
  const resolvedAcademicYear = docConfig.customAcademicYear.trim() || academicYearKhmer;
  const resolvedDistrictLine = docConfig.customDistrictLine.trim() || defaultDistrictLine;
  const resolvedOfficeLine = docConfig.customOfficeLine.trim() || defaultOfficeLine;
  const resolvedClusterLine = docConfig.customClusterLine.trim() || defaultClusterLine;
  const resolvedSchoolLine = docConfig.customSchoolLine.trim() || defaultSchoolLine;
  const resolvedClassLine = docConfig.customClassLine.trim() || classDisplayRaw;
  const resolvedLunarDate = docConfig.customLunarDate.trim() || khmerOfficialDate.lunarLine;
  const resolvedSolarDate =
    getShortSchoolLocationName(docConfig.customSolarDate) || defaultSolarLine;
  const resolvedDirectorLine1 = docConfig.directorLine1.trim() || 'បានឃើញ និងឯកភាព';
  const resolvedDirectorTitle = (() => {
    const custom = docConfig.directorTitle.trim();
    if (custom && custom !== 'នាយកសាលា') return custom;
    return settings.directorTitle?.trim() || custom || 'នាយកសាលា';
  })();

  const approvalPeriodKey = useMemo(() => {
    if (reportType === 'annual') {
      return `annual-${(settings.academicYear || '').replace(/[^0-9-]/g, '') || settings.year}`;
    }
    return `${selectedCalendarYear}-${String(selectedMonth).padStart(2, '0')}`;
  }, [reportType, settings.academicYear, settings.year, selectedCalendarYear, selectedMonth]);

  const attendanceApproval = getApproval(cloudConfigId, approvalPeriodKey);
  const resolvedDirectorName =
    typeof settings.directorName === 'string'
      ? settings.directorName.trim()
      : docConfig.directorName.trim();
  const resolvedTeacherTitle = docConfig.teacherTitle.trim() || 'គ្រូបន្ទុកថ្នាក់';
  const resolvedSignTeacherName = docConfig.customTeacherName.trim() || baseTeacherName;

  const totalStudents = students.length;
  const maleStudents = useMemo(
    () => students.filter((s) => s.gender === 'ប្រុស').length,
    [students]
  );
  const femaleStudents = totalStudents - maleStudents;

  // ==================== MONTHLY DATA (summary & extract) ====================
  const selectedMonthKey = getMonthKey(selectedCalendarYear, selectedMonth);
  const selectedMonthAttendance = useMemo(
    () => attendanceByMonth[selectedMonthKey] || {},
    [attendanceByMonth, selectedMonthKey]
  );
  const selectedMonthDays = useMemo(
    () => getMonthCalendarDays(selectedCalendarYear, selectedMonth),
    [selectedCalendarYear, selectedMonth]
  );
  const selectedMonthHolidays = useMemo(
    () => getMonthHolidayData(selectedCalendarYear, selectedMonth),
    [getMonthHolidayData, selectedCalendarYear, selectedMonth]
  );
  const monthlyStats = useMemo(
    () =>
      computeMonthlyAttendanceReportStats(
        students,
        selectedMonthAttendance,
        selectedMonthDays,
        selectedMonthHolidays.daySet
      ),
    [students, selectedMonthAttendance, selectedMonthDays, selectedMonthHolidays.daySet]
  );

  const monthlyStudentRows = useMemo(() => {
    const daysCount = selectedMonthDays.length;
    return students.map((stu, idx) => {
      const summary = computeStudentAttendanceSummary(
        stu.id,
        selectedMonthAttendance,
        daysCount
      );
      return {
        index: idx + 1,
        student: stu,
        excused: summary.excused,
        unexcused: summary.unexcused,
        totalAbsent: summary.totalAbsent,
        remark: remarks[stu.id] || '',
      };
    });
  }, [students, selectedMonthAttendance, selectedMonthDays.length, remarks]);

  const monthlyTotals = useMemo(() => {
    let excused = 0;
    let unexcused = 0;
    for (const r of monthlyStudentRows) {
      excused += r.excused;
      unexcused += r.unexcused;
    }
    return { excused, unexcused, total: excused + unexcused };
  }, [monthlyStudentRows]);

  // ==================== ANNUAL DATA (10 academic months) ====================
  const annualData = useMemo(() => {
    const months = ACADEMIC_MONTHS_ORDER.map((monthVal) => {
      const calYear = getCalendarYearForAcademicMonth(
        settings.academicYear,
        monthVal,
        settings.year
      );
      const label = KHMER_MONTHS.find((m) => m.value === monthVal)?.label || `${monthVal}`;
      const key = getMonthKey(calYear, monthVal);
      const attMap = attendanceByMonth[key] || {};
      const calDays = getMonthCalendarDays(calYear, monthVal);
      const holidays = getMonthHolidayData(calYear, monthVal);
      const schoolDays = calDays.filter(
        (d) => !d.isSunday && !holidays.daySet.has(d.day)
      ).length;
      return {
        month: monthVal,
        year: calYear,
        label,
        attMap,
        daysCount: calDays.length,
        schoolDays,
      };
    });

    const rows = students.map((stu, idx) => {
      let annualExcused = 0;
      let annualUnexcused = 0;
      const byMonth = months.map((m) => {
        const s = computeStudentAttendanceSummary(stu.id, m.attMap, m.daysCount);
        annualExcused += s.excused;
        annualUnexcused += s.unexcused;
        return { excused: s.excused, unexcused: s.unexcused };
      });
      return {
        index: idx + 1,
        student: stu,
        byMonth,
        annualExcused,
        annualUnexcused,
        annualTotal: annualExcused + annualUnexcused,
        remark: remarks[stu.id] || '',
      };
    });

    const monthTotals = months.map((m, mIdx) => {
      let excused = 0;
      let unexcused = 0;
      for (const r of rows) {
        excused += r.byMonth[mIdx].excused;
        unexcused += r.byMonth[mIdx].unexcused;
      }
      const denom = students.length * m.schoolDays;
      return {
        excused,
        unexcused,
        excusedPct: denom > 0 ? (excused * 100) / denom : 0,
        unexcusedPct: denom > 0 ? (unexcused * 100) / denom : 0,
      };
    });

    const totalExcused = rows.reduce((s, r) => s + r.annualExcused, 0);
    const totalUnexcused = rows.reduce((s, r) => s + r.annualUnexcused, 0);
    const totalAbs = totalExcused + totalUnexcused;
    const totalSchoolDays = months.reduce((s, m) => s + m.schoolDays, 0);
    const annualDenom = students.length * totalSchoolDays;

    return {
      months,
      rows,
      monthTotals,
      totalExcused,
      totalUnexcused,
      totalAbs,
      annualExcusedPct: annualDenom > 0 ? (totalExcused * 100) / annualDenom : 0,
      annualUnexcusedPct: annualDenom > 0 ? (totalUnexcused * 100) / annualDenom : 0,
      annualTotalPct: annualDenom > 0 ? (totalAbs * 100) / annualDenom : 0,
    };
  }, [settings.academicYear, attendanceByMonth, students, remarks, getMonthHolidayData]);

  // ==================== UI LABELS ====================
  const viewMeta = useMemo(() => {
    if (reportType === 'monthly-summary') {
      return {
        pageTitle: 'តារាងស្រង់វត្តមានប្រចាំខែ',
        subtitle: 'បញ្ជីហៅឈ្មោះសិស្សប្រចាំខែ · A4 Landscape',
        icon: <ClipboardList className="w-5 h-5" />,
        iconBg:
          'bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 border-sky-200/80 dark:border-sky-800/60',
        fileSlug: `attendance-monthly-summary-${selectedMonth}.pdf`,
        orientationLabel: 'ទម្រង់សន្លឹកផ្តេក A4 (Landscape)',
      };
    }
    if (reportType === 'monthly-extract') {
      return {
        pageTitle: 'តារាងសរុបវត្តមានប្រចាំខែ',
        subtitle: 'សង្ខេបវត្តមានតាមខែនីមួយៗ · A4 Portrait',
        icon: <CalendarDays className="w-5 h-5" />,
        iconBg:
          'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border-amber-200/80 dark:border-amber-800/60',
        fileSlug: `attendance-monthly-extract-${selectedMonth}.pdf`,
        orientationLabel: 'ទម្រង់សន្លឹកបញ្ឈរ A4 (Portrait)',
      };
    }
    return {
      pageTitle: 'តារាងស្រង់វត្តមានប្រចាំឆ្នាំ',
      subtitle: 'ចំនួនអវត្តមានសិស្សតាមខែនីមួយៗ · A4 Landscape',
      icon: <FileSpreadsheet className="w-5 h-5" />,
      iconBg:
        'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-800/60',
      fileSlug: `attendance-annual-${settings.academicYear}.pdf`,
      orientationLabel: 'ទម្រង់សន្លឹកផ្តេក A4 (Landscape)',
    };
  }, [reportType, selectedMonth, settings.academicYear]);

  // ==================== BUILD EXPORT HTML (EXACT PDF MATCH) ====================
  const buildExportHtml = (): string => {
    const padY = docConfig.rowPadY;
    const tdFontPx = docConfig.tableFontSize;
    const thFontPx = Math.max(8.5, Number((tdFontPx - 0.5).toFixed(1)));
    const footerFontPx = docConfig.footerFontSize;
    const moulStyle = `font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;`;

    const signatureFooterHtml = `
      <div class="pdf-keep-together" style="display:flex;align-items:flex-start;justify-content:space-between;gap:24px;margin-top:8px;padding:0 ${isPortrait ? '28px' : '56px'} 12px ${isPortrait ? '28px' : '56px'};">
        ${
          docConfig.showDirectorBlock
            ? `<div style="position:relative;isolation:isolate;text-align:center;min-width:200px;padding-top:12px;padding-bottom:8px;overflow:visible;">
                <div style="position:relative;z-index:2;${moulStyle}font-size:${Math.max(9.5, footerFontPx - 0.5)}px;line-height:1.7;">${escapeHtml(resolvedDirectorLine1)}</div>
                <div style="position:relative;z-index:2;${moulStyle}font-size:${Math.max(9.5, footerFontPx - 0.5)}px;line-height:1.7;margin-top:3px;">${escapeHtml(resolvedDirectorTitle)}</div>
                ${buildPrincipalApprovalPdfGapHtml(
                  attendanceApproval,
                  activePrincipalCfg?.directorNameGapPx ?? docConfig.directorNameGapPx,
                  {
                    stampSizePx: calcPrincipalStampSizePx({
                      orientation: isPortrait ? 'portrait' : 'landscape',
                      widthPx: isPortrait ? 794 : 1122,
                      marginLeftMm: docConfig.marginLeftMm,
                      marginRightMm: docConfig.marginRightMm,
                    }),
                    stampOffsetTopPx: Math.round(Math.max(9.5, footerFontPx - 0.5) * 3.8 + 6),
                    stampScale: activePrincipalCfg?.stampScale ?? docConfig.stampScale,
                    stampOffsetX: activePrincipalCfg?.stampOffsetX ?? docConfig.stampOffsetX,
                    stampOffsetY: activePrincipalCfg?.stampOffsetY ?? docConfig.stampOffsetY,
                    principalSigScale: activePrincipalCfg?.principalSigScale ?? docConfig.principalSigScale,
                    principalSigOffsetX: activePrincipalCfg?.principalSigOffsetX ?? docConfig.principalSigOffsetX,
                    principalSigOffsetY: activePrincipalCfg?.principalSigOffsetY ?? docConfig.principalSigOffsetY,
                    padTopPx: 8,
                  }
                )}
                ${
                  resolvedDirectorName
                    ? `<div style="position:relative;z-index:2;font-family:'Khmer OS Muol Light','Moul','Hanuman',serif;font-weight:400;color:#dc2626;font-size:${Math.round((footerFontPx + 0.5) * (activePrincipalCfg?.directorNameScale ?? docConfig.directorNameScale)) / 100}px;line-height:1.85;left:${activePrincipalCfg?.directorNameOffsetX ?? docConfig.directorNameOffsetX}px;padding-bottom:10px;">${escapeHtml(resolvedDirectorName)}</div>`
                    : ''
                }
              </div>`
            : '<div></div>'
        }
        <div style="text-align:center;min-width:240px;padding-bottom:8px;">
          <div style="font-size:${footerFontPx}px;line-height:1.7;">${escapeHtml(resolvedLunarDate)}</div>
          <div style="font-size:${footerFontPx}px;line-height:1.7;margin-top:2px;">${escapeHtml(resolvedSolarDate)}</div>
          <div style="${moulStyle}font-size:${Math.max(9.5, footerFontPx - 0.5)}px;line-height:1.7;margin-top:4px;">${escapeHtml(resolvedTeacherTitle)}</div>
          ${buildTeacherSignaturePdfGapHtml(
            isPrincipalReviewMode
              ? Boolean(attendanceApproval?.teacherSigned)
              : docConfig.teacherSigned,
            isPrincipalReviewMode
              ? attendanceApproval?.teacherSignatureDataUrl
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
              ? `<div style="font-weight:700;font-size:${footerFontPx + 0.5}px;line-height:1.85;position:relative;left:${docConfig.teacherNameOffsetX}px;padding-bottom:10px;">${escapeHtml(resolvedSignTeacherName)}</div>`
              : ''
          }
        </div>
      </div>
    `;

    // ---- REPORT 1: MONTHLY SUMMARY ("បញ្ជីហៅឈ្មោះសិស្សប្រចាំខែ", Landscape) ----
    if (reportType === 'monthly-summary') {
      const days = selectedMonthDays;
      const holidayMap = selectedMonthHolidays.titleMap;
      const showRem = docConfig.showRemarksColumn;

      const dayNumFontPx = Math.min(11.5, Math.max(9, tdFontPx));
      const weekdayFontPx = Math.min(11, Math.max(8.5, Number((tdFontPx - 0.5).toFixed(1))));
      const markFontPx = Math.min(11, Math.max(8.5, Number((tdFontPx - 0.5).toFixed(1))));
      const dailySumFontPx = Math.min(11.5, Math.max(8.5, Number((tdFontPx - 0.4).toFixed(1))));
      const subAbsHeaderFontPx = Math.min(11, Math.max(8.5, Number((tdFontPx - 0.5).toFixed(1))));
      const codeFontPx = Math.max(8.5, Number((tdFontPx - 0.5).toFixed(1)));

      const dayTopCells = days
        .map((d) => {
          const isHol = holidayMap.has(d.day);
          const bg = d.isSunday ? '#dc2626' : isHol ? '#f59e0b' : '#ffffff';
          const color = d.isSunday ? '#ffffff' : '#0f172a';
          return `<th style="border:1px solid #000000;background:${bg};color:${color};padding:2px 0;font-size:${dayNumFontPx}px;line-height:1.3;text-align:center;vertical-align:middle;white-space:nowrap;">${d.day}</th>`;
        })
        .join('');

      const dayBotCells = days
        .map((d) => {
          const isHol = holidayMap.has(d.day);
          const bg = d.isSunday ? '#dc2626' : isHol ? '#f59e0b' : '#ffffff';
          const color = d.isSunday ? '#ffffff' : '#0f172a';
          return `<th style="border:1px solid #000000;background:${bg};color:${color};padding:2px 0;font-size:${weekdayFontPx}px;line-height:1.3;text-align:center;vertical-align:middle;white-space:nowrap;">${escapeHtml(
            formatKhmerShortWeekday(d.weekdayIndex)
          )}</th>`;
        })
        .join('');

      const bodyRows = monthlyStudentRows
        .map((r, rIdx) => {
          const stuAtt = selectedMonthAttendance[r.student.id] || {};
          const dayCells = days
            .map((d) => {
              const isHol = holidayMap.has(d.day);
              if (d.isSunday) {
                return `<td style="border:1px solid #000000;background:#dc2626;padding:${padY}px 0;"></td>`;
              }
              if (isHol) {
                if (rIdx === 0) {
                  const title = holidayMap.get(d.day) || 'ថ្ងៃឈប់សម្រាក';
                  return `<td rowspan="${Math.max(1, students.length)}" style="border:1px solid #000000;background:#f59e0b;padding:0;text-align:center;vertical-align:middle;overflow:hidden;">
                    ${buildVerticalHeaderHtml(title, 80, Math.max(8, tdFontPx - 1), true, '#0f172a', true)}
                  </td>`;
                }
                return '';
              }
              const mark = stuAtt[d.day] || '';
              const color = mark === 'អច្ប' ? '#b91c1c' : '#0f172a';
              return `<td style="border:1px solid #000000;padding:${padY}px 0;text-align:center;vertical-align:middle;font-size:${markFontPx}px;line-height:1.35;color:${color};font-weight:${mark ? '700' : '400'};white-space:nowrap;overflow:hidden;">${escapeHtml(
                mark
              )}</td>`;
            })
            .join('');

          return `<tr>
            <td style="border:1px solid #000000;padding:${padY}px 2px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;">${r.index}</td>
            <td style="border:1px solid #000000;padding:${padY}px 2px;text-align:center;vertical-align:middle;font-size:${codeFontPx}px;line-height:1.35;white-space:nowrap;overflow:hidden;">${escapeHtml(
            r.student.studentCode || ''
          )}</td>
            <td style="border:1px solid #000000;padding:${padY}px 5px;text-align:left;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;white-space:nowrap;overflow:hidden;">${escapeHtml(
            r.student.name
          )}</td>
            <td style="border:1px solid #000000;padding:${padY}px 2px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;white-space:nowrap;">${escapeHtml(
            r.student.gender
          )}</td>
            ${dayCells}
            <td style="border:1px solid #000000;padding:${padY}px 1px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;font-weight:${r.excused > 0 ? '700' : '400'};color:${r.excused > 0 ? '#0f172a' : '#64748b'};">${r.excused}</td>
            <td style="border:1px solid #000000;padding:${padY}px 1px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;font-weight:${r.unexcused > 0 ? '700' : '400'};color:${r.unexcused > 0 ? '#0f172a' : '#64748b'};">${r.unexcused}</td>
            <td style="border:1px solid #000000;padding:${padY}px 1px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;font-weight:${r.totalAbsent > 0 ? '700' : '400'};color:${r.totalAbsent > 0 ? '#0f172a' : '#64748b'};">${r.totalAbsent}</td>
            ${
              showRem
                ? `<td style="border:1px solid #000000;padding:${padY}px 4px;text-align:left;vertical-align:middle;font-size:${Math.max(7.5, tdFontPx - 1)}px;line-height:1.35;overflow:hidden;">${escapeHtml(
                    r.remark
                  )}</td>`
                : ''
            }
          </tr>`;
        })
        .join('');

      const dailySumCells = days
        .map((d) => {
          const isHol = holidayMap.has(d.day);
          if (d.isSunday || isHol) {
            return `<td style="border:1px solid #000000;background:#ffffff;padding:${padY}px 0;"></td>`;
          }
          const daily = computeDailyAttendanceSummary(students, selectedMonthAttendance, d.day);
          return `<td style="border:1px solid #000000;padding:${padY}px 0;text-align:center;vertical-align:middle;font-size:${dailySumFontPx}px;line-height:1.35;font-weight:700;white-space:nowrap;">${daily.present}</td>`;
        })
        .join('');

      const formulaText =
        monthlyStats.requiredSessions > 0
          ? `${monthlyStats.absencePercent.toFixed(2)}%`
          : '0.00%';

      const dayColsHtml = days.map(() => `<col />`).join('');
      const colgroupHtml = `
        <colgroup>
          <col style="width:24px;" />
          <col style="width:46px;" />
          <col style="width:${showRem ? '120px' : '144px'};" />
          <col style="width:30px;" />
          ${dayColsHtml}
          <col style="width:28px;" />
          <col style="width:32px;" />
          <col style="width:32px;" />
          ${showRem ? `<col style="width:52px;" />` : ''}
        </colgroup>
      `;

      return `
        <div style="background:#ffffff;color:#0f172a;padding:6px 0 32px 0;font-family:'Hanuman','Khmer OS Siemreap',sans-serif;">
          <div style="text-align:center;margin-bottom:4px;">
            <div style="${moulStyle}font-size:14px;line-height:1.65;">ព្រះរាជាណាចក្រកម្ពុជា</div>
            <div style="${moulStyle}font-size:13px;line-height:1.65;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
            ${getMottoDividerHtml({ width: 132, height: 8.8, marginTop: 12 })}
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px;">
            <div style="width:270px;flex-shrink:0;text-align:left;${moulStyle}font-size:10px;line-height:1.8;">
              <div>${escapeHtml(resolvedDistrictLine)}</div>
              <div>${escapeHtml(resolvedOfficeLine)}</div>
              <div>${escapeHtml(resolvedSchoolLine)}</div>
            </div>
            <div style="flex:1;min-width:0;text-align:center;">
              <div style="${moulStyle}font-size:18px;line-height:1.6;">${escapeHtml(resolvedTitle)}</div>
            </div>
            <div style="width:270px;flex-shrink:0;"></div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px;padding:0 6px;${moulStyle}font-size:10.5px;line-height:1.6;">
            <div style="display:flex;align-items:center;gap:16px;white-space:nowrap;">
              <span>${escapeHtml(resolvedClassLine)}</span>
              <span>ប្រចាំខែ ${escapeHtml(selectedMonthLabel)}</span>
              <span>ឆ្នាំសិក្សា ${escapeHtml(resolvedAcademicYear)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:14px;white-space:nowrap;">
              <span>សិស្សសរុប ${escapeHtml(toKhmerDigits(pad2(totalStudents)))} នាក់</span>
              <span>ប្រុស ${escapeHtml(toKhmerDigits(pad2(maleStudents)))} នាក់</span>
              <span>ស្រី ${escapeHtml(toKhmerDigits(pad2(femaleStudents)))} នាក់</span>
            </div>
          </div>

          <div data-pdf-thin-frame="1" style="border:1px solid #000000;padding:2px;background:#ffffff;overflow:hidden;">
            <div data-pdf-inner-frame="1" style="border:1px solid #000000;">
              <table style="width:100%;border-collapse:collapse;table-layout:fixed;line-height:1.35;">
                ${colgroupHtml}
                <thead>
                  <tr>
                    <th rowspan="2" style="background:#f8fafc;border:1px solid #000000;padding:3px 1px;font-size:${Math.max(7.5, thFontPx - 0.5)}px;vertical-align:middle;">ល.រ</th>
                    <th rowspan="2" style="background:#f8fafc;border:1px solid #000000;padding:3px 2px;font-size:${Math.max(7.5, thFontPx - 0.5)}px;vertical-align:middle;white-space:nowrap;">អត្តលេខ</th>
                    <th rowspan="2" style="background:#f8fafc;border:1px solid #000000;padding:3px 4px;font-size:${thFontPx}px;vertical-align:middle;white-space:nowrap;">គោត្តនាម និងនាម</th>
                    <th rowspan="2" style="background:#f8fafc;border:1px solid #000000;padding:3px 1px;font-size:${Math.max(7.5, thFontPx - 0.5)}px;vertical-align:middle;">ភេទ</th>
                    ${dayTopCells}
                    <th colspan="3" style="background:#f8fafc;border:1px solid #000000;padding:3px 1px;font-size:${Math.max(7.2, thFontPx - 0.8)}px;line-height:1.25;vertical-align:middle;">ចំនួនអវត្តមាន</th>
                    ${
                      showRem
                        ? `<th rowspan="2" style="background:#f8fafc;border:1px solid #000000;padding:3px 2px;font-size:${thFontPx}px;vertical-align:middle;white-space:nowrap;">ផ្សេងៗ</th>`
                        : ''
                    }
                  </tr>
                  <tr>
                    ${dayBotCells}
                    <th style="background:#f8fafc;border:1px solid #000000;padding:2px 0;font-size:${subAbsHeaderFontPx}px;line-height:1.3;vertical-align:middle;">ច្ប</th>
                    <th style="background:#f8fafc;border:1px solid #000000;padding:2px 0;font-size:${subAbsHeaderFontPx}px;line-height:1.3;vertical-align:middle;">អច្ប</th>
                    <th style="background:#f8fafc;border:1px solid #000000;padding:2px 0;font-size:${subAbsHeaderFontPx}px;line-height:1.3;vertical-align:middle;">សរុប</th>
                  </tr>
                </thead>
                <tbody>
                  ${bodyRows}
                  <tr style="background:#f8fafc;font-weight:700;">
                    <td colspan="4" style="border:1px solid #000000;padding:${padY}px 4px;text-align:center;vertical-align:middle;font-size:${Math.max(8, tdFontPx - 0.5)}px;line-height:1.35;white-space:nowrap;">ចំនួនសិស្សមករៀនប្រចាំថ្ងៃ</td>
                    ${dailySumCells}
                    <td style="border:1px solid #000000;padding:${padY}px 1px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;">${monthlyTotals.excused}</td>
                    <td style="border:1px solid #000000;padding:${padY}px 1px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;">${monthlyTotals.unexcused}</td>
                    <td style="border:1px solid #000000;padding:${padY}px 1px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;">${monthlyTotals.total}</td>
                    ${showRem ? `<td style="border:1px solid #000000;"></td>` : ''}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="pdf-keep-together" style="margin-top:0;padding:0 8px;font-size:${Math.max(9, footerFontPx - 0.5)}px;line-height:1.35;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:nowrap;">
              <span style="white-space:nowrap;">-ចំនួនសិស្សក្នុងបញ្ជី ${pad2(totalStudents)} នាក់ &nbsp; ស្រី ${pad2(femaleStudents)} នាក់</span>
              <span style="white-space:nowrap;">-ចំនួនពេលសិស្សត្រូវមករៀន <strong>${monthlyStats.requiredSessions}</strong></span>
              <span style="white-space:nowrap;">-ចំនួនពេលអវត្តមាន <strong>${pad2(monthlyStats.totalAbsences)}</strong> ដង</span>
              <span style="white-space:nowrap;">-ពេលសិស្សមករៀនពិតប្រាកដ <strong>${monthlyStats.actualSessions}</strong> ពេល</span>
              <span style="display:inline-flex;align-items:center;gap:4px;white-space:nowrap;">
                <span>-ភាគរយអវត្តមាន</span>
                <span data-pdf-fraction="1" data-num="${escapeHtml(pad2(monthlyStats.totalAbsences))} × 100" data-den="${escapeHtml(String(monthlyStats.requiredSessions))}" data-result="${escapeHtml(formulaText)}" data-font-size="${Math.max(8.5, footerFontPx - 1)}" style="display:inline-flex;align-items:center;gap:5px;">
                  <span style="display:inline-block;text-align:center;line-height:1.2;font-size:${Math.max(8.5, footerFontPx - 1)}px;">
                    <span style="display:block;border-bottom:1px solid #000000;padding:0 4px 1px 4px;">${pad2(monthlyStats.totalAbsences)} × 100</span>
                    <span style="display:block;padding:1px 4px 0 4px;">${monthlyStats.requiredSessions}</span>
                  </span>
                  <span>=</span>
                  <strong>${formulaText}</strong>
                </span>
              </span>
            </div>
            <div style="margin-top:0;line-height:1.45;">-បញ្ឈប់បញ្ជីក្នុងខែនេះនូវចំនួន &nbsp;&nbsp; <strong>${pad2(monthlyStats.schoolDaysCount)}</strong> ពេល</div>
          </div>

          ${signatureFooterHtml}
        </div>
      `;
    }

    // ---- REPORT 2: MONTHLY EXTRACT ("សម្រង់វត្តមានសិស្សប្រចាំខែ", Portrait) ----
    if (reportType === 'monthly-extract') {
      const showRem = docConfig.showRemarksColumn;
      const bodyRows = monthlyStudentRows
        .map(
          (r) => `<tr>
            <td style="border:1px solid #000000;padding:${padY}px 4px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;">${r.index}</td>
            <td style="border:1px solid #000000;padding:${padY}px 6px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;white-space:nowrap;">${escapeHtml(
              r.student.studentCode || ''
            )}</td>
            <td style="border:1px solid #000000;padding:${padY}px 8px;text-align:left;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;white-space:nowrap;">${escapeHtml(
              r.student.name
            )}</td>
            <td style="border:1px solid #000000;padding:${padY}px 6px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;white-space:nowrap;">${escapeHtml(
              r.student.gender
            )}</td>
            <td style="border:1px solid #000000;padding:${padY}px 6px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;white-space:nowrap;">${escapeHtml(
              formatDobForReport(r.student.dob)
            )}</td>
            <td style="border:1px solid #000000;padding:${padY}px 6px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;font-weight:${r.excused > 0 ? '700' : '400'};color:${r.excused > 0 ? '#0f172a' : '#94a3b8'};">${r.excused}</td>
            <td style="border:1px solid #000000;padding:${padY}px 6px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;font-weight:${r.unexcused > 0 ? '700' : '400'};color:${r.unexcused > 0 ? '#0f172a' : '#94a3b8'};">${r.unexcused}</td>
            <td style="border:1px solid #000000;padding:${padY}px 6px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;font-weight:${r.totalAbsent > 0 ? '700' : '400'};color:${r.totalAbsent > 0 ? '#0f172a' : '#94a3b8'};">${r.totalAbsent}</td>
            ${
              showRem
                ? `<td style="border:1px solid #000000;padding:${padY}px 6px;text-align:left;vertical-align:middle;font-size:${Math.max(9.5, tdFontPx - 1)}px;line-height:1.35;">${escapeHtml(
                    r.remark
                  )}</td>`
                : ''
            }
          </tr>`
        )
        .join('');

      return `
        <div style="background:#ffffff;color:#0f172a;padding:6px 0 32px 0;font-family:'Hanuman','Khmer OS Siemreap',sans-serif;">
          <div style="text-align:center;margin-bottom:6px;">
            <div style="${moulStyle}font-size:14.5px;line-height:1.65;">ព្រះរាជាណាចក្រកម្ពុជា</div>
            <div style="${moulStyle}font-size:13.5px;line-height:1.65;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
            ${getMottoDividerHtml({ width: 138, height: 9.2, marginTop: 12 })}
          </div>

          <div style="text-align:left;${moulStyle}font-size:11px;line-height:1.85;margin-bottom:8px;">
            <div>${escapeHtml(resolvedDistrictLine)}</div>
            <div>${escapeHtml(resolvedOfficeLine)}</div>
            ${
              docConfig.showClusterLine && resolvedClusterLine
                ? `<div>${escapeHtml(resolvedClusterLine)}</div>`
                : ''
            }
            <div>${escapeHtml(resolvedSchoolLine)}</div>
          </div>

          <div style="text-align:center;margin-bottom:10px;">
            <div style="${moulStyle}font-size:14.5px;line-height:1.7;">${escapeHtml(resolvedTitle)}</div>
            <div style="${moulStyle}font-size:13.5px;line-height:1.7;">ឆ្នាំសិក្សា ${escapeHtml(resolvedAcademicYear)}</div>
          </div>

          <table style="width:100%;border-collapse:collapse;table-layout:fixed;line-height:1.35;border:1px solid #000000;">
            <colgroup>
              <col style="width:${showRem ? '5.5%' : '5.5%'};" />
              <col style="width:${showRem ? '10%' : '10.5%'};" />
              <col style="width:${showRem ? '23%' : '27%'};" />
              <col style="width:${showRem ? '7.5%' : '8%'};" />
              <col style="width:${showRem ? '18.5%' : '20%'};" />
              <col style="width:${showRem ? '8%' : '9.5%'};" />
              <col style="width:${showRem ? '8.5%' : '9.5%'};" />
              <col style="width:${showRem ? '9%' : '10%'};" />
              ${showRem ? `<col style="width:10%;" />` : ''}
            </colgroup>
            <thead>
              <tr style="background:#f8fafc;">
                <th style="border:1px solid #000000;padding:6px 3px;font-size:${thFontPx}px;vertical-align:middle;">ល.រ</th>
                <th style="border:1px solid #000000;padding:6px 4px;font-size:${thFontPx}px;vertical-align:middle;white-space:nowrap;">អត្តលេខ</th>
                <th style="border:1px solid #000000;padding:6px 8px;font-size:${thFontPx}px;vertical-align:middle;white-space:nowrap;">គោត្តនាម និងនាម</th>
                <th style="border:1px solid #000000;padding:6px 4px;font-size:${thFontPx}px;vertical-align:middle;">ភេទ</th>
                <th style="border:1px solid #000000;padding:6px 4px;font-size:${thFontPx}px;vertical-align:middle;white-space:nowrap;">ថ្ងៃខែឆ្នាំកំណើត</th>
                <th style="border:1px solid #000000;padding:6px 4px;font-size:${thFontPx}px;vertical-align:middle;">ច្ប</th>
                <th style="border:1px solid #000000;padding:6px 4px;font-size:${thFontPx}px;vertical-align:middle;">អច្ប</th>
                <th style="border:1px solid #000000;padding:6px 4px;font-size:${thFontPx}px;vertical-align:middle;">សរុប</th>
                ${
                  showRem
                    ? `<th style="border:1px solid #000000;padding:6px 6px;font-size:${thFontPx}px;vertical-align:middle;white-space:nowrap;">ផ្សេងៗ</th>`
                    : ''
                }
              </tr>
            </thead>
            <tbody>
              ${bodyRows}
              <tr style="background:#f8fafc;font-weight:700;">
                <td colspan="5" style="border:1px solid #000000;padding:${padY}px 10px;text-align:right;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;">សរុបវត្តមាន</td>
                <td style="border:1px solid #000000;padding:${padY}px 4px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;">${monthlyTotals.excused}</td>
                <td style="border:1px solid #000000;padding:${padY}px 4px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;">${monthlyTotals.unexcused}</td>
                <td style="border:1px solid #000000;padding:${padY}px 4px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;">${monthlyTotals.total}</td>
                ${showRem ? `<td style="border:1px solid #000000;"></td>` : ''}
              </tr>
            </tbody>
          </table>

          ${signatureFooterHtml}
        </div>
      `;
    }

    // ---- REPORT 3: ANNUAL ABSENCE ("ចំនួនអវត្តមានសិស្សក្នុងឆ្នាំសិក្សា", Landscape) ----
    const showRem = docConfig.showRemarksColumn;
    const monthHeadCells = annualData.months
      .map(
        (m) =>
          `<th colspan="2" style="border:1px solid #000000;padding:3px 2px;font-size:${Math.max(8, thFontPx - 0.5)}px;vertical-align:middle;white-space:nowrap;">${escapeHtml(
            m.label
          )}</th>`
      )
      .join('');
    const monthSubHeadCells = annualData.months
      .map(
        () =>
          `<th style="border:1px solid #000000;padding:2px 0;font-size:${Math.max(7.2, thFontPx - 1)}px;vertical-align:middle;">ច្ប</th>
           <th style="border:1px solid #000000;padding:2px 0;font-size:${Math.max(7.2, thFontPx - 1)}px;vertical-align:middle;">អច្ប</th>`
      )
      .join('');

    const bodyRows = annualData.rows
      .map((r) => {
        const monthCells = r.byMonth
          .map(
            (m) =>
              `<td style="border:1px solid #000000;padding:${padY}px 2px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;font-weight:${m.excused > 0 ? '700' : '400'};color:${m.excused > 0 ? '#0f172a' : '#94a3b8'};">${m.excused}</td>
               <td style="border:1px solid #000000;padding:${padY}px 2px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;font-weight:${m.unexcused > 0 ? '700' : '400'};color:${m.unexcused > 0 ? '#0f172a' : '#94a3b8'};">${m.unexcused}</td>`
          )
          .join('');
        return `<tr>
          <td style="border:1px solid #000000;padding:${padY}px 3px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;">${r.index}</td>
          <td style="border:1px solid #000000;padding:${padY}px 6px;text-align:left;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;white-space:nowrap;">${escapeHtml(
          r.student.name
        )}</td>
          <td style="border:1px solid #000000;padding:${padY}px 4px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;white-space:nowrap;">${escapeHtml(
          r.student.gender
        )}</td>
          ${monthCells}
          <td style="border:1px solid #000000;padding:${padY}px 2px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;font-weight:700;">${r.annualExcused}</td>
          <td style="border:1px solid #000000;padding:${padY}px 2px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;font-weight:700;">${r.annualUnexcused}</td>
          <td style="border:1px solid #000000;padding:${padY}px 2px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;font-weight:700;">${r.annualTotal}</td>
          ${
            showRem
              ? `<td style="border:1px solid #000000;padding:${padY}px 3px;text-align:left;vertical-align:middle;font-size:${Math.max(8, tdFontPx - 1)}px;line-height:1.35;">${escapeHtml(
                  r.remark
                )}</td>`
              : ''
          }
        </tr>`;
      })
      .join('');

    const totalSumCells = annualData.monthTotals
      .map(
        (m) =>
          `<td style="border:1px solid #000000;padding:${padY}px 2px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;font-weight:700;">${m.excused}</td>
           <td style="border:1px solid #000000;padding:${padY}px 2px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;font-weight:700;">${m.unexcused}</td>`
      )
      .join('');

    const totalPctCells = annualData.monthTotals
      .map(
        (m) =>
          `<td style="border:1px solid #000000;padding:${padY}px 0;text-align:center;vertical-align:middle;font-size:${Math.max(6.8, tdFontPx - 2.1)}px;line-height:1.35;white-space:nowrap;overflow:hidden;">${m.excusedPct.toFixed(
            2
          )}%</td>
           <td style="border:1px solid #000000;padding:${padY}px 0;text-align:center;vertical-align:middle;font-size:${Math.max(6.8, tdFontPx - 2.1)}px;line-height:1.35;white-space:nowrap;overflow:hidden;">${m.unexcusedPct.toFixed(
            2
          )}%</td>`
      )
      .join('');

    const annualColgroupHtml = `
      <colgroup>
        <col style="width:2.4%;" />
        <col style="width:${showRem ? '13.2%' : '16.6%'};" />
        <col style="width:3.2%;" />
        ${annualData.months
          .map(() => `<col style="width:3.35%;" /><col style="width:3.35%;" />`)
          .join('')}
        <col style="width:3.4%;" />
        <col style="width:3.6%;" />
        <col style="width:3.8%;" />
        ${showRem ? `<col style="width:3.4%;" />` : ''}
      </colgroup>
    `;

    return `
      <div style="background:#ffffff;color:#0f172a;padding:6px 0 32px 0;font-family:'Hanuman','Khmer OS Siemreap',sans-serif;">
        <div style="text-align:center;margin-bottom:4px;">
          <div style="${moulStyle}font-size:14px;line-height:1.65;">ព្រះរាជាណាចក្រកម្ពុជា</div>
          <div style="${moulStyle}font-size:13px;line-height:1.65;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
          ${getMottoDividerHtml({ width: 132, height: 8.8, marginTop: 12 })}
        </div>

        <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:10px;margin-bottom:8px;">
          <div style="width:270px;flex-shrink:0;text-align:left;${moulStyle}font-size:10px;line-height:1.8;">
            <div>${escapeHtml(resolvedDistrictLine)}</div>
            <div>${escapeHtml(resolvedOfficeLine)}</div>
            <div>${escapeHtml(resolvedSchoolLine)}</div>
            <div>${escapeHtml(resolvedClassLine)}</div>
          </div>
          <div style="flex:1;min-width:0;text-align:center;padding-bottom:2px;">
            <div style="${moulStyle}font-size:16.5px;line-height:1.6;">${escapeHtml(resolvedTitle)}</div>
          </div>
          <div style="width:270px;flex-shrink:0;"></div>
        </div>

        <div data-pdf-thin-frame="1" style="border:1px solid #000000;padding:2px;background:#ffffff;overflow:hidden;">
          <div data-pdf-inner-frame="1" style="border:1px solid #000000;">
            <table style="width:100%;border-collapse:collapse;table-layout:fixed;line-height:1.35;">
              ${annualColgroupHtml}
              <thead>
                <tr style="background:#f8fafc;">
                  <th rowspan="3" style="border:1px solid #000000;padding:3px 1px;font-size:${Math.max(7.5, thFontPx - 0.5)}px;vertical-align:middle;">ល.រ</th>
                  <th rowspan="3" style="border:1px solid #000000;padding:3px 5px;font-size:${thFontPx}px;vertical-align:middle;white-space:nowrap;">គោត្តនាម នាម</th>
                  <th rowspan="3" style="border:1px solid #000000;padding:3px 1px;font-size:${Math.max(7.5, thFontPx - 0.5)}px;vertical-align:middle;">ភេទ</th>
                  <th colspan="20" style="border:1px solid #000000;padding:3px 2px;font-size:${thFontPx}px;vertical-align:middle;">ចំនួនអវត្តមានតាមខែនីមួយៗ</th>
                  <th colspan="3" rowspan="2" style="border:1px solid #000000;padding:3px 1px;font-size:${Math.max(7.5, thFontPx - 0.5)}px;line-height:1.25;vertical-align:middle;">អវត្តមានប្រចាំឆ្នាំ</th>
                  ${
                    showRem
                      ? `<th rowspan="3" style="border:1px solid #000000;padding:0;vertical-align:middle;overflow:hidden;">${buildVerticalHeaderHtml(
                          'ផ្សេងៗ',
                          62,
                          Math.max(8, thFontPx - 0.5),
                          true,
                          '#0f172a',
                          true
                        )}</th>`
                      : ''
                  }
                </tr>
                <tr style="background:#f8fafc;">
                  ${monthHeadCells}
                </tr>
                <tr style="background:#f8fafc;">
                  ${monthSubHeadCells}
                  <th style="border:1px solid #000000;padding:2px 0;font-size:${Math.max(7.2, thFontPx - 1)}px;vertical-align:middle;">ច្ប</th>
                  <th style="border:1px solid #000000;padding:2px 0;font-size:${Math.max(7.2, thFontPx - 1)}px;vertical-align:middle;">អច្ប</th>
                  <th style="border:1px solid #000000;padding:2px 0;font-size:${Math.max(7.2, thFontPx - 1)}px;vertical-align:middle;">សរុប</th>
                </tr>
              </thead>
              <tbody>
                ${bodyRows}
                <tr style="background:#f8fafc;font-weight:700;">
                  <td colspan="3" style="border:1px solid #000000;padding:${padY}px 4px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;">សរុបអវត្តមាន</td>
                  ${totalSumCells}
                  <td style="border:1px solid #000000;padding:${padY}px 1px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;">${annualData.totalExcused}</td>
                  <td style="border:1px solid #000000;padding:${padY}px 1px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;">${annualData.totalUnexcused}</td>
                  <td style="border:1px solid #000000;padding:${padY}px 1px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;">${annualData.totalAbs}</td>
                  ${showRem ? `<td style="border:1px solid #000000;"></td>` : ''}
                </tr>
                <tr style="background:#f8fafc;">
                  <td colspan="3" style="border:1px solid #000000;padding:${padY}px 4px;text-align:center;vertical-align:middle;font-size:${tdFontPx}px;line-height:1.35;font-weight:700;">ភាគរយអវត្តមាន</td>
                  ${totalPctCells}
                  <td style="border:1px solid #000000;padding:${padY}px 0;text-align:center;vertical-align:middle;font-size:${Math.max(6.8, tdFontPx - 2.1)}px;line-height:1.35;white-space:nowrap;">${annualData.annualExcusedPct.toFixed(
                    2
                  )}%</td>
                  <td style="border:1px solid #000000;padding:${padY}px 0;text-align:center;vertical-align:middle;font-size:${Math.max(6.8, tdFontPx - 2.1)}px;line-height:1.35;white-space:nowrap;">${annualData.annualUnexcusedPct.toFixed(
                    2
                  )}%</td>
                  <td style="border:1px solid #000000;padding:${padY}px 0;text-align:center;vertical-align:middle;font-size:${Math.max(6.8, tdFontPx - 2.1)}px;line-height:1.35;font-weight:700;white-space:nowrap;">${annualData.annualTotalPct.toFixed(
                    2
                  )}%</td>
                  ${showRem ? `<td style="border:1px solid #000000;"></td>` : ''}
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        ${signatureFooterHtml}
      </div>
    `;
  };

  // ==================== PDF PREVIEW / DOWNLOAD / PRINT ====================
  const handleOpenPdfPreview = async () => {
    if (pdfPreviewModal.loading) return;
    const orientation: 'portrait' | 'landscape' = isPortrait ? 'portrait' : 'landscape';
    const marginsMm: PdfMarginsMm = {
      top: docConfig.marginTopMm,
      right: docConfig.marginRightMm,
      bottom: docConfig.marginBottomMm,
      left: docConfig.marginLeftMm,
    };
    const title = resolvedTitle;
    const filename = viewMeta.fileSlug;

    setPdfPreviewModal((prev) => {
      if (prev.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return {
        open: true,
        loading: true,
        title,
        filename,
        blob: null,
        blobUrl: null,
        pageDataUrls: [],
        orientation,
        marginsMm,
        downloaded: false,
        showDirectLinkNotice: false,
        error: null,
      };
    });

    try {
      const html = buildExportHtml();
      const result = await renderCustomHtmlPdfPreview({
        html,
        widthPx: isPortrait ? 794 : 1122,
        orientation,
        marginsMm,
      });
      const blobUrl = URL.createObjectURL(result.blob);
      setPdfPreviewModal((prev) => {
        if (!prev.open) {
          URL.revokeObjectURL(blobUrl);
          return prev;
        }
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

  const handlePrintPdf = () => {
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

    const orient = pdfPreviewModal.orientation;
    const topMm = pdfPreviewModal.marginsMm?.top ?? (orient === 'portrait' ? 10 : 8);
    const rightMm = pdfPreviewModal.marginsMm?.right ?? (orient === 'portrait' ? 15 : 7);
    const bottomMm = pdfPreviewModal.marginsMm?.bottom ?? (orient === 'portrait' ? 10 : 8);
    const leftMm = pdfPreviewModal.marginsMm?.left ?? (orient === 'portrait' ? 15 : 7);

    doc.open();
    doc.write(`<!doctype html>
<html lang="km">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(pdfPreviewModal.title)}</title>
    <style>
      @page { size: A4 ${orient}; margin: ${topMm}mm ${rightMm}mm ${bottomMm}mm ${leftMm}mm; }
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
        // Fallback cleanup handles silent failures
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

  // ==================== LIVE PREVIEW PAPER ====================
  const tdFontPx = docConfig.tableFontSize;
  const thFontPx = Math.max(8.5, Number((tdFontPx - 0.5).toFixed(1)));
  const footerFontPx = docConfig.footerFontSize;

  const liveSignatureFooter = (
    <div
      style={{
        paddingLeft: isPortrait ? '28px' : '56px',
        paddingRight: isPortrait ? '28px' : '56px',
      }}
      className="flex items-start justify-between gap-6 mt-2.5 pb-2.5"
    >
      {docConfig.showDirectorBlock ? (
        <div className="relative isolate overflow-visible text-center min-w-[200px] pt-3 pb-1.5">
          <div
            style={{ fontSize: `${Math.max(9.5, footerFontPx - 0.5)}px` }}
            className="relative z-[2] font-['Moul','Hanuman',serif] font-normal leading-relaxed"
          >
            {resolvedDirectorLine1}
          </div>
          <div
            style={{ fontSize: `${Math.max(9.5, footerFontPx - 0.5)}px` }}
            className="relative z-[2] font-['Moul','Hanuman',serif] font-normal leading-relaxed mt-0.5"
          >
            {resolvedDirectorTitle}
          </div>
          <PrincipalApprovalSlot
            reportType={cloudConfigId}
            periodKey={approvalPeriodKey}
            periodLabel={
              reportType === 'annual'
                ? `ប្រចាំឆ្នាំ ${settings.academicYear || settings.year}`
                : `ខែ ${selectedMonthLabel} ${selectedCalendarYear}`
            }
            gapHeightPx={docConfig.directorNameGapPx}
            stampSizePx={calcPrincipalStampSizePx({
              orientation: isPortrait ? 'portrait' : 'landscape',
              widthPx: isPortrait ? 794 : 1122,
              marginLeftMm: docConfig.marginLeftMm,
              marginRightMm: docConfig.marginRightMm,
            })}
            stampOffsetTopPx={Math.round(Math.max(9.5, footerFontPx - 0.5) * 3.8 + 6)}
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
                fontSize: `${Math.round((footerFontPx + 0.5) * (activePrincipalCfg?.directorNameScale ?? docConfig.directorNameScale)) / 100}px`,
                position: 'relative',
                left: `${activePrincipalCfg?.directorNameOffsetX ?? docConfig.directorNameOffsetX}px`,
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

      <div className="text-center min-w-[240px] pb-1.5">
        <div
          style={{ fontSize: `${footerFontPx}px` }}
          className="italic leading-relaxed"
        >
          {resolvedLunarDate}
        </div>
        <div
          style={{ fontSize: `${footerFontPx}px` }}
          className="italic leading-relaxed mt-0.5"
        >
          {resolvedSolarDate}
        </div>
        <div
          style={{ fontSize: `${Math.max(9.5, footerFontPx - 0.5)}px` }}
          className="font-['Moul','Hanuman',serif] font-normal leading-relaxed mt-1"
        >
          {resolvedTeacherTitle}
        </div>
        <TeacherSignatureSlot
          signed={docConfig.teacherSigned}
          reportType={cloudConfigId}
          periodKey={approvalPeriodKey}
          onToggleSigned={(next, savedDataUrl) => {
            updateDocConfig('teacherSigned', next);
            void syncTeacherSignature({
              reportType: cloudConfigId,
              periodKey: approvalPeriodKey,
              periodLabel:
                reportType === 'annual'
                  ? `ប្រចាំឆ្នាំ ${settings.academicYear || settings.year}`
                  : `ខែ ${selectedMonthLabel} ${selectedCalendarYear}`,
              teacherSigned: next,
              teacherSignatureDataUrl: next
                ? savedDataUrl || teacherProfile?.signatureDataUrl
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
              fontSize: `${footerFontPx + 0.5}px`,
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
  );

  const liveSheetPaper = (
    <div
      style={{
        paddingTop: `${docConfig.marginTopMm * 2}px`,
        paddingBottom: `${docConfig.marginBottomMm * 2 + 12}px`,
        paddingLeft: `${docConfig.marginLeftMm * 2}px`,
        paddingRight: `${docConfig.marginRightMm * 2}px`,
        ...(isPortrait ? { width: '794px' } : { minWidth: '1060px' }),
      }}
      className="bg-white text-slate-900 rounded-xl border border-slate-200 shadow-sm font-['Hanuman',sans-serif] box-border"
    >
      {/* Kingdom Header */}
      <div className="text-center mb-1.5">
        <div className="font-['Moul','Hanuman',serif] font-normal text-[14px] leading-relaxed">
          ព្រះរាជាណាចក្រកម្ពុជា
        </div>
        <div className="font-['Moul','Hanuman',serif] font-normal text-[13px] leading-relaxed">
          ជាតិ សាសនា ព្រះមហាក្សត្រ
        </div>
        <MottoDivider width={reportType === 'monthly-extract' ? 162 : 154} height={reportType === 'monthly-extract' ? 11 : 10} className="mt-1" />
      </div>

      {reportType === 'monthly-summary' && (
        <>
          <div className="grid grid-cols-[270px_minmax(0,1fr)_270px] items-center gap-2.5 mb-1.5">
            <div className="text-left font-['Moul','Hanuman',serif] font-normal text-[10px] leading-[1.8]">
              <div>{resolvedDistrictLine}</div>
              <div>{resolvedOfficeLine}</div>
              <div>{resolvedSchoolLine}</div>
            </div>
            <div className="text-center">
              <div className="font-['Moul','Hanuman',serif] font-normal text-[18px] leading-relaxed">
                {resolvedTitle}
              </div>
            </div>
            <div />
          </div>

          <div className="flex items-center justify-between gap-3 mb-1.5 px-1.5 font-['Moul','Hanuman',serif] font-normal text-[11px] leading-relaxed">
            <div className="flex items-center gap-4">
              <span>{resolvedClassLine}</span>
              <span>ប្រចាំខែ {selectedMonthLabel}</span>
              <span>ឆ្នាំសិក្សា {resolvedAcademicYear}</span>
            </div>
            <div className="flex items-center gap-4">
              <span>សិស្សសរុប {toKhmerDigits(pad2(totalStudents))} នាក់</span>
              <span>ប្រុស {toKhmerDigits(pad2(maleStudents))} នាក់</span>
              <span>ស្រី {toKhmerDigits(pad2(femaleStudents))} នាក់</span>
            </div>
          </div>

          <div className="border-2 border-slate-900 p-0.5 bg-white">
            <div className="border border-slate-900">
              <table className="w-full border-collapse leading-[1.35]">
                <thead>
                  <tr className="bg-slate-50">
                    <th
                      rowSpan={2}
                      style={{ fontSize: `${thFontPx}px` }}
                      className="border border-slate-700 px-0.5 py-1 w-7 align-middle"
                    >
                      ល.រ
                    </th>
                    <th
                      rowSpan={2}
                      style={{ fontSize: `${thFontPx}px` }}
                      className="border border-slate-700 px-1 py-1 whitespace-nowrap align-middle"
                    >
                      អត្តលេខ
                    </th>
                    <th
                      rowSpan={2}
                      style={{ fontSize: `${thFontPx}px` }}
                      className="border border-slate-700 px-1.5 py-1 min-w-[118px] whitespace-nowrap align-middle"
                    >
                      គោត្តនាម និងនាម
                    </th>
                    <th
                      rowSpan={2}
                      style={{ fontSize: `${thFontPx}px` }}
                      className="border border-slate-700 px-0.5 py-1 w-9 align-middle"
                    >
                      ភេទ
                    </th>
                    {selectedMonthDays.map((d) => {
                      const isHol = selectedMonthHolidays.titleMap.has(d.day);
                      return (
                        <th
                          key={d.day}
                          style={{
                            fontSize: `${Math.min(11.5, Math.max(9, tdFontPx))}px`,
                            background: d.isSunday
                              ? '#dc2626'
                              : isHol
                              ? '#f59e0b'
                              : '#ffffff',
                            color: d.isSunday ? '#ffffff' : '#0f172a',
                          }}
                          className="border border-slate-700 py-0.5 w-[22px] text-center align-middle"
                        >
                          {d.day}
                        </th>
                      );
                    })}
                    <th
                      colSpan={3}
                      style={{ fontSize: `${Math.max(8, thFontPx - 0.5)}px` }}
                      className="border border-slate-700 px-1 py-1 whitespace-nowrap align-middle"
                    >
                      ចំនួនអវត្តមាន
                    </th>
                    {docConfig.showRemarksColumn && (
                      <th
                        rowSpan={2}
                        style={{ fontSize: `${thFontPx}px` }}
                        className="border border-slate-700 px-1 py-1 min-w-[56px] whitespace-nowrap align-middle"
                      >
                        ផ្សេងៗ
                      </th>
                    )}
                  </tr>
                  <tr className="bg-slate-50">
                    {selectedMonthDays.map((d) => {
                      const isHol = selectedMonthHolidays.titleMap.has(d.day);
                      return (
                        <th
                          key={d.day}
                          style={{
                            fontSize: `${Math.min(11, Math.max(8.5, Number((tdFontPx - 0.5).toFixed(1))))}px`,
                            background: d.isSunday
                              ? '#dc2626'
                              : isHol
                              ? '#f59e0b'
                              : '#ffffff',
                            color: d.isSunday ? '#ffffff' : '#0f172a',
                          }}
                          className="border border-slate-700 py-0.5 text-center align-middle"
                        >
                          {formatKhmerShortWeekday(d.weekdayIndex)}
                        </th>
                      );
                    })}
                    <th
                      style={{ fontSize: `${Math.min(11, Math.max(8.5, Number((tdFontPx - 0.5).toFixed(1))))}px` }}
                      className="border border-slate-700 px-0.5 py-0.5 w-[28px] align-middle"
                    >
                      ច្ប
                    </th>
                    <th
                      style={{ fontSize: `${Math.min(11, Math.max(8.5, Number((tdFontPx - 0.5).toFixed(1))))}px` }}
                      className="border border-slate-700 px-0.5 py-0.5 w-[32px] align-middle"
                    >
                      អច្ប
                    </th>
                    <th
                      style={{ fontSize: `${Math.min(11, Math.max(8.5, Number((tdFontPx - 0.5).toFixed(1))))}px` }}
                      className="border border-slate-700 px-0.5 py-0.5 w-[32px] align-middle"
                    >
                      សរុប
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {monthlyStudentRows.map((r, rIdx) => {
                    const stuAtt = selectedMonthAttendance[r.student.id] || {};
                    return (
                      <tr key={r.student.id}>
                        <td
                          style={{
                            paddingTop: `${docConfig.rowPadY}px`,
                            paddingBottom: `${docConfig.rowPadY}px`,
                            fontSize: `${tdFontPx}px`,
                          }}
                          className="border border-slate-700 px-1 text-center align-middle"
                        >
                          {r.index}
                        </td>
                        <td
                          style={{
                            paddingTop: `${docConfig.rowPadY}px`,
                            paddingBottom: `${docConfig.rowPadY}px`,
                            fontSize: `${Math.max(8, tdFontPx - 0.5)}px`,
                          }}
                          className="border border-slate-700 px-1 text-center align-middle whitespace-nowrap"
                        >
                          {r.student.studentCode || ''}
                        </td>
                        <td
                          style={{
                            paddingTop: `${docConfig.rowPadY}px`,
                            paddingBottom: `${docConfig.rowPadY}px`,
                            fontSize: `${tdFontPx}px`,
                          }}
                          className="border border-slate-700 px-1.5 text-left align-middle whitespace-nowrap"
                        >
                          {r.student.name}
                        </td>
                        <td
                          style={{
                            paddingTop: `${docConfig.rowPadY}px`,
                            paddingBottom: `${docConfig.rowPadY}px`,
                            fontSize: `${tdFontPx}px`,
                          }}
                          className="border border-slate-700 px-1 text-center align-middle whitespace-nowrap"
                        >
                          {r.student.gender}
                        </td>
                        {selectedMonthDays.map((d) => {
                          const holTitle = selectedMonthHolidays.titleMap.get(d.day);
                          if (d.isSunday) {
                            return (
                              <td
                                key={d.day}
                                className="border border-slate-700 bg-red-600 p-0"
                              />
                            );
                          }
                          if (holTitle !== undefined) {
                            if (rIdx === 0) {
                              return (
                                <td
                                  key={d.day}
                                  rowSpan={Math.max(1, students.length)}
                                  className="border border-slate-700 bg-amber-500 p-0 text-center align-middle"
                                >
                                  <div
                                    style={{ fontSize: `${Math.max(8, tdFontPx - 1)}px` }}
                                    className="font-bold text-slate-900 [writing-mode:vertical-rl] rotate-180 mx-auto py-1 whitespace-nowrap"
                                  >
                                    {holTitle}
                                  </div>
                                </td>
                              );
                            }
                            return null;
                          }
                          const mark = stuAtt[d.day] || '';
                          return (
                            <td
                              key={d.day}
                              style={{
                                paddingTop: `${docConfig.rowPadY}px`,
                                paddingBottom: `${docConfig.rowPadY}px`,
                                fontSize: `${Math.min(11, Math.max(8.5, Number((tdFontPx - 0.5).toFixed(1))))}px`,
                              }}
                              className={`border border-slate-700 px-0 text-center align-middle ${
                                mark === 'អច្ប'
                                  ? 'text-red-700 font-bold'
                                  : mark
                                  ? 'font-bold text-slate-900'
                                  : ''
                              }`}
                            >
                              {mark}
                            </td>
                          );
                        })}
                        <td
                          style={{
                            paddingTop: `${docConfig.rowPadY}px`,
                            paddingBottom: `${docConfig.rowPadY}px`,
                            fontSize: `${tdFontPx}px`,
                          }}
                          className={`border border-slate-700 px-0.5 text-center align-middle ${
                            r.excused > 0 ? 'font-bold text-slate-900' : 'text-slate-500'
                          }`}
                        >
                          {r.excused}
                        </td>
                        <td
                          style={{
                            paddingTop: `${docConfig.rowPadY}px`,
                            paddingBottom: `${docConfig.rowPadY}px`,
                            fontSize: `${tdFontPx}px`,
                          }}
                          className={`border border-slate-700 px-0.5 text-center align-middle ${
                            r.unexcused > 0 ? 'font-bold text-slate-900' : 'text-slate-500'
                          }`}
                        >
                          {r.unexcused}
                        </td>
                        <td
                          style={{
                            paddingTop: `${docConfig.rowPadY}px`,
                            paddingBottom: `${docConfig.rowPadY}px`,
                            fontSize: `${tdFontPx}px`,
                          }}
                          className={`border border-slate-700 px-0.5 text-center align-middle ${
                            r.totalAbsent > 0 ? 'font-bold text-slate-900' : 'text-slate-500'
                          }`}
                        >
                          {r.totalAbsent}
                        </td>
                        {docConfig.showRemarksColumn && (
                          <td
                            style={{
                              paddingTop: `${docConfig.rowPadY}px`,
                              paddingBottom: `${docConfig.rowPadY}px`,
                              fontSize: `${Math.max(8, tdFontPx - 1)}px`,
                            }}
                            className="border border-slate-700 px-1 text-left align-middle"
                          >
                            {r.remark}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-50 font-bold">
                    <td
                      colSpan={4}
                      style={{
                        paddingTop: `${docConfig.rowPadY}px`,
                        paddingBottom: `${docConfig.rowPadY}px`,
                        fontSize: `${tdFontPx}px`,
                      }}
                      className="border border-slate-700 px-1.5 text-center align-middle"
                    >
                      ចំនួនសិស្សមករៀនប្រចាំថ្ងៃ
                    </td>
                    {selectedMonthDays.map((d) => {
                      const isHol = selectedMonthHolidays.titleMap.has(d.day);
                      if (d.isSunday || isHol) {
                        return (
                          <td key={d.day} className="border border-slate-700 bg-white p-0" />
                        );
                      }
                      const daily = computeDailyAttendanceSummary(
                        students,
                        selectedMonthAttendance,
                        d.day
                      );
                      return (
                        <td
                          key={d.day}
                          style={{
                            paddingTop: `${docConfig.rowPadY}px`,
                            paddingBottom: `${docConfig.rowPadY}px`,
                            fontSize: `${Math.min(11.5, Math.max(8.5, Number((tdFontPx - 0.4).toFixed(1))))}px`,
                          }}
                          className="border border-slate-700 px-0 text-center align-middle"
                        >
                          {daily.present}
                        </td>
                      );
                    })}
                    <td
                      style={{ fontSize: `${tdFontPx}px` }}
                      className="border border-slate-700 px-0.5 text-center align-middle"
                    >
                      {monthlyTotals.excused}
                    </td>
                    <td
                      style={{ fontSize: `${tdFontPx}px` }}
                      className="border border-slate-700 px-0.5 text-center align-middle"
                    >
                      {monthlyTotals.unexcused}
                    </td>
                    <td
                      style={{ fontSize: `${tdFontPx}px` }}
                      className="border border-slate-700 px-0.5 text-center align-middle"
                    >
                      {monthlyTotals.total}
                    </td>
                    {docConfig.showRemarksColumn && <td className="border border-slate-700" />}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div
            style={{ fontSize: `${Math.max(9.5, footerFontPx)}px` }}
            className="mt-1.5 px-2.5 leading-[1.7] italic"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <span>
                -ចំនួនសិស្សក្នុងបញ្ជី {pad2(totalStudents)} នាក់ &nbsp; ស្រី{' '}
                {pad2(femaleStudents)} នាក់
              </span>
              <span>
                -ចំនួនពេលសិស្សត្រូវមករៀន <strong>{monthlyStats.requiredSessions}</strong>
              </span>
              <span>
                -ចំនួនពេលអវត្តមាន <strong>{pad2(monthlyStats.totalAbsences)}</strong> ដង
              </span>
              <span>
                -ពេលសិស្សមករៀនពិតប្រាកដ <strong>{monthlyStats.actualSessions}</strong> ពេល
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                -ភាគរយអវត្តមាន
                <span className="inline-block text-center leading-[1.15]">
                  <span className="block border-b border-slate-900 px-1">
                    {pad2(monthlyStats.totalAbsences)} × 100
                  </span>
                  <span className="block px-1">{monthlyStats.requiredSessions}</span>
                </span>
                ={' '}
                <strong>
                  {monthlyStats.requiredSessions > 0
                    ? `${monthlyStats.absencePercent.toFixed(2)}%`
                    : '0.00%'}
                </strong>
              </span>
            </div>
            <div className="mt-0.5">
              -បញ្ឈប់បញ្ជីក្នុងខែនេះនូវចំនួន &nbsp;&nbsp;{' '}
              <strong>{pad2(monthlyStats.schoolDaysCount)}</strong> ពេល
            </div>
          </div>
        </>
      )}

      {reportType === 'monthly-extract' && (
        <>
          <div className="text-left font-['Moul','Hanuman',serif] font-normal text-[11px] leading-[1.85] mb-2">
            <div>{resolvedDistrictLine}</div>
            <div>{resolvedOfficeLine}</div>
            {docConfig.showClusterLine && resolvedClusterLine && (
              <div>{resolvedClusterLine}</div>
            )}
            <div>{resolvedSchoolLine}</div>
          </div>

          <div className="text-center mb-2.5">
            <div className="font-['Moul','Hanuman',serif] font-normal text-[14.5px] leading-[1.7]">
              {resolvedTitle}
            </div>
            <div className="font-['Moul','Hanuman',serif] font-normal text-[13.5px] leading-[1.7]">
              ឆ្នាំសិក្សា {resolvedAcademicYear}
            </div>
          </div>

          <table className="w-full table-fixed border-collapse border-[1.5px] border-slate-900 leading-[1.35]">
            <colgroup>
              <col style={{ width: '5.5%' }} />
              <col style={{ width: docConfig.showRemarksColumn ? '10%' : '10.5%' }} />
              <col style={{ width: docConfig.showRemarksColumn ? '23%' : '27%' }} />
              <col style={{ width: docConfig.showRemarksColumn ? '7.5%' : '8%' }} />
              <col style={{ width: docConfig.showRemarksColumn ? '18.5%' : '20%' }} />
              <col style={{ width: docConfig.showRemarksColumn ? '8%' : '9.5%' }} />
              <col style={{ width: docConfig.showRemarksColumn ? '8.5%' : '9.5%' }} />
              <col style={{ width: docConfig.showRemarksColumn ? '9%' : '10%' }} />
              {docConfig.showRemarksColumn && <col style={{ width: '10%' }} />}
            </colgroup>
            <thead>
              <tr className="bg-slate-50">
                <th
                  style={{ fontSize: `${thFontPx}px` }}
                  className="border border-slate-900 px-1 py-1.5 align-middle"
                >
                  ល.រ
                </th>
                <th
                  style={{ fontSize: `${thFontPx}px` }}
                  className="border border-slate-900 px-1 py-1.5 whitespace-nowrap align-middle"
                >
                  អត្តលេខ
                </th>
                <th
                  style={{ fontSize: `${thFontPx}px` }}
                  className="border border-slate-900 px-2 py-1.5 whitespace-nowrap align-middle"
                >
                  គោត្តនាម និងនាម
                </th>
                <th
                  style={{ fontSize: `${thFontPx}px` }}
                  className="border border-slate-900 px-1 py-1.5 align-middle"
                >
                  ភេទ
                </th>
                <th
                  style={{ fontSize: `${thFontPx}px` }}
                  className="border border-slate-900 px-1 py-1.5 whitespace-nowrap align-middle"
                >
                  ថ្ងៃខែឆ្នាំកំណើត
                </th>
                <th
                  style={{ fontSize: `${thFontPx}px` }}
                  className="border border-slate-900 px-1 py-1.5 align-middle"
                >
                  ច្ប
                </th>
                <th
                  style={{ fontSize: `${thFontPx}px` }}
                  className="border border-slate-900 px-1 py-1.5 align-middle"
                >
                  អច្ប
                </th>
                <th
                  style={{ fontSize: `${thFontPx}px` }}
                  className="border border-slate-900 px-1 py-1.5 align-middle"
                >
                  សរុប
                </th>
                {docConfig.showRemarksColumn && (
                  <th
                    style={{ fontSize: `${thFontPx}px` }}
                    className="border border-slate-900 px-1 py-1.5 whitespace-nowrap align-middle"
                  >
                    ផ្សេងៗ
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {monthlyStudentRows.map((r) => (
                <tr key={r.student.id}>
                  <td
                    style={{
                      paddingTop: `${docConfig.rowPadY}px`,
                      paddingBottom: `${docConfig.rowPadY}px`,
                      fontSize: `${tdFontPx}px`,
                    }}
                    className="border border-slate-900 px-1 text-center align-middle"
                  >
                    {r.index}
                  </td>
                  <td
                    style={{
                      paddingTop: `${docConfig.rowPadY}px`,
                      paddingBottom: `${docConfig.rowPadY}px`,
                      fontSize: `${tdFontPx}px`,
                    }}
                    className="border border-slate-900 px-1.5 text-center align-middle whitespace-nowrap"
                  >
                    {r.student.studentCode || ''}
                  </td>
                  <td
                    style={{
                      paddingTop: `${docConfig.rowPadY}px`,
                      paddingBottom: `${docConfig.rowPadY}px`,
                      fontSize: `${tdFontPx}px`,
                    }}
                    className="border border-slate-900 px-2 text-left align-middle whitespace-nowrap"
                  >
                    {r.student.name}
                  </td>
                  <td
                    style={{
                      paddingTop: `${docConfig.rowPadY}px`,
                      paddingBottom: `${docConfig.rowPadY}px`,
                      fontSize: `${tdFontPx}px`,
                    }}
                    className="border border-slate-900 px-1.5 text-center align-middle whitespace-nowrap"
                  >
                    {r.student.gender}
                  </td>
                  <td
                    style={{
                      paddingTop: `${docConfig.rowPadY}px`,
                      paddingBottom: `${docConfig.rowPadY}px`,
                      fontSize: `${tdFontPx}px`,
                    }}
                    className="border border-slate-900 px-1.5 text-center align-middle whitespace-nowrap"
                  >
                    {formatDobForReport(r.student.dob)}
                  </td>
                  <td
                    style={{
                      paddingTop: `${docConfig.rowPadY}px`,
                      paddingBottom: `${docConfig.rowPadY}px`,
                      fontSize: `${tdFontPx}px`,
                    }}
                    className={`border border-slate-900 px-1.5 text-center align-middle ${
                      r.excused > 0 ? 'font-bold text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {r.excused}
                  </td>
                  <td
                    style={{
                      paddingTop: `${docConfig.rowPadY}px`,
                      paddingBottom: `${docConfig.rowPadY}px`,
                      fontSize: `${tdFontPx}px`,
                    }}
                    className={`border border-slate-900 px-1.5 text-center align-middle ${
                      r.unexcused > 0 ? 'font-bold text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {r.unexcused}
                  </td>
                  <td
                    style={{
                      paddingTop: `${docConfig.rowPadY}px`,
                      paddingBottom: `${docConfig.rowPadY}px`,
                      fontSize: `${tdFontPx}px`,
                    }}
                    className={`border border-slate-900 px-1.5 text-center align-middle ${
                      r.totalAbsent > 0 ? 'font-bold text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {r.totalAbsent}
                  </td>
                  {docConfig.showRemarksColumn && (
                    <td
                      style={{
                        paddingTop: `${docConfig.rowPadY}px`,
                        paddingBottom: `${docConfig.rowPadY}px`,
                        fontSize: `${Math.max(9.5, tdFontPx - 1)}px`,
                      }}
                      className="border border-slate-900 px-1.5 text-left align-middle"
                    >
                      {r.remark}
                    </td>
                  )}
                </tr>
              ))}
              <tr className="bg-slate-50 font-bold">
                <td
                  colSpan={5}
                  style={{
                    paddingTop: `${docConfig.rowPadY}px`,
                    paddingBottom: `${docConfig.rowPadY}px`,
                    fontSize: `${tdFontPx}px`,
                  }}
                  className="border border-slate-900 px-2.5 text-right align-middle"
                >
                  សរុបវត្តមាន
                </td>
                <td
                  style={{ fontSize: `${tdFontPx}px` }}
                  className="border border-slate-900 px-1.5 text-center align-middle"
                >
                  {monthlyTotals.excused}
                </td>
                <td
                  style={{ fontSize: `${tdFontPx}px` }}
                  className="border border-slate-900 px-1.5 text-center align-middle"
                >
                  {monthlyTotals.unexcused}
                </td>
                <td
                  style={{ fontSize: `${tdFontPx}px` }}
                  className="border border-slate-900 px-1.5 text-center align-middle"
                >
                  {monthlyTotals.total}
                </td>
                {docConfig.showRemarksColumn && <td className="border border-slate-900" />}
              </tr>
            </tbody>
          </table>
        </>
      )}

      {reportType === 'annual' && (
        <>
          <div className="grid grid-cols-[270px_minmax(0,1fr)_270px] items-end gap-2.5 mb-2">
            <div className="text-left font-['Moul','Hanuman',serif] font-normal text-[10px] leading-[1.8]">
              <div>{resolvedDistrictLine}</div>
              <div>{resolvedOfficeLine}</div>
              <div>{resolvedSchoolLine}</div>
              <div>{resolvedClassLine}</div>
            </div>
            <div className="text-center pb-0.5">
              <div className="font-['Moul','Hanuman',serif] font-normal text-[16.5px] leading-relaxed">
                {resolvedTitle}
              </div>
            </div>
            <div />
          </div>

          <div className="border-2 border-slate-900 p-0.5 bg-white">
            <div className="border border-slate-900">
              <table className="w-full border-collapse leading-[1.35]">
                <thead>
                  <tr className="bg-slate-50">
                    <th
                      rowSpan={3}
                      style={{ fontSize: `${thFontPx}px` }}
                      className="border border-slate-700 px-0.5 py-1 w-7 align-middle"
                    >
                      ល.រ
                    </th>
                    <th
                      rowSpan={3}
                      style={{ fontSize: `${thFontPx}px` }}
                      className="border border-slate-700 px-1.5 py-1 min-w-[118px] whitespace-nowrap align-middle"
                    >
                      គោត្តនាម នាម
                    </th>
                    <th
                      rowSpan={3}
                      style={{ fontSize: `${thFontPx}px` }}
                      className="border border-slate-700 px-1 py-1 w-9 align-middle"
                    >
                      ភេទ
                    </th>
                    <th
                      colSpan={20}
                      style={{ fontSize: `${thFontPx}px` }}
                      className="border border-slate-700 px-1 py-1 align-middle"
                    >
                      ចំនួនអវត្តមានតាមខែនីមួយៗ
                    </th>
                    <th
                      colSpan={3}
                      rowSpan={2}
                      style={{ fontSize: `${Math.max(8, thFontPx - 0.5)}px` }}
                      className="border border-slate-700 px-1 py-1 whitespace-nowrap align-middle"
                    >
                      អវត្តមានប្រចាំឆ្នាំ
                    </th>
                    {docConfig.showRemarksColumn && (
                      <th
                        rowSpan={3}
                        className="border border-slate-700 px-0 py-1 w-[30px] align-middle"
                      >
                        <span
                          style={{ fontSize: `${Math.max(8.5, thFontPx - 0.5)}px` }}
                          className="font-bold [writing-mode:vertical-rl] rotate-180 inline-block"
                        >
                          ផ្សេងៗ
                        </span>
                      </th>
                    )}
                  </tr>
                  <tr className="bg-slate-50">
                    {annualData.months.map((m) => (
                      <th
                        key={m.month}
                        colSpan={2}
                        style={{ fontSize: `${Math.max(8, thFontPx - 0.5)}px` }}
                        className="border border-slate-700 px-0.5 py-0.5 whitespace-nowrap align-middle"
                      >
                        {m.label}
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-slate-50">
                    {annualData.months.map((m) => (
                      <React.Fragment key={m.month}>
                        <th
                          style={{ fontSize: `${Math.max(7.5, thFontPx - 1)}px` }}
                          className="border border-slate-700 px-0 py-0.5 w-[28px] align-middle"
                        >
                          ច្ប
                        </th>
                        <th
                          style={{ fontSize: `${Math.max(7.5, thFontPx - 1)}px` }}
                          className="border border-slate-700 px-0 py-0.5 w-[30px] align-middle"
                        >
                          អច្ប
                        </th>
                      </React.Fragment>
                    ))}
                    <th
                      style={{ fontSize: `${Math.max(7.5, thFontPx - 1)}px` }}
                      className="border border-slate-700 px-0 py-0.5 w-[28px] align-middle"
                    >
                      ច្ប
                    </th>
                    <th
                      style={{ fontSize: `${Math.max(7.5, thFontPx - 1)}px` }}
                      className="border border-slate-700 px-0 py-0.5 w-[30px] align-middle"
                    >
                      អច្ប
                    </th>
                    <th
                      style={{ fontSize: `${Math.max(7.5, thFontPx - 1)}px` }}
                      className="border border-slate-700 px-0 py-0.5 w-[32px] align-middle"
                    >
                      សរុប
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {annualData.rows.map((r) => (
                    <tr key={r.student.id}>
                      <td
                        style={{
                          paddingTop: `${docConfig.rowPadY}px`,
                          paddingBottom: `${docConfig.rowPadY}px`,
                          fontSize: `${tdFontPx}px`,
                        }}
                        className="border border-slate-700 px-1 text-center align-middle"
                      >
                        {r.index}
                      </td>
                      <td
                        style={{
                          paddingTop: `${docConfig.rowPadY}px`,
                          paddingBottom: `${docConfig.rowPadY}px`,
                          fontSize: `${tdFontPx}px`,
                        }}
                        className="border border-slate-700 px-1.5 text-left align-middle whitespace-nowrap"
                      >
                        {r.student.name}
                      </td>
                      <td
                        style={{
                          paddingTop: `${docConfig.rowPadY}px`,
                          paddingBottom: `${docConfig.rowPadY}px`,
                          fontSize: `${tdFontPx}px`,
                        }}
                        className="border border-slate-700 px-1 text-center align-middle whitespace-nowrap"
                      >
                        {r.student.gender}
                      </td>
                      {r.byMonth.map((m, mIdx) => (
                        <React.Fragment key={annualData.months[mIdx].month}>
                          <td
                            style={{
                              paddingTop: `${docConfig.rowPadY}px`,
                              paddingBottom: `${docConfig.rowPadY}px`,
                              fontSize: `${tdFontPx}px`,
                            }}
                            className={`border border-slate-700 px-0.5 text-center align-middle ${
                              m.excused > 0 ? 'font-bold text-slate-900' : 'text-slate-400'
                            }`}
                          >
                            {m.excused}
                          </td>
                          <td
                            style={{
                              paddingTop: `${docConfig.rowPadY}px`,
                              paddingBottom: `${docConfig.rowPadY}px`,
                              fontSize: `${tdFontPx}px`,
                            }}
                            className={`border border-slate-700 px-0.5 text-center align-middle ${
                              m.unexcused > 0 ? 'font-bold text-slate-900' : 'text-slate-400'
                            }`}
                          >
                            {m.unexcused}
                          </td>
                        </React.Fragment>
                      ))}
                      <td
                        style={{
                          paddingTop: `${docConfig.rowPadY}px`,
                          paddingBottom: `${docConfig.rowPadY}px`,
                          fontSize: `${tdFontPx}px`,
                        }}
                        className="border border-slate-700 px-0.5 text-center align-middle font-bold"
                      >
                        {r.annualExcused}
                      </td>
                      <td
                        style={{
                          paddingTop: `${docConfig.rowPadY}px`,
                          paddingBottom: `${docConfig.rowPadY}px`,
                          fontSize: `${tdFontPx}px`,
                        }}
                        className="border border-slate-700 px-0.5 text-center align-middle font-bold"
                      >
                        {r.annualUnexcused}
                      </td>
                      <td
                        style={{
                          paddingTop: `${docConfig.rowPadY}px`,
                          paddingBottom: `${docConfig.rowPadY}px`,
                          fontSize: `${tdFontPx}px`,
                        }}
                        className="border border-slate-700 px-0.5 text-center align-middle font-bold"
                      >
                        {r.annualTotal}
                      </td>
                      {docConfig.showRemarksColumn && (
                        <td
                          style={{
                            paddingTop: `${docConfig.rowPadY}px`,
                            paddingBottom: `${docConfig.rowPadY}px`,
                            fontSize: `${Math.max(8, tdFontPx - 1)}px`,
                          }}
                          className="border border-slate-700 px-1 text-left align-middle"
                        >
                          {r.remark}
                        </td>
                      )}
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-bold italic">
                    <td
                      colSpan={3}
                      style={{
                        paddingTop: `${docConfig.rowPadY}px`,
                        paddingBottom: `${docConfig.rowPadY}px`,
                        fontSize: `${tdFontPx}px`,
                      }}
                      className="border border-slate-700 px-1.5 text-center align-middle"
                    >
                      សរុបអវត្តមាន
                    </td>
                    {annualData.monthTotals.map((m, mIdx) => (
                      <React.Fragment key={annualData.months[mIdx].month}>
                        <td
                          style={{ fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 px-0.5 text-center align-middle"
                        >
                          {m.excused}
                        </td>
                        <td
                          style={{ fontSize: `${tdFontPx}px` }}
                          className="border border-slate-700 px-0.5 text-center align-middle"
                        >
                          {m.unexcused}
                        </td>
                      </React.Fragment>
                    ))}
                    <td
                      style={{ fontSize: `${tdFontPx}px` }}
                      className="border border-slate-700 px-0.5 text-center align-middle"
                    >
                      {annualData.totalExcused}
                    </td>
                    <td
                      style={{ fontSize: `${tdFontPx}px` }}
                      className="border border-slate-700 px-0.5 text-center align-middle"
                    >
                      {annualData.totalUnexcused}
                    </td>
                    <td
                      style={{ fontSize: `${tdFontPx}px` }}
                      className="border border-slate-700 px-0.5 text-center align-middle"
                    >
                      {annualData.totalAbs}
                    </td>
                    {docConfig.showRemarksColumn && <td className="border border-slate-700" />}
                  </tr>
                  <tr className="bg-slate-50 italic">
                    <td
                      colSpan={3}
                      style={{
                        paddingTop: `${docConfig.rowPadY}px`,
                        paddingBottom: `${docConfig.rowPadY}px`,
                        fontSize: `${tdFontPx}px`,
                      }}
                      className="border border-slate-700 px-1.5 text-center align-middle font-bold"
                    >
                      ភាគរយអវត្តមាន
                    </td>
                    {annualData.monthTotals.map((m, mIdx) => (
                      <React.Fragment key={annualData.months[mIdx].month}>
                        <td
                          style={{ fontSize: `${Math.max(7.2, tdFontPx - 1.8)}px` }}
                          className="border border-slate-700 px-0 text-center align-middle"
                        >
                          {m.excusedPct.toFixed(2)}%
                        </td>
                        <td
                          style={{ fontSize: `${Math.max(7.2, tdFontPx - 1.8)}px` }}
                          className="border border-slate-700 px-0 text-center align-middle"
                        >
                          {m.unexcusedPct.toFixed(2)}%
                        </td>
                      </React.Fragment>
                    ))}
                    <td
                      style={{ fontSize: `${Math.max(7.2, tdFontPx - 1.8)}px` }}
                      className="border border-slate-700 px-0 text-center align-middle"
                    >
                      {annualData.annualExcusedPct.toFixed(2)}%
                    </td>
                    <td
                      style={{ fontSize: `${Math.max(7.2, tdFontPx - 1.8)}px` }}
                      className="border border-slate-700 px-0 text-center align-middle"
                    >
                      {annualData.annualUnexcusedPct.toFixed(2)}%
                    </td>
                    <td
                      style={{ fontSize: `${Math.max(7.2, tdFontPx - 1.8)}px` }}
                      className="border border-slate-700 px-0 text-center align-middle font-bold"
                    >
                      {annualData.annualTotalPct.toFixed(2)}%
                    </td>
                    {docConfig.showRemarksColumn && <td className="border border-slate-700" />}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {liveSignatureFooter}
    </div>
  );

  // ==================== EDITOR PANEL ====================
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
        {opts.leftSymbol && (
          <span className="text-[11px] text-slate-400 shrink-0">{opts.leftSymbol}</span>
        )}
        <input
          type="range"
          min={opts.min}
          max={opts.max}
          step={opts.step}
          value={opts.value}
          onChange={(e) => opts.onChange(Number(e.target.value))}
          className="w-full accent-blue-600 cursor-pointer"
        />
        {opts.rightSymbol && (
          <span className="text-[11px] text-slate-400 shrink-0">{opts.rightSymbol}</span>
        )}
      </div>
    </div>
  );

  const editorContent = (
    <div className="space-y-3">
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

      {docEditorTab === 'table' && (
        <div className="space-y-2.5">
          {renderSliderControl({
            label: 'កម្ពស់ជួរតារាង (Row)',
            valueLabel: `${docConfig.rowPadY} px`,
            value: docConfig.rowPadY,
            min: 2,
            max: 16,
            step: 1,
            onChange: (v) => updateDocConfig('rowPadY', v),
          })}
          {renderSliderControl({
            label: 'ទំហំអក្សរក្នុងតារាង',
            valueLabel: `${docConfig.tableFontSize} px`,
            value: docConfig.tableFontSize,
            min: 8,
            max: 15,
            step: 0.5,
            onChange: (v) => updateDocConfig('tableFontSize', v),
          })}
          {renderSliderControl({
            label: 'ទំហំអក្សរផ្នែកខាងក្រោម',
            valueLabel: `${docConfig.footerFontSize} px`,
            value: docConfig.footerFontSize,
            min: 8.5,
            max: 14.5,
            step: 0.5,
            onChange: (v) => updateDocConfig('footerFontSize', v),
          })}
          <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
            <span>បង្ហាញជួរឈរ «ផ្សេងៗ»</span>
            <input
              type="checkbox"
              checked={docConfig.showRemarksColumn}
              onChange={(e) => updateDocConfig('showRemarksColumn', e.target.checked)}
              className="w-4 h-4 accent-blue-600 rounded"
            />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
            <span>បង្ហាញហត្ថលេខានាយកសាលា</span>
            <input
              type="checkbox"
              checked={docConfig.showDirectorBlock}
              onChange={(e) => updateDocConfig('showDirectorBlock', e.target.checked)}
              className="w-4 h-4 accent-blue-600 rounded"
            />
          </label>
          {isPortrait && (
            <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
              <span>បង្ហាញបន្ទាត់ «កម្រងសាលា»</span>
              <input
                type="checkbox"
                checked={docConfig.showClusterLine}
                onChange={(e) => updateDocConfig('showClusterLine', e.target.checked)}
                className="w-4 h-4 accent-blue-600 rounded"
              />
            </label>
          )}
        </div>
      )}

      {docEditorTab === 'margins' && (
        <div className="space-y-2.5">
          {renderSliderControl({
            label: 'គែមលើ (Top)',
            valueLabel: `${docConfig.marginTopMm} mm`,
            value: docConfig.marginTopMm,
            min: 3,
            max: 25,
            step: 1,
            onChange: (v) => updateDocConfig('marginTopMm', v),
          })}
          {renderSliderControl({
            label: 'គែមក្រោម (Bottom)',
            valueLabel: `${docConfig.marginBottomMm} mm`,
            value: docConfig.marginBottomMm,
            min: 3,
            max: 25,
            step: 1,
            onChange: (v) => updateDocConfig('marginBottomMm', v),
          })}
          {renderSliderControl({
            label: 'គែមឆ្វេង (Left)',
            valueLabel: `${docConfig.marginLeftMm} mm`,
            value: docConfig.marginLeftMm,
            min: 3,
            max: 25,
            step: 1,
            onChange: (v) => updateDocConfig('marginLeftMm', v),
          })}
          {renderSliderControl({
            label: 'គែមស្តាំ (Right)',
            valueLabel: `${docConfig.marginRightMm} mm`,
            value: docConfig.marginRightMm,
            min: 3,
            max: 25,
            step: 1,
            onChange: (v) => updateDocConfig('marginRightMm', v),
          })}
        </div>
      )}

      {docEditorTab === 'header-sign' && (
        <div className="space-y-2.5">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
              ចំណងជើងតារាង
            </label>
            <input
              type="text"
              value={docConfig.customTitle}
              onChange={(e) => updateDocConfig('customTitle', e.target.value)}
              placeholder={defaultTitle}
              className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="border-t border-slate-200/80 dark:border-slate-700/80 pt-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 pb-1">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                ថ្ងៃខែចុះហត្ថលេខា
              </span>
              <SignatureDatePickerButton
                currentSolarDate={docConfig.customSolarDate}
                locationName={shortSchoolName}
                onPickDate={({ lunarLine, solarLine }) => {
                  setDocConfig((prev) => ({
                    ...prev,
                    customLunarDate: lunarLine,
                    customSolarDate: solarLine,
                  }));
                }}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                កាលបរិច្ឆេទចន្ទគតិ
              </label>
              <button
                type="button"
                onClick={() => updateDocConfig('customLunarDate', khmerOfficialDate.lunarLine)}
                className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
              >
                ថ្ងៃនេះ
              </button>
            </div>
            <input
              type="text"
              value={docConfig.customLunarDate}
              onChange={(e) => updateDocConfig('customLunarDate', e.target.value)}
              placeholder={khmerOfficialDate.lunarLine}
              className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
            />

            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                ទីកន្លែង & កាលបរិច្ឆេទសុរិយគតិ
              </label>
              <button
                type="button"
                onClick={() => updateDocConfig('customSolarDate', defaultSolarLine)}
                className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
              >
                ថ្ងៃនេះ
              </button>
            </div>
            <input
              type="text"
              value={docConfig.customSolarDate}
              onChange={(e) => updateDocConfig('customSolarDate', e.target.value)}
              placeholder={defaultSolarLine}
              className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
            />
          </div>

          <SignatureStampPositionControls
            values={docConfig}
            onChange={(key, value) => updateDocConfig(key, value)}
            onReset={() =>
              setDocConfig((prev) => ({
                ...prev,
                ...DEFAULT_SIGNATURE_STAMP_ADJUST,
                directorNameGapPx: 44,
                directorNameOffsetX: 0,
                teacherNameGapPx: 44,
                teacherNameOffsetX: 0,
              }))
            }
            showDirectorControls={docConfig.showDirectorBlock}
            nameControls={{
              directorNameGapPx: docConfig.directorNameGapPx,
              directorNameOffsetX: docConfig.directorNameOffsetX,
              teacherNameGapPx: docConfig.teacherNameGapPx,
              teacherNameOffsetX: docConfig.teacherNameOffsetX,
              gapMin: 10,
              gapMax: 110,
              offsetMin: -120,
              offsetMax: 120,
              defaultDirectorGapPx: 44,
              defaultTeacherGapPx: 44,
              onChangeDirectorGap: (v) => updateDocConfig('directorNameGapPx', v),
              onChangeDirectorOffsetX: (v) => updateDocConfig('directorNameOffsetX', v),
              onChangeTeacherGap: (v) => updateDocConfig('teacherNameGapPx', v),
              onChangeTeacherOffsetX: (v) => updateDocConfig('teacherNameOffsetX', v),
            }}
          />
        </div>
      )}

      <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={resetDocConfig}
          className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>កំណត់ឡើងវិញ</span>
        </button>
        <button
          type="button"
          onClick={() => setDocEditorOpen(false)}
          className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
        >
          រួចរាល់
        </button>
      </div>
    </div>
  );

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="ត្រឡប់ក្រោយ"
            className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-xs flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 hidden sm:flex ${viewMeta.iconBg}`}
          >
            {viewMeta.icon}
          </div>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
              {viewMeta.pageTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {classDisplayRaw} · {settings.academicYear} · {viewMeta.subtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {reportType !== 'annual' && (
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                aria-label="ជ្រើសរើសខែ"
                className="h-10 pl-9 pr-8 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 shadow-xs appearance-none cursor-pointer"
              >
                {KHMER_MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    ខែ{m.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          )}

          {isPrincipalReviewMode && onTogglePrincipalStampEditor ? (
            <button
              type="button"
              onClick={onTogglePrincipalStampEditor}
              aria-expanded={Boolean(isPrincipalStampEditorOpen)}
              className={`h-10 px-3.5 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer ${
                isPrincipalStampEditorOpen
                  ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-400 dark:border-blue-600 text-blue-700 dark:text-blue-300'
                  : 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>កែប្រែ</span>
            </button>
          ) : (
            !isPrincipalReviewMode && (
              <button
                type="button"
                onClick={() => setDocEditorOpen((v) => !v)}
                className={`h-10 px-3.5 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer ${
                  docEditorOpen
                    ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-400 dark:border-blue-600 text-blue-700 dark:text-blue-300'
                    : 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>កែប្រែឯកសារ</span>
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => void handleOpenPdfPreview()}
            disabled={pdfPreviewModal.loading}
            className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
          >
            {pdfPreviewModal.loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>មើល និងទាញយក PDF</span>
          </button>
        </div>
      </div>

      {/* Main Content + Desktop Side Editor */}
      <div className="flex flex-col lg:flex-row items-start gap-4 min-w-0">
        <div
          ref={paperWrapRef}
          className={`w-full min-w-0 flex-1 pb-2 ${
            isPortrait ? 'overflow-hidden' : 'overflow-x-auto'
          } ${
            (isPrincipalReviewMode ? showPrincipalStampEditor : docEditorOpen)
              ? 'max-h-[42vh] overflow-y-auto lg:max-h-none lg:overflow-y-visible'
              : ''
          }`}
        >
          {isPortrait ? (
            <ScaledPortraitSheet sheetWidth={794}>{liveSheetPaper}</ScaledPortraitSheet>
          ) : (
            <div className="w-full">{liveSheetPaper}</div>
          )}
        </div>

        {/* Desktop Right Side Editor (Principal Stamp/Signature) */}
        {showPrincipalStampEditor &&
          activePrincipalCfg &&
          onUpdatePrincipalStampConfig &&
          onResetPrincipalStampConfig && (
            <aside className="hidden lg:block w-[340px] shrink-0 sticky top-4 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-lg p-4 max-h-[calc(100vh-110px)] overflow-y-auto">
              <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200/80 dark:border-slate-700/80">
                <div className="flex items-center gap-2 min-w-0">
                  <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                    កែប្រែត្រា និងហត្ថលេខា
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onClosePrincipalStampEditor}
                  aria-label="បិទផ្ទាំងកែប្រែ"
                  className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <PrincipalSignatureStampFields
                config={activePrincipalCfg}
                onChange={onUpdatePrincipalStampConfig}
                onReset={onResetPrincipalStampConfig}
              />
            </aside>
          )}

        {/* Desktop Right Side Editor */}
        {!isPrincipalReviewMode && docEditorOpen && (
          <aside className="hidden lg:block w-[340px] shrink-0 sticky top-4 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-lg p-4 max-h-[calc(100vh-110px)] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200/80 dark:border-slate-700/80">
              <div className="flex items-center gap-2 min-w-0">
                <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                  កែប្រែឯកសារ
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDocEditorOpen(false)}
                aria-label="បិទផ្ទាំងកែប្រែ"
                className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {editorContent}
          </aside>
        )}
      </div>

      {/* Mobile Bottom-Half Editor Sheet (Principal Stamp/Signature) */}
      {showPrincipalStampEditor &&
        activePrincipalCfg &&
        onUpdatePrincipalStampConfig &&
        onResetPrincipalStampConfig &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="lg:hidden fixed inset-x-0 bottom-0 z-[100] h-[52vh] bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col">
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                  កែប្រែត្រា និងហត្ថលេខា
                </h3>
              </div>
              <button
                type="button"
                onClick={onClosePrincipalStampEditor}
                aria-label="បិទ"
                className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <PrincipalSignatureStampFields
                config={activePrincipalCfg}
                onChange={onUpdatePrincipalStampConfig}
                onReset={onResetPrincipalStampConfig}
              />
            </div>
          </div>,
          document.body
        )}

      {/* Mobile Bottom-Half Editor Sheet */}
      {!isPrincipalReviewMode &&
        docEditorOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="lg:hidden fixed inset-x-0 bottom-0 z-[100] h-[52vh] bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col">
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                  កែប្រែឯកសារ
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDocEditorOpen(false)}
                aria-label="បិទ"
                className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">{editorContent}</div>
          </div>,
          document.body
        )}

      {/* Full-Screen PDF Preview Modal */}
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
                  {viewMeta.orientationLabel}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  disabled={pdfPreviewModal.loading || pdfPreviewModal.pageDataUrls.length === 0}
                  onClick={handlePrintPdf}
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

            <div className="flex-1 overflow-auto p-3 sm:p-6 flex flex-col items-center gap-4">
              {pdfPreviewModal.loading ? (
                <div className="my-auto flex flex-col items-center gap-3 text-slate-200">
                  <Loader2 className="w-8 h-8 animate-spin text-blue-400" />
                  <p className="text-sm font-medium">កំពុងបង្កើតឯកសារ PDF...</p>
                </div>
              ) : pdfPreviewModal.error ? (
                <div className="my-auto max-w-md rounded-2xl bg-red-950/80 border border-red-700/70 p-5 text-center text-red-100 space-y-2">
                  <p className="text-sm font-bold">{pdfPreviewModal.error}</p>
                  <button
                    type="button"
                    onClick={() => void handleOpenPdfPreview()}
                    className="h-9 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                  >
                    ព្យាយាមម្តងទៀត
                  </button>
                </div>
              ) : (
                pdfPreviewModal.pageDataUrls.map((src, idx) => {
                  const orient = pdfPreviewModal.orientation;
                  const pageW = orient === 'portrait' ? 210 : 297;
                  const pageH = orient === 'portrait' ? 297 : 210;
                  const topMm = pdfPreviewModal.marginsMm?.top ?? (orient === 'portrait' ? 10 : 8);
                  const rightMm =
                    pdfPreviewModal.marginsMm?.right ?? (orient === 'portrait' ? 15 : 7);
                  const bottomMm =
                    pdfPreviewModal.marginsMm?.bottom ?? (orient === 'portrait' ? 10 : 8);
                  const leftMm =
                    pdfPreviewModal.marginsMm?.left ?? (orient === 'portrait' ? 15 : 7);
                  return (
                    <div key={idx} className="w-full space-y-2.5">
                      <div
                        className={`mx-auto w-full ${
                          orient === 'portrait' ? 'max-w-[794px]' : 'max-w-[1122px]'
                        }`}
                      >
                        <div
                          style={{
                            aspectRatio: `${pageW} / ${pageH}`,
                            paddingTop: `${(topMm / pageW) * 100}%`,
                            paddingRight: `${(rightMm / pageW) * 100}%`,
                            paddingBottom: `${(bottomMm / pageW) * 100}%`,
                            paddingLeft: `${(leftMm / pageW) * 100}%`,
                          }}
                          className="w-full bg-white rounded-lg shadow-2xl overflow-hidden"
                        >
                          <img
                            src={src}
                            alt={`ទំព័រទី ${idx + 1}`}
                            className="w-full h-auto max-h-full object-contain object-top mx-auto block"
                          />
                        </div>
                      </div>
                      <div className="text-center text-xs font-semibold text-slate-300">
                        {toKhmerDigits(idx + 1)} /{' '}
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
