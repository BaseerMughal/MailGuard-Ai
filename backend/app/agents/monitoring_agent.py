import time
from datetime import datetime, timezone
from sqlalchemy.orm import Session

from app.models.models import AgentLog, Email, ProcessedEmail
from app.services.gmail_service import compute_content_hash


def record_agent_log(
    db: Session,
    *,
    run_id: str,
    email_id: int | None,
    agent_name: str,
    task: str,
    input_summary: str,
    output_summary: str,
    status: str = "success",
    error_message: str | None = None,
    execution_time_ms: float = 0.0,
) -> AgentLog:
    log = AgentLog(
        run_id=run_id,
        email_id=email_id,
        agent_name=agent_name,
        task=task,
        input_summary=input_summary[:1000],
        output_summary=output_summary[:1000],
        status=status,
        error_message=error_message[:1000] if error_message else None,
        execution_time=round(execution_time_ms, 2),
    )
    db.add(log)
    db.commit()
    return log


def run_monitoring_agent(db: Session, email: Email, run_id: str, force_reprocess: bool = False) -> dict:
    """
    Agent 1: Email Monitoring Agent
    Verifies message provenance, checks Inbox/Spam label metadata, and enforces
    duplicate-processing prevention via ProcessedEmails & content hash checkpoints.
    """
    t0 = time.perf_counter()
    content_hash = compute_content_hash(email.subject, email.body, email.labels or [])
    processed = (
        db.query(ProcessedEmail)
        .filter(ProcessedEmail.gmail_message_id == email.gmail_message_id)
        .first()
    )

    is_duplicate = (
        not force_reprocess
        and processed is not None
        and processed.content_hash == content_hash
        and email.processing_status == "processed"
    )

    folder_label = "SPAM" if email.is_spam else "INBOX"
    attachment_count = len(email.attachments_metadata or [])
    elapsed_ms = (time.perf_counter() - t0) * 1000

    if is_duplicate:
        record_agent_log(
            db,
            run_id=run_id,
            email_id=email.id,
            agent_name="Email Monitoring Agent",
            task="Deduplication & checkpoint verification",
            input_summary=f"Message {email.gmail_message_id} ({folder_label}) — '{email.subject[:80]}'",
            output_summary="Skipped: already processed with identical content hash.",
            status="skipped",
            execution_time_ms=elapsed_ms,
        )
        return {
            "should_skip": True,
            "content_hash": content_hash,
            "folder": folder_label,
        }

    email.processing_status = "processing"
    db.commit()

    record_agent_log(
        db,
        run_id=run_id,
        email_id=email.id,
        agent_name="Email Monitoring Agent",
        task="Ingest & checkpoint email",
        input_summary=f"Gmail ID {email.gmail_message_id} | Folder: {folder_label} | Attachments: {attachment_count}",
        output_summary=f"Queued for AI analysis from {email.sender}. Subject: '{email.subject[:90]}'",
        status="success",
        execution_time_ms=elapsed_ms,
    )
    return {
        "should_skip": False,
        "content_hash": content_hash,
        "folder": folder_label,
    }


def mark_email_processed(db: Session, email: Email, content_hash: str) -> None:
    existing = (
        db.query(ProcessedEmail)
        .filter(ProcessedEmail.gmail_message_id == email.gmail_message_id)
        .first()
    )
    now = datetime.now(timezone.utc)
    if existing:
        existing.content_hash = content_hash
        existing.processed_at = now
    else:
        db.add(
            ProcessedEmail(
                gmail_message_id=email.gmail_message_id,
                content_hash=content_hash,
                processed_at=now,
            )
        )
    email.processing_status = "processed"
    db.commit()
