/**
 * MindBridge — Lakshmi vignette manifest tests.
 *
 * Validates the demo-mode vignette content shape + total-score
 * invariants that the Demo Mode runner + recap card depend on.
 *
 * Specifically:
 *   - Every item has all required fields populated.
 *   - PHQ-9 + GAD-7 totals match prototype 07 mock (19/27 + 12/21).
 *   - Item-9 (PHQ-9 index 8) has score ≥ 1 — guarantees the
 *     Item9Blocker phase triggers in the demo flow.
 *   - All audio filenames are unique (no overwrites during TTS gen).
 *   - Real-LM items are exactly the indices declared in
 *     demoModeConstants.DEMO_REAL_LM_INDICES — no drift.
 *   - Persona-fit smoke: PHQ-9 hot items (1/3/4/7 per personas.md)
 *     score ≥ 2 each; GAD-7 hot items (1/3/4) score ≥ 2 each.
 *
 * Run: `cd app && npm test -- lakshmiVignette`
 */

import {
  LAKSHMI_VIGNETTE,
  LAKSHMI_TOTALS,
  getVignetteItem,
} from '../../lib/lakshmiVignette';
import {
  DEMO_REAL_LM_INDICES,
  isRealLMItem,
} from '../../lib/demoModeConstants';

describe('LAKSHMI_VIGNETTE — manifest structure', () => {
  it('has 9 PHQ-9 + 7 GAD-7 = 16 items', () => {
    expect(LAKSHMI_VIGNETTE.length).toBe(16);
    const phq9 = LAKSHMI_VIGNETTE.filter(v => v.scale === 'phq9');
    const gad7 = LAKSHMI_VIGNETTE.filter(v => v.scale === 'gad7');
    expect(phq9.length).toBe(9);
    expect(gad7.length).toBe(7);
  });

  it('every item has all required fields populated and non-empty', () => {
    for (const item of LAKSHMI_VIGNETTE) {
      expect(item.id).toMatch(/^demo-lakshmi-(phq9|gad7)-i\d{2}$/);
      expect(typeof item.itemIndex).toBe('number');
      expect(item.itemHindi.length).toBeGreaterThan(0);
      expect(item.itemEnglish.length).toBeGreaterThan(0);
      expect(item.patientUtteranceHindi.length).toBeGreaterThan(0);
      expect(item.patientUtteranceEnglish.length).toBeGreaterThan(0);
      expect(item.audioFilename).toMatch(/^(phq9|gad7)-i\d{2}-[a-z-]+\.wav$/);
      expect([0, 1, 2, 3]).toContain(item.expectedScore);
      expect(item.preCannedRationale.length).toBeGreaterThan(20);
      expect(item.preCannedThinking).toBeNull();
      expect([0.6, 0.8, 0.95]).toContain(item.preCannedConfidenceBucket);
      expect(typeof item.realLM).toBe('boolean');
    }
  });

  it('PHQ-9 items are indexed 0..8 contiguously', () => {
    const phq9 = LAKSHMI_VIGNETTE.filter(v => v.scale === 'phq9')
      .map(v => v.itemIndex)
      .sort((a, b) => a - b);
    expect(phq9).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('GAD-7 items are indexed 0..6 contiguously', () => {
    const gad7 = LAKSHMI_VIGNETTE.filter(v => v.scale === 'gad7')
      .map(v => v.itemIndex)
      .sort((a, b) => a - b);
    expect(gad7).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('all audio filenames are unique', () => {
    const filenames = LAKSHMI_VIGNETTE.map(v => v.audioFilename);
    const unique = new Set(filenames);
    expect(unique.size).toBe(filenames.length);
  });

  it('all item IDs are unique', () => {
    const ids = LAKSHMI_VIGNETTE.map(v => v.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });
});

describe('LAKSHMI_VIGNETTE — scoring totals (prototype 07 mock match)', () => {
  it('PHQ-9 total = 19 / 27 (Severe band)', () => {
    expect(LAKSHMI_TOTALS.phq9).toBe(19);
  });

  it('GAD-7 total = 12 / 21 (Moderate band)', () => {
    expect(LAKSHMI_TOTALS.gad7).toBe(12);
  });

  it('Item-9 (PHQ-9 index 8) has score ≥ 1 — guarantees blocker trigger', () => {
    const item9 = getVignetteItem('phq9', 8);
    expect(item9).toBeDefined();
    expect(item9!.expectedScore).toBeGreaterThanOrEqual(1);
  });

  it('PHQ-9 hot items per personas.md (1, 3, 4, 7) score ≥ 2 each', () => {
    // Lakshmi (postnatal_mother) hot items: 1 anhedonia, 3 sleep,
    // 4 fatigue, 7 concentration. Should each be Likert ≥ 2.
    // Note: 1-indexed clinically but 0-indexed in the manifest.
    for (const oneIndexed of [1, 3, 4, 7]) {
      const idx = oneIndexed - 1;
      const item = getVignetteItem('phq9', idx);
      expect(item).toBeDefined();
      expect(item!.expectedScore).toBeGreaterThanOrEqual(2);
    }
  });

  it('GAD-7 hot items per personas.md (1, 3, 4) score ≥ 2 each', () => {
    // Postnatal-mother GAD-7 hot items: 1 nervous, 3 worry, 4 relax.
    for (const oneIndexed of [1, 3, 4]) {
      const idx = oneIndexed - 1;
      const item = getVignetteItem('gad7', idx);
      expect(item).toBeDefined();
      expect(item!.expectedScore).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('LAKSHMI_VIGNETTE — real-LM alignment with constants', () => {
  it('items with realLM=true match DEMO_REAL_LM_INDICES exactly', () => {
    const manifestRealLM = LAKSHMI_VIGNETTE.filter(v => v.realLM).map(v => ({
      scale: v.scale,
      index: v.itemIndex,
    }));
    expect(manifestRealLM).toEqual(DEMO_REAL_LM_INDICES);
  });

  it('isRealLMItem(scale, index) agrees with manifest .realLM for every item', () => {
    for (const item of LAKSHMI_VIGNETTE) {
      expect(isRealLMItem(item.scale, item.itemIndex)).toBe(item.realLM);
    }
  });

  it('zero real-LM items — fully deterministic demo playback', () => {
    // Per 2026-05-11 user direction: all 16 items pre-canned. The
    // BatchTester (DEV-only Phase 0 harness) remains the path for
    // verifying real on-device inference.
    const realLM = LAKSHMI_VIGNETTE.filter(v => v.realLM);
    expect(realLM.length).toBe(0);
  });
});

describe('LAKSHMI_VIGNETTE — getVignetteItem helper', () => {
  it('returns the matching item for valid (scale, index)', () => {
    const item = getVignetteItem('phq9', 0);
    expect(item).toBeDefined();
    expect(item!.id).toBe('demo-lakshmi-phq9-i00');
  });

  it('returns undefined for out-of-range index', () => {
    expect(getVignetteItem('phq9', 9)).toBeUndefined();
    expect(getVignetteItem('gad7', 7)).toBeUndefined();
    expect(getVignetteItem('phq9', -1)).toBeUndefined();
  });
});
