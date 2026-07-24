from __future__ import annotations

import csv
import io
from datetime import datetime
from pathlib import Path
from typing import Any

from agent.atp.constants import REQUIRED_COLUMNS


def parse_number(value: str | None) -> float:
    if not value or not str(value).strip():
        return 0.0
    return float(str(value).replace(",", ""))


def parse_date(value: str | None) -> datetime | None:
    if not value or not str(value).strip():
        return None
    text = str(value).strip()
    for fmt in ("%m/%d/%Y", "%Y-%m-%d", "%m/%d/%y"):
        try:
            return datetime.strptime(text, fmt)
        except ValueError:
            continue
    return None


def validate_columns(fieldnames: list[str] | None) -> tuple[str, list[str]]:
    if not fieldnames:
        return "parse_error", REQUIRED_COLUMNS.copy()
    missing = [column for column in REQUIRED_COLUMNS if column not in fieldnames]
    if missing:
        return "missing_columns", missing
    return "ok", []


def _normalize_row(row: dict[str, str]) -> dict[str, Any]:
    return {
        "inco_terms": row.get("Inco Terms", "").strip(),
        "plant": row.get("Plant", "").strip(),
        "plant_description": row.get("Plant Description", "").strip(),
        "material": row.get("Material", "").strip(),
        "sales_order_qty": parse_number(row.get("Sales Order Qty")),
        "avail_qty": parse_number(row.get("Avail.Qty")),
        "conf_delv_qty": parse_number(row.get("Conf Delv Qty")),
        "open_qty": parse_number(row.get("Open Qty")),
        "inv_avail_date": row.get("Inv Avail Date", "").strip(),
        "ship_date": row.get("Ship Date", "").strip(),
        "delivery_date": row.get("Delivery Date", "").strip(),
        "delivery_drop_date": row.get("Delivery drop date", "").strip(),
        "mrp_element": row.get("MRP element", "").strip(),
        "sales_order": row.get("Sales Order", "").strip(),
        "city": row.get("City", "").strip(),
        "region": row.get("Region", "").strip(),
    }


def parse_csv_content(content: str) -> tuple[str, list[str], list[dict[str, Any]]]:
    reader = csv.DictReader(io.StringIO(content))
    status, missing = validate_columns(reader.fieldnames)
    if status != "ok":
        return status, missing, []

    rows = [_normalize_row(row) for row in reader]
    return "ok", [], rows


def load_report(file_path: str | Path) -> dict[str, Any]:
    path = Path(file_path)
    content = path.read_text(encoding="utf-8-sig")
    status, missing, rows = parse_csv_content(content)
    if status != "ok":
        return {
            "status": status,
            "missing_columns": missing,
            "row_count": 0,
            "plants": [],
            "date_range": {},
            "active_report": path.name,
            "file_path": str(path),
        }

    plants: dict[str, str] = {}
    delivery_dates: list[datetime] = []
    for row in rows:
        if row["plant"]:
            plants[row["plant"]] = row["plant_description"]
        for key in ("delivery_date", "ship_date", "inv_avail_date"):
            parsed = parse_date(row[key])
            if parsed:
                delivery_dates.append(parsed)

    date_range: dict[str, str | None] = {"earliest": None, "latest": None}
    if delivery_dates:
        date_range["earliest"] = min(delivery_dates).strftime("%Y-%m-%d")
        date_range["latest"] = max(delivery_dates).strftime("%Y-%m-%d")

    return {
        "status": "ok",
        "missing_columns": [],
        "row_count": len(rows),
        "plants": [
            {"plant": plant, "plant_description": description}
            for plant, description in sorted(plants.items())
        ],
        "date_range": date_range,
        "active_report": path.name,
        "file_path": str(path),
        "rows": rows,
    }
