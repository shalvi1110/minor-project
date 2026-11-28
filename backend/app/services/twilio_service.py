"""Twilio WhatsApp sandbox sender with DRY_RUN support."""

import logging
import os
from datetime import datetime, timezone

logger = logging.getLogger(__name__)


def is_dry_run() -> bool:
    return os.getenv("DRY_RUN", "true").strip().lower() in {"1", "true", "yes"}


def send_whatsapp_alert(alert_id: int, message: str, to_number: str | None = None) -> dict[str, str]:
    """Send alert via Twilio WhatsApp sandbox, or return dry-run reference."""
    dry_run = is_dry_run()
    sid = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
    token = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
    from_num = os.getenv("TWILIO_WHATSAPP_FROM", "whatsapp:+14155238886").strip()
    target = (to_number or os.getenv("TWILIO_WHATSAPP_TO", "")).strip()

    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    if dry_run or not (sid and token and target):
        mode = "dry-run" if dry_run else "dry-run-fallback-missing-credentials"
        ref = f"{mode}-{alert_id}-{ts}"
        logger.info("Alert %s (%s): %s", alert_id, mode, message)
        return {"status": "sent", "provider_ref": ref, "mode": mode}

    from twilio.rest import Client

    client = Client(sid, token)
    to_wa = target if target.startswith("whatsapp:") else f"whatsapp:{target}"
    from_wa = from_num if from_num.startswith("whatsapp:") else f"whatsapp:{from_num}"
    msg = client.messages.create(body=message, from_=from_wa, to=to_wa)
    return {"status": "sent", "provider_ref": msg.sid, "mode": "twilio-whatsapp"}
