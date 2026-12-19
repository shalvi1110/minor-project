"""Twilio WhatsApp sandbox sender with DRY_RUN support."""

import logging
import os
from datetime import datetime, timezone

from twilio.rest import Client

logger = logging.getLogger(__name__)


def is_dry_run() -> bool:
    return os.getenv("DRY_RUN", "true").strip().lower() in {
        "1", "true", "yes"
    }


def send_whatsapp_alert(
    alert_id: int,
    message: str,
    to_number: str | None = None
) -> dict[str, str]:

    """Send alert using an existing Twilio WhatsApp template."""

    dry_run = is_dry_run()

    sid = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
    token = os.getenv("TWILIO_AUTH_TOKEN", "").strip()

    from_num = os.getenv(
        "TWILIO_WHATSAPP_FROM",
        "whatsapp:+14155238886"
    ).strip()

    target = (
        to_number or os.getenv("TWILIO_WHATSAPP_TO", "")
    ).strip()

    content_sid = os.getenv("TWILIO_CONTENT_SID", "").strip()

    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

    if dry_run:
        ref = f"dry-run-{alert_id}-{ts}"
        logger.info("Alert %s (dry-run): %s", alert_id, message)

        return {
            "status": "sent",
            "provider_ref": ref,
            "mode": "dry-run"
        }

    if not all([sid, token, target, content_sid]):
        return {
            "status": "failed",
            "provider_ref": "",
            "mode": "missing-credentials-or-content-sid"
        }

    to_wa = (
        target if target.startswith("whatsapp:")
        else f"whatsapp:{target}"
    )

    from_wa = (
        from_num if from_num.startswith("whatsapp:")
        else f"whatsapp:{from_num}"
    )

    try:
        client = Client(sid, token)
        msg = client.messages.create(
            from_=from_wa,
            to=to_wa,
            content_sid=content_sid
        )
    except Exception as exc:
        logger.error("Twilio WhatsApp send failed for alert %s: %s", alert_id, exc)
        return {
            "status": "failed",
            "provider_ref": "",
            "mode": "twilio-error",
            "error": str(exc),
        }

    logger.info(
        "WhatsApp alert %s submitted successfully. SID: %s",
        alert_id,
        msg.sid
    )

    return {
        "status": "sent",
        "provider_ref": msg.sid,
        "mode": "twilio-whatsapp"
    }