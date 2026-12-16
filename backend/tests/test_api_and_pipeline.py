import os
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

# Point tests to an isolated temporary SQLite database before importing app
TEST_DB_PATH = os.path.join(os.path.dirname(__file__), "test_mailguard.db")
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH.replace(os.sep, '/')}"
os.environ["GEMINI_API_KEY"] = ""
os.environ["WHATSAPP_ACCESS_TOKEN"] = ""
os.environ["WHATSAPP_PHONE_NUMBER_ID"] = ""
os.environ["WHATSAPP_RECIPIENT_NUMBER"] = ""

from app.core.security import decrypt_token, encrypt_token, redact_sensitive_content  # noqa: E402
from app.database.init_db import init_db  # noqa: E402
from app.database.session import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models.models import Email, ExtractedEvent, Reminder  # noqa: E402
from app.schemas.schemas import (  # noqa: E402
    EmailUnderstandingOutput,
    EventExtractionOutput,
    ExtractedEventItem,
    ImportanceSpamOutput,
)
from app.workflows.email_workflow import process_email_through_workflow  # noqa: E402


@pytest.fixture(autouse=True)
def clean_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        init_db(db)
    finally:
        db.close()
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c


def test_security_encryption_and_redaction():
    secret = "ya29.a0AfH6SM_example_oauth_token"
    encrypted = encrypt_token(secret)
    assert encrypted is not None
    assert encrypted != secret
    assert decrypt_token(encrypted) == secret

    raw = "Please check password: MySecretPassword123 and Bearer abcdef1234567890"
    redacted = redact_sensitive_content(raw)
    assert "MySecretPassword123" not in redacted
    assert "abcdef1234567890" not in redacted


def test_health_and_settings_endpoints(client: TestClient):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "healthy"
    assert data["app"] == "MailGuard AI"

    s_get = client.get("/api/settings")
    assert s_get.status_code == 200
    assert s_get.json()["timezone"] == "Asia/Karachi"

    payload = s_get.json()
    payload["poll_interval_minutes"] = 5
    payload["historical_scan_days"] = 14
    s_put = client.put("/api/settings", json=payload)
    assert s_put.status_code == 200
    assert s_put.json()["poll_interval_minutes"] == 5
    assert s_put.json()["historical_scan_days"] == 14


def test_whatsapp_never_fakes_success_when_unconfigured(client: TestClient):
    resp = client.post("/api/notifications/test", json={"custom_message": "Test check"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "not_configured"
    assert body["provider_message_id"] is None
    assert "WHATSAPP_ACCESS_TOKEN" in (body["error_message"] or "")


def test_full_demo_langgraph_pipeline_and_duplicate_protection(client: TestClient):
    # Run opt-in demo mode through the full 6-agent LangGraph workflow
    r1 = client.post("/api/demo/run")
    assert r1.status_code == 200
    assert r1.json()["processed_count"] == 7

    # Re-running must skip duplicates via Email Monitoring Agent checkpoint
    r2 = client.post("/api/demo/run")
    assert r2.status_code == 200
    assert all(item["skipped"] is True for item in r2.json()["results"])

    # Verify Dashboard Overview reflects real database records
    ov = client.get("/api/dashboard/overview")
    assert ov.status_code == 200
    kpis = ov.json()["kpis"]
    assert kpis["total_emails_scanned"] == 7
    assert kpis["important_emails"] >= 3
    assert kpis["suspicious_emails"] >= 1
    assert kpis["rescued_from_spam"] >= 1
    assert kpis["upcoming_events"] >= 2
    assert kpis["pending_reminders"] >= 2

    # Verify Spam Intelligence rescued legitimate interview AND flagged phishing prompt-injection
    spam = client.get("/api/emails/spam")
    assert spam.status_code == 200
    assert spam.json()["summary"]["important_rescued_from_spam"] >= 1
    assert spam.json()["summary"]["suspicious_flagged"] >= 1

    # Verify all 6 agents logged execution records
    agents_status = client.get("/api/agents/status")
    assert agents_status.status_code == 200
    assert len(agents_status.json()["agents"]) == 6
    logs = client.get("/api/agents/logs")
    assert logs.status_code == 200
    assert len(logs.json()) >= 20

    # Clear demo data cleanly
    clr = client.delete("/api/demo/clear")
    assert clr.status_code == 200
    assert clr.json()["deleted_demo_emails"] == 7
    assert client.get("/api/emails").json() == []


def test_event_update_and_cancellation_syncs_reminders():
    db = SessionLocal()
    try:
        user = init_db(db)
        future_date_1 = (datetime.now(timezone.utc) + timedelta(days=5)).strftime("%Y-%m-%d")
        future_date_2 = (datetime.now(timezone.utc) + timedelta(days=6)).strftime("%Y-%m-%d")

        e1 = Email(
            gmail_message_id="real-msg-1",
            sender="coord@uni.edu",
            subject="Project Presentation",
            body=f"Scheduled on {future_date_1} at 10:00 AM",
            received_at=datetime.now(timezone.utc),
            labels=["INBOX"],
            is_spam=False,
            is_demo=False,
        )
        db.add(e1)
        db.commit()
        db.refresh(e1)

        with patch("app.agents.understanding_agent.get_gemini_client") as mock_u, \
             patch("app.agents.importance_agent.get_gemini_client") as mock_i, \
             patch("app.agents.event_agent.get_gemini_client") as mock_e:
            for m in (mock_u, mock_i, mock_e):
                m.return_value.is_configured = True

            mock_u.return_value.generate_structured.return_value = EmailUnderstandingOutput(
                topic="Project Presentation",
                sender_context="Coordinator",
                purpose="Schedule presentation",
                summary="Project presentation scheduled.",
                action_required=True,
                required_action_summary="Prepare slides",
                has_event_or_meeting=True,
                has_deadline=False,
                is_time_sensitive=True,
                category="University",
            )
            mock_i.return_value.generate_structured.return_value = ImportanceSpamOutput(
                importance="High",
                is_suspicious=False,
                rescued_from_spam=False,
                confidence_score=0.95,
                reasoning="University project presentation.",
            )
            mock_e.return_value.generate_structured.return_value = EventExtractionOutput(
                events=[
                    ExtractedEventItem(
                        event_title="Project Presentation",
                        event_category="meeting",
                        event_date=future_date_1,
                        start_time="10:00",
                        timezone="Asia/Karachi",
                        location="Room 201",
                        change_type="new",
                    )
                ]
            )

            res1 = process_email_through_workflow(db, e1, user_id=user.id)
            assert res1["error"] is None

            ev = db.query(ExtractedEvent).first()
            assert ev is not None
            assert ev.event_date == future_date_1
            rems = db.query(Reminder).filter(Reminder.event_id == ev.id).all()
            assert len(rems) == 2
            assert all(r.status == "pending" for r in rems)

            # Now simulate a follow-up email cancelling the event
            e2 = Email(
                gmail_message_id="real-msg-2",
                sender="coord@uni.edu",
                subject="CANCELLED: Project Presentation",
                body="The project presentation has been cancelled.",
                received_at=datetime.now(timezone.utc),
                labels=["INBOX"],
                is_spam=False,
                is_demo=False,
            )
            db.add(e2)
            db.commit()
            db.refresh(e2)

            mock_e.return_value.generate_structured.return_value = EventExtractionOutput(
                events=[
                    ExtractedEventItem(
                        event_title="Project Presentation",
                        event_category="meeting",
                        event_date=future_date_2,
                        start_time="10:00",
                        timezone="Asia/Karachi",
                        change_type="cancelled",
                    )
                ]
            )
            res2 = process_email_through_workflow(db, e2, user_id=user.id)
            assert res2["error"] is None

            db.refresh(ev)
            assert ev.status == "cancelled"
            rems_after = db.query(Reminder).filter(Reminder.event_id == ev.id).all()
            assert all(r.status == "cancelled" for r in rems_after)
    finally:
        db.close()


def test_user_registration_login_and_route_protection(client: TestClient):
    # Initially no password is set
    st0 = client.get("/api/auth/setup-status")
    assert st0.status_code == 200
    assert st0.json()["has_registered_account"] is False

    # Register workspace user
    reg = client.post(
        "/api/auth/register",
        json={"name": "Baseer Mughal", "email": "baseer@example.com", "password": "SecurePassword123"},
    )
    assert reg.status_code == 200
    token = reg.json()["access_token"]
    assert reg.json()["user"]["email"] == "baseer@example.com"

    # Setup status now shows registered account
    st1 = client.get("/api/auth/setup-status")
    assert st1.json()["has_registered_account"] is True

    # Unauthenticated access to protected routes is blocked with 401
    unauth = client.get("/api/dashboard/overview")
    assert unauth.status_code == 401

    # Wrong password returns 401
    bad_login = client.post(
        "/api/auth/login",
        json={"email": "baseer@example.com", "password": "WrongPassword"},
    )
    assert bad_login.status_code == 401

    # Correct login returns valid Bearer token that unlocks protected routes
    good_login = client.post(
        "/api/auth/login",
        json={"email": "baseer@example.com", "password": "SecurePassword123"},
    )
    assert good_login.status_code == 200
    bearer = {"Authorization": f"Bearer {good_login.json()['access_token']}"}

    me = client.get("/api/auth/me", headers=bearer)
    assert me.status_code == 200
    assert me.json()["name"] == "Baseer Mughal"

    ov = client.get("/api/dashboard/overview", headers=bearer)
    assert ov.status_code == 200
    assert token != ""


def test_whatsapp_reanalyze_reuses_failed_idempotency_key():
    from app.database.session import SessionLocal
    from app.services.whatsapp_service import send_whatsapp_message

    db = SessionLocal()
    try:
        n1 = send_whatsapp_message(db, "First attempt", idempotency_key="email:999:notify")
        assert n1.status == "not_configured"
        n2 = send_whatsapp_message(db, "Re-analyzed attempt", idempotency_key="email:999:notify")
        assert n2.id == n1.id
        assert n2.retry_count == 1
        assert n2.message == "Re-analyzed attempt"
        assert n2.status == "not_configured"
    finally:
        db.close()
