import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';

const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000; // Check every 5 minutes while active
const UPDATE_CHECK_THROTTLE_MS = 60 * 1000; // Throttle focus/visibility checks to once per minute

export const AppUpdateToast: React.FC = () => {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [dismissedScriptUrl, setDismissedScriptUrl] = useState<string | null>(null);

  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const waitingScriptUrlRef = useRef<string | null>(null);
  const userRequestedReloadRef = useRef(false);
  const lastCheckAtRef = useRef(0);
  const reloadFallbackTimerRef = useRef<number | null>(null);

  const revealUpdateBanner = useCallback((registration?: ServiceWorkerRegistration | null) => {
    const waitingUrl = registration?.waiting?.scriptURL || 'pending-update';
    waitingScriptUrlRef.current = waitingUrl;
    setNeedRefresh(true);
    setDismissedScriptUrl((prev) => (prev && prev !== waitingUrl ? null : prev));
  }, []);

  const checkForUpdates = useCallback((force = false) => {
    const reg = registrationRef.current;
    if (!reg) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const now = Date.now();
    if (!force && now - lastCheckAtRef.current < UPDATE_CHECK_THROTTLE_MS) return;
    lastCheckAtRef.current = now;

    reg.update().catch(() => {
      // Ignore transient network errors during background update check
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let cancelled = false;
    let cleanupUpdateFound: (() => void) | null = null;

    const handleControllerChange = () => {
      // Only reload when the user explicitly clicked "ផ្ទុកឡើងវិញ"
      if (!userRequestedReloadRef.current) return;
      if (reloadFallbackTimerRef.current !== null) {
        window.clearTimeout(reloadFallbackTimerRef.current);
        reloadFallbackTimerRef.current = null;
      }
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        if (cancelled) return;
        revealUpdateBanner(registrationRef.current);
      },
      onRegisteredSW(_swUrl, registration) {
        if (cancelled || !registration) return;
        registrationRef.current = registration;

        // Show banner immediately if a new SW is already waiting from an earlier check
        if (registration.waiting && navigator.serviceWorker.controller) {
          revealUpdateBanner(registration);
        }

        // Watch for future background SW installations
        const onUpdateFound = () => {
          const installing = registration.installing;
          if (!installing) return;
          const onStateChange = () => {
            if (
              installing.state === 'installed' &&
              navigator.serviceWorker.controller &&
              !cancelled
            ) {
              revealUpdateBanner(registration);
            }
          };
          installing.addEventListener('statechange', onStateChange);
        };
        registration.addEventListener('updatefound', onUpdateFound);
        cleanupUpdateFound = () => {
          registration.removeEventListener('updatefound', onUpdateFound);
        };

        // Proactive check right after registration
        checkForUpdates(true);
      },
      onRegisterError() {
        // Ignore registration errors on unsupported/restricted environments
      },
    });

    updateSWRef.current = updateSW;

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkForUpdates(false);
      }
    }, UPDATE_CHECK_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates(false);
      }
    };
    const handleFocus = () => checkForUpdates(false);
    const handleOnline = () => checkForUpdates(true);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      if (reloadFallbackTimerRef.current !== null) {
        window.clearTimeout(reloadFallbackTimerRef.current);
        reloadFallbackTimerRef.current = null;
      }
      cleanupUpdateFound?.();
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
    };
  }, [checkForUpdates, revealUpdateBanner]);

  const handleReload = async () => {
    if (isUpdating) return;
    setIsUpdating(true);
    userRequestedReloadRef.current = true;

    // Fallback reload in case controllerchange doesn't fire on some mobile WebViews
    reloadFallbackTimerRef.current = window.setTimeout(() => {
      window.location.reload();
    }, 2200);

    try {
      const reg = registrationRef.current;
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      if (updateSWRef.current) {
        await updateSWRef.current(true);
      } else {
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  };

  const handleDismiss = () => {
    setDismissedScriptUrl(waitingScriptUrlRef.current || 'pending-update');
  };

  if (!needRefresh) return null;
  if (dismissedScriptUrl && dismissedScriptUrl === waitingScriptUrlRef.current) {
    return null;
  }

  return (
    <div
      className="fixed z-[130] bottom-20 lg:bottom-5 left-3 right-3 flex justify-center pointer-events-none"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="pointer-events-auto animate-toast-enter inline-flex items-center gap-2.5 sm:gap-3 rounded-xl bg-blue-600 text-white px-3.5 sm:px-4 py-2.5 shadow-xl shadow-blue-950/25 border border-blue-400/40 max-w-full">
        <button
          type="button"
          onClick={() => void handleReload()}
          disabled={isUpdating}
          className="inline-flex items-center gap-2 sm:gap-2.5 text-left min-w-0 cursor-pointer disabled:opacity-90"
        >
          <RefreshCw
            className={`w-4 h-4 sm:w-[18px] sm:h-[18px] text-white shrink-0 ${
              isUpdating ? 'animate-spin' : ''
            }`}
          />
          <span className="text-xs sm:text-sm font-bold leading-snug tracking-tight">
            មានជំនាន់ថ្មី—ចុចដើម្បីផ្ទុកឡើងវិញ
          </span>
        </button>

        <button
          type="button"
          onClick={() => void handleReload()}
          disabled={isUpdating}
          className="rounded-lg bg-white hover:bg-blue-50 active:scale-[0.98] text-blue-600 font-bold text-xs sm:text-sm px-3 sm:px-3.5 py-1.5 whitespace-nowrap shrink-0 transition cursor-pointer shadow-sm disabled:opacity-80"
        >
          ផ្ទុកឡើងវិញ
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          disabled={isUpdating}
          aria-label="បិទ"
          className="w-7 h-7 rounded-lg text-white/80 hover:text-white hover:bg-white/15 flex items-center justify-center shrink-0 transition cursor-pointer disabled:opacity-50"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
