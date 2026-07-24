from __future__ import annotations

from pathlib import Path
from typing import Any

from core.atp.analysis import (
    _build_plant_profiles,
    _rank_transfer_sources,
    _shortfall_qty,
    _surplus_plants,
    analyze_report,
)
from core.atp.parser import load_report

_DEFAULT_MAX_ISSUES = 50


def _global_surplus_inventory(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    inventory: list[dict[str, Any]] = []
    for row in rows:
        if row["mrp_element"] != "Stock" or row["avail_qty"] <= 0:
            continue
        inventory.append(
            {
                "plant": row["plant"],
                "plant_description": row["plant_description"],
                "material": row["material"],
                "avail_qty": row["avail_qty"],
            }
        )
    inventory.sort(key=lambda item: (-item["avail_qty"], item["material"], item["plant"]))
    return inventory


def _compact_issue_context(
    record: dict[str, Any],
    rows: list[dict[str, Any]],
    plant_profiles: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    shortfall = _shortfall_qty(record)
    surplus = _surplus_plants(rows, record["material"], record["plant"])
    ranked = _rank_transfer_sources(record, surplus, plant_profiles, shortfall)
    transfer_candidates = [
        {
            "plant": candidate["plant"],
            "plant_description": candidate["plant_description"],
            "avail_qty": candidate["avail_qty"],
            "source_region": candidate.get("source_region", ""),
            "score": candidate.get("score"),
            "proximity_notes": candidate.get("rationale", ""),
        }
        for candidate in ranked[:3]
    ]
    destination = f"{record['city']}, {record['region']}".strip(", ")
    return {
        "issue_key": f"{record['sales_order']}|{record['plant']}|{record['material']}",
        "sales_order": record["sales_order"],
        "plant": record["plant"],
        "material": record["material"],
        "plant_description": record["plant_description"],
        "destination": destination,
        "shortfall_qty": shortfall,
        "avail_qty": record["avail_qty"],
        "open_qty": record["open_qty"],
        "severity": record["severity"],
        "delivery_date": record["delivery_date"],
        "transfer_candidates": transfer_candidates,
    }


def get_network_resolution_context(
    file_path: str | Path,
    max_issues: int = _DEFAULT_MAX_ISSUES,
) -> dict[str, Any]:
    loaded = load_report(file_path)
    if loaded["status"] != "ok":
        return {
            "status": "file_error",
            "message": "Active ATP report could not be analyzed.",
        }

    analysis = analyze_report(file_path)
    if analysis.get("status") != "ok":
        return {
            "status": "file_error",
            "message": "Active ATP report could not be analyzed.",
        }

    issue_records = analysis.get("issue_records", [])
    rows = loaded["rows"]
    plant_profiles = _build_plant_profiles(rows)

    planned = issue_records[:max_issues]
    issues = [
        _compact_issue_context(record, rows, plant_profiles) for record in planned
    ]

    return {
        "status": "ok",
        "total_issue_count": len(issue_records),
        "planned_issue_count": len(issues),
        "issues_truncated": len(issue_records) > max_issues,
        "global_surplus_inventory": _global_surplus_inventory(rows),
        "issues": issues,
        "optimization_notes": (
            "Minimize transfers and total quantity moved. Prefer closest viable "
            "transfer_candidates (higher score / proximity_notes). Reuse the same "
            "source plant for multiple destinations when material and avail_qty allow. "
            "Do not state dollar amounts — the report has no cost fields; optimize "
            "for fewest moves and shortest geographic lanes instead."
        ),
    }
