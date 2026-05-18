/**
 * MindBridge — CactusLM provider (TestFlight pivot).
 *
 * Lazy-init singleton CactusLM instance. Init triggers on first call to
 * `initIfNeeded()` (from the ModelDownload screen pre-warm, OR from
 * useScreeningItemLM hook on first fixture replay), NOT on provider mount.
 * Splash / Ethics / Consent / SessionStart screens don't need LM, so we
 * don't pay download + init cost until needed.
 *
 * (2026-05-16) — runtime download pivot for TestFlight.
 *   Apple's 4 GB uncompressed app bundle cap blocked the earlier sideloaded
 *   approach (model bundled via PBXFileSystemSynchronizedRootGroup made the
 *   IPA ~5.95 GB). We now download `gemma-4-e2b-it-int8-apple.zip` (5.25 GB)
 *   from `Cactus-Compute/gemma-4-E2B-it` on HuggingFace at first launch via
 *   Cactus's built-in `lm.download({ onProgress })`. The native side handles
 *   URLSession + extraction + caching at `Documents/cactus/models/`. Cache
 *   key is `gemma-4-e2b-it-int8-pro` (CactusLM.js:218 `getModelName()`).
 *
 *   Idempotent: subsequent app launches short-circuit at
 *   `CactusFileSystem.modelExists()` (CactusLM.js:47-51) — onProgress fires
 *   once with 1.0 and `init()` proceeds immediately.
 *
 *   IPA payload drops from ~5.95 GB → ~80–150 MB. TestFlight upload becomes
 *   feasible. iPhone 14 Pro Max + iPhone 17 Pro + sim all download from the
 *   same source.
 *
 * Race-safe pattern :
 *   - `lmRef`: holds singleton CactusLM after init
 *   - `flagRef`: 'idle' | 'downloading' | 'initializing' | 'ready' | 'failed'
 *   - `initPromiseRef`: in-flight init promise for dedup
 *
 *   If two components call `initIfNeeded()` concurrently while flag is
 *   'downloading' or 'initializing', both await the same `initPromiseRef`
 *   promise — only one CactusLM instance gets created. On failure, `flagRef`
 *   resets to 'idle' so a retry on next tap can re-attempt.
 *
 * MindBridge does NOT enable React StrictMode (verified via grep across
 * codebase), so single useEffect cleanup runs on full unmount. Provider
 * unmount = app teardown; we call `lm.destroy()` to release the model.
 *
 * Mirrors the Phase 0 BatchTester STT pattern at app/spike/BatchTester.tsx
 * lines 358-363 (CactusSTT.download({ onProgress })), just for CactusLM.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CactusLM } from 'cactus-react-native';
// Deep import — CactusFileSystem isn't in the public exports of
// cactus-react-native (only CactusLM/STT/Audio/Index + getRegistry are).
// We bypass the registry below to download from main ref since
// gemma-4-e2b-it-int8-apple.zip isn't on any tag. See lmConstants.ts
// MODEL_DOWNLOAD_URL for the full rationale. The Metro bundler resolves
// this path despite the package's restricted `exports` field; if a
// future cactus-react-native release tightens this, fallback is to
// patch modelRegistry.js via patch-package.
// @ts-expect-error — no public type entry point for this subpath
import { CactusFileSystem } from 'cactus-react-native/lib/module/native/CactusFileSystem';
import {
  MODEL_NAME,
  MODEL_CACHE_NAME,
  MODEL_DOWNLOAD_URL,
} from '../../lib/lmConstants';

export type LMProviderStatus =
  | 'idle'
  | 'downloading'
  | 'initializing'
  | 'ready'
  | 'failed';

type CactusLMContextValue = {
  /** Provider-level status. UI branches on this for stage caption. */
  status: LMProviderStatus;
  /**
   * Download progress 0.0 → 1.0. Only meaningful during
   * status === 'downloading'. Stays at last reported value after.
   */
  downloadProgress: number;
  /** Last init error, if any. Cleared on successful init. */
  initError: Error | null;
  /**
   * Lazy-init the singleton CactusLM (download → init). Idempotent:
   *   - returns the cached instance if already ready
   *   - awaits the in-flight promise if concurrent init is happening
   *   - throws on failure
   */
  initIfNeeded: () => Promise<CactusLM>;
};

const CactusLMContext = createContext<CactusLMContextValue | null>(null);

export const useCactusLM = (): CactusLMContextValue => {
  const ctx = useContext(CactusLMContext);
  if (ctx === null) {
    throw new Error('useCactusLM must be used inside <CactusLMProvider>');
  }
  return ctx;
};

type CactusLMProviderProps = { children: ReactNode };

export const CactusLMProvider = ({ children }: CactusLMProviderProps) => {
  const lmRef = useRef<CactusLM | null>(null);
  const flagRef = useRef<LMProviderStatus>('idle');
  const initPromiseRef = useRef<Promise<CactusLM> | null>(null);
  const [status, setStatus] = useState<LMProviderStatus>('idle');
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [initError, setInitError] = useState<Error | null>(null);

  const initIfNeeded = useCallback(async (): Promise<CactusLM> => {
    // Already ready — return cached instance immediately
    if (lmRef.current && flagRef.current === 'ready') {
      return lmRef.current;
    }
    // In-flight — dedup to the same promise
    if (initPromiseRef.current) {
      return initPromiseRef.current;
    }

    flagRef.current = 'downloading';
    setStatus('downloading');
    setDownloadProgress(0);
    setInitError(null);

    initPromiseRef.current = (async () => {
      try {
        // Cache name matches what CactusLM.getModelName() would produce
        // for our model + options config: 'gemma-4-e2b-it-int8-pro'.
        // CactusLM.init() will look here via CactusFileSystem.modelExists()
        // — modelExists doesn't care HOW the cache got created, only that
        // it's at the expected path.
        const lm = new CactusLM({
          model: MODEL_NAME,
          options: { quantization: 'int8', pro: true },
        } as any);

        // Phase A — download (or cache hit if already on disk).
        // Bypassing Cactus's built-in registry: it can't resolve to
        // main-ref-only weights (see MODEL_DOWNLOAD_URL comment).
        // CactusFileSystem.downloadModel handles URLSession + zip extract
        // + cache management natively. onProgress fires 0.0 → 1.0.
        const cached = await CactusFileSystem.modelExists(MODEL_CACHE_NAME);
        if (cached) {
          // Cache hit — second launch onwards. Skip the 5.25 GB download.
          setDownloadProgress(1);
        } else {
          await CactusFileSystem.downloadModel(
            MODEL_CACHE_NAME,
            MODEL_DOWNLOAD_URL,
            (n: number) => {
              setDownloadProgress(n);
            },
          );
        }

        // Phase B — init. Maps cached weights into memory + warms CoreML
        // for ANE encoder routing. ~3-5 sec on iPhone 14 Pro Max per
        // Week 1 baseline; instant on second-launch warm cache.
        flagRef.current = 'initializing';
        setStatus('initializing');
        await lm.init();

        lmRef.current = lm;
        flagRef.current = 'ready';
        setStatus('ready');
        return lm;
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        flagRef.current = 'idle';
        initPromiseRef.current = null;
        setInitError(err);
        setStatus('failed');
        throw err;
      }
    })();

    return initPromiseRef.current;
  }, []);

  useEffect(() => {
    return () => {
      // Provider unmount = app teardown. Release the model.
      const lm = lmRef.current;
      if (lm) {
        try {
          (lm as any).destroy?.();
        } catch {
          // best-effort; model may already be released
        }
        lmRef.current = null;
        flagRef.current = 'idle';
        initPromiseRef.current = null;
      }
    };
  }, []);

  const value: CactusLMContextValue = {
    status,
    downloadProgress,
    initError,
    initIfNeeded,
  };
  return <CactusLMContext.Provider value={value}>{children}</CactusLMContext.Provider>;
};
