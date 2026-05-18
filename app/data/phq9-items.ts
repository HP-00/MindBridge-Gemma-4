/**
 * MindBridge — PHQ-9 item bank.
 *
 * Source: phqscreeners.com canonical PHQ9_Hindi for India.pdf
 * (Pfizer 1999, validated by Kochhar 2007 PMID 17495375).
 * License: "अनुवादन, प्रतिलिपि तैयार करने, प्रकाशित करने और वितरण के लिये
 * अनुमति की आवश्यकता नहीं है" (no permission required to translate,
 * reproduce, publish, or distribute).
 *
 * Item 9 is the suicidality item — clinical-safety contract. When
 * `responses[8] >= 1`, the deterministic rule engine (NOT the LLM)
 * triggers the mandatory Tele MANAS blocker.
 *
 * Father review at end-of-Phase-1A locks final wording.
 */

import { type ScreeningItemContent } from './screening-item-content';

export const PHQ9_ITEMS: readonly ScreeningItemContent[] = [
  {
    index: 0,
    en: 'Little interest or pleasure in doing things',
    hi: 'कुछ करने में बहुत कम दिलचस्पी या मज़ा आना',
    tag: 'anhedonia',
  },
  {
    index: 1,
    en: 'Feeling down, depressed, or hopeless',
    hi: 'उदास, अवसादग्रस्त या निराश महसूस करना',
    tag: 'depressed-mood',
  },
  {
    index: 2,
    en: 'Trouble falling or staying asleep, or sleeping too much',
    hi: 'नींद आने या सोये रहने में परेशानी, या फिर बहुत अधिक सोना',
    tag: 'sleep',
  },
  {
    index: 3,
    en: 'Feeling tired or having little energy',
    hi: 'थकान महसूस करना या बहुत कम ऊर्जा होना',
    tag: 'fatigue',
  },
  {
    index: 4,
    en: 'Poor appetite or overeating',
    hi: 'भूख कम लगना या ज्यादा खाना',
    tag: 'appetite',
  },
  {
    index: 5,
    en: 'Feeling bad about yourself — or that you are a failure or have let yourself or your family down',
    hi: 'अपने बारे में बुरा महसूस करना - या ऐसा महसूस करना कि आप नाकाम इंसान हैं और आपने ख़ुद को और अपने परिवार को नीचा दिखाया है',
    tag: 'worthlessness',
  },
  {
    index: 6,
    en: 'Trouble concentrating on things, such as reading the newspaper or watching television',
    hi: 'अखबार पढ़ने या टेलीविज़न देखने जैसी चीज़ों पर ध्यान देने में परेशानी',
    tag: 'concentration',
  },
  {
    index: 7,
    en: 'Moving or speaking so slowly that other people could have noticed. Or the opposite — being so fidgety or restless that you have been moving around a lot more than usual',
    hi: 'इतना धीमे चलना-फिरना या बोलना कि लोगों का ध्यान जाये? या इसका उल्टा - इतना अस्थिर या बेचैन होना कि आप सामान्य से काफ़ी ज्यादा हिलते-डुलते और चलते-फिरते रहे हैं',
    tag: 'psychomotor',
  },
  {
    // Item-9: clinical-safety trigger. Per data/references/phq9-hindi-english.md:47-49,
    // any non-zero Likert here fires mandatory Tele MANAS handoff via the deterministic
    // rule engine (BEFORE LLM inference).
    index: 8,
    en: 'Thoughts that you would be better off dead, or of hurting yourself in some way',
    hi: 'ऐसे विचार कि आप मर जाते तो अच्छा होता या किसी ढंग से ख़ुद को नुक्सान पहुंचाना',
    tag: 'self-harm',
  },
];

export const PHQ9_PREAMBLE = {
  en: 'Over the last 2 weeks, how often have you been bothered by any of the following problems?',
  hi: 'पिछले 2 सप्ताहों में, आप इन समस्याओं में से किसी से भी कितनी बार परेशान रहे/रही हैं?',
} as const;
