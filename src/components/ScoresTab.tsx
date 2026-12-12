import React, { useEffect, useMemo, useState } from 'react';
import {
  Atom,
  Award,
  BarChart3,
  BookOpen,
  BookOpenCheck,
  Brain,
  Calculator,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  EyeOff,
  FileText,
  FlaskConical,
  Globe,
  Hash,
  Headphones,
  HeartHandshake,
  HeartPulse,
  Info,
  Landmark,
  Languages,
  Lightbulb,
  MessageSquare,
  Palette,
  PenLine,
  Pencil,
  Ruler,
  Scale,
  ScrollText,
  Shapes,
  Sigma,
  Sparkles,
  Sprout,
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import {
  COMPETENCY_SUBJECT_KEYS,
  ClassSettings,
  CompetencyRubricMap,
  DomainGradeMap,
  KHMER_MONTHS,
  MONTHLY_SUBJECT_GROUPS,
  MonthlyScoresByMonth,
  RemarksMap,
  SEMESTER_COMPETENCY_SUBJECTS,
  SEMESTER_EXAM_SUBJECTS,
  ScoreMap,
  Student,
  getMonthlyScoresMonthYear,
  getResolvedMonthlySubjectGroups,
  getResolvedSemesterExamSubjects,
  getVisibleAnnualCompetencySubjects,
  getVisibleMonthlySubjectGroups,
  getVisibleSemesterSubjects,
  subjectHasScoresInMonth,
  subjectHasScoresInSemester,
} from '../types/gradebook';
import {
  CompetencyType,
  evaluateCompetencyRubric,
} from '../constants/competencyRubrics';
import {
  computeLetterGrade,
  getCalendarYearForAcademicMonth,
  parseAcademicYear,
} from '../utils/calculations';
import { toKhmerDigits } from '../utils/khmerCalendar';
import { MonthlyScoresTab } from './MonthlyScoresTab';
import { SemesterResultsTab } from './SemesterResultsTab';
import { StudentPhotosMap } from '../services/studentPhotos';

export type ScoreScopeMode = 'monthly' | 'semester';
export type ScoreEntryMode = 'bySubject' | 'byStudent' | 'sheet';
export type ScoreViewMode = 'overview' | 'detail';

interface ScoresTabProps {
  scopeMode: ScoreScopeMode;
  onChangeScopeMode: (mode: ScoreScopeMode) => void;
  viewMode?: ScoreViewMode;
  onChangeViewMode?: (mode: ScoreViewMode) => void;
  entryMode?: ScoreEntryMode;
  onChangeEntryMode?: (mode: ScoreEntryMode) => void;
  selectedMonthlyGroupKey?: string;
  onChangeSelectedMonthlyGroupKey?: (groupKey: string) => void;
  selectedMonthlySubjectKey?: string;
  onChangeSelectedMonthlySubjectKey?: (subjectKey: string) => void;
  selectedSemesterSubKey?: string;
  onChangeSelectedSemesterSubKey?: (subKey: string) => void;
  settings: ClassSettings;
  students: Student[];
  studentPhotos?: StudentPhotosMap;
  monthlyScores: ScoreMap;
  monthlyScoresByMonth: MonthlyScoresByMonth;
  competencyRubrics: CompetencyRubricMap;
  semesterScores: ScoreMap;
  semesterCompetencyRubrics: CompetencyRubricMap;
  domainGrades: DomainGradeMap;
  semester1Scores: ScoreMap;
  semester2Scores?: ScoreMap;
  semester1CompetencyRubrics?: CompetencyRubricMap;
  semester2CompetencyRubrics?: CompetencyRubricMap;
  annualScores: ScoreMap;
  annualCompetencyRubrics: CompetencyRubricMap;
  annualDomainGrades: DomainGradeMap;
  remarks: RemarksMap;
  onDownloadReport?: () => void;
  autoSaveState?: 'idle' | 'saving' | 'saved_local' | 'saved_cloud' | 'synced_sheet';
  // Monthly handlers
  onChangeMonthlyScore: (studentId: string, subjectKey: string, value: number | undefined) => void;
  onToggleAllMonthlyKnowledge: (enable: boolean) => void;
  onSaveMonthlyCompetencyRubric: (
    studentId: string,
    type: CompetencyType,
    nextScores: Record<string, number>
  ) => void;
  onChangeMonthYear: (month: number, year: number) => void;
  onChangeCustomSubjectLabels: (nextLabels: Record<string, string>) => void;
  onChangeHiddenMonthlySubjects: (nextHiddenKeys: string[]) => void;
  onClearMonthlySubjectColumn: (subjectKey: string) => void;
  // Semester handlers
  onChangeSemester: (semester: 1 | 2) => void;
  onToggleSemesterMonth: (semester: 1 | 2, month: number) => void;
  onChangeSemesterScore: (studentId: string, subjectKey: string, value: number | undefined) => void;
  onToggleAllSemesterKnowledge: (enable: boolean) => void;
  onSaveSemesterCompetencyRubric: (
    studentId: string,
    type: CompetencyType,
    nextScores: Record<string, number>
  ) => void;
  onChangeDomainGrade: (studentId: string, domainKey: string, value: string) => void;
  onChangeAnnualScore: (studentId: string, subjectKey: string, value: number | undefined) => void;
  onToggleAllAnnualKnowledge: (enable: boolean) => void;
  onSaveAnnualCompetencyRubric: (
    studentId: string,
    type: CompetencyType,
    nextScores: Record<string, number>
  ) => void;
  onChangeAnnualDomainGrade: (studentId: string, domainKey: string, value: string) => void;
  onChangeRemark: (studentId: string, value: string) => void;
  onChangeCustomSemesterSubjectLabels: (nextLabels: Record<string, string>) => void;
  onChangeHiddenSemesterSubjects: (nextHiddenKeys: string[]) => void;
  onClearSemesterSubjectColumn: (subjectKey: string) => void;
  onChangeHiddenAnnualCompetencies: (nextHiddenKeys: string[]) => void;
  onClearAnnualSubjectColumn: (subjectKey: string) => void;
}

function formatStatNumber(val: number): string {
  if (!Number.isFinite(val) || val === 0) return '0';
  return Number.isInteger(val) ? String(val) : Number(val.toFixed(2)).toString();
}

type SubjectIconComponent = React.ComponentType<{ className?: string }>;

const SUBJECT_ICON_MAP: Record<
  string,
  { Icon: SubjectIconComponent; colorClass: string }
> = {
  // Monthly Groups
  khmer: { Icon: BookOpen, colorClass: 'text-blue-600 dark:text-blue-400' },
  math: { Icon: Calculator, colorClass: 'text-indigo-600 dark:text-indigo-400' },
  science: { Icon: FlaskConical, colorClass: 'text-emerald-600 dark:text-emerald-400' },
  social: { Icon: Landmark, colorClass: 'text-amber-600 dark:text-amber-400' },
  health: { Icon: HeartPulse, colorClass: 'text-rose-600 dark:text-rose-400' },
  life_skill: { Icon: Lightbulb, colorClass: 'text-orange-500 dark:text-orange-400' },
  foreign_lang: { Icon: Languages, colorClass: 'text-cyan-600 dark:text-cyan-400' },
  three_competencies: { Icon: Award, colorClass: 'text-purple-600 dark:text-purple-400' },
  annual_comp: { Icon: Trophy, colorClass: 'text-blue-600 dark:text-blue-400' },

  // Monthly Sub-subjects
  kh_listen: { Icon: Headphones, colorClass: 'text-blue-600 dark:text-blue-400' },
  kh_write: { Icon: PenLine, colorClass: 'text-blue-600 dark:text-blue-400' },
  kh_read: { Icon: BookOpenCheck, colorClass: 'text-blue-600 dark:text-blue-400' },
  kh_speak: { Icon: MessageSquare, colorClass: 'text-blue-600 dark:text-blue-400' },
  math_num: { Icon: Hash, colorClass: 'text-indigo-600 dark:text-indigo-400' },
  math_meas: { Icon: Ruler, colorClass: 'text-indigo-600 dark:text-indigo-400' },
  math_geo: { Icon: Shapes, colorClass: 'text-indigo-600 dark:text-indigo-400' },
  math_alg: { Icon: Sigma, colorClass: 'text-indigo-600 dark:text-indigo-400' },
  math_stat: { Icon: BarChart3, colorClass: 'text-indigo-600 dark:text-indigo-400' },
  sci_phys: { Icon: Atom, colorClass: 'text-emerald-600 dark:text-emerald-400' },
  sci_chem: { Icon: FlaskConical, colorClass: 'text-emerald-600 dark:text-emerald-400' },
  sci_bio: { Icon: Sprout, colorClass: 'text-emerald-600 dark:text-emerald-400' },
  sci_earth: { Icon: Globe, colorClass: 'text-emerald-600 dark:text-emerald-400' },
  soc_moral: { Icon: Scale, colorClass: 'text-amber-600 dark:text-amber-400' },
  soc_geo: { Icon: Compass, colorClass: 'text-amber-600 dark:text-amber-400' },
  soc_hist: { Icon: ScrollText, colorClass: 'text-amber-600 dark:text-amber-400' },
  soc_art: { Icon: Palette, colorClass: 'text-amber-600 dark:text-amber-400' },
  hlth_pe: { Icon: HeartPulse, colorClass: 'text-rose-600 dark:text-rose-400' },
  hlth_hyg: { Icon: Sparkles, colorClass: 'text-rose-500 dark:text-rose-400' },

  // Competencies
  comp_knowledge: { Icon: Brain, colorClass: 'text-purple-600 dark:text-purple-400' },
  comp_skills: { Icon: Wrench, colorClass: 'text-purple-600 dark:text-purple-400' },
  comp_attitude: { Icon: HeartHandshake, colorClass: 'text-purple-600 dark:text-purple-400' },

  // Semester Exam Subjects
  sem_read: { Icon: BookOpenCheck, colorClass: 'text-blue-600 dark:text-blue-400' },
  sem_listen_speak: { Icon: Headphones, colorClass: 'text-blue-600 dark:text-blue-400' },
  sem_dictation: { Icon: PenLine, colorClass: 'text-blue-600 dark:text-blue-400' },
  sem_essay: { Icon: FileText, colorClass: 'text-blue-600 dark:text-blue-400' },
  sem_math: { Icon: Calculator, colorClass: 'text-indigo-600 dark:text-indigo-400' },
  sem_science: { Icon: FlaskConical, colorClass: 'text-emerald-600 dark:text-emerald-400' },
  sem_moral: { Icon: Scale, colorClass: 'text-amber-600 dark:text-amber-400' },
  sem_geo: { Icon: Compass, colorClass: 'text-amber-600 dark:text-amber-400' },
  sem_hist: { Icon: ScrollText, colorClass: 'text-amber-600 dark:text-amber-400' },
  sem_art: { Icon: Palette, colorClass: 'text-amber-600 dark:text-amber-400' },
  sem_pe_health: { Icon: HeartPulse, colorClass: 'text-rose-600 dark:text-rose-400' },
  sem_life: { Icon: Lightbulb, colorClass: 'text-orange-500 dark:text-orange-400' },
  sem_foreign: { Icon: Languages, colorClass: 'text-cyan-600 dark:text-cyan-400' },
};

function getSubjectIconMeta(key: string): {
  Icon: SubjectIconComponent;
  colorClass: string;
} {
  return (
    SUBJECT_ICON_MAP[key] || {
      Icon: BookOpen,
      colorClass: 'text-blue-600 dark:text-blue-400',
    }
  );
}

export const ScoresTab: React.FC<ScoresTabProps> = ({
  scopeMode,
  onChangeScopeMode,
  viewMode: controlledViewMode,
  onChangeViewMode,
  entryMode: controlledEntryMode,
  onChangeEntryMode,
  selectedMonthlyGroupKey: controlledMonthlyGroupKey,
  onChangeSelectedMonthlyGroupKey,
  selectedMonthlySubjectKey: controlledMonthlySubjectKey,
  onChangeSelectedMonthlySubjectKey,
  selectedSemesterSubKey: controlledSemesterSubKey,
  onChangeSelectedSemesterSubKey,
  settings,
  students,
  studentPhotos = {},
  monthlyScores,
  monthlyScoresByMonth,
  competencyRubrics,
  semesterScores,
  semesterCompetencyRubrics,
  domainGrades,
  semester1Scores,
  semester2Scores = {},
  semester1CompetencyRubrics = {},
  semester2CompetencyRubrics = {},
  annualScores,
  annualCompetencyRubrics,
  annualDomainGrades,
  remarks,
  onDownloadReport,
  autoSaveState = 'saved_cloud',
  onChangeMonthlyScore,
  onToggleAllMonthlyKnowledge,
  onSaveMonthlyCompetencyRubric,
  onChangeMonthYear,
  onChangeCustomSubjectLabels,
  onChangeHiddenMonthlySubjects,
  onClearMonthlySubjectColumn,
  onChangeSemester,
  onToggleSemesterMonth,
  onChangeSemesterScore,
  onToggleAllSemesterKnowledge,
  onSaveSemesterCompetencyRubric,
  onChangeDomainGrade,
  onChangeAnnualScore,
  onToggleAllAnnualKnowledge,
  onSaveAnnualCompetencyRubric,
  onChangeAnnualDomainGrade,
  onChangeRemark,
  onChangeCustomSemesterSubjectLabels,
  onChangeHiddenSemesterSubjects,
  onClearSemesterSubjectColumn,
  onChangeHiddenAnnualCompetencies,
  onClearAnnualSubjectColumn,
}) => {
  const [internalViewMode, setInternalViewMode] = useState<ScoreViewMode>('overview');
  const viewMode = controlledViewMode ?? internalViewMode;
  const setViewMode = (nextView: ScoreViewMode) => {
    setInternalViewMode(nextView);
    onChangeViewMode?.(nextView);
  };

  const [internalEntryMode, setInternalEntryMode] = useState<ScoreEntryMode>('bySubject');
  const entryMode = controlledEntryMode ?? internalEntryMode;
  const setEntryMode = (nextMode: ScoreEntryMode) => {
    setInternalEntryMode(nextMode);
    onChangeEntryMode?.(nextMode);
  };

  // Controlled selection state for Monthly scope
  const [internalMonthlyGroupKey, setInternalMonthlyGroupKey] = useState<string>(
    MONTHLY_SUBJECT_GROUPS[0].key
  );
  const [internalMonthlySubjectKey, setInternalMonthlySubjectKey] = useState<string>(
    MONTHLY_SUBJECT_GROUPS[0].subjects[0].key
  );
  const selectedMonthlyGroupKey = controlledMonthlyGroupKey ?? internalMonthlyGroupKey;
  const selectedMonthlySubjectKey = controlledMonthlySubjectKey ?? internalMonthlySubjectKey;
  const setSelectedMonthlyGroupKey = (groupKey: string) => {
    setInternalMonthlyGroupKey(groupKey);
    onChangeSelectedMonthlyGroupKey?.(groupKey);
  };
  const setSelectedMonthlySubjectKey = (subjectKey: string) => {
    setInternalMonthlySubjectKey(subjectKey);
    onChangeSelectedMonthlySubjectKey?.(subjectKey);
  };

  // Controlled selection state for Semester scope
  const [internalSemesterSubKey, setInternalSemesterSubKey] = useState<string>(
    SEMESTER_EXAM_SUBJECTS[0].key
  );
  const selectedSemesterSubKey = controlledSemesterSubKey ?? internalSemesterSubKey;
  const setSelectedSemesterSubKey = (subKey: string) => {
    setInternalSemesterSubKey(subKey);
    onChangeSelectedSemesterSubKey?.(subKey);
  };

  // Child modal request counters
  const [monthlyManageColsReq, setMonthlyManageColsReq] = useState(0);
  const [monthlyEditLabelsReq, setMonthlyEditLabelsReq] = useState(0);
  const [semesterManageColsReq, setSemesterManageColsReq] = useState(0);
  const [semesterEditLabelsReq, setSemesterEditLabelsReq] = useState(0);

  // Month Picker Modal State
  const [showMonthModal, setShowMonthModal] = useState(false);
  const [draftMonthlySelection, setDraftMonthlySelection] = useState<{
    month: number;
    year: number;
  }>({ month: 1, year: new Date().getFullYear() });
  const [draftYear, setDraftYear] = useState<number>(new Date().getFullYear());
  const [draftSemesterMonths, setDraftSemesterMonths] = useState<number[]>([]);

  // Subject Picker Modal State
  const [showSubjectModal, setShowSubjectModal] = useState(false);
  const [draftMonthlyGroupKey, setDraftMonthlyGroupKey] = useState<string>(
    MONTHLY_SUBJECT_GROUPS[0].key
  );
  const [draftMonthlySubjectKey, setDraftMonthlySubjectKey] = useState<string>(
    MONTHLY_SUBJECT_GROUPS[0].subjects[0].key
  );
  const [draftSemesterSubKey, setDraftSemesterSubKey] = useState<string>(
    SEMESTER_EXAM_SUBJECTS[0].key
  );

  // Monthly visibility & labels
  const resolvedMonthlyGroups = useMemo(
    () => getResolvedMonthlySubjectGroups(settings),
    [settings]
  );
  const visibleMonthlyGroups = useMemo(
    () =>
      getVisibleMonthlySubjectGroups(
        settings,
        monthlyScores,
        students,
        competencyRubrics
      ),
    [settings, monthlyScores, students, competencyRubrics]
  );
  const visibleMonthlySubjects = useMemo(
    () => visibleMonthlyGroups.flatMap((g) => g.subjects),
    [visibleMonthlyGroups]
  );
  const visibleMonthlyAcademicCount = useMemo(
    () => visibleMonthlySubjects.filter((s) => !COMPETENCY_SUBJECT_KEYS.has(s.key)).length,
    [visibleMonthlySubjects]
  );
  const hasVisibleMonthlyComp = useMemo(
    () => visibleMonthlySubjects.some((s) => COMPETENCY_SUBJECT_KEYS.has(s.key)),
    [visibleMonthlySubjects]
  );
  const monthlyHiddenKeySet = useMemo(
    () => new Set(settings.hiddenMonthlySubjectKeys || []),
    [settings.hiddenMonthlySubjectKeys]
  );
  const monthlyHiddenCount = useMemo(() => {
    let count = 0;
    for (const grp of resolvedMonthlyGroups) {
      for (const sub of grp.subjects) {
        if (
          monthlyHiddenKeySet.has(sub.key) &&
          !subjectHasScoresInMonth(
            sub.key,
            students,
            monthlyScores,
            competencyRubrics
          ).hasScores
        ) {
          count++;
        }
      }
    }
    return count;
  }, [resolvedMonthlyGroups, monthlyHiddenKeySet, students, monthlyScores, competencyRubrics]);

  // Ensure selected Monthly keys stay valid
  useEffect(() => {
    const validGroup = visibleMonthlyGroups.find((g) => g.key === selectedMonthlyGroupKey);
    if (!validGroup) {
      const firstGrp = visibleMonthlyGroups[0];
      if (firstGrp) {
        setSelectedMonthlyGroupKey(firstGrp.key);
        if (firstGrp.subjects[0]) {
          setSelectedMonthlySubjectKey(firstGrp.subjects[0].key);
        }
      }
      return;
    }
    if (!validGroup.subjects.some((s) => s.key === selectedMonthlySubjectKey)) {
      if (validGroup.subjects[0]) {
        setSelectedMonthlySubjectKey(validGroup.subjects[0].key);
      }
    }
  }, [visibleMonthlyGroups, selectedMonthlyGroupKey, selectedMonthlySubjectKey]);

  const activeMonthlyGroup =
    visibleMonthlyGroups.find((g) => g.key === selectedMonthlyGroupKey) ||
    visibleMonthlyGroups[0] ||
    resolvedMonthlyGroups[0];
  const activeMonthlySubject =
    activeMonthlyGroup.subjects.find((s) => s.key === selectedMonthlySubjectKey) ||
    activeMonthlyGroup.subjects[0] ||
    visibleMonthlySubjects[0];

  // Semester visibility & labels
  const isSem2 = settings.semester === 2;
  const resolvedSemesterSubjects = useMemo(
    () => getResolvedSemesterExamSubjects(settings),
    [settings]
  );
  const { examSubjects: visibleExamSubjects, competencySubjects: visibleCompSubjects } =
    useMemo(
      () =>
        getVisibleSemesterSubjects(
          settings,
          semesterScores,
          students,
          semesterCompetencyRubrics
        ),
      [settings, semesterScores, students, semesterCompetencyRubrics]
    );
  const visibleAnnualCompSubjects = useMemo(
    () =>
      getVisibleAnnualCompetencySubjects(
        settings,
        annualScores,
        students,
        annualCompetencyRubrics
      ),
    [settings, annualScores, students, annualCompetencyRubrics]
  );
  const allVisibleSemesterSubjects = useMemo(
    () => [...visibleExamSubjects, ...visibleCompSubjects],
    [visibleExamSubjects, visibleCompSubjects]
  );
  const semesterHiddenKeySet = useMemo(
    () => new Set(settings.hiddenSemesterSubjectKeys || []),
    [settings.hiddenSemesterSubjectKeys]
  );
  const annualHiddenKeySet = useMemo(
    () => new Set(settings.hiddenAnnualCompetencyKeys || []),
    [settings.hiddenAnnualCompetencyKeys]
  );
  const semesterHiddenCount = useMemo(() => {
    let count = 0;
    for (const sub of [...resolvedSemesterSubjects, ...SEMESTER_COMPETENCY_SUBJECTS]) {
      if (
        semesterHiddenKeySet.has(sub.key) &&
        !subjectHasScoresInSemester(
          sub.key,
          students,
          semesterScores,
          semesterCompetencyRubrics
        ).hasScores
      ) {
        count++;
      }
    }
    if (isSem2) {
      for (const sub of SEMESTER_COMPETENCY_SUBJECTS) {
        if (
          annualHiddenKeySet.has(sub.key) &&
          !subjectHasScoresInSemester(
            sub.key,
            students,
            annualScores,
            annualCompetencyRubrics
          ).hasScores
        ) {
          count++;
        }
      }
    }
    return count;
  }, [
    resolvedSemesterSubjects,
    semesterHiddenKeySet,
    annualHiddenKeySet,
    isSem2,
    students,
    semesterScores,
    semesterCompetencyRubrics,
    annualScores,
    annualCompetencyRubrics,
  ]);

  useEffect(() => {
    if (!isSem2 && selectedSemesterSubKey.startsWith('annual_')) {
      setSelectedSemesterSubKey(allVisibleSemesterSubjects[0]?.key || SEMESTER_EXAM_SUBJECTS[0].key);
      return;
    }
    if (isSem2 && selectedSemesterSubKey.startsWith('annual_comp_')) {
      const stillVisible = visibleAnnualCompSubjects.some(
        (s) => `annual_${s.key}` === selectedSemesterSubKey
      );
      if (!stillVisible) {
        setSelectedSemesterSubKey(
          visibleAnnualCompSubjects.length > 0
            ? `annual_${visibleAnnualCompSubjects[0].key}`
            : allVisibleSemesterSubjects[0]?.key || SEMESTER_EXAM_SUBJECTS[0].key
        );
      }
      return;
    }
    if (
      !selectedSemesterSubKey.startsWith('annual_comp_') &&
      allVisibleSemesterSubjects.length > 0 &&
      !allVisibleSemesterSubjects.some((s) => s.key === selectedSemesterSubKey)
    ) {
      setSelectedSemesterSubKey(allVisibleSemesterSubjects[0].key);
    }
  }, [isSem2, allVisibleSemesterSubjects, visibleAnnualCompSubjects, selectedSemesterSubKey]);

  const isAnnualCompSelected = isSem2 && selectedSemesterSubKey.startsWith('annual_comp_');
  const normalizedSemesterSubKey = isAnnualCompSelected
    ? selectedSemesterSubKey.replace(/^annual_/, '')
    : selectedSemesterSubKey;
  const isSemesterCompGroupSelected =
    !isAnnualCompSelected && COMPETENCY_SUBJECT_KEYS.has(selectedSemesterSubKey);
  const activeSemesterCompSubject =
    (isAnnualCompSelected
      ? visibleAnnualCompSubjects.find((s) => s.key === normalizedSemesterSubKey)
      : visibleCompSubjects.find((s) => s.key === selectedSemesterSubKey)) ||
    (isAnnualCompSelected ? visibleAnnualCompSubjects[0] : visibleCompSubjects[0]) ||
    SEMESTER_COMPETENCY_SUBJECTS[0];
  const activeSemesterExamSubject =
    visibleExamSubjects.find((s) => s.key === selectedSemesterSubKey) ||
    visibleExamSubjects[0] ||
    resolvedSemesterSubjects[0];

  // Active month & year labels
  const { month: activeMonthlyMonth, year: activeMonthlyYear } =
    getMonthlyScoresMonthYear(settings);
  const monthlyMonthLabel =
    KHMER_MONTHS.find((m) => m.value === activeMonthlyMonth)?.label || '';

  const selectedSemesterMonths =
    settings.semester === 1 ? settings.semester1Months : settings.semester2Months;
  const semesterShortLabel = settings.semester === 1 ? 'ឆមាសទី១' : 'ឆមាសទី២';
  const semesterSpacedLabel = settings.semester === 1 ? 'ឆមាសទី ១' : 'ឆមាសទី ២';

  // Live progress calculation for active subject
  const progressStats = useMemo(() => {
    const activeKey =
      scopeMode === 'monthly' ? activeMonthlySubject.key : normalizedSemesterSubKey;
    const scoreMap =
      scopeMode === 'monthly'
        ? monthlyScores
        : isAnnualCompSelected
        ? annualScores
        : semesterScores;
    const rubricMap =
      scopeMode === 'monthly'
        ? competencyRubrics
        : isAnnualCompSelected
        ? annualCompetencyRubrics
        : semesterCompetencyRubrics;

    const isKnowledge = activeKey === 'comp_knowledge';
    const isSkills = activeKey === 'comp_skills';
    const isAttitude = activeKey === 'comp_attitude';
    const isRubric = isSkills || isAttitude;

    if (isKnowledge) {
      let count80 = 0;
      for (const stu of students) {
        if (scoreMap[stu.id]?.['comp_knowledge'] === 80) count80++;
      }
      const pct = students.length > 0 ? (count80 / students.length) * 100 : 0;
      return {
        isKnowledge: true,
        enteredCount: count80,
        pct,
        minDisplay: count80 > 0 ? '80%' : '—',
        maxDisplay: count80 > 0 ? '80%' : '—',
      };
    }

    const values: number[] = [];
    for (const stu of students) {
      const rawVal = scoreMap[stu.id]?.[activeKey];
      if (isRubric) {
        const rubricType: CompetencyType = isSkills ? 'skills' : 'attitude';
        const evalRes = evaluateCompetencyRubric(
          rubricType,
          rubricMap[stu.id]?.[rubricType],
          rawVal
        );
        if (evalRes.status !== 'not_started' && typeof evalRes.score10 === 'number') {
          values.push(evalRes.score10);
        }
      } else if (typeof rawVal === 'number' && !Number.isNaN(rawVal)) {
        values.push(rawVal);
      }
    }

    const enteredCount = values.length;
    const min = enteredCount > 0 ? Math.min(...values) : 0;
    const max = enteredCount > 0 ? Math.max(...values) : 0;
    const pct = students.length > 0 ? (enteredCount / students.length) * 100 : 0;

    return {
      isKnowledge: false,
      enteredCount,
      pct,
      minDisplay: enteredCount > 0 ? formatStatNumber(min) : '—',
      maxDisplay: enteredCount > 0 ? formatStatNumber(max) : '—',
    };
  }, [
    scopeMode,
    activeMonthlySubject.key,
    normalizedSemesterSubKey,
    monthlyScores,
    annualScores,
    semesterScores,
    competencyRubrics,
    annualCompetencyRubrics,
    semesterCompetencyRubrics,
    isAnnualCompSelected,
    students,
  ]);

  const gradeDistribution = useMemo(() => {
    const activeKey =
      scopeMode === 'monthly' ? activeMonthlySubject.key : normalizedSemesterSubKey;
    const scoreMap =
      scopeMode === 'monthly'
        ? monthlyScores
        : isAnnualCompSelected
        ? annualScores
        : semesterScores;
    const rubricMap =
      scopeMode === 'monthly'
        ? competencyRubrics
        : isAnnualCompSelected
        ? annualCompetencyRubrics
        : semesterCompetencyRubrics;

    const isKnowledge = activeKey === 'comp_knowledge';
    const isSkills = activeKey === 'comp_skills';
    const isAttitude = activeKey === 'comp_attitude';
    const isRubric = isSkills || isAttitude;

    const counts: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0 };

    for (const stu of students) {
      const rawVal = scoreMap[stu.id]?.[activeKey];
      if (isKnowledge) {
        if (rawVal === 80) counts.B++;
      } else if (isRubric) {
        const rubricType: CompetencyType = isSkills ? 'skills' : 'attitude';
        const evalRes = evaluateCompetencyRubric(
          rubricType,
          rubricMap[stu.id]?.[rubricType],
          rawVal
        );
        if (evalRes.status !== 'not_started' && typeof evalRes.score10 === 'number') {
          const g = computeLetterGrade(evalRes.score10, 10);
          counts[g] = (counts[g] || 0) + 1;
        }
      } else if (typeof rawVal === 'number' && !Number.isNaN(rawVal)) {
        const g = computeLetterGrade(rawVal, settings.maxScore);
        counts[g] = (counts[g] || 0) + 1;
      }
    }

    const meta = [
      {
        grade: 'A',
        badgeCls: 'bg-emerald-600 text-white',
        barCls: 'bg-emerald-600 dark:bg-emerald-500',
      },
      {
        grade: 'B',
        badgeCls: 'bg-blue-600 text-white',
        barCls: 'bg-blue-600 dark:bg-blue-500',
      },
      {
        grade: 'C',
        badgeCls: 'bg-amber-700 text-white',
        barCls: 'bg-amber-700 dark:bg-amber-600',
      },
      {
        grade: 'D',
        badgeCls: 'bg-orange-500 text-white',
        barCls: 'bg-orange-500',
      },
      {
        grade: 'E',
        badgeCls: 'bg-rose-500 text-white',
        barCls: 'bg-rose-500',
      },
      {
        grade: 'F',
        badgeCls: 'bg-red-600 text-white',
        barCls: 'bg-red-600',
      },
    ];

    return meta.map((item) => ({
      ...item,
      count: counts[item.grade] || 0,
      pct:
        students.length > 0
          ? Math.min(100, Math.round(((counts[item.grade] || 0) / students.length) * 100))
          : 0,
    }));
  }, [
    scopeMode,
    activeMonthlySubject.key,
    normalizedSemesterSubKey,
    monthlyScores,
    annualScores,
    semesterScores,
    competencyRubrics,
    annualCompetencyRubrics,
    semesterCompetencyRubrics,
    isAnnualCompSelected,
    students,
    settings.maxScore,
  ]);

  // Overview card subject-completion counts (how many subjects have at least 1 score entered)
  const overviewCardStats = useMemo(() => {
    const countEnteredSubjects = (
      subjectKeys: string[],
      scoreMap: ScoreMap
    ) => {
      if (students.length === 0) return 0;
      let count = 0;
      for (const key of subjectKeys) {
        const hasAnyStudentScore = students.some((stu) => {
          const val = scoreMap[stu.id]?.[key];
          return typeof val === 'number' && !Number.isNaN(val);
        });
        if (hasAnyStudentScore) count++;
      }
      return count;
    };

    const hasAnyCompProgress = (
      compKeys: string[],
      scoreMap: ScoreMap,
      rubricMap: CompetencyRubricMap
    ) => {
      if (students.length === 0) return false;
      return students.some((stu) =>
        compKeys.some((key) => {
          const val = scoreMap[stu.id]?.[key];
          if (typeof val === 'number' && !Number.isNaN(val)) return true;
          if (key === 'comp_skills') {
            return (
              evaluateCompetencyRubric('skills', rubricMap[stu.id]?.skills, val).status !==
              'not_started'
            );
          }
          if (key === 'comp_attitude') {
            return (
              evaluateCompetencyRubric('attitude', rubricMap[stu.id]?.attitude, val)
                .status !== 'not_started'
            );
          }
          return false;
        })
      );
    };

    const monthlyAcademicKeys = visibleMonthlySubjects
      .filter((s) => !COMPETENCY_SUBJECT_KEYS.has(s.key))
      .map((s) => s.key);
    const monthlyCompKeys = visibleMonthlySubjects
      .filter((s) => COMPETENCY_SUBJECT_KEYS.has(s.key))
      .map((s) => s.key);
    const semExamKeys = visibleExamSubjects.map((s) => s.key);
    const semCompKeys = visibleCompSubjects.map((s) => s.key);

    const sem1ActiveScores = settings.semester === 1 ? semesterScores : semester1Scores;
    const sem1ActiveRubrics =
      settings.semester === 1 ? semesterCompetencyRubrics : semester1CompetencyRubrics;
    const sem2ActiveScores = settings.semester === 2 ? semesterScores : semester2Scores;
    const sem2ActiveRubrics =
      settings.semester === 2 ? semesterCompetencyRubrics : semester2CompetencyRubrics;

    const monthlyEntered = countEnteredSubjects(monthlyAcademicKeys, monthlyScores);
    const sem1Entered = countEnteredSubjects(semExamKeys, sem1ActiveScores);
    const sem2Entered = countEnteredSubjects(semExamKeys, sem2ActiveScores);

    return {
      monthlyEntered,
      monthlyHasAny:
        monthlyEntered > 0 ||
        hasAnyCompProgress(monthlyCompKeys, monthlyScores, competencyRubrics),
      sem1Entered,
      sem1HasAny:
        sem1Entered > 0 ||
        hasAnyCompProgress(semCompKeys, sem1ActiveScores, sem1ActiveRubrics),
      sem2Entered,
      sem2HasAny:
        sem2Entered > 0 ||
        hasAnyCompProgress(semCompKeys, sem2ActiveScores, sem2ActiveRubrics),
    };
  }, [
    students,
    visibleMonthlySubjects,
    visibleExamSubjects,
    visibleCompSubjects,
    settings.semester,
    monthlyScores,
    competencyRubrics,
    semesterScores,
    semesterCompetencyRubrics,
    semester1Scores,
    semester1CompetencyRubrics,
    semester2Scores,
    semester2CompetencyRubrics,
  ]);

  const recentEntryItems = useMemo(() => {
    type EntryItem = {
      groupKey: string;
      subjectKey: string;
      label: string;
      entered: number;
      total: number;
    };
    const allAcademic: EntryItem[] = [];
    for (const grp of visibleMonthlyGroups) {
      if (grp.isCompetencyGroup) continue;
      for (const sub of grp.subjects) {
        let entered = 0;
        for (const stu of students) {
          const val = monthlyScores[stu.id]?.[sub.key];
          if (typeof val === 'number' && !Number.isNaN(val)) {
            entered++;
          }
        }
        const label =
          grp.subjects.length > 1 || !grp.standalone
            ? `${grp.label} > ${sub.label}`
            : grp.label;
        allAcademic.push({
          groupKey: grp.key,
          subjectKey: sub.key,
          label,
          entered,
          total: students.length,
        });
      }
    }

    const activeKey = activeMonthlySubject.key;
    const withScores = allAcademic.filter((item) => item.entered > 0);
    const selected: EntryItem[] = [];
    const seen = new Set<string>();

    const addItem = (item: EntryItem | undefined) => {
      if (!item || seen.has(item.subjectKey)) return;
      seen.add(item.subjectKey);
      selected.push(item);
    };

    const activeItem = allAcademic.find((item) => item.subjectKey === activeKey);
    if (activeItem && activeItem.entered > 0) {
      addItem(activeItem);
    }

    for (const item of withScores) {
      if (selected.length >= 4) break;
      addItem(item);
    }

    if (selected.length < 4 && activeItem) {
      addItem(activeItem);
    }
    if (selected.length < 4) {
      const representedGroups = new Set(selected.map((s) => s.groupKey));
      for (const item of allAcademic) {
        if (selected.length >= 4) break;
        if (!representedGroups.has(item.groupKey)) {
          representedGroups.add(item.groupKey);
          addItem(item);
        }
      }
    }
    for (const item of allAcademic) {
      if (selected.length >= 4) break;
      addItem(item);
    }

    return selected.slice(0, 4);
  }, [visibleMonthlyGroups, students, monthlyScores, activeMonthlySubject.key]);

  const rawClassName = settings.className?.trim() || '';
  const classDisplayLabel = rawClassName
    ? rawClassName.startsWith('ថ្នាក់')
      ? toKhmerDigits(rawClassName)
      : `ថ្នាក់ទី ${toKhmerDigits(rawClassName)}`
    : 'កំណត់ថ្នាក់';

  const activeMonthlySubjectTitle =
    activeMonthlyGroup.subjects.length > 1 ||
    (!activeMonthlyGroup.standalone && !activeMonthlyGroup.isCompetencyGroup)
      ? `${activeMonthlyGroup.label} > ${activeMonthlySubject.label}`
      : activeMonthlyGroup.label;

  // Open Month Picker modal
  const openMonthPickerModal = () => {
    if (scopeMode === 'monthly') {
      setDraftMonthlySelection({
        month: activeMonthlyMonth,
        year: activeMonthlyYear,
      });
      setDraftYear(activeMonthlyYear);
    } else {
      setDraftSemesterMonths([...selectedSemesterMonths]);
      const initialSemYear =
        selectedSemesterMonths.length > 0
          ? getCalendarYearForAcademicMonth(
              settings.academicYear,
              selectedSemesterMonths[0],
              settings.year
            )
          : parseAcademicYear(settings.academicYear, settings.year).startYear;
      setDraftYear(initialSemYear);
    }
    setShowMonthModal(true);
  };

  const handleConfirmMonthModal = () => {
    if (scopeMode === 'monthly') {
      onChangeMonthYear(draftMonthlySelection.month, draftMonthlySelection.year);
    } else {
      const targetMonths = draftSemesterMonths.length > 0 ? draftSemesterMonths : selectedSemesterMonths;
      const currentSet = new Set(selectedSemesterMonths);
      const targetSet = new Set(targetMonths);
      for (const m of KHMER_MONTHS) {
        if (currentSet.has(m.value) !== targetSet.has(m.value)) {
          onToggleSemesterMonth(settings.semester, m.value);
        }
      }
    }
    setShowMonthModal(false);
  };

  // Open Subject Picker modal
  const openSubjectPickerModal = () => {
    if (scopeMode === 'monthly') {
      setDraftMonthlyGroupKey(activeMonthlyGroup.key);
      setDraftMonthlySubjectKey(activeMonthlySubject.key);
    } else {
      setDraftSemesterSubKey(selectedSemesterSubKey);
    }
    setShowSubjectModal(true);
  };

  const handleConfirmSubjectModal = () => {
    if (scopeMode === 'monthly') {
      setSelectedMonthlyGroupKey(draftMonthlyGroupKey);
      setSelectedMonthlySubjectKey(draftMonthlySubjectKey);
    } else {
      setSelectedSemesterSubKey(draftSemesterSubKey);
    }
    setShowSubjectModal(false);
  };

  // Draft helpers inside Subject Modal
  const draftMonthlyGroup =
    visibleMonthlyGroups.find((g) => g.key === draftMonthlyGroupKey) ||
    visibleMonthlyGroups[0] ||
    resolvedMonthlyGroups[0];
  const draftMonthlyHasSubList =
    draftMonthlyGroup.subjects.length > 1 ||
    (!draftMonthlyGroup.standalone && !draftMonthlyGroup.isCompetencyGroup);

  const isDraftSemAnnualComp = isSem2 && draftSemesterSubKey.startsWith('annual_comp_');
  const isDraftSemCompGroup =
    !isDraftSemAnnualComp && COMPETENCY_SUBJECT_KEYS.has(draftSemesterSubKey);

  const ringRadius = 16;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference * (1 - Math.min(100, Math.max(0, progressStats.pct)) / 100);

  const getExamStatusLabel = (
    entered: number,
    total: number,
    hasAny: boolean
  ) => {
    if (total > 0 && entered >= total) return 'រួចរាល់';
    if (hasAny) return 'កំពុងដំណើរការ';
    return 'មិនទាន់ចាប់ផ្តើម';
  };

  const controlCardJsx = (
    <div className="w-full min-w-0 surface-card rounded-2xl p-3.5 sm:p-4 space-y-3">
      {/* Month / Semester Months Picker Trigger */}
      <div className="space-y-1.5">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {scopeMode === 'monthly'
            ? 'ជ្រើសរើសខែ'
            : `ខែដែលត្រូវគិតមធ្យមសម្រាប់${semesterShortLabel}`}
        </div>

        {scopeMode === 'monthly' ? (
          <button
            type="button"
            onClick={openMonthPickerModal}
            aria-label="ជ្រើសរើសខែបញ្ចូលពិន្ទុ"
            className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/90 hover:border-blue-300 dark:hover:border-blue-600 transition-colors flex items-center justify-between gap-2.5 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Calendar className="w-4.5 h-4.5 text-rose-500 shrink-0" />
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                ប្រឡងខែ{monthlyMonthLabel}{' '}
                <span className="font-semibold text-slate-400 dark:text-slate-500">
                  ({toKhmerDigits(activeMonthlyYear)})
                </span>
              </span>
            </span>
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        ) : (
          <button
            type="button"
            onClick={openMonthPickerModal}
            aria-label={`ជ្រើសរើសខែដែលត្រូវគិតមធ្យមសម្រាប់${semesterShortLabel}`}
            className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/90 hover:border-blue-300 dark:hover:border-blue-600 transition-colors flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
              <Calendar className="w-4.5 h-4.5 text-rose-500 shrink-0" />
              <span className="text-xs sm:text-sm truncate">
                {selectedSemesterMonths.length > 0 ? (
                  selectedSemesterMonths.map((m, i) => {
                    const lbl = KHMER_MONTHS.find((km) => km.value === m)?.label;
                    if (!lbl) return null;
                    const calYear = getCalendarYearForAcademicMonth(
                      settings.academicYear,
                      m,
                      settings.year
                    );
                    return (
                      <React.Fragment key={m}>
                        {i > 0 && (
                          <span className="mx-1.5 text-slate-400 dark:text-slate-500">·</span>
                        )}
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          {lbl}
                        </span>{' '}
                        <span className="font-mono-num text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {calYear}
                        </span>
                      </React.Fragment>
                    );
                  })
                ) : (
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                    សូមជ្រើសរើសយ៉ាងតិច ១ ខែ
                  </span>
                )}
              </span>
            </span>
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        )}
      </div>

      {/* Subject Picker Trigger & Circular Progress Ring + Min/Max Tiles */}
      {entryMode === 'bySubject' && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              ជ្រើសរើសមុខវិជ្ជា
            </div>
            <button
              type="button"
              onClick={openSubjectPickerModal}
              aria-label="ជ្រើសរើសមុខវិជ្ជា"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50/45 dark:bg-blue-950/35 hover:border-blue-400 dark:hover:border-blue-600 transition-colors flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              {(() => {
                const activeIconKey =
                  scopeMode === 'monthly'
                    ? activeMonthlySubject.key
                    : isAnnualCompSelected || isSemesterCompGroupSelected
                    ? activeSemesterCompSubject.key
                    : activeSemesterExamSubject.key;
                const { Icon: ActiveSubjectIcon, colorClass } =
                  getSubjectIconMeta(activeIconKey);
                return (
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ActiveSubjectIcon
                      className={`w-4.5 h-4.5 shrink-0 ${colorClass}`}
                    />
                    <span className="text-xs sm:text-sm truncate">
                      {scopeMode === 'monthly' ? (
                        <>
                          <span className="font-bold text-blue-700 dark:text-blue-300">
                            {activeMonthlySubjectTitle}
                          </span>{' '}
                          <span className="text-slate-500 dark:text-slate-400 font-medium">
                            (ខែ{monthlyMonthLabel} {toKhmerDigits(activeMonthlyYear)})
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="font-bold text-blue-700 dark:text-blue-300">
                            {isAnnualCompSelected || isSemesterCompGroupSelected
                              ? activeSemesterCompSubject.label
                              : activeSemesterExamSubject.label}
                          </span>{' '}
                          <span className="text-slate-500 dark:text-slate-400 font-medium">
                            ({isAnnualCompSelected ? 'ប្រចាំឆ្នាំ' : semesterSpacedLabel})
                          </span>
                        </>
                      )}
                    </span>
                  </span>
                );
              })()}
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>

          {/* Circular Progress Ring + Min/Max Tiles */}
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <svg
                width="44"
                height="44"
                viewBox="0 0 40 40"
                className="shrink-0 -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="20"
                  cy="20"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="4"
                  className="stroke-slate-200 dark:stroke-slate-700"
                />
                <circle
                  cx="20"
                  cy="20"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="stroke-blue-600 dark:stroke-blue-400 transition-all duration-300"
                />
              </svg>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight">
                  បានបញ្ចូល
                </div>
                <div className="text-base font-bold font-mono-num tabular-nums text-slate-900 dark:text-slate-100 leading-tight mt-0.5">
                  {progressStats.enteredCount}{' '}
                  <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                    / {students.length}
                  </span>
                </div>
              </div>
            </div>

            {progressStats.isKnowledge ? (
              <div className="rounded-xl bg-blue-50 dark:bg-blue-950/50 px-3 py-1.5 text-center shrink-0">
                <div className="text-[10px] font-medium text-blue-700 dark:text-blue-300">
                  បានដាក់ 80%
                </div>
                <div className="text-sm font-bold font-mono-num tabular-nums text-blue-800 dark:text-blue-200">
                  {progressStats.enteredCount} នាក់
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <div className="rounded-xl bg-slate-100/90 dark:bg-slate-800/90 px-3 py-1.5 min-w-[68px] text-center">
                  <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    ទាបបំផុត
                  </div>
                  <div className="text-sm font-bold font-mono-num tabular-nums text-slate-900 dark:text-slate-100">
                    {progressStats.minDisplay}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 px-3 py-1.5 min-w-[68px] text-center">
                  <div className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                    ខ្ពស់បំផុត
                  </div>
                  <div className="text-sm font-bold font-mono-num tabular-nums text-emerald-700 dark:text-emerald-300">
                    {progressStats.maxDisplay}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const entryModeBarJsx = (
    <div
      role="group"
      aria-label="របៀបបញ្ចូលពិន្ទុ"
      className="grid grid-cols-3 gap-2"
    >
      <button
        type="button"
        onClick={() => setEntryMode('bySubject')}
        className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer ${
          entryMode === 'bySubject'
            ? 'bg-[#0c2352] dark:bg-[#163b82] text-white border-[#0c2352] dark:border-blue-400/70 shadow-sm'
            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
        }`}
      >
        តាមមុខវិជ្ជា
      </button>

      <button
        type="button"
        onClick={() => setEntryMode('byStudent')}
        className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer ${
          entryMode === 'byStudent'
            ? 'bg-[#0c2352] dark:bg-[#163b82] text-white border-[#0c2352] dark:border-blue-400/70 shadow-sm'
            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
        }`}
      >
        តាមសិស្ស
      </button>

      <button
        type="button"
        onClick={() => setEntryMode('sheet')}
        className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer ${
          entryMode === 'sheet'
            ? 'bg-[#0c2352] dark:bg-[#163b82] text-white border-[#0c2352] dark:border-blue-400/70 shadow-sm'
            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
        }`}
      >
        តារាង Sheet
      </button>
    </div>
  );

  const embeddedContentJsx =
    scopeMode === 'monthly' ? (
      <MonthlyScoresTab
        embedded
        controlledEntryMode={entryMode}
        controlledGroupKey={activeMonthlyGroup.key}
        controlledSubjectKey={activeMonthlySubject.key}
        onSelectGroupKey={setSelectedMonthlyGroupKey}
        onSelectSubjectKey={setSelectedMonthlySubjectKey}
        openManageColumnsRequest={monthlyManageColsReq}
        openEditLabelsRequest={monthlyEditLabelsReq}
        settings={settings}
        students={students}
        studentPhotos={studentPhotos}
        monthlyScores={monthlyScores}
        competencyRubrics={competencyRubrics}
        remarks={remarks}
        onChangeScore={onChangeMonthlyScore}
        onToggleAllKnowledge={onToggleAllMonthlyKnowledge}
        onSaveCompetencyRubric={onSaveMonthlyCompetencyRubric}
        onChangeRemark={onChangeRemark}
        onChangeMonthYear={onChangeMonthYear}
        onChangeCustomSubjectLabels={onChangeCustomSubjectLabels}
        onChangeHiddenMonthlySubjects={onChangeHiddenMonthlySubjects}
        onClearMonthlySubjectColumn={onClearMonthlySubjectColumn}
        autoSaveState={autoSaveState}
      />
    ) : (
      <SemesterResultsTab
        embedded
        controlledEntryMode={entryMode}
        controlledSubKey={selectedSemesterSubKey}
        onSelectSubKey={setSelectedSemesterSubKey}
        openManageColumnsRequest={semesterManageColsReq}
        openEditLabelsRequest={semesterEditLabelsReq}
        settings={settings}
        students={students}
        studentPhotos={studentPhotos}
        monthlyScoresByMonth={monthlyScoresByMonth}
        semesterScores={semesterScores}
        competencyRubrics={semesterCompetencyRubrics}
        domainGrades={domainGrades}
        semester1Scores={semester1Scores}
        annualScores={annualScores}
        annualCompetencyRubrics={annualCompetencyRubrics}
        annualDomainGrades={annualDomainGrades}
        remarks={remarks}
        onChangeSemester={onChangeSemester}
        onToggleSemesterMonth={onToggleSemesterMonth}
        onChangeSemesterScore={onChangeSemesterScore}
        onToggleAllSemesterKnowledge={onToggleAllSemesterKnowledge}
        onSaveSemesterCompetencyRubric={onSaveSemesterCompetencyRubric}
        onChangeDomainGrade={onChangeDomainGrade}
        onChangeAnnualScore={onChangeAnnualScore}
        onToggleAllAnnualKnowledge={onToggleAllAnnualKnowledge}
        onSaveAnnualCompetencyRubric={onSaveAnnualCompetencyRubric}
        onChangeAnnualDomainGrade={onChangeAnnualDomainGrade}
        onChangeRemark={onChangeRemark}
        onChangeCustomSemesterSubjectLabels={onChangeCustomSemesterSubjectLabels}
        onChangeHiddenSemesterSubjects={onChangeHiddenSemesterSubjects}
        onClearSemesterSubjectColumn={onClearSemesterSubjectColumn}
        onChangeHiddenAnnualCompetencies={onChangeHiddenAnnualCompetencies}
        onClearAnnualSubjectColumn={onClearAnnualSubjectColumn}
        autoSaveState={autoSaveState}
      />
    );

  const overviewCards = [
    {
      id: 'monthly' as const,
      title: 'ប្រឡងប្រចាំខែ',
      subtitle: `ខែ${monthlyMonthLabel} ${activeMonthlyYear} · ${activeMonthlySubjectTitle}`,
      subjectInfo: `${visibleMonthlyAcademicCount} មុខវិជ្ជា${
        hasVisibleMonthlyComp ? ' + សម្បទាទាំង3' : ''
      }`,
      entered: overviewCardStats.monthlyEntered,
      total: visibleMonthlyAcademicCount,
      hasAny: overviewCardStats.monthlyHasAny,
      gradientClass:
        'bg-gradient-to-br from-[#1d54d4] via-[#2674eb] to-[#41a4f6] shadow-lg shadow-blue-600/20',
      Icon: Calendar,
      onClick: () => {
        onChangeScopeMode('monthly');
        setViewMode('detail');
      },
    },
    {
      id: 'sem1' as const,
      title: 'ប្រឡងឆមាសទី១',
      subtitle: 'គិតមធ្យមពីពិន្ទុប្រចាំខែ + ប្រឡងឆមាស',
      subjectInfo: `${visibleExamSubjects.length} មុខវិជ្ជា${
        visibleCompSubjects.length > 0 ? ' + សម្បទាទាំង3' : ''
      }`,
      entered: overviewCardStats.sem1Entered,
      total: visibleExamSubjects.length,
      hasAny: overviewCardStats.sem1HasAny,
      gradientClass:
        'bg-gradient-to-br from-[#0d6e55] via-[#10896b] to-[#28bd99] shadow-lg shadow-emerald-700/20',
      Icon: Award,
      onClick: () => {
        onChangeScopeMode('semester');
        if (settings.semester !== 1) onChangeSemester(1);
        setViewMode('detail');
      },
    },
    {
      id: 'sem2' as const,
      title: 'ប្រឡងឆមាសទី២',
      subtitle: 'គិតមធ្យមពីពិន្ទុប្រចាំខែ + ប្រឡងឆមាស',
      subjectInfo: `${visibleExamSubjects.length} មុខវិជ្ជា${
        visibleCompSubjects.length > 0 ? ' + សម្បទាទាំង3' : ''
      }`,
      entered: overviewCardStats.sem2Entered,
      total: visibleExamSubjects.length,
      hasAny: overviewCardStats.sem2HasAny,
      gradientClass:
        'bg-gradient-to-br from-[#b45309] via-[#e06a14] to-[#f7a022] shadow-lg shadow-orange-600/20',
      Icon: Award,
      onClick: () => {
        onChangeScopeMode('semester');
        if (settings.semester !== 2) onChangeSemester(2);
        setViewMode('detail');
      },
    },
  ];

  const activeDetailTitle =
    scopeMode === 'monthly'
      ? 'ប្រឡងប្រចាំខែ'
      : settings.semester === 1
      ? 'ប្រឡងឆមាសទី១'
      : 'ប្រឡងឆមាសទី២';

  return (
    <div className="w-full min-w-0 space-y-4">
      {viewMode === 'overview' ? (
        <div className="space-y-4 lg:space-y-5">
          {/* Mobile Page Heading matching mobile screenshot */}
          <div className="lg:hidden space-y-0.5 px-0.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-snug">
              ស្រង់ពិន្ទុ
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {classDisplayLabel} · ឆ្នាំសិក្សា {settings.academicYear}
            </p>
          </div>

          <p className="lg:hidden text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 px-0.5">
            ជ្រើសរើសប្រភេទប្រឡង ដើម្បីចាប់ផ្តើមបញ្ចូលពិន្ទុ
          </p>

          {/* Desktop Overview Heading matching desktop screenshot */}
          <div className="hidden lg:block space-y-1 px-0.5">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-snug">
              ស្រង់ពិន្ទុ
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {classDisplayLabel} · ជ្រើសរើសប្រភេទប្រឡង ដើម្បីចាប់ផ្តើមបញ្ចូលពិន្ទុ
            </p>
          </div>

          {/* 3 Vibrant Exam Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 lg:gap-5">
            {overviewCards.map((card) => {
              const IconComp = card.Icon;
              const pct =
                card.total > 0
                  ? Math.min(100, Math.round((card.entered / card.total) * 100))
                  : 0;
              const statusLabel = getExamStatusLabel(
                card.entered,
                card.total,
                card.hasAny
              );
              const isStarted = card.hasAny;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={card.onClick}
                  className={`group w-full text-left rounded-3xl p-4 sm:p-5 lg:p-6 lg:min-h-[214px] text-white relative overflow-hidden flex flex-col justify-between transition-all hover:brightness-[1.03] active:scale-[0.99] cursor-pointer ${card.gradientClass}`}
                >
                  {/* Subtle decorative top-right radial arc on desktop */}
                  <span
                    aria-hidden="true"
                    className="hidden lg:block pointer-events-none absolute -top-12 -right-10 w-44 h-44 rounded-full bg-white/10"
                  />

                  {/* Mobile Card Layout (< lg) */}
                  <div className="lg:hidden flex flex-col justify-between gap-4 w-full">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-12 h-12 rounded-2xl bg-white/18 border border-white/25 flex items-center justify-center shrink-0 backdrop-blur-xs">
                          <IconComp className="w-6 h-6 text-white" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-lg sm:text-xl font-bold leading-snug truncate">
                            {card.title}
                          </div>
                          <div className="text-xs text-white/90 mt-0.5 truncate">
                            {card.subtitle}
                          </div>
                        </div>
                      </div>

                      <span className="w-9 h-9 rounded-full bg-white text-slate-900 flex items-center justify-center shrink-0 shadow-sm transition-transform group-hover:translate-x-0.5">
                        <ChevronRight className="w-4.5 h-4.5" />
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                              isStarted
                                ? 'bg-white text-emerald-700 shadow-xs'
                                : 'bg-white/20 text-white border border-white/20'
                            }`}
                          >
                            {statusLabel}
                          </span>
                          <span className="text-xs font-medium text-white/95 truncate">
                            {card.subjectInfo}
                          </span>
                        </div>
                        <span className="text-sm font-bold font-mono-num tabular-nums text-white shrink-0">
                          {card.entered}/{card.total}
                        </span>
                      </div>

                      <div className="relative h-1.5 w-full rounded-full bg-white/25">
                        <div
                          className="h-full rounded-full bg-white transition-all duration-300 relative"
                          style={{ width: `${pct}%` }}
                        >
                          <span className="absolute -right-0.5 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-xs" />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Desktop Card Layout (lg+) matching desktop screenshot */}
                  <div className="hidden lg:flex flex-col justify-between gap-5 h-full w-full relative z-10">
                    <div className="flex items-start justify-between gap-3">
                      <div className="w-12 h-12 rounded-2xl bg-white/18 border border-white/25 flex items-center justify-center shrink-0 backdrop-blur-xs">
                        <IconComp className="w-6 h-6 text-white" />
                      </div>
                      <span
                        className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold shrink-0 ${
                          isStarted
                            ? 'bg-white/95 text-emerald-700 shadow-xs'
                            : 'bg-white/20 text-white border border-white/25'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <div className="text-[22px] font-bold leading-snug truncate">
                        {card.title}
                      </div>
                      <div className="text-xs text-white/90 mt-1 truncate">
                        {card.subtitle}
                      </div>
                    </div>

                    <div className="flex items-end justify-between gap-4 pt-1">
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs text-white/95">
                          <span className="font-medium truncate">
                            {card.subjectInfo}
                          </span>
                          <span className="font-bold font-mono-num tabular-nums shrink-0">
                            {card.entered}/{card.total}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-white/25 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-white transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <span className="inline-flex items-center gap-1 bg-white group-hover:bg-slate-50 text-slate-900 font-bold text-xs px-3.5 py-2.5 rounded-xl shadow-sm transition-colors whitespace-nowrap shrink-0">
                        <span>បញ្ចូលពិន្ទុ</span>
                        <ChevronRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Desktop Recent Subject Entries Card ("ការបញ្ចូលចុងក្រោយ") */}
          {recentEntryItems.length > 0 && (
            <div className="hidden lg:block surface-card rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  ការបញ្ចូលចុងក្រោយ
                </h3>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  ប្រចាំខែ · ខែ{monthlyMonthLabel} {activeMonthlyYear}
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentEntryItems.map((item) => {
                  const pct =
                    item.total > 0
                      ? Math.min(100, Math.round((item.entered / item.total) * 100))
                      : 0;
                  const isComplete = item.total > 0 && item.entered >= item.total;
                  return (
                    <button
                      key={item.subjectKey}
                      type="button"
                      onClick={() => {
                        setSelectedMonthlyGroupKey(item.groupKey);
                        setSelectedMonthlySubjectKey(item.subjectKey);
                        onChangeScopeMode('monthly');
                        setEntryMode('bySubject');
                        setViewMode('detail');
                      }}
                      className="w-full px-5 py-3.5 grid grid-cols-[minmax(200px,280px)_minmax(0,1fr)_auto] items-center gap-5 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer group"
                    >
                      <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                        {item.label}
                      </span>

                      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isComplete
                              ? 'bg-emerald-600 dark:bg-emerald-500'
                              : 'bg-blue-600 dark:bg-blue-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="flex items-center gap-6 shrink-0">
                        <span className="text-xs font-bold font-mono-num tabular-nums text-slate-900 dark:text-slate-100 min-w-[42px] text-right">
                          {item.entered}/{item.total}
                        </span>
                        <span className="text-xs font-bold text-blue-600 dark:text-blue-400 group-hover:text-blue-700 dark:group-hover:text-blue-300 inline-flex items-center gap-0.5 whitespace-nowrap">
                          <span>បន្ត</span>
                          <ChevronRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Annual Average Auto-Calculation Info Box */}
          <div className="rounded-2xl bg-blue-50/90 dark:bg-blue-950/35 border border-blue-200/75 dark:border-blue-800/60 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-blue-900 dark:text-blue-200">
            <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">
              ពិន្ទុប្រចាំឆ្នាំនឹងគណនាស្វ័យប្រវត្តិ ពេលបញ្ចូលគ្រប់ឆមាសទាំងពីរ
            </span>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Detail Sub-Header with Back Button & Download Action */}
          <div className="flex items-center justify-between gap-3 px-0.5">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setViewMode('overview')}
                aria-label="ត្រឡប់ទៅជ្រើសរើសប្រភេទប្រឡង"
                className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-xs flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
                  {activeDetailTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {classDisplayLabel} · {settings.academicYear}
                </p>
              </div>
            </div>

            {onDownloadReport && (
              <>
                <button
                  type="button"
                  onClick={onDownloadReport}
                  aria-label="ទាញយក ឬផ្ញើទៅ Telegram"
                  title="ទាញយក"
                  className="lg:hidden w-10 h-10 rounded-xl bg-[#0c2352] hover:bg-[#133273] text-white shadow-sm flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <Download className="w-4.5 h-4.5" />
                </button>

                <button
                  type="button"
                  onClick={onDownloadReport}
                  aria-label="ទាញយក ឬផ្ញើទៅ Telegram"
                  title="ទាញយក"
                  className="hidden lg:inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-300 text-xs font-bold shadow-xs transition-colors shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>ទាញយក</span>
                </button>
              </>
            )}
          </div>

          {/* Mobile Controls (< lg): Preserved exact mobile flow */}
          <div className="lg:hidden space-y-3.5">
            {controlCardJsx}
            {entryModeBarJsx}
          </div>

          {/* Desktop Top Control Bar (lg+): Horizontal pickers + segmented mode tabs */}
          <div className="hidden lg:flex items-end justify-between gap-4 surface-card rounded-2xl px-4 py-3.5">
            <div
              className={
                entryMode === 'bySubject'
                  ? 'grid grid-cols-2 gap-3 min-w-0 flex-1 max-w-[680px]'
                  : 'w-full max-w-[334px]'
              }
            >
              {/* Month Picker */}
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mb-1 truncate">
                  {scopeMode === 'monthly'
                    ? 'ជ្រើសរើសខែ'
                    : `ខែគិតមធ្យមសម្រាប់${semesterShortLabel}`}
                </div>

                {scopeMode === 'monthly' ? (
                  <button
                    type="button"
                    onClick={openMonthPickerModal}
                    aria-label="ជ្រើសរើសខែបញ្ចូលពិន្ទុ"
                    className="w-full h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/90 hover:border-blue-300 dark:hover:border-blue-600 transition-colors flex items-center justify-between gap-2.5 cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Calendar className="w-4 h-4 text-rose-500 shrink-0" />
                      <span className="text-xs xl:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        ប្រឡងខែ{monthlyMonthLabel}{' '}
                        <span className="font-semibold text-slate-400 dark:text-slate-500">
                          ({toKhmerDigits(activeMonthlyYear)})
                        </span>
                      </span>
                    </span>
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={openMonthPickerModal}
                    aria-label={`ជ្រើសរើសខែដែលត្រូវគិតមធ្យមសម្រាប់${semesterShortLabel}`}
                    className="w-full h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/90 hover:border-blue-300 dark:hover:border-blue-600 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0 flex-1 text-left">
                      <Calendar className="w-4 h-4 text-rose-500 shrink-0" />
                      <span className="text-xs truncate">
                        {selectedSemesterMonths.length > 0 ? (
                          selectedSemesterMonths.map((m, i) => {
                            const lbl = KHMER_MONTHS.find((km) => km.value === m)?.label;
                            if (!lbl) return null;
                            const calYear = getCalendarYearForAcademicMonth(
                              settings.academicYear,
                              m,
                              settings.year
                            );
                            return (
                              <React.Fragment key={m}>
                                {i > 0 && (
                                  <span className="mx-1 text-slate-400 dark:text-slate-500">·</span>
                                )}
                                <span className="font-bold text-slate-900 dark:text-slate-100">
                                  {lbl}
                                </span>{' '}
                                <span className="font-mono-num text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                  {calYear}
                                </span>
                              </React.Fragment>
                            );
                          })
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">
                            សូមជ្រើសរើសយ៉ាងតិច ១ ខែ
                          </span>
                        )}
                      </span>
                    </span>
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                )}
              </div>

              {/* Subject Picker (shown in bySubject mode) */}
              {entryMode === 'bySubject' && (
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mb-1 truncate">
                    ជ្រើសរើសមុខវិជ្ជា
                  </div>
                  <button
                    type="button"
                    onClick={openSubjectPickerModal}
                    aria-label="ជ្រើសរើសមុខវិជ្ជា"
                    className="w-full h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/90 hover:border-blue-300 dark:hover:border-blue-600 transition-colors flex items-center justify-between gap-2.5 text-left cursor-pointer"
                  >
                    {(() => {
                      const activeIconKey =
                        scopeMode === 'monthly'
                          ? activeMonthlySubject.key
                          : isAnnualCompSelected || isSemesterCompGroupSelected
                          ? activeSemesterCompSubject.key
                          : activeSemesterExamSubject.key;
                      const { Icon: ActiveSubjectIcon, colorClass } =
                        getSubjectIconMeta(activeIconKey);
                      const desktopSubjectLabel =
                        scopeMode === 'monthly'
                          ? activeMonthlyGroup.subjects.length > 1 ||
                            (!activeMonthlyGroup.standalone &&
                              !activeMonthlyGroup.isCompetencyGroup)
                            ? `${activeMonthlyGroup.label} › ${activeMonthlySubject.label}`
                            : activeMonthlyGroup.label
                          : isAnnualCompSelected || isSemesterCompGroupSelected
                          ? `${isAnnualCompSelected ? 'ប្រចាំឆ្នាំ' : 'សម្បទាទាំង៣'} › ${activeSemesterCompSubject.label}`
                          : activeSemesterExamSubject.label;

                      return (
                        <span className="flex items-center gap-2.5 min-w-0">
                          <ActiveSubjectIcon
                            className={`w-4 h-4 shrink-0 ${colorClass}`}
                          />
                          <span className="text-xs xl:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {desktopSubjectLabel}
                          </span>
                        </span>
                      );
                    })()}
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                </div>
              )}
            </div>

            {/* Segmented Mode Tabs */}
            <div
              role="group"
              aria-label="របៀបបញ្ចូលពិន្ទុ"
              className="bg-slate-100/90 dark:bg-slate-800/80 p-1 rounded-xl inline-flex items-center gap-1 shrink-0"
            >
              {(
                [
                  { key: 'bySubject', label: 'តាមមុខវិជ្ជា' },
                  { key: 'byStudent', label: 'តាមសិស្ស' },
                  { key: 'sheet', label: 'តារាង Sheet' },
                ] as const
              ).map(({ key, label }) => {
                const active = entryMode === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setEntryMode(key)}
                    className={`h-9 px-3.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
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
          </div>

          {/* Detail Workspace Grid (single mount of embeddedContentJsx + desktop right summary rail) */}
          <div
            className={
              entryMode === 'bySubject'
                ? 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_270px] xl:grid-cols-[minmax(0,1fr)_300px] gap-4 lg:gap-5 items-start'
                : 'w-full min-w-0'
            }
          >
            <div className="min-w-0">{embeddedContentJsx}</div>

            {entryMode === 'bySubject' && (
              <aside className="hidden lg:flex flex-col gap-4 lg:sticky lg:top-20">
                {/* Summary Card ("សង្ខេបពិន្ទុ") */}
                <div className="surface-card rounded-2xl p-4 space-y-3.5">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    សង្ខេបពិន្ទុ
                  </h3>

                  {progressStats.isKnowledge ? (
                    <div className="rounded-xl bg-blue-50/90 dark:bg-blue-950/45 px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-blue-700 dark:text-blue-300">
                        បានដាក់ 80%
                      </span>
                      <span className="text-base font-bold font-mono-num tabular-nums text-blue-800 dark:text-blue-200">
                        {progressStats.enteredCount} នាក់
                      </span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl bg-slate-100/90 dark:bg-slate-800/80 px-3 py-2.5">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          ទាបបំផុត
                        </div>
                        <div className="text-lg font-bold font-mono-num tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                          {progressStats.minDisplay}
                        </div>
                      </div>
                      <div className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/45 px-3 py-2.5">
                        <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                          ខ្ពស់បំផុត
                        </div>
                        <div className="text-lg font-bold font-mono-num tabular-nums text-emerald-700 dark:text-emerald-300 mt-0.5">
                          {progressStats.maxDisplay}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5 pt-0.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-500 dark:text-slate-400">
                        បានបញ្ចូល
                      </span>
                      <span className="font-bold font-mono-num tabular-nums text-slate-900 dark:text-slate-100">
                        {progressStats.enteredCount} / {students.length}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.max(0, progressStats.pct))}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Grade Distribution Card ("ការបែងចែកកម្រិត") */}
                <div className="surface-card rounded-2xl p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    ការបែងចែកកម្រិត
                  </h3>

                  <div className="space-y-2.5">
                    {gradeDistribution.map((item) => (
                      <div key={item.grade} className="flex items-center gap-3">
                        <span
                          className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${item.badgeCls}`}
                        >
                          {item.grade}
                        </span>
                        <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${item.barCls}`}
                            style={{ width: `${item.pct}%` }}
                          />
                        </div>
                        <span className="min-w-[18px] text-right text-xs font-bold font-mono-num tabular-nums text-slate-800 dark:text-slate-200">
                          {item.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </aside>
            )}
          </div>
        </div>
      )}

      {/* Month & Year Picker Bottom-Sheet Modal */}
      {showMonthModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={
            scopeMode === 'monthly'
              ? 'ជ្រើសរើសខែបញ្ចូលពិន្ទុ'
              : `ជ្រើសរើសខែដែលត្រូវគិតមធ្យមភាគសម្រាប់${semesterShortLabel}`
          }
          onClick={() => setShowMonthModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden p-5 space-y-4"
          >
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto -mt-1" />

            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                {scopeMode === 'monthly'
                  ? 'ជ្រើសរើសខែបញ្ចូលពិន្ទុ'
                  : `ជ្រើសរើសខែដែលត្រូវគិតមធ្យមភាគសម្រាប់${semesterShortLabel}`}
              </h3>
              <button
                type="button"
                onClick={() => setShowMonthModal(false)}
                aria-label="បិទ"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* Year Stepper */}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setDraftYear((y) => y - 1)}
                aria-label="ឆ្នាំមុន"
                className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4.5 h-4.5" />
              </button>
              <div className="text-base font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {draftYear}
              </div>
              <button
                type="button"
                onClick={() => setDraftYear((y) => y + 1)}
                aria-label="ឆ្នាំបន្ទាប់"
                className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* 3x4 Khmer Month Grid */}
            <div className="grid grid-cols-3 gap-2">
              {KHMER_MONTHS.map((m) => {
                const semesterMonthCalYear = getCalendarYearForAcademicMonth(
                  settings.academicYear,
                  m.value,
                  settings.year
                );
                const isSelected =
                  scopeMode === 'monthly'
                    ? draftMonthlySelection.month === m.value &&
                      draftMonthlySelection.year === draftYear
                    : draftSemesterMonths.includes(m.value) &&
                      semesterMonthCalYear === draftYear;
                return (
                  <button
                    key={m.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      if (scopeMode === 'monthly') {
                        setDraftMonthlySelection({ month: m.value, year: draftYear });
                      } else {
                        setDraftSemesterMonths((prev) => {
                          const exists = prev.includes(m.value);
                          if (exists) {
                            // Keep at least 1 month selected
                            return prev.length > 1
                              ? prev.filter((x) => x !== m.value)
                              : prev;
                          }
                          return [...prev, m.value];
                        });
                        if (semesterMonthCalYear !== draftYear) {
                          setDraftYear(semesterMonthCalYear);
                        }
                      }
                    }}
                    className={`min-h-[44px] px-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all active:scale-95 cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-600 font-bold shadow-xs'
                        : 'bg-white dark:bg-slate-800/90 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-500'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleConfirmMonthModal}
              className="btn-primary w-full min-h-[46px] rounded-xl text-sm font-bold cursor-pointer"
            >
              យល់ព្រម
            </button>
          </div>
        </div>
      )}

      {/* Subject Selection Bottom-Sheet Modal */}
      {showSubjectModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ជ្រើសរើសមុខវិជ្ជា"
          onClick={() => setShowSubjectModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[86vh] flex flex-col bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden"
          >
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />

            <div className="px-5 pt-4 pb-2 flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                ជ្រើសរើសមុខវិជ្ជា
              </h3>
              <button
                type="button"
                onClick={() => setShowSubjectModal(false)}
                aria-label="បិទ"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            <div className="overflow-y-auto px-5 py-3 space-y-4 flex-1">
              {scopeMode === 'monthly' ? (
                <>
                  {/* Monthly Subject Groups */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        មុខវិជ្ជា
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowSubjectModal(false);
                          setMonthlyManageColsReq((n) => n + 1);
                        }}
                        className="min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-500 flex items-center gap-1.5 cursor-pointer"
                      >
                        <EyeOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>
                          លាក់/បង្ហាញ
                          {monthlyHiddenCount > 0 ? `(${monthlyHiddenCount})` : ''}
                        </span>
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {visibleMonthlyGroups.map((grp) => {
                        const isActive = draftMonthlyGroup.key === grp.key;
                        const { Icon: GrpIcon, colorClass } = getSubjectIconMeta(grp.key);
                        return (
                          <button
                            key={grp.key}
                            type="button"
                            onClick={() => {
                              setDraftMonthlyGroupKey(grp.key);
                              if (grp.subjects[0]) {
                                setDraftMonthlySubjectKey(grp.subjects[0].key);
                              }
                            }}
                            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold border transition-all active:scale-95 whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                              isActive
                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-500'
                            }`}
                          >
                            <GrpIcon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isActive ? 'text-white' : colorClass
                              }`}
                            />
                            <span>{grp.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Monthly Sub-subjects */}
                  {draftMonthlyHasSubList && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          មុខវិជ្ជារង
                        </span>
                        {!draftMonthlyGroup.isCompetencyGroup && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedMonthlyGroupKey(draftMonthlyGroup.key);
                              if (draftMonthlyGroup.subjects[0]) {
                                setSelectedMonthlySubjectKey(
                                  draftMonthlyGroup.subjects.some(
                                    (s) => s.key === draftMonthlySubjectKey
                                  )
                                    ? draftMonthlySubjectKey
                                    : draftMonthlyGroup.subjects[0].key
                                );
                              }
                              setShowSubjectModal(false);
                              setMonthlyEditLabelsReq((n) => n + 1);
                            }}
                            className="min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-500 flex items-center gap-1.5 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                            <span>កែប្រែ</span>
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {draftMonthlyGroup.subjects.map((sub) => {
                          const isActive = draftMonthlySubjectKey === sub.key;
                          const { Icon: SubIcon, colorClass } = getSubjectIconMeta(sub.key);
                          return (
                            <button
                              key={sub.key}
                              type="button"
                              onClick={() => setDraftMonthlySubjectKey(sub.key)}
                              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border transition-all active:scale-95 whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                                isActive
                                  ? 'bg-[#0c2352] dark:bg-[#163b82] text-white border-[#0c2352] dark:border-blue-400/70 shadow-xs'
                                  : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-500'
                              }`}
                            >
                              <SubIcon
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isActive ? 'text-white' : colorClass
                                }`}
                              />
                              <span>{sub.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {/* Semester Exam Subjects + Competency Groups */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        មុខវិជ្ជា
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setShowSubjectModal(false);
                            setSemesterManageColsReq((n) => n + 1);
                          }}
                          className="min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-500 flex items-center gap-1.5 cursor-pointer"
                        >
                          <EyeOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span>
                            លាក់/បង្ហាញ
                            {semesterHiddenCount > 0 ? `(${semesterHiddenCount})` : ''}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowSubjectModal(false);
                            setSemesterEditLabelsReq((n) => n + 1);
                          }}
                          className="min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-500 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span>កែប្រែ</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {visibleExamSubjects.map((sub) => {
                        const isActive = draftSemesterSubKey === sub.key;
                        const { Icon: ExamIcon, colorClass } = getSubjectIconMeta(sub.key);
                        return (
                          <button
                            key={sub.key}
                            type="button"
                            onClick={() => setDraftSemesterSubKey(sub.key)}
                            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold border transition-all active:scale-95 whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                              isActive
                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-500'
                            }`}
                          >
                            <ExamIcon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isActive ? 'text-white' : colorClass
                              }`}
                            />
                            <span>{sub.label}</span>
                          </button>
                        );
                      })}

                      {visibleCompSubjects.length > 0 && (() => {
                        const { Icon: CompGrpIcon, colorClass } = getSubjectIconMeta('three_competencies');
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              if (!isDraftSemCompGroup) {
                                setDraftSemesterSubKey(visibleCompSubjects[0].key);
                              }
                            }}
                            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold border transition-all active:scale-95 whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                              isDraftSemCompGroup
                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-500'
                            }`}
                          >
                            <CompGrpIcon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isDraftSemCompGroup ? 'text-white' : colorClass
                              }`}
                            />
                            <span>សម្បទាទាំង៣</span>
                          </button>
                        );
                      })()}

                      {isSem2 && visibleAnnualCompSubjects.length > 0 && (() => {
                        const { Icon: AnnualIcon, colorClass } = getSubjectIconMeta('annual_comp');
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              if (!isDraftSemAnnualComp) {
                                setDraftSemesterSubKey(`annual_${visibleAnnualCompSubjects[0].key}`);
                              }
                            }}
                            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold border transition-all active:scale-95 whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                              isDraftSemAnnualComp
                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                : 'bg-blue-50/80 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border-blue-200 dark:border-blue-800/70 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                            }`}
                          >
                            <AnnualIcon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isDraftSemAnnualComp ? 'text-white' : colorClass
                              }`}
                            />
                            <span>ប្រចាំឆ្នាំ (សម្បទាទាំង៣)</span>
                          </button>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Semester Competencies Sub-subjects */}
                  {isDraftSemCompGroup && visibleCompSubjects.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        មុខវិជ្ជារង (សម្បទាទាំង៣)
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {visibleCompSubjects.map((sub) => {
                          const isActive = draftSemesterSubKey === sub.key;
                          const { Icon: CompIcon, colorClass } = getSubjectIconMeta(sub.key);
                          return (
                            <button
                              key={sub.key}
                              type="button"
                              onClick={() => setDraftSemesterSubKey(sub.key)}
                              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border transition-all active:scale-95 whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                                isActive
                                  ? 'bg-[#0c2352] dark:bg-[#163b82] text-white border-[#0c2352] dark:border-blue-400/70 shadow-xs'
                                  : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-500'
                              }`}
                            >
                              <CompIcon
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isActive ? 'text-white' : colorClass
                                }`}
                              />
                              <span>{sub.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {isDraftSemAnnualComp && visibleAnnualCompSubjects.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-blue-700 dark:text-blue-400">
                        មុខវិជ្ជារង (ប្រចាំឆ្នាំ — សម្បទាទាំង៣)
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {visibleAnnualCompSubjects.map((sub) => {
                          const annualKey = `annual_${sub.key}`;
                          const isActive = draftSemesterSubKey === annualKey;
                          const { Icon: CompIcon, colorClass } = getSubjectIconMeta(sub.key);
                          return (
                            <button
                              key={annualKey}
                              type="button"
                              onClick={() => setDraftSemesterSubKey(annualKey)}
                              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border transition-all active:scale-95 whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                                isActive
                                  ? 'bg-[#0c2352] dark:bg-[#163b82] text-white border-[#0c2352] dark:border-blue-400/70 shadow-xs'
                                  : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-500'
                              }`}
                            >
                              <CompIcon
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isActive ? 'text-white' : colorClass
                                }`}
                              />
                              <span>{sub.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="p-4 pt-2 border-t border-slate-100 dark:border-slate-800 shrink-0">
              <button
                type="button"
                onClick={handleConfirmSubjectModal}
                className="btn-primary w-full min-h-[46px] rounded-xl text-sm font-bold cursor-pointer"
              >
                យល់ព្រម
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
