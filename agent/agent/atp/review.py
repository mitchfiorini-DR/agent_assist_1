from __future__ import annotations

from pathlib import Path
from typing import Any

from agent.atp.context import get_recommendation_context


def get_issue_record_review(
    file_path: str | Path,
    sales_order: str,
    plant: str,
    material: str,
) -> dict[str, Any]:
    """Return structured recommendation context for a flagged order line (facts only)."""
    return get_recommendation_context(file_path, sales_order, plant, material)


def get_recommendation_review(file_path: str | Path, priority: int) -> dict[str, Any]:
    """Pre-computed dashboard recommendations are no longer available."""
    return {
        "status": "not_found",
        "message": (
            f"No pre-computed recommendation for priority {priority}. "
            "Open a flagged order line and request an agent recommendation."
        ),
    }
