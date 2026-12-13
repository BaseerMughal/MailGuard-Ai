from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends
from sqlalchemy import asc, desc, func
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.api.emails import _serialize_email
from app.api.events import _serialize_event
from app.api.notifications import _serialize_notification
from app.core.config import get_settings
from app.database.init_db import get_settings_dict
from app.database.session import get_db
from app.models.models import (
    AgentLog,
    Email,
    EmailAnalysis,
    ExtractedEvent,
    Notification,
    Reminder,
    User,
)
from app.scheduler.manager import monitoring_scheduler
from app.schemas.schemas import AgentLogOut
from app.services.gmail_service import get_active_gmail_connection, scan_progress_state

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"], dependencies=[Depends(get_current_user)])


@router.get("/overview")
def get_dashboard_overview(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    settings = get_settings()
    settings_map = get_settings_dict(db, user.id)
    tz_name = settings_map.get("timezone", "Asia/Karachi")
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = ZoneInfo("Asia/Karachi")

    now_local = datetime.now(tz)
    today_iso = now_local.strftime("%Y-%m-%d")

    conn = get_active_gmail_connection(db, user.id)

    total_emails = db.query(Email).count()
    important_emails_count = (
        db.query(EmailAnalysis)
        .filter(EmailAnalysis.importance.in_(["Critical", "High"]), EmailAnalysis.is_suspicious.is_(False))
        .count()
    )
    critical_emails_count = (
        db.query(EmailAnalysis)
        .filter(EmailAnalysis.importance == "Critical", EmailAnalysis.is_suspicious.is_(False))
        .count()
    )
    suspicious_emails_count = (
        db.query(EmailAnalysis).filter(EmailAnalysis.is_suspicious.is_(True)).count()
    )
    rescued_spam_count = (
        db.query(EmailAnalysis).filter(EmailAnalysis.rescued_from_spam.is_(True)).count()
    )
    upcoming_events_count = (
        db.query(ExtractedEvent)
        .filter(
            ExtractedEvent.status.in_(["confirmed", "updated", "needs_review"]),
            ExtractedEvent.event_date.isnot(None),
            ExtractedEvent.event_date >= today_iso,
        )
        .count()
    )
    pending_reminders_count = (
        db.query(Reminder)
        .filter(Reminder.status == "pending", Reminder.enabled.is_(True))
        .count()
    )
    notifications_sent_count = (
        db.query(Notification).filter(Notification.status == "sent").count()
    )

    # 1. Importance Distribution (real DB counts)
    dist_rows = (
        db.query(EmailAnalysis.importance, func.count(EmailAnalysis.id))
        .group_by(EmailAnalysis.importance)
        .all()
    )
    dist_map = {lvl: int(cnt) for lvl, cnt in dist_rows}
    importance_distribution = [
        {"name": lvl, "value": dist_map.get(lvl, 0)}
        for lvl in ["Critical", "High", "Medium", "Low", "Suspicious"]
    ]

    # 2. Email Activity Chart (last 7 days in configured timezone)
    activity_days: list[dict] = []
    seven_days_ago_utc = (now_local - timedelta(days=6)).replace(
        hour=0, minute=0, second=0, microsecond=0
    ).astimezone(timezone.utc)
    recent_emails_7d = (
        db.query(Email)
        .options(joinedload(Email.analysis))
        .filter(Email.received_at >= seven_days_ago_utc)
        .all()
    )

    buckets: dict[str, dict[str, int]] = {}
    for offset in range(6, -1, -1):
        day_dt = now_local - timedelta(days=offset)
        key = day_dt.strftime("%Y-%m-%d")
        buckets[key] = {
            "date": key,
            "label": day_dt.strftime("%b %d"),
            "total": 0,
            "important": 0,
            "suspicious": 0,
        }

    for em in recent_emails_7d:
        dt_aware = em.received_at if em.received_at.tzinfo else em.received_at.replace(tzinfo=timezone.utc)
        local_key = dt_aware.astimezone(tz).strftime("%Y-%m-%d")
        if local_key in buckets:
            buckets[local_key]["total"] += 1
            if em.analysis:
                if em.analysis.is_suspicious:
                    buckets[local_key]["suspicious"] += 1
                elif em.analysis.importance in ("Critical", "High"):
                    buckets[local_key]["important"] += 1

    activity_days = list(buckets.values())

    # 3. Recent Important Emails
    recent_important = (
        db.query(Email)
        .options(joinedload(Email.analysis), joinedload(Email.events))
        .join(EmailAnalysis, EmailAnalysis.email_id == Email.id)
        .filter(EmailAnalysis.importance.in_(["Critical", "High"]))
        .order_by(desc(Email.received_at))
        .limit(6)
        .all()
    )

    # 4. Upcoming Events (and calendar markers)
    upcoming_events = (
        db.query(ExtractedEvent)
        .options(joinedload(ExtractedEvent.email), joinedload(ExtractedEvent.reminders))
        .filter(ExtractedEvent.status.in_(["confirmed", "updated", "needs_review"]))
        .order_by(asc(ExtractedEvent.event_date), asc(ExtractedEvent.start_time))
        .limit(12)
        .all()
    )

    # 5. Recent WhatsApp Notifications
    recent_notifications = (
        db.query(Notification)
        .options(joinedload(Notification.email))
        .order_by(desc(Notification.created_at))
        .limit(6)
        .all()
    )

    # 6. Recent Agent Activity Logs
    recent_logs = (
        db.query(AgentLog)
        .order_by(desc(AgentLog.created_at), desc(AgentLog.id))
        .limit(10)
        .all()
    )

    # 7. Upcoming Reminders
    upcoming_reminders = (
        db.query(Reminder)
        .options(joinedload(Reminder.event))
        .filter(Reminder.status == "pending", Reminder.enabled.is_(True))
        .order_by(asc(Reminder.scheduled_at))
        .limit(6)
        .all()
    )

    active_automations = [
        {
            "name": "Gmail Inbox & Spam Polling",
            "active": monitoring_scheduler.is_monitoring_active and conn is not None,
            "schedule": f"Every {monitoring_scheduler.poll_interval_minutes} min",
            "detail": conn.email_address if conn else "Connect Gmail in Settings",
        },
        {
            "name": "LangGraph 6-Agent Pipeline",
            "active": settings.is_gemini_configured,
            "schedule": "On every new email",
            "detail": f"Model: {settings.GEMINI_MODEL}" if settings.is_gemini_configured else "Set GEMINI_API_KEY in .env",
        },
        {
            "name": "Meta WhatsApp Cloud Alerts",
            "active": settings.is_whatsapp_configured and settings_map.get("whatsapp_notifications_enabled", "true") == "true",
            "schedule": "Real-time on High/Critical/Suspicious",
            "detail": f"API {settings.WHATSAPP_API_VERSION}" if settings.is_whatsapp_configured else "Set WHATSAPP_* vars in .env",
        },
        {
            "name": "Event Reminder Scheduler",
            "active": settings_map.get("reminders_enabled", "true") == "true",
            "schedule": "1 day & 1 hour before event",
            "detail": f"{pending_reminders_count} pending reminder(s)",
        },
        {
            "name": "Daily Intelligence Digest",
            "active": settings_map.get("daily_digest_enabled", "true") == "true",
            "schedule": f"Daily at {settings_map.get('daily_digest_time', '08:00')} ({tz_name})",
            "detail": "Morning briefing summary",
        },
    ]

    has_demo = db.query(Email).filter(Email.is_demo.is_(True)).first() is not None

    return {
        "kpis": {
            "total_emails_scanned": total_emails,
            "important_emails": important_emails_count,
            "critical_emails": critical_emails_count,
            "suspicious_emails": suspicious_emails_count,
            "rescued_from_spam": rescued_spam_count,
            "upcoming_events": upcoming_events_count,
            "pending_reminders": pending_reminders_count,
            "notifications_sent": notifications_sent_count,
        },
        "status": {
            "gmail_connected": conn is not None,
            "gmail_email": conn.email_address if conn else None,
            "gmail_oauth_configured": settings.is_google_oauth_configured,
            "whatsapp_configured": settings.is_whatsapp_configured,
            "gemini_configured": settings.is_gemini_configured,
            "gemini_model": settings.GEMINI_MODEL,
            "monitoring_active": monitoring_scheduler.is_monitoring_active,
            "poll_interval_minutes": monitoring_scheduler.poll_interval_minutes,
            "timezone": tz_name,
            "today_iso": today_iso,
            "has_demo_data": has_demo,
            "scan_progress": dict(scan_progress_state),
        },
        "email_activity": activity_days,
        "importance_distribution": importance_distribution,
        "recent_important_emails": [_serialize_email(e) for e in recent_important],
        "upcoming_events": [_serialize_event(ev) for ev in upcoming_events],
        "recent_notifications": [_serialize_notification(n) for n in recent_notifications],
        "recent_agent_logs": [AgentLogOut.model_validate(l) for l in recent_logs],
        "upcoming_reminders": [
            {
                "id": r.id,
                "event_id": r.event_id,
                "reminder_type": r.reminder_type,
                "scheduled_at": r.scheduled_at,
                "status": r.status,
                "event_title": r.event.event_title if r.event else "Event",
                "event_date": r.event.event_date if r.event else None,
                "event_start_time": r.event.start_time if r.event else None,
            }
            for r in upcoming_reminders
        ],
        "active_automations": active_automations,
    }
