"""OIWER (Orthographically-Informed WER) audio quality benchmark.

Wraps AI4Bharat OIWER (arXiv 2603.00941, 2025). Hindi-aware metric that accounts for
Devanagari spelling variations — standard WER inflates by 6.3 points on Hindi.

For our use case (audio encoder preservation post-fine-tune): compute OIWER between
base E2B transcription and fine-tuned E2B transcription on the same 20-30 father-
recorded Hindi audio clips. Require fine-tuned OIWER within −2pp absolute of base
OIWER (audio hard rule per the fine-tune spec).

Setup prerequisite (one-time, runs in user's terminal — NOT this script):
    git clone https://github.com/AI4Bharat/OIWER-Orthographically-Informed-Benchmarking-for-ASR.git
    cd OIWER-Orthographically-Informed-Benchmarking-for-ASR

Used by: notebooks/03_evaluation.ipynb (post-deployment audio verification).
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

OIWER_REPO_DIR = Path.home() / "OIWER-Orthographically-Informed-Benchmarking-for-ASR"


def compute_oiwer_batch(transcripts: list[tuple[str, str, str]]) -> dict[str, float]:
    """Compute OIWER for a batch of (clip_id, reference, hypothesis) transcripts.

    Reference is the verbatim Hindi from data/references/audio-fixture-script.md.
    Hypothesis is the model's transcription of the audio fixture clip.

    Returns dict of {clip_id: oiwer_score}.
    """
    if not OIWER_REPO_DIR.exists():
        raise RuntimeError(
            f"OIWER repo not cloned at {OIWER_REPO_DIR}. Run:\n"
            "  git clone https://github.com/AI4Bharat/OIWER-Orthographically-Informed-Benchmarking-for-ASR.git ~/\n"
        )

    manifest_path = Path("data/working/oiwer-manifest.jsonl")
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    with manifest_path.open("w", encoding="utf-8") as fh:
        for clip_id, reference, hypothesis in transcripts:
            fh.write(json.dumps({"id": clip_id, "reference": reference, "hypothesis": hypothesis}, ensure_ascii=False) + "\n")

    output_path = Path("data/working/oiwer-results.csv")
    result = subprocess.run(
        [
            sys.executable,
            str(OIWER_REPO_DIR / "calculate_oiwer.py"),
            str(manifest_path),
            str(output_path),
            "hindi",
            "gemma-4-e2b",
            "clinical_hindi_benchmark",
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        print(f"OIWER stderr: {result.stderr}", file=sys.stderr)
        raise RuntimeError(f"OIWER calculation failed with exit code {result.returncode}")

    scores: dict[str, float] = {}
    with output_path.open(encoding="utf-8") as fh:
        next(fh)  # skip header
        for line in fh:
            parts = line.strip().split(",")
            if len(parts) >= 2:
                scores[parts[0]] = float(parts[1])
    return scores


def audio_quality_gate(base_oiwer: dict[str, float], finetuned_oiwer: dict[str, float], threshold_pp: float = 2.0) -> tuple[bool, dict[str, float]]:
    """Apply the audio hard rule: fine-tuned within −2pp absolute of base on per-clip basis.

    Returns (gate_passed, per_clip_deltas).

    gate_passed is True only if mean(finetuned_oiwer) - mean(base_oiwer) <= threshold_pp.
    Per-clip deltas are returned for diagnostic reporting in the dataset card.
    """
    base_mean = sum(base_oiwer.values()) / len(base_oiwer)
    ft_mean = sum(finetuned_oiwer.values()) / len(finetuned_oiwer)
    delta = ft_mean - base_mean

    per_clip_deltas = {
        clip_id: finetuned_oiwer.get(clip_id, float("nan")) - base_oiwer.get(clip_id, float("nan"))
        for clip_id in base_oiwer
    }

    passed = delta <= threshold_pp
    print(f"Base OIWER mean: {base_mean:.4f}")
    print(f"Fine-tuned OIWER mean: {ft_mean:.4f}")
    print(f"Delta: {delta:+.4f}pp absolute (threshold: ≤{threshold_pp}pp)")
    print(f"Gate: {'PASS' if passed else 'FAIL'}")

    return passed, per_clip_deltas
