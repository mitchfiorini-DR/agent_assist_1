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
import re
import uuid
from typing import Any

from ag_ui.core import RunAgentInput, RunErrorEvent, TextMessageContentEvent, UserMessage
from core.atp.context import get_recommendation_context

from app.ag_ui.dragent import DRAgentAGUIAgent
from app.config import Config

logger = logging.getLogger(__name__)

_RECOMMEND_TASK = """You are the ATP recommender. Using ONLY the recommendation context JSON below, produce a ranked resolution plan.

Return a single JSON object (no markdown fences) with this shape:
{{
  "primary_action": "string — the best specific action with plant names, material, and quantities from context",
  "suggested_actions": ["up to 3 alternate actions unless all options are poor, then list all 5 framework options"],
  "resolution_rationale": "brief summary citing shortfall_qty and key facts from context",
  "email": {{
    "subject": "string",
    "body": "string under 150 words assuming primary_action will be taken"
  }}
}}

Rules:
- Use only plants, materials, and quantities from the context. Never invent costs or dollar amounts.
- Prefer fulfillment over cancel. Closest viable transfer source first when transfer_candidates exist.
- If transfer_candidates is empty, do not recommend a transfer from a plant not in context.
- Cite transfer_candidates proximity_notes when comparing sources.

Recommendation context:
{context_json}
"""

_CORRECTION_TASK = """Your previous JSON response failed validation: {error}

Fix the JSON using ONLY plants and quantities from this context. Return corrected JSON only (no markdown):
{context_json}

Previous response:
{previous_response}
"""


def _extract_json(text: str) -> dict[str, Any]:
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("Agent response did not contain JSON.")
    return json.loads(text[start : end + 1])



def _validate_recommendation(
    payload: dict[str, Any], context: dict[str, Any]
) -> None:
    issue = context["issue_line"]
    material = str(issue["material"])
    combined = " ".join(
        [
            str(payload.get("primary_action", "")),
            str(payload.get("resolution_rationale", "")),
            " ".join(payload.get("suggested_actions", [])),
        ]
    ).lower()

    if material.lower() not in combined:
        raise ValueError(f"Recommendation must reference material {material}.")

    candidates = context.get("transfer_candidates", [])
    if not candidates:
        return

    mentioned_sources = [
        candidate["plant_description"].lower()
        for candidate in candidates
        if candidate.get("plant_description")
        and candidate["plant_description"].lower() in combined
    ]
    if "transfer" in combined and not mentioned_sources:
        raise ValueError(
            "Transfer recommendation must cite a plant from transfer_candidates."
        )


def _format_transfer_options(context: dict[str, Any]) -> list[dict[str, Any]]:
    return [
        {
            "plant_description": candidate.get("plant_description", ""),
            "avail_qty": candidate.get("avail_qty"),
            "source_region": candidate.get("source_region", ""),
            "rationale": candidate.get("proximity_notes", ""),
        }
        for candidate in context.get("transfer_candidates", [])
    ]


def _build_review_response(
    context: dict[str, Any], agent_payload: dict[str, Any]
) -> dict[str, Any]:
    issue = context["issue_line"]
    primary_action = agent_payload.get("primary_action", "")
    rationale = agent_payload.get("resolution_rationale", primary_action)
    suggested_actions = agent_payload.get("suggested_actions", [])
    if isinstance(suggested_actions, str):
        suggested_actions = [suggested_actions]
    email = agent_payload.get("email") or {}
    destination = context.get("destination", "")

    return {
        "status": "ok",
        "sales_order": context["sales_order"],
        "plant": context["plant"],
        "material": context["material"],
        "summary": rationale,
        "details": {
            "sales_order": issue["sales_order"],
            "plant_description": issue["plant_description"],
            "material": issue["material"],
            "destination": destination,
            "avail_qty": issue["avail_qty"],
            "open_qty": issue["open_qty"],
            "conf_delv_qty": issue["conf_delv_qty"],
            "delivery_date": issue["delivery_date"],
            "ship_date": issue["ship_date"],
            "severity": issue["severity"],
            "primary_action": primary_action,
            "resolution_rationale": rationale,
        },
        "suggested_actions": suggested_actions,
        "transfer_options": _format_transfer_options(context),
        "order_lines": context.get("order_lines", []),
        "email": {
            "subject": email.get("subject", f"ATP action — SO {issue['sales_order']}"),
            "body": email.get("body", ""),
            "recipient_placeholder": "planner@company.com",
        },
    }


async def _invoke_agent(
    config: Config,
    headers: dict[str, str],
    prompt: str,
) -> str:
    agent = DRAgentAGUIAgent("atp-recommend", config, headers)
    run_input = RunAgentInput(
        thread_id=str(uuid.uuid4()),
        run_id=str(uuid.uuid4()),
        state=None,
        messages=[
            UserMessage(id=str(uuid.uuid4()), content=prompt, name="user"),
        ],
        tools=[],
        context=[],
        forwarded_props=None,
    )
    parts: list[str] = []
    async for event in agent.run(run_input):
        if isinstance(event, TextMessageContentEvent):
            parts.append(event.delta)
        elif isinstance(event, RunErrorEvent):
            raise RuntimeError(event.message)
    response = "".join(parts).strip()
    if not response:
        raise RuntimeError("Agent returned an empty recommendation.")
    return response


async def generate_issue_recommendation(
    config: Config,
    headers: dict[str, str],
    file_path: str,
    sales_order: str,
    plant: str,
    material: str,
) -> dict[str, Any]:
    context = get_recommendation_context(file_path, sales_order, plant, material)
    if context.get("status") != "ok":
        return context

    context_json = json.dumps(context, indent=2)
    prompt = _RECOMMEND_TASK.format(context_json=context_json)
    raw = await _invoke_agent(config, headers, prompt)

    try:
        payload = _extract_json(raw)
        _validate_recommendation(payload, context)
        return _build_review_response(context, payload)
    except (ValueError, json.JSONDecodeError) as first_error:
        logger.warning("Recommendation validation failed, retrying: %s", first_error)
        correction = _CORRECTION_TASK.format(
            error=str(first_error),
            context_json=context_json,
            previous_response=raw,
        )
        retry_raw = await _invoke_agent(config, headers, correction)
        try:
            payload = _extract_json(retry_raw)
            _validate_recommendation(payload, context)
            return _build_review_response(context, payload)
        except (ValueError, json.JSONDecodeError) as second_error:
            return {
                "status": "error",
                "message": f"Could not generate a valid recommendation: {second_error}",
            }
