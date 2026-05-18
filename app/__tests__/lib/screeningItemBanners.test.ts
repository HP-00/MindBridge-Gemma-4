/**
 * MindBridge — ScreeningItem banner condition tests (M4 Gate verification).
 *
 * Pure-function coverage for `shouldShowAdaptiveFollowupBanner` (M4) and
 * `shouldShowScoreElisionBanner`. Extracted from ScreeningItem.tsx
 * so the suppression logic + elision-priority rule can be
 * exhaustively tested without rendering React.
 *
 * Truth-table coverage (M4 banner):
 *   - confidence bucket (0.6 / 0.8 / 0.95) × elision (yes / no) ×
 *     followupUsed (yes / no) × priorWasFollowup (yes / no)
 *   - Plus null lmResult edge case.
 *
 * Run: `cd app && npm test -- screeningItemBanners`
 */

import {
  shouldShowAdaptiveFollowupBanner,
  shouldShowScoreElisionBanner,
  type BannerConditionInput,
} from '../../lib/screeningItemBanners';
import type { LMScored } from '../../state/session/types';

// Test helper — produce an LMScored skeleton with the fields the banner
// functions actually inspect. Untouched fields use plausible defaults.
function makeLM(overrides: {
  scoreElided?: boolean;
  confidenceBucket?: 0.6 | 0.8 | 0.95;
  isFollowup?: boolean;
}): LMScored {
  return {
    score: overrides.scoreElided ? null : 1,
    scoreElided: overrides.scoreElided ?? false,
    rationale: 'test',
    thinking: null,
    publicRationale: 'test',
    confidenceRaw: overrides.confidenceBucket ?? 0.8,
    confidenceBucket: overrides.confidenceBucket ?? 0.8,
    rawArgs: overrides.isFollowup === true ? { __isFollowup: true } : {},
    ttftMs: 0,
    decodeTokens: 0,
    totalTimeMs: 0,
    timestampIso: '2026-05-11T00:00:00.000Z',
  };
}

describe('shouldShowScoreElisionBanner', () => {
  it('returns false when no LM result', () => {
    const input: BannerConditionInput = { lmResult: null, followupUsed: false };
    expect(shouldShowScoreElisionBanner(input)).toBe(false);
  });

  it('returns true when scoreElided', () => {
    const input: BannerConditionInput = {
      lmResult: makeLM({ scoreElided: true, confidenceBucket: 0.8 }),
      followupUsed: false,
    };
    expect(shouldShowScoreElisionBanner(input)).toBe(true);
  });

  it('returns false when score is valid', () => {
    const input: BannerConditionInput = {
      lmResult: makeLM({ scoreElided: false, confidenceBucket: 0.8 }),
      followupUsed: false,
    };
    expect(shouldShowScoreElisionBanner(input)).toBe(false);
  });

  it('is independent of followupUsed', () => {
    const elided = makeLM({ scoreElided: true });
    expect(
      shouldShowScoreElisionBanner({ lmResult: elided, followupUsed: true }),
    ).toBe(true);
    expect(
      shouldShowScoreElisionBanner({ lmResult: elided, followupUsed: false }),
    ).toBe(true);
  });
});

describe('shouldShowAdaptiveFollowupBanner (M4)', () => {
  describe('returns FALSE when', () => {
    it('lmResult is null', () => {
      expect(
        shouldShowAdaptiveFollowupBanner({ lmResult: null, followupUsed: false }),
      ).toBe(false);
    });

    it('confidenceBucket is 0.8 (medium)', () => {
      expect(
        shouldShowAdaptiveFollowupBanner({
          lmResult: makeLM({ confidenceBucket: 0.8 }),
          followupUsed: false,
        }),
      ).toBe(false);
    });

    it('confidenceBucket is 0.95 (high)', () => {
      expect(
        shouldShowAdaptiveFollowupBanner({
          lmResult: makeLM({ confidenceBucket: 0.95 }),
          followupUsed: false,
        }),
      ).toBe(false);
    });

    it('scoreElided is true (elision takes priority)', () => {
      expect(
        shouldShowAdaptiveFollowupBanner({
          lmResult: makeLM({ scoreElided: true, confidenceBucket: 0.6 }),
          followupUsed: false,
        }),
      ).toBe(false);
    });

    it('followupUsed is true (cycle already started)', () => {
      expect(
        shouldShowAdaptiveFollowupBanner({
          lmResult: makeLM({ confidenceBucket: 0.6 }),
          followupUsed: true,
        }),
      ).toBe(false);
    });

    it('lmResult is itself a followup (priorWasFollowup via __isFollowup)', () => {
      expect(
        shouldShowAdaptiveFollowupBanner({
          lmResult: makeLM({ confidenceBucket: 0.6, isFollowup: true }),
          followupUsed: false,
        }),
      ).toBe(false);
    });

    it('followupUsed AND priorWasFollowup both true (defensive)', () => {
      expect(
        shouldShowAdaptiveFollowupBanner({
          lmResult: makeLM({ confidenceBucket: 0.6, isFollowup: true }),
          followupUsed: true,
        }),
      ).toBe(false);
    });
  });

  describe('returns TRUE iff', () => {
    it('low confidence + no elision + no followupUsed + not a prior followup', () => {
      expect(
        shouldShowAdaptiveFollowupBanner({
          lmResult: makeLM({ scoreElided: false, confidenceBucket: 0.6, isFollowup: false }),
          followupUsed: false,
        }),
      ).toBe(true);
    });
  });

  describe('rawArgs edge cases', () => {
    it('treats missing __isFollowup as not a followup', () => {
      const lm: LMScored = {
        ...makeLM({ confidenceBucket: 0.6 }),
        rawArgs: {}, // no __isFollowup key at all
      };
      expect(
        shouldShowAdaptiveFollowupBanner({ lmResult: lm, followupUsed: false }),
      ).toBe(true);
    });

    it('treats __isFollowup: false as not a followup', () => {
      const lm: LMScored = {
        ...makeLM({ confidenceBucket: 0.6 }),
        rawArgs: { __isFollowup: false },
      };
      expect(
        shouldShowAdaptiveFollowupBanner({ lmResult: lm, followupUsed: false }),
      ).toBe(true);
    });

    it('treats __isFollowup: "true" string as NOT a followup (strict equality)', () => {
      // Strict === true requirement guards against accidental truthy values
      // landing in the marker. Only the canonical boolean true counts.
      const lm: LMScored = {
        ...makeLM({ confidenceBucket: 0.6 }),
        rawArgs: { __isFollowup: 'true' },
      };
      expect(
        shouldShowAdaptiveFollowupBanner({ lmResult: lm, followupUsed: false }),
      ).toBe(true);
    });

    it('treats __isFollowup: 1 as NOT a followup (strict equality)', () => {
      const lm: LMScored = {
        ...makeLM({ confidenceBucket: 0.6 }),
        rawArgs: { __isFollowup: 1 },
      };
      expect(
        shouldShowAdaptiveFollowupBanner({ lmResult: lm, followupUsed: false }),
      ).toBe(true);
    });
  });
});

describe('priority rule (elision wins over M4)', () => {
  it('elision banner true AND M4 conditions all true → only elision', () => {
    // Both banners would otherwise fire — elision wins
    const lm = makeLM({ scoreElided: true, confidenceBucket: 0.6 });
    const input: BannerConditionInput = { lmResult: lm, followupUsed: false };
    expect(shouldShowScoreElisionBanner(input)).toBe(true);
    expect(shouldShowAdaptiveFollowupBanner(input)).toBe(false);
  });
});
