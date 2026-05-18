"""Extract builder W/D/J review results from reviewed compact CSV → JSON.

Reads a Numbers-exported review CSV with these columns filled:
  - outcome:          accept | correct | reject
  - reason_code:      (on reject)  wrong-score | duplicate
  - correct_score:    (on correct) 0 | 1 | 2 | 3
  - correct_rationale:(on correct) one short clinical sentence

Outputs a single combined JSON consumable by
`tools/build_training_dataset.py --review-file`:

    {
      "rejected":    ["expand-...", "expand-...", ...],
      "corrections": {"expand-...": {"score": 2, "rationale": "..."}, ...},
      "summary":     {"n_reviewed": int, "n_accept": int,
                       "n_correct": int, "n_reject": int,
                       "reason_codes": {code: int}}
    }

Cross-references with --held-out (optional). Overlap rows are not in training
(already excluded via --exclude-held-out) but ARE in eval — flagged for either
re-author or accept-as-noise.

Validates correction rows hard: outcome=correct REQUIRES correct_score in
{0,1,2,3} AND non-empty correct_rationale. Validation failures abort with
example_id list so you can fix and re-export.

Usage:

    python tools/extract_wdj_rejections.py \\
        --in data/working/builder-spotcheck-compact.csv \\
        --held-out data/working/held-out-224.jsonl \\
        --out data/working/builder-wdj-review.json
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter
from pathlib import Path


VALID_SCORES = {"0", "1", "2", "3"}
VALID_OUTCOMES = {"accept", "correct", "reject"}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument(
        "--in",
        dest="in_path",
        required=True,
        help="Numbers-exported review CSV (outcome + reason_code + "
        "correct_score + correct_rationale columns filled)",
    )
    parser.add_argument(
        "--held-out",
        default=None,
        help="Optional held-out JSONL for overlap cross-reference",
    )
    parser.add_argument(
        "--out",
        required=True,
        help="Output review-results JSON (combined rejected + corrections)",
    )
    args = parser.parse_args()

    in_path = Path(args.in_path)
    out_path = Path(args.out)
    if not in_path.exists():
        print(f"ERROR: {in_path} does not exist", file=sys.stderr)
        return 1

    rejected: list[str] = []
    corrections: dict[str, dict] = {}
    reason_counts: Counter = Counter()
    accept_count = 0
    blank_count = 0
    sentinel_count = 0
    bad_outcome_rows: list[tuple[str, str]] = []
    bad_correction_rows: list[tuple[str, str]] = []

    with in_path.open("r", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            example_id = row.get("example_id", "").strip()
            outcome = row.get("outcome", "").strip().lower()
            reason = row.get("reason_code", "").strip().lower()
            correct_score = row.get("correct_score", "").strip()
            correct_rationale = row.get("correct_rationale", "").strip()

            if example_id.startswith("SENTINEL"):
                sentinel_count += 1
                continue

            if not outcome:
                blank_count += 1
                continue

            if outcome not in VALID_OUTCOMES:
                bad_outcome_rows.append((example_id, outcome))
                continue

            if outcome == "accept":
                accept_count += 1
            elif outcome == "reject":
                rejected.append(example_id)
                reason_counts[reason or "(unspecified)"] += 1
            elif outcome == "correct":
                # Validate both fields are filled correctly
                if correct_score not in VALID_SCORES:
                    bad_correction_rows.append(
                        (example_id, f"correct_score={correct_score!r} not in 0-3")
                    )
                    continue
                if not correct_rationale:
                    bad_correction_rows.append(
                        (example_id, "correct_rationale is blank")
                    )
                    continue
                corrections[example_id] = {
                    "score": int(correct_score),
                    "rationale": correct_rationale,
                }

    # Hard-stop on validation failures so the rebuild doesn't silently drift
    if bad_outcome_rows or bad_correction_rows:
        print("ERROR: validation failures in review CSV:\n", file=sys.stderr)
        for eid, msg in bad_outcome_rows:
            print(
                f"  {eid}: outcome={msg!r} (must be accept/correct/reject)",
                file=sys.stderr,
            )
        for eid, msg in bad_correction_rows:
            print(f"  {eid}: {msg}", file=sys.stderr)
        print(
            f"\nFix these rows in Numbers, re-export, re-run.", file=sys.stderr
        )
        return 1

    overlap_with_heldout: set[str] = set()
    if args.held_out:
        held_path = Path(args.held_out)
        if not held_path.exists():
            print(f"ERROR: held-out {held_path} does not exist", file=sys.stderr)
            return 1
        held_ids: set[str] = set()
        with held_path.open("r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line:
                    held_ids.add(json.loads(line)["example_id"])
        overlap_with_heldout = (
            set(rejected) | set(corrections.keys())
        ) & held_ids

    n_reviewed = accept_count + len(rejected) + len(corrections)
    summary = {
        "n_reviewed": n_reviewed,
        "n_accept": accept_count,
        "n_correct": len(corrections),
        "n_reject": len(rejected),
        "n_blank": blank_count,
        "n_sentinels_skipped": sentinel_count,
        "reason_codes": dict(reason_counts),
        "overlap_with_heldout": sorted(overlap_with_heldout),
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as f:
        json.dump(
            {
                "rejected": rejected,
                "corrections": corrections,
                "summary": summary,
            },
            f,
            indent=2,
            ensure_ascii=False,
        )

    print(
        f"Read {in_path.name}: {sentinel_count} sentinels skipped, "
        f"{n_reviewed} reviewed, {blank_count} blank"
    )
    print(f"  Accepted:  {accept_count}")
    print(
        f"  Corrected: {len(corrections)} "
        f"({100 * len(corrections) / max(1, n_reviewed):.1f}%)"
    )
    print(
        f"  Rejected:  {len(rejected)} "
        f"({100 * len(rejected) / max(1, n_reviewed):.1f}%)"
    )
    if reason_counts:
        print("  Reject reason codes:")
        for code, n in sorted(reason_counts.items(), key=lambda x: -x[1]):
            print(f"    {code:25s} {n:3d}")
    if args.held_out:
        if overlap_with_heldout:
            print(
                f"\n  WARN: {len(overlap_with_heldout)} review-affected "
                f"example_ids overlap held-out. Those rows are NOT in "
                f"training (already excluded via --exclude-held-out) but "
                f"ARE in eval. Consider re-authoring or accepting "
                f"known-noise eval rows:"
            )
            for eid in sorted(overlap_with_heldout):
                print(f"    {eid}")
        else:
            print("\n  OK: zero overlap with held-out (no eval cleanup needed)")

    print(f"\nWrote combined review results → {out_path}")
    print("\nNext: rebuild training dataset (applies corrections + drops rejects):")
    print("  python3 tools/build_training_dataset.py \\")
    print("    --expansions data/working/teacher-expansions-validated.jsonl \\")
    print("    --seeds      data/working/seeds-2026-05-13.csv \\")
    print("    --out        data/working/training-dataset.jsonl \\")
    print(f"    --review-file {out_path} \\")
    print("    --exclude-held-out data/working/held-out-224.jsonl")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
