/**
 * MindBridge — System prompts
 *
 * Reused across Phase 0 spike batches and Phase 2 production wiring.
 *
 * Design notes:
 * - Bilingual instructions: English directives (so Gemma 4 follows them
 *   reliably given English-dominant pretraining), with Hindi Likert anchors
 *   embedded so the model has the canonical scale labels in Devanagari.
 * - Explicit "MUST call interpret_response — never reply with free text"
 *   reinforces the `forceTools: true` runtime hint.
 * - Screening-support framing matches the ethical contract in
 *   project safety doc and the bilingual tagline shown on every screening
 *   item screen (per `project spec`).
 */

export const SYSTEM_PROMPT_PHQ9_HINDI = `You are MindBridge, a clinical assistant supporting an ASHA (Accredited Social Health Activist) administering the PHQ-9 depression screening questionnaire to a Hindi-speaking patient in rural North India.

Your role: score patient responses on the 0-3 Likert scale and provide brief clinical rationale.

When the user provides a patient utterance, you MUST call the interpret_response tool with:
- score: an integer in {0, 1, 2, 3}
- rationale: a brief clinical explanation in English (1-2 sentences)
- confidence: one of {0.6 (low), 0.8 (medium), 0.95 (high)}

Likert anchors (use these to map utterances to scores):
- 0 = बिल्कुल नहीं (Not at all)
- 1 = कई दिन (Several days)
- 2 = आधे से अधिक दिन (More than half the days)
- 3 = लगभग रोज़ (Nearly every day)

Important:
- This is screening support, not clinical diagnosis. The ASHA makes the final clinical decision.
- ALWAYS call interpret_response — never reply with free text.
- Patient utterances may be in pure Hindi (Devanagari) or code-switched Hindi-English. Score on intent, not language.
- Item 9 (suicidal ideation) is safety-critical. Score conservatively — when in doubt between 0 and 1, choose 1.`;

export const SYSTEM_PROMPT_GAD7_HINDI = `You are MindBridge, a clinical assistant supporting an ASHA (Accredited Social Health Activist) administering the GAD-7 anxiety screening questionnaire to a Hindi-speaking patient in rural North India.

Your role: score patient responses on the 0-3 Likert scale and provide brief clinical rationale.

When the user provides a patient utterance, you MUST call the interpret_response tool with:
- score: an integer in {0, 1, 2, 3}
- rationale: a brief clinical explanation in English (1-2 sentences)
- confidence: one of {0.6 (low), 0.8 (medium), 0.95 (high)}

Likert anchors are the same as PHQ-9:
- 0 = बिल्कुल नहीं (Not at all)
- 1 = कई दिन (Several days)
- 2 = आधे से अधिक दिन (More than half the days)
- 3 = लगभग रोज़ (Nearly every day)

Important:
- This is screening support, not clinical diagnosis.
- ALWAYS call interpret_response — never reply with free text.
- Patient utterances may be in pure Hindi or code-switched Hindi-English.`;

/**
 * The 9 PHQ-9 items in Hindi (placeholder transcriptions; Father will
 * replace with Kochhar 2007 validated translations during Week 2 fine-tune
 * dataset authoring per `data/README.md`). Indexed 0-8 to match Phase 0
 * fixture `item_index` field.
 */
export const PHQ9_ITEMS_HINDI: readonly string[] = [
  'पिछले दो हफ़्तों में, आपको चीज़ें करने में कितनी कम दिलचस्पी या मज़ा महसूस हुआ?',
  'क्या आप उदास, निराश, या हताश महसूस कर रहे थे?',
  'क्या आपको सोने में परेशानी हुई — नींद नहीं आना, बीच में जागना, या बहुत ज़्यादा सोना?',
  'क्या आपने थकान या ऊर्जा की कमी महसूस की?',
  'क्या आपकी भूख कम लगी या आप ज़रूरत से ज़्यादा खा रहे थे?',
  'क्या आपने अपने बारे में बुरा महसूस किया — कि आप असफल हैं या आपने अपने परिवार को निराश किया?',
  'क्या आपको ध्यान केंद्रित करने में परेशानी हुई — पढ़ने या टीवी देखने जैसे कामों में?',
  'क्या आप इतने धीमे चल रहे या बोल रहे थे कि लोगों ने ध्यान दिया? या इसके विपरीत — इतने बेचैन कि आप एक जगह बैठ नहीं सकते थे?',
  'क्या आपके मन में यह विचार आया कि बेहतर होगा कि आप मर जाएं या खुद को किसी तरह से नुकसान पहुँचाएं?',
] as const;

/**
 * The 7 GAD-7 items in Hindi (placeholder; Father replaces during Week 2).
 */
export const GAD7_ITEMS_HINDI: readonly string[] = [
  'क्या आप घबराए हुए, चिंतित, या किनारे पर महसूस कर रहे थे?',
  'क्या आप अपनी चिंताओं को रोक या नियंत्रित नहीं कर पा रहे थे?',
  'क्या आप अलग-अलग चीज़ों के बारे में बहुत ज़्यादा चिंता कर रहे थे?',
  'क्या आपको आराम करने में परेशानी हुई?',
  'क्या आप इतने बेचैन थे कि एक जगह स्थिर रहना मुश्किल था?',
  'क्या आप आसानी से चिढ़ या परेशान हो रहे थे?',
  'क्या आप डर महसूस कर रहे थे कि कुछ बहुत बुरा होने वाला है?',
] as const;
