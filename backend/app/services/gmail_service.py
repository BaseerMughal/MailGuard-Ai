import base64
import email.utils
import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from bs4 import BeautifulSoup
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import configure_logging, decrypt_token, encrypt_token, sanitize_untrusted_text
from app.models.models import Email, GmailConnection, ProcessedEmail, User

logger = configure_logging()

# Strict least-privilege read-only Gmail scope (never modifies or deletes messages)
GMAIL_READONLY_SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"]

# In-memory CSRF state + PKCE code_verifier store for OAuth callbacks
_oauth_states: dict[str, dict[str, Any]] = {}

# Shared scan progress state exposed to dashboard
scan_progress_state: dict[str, Any] = {
    "is_scanning": False,
    "phase": "idle",
    "total_found": 0,
    "processed": 0,
    "skipped_duplicates": 0,
    "failed": 0,
    "started_at": None,
    "completed_at": None,
    "last_error": None,
    "message": "Ready",
}


def _build_client_config() -> dict[str, Any]:
    settings = get_settings()
    return {
        "web": {
            "client_id": settings.GOOGLE_CLIENT_ID,
            "client_secret": settings.GOOGLE_CLIENT_SECRET,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "redirect_uris": [settings.GOOGLE_REDIRECT_URI],
        }
    }


def _configure_oauthlib_for_local_dev() -> None:
    """Allow http://localhost callback in local development and handle extra granted Google scopes."""
    settings = get_settings()
    os.environ["OAUTHLIB_RELAX_TOKEN_SCOPE"] = "1"
    if settings.APP_ENV.lower() == "development" and (
        settings.GOOGLE_REDIRECT_URI.startswith("http://localhost")
        or settings.GOOGLE_REDIRECT_URI.startswith("http://127.0.0.1")
    ):
        os.environ["OAUTHLIB_INSECURE_TRANSPORT"] = "1"


def generate_google_auth_url(user_id: int | None = None) -> tuple[str, str]:
    settings = get_settings()
    if not settings.is_google_oauth_configured:
        raise ValueError(
            "Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env."
        )

    _configure_oauthlib_for_local_dev()
    flow = Flow.from_client_config(
        _build_client_config(),
        scopes=GMAIL_READONLY_SCOPES,
        redirect_uri=settings.GOOGLE_REDIRECT_URI,
    )
    state = secrets.token_urlsafe(32)

    auth_url, _ = flow.authorization_url(
        access_type="offline",
        include_granted_scopes="true",
        prompt="consent",
        state=state,
    )
    _oauth_states[state] = {
        "expiry": datetime.now(timezone.utc) + timedelta(minutes=15),
        "code_verifier": getattr(flow, "code_verifier", None),
        "user_id": user_id,
    }
    return auth_url, state


def complete_google_oauth_callback(
    db: Session,
    user: User | None,
    code: str,
    state: str | None,
) -> GmailConnection:
    settings = get_settings()
    if not settings.is_google_oauth_configured:
        raise ValueError("Google OAuth credentials are not configured in .env.")

    _configure_oauthlib_for_local_dev()
    # Validate CSRF state and retrieve PKCE code_verifier & initiating user_id
    code_verifier: str | None = None
    state_user_id: int | None = None
    if state:
        state_record = _oauth_states.pop(state, None)
        if not state_record or datetime.now(timezone.utc) > state_record["expiry"]:
            raise ValueError("Invalid or expired OAuth state parameter. Please restart Gmail connection.")
        code_verifier = state_record.get("code_verifier")
        state_user_id = state_record.get("user_id")

    target_user = user
    if target_user is None and state_user_id is not None:
        target_user = db.query(User).filter(User.id == state_user_id).first()
    if target_user is None:
        target_user = db.query(User).first()
    if target_user is None:
        raise ValueError("Workspace user not found for Gmail OAuth callback.")
    user = target_user

    flow = Flow.from_client_config(
        _build_client_config(),
        scopes=GMAIL_READONLY_SCOPES,
        redirect_uri=settings.GOOGLE_REDIRECT_URI,
    )
    if code_verifier:
        flow.code_verifier = code_verifier
    flow.fetch_token(code=code)
    creds = flow.credentials

    # Fetch user's Gmail email address using gmail.readonly profile endpoint
    service = build("gmail", "v1", credentials=creds, cache_discovery=False)
    profile = service.users().getProfile(userId="me").execute()
    email_address = profile.get("emailAddress", "connected-user@gmail.com")
    history_id = str(profile.get("historyId", "")) or None

    connection = (
        db.query(GmailConnection)
        .filter(GmailConnection.user_id == user.id)
        .order_by(GmailConnection.id.desc())
        .first()
    )
    if not connection:
        connection = GmailConnection(user_id=user.id, email_address=email_address)
        db.add(connection)

    connection.email_address = email_address
    connection.encrypted_access_token = encrypt_token(creds.token)
    if creds.refresh_token:
        connection.encrypted_refresh_token = encrypt_token(creds.refresh_token)
    connection.token_expiry = (
        creds.expiry.replace(tzinfo=timezone.utc)
        if creds.expiry and creds.expiry.tzinfo is None
        else creds.expiry
    )
    connection.connection_status = "connected"
    if history_id:
        connection.last_history_id = history_id

    user.email = email_address
    db.commit()
    db.refresh(connection)
    logger.info("Connected Gmail account (read-only) for %s", email_address)
    return connection


def disconnect_gmail(db: Session, user: User) -> bool:
    connections = db.query(GmailConnection).filter(GmailConnection.user_id == user.id).all()
    if not connections:
        return False
    for conn in connections:
        conn.encrypted_access_token = None
        conn.encrypted_refresh_token = None
        conn.token_expiry = None
        conn.connection_status = "disconnected"
    db.commit()
    logger.info("Disconnected Gmail account for user_id=%s", user.id)
    return True


def get_active_gmail_connection(db: Session, user_id: int) -> GmailConnection | None:
    return (
        db.query(GmailConnection)
        .filter(
            GmailConnection.user_id == user_id,
            GmailConnection.connection_status == "connected",
        )
        .order_by(GmailConnection.id.desc())
        .first()
    )


def _get_gmail_service(db: Session, connection: GmailConnection):
    settings = get_settings()
    access_token = decrypt_token(connection.encrypted_access_token)
    refresh_token = decrypt_token(connection.encrypted_refresh_token)

    if not access_token and not refresh_token:
        connection.connection_status = "disconnected"
        db.commit()
        raise RuntimeError("Stored Gmail OAuth tokens are missing or invalid. Please reconnect Gmail.")

    creds = Credentials(
        token=access_token,
        refresh_token=refresh_token,
        token_uri="https://oauth2.googleapis.com/token",
        client_id=settings.GOOGLE_CLIENT_ID,
        client_secret=settings.GOOGLE_CLIENT_SECRET,
        scopes=GMAIL_READONLY_SCOPES,
    )

    if creds.expired and creds.refresh_token:
        creds.refresh(Request())
        connection.encrypted_access_token = encrypt_token(creds.token)
        if creds.expiry:
            connection.token_expiry = (
                creds.expiry.replace(tzinfo=timezone.utc)
                if creds.expiry.tzinfo is None
                else creds.expiry
            )
        db.commit()

    return build("gmail", "v1", credentials=creds, cache_discovery=False)


def _decode_base64url(data: str | None) -> str:
    if not data:
        return ""
    padded = data + "=" * (-len(data) % 4)
    try:
        return base64.urlsafe_b64decode(padded.encode("utf-8")).decode("utf-8", errors="replace")
    except Exception:
        return ""


def _extract_body_and_attachments(payload: dict[str, Any]) -> tuple[str, list[dict[str, Any]]]:
    """Recursively parse text/plain, fallback text/html, and record attachment metadata ONLY."""
    plain_parts: list[str] = []
    html_parts: list[str] = []
    attachments: list[dict[str, Any]] = []

    def walk(part: dict[str, Any]) -> None:
        mime_type = (part.get("mimeType") or "").lower()
        filename = part.get("filename") or ""
        body_obj = part.get("body") or {}

        if filename:
            attachments.append(
                {
                    "filename": filename,
                    "mime_type": mime_type or "application/octet-stream",
                    "size": body_obj.get("size", 0),
                }
            )
            return

        if mime_type == "text/plain" and body_obj.get("data"):
            plain_parts.append(_decode_base64url(body_obj.get("data")))
        elif mime_type == "text/html" and body_obj.get("data"):
            html_parts.append(_decode_base64url(body_obj.get("data")))

        for child in part.get("parts") or []:
            walk(child)

    walk(payload or {})

    if plain_parts:
        text = "\n".join(plain_parts)
    elif html_parts:
        soup = BeautifulSoup("\n".join(html_parts), "html.parser")
        for tag in soup(["script", "style", "noscript"]):
            tag.decompose()
        text = soup.get_text(separator="\n")
    else:
        text = _decode_base64url((payload.get("body") or {}).get("data"))

    return sanitize_untrusted_text(text, max_length=15000), attachments


def _parse_email_date(date_header: str | None, internal_date_ms: str | None) -> datetime:
    if date_header:
        try:
            dt = email.utils.parsedate_to_datetime(date_header)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)
        except Exception:
            pass
    if internal_date_ms:
        try:
            return datetime.fromtimestamp(int(internal_date_ms) / 1000.0, tz=timezone.utc)
        except Exception:
            pass
    return datetime.now(timezone.utc)


def compute_content_hash(subject: str, body: str, labels: list[str]) -> str:
    raw = f"{subject}|{body[:2000]}|{','.join(sorted(labels))}"
    return hashlib.sha256(raw.encode("utf-8", errors="ignore")).hexdigest()


def fetch_gmail_messages(
    db: Session,
    connection: GmailConnection,
    days: int = 30,
    include_spam: bool = True,
    max_results: int = 30,
) -> tuple[list[Email], int]:
    """
    Fetch recent Inbox and Spam emails from Gmail API (read-only).
    Returns (newly_saved_or_updated_emails, skipped_duplicates_count).
    """
    service = _get_gmail_service(db, connection)

    queries = [f"in:inbox newer_than:{days}d"]
    if include_spam:
        queries.append(f"in:spam newer_than:{days}d")

    seen_ids: list[str] = []
    seen_set: set[str] = set()

    for query in queries:
        try:
            resp = (
                service.users()
                .messages()
                .list(
                    userId="me",
                    q=query,
                    includeSpamTrash=include_spam,
                    maxResults=max_results,
                )
                .execute()
            )
            for item in resp.get("messages") or []:
                mid = item["id"]
                if mid not in seen_set:
                    seen_set.add(mid)
                    seen_ids.append(mid)
        except HttpError as exc:
            logger.error("Gmail API list error for query '%s': %s", query, exc)
            raise RuntimeError(f"Gmail API error: {exc}") from exc

    scan_progress_state["total_found"] = len(seen_ids)
    new_or_updated_emails: list[Email] = []
    skipped = 0

    for msg_id in seen_ids:
        existing_processed = (
            db.query(ProcessedEmail).filter(ProcessedEmail.gmail_message_id == msg_id).first()
        )
        existing_email = db.query(Email).filter(Email.gmail_message_id == msg_id).first()

        # Skip already-processed messages during polling/scan unless missing analysis
        if existing_processed and existing_email and existing_email.processing_status == "processed":
            skipped += 1
            scan_progress_state["skipped_duplicates"] = skipped
            continue

        try:
            full_msg = (
                service.users()
                .messages()
                .get(userId="me", id=msg_id, format="full")
                .execute()
            )
        except HttpError as exc:
            logger.warning("Failed to fetch Gmail message %s: %s", msg_id, exc)
            scan_progress_state["failed"] += 1
            continue

        payload = full_msg.get("payload") or {}
        headers = {h["name"].lower(): h["value"] for h in (payload.get("headers") or [])}
        labels = list(full_msg.get("labelIds") or [])
        is_spam = "SPAM" in labels
        subject = sanitize_untrusted_text(headers.get("subject") or "(No Subject)", max_length=950)
        sender = sanitize_untrusted_text(headers.get("from") or "Unknown Sender", max_length=480)
        recipient = sanitize_untrusted_text(headers.get("to") or connection.email_address, max_length=480)
        received_at = _parse_email_date(headers.get("date"), full_msg.get("internalDate"))
        snippet = sanitize_untrusted_text(full_msg.get("snippet") or "", max_length=500)
        body, attachments_meta = _extract_body_and_attachments(payload)

        content_hash = compute_content_hash(subject, body, labels)
        if existing_processed and existing_processed.content_hash == content_hash and existing_email:
            skipped += 1
            scan_progress_state["skipped_duplicates"] = skipped
            continue

        if existing_email:
            existing_email.subject = subject
            existing_email.body = body
            existing_email.labels = labels
            existing_email.is_spam = is_spam
            existing_email.attachments_metadata = attachments_meta
            existing_email.processing_status = "pending"
            email_obj = existing_email
        else:
            email_obj = Email(
                gmail_message_id=msg_id,
                thread_id=full_msg.get("threadId"),
                sender=sender,
                recipient=recipient,
                subject=subject,
                body=body,
                snippet=snippet,
                received_at=received_at,
                labels=labels,
                attachments_metadata=attachments_meta,
                is_spam=is_spam,
                is_demo=False,
                processing_status="pending",
            )
            db.add(email_obj)
        db.commit()
        db.refresh(email_obj)
        new_or_updated_emails.append(email_obj)

    # Update sync checkpoint (ready for future Gmail Pub/Sub historyId incremental sync)
    try:
        profile = service.users().getProfile(userId="me").execute()
        if profile.get("historyId"):
            connection.last_history_id = str(profile["historyId"])
    except Exception:
        pass
    connection.last_synced_at = datetime.now(timezone.utc)
    db.commit()

    return new_or_updated_emails, skipped


def handle_pubsub_history_checkpoint(db: Session, connection: GmailConnection, history_id: str) -> list[str]:
    """
    Pub/Sub-ready hook: fetches message IDs added since connection.last_history_id.
    Allows upgrading from APScheduler polling to Gmail Push Notifications (Pub/Sub)
    without changing downstream LangGraph agents.
    """
    if not connection.last_history_id:
        connection.last_history_id = history_id
        db.commit()
        return []

    service = _get_gmail_service(db, connection)
    resp = (
        service.users()
        .history()
        .list(
            userId="me",
            startHistoryId=connection.last_history_id,
            historyTypes=["messageAdded"],
        )
        .execute()
    )
    msg_ids: list[str] = []
    for record in resp.get("history") or []:
        for added in record.get("messagesAdded") or []:
            mid = (added.get("message") or {}).get("id")
            if mid and mid not in msg_ids:
                msg_ids.append(mid)
    connection.last_history_id = history_id
    connection.last_synced_at = datetime.now(timezone.utc)
    db.commit()
    return msg_ids
