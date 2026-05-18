/**
 * MindBridge — Cactus tool definitions
 *
 * Five Cactus `Tool` objects passed into `lm.complete({tools})`. Reused across
 * Phase 0 spike batches and Phase 2 production wiring (per
 * `internal docs §5.7`).
 *
 * Schema constraint: Cactus 1.13.1's `Tool.parameters.properties[k]` only
 * accepts `{type: string, description: string}`. NO `enum`, NO `min`/`max`,
 * NO nested objects, NO arrays as native types. Constraint hints (Likert
 * 0–3, three-value confidence enum, severity classification) live in the
 * description strings — the model respects descriptive guidance, the
 * typings don't enforce it. See `internal docs`
 * "Ground-truth corrections" for the full discussion.
 */

import type {CactusLMTool} from 'cactus-react-native';

// Friendly local alias — Cactus's actual export name is `CactusLMTool`,
// but the README + community use `Tool`. Aliasing keeps call sites readable.
export type Tool = CactusLMTool;

export const interpretResponseTool: CactusLMTool = {
  name: 'interpret_response',
  description:
    "Score a patient's response to a PHQ-9 or GAD-7 item on the 0-3 Likert scale. Use the item text and the patient's natural-language utterance (Hindi or code-switched Hindi-English) to determine severity and provide a brief clinical rationale in English.",
  parameters: {
    type: 'object',
    properties: {
      item_text: {
        type: 'string',
        description: 'The PHQ-9 or GAD-7 item text presented to the patient.',
      },
      patient_utterance: {
        type: 'string',
        description:
          "The patient's natural-language response in Hindi or code-switched Hindi-English.",
      },
      score: {
        type: 'integer',
        description:
          'Likert score: must be exactly 0, 1, 2, or 3. 0 = बिल्कुल नहीं (not at all), 1 = कई दिन (several days), 2 = आधे से अधिक दिन (more than half the days), 3 = लगभग रोज़ (nearly every day). No other values are valid.',
      },
      rationale: {
        type: 'string',
        description:
          'Brief clinical rationale in English (1-2 sentences). Explains why this score was chosen given the patient utterance.',
      },
      confidence: {
        type: 'number',
        description:
          'Confidence in the score: must be exactly one of 0.6 (low), 0.8 (medium), or 0.95 (high). Three-value enum only — do not emit other numbers.',
      },
    },
    required: ['score', 'rationale', 'confidence'],
  },
};

export const adaptiveFollowupTool: CactusLMTool = {
  name: 'adaptive_followup',
  description:
    'Generate a clarifying follow-up question in Hindi when a patient response is ambiguous or confidence is low (below 0.7). Used to disambiguate severity without leading the patient.',
  parameters: {
    type: 'object',
    properties: {
      current_item_text: {
        type: 'string',
        description: 'The current PHQ-9 or GAD-7 item text being administered.',
      },
      patient_utterance: {
        type: 'string',
        description: 'The ambiguous patient response that needs clarification.',
      },
      followup_question_hindi: {
        type: 'string',
        description:
          'A clarifying question in natural Hindi (Devanagari script). Must be specific, non-leading, and culturally appropriate to a rural North Indian patient context.',
      },
      followup_question_english: {
        type: 'string',
        description:
          'English translation of the followup question, for the ASHA worker reference.',
      },
    },
    required: ['followup_question_hindi', 'followup_question_english'],
  },
};

export const generateReferralTool: CactusLMTool = {
  name: 'generate_referral',
  description:
    'Generate a structured bilingual referral document for a patient based on completed PHQ-9 and GAD-7 screening results. Used to produce the bilingual PDF referral the ASHA hands to the patient and CHC/PHC.',
  parameters: {
    type: 'object',
    properties: {
      phq9_score: {
        type: 'integer',
        description:
          'Total PHQ-9 score, sum of 9 item Likerts. Range 0-27. Required.',
      },
      gad7_score: {
        type: 'integer',
        description:
          'Total GAD-7 score, sum of 7 item Likerts. Range 0-21. Required.',
      },
      severity: {
        type: 'string',
        description:
          'Severity classification. Must be one of: "none", "mild", "moderate", "mod-severe", "severe".',
      },
      item9_positive: {
        type: 'boolean',
        description:
          'Whether PHQ-9 Item 9 (suicidal ideation) scored 1 or higher. If true, the referral MUST include Tele MANAS 14416 prominently — non-negotiable safety contract.',
      },
      district: {
        type: 'string',
        description:
          'Patient district / location, e.g. "Barabanki UP". Used to recommend the nearest CHC/PHC.',
      },
      recommended_action: {
        type: 'string',
        description:
          'Recommended clinical action in English (1-2 sentences) for the ASHA, e.g. "Refer to nearest CHC for psychiatric evaluation; ensure follow-up within 2 weeks".',
      },
      helpline_numbers: {
        type: 'string',
        description:
          'Helpline numbers to surface on the referral. Tele MANAS 14416 is mandatory if item9_positive is true. KIRAN 1800-599-0019 is always included.',
      },
      additional_notes: {
        type: 'string',
        description:
          'Free-text clinical notes in English. Optional; may be empty string.',
      },
    },
    required: [
      'phq9_score',
      'gad7_score',
      'severity',
      'item9_positive',
      'district',
      'recommended_action',
      'helpline_numbers',
    ],
  },
};

export const lookupValidatedThresholdTool: CactusLMTool = {
  name: 'lookup_validated_threshold',
  description:
    'Look up the validated severity threshold for a PHQ-9 or GAD-7 score. This is a deterministic data-access tool (rule engine) — NOT an LLM judgement call. The model calls this so the rule engine can return the correct severity classification without LLM hallucination.',
  parameters: {
    type: 'object',
    properties: {
      scale: {
        type: 'string',
        description:
          'Which scale to look up: must be "phq9" or "gad7" (lowercase).',
      },
      score: {
        type: 'integer',
        description:
          'Total score on the scale. PHQ-9 valid range 0-27. GAD-7 valid range 0-21.',
      },
    },
    required: ['scale', 'score'],
  },
};

export const crossReferenceSymptomsTool: CactusLMTool = {
  name: 'cross_reference_symptoms',
  description:
    'Detect cross-scale symptom patterns between PHQ-9 (depression) and GAD-7 (anxiety) responses. Used for patients with overlapping presentations to identify mixed depression-anxiety, predominant somatisation, or other clinically meaningful cross-scale patterns.',
  parameters: {
    type: 'object',
    properties: {
      phq9_responses: {
        type: 'string',
        description:
          'JSON-encoded array of 9 PHQ-9 item Likert scores (0-3 each). Example: "[1,2,1,3,2,0,1,2,0]". Encoded as a string because the Cactus tool schema does not support native arrays.',
      },
      gad7_responses: {
        type: 'string',
        description:
          'JSON-encoded array of 7 GAD-7 item Likert scores (0-3 each). Example: "[2,1,2,1,1,2,1]". Encoded as a string because the Cactus tool schema does not support native arrays.',
      },
      pattern_summary: {
        type: 'string',
        description:
          'Detected pattern description in English. Example: "Mixed depression-anxiety: high PHQ-9 cognitive items (1,2) co-occur with high GAD-7 worry items (1,2). Recommend psychiatric evaluation."',
      },
    },
    required: ['phq9_responses', 'gad7_responses', 'pattern_summary'],
  },
};

/** All five production tools — convenience export for harness batches. */
export const ALL_TOOLS: CactusLMTool[] = [
  interpretResponseTool,
  adaptiveFollowupTool,
  generateReferralTool,
  lookupValidatedThresholdTool,
  crossReferenceSymptomsTool,
];
