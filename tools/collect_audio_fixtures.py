"""Collect today's Hindi audio fixtures from SuperWhisper recordings + fill audio-reuse CSV cells.

Run AFTER Block 1 finishes — dad has recorded all 30 audio fixtures in strict script order
into SuperWhisper Scribe with cloud LLM post-process Hindi Clinical mode. Each utterance produces a folder
under ~/Documents/superwhisper/recordings/<unix_timestamp>/ containing output.wav
(16 kHz mono Int16, matches OIWER spec exactly) + meta.json (rawResult + result +
word-level segments).

This script:
  1. Parses data/references/audio-fixture-script.md to get the 30 canonical filenames in order.
  2. Parses seeds-2026-05-13.csv notes column for audio_reuse=audio_fixture_NN annotations
     to derive the {fixture_num: csv_row} mapping authoritatively (no hardcoded mapping).
  3. Walks ~/Documents/superwhisper/recordings/ filtering by datetime startswith <date> +
     languageSelected==hi + modeName==Hindi Clinical.
  4. Sorts chronologically — Nth recording = Nth script utterance (relies on strict serial
     order during recording: no skipping, bad takes deleted from History immediately).
  5. Validates count == 30 (or accepts partial via --expected-count).
  6. Copies each output.wav → data/working/audio-fixtures-raw/<canonical_filename>.wav.
  7. For fixtures #21-25: writes the LLM-polished Hindi (result) into the corresponding
     CSV patient_utterance_hindi cell, with a timestamped backup of the CSV first.
  8. Builds data/working/audio-fixtures-transcripts.jsonl manifest with expected vs actual
     Hindi, word-level timestamps, and durations.

Usage:
    # Default — dry-run, prints plan, no writes
    python tools/collect_audio_fixtures.py

    # Actually copy + update CSV + write transcripts manifest
    python tools/collect_audio_fixtures.py --commit

    # Override date (default is today)
    python tools/collect_audio_fixtures.py --date 2026-05-15

    # Accept partial session (e.g., dad did 27 not 30)
    python tools/collect_audio_fixtures.py --expected-count 27

Safety:
    - CSV updates make a timestamped backup: seeds-2026-05-13.csv.bak.<YYYYMMDD-HHMMSS>
    - Default mode is dry-run; user must pass --commit to write
    - Close Apple Numbers before --commit to avoid file-state collisions
"""

import argparse
import csv
import json
import re
import shutil
import sys
from datetime import datetime
from pathlib import Path

RECDIR = Path.home() / "Documents" / "superwhisper" / "recordings"
PROJECT_ROOT = Path(__file__).resolve().parent.parent
SCRIPT_MD = PROJECT_ROOT / "data" / "references" / "audio-fixture-script.md"
SEEDS_CSV = PROJECT_ROOT / "data" / "working" / "seeds-2026-05-13.csv"
OUTPUT_DIR = PROJECT_ROOT / "data" / "working" / "audio-fixtures-raw"
TRANSCRIPTS_JSONL = PROJECT_ROOT / "data" / "working" / "audio-fixtures-transcripts.jsonl"


def parse_script_md():
    """Return ordered list of fixtures from audio-fixture-script.md.

    Each entry: {num, filename, section, expected_hindi}. Section is A/B/C/D.
    """
    content = SCRIPT_MD.read_text(encoding="utf-8")

    section_pattern = re.compile(r"^##\s+Section\s+([A-D])", re.MULTILINE)
    section_marks = [(m.start(), m.group(1)) for m in section_pattern.finditer(content)]

    def section_at(pos):
        sec = "?"
        for start, name in section_marks:
            if pos >= start:
                sec = name
            else:
                break
        return sec

    # Fixture entries: `1. **`hindi_fixture_..._.wav`** (...)\n   > "Hindi text"`
    fixture_pattern = re.compile(
        r"^\s*(\d+)\.\s+\*\*`(hindi_fixture_[^`]+)`\*\*[^\n]*\n\s*>\s*[\"“]([^\"”]+)[\"”]",
        re.MULTILINE,
    )

    fixtures = []
    for m in fixture_pattern.finditer(content):
        num = int(m.group(1))
        canonical = m.group(2)
        hindi = m.group(3).strip()
        # Display filename adds NN_ prefix (zero-padded script position) so files
        # sort in script order in Finder. Canonical name preserved for downstream
        # references back to audio-fixture-script.md.
        display = f"{num:02d}_{canonical}"
        fixtures.append(
            {
                "num": num,
                "filename": display,
                "canonical_name": canonical,
                "section": section_at(m.start()),
                "expected_hindi": hindi,
            }
        )

    if len(fixtures) != 30:
        raise SystemExit(
            f"ERROR: expected 30 fixtures in {SCRIPT_MD.name}, "
            f"parsed {len(fixtures)}. Check markdown format."
        )
    for i, f in enumerate(fixtures, start=1):
        if f["num"] != i:
            raise SystemExit(
                f"ERROR: fixture numbering broken — entry {i} reports num={f['num']}"
            )
    return fixtures


def load_audio_reuse_map():
    """Parse CSV notes column for audio_reuse=audio_fixture_NN markers.

    Returns dict {fixture_num (int): {csv_row_idx (0-indexed in data rows),
    example_id, persona, csv_line (1-indexed including header)}}.
    """
    pat = re.compile(r"audio_reuse=audio_fixture_(\d+)")
    result = {}
    with SEEDS_CSV.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for idx, row in enumerate(reader):
            notes = row.get("notes", "")
            m = pat.search(notes)
            if not m:
                continue
            num = int(m.group(1))
            result[num] = {
                "csv_row_idx": idx,
                "csv_line": idx + 2,  # +1 for header, +1 for 1-indexing
                "example_id": row.get("example_id", ""),
                "persona": row.get("persona_id", ""),
                "current_hindi": row.get("patient_utterance_hindi", ""),
            }
    return result


def find_session_recordings(target_date):
    """Walk ~/Documents/superwhisper/recordings/ for Hindi Clinical recordings on target_date.

    Returns list sorted chronologically by datetime.
    """
    if not RECDIR.exists():
        raise SystemExit(f"ERROR: recordings folder not found at {RECDIR}")

    recordings = []
    for meta_path in RECDIR.glob("*/meta.json"):
        try:
            m = json.loads(meta_path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        if not m.get("datetime", "").startswith(target_date):
            continue
        if m.get("languageSelected") != "hi":
            continue
        if m.get("modeName") != "Hindi Clinical":
            continue
        wav = meta_path.parent / "output.wav"
        if not wav.exists():
            continue
        recordings.append(
            {
                "folder": meta_path.parent,
                "wav_path": wav,
                "datetime": m.get("datetime", ""),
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


def parse_filename_meta(filename):
    """Extract persona/scale/item/likert from hindi_fixture_<persona>_<scale>_<item>_<likert>_<seq>[_qualifier].wav."""
    base = filename.replace(".wav", "")
    parts = base.split("_")
    # Always starts with hindi_fixture_<persona>_<scale>_<item>_<likert>...
    # Persona may be 1 or 2 tokens (postnatal, older, man), so peel back to scale token (phq9/gad7)
    persona, scale, item, likert = "", "", "", ""
    try:
        scale_idx = next(i for i, p in enumerate(parts) if p in ("phq9", "gad7"))
        persona = "_".join(parts[2:scale_idx])
        scale = parts[scale_idx]
        item = parts[scale_idx + 1]
        likert = parts[scale_idx + 2]
    except (StopIteration, IndexError):
        pass
    return {"persona": persona, "scale": scale, "item": item, "likert": likert}


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument(
        "--commit",
        action="store_true",
        help="Actually write files. Default is dry-run.",
    )
    parser.add_argument(
        "--date",
        default=datetime.now().strftime("%Y-%m-%d"),
        help="Target session date YYYY-MM-DD (default: today).",
    )
    parser.add_argument(
        "--expected-count",
        type=int,
        default=30,
        help="Expected recording count (default: 30 = full script). "
        "Allow partials only if you know dad did fewer.",
    )
    args = parser.parse_args()

    mode = "COMMIT" if args.commit else "DRY-RUN"
    print(f"=== collect_audio_fixtures.py — {mode} ===")
    print(f"Target date: {args.date}")
    print(f"Recordings dir: {RECDIR}")
    print(f"Project root: {PROJECT_ROOT}")
    print()

    print("Step 1 — Parse audio-fixture-script.md")
    fixtures = parse_script_md()
    section_counts = {}
    for f in fixtures:
        section_counts[f["section"]] = section_counts.get(f["section"], 0) + 1
    print(f"  Parsed {len(fixtures)} fixtures: " + ", ".join(
        f"Section {s}={section_counts[s]}" for s in sorted(section_counts)
    ))
    print()

    print("Step 2 — Load audio_reuse mapping from CSV notes column")
    reuse_map = load_audio_reuse_map()
    print(f"  Found {len(reuse_map)} audio_reuse markers in CSV:")
    for num in sorted(reuse_map):
        info = reuse_map[num]
        status = "ALREADY FILLED" if info["current_hindi"] else "empty (will fill)"
        print(
            f"    audio_fixture_{num:02d} → CSV line {info['csv_line']:>3} "
            f"({info['example_id']}, {info['persona']}) [{status}]"
        )
    print()

    print(f"Step 3 — Find Hindi Clinical recordings dated {args.date}")
    recordings = find_session_recordings(args.date)
    print(f"  Found {len(recordings)} recordings")
    print()

    if len(recordings) == 0:
        print("⚠️  Zero recordings for target date — nothing to collect.")
        print("   Re-run this script after dad finishes Block 1.")
        print()
        print("=== EXIT (nothing to do) ===")
        return 0

    if len(recordings) != args.expected_count:
        print(
            f"⚠️  COUNT MISMATCH: found {len(recordings)} recordings, "
            f"expected {args.expected_count}."
        )
        if len(recordings) > args.expected_count:
            extras = len(recordings) - args.expected_count
            print(
                f"    {extras} extra recording(s) leaked in. Delete them from "
                f"SuperWhisper History → right-click → Delete → re-run."
            )
            print(f"    Most recent {extras} candidate(s) to delete:")
            for rec in recordings[-extras:]:
                preview = (rec["result"] or "<empty>")[:60]
                print(f"      {rec['datetime']}  dur={rec['duration_ms']:>5}ms  {preview}")
        else:
            missing = args.expected_count - len(recordings)
            print(f"    {missing} recording(s) short. If session was partial, "
                  f"re-run with --expected-count {len(recordings)}.")
        print()
        print("=== EXIT (count mismatch — resolve and re-run) ===")
        return 1

    print(f"Step 4 — Map recordings → fixtures (chronological order)")
    print()
    print(f"  {'#':>3} | {'datetime':<19} | {'dur':>6} | {'raw len':>7} | filename")
    print(f"  {'-'*3} + {'-'*19} + {'-'*6} + {'-'*7} + {'-'*40}")
    mappings = []
    empty_results = []
    for i, rec in enumerate(recordings):
        fixture = fixtures[i]
        mappings.append((fixture, rec))
        dur_s = rec["duration_ms"] / 1000.0
        raw_len = len(rec["rawResult"])
        marker = "  " if raw_len > 0 else "⚠️"
        if raw_len == 0:
            empty_results.append((fixture, rec))
        print(
            f"{marker}{fixture['num']:>3} | {rec['datetime']:<19} | "
            f"{dur_s:>4.1f}s | {raw_len:>7} | {fixture['filename']}"
        )
    print()

    if empty_results:
        print(f"⚠️  {len(empty_results)} recording(s) have EMPTY rawResult — likely bad takes.")
        print("    Consider deleting those from History and re-running before --commit.")
        print()

    print("Step 5 — CSV cell updates preview")
    csv_updates = []
    for fixture, rec in mappings:
        if fixture["num"] not in reuse_map:
            continue
        info = reuse_map[fixture["num"]]
        hindi_text = rec["result"]  # LLM-polished (matches what auto-pasted in Wed flow)
        csv_updates.append(
            {
                "fixture_num": fixture["num"],
                "csv_row_idx": info["csv_row_idx"],
                "csv_line": info["csv_line"],
                "example_id": info["example_id"],
                "hindi": hindi_text,
                "current_hindi": info["current_hindi"],
            }
        )
    print(f"  Will fill {len(csv_updates)} patient_utterance_hindi cells:")
    for u in csv_updates:
        preview = (u["hindi"] or "<empty>")[:70]
        existing = "" if not u["current_hindi"] else " (OVERWRITES existing)"
        print(f"    audio_fixture_{u['fixture_num']:02d} → line {u['csv_line']:>3} "
              f"({u['example_id']}){existing}")
        print(f"      → {preview}")
    print()

    print(f"Step 6 — WAV copies preview")
    print(f"  Destination: {OUTPUT_DIR.relative_to(PROJECT_ROOT)}/")
    print(f"  Will copy {len(mappings)} files (first 3 + last 3 shown):")
    sample = mappings[:3] + ([("...", None)] if len(mappings) > 6 else []) + mappings[-3:]
    for item in sample:
        if item == ("...", None):
            print(f"    ...")
            continue
        fixture, rec = item
        dur_s = rec["duration_ms"] / 1000.0
        print(f"    {rec['wav_path'].relative_to(Path.home())} → {fixture['filename']} ({dur_s:.1f}s)")
    print()

    print(f"Step 7 — Transcripts manifest preview")
    print(f"  Will write {len(mappings)} entries to "
          f"{TRANSCRIPTS_JSONL.relative_to(PROJECT_ROOT)}")
    print()

    if not args.commit:
        print("=== DRY-RUN — no files modified ===")
        print("Re-run with --commit to apply changes. Close Apple Numbers first.")
        return 0

    # === COMMIT phase ===
    print("=== COMMITTING ===")
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    # 7a — Copy WAVs
    for fixture, rec in mappings:
        dest = OUTPUT_DIR / fixture["filename"]
        shutil.copy2(rec["wav_path"], dest)
    print(f"  ✓ Copied {len(mappings)} WAVs to {OUTPUT_DIR.relative_to(PROJECT_ROOT)}")

    # 7b — Backup + update CSV
    if csv_updates:
        ts = datetime.now().strftime("%Y%m%d-%H%M%S")
        backup_path = SEEDS_CSV.with_name(f"{SEEDS_CSV.name}.bak.{ts}")
        shutil.copy2(SEEDS_CSV, backup_path)
        print(f"  ✓ Backed up CSV to {backup_path.relative_to(PROJECT_ROOT)}")

        with SEEDS_CSV.open("r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            fieldnames = list(reader.fieldnames)
            rows = list(reader)

        for u in csv_updates:
            rows[u["csv_row_idx"]]["patient_utterance_hindi"] = u["hindi"]

        with SEEDS_CSV.open("w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(rows)
        print(f"  ✓ Updated {len(csv_updates)} CSV cells in "
              f"{SEEDS_CSV.relative_to(PROJECT_ROOT)}")

    # 7c — Build transcripts.jsonl
    with TRANSCRIPTS_JSONL.open("w", encoding="utf-8") as f:
        for fixture, rec in mappings:
            meta = parse_filename_meta(fixture["canonical_name"])
            entry = {
                "fixture_num": fixture["num"],
                "file_id": fixture["filename"],
                "canonical_name": fixture["canonical_name"],
                "section": fixture["section"],
                "persona": meta["persona"],
                "scale": meta["scale"],
                "item": meta["item"],
                "likert": meta["likert"],
                "expected_hindi": fixture["expected_hindi"],
                "actual_hindi_raw": rec["rawResult"],
                "actual_hindi_polished": rec["result"],
                "duration_ms": rec["duration_ms"],
                "datetime": rec["datetime"],
                "model": rec["modelName"],
                "language_model": rec["languageModelName"],
                "word_segments": rec["segments"],
            }
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")
    print(f"  ✓ Wrote {len(mappings)} entries to "
          f"{TRANSCRIPTS_JSONL.relative_to(PROJECT_ROOT)}")

    print()
    print("=== DONE ===")
    print(f"Audio fixtures: {OUTPUT_DIR.relative_to(PROJECT_ROOT)}/")
    print(f"Transcripts:    {TRANSCRIPTS_JSONL.relative_to(PROJECT_ROOT)}")
    print(f"CSV (5 cells):  {SEEDS_CSV.relative_to(PROJECT_ROOT)}")
    print(f"CSV backup:     {backup_path.relative_to(PROJECT_ROOT)}" if csv_updates else "")
    print()
    print("Next: re-open seeds CSV in Numbers to verify Section C cells filled.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
