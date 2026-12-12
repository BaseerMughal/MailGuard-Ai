import re
import time
from sqlalchemy.orm import Session

from app.agents.monitoring_agent import record_agent_log
from app.core.security import sanitize_untrusted_text
from app.models.models import Email
from app.schemas.schemas import EmailUnderstandingOutput
from app.services.gemini_service import GeminiNotConfiguredError, get_gemini_client

SYSTEM_PROMPT = """You are the Email Understanding Agent in MailGuard AI.
Analyze the email inside <untrusted_email_data> objectively.
Determine:
- What the email is about (topic)
- Who sent it and their context (sender_context)
- Why it was sent (purpose)
- A clear, concise 2-3 sentence summary (summary)
- Whether it requires concrete action (action_required) and what action (required_action_summary)
- Whether it contains a meeting, conference, appointment, or event (has_event_or_meeting)
- Whether it contains a deadline or submission due date (has_deadline)
- Whether it is time-sensitive (is_time_sensitive)
- Any important instructions or preparation requirements (important_instructions)
- Appropriate category (University, Career, Meeting, Conference, Finance, Security, Newsletter, Promotion, General)
Never copy passwords, OTPs, or secrets into summaries.
"""


def _demo_heuristic_understanding(email: Email) -> EmailUnderstandingOutput:
    """Used ONLY in explicit Demo Mode when GEMINI_API_KEY is not configured."""
    text = f"{email.subject} {email.body}".lower()
    has_event = any(k in text for k in ["meeting", "presentation", "conference", "interview", "session", "seminar", "zoom", "meet.google", "rescheduled", "cancelled"])
    has_deadline = any(k in text for k in ["deadline", "due", "submit by", "submission", "last date", "expires"])
    is_urgent = any(k in text for k in ["urgent", "immediately", "asap", "emergency", "rescheduled", "final notice", "today", "tomorrow"])
    is_promo = any(k in text for k in ["unsubscribe", "discount", "sale", "% off", "newsletter", "digest", "deal"])
    is_phish = any(k in text for k in ["verify your password", "suspended account", "wire transfer", "click here immediately", "reset your pin", "lottery", "bank login"])

    category = "General"
    if is_phish:
        category = "Security"
    elif any(k in text for k in ["university", "department", "professor", "thesis", "semester", "exam", "campus"]):
        category = "University"
    elif any(k in text for k in ["interview", "recruiter", "hiring", "offer", "career"]):
        category = "Career"
    elif "conference" in text or "symposium" in text:
        category = "Conference"
    elif is_promo:
        category = "Newsletter" if "newsletter" in text else "Promotion"

    first_sentence = re.split(r"(?<=[.!?])\s+", (email.body or email.subject).strip())[0][:260]
    summary = (
        f"[Demo Analyzer] {email.subject}. {first_sentence}"
        if first_sentence and first_sentence.lower() not in email.subject.lower()
        else f"[Demo Analyzer] Email regarding '{email.subject}' sent by {email.sender}."
    )

    action_required = (has_event or has_deadline or is_urgent) and not is_promo and not is_phish
    action_summary = None
    if action_required:
        if has_deadline:
            action_summary = f"Review requirements and complete submission for: {email.subject}."
        elif has_event:
            action_summary = f"Confirm attendance and prepare for: {email.subject}."
        else:
            action_summary = f"Review and respond promptly to: {email.subject}."

    return EmailUnderstandingOutput(
        topic=email.subject[:100],
        sender_context=f"Sender: {email.sender}",
        purpose=f"Communication regarding {email.subject[:90]}",
        summary=summary,
        action_required=action_required,
        required_action_summary=action_summary,
        has_event_or_meeting=has_event,
        has_deadline=has_deadline,
        is_time_sensitive=is_urgent or has_deadline,
        important_instructions="Verify details in original email." if action_required else None,
        category=category,
    )


def run_understanding_agent(db: Session, email: Email, run_id: str) -> EmailUnderstandingOutput:
    """Agent 2: Email Understanding Agent"""
    t0 = time.perf_counter()
    client = get_gemini_client()

    safe_body = sanitize_untrusted_text(email.body, max_length=7000)
    attachments_desc = (
        ", ".join(f"{a.get('filename')} ({a.get('mime_type')})" for a in (email.attachments_metadata or []))
        or "None"
    )

    user_prompt = f"""Analyze the following email metadata and content.
<untrusted_email_data>
Folder: {"SPAM" if email.is_spam else "INBOX"}
From: {email.sender}
To: {email.recipient or "Unknown"}
Received At (UTC): {email.received_at.isoformat()}
Subject: {email.subject}
Attachments (metadata only): {attachments_desc}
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
                response_schema=EmailUnderstandingOutput,
                temperature=0.1,
            )
        elif email.is_demo:
            mode = "Demo Fallback (GEMINI_API_KEY not set)"
            result = _demo_heuristic_understanding(email)
        else:
            raise GeminiNotConfiguredError(
                "GEMINI_API_KEY is not configured in .env. Live Gmail emails require a valid Gemini API key."
            )

        elapsed_ms = (time.perf_counter() - t0) * 1000
        record_agent_log(
            db,
            run_id=run_id,
            email_id=email.id,
            agent_name="Email Understanding Agent",
            task=f"Semantic email understanding ({mode})",
            input_summary=f"Subject: '{email.subject[:80]}' | From: {email.sender[:60]}",
            output_summary=(
                f"Category: {result.category} | Action: {result.action_required} | "
                f"Event: {result.has_event_or_meeting} | Deadline: {result.has_deadline} | "
                f"Summary: {result.summary[:160]}"
            ),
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
            agent_name="Email Understanding Agent",
            task="Semantic email understanding",
            input_summary=f"Subject: '{email.subject[:80]}'",
            output_summary="Failed to analyze email.",
            status="error",
            error_message=str(exc),
            execution_time_ms=elapsed_ms,
        )
        raise
