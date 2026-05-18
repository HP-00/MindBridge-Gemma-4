"""Test that committed 01_data_generation notebook matches the generator output.

Mirrors HP-00 sync-test pattern: imports the generator as a Python module via
importlib.util.spec_from_file_location (skipping the __main__ guard), calls
render_notebook_text(), and asserts equal to the disk file. Faster than
shelling out to --check; gives full pytest assertion context.
"""

import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GENERATOR = ROOT / "scripts" / "_generate_01_data_generation_notebook.py"
NOTEBOOK = ROOT / "notebooks" / "01_data_generation.ipynb"


def _load_generator():
    spec = importlib.util.spec_from_file_location(
        "_generate_01_data_generation_notebook", GENERATOR
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_01_data_generation_notebook_in_sync_with_generator():
    gen = _load_generator()
    expected = gen.render_notebook_text()
    actual = NOTEBOOK.read_text(encoding="utf-8")
    assert actual == expected, (
        "01_data_generation notebook is out of sync with its generator. "
        "Run: python3 scripts/_generate_01_data_generation_notebook.py"
    )
