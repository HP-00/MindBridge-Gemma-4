/**
 * MindBridge — extract optional thinking trace from rationale string.
 *
 * Pre-fine-tune (Day 5 base E2B with `enableThinking: false`): no thinking
 * markers ever appear; this function returns `{thinking: null, public:
 * rationale}` unchanged for every input. UI behavior unchanged.
 *
 * Post-fine-tune (Week 3+): training data wraps thinking in
 * `<|channel>thought<channel|>...content` per the fine-tune spec.
 * Extraction is heuristic with three fallback boundaries because the
 * closing form is implicit (Gemma's actual format uses
 * `processor.parse_response()` Python-side; we don't have a JS parser).
 *
 * Heuristic: if opening tag exists, end thinking at FIRST occurrence of:
 *   1. Closing tag `</channel|>` (if model emits an explicit close)
 *   2. `\n\n` paragraph break (rationale typically separates thinking
 *      from public response with a blank line)
 *   3. First `{` (assumes structured output begins after thinking)
 *
 * If none of those appear, treat the entire post-tag content as thinking
 * with empty public rationale.
 *
 * Defensive design: opening tag check uses `indexOf` not regex, so
 * malformed markers in real model output don't crash. Returns the
 * `{thinking, public}` shape always — callers don't need to null-check
 * the function result.
 *
 * Note: literal token form will be revisited in Week 2 against actual
 * fine-tuned output. Day 5's defensive design lets us ship now without
 * speculation; tighten the boundary-detection empirically when the
 * fine-tune lands and we have real `<|channel>` content to test against.
 */

const OPENING_TAG = '<|channel>thought<channel|>';
const CLOSING_TAG = '</channel|>';

export type ExtractedRationale = {
  thinking: string | null;
  public: string;
};

export function extractThinkingTrace(rationale: string): ExtractedRationale {
  const openIdx = rationale.indexOf(OPENING_TAG);
  if (openIdx === -1) {
    return { thinking: null, public: rationale };
  }

  const after = rationale.substring(openIdx + OPENING_TAG.length);

  const closingIdx = after.indexOf(CLOSING_TAG);
  const paraIdx = after.indexOf('\n\n');
  const jsonIdx = after.indexOf('{');

  const candidates = [closingIdx, paraIdx, jsonIdx].filter(i => i !== -1);
  if (candidates.length === 0) {
    return { thinking: after.trim(), public: '' };
  }

  const endIdx = Math.min(...candidates);
  const thinking = after.substring(0, endIdx).trim();

  let publicText = after.substring(endIdx);
  if (publicText.startsWith(CLOSING_TAG)) {
    publicText = publicText.substring(CLOSING_TAG.length);
  }
  publicText = publicText.trim();

  return { thinking, public: publicText };
}
