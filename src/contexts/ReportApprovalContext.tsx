import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_PRINCIPAL_SIGNATURE_STAMP_CONFIG,
  PrincipalSignatureStampConfig,
} from '../components/SignatureStampPositionControls';
import {
  ReportApprovalRecord,
  ReportApprovalType,
  resolveTeacherSchoolClassId,
  subscribeSchoolPrincipalStampConfig,
  subscribeTeacherReportApprovals,
  syncTeacherSignatureToSchoolApproval,
} from '../services/reportApprovals';

export interface PrincipalSignActionParams {
  reportType: ReportApprovalType;
  periodKey: string;
  periodLabel: string;
}

interface ReportApprovalContextValue {
  schoolId: string;
  classId: string;
  className: string;
  teacherUid: string;
  teacherName: string;
  approvals: ReportApprovalRecord[];
  approvalsLoaded: boolean;
  isPrincipalReviewMode: boolean;
  isPrincipalSigning: boolean;
  principalStampConfig?: PrincipalSignatureStampConfig;
  isPrincipalStampEditorOpen?: boolean;
  onTogglePrincipalStampEditor?: () => void;
  onClosePrincipalStampEditor?: () => void;
  onUpdatePrincipalStampConfig?: <K extends keyof PrincipalSignatureStampConfig>(
    key: K,
    value: PrincipalSignatureStampConfig[K]
  ) => void;
  onResetPrincipalStampConfig?: () => void;
  initialPeriodType?: 'monthly' | 'semester1' | 'semester2' | 'annual';
  initialMonth?: number;
  getApproval: (
    reportType: ReportApprovalType,
    periodKey?: string
  ) => ReportApprovalRecord | null;
  syncTeacherSignature: (params: {
    reportType: ReportApprovalType;
    periodKey: string;
    periodLabel: string;
    teacherSigned: boolean;
    teacherSignatureDataUrl?: string;
  }) => Promise<void>;
  principalSign?: (params: PrincipalSignActionParams) => Promise<void>;
  principalUnsign?: (approval: ReportApprovalRecord) => Promise<void>;
}

const ReportApprovalContext = createContext<ReportApprovalContextValue>({
  schoolId: '',
  classId: '',
  className: '',
  teacherUid: '',
  teacherName: '',
  approvals: [],
  approvalsLoaded: false,
  isPrincipalReviewMode: false,
  isPrincipalSigning: false,
  getApproval: () => null,
  syncTeacherSignature: async () => {},
});

interface ReportApprovalProviderProps {
  schoolId?: string;
  classId?: string;
  teacherUid?: string;
  teacherName?: string;
  fallbackClassName?: string;
  enabled?: boolean;
  mode?: 'teacher' | 'principal';
  overrideApprovals?: ReportApprovalRecord[];
  isPrincipalSigning?: boolean;
  principalStampConfig?: PrincipalSignatureStampConfig;
  isPrincipalStampEditorOpen?: boolean;
  onTogglePrincipalStampEditor?: () => void;
  onClosePrincipalStampEditor?: () => void;
  onUpdatePrincipalStampConfig?: <K extends keyof PrincipalSignatureStampConfig>(
    key: K,
    value: PrincipalSignatureStampConfig[K]
  ) => void;
  onResetPrincipalStampConfig?: () => void;
  initialPeriodType?: 'monthly' | 'semester1' | 'semester2' | 'annual';
  initialMonth?: number;
  onPrincipalSign?: (params: PrincipalSignActionParams) => Promise<void>;
  onPrincipalUnsign?: (approval: ReportApprovalRecord) => Promise<void>;
  children: React.ReactNode;
}

export const ReportApprovalProvider: React.FC<ReportApprovalProviderProps> = ({
  schoolId = '',
  classId = '',
  teacherUid = '',
  teacherName = '',
  fallbackClassName = '',
  enabled = false,
  mode = 'teacher',
  overrideApprovals,
  isPrincipalSigning = false,
  principalStampConfig,
  isPrincipalStampEditorOpen,
  onTogglePrincipalStampEditor,
  onClosePrincipalStampEditor,
  onUpdatePrincipalStampConfig,
  onResetPrincipalStampConfig,
  initialPeriodType,
  initialMonth,
  onPrincipalSign,
  onPrincipalUnsign,
  children,
}) => {
  const isPrincipalReviewMode = mode === 'principal';
  const [liveApprovals, setLiveApprovals] = useState<ReportApprovalRecord[]>([]);
  const [liveApprovalsLoaded, setLiveApprovalsLoaded] = useState(false);
  const [schoolStampConfig, setSchoolStampConfig] =
    useState<PrincipalSignatureStampConfig | null>(null);
  const [resolvedClass, setResolvedClass] = useState<{
    id: string;
    name: string;
  }>({ id: classId, name: fallbackClassName });

  useEffect(() => {
    if (isPrincipalReviewMode) {
      setResolvedClass({ id: classId, name: fallbackClassName });
      return;
    }
    if (!enabled || !schoolId || !teacherUid) {
      setResolvedClass({ id: '', name: '' });
      return;
    }
    let cancelled = false;
    void resolveTeacherSchoolClassId(schoolId, teacherUid, fallbackClassName)
      .then((found) => {
        if (!cancelled && found) {
          setResolvedClass(found);
        }
      })
      .catch(() => {
        // Non-fatal if teacher has not yet been assigned a schoolClass doc
      });
    return () => {
      cancelled = true;
    };
  }, [isPrincipalReviewMode, enabled, schoolId, classId, teacherUid, fallbackClassName]);

  // Real-time subscription only in Teacher mode; Principal mode uses school-wide overrideApprovals
  useEffect(() => {
    if (isPrincipalReviewMode || !enabled || !schoolId || !teacherUid) {
      setLiveApprovals([]);
      setLiveApprovalsLoaded(false);
      return;
    }
    const unsub = subscribeTeacherReportApprovals(
      schoolId,
      teacherUid,
      (list) => {
        setLiveApprovals(list);
        setLiveApprovalsLoaded(true);
      },
      () => {
        // Keep current approvals on transient network errors
        setLiveApprovalsLoaded(true);
      }
    );
    return () => unsub();
  }, [isPrincipalReviewMode, enabled, schoolId, teacherUid]);

  // Subscribe to school-wide Principal stamp/signature/name layout settings in Teacher mode
  useEffect(() => {
    if (isPrincipalReviewMode || !enabled || !schoolId) {
      setSchoolStampConfig(null);
      return;
    }
    const unsub = subscribeSchoolPrincipalStampConfig(
      schoolId,
      (cfg) => {
        setSchoolStampConfig(cfg);
      },
      () => {
        // Non-fatal: keep default or last synced layout on transient errors
      }
    );
    return () => unsub();
  }, [isPrincipalReviewMode, enabled, schoolId]);

  const effectivePrincipalStampConfig = useMemo<PrincipalSignatureStampConfig | undefined>(() => {
    if (isPrincipalReviewMode) return principalStampConfig;
    if (!enabled || !schoolId) return undefined;
    return schoolStampConfig ?? DEFAULT_PRINCIPAL_SIGNATURE_STAMP_CONFIG;
  }, [isPrincipalReviewMode, principalStampConfig, enabled, schoolId, schoolStampConfig]);

  const effectiveApprovals = useMemo(() => {
    if (isPrincipalReviewMode && overrideApprovals) {
      return overrideApprovals.filter((a) => {
        if (classId && a.classId === classId) {
          return !teacherUid || !a.teacherUid || a.teacherUid === teacherUid;
        }
        return Boolean(teacherUid) && a.teacherUid === teacherUid;
      });
    }
    return liveApprovals;
  }, [isPrincipalReviewMode, overrideApprovals, liveApprovals, classId, teacherUid]);

  const getApproval = useCallback(
    (
      reportType: ReportApprovalType,
      periodKey?: string
    ): ReportApprovalRecord | null => {
      if (effectiveApprovals.length === 0) return null;
      const matchingType = effectiveApprovals.filter((a) => a.reportType === reportType);
      if (matchingType.length === 0) return null;

      const byClass = classId
        ? matchingType.filter((a) => a.classId === classId)
        : matchingType;
      const prioritized = byClass.length > 0 ? byClass : matchingType;

      if (periodKey) {
        const cleanKey = periodKey.replace(/[^a-zA-Z0-9_-]/g, '_');
        const exactInClass = byClass.find((a) => a.periodKey === cleanKey);
        if (exactInClass) return exactInClass;
        const exactAny = prioritized.find((a) => a.periodKey === cleanKey);
        if (exactAny) return exactAny;
        const exactSigned = prioritized
          .filter((a) => a.principalSigned)
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        if (exactSigned.length > 0 && cleanKey.startsWith('annual-')) {
          return exactSigned[0];
        }
      }

      return null;
    },
    [effectiveApprovals, classId]
  );

  const syncTeacherSignature = useCallback(
    async (params: {
      reportType: ReportApprovalType;
      periodKey: string;
      periodLabel: string;
      teacherSigned: boolean;
      teacherSignatureDataUrl?: string;
    }) => {
      if (isPrincipalReviewMode || !enabled || !schoolId || !teacherUid) return;
      let targetClassId = resolvedClass.id;
      let targetClassName = resolvedClass.name || fallbackClassName;
      if (!targetClassId) {
        try {
          const found = await resolveTeacherSchoolClassId(
            schoolId,
            teacherUid,
            fallbackClassName
          );
          if (found) {
            targetClassId = found.id;
            targetClassName = found.name || fallbackClassName;
            setResolvedClass(found);
          }
        } catch {
          // Non-fatal
        }
      }
      if (!targetClassId) return;
      await syncTeacherSignatureToSchoolApproval({
        schoolId,
        classId: targetClassId,
        className: targetClassName,
        teacherUid,
        teacherName,
        reportType: params.reportType,
        periodKey: params.periodKey,
        periodLabel: params.periodLabel,
        teacherSigned: params.teacherSigned,
        teacherSignatureDataUrl: params.teacherSignatureDataUrl,
      }).catch(() => {
        // Keep local toggle smooth if offline
      });
    },
    [isPrincipalReviewMode, enabled, schoolId, teacherUid, resolvedClass, fallbackClassName, teacherName]
  );

  const value = useMemo<ReportApprovalContextValue>(
    () => ({
      schoolId,
      classId: resolvedClass.id || classId,
      className: resolvedClass.name || fallbackClassName,
      teacherUid,
      teacherName,
      approvals: effectiveApprovals,
      approvalsLoaded: isPrincipalReviewMode ? true : liveApprovalsLoaded,
      isPrincipalReviewMode,
      isPrincipalSigning,
      principalStampConfig: effectivePrincipalStampConfig,
      isPrincipalStampEditorOpen,
      onTogglePrincipalStampEditor,
      onClosePrincipalStampEditor,
      onUpdatePrincipalStampConfig,
      onResetPrincipalStampConfig,
      initialPeriodType,
      initialMonth,
      getApproval,
      syncTeacherSignature,
      principalSign: onPrincipalSign,
      principalUnsign: onPrincipalUnsign,
    }),
    [
      schoolId,
      resolvedClass,
      classId,
      fallbackClassName,
      teacherUid,
      teacherName,
      effectiveApprovals,
      liveApprovalsLoaded,
      isPrincipalReviewMode,
      isPrincipalSigning,
      effectivePrincipalStampConfig,
      isPrincipalStampEditorOpen,
      onTogglePrincipalStampEditor,
      onClosePrincipalStampEditor,
      onUpdatePrincipalStampConfig,
      onResetPrincipalStampConfig,
      initialPeriodType,
      initialMonth,
      getApproval,
      syncTeacherSignature,
      onPrincipalSign,
      onPrincipalUnsign,
    ]
  );

  return (
    <ReportApprovalContext.Provider value={value}>
      {children}
    </ReportApprovalContext.Provider>
  );
};

export function useReportApprovalContext(): ReportApprovalContextValue {
  return useContext(ReportApprovalContext);
}
