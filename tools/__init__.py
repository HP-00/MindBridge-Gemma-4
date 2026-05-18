"""MindBridge Fine-Tune Track utility tools.

Distributed via PyPI metadata as ``mindbridge-ft``; imported as ``tools`` for
backward compatibility with the existing scaffolding (see
the fine-tuning notebooks for the pipeline narrative).

Modules
-------
vertex_batch_teacher
    Phase B teacher expansion via Vertex AI batch prediction (Gemma 4 31B)
mmr_seed_selection
    MMR-diversified in-context seed selection for teacher prompts
argilla_ingest
    Phase D bulk-review ingestion (Argilla 2.0)
oiwer_eval
    OIWER audio encoder benchmarking (AI4Bharat metric)
embedding_audit
    Training-vs-held-out cosine-similarity audit (cosine < 0.8 enforced)

Install
-------
Local dev::

    pip install -e ".[ft,train,eval,dev]"

Colab::

    %pip install --quiet "git+https://github.com/HP-00/MindBridge-Gemma-4.git#egg=mindbridge-ft[ft,colab]"
"""

__version__ = "0.1.0"
