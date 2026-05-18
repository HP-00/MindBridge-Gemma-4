/**
 * MindBridge — Cactus LM constants (Day 5+).
 *
 * Phase 0 byte-identity discipline. These values appear verbatim in
 * data/phase0-evidence/phase0-likert-2026-05-04_17-28-02.json meta block.
 * Day 5 reuses them unchanged so the integrated-UI baseline is comparable
 * to the Phase 0 headless-harness baseline (76.9% JSON validity floor).
 *
 * DO NOT modify these constants without re-baselining Phase 0 fixtures.
 * Any drift contaminates Week 3 fine-tune before/after measurement.
 */

/**
 * Cactus registry slug (NOT a cache-name; NOT a file path).
 *
 * (2026-05-16) — TestFlight pivot from sideloaded bundle to
 * runtime download. Apple's 4 GB uncompressed bundle cap blocked the
 * earlier `gemma-4-e2b-it-int8-apple` bundle-path approach (~5.95 GB IPA).
 *
 * This slug is handed to `new CactusLM({ model: MODEL_NAME, options:
 * { quantization: 'int8', pro: true } })`. CactusLM.init() composes the
 * cache directory name from this slug + the resolved quantization + pro
 * flag — for us that's `gemma-4-e2b-it-int8-pro` (see CactusLM.js
 * getModelName() at line 218). The Documents-relative path becomes
 * `cactus/models/gemma-4-e2b-it-int8-pro/`.
 *
 * DO NOT include the `-int8-apple` suffix here. Cactus generates it
 * internally; passing the fully-suffixed name causes init() to look up
 * the wrong cache key.
 */
export const MODEL_NAME = 'gemma-4-e2b-it';

/**
 * Cache directory name CactusFileSystem uses (matches CactusLM.getModelName()
 * output for our model + options config). MUST match what
 * `new CactusLM({ model: MODEL_NAME, options: { quantization: 'int8',
 * pro: true } })` produces.
 *
 * Used in our bypass-registry download path below.
 */
export const MODEL_CACHE_NAME = 'gemma-4-e2b-it-int8-pro';

/**
 * Hardcoded download URL — Cactus's built-in registry CAN'T resolve to
 * this file because of two compounding constraints:
 *
 *   1. The int8-apple.zip (5.25 GB) lives ONLY on the `main` ref of
 *      `Cactus-Compute/gemma-4-E2B-it`. No tag (v1.12 / v1.13 / v1.14)
 *      has it — those tags only carry int4 + int4-apple zips.
 *   2. Cactus's `modelRegistry.js:24` version filter only considers tags
 *      <= runtime (currently `1.13.1`). So even if a hypothetical v1.15
 *      shipped int8-apple, this client wouldn't reach it.
 *
 * Bypass: skip `CactusLM.download()` (which calls getRegistry()), call
 * `CactusFileSystem.downloadModel(MODEL_CACHE_NAME, MODEL_DOWNLOAD_URL,
 * onProgress)` directly. CactusLM.init() will then find the cached
 * extracted weights at `Documents/cactus/models/MODEL_CACHE_NAME/` and
 * proceed normally — modelExists() doesn't care HOW the cache got there.
 *
 * Empirically verified 2026-05-16 via WebFetch on `huggingface.co/api/
 * models/Cactus-Compute/gemma-4-E2B-it/tree/main/weights`: all 4 zips
 * present on main; int8-apple = 5,253,013,958 bytes.
 *
 * Pinning to `main` (not a commit SHA) — file is unlikely to change in
 * the hackathon window. If publish history matters post-deadline, swap
 * to the commit SHA of the latest weights upload.
 */
export const MODEL_DOWNLOAD_URL =
  'https://huggingface.co/Cactus-Compute/gemma-4-E2B-it/resolve/main/weights/gemma-4-e2b-it-int8-apple.zip';

/**
 * Phase 0 LM call options — passed to `lm.complete({options: ...})`.
 *
 * `cloudHandoffThreshold` is intentionally NOT included here — Phase 0's
 * BatchTester only set it on STT_OPTIONS; LM-side privacy is enforced
 * via runtime assertion (`assertNoCloudHandoff(result, 'LM')`) on every
 * result. Including the threshold in lmOptions would diverge from Phase
 * 0 byte-identity.
 */
export const PHASE0_LM_OPTIONS = {
  temperature: 0,
  maxTokens: 256,
  telemetryEnabled: false,
  confidenceThreshold: 0,
  enableThinking: false,
  forceTools: true,
} as const;

/**
 * Three-value confidence enum from `interpret_response` schema.
 * Base E2B drifts off enum ~8% of the time (e.g. emits 0.9). UI snaps
 * raw confidence to nearest bucket for the why-drawer dot indicator;
 * raw value preserved in LMScored.confidenceRaw for Week 3 analysis.
 */
export const CONFIDENCE_BUCKETS = [0.6, 0.8, 0.95] as const;
export type ConfidenceBucket = (typeof CONFIDENCE_BUCKETS)[number];
