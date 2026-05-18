"""Build Unsloth-ingestible ShareGPT JSONL from Phase B + seeds + Item-9 extras.

Single-turn `interpret_response` tool-call rows. The user side carries item
context (scale + Hindi/English item text) and the patient utterance. The
assistant side emits a single `interpret_response` tool call carrying
{score, rationale_english, confidence}. No multi-turn `adaptive_followup`
rows — Phase C collapsed in (2026-05-13).

Persona context is intentionally OMITTED from the user prompt: at inference
time the deployed iOS app does not know the patient's persona, so training
on persona-tagged prompts would create a distribution-shift bug. The model
trains on persona-varied utterances so it learns the response spectrum, but
each individual training row matches the inference-time prompt shape exactly.

Schema definition for the `interpret_response` tool is exported as
`INTERPRET_RESPONSE_TOOL_SCHEMA` so the deployed iOS app + the training
notebook + the evaluation notebook all reference the same tool definition.

Output shape per row:

    {
      "messages": [
        {"role": "system", "content": "<MindBridge system prompt>"},
        {"role": "user", "content": "<item context + patient utterance>"},
        {"role": "assistant", "tool_calls": [{
          "type": "function",
          "function": {
            "name": "interpret_response",
            "arguments": {"score": int, "rationale_english": str, "confidence": float}
          }
        }]}
      ],
      "metadata": {
        "source": "teacher" | "seed" | "item9_extra",
        "scale": "phq9" | "gad7",
        "item_num": int,
        "persona_id": "postnatal_mother" | "older_woman" | "man",
        "example_id": str,
        "_request_id": str
      }
    }

The training notebook then calls
`tokenizer.apply_chat_template(messages, tools=[INTERPRET_RESPONSE_TOOL_SCHEMA],
return_assistant_tokens_mask=True)` to produce Gemma 4 native `<|tool_call>`
tokens with the assistant mask covering the full tool_call span (works
correctly with TRL SFTConfig `assistant_only_loss=True` IF `packing=False`,
per TRL #3728).

Usage:

    python tools/build_training_dataset.py \\
        --expansions data/working/teacher-expansions-validated.jsonl \\
        --seeds      data/working/seeds-2026-05-13.csv \\
        --out        data/working/training-dataset.jsonl \\
        [--review-file data/working/builder-wdj-review.json] \\
        [--rejected-ids data/working/builder-wdj-rejected.json] \\
        [--exclude-held-out data/working/held-out-224.jsonl] \\
        [--no-routine-seeds] \\
        [--no-item9-extras]

The `--exclude-held-out` flag loads a held-out JSONL (produced by
`tools/build_held_out.py`) and excludes every row's example_id from the
training pool. Both teacher expansions AND seed rows are filtered — this
matters for the locked Option B split where 24 Item-9 extras move from
training to eval (otherwise they would end up in both files).

The `--review-file` flag loads a combined review-results JSON (produced by
`tools/extract_wdj_rejections.py`) and applies BOTH rejections (drop those
example_ids) AND corrections (override target_score + target_rationale_english
for those example_ids). The `--rejected-ids` flag is the legacy list-only
alternative; either may be used, but not both.
"""

from __future__ import annotations

import argparse
import csv
import json
import random
import sys
from pathlib import Path

_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

from prepopulate_seeds import (  # noqa: E402
    GAD7_ITEMS,
    PERSONAS,
    PHQ9_ITEMS,
)


# Tool schema — single source of truth for both training-time apply_chat_template
# and inference-time tools=[...] passed by the deployed iOS app. Schema drift
# between the two would manifest as silent tool-call format mismatch.
INTERPRET_RESPONSE_TOOL_SCHEMA = {
    "type": "function",
    "function": {
        "name": "interpret_response",
        "description": (
            "Score a patient's Hindi response against a PHQ-9 or GAD-7 item on "
            "the 0-3 Likert scale and emit calibrated confidence. "
            "Likert: 0 = not at all (0-1 of 14 days); 1 = several days (2-6); "
            "2 = more than half the days (7-11); 3 = nearly every day (12-14)."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "score": {
                    "type": "integer",
                    "enum": [0, 1, 2, 3],
                    "description": "Likert score (0 = not at all, 3 = nearly every day)",
                },
                "rationale_english": {
                    "type": "string",
                    "description": (
                        "One short clinical sentence (10-25 words) explaining "
                        "why the utterance maps to the chosen Likert score."
                    ),
                },
                "confidence": {
                    "type": "number",
                    "enum": [0.6, 0.8, 0.95],
                    "description": (
                        "Calibrated confidence (0.6 = low, 0.8 = medium, "
                        "0.95 = high)"
                    ),
                },
            },
            "required": ["score", "rationale_english", "confidence"],
        },
    },
}


# System message — sets the role + scoring framing. The deployed iOS app sends
# this same string at inference time so the model sees consistent context
# across train + serve.
SYSTEM_PROMPT = (
    "You are MindBridge, a Hindi-first clinical screening assistant for ASHA "
    "workers in rural North India. You score patient responses to PHQ-9 "
    "(depression) and GAD-7 (anxiety) items on a 0-3 Likert scale and emit a "
    "calibrated confidence. Always call the `interpret_response` tool — "
    "never respond in plain text."
)


SCALE_FULL = {"phq9": "PHQ-9 (depression)", "gad7": "GAD-7 (anxiety)"}

# Reverse PERSONAS short→full lookup for Phase B JSONL rows (which carry
# `persona_id_short` instead of `persona_id`).
_PERSONA_SHORT_TO_FULL = {v["short"]: k for k, v in PERSONAS.items()}


def _build_user_content(scale: str, item_num: int, utterance_hindi: str) -> str:
    """Build the user-side prompt — item context + patient utterance."""
    items = PHQ9_ITEMS if scale == "phq9" else GAD7_ITEMS
    item = items[item_num]
    return (
        f"{SCALE_FULL[scale]} — Item {item_num}\n"
        f"  Hindi:   {item['hi']}\n"
        f"  English: {item['en']}\n"
        f"\n"
        f"Patient response (Hindi):\n"
        f"{utterance_hindi}"
    )


def _resolve_persona_full(row: dict) -> str:
    """Resolve a row's persona to the full id (postnatal_mother / older_woman / man).

    Phase B JSONL rows carry `persona_id_short` (mother/older/man); seeds CSV
    rows carry `persona_id` (full). Try full first, fall back to short→full.
    """
    if row.get("persona_id"):
        return row["persona_id"]
    short = row.get("persona_id_short")
    if not short:
        raise KeyError(
            f"Row missing both persona_id and persona_id_short: "
            f"{row.get('example_id', '?')}"
        )
    return _PERSONA_SHORT_TO_FULL[short]


def build_inference_messages(row: dict) -> list[dict]:
    """Build [system, user] messages for inference-time prompting.

    Mirrors `_build_messages`'s user-content template exactly so train/serve
    prompts are byte-identical (eliminates distribution shift). Reused by
    both pilot-eval inside 02_training and full-eval inside 03_evaluation.

    Accepts the same row shape as the Phase B validated JSONL (with either
    `persona_id` or `persona_id_short`); persona is NOT included in the
    output messages — it's metadata-only.
    """
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "user",
            "content": _build_user_content(
                scale=row["scale"],
                item_num=int(row["item_num"]),
                utterance_hindi=row["patient_utterance_hindi"],
            ),
        },
    ]


def _build_messages(row: dict, source: str) -> dict:
    """Build a single ShareGPT row + metadata dict."""
    scale = row["scale"]
    item_num = int(row["item_num"])
    persona_full = _resolve_persona_full(row)

    user_content = _build_user_content(
        scale=scale,
        item_num=item_num,
        utterance_hindi=row["patient_utterance_hindi"],
    )

    tool_call_arguments = {
        "score": int(row["target_score"]),
        "rationale_english": row["target_rationale_english"],
        "confidence": float(row["target_confidence"]),
    }

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": user_content},
        {
            "role": "assistant",
            "tool_calls": [
                {
                    "type": "function",
                    "function": {
                        "name": "interpret_response",
                        "arguments": tool_call_arguments,
                    },
                }
            ],
        },
    ]

    metadata = {
        "source": source,
        "scale": scale,
        "item_num": item_num,
        "persona_id": persona_full,
        "example_id": row.get("example_id", ""),
        "_request_id": row.get("_request_id", ""),
    }

    return {"messages": messages, "metadata": metadata}


def _load_expansions_jsonl(path: Path) -> list[dict]:
    rows = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def _load_seeds_csv(path: Path) -> list[dict]:
    with path.open("r", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def _apply_corrections(
    rows: list[dict], corrections: dict[str, dict]
) -> int:
    """Mutate rows in place; override target_score + target_rationale_english
    for any row whose example_id appears in `corrections`. Returns count of
    rows modified.
    """
    n = 0
    for r in rows:
        eid = r.get("example_id")
        if eid and eid in corrections:
            c = corrections[eid]
            r["target_score"] = c["score"]
            r["target_rationale_english"] = c["rationale"]
            n += 1
    return n


def build_training_dataset(
    expansions_jsonl: Path,
    seeds_csv: Path,
    out_jsonl: Path,
    *,
    builder_rejected_ids: set[str] | None = None,
    builder_corrections: dict[str, dict] | None = None,
    include_routine_seeds: bool = True,
    include_item9_extras: bool = True,
    random_state: int = 3407,
) -> dict:
    """Build Unsloth-ingestible ShareGPT JSONL.

    Returns stats: {n_teacher, n_seeds, n_item9, n_rejected, n_corrected, n_total}.
    """
    if builder_rejected_ids is None:
        builder_rejected_ids = set()
    if builder_corrections is None:
        builder_corrections = {}

    expansions = _load_expansions_jsonl(expansions_jsonl)
    seeds = _load_seeds_csv(seeds_csv)

    # Teacher expansions — drop any in builder's W/D/J rejection list.
    teacher_rows = [
        r for r in expansions if r.get("example_id") not in builder_rejected_ids
    ]
    n_rejected = len(expansions) - len(teacher_rows)

    # Routine seeds — phase=seed, no hard_case_category, accepted, non-empty Hindi.
    # Also filters by builder_rejected_ids so --exclude-held-out can drop seed
    # rows that have been moved to held-out (matters for Item-9 extras).
    routine_seed_rows = []
    if include_routine_seeds:
        for r in seeds:
            if (
                r.get("phase") == "seed"
                and not r.get("hard_case_category", "").strip()
                and r.get("patient_utterance_hindi", "").strip()
                and r.get("review_status") == "accepted"
                and r.get("example_id") not in builder_rejected_ids
            ):
                routine_seed_rows.append(r)

    # Item-9 extras — phase=seed-extra, item9_suicidality, accepted, non-empty.
    # Builder_rejected_ids filter is load-bearing: the 24 Item-9 extras
    # ARE the adversarial slice of held-out-224.jsonl, so under Option B
    # they must NOT also appear in training.
    item9_rows = []
    if include_item9_extras:
        for r in seeds:
            if (
                r.get("phase") == "seed-extra"
                and r.get("hard_case_category", "").strip() == "item9_suicidality"
                and r.get("patient_utterance_hindi", "").strip()
                and r.get("review_status") == "accepted"
                and r.get("example_id") not in builder_rejected_ids
            ):
                item9_rows.append(r)

    # Apply corrections AFTER rejection filter so corrected rows survive into
    # training. A correction targets the (utterance, persona, item) and supplies
    # a new (score, rationale) — the original rationale would no longer match.
    n_corrected = 0
    n_corrected += _apply_corrections(teacher_rows, builder_corrections)
    n_corrected += _apply_corrections(routine_seed_rows, builder_corrections)
    n_corrected += _apply_corrections(item9_rows, builder_corrections)

    built = []
    for r in teacher_rows:
        built.append(_build_messages(r, source="teacher"))
    for r in routine_seed_rows:
        built.append(_build_messages(r, source="seed"))
    for r in item9_rows:
        built.append(_build_messages(r, source="item9_extra"))

    # Shuffle with fixed seed so source-grouped order doesn't bias training.
    rng = random.Random(random_state)
    rng.shuffle(built)

    out_jsonl.parent.mkdir(parents=True, exist_ok=True)
    with out_jsonl.open("w", encoding="utf-8") as f:
        for row in built:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    return {
        "n_teacher": len(teacher_rows),
        "n_seeds": len(routine_seed_rows),
        "n_item9": len(item9_rows),
        "n_rejected": n_rejected,
        "n_corrected": n_corrected,
        "n_total": len(built),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--expansions", required=True, help="Phase B validated JSONL")
    parser.add_argument("--seeds", required=True, help="Source seeds CSV")
    parser.add_argument("--out", required=True, help="Output training JSONL")
    parser.add_argument(
        "--rejected-ids",
        default=None,
        help="Legacy JSON file containing list of builder-rejected "
             "example_ids (W/D/J). Mutually exclusive with --review-file.",
    )
    parser.add_argument(
        "--review-file",
        default=None,
        help="Combined review-results JSON (from extract_wdj_rejections.py): "
             "applies BOTH rejections (drop) AND corrections (override "
             "target_score + target_rationale_english). Mutually exclusive "
             "with --rejected-ids.",
    )
    parser.add_argument(
        "--exclude-held-out",
        default=None,
        help="Path to held-out JSONL (e.g., data/working/held-out-224.jsonl). "
             "Every row's example_id is added to the rejection set so those "
             "rows are excluded from training. Filters BOTH teacher expansions "
             "AND seed rows (load-bearing for Item-9 extras under Option B). "
             "Use after running tools/build_held_out.py.",
    )
    parser.add_argument("--no-routine-seeds", action="store_true")
    parser.add_argument("--no-item9-extras", action="store_true")
    parser.add_argument("--seed", type=int, default=3407, help="Shuffle seed")
    args = parser.parse_args()

    if args.rejected_ids and args.review_file:
        print(
            "ERROR: --rejected-ids and --review-file are mutually exclusive. "
            "Use --review-file (preferred — supports both rejections and "
            "corrections) or --rejected-ids (legacy, rejections only).",
            file=sys.stderr,
        )
        return 2

    rejected_ids: set[str] = set()
    corrections: dict[str, dict] = {}
    n_wdj_rejected = 0
    n_wdj_corrected = 0

    if args.rejected_ids:
        with open(args.rejected_ids, "r", encoding="utf-8") as f:
            rejected_ids = set(json.load(f))
        n_wdj_rejected = len(rejected_ids)
    elif args.review_file:
        with open(args.review_file, "r", encoding="utf-8") as f:
            payload = json.load(f)
        rejected_ids = set(payload.get("rejected", []))
        corrections = payload.get("corrections", {}) or {}
        n_wdj_rejected = len(rejected_ids)
        n_wdj_corrected = len(corrections)

    n_held_out_excluded = 0
    if args.exclude_held_out:
        held_ids: set[str] = set()
        with open(args.exclude_held_out, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line:
                    row = json.loads(line)
                    held_ids.add(row["example_id"])
        n_held_out_excluded = len(held_ids)
        rejected_ids |= held_ids
        print(
            f"Excluded {n_held_out_excluded} held-out example_ids from "
            f"training pool (loaded from {args.exclude_held_out})"
        )

    stats = build_training_dataset(
        expansions_jsonl=Path(args.expansions),
        seeds_csv=Path(args.seeds),
        out_jsonl=Path(args.out),
        builder_rejected_ids=rejected_ids,
        builder_corrections=corrections,
        include_routine_seeds=not args.no_routine_seeds,
        include_item9_extras=not args.no_item9_extras,
        random_state=args.seed,
    )

    print(f"Built training dataset → {args.out}")
    print(f"  Teacher expansions:  {stats['n_teacher']:5d}")
    print(f"  Routine seeds:       {stats['n_seeds']:5d}")
    print(f"  Item-9 extras:       {stats['n_item9']:5d}")
    print(f"  Builder W/D/J rej.:  {n_wdj_rejected:5d}")
    print(f"  Builder corrections: {n_wdj_corrected:5d} "
          f"(of which applied: {stats['n_corrected']})")
    print(f"  Held-out excluded:   {n_held_out_excluded:5d}")
    print(f"  Total:               {stats['n_total']:5d}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
