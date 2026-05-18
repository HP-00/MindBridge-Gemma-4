"""Validate Phase B teacher-expansion JSONL → emit cleaned JSONL + stats.

Mechanical validation gate. Mirrors the rules in
``notebooks/01_data_generation.ipynb`` cell ``mb-validation`` so the notebook
displays the same pass-rate as this CLI emits.

Validation rules:
  - Required fields present + non-empty:
      patient_utterance_hindi
      patient_utterance_english_gloss
      target_score
      target_rationale_english
      target_confidence
  - target_score ∈ {0, 1, 2, 3} (integer)
  - target_confidence ∈ {0.6, 0.8, 0.95} (enum; no float drift)
  - target_rationale_english word count: 5 ≤ wc ≤ 30 (hard reject outside)
  - patient_utterance_hindi contains ≥1 Devanagari char (U+0900–U+097F)

Output is sorted by example_id to stabilize line ordering across re-runs
(same input → byte-identical output).

Usage:

    python tools/validate_phase_b.py \\
        --in data/working/teacher-expansions.jsonl \\
        --out data/working/teacher-expansions-validated.jsonl \\
        --stats data/working/phase-b-validation-stats.json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

REQUIRED_FIELDS = (
    "patient_utterance_hindi",
    "patient_utterance_english_gloss",
    "target_score",
    "target_rationale_english",
    "target_confidence",
)
VALID_SCORES = {0, 1, 2, 3}
VALID_CONFIDENCES = {0.6, 0.8, 0.95}
MAX_RATIONALE_WORDS = 30
MIN_RATIONALE_WORDS = 5


def has_devanagari(text: str) -> bool:
    """Return True iff string contains at least one Devanagari character."""
    return any("ऀ" <= c <= "ॿ" for c in text)


def validate_row(row: dict) -> str | None:
    """Return None if row passes; else a rejection reason string."""
    for field in REQUIRED_FIELDS:
        v = row.get(field)
        if v is None or v == "":
            return "missing_field"
    if row["target_score"] not in VALID_SCORES:
        return "score_out_of_range"
    if row["target_confidence"] not in VALID_CONFIDENCES:
        return "confidence_drift"
    rationale = row["target_rationale_english"]
    wc = len(rationale.split())
    if wc > MAX_RATIONALE_WORDS:
        return "rationale_too_long"
    if wc < MIN_RATIONALE_WORDS:
        return "rationale_too_short"
    if not has_devanagari(row["patient_utterance_hindi"]):
        return "no_devanagari"
    return None


def validate(in_path: Path, out_path: Path, stats_path: Path) -> dict:
    """Run validation pass; write outputs; return stats dict."""
    rows: list[dict] = []
    with in_path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                rows.append(json.loads(line))
            except json.JSONDecodeError as e:
                print(
                    f"WARN: skipping unparseable line: {e}", file=sys.stderr
                )

    stats = {
        "total_input": len(rows),
        "passed": 0,
        "rejected": {
            "missing_field": 0,
            "score_out_of_range": 0,
            "confidence_drift": 0,
            "rationale_too_long": 0,
            "rationale_too_short": 0,
            "no_devanagari": 0,
        },
        "pass_rate": 0.0,
    }

    passed_rows: list[dict] = []
    for row in rows:
        reason = validate_row(row)
        if reason is None:
            passed_rows.append(row)
            stats["passed"] += 1
        else:
            stats["rejected"][reason] += 1

    stats["pass_rate"] = (
        stats["passed"] / stats["total_input"] if stats["total_input"] else 0.0
    )

    # Sort by example_id for deterministic output (idempotency).
    passed_rows.sort(key=lambda r: r.get("example_id", ""))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as f:
        for row in passed_rows:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    stats_path.parent.mkdir(parents=True, exist_ok=True)
    with stats_path.open("w", encoding="utf-8") as f:
        json.dump(stats, f, ensure_ascii=False, indent=2)

    return stats


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument(
        "--in",
        dest="in_path",
        required=True,
        help="Input JSONL (raw teacher-expansions)",
    )
    parser.add_argument(
        "--out",
        dest="out_path",
        required=True,
        help="Output validated JSONL (rejected rows dropped)",
    )
    parser.add_argument(
        "--stats",
        dest="stats_path",
        required=True,
        help="Output stats JSON (rejection counts per category + pass_rate)",
    )
    args = parser.parse_args()

    in_path = Path(args.in_path)
    if not in_path.exists():
        print(f"ERROR: {in_path} does not exist.", file=sys.stderr)
        return 1
    out_path = Path(args.out_path)
    stats_path = Path(args.stats_path)

    stats = validate(in_path, out_path, stats_path)

    print(
        f"Validated {stats['total_input']:,} rows → {stats['passed']:,} passed "
        f"({stats['pass_rate']:.1%})"
    )
    print(f"  Output JSONL:  {out_path}")
    print(f"  Stats JSON:    {stats_path}")
    print("\nRejection breakdown:")
    for category, count in stats["rejected"].items():
        if count > 0:
            pct = count / stats["total_input"] * 100
            print(f"  {category:25s} {count:5d}  ({pct:.2f}%)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
