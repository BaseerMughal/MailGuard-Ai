from datetime import datetime
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import asc, or_
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.database.init_db import get_settings_dict
from app.database.session import get_db
from app.models.models import ExtractedEvent, User
from app.schemas.schemas import EventUpdateIn, ExtractedEventOut
from app.services.reminder_service import sync_reminders_for_event

router = APIRouter(prefix="/api/events", tags=["Events"], dependencies=[Depends(get_current_user)])


def _serialize_event(ev: ExtractedEvent) -> ExtractedEventOut:
    rem_statuses = [r.status for r in (ev.reminders or [])]
    if "pending" in rem_statuses:
        rem_summary = "scheduled"
    elif "sent" in rem_statuses:
        rem_summary = "sent"
    elif "cancelled" in rem_statuses:
        rem_summary = "cancelled"
    else:
        rem_summary = "none"

    return ExtractedEventOut(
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
        source_email_subject=ev.email.subject if ev.email else None,
        source_email_sender=ev.email.sender if ev.email else None,
        reminder_status=rem_summary,
    )


@router.get("", response_model=list[ExtractedEventOut])
def list_events(
    category: str | None = Query(default=None),
    status: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(ExtractedEvent).options(
        joinedload(ExtractedEvent.email),
        joinedload(ExtractedEvent.reminders),
    )
    if category and category != "all":
        q = q.filter(ExtractedEvent.event_category == category)
    if status and status != "all":
        q = q.filter(ExtractedEvent.status == status)

    rows = q.order_by(asc(ExtractedEvent.event_date), asc(ExtractedEvent.start_time)).all()
    return [_serialize_event(ev) for ev in rows]


@router.get("/upcoming", response_model=list[ExtractedEventOut])
def list_upcoming_events(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    settings_map = get_settings_dict(db, user.id)
    tz_name = settings_map.get("timezone", "Asia/Karachi")
    try:
        today_iso = datetime.now(ZoneInfo(tz_name)).strftime("%Y-%m-%d")
    except Exception:
        today_iso = datetime.now().strftime("%Y-%m-%d")

    rows = (
        db.query(ExtractedEvent)
        .options(joinedload(ExtractedEvent.email), joinedload(ExtractedEvent.reminders))
        .filter(
            ExtractedEvent.status.in_(["confirmed", "updated", "needs_review"]),
            or_(
                ExtractedEvent.event_date >= today_iso,
                ExtractedEvent.event_date.is_(None),
            ),
        )
        .order_by(asc(ExtractedEvent.event_date), asc(ExtractedEvent.start_time))
        .all()
    )
    return [_serialize_event(ev) for ev in rows]


@router.get("/deadlines", response_model=list[ExtractedEventOut])
def list_deadlines(db: Session = Depends(get_db)):
    rows = (
        db.query(ExtractedEvent)
        .options(joinedload(ExtractedEvent.email), joinedload(ExtractedEvent.reminders))
        .filter(
            or_(
                ExtractedEvent.deadline.isnot(None),
                ExtractedEvent.event_category == "deadline",
            )
        )
        .order_by(asc(ExtractedEvent.deadline), asc(ExtractedEvent.event_date))
        .all()
    )
    return [_serialize_event(ev) for ev in rows]


@router.get("/{event_id}", response_model=ExtractedEventOut)
def get_event(event_id: int, db: Session = Depends(get_db)):
    ev = (
        db.query(ExtractedEvent)
        .options(joinedload(ExtractedEvent.email), joinedload(ExtractedEvent.reminders))
        .filter(ExtractedEvent.id == event_id)
        .first()
    )
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found.")
    return _serialize_event(ev)


@router.patch("/{event_id}", response_model=ExtractedEventOut)
def update_event(
    event_id: int,
    payload: EventUpdateIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    ev = (
        db.query(ExtractedEvent)
        .options(joinedload(ExtractedEvent.email), joinedload(ExtractedEvent.reminders))
        .filter(ExtractedEvent.id == event_id)
        .first()
    )
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found.")

    update_data = payload.model_dump(exclude_unset=True)
    for field, val in update_data.items():
        setattr(ev, field, val)
    if "event_date" in update_data or "start_time" in update_data:
        ev.is_uncertain = False
    db.commit()
    db.refresh(ev)

    # Synchronize reminders automatically when event date/time/status changes
    sync_reminders_for_event(db, ev, user_id=user.id)
    db.refresh(ev)
    return _serialize_event(ev)
