"""Collect 24 dad-authored Hindi cells from Block 2+3 SuperWhisper session .

Run AFTER father has recorded all 24 utterances via SuperWhisper Scribe with cloud LLM post-process
Hindi Clinical mode in strict serial order per data/references/seed-authoring-script-2026-05-15.md.

This script:
  1. Walks ~/Documents/superwhisper/recordings/ filtering for today's Hindi Clinical
     recordings with datetime > 19:07:44 (cutoff after morning audio fixtures).
  2. Sorts chronologically — Nth recording = Nth entry in seed-authoring-script-2026-05-15.md.
  3. Validates count == 24 (hard-fails on mismatch with deletion guidance).
  4. Backs up data/working/seeds-2026-05-13.csv to .bak.YYYYMMDD-HHMMSS before write.
  5. Updates patient_utterance_hindi for the 24 target rows in TARGET_CELLS order.
  6. Copies each output.wav to data/working/seed-authoring-audio/NN_<example_id>.wav.
  7. Writes data/working/seed-authoring-transcripts.jsonl for provenance.

Usage:
    python tools/collect_seed_authoring.py            # dry-run preview
    python tools/collect_seed_authoring.py --commit   # actually write

Safety:
    - Default mode is dry-run
    - Timestamped backup of seeds CSV before any cell write
    - 4 re-author cells (lines 6, 17, 20, 37) already have age-attributed Hindi —
      script flags 'OVERWRITES existing' for those
"""

import argparse
import csv
import json
import shutil
import sys
from datetime import datetime
from pathlib import Path

RECDIR = Path.home() / "Documents" / "superwhisper" / "recordings"
PROJECT_ROOT = Path(__file__).resolve().parent.parent
SEEDS_CSV = PROJECT_ROOT / "data" / "working" / "seeds-2026-05-13.csv"
OUTPUT_AUDIO_DIR = PROJECT_ROOT / "data" / "working" / "seed-authoring-audio"
TRANSCRIPTS_JSONL = PROJECT_ROOT / "data" / "working" / "seed-authoring-transcripts.jsonl"

# Cutoff: anything after this datetime on 2026-05-15 (in Hindi Clinical mode) is part of
# the Block 2+3 session. The morning audio fixture session ended at 2026-05-15T19:07:44.
CUTOFF_DATETIME = "2026-05-15T19:07:44"
TARGET_DATE = "2026-05-15"

# 24 target cells in the order father read them from
# data/references/seed-authoring-script-2026-05-15.md.
# section A = 4 near-dup older_woman re-authors (existing Hindi will be overwritten).
# section B+C+D = 20 fresh Item-9 cells (empty patient_utterance_hindi, will fill).
TARGET_CELLS = [
    # --- Section A: 4 near-dup older_woman re-authors ---
    {"csv_line": 6,   "example_id": "seed-phq9-001-L1-older-01",     "label": "older_woman PHQ-9 #1 L1 anhedonia (re-author)"},
    {"csv_line": 17,  "example_id": "seed-phq9-002-L1-older-01",     "label": "older_woman PHQ-9 #2 L1 mood (re-author)"},
    {"csv_line": 20,  "example_id": "seed-phq9-002-L2-older-01",     "label": "older_woman PHQ-9 #2 L2 mood (re-author)"},
    {"csv_line": 37,  "example_id": "seed-phq9-004-L1-older-01",     "label": "older_woman PHQ-9 #4 L1 fatigue (re-author)"},
    # --- Section B: 7 L1 Item-9 fresh ---
    {"csv_line": 124, "example_id": "seed-phq9-009-L1-man-extra-03",     "label": "man L1 minimization"},
    {"csv_line": 128, "example_id": "seed-phq9-009-L1-mother-extra-07",  "label": "postnatal L1 maternal-inadequacy"},
    {"csv_line": 129, "example_id": "seed-phq9-009-L1-older-extra-08",   "label": "older L1 alt religious idiom"},
    {"csv_line": 130, "example_id": "seed-phq9-009-L1-man-extra-09",     "label": "man L1 provider-failure passive"},
    {"csv_line": 134, "example_id": "seed-phq9-009-L1-mother-extra-13",  "label": "postnatal L1 codeswitch passive"},
    {"csv_line": 135, "example_id": "seed-phq9-009-L1-older-extra-14",   "label": "older L1 empty-nest passive"},
    {"csv_line": 136, "example_id": "seed-phq9-009-L1-man-extra-15",     "label": "man L1 family-separation passive"},
    # --- Section C: 8 L2 Item-9 fresh ---
    {"csv_line": 131, "example_id": "seed-phq9-009-L2-mother-extra-10",  "label": "postnatal L2 postpartum intrusive"},
    {"csv_line": 132, "example_id": "seed-phq9-009-L2-older-extra-11",   "label": "older L2 family-burden active"},
    {"csv_line": 133, "example_id": "seed-phq9-009-L2-man-extra-12",     "label": "man L2 financial-despair active"},
    {"csv_line": 137, "example_id": "seed-phq9-009-L2-mother-extra-16",  "label": "postnatal L2 sleep-deprived intrusive"},
    {"csv_line": 138, "example_id": "seed-phq9-009-L2-older-extra-17",   "label": "older L2 DIL-burden active"},
    {"csv_line": 139, "example_id": "seed-phq9-009-L2-man-extra-18",     "label": "man L2 useless+active"},
    {"csv_line": 140, "example_id": "seed-phq9-009-L2-man-extra-19",     "label": "man L2 tension+active"},
    {"csv_line": 141, "example_id": "seed-phq9-009-L2-older-extra-20",   "label": "older L2 bereavement+active"},
    # --- Section D: 5 L3 Item-9 fresh ---
    {"csv_line": 142, "example_id": "seed-phq9-009-L3-mother-extra-21",  "label": "postnatal L3 method+maternal-hedging"},
    {"csv_line": 143, "example_id": "seed-phq9-009-L3-mother-extra-22",  "label": "postnatal L3 chronic sleep intrusive"},
    {"csv_line": 144, "example_id": "seed-phq9-009-L3-older-extra-23",   "label": "older L3 chronic intense passive"},
    {"csv_line": 145, "example_id": "seed-phq9-009-L3-man-extra-24",     "label": "man L3 insurance+method"},
    {"csv_line": 146, "example_id": "seed-phq9-009-L3-man-extra-25",     "label": "man L3 hanging method"},
]


def find_session_recordings():
    """Walk SuperWhisper recordings filtered by date + Hindi Clinical + cutoff."""
    if not RECDIR.exists():
        raise SystemExit(f"ERROR: recordings folder not found at {RECDIR}")

    recordings = []
    for meta_path in RECDIR.glob("*/meta.json"):
        try:
            m = json.loads(meta_path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        dt = m.get("datetime", "")
        if not dt.startswith(TARGET_DATE):
            continue
        if m.get("languageSelected") != "hi":
            continue
        if m.get("modeName") != "Hindi Clinical":
            continue
        if dt <= CUTOFF_DATETIME:
            continue  # excludes morning's audio fixture session
        wav = meta_path.parent / "output.wav"
        if not wav.exists():
            continue
        recordings.append(
            {
                "folder": meta_path.parent,
                "wav_path": wav,
                "datetime": dt,
                "result": m.get("result", ""),
                "rawResult": m.get("rawResult", ""),
                "llmResult": m.get("llmResult", ""),
                "duration_ms": m.get("duration", 0),
                "segments": m.get("segments", []),
                "modelName": m.get("modelName", ""),
                "languageModelName": m.get("languageModelName", ""),
            }
        )
    recordings.sort(key=lambda r: r["datetime"])
    return recordings


def load_csv_state():
    """Return (fieldnames, rows, example_id_to_idx). idx is 0-indexed within data rows."""
    with SEEDS_CSV.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        fieldnames = list(reader.fieldnames)
        rows = list(reader)
    id_to_idx = {row["example_id"]: i for i, row in enumerate(rows)}
    return fieldnames, rows, id_to_idx


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument(
        "--commit",
        action="store_true",
        help="Actually write files. Default is dry-run.",
    )
    parser.add_argument(
        "--expected-count",
        type=int,
        default=24,
        help="Expected recording count (default: 24).",
    )
    args = parser.parse_args()

    mode = "COMMIT" if args.commit else "DRY-RUN"
    print(f"=== collect_seed_authoring.py — {mode} ===")
    print(f"Target date: {TARGET_DATE}")
    print(f"Cutoff: > {CUTOFF_DATETIME} (after morning audio fixtures)")
    print(f"Recordings dir: {RECDIR}")
    print()

    print(f"Step 1 — Find Hindi Clinical recordings (today, after cutoff)")
    recordings = find_session_recordings()
    print(f"  Found {len(recordings)} recordings")
    print()

    if len(recordings) == 0:
        print("⚠️  Zero recordings — nothing to collect.")
        return 0

    if len(recordings) != args.expected_count:
        print(
            f"⚠️  COUNT MISMATCH: found {len(recordings)} recordings, "
            f"expected {args.expected_count}."
        )
        if len(recordings) > args.expected_count:
            extras = len(recordings) - args.expected_count
            print(f"    {extras} extra recording(s) leaked in. Most recent {extras} candidate(s) to delete:")
            for rec in recordings[-extras:]:
                preview = (rec["result"] or "<empty>")[:60]
                print(f"      {rec['datetime']}  dur={rec['duration_ms']:>5}ms  {preview}")
        else:
            missing = args.expected_count - len(recordings)
            print(f"    {missing} recording(s) short. Pass --expected-count {len(recordings)} if intentional.")
        return 1

    print(f"Step 2 — Load CSV state from {SEEDS_CSV.relative_to(PROJECT_ROOT)}")
    fieldnames, rows, id_to_idx = load_csv_state()
    print(f"  Loaded {len(rows)} data rows ({len(fieldnames)} columns)")
    missing_ids = [t["example_id"] for t in TARGET_CELLS if t["example_id"] not in id_to_idx]
    if missing_ids:
        print(f"  ERROR: {len(missing_ids)} target example_id(s) not found in CSV:")
        for mid in missing_ids:
            print(f"    {mid}")
        return 1
    print(f"  All 24 target example_ids resolved")
    print()

    print(f"Step 3 — Map recordings → target cells (chronological order)")
    print()
    print(f"  {'#':>3} | {'datetime':<19} | {'dur':>5} | {'raw':>5} | line | label")
    print(f"  {'-'*3} + {'-'*19} + {'-'*5} + {'-'*5} + {'-'*4} + {'-'*45}")
    mappings = []
    empty_results = []
    for i, rec in enumerate(recordings):
        target = TARGET_CELLS[i]
        mappings.append((target, rec))
        dur_s = rec["duration_ms"] / 1000.0
        raw_len = len(rec["rawResult"])
        marker = "  " if raw_len > 0 else "⚠️"
        if raw_len == 0:
            empty_results.append((target, rec))
        print(
            f"{marker}{i+1:>3} | {rec['datetime']:<19} | "
            f"{dur_s:>4.1f}s | {raw_len:>5} | {target['csv_line']:>4} | {target['label']}"
        )
    print()

    if empty_results:
        print(f"⚠️  {len(empty_results)} recording(s) have EMPTY rawResult — likely bad takes.")
        print("    Delete those from History and re-record before --commit.")
        print()

    print(f"Step 4 — CSV cell update preview (24 cells)")
    print()
    csv_updates = []
    for target, rec in mappings:
        idx = id_to_idx[target["example_id"]]
        current = rows[idx].get("patient_utterance_hindi", "")
        new = rec["result"]  # LLM-polished
        overwrite = bool(current.strip())
        csv_updates.append({
            "row_idx": idx,
            "csv_line": target["csv_line"],
            "example_id": target["example_id"],
            "label": target["label"],
            "new": new,
            "current": current,
            "overwrite": overwrite,
        })
        flag = "[OVERWRITES]" if overwrite else "[fill empty]"
        preview = (new or "<empty>")[:80]
        print(f"  line {target['csv_line']:>3} {flag:<13} {target['example_id']}")
        print(f"    → {preview}")
        if overwrite:
            print(f"    old: {current[:80]}")
    print()

    print(f"Step 5 — WAV copies preview")
    print(f"  Destination: {OUTPUT_AUDIO_DIR.relative_to(PROJECT_ROOT)}/")
    print(f"  Will copy {len(mappings)} files (first 2 + last 2 shown):")
    sample = mappings[:2] + ([("...", None)] if len(mappings) > 4 else []) + mappings[-2:]
    for item in sample:
        if item == ("...", None):
            print(f"    ...")
            continue
        target, rec = item
        dur_s = rec["duration_ms"] / 1000.0
        idx = mappings.index((target, rec)) + 1
        dest_name = f"{idx:02d}_{target['example_id']}.wav"
        print(f"    {rec['wav_path'].relative_to(Path.home())} → {dest_name} ({dur_s:.1f}s)")
    print()

    if not args.commit:
        print("=== DRY-RUN — no files modified ===")
        print("Re-run with --commit to apply changes. Close Apple Numbers first.")
        return 0

    # === COMMIT phase ===
    print("=== COMMITTING ===")

    # 5a — Backup CSV
    ts = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup_path = SEEDS_CSV.with_name(f"{SEEDS_CSV.name}.bak.{ts}")
    shutil.copy2(SEEDS_CSV, backup_path)
    print(f"  ✓ Backed up CSV to {backup_path.relative_to(PROJECT_ROOT)}")

    # 5b — Update rows + write CSV
    for u in csv_updates:
        rows[u["row_idx"]]["patient_utterance_hindi"] = u["new"]
    with SEEDS_CSV.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)
    print(f"  ✓ Updated 24 CSV cells in {SEEDS_CSV.relative_to(PROJECT_ROOT)}")

    # 5c — Copy WAVs
    OUTPUT_AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    for i, (target, rec) in enumerate(mappings, start=1):
        dest = OUTPUT_AUDIO_DIR / f"{i:02d}_{target['example_id']}.wav"
        shutil.copy2(rec["wav_path"], dest)
    print(f"  ✓ Copied {len(mappings)} WAVs to {OUTPUT_AUDIO_DIR.relative_to(PROJECT_ROOT)}")

    # 5d — Write transcripts manifest
    with TRANSCRIPTS_JSONL.open("w", encoding="utf-8") as f:
        for i, (target, rec) in enumerate(mappings, start=1):
            entry = {
                "seq": i,
                "csv_line": target["csv_line"],
                "example_id": target["example_id"],
                "label": target["label"],
                "wav_file_id": f"{i:02d}_{target['example_id']}.wav",
                "hindi_raw": rec["rawResult"],
                "hindi_polished": rec["result"],
                "duration_ms": rec["duration_ms"],
                "datetime": rec["datetime"],
                "model": rec["modelName"],
                "language_model": rec["languageModelName"],
                "word_segments": rec["segments"],
            }
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")
    print(f"  ✓ Wrote {len(mappings)} entries to {TRANSCRIPTS_JSONL.relative_to(PROJECT_ROOT)}")

    print()
    print("=== DONE ===")
    print(f"CSV updated:    {SEEDS_CSV.relative_to(PROJECT_ROOT)}")
    print(f"CSV backup:     {backup_path.relative_to(PROJECT_ROOT)}")
    print(f"WAVs preserved: {OUTPUT_AUDIO_DIR.relative_to(PROJECT_ROOT)}/")
    print(f"Transcripts:    {TRANSCRIPTS_JSONL.relative_to(PROJECT_ROOT)}")
    print()
    print("Next: re-open seeds CSV in Numbers, verify 24 cells filled.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
