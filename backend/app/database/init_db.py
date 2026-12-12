import json
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.database.session import Base, engine
from app.models.models import ApplicationSetting, User


DEFAULT_SETTINGS_MAP: dict[str, str] = {
    "monitoring_enabled": "true",
    "poll_interval_minutes": "3",
    "historical_scan_days": "30",
    "timezone": "Asia/Karachi",
    "notify_importance_levels": json.dumps(["Critical", "High"]),
    "notify_suspicious_alerts": "true",
    "notify_rescued_spam": "true",
    "reminders_enabled": "true",
    "reminder_initial_enabled": "true",
    "reminder_one_day_enabled": "true",
    "reminder_one_hour_enabled": "true",
    "daily_digest_enabled": "true",
    "daily_digest_time": "08:00",
    "whatsapp_notifications_enabled": "true",
}


def init_db(db: Session) -> User:
    """Create tables if needed and ensure default user and settings exist."""
    Base.metadata.create_all(bind=engine)
    settings = get_settings()

    user = db.query(User).first()
    if not user:
        user = User(name="MailGuard Workspace", email="local@mailguard.ai")
        db.add(user)
        db.commit()
        db.refresh(user)

    existing_keys = {
        row.setting_key
        for row in db.query(ApplicationSetting).filter(ApplicationSetting.user_id == user.id).all()
    }

    defaults = dict(DEFAULT_SETTINGS_MAP)
    defaults["poll_interval_minutes"] = str(settings.DEFAULT_POLL_INTERVAL_MINUTES)
    defaults["historical_scan_days"] = str(settings.DEFAULT_SCAN_DAYS)
    defaults["timezone"] = settings.DEFAULT_TIMEZONE
    defaults["daily_digest_time"] = (
        f"{settings.DEFAULT_DAILY_DIGEST_HOUR:02d}:{settings.DEFAULT_DAILY_DIGEST_MINUTE:02d}"
    )

    added = False
    for key, value in defaults.items():
        if key not in existing_keys:
            db.add(ApplicationSetting(user_id=user.id, setting_key=key, setting_value=value))
            added = True
    if added:
        db.commit()

    return user


def get_settings_dict(db: Session, user_id: int) -> dict[str, str]:
    rows = db.query(ApplicationSetting).filter(ApplicationSetting.user_id == user_id).all()
    result = dict(DEFAULT_SETTINGS_MAP)
    for row in rows:
        result[row.setting_key] = row.setting_value
    return result


def set_setting(db: Session, user_id: int, key: str, value: str) -> None:
    row = (
        db.query(ApplicationSetting)
        .filter(ApplicationSetting.user_id == user_id, ApplicationSetting.setting_key == key)
        .first()
    )
    if row:
        row.setting_value = value
    else:
        db.add(ApplicationSetting(user_id=user_id, setting_key=key, setting_value=value))
    db.commit()
