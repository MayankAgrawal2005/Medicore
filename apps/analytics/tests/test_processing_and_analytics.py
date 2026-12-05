import os
import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app
from app.services.processing import (
    compute_appointment_utilization,
    compute_lab_turnaround,
    compute_population_summary,
    compute_wait_times,
    process_appointments,
    process_laboratory,
)

TEST_TOKEN = "test-internal-analytics-token-32chars"


@pytest.fixture(autouse=True)
def set_test_token(monkeypatch):
    monkeypatch.setenv("INTERNAL_SERVICE_TOKEN", TEST_TOKEN)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


# ============================================================================
# ASSESSMENT 05 — PYTHON CLINICAL DATA PROCESSING TESTS
# ============================================================================


def test_process_appointments_mixed_valid_invalid_duplicates():
    rows = [
        {
            "appointment_id": "A1",
            "provider_id": "P1",
            "department": "Cardiology",
            "start_at": "2026-12-01T09:00:00+05:30",
            "end_at": "2026-12-01T09:30:00+05:30",
            "checked_in_at": "2026-12-01T08:50:00+05:30",
            "encounter_started_at": "2026-12-01T09:05:00+05:30",
            "status": "COMPLETED",
            "timezone": "Asia/Kolkata",
        },
        {
            "appointment_id": "A2",
            "provider_id": "P1",
            "department": "Cardiology",
            "start_at": "2026-12-01T10:00:00Z",
            "end_at": "2026-12-01T10:30:00Z",
            "status": "CANCELLED",
            "timezone": "UTC",
        },
        {
            "appointment_id": "A1",  # duplicate
            "provider_id": "P1",
            "department": "Cardiology",
            "start_at": "2026-12-01T09:00:00Z",
            "end_at": "2026-12-01T09:30:00Z",
            "status": "COMPLETED",
            "timezone": "UTC",
        },
        {
            "appointment_id": "A-BAD-RANGE",
            "provider_id": "P1",
            "department": "Cardiology",
            "start_at": "2026-12-01T11:00:00Z",
            "end_at": "2026-12-01T10:00:00Z",
            "status": "SCHEDULED",
            "timezone": "UTC",
        },
    ]
    report = process_appointments(rows)
    assert report.quality.total_received == 4
    assert report.quality.valid_count == 2
    assert report.quality.rejected_count == 2
    assert report.quality.duplicate_count == 1
    assert report.completion_rate == 50.0
    assert report.cancellation_rate == 50.0
    assert report.wait_time_minutes_mean == 15.0


def test_process_appointments_empty_zero_denominator():
    report = process_appointments([])
    assert report.quality.valid_count == 0
    assert report.denominator_total == 0
    assert report.completion_rate == 0.0
    assert report.wait_time_minutes_mean is None


def test_process_laboratory_unit_conversion_and_rejections():
    rows = [
        {
            "lab_order_id": "L1",
            "test_code": "GLU",
            "result_value": "1200",
            "expected_unit": "mg/dL",
            "reported_unit": "mg/L",  # 1200 mg/L -> 120 mg/dL (abnormal vs 70-100)
            "reference_range": "70-100",
            "ordered_at": "2026-12-01T08:00:00Z",
            "published_at": "2026-12-01T09:00:00Z",
            "status": "COMPLETED",
        },
        {
            "lab_order_id": "L2",
            "test_code": "CBC",
            "result_value": "NaN",  # non-finite rejected
            "expected_unit": "10^9/L",
            "reported_unit": "10^9/L",
            "reference_range": "4.5-11.0",
            "ordered_at": "2026-12-01T08:00:00Z",
            "status": "COMPLETED",
        },
        {
            "lab_order_id": "L3",
            "test_code": "CBC",
            "result_value": "6.5",
            "expected_unit": "10^9/L",
            "reported_unit": "mg/dL",  # incompatible unit rejected
            "reference_range": "4.5-11.0",
            "ordered_at": "2026-12-01T08:00:00Z",
            "status": "COMPLETED",
        },
    ]
    report = process_laboratory(rows)
    assert report.quality.valid_count == 1
    assert report.quality.rejected_count == 2
    assert report.abnormal_count == 1
    assert report.turnaround_minutes_mean == 60.0


# ============================================================================
# ASSESSMENT 06 — FASTAPI ANALYTICS ENDPOINTS & SECURITY TESTS
# ============================================================================


def test_fastapi_health_ready_and_auth_rejection():
    client = TestClient(app)
    assert client.get("/health").status_code == 200
    assert client.get("/ready").status_code == 200

    # Missing/invalid internal token rejected
    unauth = client.post("/api/v1/analytics/wait-times", json={"records": []})
    assert unauth.status_code == 401

    bad = client.post(
        "/api/v1/analytics/wait-times",
        headers={"X-Internal-Service-Token": "wrong-token"},
        json={"records": []},
    )
    assert bad.status_code == 401


def test_fastapi_analytics_endpoints_calculations():
    client = TestClient(app)
    headers = {"X-Internal-Service-Token": TEST_TOKEN}

    util = client.post(
        "/api/v1/analytics/appointment-utilization",
        headers=headers,
        json={
            "records": [
                {"provider_id": "P1", "status": "COMPLETED", "start_at": "2026-12-01T09:00:00Z", "end_at": "2026-12-01T09:30:00Z"},
                {"provider_id": "P1", "status": "CANCELLED", "start_at": "2026-12-01T10:00:00Z", "end_at": "2026-12-01T10:30:00Z"},
            ],
            "capacities": [
                {"provider_id": "P1", "department": "Cardiology", "available_minutes": 120},
                {"provider_id": "P2", "department": "Neurology", "available_minutes": 0},
            ],
        },
    )
    assert util.status_code == 200
    assert util.json()["overall_utilization_rate"] == 25.0

    wt = client.post(
        "/api/v1/analytics/wait-times",
        headers=headers,
        json={
            "records": [
                {"department": "Cardiology", "checked_in_at": "2026-12-01T09:00:00Z", "encounter_started_at": "2026-12-01T09:20:00Z"},
                {"department": "Cardiology", "checked_in_at": "2026-12-01T10:00:00Z", "encounter_started_at": "2026-12-01T09:50:00Z"},  # negative excluded
            ]
        },
    )
    assert wt.status_code == 200
    assert wt.json()["valid_observation_count"] == 1
    assert wt.json()["excluded_missing_or_invalid_count"] == 1
    assert wt.json()["mean_minutes"] == 20.0

    tat = client.post(
        "/api/v1/analytics/lab-turnaround",
        headers=headers,
        json={
            "records": [
                {"test_code": "CBC", "status": "COMPLETED", "ordered_at": "2026-12-01T08:00:00Z", "published_at": "2026-12-01T09:30:00Z"},
                {"test_code": "CBC", "status": "IN_PROGRESS", "ordered_at": "2026-12-01T08:00:00Z"},
            ]
        },
    )
    assert tat.status_code == 200
    assert tat.json()["completed_order_count"] == 1
    assert tat.json()["pending_order_count"] == 1
    assert tat.json()["mean_minutes"] == 90.0

    pop = client.post(
        "/api/v1/analytics/population-summary",
        headers=headers,
        json={
            "patients": [
                {"gender": "FEMALE", "date_of_birth": "1990-01-01T00:00:00Z"},
                {"gender": "MALE", "date_of_birth": "2015-01-01T00:00:00Z"},
            ],
            "appointments": [{"department": "Cardiology"}],
        },
    )
    assert pop.status_code == 200
    assert pop.json()["total_synthetic_patients"] == 2
    assert pop.json()["age_groups"]["0-17"] == 1
