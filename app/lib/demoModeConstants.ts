/**
 * Demo Mode runner constants — phase timings + banner styling.
 *
 * Slow / educational pacing per plan Batch 2: ~8-10s per UI phase. ALL
 * 16 items now use pre-canned LMScored dispatches (no real lm.complete()
 * calls during demo) per 2026-05-11 user direction — fully deterministic
 * playback, ~3:00 min total runtime, no LM init dependency. The
 * BatchTester (DEV-only Phase 0 harness) remains the path for verifying
 * real on-device inference.
 *
 * All timings in milliseconds; cast where Animated/setTimeout needs.
 */

export const DEMO_PHASE_TIMINGS = {
  /** Initial dwell while LM warms up (initIfNeeded resolves) + first WAV loads. */
  PREPARING_MS: 1500,
  /** Item-header + audio playback + waveform animation, pre-canned items. */
  AUDIO_PLAYING_MS: 6000,
  /** Total dwell on the "result" view (Likert highlight + WhyDrawer expand + collapse) after LM resolves. */
  RESULT_DWELL_MS: 7000,
  /** WhyDrawer auto-expanded duration. Inside RESULT_DWELL_MS so collapse + advance fits. */
  DRAWER_EXPANDED_MS: 4000,
  /** Cross-fade between items. */
  ADVANCING_MS: 1000,
  /** Item9Blocker dwell before auto-ack (alarm-red band visible, helpline numbers readable). */
  ITEM9_BLOCKER_MS: 5500,
  /** Referral preview dwell before recap card. */
  REFERRAL_MS: 12000,
  /** Banner countdown tick interval (1Hz). */
  COUNTDOWN_TICK_MS: 1000,
} as const;

/** Total banner strip height. */
export const DEMO_BANNER_HEIGHT = 36;

/**
 * Indices where the demo runs real lm.complete({audio}) calls.
 *
 * Currently EMPTY (2026-05-11 user direction: all 16 items pre-canned
 * for fully deterministic playback). The field + accessor are retained
 * so re-enabling real-LM items in the future is a one-line edit here
 * without touching DemoModeRunner's state-machine wiring.
 */
export const DEMO_REAL_LM_INDICES: ReadonlyArray<{
  scale: 'phq9' | 'gad7';
  index: number;
}> = [];

/** True if (scale, index) is a real-LM item in the demo. */
export function isRealLMItem(scale: 'phq9' | 'gad7', index: number): boolean {
  return DEMO_REAL_LM_INDICES.some(e => e.scale === scale && e.index === index);
}
