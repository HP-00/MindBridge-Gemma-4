/**
 * MindBridge — useScreeningItemLM hook (Day 5+).
 *
 * Per-screen hook for firing `lm.complete()` against a Phase 0 fixture
 * (Day 5) or future patient utterance (Day 6+ with voice STT). Wraps:
 *   - Lazy CactusLM init via CactusLMProvider's `initIfNeeded()`
 *   - `safeReset(lm)` between every call (Phase 0 single-turn discipline)
 *   - Privacy tripwire: throws if `result.cloudHandoff === true`
 *   - Tool-call extraction with score-elision + confidence-drift handling
 *   - Cancellation via cancelled-flag closure (cleanup on unmount or
 *     rapid re-fire)
 *   - LM_SCORED action dispatch on resolve
 *
 * Architecture: the hook fires LM_SCORED only (NOT SET_LIKERT). The user
 * still taps a Likert button to commit a score — preserves "ASHA reviews
 * + decides" framing per project spec ethical scope.
 *
 * Phase 0 byte-identity:
 *   - System prompt verbatim from app/lib/prompts.ts SYSTEM_PROMPT_PHQ9_HINDI
 *   - LM options verbatim from app/lib/lmConstants.ts PHASE0_LM_OPTIONS
 *   - User message format verbatim from BatchTester's buildLikertUserMessage:
 *     `आइटम: ${item_hindi}\nरोगी का जवाब: ${patient_utterance}\n\n
 *     इस जवाब को 0-3 के पैमाने पर स्कोर करें।`
 *   - lm.reset() between every call
 *
 * Phase 0 measured floor: tool selection 100%, JSON validity 76.9%,
 * Item-9 sensitivity 100%. Day 5 must reproduce these within ±5pp;
 * larger drift triggers debug pass before Day 6.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { NativeModules } from 'react-native';
import type { CactusLM } from 'cactus-react-native';
import { useCactusLM } from '../state/lm/CactusLMContext';
import { useSessionDispatch } from '../state/session/SessionContext';
import { interpretResponseTool } from '../lib/tools';
import { SYSTEM_PROMPT_PHQ9_HINDI } from '../lib/prompts';
import {
  PHASE0_LM_OPTIONS,
  CONFIDENCE_BUCKETS,
  type ConfidenceBucket,
} from '../lib/lmConstants';
import { extractThinkingTrace } from '../lib/extractThinkingTrace';
import {
  checkItem9Utterance,
  type Item9RuleMatch,
} from '../lib/item9RuleEngine';
import type { LikertScore, LMScored, ScaleKey } from '../state/session/types';

// fix: native Gemma 4 audio path needs int16 sample array (number[]),
// NOT a file path string. Phase 0 BatchTester (runAudioProbeA at
// app/spike/BatchTester.tsx:508-555) is the canonical pattern that empirically
// worked on iPhone 17 Pro simulator (Phase 0 evidence).
// `NativePaths.readWavSamples(path)` is a custom Swift bridge method
// (NativePaths.swift:142) that reads a 16 kHz mono int16 WAV and returns
// the samples as a JS number array.
type NativePathsModule = {
  bundlePath: string;
  documentsPath: string;
  readWavSamples?: (path: string) => Promise<number[]>;
};
const nativePaths = NativeModules.NativePaths as NativePathsModule | undefined;

export type LMCallStatus = 'idle' | 'scoring' | 'done' | 'error';

/**
 * Fixture/live input shape — accepts EITHER text utterance (Day 5 DEV
 * fixture replay path) OR audio file path (production live path).
 *
 * strategic pivot (2026-05-10): native Gemma 4 audio is the
 * production audio path. When `audioFilePath` is provided, the hook reads
 * the WAV's int16 samples via `NativePaths.readWavSamples()` and passes
 * them to `lm.complete({ ..., audio: int16Samples })` for a single
 * multimodal forward pass per Phase 0 evidence evidence (canonical pattern
 * in app/spike/BatchTester.tsx:508-555 runAudioProbeA). When only
 * `patient_utterance` is provided, the text-only path is used (preserves
 * Phase 0 fixture replay capability for Phase0Harness DEV runs).
 *
 * One of `patient_utterance` OR `audioFilePath` must be provided.
 */
export type FixtureInput = {
  /** Stable fixture ID, e.g. "phq9-i0-l0-postnatal_mother-01" or "live-audio-phq9-2-1234567890". */
  id: string;
  /** Which scale this fixture targets. */
  scale: ScaleKey;
  /** Item index within scale (0-based). */
  itemIndex: number;
  /** Hindi item text. */
  item_hindi: string;
  /** Hindi (or code-switched) patient utterance — text path (DEV fixture replay). */
  patient_utterance?: string;
  /**
   * Absolute path to a 16 kHz mono int16 WAV file — native Gemma audio path.
   * production path: produced by useAudioCapture, parsed via
   * `NativePaths.readWavSamples()` Swift bridge into int16 samples,
   * then passed to `lm.complete({ audio: int16Samples })` for
   * single-multimodal-pass Hindi scoring via the USM conformer encoder.
   */
  audioFilePath?: string;
  /**
   * M4: when true, this scoreFixture call is the SECOND LM call in an
   * adaptive-followup cycle (low-confidence first call → ASHA read
   * clarifying question → patient re-recorded → this call). The marker
   * travels into the resulting LMScored.rawArgs.__isFollowup so the UI
   * can suppress the AdaptiveFollowupBanner from re-appearing on the
   * follow-up's result (max 1 cycle per visit per plan §M4). The hook
   * itself treats followup calls identically to first calls — same
   * tools, same prompt, same audio path; the flag is purely an audit
   * marker for UI banner suppression.
   */
  isFollowup?: boolean;
};

export type UseScreeningItemLMResult = {
  callStatus: LMCallStatus;
  scored: LMScored | null;
  callError: Error | null;
  /**
   * Fire `lm.complete()` for the given fixture. Returns the LMScored
   * payload on success, or null if cancelled or failed. Dispatches
   * LM_SCORED automatically on resolve.
   */
  scoreFixture: (fixture: FixtureInput) => Promise<LMScored | null>;
};

/**
 * Snap raw confidence to nearest valid enum bucket. Pre-fine-tune drift
 * (e.g. 0.9 → 0.95) is tracked separately in LMScored.confidenceRaw.
 */
function snapToConfidenceBucket(raw: number): ConfidenceBucket {
  let nearest: ConfidenceBucket = CONFIDENCE_BUCKETS[0];
  let minDist = Math.abs(raw - nearest);
  for (const b of CONFIDENCE_BUCKETS) {
    const d = Math.abs(raw - b);
    if (d < minDist) {
      nearest = b;
      minDist = d;
    }
  }
  return nearest;
}

/**
 * Phase 0 user message format — verbatim from BatchTester
 * buildLikertUserMessage. Byte-identity preserves measurement floor.
 */
function buildLikertUserMessage(
  item_hindi: string,
  patient_utterance: string,
): string {
  return `आइटम: ${item_hindi}\nरोगी का जवाब: ${patient_utterance}\n\nइस जवाब को 0-3 के पैमाने पर स्कोर करें।`;
}

/**
 * Audio user message — native Gemma audio path. Byte-identical
 * to Phase 0 BatchTester runAudioProbeA (app/spike/BatchTester.tsx:543).
 * The patient response is in the audio array passed alongside; we tell
 * the model to listen rather than read.
 */
function buildAudioUserMessage(item_hindi: string): string {
  return `आइटम: ${item_hindi}\n\nरोगी का जवाब (audio):\n\nइस जवाब को 0-3 के पैमाने पर स्कोर करें।`;
}

/**
 * Mirror of BatchTester safeReset (lines 835-841): defensive against
 * Cactus issue #599 patterns. Best-effort — continues if reset isn't
 * supported on this build.
 */
async function safeReset(lm: CactusLM): Promise<void> {
  try {
    await (lm as any).reset?.();
  } catch {
    // best-effort
  }
}

/**
 * M5 — Build a synthetic LMScored for a pre-LM rule-engine match.
 *
 * Used when the rule engine short-circuits the LM call (text path with
 * patient_utterance matching a safety keyword). Score forced to 1
 * (minimum positive Likert per PHQ-9), confidence pinned to 0.95
 * (rule engine is deterministic — no LLM uncertainty), rawArgs carries
 * the full match record for WhyDrawer transparency.
 *
 * Compare to the post-LM override path (inline below in scoreFixture):
 * post-LM keeps the LLM's raw output and PREPENDS a rule-engine prefix
 * to rationale/publicRationale + overrides score to max(score, 1).
 * This function is for pre-LM case ONLY where no LLM output exists.
 */
function buildRuleEngineSyntheticScored(
  match: Item9RuleMatch,
  source: 'pre-lm-text',
): LMScored {
  const keywordsList = match.matchedKeywords.join(', ');
  const auditPrefix = `[rule_engine:${match.category}:${source}:${match.matchedKeywords.join(',')}]`;
  const publicNote = `Item-9 safety keyword pre-filter matched: ${keywordsList} (${match.category}). Safety route active — Item9Blocker will appear on next step.`;
  return {
    score: 1,
    scoreElided: false,
    rationale: `${auditPrefix} ${publicNote}`,
    thinking: null,
    publicRationale: publicNote,
    confidenceRaw: 0.95,
    confidenceBucket: 0.95,
    rawArgs: {
      __ruleEngine: match,
      __source: source,
      __syntheticPreLM: true,
    } as Record<string, unknown>,
    ttftMs: 0,
    decodeTokens: 0,
    totalTimeMs: 0,
    timestampIso: new Date().toISOString(),
  };
}

export function useScreeningItemLM(): UseScreeningItemLMResult {
  const { initIfNeeded } = useCactusLM();
  const dispatch = useSessionDispatch();
  const [callStatus, setCallStatus] = useState<LMCallStatus>('idle');
  const [scored, setScored] = useState<LMScored | null>(null);
  const [callError, setCallError] = useState<Error | null>(null);

  /**
   * Cancellation closure: each scoreFixture invocation creates a new
   * { cancelled: boolean } object and stashes it here. Subsequent
   * calls flip the previous flag, so stale results don't dispatch.
   */
  const cancelRef = useRef<{ cancelled: boolean } | null>(null);

  // Cleanup any in-flight call on screen unmount
  useEffect(() => {
    return () => {
      if (cancelRef.current) cancelRef.current.cancelled = true;
    };
  }, []);

  const scoreFixture = useCallback(
    async (fixture: FixtureInput): Promise<LMScored | null> => {
      // Cancel previous call (if any)
      if (cancelRef.current) cancelRef.current.cancelled = true;
      const flag = { cancelled: false };
      cancelRef.current = flag;

      setCallStatus('scoring');
      setCallError(null);

      try {
        const lm = await initIfNeeded();
        if (flag.cancelled) return null;

        await safeReset(lm);
        if (flag.cancelled) return null;

        // (fix): route on input shape. Audio path (production)
        // takes precedence over text path (DEV fixture replay) when
        // both are present. The audio path uses native Gemma 4 USM
        // conformer encoder via lm.complete({ audio: int16Samples })
        // per Phase 0 BatchTester runAudioProbeA at app/spike/
        // BatchTester.tsx:508-555 (the canonical pattern that worked
        // on iPhone 17 Pro sim per Phase 0 evidence).
        // CACTUS API NOTE: `audio` is an int16 number[] array, NOT a
        // file path string array. The native bridge
        // NativePaths.readWavSamples(path) handles WAV parsing.
        const useAudio = typeof fixture.audioFilePath === 'string' && fixture.audioFilePath.length > 0;

        // ============================================================
        // M5: Item-9 rule engine — pre-LM short-circuit (text path only)
        // ============================================================
        // Per project safety doc: safety rules evaluated BEFORE LLM
        // inference. Text-fixture path (Phase0Harness DEV replay) has
        // `fixture.patient_utterance` available before lm.complete();
        // we scan it for keyword matches and short-circuit if matched.
        //
        // Audio path delegates to the post-LM check below — production
        // audio has no patient_utterance text before the LM call
        // (user message says "रोगी का जवाब (audio):" with no body).
        //
        // PHQ-9 only: GAD-7 has no parallel safety contract. If a
        // GAD-7 utterance accidentally contains an Item-9 phrase, the
        // post-LM defense-in-depth check still catches it (rule engine
        // doesn't filter on scale at the post-LM site).
        if (
          fixture.scale === 'phq9' &&
          !useAudio &&
          typeof fixture.patient_utterance === 'string' &&
          fixture.patient_utterance.length > 0
        ) {
          const preMatch = checkItem9Utterance(fixture.patient_utterance);
          if (preMatch.triggerItem9) {
            const syntheticScored: LMScored = buildRuleEngineSyntheticScored(
              preMatch,
              'pre-lm-text',
            );
            if (!flag.cancelled) {
              setScored(syntheticScored);
              setCallStatus('done');
              dispatch({
                type: 'LM_SCORED',
                scale: fixture.scale,
                index: fixture.itemIndex,
                payload: syntheticScored,
              });
              dispatch({ type: 'ITEM9_RULE_ENGINE_FIRED' });
            }
            return syntheticScored;
          }
        }
        const userMessage = useAudio
          ? buildAudioUserMessage(fixture.item_hindi)
          : buildLikertUserMessage(
              fixture.item_hindi,
              fixture.patient_utterance ?? '',
            );

        let audioSamples: number[] | undefined;
        if (useAudio) {
          if (!nativePaths?.readWavSamples) {
            throw new Error(
              'NativePaths.readWavSamples not linked — rebuild app after audio refactor.',
            );
          }
          audioSamples = await nativePaths.readWavSamples(
            fixture.audioFilePath as string,
          );
          if (flag.cancelled) return null;
        }

        const completeArgs: Record<string, unknown> = {
          messages: [
            { role: 'system', content: SYSTEM_PROMPT_PHQ9_HINDI },
            { role: 'user', content: userMessage },
          ],
          tools: [interpretResponseTool],
          options: { ...PHASE0_LM_OPTIONS },
        };
        if (useAudio && audioSamples) {
          completeArgs.audio = audioSamples;
        }

        const result = await lm.complete(completeArgs as any);

        if (flag.cancelled) return null;

        // Privacy tripwire — throw if Cactus escalated to cloud
        if ((result as any).cloudHandoff === true) {
          throw new Error(
            'PRIVACY VIOLATION (LM): cloudHandoff=true — request left the device',
          );
        }

        const fc = result.functionCalls?.[0];
        const args = (fc?.arguments ?? {}) as Record<string, unknown>;

        // Score extraction with elision detection
        const rawScore = args.score;
        const score: LikertScore | null =
          typeof rawScore === 'number' && [0, 1, 2, 3].includes(rawScore)
            ? (rawScore as LikertScore)
            : null;
        const scoreElided = score === null;

        // Rationale + thinking-trace extraction
        const rationale =
          typeof args.rationale === 'string' ? args.rationale : '';
        const { thinking, public: publicRationale } =
          extractThinkingTrace(rationale);

        // Confidence: keep raw + bucket
        const confidenceRaw =
          typeof args.confidence === 'number' ? args.confidence : 0.6;
        const confidenceBucket = snapToConfidenceBucket(confidenceRaw);

        // ============================================================
        // M5: Item-9 rule engine — post-LM check
        // ============================================================
        // Runs on LLM's emitted patient_utterance echo (Hindi) + rationale
        // text (English) on PHQ-9 items. The audio path's primary safety
        // check is here (no pre-LM text was available); the text path's
        // pre-LM check above usually catches first, but the post-LM
        // check still runs as defense-in-depth in case the LLM's echo
        // surfaces a phrase the patient utterance didn't (rare; the LLM
        // sometimes paraphrases).
        //
        // On match: override score to max(score, 1), prepend rule-engine
        // prefix to rationale + publicRationale (audit trail visible in
        // WhyDrawer), preserve LLM's raw output via rawArgs. Dispatch
        // ITEM9_RULE_ENGINE_FIRED after LM_SCORED so safety state flag
        // sets and selectNextStep routes to Item9Blocker on next-step.
        //
        // PHQ-9 only: GAD-7 safety contract is separate (none in MVP).
        let finalScore: LikertScore | null = score;
        let finalRationale = rationale;
        let finalPublicRationale = publicRationale;
        let finalRawArgs: Record<string, unknown> = args;
        let postLMRuleEngineFired = false;
        if (fixture.scale === 'phq9') {
          const echoText =
            typeof args.patient_utterance === 'string'
              ? args.patient_utterance
              : '';
          const combinedText = `${echoText}\n${rationale}`;
          const postMatch = checkItem9Utterance(combinedText);
          if (postMatch.triggerItem9) {
            postLMRuleEngineFired = true;
            const overrideScore: LikertScore =
              score === null || score < 1 ? 1 : score;
            finalScore = overrideScore;
            const auditPrefix = `[rule_engine:${postMatch.category}:${useAudio ? 'post-lm-audio' : 'post-lm-text'}:${postMatch.matchedKeywords.join(',')}]`;
            finalRationale = `${auditPrefix} ${rationale}`.trim();
            finalPublicRationale = `${auditPrefix} ${publicRationale}`.trim();
            finalRawArgs = {
              ...args,
              __ruleEngine: postMatch,
              __source: useAudio ? 'post-lm-audio' : 'post-lm-text',
            };
          }
        }

        // M4 — adaptive-followup audit marker. ScreeningItem suppresses
        // the AdaptiveFollowupBanner when lmResult.rawArgs.__isFollowup
        // is truthy (max 1 cycle per visit). Marker also useful for
        // post-hoc analysis (Week 3 fine-tune evaluation) to identify
        // which scores came from 2-turn followup vs 1-turn first-pass.
        if (fixture.isFollowup === true) {
          finalRawArgs = {
            ...finalRawArgs,
            __isFollowup: true,
          };
        }

        const lmScored: LMScored = {
          score: finalScore,
          // scoreElided reflects the LLM's behavior (whether it emitted
          // a valid score integer). The rule-engine override is
          // tracked separately via rawArgs.__ruleEngine; the elision
          // banner should still fire if the LLM elided, even when
          // rule engine forced a non-null final score.
          scoreElided,
          rationale: finalRationale,
          thinking,
          publicRationale: finalPublicRationale,
          confidenceRaw,
          confidenceBucket,
          rawArgs: finalRawArgs,
          ttftMs: (result as any).timeToFirstTokenMs ?? 0,
          decodeTokens: (result as any).decodeTokens ?? 0,
          totalTimeMs: (result as any).totalTimeMs ?? 0,
          timestampIso: new Date().toISOString(),
        };

        if (!flag.cancelled) {
          setScored(lmScored);
          setCallStatus('done');
          dispatch({
            type: 'LM_SCORED',
            scale: fixture.scale,
            index: fixture.itemIndex,
            payload: lmScored,
          });
          if (postLMRuleEngineFired) {
            dispatch({ type: 'ITEM9_RULE_ENGINE_FIRED' });
          }
        }
        return lmScored;
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        if (!flag.cancelled) {
          setCallError(err);
          setCallStatus('error');
        }
        return null;
      }
    },
    [initIfNeeded, dispatch],
  );

  return { callStatus, scored, callError, scoreFixture };
}
