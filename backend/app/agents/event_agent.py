import re
import time
from datetime import timedelta
from zoneinfo import ZoneInfo
from sqlalchemy.orm import Session

from app.agents.monitoring_agent import record_agent_log
from app.core.security import sanitize_untrusted_text
from app.models.models import Email
from app.schemas.schemas import (
    EmailUnderstandingOutput,
    EventExtractionOutput,
    ExtractedEventItem,
)
from app.services.gemini_service import GeminiNotConfiguredError, get_gemini_client

SYSTEM_PROMPT = """You are the Event and Deadline Extraction Agent in MailGuard AI.
Extract all genuine meetings, conferences, appointments, exams, presentations, or deadlines from the email inside <untrusted_email_data>.

STRICT EXTRACTION RULES:
1. NEVER invent missing dates, times, or locations. Use null if not stated.
2. Resolve relative dates ("tomorrow", "next Monday", "this Friday") strictly using the provided `Reference Email Timestamp` and `User Timezone`.
3. If a date or time is vague or incomplete (e.g., "sometime next week", "afternoon"), set `is_uncertain = true` and explain in `uncertainty_notes`.
4. Detect whether this email creates a `new` event, `updated` (rescheduled/changed time or venue) event, or `cancelled` event via `change_type`.
5. Format `event_date` strictly as YYYY-MM-DD (or null), `start_time` and `end_time` as 24-hour HH:MM (or null), and `deadline` as YYYY-MM-DD or YYYY-MM-DD HH:MM (or null).
6. If the email contains NO concrete event or deadline, return an empty list `{"events": []}`.
"""


def _demo_heuristic_events(email: Email, tz_name: str) -> EventExtractionOutput:
    """Used ONLY in explicit Demo Mode when GEMINI_API_KEY is not configured."""
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = ZoneInfo("Asia/Karachi")

    ref_local = email.received_at.astimezone(tz)
    body = f"{email.subject}\n{email.body}"
    low = body.lower()

    # Check explicit YYYY-MM-DD date in body
    date_match = re.search(r"\b(20\d{2}-\d{2}-\d{2})\b", body)
    event_date = date_match.group(1) if date_match else None
    is_uncertain = False
    uncertainty_notes = None

    if not event_date:
        if "tomorrow" in low:
            event_date = (ref_local + timedelta(days=1)).strftime("%Y-%m-%d")
        elif "today" in low:
            event_date = ref_local.strftime("%Y-%m-%d")
        elif "next week" in low:
            is_uncertain = True
            uncertainty_notes = "Email mentions 'next week' without an exact calendar date."

    # Time extraction (e.g. 10:00 AM, 14:30, 3:00 PM)
    time_match = re.search(r"\b(\d{1,2}):(\d{2})\s*(AM|PM|am|pm)?\b", body)
    start_time = None
    if time_match:
        h, m, mer = int(time_match.group(1)), int(time_match.group(2)), (time_match.group(3) or "").upper()
        if mer == "PM" and h < 12:
            h += 12
        elif mer == "AM" and h == 12:
            h = 0
        start_time = f"{h:02d}:{m:02d}"

    url_match = re.search(r"https?://(?:meet\.google\.com|zoom\.us|teams\.microsoft\.com)[^\s)>\"]+", body)
    meeting_url = url_match.group(0) if url_match else None

    loc_match = re.search(r"(?i)(?:location|venue|room)\s*:\s*([^\n]+)", body)
    location = loc_match.group(1).strip()[:200] if loc_match else ("Online Meeting" if meeting_url else None)

    change_type = "new"
    if "cancelled" in low or "canceled" in low:
        change_type = "cancelled"
    elif "rescheduled" in low or "moved to" in low or "new time" in low or "updated schedule" in low:
        change_type = "updated"

    category = "meeting"
    if "conference" in low or "symposium" in low:
        category = "conference"
    elif "deadline" in low or "submission" in low or "due" in low:
        category = "deadline"
    elif "exam" in low or "quiz" in low:
        category = "exam"
    elif "interview" in low or "appointment" in low:
        category = "appointment"

    deadline_val = None
    if category == "deadline" or "deadline" in low or "submit by" in low:
        deadline_val = f"{event_date} {start_time}".strip() if event_date else None

    title = re.sub(r"^(?:re:|fwd:|urgent:|update:|cancelled:)\s*", "", email.subject, flags=re.IGNORECASE).strip()

    if not event_date and not start_time and not deadline_val and not is_uncertain:
        return EventExtractionOutput(events=[])

    return EventExtractionOutput(
        events=[
            ExtractedEventItem(
                event_title=title[:200],
                event_category=category,  # type: ignore[arg-type]
                description=f"Extracted from email sent by {email.sender}.",
                event_date=event_date,
                start_time=start_time,
                end_time=None,
                timezone=tz_name,
                location=location,
                meeting_url=meeting_url,
                deadline=deadline_val,
                required_action="Prepare required materials and check source email before the event.",
                important_instructions=None,
                is_uncertain=is_uncertain or (event_date is None),
                uncertainty_notes=uncertainty_notes,
                change_type=change_type,  # type: ignore[arg-type]
                confidence_score=0.84 if event_date else 0.55,
            )
        ]
    )


def run_event_extraction_agent(
    db: Session,
    email: Email,
    understanding: EmailUnderstandingOutput,
    tz_name: str,
    run_id: str,
) -> EventExtractionOutput:
    """Agent 4: Event and Deadline Extraction Agent"""
    t0 = time.perf_counter()
    client = get_gemini_client()

    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = ZoneInfo("Asia/Karachi")
        tz_name = "Asia/Karachi"

    ref_local = email.received_at.astimezone(tz)
    safe_body = sanitize_untrusted_text(email.body, max_length=7000)

    user_prompt = f"""Extract meetings, conferences, appointments, exams, or deadlines from this email.

Reference Email Timestamp ({tz_name}): {ref_local.strftime("%Y-%m-%d %H:%M %A")}
User Timezone: {tz_name}
Understanding Hints: has_event={understanding.has_event_or_meeting}, has_deadline={understanding.has_deadline}

<untrusted_email_data>
From: {email.sender}
Subject: {email.subject}
Body:
{safe_body}
</untrusted_email_data>
"""

    mode = "Gemini API"
    try:
        if client.is_configured:
            result = client.generate_structured(
                system_instruction=SYSTEM_PROMPT,
                user_prompt=user_prompt,
                response_schema=EventExtractionOutput,
                temperature=0.05,
            )
        elif email.is_demo:
            mode = "Demo Fallback"
            result = _demo_heuristic_events(email, tz_name)
        else:
            raise GeminiNotConfiguredError("GEMINI_API_KEY is required for Event Extraction.")

        elapsed_ms = (time.perf_counter() - t0) * 1000
        titles = ", ".join(ev.event_title[:50] for ev in result.events) or "None"
        record_agent_log(
            db,
            run_id=run_id,
            email_id=email.id,
            agent_name="Event Extraction Agent",
            task=f"Extract meetings, events & deadlines ({mode})",
            input_summary=f"TZ={tz_name} | Ref={ref_local.strftime('%Y-%m-%d')} | Subject='{email.subject[:65]}'",
            output_summary=f"Extracted {len(result.events)} item(s): {titles}",
            status="success",
            execution_time_ms=elapsed_ms,
        )
        return result
    except Exception as exc:
        elapsed_ms = (time.perf_counter() - t0) * 1000
        record_agent_log(
            db,
            run_id=run_id,
            email_id=email.id,
            agent_name="Event Extraction Agent",
            task="Extract meetings, events & deadlines",
            input_summary=f"Subject='{email.subject[:65]}'",
            output_summary="Event extraction failed.",
            status="error",
            error_message=str(exc),
            execution_time_ms=elapsed_ms,
        )
        raise
