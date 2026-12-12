import uuid
from typing import Any, TypedDict
from langgraph.graph import END, StateGraph
from sqlalchemy.orm import Session

from app.agents.event_agent import run_event_extraction_agent
from app.agents.importance_agent import run_importance_spam_agent
from app.agents.monitoring_agent import mark_email_processed, run_monitoring_agent
from app.agents.notification_agent import run_notification_agent
from app.agents.understanding_agent import run_understanding_agent
from app.agents.validation_agent import run_validation_and_decision_agent
from app.core.security import configure_logging
from app.database.init_db import get_settings_dict
from app.models.models import Email, ExtractedEvent
from app.schemas.schemas import (
    EmailUnderstandingOutput,
    EventExtractionOutput,
    ImportanceSpamOutput,
)
from app.services.reminder_service import sync_reminders_for_event

logger = configure_logging()


class EmailWorkflowState(TypedDict, total=False):
    db: Any  # SQLAlchemy Session
    email: Any  # Email ORM object
    user_id: int
    run_id: str
    timezone: str
    force_reprocess: bool
    should_skip: bool
    content_hash: str
    understanding: EmailUnderstandingOutput
    importance_result: ImportanceSpamOutput
    events_result: EventExtractionOutput | None
    analysis_id: int
    event_ids: list[int]
    should_notify: bool
    route: str
    decision_reason: str
    notification_status: str
    reminders_synced: int
    error: str | None


def _node_monitoring(state: EmailWorkflowState) -> dict:
    db: Session = state["db"]
    email: Email = state["email"]
    try:
        res = run_monitoring_agent(
            db,
            email,
            run_id=state["run_id"],
            force_reprocess=state.get("force_reprocess", False),
        )
        return {
            "should_skip": res["should_skip"],
            "content_hash": res["content_hash"],
        }
    except Exception as exc:
        logger.error("Monitoring node failed for email_id=%s: %s", email.id, exc)
        return {"error": str(exc), "should_skip": True}


def _route_after_monitoring(state: EmailWorkflowState) -> str:
    if state.get("error") or state.get("should_skip"):
        return "end"
    return "understanding"


def _node_understanding(state: EmailWorkflowState) -> dict:
    db: Session = state["db"]
    email: Email = state["email"]
    try:
        out = run_understanding_agent(db, email, run_id=state["run_id"])
        return {"understanding": out}
    except Exception as exc:
        email.processing_status = "failed"
        db.commit()
        return {"error": str(exc)}


def _route_after_understanding(state: EmailWorkflowState) -> str:
    return "end" if state.get("error") else "importance_spam"


def _node_importance_spam(state: EmailWorkflowState) -> dict:
    db: Session = state["db"]
    email: Email = state["email"]
    try:
        out = run_importance_spam_agent(
            db,
            email,
            state["understanding"],
            run_id=state["run_id"],
        )
        return {"importance_result": out}
    except Exception as exc:
        email.processing_status = "failed"
        db.commit()
        return {"error": str(exc)}


def _route_after_importance(state: EmailWorkflowState) -> str:
    if state.get("error"):
        return "end"
    imp: ImportanceSpamOutput = state["importance_result"]
    und: EmailUnderstandingOutput = state["understanding"]

    # Skip event extraction for suspicious phishing emails or low-priority newsletters with no event/deadline
    if imp.is_suspicious or imp.importance == "Suspicious":
        return "validation_decision"
    if und.has_event_or_meeting or und.has_deadline or imp.importance in ("Critical", "High"):
        return "event_extraction"
    return "validation_decision"


def _node_event_extraction(state: EmailWorkflowState) -> dict:
    db: Session = state["db"]
    email: Email = state["email"]
    try:
        out = run_event_extraction_agent(
            db,
            email,
            state["understanding"],
            tz_name=state.get("timezone", "Asia/Karachi"),
            run_id=state["run_id"],
        )
        return {"events_result": out}
    except Exception as exc:
        # Non-fatal for analysis: log error and continue to validation with no extracted events
        logger.warning("Event extraction failed for email_id=%s (%s); continuing.", email.id, exc)
        return {"events_result": EventExtractionOutput(events=[])}


def _node_validation_decision(state: EmailWorkflowState) -> dict:
    db: Session = state["db"]
    email: Email = state["email"]
    try:
        res = run_validation_and_decision_agent(
            db,
            email=email,
            user_id=state["user_id"],
            understanding=state["understanding"],
            importance_result=state["importance_result"],
            events_result=state.get("events_result"),
            run_id=state["run_id"],
        )
        return {
            "analysis_id": res["analysis_id"],
            "event_ids": res["event_ids"],
            "should_notify": res["should_notify"],
            "route": res["route"],
            "decision_reason": res["decision_reason"],
        }
    except Exception as exc:
        email.processing_status = "failed"
        db.commit()
        return {"error": str(exc)}


def _route_after_validation(state: EmailWorkflowState) -> str:
    if state.get("error"):
        return "end"
    if state.get("should_notify"):
        return "whatsapp_notification"
    return "save_and_remind_only"


def _node_whatsapp_notification(state: EmailWorkflowState) -> dict:
    db: Session = state["db"]
    email: Email = state["email"]
    res = run_notification_agent(
        db,
        email=email,
        user_id=state["user_id"],
        analysis_id=state["analysis_id"],
        event_ids=state.get("event_ids", []),
        should_notify=True,
        run_id=state["run_id"],
    )
    return {
        "notification_status": res["notification_status"],
        "reminders_synced": res["reminders_synced"],
    }


def _node_save_and_remind_only(state: EmailWorkflowState) -> dict:
    db: Session = state["db"]
    event_ids = state.get("event_ids", [])
    synced = 0
    if event_ids:
        events = db.query(ExtractedEvent).filter(ExtractedEvent.id.in_(event_ids)).all()
        for ev in events:
            rems = sync_reminders_for_event(db, ev, user_id=state["user_id"])
            synced += len(rems)
    return {"notification_status": "skipped", "reminders_synced": synced}


def _node_finalize(state: EmailWorkflowState) -> dict:
    db: Session = state["db"]
    email: Email = state["email"]
    mark_email_processed(db, email, state.get("content_hash", ""))
    return {}


def build_email_workflow():
    graph = StateGraph(EmailWorkflowState)

    graph.add_node("monitoring", _node_monitoring)
    graph.add_node("understanding", _node_understanding)
    graph.add_node("importance_spam", _node_importance_spam)
    graph.add_node("event_extraction", _node_event_extraction)
    graph.add_node("validation_decision", _node_validation_decision)
    graph.add_node("whatsapp_notification", _node_whatsapp_notification)
    graph.add_node("save_and_remind_only", _node_save_and_remind_only)
    graph.add_node("finalize", _node_finalize)

    graph.set_entry_point("monitoring")

    graph.add_conditional_edges(
        "monitoring",
        _route_after_monitoring,
        {"understanding": "understanding", "end": END},
    )
    graph.add_conditional_edges(
        "understanding",
        _route_after_understanding,
        {"importance_spam": "importance_spam", "end": END},
    )
    graph.add_conditional_edges(
        "importance_spam",
        _route_after_importance,
        {
            "event_extraction": "event_extraction",
            "validation_decision": "validation_decision",
            "end": END,
        },
    )
    graph.add_edge("event_extraction", "validation_decision")
    graph.add_conditional_edges(
        "validation_decision",
        _route_after_validation,
        {
            "whatsapp_notification": "whatsapp_notification",
            "save_and_remind_only": "save_and_remind_only",
            "end": END,
        },
    )
    graph.add_edge("whatsapp_notification", "finalize")
    graph.add_edge("save_and_remind_only", "finalize")
    graph.add_edge("finalize", END)

    return graph.compile()


compiled_email_workflow = build_email_workflow()


def process_email_through_workflow(
    db: Session,
    email: Email,
    user_id: int,
    force_reprocess: bool = False,
) -> dict:
    """Execute the full 6-agent LangGraph pipeline for one email."""
    settings_map = get_settings_dict(db, user_id)
    run_id = uuid.uuid4().hex[:12]

    initial_state: EmailWorkflowState = {
        "db": db,
        "email": email,
        "user_id": user_id,
        "run_id": run_id,
        "timezone": settings_map.get("timezone", "Asia/Karachi"),
        "force_reprocess": force_reprocess,
    }

    result_state = compiled_email_workflow.invoke(initial_state)
    return {
        "run_id": run_id,
        "email_id": email.id,
        "skipped": result_state.get("should_skip", False),
        "route": result_state.get("route"),
        "notification_status": result_state.get("notification_status"),
        "reminders_synced": result_state.get("reminders_synced", 0),
        "error": result_state.get("error"),
    }
