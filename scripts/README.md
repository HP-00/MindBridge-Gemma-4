# scripts/

Build-time tooling for the MindBridge project. Most users won't need these — the notebooks in `notebooks/` are the primary entry point. Scripts here are for advanced users regenerating artifacts or maintainers re-emitting the notebooks themselves.

## Notebook generators

The three `_generate_*_notebook.py` scripts emit the corresponding `.ipynb` files in `notebooks/` from a single source of truth in Python. Keeping notebook content as Python (rather than editing `.ipynb` JSON directly) prevents JSON-parsing drift and makes diffs reviewable.

| Script | Emits |
|---|---|
| `_generate_01_data_generation_notebook.py` | `notebooks/01_data_generation.ipynb` |
| `_generate_02_training_notebook.py` | `notebooks/02_training.ipynb` |
| `_generate_03_evaluation_notebook.py` | `notebooks/03_evaluation.ipynb` |

To regenerate any notebook after editing its generator:

```bash
# From repo root
python3 scripts/_generate_01_data_generation_notebook.py
```

The pytest sync checks in `tests/` will fail if a notebook drifts from its generator.

## `generate-app-icon.ts`

TypeScript script that emits the iOS app icon PNG variants + LaunchScreen storyboard from the `मनसेतु` wordmark. Run only if you need to re-export icons (e.g., after a brand-color change).

Requires `tsx` (declared in `app/devDependencies`):

```bash
cd app && npx tsx ../scripts/generate-app-icon.ts
```

Output lands in `app/ios/MindBridge/Assets.xcassets/AppIcon.appiconset/`.

## What's not in this repo

The bundled Lakshmi vignette WAVs + consent audio WAV ship in `app/ios/MindBridge/lakshmi-audio/` + `app/ios/MindBridge/consent-audio/` respectively. Original TTS generation scripts (which required Google Cloud TTS authentication) are not included in the public repo — the audio outputs themselves are sufficient for app builds. To re-generate with different voices or content, fork the repo and write your own TTS pipeline against the bundled WAV format (16 kHz mono LINEAR16, 16-bit signed PCM little-endian, canonical 44-byte RIFF/WAVE headers).
