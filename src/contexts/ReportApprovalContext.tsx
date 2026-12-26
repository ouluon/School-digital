import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ReportApprovalRecord,
  ReportApprovalType,
  resolveTeacherSchoolClassId,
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
  isPrincipalReviewMode: boolean;
  isPrincipalSigning: boolean;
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
  initialPeriodType,
  initialMonth,
  onPrincipalSign,
  onPrincipalUnsign,
  children,
}) => {
  const isPrincipalReviewMode = mode === 'principal';
  const [liveApprovals, setLiveApprovals] = useState<ReportApprovalRecord[]>([]);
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
      return;
    }
    const unsub = subscribeTeacherReportApprovals(
      schoolId,
      teacherUid,
      (list) => setLiveApprovals(list),
      () => {
        // Keep current approvals on transient network errors
      }
    );
    return () => unsub();
  }, [isPrincipalReviewMode, enabled, schoolId, teacherUid]);

  const effectiveApprovals = useMemo(() => {
    if (isPrincipalReviewMode && overrideApprovals) {
      return overrideApprovals.filter(
        (a) =>
          (!classId || a.classId === classId) &&
          (!teacherUid || !a.teacherUid || a.teacherUid === teacherUid)
      );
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

      if (periodKey) {
        const cleanKey = periodKey.replace(/[^a-zA-Z0-9_-]/g, '_');
        const exact = matchingType.find((a) => a.periodKey === cleanKey);
        if (exact) return exact;
        const exactSigned = matchingType
          .filter((a) => a.principalSigned)
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        if (exactSigned.length > 0 && cleanKey.startsWith('annual-')) {
          return exactSigned[0];
        }
      }

      return null;
    },
    [effectiveApprovals]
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
      const targetClassId = resolvedClass.id;
      if (!targetClassId) return;
      await syncTeacherSignatureToSchoolApproval({
        schoolId,
        classId: targetClassId,
        className: resolvedClass.name || fallbackClassName,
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
      isPrincipalReviewMode,
      isPrincipalSigning,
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
      isPrincipalReviewMode,
      isPrincipalSigning,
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
