from __future__ import annotations

from collections import Counter
from pathlib import Path
from typing import Any

from agent.atp.constants import ORDER_MRP_ELEMENTS
from agent.atp.parser import load_report


Severity = str


def _is_order_line(row: dict[str, Any]) -> bool:
    return row["mrp_element"] in ORDER_MRP_ELEMENTS


def _classify_row(row: dict[str, Any]) -> Severity:
    if not _is_order_line(row):
        return "stock"

    open_qty = row["open_qty"]
    avail_qty = row["avail_qty"]

    if avail_qty < 0:
        return "cannot_complete"

    if avail_qty < open_qty:
        return "potential"

    return "ok"


def _shortfall_qty(record: dict[str, Any]) -> float:
    if record["avail_qty"] < 0:
        return abs(record["avail_qty"])
    if record["avail_qty"] < record["open_qty"]:
        return record["open_qty"] - record["avail_qty"]
    return 0


def _issue_records(classified: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(
        [r for r in classified if r["severity"] in ("cannot_complete", "potential")],
        key=lambda record: (0 if record["severity"] == "cannot_complete" else 1, record["sales_order"]),
    )


def _record_view(row: dict[str, Any], severity: Severity) -> dict[str, Any]:
    return {
        "plant": row["plant"],
        "plant_description": row["plant_description"],
        "material": row["material"],
        "sales_order": row["sales_order"],
        "sales_order_qty": row["sales_order_qty"],
        "avail_qty": row["avail_qty"],
        "conf_delv_qty": row["conf_delv_qty"],
        "open_qty": row["open_qty"],
        "delivery_date": row["delivery_date"],
        "ship_date": row["ship_date"],
        "inv_avail_date": row["inv_avail_date"],
        "mrp_element": row["mrp_element"],
        "city": row["city"],
        "region": row["region"],
        "severity": severity,
    }


_NEIGHBORING_STATES: dict[str, set[str]] = {
    "WI": {"IL", "MN", "IA", "MI"},
    "IL": {"WI", "IN", "IA", "MO", "KY"},
    "IN": {"IL", "MI", "OH", "KY"},
    "MO": {"IL", "IA", "KS", "OK", "AR", "TN", "KY"},
    "MN": {"WI", "IA", "SD", "ND"},
    "IA": {"WI", "IL", "MO", "MN", "NE", "SD"},
    "MI": {"WI", "IN", "OH"},
    "TX": {"OK", "NM", "AR", "LA"},
    "CA": {"AZ", "NV", "OR"},
    "PA": {"NY", "NJ", "DE", "MD", "WV", "OH"},
    "MA": {"NH", "VT", "NY", "CT", "RI"},
    "AZ": {"CA", "NV", "UT", "NM"},
    "WA": {"OR", "ID"},
}


def _build_plant_profiles(rows: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    profiles: dict[str, dict[str, Any]] = {}
    for row in rows:
        if not _is_order_line(row) or not row["region"]:
            continue
        plant = row["plant"]
        if plant not in profiles:
            profiles[plant] = {"regions": Counter(), "plant_description": row["plant_description"]}
        profiles[plant]["regions"][row["region"]] += 1
    for plant, data in profiles.items():
        data["primary_region"] = (
            data["regions"].most_common(1)[0][0] if data["regions"] else ""
        )
        data["regions_served"] = set(data["regions"].keys())
    return profiles


def _region_proximity_score(source_region: str, dest_region: str) -> int:
    if not source_region or not dest_region:
        return 0
    if source_region == dest_region:
        return 100
    if dest_region in _NEIGHBORING_STATES.get(source_region, set()):
        return 70
    if source_region in _NEIGHBORING_STATES.get(dest_region, set()):
        return 70
    return 10


def _transfer_proximity(
    profile: dict[str, Any], dest_region: str
) -> tuple[int, str]:
    if not dest_region:
        return 0, "destination region unknown — compare transfer options carefully"

    primary = profile.get("primary_region", "")
    served: set[str] = profile.get("regions_served", set())

    if dest_region in served:
        return (
            100,
            f"source routinely serves {dest_region} — known lane from order history",
        )
    if primary == dest_region:
        return (
            95,
            f"same region ({dest_region}) — closest geographic match in report data",
        )
    if _region_proximity_score(primary, dest_region) >= 70:
        return (
            85,
            f"adjacent region ({primary} → {dest_region}) — closer than distant plants",
        )
    for region in served:
        if region == dest_region:
            continue
        if _region_proximity_score(region, dest_region) >= 70:
            return (
                80,
                f"source ships to {region}, adjacent to {dest_region} — "
                "moderate geographic proximity",
            )
    if primary:
        return (
            15,
            f"distant region ({primary} → {dest_region}) — farther than closer options; "
            "evaluate only if nearer plants lack stock",
        )
    return (
        10,
        f"distant region (unknown → {dest_region}) — region not established in report; "
        "evaluate only if nearer plants lack stock",
    )


def _surplus_plants(
    rows: list[dict[str, Any]], material: str, exclude_plant: str
) -> list[dict[str, Any]]:
    return [
        {
            "plant": row["plant"],
            "plant_description": row["plant_description"],
            "avail_qty": row["avail_qty"],
        }
        for row in rows
        if row["mrp_element"] == "Stock"
        and row["material"] == material
        and row["plant"] != exclude_plant
        and row["avail_qty"] > 0
    ]


def _rank_transfer_sources(
    record: dict[str, Any],
    surplus: list[dict[str, Any]],
    plant_profiles: dict[str, dict[str, Any]],
    shortfall: float,
) -> list[dict[str, Any]]:
    dest_region = record["region"]
    ranked: list[tuple[float, dict[str, Any], str]] = []

    for source in surplus:
        profile = plant_profiles.get(source["plant"], {})
        source_region = profile.get("primary_region", "")
        proximity, rationale = _transfer_proximity(profile, dest_region)

        covers_shortfall = source["avail_qty"] >= shortfall
        stock_efficiency = 15 if covers_shortfall else -20
        # Prefer sources with enough stock but not massively over-allocated (balance network)
        excess_ratio = source["avail_qty"] / max(shortfall, 1)
        balance = 10 if 1 <= excess_ratio <= 5 else (5 if excess_ratio > 5 else 0)

        score = proximity + stock_efficiency + balance

        ranked.append((score, {**source, "source_region": source_region}, rationale))

    ranked.sort(key=lambda item: item[0], reverse=True)
    return [
        {"score": score, "rationale": rationale, **source}
        for score, source, rationale in ranked
    ]


def analyze_rows(rows: list[dict[str, Any]]) -> dict[str, Any]:
    order_lines = [row for row in rows if _is_order_line(row)]

    classified: list[dict[str, Any]] = []
    counts = Counter({"cannot_complete": 0, "potential": 0, "ok": 0})

    for row in order_lines:
        severity = _classify_row(row)
        counts[severity] += 1
        classified.append(_record_view(row, severity))

    cannot_complete = [r for r in classified if r["severity"] == "cannot_complete"]
    potential = [r for r in classified if r["severity"] == "potential"]
    issues = _issue_records(classified)

    return {
        "summary": {
            "total_orders": len(order_lines),
            "cannot_complete": counts["cannot_complete"],
            "critical": counts["cannot_complete"],
            "potential": counts["potential"],
            "issue_count": counts["cannot_complete"] + counts["potential"],
            "ok": counts["ok"],
        },
        "records": classified,
        "cannot_complete_records": cannot_complete,
        "critical_issues": cannot_complete,
        "potential_issues": potential,
        "issue_records": issues,
        "recommendations": [],
    }


def get_dashboard_metrics(rows: list[dict[str, Any]]) -> dict[str, Any]:
    analysis = analyze_rows(rows)
    summary = analysis["summary"]

    plant_risk: Counter[str] = Counter()
    region_risk: Counter[str] = Counter()
    for record in analysis["issue_records"]:
        plant_risk[record["plant_description"] or record["plant"]] += 1
        if record["region"]:
            region_risk[record["region"]] += 1

    error_count = summary["issue_count"]
    total_orders = summary["total_orders"] or 1
    pct = round((error_count / total_orders) * 100, 1)
    if error_count == 0:
        exposure = "LOW — no order lines with Avail.Qty < Open Qty"
    elif pct >= 5:
        exposure = (
            f"HIGH — {error_count} order lines with Avail.Qty < 0 or Avail.Qty < Open Qty "
            f"({pct}% of {total_orders} order lines)"
        )
    else:
        exposure = (
            f"MEDIUM — {error_count} order lines with Avail.Qty < 0 or Avail.Qty < Open Qty "
            f"({pct}% of {total_orders} order lines)"
        )

    return {
        "total_orders": summary["total_orders"],
        "cannot_complete_count": summary["cannot_complete"],
        "critical_count": summary["cannot_complete"],
        "potential_count": summary["potential"],
        "issue_count": summary["issue_count"],
        "ok_count": summary["ok"],
        "top_at_risk_plants": [
            {"plant_description": plant, "unfulfillable_orders": count}
            for plant, count in plant_risk.most_common(5)
        ],
        "top_at_risk_regions": [
            {"region": region, "unfulfillable_orders": count}
            for region, count in region_risk.most_common(5)
        ],
        "fee_exposure_estimate": exposure,
    }


def analyze_report(file_path: str | Path) -> dict[str, Any]:
    loaded = load_report(file_path)
    if loaded["status"] != "ok":
        return {
            "status": loaded["status"],
            "missing_columns": loaded.get("missing_columns", []),
            "summary": {},
            "cannot_complete_records": [],
            "critical_issues": [],
            "potential_issues": [],
            "recommendations": [],
        }
    analysis = analyze_rows(loaded["rows"])
    analysis["status"] = "ok"
    analysis["file_path"] = str(file_path)
    analysis["active_report"] = loaded["active_report"]
    return analysis


def get_order_detail(file_path: str | Path, sales_order: str) -> dict[str, Any]:
    loaded = load_report(file_path)
    if loaded["status"] != "ok":
        return {"order_lines": [], "issue_status": "file_error", "issue_lines": []}

    analysis = analyze_rows(loaded["rows"])
    order_lines = [
        record
        for record in analysis["records"]
        if record["sales_order"] == sales_order
    ]
    if not order_lines:
        return {
            "order_lines": [],
            "issue_status": "not_found",
            "issue_lines": [],
        }

    issue_lines = sorted(
        [line for line in order_lines if line["severity"] in ("cannot_complete", "potential")],
        key=lambda line: (0 if line["severity"] == "cannot_complete" else 1),
    )
    if issue_lines:
        issue_status = (
            "cannot_complete"
            if issue_lines[0]["severity"] == "cannot_complete"
            else "potential"
        )
    else:
        issue_status = "ok"

    return {
        "order_lines": order_lines,
        "issue_status": issue_status,
        "issue_lines": issue_lines,
    }


def search_records(
    file_path: str | Path, query: str
) -> dict[str, Any]:
    loaded = load_report(file_path)
    if loaded["status"] != "ok":
        return {"matching_records": [], "match_count": 0}

    analysis = analyze_rows(loaded["rows"])
    needle = query.lower().strip()
    matches = [
        record
        for record in analysis["records"]
        if needle
        in " ".join(
            [
                record["plant_description"],
                record["plant"],
                record["sales_order"],
                record["material"],
                record["region"],
                record["city"],
                record["severity"],
            ]
        ).lower()
    ]
    return {"matching_records": matches, "match_count": len(matches)}
