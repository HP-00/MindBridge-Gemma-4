"""Build a compact review CSV from phase-d-review-200.csv.

Projects the wide context columns into a single combined identifier so the
review fits on one screen with minimal horizontal scrolling. Output columns:

  example_id, cell, likert, question, response_en,
  score_conf, rationale, outcome, reason_code,
  correct_score, correct_rationale

The source Hindi (`patient_utterance_hindi`) is dropped — builder review is
English-gloss-only. Dad's parallel U/C pass on a 30-row sample covered
Hindi authenticity; builder pass focuses on clinical W (wrong-score).

Three-way outcome:
  - accept   → use the teacher row as-is
  - correct  → override target_score + target_rationale_english with the
               builder's correction (both correct_score and correct_rationale
               MUST be filled — original rationale would no longer match)
  - reject   → drop entirely from training (optional reason_code:
               wrong-score / duplicate)

Output is consumable by tools/extract_wdj_rejections.py.

Skips sentinel rows (the dad CSV's pop-up sentinels). Builder review uses
direct typing — Numbers autofill kicks in after the first 'accept'/'reject'/
'correct' so the third state is just one extra tab.

Usage:

    python tools/build_compact_review_csv.py \\
        --in data/working/phase-d-review-200.csv \\
        --out data/working/builder-spotcheck-compact.csv
"""

from __future__ import annotations

import argparse
import csv
import sys
from pathlib import Path


LIKERT_LABELS = {
    0: "L0 — Not at all (0-1 days)",
    1: "L1 — Several days (2-6 days)",
    2: "L2 — More than half (7-11 days)",
    3: "L3 — Nearly every day (12-14 days)",
}

SCALE_LABELS = {"phq9": "PHQ-9", "gad7": "GAD-7"}

OUTPUT_COLUMNS = [
    "example_id",
    "cell",
    "likert",
    "question",
    "response_en",
    "score_conf",
    "rationale",
    "outcome",
    "reason_code",
    "correct_score",
    "correct_rationale",
]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument(
        "--in",
        dest="in_path",
        required=True,
        help="Source Phase D review CSV (output of export_phase_d_numbers.py)",
    )
    parser.add_argument(
        "--out",
        required=True,
        help="Output compact review CSV",
    )
    args = parser.parse_args()

    in_path = Path(args.in_path)
    out_path = Path(args.out)
    if not in_path.exists():
        print(f"ERROR: {in_path} does not exist", file=sys.stderr)
        return 1

    rows_in: list[dict] = []
    with in_path.open("r", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row.get("example_id", "").startswith("SENTINEL"):
                continue
            rows_in.append(row)

    rows_out: list[dict] = []
    for r in rows_in:
        scale = SCALE_LABELS.get(r.get("scale", ""), r.get("scale", ""))
        item_num = r.get("item_num", "")
        persona = r.get("persona_id", "")
        try:
            score_int = int(r.get("target_score", 0))
        except (TypeError, ValueError):
            score_int = -1
        likert_label = LIKERT_LABELS.get(
            score_int, f"L? (score={r.get('target_score', '')})"
        )
        score_conf = (
            f"{r.get('target_score', '?')} "
            f"(conf {r.get('target_confidence', '?')})"
        )
        rows_out.append(
            {
                "example_id": r.get("example_id", ""),
                "cell": f"{scale} #{item_num} · {persona}",
                "likert": likert_label,
                "question": r.get("item_text_english", ""),
                "response_en": r.get("patient_utterance_english_gloss", ""),
                "score_conf": score_conf,
                "rationale": r.get("target_rationale_english", ""),
                "outcome": "",
                "reason_code": "",
                "correct_score": "",
                "correct_rationale": "",
            }
        )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(
            f, fieldnames=OUTPUT_COLUMNS, quoting=csv.QUOTE_ALL
        )
        writer.writeheader()
        for row in rows_out:
            writer.writerow(row)

    print(f"Wrote {len(rows_out)} rows → {out_path}")
    print()
    print("Workflow — three-way outcome:")
    print(f"  1. open -a Numbers {out_path}")
    print("  2. For each row, type into `outcome`:")
    print("       accept   → use row as-is (most rows)")
    print("       correct  → score is wrong; type correction in next two cols:")
    print("                    correct_score      = 0 / 1 / 2 / 3")
    print("                    correct_rationale  = one short clinical sentence")
    print("       reject   → drop entirely; optional reason_code:")
    print("                    wrong-score  (uncorrectable)")
    print("                    duplicate    (near-identical row in same cell)")
    print(f"  3. File → Export To → CSV → UTF-8 → save back to {out_path.name}")
    print()
    print("Then run:")
    print("  python3 tools/extract_wdj_rejections.py \\")
    print(f"    --in {out_path} \\")
    print("    --held-out data/working/held-out-224.jsonl \\")
    print("    --out data/working/builder-wdj-review.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
