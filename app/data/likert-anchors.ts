/**
 * MindBridge — Likert anchor lookup, scale-keyed.
 *
 * Important: PHQ-9 and GAD-7 anchors differ subtly in the Hindi
 * canonical translations from phqscreeners.com (Pfizer 1999):
 *
 *   PHQ-9: बिल्कुल नहीं · कई दिन · आधे से अधिक दिन · लगभग हर दिन
 *   GAD-7: बिल्कुल नहीं · कई दिनों तक · आधे से ज्यादा दिनों तक · लगभग रोज़ाना
 *
 * Both are clinically valid; the wording reflects the validated
 * source PDFs (PHQ9_Hindi for India.pdf + GAD7_Hindi for India.pdf).
 * App uses scale-keyed anchors, NOT a unified set, to preserve the
 * canonical Hindi for each instrument.
 */

import { type ScaleKey, type LikertScore } from '../state/session/types';

export type LikertAnchor = {
  value: LikertScore;
  en: string;
  hi: string;
};

export const PHQ9_ANCHORS: readonly LikertAnchor[] = [
  { value: 0, en: 'Not at all', hi: 'बिल्कुल नहीं' },
  { value: 1, en: 'Several days', hi: 'कई दिन' },
  { value: 2, en: 'More than half the days', hi: 'आधे से अधिक दिन' },
  { value: 3, en: 'Nearly every day', hi: 'लगभग हर दिन' },
] as const;

export const GAD7_ANCHORS: readonly LikertAnchor[] = [
  { value: 0, en: 'Not at all', hi: 'बिल्कुल नहीं' },
  { value: 1, en: 'Several days', hi: 'कई दिनों तक' },
  { value: 2, en: 'More than half the days', hi: 'आधे से ज्यादा दिनों तक' },
  { value: 3, en: 'Nearly every day', hi: 'लगभग रोज़ाना' },
] as const;

export const SCALE_ANCHORS: Record<ScaleKey, readonly LikertAnchor[]> = {
  phq9: PHQ9_ANCHORS,
  gad7: GAD7_ANCHORS,
};
