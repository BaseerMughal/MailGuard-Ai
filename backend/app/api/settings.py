import json
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import reload_settings
from app.database.init_db import get_settings_dict, set_setting
from app.database.session import get_db
from app.models.models import User
from app.scheduler.manager import monitoring_scheduler
from app.schemas.schemas import SettingsPayload
from app.services.gemini_service import test_gemini_connection

router = APIRouter(prefix="/api/settings", tags=["Settings"], dependencies=[Depends(get_current_user)])


def _to_bool(val: str, default: bool = True) -> bool:
    if val is None:
        return default
    return val.strip().lower() == "true"


@router.get("", response_model=SettingsPayload)
def get_application_settings(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    m = get_settings_dict(db, user.id)
    try:
        levels = json.loads(m.get("notify_importance_levels", '["Critical", "High"]'))
    except Exception:
        levels = ["Critical", "High"]

    return SettingsPayload(
        monitoring_enabled=_to_bool(m.get("monitoring_enabled", "true")),
        poll_interval_minutes=int(m.get("poll_interval_minutes", "3")),
        historical_scan_days=int(m.get("historical_scan_days", "30")),
        timezone=m.get("timezone", "Asia/Karachi"),
        notify_importance_levels=levels,
        notify_suspicious_alerts=_to_bool(m.get("notify_suspicious_alerts", "true")),
        notify_rescued_spam=_to_bool(m.get("notify_rescued_spam", "true")),
        reminders_enabled=_to_bool(m.get("reminders_enabled", "true")),
        reminder_initial_enabled=_to_bool(m.get("reminder_initial_enabled", "true")),
        reminder_one_day_enabled=_to_bool(m.get("reminder_one_day_enabled", "true")),
        reminder_one_hour_enabled=_to_bool(m.get("reminder_one_hour_enabled", "true")),
        daily_digest_enabled=_to_bool(m.get("daily_digest_enabled", "true")),
        daily_digest_time=m.get("daily_digest_time", "08:00"),
        whatsapp_notifications_enabled=_to_bool(m.get("whatsapp_notifications_enabled", "true")),
    )


@router.put("", response_model=SettingsPayload)
def update_application_settings(
    payload: SettingsPayload,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    updates = {
        "monitoring_enabled": str(payload.monitoring_enabled).lower(),
        "poll_interval_minutes": str(payload.poll_interval_minutes),
        "historical_scan_days": str(payload.historical_scan_days),
        "timezone": payload.timezone,
        "notify_importance_levels": json.dumps(payload.notify_importance_levels),
        "notify_suspicious_alerts": str(payload.notify_suspicious_alerts).lower(),
        "notify_rescued_spam": str(payload.notify_rescued_spam).lower(),
        "reminders_enabled": str(payload.reminders_enabled).lower(),
        "reminder_initial_enabled": str(payload.reminder_initial_enabled).lower(),
        "reminder_one_day_enabled": str(payload.reminder_one_day_enabled).lower(),
        "reminder_one_hour_enabled": str(payload.reminder_one_hour_enabled).lower(),
        "daily_digest_enabled": str(payload.daily_digest_enabled).lower(),
        "daily_digest_time": payload.daily_digest_time,
        "whatsapp_notifications_enabled": str(payload.whatsapp_notifications_enabled).lower(),
    }
    for k, v in updates.items():
        set_setting(db, user.id, k, v)

    # Apply live scheduler configuration changes immediately
    if payload.monitoring_enabled:
        monitoring_scheduler.start_monitoring(payload.poll_interval_minutes)
    else:
        monitoring_scheduler.stop_monitoring()

    monitoring_scheduler.configure_daily_digest(
        enabled=payload.daily_digest_enabled,
        digest_time=payload.daily_digest_time,
        tz_name=payload.timezone,
    )

    return payload


@router.post("/reload-env")
def reload_environment_config():
    """Reload .env credentials dynamically without restarting the backend server."""
    cfg = reload_settings()
    return {
        "reloaded": True,
        "google_oauth_configured": cfg.is_google_oauth_configured,
        "gemini_configured": cfg.is_gemini_configured,
        "gemini_model": cfg.GEMINI_MODEL,
        "whatsapp_configured": cfg.is_whatsapp_configured,
    }


@router.post("/test-gemini")
def test_gemini_api():
    """Run a live connectivity test against the configured Gemini API model."""
    return test_gemini_connection()
