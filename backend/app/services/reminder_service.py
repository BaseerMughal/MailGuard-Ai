from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from sqlalchemy.orm import Session

from app.core.security import configure_logging
from app.database.init_db import get_settings_dict
from app.models.models import Email, EmailAnalysis, ExtractedEvent, Reminder, User
from app.services.whatsapp_service import (
    format_reminder_whatsapp_message,
    send_whatsapp_message,
)

logger = configure_logging()


def parse_event_datetime_utc(event: ExtractedEvent) -> datetime | None:
    """Resolve an ExtractedEvent's date/time or deadline in its timezone into UTC."""
    tz_name = event.timezone or "Asia/Karachi"
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = ZoneInfo("Asia/Karachi")

    date_str = event.event_date
    time_str = event.start_time

    # Fall back to deadline if event_date is not set
    if not date_str and event.deadline:
        parts = event.deadline.strip().replace("T", " ").split(" ")
        date_str = parts[0]
        if len(parts) > 1 and not time_str:
            time_str = parts[1][:5]

    if not date_str:
        return None

    try:
        year, month, day = [int(p) for p in date_str.strip()[:10].split("-")]
        hour, minute = 9, 0  # Default morning reminder anchor if only date is known
        if time_str:
            t_parts = time_str.strip().split(":")
            hour = max(0, min(23, int(t_parts[0])))
            minute = max(0, min(59, int(t_parts[1]) if len(t_parts) > 1 else 0))
        local_dt = datetime(year, month, day, hour, minute, tzinfo=tz)
        return local_dt.astimezone(timezone.utc)
    except Exception:
        return None


def sync_reminders_for_event(db: Session, event: ExtractedEvent, user_id: int) -> list[Reminder]:
    """
    Create, update, or cancel reminders for an ExtractedEvent.
    - Cancels pending reminders if event is cancelled or completed.
    - Never schedules reminders for past events.
    - Prevents duplicate reminders via unique (event_id, reminder_type).
    - Updates scheduled_at if event date/time changes.
    """
    settings_map = get_settings_dict(db, user_id)
    reminders_enabled = settings_map.get("reminders_enabled", "true").lower() == "true"
    one_day_enabled = settings_map.get("reminder_one_day_enabled", "true").lower() == "true"
    one_hour_enabled = settings_map.get("reminder_one_hour_enabled", "true").lower() == "true"

    existing = {
        r.reminder_type: r
        for r in db.query(Reminder).filter(Reminder.event_id == event.id).all()
    }

    if event.status in ("cancelled", "completed"):
        for rem in existing.values():
            if rem.status == "pending":
                rem.status = "cancelled"
        db.commit()
        return list(existing.values())

    event_utc = parse_event_datetime_utc(event)
    now_utc = datetime.now(timezone.utc)
    if not event_utc or event_utc <= now_utc:
        # Past or undated event — cancel any leftover pending reminders, do not schedule new ones
        for rem in existing.values():
            if rem.status == "pending":
                rem.status = "skipped"
        db.commit()
        return list(existing.values())

    targets: list[tuple[str, datetime, bool]] = [
        ("one_day_before", event_utc - timedelta(days=1), reminders_enabled and one_day_enabled),
        ("one_hour_before", event_utc - timedelta(hours=1), reminders_enabled and one_hour_enabled),
    ]

    updated_list: list[Reminder] = []
    for rem_type, scheduled_at, is_enabled in targets:
        if scheduled_at <= now_utc:
            # Do not schedule reminders in the past
            if rem_type in existing and existing[rem_type].status == "pending":
                existing[rem_type].status = "skipped"
            continue

        if rem_type in existing:
            rem = existing[rem_type]
            if rem.status in ("pending", "cancelled", "skipped"):
                rem.scheduled_at = scheduled_at
                rem.enabled = is_enabled
                rem.status = "pending" if is_enabled else "skipped"
            updated_list.append(rem)
        else:
            rem = Reminder(
                event_id=event.id,
                reminder_type=rem_type,
                scheduled_at=scheduled_at,
                status="pending" if is_enabled else "skipped",
                enabled=is_enabled,
            )
            db.add(rem)
            updated_list.append(rem)

    db.commit()
    for r in updated_list:
        db.refresh(r)
    return updated_list


def process_due_reminders(db: Session) -> dict[str, int]:
    """Dispatch all pending enabled reminders whose scheduled_at <= now."""
    now_utc = datetime.now(timezone.utc)
    due = (
        db.query(Reminder)
        .filter(
            Reminder.status == "pending",
            Reminder.enabled.is_(True),
            Reminder.scheduled_at <= now_utc,
        )
        .all()
    )

    stats = {"checked": len(due), "sent": 0, "skipped": 0, "failed": 0}
    for rem in due:
        event = db.query(ExtractedEvent).filter(ExtractedEvent.id == rem.event_id).first()
        if not event or event.status in ("cancelled", "completed"):
            rem.status = "cancelled"
            stats["skipped"] += 1
            db.commit()
            continue

        event_utc = parse_event_datetime_utc(event)
        if event_utc and event_utc < now_utc - timedelta(minutes=15):
            rem.status = "skipped"
            stats["skipped"] += 1
            db.commit()
            continue

        msg = format_reminder_whatsapp_message(event, rem.reminder_type)
        idem_key = f"reminder:{rem.id}:{rem.reminder_type}:{rem.scheduled_at.isoformat()}"
        notif = send_whatsapp_message(
            db,
            msg,
            email_id=event.email_id,
            event_id=event.id,
            notification_type="reminder",
            idempotency_key=idem_key,
        )
        if notif.status == "sent":
            rem.status = "sent"
            rem.sent_at = now_utc
            stats["sent"] += 1
        elif notif.status == "not_configured":
            rem.status = "failed"
            stats["failed"] += 1
        else:
            rem.status = "failed"
            stats["failed"] += 1
        db.commit()

    return stats


def build_daily_digest_summary(db: Session, tz_name: str = "Asia/Karachi") -> dict:
    """Compile today's real database intelligence into a structured Daily Digest."""
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = ZoneInfo("Asia/Karachi")

    now_local = datetime.now(tz)
    start_of_day_utc = now_local.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)
    today_iso = now_local.strftime("%Y-%m-%d")
    next_7_days_iso = (now_local + timedelta(days=7)).strftime("%Y-%m-%d")

    important_today = (
        db.query(Email)
        .join(EmailAnalysis, EmailAnalysis.email_id == Email.id)
        .filter(
            Email.received_at >= start_of_day_utc,
            EmailAnalysis.importance.in_(["Critical", "High"]),
        )
        .order_by(Email.received_at.desc())
        .all()
    )

    suspicious_today = (
        db.query(Email)
        .join(EmailAnalysis, EmailAnalysis.email_id == Email.id)
        .filter(
            Email.received_at >= start_of_day_utc,
            EmailAnalysis.is_suspicious.is_(True),
        )
        .all()
    )

    upcoming_events = (
        db.query(ExtractedEvent)
        .filter(
            ExtractedEvent.status.in_(["confirmed", "updated", "needs_review"]),
            ExtractedEvent.event_date.isnot(None),
            ExtractedEvent.event_date >= today_iso,
            ExtractedEvent.event_date <= next_7_days_iso,
        )
        .order_by(ExtractedEvent.event_date.asc(), ExtractedEvent.start_time.asc())
        .all()
    )

    deadlines = (
        db.query(ExtractedEvent)
        .filter(
            ExtractedEvent.status.in_(["confirmed", "updated", "needs_review"]),
            ExtractedEvent.deadline.isnot(None),
            ExtractedEvent.deadline >= today_iso,
        )
        .order_by(ExtractedEvent.deadline.asc())
        .limit(10)
        .all()
    )

    pending_actions = (
        db.query(Email)
        .join(EmailAnalysis, EmailAnalysis.email_id == Email.id)
        .filter(
            EmailAnalysis.action_required.is_(True),
            EmailAnalysis.is_suspicious.is_(False),
        )
        .order_by(Email.received_at.desc())
        .limit(8)
        .all()
    )

    lines = [
        f"MAILGUARD AI — DAILY DIGEST ({today_iso})",
        "",
        f"Important Emails Today: {len(important_today)}",
        f"Upcoming Meetings & Conferences (7 days): {len(upcoming_events)}",
        f"Active Deadlines: {len(deadlines)}",
        f"Suspicious Emails Flagged Today: {len(suspicious_today)}",
    ]

    if important_today:
        lines.append("")
        lines.append("Top Important Emails:")
        for e in important_today[:5]:
            imp = e.analysis.importance if e.analysis else "High"
            lines.append(f"- [{imp}] {e.subject} (from {e.sender})")

    if upcoming_events:
        lines.append("")
        lines.append("Upcoming Schedule:")
        for ev in upcoming_events[:5]:
            t = f" at {ev.start_time}" if ev.start_time else ""
            lines.append(f"- {ev.event_title} — {ev.event_date}{t}")

    if deadlines:
        lines.append("")
        lines.append("Upcoming Deadlines:")
        for dl in deadlines[:5]:
            lines.append(f"- {dl.event_title} (Due: {dl.deadline})")

    if pending_actions:
        lines.append("")
        lines.append("Pending Actions:")
        for e in pending_actions[:4]:
            act = (e.analysis.required_action_summary if e.analysis else None) or e.subject
            lines.append(f"- {act}")

    message = "\n".join(lines)
    return {
        "date": today_iso,
        "timezone": tz_name,
        "important_emails_today": len(important_today),
        "upcoming_events_count": len(upcoming_events),
        "deadlines_count": len(deadlines),
        "suspicious_today_count": len(suspicious_today),
        "pending_actions_count": len(pending_actions),
        "message": message,
    }


def send_daily_digest(db: Session, user: User, force: bool = False) -> dict:
    settings_map = get_settings_dict(db, user.id)
    if not force and settings_map.get("daily_digest_enabled", "true").lower() != "true":
        return {"skipped": True, "reason": "Daily digest is disabled in settings."}

    tz_name = settings_map.get("timezone", "Asia/Karachi")
    digest = build_daily_digest_summary(db, tz_name=tz_name)
    idem_key = None if force else f"daily-digest:{digest['date']}"
    notif = send_whatsapp_message(
        db,
        digest["message"],
        notification_type="digest",
        idempotency_key=idem_key,
    )
    return {
        "digest": digest,
        "notification_id": notif.id,
        "status": notif.status,
        "provider_message_id": notif.provider_message_id,
        "error_message": notif.error_message,
    }
