import csv
import io
import math
import statistics
from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional, Tuple
from zoneinfo import ZoneInfo

from app.schemas.clinical import (
    AppointmentProcessingReport,
    AppointmentUtilizationReport,
    LabProcessingReport,
    LabTurnaroundReport,
    PopulationSummaryReport,
    ProcessingQualitySummary,
    UtilizationProviderSummary,
    ValidationErrorItem,
    WaitTimeReport,
)

VALID_APPOINTMENT_STATUSES = {
    "SCHEDULED",
    "CONFIRMED",
    "CHECKED_IN",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELLED",
    "NO_SHOW",
}

BOOKED_UTILIZATION_STATUSES = {
    "SCHEDULED",
    "CONFIRMED",
    "CHECKED_IN",
    "IN_PROGRESS",
    "COMPLETED",
}

VALID_LAB_STATUSES = {"ORDERED", "COLLECTED", "IN_PROGRESS", "COMPLETED", "CANCELLED"}

# Explicit supported laboratory units & compatible conversion factors -> canonical unit
SUPPORTED_UNITS = {
    "10^9/L",
    "mg/dL",
    "mg/L",
    "g/dL",
    "g/L",
    "mmol/L",
    "U/L",
    "%",
    "bpm",
}

UNIT_CONVERSIONS: Dict[Tuple[str, str], float] = {
    ("g/L", "g/dL"): 0.1,
    ("g/dL", "g/L"): 10.0,
    ("mg/L", "mg/dL"): 0.1,
    ("mg/dL", "mg/L"): 10.0,
}


def parse_timestamp(value: Any, default_tz: str = "UTC") -> Optional[datetime]:
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    dt = datetime.fromisoformat(text)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=ZoneInfo(default_tz))
    return dt.astimezone(timezone.utc)


def parse_finite_float(value: Any) -> float:
    if value is None or str(value).strip() == "":
        raise ValueError("Missing numeric value")
    num = float(str(value).strip())
    if not math.isfinite(num):
        raise ValueError("Non-finite numeric value")
    return num


def parse_reference_range(ref: Any) -> Tuple[float, float]:
    if ref is None:
        raise ValueError("Missing reference_range")
    text = str(ref).strip()
    parts = text.split("-")
    if len(parts) != 2:
        raise ValueError(f"Invalid reference_range format: {text}")
    low = parse_finite_float(parts[0])
    high = parse_finite_float(parts[1])
    if low > high:
        raise ValueError(f"Inverted reference_range: {text}")
    return low, high


def convert_unit(value: float, from_unit: str, expected_unit: str) -> float:
    if from_unit == expected_unit:
        return value
    factor = UNIT_CONVERSIONS.get((from_unit, expected_unit))
    if factor is None:
        raise ValueError(f"Incompatible units: {from_unit} -> {expected_unit}")
    return value * factor


def load_csv_rows(csv_text: str) -> List[Dict[str, Any]]:
    reader = csv.DictReader(io.StringIO(csv_text))
    return [dict(row) for row in reader]


def process_appointments(rows: Iterable[Dict[str, Any]]) -> AppointmentProcessingReport:
    rows_list = list(rows)
    seen_ids = set()
    errors: List[ValidationErrorItem] = []
    duplicate_count = 0
    missing_optional: Dict[str, int] = {"checked_in_at": 0, "encounter_started_at": 0, "completed_at": 0}

    status_counts: Dict[str, int] = {}
    department_counts: Dict[str, int] = {}
    wait_minutes: List[float] = []
    valid_count = 0

    for idx, row in enumerate(rows_list):
        rec_id = str(row.get("appointment_id") or "").strip()
        provider_id = str(row.get("provider_id") or "").strip()
        department = str(row.get("department") or "").strip()
        status = str(row.get("status") or "").strip().upper()
        tz_name = str(row.get("timezone") or "UTC").strip() or "UTC"

        if not rec_id or not provider_id or not department:
            errors.append(ValidationErrorItem(row_index=idx, record_id=rec_id or None, reason="Missing required identifier or department"))
            continue

        if rec_id in seen_ids:
            duplicate_count += 1
            errors.append(ValidationErrorItem(row_index=idx, record_id=rec_id, reason="Duplicate appointment_id"))
            continue
        seen_ids.add(rec_id)

        if status not in VALID_APPOINTMENT_STATUSES:
            errors.append(ValidationErrorItem(row_index=idx, record_id=rec_id, reason=f"Invalid status: {status}"))
            continue

        try:
            ZoneInfo(tz_name)
            start_at = parse_timestamp(row.get("start_at"), tz_name)
            end_at = parse_timestamp(row.get("end_at"), tz_name)
            if not start_at or not end_at:
                raise ValueError("Missing start_at or end_at")
            if end_at <= start_at:
                raise ValueError("end_at must be after start_at")

            checked_in_at = parse_timestamp(row.get("checked_in_at"), tz_name)
            enc_started_at = parse_timestamp(row.get("encounter_started_at"), tz_name)
            completed_at = parse_timestamp(row.get("completed_at"), tz_name)
        except Exception as exc:
            errors.append(ValidationErrorItem(row_index=idx, record_id=rec_id, reason=f"Timestamp/timezone error: {exc}"))
            continue

        if checked_in_at is None:
            missing_optional["checked_in_at"] += 1
        if enc_started_at is None:
            missing_optional["encounter_started_at"] += 1
        if completed_at is None:
            missing_optional["completed_at"] += 1

        if checked_in_at and enc_started_at:
            diff_min = (enc_started_at - checked_in_at).total_seconds() / 60.0
            if diff_min >= 0:
                wait_minutes.append(round(diff_min, 2))

        valid_count += 1
        status_counts[status] = status_counts.get(status, 0) + 1
        department_counts[department] = department_counts.get(department, 0) + 1

    denom = valid_count
    completion_rate = round((status_counts.get("COMPLETED", 0) / denom) * 100, 2) if denom > 0 else 0.0
    cancellation_rate = round((status_counts.get("CANCELLED", 0) / denom) * 100, 2) if denom > 0 else 0.0
    no_show_rate = round((status_counts.get("NO_SHOW", 0) / denom) * 100, 2) if denom > 0 else 0.0

    return AppointmentProcessingReport(
        quality=ProcessingQualitySummary(
            total_received=len(rows_list),
            valid_count=valid_count,
            rejected_count=len(errors),
            duplicate_count=duplicate_count,
            missing_optional_counts=missing_optional,
            errors=errors,
        ),
        status_counts=status_counts,
        department_counts=department_counts,
        completion_rate=completion_rate,
        cancellation_rate=cancellation_rate,
        no_show_rate=no_show_rate,
        denominator_total=denom,
        wait_time_minutes_mean=round(statistics.mean(wait_minutes), 2) if wait_minutes else None,
        wait_time_minutes_median=round(statistics.median(wait_minutes), 2) if wait_minutes else None,
        wait_time_valid_count=len(wait_minutes),
    )


def process_laboratory(rows: Iterable[Dict[str, Any]]) -> LabProcessingReport:
    rows_list = list(rows)
    seen_ids = set()
    errors: List[ValidationErrorItem] = []
    duplicate_count = 0
    missing_optional: Dict[str, int] = {"collected_at": 0, "published_at": 0}

    status_counts: Dict[str, int] = {}
    test_code_counts: Dict[str, int] = {}
    turnaround_minutes: List[float] = []
    abnormal_count = 0
    valid_count = 0

    for idx, row in enumerate(rows_list):
        order_id = str(row.get("lab_order_id") or "").strip()
        test_code = str(row.get("test_code") or "").strip()
        expected_unit = str(row.get("expected_unit") or "").strip()
        reported_unit = str(row.get("reported_unit") or "").strip()
        status = str(row.get("status") or "").strip().upper()

        if not order_id or not test_code or not expected_unit or not reported_unit:
            errors.append(ValidationErrorItem(row_index=idx, record_id=order_id or None, reason="Missing required order, test, or unit field"))
            continue

        if order_id in seen_ids:
            duplicate_count += 1
            errors.append(ValidationErrorItem(row_index=idx, record_id=order_id, reason="Duplicate lab_order_id"))
            continue
        seen_ids.add(order_id)

        if status not in VALID_LAB_STATUSES:
            errors.append(ValidationErrorItem(row_index=idx, record_id=order_id, reason=f"Invalid lab status: {status}"))
            continue

        if expected_unit not in SUPPORTED_UNITS or reported_unit not in SUPPORTED_UNITS:
            errors.append(ValidationErrorItem(row_index=idx, record_id=order_id, reason=f"Unsupported unit: {reported_unit}/{expected_unit}"))
            continue

        try:
            ref_low, ref_high = parse_reference_range(row.get("reference_range"))
            raw_val = parse_finite_float(row.get("result_value"))
            norm_val = convert_unit(raw_val, reported_unit, expected_unit)
        except Exception as exc:
            errors.append(ValidationErrorItem(row_index=idx, record_id=order_id, reason=f"Value/unit/reference error: {exc}"))
            continue

        try:
            ordered_at = parse_timestamp(row.get("ordered_at"), "UTC")
            collected_at = parse_timestamp(row.get("collected_at"), "UTC")
            result_at = parse_timestamp(row.get("result_at"), "UTC")
            published_at = parse_timestamp(row.get("published_at"), "UTC")
            if not ordered_at:
                raise ValueError("Missing ordered_at")
            if collected_at and collected_at < ordered_at:
                raise ValueError("collected_at before ordered_at")
            if result_at and result_at < ordered_at:
                raise ValueError("result_at before ordered_at")
            if published_at and result_at and published_at < result_at:
                raise ValueError("published_at before result_at")
        except Exception as exc:
            errors.append(ValidationErrorItem(row_index=idx, record_id=order_id, reason=f"Timestamp error: {exc}"))
            continue

        if collected_at is None:
            missing_optional["collected_at"] += 1
        if published_at is None:
            missing_optional["published_at"] += 1

        if status == "COMPLETED" and published_at is not None:
            tat_min = (published_at - ordered_at).total_seconds() / 60.0
            if tat_min >= 0:
                turnaround_minutes.append(round(tat_min, 2))

        if norm_val < ref_low or norm_val > ref_high:
            abnormal_count += 1

        valid_count += 1
        status_counts[status] = status_counts.get(status, 0) + 1
        test_code_counts[test_code] = test_code_counts.get(test_code, 0) + 1

    return LabProcessingReport(
        quality=ProcessingQualitySummary(
            total_received=len(rows_list),
            valid_count=valid_count,
            rejected_count=len(errors),
            duplicate_count=duplicate_count,
            missing_optional_counts=missing_optional,
            errors=errors,
        ),
        status_counts=status_counts,
        test_code_counts=test_code_counts,
        abnormal_count=abnormal_count,
        turnaround_minutes_mean=round(statistics.mean(turnaround_minutes), 2) if turnaround_minutes else None,
        turnaround_minutes_median=round(statistics.median(turnaround_minutes), 2) if turnaround_minutes else None,
        turnaround_valid_count=len(turnaround_minutes),
    )


def compute_appointment_utilization(
    appointments: List[Dict[str, Any]],
    capacities: List[Dict[str, Any]],
    reporting_start: Optional[str] = None,
    reporting_end: Optional[str] = None,
) -> AppointmentUtilizationReport:
    booked_by_provider: Dict[str, int] = {}
    for a in appointments:
        status = str(a.get("status") or "").upper()
        if status not in BOOKED_UTILIZATION_STATUSES:
            continue
        pid = str(a.get("provider_id") or "")
        try:
            s = parse_timestamp(a.get("start_at"), "UTC")
            e = parse_timestamp(a.get("end_at"), "UTC")
            if s and e and e > s:
                mins = int((e - s).total_seconds() // 60)
                booked_by_provider[pid] = booked_by_provider.get(pid, 0) + mins
        except Exception:
            continue

    by_provider: List[UtilizationProviderSummary] = []
    dept_booked: Dict[str, int] = {}
    dept_avail: Dict[str, int] = {}
    total_booked = 0
    total_avail = 0

    for cap in capacities:
        pid = str(cap.get("provider_id") or "")
        dept = str(cap.get("department") or "Unknown")
        avail_mins = max(0, int(cap.get("available_minutes") or 0))
        booked_mins = booked_by_provider.get(pid, 0)
        rate = round((booked_mins / avail_mins) * 100, 2) if avail_mins > 0 else 0.0

        by_provider.append(
            UtilizationProviderSummary(
                provider_id=pid,
                department=dept,
                booked_minutes=booked_mins,
                available_minutes=avail_mins,
                utilization_rate=rate,
            )
        )
        dept_booked[dept] = dept_booked.get(dept, 0) + booked_mins
        dept_avail[dept] = dept_avail.get(dept, 0) + avail_mins
        total_booked += booked_mins
        total_avail += avail_mins

    by_department = {
        d: round((dept_booked[d] / dept_avail[d]) * 100, 2) if dept_avail[d] > 0 else 0.0
        for d in dept_avail
    }
    overall_rate = round((total_booked / total_avail) * 100, 2) if total_avail > 0 else 0.0

    return AppointmentUtilizationReport(
        reporting_start=reporting_start,
        reporting_end=reporting_end,
        counting_statuses=sorted(BOOKED_UTILIZATION_STATUSES),
        total_booked_minutes=total_booked,
        total_available_minutes=total_avail,
        overall_utilization_rate=overall_rate,
        by_department=by_department,
        by_provider=by_provider,
    )


def compute_wait_times(records: List[Dict[str, Any]]) -> WaitTimeReport:
    intervals: List[float] = []
    dept_intervals: Dict[str, List[float]] = {}
    excluded = 0

    for r in records:
        dept = str(r.get("department") or "Unknown")
        try:
            checked_in = parse_timestamp(r.get("checked_in_at"), "UTC")
            enc_started = parse_timestamp(r.get("encounter_started_at"), "UTC")
            if not checked_in or not enc_started:
                excluded += 1
                continue
            mins = (enc_started - checked_in).total_seconds() / 60.0
            if mins < 0:
                excluded += 1
                continue
            mins_r = round(mins, 2)
            intervals.append(mins_r)
            dept_intervals.setdefault(dept, []).append(mins_r)
        except Exception:
            excluded += 1

    return WaitTimeReport(
        valid_observation_count=len(intervals),
        excluded_missing_or_invalid_count=excluded,
        mean_minutes=round(statistics.mean(intervals), 2) if intervals else None,
        median_minutes=round(statistics.median(intervals), 2) if intervals else None,
        min_minutes=min(intervals) if intervals else None,
        max_minutes=max(intervals) if intervals else None,
        by_department_mean={d: round(statistics.mean(vals), 2) for d, vals in dept_intervals.items()},
    )


def compute_lab_turnaround(records: List[Dict[str, Any]]) -> LabTurnaroundReport:
    completed_tats: List[float] = []
    by_test: Dict[str, List[float]] = {}
    pending = 0
    excluded = 0

    for r in records:
        status = str(r.get("status") or "").upper()
        code = str(r.get("test_code") or "UNKNOWN")
        if status in {"ORDERED", "COLLECTED", "IN_PROGRESS"}:
            pending += 1
            continue
        if status != "COMPLETED":
            excluded += 1
            continue
        try:
            ordered = parse_timestamp(r.get("ordered_at"), "UTC")
            published = parse_timestamp(r.get("published_at"), "UTC")
            if not ordered or not published or published < ordered:
                excluded += 1
                continue
            mins = round((published - ordered).total_seconds() / 60.0, 2)
            completed_tats.append(mins)
            by_test.setdefault(code, []).append(mins)
        except Exception:
            excluded += 1

    return LabTurnaroundReport(
        completed_order_count=len(completed_tats),
        pending_order_count=pending,
        excluded_invalid_count=excluded,
        mean_minutes=round(statistics.mean(completed_tats), 2) if completed_tats else None,
        median_minutes=round(statistics.median(completed_tats), 2) if completed_tats else None,
        by_test_code_mean={k: round(statistics.mean(v), 2) for k, v in by_test.items()},
    )


def compute_population_summary(
    patients: List[Dict[str, Any]], appointments: List[Dict[str, Any]]
) -> PopulationSummaryReport:
    age_groups = {"0-17": 0, "18-35": 0, "36-60": 0, "61+": 0, "unknown": 0}
    gender_counts: Dict[str, int] = {}
    now = datetime.now(timezone.utc)

    for p in patients:
        gender = str(p.get("gender") or "UNKNOWN").upper()
        gender_counts[gender] = gender_counts.get(gender, 0) + 1
        try:
            dob = parse_timestamp(p.get("date_of_birth"), "UTC")
            if not dob:
                age_groups["unknown"] += 1
                continue
            age = int((now - dob).days // 365.25)
            if age < 18:
                age_groups["0-17"] += 1
            elif age <= 35:
                age_groups["18-35"] += 1
            elif age <= 60:
                age_groups["36-60"] += 1
            else:
                age_groups["61+"] += 1
        except Exception:
            age_groups["unknown"] += 1

    dept_appts: Dict[str, int] = {}
    for a in appointments:
        dept = str(a.get("department") or "Unknown")
        dept_appts[dept] = dept_appts.get(dept, 0) + 1

    return PopulationSummaryReport(
        total_synthetic_patients=len(patients),
        age_groups=age_groups,
        gender_counts=gender_counts,
        department_appointment_counts=dept_appts,
        total_appointments=len(appointments),
    )
