from urllib.parse import quote
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.database.session import get_db
from app.models.models import Email, User
from app.scheduler.manager import monitoring_scheduler
from app.schemas.schemas import IntegrationStatusOut
from app.services.gmail_service import (
    complete_google_oauth_callback,
    disconnect_gmail,
    generate_google_auth_url,
    get_active_gmail_connection,
)
from app.services.whatsapp_service import mask_phone_number

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.get("/google/login")
def google_login():
    settings = get_settings()
    if not settings.is_google_oauth_configured:
        raise HTTPException(
            status_code=400,
            detail=(
                "Google OAuth 2.0 is not configured yet. Please add GOOGLE_CLIENT_ID and "
                "GOOGLE_CLIENT_SECRET to your .env file and restart the backend."
            ),
        )
    auth_url, _ = generate_google_auth_url()
    return {"auth_url": auth_url, "scopes": ["https://www.googleapis.com/auth/gmail.readonly"]}


@router.get("/google/callback")
def google_callback(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    settings = get_settings()
    frontend = settings.FRONTEND_URL.rstrip("/")

    if error:
        return RedirectResponse(url=f"{frontend}/settings?gmail=error&reason={quote(error)}")
    if not code:
        return RedirectResponse(url=f"{frontend}/settings?gmail=error&reason=missing_authorization_code")

    try:
        conn = complete_google_oauth_callback(db, user, code=code, state=state)
        return RedirectResponse(url=f"{frontend}/settings?gmail=connected&email={quote(conn.email_address)}")
    except Exception as exc:
        return RedirectResponse(url=f"{frontend}/settings?gmail=error&reason={quote(str(exc)[:200])}")


@router.get("/status", response_model=IntegrationStatusOut)
def auth_status(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    settings = get_settings()
    conn = get_active_gmail_connection(db, user.id)
    has_demo = db.query(Email).filter(Email.is_demo.is_(True)).first() is not None

    return IntegrationStatusOut(
        gmail_oauth_configured=settings.is_google_oauth_configured,
        gmail_connected=conn is not None,
        gmail_email=conn.email_address if conn else None,
        gmail_last_synced_at=conn.last_synced_at if conn else None,
        gemini_configured=settings.is_gemini_configured,
        gemini_model=settings.GEMINI_MODEL,
        whatsapp_configured=settings.is_whatsapp_configured,
        whatsapp_api_version=settings.WHATSAPP_API_VERSION,
        whatsapp_recipient_masked=mask_phone_number(settings.WHATSAPP_RECIPIENT_NUMBER),
        monitoring_active=monitoring_scheduler.is_monitoring_active,
        poll_interval_minutes=monitoring_scheduler.poll_interval_minutes,
        has_demo_data=has_demo,
    )


@router.post("/disconnect")
def auth_disconnect(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    disconnected = disconnect_gmail(db, user)
    return {
        "disconnected": disconnected,
        "message": "Gmail account disconnected and OAuth tokens revoked from local storage.",
    }
