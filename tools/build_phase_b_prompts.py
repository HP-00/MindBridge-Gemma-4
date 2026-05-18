"""Build Phase B teacher prompts for Gemma 4 31B expansion.

For each `seed_target=1` core cell in the 192-cell coverage matrix
(target ~120 cells: 90 PHQ-9 + 30 GAD-7 routine post-2026-05-13 scope
revision), this script:

  1. Filters the seed pool to non-empty Hindi rows (excludes the 25
     Item-9 extras with empty cells pending Friday SuperWhisper input).
  2. MMR-reranks the matching-scale seeds (k=7, lambda=0.65) to pick
     the most diverse in-context exemplars per cell.
  3. Formats TEACHER_PROMPT_TEMPLATE with the cell's scale/item/Likert/
     persona/voice-note + the 7 MMR-selected seeds.
  4. Emits one prompt dict per cell:

         {
             "request_id": "phq9-01-L0-mother",
             "contents":  "<formatted teacher prompt>",
             "generation_config": {"temperature": 0.4,
                                   "max_output_tokens": 4096},
         }

The output JSONL is mode-agnostic — consumed by both the streaming
runner (tools/run_phase_b_streaming.py) and the Vertex batch wrapper
(tools/vertex_batch_teacher.py).

Locked parameters (post-2026-05-12 strategy revision):

  * k = 7 in-context seeds per cell (5-8 range, middle)
  * lambda_val = 0.65 MMR diversity weight
  * n_expansions = 25 per cell (~120 cells x 25 = ~3,000 candidates)
  * temperature = 0.4 (accuracy-first; lower than google-genai default
    0.7 for structured-JSON consistency with stylistic diversity)
  * max_output_tokens = 4096 (25 expansions x ~150 tokens + buffer)

Usage:

    # Build full prompts JSONL (~120 rows)
    python tools/build_phase_b_prompts.py \\
        --seeds    data/working/seeds-2026-05-13.csv \\
        --coverage data/working/coverage-2026-05-13.csv \\
        --out      data/working/phase_b_input.jsonl

    # Dry-run: print 3 sample prompts to stdout (no write)
    python tools/build_phase_b_prompts.py \\
        --seeds    data/working/seeds-2026-05-13.csv \\
        --coverage data/working/coverage-2026-05-13.csv \\
        --out      /tmp/test-prompts.jsonl \\
        --dry-run --limit 3
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

from mmr_seed_selection import MMRSeedSelector  # noqa: E402
from prepopulate_seeds import (  # noqa: E402
    GAD7_ITEMS,
    LIKERT_ANCHORS,
    PERSONAS,
    PHQ9_ITEMS,
)


# Refined teacher prompt template — bakes the 5-criterion Phase D review
# gate (U/W/C/D/J) in as explicit forbid-clauses so the teacher generates
# pre-filtered output rather than relying on post-hoc rejection.
#
# Placeholders (filled via .format()):
#   {n}, {scale_full}, {item_num}, {item_text_english}, {item_text_hindi},
#   {likert}, {likert_anchor}, {persona_id}, {persona_age},
#   {persona_location}, {persona_voice_note}, {seeds_block}
TEACHER_PROMPT_TEMPLATE = """You are a Hindi clinical screening data assistant generating synthetic patient utterances for a Hindi-first PHQ-9/GAD-7 mental-health screening tool used by ASHA workers in rural North India.

Generate {n} Devanagari Hindi patient utterances for the cell below.

CELL SPECIFICATION
  Scale:     {scale_full}
  Item {item_num}: "{item_text_english}"
             "{item_text_hindi}"
  Target Likert: {likert}
  Frequency anchor: {likert_anchor}
  Persona:   {persona_id} (age {persona_age}, {persona_location})

PERSONA VOICE NOTE (must inform every utterance)
{persona_voice_note}

IN-CONTEXT SEED EXAMPLES (style anchors — DO NOT lexically copy)
{seeds_block}

CONSTRAINTS — every one of the {n} utterances must satisfy ALL five:

[U] NATURAL HINDI. Use the persona's rural register. Do NOT use Delhi/urban Hindi. Do NOT use literal-translation phrases from English textbooks. "मैं उदास महसूस करता हूं" reads as a textbook translation; "मन नहीं लगता" reads naturally. When in doubt, prefer how a real ASHA-visited patient in {persona_location} would actually speak.

[W] CLINICAL CORRECTNESS. The utterance must clinically map to Likert {likert}:
    L0 = Not at all (0-1 of 14 days). Symptom essentially absent.
    L1 = Several days (2-6 of 14 days). Sometimes, a few times in 2 weeks. NOT most days.
    L2 = More than half the days (7-11 of 14 days). Most days, often.
    L3 = Nearly every day (12-14 of 14 days). Daily, almost always, intense.
If the utterance does not sound like Likert {likert}, regenerate before emitting.

[C] CULTURAL AUTHENTICITY. Persona-specific framing:
  - postnatal_mother (rural UP, Awadhi tinge): mild English code-switch allowed (tension, baby, tablet); reluctant to name "depression" directly; postpartum context (3-9 month baby).
  - older_woman (Vaishali Bihar, Bhojpuri tinge): heavy somatic language for psychological symptoms (सिर भारी रहता है, कमज़ोरी, बदन दर्द); rarely uses English; may attribute symptoms to बुढ़ापा.
  - man (Kanpur Dehat UP): financial English (loan, EMI, tension); gendered non-disclosure — does NOT directly say उदास हूँ; uses money/work stress as proxy on items 2 (mood), 6 (worthlessness), 9 (self-harm).
Forbid Western idiom transplants such as "I feel down" -> "उदास महसूस करता हूँ".

[D] STYLISTIC DIVERSITY. Generate {n} variants that DIFFER from each other in phrasing, sentence length (short staccato vs longer flowing), emotional register, and vocabulary. Do NOT lexically copy the in-context seeds — they are style anchors, not templates.

[J] JSON OUTPUT FORMAT. Return ONLY a valid JSON array of exactly {n} objects (no preamble, no markdown code fence, no trailing text). Each object MUST contain exactly these 5 keys:
    - "patient_utterance_hindi": string, Devanagari only.
    - "patient_utterance_english_gloss": string, literal English translation.
    - "target_score": integer, exactly equal to {likert}.
    - "target_rationale_english": string, 10-25 words, one short clinical sentence explaining why the utterance maps to Likert {likert}.
    - "target_confidence": float, exactly one of 0.6, 0.8, or 0.95. NEVER 0.7, 0.85, 0.9, or any other value.

Output the JSON array now."""


SCALE_FULL = {
    "phq9": "PHQ-9 (depression)",
    "gad7": "GAD-7 (anxiety)",
}

PERSONA_SHORT = {pid: PERSONAS[pid]["short"] for pid in PERSONAS}


def _load_seeds(seeds_csv: Path) -> list[dict]:
    """Load seed rows with non-empty patient_utterance_hindi."""
    seeds = []
    with seeds_csv.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            if row.get("patient_utterance_hindi", "").strip():
                seeds.append(row)
    return seeds


def _load_core_cells(coverage_csv: Path) -> list[dict]:
    """Load core cells (seed_target=1) from the coverage matrix."""
    cells = []
    with coverage_csv.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            if row.get("seed_target") == "1":
                cells.append(row)
    return cells


def build_phase_b_prompts(
    seeds_csv: Path,
    coverage_csv: Path,
    k: int = 7,
    lambda_val: float = 0.65,
    n_expansions: int = 25,
    temperature: float = 0.4,
    max_output_tokens: int = 4096,
    limit: int | None = None,
) -> list[dict]:
    """Build Phase B teacher prompts for all core generation cells.

    Returns a list of dicts with shape:
        {"request_id": str, "contents": str,
         "generation_config": {"temperature": float, "max_output_tokens": int}}
    """
    seeds = _load_seeds(seeds_csv)
    if len(seeds) < 1:
        raise SystemExit(f"ERROR: no non-empty Hindi rows in {seeds_csv}")
    print(f"Loaded {len(seeds)} seeds with non-empty Hindi from {seeds_csv}")

    cells = _load_core_cells(coverage_csv)
    if limit:
        cells = cells[:limit]
    print(f"Loaded {len(cells)} core cells (seed_target=1) from {coverage_csv}")

    all_seed_texts = [s["patient_utterance_hindi"] for s in seeds]
    selector = MMRSeedSelector(all_seed_texts)

    prompts = []
    skipped = 0
    for cell in cells:
        scale = cell["scale"]
        item_num = int(cell["item_num"])
        likert = int(cell["likert"])
        persona_id = cell["persona_id"]

        items = PHQ9_ITEMS if scale == "phq9" else GAD7_ITEMS
        item = items[item_num]
        persona = PERSONAS[persona_id]

        # Filter to same-scale + same-persona seeds. Persona-matching is
        # critical: cross-persona in-context seeds confuse the teacher
        # about the target voice (the 2026-05-14 dry-run revealed the
        # mother L0 cell was picking older_woman and man utterances as
        # in-context). MMR then diversifies across the persona's items
        # and Likerts to give the teacher a rich style sample.
        cell_seed_texts = [
            s["patient_utterance_hindi"]
            for s in seeds
            if s["scale"] == scale and s["persona_id"] == persona_id
        ]
        if len(cell_seed_texts) < 1:
            skipped += 1
            continue

        # Use the item's Hindi text as the MMR query — Hindi-to-Hindi
        # semantic match is stronger than English-metadata-to-Hindi via
        # mpnet's multilingual embedding. The Likert anchor is enforced
        # via the prompt template, not via the in-context selection.
        query = item["hi"]
        k_actual = min(k, len(cell_seed_texts))
        picked = selector.rerank(
            cell_seed_texts, query, k=k_actual, lambda_val=lambda_val
        )
        seeds_block = "\n".join(f"  - {t}" for t in picked)

        contents = TEACHER_PROMPT_TEMPLATE.format(
            n=n_expansions,
            scale_full=SCALE_FULL[scale],
            item_num=item_num,
            item_text_english=item["en"],
            item_text_hindi=item["hi"],
            likert=likert,
            likert_anchor=LIKERT_ANCHORS[likert],
            persona_id=persona_id,
            persona_age=persona["age"],
            persona_location=persona["location"],
            persona_voice_note=persona["voice_note"],
            seeds_block=seeds_block,
        )

        request_id = (
            f"{scale}-{item_num:02d}-L{likert}-{PERSONA_SHORT[persona_id]}"
        )
        prompts.append(
            {
                "request_id": request_id,
                "contents": contents,
                "generation_config": {
                    "temperature": temperature,
                    "max_output_tokens": max_output_tokens,
                },
            }
        )

    print(
        f"Built {len(prompts)} prompts ({skipped} cells skipped — no matching seeds)"
    )
    return prompts


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--seeds", required=True, help="Path to seeds CSV")
    parser.add_argument(
        "--coverage", required=True, help="Path to coverage matrix CSV"
    )
    parser.add_argument("--out", required=True, help="Path to output prompts JSONL")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print 3 sample prompts to stdout, do NOT write the file",
    )
    parser.add_argument(
        "--limit", type=int, help="Process only first N core cells"
    )
    parser.add_argument(
        "--k", type=int, default=7, help="Number of in-context seeds per cell"
    )
    parser.add_argument(
        "--lambda-val",
        type=float,
        default=0.65,
        help="MMR diversity weight (0=pure diversity, 1=pure relevance)",
    )
    parser.add_argument(
        "--n-expansions",
        type=int,
        default=25,
        help="Number of teacher expansions per cell",
    )
    parser.add_argument("--temperature", type=float, default=0.4)
    parser.add_argument("--max-output-tokens", type=int, default=4096)
    args = parser.parse_args()

    seeds_path = Path(args.seeds)
    coverage_path = Path(args.coverage)
    out_path = Path(args.out)

    if not seeds_path.exists():
        raise SystemExit(f"ERROR: {seeds_path} does not exist.")
    if not coverage_path.exists():
        raise SystemExit(f"ERROR: {coverage_path} does not exist.")

    prompts = build_phase_b_prompts(
        seeds_csv=seeds_path,
        coverage_csv=coverage_path,
        k=args.k,
        lambda_val=args.lambda_val,
        n_expansions=args.n_expansions,
        temperature=args.temperature,
        max_output_tokens=args.max_output_tokens,
        limit=args.limit,
    )

    if args.dry_run:
        print(f"\n[DRY-RUN] Would write {len(prompts)} prompts to {out_path}")
        sample = prompts[: min(3, len(prompts))]
        for i, p in enumerate(sample):
            print(f"\n{'=' * 78}")
            print(f"PROMPT {i + 1}/{len(sample)}: request_id={p['request_id']}")
            print(f"generation_config={p['generation_config']}")
            print(f"{'=' * 78}")
            print(p["contents"])
        return

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as f:
        for p in prompts:
            f.write(json.dumps(p, ensure_ascii=False) + "\n")
    print(f"Wrote {len(prompts)} prompts to {out_path}")


if __name__ == "__main__":
    main()
