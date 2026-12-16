from urllib.parse import quote
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_authenticated_user
from app.core.config import get_settings
from app.core.security import create_access_token, hash_password, verify_password
from app.database.init_db import init_db
from app.database.session import get_db
from app.models.models import Email, User
from app.scheduler.manager import monitoring_scheduler
from app.schemas.schemas import (
    AuthTokenResponse,
    AuthUserOut,
    IntegrationStatusOut,
    LoginRequest,
    RegisterRequest,
    SetupStatusOut,
)
from app.services.gmail_service import (
    complete_google_oauth_callback,
    disconnect_gmail,
    generate_google_auth_url,
    get_active_gmail_connection,
)
from app.services.whatsapp_service import mask_phone_number

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


# ============================================================
# User Sign In / Sign Up / Session Endpoints
# ============================================================


@router.get("/setup-status", response_model=SetupStatusOut)
def auth_setup_status(db: Session = Depends(get_db)):
    registered = db.query(User).filter(User.password_hash.isnot(None)).first()
    if registered:
        return SetupStatusOut(has_registered_account=True, workspace_email=registered.email)
    existing = db.query(User).first()
    suggested_email = (
        existing.email if existing and existing.email != "local@mailguard.ai" else None
    )
    return SetupStatusOut(has_registered_account=False, workspace_email=suggested_email)


@router.post("/register", response_model=AuthTokenResponse)
def register_account(payload: RegisterRequest, db: Session = Depends(get_db)):
    normalized_email = payload.email.strip().lower()
    if "@" not in normalized_email or "." not in normalized_email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    existing_same = db.query(User).filter(User.email == normalized_email).first()
    if existing_same and existing_same.password_hash:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Please sign in instead.",
        )

    # If no account has a password yet, upgrade the default workspace user so Gmail/settings stay linked
    any_registered = db.query(User).filter(User.password_hash.isnot(None)).first()
    if not any_registered:
        workspace_user = existing_same or db.query(User).first()
        if not workspace_user:
            workspace_user = init_db(db)
        workspace_user.name = payload.name.strip()
        workspace_user.email = normalized_email
        workspace_user.password_hash = hash_password(payload.password)
        db.commit()
        db.refresh(workspace_user)
        user = workspace_user
    else:
        user = User(
            name=payload.name.strip(),
            email=normalized_email,
            password_hash=hash_password(payload.password),
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    token = create_access_token(user.id, user.email, user.name)
    return AuthTokenResponse(access_token=token, user=AuthUserOut.model_validate(user))


@router.post("/login", response_model=AuthTokenResponse)
def login_account(payload: LoginRequest, db: Session = Depends(get_db)):
    normalized_email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()
    if not user or not user.password_hash or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password. Please check your credentials and try again.",
        )

    token = create_access_token(user.id, user.email, user.name)
    return AuthTokenResponse(access_token=token, user=AuthUserOut.model_validate(user))


@router.get("/me", response_model=AuthUserOut)
def get_me(user: User = Depends(require_authenticated_user)):
    return AuthUserOut.model_validate(user)


@router.post("/logout")
def logout_account():
    return {"ok": True, "message": "Signed out successfully."}


# ============================================================
# Gmail OAuth 2.0 Integration Endpoints
# ============================================================


@router.get("/google/login")
def google_login(user: User = Depends(get_current_user)):
    settings = get_settings()
    if not settings.is_google_oauth_configured:
        raise HTTPException(
            status_code=400,
            detail=(
                "Google OAuth 2.0 is not configured yet. Please add GOOGLE_CLIENT_ID and "
                "GOOGLE_CLIENT_SECRET to your .env file and restart the backend."
            ),
        )
    auth_url, _ = generate_google_auth_url(user_id=user.id)
    return {"auth_url": auth_url, "scopes": ["https://www.googleapis.com/auth/gmail.readonly"]}


@router.get("/google/callback")
def google_callback(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    frontend = settings.FRONTEND_URL.split(",")[0].strip().rstrip("/")

    if error:
        return RedirectResponse(url=f"{frontend}/settings?gmail=error&reason={quote(error)}")
    if not code:
        return RedirectResponse(url=f"{frontend}/settings?gmail=error&reason=missing_authorization_code")

    try:
        conn = complete_google_oauth_callback(db, None, code=code, state=state)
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
