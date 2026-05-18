/**
 * MindBridge — shared screening item content type.
 *
 * Used by phq9-items.ts + gad7-items.ts to keep the item shape
 * identical across scales. The `tag` field is a short clinical
 * identifier used in referral preview output and (Day 5+) for
 * tying patient utterances to the intended instrument item in
 * Cactus tool-call rationales.
 */

export type ScreeningItemContent = {
  /** Zero-indexed position within scale (PHQ-9: 0-8; GAD-7: 0-6). */
  index: number;
  /** English canonical wording (Kroenke 2001 / Spitzer 2006). */
  en: string;
  /** Hindi canonical wording (phqscreeners.com Hindi for India). */
  hi: string;
  /** Short clinical identifier (e.g., 'anhedonia', 'self-harm'). */
  tag: string;
};
