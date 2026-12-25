import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { getMottoDividerHtml } from '../components/MottoDivider';
import {
  AttendanceMap,
  ClassSettings,
  CompetencyRubricMap,
  CompetencyRubricsByMonth,
  CompetencyRubricsByTerm,
  DOMAIN_GRADES,
  DomainGradeMap,
  DomainGradesByTerm,
  KHMER_MONTHS,
  MonthlyScoresByMonth,
  RemarksMap,
  ScoreMap,
  SemesterScoresByTerm,
  Student,
  getAttendanceMonthYear,
  getMonthKey,
  getMonthlyScoresMonthYear,
  getVisibleAnnualCompetencySubjects,
  getVisibleMonthlySubjectGroups,
  getVisibleSemesterSubjects,
} from '../types/gradebook';
import {
  computeAnnualResults,
  computeCombinedMonthlyResults,
  computeDailyAttendanceSummary,
  computeMonthlyAttendanceReportStats,
  computeMonthlyResults,
  computeSemesterResults,
  computeStudentAttendanceSummary,
  getMonthCalendarDays,
} from '../utils/calculations';
import {
  formatKhmerOfficialDate,
  getShortSchoolLocationName,
  toKhmerDigits,
} from '../utils/khmerCalendar';
import {
  fetchCambodiaHolidays,
  getHolidaysInMonth,
  getInitialCambodiaHolidays,
  loadCachedCustomHolidays,
  mergeWithCustomHolidays,
} from './cambodiaHolidays';
import {
  ShareScope,
  buildShareFilename,
  isIosDevice,
  triggerExcelDownload,
} from './excelExport';

export interface GeneratePdfParams {
  scope: ShareScope;
  settings: ClassSettings;
  students: Student[];
  attendance: AttendanceMap;
  monthlyScores: ScoreMap;
  monthlyScoresByMonth: MonthlyScoresByMonth;
  semesterScores: ScoreMap;
  domainGrades: DomainGradeMap;
  remarks: RemarksMap;
  userId?: string | null;
  semesterScoresByTerm?: SemesterScoresByTerm;
  domainGradesByTerm?: DomainGradesByTerm;
  competencyRubricsByMonth?: CompetencyRubricsByMonth;
  competencyRubricsByTerm?: CompetencyRubricsByTerm;
  googleSheetTitle?: string;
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

function buildAttendanceReportHtml(
  settings: ClassSettings,
  students: Student[],
  attendance: AttendanceMap,
  remarks: RemarksMap,
  holidayDays: Set<number>
): { html: string; widthPx: number } {
  const { month: attMonth, year: attYear } = getAttendanceMonthYear(settings);
  const monthLabel =
    KHMER_MONTHS.find((m) => m.value === attMonth)?.label || `${attMonth}`;
  const days = getMonthCalendarDays(attYear, attMonth);
  const daysCount = days.length;
  const maleCount = students.filter((s) => s.gender === 'ប្រុស').length;
  const femaleCount = students.filter((s) => s.gender === 'ស្រី').length;

  const districtAdminLine =
    settings.districtAdmin?.trim() || 'រដ្ឋបាលស្រុក/ក្រុង/ខណ្ឌ ........................';
  const educationOfficeLine =
    settings.educationOffice?.trim() ||
    'ការិយាល័យអប់រំ យុវជន និងកីឡា ........................';
  const schoolHeaderLine =
    settings.schoolName?.trim() || 'សាលាបឋមសិក្សា ........................';

  const rawClassName = settings.className?.trim() || '';
  const classHeaderDisplay = rawClassName
    ? rawClassName.startsWith('ថ្នាក់')
      ? toKhmerDigits(rawClassName)
      : `ថ្នាក់ទី ${toKhmerDigits(rawClassName)}`
    : 'ថ្នាក់ទី ........';

  const reportStats = computeMonthlyAttendanceReportStats(
    students,
    attendance,
    days,
    holidayDays
  );
  const khmerDate = formatKhmerOfficialDate(new Date());
  const shortSchoolName = getShortSchoolLocationName(settings.schoolName);
  const locationSolarLine = shortSchoolName
    ? `${shortSchoolName} ,${khmerDate.solarLine}`
    : khmerDate.solarLine;

  const dayHeadersHtml = days
    .map((d) => {
      const isHoliday = holidayDays.has(d.day);
      const bg = d.isSunday
        ? '#dc2626'
        : isHoliday
        ? '#ffe4e6'
        : '#f1f5f9';
      const color = d.isSunday
        ? '#ffffff'
        : isHoliday
        ? '#be123c'
        : '#0f172a';
      return `<th style="background:${bg};color:${color};border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.3;font-size:10px;font-weight:700;min-width:22px;">${d.day}</th>`;
    })
    .join('');

  const weekdayHeadersHtml = days
    .map((d) => {
      const isHoliday = holidayDays.has(d.day);
      const bg = d.isSunday
        ? '#dc2626'
        : isHoliday
        ? '#fff1f2'
        : '#f8fafc';
      const color = d.isSunday
        ? '#ffffff'
        : isHoliday
        ? '#be123c'
        : '#334155';
      return `<th style="background:${bg};color:${color};border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9px;font-weight:700;">${escapeHtml(
        d.khmerDay
      )}</th>`;
    })
    .join('');

  const rowsHtml = students
    .map((stu, idx) => {
      const stuAtt = attendance[stu.id] || {};
      const summary = computeStudentAttendanceSummary(stu.id, attendance, daysCount);

      const dayCells = days
        .map((d) => {
          const isHoliday = holidayDays.has(d.day);
          const mark = stuAtt[d.day] || '';
          const bg = d.isSunday
            ? '#dc2626'
            : isHoliday
            ? '#fff1f2'
            : '#ffffff';
          const color = d.isSunday
            ? '#ffffff'
            : mark === 'អច្ប'
            ? '#be123c'
            : mark === 'ច្ប'
            ? '#b45309'
            : mark === 'យ'
            ? '#0284c7'
            : '#0f172a';
          const fw = d.isSunday || mark ? '700' : '400';
          return `<td style="background:${bg};color:${color};font-weight:${fw};border:1px solid #cbd5e1;padding:4px 1px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;">${escapeHtml(
            mark
          )}</td>`;
        })
        .join('');

      return `<tr>
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:10px;">${idx + 1}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;white-space:nowrap;">${escapeHtml(
          stu.studentCode || ''
        )}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:middle;line-height:1.35;font-size:10px;white-space:nowrap;">${escapeHtml(
          stu.name
        )}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:10px;">${escapeHtml(
          stu.gender
        )}</td>
        ${dayCells}
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:10px;font-weight:700;color:#b45309;background:#fffbeb;">${
          summary.excused
        }</td>
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:10px;font-weight:700;color:#be123c;background:#fff1f2;">${
          summary.unexcused
        }</td>
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:10px;font-weight:700;color:#0f172a;background:#f8fafc;">${
          summary.totalAbsent
        }</td>
        <td style="border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:middle;line-height:1.35;font-size:9px;min-width:95px;">${escapeHtml(
          remarks[stu.id] || ''
        )}</td>
      </tr>`;
    })
    .join('');

  const dailySummaryCells = days
    .map((d) => {
      const daily = computeDailyAttendanceSummary(students, attendance, d.day);
      const isHoliday = holidayDays.has(d.day);
      const bg = d.isSunday
        ? '#dc2626'
        : isHoliday
        ? '#ffe4e6'
        : '#f8fafc';
      const color = d.isSunday
        ? '#ffffff'
        : isHoliday
        ? '#be123c'
        : '#0f172a';
      return `<td style="background:${bg};color:${color};border:1px solid #94a3b8;padding:4px 1px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">${daily.present}</td>`;
    })
    .join('');

  const html = `
    <div style="background:#ffffff;color:#0f172a;padding:18px 22px;font-family:'Hanuman','Khmer OS Siemreap',sans-serif;">
      <div style="text-align:center;margin-bottom:8px;">
        <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:15px;line-height:1.6;">ព្រះរាជាណាចក្រកម្ពុជា</div>
        <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:14px;line-height:1.65;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
        ${getMottoDividerHtml({ width: 138, height: 9.2, marginTop: 12 })}
      </div>

      <div style="text-align:left;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:11.5px;line-height:1.75;margin-bottom:6px;">
        <div>${escapeHtml(districtAdminLine)}</div>
        <div>${escapeHtml(educationOfficeLine)}</div>
        <div>${escapeHtml(schoolHeaderLine)}</div>
      </div>

      <div style="text-align:center;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:16px;margin:4px 0 8px 0;">
        បញ្ជីហៅឈ្មោះសិស្សប្រចាំខែ ${escapeHtml(monthLabel)}
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;font-weight:700;margin-bottom:8px;gap:16px;">
        <div>${escapeHtml(classHeaderDisplay)} &nbsp;&nbsp; ប្រចាំខែ ${escapeHtml(
          monthLabel
        )} &nbsp;&nbsp; ឆ្នាំសិក្សា ${escapeHtml(toKhmerDigits(settings.academicYear))}</div>
        <div>សិស្សសរុប ${escapeHtml(toKhmerDigits(pad2(students.length)))} នាក់ &nbsp;&nbsp; ប្រុស ${escapeHtml(
          toKhmerDigits(pad2(maleCount))
        )} នាក់ &nbsp;&nbsp; ស្រី ${escapeHtml(toKhmerDigits(pad2(femaleCount)))} នាក់</div>
      </div>

      <table style="width:100%;border-collapse:collapse;table-layout:auto;">
        <thead>
          <tr>
            <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:10px;font-weight:700;">ល.រ</th>
            <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 6px;text-align:center;vertical-align:middle;line-height:1.35;font-size:10px;font-weight:700;">អត្តលេខ</th>
            <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 8px;text-align:center;vertical-align:middle;line-height:1.35;font-size:10px;font-weight:700;min-width:140px;">គោត្តនាម និងនាម</th>
            <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:10px;font-weight:700;">ភេទ</th>
            ${dayHeadersHtml}
            <th colspan="3" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:10px;font-weight:700;">ចំនួនអវត្តមាន</th>
            <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 6px;text-align:center;vertical-align:middle;line-height:1.35;font-size:10px;font-weight:700;">ផ្សេងៗ</th>
          </tr>
          <tr>
            ${weekdayHeadersHtml}
            <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9.5px;font-weight:700;color:#b45309;">ច្ប</th>
            <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9.5px;font-weight:700;color:#be123c;">អច្ប</th>
            <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9.5px;font-weight:700;">សរុប</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr>
            <td colspan="4" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 8px;text-align:center;vertical-align:middle;line-height:1.35;font-size:10px;font-weight:700;">ចំនួនសិស្សមករៀនប្រចាំថ្ងៃ</td>
            ${dailySummaryCells}
            <td colspan="4" style="background:#f8fafc;border:1px solid #94a3b8;vertical-align:middle;"></td>
          </tr>
        </tbody>
      </table>

      <div class="pdf-keep-together" style="margin-top:12px;font-size:11px;line-height:1.7;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;font-style:italic;">
          <span>-ចំនួនសិស្សក្នុងបញ្ជី ${reportStats.totalStudents} នាក់ &nbsp; ស្រី ${pad2(
            reportStats.femaleStudents
          )} នាក់</span>
          <span>-ចំនួនពេលសិស្សត្រូវមករៀន &nbsp; ${reportStats.requiredSessions}</span>
          <span>-ចំនួនពេលអវត្តមាន &nbsp; ${pad2(reportStats.totalAbsences)} ដង</span>
          <span>-ពេលសិស្សមករៀនពិតប្រាកដ &nbsp; ${reportStats.actualSessions} ពេល</span>
          <span style="display:inline-flex;align-items:center;gap:6px;">
            <span>-ភាគរយអវត្តមាន</span>
            <span style="display:inline-flex;flex-direction:column;align-items:center;line-height:1.15;font-size:10px;font-weight:700;">
              <span style="border-bottom:1px solid #0f172a;padding:0 4px 1px 4px;">${pad2(
                reportStats.totalAbsences
              )} × 100</span>
              <span style="padding-top:1px;">${reportStats.requiredSessions}</span>
            </span>
            <span style="font-weight:700;">= ${reportStats.absencePercent.toFixed(2)}%</span>
          </span>
        </div>
        <div style="font-style:italic;margin-top:2px;">
          -បញ្ឈប់បញ្ជីក្នុងខែនេះនូវចំនួន &nbsp;&nbsp; ${reportStats.schoolDaysCount} ពេល
        </div>

        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-top:14px;padding:0 36px;">
          <div style="text-align:center;min-width:220px;padding-top:18px;">
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:11.5px;">បានឃើញ និងឯកភាព</div>
            <div style="font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:11.5px;margin-top:2px;">នាយកសាលា</div>
          </div>
          <div style="text-align:center;min-width:280px;">
            <div style="font-style:italic;font-size:11px;">${escapeHtml(khmerDate.lunarLine)}</div>
            <div style="font-style:italic;font-size:11px;margin-top:2px;">${escapeHtml(
              locationSolarLine
            )}</div>
            <div style="font-weight:700;font-size:11.5px;margin-top:3px;">គ្រូបន្ទុកថ្នាក់</div>
            ${
              settings.teacherName?.trim()
                ? `<div style="font-weight:700;font-size:11.5px;margin-top:38px;">${escapeHtml(
                    settings.teacherName.trim()
                  )}</div>`
                : ''
            }
          </div>
        </div>
      </div>
    </div>
  `;

  return { html, widthPx: 1280 };
}

function buildMonthlyReportHtml(
  settings: ClassSettings,
  students: Student[],
  monthlyScores: ScoreMap,
  remarks: RemarksMap,
  competencyRubrics?: CompetencyRubricMap
): { html: string; widthPx: number } {
  const { month: monMonth, year: monYear } = getMonthlyScoresMonthYear(settings);
  const monthLabel =
    KHMER_MONTHS.find((m) => m.value === monMonth)?.label || `${monMonth}`;
  const visibleGroups = getVisibleMonthlySubjectGroups(
    settings,
    monthlyScores,
    students,
    competencyRubrics
  );
  const visibleSubjects = visibleGroups.flatMap((g) => g.subjects);
  const results = computeMonthlyResults(students, monthlyScores, settings.maxScore);
  const khmerDate = formatKhmerOfficialDate(new Date());
  const schoolHeaderLine =
    settings.schoolName?.trim() || 'សាលាបឋមសិក្សា ........................';

  const groupHeadersHtml = visibleGroups
    .map((grp) => {
      if (grp.standalone) {
        const label = grp.subjects[0]?.label || grp.label;
        return `<th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 3px;text-align:center;vertical-align:middle;font-size:9px;font-weight:700;max-width:46px;line-height:1.25;">${escapeHtml(
          label
        )}</th>`;
      }
      return `<th colspan="${grp.subjects.length}" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9.5px;font-weight:700;">${escapeHtml(
        grp.label
      )}</th>`;
    })
    .join('');

  const subHeadersHtml = visibleGroups
    .filter((grp) => !grp.standalone)
    .flatMap((grp) =>
      grp.subjects.map(
        (sub) =>
          `<th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 3px;text-align:center;vertical-align:middle;font-size:8.5px;font-weight:700;line-height:1.25;min-width:34px;">${escapeHtml(
            sub.label
          )}</th>`
      )
    )
    .join('');

  const rowsHtml = students
    .map((stu, idx) => {
      const stuScores = monthlyScores[stu.id] || {};
      const res = results[stu.id];
      const subCells = visibleSubjects
        .map((sub) => {
          const val = stuScores[sub.key];
          let display = '';
          if (sub.key === 'comp_knowledge') {
            display = val === 80 ? '80%' : '';
          } else if (sub.key === 'comp_skills' || sub.key === 'comp_attitude') {
            display =
              typeof val === 'number' && !Number.isNaN(val) ? val.toFixed(2) : '';
          } else {
            display =
              typeof val === 'number' && !Number.isNaN(val) ? String(val) : '';
          }
          return `<td style="border:1px solid #cbd5e1;padding:4px 3px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;">${escapeHtml(
            display
          )}</td>`;
        })
        .join('');

      const gradeColor = res.grade === 'F' ? '#dc2626' : '#047857';

      return `<tr>
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;">${idx + 1}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;white-space:nowrap;">${escapeHtml(
          stu.studentCode || ''
        )}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:middle;line-height:1.35;font-size:9.5px;white-space:nowrap;">${escapeHtml(
          stu.name
        )}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;">${escapeHtml(
          stu.gender
        )}</td>
        ${subCells}
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">${res.total.toFixed(
          1
        )}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;color:#1d4ed8;">${res.average.toFixed(
          2
        )}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">${
          res.rank
        }</td>
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;color:${gradeColor};">${escapeHtml(
          res.grade
        )}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:middle;line-height:1.35;font-size:9px;min-width:80px;">${escapeHtml(
          remarks[stu.id] || ''
        )}</td>
      </tr>`;
    })
    .join('');

  const widthPx = Math.max(1220, 420 + visibleSubjects.length * 42);

  const html = `
    <div style="background:#ffffff;color:#0f172a;padding:18px 20px;font-family:'Hanuman','Khmer OS Siemreap',sans-serif;">
      <div style="text-align:center;font-size:15px;font-weight:700;margin-bottom:4px;">
        ${escapeHtml(schoolHeaderLine)} · ${escapeHtml(
          settings.className || ''
        )} — តារាងពិន្ទុប្រចាំខែ${escapeHtml(monthLabel)} ឆ្នាំ ${monYear} (ពិន្ទុអតិបរមា ${
          settings.maxScore
        })
      </div>
      <div style="text-align:center;font-size:11px;color:#475569;margin-bottom:10px;">
        ឆ្នាំសិក្សា ${escapeHtml(settings.academicYear)} · សិស្សសរុប ${students.length} នាក់
      </div>

      <table style="width:100%;border-collapse:collapse;table-layout:auto;">
        <thead>
          <tr>
            <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">ល.រ</th>
            <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 5px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">អត្តលេខ</th>
            <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 8px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;min-width:130px;">គោត្តនាម និងនាម</th>
            <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">ភេទ</th>
            ${groupHeadersHtml}
            <th colspan="4" style="background:#eff6ff;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9.5px;font-weight:700;">លទ្ធផលប្រចាំខែ</th>
            <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 5px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">សេចក្តីផ្សេងៗ</th>
          </tr>
          <tr>
            ${subHeadersHtml}
            <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 3px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;">ពិន្ទុសរុប</th>
            <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 3px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;">មធ្យមភាគ</th>
            <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 3px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;">ចំណាត់ថ្នាក់</th>
            <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 3px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;color:#dc2626;">និទ្ទេស</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <div class="pdf-keep-together" style="display:flex;justify-content:flex-end;margin-top:16px;padding-right:36px;">
        <div style="text-align:center;min-width:260px;font-size:11px;">
          <div style="font-style:italic;">${escapeHtml(khmerDate.lunarLine)}</div>
          <div style="font-style:italic;margin-top:2px;">${escapeHtml(
            getShortSchoolLocationName(settings.schoolName)
              ? `${getShortSchoolLocationName(settings.schoolName)} ,${khmerDate.solarLine}`
              : khmerDate.solarLine
          )}</div>
          <div style="font-weight:700;margin-top:4px;">គ្រូបន្ទុកថ្នាក់</div>
          ${
            settings.teacherName?.trim()
              ? `<div style="font-weight:700;margin-top:34px;">${escapeHtml(
                  settings.teacherName.trim()
                )}</div>`
              : ''
          }
        </div>
      </div>
    </div>
  `;

  return { html, widthPx };
}

function buildSemesterReportHtml(
  settings: ClassSettings,
  students: Student[],
  monthlyScoresByMonth: MonthlyScoresByMonth,
  semesterScores: ScoreMap,
  domainGrades: DomainGradeMap,
  remarks: RemarksMap,
  semesterScoresByTerm?: SemesterScoresByTerm,
  domainGradesByTerm?: DomainGradesByTerm,
  competencyRubrics?: CompetencyRubricMap,
  annualCompetencyRubrics?: CompetencyRubricMap
): { html: string; widthPx: number } {
  const isSem2 = settings.semester === 2;
  const semText = isSem2 ? '២' : '១';
  const schoolHeaderLine =
    settings.schoolName?.trim() || 'សាលាបឋមសិក្សា ........................';

  const { examSubjects, competencySubjects } = getVisibleSemesterSubjects(
    settings,
    semesterScores,
    students,
    competencyRubrics
  );

  const annualScoresMap = semesterScoresByTerm?.['annual'] || {};
  const annualDomainsMap = domainGradesByTerm?.['annual'] || {};
  const visibleAnnualCompetencies = isSem2
    ? getVisibleAnnualCompetencySubjects(
        settings,
        annualScoresMap,
        students,
        annualCompetencyRubrics
      )
    : [];

  const selectedMonths = isSem2 ? settings.semester2Months : settings.semester1Months;
  const { results: combinedMonthly } = computeCombinedMonthlyResults(
    students,
    monthlyScoresByMonth,
    settings.academicYear,
    settings.year,
    selectedMonths,
    settings.maxScore
  );
  const semesterResults = computeSemesterResults(
    students,
    semesterScores,
    combinedMonthly,
    settings.maxScore
  );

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
    semesterScoresByTerm?.['1'] || {},
    sem1CombinedMonthly,
    settings.maxScore
  );
  const annualResults = computeAnnualResults(
    students,
    sem1Results,
    semesterResults,
    annualScoresMap,
    settings.maxScore
  );

  const khmerDate = formatKhmerOfficialDate(new Date());

  const semColsSpan =
    examSubjects.length + competencySubjects.length + 5 + DOMAIN_GRADES.length;
  const annualColsSpan = isSem2
    ? visibleAnnualCompetencies.length + 3 + DOMAIN_GRADES.length
    : 0;

  const baseHeaderRowSpan = isSem2 ? 3 : 2;

  const examLeafHeaders = examSubjects
    .map(
      (sub) =>
        `<th style="background:${
          sub.highlight ? '#f3e8ff' : '#f8fafc'
        };border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;font-size:8.5px;font-weight:700;line-height:1.25;min-width:34px;">${escapeHtml(
          sub.label
        )}</th>`
    )
    .join('');

  const compLeafHeaders = competencySubjects
    .map(
      (sub) =>
        `<th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;font-size:8.5px;font-weight:700;line-height:1.25;min-width:34px;">${escapeHtml(
          sub.label
        )}</th>`
    )
    .join('');

  const domLeafHeaders = DOMAIN_GRADES.map(
    (dom) =>
      `<th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;font-size:8.5px;font-weight:700;line-height:1.25;min-width:32px;">${escapeHtml(
        dom.label
      )}</th>`
  ).join('');

  const annualCompLeafHeaders = visibleAnnualCompetencies
    .map(
      (sub) =>
        `<th style="background:#ffffff;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;font-size:8.5px;font-weight:700;color:#1d4ed8;line-height:1.25;min-width:34px;">${escapeHtml(
          sub.label
        )}</th>`
    )
    .join('');

  const theadHtml = isSem2
    ? `
      <tr>
        <th rowspan="${baseHeaderRowSpan}" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">ល.រ</th>
        <th rowspan="${baseHeaderRowSpan}" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 5px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">អត្តលេខ</th>
        <th rowspan="${baseHeaderRowSpan}" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 8px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;min-width:125px;">គោត្តនាម និងនាម</th>
        <th rowspan="${baseHeaderRowSpan}" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">ភេទ</th>
        <th colspan="${semColsSpan}" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:10px;font-weight:700;">ឆមាសទី ២</th>
        <th colspan="${annualColsSpan}" style="background:#eff6ff;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:10px;font-weight:700;">ប្រចាំឆ្នាំ</th>
        <th rowspan="${baseHeaderRowSpan}" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 5px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">សេចក្តីផ្សេងៗ</th>
      </tr>
      <tr>
        ${
          examSubjects.length > 0
            ? `<th colspan="${examSubjects.length}" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9px;font-weight:700;">មុខវិជ្ជាប្រឡងឆមាស</th>`
            : ''
        }
        ${
          competencySubjects.length > 0
            ? `<th colspan="${competencySubjects.length}" style="background:#eff6ff;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9px;font-weight:700;">សម្បទាទាំង៣</th>`
            : ''
        }
        <th colspan="5" style="background:#eff6ff;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9px;font-weight:700;">លទ្ធផលប្រចាំឆមាស</th>
        <th colspan="${DOMAIN_GRADES.length}" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9px;font-weight:700;">និទ្ទេសតាមផ្នែក</th>
        ${
          visibleAnnualCompetencies.length > 0
            ? `<th colspan="${visibleAnnualCompetencies.length}" style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9px;font-weight:700;">សម្បទាទាំង៣</th>`
            : ''
        }
        <th colspan="3" style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9px;font-weight:700;">លទ្ធផល</th>
        <th colspan="${DOMAIN_GRADES.length}" style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9px;font-weight:700;">និទ្ទេសតាមផ្នែក</th>
      </tr>
      <tr>
        ${examLeafHeaders}
        ${compLeafHeaders}
        <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;">ម. ប្រឡង</th>
        <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;">ម. ខែ</th>
        <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;">ម. ឆមាស</th>
        <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;">ចំណាត់ថ្នាក់</th>
        <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;color:#dc2626;">និទ្ទេស</th>
        ${domLeafHeaders}
        ${annualCompLeafHeaders}
        <th style="background:#ffffff;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;color:#1d4ed8;">មធ្យមភាគ</th>
        <th style="background:#ffffff;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;color:#1d4ed8;">ចំណាត់ថ្នាក់</th>
        <th style="background:#ffffff;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;color:#1d4ed8;">និទ្ទេស</th>
        ${domLeafHeaders}
      </tr>
    `
    : `
      <tr>
        <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">ល.រ</th>
        <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 5px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">អត្តលេខ</th>
        <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 8px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;min-width:130px;">គោត្តនាម និងនាម</th>
        <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">ភេទ</th>
        ${
          examSubjects.length > 0
            ? `<th colspan="${examSubjects.length}" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9.5px;font-weight:700;">មុខវិជ្ជាប្រឡងឆមាស</th>`
            : ''
        }
        ${
          competencySubjects.length > 0
            ? `<th colspan="${competencySubjects.length}" style="background:#eff6ff;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9.5px;font-weight:700;">សម្បទាទាំង៣</th>`
            : ''
        }
        <th colspan="5" style="background:#eff6ff;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9.5px;font-weight:700;">លទ្ធផលប្រចាំឆមាស</th>
        <th colspan="${DOMAIN_GRADES.length}" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.3;font-size:9.5px;font-weight:700;">និទ្ទេសតាមផ្នែក</th>
        <th rowspan="2" style="background:#f1f5f9;border:1px solid #94a3b8;padding:4px 5px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9.5px;font-weight:700;">សេចក្តីផ្សេងៗ</th>
      </tr>
      <tr>
        ${examLeafHeaders}
        ${compLeafHeaders}
        <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;">ម. ប្រឡងឆមាស</th>
        <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;">ម. ប្រចាំខែ</th>
        <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;">ម. ប្រចាំឆមាស</th>
        <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;">ចំណាត់ថ្នាក់</th>
        <th style="background:#f8fafc;border:1px solid #94a3b8;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.25;font-size:8.5px;font-weight:700;color:#dc2626;">និទ្ទេស</th>
        ${domLeafHeaders}
      </tr>
    `;

  const rowsHtml = students
    .map((stu, idx) => {
      const stuScores = semesterScores[stu.id] || {};
      const semRes = semesterResults[stu.id];
      const stuDomains = domainGrades[stu.id] || {};

      const examCells = examSubjects
        .map((sub) => {
          const val = stuScores[sub.key];
          const display =
            typeof val === 'number' && !Number.isNaN(val) ? String(val) : '';
          return `<td style="background:${
            sub.highlight ? '#faf5ff' : '#ffffff'
          };border:1px solid #cbd5e1;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;">${escapeHtml(
            display
          )}</td>`;
        })
        .join('');

      const compCells = competencySubjects
        .map((sub) => {
          const val = stuScores[sub.key];
          let display = '';
          if (sub.key === 'comp_knowledge') {
            display = val === 80 ? '80%' : '';
          } else if (typeof val === 'number' && !Number.isNaN(val)) {
            display = val.toFixed(2);
          }
          return `<td style="border:1px solid #cbd5e1;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;">${escapeHtml(
            display
          )}</td>`;
        })
        .join('');

      const domCells = DOMAIN_GRADES.map(
        (dom) =>
          `<td style="border:1px solid #cbd5e1;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;font-weight:700;">${escapeHtml(
            stuDomains[dom.key] || ''
          )}</td>`
      ).join('');

      let annualCellsHtml = '';
      if (isSem2) {
        const stuAnnScores = annualScoresMap[stu.id] || {};
        const annRes = annualResults[stu.id];
        const stuAnnDomains = annualDomainsMap[stu.id] || {};

        const annCompCells = visibleAnnualCompetencies
          .map((sub) => {
            const val = stuAnnScores[sub.key];
            let display = '';
            if (sub.key === 'comp_knowledge') {
              display = val === 80 ? '80%' : '';
            } else if (typeof val === 'number' && !Number.isNaN(val)) {
              display = val.toFixed(2);
            }
            return `<td style="border:1px solid #cbd5e1;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;">${escapeHtml(
              display
            )}</td>`;
          })
          .join('');

        const annDomCells = DOMAIN_GRADES.map(
          (dom) =>
            `<td style="border:1px solid #cbd5e1;padding:4px 2px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;font-weight:700;">${escapeHtml(
              stuAnnDomains[dom.key] || ''
            )}</td>`
        ).join('');

        annualCellsHtml = `
          ${annCompCells}
          <td style="border:1px solid #cbd5e1;padding:4px 3px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;font-weight:700;color:#dc2626;">${annRes.annualAverage.toFixed(
            2
          )}</td>
          <td style="border:1px solid #cbd5e1;padding:4px 3px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;font-weight:700;color:#dc2626;">${
            annRes.rank
          }</td>
          <td style="border:1px solid #cbd5e1;padding:4px 3px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;font-weight:700;color:#dc2626;">${escapeHtml(
            annRes.grade
          )}</td>
          ${annDomCells}
        `;
      }

      const semGradeColor = semRes.grade === 'F' ? '#dc2626' : '#047857';

      return `<tr>
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;">${idx + 1}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:8.5px;white-space:nowrap;">${escapeHtml(
          stu.studentCode || ''
        )}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:middle;line-height:1.35;font-size:9px;white-space:nowrap;">${escapeHtml(
          stu.name
        )}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 4px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;">${escapeHtml(
          stu.gender
        )}</td>
        ${examCells}
        ${compCells}
        <td style="border:1px solid #cbd5e1;padding:4px 3px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;font-weight:700;">${semRes.examAverage.toFixed(
          2
        )}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 3px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;font-weight:700;">${semRes.monthlyAverage.toFixed(
          2
        )}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 3px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;font-weight:700;color:#1d4ed8;">${semRes.semesterAverage.toFixed(
          2
        )}</td>
        <td style="border:1px solid #cbd5e1;padding:4px 3px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;font-weight:700;">${
          semRes.rank
        }</td>
        <td style="border:1px solid #cbd5e1;padding:4px 3px;text-align:center;vertical-align:middle;line-height:1.35;font-size:9px;font-weight:700;color:${semGradeColor};">${escapeHtml(
          semRes.grade
        )}</td>
        ${domCells}
        ${annualCellsHtml}
        <td style="border:1px solid #cbd5e1;padding:4px 5px;text-align:left;vertical-align:middle;line-height:1.35;font-size:8.5px;min-width:75px;">${escapeHtml(
          remarks[stu.id] || ''
        )}</td>
      </tr>`;
    })
    .join('');

  const totalColumns = 4 + semColsSpan + annualColsSpan + 1;
  const widthPx = Math.max(1240, 380 + totalColumns * 36);

  const titleText = isSem2
    ? `${schoolHeaderLine} · ${
        settings.className || ''
      } — តារាងលទ្ធផលប្រចាំឆមាសទី ២ និងប្រចាំឆ្នាំ ឆ្នាំសិក្សា ${settings.academicYear}`
    : `${schoolHeaderLine} · ${
        settings.className || ''
      } — តារាងលទ្ធផលប្រចាំឆមាសទី ${semText} ឆ្នាំសិក្សា ${settings.academicYear}`;

  const html = `
    <div style="background:#ffffff;color:#0f172a;padding:18px 20px;font-family:'Hanuman','Khmer OS Siemreap',sans-serif;">
      <div style="text-align:center;font-size:15px;font-weight:700;margin-bottom:4px;">
        ${escapeHtml(titleText)}
      </div>
      <div style="text-align:center;font-size:11px;color:#475569;margin-bottom:10px;">
        សិស្សសរុប ${students.length} នាក់ · ពិន្ទុអតិបរមា ${settings.maxScore}
      </div>

      <table style="width:100%;border-collapse:collapse;table-layout:auto;">
        <thead>${theadHtml}</thead>
        <tbody>${rowsHtml}</tbody>
      </table>

      <div class="pdf-keep-together" style="display:flex;justify-content:flex-end;margin-top:16px;padding-right:36px;">
        <div style="text-align:center;min-width:260px;font-size:11px;">
          <div style="font-style:italic;">${escapeHtml(khmerDate.lunarLine)}</div>
          <div style="font-style:italic;margin-top:2px;">${escapeHtml(
            getShortSchoolLocationName(settings.schoolName)
              ? `${getShortSchoolLocationName(settings.schoolName)} ,${khmerDate.solarLine}`
              : khmerDate.solarLine
          )}</div>
          <div style="font-weight:700;margin-top:4px;">គ្រូបន្ទុកថ្នាក់</div>
          ${
            settings.teacherName?.trim()
              ? `<div style="font-weight:700;margin-top:34px;">${escapeHtml(
                  settings.teacherName.trim()
                )}</div>`
              : ''
          }
        </div>
      </div>
    </div>
  `;

  return { html, widthPx };
}

function computePageBreakOffsetsPx(
  containerEl: HTMLElement,
  maxPageHeightPx: number
): number[] {
  const totalHeight = Math.ceil(containerEl.scrollHeight);
  if (totalHeight <= maxPageHeightPx) {
    return [0, totalHeight];
  }

  const rootRect = containerEl.getBoundingClientRect();
  const breakCandidates: { top: number; bottom: number }[] = [];

  containerEl
    .querySelectorAll('tbody > tr, .pdf-keep-together')
    .forEach((el) => {
      const rect = el.getBoundingClientRect();
      const top = Math.max(0, rect.top - rootRect.top);
      const bottom = Math.max(top, rect.bottom - rootRect.top);
      if (bottom > top) {
        breakCandidates.push({ top, bottom });
      }
    });

  breakCandidates.sort((a, b) => a.top - b.top);

  const offsets: number[] = [0];
  let pageStart = 0;

  while (pageStart + maxPageHeightPx < totalHeight - 4) {
    const pageLimit = pageStart + maxPageHeightPx;
    let cutY = pageLimit;

    // Find the first row/block that straddles pageLimit and cut right before its top
    for (const item of breakCandidates) {
      if (item.top > pageStart + 40 && item.top < pageLimit && item.bottom > pageLimit) {
        cutY = Math.floor(item.top);
        break;
      }
    }

    if (cutY <= pageStart + 40) {
      cutY = Math.floor(pageLimit);
    }

    offsets.push(cutY);
    pageStart = cutY;
  }

  offsets.push(totalHeight);
  return offsets;
}

function getSafeCaptureScale(
  widthPx: number,
  heightPx: number,
  preferredScale: number
): number {
  const w = Math.max(1, widthPx);
  const h = Math.max(1, heightPx);
  const ios = isIosDevice();
  const maxDim = ios ? 4096 : 8192;
  const maxArea = ios ? 8_500_000 : 32_000_000;
  const limited = Math.min(
    preferredScale,
    maxDim / w,
    maxDim / h,
    Math.sqrt(maxArea / (w * h))
  );
  return Math.max(0.75, limited);
}

export interface PdfMarginsMm {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

function clampPdfMarginMm(val: number | undefined, fallback = 7): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(2, Math.min(30, val));
}

// Empirical vertical baseline compensation for html2canvas 1.4.1 so Khmer glyphs
// (Hanuman / Moul) sit vertically centered inside table cells instead of hugging
// the bottom border. Non-Khmer fonts (e.g. Arial A-F headers) need a smaller lift.
const KHMER_PDF_OFFSET_FACTOR = 0.58;
const MOUL_PDF_OFFSET_FACTOR = 0.56;
const LATIN_PDF_OFFSET_FACTOR = 0.34;

function getPdfTextOffsetFactor(fontFamily: string): number {
  if (/moul|muol/i.test(fontFamily)) return MOUL_PDF_OFFSET_FACTOR;
  if (/hanuman|khmer/i.test(fontFamily)) return KHMER_PDF_OFFSET_FACTOR;
  return LATIN_PDF_OFFSET_FACTOR;
}

async function renderHtmlToPdfWithPages(
  html: string,
  widthPx: number,
  orientation: 'portrait' | 'landscape' = 'landscape',
  marginsMm?: PdfMarginsMm
): Promise<{ blob: Blob; pageDataUrls: string[] }> {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '0';
  iframe.style.top = '0';
  iframe.style.width = `${widthPx}px`;
  iframe.style.height = '2400px';
  iframe.style.border = '0';
  iframe.style.opacity = '0.001';
  iframe.style.pointerEvents = 'none';
  iframe.style.zIndex = '-9999';

  document.body.appendChild(iframe);
  let fullCanvas: HTMLCanvasElement | null = null;

  try {
    const iframeDoc = iframe.contentDocument;
    if (!iframeDoc) {
      throw new Error('មិនអាចរៀបចំទំព័រ PDF បានទេ។');
    }

    iframeDoc.open();
    iframeDoc.write(`<!doctype html>
<html lang="km">
  <head>
    <meta charset="UTF-8" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Hanuman:wght@400;700&family=Moul&display=swap" rel="stylesheet" />
    <style>
      * {
        box-sizing: border-box;
        -webkit-text-size-adjust: 100% !important;
        text-size-adjust: 100% !important;
      }
      html, body {
        margin: 0;
        padding: 0;
        background: #ffffff;
        color: #0f172a;
        -webkit-font-smoothing: antialiased;
        -webkit-text-size-adjust: 100% !important;
        -moz-text-size-adjust: 100% !important;
        text-size-adjust: 100% !important;
      }
      table { border-collapse: collapse; }
      th, td {
        vertical-align: middle !important;
        line-height: 1.35;
      }
    </style>
  </head>
  <body>
    <div id="pdf-root" style="width:${widthPx}px;background:#ffffff;color:#0f172a;">${html}</div>
  </body>
</html>`);
    iframeDoc.close();

    // Wait briefly for web fonts (Hanuman & Moul) with a safe timeout so offline usage still succeeds
    await Promise.race([
      (iframeDoc as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready ??
        Promise.resolve(),
      new Promise((resolve) => setTimeout(resolve, 1600)),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 80));

    const rootEl = iframeDoc.getElementById('pdf-root');
    if (!rootEl) {
      throw new Error('រកមិនឃើញខ្លឹមសារ PDF ទេ។');
    }

    // Normalize bordered data tables to border-collapse: separate with single-edge borders
    // (top/left on table, right/bottom on cells) so html2canvas renders crisp, thin, non-overlapping
    // gridlines that are guaranteed to stay 100% aligned with the cloned table cells and text.
    const preWin = iframeDoc.defaultView;
    const hasVisibleBorderSide = (styleVal: string, widthVal: string, colorVal: string): boolean => {
      if (!styleVal || styleVal === 'none' || styleVal === 'hidden') return false;
      const w = parseFloat(widthVal || '0');
      if (!(w > 0)) return false;
      if (!colorVal || colorVal === 'transparent' || /rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(colorVal)) {
        return false;
      }
      return true;
    };

    const allDataTables = Array.from(rootEl.querySelectorAll<HTMLTableElement>('table'));
    for (const table of allDataTables) {
      if (table.closest('[data-pdf-distribution="1"]')) continue;
      const cells = Array.from(table.querySelectorAll<HTMLElement>('th, td')).filter(
        (c) => c.closest('table') === table
      );
      let borderedCount = 0;
      for (const cell of cells) {
        const cs = preWin ? preWin.getComputedStyle(cell) : null;
        if (!cs) continue;
        if (
          hasVisibleBorderSide(cs.borderTopStyle, cs.borderTopWidth, cs.borderTopColor) ||
          hasVisibleBorderSide(cs.borderRightStyle, cs.borderRightWidth, cs.borderRightColor) ||
          hasVisibleBorderSide(cs.borderBottomStyle, cs.borderBottomWidth, cs.borderBottomColor) ||
          hasVisibleBorderSide(cs.borderLeftStyle, cs.borderLeftWidth, cs.borderLeftColor)
        ) {
          borderedCount += 1;
        }
      }
      if (borderedCount < 2) continue;

      const thinColor = '#000000';
      table.style.borderCollapse = 'separate';
      table.style.borderSpacing = '0';
      table.style.borderTop = `1px solid ${thinColor}`;
      table.style.borderLeft = `1px solid ${thinColor}`;
      table.style.borderRight = '0';
      table.style.borderBottom = '0';

      // Move any non-transparent <tr> background directly onto its child cells and clear <tr>
      // background so html2canvas never paints a later row's background over rowspan cell borders.
      const rows = Array.from(table.querySelectorAll<HTMLTableRowElement>('tr')).filter(
        (tr) => tr.closest('table') === table
      );
      for (const tr of rows) {
        const rcs = preWin ? preWin.getComputedStyle(tr) : null;
        const rowBg = rcs?.backgroundColor || '';
        const hasRowBg =
          rowBg && rowBg !== 'transparent' && !/rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(rowBg);
        if (hasRowBg) {
          const rowCells = Array.from(tr.children).filter(
            (el): el is HTMLElement => el.tagName === 'TH' || el.tagName === 'TD'
          );
          for (const rc of rowCells) {
            const ccs = preWin ? preWin.getComputedStyle(rc) : null;
            const cellBg = ccs?.backgroundColor || '';
            const hasCellBg =
              cellBg &&
              cellBg !== 'transparent' &&
              !/rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(cellBg);
            if (!hasCellBg) {
              rc.style.backgroundColor = rowBg;
            }
          }
          tr.style.backgroundColor = 'transparent';
        }
      }

      for (const cell of cells) {
        cell.style.borderTop = '0';
        cell.style.borderLeft = '0';
        cell.style.borderRight = `1px solid ${thinColor}`;
        cell.style.borderBottom = `1px solid ${thinColor}`;
      }
    }

    const innerFrameEls = Array.from(rootEl.querySelectorAll<HTMLElement>('[data-pdf-inner-frame="1"]'));
    for (const frame of innerFrameEls) {
      // The table's own single-edge outer perimeter serves as the crisp inner border of the double frame
      frame.style.border = 'none';
    }

    const outerFrameEls = Array.from(rootEl.querySelectorAll<HTMLElement>('[data-pdf-thin-frame="1"]'));
    for (const frame of outerFrameEls) {
      frame.style.border = '1px solid #000000';
    }

    const contentWidth = Math.max(widthPx, Math.ceil(rootEl.scrollWidth));
    if (contentWidth !== widthPx) {
      rootEl.style.width = `${contentWidth}px`;
    }
    iframe.style.width = `${contentWidth}px`;
    const contentHeight = Math.max(
      1,
      Math.ceil(Math.max(rootEl.scrollHeight, rootEl.getBoundingClientRect().height))
    );
    const bottomSafetyPadPx = 16;
    const captureHeight = contentHeight + bottomSafetyPadPx;
    const renderedHeight = Math.max(400, captureHeight + 24);
    iframe.style.height = `${renderedHeight}px`;

    const pdf = new jsPDF({
      orientation,
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidthMm = pdf.internal.pageSize.getWidth(); // 297mm
    const pageHeightMm = pdf.internal.pageSize.getHeight(); // 210mm
    const topMarginMm = clampPdfMarginMm(marginsMm?.top, 7);
    const rightMarginMm = clampPdfMarginMm(marginsMm?.right, 7);
    const bottomMarginMm = clampPdfMarginMm(marginsMm?.bottom, 7);
    const leftMarginMm = clampPdfMarginMm(marginsMm?.left, 7);
    const printableWidthMm = Math.max(40, pageWidthMm - leftMarginMm - rightMarginMm);
    const printableHeightMm = Math.max(40, pageHeightMm - topMarginMm - bottomMarginMm);

    const maxPageHeightPx = contentWidth * (printableHeightMm / printableWidthMm);
    const pageBreaks = computePageBreakOffsetsPx(rootEl, maxPageHeightPx);
    if (pageBreaks.length > 1) {
      pageBreaks[pageBreaks.length - 1] = captureHeight;
    }

    const preferredScale = contentWidth > 1500 ? 1.6 : 2;
    const captureScale = getSafeCaptureScale(contentWidth, captureHeight, preferredScale);

    // Rasterize vertical rotated Khmer headers to crisp canvases so html2canvas renders them dead-center
    const verticalNodes = rootEl.querySelectorAll<HTMLElement>('[data-pdf-vertical="1"]');
    verticalNodes.forEach((node) => {
      const label = node.getAttribute('data-label') || '';
      if (!label) return;
      const fontSize = Number(node.getAttribute('data-font-size')) || 9.5;
      const fontWeight = node.getAttribute('data-font-weight') || '400';
      const color = node.getAttribute('data-color') || '#0f172a';
      const rect = node.getBoundingClientRect();
      const fillRowspan = node.getAttribute('data-pdf-fill-rowspan') === '1';
      const parentCell = fillRowspan ? (node.closest('td, th') as HTMLElement | null) : null;
      const cellRect = parentCell ? parentCell.getBoundingClientRect() : null;
      const rawW = cellRect ? cellRect.width - 2 : rect.width;
      const rawH = cellRect ? cellRect.height - 4 : rect.height;
      const w = Math.max(12, Math.floor(rawW));
      const h = Math.max(30, Math.floor(rawH));
      const dpr = Math.min(3, Math.max(2, captureScale));

      const canvas = iframeDoc.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.style.display = 'block';
      canvas.style.margin = '0 auto';

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.scale(dpr, dpr);
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      let drawFontSize = fontSize;
      const setFont = (sz: number) => {
        ctx.font = `${fontWeight} ${sz}px "Hanuman", "Khmer OS Siemreap", sans-serif`;
      };
      setFont(drawFontSize);

      const maxTextWidth = Math.max(36, h - 8);
      // Split carefully on spaces or after hyphens to keep Khmer syllables intact
      const tokens = label
        .replace(/-/g, '- ')
        .split(/\s+/)
        .map((t) => t.trim())
        .filter(Boolean);

      const lines: string[] = [];
      let current = '';
      for (const tok of tokens) {
        const sep = current && !current.endsWith('-') ? ' ' : '';
        const candidate = `${current}${sep}${tok}`;
        if (!current || ctx.measureText(candidate).width <= maxTextWidth) {
          current = candidate;
        } else {
          lines.push(current);
          current = tok;
        }
      }
      if (current) lines.push(current);

      // Gently shrink font size if an unbroken Khmer word is wider than maxTextWidth
      let maxMeasured = 0;
      for (const line of lines) {
        maxMeasured = Math.max(maxMeasured, ctx.measureText(line).width);
      }
      if (maxMeasured > maxTextWidth && maxMeasured > 0) {
        drawFontSize = Math.max(6.5, drawFontSize * (maxTextWidth / maxMeasured));
        setFont(drawFontSize);
      }

      // Also ensure stacked multi-line vertical text fits within narrow column width (e.g. holiday columns)
      const maxStackWidth = Math.max(10, w - 2);
      const lineSpacingFactor = 1.24;
      if (lines.length > 1 && lines.length * drawFontSize * lineSpacingFactor > maxStackWidth) {
        setFont(fontSize);
        const singleLineWidth = ctx.measureText(label).width;
        const singleFontSize =
          singleLineWidth > 0
            ? Math.min(fontSize, Math.max(6.5, fontSize * (maxTextWidth / singleLineWidth)))
            : fontSize;
        const multiFontSize = Math.max(
          6.0,
          maxStackWidth / (lines.length * lineSpacingFactor)
        );
        if (singleFontSize >= multiFontSize && singleFontSize <= maxStackWidth) {
          lines.length = 0;
          lines.push(label);
          drawFontSize = singleFontSize;
        } else {
          drawFontSize = multiFontSize;
        }
        setFont(drawFontSize);
      }

      const lineHeight = drawFontSize * lineSpacingFactor;
      const startY = -((lines.length - 1) * lineHeight) / 2;
      lines.forEach((line, idx) => {
        ctx.fillText(line, 0, startY + idx * lineHeight);
      });

      node.innerHTML = '';
      node.style.display = 'flex';
      node.style.alignItems = 'center';
      node.style.justifyContent = 'center';
      node.appendChild(canvas);
    });

    // Rasterize curly brace in score-distribution summary to crisp canvas and apply matching Khmer
    // baseline alignment to both the label and the 5 rows so the tip points dead-center at the text.
    const win = iframeDoc.defaultView;
    const distNodes = rootEl.querySelectorAll<HTMLElement>('[data-pdf-distribution="1"]');
    distNodes.forEach((distEl) => {
      const cs = win ? win.getComputedStyle(distEl) : null;
      const fontSize = cs ? parseFloat(cs.fontSize) || 11 : 11;
      const offsetPx = -(fontSize * KHMER_PDF_OFFSET_FACTOR);

      const labelInner = distEl.querySelector<HTMLElement>('[data-pdf-dist-label-inner="1"]');
      const rowsInner = distEl.querySelector<HTMLElement>('[data-pdf-dist-rows-inner="1"]');
      const rowsCell = distEl.querySelector<HTMLElement>('[data-pdf-dist-rows="1"]');
      const braceNode = distEl.querySelector<HTMLElement>('[data-pdf-brace="1"]');

      const measuredRowsH = rowsInner
        ? rowsInner.getBoundingClientRect().height
        : rowsCell
        ? rowsCell.getBoundingClientRect().height
        : 0;
      const fallbackH = braceNode ? parseFloat(braceNode.dataset.height || '90') || 90 : 90;
      const braceH = Math.max(72, Math.round(measuredRowsH > 40 ? measuredRowsH - 4 : fallbackH));
      const braceW = 14;

      if (braceNode) {
        const dpr = Math.max(2, captureScale);
        const canvas = iframeDoc.createElement('canvas');
        canvas.width = Math.round(braceW * dpr);
        canvas.height = Math.round(braceH * dpr);
        canvas.style.width = `${braceW}px`;
        canvas.style.height = `${braceH}px`;
        canvas.style.display = 'block';
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.scale(dpr, dpr);
          const mid = braceH / 2;
          ctx.beginPath();
          ctx.moveTo(12, 2);
          ctx.bezierCurveTo(7, 2, 7, 8, 7, 15);
          ctx.lineTo(7, mid - 7);
          ctx.bezierCurveTo(7, mid - 2.5, 4.5, mid, 2, mid);
          ctx.bezierCurveTo(4.5, mid, 7, mid + 2.5, 7, mid + 7);
          ctx.lineTo(7, braceH - 15);
          ctx.bezierCurveTo(7, braceH - 8, 7, braceH - 2, 12, braceH - 2);
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.25;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();
        }
        braceNode.innerHTML = '';
        braceNode.style.width = `${braceW}px`;
        braceNode.style.height = `${braceH}px`;
        braceNode.style.lineHeight = '0';
        braceNode.style.fontSize = '0';
        braceNode.appendChild(canvas);
      }

      if (labelInner) {
        labelInner.style.position = 'relative';
        labelInner.style.top = `${offsetPx.toFixed(2)}px`;
      }
      if (rowsInner) {
        rowsInner.style.position = 'relative';
        rowsInner.style.top = `${offsetPx.toFixed(2)}px`;
      }
    });

    // Rasterize inline fraction formulas ([data-pdf-fraction="1"]) to crisp canvases so the
    // fraction bar sits dead-center between the two strokes of the "=" sign and the result text.
    const fractionNodes = rootEl.querySelectorAll<HTMLElement>('[data-pdf-fraction="1"]');
    fractionNodes.forEach((el) => {
      const num = el.getAttribute('data-num') || '';
      const den = el.getAttribute('data-den') || '';
      const res = el.getAttribute('data-result') || '';
      const fontSize = Number(el.getAttribute('data-font-size')) || 9.5;
      const dpr = Math.min(3, Math.max(2, captureScale));

      const measureCanvas = iframeDoc.createElement('canvas');
      const mctx = measureCanvas.getContext('2d');
      if (!mctx) return;
      const normalFont = `400 ${fontSize}px "Hanuman", "Khmer OS Siemreap", sans-serif`;
      const boldFont = `700 ${Math.min(12, fontSize + 0.5)}px "Hanuman", "Khmer OS Siemreap", sans-serif`;

      mctx.font = normalFont;
      const numW = mctx.measureText(num).width;
      const denW = mctx.measureText(den).width;
      const barW = Math.ceil(Math.max(numW, denW)) + 10;

      mctx.font = boldFont;
      const resW = res ? Math.ceil(mctx.measureText(res).width) : 0;

      const eqGapLeft = 6;
      const eqW = 8;
      const eqGapRight = res ? 6 : 0;
      const w = Math.ceil(2 + barW + eqGapLeft + eqW + eqGapRight + resW + 2);
      const h = Math.ceil(Math.max(26, fontSize * 2.8 + 4));

      const canvas = iframeDoc.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.style.display = 'inline-block';
      canvas.style.verticalAlign = 'middle';

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(dpr, dpr);

      const barY = Math.round(h / 2) + 0.5;
      const barStartX = 2;
      const barEndX = barStartX + barW;
      const barCenterX = (barStartX + barEndX) / 2;

      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = normalFont;

      const textOffset = Math.max(6.5, fontSize * 0.72);
      ctx.fillText(num, barCenterX, barY - textOffset);
      ctx.fillText(den, barCenterX, barY + textOffset);

      // Crisp horizontal fraction bar aligned strictly with "=" midline
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(barStartX, barY);
      ctx.lineTo(barEndX, barY);
      ctx.stroke();

      // Symmetric "=" sign centered directly on barY
      const eqX1 = barEndX + eqGapLeft;
      const eqX2 = eqX1 + eqW;
      const eqHalfGap = 2.2;
      ctx.beginPath();
      ctx.moveTo(eqX1, barY - eqHalfGap);
      ctx.lineTo(eqX2, barY - eqHalfGap);
      ctx.moveTo(eqX1, barY + eqHalfGap);
      ctx.lineTo(eqX2, barY + eqHalfGap);
      ctx.stroke();

      if (res) {
        ctx.font = boldFont;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(res, eqX2 + eqGapRight, barY);
      }

      // Match html2canvas's Hanuman glyph baseline offset so barY and "=" sit level with "ភាគរយអវត្តមាន"
      canvas.style.position = 'relative';
      canvas.style.top = `${(fontSize * KHMER_PDF_OFFSET_FACTOR).toFixed(2)}px`;

      el.innerHTML = '';
      el.style.display = 'inline-flex';
      el.style.alignItems = 'center';
      el.style.lineHeight = '0';
      el.appendChild(canvas);
    });

    // Apply consistent, padY-independent Khmer Middle Align to all horizontal table cells
    // so html2canvas never drops student names, gender, scores, or headers onto the bottom border
    const tableCells = rootEl.querySelectorAll<HTMLElement>('th, td');
    tableCells.forEach((cell) => {
      if (
        cell.querySelector(
          '[data-pdf-vertical="1"], [data-pdf-aligned="1"], table, img, svg, canvas'
        )
      ) {
        return;
      }
      if (!cell.textContent || !cell.textContent.trim()) {
        return;
      }
      const cs = win ? win.getComputedStyle(cell) : null;
      const fontSize = cs ? parseFloat(cs.fontSize) || 11 : 11;
      const fontFamily = cs?.fontFamily || '';
      const offsetFactor = getPdfTextOffsetFactor(fontFamily);
      const offsetPx = -(fontSize * offsetFactor);

      const wrapper = iframeDoc.createElement('div');
      wrapper.setAttribute('data-pdf-aligned', '1');
      wrapper.setAttribute('data-pdf-offset-factor', String(offsetFactor));
      wrapper.style.position = 'relative';
      wrapper.style.top = `${offsetPx.toFixed(2)}px`;
      wrapper.style.lineHeight = 'inherit';
      wrapper.style.textAlign = 'inherit';
      wrapper.style.overflowWrap = 'inherit';
      wrapper.style.wordBreak = 'inherit';
      while (cell.firstChild) {
        wrapper.appendChild(cell.firstChild);
      }
      cell.appendChild(wrapper);
    });

    // Auto-fit single-line labels marked with data-pdf-autofit="1" so long Khmer names
    // never clip or overlap adjacent badges/rosettes in html2canvas output
    const autoFitNodes = rootEl.querySelectorAll<HTMLElement>('[data-pdf-autofit="1"]');
    autoFitNodes.forEach((node) => {
      const parent = node.parentElement;
      if (!parent || !win) return;
      const pcs = win.getComputedStyle(parent);
      const padL = parseFloat(pcs.paddingLeft) || 0;
      const padR = parseFloat(pcs.paddingRight) || 0;
      const availW = parent.clientWidth - padL - padR;
      const neededW = node.scrollWidth;
      if (availW > 0 && neededW > availW) {
        const ncs = win.getComputedStyle(node);
        const curSize = parseFloat(ncs.fontSize) || 14;
        const nextSize = Math.max(10, Number(((curSize * availW) / neededW).toFixed(2)));
        node.style.fontSize = `${nextSize}px`;
        if (node.getAttribute('data-pdf-aligned') === '1') {
          const customFactor = parseFloat(node.getAttribute('data-pdf-offset-factor') || '');
          const factor = Number.isFinite(customFactor)
            ? customFactor
            : getPdfTextOffsetFactor(ncs.fontFamily || '');
          node.style.top = `${-(nextSize * factor).toFixed(2)}px`;
        }
      }
    });

    fullCanvas = await html2canvas(rootEl, {
      scale: captureScale,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      width: contentWidth,
      height: captureHeight,
      windowWidth: contentWidth,
      windowHeight: renderedHeight,
    });

    if (!fullCanvas || fullCanvas.width === 0 || fullCanvas.height === 0) {
      throw new Error('មិនអាចបង្កើតទំព័រ PDF បានទេ។ សូមព្យាយាមម្តងទៀត។');
    }

    const pageDataUrls: string[] = [];

    for (let i = 0; i < pageBreaks.length - 1; i++) {
      const startCssY = pageBreaks[i];
      const endCssY = pageBreaks[i + 1];
      const sliceCssH = Math.max(1, endCssY - startCssY);

      const srcY = Math.round(startCssY * captureScale);
      const srcH = Math.min(
        fullCanvas.height - srcY,
        Math.max(1, Math.round(sliceCssH * captureScale))
      );
      if (srcH <= 0) continue;

      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = fullCanvas.width;
      sliceCanvas.height = srcH;
      const ctx = sliceCanvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      ctx.drawImage(
        fullCanvas,
        0,
        srcY,
        fullCanvas.width,
        srcH,
        0,
        0,
        fullCanvas.width,
        srcH
      );

      if (i > 0) {
        pdf.addPage('a4', orientation);
      }

      const imgWidthMm = printableWidthMm;
      const imgHeightMm = (srcH * imgWidthMm) / sliceCanvas.width;
      const clampedHeightMm = Math.min(printableHeightMm, imgHeightMm);
      const finalWidthMm =
        imgHeightMm > printableHeightMm
          ? (sliceCanvas.width * clampedHeightMm) / srcH
          : imgWidthMm;
      const xOffset = leftMarginMm + (printableWidthMm - finalWidthMm) / 2;

      const pageImgDataUrl = sliceCanvas.toDataURL('image/png');
      sliceCanvas.width = 0;
      sliceCanvas.height = 0;

      pageDataUrls.push(pageImgDataUrl);

      pdf.addImage(
        pageImgDataUrl,
        'PNG',
        xOffset,
        topMarginMm,
        finalWidthMm,
        clampedHeightMm,
        undefined,
        'FAST'
      );
    }

    return {
      blob: pdf.output('blob'),
      pageDataUrls,
    };
  } finally {
    if (fullCanvas) {
      fullCanvas.width = 0;
      fullCanvas.height = 0;
    }
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}

async function renderHtmlToPdfBlob(
  html: string,
  widthPx: number,
  orientation: 'portrait' | 'landscape' = 'landscape',
  marginsMm?: PdfMarginsMm
): Promise<Blob> {
  const result = await renderHtmlToPdfWithPages(html, widthPx, orientation, marginsMm);
  return result.blob;
}

export async function generatePdfBlob(params: GeneratePdfParams): Promise<Blob> {
  const {
    scope,
    settings,
    students,
    attendance,
    monthlyScores,
    monthlyScoresByMonth,
    semesterScores,
    domainGrades,
    remarks,
    userId,
    semesterScoresByTerm,
    domainGradesByTerm,
    competencyRubricsByMonth,
    competencyRubricsByTerm,
  } = params;

  let rendered: { html: string; widthPx: number };

  if (scope === 'attendance') {
    const { month: attMonth, year: attYear } = getAttendanceMonthYear(settings);
    const officialHolidays = await fetchCambodiaHolidays(attYear).catch(() =>
      getInitialCambodiaHolidays(attYear)
    );
    const customEntries = userId ? loadCachedCustomHolidays(userId) : [];
    const mergedHolidays = mergeWithCustomHolidays(
      officialHolidays,
      customEntries,
      attYear
    );
    const monthHolidays = getHolidaysInMonth(mergedHolidays, attYear, attMonth);
    const holidayDays = new Set(monthHolidays.map((h) => h.day));

    rendered = buildAttendanceReportHtml(
      settings,
      students,
      attendance,
      remarks,
      holidayDays
    );
  } else if (scope === 'monthly') {
    const monPeriod = getMonthlyScoresMonthYear(settings);
    const monKey = getMonthKey(monPeriod.year, monPeriod.month);
    rendered = buildMonthlyReportHtml(
      settings,
      students,
      monthlyScores,
      remarks,
      competencyRubricsByMonth?.[monKey]
    );
  } else {
    const termKey = String(settings.semester);
    rendered = buildSemesterReportHtml(
      settings,
      students,
      monthlyScoresByMonth,
      semesterScores,
      domainGrades,
      remarks,
      semesterScoresByTerm,
      domainGradesByTerm,
      competencyRubricsByTerm?.[termKey],
      competencyRubricsByTerm?.['annual']
    );
  }

  return renderHtmlToPdfBlob(rendered.html, rendered.widthPx);
}

export async function generatePdfFile(
  params: GeneratePdfParams
): Promise<{ blob: Blob; filename: string }> {
  const blob = await generatePdfBlob(params);
  const excelName = buildShareFilename(
    params.scope,
    params.settings,
    params.googleSheetTitle
  );
  const filename = excelName.replace(/\.xlsx$/i, '.pdf');
  return { blob, filename };
}

export async function generateAndDownloadPdf(
  params: GeneratePdfParams
): Promise<string> {
  const { blob, filename } = await generatePdfFile(params);
  triggerExcelDownload(blob, filename);
  return filename;
}

export async function exportCustomHtmlPdf(params: {
  html: string;
  widthPx: number;
  orientation?: 'portrait' | 'landscape';
  filename: string;
  marginsMm?: PdfMarginsMm;
}): Promise<void> {
  const blob = await renderHtmlToPdfBlob(
    params.html,
    params.widthPx,
    params.orientation ?? 'portrait',
    params.marginsMm
  );
  triggerExcelDownload(blob, params.filename);
}

export async function renderCustomHtmlPdfPreview(params: {
  html: string;
  widthPx: number;
  orientation?: 'portrait' | 'landscape';
  marginsMm?: PdfMarginsMm;
}): Promise<{ blob: Blob; pageDataUrls: string[] }> {
  return renderHtmlToPdfWithPages(
    params.html,
    params.widthPx,
    params.orientation ?? 'portrait',
    params.marginsMm
  );
}

/**
 * Renders an array of pre-composed HTML pages into a single multi-page PDF where
 * every element in `pagesHtml` becomes exactly one PDF page (ideal for printing
 * a whole class of foldable student study tracking booklets).
 */
export async function renderCustomHtmlPagesPdfPreview(params: {
  pagesHtml: string[];
  widthPx: number;
  orientation?: 'portrait' | 'landscape';
  marginsMm?: PdfMarginsMm;
  onProgress?: (done: number, total: number) => void;
}): Promise<{ blob: Blob; pageDataUrls: string[] }> {
  const { pagesHtml, widthPx, orientation = 'landscape', marginsMm, onProgress } = params;
  const totalPages = pagesHtml.length;
  if (totalPages === 0) {
    throw new Error('មិនមានទិន្នន័យសិស្សសម្រាប់បង្កើត PDF ទេ។');
  }

  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidthMm = pdf.internal.pageSize.getWidth();
  const pageHeightMm = pdf.internal.pageSize.getHeight();
  const topMarginMm = clampPdfMarginMm(marginsMm?.top, 6);
  const rightMarginMm = clampPdfMarginMm(marginsMm?.right, 6);
  const bottomMarginMm = clampPdfMarginMm(marginsMm?.bottom, 6);
  const leftMarginMm = clampPdfMarginMm(marginsMm?.left, 6);
  const printableWidthMm = Math.max(40, pageWidthMm - leftMarginMm - rightMarginMm);
  const printableHeightMm = Math.max(40, pageHeightMm - topMarginMm - bottomMarginMm);

  const ios = isIosDevice();
  const isMultiPage = totalPages > 1;
  // Crisp JPEG embeds natively in jsPDF (/DCTDecode) — dramatically faster and much smaller
  // than PNG Flate recompression when generating booklets for a whole class.
  const imgMime = isMultiPage ? 'image/jpeg' : 'image/png';
  const imgFormat: 'JPEG' | 'PNG' = isMultiPage ? 'JPEG' : 'PNG';
  const imgQuality = 0.9;

  const preferredScale =
    totalPages === 1 ? 1.85 : totalPages <= 10 ? 1.6 : totalPages <= 24 ? 1.45 : 1.3;

  const maxCanvasDim = ios ? 4096 : 8192;
  const maxCanvasArea = ios ? 8_500_000 : 32_000_000;
  const maxBatchCssHeight = Math.max(
    600,
    Math.floor(
      Math.min(
        (maxCanvasDim - 32) / preferredScale,
        (maxCanvasArea * 0.9) / (widthPx * preferredScale * preferredScale)
      )
    )
  );
  const maxPagesPerBatch = isMultiPage ? (ios ? 3 : 6) : 1;
  const BATCH_GAP_PX = 8;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '0';
  iframe.style.top = '0';
  iframe.style.width = `${widthPx}px`;
  iframe.style.height = '1200px';
  iframe.style.border = '0';
  iframe.style.opacity = '0.001';
  iframe.style.pointerEvents = 'none';
  iframe.style.zIndex = '-9999';
  document.body.appendChild(iframe);

  const sliceCanvas = document.createElement('canvas');
  const sliceCtx = sliceCanvas.getContext('2d');
  const pageDataUrls: string[] = [];

  const normalizeBatchDom = (
    rootEl: HTMLElement,
    iframeDoc: Document,
    win: Window | null
  ) => {
    // Apply single-edge crisp border normalization on booklet tables
    const tables = Array.from(rootEl.querySelectorAll<HTMLTableElement>('table'));
    for (const table of tables) {
      if (table.getAttribute('data-keep-borders') === '1') continue;
      const cells = Array.from(table.querySelectorAll<HTMLElement>('th, td')).filter(
        (c) => c.closest('table') === table
      );
      table.style.borderCollapse = 'separate';
      table.style.borderSpacing = '0';
      table.style.borderTop = '1px solid #0f172a';
      table.style.borderLeft = '1px solid #0f172a';
      table.style.borderRight = '0';
      table.style.borderBottom = '0';
      for (const cell of cells) {
        cell.style.borderTop = '0';
        cell.style.borderLeft = '0';
        cell.style.borderRight = '1px solid #0f172a';
        cell.style.borderBottom = '1px solid #0f172a';
      }
    }

    // Khmer vertical centering fix inside table cells for html2canvas
    const tableCells = rootEl.querySelectorAll<HTMLElement>('th, td');
    tableCells.forEach((cell) => {
      if (
        cell.getAttribute('data-pdf-no-align') === '1' ||
        cell.querySelector('[data-pdf-aligned="1"], table, img, svg, canvas')
      ) {
        return;
      }
      if (!cell.textContent || !cell.textContent.trim()) return;
      const cs = win ? win.getComputedStyle(cell) : null;
      const fontSize = cs ? parseFloat(cs.fontSize) || 10.5 : 10.5;
      const fontFamily = cs?.fontFamily || '';
      const offsetFactor = getPdfTextOffsetFactor(fontFamily);
      const offsetPx = -(fontSize * offsetFactor);

      const wrapper = iframeDoc.createElement('div');
      wrapper.setAttribute('data-pdf-aligned', '1');
      wrapper.setAttribute('data-pdf-offset-factor', String(offsetFactor));
      wrapper.style.position = 'relative';
      wrapper.style.top = `${offsetPx.toFixed(2)}px`;
      wrapper.style.lineHeight = 'inherit';
      wrapper.style.textAlign = 'inherit';
      while (cell.firstChild) {
        wrapper.appendChild(cell.firstChild);
      }
      cell.appendChild(wrapper);
    });

    // Auto-fit single-line labels marked with data-pdf-autofit="1"
    const autoFitNodes = rootEl.querySelectorAll<HTMLElement>('[data-pdf-autofit="1"]');
    autoFitNodes.forEach((node) => {
      const parent = node.parentElement;
      if (!parent || !win) return;
      const pcs = win.getComputedStyle(parent);
      const padL = parseFloat(pcs.paddingLeft) || 0;
      const padR = parseFloat(pcs.paddingRight) || 0;
      const availW = parent.clientWidth - padL - padR;
      const neededW = node.scrollWidth;
      if (availW > 0 && neededW > availW) {
        const ncs = win.getComputedStyle(node);
        const curSize = parseFloat(ncs.fontSize) || 14;
        const nextSize = Math.max(9.5, Number(((curSize * availW) / neededW).toFixed(2)));
        node.style.fontSize = `${nextSize}px`;
      }
    });

    // Auto-fit panel height marked with data-pdf-autofit-height="1" so bottom lines never clip
    const autoFitHeightNodes = rootEl.querySelectorAll<HTMLElement>(
      '[data-pdf-autofit-height="1"]'
    );
    autoFitHeightNodes.forEach((node) => {
      const parent = node.parentElement;
      if (!parent || !win) return;
      const pcs = win.getComputedStyle(parent);
      const padT = parseFloat(pcs.paddingTop) || 0;
      const padB = parseFloat(pcs.paddingBottom) || 0;
      const availH = parent.clientHeight - padT - padB;
      const neededH = node.scrollHeight;
      if (availH > 0 && neededH > availH) {
        const ratio = Math.max(0.78, Number(((availH - 2) / neededH).toFixed(3)));
        node.style.transformOrigin = 'top center';
        node.style.transform = `scale(${ratio})`;
      }
    });
  };

  try {
    const iframeDoc = iframe.contentDocument;
    if (!iframeDoc) {
      throw new Error('មិនអាចរៀបចំទំព័រ PDF បានទេ។');
    }

    iframeDoc.open();
    iframeDoc.write(`<!doctype html>
<html lang="km">
  <head>
    <meta charset="UTF-8" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Hanuman:wght@400;700&family=Moul&display=swap" rel="stylesheet" />
    <style>
      * {
        box-sizing: border-box;
        -webkit-text-size-adjust: 100% !important;
        text-size-adjust: 100% !important;
      }
      html, body {
        margin: 0;
        padding: 0;
        background: #ffffff;
        color: #0f172a;
        -webkit-font-smoothing: antialiased;
        -webkit-text-size-adjust: 100% !important;
        -moz-text-size-adjust: 100% !important;
        text-size-adjust: 100% !important;
      }
      table { border-collapse: collapse; }
      th, td {
        vertical-align: middle !important;
        line-height: 1.35;
      }
    </style>
  </head>
  <body>
    <div id="pdf-page-root" style="width:${widthPx}px;background:#ffffff;color:#0f172a;display:flex;flex-direction:column;gap:${BATCH_GAP_PX}px;margin:0;padding:0;"></div>
  </body>
</html>`);
    iframeDoc.close();

    // Load web fonts once before rendering batches
    await Promise.race([
      (iframeDoc as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready ??
        Promise.resolve(),
      new Promise((resolve) => setTimeout(resolve, 1200)),
    ]);

    const rootEl = iframeDoc.getElementById('pdf-page-root');
    const win = iframeDoc.defaultView;
    if (!rootEl) {
      throw new Error('រកមិនឃើញខ្លឹមសារ PDF ទេ។');
    }

    let pageIndex = 0;
    let addedPdfPages = 0;

    while (pageIndex < totalPages) {
      let batchCount = Math.min(maxPagesPerBatch, totalPages - pageIndex);

      const renderBatchIntoDom = (count: number) => {
        const parts: string[] = [];
        for (let j = 0; j < count; j++) {
          parts.push(
            `<div data-pdf-batch-page="${j}" style="width:${widthPx}px;background:#ffffff;flex-shrink:0;margin:0;padding:0;overflow:hidden;">${pagesHtml[pageIndex + j]}</div>`
          );
        }
        rootEl.innerHTML = parts.join('');
        normalizeBatchDom(rootEl, iframeDoc, win);
      };

      renderBatchIntoDom(batchCount);

      // Measure actual stacked height; shrink batch if pages are unexpectedly tall
      let contentH = Math.max(1, Math.ceil(rootEl.scrollHeight));
      while (batchCount > 1 && contentH > maxBatchCssHeight) {
        const avgPageH = contentH / batchCount;
        const nextCount = Math.max(1, Math.min(batchCount - 1, Math.floor(maxBatchCssHeight / avgPageH)));
        batchCount = nextCount;
        renderBatchIntoDom(batchCount);
        contentH = Math.max(1, Math.ceil(rootEl.scrollHeight));
      }

      const renderedH = Math.max(400, contentH + 24);
      iframe.style.height = `${renderedH}px`;

      const rootRect = rootEl.getBoundingClientRect();
      const pageNodes = Array.from(
        rootEl.querySelectorAll<HTMLElement>('[data-pdf-batch-page]')
      );
      const bounds = pageNodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return {
          top: Math.max(0, rect.top - rootRect.top),
          height: Math.max(1, rect.height),
        };
      });

      // Yield briefly so the loading spinner and progress counter stay responsive
      await new Promise((resolve) => setTimeout(resolve, 0));

      const captureScale = getSafeCaptureScale(widthPx, contentH, preferredScale);
      const batchCanvas = await html2canvas(rootEl, {
        scale: captureScale,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        imageTimeout: 4000,
        width: widthPx,
        height: contentH,
        windowWidth: widthPx,
        windowHeight: renderedH,
      });

      if (batchCanvas && batchCanvas.width > 0 && batchCanvas.height > 0 && sliceCtx) {
        const scaleY = batchCanvas.height / contentH;

        for (let j = 0; j < bounds.length; j++) {
          const b = bounds[j];
          const srcY = Math.max(0, Math.round(b.top * scaleY));
          const srcH = Math.min(
            batchCanvas.height - srcY,
            Math.max(1, Math.round(b.height * scaleY))
          );
          if (srcH <= 0) continue;

          if (sliceCanvas.width !== batchCanvas.width || sliceCanvas.height !== srcH) {
            sliceCanvas.width = batchCanvas.width;
            sliceCanvas.height = srcH;
          }

          sliceCtx.fillStyle = '#ffffff';
          sliceCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          sliceCtx.drawImage(
            batchCanvas,
            0,
            srcY,
            batchCanvas.width,
            srcH,
            0,
            0,
            sliceCanvas.width,
            srcH
          );

          const imgDataUrl = isMultiPage
            ? sliceCanvas.toDataURL(imgMime, imgQuality)
            : sliceCanvas.toDataURL(imgMime);
          pageDataUrls.push(imgDataUrl);

          if (addedPdfPages > 0) {
            pdf.addPage('a4', orientation);
          }

          const scaleFit = Math.min(
            printableWidthMm / sliceCanvas.width,
            printableHeightMm / sliceCanvas.height
          );
          const finalW = sliceCanvas.width * scaleFit;
          const finalH = sliceCanvas.height * scaleFit;
          const xOffset = leftMarginMm + (printableWidthMm - finalW) / 2;
          const yOffset = topMarginMm + (printableHeightMm - finalH) / 2;
          if (imgFormat === 'JPEG') {
            pdf.addImage(imgDataUrl, 'JPEG', xOffset, yOffset, finalW, finalH);
          } else {
            pdf.addImage(imgDataUrl, 'PNG', xOffset, yOffset, finalW, finalH, undefined, 'FAST');
          }
          addedPdfPages++;
        }

        batchCanvas.width = 0;
        batchCanvas.height = 0;
      }

      pageIndex += batchCount;
      onProgress?.(pageIndex, totalPages);
    }

    if (pageDataUrls.length === 0) {
      throw new Error('មិនអាចបង្កើតទំព័រ PDF បានទេ។ សូមព្យាយាមម្តងទៀត។');
    }

    return { blob: pdf.output('blob'), pageDataUrls };
  } finally {
    sliceCanvas.width = 0;
    sliceCanvas.height = 0;
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}

export async function renderCustomHtmlPngBlob(params: {
  html: string;
  widthPx: number;
}): Promise<Blob> {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '0';
  iframe.style.top = '0';
  iframe.style.width = `${params.widthPx}px`;
  iframe.style.height = '2400px';
  iframe.style.border = '0';
  iframe.style.opacity = '0.001';
  iframe.style.pointerEvents = 'none';
  iframe.style.zIndex = '-9999';

  document.body.appendChild(iframe);
  let canvas: HTMLCanvasElement | null = null;

  try {
    const iframeDoc = iframe.contentDocument;
    if (!iframeDoc) {
      throw new Error('មិនអាចរៀបចំរូបភាពបានទេ។');
    }

    iframeDoc.open();
    iframeDoc.write(`<!doctype html>
<html lang="km">
  <head>
    <meta charset="UTF-8" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Hanuman:wght@400;700&family=Moul&display=swap" rel="stylesheet" />
    <style>
      * {
        box-sizing: border-box;
        -webkit-text-size-adjust: 100% !important;
        text-size-adjust: 100% !important;
      }
      html, body {
        margin: 0;
        padding: 0;
        background: #ffffff;
        color: #0f172a;
        -webkit-font-smoothing: antialiased;
        -webkit-text-size-adjust: 100% !important;
        -moz-text-size-adjust: 100% !important;
        text-size-adjust: 100% !important;
      }
      table { border-collapse: collapse; }
      th, td {
        vertical-align: middle !important;
        line-height: 1.35;
      }
    </style>
  </head>
  <body>
    <div id="png-root" style="width:${params.widthPx}px;background:#ffffff;color:#0f172a;">${params.html}</div>
  </body>
</html>`);
    iframeDoc.close();

    await Promise.race([
      (iframeDoc as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready ??
        Promise.resolve(),
      new Promise((resolve) => setTimeout(resolve, 1600)),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 80));

    const rootEl = iframeDoc.getElementById('png-root');
    if (!rootEl) {
      throw new Error('រកមិនឃើញខ្លឹមសាររូបភាពទេ។');
    }

    const contentHeight = Math.max(1, Math.ceil(rootEl.scrollHeight));
    const renderedHeight = Math.max(400, contentHeight + 16);
    iframe.style.height = `${renderedHeight}px`;

    const captureScale = getSafeCaptureScale(params.widthPx, contentHeight, 2);
    canvas = await html2canvas(rootEl, {
      scale: captureScale,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      width: params.widthPx,
      height: contentHeight,
      windowWidth: params.widthPx,
      windowHeight: renderedHeight,
    });

    if (!canvas || canvas.width === 0 || canvas.height === 0) {
      throw new Error('មិនអាចបង្កើតរូបភាព PNG បានទេ។');
    }

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas?.toBlob((b) => resolve(b), 'image/png')
    );
    if (!blob) {
      throw new Error('មិនអាចបង្កើតរូបភាព PNG បានទេ។');
    }
    return blob;
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}

export async function exportCustomHtmlPng(params: {
  html: string;
  widthPx: number;
  filename: string;
}): Promise<void> {
  const blob = await renderCustomHtmlPngBlob({
    html: params.html,
    widthPx: params.widthPx,
  });
  triggerExcelDownload(blob, params.filename);
}
