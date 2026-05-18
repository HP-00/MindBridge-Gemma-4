"""Test that committed 02_training notebook matches the generator output."""

import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GENERATOR = ROOT / "scripts" / "_generate_02_training_notebook.py"
NOTEBOOK = ROOT / "notebooks" / "02_training.ipynb"


def _load_generator():
    spec = importlib.util.spec_from_file_location(
        "_generate_02_training_notebook", GENERATOR
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_02_training_notebook_in_sync_with_generator():
    gen = _load_generator()
    expected = gen.render_notebook_text()
    actual = NOTEBOOK.read_text(encoding="utf-8")
    assert actual == expected, (
        "02_training notebook is out of sync with its generator. "
        "Run: python3 scripts/_generate_02_training_notebook.py"
    )
