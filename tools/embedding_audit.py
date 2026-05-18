"""Training↔held-out embedding-similarity audit.

Post-Phase-D, compute cosine similarity between every held-out example and every
training example. Require max cosine training↔held-out < 0.8 per held-out row.
Re-author flagged held-out cases (~10-20 expected) before final eval.

Rationale: training (~3,050) and held-out (220) both came from the same 150-seed
pool via MMR-diversified teacher expansion. Lexical near-duplicates may exist.
Standard 2026 SOTA per arXiv 2604.10965 (bioLeak) + arXiv 2603.10742 (Grammar of
ML Workflows).

Used by: notebooks/03_evaluation.ipynb (pre-evaluation gate).
"""

from __future__ import annotations

import numpy as np
from sentence_transformers import SentenceTransformer
from sklearn.metrics.pairwise import cosine_distances

EMBEDDING_MODEL = "sentence-transformers/paraphrase-multilingual-mpnet-base-v2"


def audit_held_out_leakage(
    training_texts: list[str],
    held_out_texts: list[str],
    held_out_ids: list[str],
    threshold: float = 0.80,
) -> tuple[list[tuple[str, float, str]], dict[str, float]]:
    """Compute max cosine similarity between each held-out example and any training
    example. Flag held-out rows with max similarity >= threshold for re-authoring.

    Returns:
        flagged: list of (held_out_id, max_cosine, closest_training_text) for rows
                 needing re-authoring (max cosine >= threshold)
        all_max: dict of {held_out_id: max_cosine_seen} for the full audit report
    """
    assert len(held_out_texts) == len(held_out_ids), "ids and texts misaligned"

    model = SentenceTransformer(EMBEDDING_MODEL)
    print(f"Embedding {len(training_texts)} training texts...")
    train_emb = model.encode(training_texts, convert_to_numpy=True, show_progress_bar=True)
    print(f"Embedding {len(held_out_texts)} held-out texts...")
    held_out_emb = model.encode(held_out_texts, convert_to_numpy=True, show_progress_bar=True)

    print("Computing pairwise cosine similarity...")
    sim_matrix = 1.0 - cosine_distances(held_out_emb, train_emb)
    max_per_held_out = np.max(sim_matrix, axis=1)
    argmax_per_held_out = np.argmax(sim_matrix, axis=1)

    flagged: list[tuple[str, float, str]] = []
    all_max: dict[str, float] = {}
    for i, ho_id in enumerate(held_out_ids):
        max_sim = float(max_per_held_out[i])
        all_max[ho_id] = max_sim
        if max_sim >= threshold:
            closest_training = training_texts[int(argmax_per_held_out[i])]
            flagged.append((ho_id, max_sim, closest_training))

    print(f"\nAudit summary (threshold={threshold}):")
    print(f"  Held-out total: {len(held_out_texts)}")
    print(f"  Flagged for re-authoring: {len(flagged)}")
    print(f"  Max similarity distribution: min={min(all_max.values()):.3f} / mean={sum(all_max.values())/len(all_max):.3f} / max={max(all_max.values()):.3f}")

    return flagged, all_max
