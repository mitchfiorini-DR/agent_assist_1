from __future__ import annotations

import os
import smtplib
import uuid
from email.message import EmailMessage
from typing import Any


def draft_action_email(
    recipient: str, issue_context: str, recommended_action: str
) -> dict[str, str]:
    subject = "ATP Action Required"
    body = (
        f"ATP issue requires attention.\n\n"
        f"Issue: {issue_context}\n"
        f"Recommended action: {recommended_action}\n\n"
        f"Please confirm next steps."
    )
    return {"subject": subject, "body": body, "recipient_placeholder": recipient}


def draft_recommendation_email(
    sales_order: str,
    plant_description: str,
    material: str,
    destination: str,
    avail_qty: float,
    open_qty: float,
    primary_action: str,
) -> dict[str, str]:
    subject = f"ATP Resolution — SO {sales_order}"
    body = (
        f"Team,\n\n"
        f"Please proceed with the following resolution for SO {sales_order} "
        f"({plant_description} → {destination}):\n\n"
        f"{primary_action}\n\n"
        f"Order context: Material {material}, Avail.Qty {avail_qty:g}, Open Qty {open_qty:g}.\n\n"
        f"Reply if you have questions or constraints on this plan."
    )
    return {
        "subject": subject,
        "body": body,
        "recipient_placeholder": "[operations contact]",
    }


def send_email(recipient: str, subject: str, body: str) -> dict[str, str]:
    smtp_host = os.getenv("SMTP_HOST", "")
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    smtp_user = os.getenv("SMTP_USER", "")
    smtp_password = os.getenv("SMTP_PASSWORD", "")
    smtp_from = os.getenv("SMTP_FROM", smtp_user)

    if not smtp_host or not smtp_user or not smtp_password:
        return {
            "status": "not_configured",
            "message_id": "",
        }

    message = EmailMessage()
    message["From"] = smtp_from
    message["To"] = recipient
    message["Subject"] = subject
    message.set_content(body)

    with smtplib.SMTP(smtp_host, smtp_port, timeout=30) as server:
        server.starttls()
        server.login(smtp_user, smtp_password)
        server.send_message(message)

    return {"status": "sent", "message_id": str(uuid.uuid4())}
