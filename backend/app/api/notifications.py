from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse
from sqlalchemy import desc
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.database.session import get_db
from app.models.models import Notification
from app.schemas.schemas import NotificationOut, TestNotificationRequest
from app.services.whatsapp_service import (
    mask_phone_number,
    retry_notification,
    send_whatsapp_message,
    verify_whatsapp_credentials,
)

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


def _serialize_notification(n: Notification) -> NotificationOut:
    return NotificationOut(
        id=n.id,
        email_id=n.email_id,
        event_id=n.event_id,
        notification_type=n.notification_type,
        recipient=n.recipient,
        message=n.message,
        provider=n.provider,
        provider_message_id=n.provider_message_id,
        status=n.status,
        error_message=n.error_message,
        retry_count=n.retry_count,
        sent_at=n.sent_at,
        created_at=n.created_at,
        email_subject=n.email.subject if n.email else None,
        email_sender=n.email.sender if n.email else None,
    )


@router.get("", response_model=list[NotificationOut], dependencies=[Depends(get_current_user)])
def list_notifications(
    status: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    q = db.query(Notification).options(joinedload(Notification.email))
    if status and status != "all":
        q = q.filter(Notification.status == status)
    rows = q.order_by(desc(Notification.created_at)).limit(limit).all()
    return [_serialize_notification(n) for n in rows]


@router.get("/status", dependencies=[Depends(get_current_user)])
def notification_integration_status(db: Session = Depends(get_db)):
    settings = get_settings()
    missing = []
    if not settings.WHATSAPP_ACCESS_TOKEN.strip():
        missing.append("WHATSAPP_ACCESS_TOKEN")
    if not settings.WHATSAPP_PHONE_NUMBER_ID.strip():
        missing.append("WHATSAPP_PHONE_NUMBER_ID")
    if not settings.WHATSAPP_RECIPIENT_NUMBER.strip():
        missing.append("WHATSAPP_RECIPIENT_NUMBER")

    total = db.query(Notification).count()
    sent = db.query(Notification).filter(Notification.status == "sent").count()
    failed = db.query(Notification).filter(Notification.status == "failed").count()
    not_configured = db.query(Notification).filter(Notification.status == "not_configured").count()

    return {
        "configured": settings.is_whatsapp_configured,
        "provider": "Official Meta WhatsApp Cloud API",
        "api_version": settings.WHATSAPP_API_VERSION,
        "phone_number_id_set": bool(settings.WHATSAPP_PHONE_NUMBER_ID.strip()),
        "business_account_id_set": bool(settings.WHATSAPP_BUSINESS_ACCOUNT_ID.strip()),
        "recipient_masked": mask_phone_number(settings.WHATSAPP_RECIPIENT_NUMBER),
        "template_name": settings.WHATSAPP_TEMPLATE_NAME or None,
        "missing_env_vars": missing,
        "stats": {
            "total": total,
            "sent": sent,
            "failed": failed,
            "not_configured": not_configured,
        },
    }


@router.post("/test", response_model=NotificationOut, dependencies=[Depends(get_current_user)])
def send_test_notification(
    payload: TestNotificationRequest | None = None,
    db: Session = Depends(get_db),
):
    req = payload or TestNotificationRequest()
    msg = (
        req.custom_message.strip()
        if req.custom_message and req.custom_message.strip()
        else (
            "MAILGUARD AI — CONNECTION TEST\n\n"
            "Your Official Meta WhatsApp Cloud API integration is active.\n"
            "MailGuard AI will deliver critical email alerts, rescued Spam notifications, "
            "and upcoming event reminders here."
        )
    )
    notif = send_whatsapp_message(
        db,
        msg,
        recipient_override=req.recipient,
        notification_type="test",
        use_template=req.use_template,
    )
    return _serialize_notification(notif)


@router.post("/{notification_id}/retry", response_model=NotificationOut, dependencies=[Depends(get_current_user)])
def retry_failed_notification(notification_id: int, db: Session = Depends(get_db)):
    try:
        notif = retry_notification(db, notification_id)
        return _serialize_notification(notif)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/verify", dependencies=[Depends(get_current_user)])
def verify_meta_whatsapp():
    """Live verification against Meta Graph API for access token & phone number ID."""
    return verify_whatsapp_credentials()


@router.get("/webhook")
def whatsapp_webhook_verify(
    hub_mode: str | None = Query(default=None, alias="hub.mode"),
    hub_verify_token: str | None = Query(default=None, alias="hub.verify_token"),
    hub_challenge: str | None = Query(default=None, alias="hub.challenge"),
):
    """Official Meta WhatsApp Cloud API Webhook verification endpoint."""
    settings = get_settings()
    if hub_mode == "subscribe" and hub_verify_token == settings.WHATSAPP_VERIFY_TOKEN and hub_challenge:
        return PlainTextResponse(content=hub_challenge, status_code=200)
    raise HTTPException(status_code=403, detail="Webhook verification token mismatch.")


@router.post("/webhook")
async def whatsapp_webhook_receive(request: Request, db: Session = Depends(get_db)):
    """Receive Meta WhatsApp delivery status updates (delivered/read/failed)."""
    payload = await request.json()
    updated = 0
    for entry in payload.get("entry") or []:
        for change in entry.get("changes") or []:
            statuses = (change.get("value") or {}).get("statuses") or []
            for st in statuses:
                wamid = st.get("id")
                state = st.get("status")
                if not wamid:
                    continue
                notif = (
                    db.query(Notification)
                    .filter(Notification.provider_message_id == wamid)
                    .first()
                )
                if notif and state == "failed":
                    errs = st.get("errors") or []
                    notif.status = "failed"
                    if errs:
                        notif.error_message = errs[0].get("title") or errs[0].get("message")
                    updated += 1
    if updated:
        db.commit()
    return {"received": True, "updated": updated}
