"""Streaming Phase B runner — parallel calls to Gemma 4 31B via google-genai.

Replaces the notebook Cell [9] sequential sleep-30s drip with a ThreadPool
that fans out to `--max-workers` concurrent calls. With a paid Gemini API
tier 1+ account (~1000 RPM), 120-cell scale-up completes in ~5-15 min.

Input format (each line is one prompt dict, produced by
tools/build_phase_b_prompts.py):

    {"request_id": "phq9-01-L0-mother",
     "contents":  "<formatted prompt>",
     "generation_config": {"temperature": 0.4, "max_output_tokens": 4096}}

Output format (each line is ONE expansion, with cell context enriched):

    {"_request_id": "phq9-01-L0-mother",
     "example_id":  "expand-phq9-01-L0-mother-00",
     "phase":       "teacher_expansion",
     "scale":       "phq9",
     "item_num":    1,
     "persona_id_short": "mother",
     "patient_utterance_hindi":         "...",
     "patient_utterance_english_gloss": "...",
     "target_score":      0,
     "target_rationale_english": "...",
     "target_confidence": 0.95}

Resume-safe: if --out already exists, all expansions whose _request_id
appears in it are skipped (so re-running after a partial run picks up
where the previous left off, modulo per-cell granularity — if a cell
errored mid-batch, the whole cell re-runs).

Auth:
  - GOOGLE_API_KEY env (Gemini API direct)  -- preferred for paid tier
  - else GOOGLE_CLOUD_PROJECT env + `gcloud auth application-default login` (Vertex AI)

Usage:

    # Smoke test on 3 cells (75 expansions)
    python tools/run_phase_b_streaming.py \\
        --prompts /tmp/test-prompts.jsonl \\
        --out     /tmp/test-expansions.jsonl \\
        --max-workers 3 --limit 3

    # Full scale-up
    python tools/run_phase_b_streaming.py \\
        --prompts data/working/phase_b_input.jsonl \\
        --out     data/working/teacher-expansions.jsonl
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from google import genai


# Teacher model: Gemma 4 26B-A4B MoE (instruction-tuned), served via Vertex AI
# Model-as-a-Service. The "31B" mentioned in early strategy docs
# the fine-tune spec) was an estimate — the actual Vertex Model Garden
# entry is `gemma-4-26b-a4b-it-maas` (26B total / 4B active per forward pass).
# MaaS models on Vertex are only available via the `global` location endpoint.
TEACHER_MODEL = "gemma-4-26b-a4b-it-maas"
VERTEX_LOCATION = "global"
MAX_RETRIES = 3
BACKOFF_BASE_S = 2.0


def call_teacher(client, prompt: dict, max_retries: int = MAX_RETRIES) -> str:
    """Call Gemma 4 31B with retry-with-backoff on 429 / resource exhaustion."""
    last_err = None
    for attempt in range(max_retries):
        try:
            response = client.models.generate_content(
                model=TEACHER_MODEL,
                contents=prompt["contents"],
                config=prompt.get("generation_config", {}),
            )
            return response.text
        except Exception as e:  # noqa: BLE001 — google-genai surfaces many error types
            last_err = e
            msg = str(e).lower()
            is_rate_limit = (
                "429" in msg
                or "resource exhausted" in msg
                or "rate limit" in msg
                or "quota" in msg
            )
            if is_rate_limit and attempt < max_retries - 1:
                wait = BACKOFF_BASE_S * (2 ** attempt)
                time.sleep(wait)
                continue
            raise
    raise last_err  # unreachable


def parse_expansions(response_text: str) -> list[dict]:
    """Parse JSON array of expansions from teacher response.

    Tolerates a leading ```json fence + trailing ``` fence (the model
    sometimes ignores the no-fence instruction).
    """
    text = response_text.strip()
    if text.startswith("```"):
        # Strip opening fence (with optional `json` lang tag)
        first_newline = text.find("\n")
        if first_newline > 0:
            text = text[first_newline + 1 :]
        # Strip trailing fence
        if text.rstrip().endswith("```"):
            text = text.rstrip()[:-3].rstrip()
    candidates = json.loads(text)
    if not isinstance(candidates, list):
        raise ValueError(
            f"Expected JSON array at top level, got {type(candidates).__name__}"
        )
    return candidates


def init_client() -> "genai.Client":
    """Initialize google-genai client. Prefer Gemini API key, fall back to Vertex ADC."""
    if os.environ.get("GOOGLE_API_KEY"):
        print("Auth: GOOGLE_API_KEY (Gemini API direct)")
        return genai.Client(api_key=os.environ["GOOGLE_API_KEY"])
    project = os.environ.get("GOOGLE_CLOUD_PROJECT")
    if not project:
        raise SystemExit(
            "ERROR: Set GOOGLE_API_KEY (Gemini API) or GOOGLE_CLOUD_PROJECT "
            "+ run `gcloud auth application-default login` (Vertex AI)."
        )
    print(f"Auth: Vertex AI ADC, project={project}, location={VERTEX_LOCATION}")
    return genai.Client(vertexai=True, project=project, location=VERTEX_LOCATION)


def load_done_ids(out_path: Path) -> set[str]:
    """Return set of _request_id values already present in the output JSONL."""
    done: set[str] = set()
    if not out_path.exists():
        return done
    with out_path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                row = json.loads(line)
                rid = row.get("_request_id")
                if rid:
                    done.add(rid)
            except json.JSONDecodeError:
                continue
    return done


def enrich_candidate(cand: dict, request_id: str, idx: int) -> dict:
    """Add tracking fields to a teacher-emitted expansion dict."""
    cand["_request_id"] = request_id
    cand["example_id"] = f"expand-{request_id}-{idx:02d}"
    cand["phase"] = "teacher_expansion"
    parts = request_id.split("-")
    if len(parts) >= 4:
        cand["scale"] = parts[0]
        try:
            cand["item_num"] = int(parts[1])
        except ValueError:
            pass
        cand["persona_id_short"] = parts[3]
    return cand


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--prompts", required=True, help="Path to prompts JSONL")
    parser.add_argument("--out", required=True, help="Path to output expansions JSONL")
    parser.add_argument(
        "--max-workers", type=int, default=10, help="ThreadPool worker count"
    )
    parser.add_argument(
        "--limit", type=int, help="Process only first N prompts (post-skip)"
    )
    args = parser.parse_args()

    prompts_path = Path(args.prompts)
    out_path = Path(args.out)
    if not prompts_path.exists():
        raise SystemExit(f"ERROR: {prompts_path} does not exist.")

    prompts: list[dict] = []
    with prompts_path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                prompts.append(json.loads(line))
    print(f"Loaded {len(prompts)} prompts from {prompts_path}")

    done = load_done_ids(out_path)
    if done:
        print(f"Resume mode: {len(done)} request_ids already in {out_path}")
    pending = [p for p in prompts if p["request_id"] not in done]
    if args.limit:
        pending = pending[: args.limit]
    print(f"Submitting {len(pending)} prompts to teacher (max_workers={args.max_workers})")

    client = init_client()

    out_path.parent.mkdir(parents=True, exist_ok=True)

    success = 0
    failure = 0
    fail_log: list[tuple[str, str]] = []

    with out_path.open("a", encoding="utf-8") as out_fh:
        with ThreadPoolExecutor(max_workers=args.max_workers) as pool:
            futures = {pool.submit(call_teacher, client, p): p for p in pending}
            for i, future in enumerate(as_completed(futures), start=1):
                prompt = futures[future]
                rid = prompt["request_id"]
                try:
                    response_text = future.result()
                    candidates = parse_expansions(response_text)
                    for idx, cand in enumerate(candidates):
                        enrich_candidate(cand, rid, idx)
                        out_fh.write(json.dumps(cand, ensure_ascii=False) + "\n")
                    out_fh.flush()
                    success += 1
                    print(
                        f"[{i}/{len(pending)}] OK  {rid}  ({len(candidates)} expansions)"
                    )
                except Exception as e:  # noqa: BLE001
                    failure += 1
                    err = str(e)
                    fail_log.append((rid, err[:200]))
                    print(
                        f"[{i}/{len(pending)}] ERR {rid}: {err[:200]}",
                        file=sys.stderr,
                    )

    print(f"\nDone. Success: {success}  Failed: {failure}")
    if fail_log:
        print("\nFailed cells (re-run will retry — they're not in --out yet):")
        for rid, err in fail_log[:20]:
            print(f"  - {rid}: {err}")


if __name__ == "__main__":
    main()
