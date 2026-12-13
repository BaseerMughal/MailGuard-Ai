from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.database.session import get_db
from app.models.models import AgentLog
from app.scheduler.manager import monitoring_scheduler
from app.schemas.schemas import AgentLogOut

router = APIRouter(prefix="/api/agents", tags=["AI Agents"], dependencies=[Depends(get_current_user)])

AGENT_CATALOG = [
    {
        "id": "monitoring",
        "name": "Email Monitoring Agent",
        "role": "Gmail Inbox & Spam ingestion, attachment metadata parsing, and duplicate checkpointing",
        "step": 1,
    },
    {
        "id": "understanding",
        "name": "Email Understanding Agent",
        "role": "Semantic email reading, sender context, purpose identification, and concise summarization via Gemini",
        "step": 2,
    },
    {
        "id": "importance_spam",
        "name": "Importance & Spam Intelligence Agent",
        "role": "5-tier priority classification, phishing/prompt-injection defense, and rescuing legitimate emails from Spam",
        "step": 3,
    },
    {
        "id": "event_extraction",
        "name": "Event Extraction Agent",
        "role": "Structured extraction of meetings, conferences, deadlines, dates/times, and meeting links in user timezone",
        "step": 4,
    },
    {
        "id": "validation_decision",
        "name": "Validation & Decision Agent",
        "role": "Date/time verification, duplicate/changed/cancelled event detection, and autonomous notification routing",
        "step": 5,
    },
    {
        "id": "whatsapp_notification",
        "name": "WhatsApp Notification Agent",
        "role": "Professional alert formatting, Official Meta WhatsApp Cloud API delivery, and event reminder scheduling",
        "step": 6,
    },
]


@router.get("/status")
def get_agents_status(db: Session = Depends(get_db)):
    settings = get_settings()

    stats_rows = (
        db.query(
            AgentLog.agent_name,
            func.count(AgentLog.id).label("total_runs"),
            func.avg(AgentLog.execution_time).label("avg_ms"),
            func.max(AgentLog.created_at).label("last_run_at"),
        )
        .group_by(AgentLog.agent_name)
        .all()
    )
    stats_map = {
        r.agent_name: {
            "total_runs": int(r.total_runs or 0),
            "avg_ms": round(float(r.avg_ms or 0.0), 1),
            "last_run_at": r.last_run_at,
        }
        for r in stats_rows
    }

    error_rows = (
        db.query(AgentLog.agent_name, func.count(AgentLog.id))
        .filter(AgentLog.status == "error")
        .group_by(AgentLog.agent_name)
        .all()
    )
    error_map = {name: int(cnt) for name, cnt in error_rows}

    agents_out = []
    for item in AGENT_CATALOG:
        st = stats_map.get(item["name"], {"total_runs": 0, "avg_ms": 0.0, "last_run_at": None})
        agents_out.append(
            {
                **item,
                "total_runs": st["total_runs"],
                "error_count": error_map.get(item["name"], 0),
                "avg_execution_ms": st["avg_ms"],
                "last_run_at": st["last_run_at"],
                "state": "active" if monitoring_scheduler.is_monitoring_active else "idle",
            }
        )

    return {
        "orchestrator": "LangGraph StateGraph (Conditional Multi-Agent Workflow)",
        "llm_provider": "Google Gemini API",
        "llm_model": settings.GEMINI_MODEL,
        "llm_configured": settings.is_gemini_configured,
        "monitoring_active": monitoring_scheduler.is_monitoring_active,
        "agents": agents_out,
    }


@router.get("/logs", response_model=list[AgentLogOut])
def get_agent_logs(
    agent_name: str | None = Query(default=None),
    status: str | None = Query(default=None),
    email_id: int | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    q = db.query(AgentLog)
    if agent_name and agent_name != "all":
        q = q.filter(AgentLog.agent_name == agent_name)
    if status and status != "all":
        q = q.filter(AgentLog.status == status)
    if email_id is not None:
        q = q.filter(AgentLog.email_id == email_id)

    return q.order_by(desc(AgentLog.created_at), desc(AgentLog.id)).limit(limit).all()
