import argparse
import json
from pathlib import Path
from app.services.processing import load_csv_rows, process_appointments, process_laboratory


def main() -> None:
    parser = argparse.ArgumentParser(description="Process MediCore synthetic clinical CSV datasets")
    parser.add_argument("--appointments", required=True, help="Path to synthetic appointments CSV")
    parser.add_argument("--labs", required=True, help="Path to synthetic lab results CSV")
    parser.add_argument("--out", required=True, help="Output JSON report path")
    args = parser.parse_args()

    appt_rows = load_csv_rows(Path(args.appointments).read_text(encoding="utf-8"))
    lab_rows = load_csv_rows(Path(args.labs).read_text(encoding="utf-8"))

    report = {
        "appointments": process_appointments(appt_rows).model_dump(),
        "laboratory": process_laboratory(lab_rows).model_dump(),
    }

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Processed {len(appt_rows)} appointment rows and {len(lab_rows)} lab rows -> {out_path}")


if __name__ == "__main__":
    main()
