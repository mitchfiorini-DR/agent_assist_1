from __future__ import annotations

from pathlib import Path
from typing import Any

from agent.atp.analysis import (
    _build_plant_profiles,
    _rank_transfer_sources,
    _shortfall_qty,
    _surplus_plants,
    analyze_report,
)
from agent.atp.parser import load_report

RESOLUTION_FRAMEWORK = [
    "move_product",
    "change_order",
    "expedite",
    "renegotiate",
    "hold_cancel_last_resort",
]

_TRANSFER_CANDIDATE_LIMIT = 5


def _format_transfer_candidates(
    ranked: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    return [
        {
            "plant": candidate["plant"],
            "plant_description": candidate["plant_description"],
            "avail_qty": candidate["avail_qty"],
            "source_region": candidate.get("source_region", ""),
            "score": candidate.get("score"),
            "proximity_notes": candidate.get("rationale", ""),
        }
        for candidate in ranked[:_TRANSFER_CANDIDATE_LIMIT]
    ]


def get_recommendation_context(
    file_path: str | Path,
    sales_order: str,
    plant: str,
    material: str,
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

    issue_line = next(
        (
            record
            for record in analysis.get("issue_records", [])
            if record["sales_order"] == sales_order
            and record["plant"] == plant
            and record["material"] == material
        ),
        None,
    )
    if not issue_line:
        return {
            "status": "not_found",
            "message": (
                f"No flagged order line found for SO {sales_order}, "
                f"plant {plant}, material {material}."
            ),
        }

    rows = loaded["rows"]
    plant_profiles = _build_plant_profiles(rows)
    shortfall = _shortfall_qty(issue_line)
    surplus = _surplus_plants(rows, issue_line["material"], issue_line["plant"])
    ranked = _rank_transfer_sources(issue_line, surplus, plant_profiles, shortfall)

    order_lines = [
        record
        for record in analysis.get("records", [])
        if record["sales_order"] == sales_order
    ]

    destination = f"{issue_line['city']}, {issue_line['region']}".strip(", ")

    return {
        "status": "ok",
        "sales_order": sales_order,
        "plant": plant,
        "material": material,
        "issue_line": issue_line,
        "shortfall_qty": shortfall,
        "destination": destination,
        "transfer_candidates": _format_transfer_candidates(ranked),
        "order_lines": order_lines,
        "resolution_framework": list(RESOLUTION_FRAMEWORK),
    }
