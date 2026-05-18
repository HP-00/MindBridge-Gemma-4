"""CLI wrapper around mmr_seed_selection.duplicate_audit().

Reads a seeds CSV (21-col schema), filters to rows with non-empty
`patient_utterance_hindi`, embeds them via the cached
sentence-transformers/paraphrase-multilingual-mpnet-base-v2 model, and
flags any pair with cosine similarity >= threshold.

Why filter empty Hindi: the 25 Item-9 hard-case extras appended in
ship with empty Hindi cells pending Friday SuperWhisper input
(see tools/prepopulate_item9_extras.py). They are excluded from the
duplicate pool until dad fills them in.

Usage:
    python tools/run_duplicate_audit.py \\
        --seeds data/working/seeds-2026-05-13.csv \\
        --out   data/working/duplicate-audit-2026-05-14.csv \\
        [--threshold 0.80]
"""

import argparse
import csv
import sys
from pathlib import Path

_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

from mmr_seed_selection import duplicate_audit  # noqa: E402


OUTPUT_COLUMNS = [
    "idx_i",
    "idx_j",
    "similarity",
    "example_id_i",
    "example_id_j",
    "persona_i",
    "persona_j",
    "scale_i",
    "scale_j",
    "item_i",
    "item_j",
    "likert_i",
    "likert_j",
    "text_i",
    "text_j",
]


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--seeds", required=True, help="Path to seeds CSV")
    parser.add_argument("--out", required=True, help="Path to output pairs CSV")
    parser.add_argument(
        "--threshold",
        type=float,
        default=0.80,
        help="Cosine similarity threshold (default 0.80)",
    )
    args = parser.parse_args()

    seeds_path = Path(args.seeds)
    out_path = Path(args.out)
    if not seeds_path.exists():
        raise SystemExit(f"ERROR: {seeds_path} does not exist.")

    rows = []
    with seeds_path.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            if row.get("patient_utterance_hindi", "").strip():
                rows.append(row)
    print(f"Loaded {len(rows)} rows with non-empty Hindi from {seeds_path}")

    if len(rows) < 2:
        raise SystemExit("ERROR: <2 non-empty Hindi rows — nothing to audit.")

    texts = [row["patient_utterance_hindi"] for row in rows]
    pairs = duplicate_audit(texts, threshold=args.threshold)
    print(
        f"Found {len(pairs)} pairs with cosine similarity >= {args.threshold:.2f}"
    )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=OUTPUT_COLUMNS)
        writer.writeheader()
        for i, j, sim in sorted(pairs, key=lambda p: -p[2]):
            r_i, r_j = rows[i], rows[j]
            writer.writerow(
                {
                    "idx_i": i,
                    "idx_j": j,
                    "similarity": f"{sim:.4f}",
                    "example_id_i": r_i.get("example_id", ""),
                    "example_id_j": r_j.get("example_id", ""),
                    "persona_i": r_i.get("persona_id", ""),
                    "persona_j": r_j.get("persona_id", ""),
                    "scale_i": r_i.get("scale", ""),
                    "scale_j": r_j.get("scale", ""),
                    "item_i": r_i.get("item_num", ""),
                    "item_j": r_j.get("item_num", ""),
                    "likert_i": r_i.get("target_score", ""),
                    "likert_j": r_j.get("target_score", ""),
                    "text_i": r_i["patient_utterance_hindi"],
                    "text_j": r_j["patient_utterance_hindi"],
                }
            )

    print(f"Wrote {len(pairs)} pairs to {out_path}")
    if len(pairs) > 5:
        print(
            f"WARNING: {len(pairs)} pairs flagged (>5) — escalate to Friday re-author pass"
        )
    elif len(pairs) == 0:
        print("Clean: no near-duplicates above threshold.")


if __name__ == "__main__":
    main()
