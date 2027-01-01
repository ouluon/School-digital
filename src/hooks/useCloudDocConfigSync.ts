import { useEffect, useRef } from 'react';
import {
  canonicalizeDocConfig,
  DocConfigId,
  saveUserDocConfigToCloud,
  subscribeUserDocConfig,
} from '../services/docConfigsCloud';
import { PrincipalSignatureStampConfig } from '../components/SignatureStampPositionControls';

interface UseCloudDocConfigSyncOptions<T extends object> {
  userId?: string | null;
  configId: DocConfigId;
  config: T;
  defaultConfig: T;
  enabled?: boolean;
  readOnly?: boolean;
  normalize: (raw: Partial<T>) => T;
  onApplyRemote: (next: T) => void;
}

const SAVE_DEBOUNCE_MS = 1200;

export function useCloudDocConfigSync<T extends object>({
  userId,
  configId,
  config,
  defaultConfig,
  enabled = true,
  readOnly = false,
  normalize,
  onApplyRemote,
}: UseCloudDocConfigSyncOptions<T>): void {
  const configRef = useRef<T>(config);
  const defaultConfigRef = useRef<T>(defaultConfig);
  const normalizeRef = useRef(normalize);
  const onApplyRemoteRef = useRef(onApplyRemote);

  configRef.current = config;
  defaultConfigRef.current = defaultConfig;
  normalizeRef.current = normalize;
  onApplyRemoteRef.current = onApplyRemote;

  const sessionKeyRef = useRef<string>('');
  const hydratedRef = useRef(false);
  const lastCloudJsonRef = useRef<string | null>(null);
  const mountJsonRef = useRef<string>('');
  const dirtySinceSessionRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const activeSaveTargetRef = useRef<{ uid: string; configId: DocConfigId } | null>(null);
  const lastLocalSnapshotRef = useRef<{ sessionKey: string; config: T } | null>(null);

  const clearSaveTimer = () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  };

  const flushSaveNow = (uid: string, id: DocConfigId, explicitConfig?: T) => {
    clearSaveTimer();
    if (readOnly) return;
    const targetSessionKey = `${uid}::${id}`;
    const snap = lastLocalSnapshotRef.current;
    const curConfig =
      explicitConfig ??
      (snap && snap.sessionKey === targetSessionKey ? snap.config : undefined);
    if (!curConfig) return;
    const curJson = canonicalizeDocConfig(curConfig);
    if (!hydratedRef.current) return;
    if (curJson === lastCloudJsonRef.current) return;
    void saveUserDocConfigToCloud(uid, id, curConfig).then((ok) => {
      if (ok && sessionKeyRef.current === targetSessionKey) {
        lastCloudJsonRef.current = curJson;
        dirtySinceSessionRef.current = false;
      }
    });
  };

  const scheduleSave = (uid: string, id: DocConfigId, delayMs = SAVE_DEBOUNCE_MS) => {
    clearSaveTimer();
    const targetSessionKey = `${uid}::${id}`;
    const configToSave =
      lastLocalSnapshotRef.current?.sessionKey === targetSessionKey
        ? lastLocalSnapshotRef.current.config
        : configRef.current;
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      flushSaveNow(uid, id, configToSave);
    }, delayMs);
  };

  // Subscribe to Firestore doc for (userId, configId)
  useEffect(() => {
    if (!enabled || !userId) {
      sessionKeyRef.current = '';
      hydratedRef.current = false;
      lastCloudJsonRef.current = null;
      dirtySinceSessionRef.current = false;
      activeSaveTargetRef.current = null;
      lastLocalSnapshotRef.current = null;
      clearSaveTimer();
      return;
    }

    const sessionKey = `${userId}::${configId}`;
    sessionKeyRef.current = sessionKey;
    hydratedRef.current = false;
    lastCloudJsonRef.current = null;
    dirtySinceSessionRef.current = false;
    mountJsonRef.current = canonicalizeDocConfig(configRef.current);
    lastLocalSnapshotRef.current = { sessionKey, config: configRef.current };
    activeSaveTargetRef.current = { uid: userId, configId };
    clearSaveTimer();

    const unsubscribe = subscribeUserDocConfig(userId, configId, (remoteMap, meta) => {
      if (sessionKeyRef.current !== sessionKey) return;

      // Wait for server response when offline cache says doc doesn't exist
      if (!meta.exists && meta.fromCache) return;

      if (!meta.exists) {
        const wasHydrated = hydratedRef.current;
        hydratedRef.current = true;
        const defaultJson = canonicalizeDocConfig(defaultConfigRef.current);
        const curJson = canonicalizeDocConfig(configRef.current);
        lastCloudJsonRef.current = defaultJson;

        // First-time migration: if user already customized locally before cloud sync existed
        // (or edited during initial loading), push it to Firestore once.
        if (!readOnly && !wasHydrated && curJson !== defaultJson) {
          scheduleSave(userId, configId, 200);
        } else if (!readOnly && dirtySinceSessionRef.current && curJson !== defaultJson) {
          scheduleSave(userId, configId, SAVE_DEBOUNCE_MS);
        }
        return;
      }

      const merged = normalizeRef.current({
        ...defaultConfigRef.current,
        ...(remoteMap as Partial<T>),
      });
      const remoteJson = canonicalizeDocConfig(merged);
      const curJson = canonicalizeDocConfig(configRef.current);
      const isInitialSnapshot = !hydratedRef.current;
      hydratedRef.current = true;

      // On initial load, preserve an edit the user actively made before the snapshot arrived.
      if (isInitialSnapshot && dirtySinceSessionRef.current && curJson !== remoteJson) {
        lastCloudJsonRef.current = remoteJson;
        scheduleSave(userId, configId, SAVE_DEBOUNCE_MS);
        return;
      }

      // Skip local echo snapshot while our own write is still pending.
      if (meta.hasPendingWrites && curJson === remoteJson) {
        lastCloudJsonRef.current = remoteJson;
        return;
      }

      lastCloudJsonRef.current = remoteJson;
      if (remoteJson !== curJson) {
        dirtySinceSessionRef.current = false;
        clearSaveTimer();
        lastLocalSnapshotRef.current = { sessionKey, config: merged };
        onApplyRemoteRef.current(merged);
      }
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        const target = activeSaveTargetRef.current;
        if (target && dirtySinceSessionRef.current) {
          flushSaveNow(target.uid, target.configId);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      // Best-effort flush if user leaves this report view right after editing
      if (!readOnly && dirtySinceSessionRef.current && sessionKeyRef.current === sessionKey) {
        flushSaveNow(userId, configId);
      }
      clearSaveTimer();
      unsubscribe();
    };
  }, [userId, configId, enabled, readOnly]);

  // Debounced upload on local config changes
  const serializedConfig = canonicalizeDocConfig(config);
  useEffect(() => {
    if (!enabled || !userId || readOnly) return;
    const sessionKey = `${userId}::${configId}`;
    if (sessionKeyRef.current !== sessionKey) return;

    lastLocalSnapshotRef.current = { sessionKey, config };

    if (!hydratedRef.current) {
      if (serializedConfig !== mountJsonRef.current) {
        dirtySinceSessionRef.current = true;
      }
      return;
    }

    if (serializedConfig === lastCloudJsonRef.current) {
      dirtySinceSessionRef.current = false;
      clearSaveTimer();
      return;
    }

    dirtySinceSessionRef.current = true;
    scheduleSave(userId, configId, SAVE_DEBOUNCE_MS);
  }, [userId, configId, enabled, serializedConfig]);
}

const PRINCIPAL_STAMP_SYNC_VER_PREFIX = 'khmer_classbook_ps_ver_v1_';

interface UseSchoolPrincipalStampSyncOptions {
  enabled: boolean;
  schoolId?: string;
  userId?: string | null;
  configId: DocConfigId;
  remoteConfig?: PrincipalSignatureStampConfig | null;
  remoteVersion?: number;
  onApplyPatch: (patch: PrincipalSignatureStampConfig) => void;
}

/**
 * Copies the Principal's school-wide stamp/signature/name values directly into
 * a homeroom teacher's report docConfig whenever the Principal saves a newer
 * revision (tracked by Firestore updatedAtMs). After applying, the teacher
 * can freely adjust their own sliders again until the Principal saves a newer edit.
 */
export function useSchoolPrincipalStampSync({
  enabled,
  schoolId,
  userId,
  configId,
  remoteConfig,
  remoteVersion = 0,
  onApplyPatch,
}: UseSchoolPrincipalStampSyncOptions): void {
  const onApplyPatchRef = useRef(onApplyPatch);
  onApplyPatchRef.current = onApplyPatch;

  useEffect(() => {
    if (!enabled || !schoolId || !remoteConfig || remoteVersion <= 0) return;
    if (typeof window === 'undefined') return;
    const storageKey = `${PRINCIPAL_STAMP_SYNC_VER_PREFIX}${schoolId}_${userId || 'local'}_${configId}`;
    let lastApplied = 0;
    try {
      const raw = Number(window.localStorage.getItem(storageKey) || '0');
      if (Number.isFinite(raw) && raw > 0) lastApplied = raw;
    } catch {
      // Ignore storage read errors
    }
    if (remoteVersion <= lastApplied) return;
    try {
      window.localStorage.setItem(storageKey, String(remoteVersion));
    } catch {
      // Ignore storage write errors
    }
    onApplyPatchRef.current({
      stampScale: remoteConfig.stampScale,
      stampOffsetX: remoteConfig.stampOffsetX,
      stampOffsetY: remoteConfig.stampOffsetY,
      principalSigScale: remoteConfig.principalSigScale,
      principalSigOffsetX: remoteConfig.principalSigOffsetX,
      principalSigOffsetY: remoteConfig.principalSigOffsetY,
      directorNameScale: remoteConfig.directorNameScale,
      directorNameGapPx: remoteConfig.directorNameGapPx,
      directorNameOffsetX: remoteConfig.directorNameOffsetX,
    });
  }, [enabled, schoolId, userId, configId, remoteConfig, remoteVersion]);
}

