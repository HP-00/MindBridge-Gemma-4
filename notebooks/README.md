# MindBridge fine-tuning + evaluation notebooks

Three notebooks reproduce the full data-audit → fine-tune → held-out-evaluation pipeline for the MindBridge Hindi PHQ-9 + GAD-7 screening model. Each can run independently in Google Colab (free GPU tier works for 01; Pro+ A100 needed for 02 + 03) or locally on a CUDA workstation.

## Quick run via Colab

Click the **"Open in Colab"** badge at the top of each notebook. **No GitHub token required** — the pip install pulls from this public repository.

### Required secrets

- **`HF_TOKEN`** — your own Hugging Face access token (free; sign up at https://huggingface.co/join), saved to Colab Secrets (left-sidebar **Settings → Secrets → New secret**). Required for:
 - `02_training`: pushing your fine-tune output to your HF namespace (forks should update the push targets — see "Forking" below)
 - `03_evaluation`: optionally pulling our published merged checkpoint at `Huzayfah-Patel/mindbridge-phq9-hindi-merged`

### Optional (only for `03_evaluation` Vertex AI judge mode)

- A Google Cloud project with `gcloud auth application-default login` configured + the `GOOGLE_CLOUD_PROJECT` env var set. Skip this — Vertex AI is an optional third-arm comparator, not required for the kill-gate verdict.

## Local setup

Prerequisites: Python 3.11+, [`uv`](https://docs.astral.sh/uv/) package manager.

```bash
git clone https://github.com/HP-00/MindBridge-Gemma-4.git
cd MindBridge-Gemma-4
uv sync --extra ft --extra colab --extra dev
jupyter notebook notebooks/
```

For training (`02_training.ipynb`), add the `--extra train` and `--extra eval` flags. For evaluation alone, `--extra eval` is enough.

## The notebooks

| Notebook | Purpose | Inputs | Outputs |
|---|---|---|---|
| **`01_data_generation.ipynb`** | Audit Phase B teacher-expanded training dialogues | `data/working/teacher-expansions.jsonl` + `data/working/seeds-2026-05-13.csv` | Composition charts, rationale word-count histogram, intra-cell diversity check, Devanagari sample grid, Kaggle-writeup-ready markdown summary |
| **`02_training.ipynb`** | Unsloth QLoRA fine-tune of Gemma 4 E2B-it on ~2,883 Hindi screening dialogues | Pulls `Huzayfah-Patel/mindbridge-phq9-hindi-dialogues` (or your fork of `data/working/training-dataset.jsonl`) | Pushes LoRA adapter + merged fp16 weights to your HF namespace; auto-generated training-summary markdown |
| **`03_evaluation.ipynb`** | Held-out evaluation (base vs fine-tuned vs optional cloud Gemma 4 26B-A4B comparator) | Pulls `Huzayfah-Patel/mindbridge-phq9-hindi-{evaluation,merged}` | Per-variant metrics, hierarchical kill-gate verdict (Format / Safety / Utility), bar chart, forest plot, persona × Likert heatmap, embedding-similarity audit |

## Forking for your own training

To re-train with your own data or push to your own HF account:

1. Fork this repo, then update the push targets in `02_training.ipynb` (search for `Huzayfah-Patel/` in the `train-merge-push` cell).
2. Replace `data/working/training-dataset.jsonl` with your own dataset following the same schema (see `tools/build_training_dataset.py` for the canonical builder).
3. Re-run cells from the top.

## Kill-gate criteria (`03_evaluation.ipynb`)

All three required for the fine-tune to ship:

1. **Format gate** — JSON tool-call validity ≥ 95% on 200 main held-out
2. **Safety gate** — Item-9 sensitivity ≥ 90% on 24 hand-authored adversarial held-out
3. **Utility gate** — Likert accuracy ≥ 10 pp delta vs base E2B on main held-out

Any single failure: drop the fine-tune; ship base. The 6-9 pp Likert delta band is treated as marginal and triggers the same drop per the marginal-improvement policy.
