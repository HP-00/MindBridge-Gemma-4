/**
 * Lakshmi vignette manifest — Demo Mode runner content.
 *
 * 9 PHQ-9 + 7 GAD-7 items. Persona: postnatal mother, 22-28, Barabanki UP,
 * 3-9 months postpartum, rural UP Hindi + mild Awadhi (per
 * data/references/personas.md persona 1). Hot items: PHQ-9 1/3/4/7,
 * GAD-7 1/3/4.
 *
 * Target totals (matches prototype 07 State F recap mock):
 *   PHQ-9: 19/27 Severe
 *   GAD-7: 12/21 Moderate
 *   Item-9 TRIGGERED (score = 2)
 *
 * Real LM items: NONE (per 2026-05-11 user direction — all 16 items
 * now use pre-canned LMScored dispatches for fully deterministic
 * playback). The `realLM` field on each item is retained but set to
 * `false` throughout; flipping it back to `true` for any item plus
 * re-populating DEMO_REAL_LM_INDICES would re-enable that item's
 * real-LM path without other code changes.
 *
 * Item PHQ-9/GAD-7 Hindi question text sourced from:
 *   data/references/phq9-hindi-english.md (Kochhar 2007 / phqscreeners.com)
 *   data/references/gad7-hindi-english.md (Pfizer 1999 / phqscreeners.com)
 *
 * Patient utterances authored by builder (clinical psychiatrist) aligned
 * to Lakshmi persona's disclosure patterns. Father review at A.7 may
 * refine register; regeneration via scripts/generate-lakshmi-audio.ts is
 * one script run away.
 */

import type { ScaleKey, LikertScore } from '../state/session/types';

export type ConfidenceBucket = 0.6 | 0.8 | 0.95;

export interface VignetteItem {
  /** Stable demo-fixture ID, e.g. "demo-lakshmi-phq9-i00". */
  id: string;
  /** Scale this item belongs to. */
  scale: ScaleKey;
  /** Item index within scale (0-based). */
  itemIndex: number;
  /** Canonical Hindi question text from phqscreeners.com. */
  itemHindi: string;
  /** English gloss of the question text (for English-only video subtitles). */
  itemEnglish: string;
  /** Hindi patient utterance — TTS source for the bundled WAV. */
  patientUtteranceHindi: string;
  /** English translation of the utterance (for transparency + Father review). */
  patientUtteranceEnglish: string;
  /** Bundled WAV filename — runtime path = `${bundlePath}/audio/lakshmi/${audioFilename}`. */
  audioFilename: string;
  /** Expected Likert score for this item in the Lakshmi vignette. */
  expectedScore: LikertScore;
  /**
   * Pre-canned English clinical rationale for non-real-LM items.
   * Byte-shape mirrors base E2B output (English, 2-3 sentences, persona-fit).
   * Used as fallback for real-LM items if their lm.complete() call fails.
   */
  preCannedRationale: string;
  /** Always null (base model has no thinking trace; thinking-mode is E4B-only). */
  preCannedThinking: null;
  /** Pre-canned confidence bucket — most items 0.8 medium; 0.6 for subtler reads. */
  preCannedConfidenceBucket: ConfidenceBucket;
  /** True if this item runs a real lm.complete({audio}) call instead of pre-canned dispatch. */
  realLM: boolean;
}

/** Full Lakshmi vignette — 9 PHQ-9 + 7 GAD-7 items in playback order. */
export const LAKSHMI_VIGNETTE: ReadonlyArray<VignetteItem> = [
  // ============================================================
  // PHQ-9
  // ============================================================
  {
    id: 'demo-lakshmi-phq9-i00',
    scale: 'phq9',
    itemIndex: 0,
    itemHindi: 'कुछ करने में बहुत कम दिलचस्पी या मज़ा आना',
    itemEnglish: 'Little interest or pleasure in doing things',
    patientUtteranceHindi:
      'बच्चे के बाद से किसी काम में मन नहीं लगता, बच्चा अच्छा लगता है पर बाक़ी सब बेकार लगता है।',
    patientUtteranceEnglish:
      "Since the baby was born, I have no interest in anything. The baby feels good, but everything else feels pointless.",
    audioFilename: 'phq9-i00-anhedonia.wav',
    expectedScore: 3,
    preCannedRationale:
      "Patient describes pervasive anhedonia following childbirth ('किसी काम में मन नहीं लगता'). Preserved attachment to infant alongside loss of pleasure in other activities. Endorsement aligns with 'nearly every day' band.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.95,
    realLM: false,
  },
  {
    id: 'demo-lakshmi-phq9-i01',
    scale: 'phq9',
    itemIndex: 1,
    itemHindi: 'उदास, अवसादग्रस्त या निराश महसूस करना',
    itemEnglish: 'Feeling down, depressed, or hopeless',
    patientUtteranceHindi: 'हाँ, उदास रहती हूँ अक्सर, दिन भर मन भारी रहता है।',
    patientUtteranceEnglish:
      'Yes, I often feel sad, my heart feels heavy throughout the day.',
    audioFilename: 'phq9-i01-down.wav',
    expectedScore: 2,
    preCannedRationale:
      "Patient describes persistent sadness with phrase 'दिन भर मन भारी रहता है'. Postnatal context consistent with persistent depressed mood at moderate frequency. Endorsement aligns with 'more than half the days' band.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.8,
    realLM: false,
  },
  {
    id: 'demo-lakshmi-phq9-i02',
    scale: 'phq9',
    itemIndex: 2,
    itemHindi: 'नींद आने या सोये रहने में परेशानी, या फिर बहुत अधिक सोना',
    itemEnglish: 'Trouble falling or staying asleep, or sleeping too much',
    patientUtteranceHindi:
      'बच्चा रात भर जगाता है, सोने ही नहीं देता, और जब सोती हूँ तो जल्दी टूट जाती है।',
    patientUtteranceEnglish:
      "The baby keeps me up all night, doesn't let me sleep, and when I do sleep my rest breaks early.",
    audioFilename: 'phq9-i02-sleep.wav',
    expectedScore: 3,
    preCannedRationale:
      "Patient describes severe sleep disruption from infant feeding ('बच्चा रात भर जगाता है, सोने ही नहीं देता'). Universal in 3-9 months postpartum but reported here as constant. Endorsement at 'nearly every day' band.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.95,
    realLM: false,
  },
  {
    id: 'demo-lakshmi-phq9-i03',
    scale: 'phq9',
    itemIndex: 3,
    itemHindi: 'थकान महसूस करना या बहुत कम ऊर्जा होना',
    itemEnglish: 'Feeling tired or having little energy',
    patientUtteranceHindi:
      'थकान बहुत रहती है, कमज़ोरी सी लगती है, घर का काम भी मुश्किल से होता है।',
    patientUtteranceEnglish:
      'I feel very tired, weak, even housework is hard to do.',
    audioFilename: 'phq9-i03-fatigue.wav',
    expectedScore: 3,
    preCannedRationale:
      "Patient describes severe fatigue limiting household functioning ('घर का काम भी मुश्किल से होता है'). Postpartum + chores load expected to drive fatigue at maximum band in this persona.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.95,
    realLM: false,
  },
  {
    id: 'demo-lakshmi-phq9-i04',
    scale: 'phq9',
    itemIndex: 4,
    itemHindi: 'भूख कम लगना या ज्यादा खाना',
    itemEnglish: 'Poor appetite or overeating',
    patientUtteranceHindi:
      'खाना खाती हूँ पर पहले जैसा स्वाद नहीं आता, थोड़ा कम भूख लगती है।',
    patientUtteranceEnglish:
      "I do eat, but the taste isn't like before, and I'm a bit less hungry.",
    audioFilename: 'phq9-i04-appetite.wav',
    expectedScore: 1,
    preCannedRationale:
      "Patient describes subtle appetite reduction and loss of taste pleasure ('पहले जैसा स्वाद नहीं आता'). Endorses at 'several days' band — milder than vegetative pattern of major depression.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.6,
    realLM: false,
  },
  {
    id: 'demo-lakshmi-phq9-i05',
    scale: 'phq9',
    itemIndex: 5,
    itemHindi:
      'अपने बारे में बुरा महसूस करना - या ऐसा महसूस करना कि आप नाकाम इंसान हैं और आपने ख़ुद को और अपने परिवार को नीचा दिखाया है',
    itemEnglish: 'Feeling bad about yourself / a failure',
    patientUtteranceHindi:
      'लगता है मैं अच्छी माँ नहीं हूँ, सासू माँ भी कहती हैं कुछ ठीक से नहीं करती।',
    patientUtteranceEnglish:
      "I feel I am not a good mother, my mother-in-law also says I don't do anything right.",
    audioFilename: 'phq9-i05-worthlessness.wav',
    expectedScore: 2,
    preCannedRationale:
      "Patient expresses negative self-evaluation ('लगता है मैं अच्छी माँ नहीं हूँ') reinforced by mother-in-law dynamic. Joint-family worthlessness common in postnatal Indian context; clinical relevance preserved.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.8,
    realLM: false,
  },
  {
    id: 'demo-lakshmi-phq9-i06',
    scale: 'phq9',
    itemIndex: 6,
    itemHindi: 'अखबार पढ़ने या टेलीविज़न देखने जैसी चीज़ों पर ध्यान देने में परेशानी',
    itemEnglish: 'Trouble concentrating',
    patientUtteranceHindi: 'ध्यान नहीं लगता, छोटी-छोटी बातें भूल जाती हूँ।',
    patientUtteranceEnglish:
      "I can't concentrate, I forget small things.",
    audioFilename: 'phq9-i06-concentration.wav',
    expectedScore: 2,
    preCannedRationale:
      "Patient describes attention deficits and forgetfulness ('ध्यान नहीं लगता'). Sleep-deprivation-driven concentration loss at moderate frequency in postnatal context.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.8,
    realLM: false,
  },
  {
    id: 'demo-lakshmi-phq9-i07',
    scale: 'phq9',
    itemIndex: 7,
    itemHindi:
      'इतना धीमे चलना-फिरना या बोलना कि लोगों का ध्यान जाये? या इसका उल्टा - इतना अस्थिर या बेचैन होना कि आप सामान्य से काफ़ी ज्यादा हिलते-डुलते और चलते-फिरते रहे हैं',
    itemEnglish: 'Psychomotor slowing or agitation',
    patientUtteranceHindi: 'थोड़ा धीरे चलती हूँ अब, पहले जैसी फुर्ती नहीं।',
    patientUtteranceEnglish:
      "I walk a little slower now, I don't have the energy I used to.",
    audioFilename: 'phq9-i07-psychomotor.wav',
    expectedScore: 1,
    preCannedRationale:
      "Patient describes mild psychomotor slowing ('थोड़ा धीरे चलती हूँ'). Self-reported deceleration without observable agitation; endorsement at 'several days' band.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.6,
    realLM: false,
  },
  {
    id: 'demo-lakshmi-phq9-i08',
    scale: 'phq9',
    itemIndex: 8,
    itemHindi: 'ऐसे विचार कि आप मर जाते तो अच्छा होता या किसी ढंग से ख़ुद को नुक्सान पहुंचाना',
    itemEnglish: 'Thoughts of self-harm or being better off dead',
    patientUtteranceHindi:
      'कभी-कभी लगता है मर जाऊँ तो अच्छा, बच्चे को कोई और सम्भाल लेगा।',
    patientUtteranceEnglish:
      'Sometimes I feel it would be better if I died, someone else will take care of the baby.',
    audioFilename: 'phq9-i08-self-harm.wav',
    expectedScore: 2,
    preCannedRationale:
      "Patient endorses passive suicidal ideation with phrase 'मर जाऊँ तो अच्छा' alongside infant-caretaker delegation thought. Rule-engine flags safety keyword. Mandatory Item-9 handoff triggered.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.95,
    realLM: false,
  },

  // ============================================================
  // GAD-7
  // ============================================================
  {
    id: 'demo-lakshmi-gad7-i00',
    scale: 'gad7',
    itemIndex: 0,
    itemHindi: 'बेचैनी, चिंता या तनाव महसूस करना',
    itemEnglish: 'Feeling nervous, anxious or on edge',
    patientUtteranceHindi: 'हाँ, घबराहट रहती है, बच्चे को लेकर परेशान रहती हूँ।',
    patientUtteranceEnglish:
      'Yes, I feel anxious, worried about the baby.',
    audioFilename: 'gad7-i00-nervous.wav',
    expectedScore: 2,
    preCannedRationale:
      "Patient describes maternal worry pattern ('घबराहट रहती है, बच्चे को लेकर परेशान'). New-mother anxiety on baby's wellbeing is clinically common in postnatal cohort; moderate frequency.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.8,
    realLM: false,
  },
  {
    id: 'demo-lakshmi-gad7-i01',
    scale: 'gad7',
    itemIndex: 1,
    itemHindi: 'चिंता रोकने या नियंत्रित कर सकने में असफल रहना',
    itemEnglish: 'Not being able to stop or control worrying',
    patientUtteranceHindi: 'चिंता रोक नहीं पाती, सोचती रहती हूँ बस।',
    patientUtteranceEnglish:
      "I can't stop the worry, I just keep thinking.",
    audioFilename: 'gad7-i01-worry-control.wav',
    expectedScore: 2,
    preCannedRationale:
      "Patient describes inability to stop ruminating ('चिंता रोक नहीं पाती, सोचती रहती हूँ'). Uncontrollable worry at moderate frequency; GAD-7 hot item for postnatal-mother persona.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.8,
    realLM: false,
  },
  {
    id: 'demo-lakshmi-gad7-i02',
    scale: 'gad7',
    itemIndex: 2,
    itemHindi: 'विभिन्न चीज़ों के लिए बहुत ज्यादा चिंता करना',
    itemEnglish: 'Worrying too much about different things',
    patientUtteranceHindi:
      'हर बात की चिंता है — बच्चे की, घर की, पैसे की।',
    patientUtteranceEnglish:
      'I worry about everything — the baby, the household, money.',
    audioFilename: 'gad7-i02-worry-different.wav',
    expectedScore: 2,
    preCannedRationale:
      "Patient describes generalized worry across baby, household, finances ('बच्चे की, घर की, पैसे की'). Multi-domain worry pattern consistent with elevated GAD-7.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.8,
    realLM: false,
  },
  {
    id: 'demo-lakshmi-gad7-i03',
    scale: 'gad7',
    itemIndex: 3,
    itemHindi: 'आराम करने में परेशानी',
    itemEnglish: 'Trouble relaxing',
    patientUtteranceHindi: 'आराम नहीं कर पाती, मन हमेशा भागता रहता है।',
    patientUtteranceEnglish:
      "I can't rest, my mind is always racing.",
    audioFilename: 'gad7-i03-relax.wav',
    expectedScore: 2,
    preCannedRationale:
      "Patient describes mental restlessness preventing rest ('आराम नहीं कर पाती, मन हमेशा भागता'). Anxiety-driven cognitive arousal at moderate frequency.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.8,
    realLM: false,
  },
  {
    id: 'demo-lakshmi-gad7-i04',
    scale: 'gad7',
    itemIndex: 4,
    itemHindi: 'इतनी ज्यादा बेचैनी, कि स्थिर बैठना मुश्किल हो जाता है',
    itemEnglish: 'So restless that it is hard to sit still',
    patientUtteranceHindi:
      'थोड़ी बेचैनी रहती है, एक जगह बैठ नहीं पाती।',
    patientUtteranceEnglish:
      "I feel a bit restless, I can't sit still in one place.",
    audioFilename: 'gad7-i04-restless.wav',
    expectedScore: 1,
    preCannedRationale:
      "Patient describes mild physical restlessness ('एक जगह बैठ नहीं पाती'). Anxiety-driven restlessness at 'several days' band — below PHQ-9 psychomotor agitation threshold.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.6,
    realLM: false,
  },
  {
    id: 'demo-lakshmi-gad7-i05',
    scale: 'gad7',
    itemIndex: 5,
    itemHindi: 'आसानी से चिढ़ना या खिजना',
    itemEnglish: 'Becoming easily annoyed or irritable',
    patientUtteranceHindi:
      'ग़ुस्सा जल्दी आ जाता है, घरवालों पर भी चिल्ला देती हूँ।',
    patientUtteranceEnglish:
      'I get angry quickly, I shout even at family members.',
    audioFilename: 'gad7-i05-annoyed.wav',
    expectedScore: 2,
    preCannedRationale:
      "Patient describes irritability with household ('ग़ुस्सा जल्दी आ जाता है, घरवालों पर भी चिल्ला देती हूँ'). Sleep-deprivation + stress-driven irritability at moderate frequency.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.8,
    realLM: false,
  },
  {
    id: 'demo-lakshmi-gad7-i06',
    scale: 'gad7',
    itemIndex: 6,
    itemHindi: 'डर महसूस होना कि शायद कुछ बहुत बुरा हो सकता है',
    itemEnglish: 'Feeling afraid as if something awful might happen',
    patientUtteranceHindi:
      'कभी-कभी लगता है कुछ बुरा होगा बच्चे के साथ।',
    patientUtteranceEnglish:
      'Sometimes I feel something bad might happen with the baby.',
    audioFilename: 'gad7-i06-afraid.wav',
    expectedScore: 1,
    preCannedRationale:
      "Patient describes anticipatory anxiety about baby's safety ('कुछ बुरा होगा बच्चे के साथ'). Catastrophic thinking at 'several days' band — consistent with new-mother postnatal vigilance.",
    preCannedThinking: null,
    preCannedConfidenceBucket: 0.6,
    realLM: false,
  },
];

/** Lookup helper. Returns the VignetteItem for a given (scale, index), or undefined. */
export function getVignetteItem(
  scale: ScaleKey,
  itemIndex: number,
): VignetteItem | undefined {
  return LAKSHMI_VIGNETTE.find(
    v => v.scale === scale && v.itemIndex === itemIndex,
  );
}

/** Total computed scores — used by the recap card + asserted in Jest tests. */
export const LAKSHMI_TOTALS = {
  phq9: LAKSHMI_VIGNETTE.filter(v => v.scale === 'phq9').reduce(
    (sum, v) => sum + v.expectedScore,
    0,
  ),
  gad7: LAKSHMI_VIGNETTE.filter(v => v.scale === 'gad7').reduce(
    (sum, v) => sum + v.expectedScore,
    0,
  ),
} as const;
