import json
import platform
import time
from app.services.processing import process_appointments, process_laboratory


def generate_appointments(n: int):
    return [
        {
            "appointment_id": f"APT-BM-{i}",
            "provider_id": f"PROV-{(i % 4) + 1}",
            "department": ["Cardiology", "Neurology", "Pediatrics", "General Medicine"][i % 4],
            "start_at": "2026-12-01T09:00:00+05:30",
            "end_at": "2026-12-01T09:30:00+05:30",
            "checked_in_at": "2026-12-01T08:52:00+05:30",
            "encounter_started_at": "2026-12-01T09:04:00+05:30",
            "completed_at": "2026-12-01T09:27:00+05:30",
            "status": "COMPLETED" if i % 5 else "CANCELLED",
            "timezone": "Asia/Kolkata",
        }
        for i in range(n)
    ]


def generate_labs(n: int):
    return [
        {
            "lab_order_id": f"LAB-BM-{i}",
            "test_code": "CBC-SYN",
            "result_value": "6.5",
            "expected_unit": "10^9/L",
            "reported_unit": "10^9/L",
            "reference_range": "4.5-11.0",
            "ordered_at": "2026-12-01T08:00:00Z",
            "collected_at": "2026-12-01T08:15:00Z",
            "result_at": "2026-12-01T09:00:00Z",
            "published_at": "2026-12-01T09:20:00Z",
            "status": "COMPLETED",
        }
        for i in range(n)
    ]


def main() -> None:
    results = []
    for size in (100, 1000, 10000):
        appts = generate_appointments(size)
        labs = generate_labs(size)

        t0 = time.perf_counter()
        appt_rep = process_appointments(appts)
        t1 = time.perf_counter()
        lab_rep = process_laboratory(labs)
        t2 = time.perf_counter()

        results.append(
            {
                "dataset_size": size,
                "appointments_valid": appt_rep.quality.valid_count,
                "appointments_ms": round((t1 - t0) * 1000, 2),
                "laboratory_valid": lab_rep.quality.valid_count,
                "laboratory_ms": round((t2 - t1) * 1000, 2),
            }
        )

    output = {
        "python_version": platform.python_version(),
        "platform": platform.platform(),
        "benchmarks": results,
    }
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
