# Copyright 2026 DataRobot, Inc.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#   http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

from __future__ import annotations

import json
import logging
from typing import Any

from core.atp.resolution import get_network_resolution_context

from app.atp.recommend import _extract_json, _invoke_agent
from app.config import Config

logger = logging.getLogger(__name__)

_NETWORK_RESOLUTION_TASK = """You are the ATP network resolution planner. Using ONLY the network context JSON below, produce an efficient big-picture plan to resolve as many under-supplied order lines as possible.

Return a single JSON object (no markdown fences) with this shape:
{{
  "summary": "brief executive summary of the plan",
  "resolved_count": 0,
  "unresolved_count": 0,
  "transfers": [
    {{
      "from_plant": "source plant code",
      "from_plant_description": "source plant name from context",
      "to_plant": "destination plant code",
      "to_plant_description": "destination plant name from context",
      "material": "SKU",
      "quantity": 0,
      "covers_issue_keys": ["sales_order|plant|material"],
      "rationale": "why this move — cite proximity_notes when relevant"
    }}
  ],
  "resolved_issues": [
    {{
      "issue_key": "sales_order|plant|material",
      "sales_order": "",
      "plant": "",
      "material": "",
      "resolution_type": "transfer|order_change|expedite|renegotiate|hold_cancel",
      "resolution_summary": "specific action using only context facts"
    }}
  ],
  "unresolved_issues": [
    {{
      "issue_key": "sales_order|plant|material",
      "sales_order": "",
      "plant": "",
      "material": "",
      "shortfall_qty": 0,
      "reason": "why it could not be resolved with available inventory"
    }}
  ]
}}

Rules:
- Use ONLY plants, materials, and quantities from the context. Never invent inventory, costs, or dollar amounts.
- List every issue_key exactly once in either resolved_issues or unresolved_issues.
- resolved_count and unresolved_count are optional (computed from list lengths if omitted).
- Each transfer quantity must be > 0 and must not exceed the source avail_qty in global_surplus_inventory.
- Do not allocate more total quantity from a source plant+material than its avail_qty across all transfers.
- Only use from_plant values that appear in global_surplus_inventory or transfer_candidates for that material.
- Prefer covering cannot_complete (severity) issues before potential shortfalls when surplus is limited.
- Minimize number of transfers and distance — follow optimization_notes in context.
- An issue is "resolved" only if its full shortfall_qty is covered by planned transfers or a clear non-transfer path.

Network context:
{context_json}
"""

_CORRECTION_TASK = """Your previous JSON response failed validation: {error}

Fix the JSON using ONLY facts from this context. Return corrected JSON only (no markdown):
{context_json}

Previous response:
{previous_response}
"""


def _issue_keys(context: dict[str, Any]) -> set[str]:
    return {issue["issue_key"] for issue in context.get("issues", [])}


def _surplus_pool(context: dict[str, Any]) -> dict[tuple[str, str], float]:
    pool: dict[tuple[str, str], float] = {}
    for item in context.get("global_surplus_inventory", []):
        key = (str(item["material"]), str(item["plant"]))
        pool[key] = pool.get(key, 0) + float(item["avail_qty"])
    return pool


def _normalize_network_plan(
    payload: dict[str, Any], context: dict[str, Any]
) -> dict[str, Any]:
    issues_by_key = {
        issue["issue_key"]: issue for issue in context.get("issues", [])
    }
    valid_keys = set(issues_by_key.keys())

    resolved_raw = payload.get("resolved_issues", [])
    unresolved_raw = payload.get("unresolved_issues", [])
    resolved = [item for item in resolved_raw if isinstance(item, dict)]
    unresolved = [item for item in unresolved_raw if isinstance(item, dict)]

    seen: set[str] = set()
    normalized_resolved: list[dict[str, Any]] = []
    for issue in resolved:
        key = str(issue.get("issue_key", ""))
        if not key or key not in valid_keys or key in seen:
            continue
        seen.add(key)
        normalized_resolved.append(issue)

    resolved_keys = {issue["issue_key"] for issue in normalized_resolved}
    normalized_unresolved: list[dict[str, Any]] = []
    for issue in unresolved:
        key = str(issue.get("issue_key", ""))
        if not key or key not in valid_keys or key in seen or key in resolved_keys:
            continue
        seen.add(key)
        normalized_unresolved.append(issue)

    for key in sorted(valid_keys - seen):
        source = issues_by_key[key]
        normalized_unresolved.append(
            {
                "issue_key": key,
                "sales_order": source["sales_order"],
                "plant": source["plant"],
                "material": source["material"],
                "shortfall_qty": source["shortfall_qty"],
                "reason": "Not included in agent plan — requires manual review.",
            }
        )

    transfers = payload.get("transfers", [])
    if not isinstance(transfers, list):
        transfers = []

    return {
        **payload,
        "transfers": [t for t in transfers if isinstance(t, dict)],
        "resolved_issues": normalized_resolved,
        "unresolved_issues": normalized_unresolved,
        "resolved_count": len(normalized_resolved),
        "unresolved_count": len(normalized_unresolved),
    }


def _validate_network_plan(
    payload: dict[str, Any], context: dict[str, Any]
) -> None:
    valid_keys = _issue_keys(context)
    planned = context.get("planned_issue_count", 0)

    resolved = payload.get("resolved_issues", [])
    unresolved = payload.get("unresolved_issues", [])
    if len(resolved) + len(unresolved) != planned:
        raise ValueError(
            f"resolved + unresolved ({len(resolved) + len(unresolved)}) "
            f"must equal planned_issue_count ({planned})."
        )

    seen: set[str] = set()
    for issue in [*resolved, *unresolved]:
        key = issue.get("issue_key", "")
        if key not in valid_keys:
            raise ValueError(f"Unknown issue_key: {key}")
        if key in seen:
            raise ValueError(f"Duplicate issue_key: {key}")
        seen.add(key)
    if seen != valid_keys:
        missing = valid_keys - seen
        raise ValueError(f"Missing issue keys in plan: {sorted(missing)}")

    pool = _surplus_pool(context)
    usage: dict[tuple[str, str], float] = {}
    for transfer in payload.get("transfers", []):
        material = str(transfer.get("material", ""))
        from_plant = str(transfer.get("from_plant", ""))
        quantity = float(transfer.get("quantity", 0))
        if quantity <= 0:
            raise ValueError("Transfer quantity must be positive.")
        key = (material, from_plant)
        if key not in pool:
            raise ValueError(
                f"Transfer source {from_plant} material {material} not in surplus inventory."
            )
        usage[key] = usage.get(key, 0) + quantity
        if usage[key] > pool[key]:
            raise ValueError(
                f"Over-allocated {material} from plant {from_plant}: "
                f"{usage[key]} > {pool[key]} avail."
            )
        for issue_key in transfer.get("covers_issue_keys", []):
            if issue_key not in valid_keys:
                raise ValueError(f"Transfer references unknown issue_key: {issue_key}")


async def generate_network_resolution(
    config: Config,
    headers: dict[str, str],
    file_path: str,
) -> dict[str, Any]:
    context = get_network_resolution_context(file_path)
    if context.get("status") != "ok":
        return context

    if context.get("planned_issue_count", 0) == 0:
        return {
            "status": "ok",
            "summary": "No flagged under-supplied order lines in the active report.",
            "total_issue_count": 0,
            "planned_issue_count": 0,
            "issues_truncated": False,
            "resolved_count": 0,
            "unresolved_count": 0,
            "transfers": [],
            "resolved_issues": [],
            "unresolved_issues": [],
        }

    context_json = json.dumps(context, indent=2)
    prompt = _NETWORK_RESOLUTION_TASK.format(context_json=context_json)
    raw = await _invoke_agent(config, headers, prompt)

    try:
        payload = _normalize_network_plan(_extract_json(raw), context)
        _validate_network_plan(payload, context)
        return {
            "status": "ok",
            "total_issue_count": context["total_issue_count"],
            "planned_issue_count": context["planned_issue_count"],
            "issues_truncated": context["issues_truncated"],
            **payload,
        }
    except (ValueError, json.JSONDecodeError) as first_error:
        logger.warning("Network resolution validation failed, retrying: %s", first_error)
        correction = _CORRECTION_TASK.format(
            error=str(first_error),
            context_json=context_json,
            previous_response=raw,
        )
        retry_raw = await _invoke_agent(config, headers, correction)
        try:
            payload = _normalize_network_plan(_extract_json(retry_raw), context)
            _validate_network_plan(payload, context)
            return {
                "status": "ok",
                "total_issue_count": context["total_issue_count"],
                "planned_issue_count": context["planned_issue_count"],
                "issues_truncated": context["issues_truncated"],
                **payload,
            }
        except (ValueError, json.JSONDecodeError) as second_error:
            return {
                "status": "error",
                "message": f"Could not generate a valid resolution plan: {second_error}",
            }
