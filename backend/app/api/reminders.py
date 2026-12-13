from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import asc
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.database.init_db import get_settings_dict
from app.database.session import get_db
from app.models.models import Reminder, User
from app.schemas.schemas import ReminderOut, ReminderUpdateIn
from app.services.reminder_service import build_daily_digest_summary, send_daily_digest

router = APIRouter(prefix="/api/reminders", tags=["Reminders"], dependencies=[Depends(get_current_user)])


def _serialize_reminder(r: Reminder) -> ReminderOut:
    return ReminderOut(
        id=r.id,
        event_id=r.event_id,
        reminder_type=r.reminder_type,
        scheduled_at=r.scheduled_at,
        status=r.status,
        enabled=r.enabled,
        sent_at=r.sent_at,
        created_at=r.created_at,
        event_title=r.event.event_title if r.event else None,
        event_date=r.event.event_date if r.event else None,
        event_start_time=r.event.start_time if r.event else None,
        event_location=r.event.location if r.event else None,
    )


@router.get("", response_model=list[ReminderOut])
def list_reminders(
    status: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(Reminder).options(joinedload(Reminder.event))
    if status and status != "all":
        q = q.filter(Reminder.status == status)
    rows = q.order_by(asc(Reminder.scheduled_at)).all()
    return [_serialize_reminder(r) for r in rows]


@router.patch("/{reminder_id}", response_model=ReminderOut)
def update_reminder(
    reminder_id: int,
    payload: ReminderUpdateIn,
    db: Session = Depends(get_db),
):
    rem = (
        db.query(Reminder)
        .options(joinedload(Reminder.event))
        .filter(Reminder.id == reminder_id)
        .first()
    )
    if not rem:
        raise HTTPException(status_code=404, detail="Reminder not found.")

    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(rem, k, v)
    if "enabled" in data and rem.status in ("pending", "skipped"):
        rem.status = "pending" if data["enabled"] else "skipped"
    db.commit()
    db.refresh(rem)
    return _serialize_reminder(rem)


@router.get("/digest/preview")
def preview_daily_digest(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    settings_map = get_settings_dict(db, user.id)
    tz_name = settings_map.get("timezone", "Asia/Karachi")
    return build_daily_digest_summary(db, tz_name=tz_name)


@router.post("/digest/send")
def trigger_daily_digest_now(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return send_daily_digest(db, user, force=True)
