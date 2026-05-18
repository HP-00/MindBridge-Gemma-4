"""Vertex AI batch prediction wrapper for Phase B teacher expansion.

Replaces sequential AI Studio Python SDK calls with a single Vertex AI batch job:
- Constructs JSONL of ~120 prompts (one per cell)
- Uploads to GCS
- Submits batch prediction targeting Gemma 4 31B
- Polls until completion (~6-12 hr typical)
- Downloads candidate JSONL for Argilla ingest

Per internal planning notes: 2026-05-12 PM
adoption replaces AI Studio 2 RPM/50 RPD drip with overnight autonomous batch.

Setup prerequisite (one-time, in user's terminal — NOT this script):
    gcloud auth application-default login
    gcloud config set project <YOUR_PROJECT_ID>
    gcloud services enable aiplatform.googleapis.com
    gsutil mb -l us-central1 gs://mindbridge-ft-<YOUR_PROJECT_ID>/

SDK: google-genai (new unified SDK; replaces deprecated google-generativeai +
google-cloud-aiplatform GenAI module sunsetting June 24, 2026).

Used by: notebooks/01_data_generation.ipynb Phase B cells.
"""

from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Any

from google import genai
from google.cloud import storage

TEACHER_MODEL = "models/gemma-4-31b-it"
REGION = "us-central1"


def build_batch_jsonl(prompts: list[dict[str, Any]], output_path: Path) -> Path:
    """Write prompts as Vertex AI batch input JSONL.

    Each prompt dict must include:
        - request_id (string) — unique, used to map outputs back to cells
        - contents (string) — the actual prompt to send to Gemma 4 31B
        - generation_config (dict, optional) — temperature, max_output_tokens, etc.
    """
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8") as fh:
        for prompt in prompts:
            row = {
                "request": {
                    "contents": [{"role": "user", "parts": [{"text": prompt["contents"]}]}],
                    "generation_config": prompt.get("generation_config", {"temperature": 0.7, "max_output_tokens": 2048}),
                },
                "request_id": prompt["request_id"],
            }
            fh.write(json.dumps(row, ensure_ascii=False) + "\n")
    return output_path


def upload_to_gcs(local_path: Path, bucket_name: str, blob_name: str) -> str:
    """Upload a local file to GCS. Returns gs:// URI."""
    client = storage.Client()
    bucket = client.bucket(bucket_name)
    blob = bucket.blob(blob_name)
    blob.upload_from_filename(str(local_path))
    return f"gs://{bucket_name}/{blob_name}"


def submit_batch_job(
    input_gcs_uri: str,
    output_gcs_prefix: str,
    model: str = TEACHER_MODEL,
    project: str | None = None,
) -> str:
    """Submit a Vertex AI batch prediction job. Returns job resource name.

    Project defaults to GOOGLE_CLOUD_PROJECT env var (set by `gcloud config set project`).
    """
    project = project or os.environ.get("GOOGLE_CLOUD_PROJECT")
    if not project:
        raise RuntimeError("Set GOOGLE_CLOUD_PROJECT env var or pass project=")

    client = genai.Client(vertexai=True, project=project, location=REGION)
    batch_job = client.batches.create(
        model=model,
        src=input_gcs_uri,
        config={
            "dest": output_gcs_prefix,
            "display_name": "mindbridge-phase-b-teacher-expansion",
        },
    )
    print(f"Submitted batch job: {batch_job.name}")
    print(f"State: {batch_job.state}")
    return batch_job.name


def poll_until_complete(job_name: str, poll_interval_s: int = 300, max_wait_hr: int = 24) -> dict[str, Any]:
    """Poll batch job status until SUCCEEDED, FAILED, or CANCELLED. Returns job details.

    Default poll every 5 min; max wait 24 hr (Vertex AI batch SLA is next-business-day).
    """
    project = os.environ.get("GOOGLE_CLOUD_PROJECT")
    client = genai.Client(vertexai=True, project=project, location=REGION)

    terminal_states = {"JOB_STATE_SUCCEEDED", "JOB_STATE_FAILED", "JOB_STATE_CANCELLED"}
    max_seconds = max_wait_hr * 3600
    elapsed = 0

    while elapsed < max_seconds:
        job = client.batches.get(name=job_name)
        if job.state in terminal_states:
            print(f"Job {job_name} terminal state: {job.state}")
            return {"state": job.state, "output_uri": getattr(job, "dest", None), "error": getattr(job, "error", None)}
        print(f"[{elapsed//60} min] Job state: {job.state} — waiting...")
        time.sleep(poll_interval_s)
        elapsed += poll_interval_s

    raise TimeoutError(f"Job {job_name} did not complete within {max_wait_hr} hr")


def download_results(gcs_output_uri: str, local_dir: Path) -> list[Path]:
    """Download batch result JSONLs from GCS to local. Returns list of downloaded paths.

    Vertex AI batch writes results as one or more JSONL files under the output prefix.
    """
    local_dir.mkdir(parents=True, exist_ok=True)
    client = storage.Client()

    if not gcs_output_uri.startswith("gs://"):
        raise ValueError(f"Expected gs:// URI, got {gcs_output_uri}")
    path_parts = gcs_output_uri[5:].split("/", 1)
    bucket_name, prefix = path_parts[0], path_parts[1] if len(path_parts) > 1 else ""

    bucket = client.bucket(bucket_name)
    downloaded = []
    for blob in bucket.list_blobs(prefix=prefix):
        if blob.name.endswith(".jsonl"):
            local_path = local_dir / Path(blob.name).name
            blob.download_to_filename(str(local_path))
            downloaded.append(local_path)
            print(f"Downloaded {blob.name} -> {local_path}")
    return downloaded


def run_phase_b_pipeline(
    prompts: list[dict[str, Any]],
    bucket_name: str,
    local_output_dir: Path = Path("data/working"),
) -> Path:
    """End-to-end Phase B pipeline:
      1. Build JSONL of prompts
      2. Upload to GCS
      3. Submit Vertex AI batch
      4. Poll until complete (~6-12 hr)
      5. Download results
      6. Concatenate into single teacher-expansions.jsonl

    Returns path to concatenated output ready for Argilla ingest.
    """
    local_input = local_output_dir / "phase_b_input.jsonl"
    build_batch_jsonl(prompts, local_input)
    print(f"Built {len(prompts)} prompts -> {local_input}")

    input_uri = upload_to_gcs(local_input, bucket_name, "phase_b_input.jsonl")
    output_prefix = f"gs://{bucket_name}/phase_b_output/"

    job_name = submit_batch_job(input_uri, output_prefix)
    result = poll_until_complete(job_name)

    if result["state"] != "JOB_STATE_SUCCEEDED":
        raise RuntimeError(f"Batch job failed: {result.get('error')}")

    output_files = download_results(result["output_uri"], local_output_dir / "phase_b_raw")

    concat_path = local_output_dir / "teacher-expansions.jsonl"
    with concat_path.open("w", encoding="utf-8") as out_fh:
        for f in output_files:
            with f.open(encoding="utf-8") as in_fh:
                for line in in_fh:
                    out_fh.write(line)

    print(f"Phase B complete. {len(output_files)} result files concatenated -> {concat_path}")
    return concat_path
