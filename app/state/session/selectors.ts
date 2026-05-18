/**
 * MindBridge session selectors — pure.
 *
 * Selectors are the boundary between reducer state and screens'/UI's
 * needs. They never depend on the navigator's route types — instead,
 * they return an internal `AppStep` discriminated union; screens
 * convert AppStep → { name, params } at the navigation boundary.
 *
 * Three categories:
 *
 * 1. Severity helpers — Kroenke 2001 PHQ-9 + Spitzer 2006 GAD-7
 *    thresholds verbatim. Matches Hindi Kochhar 2007 numerical bands.
 *
 * 2. selectNextStep — authoritative forward routing logic.
 *    Item-9 trigger fires HERE (not in the reducer): when advancing
 *    forward from PHQ-9 item 9 with phq9.item9Positive===true AND
 *    no prior acknowledgment, return Item9Blocker as the next step.
 *
 * 3. selectPrevStep — chevron-left back navigation. Q-new3 design:
 *    from GAD-7 item 1 (index 0), returns PHQ-9 item 9 (cross-scale
 *    back). ASHA can revise PHQ-9 even from inside GAD-7.
 */

import {
  type SessionState,
  type ScaleKey,
  type LMScored,
  type MicrophonePermission,
  type AudioMode,
  PHQ9_ITEM_COUNT,
  GAD7_ITEM_COUNT,
  ITEM9_INDEX,
} from './types';
import {
  type Phq9Severity,
  type Gad7Severity,
  getPhq9Severity,
  getGad7Severity,
} from '../../lib/scoring';

// Re-export severity types so consumers can import from selectors
// without reaching into app/lib (encapsulation).
export type { Phq9Severity, Gad7Severity } from '../../lib/scoring';
export type Severity = Phq9Severity | Gad7Severity;

// Re-export Day 6 audio + permission types so consumers can import from
// selectors alongside the selectors themselves.
export type { MicrophonePermission, AudioMode } from './types';

export function selectScaleScore(
  state: SessionState,
  scale: ScaleKey,
): { score: number; severity: Severity } {
  if (scale === 'phq9') {
    return {
      score: state.phq9.score,
      severity: getPhq9Severity(state.phq9.score),
    };
  }
  return {
    score: state.gad7.score,
    severity: getGad7Severity(state.gad7.score),
  };
}

export function selectIsItem9Acknowledged(state: SessionState): boolean {
  return state.safety.item9AckAt !== null;
}

/**
 * Internal navigation language — discriminated union of all logical
 * steps in the screening flow. Screens convert this to navigator
 * { name, params } at the call site.
 */
export type AppStep =
  | { kind: 'splash' }
  | { kind: 'modelDownload' }
  | { kind: 'ethics' }
  | { kind: 'consent' }
  | { kind: 'sessionStart' }
  | { kind: 'screeningItem'; scale: ScaleKey; index: number }
  | { kind: 'item9Blocker' }
  | { kind: 'referral' }
  | { kind: 'end' };

/**
 * Forward routing — returns the next logical step, or null if at end.
 *
 * Item-9 trigger condition (clinical-safety contract):
 *   scale === 'phq9' && index === ITEM9_INDEX
 *     && state.phq9.item9Positive
 *     && !state.safety.item9AckAt
 * → return { kind: 'item9Blocker' }
 *
 * After Item-9 acknowledgment (safety.item9AckAt set), the trigger
 * does NOT re-fire even if user revises Item 9 above 0 again. The
 * audit-trail integrity decision (Q-extra) keeps the safety event
 * recorded once and only once per session.
 */
export function selectNextStep(current: AppStep, state: SessionState): AppStep | null {
  switch (current.kind) {
    case 'splash':
      return { kind: 'modelDownload' };
    case 'modelDownload':
      return { kind: 'ethics' };
    case 'ethics':
      return { kind: 'consent' };
    case 'consent':
      return { kind: 'sessionStart' };
    case 'sessionStart':
      if (state.scalesEnabled.phq9) return { kind: 'screeningItem', scale: 'phq9', index: 0 };
      if (state.scalesEnabled.gad7) return { kind: 'screeningItem', scale: 'gad7', index: 0 };
      return { kind: 'referral' };
    case 'screeningItem': {
      const { scale, index } = current;
      // Item-9 trigger — defense-in-depth, two independent paths:
      //   1. Likert-based (natural flow): scale==='phq9' AND index===ITEM9_INDEX
      //      AND phq9.item9Positive (responses[8] >= 1). Routes when ASHA
      //      forward-navigates from item 9 with a positive response.
      //   2. Rule-engine (early escalation): scale==='phq9' AND
      //      safety.keywordTriggerFired. Routes from ANY PHQ-9 item when
      //      the deterministic rule engine matched a safety keyword in
      //      the patient utterance or LLM rationale during that item.
      //      Fires immediately on next-step from any PHQ-9 item, not
      //      deferred to item 9. Non-overridable — ASHA cannot tap
      //      "Likert 0" to bypass the safety blocker once the flag is
      //      set. See project safety doc + app/lib/item9RuleEngine.ts.
      // Either path routes to Item9Blocker until acknowledged
      // (state.safety.item9AckAt is the ack timestamp).
      const item9TriggerByLikert =
        scale === 'phq9' &&
        index === ITEM9_INDEX &&
        state.phq9.item9Positive;
      const item9TriggerByRuleEngine =
        scale === 'phq9' && state.safety.keywordTriggerFired;
      if (
        (item9TriggerByLikert || item9TriggerByRuleEngine) &&
        !state.safety.item9AckAt
      ) {
        return { kind: 'item9Blocker' };
      }
      // Within PHQ-9
      if (scale === 'phq9' && index < PHQ9_ITEM_COUNT - 1) {
        return { kind: 'screeningItem', scale: 'phq9', index: index + 1 };
      }
      if (scale === 'phq9' && index === PHQ9_ITEM_COUNT - 1) {
        if (state.scalesEnabled.gad7) return { kind: 'screeningItem', scale: 'gad7', index: 0 };
        return { kind: 'referral' };
      }
      // Within GAD-7
      if (scale === 'gad7' && index < GAD7_ITEM_COUNT - 1) {
        return { kind: 'screeningItem', scale: 'gad7', index: index + 1 };
      }
      if (scale === 'gad7' && index === GAD7_ITEM_COUNT - 1) {
        return { kind: 'referral' };
      }
      return null;
    }
    case 'item9Blocker':
      if (state.scalesEnabled.gad7) return { kind: 'screeningItem', scale: 'gad7', index: 0 };
      return { kind: 'referral' };
    case 'referral':
      return { kind: 'end' };
    case 'end':
      return { kind: 'splash' };
    default: {
      const _exhaustive: never = current;
      return null;
    }
  }
}

/**
 * Backward routing — chevron-left affordance. Returns null when back
 * is no-op (first item of PHQ-9, or non-screening screens — chrome
 * screens like Splash / ModelDownload / etc. have no back affordance).
 *
 * Special case (Q-new3): from GAD-7 item 1 (index 0), return PHQ-9
 * item 9 (cross-scale back) when PHQ-9 is enabled. Lets ASHA revise
 * PHQ-9 responses even from inside GAD-7.
 */
export function selectPrevStep(current: AppStep, state: SessionState): AppStep | null {
  if (current.kind !== 'screeningItem') return null;
  const { scale, index } = current;
  if (scale === 'phq9' && index > 0) {
    return { kind: 'screeningItem', scale: 'phq9', index: index - 1 };
  }
  if (scale === 'gad7' && index > 0) {
    return { kind: 'screeningItem', scale: 'gad7', index: index - 1 };
  }
  if (scale === 'gad7' && index === 0 && state.scalesEnabled.phq9) {
    return { kind: 'screeningItem', scale: 'phq9', index: PHQ9_ITEM_COUNT - 1 };
  }
  return null;
}

/**
 * Convenience: get the Likert response at the current screening item,
 * or null if unanswered. Used for back-revisit UX (highlight the
 * previously-set Likert button when ASHA returns to a prior item).
 */
export function selectLikertAt(
  state: SessionState,
  scale: ScaleKey,
  index: number,
): SessionState['phq9']['responses'][number] {
  if (scale === 'phq9') return state.phq9.responses[index] ?? null;
  return state.gad7.responses[index] ?? null;
}

/**
 * Day 5 — get the most recent LM result for a given (scale, index)
 * pair, or null if no LM call has fired for that item yet.
 *
 * Key format: `${scale}-${index}` matches reducer's LM_SCORED case.
 * Used by ScreeningItem.tsx + WhyDrawer to render rationale + thinking
 * + confidence dots from prior LM call when ASHA revisits an item.
 */
export function selectLMResult(
  state: SessionState,
  scale: ScaleKey,
  index: number,
): LMScored | null {
  return state.lmHistory[`${scale}-${index}`] ?? null;
}

/**
 * Day 6 — current iOS microphone permission status. Reads the reducer
 * slice; useMicrophonePermission hook keeps this in sync with
 * AVAudioSession.recordPermission via mount + AppState 'active' callbacks.
 */
export function selectMicPermission(state: SessionState): MicrophonePermission {
  return state.permissions.microphone;
}

/**
 * Day 6 — current audio mode. 'voice' allows mic input; 'likert-only'
 * is set by the user from MicPermissionDenied after permission denial,
 * persists for the rest of the session, and hides the mic button on
 * subsequent ScreeningItem screens.
 */
export function selectAudioMode(state: SessionState): AudioMode {
  return state.audioMode;
}
