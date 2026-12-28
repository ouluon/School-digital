import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Bell,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Info,
  Loader2,
  Mail,
  School,
  Send,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  SchoolRecord,
  TeacherDirectoryEntry,
  TeacherInvite,
} from '../services/adminPortal';
import {
  generateStudentRosterTemplateExcelBlob,
  parseStudentRosterFromExcel,
  triggerExcelDownload,
} from '../services/excelExport';
import {
  ResolvedClassStudent,
  SchoolClassRecord,
  SchoolTaskRecord,
  SchoolTaskTargetScope,
  SchoolTaskType,
  resolveTaskTargetTeachers,
} from '../services/principalPortal';
import { compressStudentPhoto } from '../services/studentPhotos';
import {
  ClassSettings,
  DEFAULT_ACADEMIC_YEAR,
  DEFAULT_SEMESTER_1_MONTHS,
  DEFAULT_SEMESTER_2_MONTHS,
  Gender,
  Student,
} from '../types/gradebook';
import { getAcademicYearOptions } from '../utils/calculations';
import { toKhmerDigits } from '../utils/khmerCalendar';
import { StudentAvatar } from './StudentAvatar';

const SHIFT_OPTIONS = [
  'វេនព្រឹក 07:00 - 11:00',
  'វេនរសៀល 13:00 - 17:00',
  'ពេញមួយថ្ងៃ 07:00 - 16:30',
];

// =========================================================
// 1. Add / Edit Class Modal
// =========================================================
export interface ClassFormModalProps {
  open: boolean;
  editingClass: SchoolClassRecord | null;
  teachers: TeacherDirectoryEntry[];
  defaultAcademicYear?: string;
  onClose: () => void;
  onSave: (payload: {
    name: string;
    gradeLevel: number;
    academicYear: string;
    shift: string;
    teacherUid: string;
    teacherName: string;
  }) => Promise<void>;
}

export const PrincipalClassFormModal: React.FC<ClassFormModalProps> = ({
  open,
  editingClass,
  teachers,
  defaultAcademicYear = DEFAULT_ACADEMIC_YEAR,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [gradeLevel, setGradeLevel] = useState(1);
  const [academicYear, setAcademicYear] = useState(defaultAcademicYear);
  const [shift, setShift] = useState(SHIFT_OPTIONS[0]);
  const [teacherUid, setTeacherUid] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (editingClass) {
      setName(editingClass.name);
      setGradeLevel(editingClass.gradeLevel);
      setAcademicYear(editingClass.academicYear || defaultAcademicYear);
      setShift(editingClass.shift || SHIFT_OPTIONS[0]);
      setTeacherUid(editingClass.teacherUid || '');
    } else {
      setName('');
      setGradeLevel(1);
      setAcademicYear(defaultAcademicYear);
      setShift(SHIFT_OPTIONS[0]);
      setTeacherUid('');
    }
  }, [open, editingClass, defaultAcademicYear]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, isSaving, onClose]);

  if (!open) return null;

  const yearOptions = getAcademicYearOptions(academicYear, new Date().getFullYear());
  const selectedTeacher = teachers.find((t) => t.uid === teacherUid) || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('សូមបញ្ចូលឈ្មោះថ្នាក់រៀន (ឧ. ថ្នាក់ទី ៤ (ខ))');
      return;
    }
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onSave({
        name: name.trim(),
        gradeLevel,
        academicYear,
        shift,
        teacherUid: selectedTeacher?.uid || '',
        teacherName: selectedTeacher?.displayName || '',
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចរក្សាទុកថ្នាក់រៀនបានទេ។');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 dark:bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] flex flex-col bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {editingClass ? 'កែព័ត៌មានថ្នាក់រៀន' : 'បន្ថែមថ្នាក់រៀនថ្មី'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              កំណត់ឈ្មោះថ្នាក់ កម្រិត វេនសិក្សា និងគ្រូបន្ទុកថ្នាក់
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="បិទ"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              ឈ្មោះថ្នាក់ *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ឧ. ថ្នាក់ទី ៤ (ខ)"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                កម្រិតថ្នាក់ *
              </label>
              <select
                value={gradeLevel}
                onChange={(e) => setGradeLevel(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {[1, 2, 3, 4, 5, 6].map((g) => (
                  <option key={g} value={g}>
                    ទី {toKhmerDigits(g)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                ឆ្នាំសិក្សា
              </label>
              <select
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              វេនសិក្សា
            </label>
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {SHIFT_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              គ្រូបន្ទុកថ្នាក់
            </label>
            <select
              value={teacherUid}
              onChange={(e) => setTeacherUid(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">មិនទាន់កំណត់គ្រូបន្ទុក</option>
              {teachers.map((t) => (
                <option key={t.uid} value={t.uid}>
                  {t.displayName} {t.className ? `(${t.className})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              បោះបង់
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{editingClass ? 'រក្សាទុក' : 'បន្ថែមថ្នាក់'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================================
// 2. Change Homeroom Teacher Modal (ប្តូរគ្រូបន្ទុក)
// =========================================================
export interface AssignTeacherModalProps {
  open: boolean;
  classRecord: SchoolClassRecord | null;
  teachers: TeacherDirectoryEntry[];
  onClose: () => void;
  onAssign: (teacherUid: string, teacherName: string) => Promise<void>;
}

export const PrincipalAssignTeacherModal: React.FC<AssignTeacherModalProps> = ({
  open,
  classRecord,
  teachers,
  onClose,
  onAssign,
}) => {
  const [selectedUid, setSelectedUid] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !classRecord) return;
    setSelectedUid(classRecord.teacherUid || '');
  }, [open, classRecord]);

  if (!open || !classRecord) return null;

  const handleConfirm = async () => {
    setSaving(true);
    try {
      const t = teachers.find((x) => x.uid === selectedUid);
      await onAssign(t?.uid || '', t?.displayName || '');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 dark:bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md max-h-[88vh] flex flex-col bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              ប្តូរគ្រូបន្ទុកថ្នាក់
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {classRecord.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          <button
            type="button"
            onClick={() => setSelectedUid('')}
            className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
              selectedUid === ''
                ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
              មិនទាន់កំណត់គ្រូបន្ទុក
            </span>
            <span
              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                selectedUid === ''
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-300 dark:border-slate-600'
              }`}
            >
              {selectedUid === '' && <Check className="w-3 h-3" />}
            </span>
          </button>

          {teachers.map((t) => {
            const active = selectedUid === t.uid;
            return (
              <button
                key={t.uid}
                type="button"
                onClick={() => setSelectedUid(t.uid)}
                className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {t.displayName}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {t.className ? `បច្ចុប្បន្ន៖ ${t.className}` : t.email}
                  </div>
                </div>
                <span
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    active
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-300 dark:border-slate-600'
                  }`}
                >
                  {active && <Check className="w-3 h-3" />}
                </span>
              </button>
            );
          })}
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            បោះបង់
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={saving}
            className="flex-1 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>រក្សាទុក</span>
          </button>
        </div>
      </div>
    </div>
  );
};

// =========================================================
// 3. Add / Edit Student Modal (បន្ថែមសិស្ស — PDF Page 2 Screen 2)
// =========================================================
export interface StudentFormModalProps {
  open: boolean;
  editingStudent: ResolvedClassStudent | null;
  defaultClassId: string;
  classes: SchoolClassRecord[];
  onClose: () => void;
  onSaveSingle: (payload: {
    classId: string;
    name: string;
    gender: Gender;
    dob: string;
    guardianName: string;
    guardianPhone: string;
    photoDataUrl: string;
  }) => Promise<void>;
  onImportExcel: (
    classId: string,
    students: Omit<Student, 'id'>[]
  ) => Promise<void>;
}

export const PrincipalStudentFormModal: React.FC<StudentFormModalProps> = ({
  open,
  editingStudent,
  defaultClassId,
  classes,
  onClose,
  onSaveSingle,
  onImportExcel,
}) => {
  const [mode, setMode] = useState<'single' | 'excel'>('single');
  const [classId, setClassId] = useState(defaultClassId);
  const [name, setName] = useState('');
  const [gender, setGender] = useState<Gender>('ស្រី');
  const [dob, setDob] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [excelPreview, setExcelPreview] = useState<Omit<Student, 'id'>[]>([]);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setExcelPreview([]);
    setMode('single');
    if (editingStudent) {
      setClassId(editingStudent.classId);
      setName(editingStudent.name);
      setGender(editingStudent.gender);
      setDob(editingStudent.dob || '');
      setGuardianName(editingStudent.guardianName || '');
      setGuardianPhone(editingStudent.guardianPhone || '');
      setPhotoDataUrl(editingStudent.photoDataUrl || '');
    } else {
      setClassId(defaultClassId || classes[0]?.id || '');
      setName('');
      setGender('ស្រី');
      setDob('');
      setGuardianName('');
      setGuardianPhone('');
      setPhotoDataUrl('');
    }
  }, [open, editingStudent, defaultClassId, classes]);

  if (!open) return null;

  const selectedClass = classes.find((c) => c.id === classId);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressStudentPhoto(file);
      setPhotoDataUrl(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចបង្ហាប់រូបថតបានទេ។');
    } finally {
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsImporting(true);
    setErrorMsg(null);
    try {
      const parsed = await parseStudentRosterFromExcel(file);
      if (parsed.students.length === 0) {
        setErrorMsg('រកមិនឃើញបញ្ជីឈ្មោះសិស្សនៅក្នុងឯកសារ Excel នេះទេ។');
      } else {
        setExcelPreview(parsed.students);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចអានឯកសារ Excel បានទេ។');
    } finally {
      setIsImporting(false);
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  const handleDownloadTemplate = async () => {
    const templateSettings: ClassSettings = {
      academicYear: selectedClass?.academicYear || DEFAULT_ACADEMIC_YEAR,
      className: selectedClass?.name || '',
      schoolName: '',
      teacherName: selectedClass?.teacherName || '',
      districtAdmin: '',
      educationOffice: '',
      schoolCluster: '',
      directorTitle: 'នាយកសាលា',
      directorName: '',
      maxScore: 10,
      month: new Date().getMonth() + 1,
      year: new Date().getFullYear(),
      semester: 1,
      semester1Months: DEFAULT_SEMESTER_1_MONTHS,
      semester2Months: DEFAULT_SEMESTER_2_MONTHS,
    };
    const blob = await generateStudentRosterTemplateExcelBlob({
      settings: templateSettings,
      students: [],
      remarks: {},
    });
    triggerExcelDownload(blob, 'គំរូ_បញ្ជីឈ្មោះសិស្ស.xlsx');
  };

  const handleSubmitSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classId) {
      setErrorMsg('សូមជ្រើសរើសថ្នាក់រៀនជាមុនសិន។');
      return;
    }
    if (!name.trim()) {
      setErrorMsg('សូមបញ្ចូលឈ្មោះពេញរបស់សិស្ស។');
      return;
    }
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onSaveSingle({
        classId,
        name: name.trim(),
        gender,
        dob: dob.trim(),
        guardianName: guardianName.trim(),
        guardianPhone: guardianPhone.trim(),
        photoDataUrl,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចរក្សាទុកសិស្សបានទេ។');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmExcelImport = async () => {
    if (!classId || excelPreview.length === 0) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onImportExcel(classId, excelPreview);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចនាំចូលសិស្សបានទេ។');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 dark:bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-lg max-h-[94vh] flex flex-col bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        {/* Top bar */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="ត្រឡប់ក្រោយ"
            className="w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ChevronLeft className="w-4.5 h-4.5" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {editingStudent ? 'កែព័ត៌មានសិស្ស' : 'បន្ថែមសិស្ស'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {selectedClass?.name || 'ជ្រើសរើសថ្នាក់'}
            </p>
          </div>
        </div>

        {/* Segmented Toggle (Single vs Excel Import) */}
        {!editingStudent && (
          <div className="px-5 pt-3.5 shrink-0">
            <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setMode('single');
                  setErrorMsg(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  mode === 'single'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                បន្ថែមម្នាក់
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('excel');
                  setErrorMsg(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  mode === 'excel'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                នាំចូលពី Excel
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5">
          {errorMsg && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          {mode === 'single' ? (
            <form id="principal-student-single-form" onSubmit={handleSubmitSingle} className="space-y-4">
              {/* Photo Upload Circle */}
              <div className="flex flex-col items-center">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="w-20 h-20 rounded-full border-2 border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden hover:border-blue-500 transition-colors cursor-pointer"
                  >
                    {photoDataUrl ? (
                      <img
                        src={photoDataUrl}
                        alt={name || 'រូបថតសិស្ស'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Users className="w-8 h-8 text-slate-400 dark:text-slate-500" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    aria-label="ជ្រើសរើសរូបថតសិស្ស"
                    className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-[#0F4C81] text-white border-2 border-white dark:border-slate-900 flex items-center justify-center shadow-xs cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </div>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-2">
                  រូបថតសិស្ស (មិនចាំបាច់)
                </span>
              </div>

              {/* Full Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  ឈ្មោះពេញ <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="ឧ. សុខ មករា"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {/* Gender + Birth Date */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    ភេទ <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700">
                    {(['ស្រី', 'ប្រុស'] as Gender[]).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGender(g)}
                        className={`min-h-[36px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          gender === g
                            ? 'bg-white dark:bg-slate-900 text-[#0F4C81] dark:text-blue-300 shadow-xs ring-1 ring-blue-500/30'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    ថ្ងៃកំណើត
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      placeholder="ថ្ងៃ/ខែ/ឆ្នាំ"
                      className="w-full min-h-[44px] pl-3 pr-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <Calendar className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* Class */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  ថ្នាក់ <span className="text-rose-500">*</span>
                </label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Guardian Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  ឈ្មោះអាណាព្យាបាល
                </label>
                <input
                  type="text"
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  placeholder="ឧ. សុខ សុភា"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {/* Guardian Phone */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  លេខទូរសព្ទអាណាព្យាបាល
                </label>
                <input
                  type="tel"
                  value={guardianPhone}
                  onChange={(e) => setGuardianPhone(e.target.value)}
                  placeholder="0xx xxx xxx"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  នាំចូលទៅក្នុងថ្នាក់ *
                </label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-4 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 text-center space-y-3">
                <FileSpreadsheet className="w-10 h-10 text-emerald-600 dark:text-emerald-400 mx-auto" />
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    ជ្រើសរើសឯកសារ Excel (.xlsx)
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    គាំទ្រតារាងឈ្មោះសិស្សស្តង់ដារ School Digital ឬទាញយកគំរូខាងក្រោម
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => excelInputRef.current?.click()}
                    disabled={isImporting}
                    className="min-h-[40px] px-4 rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
                  >
                    {isImporting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    <span>ជ្រើសរើសឯកសារ Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadTemplate()}
                    className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ទាញយកគំរូ</span>
                  </button>
                </div>
                <input
                  ref={excelInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleExcelFile}
                  className="hidden"
                />
              </div>

              {excelPreview.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                    <span>រកឃើញសិស្ស {toKhmerDigits(excelPreview.length)} នាក់</span>
                    <button
                      type="button"
                      onClick={() => setExcelPreview([])}
                      className="text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      សម្អាត
                    </button>
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {excelPreview.slice(0, 30).map((stu, idx) => (
                      <div
                        key={`${stu.name}-${idx}`}
                        className="px-3.5 py-2 flex items-center justify-between text-xs"
                      >
                        <span className="font-medium text-slate-800 dark:text-slate-100">
                          {idx + 1}. {stu.name}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {stu.gender}
                        </span>
                      </div>
                    ))}
                    {excelPreview.length > 30 && (
                      <div className="px-3.5 py-2 text-xs text-slate-500 text-center">
                        ... និង {toKhmerDigits(excelPreview.length - 30)} នាក់ទៀត
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
          >
            បោះបង់
          </button>
          {mode === 'single' ? (
            <button
              type="submit"
              form="principal-student-single-form"
              disabled={isSaving}
              className="flex-1 min-h-[44px] rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>រក្សាទុកសិស្ស</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleConfirmExcelImport()}
              disabled={isSaving || excelPreview.length === 0}
              className="flex-1 min-h-[44px] rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>នាំចូលសិស្ស ({toKhmerDigits(excelPreview.length)})</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// =========================================================
// 4. Transfer Student Modal (ផ្ទេរសិស្សទៅថ្នាក់ផ្សេង — PDF Page 2 Screen 3)
// =========================================================
export interface TransferStudentModalProps {
  open: boolean;
  student: ResolvedClassStudent | null;
  classes: SchoolClassRecord[];
  studentCountsByClass: Record<string, number>;
  onClose: () => void;
  onConfirmTransfer: (params: {
    student: ResolvedClassStudent;
    targetClass: SchoolClassRecord;
    carryHistory: boolean;
  }) => Promise<void>;
}

export const PrincipalTransferStudentModal: React.FC<TransferStudentModalProps> = ({
  open,
  student,
  classes,
  studentCountsByClass,
  onClose,
  onConfirmTransfer,
}) => {
  const destinationClasses = useMemo(
    () =>
      classes.filter(
        (c) => c.status === 'active' && (!student || c.id !== student.classId)
      ),
    [classes, student]
  );

  const [targetClassId, setTargetClassId] = useState('');
  const [carryHistory, setCarryHistory] = useState(true);
  const [isTransferring, setIsTransferring] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTargetClassId(destinationClasses[0]?.id || '');
    setCarryHistory(true);
  }, [open, destinationClasses]);

  if (!open || !student) return null;

  const targetClass =
    destinationClasses.find((c) => c.id === targetClassId) || null;

  const handleSubmit = async () => {
    if (!targetClass) return;
    setIsTransferring(true);
    try {
      await onConfirmTransfer({
        student,
        targetClass,
        carryHistory,
      });
      onClose();
    } finally {
      setIsTransferring(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 dark:bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            ផ្ទេរសិស្សទៅថ្នាក់ផ្សេង
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isTransferring}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Student Banner */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 flex items-center gap-3">
            <StudentAvatar
              name={student.name}
              gender={student.gender}
              photoUrl={student.photoDataUrl}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {student.name}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                ពី {student.className} → {targetClass?.name || '...'}
              </div>
            </div>
          </div>

          {/* Class Radio List */}
          <div>
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
              ជ្រើសរើសថ្នាក់ថ្មី
            </div>
            {destinationClasses.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 text-center">
                មិនទាន់មានថ្នាក់ផ្សេងទៀតសម្រាប់ផ្ទេរទេ។ សូមបង្កើតថ្នាក់ថ្មីជាមុនសិន។
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                {destinationClasses.map((cls) => {
                  const selected = cls.id === targetClassId;
                  const count = studentCountsByClass[cls.id] ?? 0;
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => setTargetClassId(cls.id)}
                      className={`w-full p-3 rounded-xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                        selected
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          selected
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {cls.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          គ្រូ {cls.teacherName || 'មិនទាន់កំណត់'} · {toKhmerDigits(count)} សិស្ស
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Carry history toggle */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                ផ្ទេរប្រវត្តិវត្តមាន និងពិន្ទុតាម
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                ប្រសិនបើបិទ ទិន្នន័យចាស់គាត់នៅក្នុង {student.className}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={carryHistory}
              onClick={() => setCarryHistory((v) => !v)}
              className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                carryHistory ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                  carryHistory ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Info notice */}
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
              សិស្សនឹងបាត់ពីបញ្ជី {student.className} ហើយបង្ហាញក្នុងថ្នាក់ថ្មីចាប់ពីថ្ងៃនេះ។
            </p>
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isTransferring}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            បោះបង់
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={isTransferring || !targetClass}
            className="flex-1 min-h-[44px] rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {isTransferring && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>ផ្ទេរសិស្ស</span>
          </button>
        </div>
      </div>
    </div>
  );
};

// =========================================================
// 5. Remove / Archive Student Modal (លុបសិស្សចេញពីថ្នាក់? — PDF Page 3 Screen 3)
// =========================================================
export interface RemoveStudentModalProps {
  open: boolean;
  student: ResolvedClassStudent | null;
  onClose: () => void;
  onConfirmRemove: (params: {
    student: ResolvedClassStudent;
    mode: 'archive' | 'permanent';
  }) => Promise<void>;
}

export const PrincipalRemoveStudentModal: React.FC<RemoveStudentModalProps> = ({
  open,
  student,
  onClose,
  onConfirmRemove,
}) => {
  const [mode, setMode] = useState<'archive' | 'permanent'>('permanent');
  const [confirmName, setConfirmName] = useState('');
  const [isRemoving, setIsRemoving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode('permanent');
    setConfirmName('');
  }, [open, student]);

  if (!open || !student) return null;

  const isNameMatch = confirmName.trim() === student.name.trim();

  const handleConfirm = async () => {
    if (!isNameMatch) return;
    setIsRemoving(true);
    try {
      await onConfirmRemove({ student, mode });
      onClose();
    } finally {
      setIsRemoving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 dark:bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />
        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                លុបសិស្សចេញពីថ្នាក់?
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {student.name} · {student.className}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {/* Archive Option */}
            <button
              type="button"
              onClick={() => setMode('archive')}
              className={`w-full p-3.5 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
                mode === 'archive'
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <span
                className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                  mode === 'archive'
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-300 dark:border-slate-600'
                }`}
              >
                {mode === 'archive' && <Check className="w-3 h-3" />}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Archive className="w-3.5 h-3.5 text-slate-500" />
                  <span>ទុកក្នុងបណ្ណសារ</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  ដកចេញពីបញ្ជី តែរក្សាទិន្នន័យ ហើយអាចស្ដារវិញបាន
                </p>
              </div>
            </button>

            {/* Permanent Delete Option */}
            <button
              type="button"
              onClick={() => setMode('permanent')}
              className={`w-full p-3.5 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
                mode === 'permanent'
                  ? 'border-rose-500 bg-rose-50/80 dark:bg-rose-950/40'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <span
                className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                  mode === 'permanent'
                    ? 'border-rose-600 bg-rose-600 text-white'
                    : 'border-slate-300 dark:border-slate-600'
                }`}
              >
                {mode === 'permanent' && <Check className="w-3 h-3" />}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-bold text-rose-700 dark:text-rose-300">
                  លុបជាអចិន្ត្រៃយ៍
                </div>
                <p className="text-xs text-rose-600/90 dark:text-rose-400 mt-0.5">
                  លុបឈ្មោះ និងទិន្នន័យទាំងអស់របស់សិស្ស មិនអាចស្តារវិញបានទេ
                </p>
              </div>
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              វាយ <span className="font-bold text-slate-900 dark:text-white">{student.name}</span> ដើម្បីបញ្ជាក់
            </label>
            <input
              type="text"
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              placeholder={student.name}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isRemoving}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            បោះបង់
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={!isNameMatch || isRemoving}
            className={`flex-1 min-h-[44px] rounded-xl text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer ${
              mode === 'permanent'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[#0F4C81] hover:bg-[#0c3c66]'
            }`}
          >
            {isRemoving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{mode === 'permanent' ? 'លុបជាអចិន្ត្រៃយ៍' : 'ទុកក្នុងបណ្ណសារ'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

// =========================================================
// 6. Create / Assign Task Modal (ចាត់ការងារថ្មី — PDF Page 3 Screen 4)
// =========================================================
const TASK_TYPES: Array<{ value: SchoolTaskType; label: string }> = [
  { value: 'attendance', label: 'ចុះវត្តមាន' },
  { value: 'scores', label: 'បញ្ចូលពិន្ទុ' },
  { value: 'report', label: 'របាយការណ៍' },
  { value: 'meeting', label: 'ប្រជុំ' },
  { value: 'other', label: 'ផ្សេងៗ' },
];

export interface CreateTaskModalProps {
  open: boolean;
  teachers: TeacherDirectoryEntry[];
  preselectedTeacherUid?: string;
  onClose: () => void;
  onCreateTask: (payload: {
    title: string;
    taskType: SchoolTaskType;
    targetScope: SchoolTaskTargetScope;
    targetGrades: number[];
    targetTeacherUids: string[];
    dueDate: string;
    dueTime: string;
    description: string;
    notifyImmediately: boolean;
    remindBefore1Day: boolean;
  }) => Promise<void>;
}

export const PrincipalCreateTaskModal: React.FC<CreateTaskModalProps> = ({
  open,
  teachers,
  preselectedTeacherUid,
  onClose,
  onCreateTask,
}) => {
  const [title, setTitle] = useState('');
  const [taskType, setTaskType] = useState<SchoolTaskType>('scores');
  const [targetScope, setTargetScope] = useState<SchoolTaskTargetScope>('all');
  const [targetGrades, setTargetGrades] = useState<number[]>([1, 4]);
  const [targetTeacherUids, setTargetTeacherUids] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueTime, setDueTime] = useState('17:00');
  const [description, setDescription] = useState('');
  const [notifyImmediately, setNotifyImmediately] = useState(true);
  const [remindBefore1Day, setRemindBefore1Day] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setTitle('');
    setTaskType('scores');
    if (preselectedTeacherUid) {
      setTargetScope('selectTeachers');
      setTargetTeacherUids([preselectedTeacherUid]);
    } else {
      setTargetScope('all');
      setTargetTeacherUids([]);
    }
    setTargetGrades([1, 4]);
    setDueDate(new Date().toISOString().slice(0, 10));
    setDueTime('17:00');
    setDescription('');
    setNotifyImmediately(true);
    setRemindBefore1Day(true);
  }, [open, preselectedTeacherUid]);

  if (!open) return null;

  const activeTeachers = teachers.filter((t) => t.status !== 'disabled');

  const toggleGrade = (g: number) => {
    setTargetGrades((prev) =>
      prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]
    );
  };

  const toggleTeacherUid = (uid: string) => {
    setTargetTeacherUids((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('សូមបញ្ចូលចំណងជើងការងារ។');
      return;
    }
    if (targetScope === 'byClass' && targetGrades.length === 0) {
      setErrorMsg('សូមជ្រើសរើសកម្រិតថ្នាក់យ៉ាងតិច ១។');
      return;
    }
    if (targetScope === 'selectTeachers' && targetTeacherUids.length === 0) {
      setErrorMsg('សូមជ្រើសរើសគ្រូបង្រៀនយ៉ាងតិច ១ នាក់។');
      return;
    }
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await onCreateTask({
        title: title.trim(),
        taskType,
        targetScope,
        targetGrades,
        targetTeacherUids,
        dueDate,
        dueTime,
        description: description.trim(),
        notifyImmediately,
        remindBefore1Day,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចចាត់ការងារបានទេ។');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 dark:bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-lg max-h-[94vh] flex flex-col bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="ត្រឡប់ក្រោយ"
            className="w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ChevronLeft className="w-4.5 h-4.5" />
          </button>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              ចាត់ការងារថ្មី
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              ទៅកាន់គ្រូបង្រៀន
            </p>
          </div>
        </div>

        <form id="principal-create-task-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          {/* Task Title */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              ចំណងជើងការងារ <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="ឧ. បញ្ចូលពិន្ទុប្រចាំខែធ្នូ"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {/* Task Type */}
          <div>
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              ប្រភេទ
            </div>
            <div className="flex flex-wrap gap-2">
              {TASK_TYPES.map((item) => {
                const active = taskType === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setTaskType(item.value)}
                    className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? 'bg-[#0F4C81] text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Target Scope */}
          <div>
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              ចាត់ឱ្យ
            </div>
            <div className="grid grid-cols-3 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 mb-2.5">
              <button
                type="button"
                onClick={() => setTargetScope('all')}
                className={`min-h-[36px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  targetScope === 'all'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                គ្រូទាំងអស់ ({toKhmerDigits(activeTeachers.length)})
              </button>
              <button
                type="button"
                onClick={() => setTargetScope('byClass')}
                className={`min-h-[36px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  targetScope === 'byClass'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                តាមថ្នាក់
              </button>
              <button
                type="button"
                onClick={() => setTargetScope('selectTeachers')}
                className={`min-h-[36px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  targetScope === 'selectTeachers'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                ជ្រើសគ្រូ
              </button>
            </div>

            {targetScope === 'byClass' && (
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4, 5, 6].map((g) => {
                  const selected = targetGrades.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => toggleGrade(g)}
                      className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                        selected
                          ? 'bg-[#0F4C81] text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      ទី {toKhmerDigits(g)}
                    </button>
                  );
                })}
              </div>
            )}

            {targetScope === 'selectTeachers' && (
              <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                {activeTeachers.length === 0 ? (
                  <div className="p-3 text-xs text-slate-500 text-center">
                    មិនទាន់មានគ្រូបង្រៀននៅក្នុងសាលានេះទេ
                  </div>
                ) : (
                  activeTeachers.map((t) => {
                    const checked = targetTeacherUids.includes(t.uid);
                    return (
                      <button
                        key={t.uid}
                        type="button"
                        onClick={() => toggleTeacherUid(t.uid)}
                        className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                            {t.displayName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {t.className || t.email}
                          </div>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Due Date & Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                ថ្ងៃកំណត់ <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                ម៉ោង <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="time"
                  value={dueTime}
                  onChange={(e) => setDueTime(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              ការពិពណ៌នា
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="សូមបញ្ចូលពិន្ទុរបស់សិស្សទាំងអស់មុនថ្ងៃកំណត់..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
          </div>

          {/* Toggles */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  ជូនដំណឹងភ្លាមៗ
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  ផ្ញើ notification ទៅគ្រូដែលបានជ្រើស
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={notifyImmediately}
                onClick={() => setNotifyImmediately((v) => !v)}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                  notifyImmediately
                    ? 'bg-emerald-500'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                    notifyImmediately ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  រំលឹកមុនថ្ងៃកំណត់ ១ ថ្ងៃ
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={remindBefore1Day}
                onClick={() => setRemindBefore1Day((v) => !v)}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                  remindBefore1Day
                    ? 'bg-emerald-500'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                    remindBefore1Day ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </form>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            បោះបង់
          </button>
          <button
            type="submit"
            form="principal-create-task-form"
            disabled={isSubmitting}
            className="flex-1 min-h-[44px] rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>ចាត់ការងារ</span>
          </button>
        </div>
      </div>
    </div>
  );
};

// =========================================================
// 7. Task Review Drawer/Modal (ពិនិត្យការងារ)
// =========================================================
export interface TaskReviewModalProps {
  open: boolean;
  task: SchoolTaskRecord | null;
  teachers: TeacherDirectoryEntry[];
  classes: SchoolClassRecord[];
  onClose: () => void;
  onUpdateProgress: (
    taskId: string,
    completedTeacherUids: string[],
    status: 'active' | 'completed'
  ) => Promise<void>;
  onSendReminder: (
    task: SchoolTaskRecord,
    pendingTeachers: TeacherDirectoryEntry[]
  ) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
}

export const PrincipalTaskReviewModal: React.FC<TaskReviewModalProps> = ({
  open,
  task,
  teachers,
  classes,
  onClose,
  onUpdateProgress,
  onSendReminder,
  onDeleteTask,
}) => {
  const [completedUids, setCompletedUids] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const targetTeachers = useMemo(() => {
    if (!task) return [];
    return resolveTaskTargetTeachers(task, teachers, classes);
  }, [task, teachers, classes]);

  useEffect(() => {
    if (!open || !task) return;
    setCompletedUids(task.completedTeacherUids || []);
  }, [open, task]);

  if (!open || !task) return null;

  const doneSet = new Set(completedUids);
  const pendingTeachers = targetTeachers.filter((t) => !doneSet.has(t.uid));

  const toggleDone = async (uid: string) => {
    const next = doneSet.has(uid)
      ? completedUids.filter((u) => u !== uid)
      : [...completedUids, uid];
    setCompletedUids(next);
    const nextStatus =
      targetTeachers.length > 0 &&
      targetTeachers.every((t) => next.includes(t.uid))
        ? 'completed'
        : 'active';
    setSaving(true);
    try {
      await onUpdateProgress(task.id, next, nextStatus);
    } finally {
      setSaving(false);
    }
  };

  const handleMarkAllCompleted = async () => {
    const allUids = targetTeachers.map((t) => t.uid);
    setCompletedUids(allUids);
    setSaving(true);
    try {
      await onUpdateProgress(task.id, allUids, 'completed');
    } finally {
      setSaving(false);
    }
  };

  const handleSendReminder = async () => {
    if (pendingTeachers.length === 0) return;
    setReminding(true);
    try {
      await onSendReminder(task, pendingTeachers);
    } finally {
      setReminding(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await onDeleteTask(task.id);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 dark:bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {task.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num">
              កំណត់៖ {task.dueDate} · {task.dueTime} · សម្រេច {toKhmerDigits(completedUids.length)}/{toKhmerDigits(targetTeachers.length)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {task.description && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
              {task.description}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
              បញ្ជីគ្រូទទួលបន្ទុក ({toKhmerDigits(targetTeachers.length)})
            </span>
            <div className="flex items-center gap-2">
              {pendingTeachers.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleSendReminder()}
                  disabled={reminding}
                  className="min-h-[34px] px-3 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {reminding ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Bell className="w-3.5 h-3.5" />
                  )}
                  <span>រំលឹក ({toKhmerDigits(pendingTeachers.length)})</span>
                </button>
              )}
              {task.status !== 'completed' && targetTeachers.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllCompleted()}
                  disabled={saving}
                  className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  រួចរាល់ទាំងអស់
                </button>
              )}
            </div>
          </div>

          {targetTeachers.length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-500 text-center">
              មិនទាន់មានគ្រូនៅក្នុងក្រុមគោលដៅនេះទេ។
            </div>
          ) : (
            <div className="space-y-2">
              {targetTeachers.map((t) => {
                const isDone = doneSet.has(t.uid);
                return (
                  <button
                    key={t.uid}
                    type="button"
                    onClick={() => void toggleDone(t.uid)}
                    className={`w-full p-3 rounded-xl border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      isDone
                        ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {t.displayName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {t.className || t.email}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1 shrink-0 ${
                        isDone
                          ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isDone ? <Check className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                      <span>{isDone ? 'រួចរាល់' : 'មិនទាន់'}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => void handleDelete()}
            disabled={deleting}
            className="min-h-[42px] px-3.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            <span>លុបការងារ</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-5 rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-sm font-semibold cursor-pointer"
          >
            រួចរាល់
          </button>
        </div>
      </div>
    </div>
  );
};

// =========================================================
// 8. Quick School Setup Modal (when no school is linked yet)
// =========================================================
export interface CreateSchoolModalProps {
  open: boolean;
  defaultSchoolName?: string;
  onClose: () => void;
  onCreate: (name: string, code: string) => Promise<void>;
}

export const PrincipalCreateSchoolModal: React.FC<CreateSchoolModalProps> = ({
  open,
  defaultSchoolName = '',
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState(defaultSchoolName);
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(defaultSchoolName);
    setCode('');
    setErrorMsg(null);
  }, [open, defaultSchoolName]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('សូមបញ្ចូលឈ្មោះសាលា។');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      await onCreate(name.trim(), code.trim().toUpperCase());
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចបង្កើតសាលាបានទេ។');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 dark:bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <School className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              បង្កើតសាលារៀនថ្មី
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              ឈ្មោះសាលា *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ឧ. សាលាបឋមសិក្សាអភិវឌ្ឍន៍មករា"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              កូដសាលា (អក្សរឡាតាំង ឬលេខ) *
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ឧ. SCH-2026"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num uppercase text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="pt-2 flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              បោះបង់
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[44px] rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>បង្កើតសាលា</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================================
// 9. Principal Invite Teacher Modal (អញ្ជើញគ្រូបង្រៀនចូលសាលា)
// =========================================================
export interface PrincipalInviteTeacherModalProps {
  open: boolean;
  school: SchoolRecord | null;
  classes: SchoolClassRecord[];
  onClose: () => void;
  onCreateInvite: (payload: {
    fullName: string;
    email: string;
    className: string;
  }) => Promise<TeacherInvite>;
}

export const PrincipalInviteTeacherModal: React.FC<
  PrincipalInviteTeacherModalProps
> = ({ open, school, classes, onClose, onCreateInvite }) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [selectedClassOption, setSelectedClassOption] = useState('');
  const [customClassName, setCustomClassName] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdInvite, setCreatedInvite] = useState<TeacherInvite | null>(null);
  const [copied, setCopied] = useState(false);

  const classOptions = useMemo(() => {
    const names = classes.map((c) => c.name.trim()).filter(Boolean);
    if (school?.classes) {
      for (const c of school.classes) {
        if (c.trim() && !names.includes(c.trim())) {
          names.push(c.trim());
        }
      }
    }
    return names;
  }, [classes, school]);

  useEffect(() => {
    if (!open) return;
    setFullName('');
    setEmail('');
    setSelectedClassOption('');
    setCustomClassName('');
    setSaving(false);
    setErrorMsg(null);
    setCreatedInvite(null);
    setCopied(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  if (!open || !school) return null;

  const resolvedClassName =
    selectedClassOption === '__custom__'
      ? customClassName.trim()
      : selectedClassOption.trim();

  const buildInviteShareText = (invite: TeacherInvite) => {
    const appUrl =
      typeof window !== 'undefined' ? window.location.origin : '';
    return [
      `សួស្តីលោកគ្រូ/អ្នកគ្រូ ${invite.fullName}!`,
      `នាយកសាលា "${school.name}" សូមអញ្ជើញអ្នកចូលប្រើប្រាស់កម្មវិធី School Digital ។`,
      `• អ៊ីមែលដែលបានអញ្ជើញ៖ ${invite.email}`,
      `• កូដសាលា៖ ${school.code}`,
      invite.className ? `• ថ្នាក់បន្ទុក៖ ${invite.className}` : '',
      appUrl ? `• តំណចូលប្រើ៖ ${appUrl}` : '',
      `សូមចូលប្រើដោយប្រើអ៊ីមែលនេះ (ចុះឈ្មោះ ឬចូលដោយ Google) នោះគណនីនឹងភ្ជាប់ចូលសាលាដោយស្វ័យប្រវត្តិ។`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopyInvite = async () => {
    if (!createdInvite) return;
    try {
      await navigator.clipboard.writeText(buildInviteShareText(createdInvite));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setErrorMsg('មិនអាចចម្លងអត្ថបទបានទេ។ សូមជ្រើសរើស និងចម្លងដោយដៃ។');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!fullName.trim()) {
      setErrorMsg('សូមបញ្ចូលឈ្មោះពេញរបស់គ្រូ។');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('សូមបញ្ចូលអាសយដ្ឋានអ៊ីមែលឱ្យបានត្រឹមត្រូវ។');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const created = await onCreateInvite({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        className: resolvedClassName,
      });
      setCreatedInvite(created);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចបង្កើតការអញ្ជើញគ្រូបានទេ។'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 dark:bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/70 text-[#0F4C81] dark:text-blue-400 flex items-center justify-center shrink-0">
              <UserPlus className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                អញ្ជើញគ្រូបង្រៀនថ្មី
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono-num">
                {school.name} · កូដ {school.code}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {createdInvite ? (
          <div className="p-5 space-y-4 overflow-y-auto">
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 flex items-start gap-2.5">
              <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-900 dark:text-emerald-100 space-y-0.5">
                <div className="font-bold">បានបង្កើតការអញ្ជើញជោគជ័យ!</div>
                <div>
                  ពេលគ្រូ {createdInvite.fullName} ចូលប្រើដោយ{' '}
                  <strong className="font-mono-num">{createdInvite.email}</strong>{' '}
                  គណនីនឹងភ្ជាប់ក្រោមសាលានេះដោយស្វ័យប្រវត្តិ។
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed font-mono-num">
              {buildInviteShareText(createdInvite)}
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handleCopyInvite()}
                className="min-h-[42px] px-3 rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copied ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{copied ? 'បានចម្លង!' : 'ចម្លងសារអញ្ជើញ'}</span>
              </button>
              <a
                href={`mailto:${encodeURIComponent(
                  createdInvite.email
                )}?subject=${encodeURIComponent(
                  `អញ្ជើញចូលប្រើ School Digital - ${school.name}`
                )}&body=${encodeURIComponent(buildInviteShareText(createdInvite))}`}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>ផ្ញើតាម Email</span>
              </a>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCreatedInvite(null);
                  setFullName('');
                  setEmail('');
                  setSelectedClassOption('');
                  setCustomClassName('');
                }}
                className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                អញ្ជើញគ្រូម្នាក់ទៀត
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[42px] rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold cursor-pointer"
              >
                រួចរាល់
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                ឈ្មោះគ្រូបង្រៀន *
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="ឧ. សុខ ដារ៉ា"
                required
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                អ៊ីមែល Gmail / Email *
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teacher@gmail.com"
                inputMode="email"
                required
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                ថ្នាក់បន្ទុក (ស្រេចចិត្ត)
              </label>
              <select
                value={selectedClassOption}
                onChange={(e) => setSelectedClassOption(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">-- មិនទាន់កំណត់ថ្នាក់ --</option>
                {classOptions.map((cName) => (
                  <option key={cName} value={cName}>
                    {cName}
                  </option>
                ))}
                <option value="__custom__">+ បញ្ចូលឈ្មោះថ្នាក់ផ្ទាល់...</option>
              </select>
              {selectedClassOption === '__custom__' && (
                <input
                  type="text"
                  value={customClassName}
                  onChange={(e) => setCustomClassName(e.target.value)}
                  placeholder="ឧ. ថ្នាក់ទី ៤(ក)"
                  className="mt-2 w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              )}
            </div>

            <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/35 border border-blue-200/70 dark:border-blue-800/60 text-[11px] text-blue-900 dark:text-blue-200 leading-relaxed">
              ឬគ្រូអាចចុះឈ្មោះដោយប្រើកូដសាលា{' '}
              <strong className="font-mono-num">{school.code}</strong>{' '}
              រួចលោកនាយកអាចចុច «ទាញគ្រូ» ឬ «អនុម័ត» នៅក្នុងបញ្ជីគ្រូបានភ្លាម។
            </div>

            <div className="pt-1 flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-h-[44px] rounded-xl bg-[#0F4C81] hover:bg-[#0c3c66] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>ផ្ញើការអញ្ជើញ</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
