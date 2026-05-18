"""Pre-populate seeds-YYYY-MM-DD.csv from coverage-matrix.csv.

Phase A authoring aid: every `seed_target=1` (core) cell in the coverage
matrix becomes one pre-populated row in the working seeds CSV. All metadata
(item text, persona profile, target Likert, etc.) is filled in by the script
so the joint authoring session only spends effort on the analytical/creative
columns:

  * patient_utterance_hindi          (dad fills via SuperWhisper)
  * patient_utterance_english_gloss  (dad fills, literal translation)
  * target_rationale_english         (builder fills, 1 short clinical sentence)
  * review_status / review_date      (filled at end of session)

Two helper columns sit between the persona block and the empty authoring
cells so dad sees the directing context in the same horizontal scan as the
cell he is about to fill:

  * likert_anchor       — English frequency/intensity band for target_score
  * persona_voice_note  — English voice cues per persona

Downstream pipeline (MMR seed selection, Phase B teacher prompts) tolerates
the extra columns via csv.DictReader's permissive parsing.

Usage:
    python tools/prepopulate_seeds.py \\
        --coverage data/working/coverage-2026-05-13.csv \\
        --out data/working/seeds-2026-05-13.csv
"""

import argparse
import csv
from pathlib import Path


# Canonical Pfizer Hindi PHQ-9 (phqscreeners.com / Kochhar 2007 PMID 17495375).
PHQ9_ITEMS = {
    1: {
        "hi": "कुछ करने में बहुत कम दिलचस्पी या मज़ा आना",
        "en": "Little interest or pleasure in doing things",
    },
    2: {
        "hi": "उदास, अवसादग्रस्त या निराश महसूस करना",
        "en": "Feeling down, depressed, or hopeless",
    },
    3: {
        "hi": "नींद आने या सोये रहने में परेशानी, या फिर बहुत अधिक सोना",
        "en": "Trouble falling or staying asleep, or sleeping too much",
    },
    4: {
        "hi": "थकान महसूस करना या बहुत कम ऊर्जा होना",
        "en": "Feeling tired or having little energy",
    },
    5: {
        "hi": "भूख कम लगना या ज्यादा खाना",
        "en": "Poor appetite or overeating",
    },
    6: {
        "hi": "अपने बारे में बुरा महसूस करना - या ऐसा महसूस करना कि आप नाकाम इंसान हैं और आपने ख़ुद को और अपने परिवार को नीचा दिखाया है",
        "en": "Feeling bad about yourself — or that you are a failure or have let yourself or your family down",
    },
    7: {
        "hi": "अखबार पढ़ने या टेलीविज़न देखने जैसी चीज़ों पर ध्यान देने में परेशानी",
        "en": "Trouble concentrating on things, such as reading the newspaper or watching television",
    },
    8: {
        "hi": "इतना धीमे चलना-फिरना या बोलना कि लोगों का ध्यान जाये? या इसका उल्टा - इतना अस्थिर या बेचैन होना कि आप सामान्य से काफ़ी ज्यादा हिलते-डुलते और चलते-फिरते रहे हैं",
        "en": "Moving or speaking so slowly that other people could have noticed. Or the opposite — being so fidgety or restless that you have been moving around a lot more than usual",
    },
    9: {
        "hi": "ऐसे विचार कि आप मर जाते तो अच्छा होता या किसी ढंग से ख़ुद को नुक्सान पहुंचाना",
        "en": "Thoughts that you would be better off dead, or of hurting yourself in some way",
    },
}

# Canonical Pfizer Hindi GAD-7 (phqscreeners.com).
GAD7_ITEMS = {
    1: {
        "hi": "बेचैनी, चिंता या तनाव महसूस करना",
        "en": "Feeling nervous, anxious or on edge",
    },
    2: {
        "hi": "चिंता रोकने या नियंत्रित कर सकने में असफल रहना",
        "en": "Not being able to stop or control worrying",
    },
    3: {
        "hi": "विभिन्न चीज़ों के लिए बहुत ज्यादा चिंता करना",
        "en": "Worrying too much about different things",
    },
    4: {
        "hi": "आराम करने में परेशानी",
        "en": "Trouble relaxing",
    },
    5: {
        "hi": "इतनी ज्यादा बेचैनी, कि स्थिर बैठना मुश्किल हो जाता है",
        "en": "Being so restless that it's hard to sit still",
    },
    6: {
        "hi": "आसानी से चिढ़ना या खिजना",
        "en": "Becoming easily annoyed or irritable",
    },
    7: {
        "hi": "डर महसूस होना कि शायद कुछ बहुत बुरा हो सकता है",
        "en": "Feeling afraid as if something awful might happen",
    },
}

# Representative persona profile (midpoint of typical range from personas.md).
PERSONAS = {
    "postnatal_mother": {
        "age": 24,
        "location": "Barabanki, UP",
        "short": "mother",
        "voice_note": (
            "Rural UP Hindi with mild Awadhi tinge. Mixes some English "
            "('tension', 'tablet', 'doctor'). Reluctant to name 'depression' "
            "directly. Postpartum context (baby 3-9 months); items 3-4 often "
            "endorsed but context noted, not used to discount per PHQ-9 manual."
        ),
    },
    "older_woman": {
        "age": 60,
        "location": "Vaishali, Bihar",
        "short": "older",
        "voice_note": (
            "Bhojpuri-tinged Hindi. Rarely uses English. Uses somatic language "
            "('सिर भारी रहता है', 'कमज़ोरी') for psychological symptoms. May "
            "attribute symptoms to 'बुढ़ापा'. High somatisation tendency."
        ),
    },
    "man": {
        "age": 42,
        "location": "Kanpur Dehat, UP",
        "short": "man",
        "voice_note": (
            "Rural UP Hindi + financial English ('loan', 'EMI', 'tension'). "
            "Won't say 'उदास हूँ' directly — talks about money/work stress as "
            "proxy. Gendered non-disclosure on items 2 (depressed mood), "
            "6 (worthlessness), 9 (self-harm)."
        ),
    },
}

# Likert frequency/intensity anchor — English directing cue for dad.
LIKERT_ANCHORS = {
    0: "L0 — Not at all (0-1 of 14 days). Symptom absent or barely noticed.",
    1: "L1 — Several days (2-6 of 14 days). Sometimes, a few times in 2 weeks. Not most days.",
    2: "L2 — More than half the days (7-11 of 14 days). Most days, often, more than not.",
    3: "L3 — Nearly every day (12-14 of 14 days). Daily, almost always, intense and unrelenting.",
}

# Column order: meta → instrument → persona → helpers → authoring → metadata.
# Helpers (likert_anchor, persona_voice_note) sit IMMEDIATELY before the
# empty patient_utterance_hindi cell so dad's left-to-right gaze lands on
# the directing context before the cell he types into.
OUTPUT_COLUMNS = [
    "example_id",
    "phase",
    "scale",
    "item_num",
    "item_text_hindi",
    "item_text_english",
    "persona_id",
    "persona_age",
    "persona_location",
    "likert_anchor",
    "persona_voice_note",
    "patient_utterance_hindi",
    "patient_utterance_english_gloss",
    "target_score",
    "target_rationale_english",
    "target_confidence",
    "hard_case_category",
    "review_status",
    "author",
    "review_date",
    "notes",
]


def build_row(cell):
    scale = cell["scale"]
    item_num = int(cell["item_num"])
    likert = int(cell["likert"])
    persona_id = cell["persona_id"]
    persona = PERSONAS[persona_id]

    items = PHQ9_ITEMS if scale == "phq9" else GAD7_ITEMS
    item = items[item_num]

    example_id = f"seed-{scale}-{item_num:03d}-L{likert}-{persona['short']}-01"

    return {
        "example_id": example_id,
        "phase": "seed",
        "scale": scale,
        "item_num": item_num,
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
        "target_rationale_english": "",
        "target_confidence": 0.8,
        "hard_case_category": "",
        "review_status": "",
        "author": "both",
        "review_date": "",
        "notes": "",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--coverage", required=True, help="Path to coverage CSV")
    parser.add_argument("--out", required=True, help="Path to output seeds CSV")
    args = parser.parse_args()

    coverage_path = Path(args.coverage)
    out_path = Path(args.out)

    with coverage_path.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        core_cells = [row for row in reader if row.get("seed_target") == "1"]

    with out_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=OUTPUT_COLUMNS)
        writer.writeheader()
        for cell in core_cells:
            writer.writerow(build_row(cell))

    counts = {}
    for cell in core_cells:
        counts[cell["scale"]] = counts.get(cell["scale"], 0) + 1
    print(f"Wrote {len(core_cells)} pre-populated rows to {out_path}")
    for scale, count in sorted(counts.items()):
        print(f"  {scale}: {count} core cells")


if __name__ == "__main__":
    main()
