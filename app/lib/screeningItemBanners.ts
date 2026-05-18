/**
 * MindBridge — ScreeningItem banner condition pure functions.
 *
 * Extracted from app/screens/ScreeningItem.tsx so the M4
 * suppression logic + elision-priority rule can be exhaustively tested
 * in Jest without rendering the screen. The original inline expressions
 * are replaced by calls to these helpers; semantics are byte-identical.
 *
 * Two mutually-prioritised banners can appear above the Likert row:
 *
 *   1. ScoreElisionBanner — model failed to emit a score integer
 *      (Phase 0 bug class A; ~15% rate at base E2B, target ≤5% post
 *      fine-tune). Takes priority over AdaptiveFollowupBanner.
 *
 *   2. AdaptiveFollowupBanner (M4) — model emitted a low-confidence
 *      result (confidence === 0.6, the lowest enum bucket). Surfaces a
 *      static bilingual clarifying question + Re-record (primary) /
 *      Skip (secondary) buttons. Max 1 cycle per screen visit per
 *      plan §M4.
 *
 * Tests at app/__tests__/lib/screeningItemBanners.test.ts cover all
 * relevant boolean combinations.
 */

import type { LMScored } from '../state/session/types';

export type BannerConditionInput = {
  /** Most recent LM result for this item (null if no LM call yet). */
  lmResult: LMScored | null;
  /**
   * Local screen state — set true when the user has tapped Re-record OR
   * Skip on the AdaptiveFollowupBanner. Caps the followup cycle at 1.
   */
  followupUsed: boolean;
};

/**
 * ScoreElisionBanner trigger — model failed to emit a score integer in
 * its tool-call args. Has priority over AdaptiveFollowupBanner (the
 * elision message is more actionable to ASHA — re-record will help; a
 * clarifying question about a missing score doesn't make sense).
 */
export function shouldShowScoreElisionBanner(input: BannerConditionInput): boolean {
  return input.lmResult?.scoreElided === true;
}

/**
 * AdaptiveFollowupBanner trigger (M4). Returns true iff ALL of:
 *   - lmResult exists
 *   - lmResult is NOT itself a followup result
 *     (rawArgs.__isFollowup !== true — covers back-nav restoration of a
 *     prior screen's second-pass LM result)
 *   - lmResult did NOT elide score (elision banner has priority)
 *   - confidenceBucket === 0.6 (low — the only confidence enum that
 *     warrants asking for clarification)
 *   - followupUsed is false (user hasn't already tapped Re-record/Skip
 *     on this screen visit)
 */
export function shouldShowAdaptiveFollowupBanner(input: BannerConditionInput): boolean {
  const { lmResult, followupUsed } = input;
  if (lmResult === null) return false;
  if (lmResult.scoreElided === true) return false;
  if (lmResult.confidenceBucket !== 0.6) return false;
  if (followupUsed) return false;
  const priorWasFollowup =
    (lmResult.rawArgs as { __isFollowup?: unknown } | undefined)?.__isFollowup === true;
  if (priorWasFollowup) return false;
  return true;
}
