"""Test that committed 03_evaluation notebook matches the generator output."""

import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GENERATOR = ROOT / "scripts" / "_generate_03_evaluation_notebook.py"
NOTEBOOK = ROOT / "notebooks" / "03_evaluation.ipynb"


def _load_generator():
    spec = importlib.util.spec_from_file_location(
        "_generate_03_evaluation_notebook", GENERATOR
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_03_evaluation_notebook_in_sync_with_generator():
    gen = _load_generator()
    expected = gen.render_notebook_text()
    actual = NOTEBOOK.read_text(encoding="utf-8")
    assert actual == expected, (
        "03_evaluation notebook is out of sync with its generator. "
        "Run: python3 scripts/_generate_03_evaluation_notebook.py"
    )
