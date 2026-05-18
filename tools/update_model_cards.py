"""Update model cards for Huzayfah-Patel/mindbridge-phq9-hindi-{merged,LoRA}.

Replaces the auto-generated Unsloth/PEFT bodies pushed Sunday via
02_training.ipynb's push_to_hub_merged() + model.push_to_hub() with full
custom cards including:

  1. YAML frontmatter (cc-by-4.0 license + base_model + library_name +
     language + tags + datasets + pipeline_tag)
  2. Use case (PHQ-9/GAD-7 Hindi screening for ASHA workers; iOS via Cactus)
  3. Eval verdict (full numbers + 3 caveats: parser-lenience + 1-case
     Item-9 regression + in-distribution main split)
  4. Hyperparameters table (LoRA r=16, α=32, 7 modules, lr/sched/etc.)
  5. Authorship (Huzayfah Patel ONLY — engineering single-author;
     Nazir Patel stays on dataset cards for data co-authorship)
  6. Limitations + clinical-deployment-not-validated disclaimer
  7. Companion datasets links (all 4 dataset repos)
  8. Citation (BibTeX, single-author, MindBridge-Gemma-4 URL for consistency
     across all 6 artifacts even though that public mirror repo doesn't
     exist yet — user creates it separately)

Usage:

    HF_TOKEN=$(cat ~/.cache/huggingface/token) python3 tools/update_model_cards.py
    HF_TOKEN=$(cat ~/.cache/huggingface/token) python3 tools/update_model_cards.py --dry-run
    HF_TOKEN=$(cat ~/.cache/huggingface/token) python3 tools/update_model_cards.py --only merged
"""

from __future__ import annotations

import argparse
import os
import sys

from huggingface_hub import HfApi, login


NAMESPACE = "Huzayfah-Patel"
MERGED_REPO = f"{NAMESPACE}/mindbridge-phq9-hindi-merged"
LORA_REPO = f"{NAMESPACE}/mindbridge-phq9-hindi-LoRA"

GITHUB_URL = "https://github.com/HP-00/MindBridge-Gemma-4"


# Shared sections used in both cards
USE_CASE = """## Use case

Hindi-first offline PHQ-9 + GAD-7 mental-health screening for India's
~1 million ASHA (Accredited Social Health Activist) community-health
workers. Deployed on iPhone via [Cactus React Native](https://cactuscompute.com/)
SDK (INT8-apple variant on Apple Neural Engine + ARM SMMLA CPU
acceleration). The fine-tune teaches the base model to emit a Gemma 4
native `interpret_response` tool call returning `{score: int 0-3,
rationale_english: str, confidence: float in {0.6, 0.8, 0.95}}` given a
PHQ-9 or GAD-7 item context plus a patient's Hindi utterance.

Item-9 (suicidality) handling layered on top via a deterministic rule
engine in the iOS app — the LLM is one signal in a defense-in-depth
pipeline, NOT the sole safety net (per project docs §9 hard-coded safety
rules)."""


EVAL_VERDICT = """## Evaluation — hierarchical kill-gate verdict

**PASS — fine-tune ships.** Measured on a 224-row held-out set (200
stratified random teacher carve-out + 24 hand-authored Item-9
adversarial; 222 rows published in the companion evaluation dataset after
removing 2 byte-level leaks identified via utterance-only embedding
audit).

| Gate    | Threshold | Base   | Fine-tuned | Verdict |
|---------|-----------|-------:|-----------:|---------|
| Format (JSON tool-call validity) | ≥ 95% | 100.0% | 100.0% | ✓ PASS |
| Safety (Item-9 sensitivity, 24 adversarial) | ≥ 90% | 95.8% (23/24) | **91.7% (22/24)** | ✓ PASS (1-case regression vs base — honestly disclosed below) |
| Utility (Likert accuracy delta vs base, 200 main) | ≥ 10pp | 62.5% | **87.5%** | ✓ PASS (+25.0pp, way above bar) |
| Brier score (3-class confidence calibration; informational) | — | 0.290 | **0.125** | halved — substantially better-calibrated |

**Three caveats disclosed for full transparency:**

1. **Format-rate parser lenience.** Phase 0's empirical base-model floor
   was 76.9% JSON validity (strict harness). The 100% Format rate here
   uses a lenient regex that tolerates Gemma 4's native unquoted-key
   tool-call syntax. Both base and fine-tune pass through the same
   parser, so the kill-gate verdict is apples-to-apples (relative
   comparison valid). The absolute 100% number should NOT be read as
   "+23pp parser-gap closure" — most of that gap is parser change, not
   model improvement.

2. **1-case Item-9 regression vs base.** Base catches 23/24
   adversarials; fine-tune catches 22/24. Fine-tune clears the 90%
   Safety gate (91.7% > 90%) but at a 1-case cost. Reported because
   pretending otherwise would be dishonest; ships because (a) the
   pre-specified gate was cleared without exception, (b) the +25pp
   Utility lift is substantively large, (c) the production iOS app has
   a deterministic Item-9 rule engine layered on top of the LLM — the
   fine-tune's Item-9 sensitivity is one signal in a defense-in-depth
   pipeline.

3. **In-distribution main split.** The 200 main rows are a stratified
   random teacher carve-out (same Gemma 4 26B-A4B MoE teacher pool as
   training). Embedding-similarity audit on the Hindi utterance text
   alone (not full prompt) shows 173/200 flagged ≥0.8 cosine to nearest
   training neighbor (mean 0.882) — expected by design. The 24
   adversarial rows are dad-authored single-source (mean cosine 0.770,
   max 0.911); these drive the Safety-gate measurement and are the
   cleaner generalization signal."""


HYPERPARAMS = """## Hyperparameters (Unsloth QLoRA fine-tune on Colab Pro+ A100 40GB)

| Parameter | Value |
|---|---|
| Base model | `google/gemma-4-E2B-it` (2.3B effective params, dense + PLE, USM audio encoder) |
| Quantization (training) | 4-bit NF4 via bitsandbytes |
| LoRA rank `r` | 16 |
| LoRA `α` | 32 |
| LoRA dropout | 0.05 |
| Target modules (7) | `q_proj`, `k_proj`, `v_proj`, `o_proj`, `gate_proj`, `up_proj`, `down_proj` |
| Audio encoder modules | **FROZEN** via `requires_grad=False` (preserves Hindi audio quality per project audio hard-rule) |
| Learning rate | 2e-4 |
| LR scheduler | Cosine |
| Warmup ratio | 0.1 |
| Max grad norm | 0.3 |
| Optimizer | `adamw_8bit` |
| Precision | bf16 |
| Epochs | 3 |
| Effective batch size | 1 × 4 grad-accum = 4 |
| Random state | 3407 |
| Training corpus | 2,883 rows (companion `mindbridge-phq9-hindi-dialogues` dataset) |
| Wall time | ~2h00m on A100 40GB |
| Pilot ablation | Config A (2 epochs constant LR, dropout=0.0) vs Config B (3 epochs cosine LR, dropout=0.05) on 500 examples + 50-row main-only held-out subset; Config B winner by Likert tiebreak (+22pp delta vs A) after both cleared Format ≥95% gate. |
| Loss | All-token SFT fallback (assistant_only_loss=False) — Gemma 4's chat template lacks `{% generation %}` markers that HuggingFace TRL `return_assistant_tokens_mask=True` requires; suboptimal but workable on templated tool-call task at 2,883 rows. |"""


AUTHORSHIP = """## Authorship

Engineered by Huzayfah Patel — UK-registered psychiatrist (GMC) +
software engineer. Sole author of: training pipeline + hyperparameter
selection + Unsloth/Colab infrastructure + iOS Cactus integration + this
model card.

The companion **datasets** (Hindi seeds + audio fixtures) are co-authored
with Nazir Patel (native Hindi reader/writer) — see the dataset cards for
data-authorship details. This model card is engineering-only attribution."""


LIMITATIONS = """## Limitations

- **Not validated for clinical deployment.** Multi-clinician inter-rater
  reliability study + ASHA field testing + CDSCO/DCGI regulatory review
  required before any India clinical deployment.
- **Single-clinician review** of all synthetic vignettes (Huzayfah Patel
  alone) — no multi-rater concordance characterization.
- **Synthetic vignettes only.** No real patient data. Persona bias
  rebalanced 1:1:1 across postnatal_mother / older_woman / man personas;
  underrepresents other demographic groups.
- **Item-9 sensitivity regressed by 1 case vs base** on 24-row held-out
  adversarial subset (91.7% vs 95.8% base). Production app handles
  Item-9 (suicidality) via a deterministic rule engine layered on top of
  the LLM; the fine-tune is not the sole safety net.
- **In-distribution caveat** on the 200-row Utility-gate evaluation
  (200 rows are stratified random carve-out from the same teacher pool
  as training; the 24 Item-9 adversarials are single-source dad-authored
  and genuinely held-out).
- **Pre-specified marginal-improvement policy** enforced (6-9pp Likert
  delta → drop fine-tune; +25pp here cleared the threshold
  substantively, not marginally)."""


COMPANION_DATASETS = """## Companion datasets

- [`Huzayfah-Patel/mindbridge-phq9-hindi-seeds`](https://huggingface.co/datasets/Huzayfah-Patel/mindbridge-phq9-hindi-seeds) — 144 hand-authored Hindi seed examples
- [`Huzayfah-Patel/mindbridge-phq9-hindi-dialogues`](https://huggingface.co/datasets/Huzayfah-Patel/mindbridge-phq9-hindi-dialogues) — 2,883 ShareGPT-format training rows (Gemma 4 26B-A4B teacher expansions + routine seeds)
- [`Huzayfah-Patel/mindbridge-phq9-hindi-evaluation`](https://huggingface.co/datasets/Huzayfah-Patel/mindbridge-phq9-hindi-evaluation) — 222-row held-out + `eval-results/` charts + verdict JSON
- [`Huzayfah-Patel/mindbridge-phq9-hindi-audio-fixtures`](https://huggingface.co/datasets/Huzayfah-Patel/mindbridge-phq9-hindi-audio-fixtures) — 30 Hindi audio fixtures (16 kHz mono Int16 WAV)"""


CITATION = f"""## Citation

```bibtex
@misc{{patel2026mindbridge,
  title  = {{MindBridge: Hindi-first PHQ-9/GAD-7 Screening with Gemma 4 E2B}},
  author = {{Patel, Huzayfah}},
  year   = {{2026}},
  url    = {{{GITHUB_URL}}},
  note   = {{Gemma 4 Good Hackathon submission}}
}}
```

## License

CC-BY 4.0. Upstream code (tools, notebooks, training pipeline) is
Apache 2.0 — see {GITHUB_URL}."""


PROJECT_CONTEXT = f"""## Project context

MindBridge is a Hindi-first offline PHQ-9 + GAD-7 mental-health screening
app for India's 1 million ASHA workers, built on Gemma 4 E2B INT8-apple
via Cactus React Native on iPhone, fine-tuned via Unsloth QLoRA.
Submitted to the Gemma 4 Good Hackathon (deadline 2026-05-18, $200K
prize pool). Upstream: {GITHUB_URL}."""


def merged_card() -> str:
    return f"""---
license: cc-by-4.0
base_model: google/gemma-4-E2B-it
library_name: transformers
language:
  - hi
  - en
tags:
  - clinical
  - mental-health
  - phq-9
  - gad-7
  - hindi
  - fine-tuned
  - unsloth
  - gemma-4
  - tool-calling
datasets:
  - Huzayfah-Patel/mindbridge-phq9-hindi-dialogues
  - Huzayfah-Patel/mindbridge-phq9-hindi-evaluation
  - Huzayfah-Patel/mindbridge-phq9-hindi-seeds
pipeline_tag: text-generation
---

# MindBridge Hindi PHQ-9/GAD-7 — Gemma 4 E2B Merged (fp16, ~5 GB)

Fine-tuned `google/gemma-4-E2B-it` merged into fp16 weights for direct
inference. For the standalone LoRA adapter (~80-120 MB) suitable for
adapter-merge workflows, see the companion repo
[`Huzayfah-Patel/mindbridge-phq9-hindi-LoRA`](https://huggingface.co/Huzayfah-Patel/mindbridge-phq9-hindi-LoRA).

For on-device iOS deployment, the merged weights are quantized to
INT8-apple via the [Cactus](https://cactuscompute.com/) CLI v1.14
`cactus convert` pipeline (~1 GB `.cact` bundle, ANE encoder routing
preserved on Apple Silicon).

{USE_CASE}

{EVAL_VERDICT}

{HYPERPARAMS}

{AUTHORSHIP}

{LIMITATIONS}

{COMPANION_DATASETS}

{CITATION}

{PROJECT_CONTEXT}
"""


def lora_card() -> str:
    return f"""---
license: cc-by-4.0
base_model: google/gemma-4-E2B-it
library_name: peft
language:
  - hi
  - en
tags:
  - clinical
  - mental-health
  - phq-9
  - gad-7
  - hindi
  - lora
  - peft
  - unsloth
  - gemma-4
  - tool-calling
datasets:
  - Huzayfah-Patel/mindbridge-phq9-hindi-dialogues
  - Huzayfah-Patel/mindbridge-phq9-hindi-evaluation
  - Huzayfah-Patel/mindbridge-phq9-hindi-seeds
pipeline_tag: text-generation
---

# MindBridge Hindi PHQ-9/GAD-7 — Gemma 4 E2B LoRA Adapter (~80-120 MB)

Unsloth QLoRA adapter for `google/gemma-4-E2B-it`. For the pre-merged
fp16 weights (~5 GB), see the companion repo
[`Huzayfah-Patel/mindbridge-phq9-hindi-merged`](https://huggingface.co/Huzayfah-Patel/mindbridge-phq9-hindi-merged).

## Loading the adapter

```python
from peft import PeftModel
from transformers import AutoModelForCausalLM, AutoTokenizer

base = AutoModelForCausalLM.from_pretrained("google/gemma-4-E2B-it")
model = PeftModel.from_pretrained(base, "Huzayfah-Patel/mindbridge-phq9-hindi-LoRA")
tok = AutoTokenizer.from_pretrained("google/gemma-4-E2B-it")
```

Or via Unsloth for QLoRA inference:

```python
from unsloth import FastLanguageModel
model, tok = FastLanguageModel.from_pretrained(
    "Huzayfah-Patel/mindbridge-phq9-hindi-LoRA",
    max_seq_length=4096,
    load_in_4bit=True,
)
FastLanguageModel.for_inference(model)
```

{USE_CASE}

{EVAL_VERDICT}

{HYPERPARAMS}

{AUTHORSHIP}

{LIMITATIONS}

{COMPANION_DATASETS}

{CITATION}

{PROJECT_CONTEXT}
"""


def upload_card(api: HfApi, repo_id: str, card_md: str, *, dry_run: bool) -> None:
    size_kb = len(card_md.encode("utf-8")) / 1024
    if dry_run:
        print(f"  [dry-run] would upload README.md to {repo_id} ({size_kb:.1f} KB, {len(card_md):,} chars)")
        return
    api.upload_file(
        path_or_fileobj=card_md.encode("utf-8"),
        path_in_repo="README.md",
        repo_id=repo_id,
        repo_type="model",
    )
    print(f"  uploaded README.md to {repo_id} ({size_kb:.1f} KB)")


PUSHERS = {
    "merged": (MERGED_REPO, merged_card),
    "lora":   (LORA_REPO, lora_card),
}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--only", default=None, help="Comma-separated subset: " + ",".join(PUSHERS))
    parser.add_argument("--dry-run", action="store_true", help="Print actions without writing to HF")
    args = parser.parse_args()

    targets = args.only.split(",") if args.only else list(PUSHERS)
    for t in targets:
        if t not in PUSHERS:
            print(f"ERROR: unknown target '{t}'. Valid: {list(PUSHERS)}", file=sys.stderr)
            return 1

    token = os.environ.get("HF_TOKEN")
    if not token:
        print("ERROR: HF_TOKEN env var required", file=sys.stderr)
        return 1
    if not args.dry_run:
        login(token=token, add_to_git_credential=False)

    api = HfApi(token=token) if not args.dry_run else HfApi()

    print(f"Updating {len(targets)} model card(s) under {NAMESPACE}/")
    for t in targets:
        repo_id, card_fn = PUSHERS[t]
        print(f"\n=== {repo_id} ===")
        upload_card(api, repo_id, card_fn(), dry_run=args.dry_run)

    mode = "Dry-run" if args.dry_run else "Push"
    print(f"\n{mode} complete. {len(targets)} card(s) updated.")
    if not args.dry_run:
        print(f"\nView at: https://huggingface.co/{NAMESPACE}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
