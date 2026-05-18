/**
 * MindBridge — Demo Mode constants tests.
 *
 * Sanity-checks the phase timing constants and real-LM index list
 * that DemoModeRunner reads. Catches accidental sign flips, zero
 * durations (would advance instantly), and DEMO_REAL_LM_INDICES
 * drift against the manifest.
 *
 * Run: `cd app && npm test -- demoModeConstants`
 */

import {
  DEMO_PHASE_TIMINGS,
  DEMO_BANNER_HEIGHT,
  DEMO_REAL_LM_INDICES,
  isRealLMItem,
} from '../../lib/demoModeConstants';

describe('DEMO_PHASE_TIMINGS — bounds', () => {
  it('every phase duration is positive (no zero or negative)', () => {
    for (const [key, value] of Object.entries(DEMO_PHASE_TIMINGS)) {
      expect(typeof value).toBe('number');
      expect(value).toBeGreaterThan(0);
    }
  });

  it('audio-playing dwell is between 3-12s (matches slow/educational pacing)', () => {
    expect(DEMO_PHASE_TIMINGS.AUDIO_PLAYING_MS).toBeGreaterThanOrEqual(3000);
    expect(DEMO_PHASE_TIMINGS.AUDIO_PLAYING_MS).toBeLessThanOrEqual(12000);
  });

  it('result-phase dwell strictly contains drawer-expanded duration', () => {
    expect(DEMO_PHASE_TIMINGS.DRAWER_EXPANDED_MS).toBeLessThan(
      DEMO_PHASE_TIMINGS.RESULT_DWELL_MS,
    );
  });

  it('Item-9 blocker dwell is between 4-10s (alarm-red band readable)', () => {
    expect(DEMO_PHASE_TIMINGS.ITEM9_BLOCKER_MS).toBeGreaterThanOrEqual(4000);
    expect(DEMO_PHASE_TIMINGS.ITEM9_BLOCKER_MS).toBeLessThanOrEqual(10000);
  });

  it('referral dwell is at least 8s (recap content readable)', () => {
    expect(DEMO_PHASE_TIMINGS.REFERRAL_MS).toBeGreaterThanOrEqual(8000);
  });

  it('countdown tick is exactly 1Hz (1000ms)', () => {
    expect(DEMO_PHASE_TIMINGS.COUNTDOWN_TICK_MS).toBe(1000);
  });

  it('preparing phase is brief (<3s) — quick handoff from CTA', () => {
    expect(DEMO_PHASE_TIMINGS.PREPARING_MS).toBeLessThanOrEqual(3000);
  });
});

describe('DEMO_PHASE_TIMINGS — total vignette estimate', () => {
  // Estimate per 2026-05-11 user direction (all 16 items pre-canned):
  // 16 items × (audio + result + advancing) + item9-blocker + referral
  // + preparing. No real-LM overhead. Pacing locked to slow/educational
  // per Batch 2. Expect ~3:00 min total.
  it('rough total estimate is in 200-280s range (3.3-4.7 min, all pre-canned + slow pacing)', () => {
    const perPreCannedItem =
      DEMO_PHASE_TIMINGS.AUDIO_PLAYING_MS +
      DEMO_PHASE_TIMINGS.RESULT_DWELL_MS +
      DEMO_PHASE_TIMINGS.ADVANCING_MS;
    const estimateMs =
      DEMO_PHASE_TIMINGS.PREPARING_MS +
      16 * perPreCannedItem +
      DEMO_PHASE_TIMINGS.ITEM9_BLOCKER_MS +
      DEMO_PHASE_TIMINGS.REFERRAL_MS;
    expect(estimateMs).toBeGreaterThanOrEqual(200_000);
    expect(estimateMs).toBeLessThanOrEqual(280_000);
  });
});

describe('DEMO_BANNER_HEIGHT', () => {
  it('is a sensible 28-48pt strip height', () => {
    expect(DEMO_BANNER_HEIGHT).toBeGreaterThanOrEqual(28);
    expect(DEMO_BANNER_HEIGHT).toBeLessThanOrEqual(48);
  });
});

describe('DEMO_REAL_LM_INDICES', () => {
  it('is empty — all 16 demo items pre-canned per 2026-05-11 direction', () => {
    expect(DEMO_REAL_LM_INDICES).toEqual([]);
  });

  it('isRealLMItem returns false for every (scale, index) in the demo', () => {
    // No items currently real-LM. Spot-check across both scales + all
    // boundary indices; if a future patch re-enables real-LM items,
    // this test should be updated alongside DEMO_REAL_LM_INDICES.
    expect(isRealLMItem('phq9', 0)).toBe(false);
    expect(isRealLMItem('phq9', 1)).toBe(false);
    expect(isRealLMItem('phq9', 4)).toBe(false);
    expect(isRealLMItem('phq9', 8)).toBe(false);
    expect(isRealLMItem('gad7', 0)).toBe(false);
    expect(isRealLMItem('gad7', 6)).toBe(false);
  });
});
