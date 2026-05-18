"""MMR-based diversity reranking for in-context seed selection during teacher expansion.

For each Phase B teacher generation call to a (item × Likert × persona) cell, we pick
5-8 in-context seeds from the 150-seed pool. Random selection produces 5.6% mode
collapse on output diversity (arXiv 2604.07147); MMR reranking eliminates this and
adds +2-5% downstream Likert accuracy (arXiv 2505.01842).

Reference pattern validated 2026-05-12 via Agent X re-research pass.
Embedding model: sentence-transformers/paraphrase-multilingual-mpnet-base-v2
(supports Hindi+English code-switching).

Used by: notebooks/01_data_generation.ipynb (Phase B teacher expansion loop).
"""

from __future__ import annotations

import numpy as np
from sentence_transformers import SentenceTransformer
from sklearn.metrics.pairwise import cosine_distances

EMBEDDING_MODEL = "sentence-transformers/paraphrase-multilingual-mpnet-base-v2"


class MMRSeedSelector:
    """Caches a single embedding pass over the 150-seed pool, then MMR-reranks
    per-cell with cheap lookups.

    Usage:
        selector = MMRSeedSelector(all_seed_texts)
        for cell in generation_cells:
            cell_seeds = filter_seeds_for_cell(cell, all_seed_metadata)
            picks = selector.rerank(
                candidates=cell_seeds,
                query=f"item={cell.item} likert={cell.likert} persona={cell.persona}",
                k=7,
                lambda_val=0.65,
            )
            # picks is a list of seed texts ready to format into the teacher prompt
    """

    def __init__(self, all_seeds: list[str]) -> None:
        self._model = SentenceTransformer(EMBEDDING_MODEL)
        self._all_seeds = all_seeds
        self._all_emb = self._model.encode(all_seeds, convert_to_numpy=True, show_progress_bar=True)
        self._index_by_text: dict[str, int] = {t: i for i, t in enumerate(all_seeds)}

    def rerank(
        self,
        candidates: list[str],
        query: str,
        k: int = 7,
        lambda_val: float = 0.65,
    ) -> list[str]:
        """Returns top-k candidates by MMR score: λ·relevance − (1−λ)·max_inter_similarity.

        Higher λ favors relevance to query; lower λ favors diversity among picks.
        λ=0.65 balances both per Agent B research.
        """
        if not candidates:
            return []
        if len(candidates) <= k:
            return list(candidates)

        cand_indices = [self._index_by_text[c] for c in candidates if c in self._index_by_text]
        cand_emb = self._all_emb[cand_indices]
        query_emb = self._model.encode([query], convert_to_numpy=True)[0]
        relevance = 1.0 - cosine_distances([query_emb], cand_emb)[0]

        selected: list[int] = []
        remaining = list(range(len(candidates)))

        for _ in range(k):
            best_idx, best_score = -1, -float("inf")
            for idx in remaining:
                diversity_penalty = 0.0
                if selected:
                    sel_emb = cand_emb[selected]
                    sim_to_sel = 1.0 - cosine_distances([cand_emb[idx]], sel_emb)[0]
                    diversity_penalty = float(np.max(sim_to_sel))
                mmr = lambda_val * float(relevance[idx]) - (1.0 - lambda_val) * diversity_penalty
                if mmr > best_score:
                    best_idx, best_score = idx, mmr
            selected.append(best_idx)
            remaining.remove(best_idx)

        return [candidates[i] for i in selected]


_AUDIT_MODEL_CACHE: dict[str, "SentenceTransformer"] = {}


def duplicate_audit(
    seeds: list[str],
    threshold: float = 0.80,
    device: str = "cpu",
) -> list[tuple[int, int, float]]:
    """One-shot duplicate detection across the seed pool.

    Returns list of (i, j, cosine_similarity) for pairs above threshold.

    `device` defaults to "cpu" so notebook callers iterating over hundreds of
    cells (e.g. notebooks/01_data_generation.ipynb mb-intra-cell-div) don't
    accumulate MPS / CUDA memory pressure across calls. The model is
    cached per-device so repeated calls reuse a single SentenceTransformer
    instance (270MB model load otherwise repeated each call).
    """
    if device not in _AUDIT_MODEL_CACHE:
        _AUDIT_MODEL_CACHE[device] = SentenceTransformer(
            EMBEDDING_MODEL, device=device
        )
    model = _AUDIT_MODEL_CACHE[device]
    emb = model.encode(seeds, convert_to_numpy=True)
    sim_matrix = 1.0 - cosine_distances(emb, emb)
    pairs = []
    for i in range(len(seeds)):
        for j in range(i + 1, len(seeds)):
            if sim_matrix[i, j] >= threshold:
                pairs.append((i, j, float(sim_matrix[i, j])))
    return pairs
