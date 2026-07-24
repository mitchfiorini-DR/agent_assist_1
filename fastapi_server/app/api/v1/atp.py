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

from pathlib import Path
from typing import Any

from core.atp.analysis import (
    analyze_report,
    get_dashboard_metrics,
    get_order_detail,
    search_records,
)
from core.atp.email import send_email
from core.atp.parser import load_report, parse_csv_content
from core.atp.review import get_issue_record_review, get_recommendation_review
from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from pydantic import BaseModel

from app.atp.recommend import generate_issue_recommendation
from app.atp.resolution import generate_network_resolution
from app.atp.session import (
    activate_sample,
    get_active_report,
    save_upload,
)

atp_router = APIRouter(prefix="/atp", tags=["atp"])


class ActiveReportResponse(BaseModel):
    filename: str | None = None
    file_path: str | None = None
    analyzed_at: str | None = None
    loaded: bool = False


@atp_router.get("/active", response_model=ActiveReportResponse)
async def active_report() -> ActiveReportResponse:
    active = get_active_report()
    if not active:
        return ActiveReportResponse(loaded=False)
    return ActiveReportResponse(
        filename=active.get("filename"),
        file_path=active.get("file_path"),
        analyzed_at=active.get("analyzed_at"),
        loaded=True,
    )


@atp_router.post("/upload")
async def upload_report(file: UploadFile = File(...)) -> dict[str, Any]:
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are supported.")

    content = await file.read()
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="Unable to decode CSV file.") from exc

    status, missing, _rows = parse_csv_content(text)
    if status != "ok":
        raise HTTPException(
            status_code=400,
            detail={"validation_status": status, "missing_columns": missing},
        )

    saved_path = save_upload(file.filename, content)
    loaded = load_report(saved_path)
    analysis = analyze_report(saved_path)
    metrics = get_dashboard_metrics(loaded["rows"])
    return {
        "validation_status": "ok",
        "file_path": str(saved_path),
        "filename": file.filename,
        "row_count": loaded["row_count"],
        "plants": loaded["plants"],
        "date_range": loaded["date_range"],
        "dashboard": metrics,
        "cannot_complete_records": analysis["cannot_complete_records"],
        "potential_issues": analysis["potential_issues"],
        "issue_records": analysis["issue_records"],
        "recommendations": analysis["recommendations"],
    }


@atp_router.post("/load-sample")
async def load_sample() -> dict[str, Any]:
    try:
        active = activate_sample()
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    file_path = active["file_path"]
    loaded = load_report(file_path)
    analysis = analyze_report(file_path)
    metrics = get_dashboard_metrics(loaded["rows"])
    return {
        "validation_status": "ok",
        "file_path": file_path,
        "filename": active["filename"],
        "row_count": loaded["row_count"],
        "dashboard": metrics,
        "cannot_complete_records": analysis["cannot_complete_records"],
        "potential_issues": analysis["potential_issues"],
        "issue_records": analysis["issue_records"],
        "recommendations": analysis["recommendations"],
    }


def _require_active_file() -> Path:
    active = get_active_report()
    if not active or not active.get("file_path"):
        raise HTTPException(status_code=400, detail="No active ATP report. Upload a CSV first.")
    return Path(active["file_path"])


@atp_router.get("/summary")
async def report_summary() -> dict[str, Any]:
    file_path = _require_active_file()
    loaded = load_report(file_path)
    return {
        "row_count": loaded.get("row_count", 0),
        "plants": loaded.get("plants", []),
        "date_range": loaded.get("date_range", {}),
        "status": loaded.get("status", "error"),
        "active_report": loaded.get("active_report", ""),
    }


@atp_router.get("/analysis")
async def full_analysis() -> dict[str, Any]:
    file_path = _require_active_file()
    return analyze_report(file_path)


@atp_router.get("/orders/{sales_order}")
async def order_detail(sales_order: str) -> dict[str, Any]:
    file_path = _require_active_file()
    return get_order_detail(file_path, sales_order)


@atp_router.get("/dashboard")
async def dashboard() -> dict[str, Any]:
    file_path = _require_active_file()
    loaded = load_report(file_path)
    if loaded["status"] != "ok":
        raise HTTPException(status_code=400, detail=loaded)
    analysis = analyze_report(file_path)
    metrics = get_dashboard_metrics(loaded["rows"])
    active = get_active_report() or {}
    return {
        "active_report": active.get("filename"),
        "analyzed_at": active.get("analyzed_at"),
        "metrics": metrics,
        "cannot_complete_records": analysis["cannot_complete_records"],
        "potential_issues": analysis["potential_issues"],
        "issue_records": analysis["issue_records"],
        "recommendations": analysis["recommendations"],
    }


@atp_router.get("/records")
async def records(query: str | None = None) -> dict[str, Any]:
    file_path = _require_active_file()
    if query:
        return search_records(file_path, query)
    analysis = analyze_report(file_path)
    return {
        "records": analysis["records"],
        "match_count": len(analysis["records"]),
    }


@atp_router.get("/recommendations/{priority}/review")
async def recommendation_review(priority: int) -> dict[str, Any]:
    if priority < 1:
        raise HTTPException(status_code=400, detail="Priority must be a positive integer.")
    file_path = _require_active_file()
    result = get_recommendation_review(file_path, priority)
    if result.get("status") == "not_found":
        raise HTTPException(status_code=404, detail=result.get("message", "Not found"))
    if result.get("status") == "file_error":
        raise HTTPException(status_code=400, detail=result.get("message", "File error"))
    return result


@atp_router.get("/issues/review")
async def issue_record_review(
    sales_order: str,
    plant: str,
    material: str,
) -> dict[str, Any]:
    file_path = _require_active_file()
    result = get_issue_record_review(file_path, sales_order, plant, material)
    if result.get("status") == "not_found":
        raise HTTPException(status_code=404, detail=result.get("message", "Not found"))
    if result.get("status") == "file_error":
        raise HTTPException(status_code=400, detail=result.get("message", "File error"))
    return result


class RecommendIssueRequest(BaseModel):
    sales_order: str
    plant: str
    material: str


@atp_router.post("/issues/recommend")
async def issue_record_recommend(
    request: Request,
    payload: RecommendIssueRequest,
) -> dict[str, Any]:
    file_path = _require_active_file()
    config = request.app.state.deps.config
    headers: dict[str, str] = {}
    if api_key := request.headers.get("X-DATAROBOT-API-KEY"):
        headers["X-DATAROBOT-API-KEY"] = api_key

    try:
        result = await generate_issue_recommendation(
            config,
            headers,
            str(file_path),
            payload.sales_order,
            payload.plant,
            payload.material,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Recommendation generation failed: {exc}",
        ) from exc
    if result.get("status") == "not_found":
        raise HTTPException(status_code=404, detail=result.get("message", "Not found"))
    if result.get("status") == "file_error":
        raise HTTPException(status_code=400, detail=result.get("message", "File error"))
    if result.get("status") == "error":
        raise HTTPException(
            status_code=502,
            detail=result.get("message", "Recommendation generation failed."),
        )
    return result


@atp_router.post("/resolution")
async def network_resolution(request: Request) -> dict[str, Any]:
    file_path = _require_active_file()
    config = request.app.state.deps.config
    headers: dict[str, str] = {}
    if api_key := request.headers.get("X-DATAROBOT-API-KEY"):
        headers["X-DATAROBOT-API-KEY"] = api_key

    try:
        result = await generate_network_resolution(config, headers, str(file_path))
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Resolution plan generation failed: {exc}",
        ) from exc

    if result.get("status") == "file_error":
        raise HTTPException(status_code=400, detail=result.get("message", "File error"))
    if result.get("status") == "error":
        raise HTTPException(
            status_code=502,
            detail=result.get("message", "Resolution plan generation failed."),
        )
    return result


class SendEmailRequest(BaseModel):
    recipient: str
    subject: str
    body: str


@atp_router.post("/send-email")
async def send_action_email(payload: SendEmailRequest) -> dict[str, Any]:
    recipient = payload.recipient.strip()
    if not recipient or "@" not in recipient:
        raise HTTPException(status_code=400, detail="A valid recipient email address is required.")

    result = send_email(recipient, payload.subject.strip(), payload.body)
    if result.get("status") == "not_configured":
        raise HTTPException(
            status_code=503,
            detail="Email is not configured. Set SMTP_HOST, SMTP_USER, and SMTP_PASSWORD.",
        )
    return result
