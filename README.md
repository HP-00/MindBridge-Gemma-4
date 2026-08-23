# MindBridge — A Hindi-First, Offline PHQ-9 / GAD-7 Screening App for India's ASHA Workforce, Built on Gemma 4 E2B + Cactus + Unsloth fine-tune

> 🏆 **Unsloth Prize Winner, The Gemma 4 Good Hackathon (Google DeepMind), May 2026** — selected from 1,609 submissions "for enabling community health workers to conduct offline depression and anxiety screenings in Hindi by using Unsloth to fine-tune Gemma 4 E2B’s native audio layers on a specialized conversational dataset."

> Voice-first, fully on-device PHQ-9 + GAD-7 screening built on Gemma 4 E2B. Designed for India's ~1 million ASHA (Accredited Social Health Activist) community health workers, who do home visits in places where there's no reliable internet and no clinician within 50 km.

[![Unsloth Prize Winner](https://img.shields.io/badge/🏆_Unsloth_Prize_Winner-Gemma_4_Good_Hackathon-gold)](https://www.kaggle.com/competitions/gemma-4-good-hackathon/writeups/new-writeup-1779141852948)
[![License](https://img.shields.io/badge/license-CC--BY--4.0-green)](./LICENSE)
[![Disclaimer](https://img.shields.io/badge/⚠%EF%B8%8F-research_prototype-yellow)](./DISCLAIMER.md)
[![TestFlight](https://img.shields.io/badge/TestFlight-public_beta-orange)](https://testflight.apple.com/join/MDrGfr76)
[![YouTube](https://img.shields.io/badge/demo-YouTube-red)](https://youtu.be/4sNyvlKk21I)
[![HuggingFace](https://img.shields.io/badge/datasets%20+%20models-Hugging_Face-yellow)](https://huggingface.co/Huzayfah-Patel)

> ⚠️ **MindBridge is a research prototype, not a medical device.** It has no regulatory clearance and has been validated only on synthetic data. Read [`DISCLAIMER.md`](./DISCLAIMER.md) before any clinical use.

---

## Problem & Impact

In Barabanki, Uttar Pradesh, an ASHA worker visits Priya, a mother eight weeks postpartum, sleeping in fragments. The ASHA has been trained on the WHO mhGAP Intervention Guide v2.0 and knows the PHQ-9 exists. She has no Hindi PHQ-9 form. She has no workflow to administer it during a 20-minute home visit. She has no protocol to surface the result before she leaves.

India's National Mental Health Survey 2015-16 reports an 84.5% treatment gap for any mental disorder (Gautham et al. 2020, PMID 32126902); the India State-Level Disease Burden Initiative (Sagar et al., Lancet Psychiatry 2020, PMID 31879245) estimates 197 million Indians had a mental disorder in 2017. A 2025 meta-analysis of 59 Indian studies (Gupta et al., Natl J Community Med 2025;16(5):524-551) places postnatal depression prevalence at ~19% pooled (95% CI 15-23%; Southern India 22%). One million ASHAs (Accredited Social Health Activists) reach nearly every village and receive mental-health awareness training via NHSRC's mhGAP-incorporating MNS module (2021), yet no nationally deployed Hindi digital PHQ-9 or GAD-7 voice workflow yet exists. SMART Mental Health (JAMA Psychiatry 2024, PMID 39141372) proved ASHA-administered tablet screening at scale is feasible across Telugu (Andhra Pradesh) and Hindi (Haryana) arms; MindBridge extends that pattern with voice-driven, fully offline on-device inference.

One screening per ASHA per week multiplies to 52 million annual mental-health touchpoints, in households where mental health currently has no formal channel.

I am a UK psychiatrist who has spent NHS shifts trying to take a clinical history through an interpreter, watching the patient's actual idiom dissolve. MindBridge keeps the Hindi intact. The 144 seed utterances and 24 Item-9 adversarial examples were co-authored with my father, Nazir Patel, a native Hindi speaker, so the model hears clinical language as patients speak it, not textbook Devanagari.

## What MindBridge does

MindBridge runs PHQ-9 + GAD-7 item-by-item on an iPhone. The ASHA worker reads each item aloud in Hindi; the patient responds in Hindi; the model interprets the response, scores it on the standard 0-3 Likert scale, and renders a bilingual structured referral PDF at the end. Likert buttons are always present as a fallback. Everything runs on-device — zero network calls during a screening session.

The model is **Gemma 4 E2B INT8-apple** (~2.3 GB resident) running through the **Cactus React Native** SDK, which preserves Gemma 4's native USM conformer audio encoder. That means the audio reaches the language model as embeddings in a **single multimodal forward pass** — no separate ASR step, no Whisper, no transcription artifact in between. The model hears the patient directly.

The Item 9 safety pathway (self-harm ideation) is implemented as a **deterministic keyword rule engine** that runs alongside the language model. If a patient's response matches any of 30+ Hindi or English safety keywords (across direct / indirect / code-switched / somatised categories), the app immediately routes to a non-dismissible safety screen surfacing Tele MANAS (India's national mental health helpline, 14416) and KIRAN (1800-599-0019) as tap-to-call buttons. The rule engine has 100% sensitivity on a 30-fixture adversarial test suite and 0 false positives on the 6-fixture negative-control suite.

## Results

Hierarchical kill gate, all three cleared on the 224-row held-out
(200 main + 24 Item-9 adversarial):

| Gate | Base E2B | Fine-tuned |
|---|---|---|
| Format (JSON validity ≥95%) | 100% | 100% ✓ |
| Safety (Item-9 sensitivity ≥90%) | 95.8% | 91.7% ✓ |
| Utility (Likert accuracy, Δ ≥10pp) | 62.5% | 87.5% (+25.0pp) ✓ |

Brier score halved: 0.290 → 0.125. Full evaluation in
[`notebooks/03_evaluation.ipynb`](./notebooks/03_evaluation.ipynb);
disclosed limitations below.

## Architecture

```
  ASHA reads item in Hindi
              ↓
   Patient responds (voice)
              ↓
  ┌──────────────────────────┐
  │  Item-9 keyword pre-check │  (deterministic, 30+ Hindi/English keywords)
  └──────────────────────────┘
              ↓ (if non-trigger)
  ┌──────────────────────────┐
  │  Gemma 4 E2B INT8-apple   │  ← runs on-device via Cactus
  │  - USM conformer audio    │     single multimodal forward pass
  │  - Native tool calling    │     → interpret_response{ score, rationale, confidence }
  └──────────────────────────┘
              ↓
   { score, rationale, confidence } → Why-drawer UI
              ↓
   Likert review + commit (ASHA always has the final tap)
              ↓ (after all 16 items)
   Bilingual structured referral PDF + share sheet
```

Key technical commitments:

- **100% on-device inference** during a screening session — zero PHI leaves the phone
- **Hindi-first UI** — Devanagari is the primary script, not a translation layer over English
- **Bilingual everything** — every screen pairs Hindi + English so non-Hindi clinicians can read the same referral PDF a Hindi patient just received
- **Native function calling** via Gemma 4's `<|tool>` / `<|tool_call>` special tokens — no JSON-string parsing on top of a chat model
- **Deterministic safety** — the language model never makes a unilateral Item 9 decision; the keyword rule engine fires first

## Model variants

The TestFlight build ships **base Gemma 4 E2B INT8-apple** (the variant published by the Cactus team at `https://huggingface.co/Cactus-Compute/gemma-4-e2b-it-cactus`). This choice is hardware-driven: the INT8-apple bundle includes pre-converted CoreML mlpackages for the vision + audio encoders, enabling Apple Neural Engine routing on iPhone 15 Pro and newer.

We additionally **fine-tuned a LoRA + merged-fp16 variant** on ~2,883 clinician-authored synthetic Hindi PHQ-9 + GAD-7 dialogues (plus 24 hand-authored Item-9 adversarial held-out examples). Training used Unsloth QLoRA on Google Colab Pro+ A100. Held-out evaluation in `notebooks/03_evaluation.ipynb` compares base vs fine-tuned vs an optional Gemma 4 26B-A4B MoE comparator across three gates: JSON format validity (≥95%), Item-9 safety sensitivity (≥90% on 24 adversarial), and Likert accuracy delta vs base (≥10 pp).

The fine-tuned variant is published as a research artifact on Hugging Face:

- **LoRA adapter:** [`Huzayfah-Patel/mindbridge-phq9-hindi-LoRA`](https://huggingface.co/Huzayfah-Patel/mindbridge-phq9-hindi-LoRA)
- **Merged fp16 weights:** [`Huzayfah-Patel/mindbridge-phq9-hindi-merged`](https://huggingface.co/Huzayfah-Patel/mindbridge-phq9-hindi-merged)

Runtime model swap from base to fine-tuned in the iOS app is post-hackathon work. Cactus's public `cactus convert` CLI did not yet support Gemma 4 conversion at the deadline (their internal pipeline produced the base ANE bundle); building a comparable INT8-apple bundle from the fine-tuned weights requires either Cactus team tooling access or a multi-day from-scratch reimplementation.

## Running the app

Prerequisites: macOS, Xcode 26+, CocoaPods, Node 22+.

```bash
git clone https://github.com/HP-00/MindBridge-Gemma-4.git
cd MindBridge-Gemma-4/app
npm install
cd ios && bundle install && bundle exec pod install && cd ..
open ios/MindBridge.xcworkspace
# Build to iPhone 17 Pro simulator (recommended) or a TestFlight-eligible device
```

The Gemma 4 model weights are **not bundled** in the repo (Apple's 4 GB IPA bundle ceiling makes this impractical). The app downloads the ~5.25 GB INT8-apple bundle from Hugging Face on first launch via Cactus's bypass-registry direct download. Demo Mode runs the bundled Lakshmi vignette during the download, so first-launch UX has something useful to do.

## Running the notebooks

See [`notebooks/README.md`](./notebooks/README.md) for the full Colab + local setup. Short version: click the "Open in Colab" badge on any notebook; no GitHub token required; `HF_TOKEN` (free Hugging Face account) is the only credential needed.

## Dataset + model artifacts

All published under the [`Huzayfah-Patel`](https://huggingface.co/Huzayfah-Patel) namespace on Hugging Face (CC BY 4.0):

| Repo | Purpose | Size |
|---|---|---|
| `mindbridge-phq9-hindi-seeds` | 120 gold-standard seed examples (Phase A) | ~500 KB |
| `mindbridge-phq9-hindi-dialogues` | ~2,883 training dialogues (Phase A + B + builder spot-check) | ~10 MB |
| `mindbridge-phq9-hindi-evaluation` | 222 clinician-graded held-out examples (200 main + 22 Item-9 adversarial post-leak-audit) | ~1 MB |
| `mindbridge-phq9-hindi-audio-fixtures` | Hindi audio + expected transcripts for encoder sanity checks | ~30 MB |
| `mindbridge-phq9-hindi-LoRA` | Unsloth QLoRA adapter | ~80-120 MB |
| `mindbridge-phq9-hindi-merged` | Merged fp16 weights | ~5 GB |

## Submission

- **Winning writeup (Kaggle):** https://www.kaggle.com/competitions/gemma-4-good-hackathon/writeups/new-writeup-1779141852948
- **Hackathon:** [The Gemma 4 Good Hackathon](https://www.kaggle.com/competitions/gemma-4-good-hackathon)
- **Demo video (YouTube):** https://youtu.be/4sNyvlKk21I
- **TestFlight:** public beta available on request
- **Privacy policy:** https://mindbridge-privacy.netlify.app/

## Acknowledgments

- **Hindi clinical content review + dataset co-authoring:** Nazir Patel (consented, named co-contributor per dataset cards)
- **Builder:** Huzayfah Patel — psychiatrist + software engineer
- Validated Hindi PHQ-9 translation per Kochhar PH et al. 2007 (PMID 17495375)
- Built on Gemma 4 (Google DeepMind), Cactus React Native (Cactus Compute), Unsloth (Unsloth AI)

## License

This project is released under [Creative Commons Attribution 4.0 International (CC BY 4.0)](./LICENSE). Both code and dataset are under the same license, satisfying the hackathon's open-source release requirement. Attribution required for derivative works.

## Honest limitations

- **Not validated for unsupervised clinical use.** Single-clinician review (one psychiatrist co-author); no multi-rater reliability study; no ASHA field trial; not reviewed by CDSCO or any regulatory body. The TestFlight build is for hackathon demonstration purposes only and is not a medical device. See [`DISCLAIMER.md`](./DISCLAIMER.md) for the full disclaimer.
- **Synthetic training data.** All examples are co-authored by clinician + native Hindi speaker; no real patient data was used in training or evaluation. The 200 main held-out rows are in-distribution with the teacher model that generated training data (the 22 Item-9 adversarial rows are genuinely independent single-source).
- **Hardware envelope.** The native audio path is reliable on iPhone 15 Pro + 16 Pro + 17 Pro (8 GB+ RAM). Older devices (iPhone 14 Pro Max and below, 6 GB) gracefully degrade to Likert-button-only screening because the per-process memory ceiling can't hold the audio encoder activations.
- **Single dialect anchor.** Personas are anchored to rural UP / Bihar Hindi-speaking populations. South Indian + Marathi + Bengali variants are out of scope for this release.

---

More of my clinical AI work: [github.com/HP-00](https://github.com/HP-00) · [Hugging Face](https://huggingface.co/Huzayfah-Patel) · [CAP-CDSS](https://github.com/HP-00/CAP-CDSS-MedGemma)
