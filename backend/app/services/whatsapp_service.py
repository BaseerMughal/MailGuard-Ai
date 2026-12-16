from datetime import datetime, timezone
import re
import httpx
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import configure_logging, redact_sensitive_content
from app.models.models import Email, EmailAnalysis, ExtractedEvent, Notification

logger = configure_logging()


def mask_phone_number(phone: str | None) -> str | None:
    if not phone:
        return None
    digits = re.sub(r"\D", "", phone)
    if len(digits) <= 4:
        return "*" * len(digits)
    return f"+{'*' * (len(digits) - 4)}{digits[-4:]}"


def normalize_recipient(phone: str) -> str:
    """Meta WhatsApp Cloud API expects digits only with country code (no +, spaces, or dashes)."""
    return re.sub(r"\D", "", phone.strip())


def format_email_whatsapp_message(
    email: Email,
    analysis: EmailAnalysis,
    events: list[ExtractedEvent] | None = None,
) -> str:
    """Build a clean, professional, credential-safe WhatsApp notification."""
    header = "MAILGUARD AI — IMPORTANT EMAIL"
    if analysis.is_suspicious or analysis.importance == "Suspicious":
        header = "MAILGUARD AI — SUSPICIOUS EMAIL ALERT"
    elif analysis.rescued_from_spam:
        header = "MAILGUARD AI — IMPORTANT EMAIL FOUND IN SPAM"

    lines = [
        header,
        "",
        f"Priority: {analysis.importance.upper()}",
        f"Subject: {redact_sensitive_content(email.subject)}",
        f"From: {redact_sensitive_content(email.sender)}",
    ]

    if analysis.rescued_from_spam:
        lines.append("Folder Note: Detected in Spam folder — verified legitimate by AI.")

    lines.extend(["", "Summary:", redact_sensitive_content(analysis.ai_summary)])

    if events:
        lines.append("")
        lines.append("Event Details:")
        for ev in events:
            lines.append(f"- {redact_sensitive_content(ev.event_title)} ({ev.event_category})")
            if ev.status == "cancelled":
                lines.append("  Status: CANCELLED")
            elif ev.status == "updated":
                lines.append("  Status: UPDATED / RESCHEDULED")
            if ev.event_date:
                lines.append(f"  Date: {ev.event_date}")
            if ev.start_time:
                time_str = f"{ev.start_time} - {ev.end_time}" if ev.end_time else ev.start_time
                lines.append(f"  Time: {time_str} ({ev.timezone})")
            if ev.deadline:
                lines.append(f"  Deadline: {ev.deadline}")
            if ev.location:
                lines.append(f"  Location: {redact_sensitive_content(ev.location)}")
            if ev.meeting_url and not analysis.is_suspicious:
                lines.append(f"  Meeting Link: {ev.meeting_url}")
            if ev.is_uncertain:
                note = ev.uncertainty_notes or "Some date/time details were unclear in the email."
                lines.append(f"  Note (Uncertain): {note}")

    action_text = analysis.required_action_summary
    if not action_text and events:
        action_text = next((e.required_action for e in events if e.required_action), None)

    if action_text:
        lines.extend(["", "Required Action:", redact_sensitive_content(action_text)])

    if analysis.is_suspicious:
        lines.extend(
            [
                "",
                "Security Warning:",
                "Do NOT click links, download attachments, or share passwords/OTPs from this email.",
            ]
        )

    message = "\n".join(lines).strip()
    if len(message) > 3900:
        message = message[:3880] + "\n...[truncated]"
    return message


def format_reminder_whatsapp_message(event: ExtractedEvent, reminder_type: str) -> str:
    label_map = {
        "initial": "NEW EVENT DETECTED",
        "one_day_before": "1-DAY REMINDER",
        "one_hour_before": "1-HOUR REMINDER",
    }
    label = label_map.get(reminder_type, "EVENT REMINDER")
    lines = [
        f"MAILGUARD AI — {label}",
        "",
        f"Event: {redact_sensitive_content(event.event_title)}",
        f"Category: {event.event_category.title()}",
    ]
    if event.event_date:
        lines.append(f"Date: {event.event_date}")
    if event.start_time:
        time_str = f"{event.start_time} - {event.end_time}" if event.end_time else event.start_time
        lines.append(f"Time: {time_str} ({event.timezone})")
    if event.deadline:
        lines.append(f"Deadline: {event.deadline}")
    if event.location:
        lines.append(f"Location: {redact_sensitive_content(event.location)}")
    if event.meeting_url:
        lines.append(f"Meeting Link: {event.meeting_url}")
    if event.required_action:
        lines.extend(["", "Required Action:", redact_sensitive_content(event.required_action)])
    if event.is_uncertain:
        lines.extend(["", f"Note (Uncertain): {event.uncertainty_notes or 'Verify details in source email.'}"])
    return "\n".join(lines)


def send_whatsapp_message(
    db: Session,
    message: str,
    *,
    recipient_override: str | None = None,
    email_id: int | None = None,
    event_id: int | None = None,
    notification_type: str = "immediate",
    idempotency_key: str | None = None,
    use_template: bool = False,
) -> Notification:
    """
    Send a real WhatsApp notification via the Official Meta WhatsApp Cloud API.
    NEVER simulates success if credentials are missing or API fails.
    Enforces idempotency via idempotency_key to prevent duplicate notifications.
    """
    settings = get_settings()

    # Prevent duplicate notifications using idempotency key
    existing: Notification | None = None
    if idempotency_key:
        existing = (
            db.query(Notification)
            .filter(Notification.idempotency_key == idempotency_key)
            .first()
        )
        if existing and existing.status == "sent":
            logger.info("Skipping duplicate WhatsApp notification for key=%s", idempotency_key)
            return existing

    safe_message = redact_sensitive_content(message)
    raw_recipient = (recipient_override or settings.WHATSAPP_RECIPIENT_NUMBER or "").strip()
    recipient = normalize_recipient(raw_recipient)

    if existing is not None:
        notification = existing
        notification.email_id = email_id if email_id is not None else notification.email_id
        notification.event_id = event_id if event_id is not None else notification.event_id
        notification.notification_type = notification_type
        notification.recipient = recipient or "not-configured"
        notification.message = safe_message
        notification.status = "pending"
        notification.error_message = None
        notification.retry_count = (notification.retry_count or 0) + 1
    else:
        notification = Notification(
            email_id=email_id,
            event_id=event_id,
            notification_type=notification_type,
            recipient=recipient or "not-configured",
            message=safe_message,
            provider="meta_whatsapp_cloud",
            status="pending",
            idempotency_key=idempotency_key,
        )
        db.add(notification)
    db.commit()
    db.refresh(notification)

    # Validate configuration — never pretend a message was sent
    missing = []
    if not settings.WHATSAPP_ACCESS_TOKEN.strip():
        missing.append("WHATSAPP_ACCESS_TOKEN")
    if not settings.WHATSAPP_PHONE_NUMBER_ID.strip():
        missing.append("WHATSAPP_PHONE_NUMBER_ID")
    if not recipient:
        missing.append("WHATSAPP_RECIPIENT_NUMBER")

    if missing:
        notification.status = "not_configured"
        notification.error_message = (
            f"Meta WhatsApp Cloud API is not configured. Missing environment variables: {', '.join(missing)}. "
            "Configure them in .env and restart the backend."
        )
        db.commit()
        db.refresh(notification)
        logger.warning("WhatsApp not configured: missing %s", ", ".join(missing))
        return notification

    return _execute_meta_api_send(db, notification, use_template=use_template)


def _execute_meta_api_send(
    db: Session,
    notification: Notification,
    *,
    use_template: bool = False,
) -> Notification:
    settings = get_settings()
    url = (
        f"https://graph.facebook.com/{settings.WHATSAPP_API_VERSION}/"
        f"{settings.WHATSAPP_PHONE_NUMBER_ID}/messages"
    )
    headers = {
        "Authorization": f"Bearer {settings.WHATSAPP_ACCESS_TOKEN.strip()}",
        "Content-Type": "application/json",
    }

    if use_template and settings.WHATSAPP_TEMPLATE_NAME.strip():
        payload: dict = {
            "messaging_product": "whatsapp",
            "to": notification.recipient,
            "type": "template",
            "template": {
                "name": settings.WHATSAPP_TEMPLATE_NAME.strip(),
                "language": {"code": settings.WHATSAPP_TEMPLATE_LANGUAGE.strip() or "en_US"},
            },
        }
    else:
        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": notification.recipient,
            "type": "text",
            "text": {
                "preview_url": False,
                "body": notification.message,
            },
        }

    try:
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(url, headers=headers, json=payload)

        data = {}
        try:
            data = resp.json()
        except Exception:
            data = {"raw": resp.text[:500]}

        if 200 <= resp.status_code < 300 and data.get("messages"):
            msg_id = data["messages"][0].get("id")
            notification.provider_message_id = msg_id
            notification.status = "sent"
            notification.error_message = None
            notification.sent_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(notification)
            logger.info("WhatsApp message sent via Meta Cloud API. wamid=%s", msg_id)
            return notification

        err_obj = data.get("error") or {}
        err_code = err_obj.get("code")
        err_msg = err_obj.get("message") or f"HTTP {resp.status_code}: {str(data)[:300]}"
        err_detail = f"Meta API Error (code={err_code}, http={resp.status_code}): {err_msg}"

        # If outside 24h window (131047) and a template is configured, inform clearly or retry once with template
        if err_code == 131047 and not use_template and settings.WHATSAPP_TEMPLATE_NAME.strip():
            logger.info("24h WhatsApp window expired (131047); retrying with configured template.")
            return _execute_meta_api_send(db, notification, use_template=True)

        notification.status = "failed"
        notification.error_message = err_detail
        db.commit()
        db.refresh(notification)
        logger.error("WhatsApp delivery failed: %s", err_detail)
        return notification

    except httpx.TimeoutException:
        notification.status = "failed"
        notification.error_message = "Request to Meta WhatsApp Cloud API timed out after 20s."
        db.commit()
        db.refresh(notification)
        return notification
    except Exception as exc:
        notification.status = "failed"
        notification.error_message = f"Unexpected error calling Meta WhatsApp Cloud API: {exc}"
        db.commit()
        db.refresh(notification)
        return notification


def retry_notification(db: Session, notification_id: int) -> Notification:
    notification = db.query(Notification).filter(Notification.id == notification_id).first()
    if not notification:
        raise ValueError("Notification not found.")
    if notification.status == "sent":
        return notification  # Never send duplicates for already delivered messages
    if notification.retry_count >= 5:
        raise ValueError("Maximum retry attempts (5) reached for this notification.")

    settings = get_settings()
    if not settings.is_whatsapp_configured:
        notification.status = "not_configured"
        notification.error_message = "Meta WhatsApp Cloud API credentials are missing in .env."
        db.commit()
        db.refresh(notification)
        return notification

    # If the notification was originally logged before WhatsApp was configured, populate current recipient
    if not notification.recipient or notification.recipient == "not-configured":
        notification.recipient = normalize_recipient(settings.WHATSAPP_RECIPIENT_NUMBER)

    notification.retry_count += 1
    notification.status = "pending"
    db.commit()
    return _execute_meta_api_send(db, notification)


def verify_whatsapp_credentials() -> dict:
    """Call Meta Graph API Phone Number endpoint to validate token and Phone Number ID live."""
    settings = get_settings()
    missing = []
    if not settings.WHATSAPP_ACCESS_TOKEN.strip():
        missing.append("WHATSAPP_ACCESS_TOKEN")
    if not settings.WHATSAPP_PHONE_NUMBER_ID.strip():
        missing.append("WHATSAPP_PHONE_NUMBER_ID")
    if not settings.WHATSAPP_RECIPIENT_NUMBER.strip():
        missing.append("WHATSAPP_RECIPIENT_NUMBER")
    if missing:
        return {
            "ok": False,
            "error": f"Missing environment variables: {', '.join(missing)}",
        }

    url = (
        f"https://graph.facebook.com/{settings.WHATSAPP_API_VERSION}/"
        f"{settings.WHATSAPP_PHONE_NUMBER_ID.strip()}"
    )
    headers = {"Authorization": f"Bearer {settings.WHATSAPP_ACCESS_TOKEN.strip()}"}
    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(url, headers=headers, params={"fields": "display_phone_number,verified_name,quality_rating"})
        data = resp.json() if resp.content else {}
        if 200 <= resp.status_code < 300 and data.get("id"):
            return {
                "ok": True,
                "phone_number_id": data.get("id"),
                "display_phone_number": data.get("display_phone_number"),
                "verified_name": data.get("verified_name"),
                "quality_rating": data.get("quality_rating"),
                "recipient_masked": mask_phone_number(settings.WHATSAPP_RECIPIENT_NUMBER),
            }
        err_msg = (data.get("error") or {}).get("message") or f"HTTP {resp.status_code}"
        return {"ok": False, "error": f"Meta Graph API rejected credentials: {err_msg}"}
    except Exception as exc:
        return {"ok": False, "error": f"Failed to reach Meta Graph API: {exc}"}
