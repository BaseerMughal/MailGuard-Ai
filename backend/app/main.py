from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import (
    agents,
    auth,
    dashboard,
    emails,
    events,
    notifications,
    reminders,
    settings as settings_router,
    system,
)
from app.core.config import get_settings
from app.core.security import configure_logging
from app.database.init_db import init_db
from app.database.session import SessionLocal
from app.scheduler.manager import monitoring_scheduler

logger = configure_logging()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db = SessionLocal()
    try:
        init_db(db)
    finally:
        db.close()

    monitoring_scheduler.start()
    logger.info("MailGuard AI backend started successfully.")
    yield
    monitoring_scheduler.shutdown()
    logger.info("MailGuard AI backend shut down cleanly.")


def create_app() -> FastAPI:
    cfg = get_settings()
    app = FastAPI(
        title="MailGuard AI API",
        description="Agentic AI-Based Email Monitoring, Intelligence, and WhatsApp Notification System",
        version="1.0.0",
        lifespan=lifespan,
    )

    extra_origins = [
        o.strip().rstrip("/")
        for o in cfg.FRONTEND_URL.split(",")
        if o.strip()
    ]
    allowed_origins = list(
        {
            *extra_origins,
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:3000",
        }
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_origin_regex=r"https://.*\.vercel\.app",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/", tags=["system"])
    def root() -> dict:
        return {
            "app": "MailGuard AI API",
            "status": "running",
            "version": "1.0.0",
            "docs": "/docs",
            "health": "/api/health",
            "frontend": cfg.FRONTEND_URL,
        }

    app.include_router(system.router)
    app.include_router(auth.router)
    app.include_router(dashboard.router)
    app.include_router(emails.router)
    app.include_router(events.router)
    app.include_router(notifications.router)
    app.include_router(agents.router)
    app.include_router(reminders.router)
    app.include_router(settings_router.router)

    return app


app = create_app()
