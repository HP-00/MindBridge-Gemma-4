/**
 * MindBridge session state — types + initial state.
 *
 * Single-session lifecycle by design. Per scope decisions
 * 2026-04-27 §1: NO MMKV, NO AsyncStorage, NO cross-session persistence.
 * Force-kill clears state; session ends on referral generated or RESET.
 *
 * State shape: scale-keyed with elevated `safety` slice. Matches SMART
 * Mental Health Andhra Pradesh deployment precedent. The Item-9 audit
 * trail (`safety.item9AckAt`) is set-once monotonic — never cleared,
 * even if ASHA navigates back and reduces Item 9 below 1. Per FDA
 * digital-health audit-log norms.
 *
 * Day 5 additions: LMScored type + lmHistory slice + LM_SCORED action.
 * LM_SCORED is dispatched by useScreeningItemLM hook after each LM call;
 * stores per-item rationale + confidence + bug-class flags. Distinct from
 * SET_LIKERT (which the user dispatches by tapping a Likert button).
 * LM informs the ASHA's decision; doesn't make it.
 */

export type LikertScore = 0 | 1 | 2 | 3;

export type ScaleKey = 'phq9' | 'gad7';

export const PHQ9_ITEM_COUNT = 9 as const;
export const GAD7_ITEM_COUNT = 7 as const;
export const ITEM9_INDEX = 8 as const;

/**
 * Display-style scale names for UI. Maps internal state keys
 * ('phq9' / 'gad7') to display strings ('PHQ-9' / 'GAD-7').
 * Literal-typed so consumers (e.g., ProgressIndicator's narrowed
 * `scale: 'PHQ-9' | 'GAD-7'` prop) accept it without casting.
 */
export const SCALE_DISPLAY: Record<ScaleKey, 'PHQ-9' | 'GAD-7'> = {
  phq9: 'PHQ-9',
  gad7: 'GAD-7',
};

/**
 * Day 6 — iOS microphone permission tri-state. Mirrors
 * AVAudioSession.RecordPermission verbatim. 'undetermined' = not yet
 * prompted; 'denied' is terminal under iOS one-prompt-per-install rule
 * (re-grant requires Settings deep-link via Linking.openSettings()).
 */
export type MicrophonePermission = 'undetermined' | 'granted' | 'denied';

/**
 * Day 6 — session-scoped audio capture mode. 'voice' allows mic input;
 * 'likert-only' is set by the user explicitly from MicPermissionDenied
 * after permission denial. Persists for the rest of the session; resets
 * to 'voice' on START_SESSION (since INITIAL_STATE returns to 'voice').
 * v1.1 may add a Settings-screen toggle to revert mid-session.
 */
export type AudioMode = 'voice' | 'likert-only';

export type Phq9State = {
  responses: (LikertScore | null)[];
  score: number;
  item9Positive: boolean;
};

export type Gad7State = {
  responses: (LikertScore | null)[];
  score: number;
};

/**
 * Day 5 — LMScored payload.
 *
 * Stores per-fixture-replay LM result. Three rationale fields preserved
 * deliberately:
 *   - `rationale`: raw model output, byte-identical to Phase 0 evidence
 *     `rawArgs.rationale` field. For audit fidelity.
 *   - `thinking`: extracted <|channel>thought<channel|> trace, or null
 *     if base model output (no markers). Pre-fine-tune always null.
 *   - `publicRationale`: rationale with thinking trace stripped, or
 *     equal to `rationale` if no thinking trace. UI renders this in
 *     the why-drawer's main rationale area.
 *
 * Bug-class flags surfaced honestly:
 *   - `scoreElided`: model omitted `score` integer (15% on base E2B per
 *     Phase 0 measurement). UI renders the elision banner. Pre-validated
 *     Week 3 fine-tune target per Phase 0 evidence.
 *   - `confidenceRaw` vs `confidenceBucket`: drift to non-enum values
 *     (e.g. 0.9) preserved as raw, snapped to nearest valid bucket for
 *     UI dot-indicator. Both stored. 8% on base.
 */
export type LMScored = {
  /** Likert score 0-3, or null if model elided the field. */
  score: LikertScore | null;
  /** True iff model didn't emit a valid score integer. */
  scoreElided: boolean;
  /** Raw rationale string, byte-identical to model output. */
  rationale: string;
  /** Extracted thinking trace, null pre-fine-tune. */
  thinking: string | null;
  /** Rationale with thinking trace stripped (or equal to rationale if none). */
  publicRationale: string;
  /** Raw confidence as emitted (may be non-enum). */
  confidenceRaw: number;
  /** Snapped to nearest valid bucket [0.6, 0.8, 0.95]. */
  confidenceBucket: 0.6 | 0.8 | 0.95;
  /** Full args object from result.functionCalls[0].arguments. */
  rawArgs: Record<string, unknown>;
  ttftMs: number;
  decodeTokens: number;
  totalTimeMs: number;
  /** ISO timestamp of LM_SCORED dispatch. */
  timestampIso: string;
};

/**
 * Day 5 — lmHistory key format: `${ScaleKey}-${number}` (e.g. "phq9-3").
 * Allows O(1) lookup by selectLMResult; survives back-navigation
 * (per-item history accumulates as ASHA progresses).
 */
export type SessionState = {
  phq9: Phq9State;
  gad7: Gad7State;
  safety: {
    item9AckAt: string | null;
    /**
     * Day 6 M5 — set-once monotonic flag indicating the deterministic
     * Item-9 rule engine matched a safety keyword in either the
     * patient utterance (text path) or the LLM's emitted echo +
     * rationale text (audio path). ORs with phq9.item9Positive in
     * selectNextStep to route to Item9Blocker regardless of which
     * Likert ASHA taps. NEVER cleared within a session — preserves
     * audit trail per FDA digital-health norms. Reset only via
     * RESET_SESSION / START_SESSION.
     */
    keywordTriggerFired: boolean;
  };
  scalesEnabled: { phq9: boolean; gad7: boolean };
  sessionStartedAt: string | null;
  lmHistory: Record<string, LMScored>;
  /**
   * Day 6 — iOS mic permission status. Resets to 'undetermined' on
   * START_SESSION; useMicrophonePermission hook re-syncs from native
   * AVAudioSession on first ScreeningItem mount + on app foreground.
   */
  permissions: {
    microphone: MicrophonePermission;
  };
  /**
   * Day 6 — voice vs. likert-only audio mode. User opts to 'likert-only'
   * via MicPermissionDenied screen when permission is denied. Mic button
   * is hidden (not disabled) for the rest of the session in that mode.
   */
  audioMode: AudioMode;
};

export type SessionAction =
  | { type: 'START_SESSION' }
  | { type: 'MODEL_READY' }
  | { type: 'ETHICS_ACKED' }
  | { type: 'CONSENT_CONFIRMED' }
  | { type: 'BEGIN_SCREENING'; scales: { phq9: boolean; gad7: boolean } }
  | { type: 'SET_LIKERT'; scale: ScaleKey; index: number; value: LikertScore }
  | { type: 'ITEM9_ACK' }
  | { type: 'SHARE_REFERRAL' }
  | { type: 'LM_SCORED'; scale: ScaleKey; index: number; payload: LMScored }
  | {
      /**
       * Day 6 M5 — dispatched by useScreeningItemLM when the deterministic
       * Item-9 rule engine matched a safety keyword. Sets
       * safety.keywordTriggerFired=true (set-once monotonic). Match
       * metadata travels in the paired LM_SCORED's lmScored.rawArgs.__ruleEngine
       * and the rationale text prefix; this action carries only the flag.
       */
      type: 'ITEM9_RULE_ENGINE_FIRED';
    }
  | { type: 'SET_MICROPHONE_PERMISSION'; status: MicrophonePermission }
  | { type: 'SET_AUDIO_MODE'; mode: AudioMode }
  | { type: 'RESET_SESSION' };

export const INITIAL_STATE: SessionState = {
  phq9: {
    responses: Array<LikertScore | null>(PHQ9_ITEM_COUNT).fill(null),
    score: 0,
    item9Positive: false,
  },
  gad7: {
    responses: Array<LikertScore | null>(GAD7_ITEM_COUNT).fill(null),
    score: 0,
  },
  safety: {
    item9AckAt: null,
    keywordTriggerFired: false,
  },
  scalesEnabled: {
    phq9: true,
    gad7: true,
  },
  sessionStartedAt: null,
  lmHistory: {},
  permissions: {
    microphone: 'undetermined',
  },
  audioMode: 'voice',
};
