# Assessment 05 — Python Clinical Data Processing

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## Scope & Implementation
- **Service location:** `apps/analytics/` (Python 3.11, Pydantic v2, `zoneinfo` with `tzdata`).
- **Datasets:** Synthetic datasets in `apps/analytics/datasets/synthetic_appointments.csv` and `synthetic_lab_results.csv`.
- **Core processing (`apps/analytics/app/services/processing.py`):**
  - Appointment CSV/JSON validation: `ZoneInfo("Asia/Kolkata")` default timezone normalization to UTC, `end_at > start_at` validation, deduplication by `appointment_id`, rejection tracking for invalid timestamps/ranges/statuses, and zero-denominator-safe completion/no-show/cancellation rates.
  - Lab result processing: unit compatibility normalization (`g/dL` to `g/L`, `mmol/L` to `mg/dL` for glucose), invalid unit/value rejection, abnormal/critical/normal summary counts.
- **CLI & Benchmark:**
  - `apps/analytics/scripts/process_datasets.py` -> outputs `evidence/phase-03/python-sample-report.json`.
  - `apps/analytics/scripts/benchmark.py` -> benchmarks 100 / 1,000 / 10,000 synthetic records (`evidence/phase-03/python-benchmark.json`).
- **Tests:** `apps/analytics/tests/test_processing_and_analytics.py` (`pytest` — 5/5 passed).
