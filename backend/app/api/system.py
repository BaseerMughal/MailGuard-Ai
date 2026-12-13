from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.database.init_db import set_setting
from app.database.session import get_db
from app.models.models import User
from app.scheduler.manager import monitoring_scheduler
from app.services.demo_service import clear_demo_data, run_demo_mode_pipeline

router = APIRouter(prefix="/api", tags=["System"])


@router.get("/health")
def health_check():
    settings = get_settings()
    return {
        "status": "healthy",
        "app": settings.APP_NAME,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "monitoring_active": monitoring_scheduler.is_monitoring_active,
        "integrations": {
            "google_oauth": settings.is_google_oauth_configured,
            "gemini_api": settings.is_gemini_configured,
            "meta_whatsapp": settings.is_whatsapp_configured,
        },
    }


@router.post("/monitoring/start")
def start_monitoring(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    set_setting(db, user.id, "monitoring_enabled", "true")
    monitoring_scheduler.start_monitoring()
    return {
        "monitoring_active": monitoring_scheduler.is_monitoring_active,
        "poll_interval_minutes": monitoring_scheduler.poll_interval_minutes,
        "message": "Automatic Gmail monitoring resumed.",
    }


@router.post("/monitoring/stop")
def stop_monitoring(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    set_setting(db, user.id, "monitoring_enabled", "false")
    monitoring_scheduler.stop_monitoring()
    return {
        "monitoring_active": monitoring_scheduler.is_monitoring_active,
        "message": "Automatic Gmail monitoring paused.",
    }


@router.post("/demo/run")
def run_demo_mode(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Clearly labeled opt-in Demo Mode for university demonstrations when real Gmail
    is not yet connected. Executes the real 6-agent LangGraph pipeline on sample emails.
    """
    return run_demo_mode_pipeline(db, user)


@router.delete("/demo/clear", dependencies=[Depends(get_current_user)])
def clear_demo_mode(db: Session = Depends(get_db)):
    return clear_demo_data(db)
