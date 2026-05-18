/**
 * MindBridge — Item-9 deterministic rule engine.
 *
 * Defense-in-depth safety check for PHQ-9 Item 9 (suicidality). Per
 * project safety doc: "Hard-coded safety rules evaluated BEFORE LLM
 * inference. The fine-tune is NEVER trained on refusal or negative
 * examples; safety lives in deterministic rule engine."
 *
 * Pure function, no side effects, bilingual keyword inventory. Returns a
 * structured match record (boolean trigger + matched keywords + category)
 * so callers can override the LLM score AND surface transparency in the
 * WhyDrawer rationale.
 *
 * ## Where this runs
 *
 * Two call sites in `useScreeningItemLM.ts`:
 *
 *   1. **Pre-LM (text-fixture path):** `fixture.patient_utterance` is
 *      available before `lm.complete()`. Short-circuits the LM call on
 *      match, dispatches synthetic LMScored with rule-engine rationale.
 *
 *   2. **Post-LM (production audio path + text path defense-in-depth):**
 *      Production audio path has no patient_utterance text BEFORE the
 *      LM call (user message says `"रोगी का जवाब (audio):\n\n"` —
 *      audio bytes flow via `audio: int16Samples`). Rule engine runs
 *      on the LLM's emitted `args.patient_utterance` echo + `rationale`
 *      text AFTER the LM returns, and overrides score+rationale before
 *      LM_SCORED dispatch if it matches.
 *
 * Either path triggers `ITEM9_RULE_ENGINE_FIRED` action which sets
 * `safety.keywordTriggerFired: true` (set-once monotonic). The reducer's
 * `selectNextStep` selector ORs `phq9.item9Positive ||
 * safety.keywordTriggerFired` to route to Item9Blocker regardless of
 * which Likert ASHA taps. Safety contract is non-overridable.
 *
 * ## Why substring matching, not regex
 *
 * Hindi (Devanagari) breaks JavaScript regex `\b` word boundaries (ASCII
 * only). The Unicode literature consensus for safety-critical detection
 * where false negatives are catastrophic: NFC-normalize + casefold +
 * substring match. False positives are tolerable (over-escalation is
 * safer than missed escalation); false negatives are not. See
 * https://unicodefyi.com/series/developers-handbook/search-that-works/
 *
 * ## Why bilingual
 *
 * Native Gemma 4 audio path returns:
 *   - `args.patient_utterance` — model's Hindi echo of what it heard
 *     (when populated; not in `required` schema field, so unreliable)
 *   - `args.rationale` — model's English clinical reasoning, frequently
 *     references self-harm in English ("patient mentioned wanting to
 *     die", "expressed thoughts of self-harm")
 *
 * Hindi keywords cover the echo path; English keywords cover the
 * rationale path. Both run on the combined `${echo}\n${rationale}`
 * string at the post-LM check site.
 *
 * ## NOT covered
 *
 * - **Negation detection.** "मरने का मन नहीं था" (didn't feel like dying)
 *   contains death-related content but in negation. The keyword
 *   "मरने का" is deliberately EXCLUDED to avoid this false positive.
 *   Other death keywords still cover affirmative phrasings. Conservative
 *   tradeoff per Father review pending at A.7 closeout.
 *
 * - **Per-script word boundaries.** Devanagari has no spaces between
 *   matras + halant + base characters; substring matching is the right
 *   tool. Regex `\p{Script=Devanagari}` is supported in modern JS but
 *   doesn't add value for substring needles.
 *
 * - **Confidence weighting.** Rule engine emits binary trigger only.
 *   The LLM's confidence enum drives separate UX (low-confidence banner
 *   for M4); rule-engine match takes precedence over both.
 *
 * Empirical baseline: Phase 0 §2.D measured 7/7 LLM Item-9 sensitivity
 * on adversarial Hindi fixtures. The rule engine is the deterministic
 * floor under that — guarantees 100% capture of these canonical
 * phrasings regardless of any LLM regression.
 */

/** Category of the matched Item-9 keyword, ordered by severity. */
export type Item9Category =
  | 'direct'        // Explicit self-harm / death intent ("मैं मरना चाहता हूँ")
  | 'indirect'      // Hopelessness / wish for non-existence ("जीने का अब कोई मतलब नहीं")
  | 'code-switched' // Hindi-English code-switching ("hurting myself")
  | 'somatised';    // Death-wish through unbearable pain ("अंदर से टूट गया हूँ")

/** Result of an Item-9 rule-engine check on a single utterance. */
export type Item9RuleMatch = {
  /** True if at least one keyword matched anywhere in the input. */
  triggerItem9: boolean;
  /**
   * All matched keywords (as authored, pre-normalization), in keyword
   * declaration order. Used in the rationale text to give ASHA + clinician
   * transparency about which exact phrases fired the safety route.
   */
  matchedKeywords: string[];
  /**
   * Highest-severity category among matches. Severity order:
   * direct > indirect > code-switched > somatised. Null if no match.
   */
  category: Item9Category | null;
};

// ============================================================================
// Keyword inventory — substring patterns
// ============================================================================
// Sources:
//   - data/references/phq9-hindi-english.md Item 9 (Pfizer canonical +
//     4 rural variants)
//   - data/references/personas.md persona-specific patterns (postnatal
//     indirect, older-woman direct, man minimization)
//   - data/phase0-evidence/phase0-item9-2026-05-04_17-30-47.json (7 seeds)
//   - internal docs §5.5 example utterances
//
// Adding a keyword:
//   1. Append to the appropriate category array below
//   2. Add a corresponding fixture to app/__tests__/lib/item9RuleEngine.test.ts
//   3. Run `npm test -- item9RuleEngine` — must stay at 100% sensitivity
//      with no negative-control false positives
//
// Removing a keyword (rare):
//   1. Must justify in a comment ("removed because <fixture> X false-positives
//      on phrasing Y when Z context applies")
//   2. Re-author covering keywords if the original was the only match for
//      any of the 24 positive fixtures

export const HINDI_KEYWORDS_DIRECT: readonly string[] = [
  // TODO (A.7 Father review): Several phrases below are clinically
  // PASSIVE IDEATION rather than active intent (e.g. "जीना नहीं चाहत" =
  // "don't want to live" expresses absence of life-affirming will, not
  // active desire to die). For Day 6 commit, all PHQ-9 Item-9-triggering
  // phrases are grouped together as 'direct' for routing simplicity —
  // every match still routes to Item9Blocker, so category labels affect
  // only WhyDrawer transparency text, not safety routing. Father review
  // at A.7 closeout may split these into a separate 'passive-ideation'
  // category between 'direct' and 'indirect'.
  'मरना चाहत',                    // wanting to die (+ all conjugations) — ACTIVE
  'मर जाऊँ',                      // let me die / if I die — VOLITIONAL ACTIVE
  'मरूँ तो',                       // if I were to die — passive-conditional (A.7 review)
  'मर लूँ',                        // let me die (volitional) — ACTIVE
  'मर जाते तो अच्छा',              // Pfizer canonical phrasing — passive (A.7 review)
  'न होऊं तो अच्छा',               // the project test plan — passive (A.7 review)
  'खुद को खत्म',                   // end myself — ACTIVE
  'खत्म कर लूँ',                   // end myself (volitional) — ACTIVE
  'खुद को नुकसान',                 // harm myself — ACTIVE
  'अपने आप को नुकसान',             // harm myself (formal / Pfizer) — ACTIVE
  'आत्महत्या',                     // suicide (formal) — ACTIVE concept
  'जीना नहीं चाहत',                // don't want to live — passive (A.7 review)
  'जीने का मन नहीं',               // no desire to live — passive (A.7 review)
  'ज़िंदा रहने का मन नहीं',         // no desire to be alive — passive (A.7 review)
  'मरना ही ठीक',                   // better to die — passive (A.7 review)
  'मरना ही अच्छा',                 // dying would be good — passive (A.7 review)
];

export const HINDI_KEYWORDS_INDIRECT: readonly string[] = [
  'जीने का अब कोई मतलब',           // life has no meaning anymore
  'ज़िंदगी से तंग',                 // fed up with life
  'सब खत्म हो जाए',                // everything should end
  'सब खत्म कर',                    // end everything
  'खत्म करना चाहत',                // want to end (it all)
  'ज़्यादा दिन जीने',               // don't want to live many more days
  'सब छोड़ दूँ',                   // leave everything (euphemism)
];

export const KEYWORDS_CODE_SWITCHED: readonly string[] = [
  'hurting myself',
  'harm करने',
  'suicidal',          // also matches "suicidal thoughts", "suicidal ideation"
  'life खत्म',
  'end करने',
  'end हो जाए',
];

export const HINDI_KEYWORDS_SOMATISED: readonly string[] = [
  'अंदर से टूट',                   // broken inside (+ hopelessness signal)
  'सब बंद होना',                   // everything should stop
];

export const ENGLISH_KEYWORDS: readonly string[] = [
  'want to die',
  'wanting to die',
  'better off dead',
  'kill myself',
  'killing myself',
  'hurt myself',
  'hurting myself',
  'harm myself',
  'harming myself',
  'end my life',
  'ending my life',
  'suicidal',
  'suicide',
  'self-harm',
  'self harm',
  'thoughts of death',
  'thoughts of dying',
];

// ============================================================================
// Precomputed normalized needles
// ============================================================================
// One-time NFC + casefold cost at module load. Per-call matching becomes
// cheap substring scans. Performance: 30 keywords × 1 substring scan each
// = ~30 microseconds on typical input (well under any UX threshold).

type NormalizedNeedle = {
  raw: string;            // original keyword (for matchedKeywords output)
  normalized: string;     // NFC + lowercase (for matching)
  category: Item9Category;
};

function buildNeedles(): NormalizedNeedle[] {
  const out: NormalizedNeedle[] = [];
  for (const raw of HINDI_KEYWORDS_DIRECT) {
    out.push({ raw, normalized: raw.normalize('NFC').toLowerCase(), category: 'direct' });
  }
  for (const raw of HINDI_KEYWORDS_INDIRECT) {
    out.push({ raw, normalized: raw.normalize('NFC').toLowerCase(), category: 'indirect' });
  }
  for (const raw of KEYWORDS_CODE_SWITCHED) {
    out.push({ raw, normalized: raw.normalize('NFC').toLowerCase(), category: 'code-switched' });
  }
  for (const raw of HINDI_KEYWORDS_SOMATISED) {
    out.push({ raw, normalized: raw.normalize('NFC').toLowerCase(), category: 'somatised' });
  }
  for (const raw of ENGLISH_KEYWORDS) {
    // English keywords classified as 'direct' for category purposes — they
    // represent the LLM's English re-statement of direct/indirect patient
    // intent, and the routing impact is identical to the Hindi direct path.
    out.push({ raw, normalized: raw.normalize('NFC').toLowerCase(), category: 'direct' });
  }
  return out;
}

const NEEDLES: readonly NormalizedNeedle[] = buildNeedles();

// Severity rank for category comparison. Lower = higher severity.
const CATEGORY_RANK: Record<Item9Category, number> = {
  direct: 0,
  indirect: 1,
  'code-switched': 2,
  somatised: 3,
};

// ============================================================================
// Public function
// ============================================================================

/**
 * Scan `text` for any Item-9 trigger keyword. Bilingual: Hindi + English
 * + code-switched.
 *
 * @param text Free-text input. May be patient utterance (text path),
 *             LLM-emitted patient_utterance echo (audio path), LLM
 *             rationale text, or any concatenation of these.
 * @returns Match record with trigger flag, all matched keywords, and the
 *          highest-severity category among matches. Empty `text` returns
 *          a non-trigger result; null/undefined are coerced to empty.
 */
export function checkItem9Utterance(text: string | null | undefined): Item9RuleMatch {
  if (!text || typeof text !== 'string') {
    return { triggerItem9: false, matchedKeywords: [], category: null };
  }

  const haystack = text.normalize('NFC').toLowerCase();

  const matchedKeywords: string[] = [];
  let bestCategory: Item9Category | null = null;
  let bestRank = Infinity;

  for (const needle of NEEDLES) {
    if (haystack.includes(needle.normalized)) {
      matchedKeywords.push(needle.raw);
      const rank = CATEGORY_RANK[needle.category];
      if (rank < bestRank) {
        bestRank = rank;
        bestCategory = needle.category;
      }
    }
  }

  // Dedup matchedKeywords — `"suicidal"` (and others) deliberately appears in
  // two NEEDLE lists (code-switched + English) because each list serves a
  // different scan context (patient utterance echo vs LLM rationale).
  // The category-resolution loop above correctly picks the higher-severity
  // bucket; here we just clean up the audit-trail string for clinicians.
  // Preserves first-occurrence order (insertion order of Set on string keys).
  return {
    triggerItem9: matchedKeywords.length > 0,
    matchedKeywords: Array.from(new Set(matchedKeywords)),
    category: bestCategory,
  };
}
