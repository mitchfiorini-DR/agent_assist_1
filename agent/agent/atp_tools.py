from __future__ import annotations

import json
from pathlib import Path

from agent.atp.analysis import analyze_report, get_dashboard_metrics, get_order_detail, search_records
from agent.atp_api_client import (
    analyze_active_report,
    dashboard_metrics,
    load_report_summary,
    order_detail,
    recommendation_context,
    search_records as search_records_remote,
    send_action_email as send_action_email_remote,
    use_remote_atp_api,
)
from agent.atp.context import get_recommendation_context
from agent.atp.email import draft_action_email, send_email
from agent.atp.parser import load_report, parse_csv_content
from langchain_core.tools import tool

PROJECT_ROOT = Path(__file__).resolve().parents[2]
STATE_FILE = PROJECT_ROOT / ".data" / "atp_uploads" / "active_report.json"
UPLOADS_DIR = PROJECT_ROOT / ".data" / "atp_uploads"


def _resolve_file_path(file_path: str | None = None) -> str:
    if file_path:
        return file_path
    if STATE_FILE.exists():
        active = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        if active.get("file_path"):
            return active["file_path"]
    sample = PROJECT_ROOT.parent / "training_data" / "615train.csv"
    if sample.exists():
        return str(sample)
    raise ValueError("No ATP report is loaded. Upload a CSV on the dashboard first.")


@tool
def load_atp_report(file_path: str = "") -> str:
    """Load and validate an ATP CSV report. Uses the active uploaded report when no path is given."""
    if use_remote_atp_api():
        return json.dumps(load_report_summary())
    path = _resolve_file_path(file_path or None)
    result = load_report(path)
    return json.dumps(
        {
            "row_count": result.get("row_count", 0),
            "plants": result.get("plants", []),
            "date_range": result.get("date_range", {}),
            "status": result.get("status", "error"),
            "active_report": result.get("active_report", ""),
        }
    )


@tool
def analyze_atp_report(file_path: str = "") -> str:
    """Analyze an ATP report and return issue counts and flagged records (no pre-written recommendations)."""
    if use_remote_atp_api():
        return json.dumps(analyze_active_report())
    path = _resolve_file_path(file_path or None)
    load_atp_report.invoke({"file_path": path})
    result = analyze_report(path)
    return json.dumps(result)


@tool
def get_dashboard_metrics_tool(file_path: str = "") -> str:
    """Return dashboard summary metrics for an ATP report."""
    if use_remote_atp_api():
        return json.dumps(dashboard_metrics())
    path = _resolve_file_path(file_path or None)
    loaded = load_report(path)
    if loaded["status"] != "ok":
        return json.dumps({"error": loaded})
    metrics = get_dashboard_metrics(loaded["rows"])
    return json.dumps(metrics)


@tool
def get_order_detail_tool(sales_order: str, file_path: str = "") -> str:
    """Get order lines and flagged issue lines for a sales order (facts only — you write recommendations)."""
    if use_remote_atp_api():
        return json.dumps(order_detail(sales_order))
    path = _resolve_file_path(file_path or None)
    result = get_order_detail(path, sales_order)
    return json.dumps(result)


@tool
def get_recommendation_context_tool(
    sales_order: str, plant: str, material: str, file_path: str = ""
) -> str:
    """Get structured facts for a flagged order line before recommending actions (required before recommending)."""
    if use_remote_atp_api():
        return json.dumps(recommendation_context(sales_order, plant, material))
    path = _resolve_file_path(file_path or None)
    result = get_recommendation_context(path, sales_order, plant, material)
    return json.dumps(result)


@tool
def search_atp_records(query: str, file_path: str = "") -> str:
    """Search ATP order lines by plant, region, material, sales order, or severity."""
    if use_remote_atp_api():
        return json.dumps(search_records_remote(query))
    path = _resolve_file_path(file_path or None)
    result = search_records(path, query)
    return json.dumps(result)


@tool
def draft_action_email_tool(
    recipient: str, issue_context: str, recommended_action: str
) -> str:
    """Draft a succinct action email for an ATP issue after you have formed a recommendation."""
    result = draft_action_email(recipient, issue_context, recommended_action)
    return json.dumps(result)


@tool
def send_email_tool(recipient: str, subject: str, body: str) -> str:
    """Send an action email. Only use after the user provides a recipient and confirms send."""
    if use_remote_atp_api():
        return json.dumps(send_action_email_remote(recipient, subject, body))
    result = send_email(recipient, subject, body)
    return json.dumps(result)


@tool
def upload_atp_report(file_content: str, filename: str) -> str:
    """Save uploaded ATP CSV content and set it as the active report."""
    if use_remote_atp_api():
        return json.dumps(
            {
                "status": "unsupported",
                "message": "Upload the CSV on the Dashboard in the deployed app.",
            }
        )
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    status, missing, _rows = parse_csv_content(file_content)
    if status != "ok":
        return json.dumps(
            {
                "validation_status": status,
                "missing_columns": missing,
            }
        )
    destination = UPLOADS_DIR / Path(filename).name
    destination.write_text(file_content, encoding="utf-8")
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    STATE_FILE.write_text(
        json.dumps({"file_path": str(destination), "filename": destination.name}),
        encoding="utf-8",
    )
    loaded = load_report(destination)
    return json.dumps(
        {
            "validation_status": "ok",
            "file_path": str(destination),
            "row_count": loaded["row_count"],
            "plants": loaded["plants"],
            "date_range": loaded["date_range"],
            "status": loaded["status"],
        }
    )


ATP_TOOLS = [
    upload_atp_report,
    load_atp_report,
    analyze_atp_report,
    get_dashboard_metrics_tool,
    get_order_detail_tool,
    get_recommendation_context_tool,
    search_atp_records,
    draft_action_email_tool,
    send_email_tool,
]
