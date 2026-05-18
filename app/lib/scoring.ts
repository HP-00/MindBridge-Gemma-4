/**
 * MindBridge — pure scoring + clinical-rule helpers.
 *
 * No state dependencies — all functions are pure transformations of
 * Likert response arrays + integer scores. Imported by reducer (for
 * Item-9 trigger predicate + score derivation) and selectors (for
 * severity-band lookup).
 *
 * Thresholds:
 *   PHQ-9 (Kroenke 2001, validated for Hindi by Kochhar 2007):
 *     0-4 none / 5-9 mild / 10-14 moderate / 15-19 mod-severe / 20-27 severe
 *   GAD-7 (Spitzer 2006):
 *     0-4 none / 5-9 mild / 10-14 moderate / 15-21 severe
 *
 * Item-9 trigger predicate (clinical safety contract):
 *   `responses[ITEM9_INDEX] >= 1` → mandatory Tele MANAS handoff
 *   per data/references/phq9-hindi-english.md:47-49 (rule engine,
 *   evaluated BEFORE LLM inference).
 */

import { type LikertScore, ITEM9_INDEX } from '../state/session/types';

export type Phq9Severity = 'none' | 'mild' | 'moderate' | 'mod-severe' | 'severe';
export type Gad7Severity = 'none' | 'mild' | 'moderate' | 'severe';

/** Sum of Likert responses, treating null (unanswered) as 0. */
export function sumLikertResponses(responses: (LikertScore | null)[]): number {
  return responses.reduce<number>((acc, r) => acc + (r ?? 0), 0);
}

/**
 * Item-9 trigger predicate: ANY non-zero Likert on PHQ-9 item 9
 * (zero-indexed = the 9th item) fires the mandatory blocker.
 * Per Kochhar 2007 + Pfizer PHQ-9 protocol + WHO mhGAP guidance.
 */
export function isItem9Positive(phq9Responses: (LikertScore | null)[]): boolean {
  return (phq9Responses[ITEM9_INDEX] ?? 0) >= 1;
}

/** Kroenke 2001 PHQ-9 severity bands. */
export function getPhq9Severity(score: number): Phq9Severity {
  if (score <= 4) return 'none';
  if (score <= 9) return 'mild';
  if (score <= 14) return 'moderate';
  if (score <= 19) return 'mod-severe';
  return 'severe';
}

/** Spitzer 2006 GAD-7 severity bands. */
export function getGad7Severity(score: number): Gad7Severity {
  if (score <= 4) return 'none';
  if (score <= 9) return 'mild';
  if (score <= 14) return 'moderate';
  return 'severe';
}
