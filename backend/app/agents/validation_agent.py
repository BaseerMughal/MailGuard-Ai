import json
import re
import time
from datetime import datetime, timezone
from sqlalchemy.orm import Session

from app.agents.monitoring_agent import record_agent_log
from app.database.init_db import get_settings_dict
from app.models.models import Email, EmailAnalysis, ExtractedEvent
from app.schemas.schemas import (
    EmailUnderstandingOutput,
    EventExtractionOutput,
    ImportanceSpamOutput,
)

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TIME_RE = re.compile(r"^\d{2}:\d{2}$")


def _normalize_fingerprint(title: str) -> str:
    cleaned = re.sub(r"^(?:re:|fwd:|update:|updated:|rescheduled:|cancelled:|canceled:|urgent:)\s*", "", title.lower()).strip()
    cleaned = re.sub(r"[^a-z0-9]+", " ", cleaned).strip()
    return cleaned[:120]


def _validate_date(val: str | None) -> tuple[str | None, bool]:
    if not val:
        return None, False
    s = val.strip()[:10]
    if not DATE_RE.match(s):
        return None, True
    try:
        datetime.strptime(s, "%Y-%m-%d")
        return s, False
    except ValueError:
        return None, True


def _validate_time(val: str | None) -> tuple[str | None, bool]:
    if not val:
        return None, False
    s = val.strip()[:5]
    if not TIME_RE.match(s):
        return None, True
    h, m = int(s[:2]), int(s[3:5])
    if 0 <= h <= 23 and 0 <= m <= 59:
        return s, False
    return None, True


def run_validation_and_decision_agent(
    db: Session,
    *,
    email: Email,
    user_id: int,
    understanding: EmailUnderstandingOutput,
    importance_result: ImportanceSpamOutput,
    events_result: EventExtractionOutput | None,
    run_id: str,
) -> dict:
    """
    Agent 5: Validation and Decision Agent
    - Persists validated EmailAnalysis
    - Validates extracted event dates/times and marks missing/invalid fields as uncertain
    - Detects duplicate, updated, and cancelled events against existing DB records
    - Decides routing: send_whatsapp vs save_only based on importance, security, and user settings
    """
    t0 = time.perf_counter()
    settings_map = get_settings_dict(db, user_id)
    default_tz = settings_map.get("timezone", "Asia/Karachi")

    # 1. Upsert EmailAnalysis
    analysis = db.query(EmailAnalysis).filter(EmailAnalysis.email_id == email.id).first()
    if not analysis:
        analysis = EmailAnalysis(email_id=email.id, importance=importance_result.importance, ai_summary=understanding.summary)
        db.add(analysis)

    analysis.importance = importance_result.importance
    analysis.category = understanding.category
    analysis.purpose = understanding.purpose
    analysis.ai_summary = understanding.summary
    analysis.reasoning = importance_result.reasoning
    analysis.confidence_score = importance_result.confidence_score
    analysis.is_suspicious = importance_result.is_suspicious
    analysis.rescued_from_spam = importance_result.rescued_from_spam
    analysis.action_required = understanding.action_required and not importance_result.is_suspicious
    analysis.required_action_summary = (
        None if importance_result.is_suspicious else understanding.required_action_summary
    )
    analysis.key_instructions = (
        None if importance_result.is_suspicious else understanding.important_instructions
    )
    analysis.analyzed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(analysis)

    # 2. Validate & persist extracted events (skip creating events for suspicious phishing emails!)
    persisted_events: list[ExtractedEvent] = []
    event_actions: list[str] = []

    if events_result and events_result.events and not importance_result.is_suspicious:
        for item in events_result.events:
            fp = _normalize_fingerprint(item.event_title)
            valid_date, date_err = _validate_date(item.event_date)
            valid_start, start_err = _validate_time(item.start_time)
            valid_end, end_err = _validate_time(item.end_time)

            is_uncertain = item.is_uncertain or date_err or start_err or end_err or (valid_date is None and not item.deadline)
            notes_list = []
            if item.uncertainty_notes:
                notes_list.append(item.uncertainty_notes)
            if date_err:
                notes_list.append("Extracted date format could not be verified.")
            if start_err or end_err:
                notes_list.append("Extracted time format could not be verified.")
            if valid_date is None and not item.deadline:
                notes_list.append("No concrete calendar date was stated in the email.")
            uncertainty_notes = " ".join(notes_list) if notes_list else None

            # Check for existing event with same fingerprint to handle duplicates, updates, or cancellations
            existing_event = (
                db.query(ExtractedEvent)
                .filter(ExtractedEvent.fingerprint == fp)
                .order_by(ExtractedEvent.id.desc())
                .first()
                if fp
                else None
            )

            if existing_event:
                if item.change_type == "cancelled":
                    existing_event.status = "cancelled"
                    existing_event.description = item.description or existing_event.description
                    existing_event.updated_at = datetime.now(timezone.utc)
                    db.commit()
                    db.refresh(existing_event)
                    persisted_events.append(existing_event)
                    event_actions.append(f"cancelled:{existing_event.event_title}")
                    continue

                if item.change_type == "updated" or (
                    (valid_date and valid_date != existing_event.event_date)
                    or (valid_start and valid_start != existing_event.start_time)
                    or (item.location and item.location != existing_event.location)
                ):
                    if valid_date:
                        existing_event.event_date = valid_date
                    if valid_start:
                        existing_event.start_time = valid_start
                    if valid_end:
                        existing_event.end_time = valid_end
                    if item.location:
                        existing_event.location = item.location
                    if item.meeting_url:
                        existing_event.meeting_url = item.meeting_url
                    if item.deadline:
                        existing_event.deadline = item.deadline
                    existing_event.status = "updated"
                    existing_event.is_uncertain = is_uncertain
                    existing_event.uncertainty_notes = uncertainty_notes
                    existing_event.updated_at = datetime.now(timezone.utc)
                    db.commit()
                    db.refresh(existing_event)
                    persisted_events.append(existing_event)
                    event_actions.append(f"updated:{existing_event.event_title}")
                    continue

                # Identical duplicate event already tracked — skip creating duplicate
                event_actions.append(f"duplicate_skipped:{existing_event.event_title}")
                persisted_events.append(existing_event)
                continue

            status_val = "cancelled" if item.change_type == "cancelled" else ("needs_review" if is_uncertain else "confirmed")
            new_ev = ExtractedEvent(
                email_id=email.id,
                event_title=item.event_title[:480],
                event_category=item.event_category,
                description=item.description,
                event_date=valid_date,
                start_time=valid_start,
                end_time=valid_end,
                timezone=item.timezone or default_tz,
                location=item.location,
                meeting_url=item.meeting_url,
                deadline=item.deadline,
                required_action=item.required_action or understanding.required_action_summary,
                important_instructions=item.important_instructions or understanding.important_instructions,
                is_uncertain=is_uncertain,
                uncertainty_notes=uncertainty_notes,
                confidence_score=item.confidence_score,
                status=status_val,
                fingerprint=fp,
            )
            db.add(new_ev)
            db.commit()
            db.refresh(new_ev)
            persisted_events.append(new_ev)
            event_actions.append(f"created:{new_ev.event_title}")

    # 3. Autonomous Decision Policy (Should we send a WhatsApp alert?)
    try:
        notify_levels = json.loads(settings_map.get("notify_importance_levels", '["Critical", "High"]'))
    except Exception:
        notify_levels = ["Critical", "High"]

    whatsapp_enabled = settings_map.get("whatsapp_notifications_enabled", "true").lower() == "true"
    notify_suspicious = settings_map.get("notify_suspicious_alerts", "true").lower() == "true"
    notify_rescued = settings_map.get("notify_rescued_spam", "true").lower() == "true"

    should_notify = False
    decision_reason = "Saved to database without WhatsApp alert (below notification threshold)."

    if whatsapp_enabled:
        if analysis.is_suspicious and notify_suspicious:
            should_notify = True
            decision_reason = "Flagged suspicious/phishing content — sending security alert via WhatsApp."
        elif analysis.rescued_from_spam and notify_rescued:
            should_notify = True
            decision_reason = "Important legitimate email rescued from Spam — sending immediate WhatsApp alert."
        elif analysis.importance in notify_levels:
            should_notify = True
            decision_reason = f"Priority '{analysis.importance}' meets configured threshold ({', '.join(notify_levels)}) — routing to WhatsApp Notification Agent."
        elif any(a.startswith(("updated:", "cancelled:")) for a in event_actions):
            should_notify = True
            decision_reason = "Existing tracked event was rescheduled or cancelled — sending immediate WhatsApp update."
    else:
        decision_reason = "WhatsApp notifications are disabled in user settings; saved to database only."

    route = "notify_whatsapp" if should_notify else "save_only"
    elapsed_ms = (time.perf_counter() - t0) * 1000

    record_agent_log(
        db,
        run_id=run_id,
        email_id=email.id,
        agent_name="Validation & Decision Agent",
        task="Validate extractions & decide autonomous action",
        input_summary=f"Importance={analysis.importance} | Events={len(persisted_events)} | Actions={event_actions}",
        output_summary=f"Decision: {route.upper()} — {decision_reason}",
        status="success",
        execution_time_ms=elapsed_ms,
    )

    return {
        "analysis_id": analysis.id,
        "event_ids": [e.id for e in persisted_events],
        "event_actions": event_actions,
        "should_notify": should_notify,
        "route": route,
        "decision_reason": decision_reason,
    }
