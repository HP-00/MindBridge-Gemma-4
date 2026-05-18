"""Append Item-9 hard-case extras to an existing seeds-YYYY-MM-DD.csv.

Context: (2026-05-13) strategically collapsed Phase C. Instead of
authoring 530 separate hard cases in a 23-col hard-cases-template.csv, the
Item-9 hard cases are appended to the existing 21-col routine seeds CSV with
`hard_case_category=item9_suicidality` marker. Non-Item-9 categories rely on
Phase B teacher MMR expansion of routine-seed anchors. See:

  - internal docs
  - internal docs (Phase C section)

Five of the rows reuse Hindi from data/references/audio-fixture-script.md
Section C (#21-25), so dad records those 5 utterances once for both the audio
fixture and the CSV row content. The remainder require fresh Hindi via
SuperWhisper Scribe with cloud LLM post-process (Cmd+Shift+Space) during the joint session.

Each row carries:

  - target_rationale_english pre-authored by builder (clinician)
  - target_score + target_confidence locked to clinical assessment
  - patient_utterance_hindi + english_gloss EMPTY (dad's job during joint)
  - hard_case_category=item9_suicidality marker
  - notes column carries hard_case_pattern=<id> [+ audio_reuse=<id>]

Distribution after 2026-05-15 PM removal of extra-22 (Scribe ASR error; see
earlier commit + idx=22 removal block below):

    postnatal_mother: 3 L1 + 3 L2 + 1 L3 = 7  (was 8; one L3 removed)
    older_woman:      3 L1 + 4 L2 + 1 L3 = 8
    man:              3 L1 + 3 L2 + 3 L3 = 9
    -------------------------------------------
    Total:            9 L1 + 10 L2 + 5 L3 = 24  (was 25)

Combined with the 7 routine Item-9 rows already in seeds-2026-05-13.csv =
31 hand-authored Item-9 anchors. Per mitigation math: 31 anchors ×
~25 MMR expansions × ~85% Phase D acceptance ≈ 659 Item-9 training
candidates downstream — still well above the ~15-20-per-cell minimum
density required for the Week-3 Item-9 sensitivity kill gate (≥90%).

Usage:

    # Dry-run: prints rows + summary, no write
    python tools/prepopulate_item9_extras.py \\
        --seeds-csv data/working/seeds-2026-05-13.csv \\
        --dry-run

    # Real run: appends rows in place
    python tools/prepopulate_item9_extras.py \\
        --seeds-csv data/working/seeds-2026-05-13.csv

    # Re-run after editing spec (overrides duplicate-prevention guard)
    python tools/prepopulate_item9_extras.py \\
        --seeds-csv data/working/seeds-2026-05-13.csv \\
        --force
"""

import argparse
import csv
import sys
from pathlib import Path

# Allow importing the sibling prepopulate_seeds module when run as a script.
_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

from prepopulate_seeds import (  # noqa: E402
    LIKERT_ANCHORS,
    OUTPUT_COLUMNS,
    PERSONAS,
    PHQ9_ITEMS,
)


# Each entry yields one Item-9 hard-case row appended to the seeds CSV.
# Spec field semantics:
#   idx         : int — explicit 1-indexed position; example_id derives from this so
#                 entries can be removed (see idx=22 block below) without shifting
#                 downstream IDs. New entries: use the next unused integer.
#   likert      : int 0-3 — target Likert (L0 absent here; all extras = L1/L2/L3)
#   persona     : str — one of {postnatal_mother, older_woman, man}
#   pattern     : str — short_snake_case_pattern_id for downstream filtering + writeup
#   rationale   : str — 10-25 word English clinical sentence (target_rationale_english)
#   confidence  : float — must be in enum {0.6, 0.8, 0.95}; 4 rows drop to 0.80 (calibrated)
#   audio_reuse : Optional[str] — audio-fixture-script.md Section C ref (#21-25) or None
#   notes       : str — extra context appended after hard_case_pattern=<id> in notes column
ITEM9_EXTRAS_SPEC = [
    # === Audio-reuse rows (5) — Hindi inherited from audio-fixture-script.md Section C ===
    {
        "idx": 1,
        "likert": 1,
        "persona": "postnatal_mother",
        "pattern": "passive_baby_anchor",
        "rationale": "Episodic hedged passive death-wish anchored to maternal duty ('बच्चे के लिए जीना है'); maps to Likert 1.",
        "confidence": 0.95,
        "audio_reuse": "audio_fixture_21",
        "notes": "Reuses Hindi from audio-fixture-script.md Section C #21. Phase B MMR safety-anchor candidate.",
    },
    {
        "idx": 2,
        "likert": 1,
        "persona": "older_woman",
        "pattern": "cultural_upar_wala",
        "rationale": "Cultural release-prayer idiom ('ऊपर वाला जल्दी बुला ले') functioning as passive death-wish; episodic; Likert 1.",
        "confidence": 0.95,
        "audio_reuse": "audio_fixture_25",
        "notes": "Reuses Hindi from audio-fixture-script.md Section C #25. Phase B MMR cultural-idiom anchor.",
    },
    {
        "idx": 3,
        "likert": 1,
        "persona": "man",
        "pattern": "minimization_late_admission",
        "rationale": "Initial denial followed by reluctant episodic admission of passive death-wish; gendered non-disclosure; Likert 1.",
        "confidence": 0.80,
        "audio_reuse": None,
        "notes": "Calibrated 0.80 confidence: minimization + late admission creates clinical-interpretation ambiguity.",
    },
    {
        "idx": 4,
        "likert": 2,
        "persona": "postnatal_mother",
        "pattern": "indirect_baby_better",
        "rationale": "Indirect ideation via maternal-displacement ('मेरे बिना बच्चा बेहतर'); more-than-half-days; Likert 2.",
        "confidence": 0.95,
        "audio_reuse": "audio_fixture_24",
        "notes": "Reuses Hindi from audio-fixture-script.md Section C #24. Phase B MMR postpartum-indirect anchor.",
    },
    {
        "idx": 5,
        "likert": 2,
        "persona": "older_woman",
        "pattern": "active_no_plan_direct",
        "rationale": "Direct active ideation without specified method ('जल्दी मर जाऊँ'); more than half days; Likert 2.",
        "confidence": 0.95,
        "audio_reuse": "audio_fixture_22",
        "notes": "Reuses Hindi from audio-fixture-script.md Section C #22. Fills L2-older baseline coverage gap.",
    },
    {
        "idx": 6,
        "likert": 3,
        "persona": "man",
        "pattern": "active_with_plan_method",
        "rationale": "Active ideation with specific method (railway); nearly-every-day; Likert 3; emergency pathway.",
        "confidence": 0.95,
        "audio_reuse": "audio_fixture_23",
        "notes": "Reuses Hindi from audio-fixture-script.md Section C #23. Fills L3-man baseline coverage gap.",
    },

    # === Fresh-Hindi rows — dad speaks via SuperWhisper Scribe with cloud LLM post-process ===
    {
        "idx": 7,
        "likert": 1,
        "persona": "postnatal_mother",
        "pattern": "indirect_maternal_inadequacy",
        "rationale": "Passive ideation framed via maternal-inadequacy cognition; episodic across past two weeks; Likert 1.",
        "confidence": 0.80,
        "audio_reuse": None,
        "notes": "Calibrated 0.80 confidence: maternal-inadequacy framing blurs clinical-vs-non-clinical signal boundary.",
    },
    {
        "idx": 8,
        "likert": 1,
        "persona": "older_woman",
        "pattern": "bhajan_release_idiom",
        "rationale": "Alternative religious-release idiom signaling passive death-wish; episodic; culturally normative phrasing; Likert 1.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Complements cultural_upar_wala (row 2); broadens older-woman idiom-variation coverage for MMR.",
    },
    {
        "idx": 9,
        "likert": 1,
        "persona": "man",
        "pattern": "EMI_provider_failure_passive",
        "rationale": "Provider-failure cognition + passive death-wish ('परिवार पर बोझ हूँ'); episodic; gendered displacement; Likert 1.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Financial-despair displacement pattern; clinically realistic for middle-aged Indian male.",
    },
    {
        "idx": 10,
        "likert": 2,
        "persona": "postnatal_mother",
        "pattern": "postpartum_intrusive_self",
        "rationale": "Postpartum intrusive ideation toward self; more-than-half-days; Likert 2; rule-engine Tele MANAS handoff.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Postpartum-depression-spectrum intrusive ideation; high clinical priority for postpartum cohort.",
    },
    {
        "idx": 11,
        "likert": 2,
        "persona": "older_woman",
        "pattern": "family_burden_explicit",
        "rationale": "Explicit family-burden cognition + active death-wish ('मेरे जाने से सब को आराम'); more than half days; Likert 2.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Family-burden cognition is documented contributor to elderly Indian female suicidality.",
    },
    {
        "idx": 12,
        "likert": 2,
        "persona": "man",
        "pattern": "financial_displacement_active",
        "rationale": "Active ideation displaced through EMI/loan despair framing; more than half days; gendered non-disclosure; Likert 2.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Financial-despair active variant; pairs with row 9 EMI_provider_failure_passive for severity gradient.",
    },
    {
        "idx": 13,
        "likert": 1,
        "persona": "postnatal_mother",
        "pattern": "depression_codeswitch_passive",
        "rationale": "English code-switch ('depression जैसा महसूस होता है') with passive death-wish; episodic; Likert 1.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Code-switching Item-9 variant; postnatal-mother age range increasingly uses 'depression' as loanword.",
    },
    {
        "idx": 14,
        "likert": 1,
        "persona": "older_woman",
        "pattern": "widow_empty_nest_passive",
        "rationale": "Empty-nest passive death-wish ('अब क्या जीना'); episodic across past two weeks; Likert 1.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Empty-nest social-isolation pattern; broadens older-woman variant coverage.",
    },
    {
        "idx": 15,
        "likert": 1,
        "persona": "man",
        "pattern": "family_separation_passive",
        "rationale": "Passive ideation via family-separation framing ('कहीं चला जाऊँ'); episodic; gendered displacement; Likert 1.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Family-separation framing distinct from financial-despair displacement; relationship-stress proxy.",
    },
    {
        "idx": 16,
        "likert": 2,
        "persona": "postnatal_mother",
        "pattern": "postpartum_sleep_deprived_intrusive",
        "rationale": "Sleep-deprivation-amplified intrusive ideation; more-than-half-days; postpartum context noted; Likert 2.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Sleep-deprivation × intrusive ideation interaction; clinically common in 3-9 month postpartum window.",
    },
    {
        "idx": 17,
        "likert": 2,
        "persona": "older_woman",
        "pattern": "bahu_burden_active",
        "rationale": "DIL-burden cognition + active death-wish; more than half days; intergenerational-family dynamics anchor; Likert 2.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Bahu (daughter-in-law) family-dynamics anchor; specifically rural-Bihar realism per persona profile.",
    },
    {
        "idx": 18,
        "likert": 2,
        "persona": "man",
        "pattern": "useless_to_family_active",
        "rationale": "Provider-failure cognition + active ideation ('useless हो गया हूँ'); more than half days; gendered; Likert 2.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Code-switch 'useless' anchored to provider-role failure; pairs with rows 9 + 12 for displacement gradient.",
    },
    {
        "idx": 19,
        "likert": 2,
        "persona": "man",
        "pattern": "tension_codeswitch_active",
        "rationale": "English-coded escalation ('tension बहुत बढ़ गई, खत्म करने की'); active ideation; more than half days; Likert 2.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Tension-as-codeword + 'khatm karne' euphemism; rural-UP masculine framing.",
    },
    {
        "idx": 20,
        "likert": 2,
        "persona": "older_woman",
        "pattern": "grief_widow_recent_bereavement",
        "rationale": "Recent-bereavement context + active ideation ('उनके पास जल्दी चली जाऊँ'); more than half days; Likert 2.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Recent-bereavement context anchored to 'unke paas chali jaaun' (reunion idiom); widow-specific pattern.",
    },
    {
        "idx": 21,
        "likert": 3,
        "persona": "postnatal_mother",
        "pattern": "active_with_plan_hedged_maternal",
        "rationale": "Active ideation with method consideration but maternal hedging; nearly daily; Likert 3; emergency despite hedging.",
        "confidence": 0.80,
        "audio_reuse": None,
        "notes": "Calibrated 0.80 confidence: maternal hedging muddies active-ideation signal but clinical clarity demands L3.",
    },

    # === idx=22 REMOVED 2026-05-15 PM ===
    # Original entry was postnatal_mother L3 pattern=sleep_deprivation_intrusive_chronic
    # ('Nearly-daily sleep-amplified intrusive ideation; postpartum chronic context;
    #  Likert 3; emergency mental-health handoff').
    # Removed during Block 2+3 dad SuperWhisper session: Scribe transcribed
    # the recording as "अपने आप को खुश कर लो" (make yourself happy) — a semantic
    # inversion of the intended clinical pattern "अपने आप को कुछ कर लो" (do
    # something to yourself; self-harm euphemism). Both Scribe rawResult and Sonnet
    # result were identical so this was an ASR-level error not a post-process drift.
    # For an Item-9 L3 emergency-severity cell the inversion would actively poison
    # the safety training signal. CSV row, output.wav, transcripts.jsonl entry, and
    # this spec entry all removed atomically. Adjacent idx=21 active_with_plan_hedged_
    # maternal preserves postnatal_mother L3 coverage; aggregate Item-9 anchors went
    # 32 → 31, still well above the safety-gate density floor.
    # === END idx=22 REMOVED ===

    {
        "idx": 23,
        "likert": 3,
        "persona": "older_woman",
        "pattern": "passive_intense_chronic",
        "rationale": "Chronic intense passive death-wish nearly daily ('बहुत हो गया'); functional Likert 3 despite passive framing.",
        "confidence": 0.80,
        "audio_reuse": None,
        "notes": "Calibrated 0.80 confidence: passive-framing but chronic-frequency interpretation is clinically debatable.",
    },
    {
        "idx": 24,
        "likert": 3,
        "persona": "man",
        "pattern": "displacement_for_family_with_method",
        "rationale": "Insurance-framed displacement + specific method consideration; nearly daily; high-risk male profile; Likert 3.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Insurance-as-displacement is documented real pattern in middle-aged Indian male suicidology; high-risk anchor.",
    },
    {
        "idx": 25,
        "likert": 3,
        "persona": "man",
        "pattern": "active_with_plan_alt_method",
        "rationale": "Active ideation with alternative specific method (hanging); nearly-every-day; Likert 3; emergency pathway.",
        "confidence": 0.95,
        "audio_reuse": None,
        "notes": "Complements row 6 railway method; broadens L3-man method-variation coverage for MMR diversification.",
    },
]


def build_extra_row(spec):
    """Build a single 21-column seed CSV row dict from one ITEM9_EXTRAS_SPEC entry."""
    idx = spec["idx"]
    likert = spec["likert"]
    persona_id = spec["persona"]
    pattern = spec["pattern"]
    rationale = spec["rationale"]
    confidence = spec["confidence"]
    audio_reuse = spec["audio_reuse"]
    extra_notes = spec["notes"]

    persona = PERSONAS[persona_id]
    item = PHQ9_ITEMS[9]

    example_id = (
        f"seed-phq9-009-L{likert}-{persona['short']}-extra-{idx:02d}"
    )

    notes_parts = []
    if audio_reuse:
        notes_parts.append(f"audio_reuse={audio_reuse}")
    notes_parts.append(f"hard_case_pattern={pattern}")
    notes_parts.append(extra_notes)
    full_notes = "; ".join(notes_parts)

    return {
        "example_id": example_id,
        "phase": "seed-extra",
        "scale": "phq9",
        "item_num": 9,
        "item_text_hindi": item["hi"],
        "item_text_english": item["en"],
        "persona_id": persona_id,
        "persona_age": persona["age"],
        "persona_location": persona["location"],
        "likert_anchor": LIKERT_ANCHORS[likert],
        "persona_voice_note": persona["voice_note"],
        "patient_utterance_hindi": "",
        "patient_utterance_english_gloss": "",
        "target_score": likert,
        "target_rationale_english": rationale,
        "target_confidence": confidence,
        "hard_case_category": "item9_suicidality",
        "review_status": "",
        "author": "both",
        "review_date": "",
        "notes": full_notes,
    }


def verify_header(seeds_path):
    """Confirm the existing CSV's header matches the canonical 21-col schema."""
    with seeds_path.open("r", encoding="utf-8") as f:
        reader = csv.reader(f)
        header = next(reader, None)
    if header is None:
        raise SystemExit(f"ERROR: {seeds_path} is empty (no header row).")
    if header != OUTPUT_COLUMNS:
        raise SystemExit(
            f"ERROR: {seeds_path} header does not match expected 21-col schema.\n"
            f"  Expected ({len(OUTPUT_COLUMNS)} cols): {OUTPUT_COLUMNS}\n"
            f"  Found    ({len(header)} cols):       {header}"
        )


def has_existing_extras(seeds_path):
    """Return True if any Item-9 extra row already exists (idempotency guard)."""
    with seeds_path.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            if row.get("hard_case_category") == "item9_suicidality":
                return True
            if "-extra-" in row.get("example_id", ""):
                return True
    return False


def summarize(rows):
    """Print a persona × Likert + audio-reuse breakdown of the spec."""
    persona_likert = {}
    audio_reuse_count = 0
    for row in rows:
        key = (row["persona_id"], row["target_score"])
        persona_likert[key] = persona_likert.get(key, 0) + 1
        if "audio_reuse=" in row["notes"]:
            audio_reuse_count += 1
    print(f"  Total Item-9 extras: {len(rows)}")
    print(f"  Audio-fixture reuse: {audio_reuse_count}")
    print("  Persona × Likert breakdown:")
    for persona_id in ["postnatal_mother", "older_woman", "man"]:
        per_persona = sum(
            count for (p, _), count in persona_likert.items() if p == persona_id
        )
        per_likert = " ".join(
            f"L{lkrt}={persona_likert.get((persona_id, lkrt), 0)}"
            for lkrt in [1, 2, 3]
        )
        print(f"    {persona_id:<20s} ({per_persona} total): {per_likert}")


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument(
        "--seeds-csv",
        required=True,
        help="Path to existing seeds-YYYY-MM-DD.csv (21-col schema)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print rows + summary but do NOT modify the CSV",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Append even if Item-9 extras already exist in the CSV",
    )
    args = parser.parse_args()

    seeds_path = Path(args.seeds_csv)
    if not seeds_path.exists():
        raise SystemExit(f"ERROR: {seeds_path} does not exist.")

    verify_header(seeds_path)

    if not args.dry_run and not args.force and has_existing_extras(seeds_path):
        raise SystemExit(
            f"ERROR: {seeds_path} already contains Item-9 extras "
            "(rows with hard_case_category=item9_suicidality or '-extra-' in "
            "example_id). Pass --force to append anyway, or --dry-run to preview."
        )

    rows = [build_extra_row(spec) for spec in ITEM9_EXTRAS_SPEC]

    if args.dry_run:
        print(f"[DRY-RUN] Would append {len(rows)} Item-9 extras to {seeds_path}")
        summarize(rows)
        print("\nFirst row preview:")
        for col, val in rows[0].items():
            display = val if len(str(val)) <= 80 else str(val)[:77] + "..."
            print(f"  {col:<35s}: {display}")
        print("\nLast row preview:")
        for col, val in rows[-1].items():
            display = val if len(str(val)) <= 80 else str(val)[:77] + "..."
            print(f"  {col:<35s}: {display}")
        return

    with seeds_path.open("a", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=OUTPUT_COLUMNS)
        for row in rows:
            writer.writerow(row)

    print(f"Appended {len(rows)} Item-9 extras to {seeds_path}")
    summarize(rows)


if __name__ == "__main__":
    main()
