import threading
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import desc, asc, or_
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.database.session import get_db
from app.models.models import Email, EmailAnalysis, ExtractedEvent, User
from app.scheduler.manager import monitoring_scheduler
from app.schemas.schemas import EmailDetailOut, EmailOut, ExtractedEventOut, ScanRequest
from app.services.gmail_service import get_active_gmail_connection, scan_progress_state
from app.workflows.email_workflow import process_email_through_workflow

router = APIRouter(prefix="/api/emails", tags=["Emails"], dependencies=[Depends(get_current_user)])


def _serialize_email(e: Email) -> EmailOut:
    return EmailOut(
        id=e.id,
        gmail_message_id=e.gmail_message_id,
        thread_id=e.thread_id,
        sender=e.sender,
        recipient=e.recipient,
        subject=e.subject,
        snippet=e.snippet,
        received_at=e.received_at,
        labels=e.labels or [],
        attachments_metadata=e.attachments_metadata or [],
        is_spam=e.is_spam,
        is_demo=e.is_demo,
        processing_status=e.processing_status,
        created_at=e.created_at,
        analysis=e.analysis,
        events_count=len(e.events or []),
    )


@router.get("", response_model=list[EmailOut])
def list_emails(
    search: str | None = Query(default=None),
    importance: str | None = Query(default=None),
    status: str | None = Query(default=None),
    folder: str | None = Query(default=None, description="inbox, spam, or all"),
    sort_by: str = Query(default="received_desc"),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    q = db.query(Email).options(joinedload(Email.analysis), joinedload(Email.events))

    if folder == "inbox":
        q = q.filter(Email.is_spam.is_(False))
    elif folder == "spam":
        q = q.filter(Email.is_spam.is_(True))

    if status and status != "all":
        q = q.filter(Email.processing_status == status)

    if importance and importance != "all":
        q = q.join(EmailAnalysis, EmailAnalysis.email_id == Email.id).filter(
            EmailAnalysis.importance == importance
        )

    if search and search.strip():
        like = f"%{search.strip()}%"
        q = q.filter(
            or_(
                Email.subject.ilike(like),
                Email.sender.ilike(like),
                Email.snippet.ilike(like),
                Email.body.ilike(like),
            )
        )

    if sort_by == "received_asc":
        q = q.order_by(asc(Email.received_at))
    else:
        q = q.order_by(desc(Email.received_at))

    rows = q.limit(limit).all()
    return [_serialize_email(e) for e in rows]


@router.get("/important", response_model=list[EmailOut])
def list_important_emails(
    priority: str | None = Query(default=None, description="Critical, High, or all"),
    limit: int = Query(default=100, ge=1, le=300),
    db: Session = Depends(get_db),
):
    levels = [priority] if priority in ("Critical", "High") else ["Critical", "High"]
    rows = (
        db.query(Email)
        .options(joinedload(Email.analysis), joinedload(Email.events))
        .join(EmailAnalysis, EmailAnalysis.email_id == Email.id)
        .filter(EmailAnalysis.importance.in_(levels), EmailAnalysis.is_suspicious.is_(False))
        .order_by(desc(Email.received_at))
        .limit(limit)
        .all()
    )
    return [_serialize_email(e) for e in rows]


@router.get("/spam")
def list_spam_intelligence(db: Session = Depends(get_db)):
    spam_or_suspicious = (
        db.query(Email)
        .options(joinedload(Email.analysis), joinedload(Email.events))
        .outerjoin(EmailAnalysis, EmailAnalysis.email_id == Email.id)
        .filter(or_(Email.is_spam.is_(True), EmailAnalysis.is_suspicious.is_(True)))
        .order_by(desc(Email.received_at))
        .all()
    )

    items = [_serialize_email(e) for e in spam_or_suspicious]
    spam_analyzed = sum(1 for e in spam_or_suspicious if e.is_spam)
    rescued = sum(1 for e in spam_or_suspicious if e.analysis and e.analysis.rescued_from_spam)
    suspicious = sum(1 for e in spam_or_suspicious if e.analysis and e.analysis.is_suspicious)

    return {
        "summary": {
            "total_spam_analyzed": spam_analyzed,
            "important_rescued_from_spam": rescued,
            "suspicious_flagged": suspicious,
        },
        "emails": items,
    }


@router.get("/scan/status")
def get_scan_status():
    return dict(scan_progress_state)


@router.post("/scan")
def trigger_email_scan(
    payload: ScanRequest | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conn = get_active_gmail_connection(db, user.id)
    if not conn:
        raise HTTPException(
            status_code=400,
            detail="Gmail is not connected. Connect your Gmail account in Settings before scanning.",
        )

    if scan_progress_state["is_scanning"]:
        return {"status": "already_running", "progress": dict(scan_progress_state)}

    req = payload or ScanRequest()
    t = threading.Thread(
        target=monitoring_scheduler.run_gmail_scan_now,
        kwargs={
            "days": req.days,
            "include_spam": req.include_spam,
            "max_results": req.max_results,
        },
        daemon=True,
    )
    t.start()
    return {
        "status": "started",
        "message": "Gmail Inbox & Spam scan started in background.",
        "progress": dict(scan_progress_state),
    }


@router.get("/{email_id}", response_model=EmailDetailOut)
def get_email_detail(email_id: int, db: Session = Depends(get_db)):
    email = (
        db.query(Email)
        .options(joinedload(Email.analysis), joinedload(Email.events).joinedload(ExtractedEvent.reminders))
        .filter(Email.id == email_id)
        .first()
    )
    if not email:
        raise HTTPException(status_code=404, detail="Email not found.")

    events_out = [
        ExtractedEventOut(
            id=ev.id,
            email_id=ev.email_id,
            event_title=ev.event_title,
            event_category=ev.event_category,
            description=ev.description,
            event_date=ev.event_date,
            start_time=ev.start_time,
            end_time=ev.end_time,
            timezone=ev.timezone,
            location=ev.location,
            meeting_url=ev.meeting_url,
            deadline=ev.deadline,
            required_action=ev.required_action,
            important_instructions=ev.important_instructions,
            is_uncertain=ev.is_uncertain,
            uncertainty_notes=ev.uncertainty_notes,
            confidence_score=ev.confidence_score,
            status=ev.status,
            created_at=ev.created_at,
            updated_at=ev.updated_at,
            source_email_subject=email.subject,
            source_email_sender=email.sender,
            reminder_status=(ev.reminders[0].status if ev.reminders else "none"),
        )
        for ev in (email.events or [])
    ]

    return EmailDetailOut(
        id=email.id,
        gmail_message_id=email.gmail_message_id,
        thread_id=email.thread_id,
        sender=email.sender,
        recipient=email.recipient,
        subject=email.subject,
        snippet=email.snippet,
        body=email.body,
        received_at=email.received_at,
        labels=email.labels or [],
        attachments_metadata=email.attachments_metadata or [],
        is_spam=email.is_spam,
        is_demo=email.is_demo,
        processing_status=email.processing_status,
        created_at=email.created_at,
        analysis=email.analysis,
        events_count=len(events_out),
        events=events_out,
    )


@router.post("/{email_id}/reanalyze")
def reanalyze_email(
    email_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    email = db.query(Email).filter(Email.id == email_id).first()
    if not email:
        raise HTTPException(status_code=404, detail="Email not found.")
    result = process_email_through_workflow(db, email, user_id=user.id, force_reprocess=True)
    if result.get("error"):
        raise HTTPException(status_code=400, detail=result["error"])
    return result
