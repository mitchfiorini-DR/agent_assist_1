from __future__ import annotations

import json
import os
from typing import Any

import httpx

_DEFAULT_TIMEOUT_SECONDS = 120.0


def use_remote_atp_api() -> bool:
    """Use the custom application ATP API when running as a deployed agent."""
    return bool(os.environ.get("APPLICATION_ID") or os.environ.get("DATAROBOT_APPLICATION_ID"))


def _api_base() -> str:
    app_id = os.environ.get("APPLICATION_ID") or os.environ.get(
        "DATAROBOT_APPLICATION_ID", ""
    )
    endpoint = os.environ.get("DATAROBOT_ENDPOINT", "").rstrip("/").removesuffix("/api/v2")
    if app_id and endpoint:
        return f"{endpoint}/custom_applications/{app_id}/api/v1/atp"
    port = os.environ.get("FASTAPI_PORT", os.environ.get("PORT", "8080"))
    return f"http://localhost:{port}/api/v1/atp"


def _request_headers() -> dict[str, str]:
    headers: dict[str, str] = {"Accept": "application/json"}
    if token := os.environ.get("DATAROBOT_API_TOKEN"):
        headers["Authorization"] = f"Bearer {token}"
    try:
        from datarobot_genai.nat.helpers import extract_datarobot_headers_from_context

        forwarded = extract_datarobot_headers_from_context() or {}
        headers.update(forwarded)
    except Exception:
        pass
    return headers


def _request(
    method: str,
    path: str,
    *,
    params: dict[str, Any] | None = None,
    json_body: dict[str, Any] | None = None,
) -> dict[str, Any]:
    url = f"{_api_base()}{path}"
    with httpx.Client(timeout=_DEFAULT_TIMEOUT_SECONDS) as client:
        response = client.request(
            method,
            url,
            headers=_request_headers(),
            params=params,
            json=json_body,
        )
    if response.status_code >= 400:
        detail = response.text
        try:
            payload = response.json()
            detail = payload.get("detail", detail)
        except json.JSONDecodeError:
            pass
        raise ValueError(f"ATP API {response.status_code}: {detail}")
    return response.json()


def load_report_summary() -> dict[str, Any]:
    return _request("GET", "/summary")


def analyze_active_report() -> dict[str, Any]:
    return _request("GET", "/analysis")


def dashboard_metrics() -> dict[str, Any]:
    payload = _request("GET", "/dashboard")
    return payload.get("metrics", payload)


def order_detail(sales_order: str) -> dict[str, Any]:
    return _request("GET", f"/orders/{sales_order}")


def recommendation_context(sales_order: str, plant: str, material: str) -> dict[str, Any]:
    return _request(
        "GET",
        "/issues/review",
        params={
            "sales_order": sales_order,
            "plant": plant,
            "material": material,
        },
    )


def search_records(query: str) -> dict[str, Any]:
    return _request("GET", "/records", params={"query": query})


def send_action_email(recipient: str, subject: str, body: str) -> dict[str, Any]:
    return _request(
        "POST",
        "/send-email",
        json_body={"recipient": recipient, "subject": subject, "body": body},
    )
