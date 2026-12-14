import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileImage,
  FileText,
  LayoutGrid,
  ListOrdered,
  Loader2,
  MoreHorizontal,
  Printer,
  Trophy,
  X,
} from 'lucide-react';
import {
  ClassSettings,
  KHMER_MONTHS,
  MonthlyScoresByMonth,
  RemarksMap,
  ScoreMap,
  Student,
  getMonthlyScoresMonthYear,
} from '../types/gradebook';
import { StudentPhotosMap } from '../services/studentPhotos';
import {
  computeAnnualResults,
  computeCombinedMonthlyResults,
  computeMonthlyResults,
  computeSemesterResults,
  getCalendarYearForAcademicMonth,
} from '../utils/calculations';
import { formatKhmerOfficialDate, toKhmerDigits } from '../utils/khmerCalendar';
import {
  exportCustomHtmlPdf,
  exportCustomHtmlPng,
  renderCustomHtmlPdfPreview,
  renderCustomHtmlPngBlob,
} from '../services/pdfExport';
import {
  isIosDevice,
  isIosThirdPartyBrowser,
  shareFileViaNativeSheet,
  triggerExcelDownload,
} from '../services/excelExport';

export type MoreViewMode = 'overview' | 'reports-menu' | 'ranking' | 'honor';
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
  remarks: RemarksMap;
  teacherDisplayName?: string;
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

const GOLD_SEAL_PATH = buildGoldSealPath(28, 26, 23, 19.8, 22);

const HonorRosetteSvg: React.FC<{ rankText: string; className?: string }> = ({
  rankText,
  className = 'w-12 h-14',
}) => (
  <svg viewBox="0 0 56 66" className={className} aria-hidden="true">
    {/* Red ribbon tails */}
    <path d="M19 37 L13 62 L21 56 L26 62 L28 40 Z" fill="#dc2626" />
    <path d="M37 37 L43 62 L35 56 L30 62 L28 40 Z" fill="#b91c1c" />
    {/* Serrated gold rosette */}
    <path d={GOLD_SEAL_PATH} fill="#facc15" stroke="#ca8a04" strokeWidth="1.2" />
    <circle cx="28" cy="26" r="16.5" fill="#fde047" stroke="#eab308" strokeWidth="1.2" />
    <circle cx="28" cy="26" r="13.5" fill="none" stroke="#ca8a04" strokeWidth="0.9" opacity="0.7" />
    <text
      x="28"
      y="32"
      textAnchor="middle"
      fill="#1e3a8a"
      fontSize="16"
      fontWeight="800"
      fontFamily="'Hanuman', 'Teachers', serif"
    >
      {rankText}
    </text>
  </svg>
);

function buildHonorRosetteSvgString(rankText: string): string {
  return `<svg viewBox="0 0 56 66" width="46" height="54" style="display:block;flex-shrink:0;">
    <path d="M19 37 L13 62 L21 56 L26 62 L28 40 Z" fill="#dc2626" />
    <path d="M37 37 L43 62 L35 56 L30 62 L28 40 Z" fill="#b91c1c" />
    <path d="${GOLD_SEAL_PATH}" fill="#facc15" stroke="#ca8a04" stroke-width="1.2" />
    <circle cx="28" cy="26" r="16.5" fill="#fde047" stroke="#eab308" stroke-width="1.2" />
    <circle cx="28" cy="26" r="13.5" fill="none" stroke="#ca8a04" stroke-width="0.9" opacity="0.7" />
    <text x="28" y="32" text-anchor="middle" fill="#1e3a8a" font-size="16" font-weight="800" font-family="'Hanuman','Teachers',serif">${escapeHtml(
      rankText
    )}</text>
  </svg>`;
}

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
  remarks,
  teacherDisplayName,
}) => {
  const defaultMonthlyPeriod = getMonthlyScoresMonthYear(settings);
  const [periodType, setPeriodType] = useState<ReportPeriodType>('monthly');
  const [selectedMonth, setSelectedMonth] = useState<number>(defaultMonthlyPeriod.month);
  const [exportingType, setExportingType] = useState<'pdf' | 'png' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [pdfPreviewModal, setPdfPreviewModal] = useState<{
    open: boolean;
    loading: boolean;
    title: string;
    filename: string;
    blob: Blob | null;
    blobUrl: string | null;
    pageDataUrls: string[];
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
    downloaded: false,
    showDirectLinkNotice: false,
    error: null,
  });
  const [readyPng, setReadyPng] = useState<{
    file: File;
    url: string;
    filename: string;
  } | null>(null);

  useEffect(() => {
    setSelectedMonth(defaultMonthlyPeriod.month);
  }, [defaultMonthlyPeriod.month]);

  useEffect(() => {
    setExportError(null);
    setReadyPng((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    setPdfPreviewModal((prev) => {
      if (!prev.open) return prev;
      if (prev.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return { ...prev, open: false, blobUrl: null };
    });
  }, [viewMode, periodType, selectedMonth]);

  useEffect(() => {
    return () => {
      if (pdfPreviewModal.blobUrl) {
        URL.revokeObjectURL(pdfPreviewModal.blobUrl);
      }
    };
  }, [pdfPreviewModal.blobUrl]);

  useEffect(() => {
    return () => {
      if (readyPng) {
        URL.revokeObjectURL(readyPng.url);
      }
    };
  }, [readyPng]);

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
  const locationSolarLine = settings.schoolName?.trim()
    ? `${settings.schoolName.trim()} ,${khmerOfficialDate.solarLine}`
    : khmerOfficialDate.solarLine;

  const selectedMonthLabel =
    KHMER_MONTHS.find((m) => m.value === selectedMonth)?.label || `${selectedMonth}`;

  const periodSubtitleLabel = useMemo(() => {
    if (periodType === 'monthly') return `ប្រចាំខែ ${selectedMonthLabel}`;
    if (periodType === 'semester1') return 'ប្រចាំឆមាសទី ១';
    if (periodType === 'semester2') return 'ប្រចាំឆមាសទី ២';
    return 'ប្រចាំឆ្នាំ';
  }, [periodType, selectedMonthLabel]);

  const academicYearKhmer = toKhmerDigits(settings.academicYear);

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
    const titleText = `ចំណាត់ថ្នាក់${periodSubtitleLabel}`;

    const wrapTh = (label: string) =>
      `<div style="position:relative;top:-4.5px;line-height:1.35;">${label}</div>`;
    const wrapTd = (content: string) =>
      `<div style="position:relative;top:-5px;line-height:1.35;">${content}</div>`;

    const headerCols = `
      <th style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;text-align:center;font-size:10px;font-weight:700;width:25px;white-space:nowrap;">${wrapTh('ល.រ')}</th>
      <th style="border:1px solid #334155;padding:5px 4px;vertical-align:middle;text-align:center;font-size:10px;font-weight:700;min-width:102px;white-space:nowrap;">${wrapTh('គោត្តនាម និងនាម')}</th>
      <th style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;text-align:center;font-size:10px;font-weight:700;width:33px;white-space:nowrap;">${wrapTh('ភេទ')}</th>
      <th style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;text-align:center;font-size:10px;font-weight:700;width:44px;white-space:nowrap;">${wrapTh('ម.ភាគ')}</th>
      <th style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;text-align:center;font-size:10px;font-weight:700;width:46px;white-space:nowrap;">${wrapTh('ចំ.ថ្នាក់')}</th>
      <th style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;text-align:center;font-size:10px;font-weight:700;width:42px;white-space:nowrap;">${wrapTh('និទ្ទេស')}</th>
      <th style="border:1px solid #334155;padding:5px 3px;vertical-align:middle;text-align:center;font-size:10px;font-weight:700;width:44px;white-space:nowrap;">${wrapTh('ផ្សេងៗ')}</th>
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
            <td style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;text-align:center;font-size:11px;">${wrapTd('&nbsp;')}</td>
            <td style="border:1px solid #334155;padding:5px 4px;vertical-align:middle;font-size:11px;"></td>
            <td style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;font-size:11px;"></td>
            <td style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;font-size:11px;"></td>
            <td style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;font-size:11px;"></td>
            <td style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;font-size:11px;"></td>
            <td style="border:1px solid #334155;padding:5px 3px;vertical-align:middle;font-size:10px;"></td>
          </tr>`;
        }
        const avgColor = row.passed ? '#0f172a' : '#dc2626';
        const gradeColor = row.grade === 'F' ? '#dc2626' : '#0f172a';
        return `<tr>
          <td style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;text-align:center;font-size:11px;">${wrapTd(
            String(orderNum)
          )}</td>
          <td style="border:1px solid #334155;padding:5px 4px;vertical-align:middle;text-align:left;font-size:11px;white-space:nowrap;">${wrapTd(
            escapeHtml(row.student.name)
          )}</td>
          <td style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;text-align:center;font-size:11px;white-space:nowrap;">${wrapTd(
            escapeHtml(row.student.gender)
          )}</td>
          <td style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;text-align:center;font-size:11px;color:${avgColor};">${wrapTd(
            row.average.toFixed(2)
          )}</td>
          <td style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;text-align:center;font-size:11px;font-weight:700;color:#dc2626;">${wrapTd(
            String(row.rank)
          )}</td>
          <td style="border:1px solid #334155;padding:5px 2px;vertical-align:middle;text-align:center;font-size:11px;font-weight:700;color:${gradeColor};">${wrapTd(
            escapeHtml(row.grade)
          )}</td>
          <td style="border:1px solid #334155;padding:5px 3px;vertical-align:middle;text-align:left;font-size:10px;">${wrapTd(
            escapeHtml(row.remark)
          )}</td>
        </tr>`;
      }).join('');

      return `
        <table style="width:100%;border-collapse:collapse;">
          <thead>
            <tr style="background:#f8fafc;">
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
        ? `<div style="border:1px solid #334155;padding:18px;text-align:center;font-size:12px;color:#64748b;">មិនទាន់មានទិន្នន័យសិស្សទេ</div>`
        : `<div style="display:flex;align-items:flex-start;gap:12px;width:100%;">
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

    return `
      <div style="background:#ffffff;color:#0f172a;padding:24px 20px;min-height:1040px;font-family:'Hanuman','Khmer OS Siemreap',sans-serif;">
        <div style="text-align:center;margin-bottom:6px;">
          <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:14.5px;line-height:1.65;">ព្រះរាជាណាចក្រកម្ពុជា</div>
          <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:13.5px;line-height:1.65;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
          <div style="font-size:11px;color:#334155;letter-spacing:1px;margin-top:2px;">────────── ❖ ──────────</div>
        </div>

        <div style="text-align:left;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:11px;line-height:1.85;margin-bottom:8px;">
          <div>${escapeHtml(clusterOrDistrictLine)}</div>
          <div>${escapeHtml(schoolLine)}</div>
          <div>${escapeHtml(classDisplayLabel)}</div>
        </div>

        <div style="text-align:center;margin:6px 0 14px 0;">
          <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:19px;line-height:1.5;">${escapeHtml(
            titleText
          )}</div>
          <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:12.5px;margin-top:4px;">ឆ្នាំសិក្សា ${escapeHtml(
            academicYearKhmer
          )}</div>
        </div>

        ${tablesSectionHtml}

        <div style="margin-top:14px;font-size:12px;line-height:1.85;padding-left:4px;">
          <div style="display:flex;gap:56px;">
            <span style="min-width:195px;">- សិស្សសរុប &nbsp;&nbsp; ${pad2(
              rankingSummary.total
            )} &nbsp; នាក់</span>
            <span>ស្រី &nbsp;&nbsp; ${pad2(rankingSummary.femaleTotal)} &nbsp; នាក់</span>
          </div>
          <div style="display:flex;gap:56px;">
            <span style="min-width:195px;">- សិស្សជាប់មធ្យមភាគសរុប &nbsp; ${pad2(
              rankingSummary.passTotal
            )} &nbsp; នាក់</span>
            <span>ស្រី &nbsp;&nbsp; ${pad2(rankingSummary.passFemale)} &nbsp; នាក់</span>
          </div>
          <div style="display:flex;gap:56px;">
            <span style="min-width:195px;">- សិស្សធ្លាក់មធ្យមភាគសរុប &nbsp; ${pad2(
              rankingSummary.failTotal
            )} &nbsp; នាក់</span>
            <span>ស្រី &nbsp;&nbsp; ${pad2(rankingSummary.failFemale)} &nbsp; នាក់</span>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-top:18px;padding:0 24px;">
          <div style="text-align:center;min-width:185px;padding-top:30px;">
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:11.5px;">បានឃើញ និងឯកភាព</div>
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:11.5px;margin-top:4px;">នាយកសាលា</div>
          </div>
          <div style="text-align:center;min-width:240px;">
            <div style="font-size:11.5px;">${escapeHtml(khmerOfficialDate.lunarLine)}</div>
            <div style="font-size:11.5px;margin-top:3px;">${escapeHtml(
              locationSolarLine
            )}</div>
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:11.5px;margin-top:4px;">គ្រូបន្ទុកថ្នាក់</div>
            ${
              resolvedTeacherName
                ? `<div style="font-weight:700;font-size:12.5px;margin-top:42px;">${escapeHtml(
                    resolvedTeacherName
                  )}</div>`
                : ''
            }
          </div>
        </div>
      </div>
    `;
  };

  const buildHonorExportHtml = (): string => {
    const titleText = `តារាងកិត្តិយស${periodSubtitleLabel}`;

    const renderHonorSlotHtml = (
      row: RankedStudentRow | undefined,
      orientation: 'center' | 'left' | 'right'
    ) => {
      if (!row) {
        return `<div style="width:280px;height:170px;"></div>`;
      }
      const photoUrl = studentPhotos[row.student.id];
      const rankKh = toKhmerDigits(row.rank);
      const medalSvg = buildHonorRosetteSvgString(rankKh);
      const gradeHex = getGradeBadgeHex(row.grade);
      const gradePill = `<div style="width:34px;height:34px;border-radius:8px;background:${gradeHex};color:#ffffff;font-weight:800;font-size:16px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${escapeHtml(
        row.grade
      )}</div>`;
      const namePill = `<div style="flex:1;min-width:130px;padding:4px 12px;text-align:center;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:13.5px;color:#173673;white-space:nowrap;">${escapeHtml(
        row.student.name
      )}</div>`;

      const photoBox = `<div style="width:104px;height:130px;border-radius:10px;border:2px solid #1e3a8a;background:#ffffff;overflow:hidden;display:flex;align-items:center;justify-content:center;margin:0 auto;">
        ${
          photoUrl
            ? `<img src="${escapeHtml(
                photoUrl
              )}" alt="${escapeHtml(
                row.student.name
              )}" style="width:100%;height:100%;object-fit:cover;" />`
            : ''
        }
      </div>`;

      const bannerInner =
        orientation === 'left'
          ? `${gradePill}${namePill}${medalSvg}`
          : `${medalSvg}${namePill}${gradePill}`;

      return `
        <div style="display:flex;flex-direction:column;align-items:center;width:295px;">
          ${photoBox}
          <div style="margin-top:-4px;width:100%;height:38px;border-radius:10px;border:2px solid #dc2626;background:#ffffff;display:flex;align-items:center;justify-content:space-between;padding:0 2px;box-shadow:0 2px 6px rgba(15,23,42,0.08);position:relative;">
            ${bannerInner}
          </div>
        </div>
      `;
    };

    const slot1 = topFiveHonorRows[0];
    const slot2 = topFiveHonorRows[1];
    const slot3 = topFiveHonorRows[2];
    const slot4 = topFiveHonorRows[3];
    const slot5 = topFiveHonorRows[4];

    return `
      <div style="background:#ffffff;color:#0f172a;padding:24px 28px;font-family:'Hanuman','Khmer OS Siemreap',sans-serif;">
        <div style="text-align:center;margin-bottom:6px;">
          <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:15px;line-height:1.65;">ព្រះរាជាណាចក្រកម្ពុជា</div>
          <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:14px;line-height:1.65;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
          <div style="font-size:11px;color:#334155;letter-spacing:1px;margin-top:2px;">────────── ❖ ──────────</div>
        </div>

        <div style="text-align:left;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:11.5px;line-height:1.85;margin-bottom:8px;">
          <div>${escapeHtml(clusterOrDistrictLine)}</div>
          <div>${escapeHtml(schoolLine)}</div>
          <div>${escapeHtml(classDisplayLabel)}</div>
        </div>

        <div style="text-align:center;margin:6px 0 18px 0;">
          <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:21px;color:#173673;line-height:1.5;">${escapeHtml(
            titleText
          )}</div>
          <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:13px;color:#173673;margin-top:4px;">ឆ្នាំសិក្សា ${escapeHtml(
            academicYearKhmer
          )}</div>
        </div>

        ${
          topFiveHonorRows.length === 0
            ? `<div style="padding:48px 16px;text-align:center;font-size:13px;color:#64748b;">មិនទាន់មានទិន្នន័យសិស្សសម្រាប់បង្ហាញតារាងកិត្តិយសទេ</div>`
            : `<div style="display:flex;flex-direction:column;align-items:center;gap:22px;">
                <div style="display:flex;justify-content:center;width:100%;">
                  ${renderHonorSlotHtml(slot1, 'center')}
                </div>
                ${
                  slot2 || slot3
                    ? `<div style="display:flex;justify-content:space-between;align-items:flex-start;width:100%;padding:0 16px;gap:28px;">
                        ${renderHonorSlotHtml(slot2, 'left')}
                        ${renderHonorSlotHtml(slot3, 'right')}
                      </div>`
                    : ''
                }
                ${
                  slot4 || slot5
                    ? `<div style="display:flex;justify-content:space-between;align-items:flex-start;width:100%;padding:0 16px;gap:28px;">
                        ${renderHonorSlotHtml(slot4, 'left')}
                        ${renderHonorSlotHtml(slot5, 'right')}
                      </div>`
                    : ''
                }
              </div>`
        }

        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-top:34px;padding:0 36px;">
          <div style="text-align:center;min-width:210px;padding-top:30px;">
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:12px;">បានឃើញ និងឯកភាព</div>
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:12px;margin-top:4px;">នាយកសាលា</div>
          </div>
          <div style="text-align:center;min-width:270px;">
            <div style="font-size:12px;">${escapeHtml(khmerOfficialDate.lunarLine)}</div>
            <div style="font-size:12px;margin-top:3px;">${escapeHtml(
              locationSolarLine
            )}</div>
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:12px;margin-top:4px;">គ្រូបន្ទុកថ្នាក់</div>
            ${
              resolvedTeacherName
                ? `<div style="font-weight:700;font-size:13px;margin-top:42px;">${escapeHtml(
                    resolvedTeacherName
                  )}</div>`
                : ''
            }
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
  }) => {
    if (pdfPreviewModal.loading || exportingType) return;
    setExportError(null);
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

  const handleOpenRankingPdfPreview = async () => {
    await openCustomPdfPreview({
      html: buildRankingExportHtml(),
      title: `ចំណាត់ថ្នាក់${periodSubtitleLabel}`,
      filename: `ranking-table-${getPeriodSlug()}.pdf`,
      widthPx: 780,
      orientation: 'portrait',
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

    doc.open();
    doc.write(`<!doctype html>
<html lang="km">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(pdfPreviewModal.title)}</title>
    <style>
      @page { size: A4 portrait; margin: 7mm; }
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

  const handleExport = async (kind: 'pdf' | 'png') => {
    if (exportingType) return;
    setExportError(null);
    const isHonor = viewMode === 'honor';
    const html = isHonor ? buildHonorExportHtml() : buildRankingExportHtml();
    const widthPx = 780;
    const periodSlug = getPeriodSlug();
    const baseName = isHonor
      ? `honor-roll-${periodSlug}`
      : `ranking-table-${periodSlug}`;

    if (kind === 'pdf' && isIosDevice()) {
      await openCustomPdfPreview({
        html,
        title: isHonor
          ? `តារាងកិត្តិយស${periodSubtitleLabel}`
          : `ចំណាត់ថ្នាក់${periodSubtitleLabel}`,
        filename: `${baseName}.pdf`,
        widthPx,
        orientation: 'portrait',
      });
      return;
    }

    setExportingType(kind);
    try {
      if (kind === 'pdf') {
        await exportCustomHtmlPdf({
          html,
          widthPx,
          orientation: 'portrait',
          filename: `${baseName}.pdf`,
        });
      } else if (isIosDevice()) {
        const pngBlob = await renderCustomHtmlPngBlob({ html, widthPx });
        const pngFilename = `${baseName}.png`;
        const pngFile = new File([pngBlob], pngFilename, { type: 'image/png' });
        const pngUrl = URL.createObjectURL(pngBlob);
        setReadyPng((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return { file: pngFile, url: pngUrl, filename: pngFilename };
        });
        await shareFileViaNativeSheet(pngFile, pngFilename);
      } else {
        await exportCustomHtmlPng({
          html,
          widthPx,
          filename: `${baseName}.png`,
        });
      }
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : 'មានបញ្ហាក្នុងការទាញយកឯកសារ។ សូមព្យាយាមម្តងទៀត។'
      );
    } finally {
      setExportingType(null);
    }
  };

  const renderHonorSlot = (
    row: RankedStudentRow | undefined,
    orientation: 'center' | 'left' | 'right'
  ) => {
    if (!row) {
      return <div className="hidden sm:block w-full max-w-[270px]" aria-hidden="true" />;
    }
    const photoUrl = studentPhotos[row.student.id];
    const rankKh = toKhmerDigits(row.rank);
    const gradeHex = getGradeBadgeHex(row.grade);

    const gradeEl = (
      <span
        style={{ backgroundColor: gradeHex }}
        className="w-8 h-8 rounded-md text-white font-extrabold text-sm flex items-center justify-center shrink-0 shadow-xs"
      >
        {row.grade}
      </span>
    );

    const medalEl = (
      <div className="shrink-0 -my-2">
        <HonorRosetteSvg rankText={rankKh} className="w-11 h-[54px]" />
      </div>
    );

    const nameEl = (
      <span className="flex-1 min-w-0 px-2 text-center font-['Moul','Hanuman',serif] font-normal text-xs sm:text-[13px] text-[#173673] truncate">
        {row.student.name}
      </span>
    );

    return (
      <div className="flex flex-col items-center w-full max-w-[270px] mx-auto">
        <div className="w-[96px] h-[120px] sm:w-[106px] sm:h-[132px] rounded-xl border-2 border-[#1e3a8a] bg-white overflow-hidden flex items-center justify-center shadow-xs">
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={row.student.name}
              className="w-full h-full object-cover"
            />
          ) : null}
        </div>
        <div className="-mt-1 relative z-10 w-full h-9 rounded-lg border-2 border-red-600 bg-white flex items-center justify-between px-0.5 shadow-sm">
          {orientation === 'left' ? (
            <>
              {gradeEl}
              {nameEl}
              {medalEl}
            </>
          ) : (
            <>
              {medalEl}
              {nameEl}
              {gradeEl}
            </>
          )}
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
              <div className="flex items-start gap-3.5 sm:gap-4 min-w-0 flex-1">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/20 border border-white/25 backdrop-blur-xs flex items-center justify-center shrink-0">
                  <BarChart3 className="w-6 h-6 sm:w-7 sm:h-7 text-white" />
                </div>

                <div className="min-w-0 flex-1 space-y-2.5">
                  <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-white leading-snug">
                    របាយការណ៍ពិន្ទុសិស្ស
                  </h2>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/20 border border-white/25 text-[11px] sm:text-xs font-semibold text-white whitespace-nowrap">
                      តារាងចំណាត់ថ្នាក់
                    </span>
                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/20 border border-white/25 text-[11px] sm:text-xs font-semibold text-white whitespace-nowrap">
                      តារាងកិត្តិយស
                    </span>
                  </div>
                </div>
              </div>

              <span className="w-10 h-10 rounded-full bg-white text-[#6d28d9] flex items-center justify-center shrink-0 shadow-sm transition-transform duration-200 group-hover:translate-x-0.5">
                <ChevronRight className="w-5 h-5" />
              </span>
            </div>
          </button>

          {/* Coming Soon Placeholder Card */}
          <div className="rounded-2xl border-2 border-dashed border-slate-300/85 dark:border-slate-700/80 bg-white/45 dark:bg-slate-900/35 px-5 py-8 flex items-center justify-center gap-2.5 text-xs sm:text-sm font-medium text-slate-400 dark:text-slate-500">
            <MoreHorizontal className="w-4 h-4 shrink-0" />
            <span>មុខងារបន្ថែមនឹងមកដល់ឆាប់ៗ</span>
          </div>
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

  // ==================== VIEW 3 & 4: RANKING TABLE / HONOR ROLL REPORT ====================
  const isHonorView = viewMode === 'honor';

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

        <div className="flex items-center gap-2 shrink-0">
          {isHonorView ? (
            <>
              <button
                type="button"
                onClick={() => void handleExport('png')}
                disabled={Boolean(exportingType)}
                className="h-9 sm:h-10 px-3 sm:px-3.5 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
              >
                {exportingType === 'png' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileImage className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                )}
                <span>រូបភាព PNG</span>
              </button>

              <button
                type="button"
                onClick={() => void handleExport('pdf')}
                disabled={Boolean(exportingType)}
                className="h-9 sm:h-10 px-3.5 sm:px-4 rounded-xl bg-[#0c2352] hover:bg-[#133273] dark:bg-[#163b82] dark:hover:bg-[#1d4ed8] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
              >
                {exportingType === 'pdf' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>ទាញយក PDF</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void handleOpenRankingPdfPreview()}
              disabled={pdfPreviewModal.loading}
              className="h-9 sm:h-10 px-4 rounded-full border-[1.5px] border-slate-800 dark:border-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-xs disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
            >
              {pdfPreviewModal.loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
              <span>មើល និងទាញយក PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* Period & Options Toolbar */}
      {!isHonorView ? (
        <div className="surface-card rounded-2xl p-3.5 sm:p-4">
          <div className="max-w-sm">
            <label
              htmlFor="ranking-period-select"
              className="block text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 mb-1.5"
            >
              ជ្រើសរើស ប្រចាំខែ ឆមាស ឬ ប្រចាំឆ្នាំ
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-rose-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="ranking-period-select"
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
          </div>
        </div>
      ) : (
        <div className="surface-card rounded-2xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Period Type Tabs */}
          <div
            role="group"
            aria-label="ជ្រើសរើសរយៈពេលរបាយការណ៍"
            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100/90 dark:bg-slate-800/80 p-1 rounded-xl"
          >
            {(
              [
                { key: 'monthly', label: 'ប្រចាំខែ' },
                { key: 'semester1', label: 'ឆមាសទី ១' },
                { key: 'semester2', label: 'ឆមាសទី ២' },
                { key: 'annual', label: 'ប្រចាំឆ្នាំ' },
              ] as const
            ).map(({ key, label }) => {
              const active = periodType === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPeriodType(key)}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#0c2352] dark:bg-[#163b82] text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Month Dropdown when Monthly */}
            {periodType === 'monthly' && (
              <div className="relative flex-1 sm:flex-none min-w-[180px]">
                <Calendar className="w-4 h-4 text-rose-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  aria-label="ជ្រើសរើសខែ"
                  className="w-full h-10 pl-9 pr-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 appearance-none focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                >
                  {monthOptions.map((opt) => (
                    <option key={opt.month} value={opt.month}>
                      ខែ{opt.label} ({toKhmerDigits(opt.year)}){opt.hasScores ? ' ✓' : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            )}
          </div>
        </div>
      )}

      {exportError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/60 px-4 py-2.5 text-xs font-medium text-rose-900 dark:text-rose-200"
        >
          {exportError}
        </div>
      )}

      {readyPng && isHonorView && (
        <div className="rounded-xl border border-purple-200 dark:border-purple-800/70 bg-purple-50 dark:bg-purple-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs text-purple-950 dark:text-purple-100">
          <span className="font-semibold">
            រូបភាព PNG រួចរាល់! សម្រាប់ iPhone សូមចុចប៊ូតុងខាងស្ដាំដើម្បីរក្សាទុក៖
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void shareFileViaNativeSheet(readyPng.file, readyPng.filename)}
              className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>រក្សាទុករូបភាព</span>
            </button>
            <a
              href={readyPng.url}
              target="_blank"
              rel="noopener noreferrer"
              {...(!isIosThirdPartyBrowser() ? { download: readyPng.filename } : {})}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-purple-300 dark:border-purple-700 text-purple-700 dark:text-purple-200 font-semibold inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>បើកមើល</span>
            </a>
          </div>
        </div>
      )}

      {/* ==================== OFFICIAL SHEET PREVIEW ==================== */}
      {!isHonorView ? (
        <div className="bg-white text-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="overflow-x-auto p-4 sm:p-6">
            <div className="min-w-[700px] max-w-[780px] min-h-[1000px] mx-auto font-['Hanuman','Khmer_OS_Siemreap',sans-serif]">
              {/* Top Motto */}
              <div className="text-center mb-2">
                <div className="font-['Moul','Hanuman',serif] font-normal text-[14px] sm:text-[15px] leading-relaxed">
                  ព្រះរាជាណាចក្រកម្ពុជា
                </div>
                <div className="font-['Moul','Hanuman',serif] font-normal text-[13px] sm:text-[14px] leading-relaxed">
                  ជាតិ សាសនា ព្រះមហាក្សត្រ
                </div>
                <div className="text-[11px] text-slate-600 tracking-widest mt-0.5">
                  ────────── ❖ ──────────
                </div>
              </div>

              {/* Left Admin Header */}
              <div className="text-left font-['Moul','Hanuman',serif] font-normal text-[11px] leading-[1.9] mb-2">
                <div>{clusterOrDistrictLine}</div>
                <div>{schoolLine}</div>
                <div>{classDisplayLabel}</div>
              </div>

              {/* Main Title */}
              <div className="text-center my-2 sm:my-3">
                <h3 className="font-['Moul','Hanuman',serif] font-normal text-lg sm:text-[19px] text-slate-900 leading-snug">
                  ចំណាត់ថ្នាក់{periodSubtitleLabel}
                </h3>
                <div className="font-['Moul','Hanuman',serif] font-normal text-xs sm:text-[12.5px] text-slate-800 mt-1">
                  ឆ្នាំសិក្សា {academicYearKhmer}
                </div>
              </div>

              {/* 2 Separate Side-by-Side Ranking Tables (Portrait Fit with Gap) */}
              {rankingRows.length === 0 ? (
                <div className="mt-3 border border-slate-700 px-4 py-8 text-center text-xs text-slate-500">
                  មិនទាន់មានទិន្នន័យសិស្សទេ
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 items-start mt-3">
                  {[
                    { rows: leftRankingRows, startOrder: 1, sideKey: 'left' },
                    { rows: rightRankingRows, startOrder: splitIndex + 1, sideKey: 'right' },
                  ].map(({ rows, startOrder, sideKey }) => (
                    <table key={sideKey} className="w-full border-collapse text-slate-900">
                      <thead>
                        <tr className="bg-slate-50">
                          <th className="border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-center text-[10px] font-bold w-[25px] whitespace-nowrap">
                            ល.រ
                          </th>
                          <th className="border border-slate-700 px-1 pt-1 pb-2 align-middle text-center text-[10px] font-bold min-w-[102px] whitespace-nowrap">
                            គោត្តនាម និងនាម
                          </th>
                          <th className="border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-center text-[10px] font-bold w-[33px] whitespace-nowrap">
                            ភេទ
                          </th>
                          <th className="border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-center text-[10px] font-bold w-[44px] whitespace-nowrap">
                            ម.ភាគ
                          </th>
                          <th className="border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-center text-[10px] font-bold w-[46px] whitespace-nowrap">
                            ចំ.ថ្នាក់
                          </th>
                          <th className="border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-center text-[10px] font-bold w-[42px] whitespace-nowrap">
                            និទ្ទេស
                          </th>
                          <th className="border border-slate-700 px-1 pt-1 pb-2 align-middle text-center text-[10px] font-bold w-[44px] whitespace-nowrap">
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
                                <td className="border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-center text-[11px]">
                                  &nbsp;
                                </td>
                                <td className="border border-slate-700 px-1 pt-1 pb-2 align-middle text-[11px]" />
                                <td className="border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-[11px]" />
                                <td className="border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-[11px]" />
                                <td className="border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-[11px]" />
                                <td className="border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-[11px]" />
                                <td className="border border-slate-700 px-1 pt-1 pb-2 align-middle text-[10px]" />
                              </tr>
                            );
                          }
                          return (
                            <tr key={`${sideKey}-${row.student.id}`}>
                              <td className="border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-center text-[11px] font-mono-num tabular-nums">
                                {orderNum}
                              </td>
                              <td className="border border-slate-700 px-1 pt-1 pb-2 align-middle text-left text-[11px] whitespace-nowrap">
                                {row.student.name}
                              </td>
                              <td className="border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-center text-[11px] whitespace-nowrap">
                                {row.student.gender}
                              </td>
                              <td
                                className={`border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-center text-[11px] font-mono-num tabular-nums ${
                                  row.passed ? 'text-slate-900' : 'text-red-600'
                                }`}
                              >
                                {row.average.toFixed(2)}
                              </td>
                              <td className="border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-center text-[11px] font-bold font-mono-num tabular-nums text-red-600">
                                {row.rank}
                              </td>
                              <td
                                className={`border border-slate-700 px-0.5 pt-1 pb-2 align-middle text-center text-[11px] font-bold ${
                                  row.grade === 'F' ? 'text-red-600' : 'text-slate-900'
                                }`}
                              >
                                {row.grade}
                              </td>
                              <td className="border border-slate-700 px-1 pt-1 pb-2 align-middle text-left text-[10px]">
                                {row.remark}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ))}
                </div>
              )}

              {/* Summary Footer */}
              <div className="mt-3.5 text-xs leading-relaxed space-y-0.5 pl-1">
                <div className="flex items-center gap-14">
                  <span className="min-w-[195px] font-mono-num tabular-nums">
                    - សិស្សសរុប &nbsp;&nbsp; {pad2(rankingSummary.total)} &nbsp; នាក់
                  </span>
                  <span className="font-mono-num tabular-nums">
                    ស្រី &nbsp;&nbsp; {pad2(rankingSummary.femaleTotal)} &nbsp; នាក់
                  </span>
                </div>
                <div className="flex items-center gap-14">
                  <span className="min-w-[195px] font-mono-num tabular-nums">
                    - សិស្សជាប់មធ្យមភាគសរុប &nbsp; {pad2(rankingSummary.passTotal)} &nbsp; នាក់
                  </span>
                  <span className="font-mono-num tabular-nums">
                    ស្រី &nbsp;&nbsp; {pad2(rankingSummary.passFemale)} &nbsp; នាក់
                  </span>
                </div>
                <div className="flex items-center gap-14">
                  <span className="min-w-[195px] font-mono-num tabular-nums">
                    - សិស្សធ្លាក់មធ្យមភាគសរុប &nbsp; {pad2(rankingSummary.failTotal)} &nbsp; នាក់
                  </span>
                  <span className="font-mono-num tabular-nums">
                    ស្រី &nbsp;&nbsp; {pad2(rankingSummary.failFemale)} &nbsp; នាក់
                  </span>
                </div>
              </div>

              {/* Signatures */}
              <div className="flex justify-between items-start mt-5 px-4 sm:px-6">
                <div className="text-center min-w-[180px] pt-7">
                  <div className="font-['Moul','Hanuman',serif] font-normal text-[11.5px]">
                    បានឃើញ និងឯកភាព
                  </div>
                  <div className="font-['Moul','Hanuman',serif] font-normal text-[11.5px] mt-1">
                    នាយកសាលា
                  </div>
                </div>
                <div className="text-center min-w-[230px]">
                  <div className="text-[11.5px]">{khmerOfficialDate.lunarLine}</div>
                  <div className="text-[11.5px] mt-0.5">{locationSolarLine}</div>
                  <div className="font-['Moul','Hanuman',serif] font-normal text-[11.5px] mt-1">
                    គ្រូបន្ទុកថ្នាក់
                  </div>
                  {resolvedTeacherName && (
                    <div className="font-bold text-[12.5px] mt-10">
                      {resolvedTeacherName}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ==================== HONOR ROLL SHEET PREVIEW ==================== */
        <div className="bg-white text-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-8 max-w-[780px] mx-auto font-['Hanuman','Khmer_OS_Siemreap',sans-serif]">
            {/* Top Motto */}
            <div className="text-center mb-2">
              <div className="font-['Moul','Hanuman',serif] font-normal text-[14px] sm:text-[15px] leading-relaxed">
                ព្រះរាជាណាចក្រកម្ពុជា
              </div>
              <div className="font-['Moul','Hanuman',serif] font-normal text-[13px] sm:text-[14px] leading-relaxed">
                ជាតិ សាសនា ព្រះមហាក្សត្រ
              </div>
              <div className="text-[11px] text-slate-600 tracking-widest mt-0.5">
                ────────── ❖ ──────────
              </div>
            </div>

            {/* Left Admin Header */}
            <div className="text-left font-['Moul','Hanuman',serif] font-normal text-[11px] sm:text-[12px] leading-[1.9] mb-2">
              <div>{clusterOrDistrictLine}</div>
              <div>{schoolLine}</div>
              <div>{classDisplayLabel}</div>
            </div>

            {/* Main Title */}
            <div className="text-center my-3 sm:my-4">
              <h3 className="font-['Moul','Hanuman',serif] font-normal text-lg sm:text-[22px] text-[#173673] leading-snug">
                តារាងកិត្តិយស{periodSubtitleLabel}
              </h3>
              <div className="font-['Moul','Hanuman',serif] font-normal text-xs sm:text-[13px] text-[#173673] mt-1">
                ឆ្នាំសិក្សា {academicYearKhmer}
              </div>
            </div>

            {/* Pyramid Top 5 Students */}
            {topFiveHonorRows.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
                <Award className="w-8 h-8 text-amber-500/70" />
                <span>មិនទាន់មានទិន្នន័យសិស្សសម្រាប់បង្ហាញតារាងកិត្តិយសទេ</span>
              </div>
            ) : (
              <div className="space-y-6 mt-5">
                {/* Row 1: Rank 1 Centered */}
                <div className="flex justify-center">
                  {renderHonorSlot(topFiveHonorRows[0], 'center')}
                </div>

                {/* Row 2: Rank 2 & Rank 3 */}
                {(topFiveHonorRows[1] || topFiveHonorRows[2]) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8 items-start">
                    {renderHonorSlot(topFiveHonorRows[1], 'left')}
                    {renderHonorSlot(topFiveHonorRows[2], 'right')}
                  </div>
                )}

                {/* Row 3: Rank 4 & Rank 5 */}
                {(topFiveHonorRows[3] || topFiveHonorRows[4]) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8 items-start">
                    {renderHonorSlot(topFiveHonorRows[3], 'left')}
                    {renderHonorSlot(topFiveHonorRows[4], 'right')}
                  </div>
                )}
              </div>
            )}

            {/* Bottom Signatures */}
            <div className="flex flex-col sm:flex-row justify-between items-center sm:items-start gap-6 mt-9 px-4 sm:px-8">
              <div className="text-center min-w-[180px] sm:pt-7 order-2 sm:order-1">
                <div className="font-['Moul','Hanuman',serif] font-normal text-xs">
                  បានឃើញ និងឯកភាព
                </div>
                <div className="font-['Moul','Hanuman',serif] font-normal text-xs mt-1">
                  នាយកសាលា
                </div>
              </div>
              <div className="text-center min-w-[230px] order-1 sm:order-2">
                <div className="text-xs">{khmerOfficialDate.lunarLine}</div>
                <div className="text-xs mt-0.5">{locationSolarLine}</div>
                <div className="font-['Moul','Hanuman',serif] font-normal text-xs mt-1">
                  គ្រូបន្ទុកថ្នាក់
                </div>
                {resolvedTeacherName && (
                  <div className="font-bold text-[13px] mt-10">
                    {resolvedTeacherName}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PDF Preview & Download Modal */}
      {pdfPreviewModal.open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] flex flex-col bg-[#0f172a]/95 backdrop-blur-xs"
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
                pdfPreviewModal.pageDataUrls.map((src, pageIdx) => (
                  <div key={`pdf-page-${pageIdx}`} className="space-y-3">
                    <div className="max-w-[740px] mx-auto bg-white rounded-xl shadow-2xl overflow-hidden">
                      <img
                        src={src}
                        alt={`${pdfPreviewModal.title} - ទំព័រ ${pageIdx + 1}`}
                        className="w-full h-auto block"
                      />
                    </div>
                    <div className="text-center text-xs font-semibold text-slate-300">
                      {toKhmerDigits(pageIdx + 1)} /{' '}
                      {toKhmerDigits(pdfPreviewModal.pageDataUrls.length)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
