import time
from sqlalchemy.orm import Session

from app.agents.monitoring_agent import record_agent_log
from app.models.models import Email, EmailAnalysis, ExtractedEvent
from app.services.reminder_service import sync_reminders_for_event
from app.services.whatsapp_service import format_email_whatsapp_message, send_whatsapp_message


def run_notification_agent(
    db: Session,
    *,
    email: Email,
    user_id: int,
    analysis_id: int,
    event_ids: list[int],
    should_notify: bool,
    run_id: str,
) -> dict:
    """
    Agent 6: WhatsApp Notification Agent
    - Formats professional WhatsApp message using extracted intelligence
    - Sends via Official Meta WhatsApp Cloud API (never fakes success)
    - Records delivery status, message ID, or exact API error
    - Schedules/updates/cancels reminders for all persisted events
    """
    t0 = time.perf_counter()
    analysis = db.query(EmailAnalysis).filter(EmailAnalysis.id == analysis_id).first()
    events = (
        db.query(ExtractedEvent).filter(ExtractedEvent.id.in_(event_ids)).all()
        if event_ids
        else []
    )

    # Always synchronize reminders for extracted events (including updates & cancellations)
    reminders_synced = 0
    for ev in events:
        rems = sync_reminders_for_event(db, ev, user_id=user_id)
        reminders_synced += len(rems)

    notification_status = "skipped"
    notification_id = None
    provider_message_id = None
    error_message = None

    if should_notify and analysis:
        msg = format_email_whatsapp_message(email, analysis, events)
        idem_key = f"email:{email.id}:notify"
        notif = send_whatsapp_message(
            db,
            msg,
            email_id=email.id,
            event_id=events[0].id if events else None,
            notification_type="immediate",
            idempotency_key=idem_key,
        )
        notification_id = notif.id
        notification_status = notif.status
        provider_message_id = notif.provider_message_id
        error_message = notif.error_message

    elapsed_ms = (time.perf_counter() - t0) * 1000
    log_status = "success"
    if should_notify and notification_status in ("failed", "not_configured"):
        log_status = "warning" if notification_status == "not_configured" else "error"

    record_agent_log(
        db,
        run_id=run_id,
        email_id=email.id,
        agent_name="WhatsApp Notification Agent",
        task="Dispatch WhatsApp alert & schedule reminders",
        input_summary=f"ShouldNotify={should_notify} | Events={len(events)} | EmailID={email.id}",
        output_summary=(
            f"WhatsApp Status: {notification_status}"
            + (f" (wamid={provider_message_id})" if provider_message_id else "")
            + f" | Reminders synced: {reminders_synced}"
        ),
        status=log_status,
        error_message=error_message,
        execution_time_ms=elapsed_ms,
    )

    return {
        "notification_id": notification_id,
        "notification_status": notification_status,
        "provider_message_id": provider_message_id,
        "reminders_synced": reminders_synced,
    }
