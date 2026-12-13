from datetime import datetime
from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field


# ============================================================
# Structured AI Output Schemas (Validated by Pydantic)
# ============================================================

ImportanceLevel = Literal["Critical", "High", "Medium", "Low", "Suspicious"]
EventCategory = Literal["meeting", "conference", "deadline", "appointment", "exam", "other"]
EventStatus = Literal["confirmed", "updated", "cancelled", "needs_review", "completed"]


class EmailUnderstandingOutput(BaseModel):
    topic: str = Field(description="Concise topic of the email (max 12 words)")
    sender_context: str = Field(description="Who sent the email and their role/organization if inferable")
    purpose: str = Field(description="Why the email was sent")
    summary: str = Field(description="Clear, concise 2-3 sentence summary of the email")
    action_required: bool = Field(description="Whether the recipient needs to take a concrete action")
    required_action_summary: str | None = Field(default=None, description="Specific action required, if any")
    has_event_or_meeting: bool = Field(description="Whether the email mentions a meeting, conference, appointment, or event")
    has_deadline: bool = Field(description="Whether the email mentions a concrete deadline or submission due date")
    is_time_sensitive: bool = Field(description="Whether timing is urgent or near-term")
    important_instructions: str | None = Field(default=None, description="Critical instructions or preparation notes")
    category: str = Field(default="General", description="Category e.g. University, Career, Meeting, Conference, Finance, Security, Newsletter, Promotion")


class ImportanceSpamOutput(BaseModel):
    importance: ImportanceLevel = Field(description="Classified importance: Critical, High, Medium, Low, or Suspicious")
    is_suspicious: bool = Field(description="True if phishing, fraud, credential harvesting, impersonation, or malicious links detected")
    suspicious_indicators: list[str] = Field(default_factory=list, description="Specific red flags observed, if any")
    rescued_from_spam: bool = Field(
        default=False,
        description="True ONLY if the email came from Spam folder AND is genuinely legitimate and important (High/Critical)",
    )
    confidence_score: float = Field(ge=0.0, le=1.0, description="Confidence score between 0.0 and 1.0")
    reasoning: str = Field(description="Clear explanation for this classification and safety assessment")


class ExtractedEventItem(BaseModel):
    event_title: str = Field(description="Clear event or deadline title")
    event_category: EventCategory = Field(default="meeting")
    description: str | None = Field(default=None, description="Short event description")
    event_date: str | None = Field(default=None, description="Resolved YYYY-MM-DD date or null if not clearly stated; NEVER invent dates")
    start_time: str | None = Field(default=None, description="24-hour HH:MM start time or null if unknown")
    end_time: str | None = Field(default=None, description="24-hour HH:MM end time or null if unknown")
    timezone: str = Field(default="Asia/Karachi", description="IANA timezone name")
    location: str | None = Field(default=None, description="Physical location or platform name")
    meeting_url: str | None = Field(default=None, description="Legitimate meeting URL (Zoom/Meet/Teams) if present; never include phishing URLs")
    deadline: str | None = Field(default=None, description="ISO date (YYYY-MM-DD) or datetime (YYYY-MM-DD HH:MM) deadline if applicable")
    required_action: str | None = Field(default=None, description="Required preparation or action")
    important_instructions: str | None = Field(default=None, description="Important details or rules")
    is_uncertain: bool = Field(default=False, description="True if date, time, or details are ambiguous/incomplete")
    uncertainty_notes: str | None = Field(default=None, description="Explain what is unclear or needs verification")
    change_type: Literal["new", "updated", "cancelled"] = Field(
        default="new", description="Whether this email schedules a new event, updates an existing one, or cancels an existing one"
    )
    confidence_score: float = Field(default=0.8, ge=0.0, le=1.0)


class EventExtractionOutput(BaseModel):
    events: list[ExtractedEventItem] = Field(default_factory=list)


# ============================================================
# REST API Response & Request Schemas
# ============================================================

class EmailAnalysisOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email_id: int
    importance: str
    category: str
    purpose: str | None = None
    ai_summary: str
    reasoning: str
    confidence_score: float
    is_suspicious: bool
    rescued_from_spam: bool
    action_required: bool
    required_action_summary: str | None = None
    key_instructions: str | None = None
    analyzed_at: datetime


class ExtractedEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email_id: int
    event_title: str
    event_category: str
    description: str | None = None
    event_date: str | None = None
    start_time: str | None = None
    end_time: str | None = None
    timezone: str
    location: str | None = None
    meeting_url: str | None = None
    deadline: str | None = None
    required_action: str | None = None
    important_instructions: str | None = None
    is_uncertain: bool
    uncertainty_notes: str | None = None
    confidence_score: float
    status: str
    created_at: datetime
    updated_at: datetime
    source_email_subject: str | None = None
    source_email_sender: str | None = None
    reminder_status: str | None = None


class EmailOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    gmail_message_id: str
    thread_id: str | None = None
    sender: str
    recipient: str | None = None
    subject: str
    snippet: str | None = None
    received_at: datetime
    labels: list[str] = Field(default_factory=list)
    attachments_metadata: list[dict[str, Any]] = Field(default_factory=list)
    is_spam: bool
    is_demo: bool
    processing_status: str
    created_at: datetime
    analysis: EmailAnalysisOut | None = None
    events_count: int = 0


class EmailDetailOut(EmailOut):
    body: str
    events: list[ExtractedEventOut] = Field(default_factory=list)


class EventUpdateIn(BaseModel):
    event_title: str | None = None
    event_date: str | None = None
    start_time: str | None = None
    end_time: str | None = None
    location: str | None = None
    meeting_url: str | None = None
    deadline: str | None = None
    required_action: str | None = None
    status: EventStatus | None = None


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email_id: int | None = None
    event_id: int | None = None
    notification_type: str
    recipient: str
    message: str
    provider: str
    provider_message_id: str | None = None
    status: str
    error_message: str | None = None
    retry_count: int
    sent_at: datetime | None = None
    created_at: datetime
    email_subject: str | None = None
    email_sender: str | None = None


class TestNotificationRequest(BaseModel):
    recipient: str | None = None
    custom_message: str | None = None
    use_template: bool = False


class ReminderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int
    reminder_type: str
    scheduled_at: datetime
    status: str
    enabled: bool
    sent_at: datetime | None = None
    created_at: datetime
    event_title: str | None = None
    event_date: str | None = None
    event_start_time: str | None = None
    event_location: str | None = None


class ReminderUpdateIn(BaseModel):
    enabled: bool | None = None
    status: Literal["pending", "cancelled", "skipped"] | None = None
    scheduled_at: datetime | None = None


class AgentLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    run_id: str
    email_id: int | None = None
    agent_name: str
    task: str
    input_summary: str
    output_summary: str
    status: str
    error_message: str | None = None
    execution_time: float
    created_at: datetime


class ScanRequest(BaseModel):
    days: int | None = Field(default=None, ge=1, le=90)
    include_spam: bool = True
    max_results: int = Field(default=30, ge=1, le=200)


class SettingsPayload(BaseModel):
    monitoring_enabled: bool = True
    poll_interval_minutes: int = Field(default=3, ge=1, le=60)
    historical_scan_days: int = Field(default=30, ge=1, le=90)
    timezone: str = "Asia/Karachi"
    notify_importance_levels: list[str] = Field(default_factory=lambda: ["Critical", "High"])
    notify_suspicious_alerts: bool = True
    notify_rescued_spam: bool = True
    reminders_enabled: bool = True
    reminder_initial_enabled: bool = True
    reminder_one_day_enabled: bool = True
    reminder_one_hour_enabled: bool = True
    daily_digest_enabled: bool = True
    daily_digest_time: str = "08:00"
    whatsapp_notifications_enabled: bool = True


class IntegrationStatusOut(BaseModel):
    gmail_oauth_configured: bool
    gmail_connected: bool
    gmail_email: str | None = None
    gmail_last_synced_at: datetime | None = None
    gemini_configured: bool
    gemini_model: str
    whatsapp_configured: bool
    whatsapp_api_version: str
    whatsapp_recipient_masked: str | None = None
    monitoring_active: bool
    poll_interval_minutes: int
    has_demo_data: bool


class AuthUserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    created_at: datetime


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=128)


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: AuthUserOut


class SetupStatusOut(BaseModel):
    has_registered_account: bool
    workspace_email: str | None = None
