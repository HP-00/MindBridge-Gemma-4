"""Export Phase B validated JSONL → Apple Numbers-ready CSV for dad's Phase D review.

Stratified random sample (default 200 rows) across (persona × Likert × scale)
strata, joined with the source seed cell context (item text + persona profile
+ Likert anchor) so dad has full context per row for the U/C criteria pass.

Output CSV adds two empty columns for dad's review session:
  - outcome      (accept | reject)
  - reason_code  (one of unnatural-hindi / wrong-score / inauthentic-culture
                  / duplicate / malformed-json on reject; empty on accept)

Six SENTINEL rows are prepended at the top of the CSV with each unique
(outcome, reason_code) combination filled. Numbers' pop-up auto-detect picks
these up to populate the column-format dropdown options. Dad deletes these 6
rows after the first session.

One-time Numbers setup (~60 sec total):
  1. Open `phase-d-review-200.csv` in Apple Numbers (NOT Excel).
  2. Click the `outcome` column header → Format sidebar → Cell → Data Format
     → Pop-Up Menu → "Start with Blank" (Numbers will pre-populate from the
     sentinel rows: accept / reject).
  3. Repeat for `reason_code` (Numbers pre-populates: U / W / C / D / J).
  4. Optionally delete the 6 SENTINEL_*** rows once pop-ups are configured.
  5. File → Save As → Numbers (.numbers) to preserve pop-up format across
     sessions.
  6. When done filling → File → Export To → CSV → Advanced Options →
     **Unicode (UTF-8)** → Export.

Stratified sampling guarantees minimum coverage per strata; remaining rows are
filled proportionally from the largest strata to hit the exact sample-size
target. Random_state pinned for reproducibility.

Usage:

    python tools/export_phase_d_numbers.py \\
        --in data/working/teacher-expansions-validated.jsonl \\
        --seeds data/working/seeds-2026-05-13.csv \\
        --out data/working/phase-d-review-200.csv \\
        --sample-size 200 \\
        --seed 42
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import pandas as pd

# Phase D 5-criterion gate codes (per data/references/review-checklist.md).
# Stored as descriptive words rather than single letters so the Numbers pop-up
# is readable to a reviewer who only sees the menu — single letters require
# a separate cheat-sheet which is friction the reviewer doesn't need.
# Mapping back to the locked U/W/C/D/J taxonomy:
#   unnatural-hindi    → U (Unnatural Hindi)
#   wrong-score        → W (Clinically wrong score)
#   inauthentic-culture→ C (Western idiom / wrong register)
#   duplicate          → D (>80% lexical duplicate)
#   malformed-json     → J (JSON malformed)
REASON_CODES = (
    "unnatural-hindi",
    "wrong-score",
    "inauthentic-culture",
    "duplicate",
    "malformed-json",
)
SENTINEL_OUTCOMES = (
    ("accept", ""),
    ("reject", "unnatural-hindi"),
    ("reject", "wrong-score"),
    ("reject", "inauthentic-culture"),
    ("reject", "duplicate"),
    ("reject", "malformed-json"),
)

# Map persona_id_short → persona_id (full) for join key compat with seeds CSV
PERSONA_SHORT_TO_FULL = {
    "mother": "postnatal_mother",
    "older": "older_woman",
    "man": "man",
}

# Columns from source seed CSV to merge into each expansion row for context
CONTEXT_COLUMNS = (
    "item_text_hindi",
    "item_text_english",
    "persona_id",
    "persona_age",
    "persona_location",
    "likert_anchor",
    "persona_voice_note",
)

# Output column order (expansion fields + context + review fields)
OUTPUT_COLUMNS = [
    "example_id",
    "_request_id",
    "phase",
    "scale",
    "item_num",
    "item_text_hindi",
    "item_text_english",
    "persona_id",
    "persona_id_short",
    "persona_age",
    "persona_location",
    "likert_anchor",
    "persona_voice_note",
    "patient_utterance_hindi",
    "patient_utterance_english_gloss",
    "target_score",
    "target_rationale_english",
    "target_confidence",
    "outcome",
    "reason_code",
]


def load_expansions(path: Path) -> pd.DataFrame:
    rows = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return pd.DataFrame(rows)


def enrich_with_context(df: pd.DataFrame, seeds: pd.DataFrame) -> pd.DataFrame:
    """Join expansion rows with source seed cell context.

    For each expansion, look up the matching source seed row by
    (scale, item_num, persona_id, target_score) and copy the per-cell
    context columns (item text, persona profile, Likert anchor).
    """
    df = df.copy()
    df["persona_id"] = df["persona_id_short"].map(PERSONA_SHORT_TO_FULL)

    # Build context lookup keyed on (scale, item_num, persona_id, target_score)
    seeds_subset = seeds[
        [
            "scale",
            "item_num",
            "persona_id",
            "target_score",
            *CONTEXT_COLUMNS[:2],  # item_text_hindi, item_text_english
            "persona_age",
            "persona_location",
            "likert_anchor",
            "persona_voice_note",
        ]
    ].copy()
    seeds_subset["item_num"] = seeds_subset["item_num"].astype(int)
    seeds_subset["target_score"] = seeds_subset["target_score"].astype(int)
    # First match per cell is sufficient (per-cell context is identical across
    # multiple authored rows for the same cell).
    seeds_subset = seeds_subset.drop_duplicates(
        subset=["scale", "item_num", "persona_id", "target_score"]
    )

    df["item_num"] = df["item_num"].astype(int)
    df["target_score"] = df["target_score"].astype(int)
    merged = df.merge(
        seeds_subset,
        on=["scale", "item_num", "persona_id", "target_score"],
        how="left",
        suffixes=("", "_seed"),
    )

    # Report context-join coverage (any unmapped rows would have NaN context)
    unmapped = merged["item_text_hindi"].isna().sum()
    if unmapped > 0:
        print(
            f"WARN: {unmapped} expansion rows have no matching seed cell "
            f"(item_text_hindi will be empty for those rows). This usually "
            f"means the expansion's (scale, item, persona, score) tuple "
            f"doesn't appear in the seeds CSV.",
            file=sys.stderr,
        )
    return merged


def stratified_sample(
    df: pd.DataFrame,
    sample_size: int,
    strata: list[str],
    seed: int,
) -> pd.DataFrame:
    """Stratified random sample with per-stratum minimum + proportional top-up.

    Avoids sklearn train_test_split(stratify=2D) duplicate-row bug
    (StackOverflow 45516424). Empty strata are silently skipped.
    """
    grouped = df.groupby(strata, group_keys=False)
    n_strata = grouped.ngroups
    per_stratum = max(1, sample_size // n_strata)

    # include_groups=False silences pandas 2.x FutureWarning (grouping columns
    # would otherwise be passed into the apply function — irrelevant here since
    # we use g.sample() which doesn't reference grouping columns).
    sampled = grouped.apply(
        lambda g: g.sample(n=min(len(g), per_stratum), random_state=seed),
        include_groups=False,
    )
    # Re-attach grouping columns (lost when include_groups=False) by re-indexing
    # against the original df using preserved row positions.
    sampled = df.loc[sampled.index]

    # Top up to exact sample_size from the largest remaining pool
    shortfall = sample_size - len(sampled)
    if shortfall > 0:
        remainder = df.drop(sampled.index)
        if len(remainder) >= shortfall:
            top_up = remainder.sample(n=shortfall, random_state=seed)
            sampled = pd.concat([sampled, top_up])

    # Final shuffle so review order isn't strata-clumped
    sampled = sampled.sample(frac=1, random_state=seed).reset_index(drop=True)
    return sampled


def build_sentinel_rows(template_columns: list[str]) -> pd.DataFrame:
    """Build 6 sentinel rows for Numbers pop-up auto-detect."""
    rows = []
    for i, (outcome, reason) in enumerate(SENTINEL_OUTCOMES, start=1):
        row = {col: "" for col in template_columns}
        row["example_id"] = f"SENTINEL-{i:03d}"
        row["_request_id"] = "sentinel"
        row["phase"] = "sentinel"
        row["scale"] = ""
        row["item_num"] = ""
        row["target_score"] = ""
        row["target_confidence"] = ""
        row["patient_utterance_hindi"] = (
            "[DELETE THIS ROW after configuring pop-ups]"
        )
        row["patient_utterance_english_gloss"] = (
            "Sentinel row for Numbers pop-up auto-detect. Delete after one-time setup."
        )
        row["target_rationale_english"] = (
            "One-of-each-value seed so Numbers auto-populates the pop-up menu."
        )
        row["outcome"] = outcome
        row["reason_code"] = reason
        rows.append(row)
    return pd.DataFrame(rows, columns=template_columns)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument(
        "--in",
        dest="in_path",
        required=True,
        help="Input validated JSONL (output of validate_phase_b.py)",
    )
    parser.add_argument(
        "--seeds",
        required=True,
        help="Source seeds CSV (for per-cell context join)",
    )
    parser.add_argument(
        "--out",
        dest="out_path",
        required=True,
        help="Output Phase D review CSV (Numbers-ready)",
    )
    parser.add_argument(
        "--sample-size",
        type=int,
        default=200,
        help="Number of expansions to sample (default 200)",
    )
    parser.add_argument(
        "--strata",
        default="persona_id_short,target_score,scale",
        help="Comma-separated columns for stratified sampling",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=42,
        help="Random seed for reproducibility (default 42)",
    )
    args = parser.parse_args()

    in_path = Path(args.in_path)
    seeds_path = Path(args.seeds)
    out_path = Path(args.out_path)
    if not in_path.exists():
        print(f"ERROR: {in_path} does not exist.", file=sys.stderr)
        return 1
    if not seeds_path.exists():
        print(f"ERROR: {seeds_path} does not exist.", file=sys.stderr)
        return 1

    print(f"Loading expansions from {in_path} ...")
    df = load_expansions(in_path)
    print(f"  loaded {len(df):,} expansion rows")

    print(f"Loading source seeds from {seeds_path} ...")
    seeds = pd.read_csv(seeds_path, encoding="utf-8", dtype=str, keep_default_na=False)
    print(f"  loaded {len(seeds)} seed rows")

    print("Joining expansion rows with source-cell context ...")
    df = enrich_with_context(df, seeds)

    print(
        f"Stratified random sample: size={args.sample_size}, "
        f"strata={args.strata}, seed={args.seed}"
    )
    strata = [s.strip() for s in args.strata.split(",") if s.strip()]
    sampled = stratified_sample(df, args.sample_size, strata, args.seed)
    print(f"  sampled {len(sampled)} rows")

    # Add empty review columns
    sampled["outcome"] = ""
    sampled["reason_code"] = ""

    # Reorder columns
    for col in OUTPUT_COLUMNS:
        if col not in sampled.columns:
            sampled[col] = ""
    sampled = sampled[OUTPUT_COLUMNS]

    # Prepend sentinel rows
    sentinels = build_sentinel_rows(OUTPUT_COLUMNS)
    output = pd.concat([sentinels, sampled], ignore_index=True)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    # UTF-8 no BOM (per data/README.md locked conventions); quote all strings
    output.to_csv(
        out_path,
        index=False,
        encoding="utf-8",
        quoting=1,  # csv.QUOTE_ALL — safest for Devanagari + commas in rationale
        lineterminator="\n",
    )

    print(f"\nWrote {len(output)} rows ({len(sentinels)} sentinels + {len(sampled)} sampled)")
    print(f"  Output CSV: {out_path}")
    print()
    print("Next steps for dad's review session:")
    print(f"  1. Open {out_path.name} in Apple Numbers (NOT Excel)")
    print("  2. Click `outcome` column header → Format → Cell → Data Format")
    print("     → Pop-Up Menu → 'Start with Blank' (accept / reject auto-populate)")
    print("  3. Repeat for `reason_code` (unnatural-hindi / wrong-score /")
    print("     inauthentic-culture / duplicate / malformed-json auto-populate)")
    print("  4. Delete the 6 SENTINEL-* rows after pop-ups are configured")
    print("  5. Save As → Numbers (.numbers) to preserve pop-up format")
    print()
    print("Stratified composition:")
    print(sampled.groupby(strata).size().to_string())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
