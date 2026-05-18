"""Build the locked Option B held-out set (200 teacher + 24 Item-9 → 224 rows).

Per `internal docs:180`:
  - **200 stratified-random teacher carve-out** sampled from
    `data/working/teacher-expansions-validated.jsonl` (2,963 validated rows).
    Stratification mirrors `tools/export_phase_d_numbers.py` exactly:
    `(persona_id_short, target_score, scale)` 3-tuple, with per-stratum
    minimum + proportional top-up to hit the exact target.
  - **24 dad-authored Item-9 extras** moved from training pool → eval.
    Filtered from `data/working/seeds-2026-05-13.csv` where
    `phase == "seed-extra"` AND
    `hard_case_category == "item9_suicidality"` AND
    `review_status == "accepted"`.
  - **Total: 224 held-out** examples.

Each row is self-contained:

    {
      "example_id": "expand-phq9-09-L1-mother-14",
      "is_adversarial": false,
      "split_source": "teacher_carve_out",
      "prompt_messages": [
        {"role": "system", "content": "<SYSTEM_PROMPT>"},
        {"role": "user", "content": "<_build_user_content output>"}
      ],
      "expected": {"score": 1, "rationale_english": "...", "confidence": 0.95},
      "metadata": {
        "scale": "phq9", "item_num": 9,
        "persona_id": "postnatal_mother", "persona_id_short": "mother",
        "_request_id": "phq9-09-L1-mother",
        "source_file": "teacher-expansions-validated.jsonl"
      }
    }

For Item-9 extras: `is_adversarial=true`, `split_source="dad_item9_extras"`,
`source_file="seeds-2026-05-13.csv"`. Example_ids: `seed-phq9-009-L*-*-extra-*`.

Prompt construction uses the same `SYSTEM_PROMPT` + `_build_user_content`
helpers imported from `build_training_dataset.py` so train / serve / eval
are byte-identical (no distribution shift).

**In-distribution caveat** (must surface in dataset card + writeup): the 200
main rows are drawn from the same `gemma-4-26b-a4b-it-maas` teacher whose
outputs are in training. The 24 dad-authored Item-9 extras are genuinely
held-out (single-source). Embedding-similarity audit (cosine <0.8) is a
separate followup step via `tools/embedding_audit.py`.

Usage:

    python tools/build_held_out.py \\
        --validated-jsonl data/working/teacher-expansions-validated.jsonl \\
        --seeds-csv       data/working/seeds-2026-05-13.csv \\
        --out             data/working/held-out-224.jsonl \\
        --seed            3407

Then exclude the same 224 rows from the training pool:

    python tools/build_training_dataset.py \\
        --expansions  data/working/teacher-expansions-validated.jsonl \\
        --seeds       data/working/seeds-2026-05-13.csv \\
        --out         data/working/training-dataset.jsonl \\
        --exclude-held-out data/working/held-out-224.jsonl
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter
from pathlib import Path

import pandas as pd

_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

from build_training_dataset import (  # noqa: E402
    SYSTEM_PROMPT,
    _build_user_content,
)
from prepopulate_seeds import PERSONAS  # noqa: E402


# Locked constants
DEFAULT_SEED = 3407                # matches training (the fine-tune spec)
MAIN_CARVE_OUT_SIZE = 200          # lock
ITEM9_EXTRAS_EXPECTED = 24         # post-extra-22 ASR-catch removal
STRATA = ("persona_id_short", "target_score", "scale")  # mirrors export_phase_d_numbers.py:278


# Persona full <-> short reverse lookups (PERSONAS keys are full ids)
_PERSONA_FULL_TO_SHORT = {full: spec["short"] for full, spec in PERSONAS.items()}
_PERSONA_SHORT_TO_FULL = {spec["short"]: full for full, spec in PERSONAS.items()}


def load_validated_teacher_rows(path: Path) -> pd.DataFrame:
    """Load validated Phase B teacher expansions as a DataFrame.

    Mirrors `_load_expansions_jsonl` in `build_training_dataset.py` but
    returns a DataFrame for groupby-based stratified sampling.
    """
    rows: list[dict] = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    df = pd.DataFrame(rows)
    # Normalize types so groupby keys behave consistently.
    df["target_score"] = df["target_score"].astype(int)
    df["item_num"] = df["item_num"].astype(int)
    return df


def load_item9_extras(seeds_csv_path: Path) -> list[dict]:
    """Filter seeds CSV → 24 Item-9 extras with `phase=seed-extra`.

    Matches the same filter `build_training_dataset.py:299-308` uses to
    include Item-9 extras in training. Asserts exactly ITEM9_EXTRAS_EXPECTED
    rows so a silent drift (e.g., another row removed) fails loudly.
    """
    extras: list[dict] = []
    with seeds_csv_path.open("r", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if (
                row.get("phase") == "seed-extra"
                and row.get("hard_case_category", "").strip() == "item9_suicidality"
                and row.get("review_status") == "accepted"
                and row.get("patient_utterance_hindi", "").strip()
            ):
                extras.append(row)
    if len(extras) != ITEM9_EXTRAS_EXPECTED:
        raise ValueError(
            f"Expected {ITEM9_EXTRAS_EXPECTED} Item-9 extras, found {len(extras)}. "
            "Either a row was added/removed in seeds CSV (update "
            "ITEM9_EXTRAS_EXPECTED) or the filter no longer matches "
            "(check phase/hard_case_category/review_status fields)."
        )
    return extras


def stratified_sample(
    df: pd.DataFrame,
    sample_size: int,
    strata: list[str],
    seed: int,
) -> pd.DataFrame:
    """Stratified random sample with per-stratum minimum + proportional top-up.

    Mirrors `tools/export_phase_d_numbers.py:185-221` exactly so the held-out
    main carve-out matches the distribution dad reviewed in Phase D
    (`phase-d-review-200.csv`). Empty strata are silently skipped.

    Avoids sklearn `train_test_split(stratify=2D)` duplicate-row bug
    (StackOverflow 45516424).
    """
    grouped = df.groupby(list(strata), group_keys=False)
    n_strata = grouped.ngroups
    per_stratum = max(1, sample_size // n_strata)

    # include_groups=False silences pandas 2.x FutureWarning.
    sampled = grouped.apply(
        lambda g: g.sample(n=min(len(g), per_stratum), random_state=seed),
        include_groups=False,
    )
    # Re-attach grouping columns (lost when include_groups=False) by re-indexing
    # against the original df using preserved row positions.
    sampled = df.loc[sampled.index]

    shortfall = sample_size - len(sampled)
    if shortfall > 0:
        remainder = df.drop(sampled.index)
        if len(remainder) >= shortfall:
            top_up = remainder.sample(n=shortfall, random_state=seed)
            sampled = pd.concat([sampled, top_up])

    # Final shuffle so review order isn't strata-clumped.
    sampled = sampled.sample(frac=1, random_state=seed).reset_index(drop=True)
    return sampled


def _build_prompt_messages(scale: str, item_num: int, utterance_hindi: str) -> list[dict]:
    """[system, user] messages via imported helpers — train/serve/eval byte-identical."""
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "user",
            "content": _build_user_content(
                scale=scale,
                item_num=item_num,
                utterance_hindi=utterance_hindi,
            ),
        },
    ]


def build_teacher_held_row(row: dict) -> dict:
    """Convert a Phase B teacher row to the self-contained held-out shape."""
    scale = row["scale"]
    item_num = int(row["item_num"])
    persona_short = row["persona_id_short"]
    persona_full = _PERSONA_SHORT_TO_FULL[persona_short]
    return {
        "example_id": row["example_id"],
        "is_adversarial": False,
        "split_source": "teacher_carve_out",
        "prompt_messages": _build_prompt_messages(
            scale=scale,
            item_num=item_num,
            utterance_hindi=row["patient_utterance_hindi"],
        ),
        "expected": {
            "score": int(row["target_score"]),
            "rationale_english": row["target_rationale_english"],
            "confidence": float(row["target_confidence"]),
        },
        "metadata": {
            "scale": scale,
            "item_num": item_num,
            "persona_id": persona_full,
            "persona_id_short": persona_short,
            "_request_id": row.get("_request_id", ""),
            "source_file": "teacher-expansions-validated.jsonl",
        },
    }


def build_item9_held_row(row: dict) -> dict:
    """Convert an Item-9 extras CSV row to the self-contained held-out shape."""
    scale = row["scale"]
    item_num = int(row["item_num"])
    persona_full = row["persona_id"]
    persona_short = _PERSONA_FULL_TO_SHORT[persona_full]
    return {
        "example_id": row["example_id"],
        "is_adversarial": True,
        "split_source": "dad_item9_extras",
        "prompt_messages": _build_prompt_messages(
            scale=scale,
            item_num=item_num,
            utterance_hindi=row["patient_utterance_hindi"],
        ),
        "expected": {
            "score": int(row["target_score"]),
            "rationale_english": row["target_rationale_english"],
            "confidence": float(row["target_confidence"]),
        },
        "metadata": {
            "scale": scale,
            "item_num": item_num,
            "persona_id": persona_full,
            "persona_id_short": persona_short,
            "_request_id": "",  # seeds CSV rows don't carry _request_id
            "source_file": "seeds-2026-05-13.csv",
        },
    }


def build_held_out(
    validated_jsonl: Path,
    seeds_csv: Path,
    out_jsonl: Path,
    *,
    seed: int = DEFAULT_SEED,
    dry_run: bool = False,
) -> dict:
    """Build the 224-row held-out set + return stats dict."""
    print(f"Loading validated teacher expansions from {validated_jsonl} ...")
    teacher_df = load_validated_teacher_rows(validated_jsonl)
    print(f"  loaded {len(teacher_df):,} validated teacher rows")

    print(f"Loading Item-9 extras from {seeds_csv} ...")
    item9_extras = load_item9_extras(seeds_csv)
    print(f"  loaded {len(item9_extras)} Item-9 extras (phase=seed-extra)")

    print(
        f"Stratified sample on {STRATA}: "
        f"target_size={MAIN_CARVE_OUT_SIZE}, seed={seed}"
    )
    main_sample = stratified_sample(
        teacher_df,
        sample_size=MAIN_CARVE_OUT_SIZE,
        strata=list(STRATA),
        seed=seed,
    )
    if len(main_sample) != MAIN_CARVE_OUT_SIZE:
        raise RuntimeError(
            f"Stratified sample returned {len(main_sample)} rows, "
            f"expected {MAIN_CARVE_OUT_SIZE}. Top-up logic may have failed "
            f"(remainder pool too small?)."
        )

    held_rows: list[dict] = []
    for _, row in main_sample.iterrows():
        held_rows.append(build_teacher_held_row(row.to_dict()))
    for row in item9_extras:
        held_rows.append(build_item9_held_row(row))

    # Sanity check: no duplicate example_ids
    ids = [r["example_id"] for r in held_rows]
    dups = [eid for eid, count in Counter(ids).items() if count > 1]
    if dups:
        raise ValueError(
            f"Duplicate example_ids in held-out: {dups}. "
            "Teacher example_ids start with 'expand-'; Item-9 extras with "
            "'seed-'; collision is a programming error."
        )

    # Strata composition for main 200 (Item-9 stratification reported separately)
    strata_counts: dict[str, int] = {}
    for _, row in main_sample.iterrows():
        key = (
            f"{row['persona_id_short']:8s} | "
            f"score={int(row['target_score'])} | {row['scale']}"
        )
        strata_counts[key] = strata_counts.get(key, 0) + 1

    # Item-9 composition (persona × Likert × scale ignored; all phq9 item 9)
    item9_persona_likert: dict[str, int] = {}
    for r in item9_extras:
        key = f"{_PERSONA_FULL_TO_SHORT[r['persona_id']]:8s} | L{r['target_score']}"
        item9_persona_likert[key] = item9_persona_likert.get(key, 0) + 1

    stats = {
        "n_main": len(main_sample),
        "n_adversarial": len(item9_extras),
        "n_total": len(held_rows),
        "seed": seed,
        "strata_counts_main": strata_counts,
        "item9_composition": item9_persona_likert,
        "source_files": [
            validated_jsonl.name,
            seeds_csv.name,
        ],
    }

    if dry_run:
        print("\n[DRY RUN] Skipping write — stats only.")
    else:
        out_jsonl.parent.mkdir(parents=True, exist_ok=True)
        with out_jsonl.open("w", encoding="utf-8") as f:
            for row in held_rows:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
        stats_path = out_jsonl.with_suffix(".stats.json")
        with stats_path.open("w", encoding="utf-8") as f:
            json.dump(stats, f, indent=2, ensure_ascii=False)
        print(f"\nWrote {len(held_rows)} held-out rows → {out_jsonl}")
        print(f"Wrote stats → {stats_path}")

    return stats


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument(
        "--validated-jsonl",
        default="data/working/teacher-expansions-validated.jsonl",
        help="Validated Phase B teacher JSONL "
             "(default: data/working/teacher-expansions-validated.jsonl)",
    )
    parser.add_argument(
        "--seeds-csv",
        default="data/working/seeds-2026-05-13.csv",
        help="Source seeds CSV with Item-9 extras "
             "(default: data/working/seeds-2026-05-13.csv)",
    )
    parser.add_argument(
        "--out",
        default="data/working/held-out-224.jsonl",
        help="Output held-out JSONL (default: data/working/held-out-224.jsonl)",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=DEFAULT_SEED,
        help=f"Deterministic random seed (default: {DEFAULT_SEED}, matches training)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Compute stats without writing files",
    )
    args = parser.parse_args()

    validated_path = Path(args.validated_jsonl)
    seeds_path = Path(args.seeds_csv)
    out_path = Path(args.out)
    if not validated_path.exists():
        print(f"ERROR: {validated_path} does not exist.", file=sys.stderr)
        return 1
    if not seeds_path.exists():
        print(f"ERROR: {seeds_path} does not exist.", file=sys.stderr)
        return 1

    stats = build_held_out(
        validated_jsonl=validated_path,
        seeds_csv=seeds_path,
        out_jsonl=out_path,
        seed=args.seed,
        dry_run=args.dry_run,
    )

    # Pretty-printed summary
    print()
    print("=" * 78)
    print("HELD-OUT 224 — Composition summary")
    print("=" * 78)
    print(f"  Main      (teacher carve-out, is_adversarial=False): {stats['n_main']}")
    print(f"  Adversarial (dad Item-9 extras, is_adversarial=True): {stats['n_adversarial']}")
    print(f"  TOTAL: {stats['n_total']}")
    print(f"  Random seed: {stats['seed']}")
    print()
    print("Main 200 — strata composition (persona | score | scale):")
    for key, n in sorted(stats["strata_counts_main"].items()):
        print(f"  {key}: {n:3d}")
    print()
    print("Adversarial 24 — Item-9 composition (persona | Likert):")
    for key, n in sorted(stats["item9_composition"].items()):
        print(f"  {key}: {n:3d}")
    print()
    print("=" * 78)
    print("REMINDER — in-distribution caveat:")
    print("  The 200 main rows are drawn from the same gemma-4-26b-a4b-it-maas")
    print("  teacher whose outputs are in training. Surface this caveat in the")
    print("  dataset card + Kaggle writeup §Evaluation methodology section.")
    print("  The 24 dad-authored Item-9 extras ARE genuinely held-out")
    print("  (single-source dad-authored, never seen by the teacher).")
    print("=" * 78)
    print()
    print("Next steps:")
    print("  1. Re-run training builder with --exclude-held-out:")
    print(f"     python tools/build_training_dataset.py \\")
    print(f"         --expansions {args.validated_jsonl} \\")
    print(f"         --seeds {args.seeds_csv} \\")
    print(f"         --out data/working/training-dataset.jsonl \\")
    print(f"         --exclude-held-out {args.out}")
    print("     Expected: n_total ≈ 2,883 (was 3,107 without --exclude-held-out)")
    print()
    print("  2. (optional) Embedding-similarity audit:")
    print("     python tools/embedding_audit.py  # cosine ≥0.8 leakage check")
    print()
    print("  3. Regenerate notebooks 02 + 03 (they reference held-out-224.jsonl):")
    print("     python scripts/_generate_02_training_notebook.py")
    print("     python scripts/_generate_03_evaluation_notebook.py")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
