# MindBridge — `data/` directory

This tree holds the synthetic dataset artifacts that the fine-tuning + evaluation notebooks consume. All datasets are co-authored by a clinician (the builder) and a native Hindi speaker (consented co-contributor, named on the published Hugging Face dataset cards).

## Directory map

```
data/
├── README.md                     — this file
├── templates/                    — blank CSV schemas + worked examples
│   ├── seeds-template.csv         (blank routine-seed schema, 19 cols)
│   ├── seeds-example.csv          (worked routine-seed row)
│   ├── hard-cases-template.csv    (blank hard-case schema, 23 cols, multi-turn)
│   ├── hard-cases-example.csv     (worked multi-turn hard-case row)
│   └── coverage-matrix.csv        (192-cell authoring tracker)
├── working/                       — load-bearing inputs for the notebooks
│   ├── seeds-2026-05-13.csv       (final 144-row seed CSV)
│   ├── teacher-expansions.jsonl   (Phase B raw output)
│   ├── teacher-expansions-validated.jsonl (post-validation, post-spot-check)
│   ├── training-dataset.jsonl     (canonical 2,883-row training set)
│   ├── held-out-224.jsonl         (224-row held-out evaluation set)
│   └── held-out-224.stats.json    (composition stats)
├── phase0-evidence/               — JSON dumps from the Phase 0 architecture-viability spike
└── phase1-evidence/               — JSON dumps from the Day-5 UI-integrated kill-gate run
```

## Open CSVs in Numbers — NOT in Excel

All `.csv` files must be opened in **Apple Numbers**, never Microsoft Excel. Excel for Mac silently corrupts Devanagari on CSV re-save (Mac Roman encoding, stripped BOM). Numbers handles UTF-8 + Devanagari round-trips correctly.

Right-click a `.csv` → Open With → Numbers. Or open Numbers first, File → Open, pick the CSV.

## Published Hugging Face artifacts (CC BY 4.0)

The dataset content in this tree is also published as standalone datasets under [`Huzayfah-Patel`](https://huggingface.co/Huzayfah-Patel) on Hugging Face. See the top-level [`README.md`](../README.md) for the full artifact table.

## Reference sources

- Kochhar PH et al. 2007 — Hindi PHQ-9 validation. J Postgrad Med 53(2):102-7. PMID 17495375.
- Bhardwaj P, Bharti H — Hindi GAD-7 translation reference.
- WHO mhGAP Intervention Guide v2.0.
- SMART Mental Health (JAMA Psychiatry 2024) — ASHA-administered tablet screening precedent across Telugu + Hindi arms.

## Locked conventions

| Convention | Value |
|---|---|
| File encoding | UTF-8 (no BOM) |
| CSV quoting | RFC 4180 (double-quote escape) |
| Date format | ISO-8601 YYYY-MM-DD |
| Rationale language | English (clinical-reviewer accessibility), 1 short sentence (10-25 words) |
| Utterance language | Hindi (Devanagari) + natural code-switching as persona allows |
| Confidence values | 3-value enum: `0.6` / `0.8` / `0.95` (low / medium / high) |
| Persona distribution | 1:1:1 postnatal_mother / older_woman / man |
| Scales in scope | PHQ-9 + GAD-7 |
| Trained tools | `interpret_response` + `adaptive_followup` |
| Held-out size | 224 = 200 main + 24 Item-9 adversarial |
