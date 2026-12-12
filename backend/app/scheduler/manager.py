from datetime import datetime, timezone
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger
from zoneinfo import ZoneInfo

from app.core.security import configure_logging
from app.database.init_db import get_settings_dict, init_db
from app.database.session import SessionLocal
from app.services.gmail_service import (
    fetch_gmail_messages,
    get_active_gmail_connection,
    scan_progress_state,
)
from app.services.reminder_service import process_due_reminders, send_daily_digest
from app.workflows.email_workflow import process_email_through_workflow

logger = configure_logging()


class MonitoringScheduler:
    def __init__(self) -> None:
        self.scheduler = BackgroundScheduler(timezone="UTC")
        self.is_monitoring_active: bool = False
        self.poll_interval_minutes: int = 3
        self.last_poll_at: datetime | None = None
        self.last_poll_summary: str = "Not run yet"

    def start(self) -> None:
        if not self.scheduler.running:
            self.scheduler.start()
        db = SessionLocal()
        try:
            user = init_db(db)
            settings_map = get_settings_dict(db, user.id)
            self.poll_interval_minutes = max(1, int(settings_map.get("poll_interval_minutes", "3")))
            monitoring_enabled = settings_map.get("monitoring_enabled", "true").lower() == "true"

            # Always schedule reminder dispatch check every 60 seconds
            self.scheduler.add_job(
                self._job_process_reminders,
                trigger=IntervalTrigger(seconds=60),
                id="reminder_dispatcher",
                replace_existing=True,
                max_instances=1,
            )

            # Configure daily digest schedule
            self.configure_daily_digest(
                enabled=settings_map.get("daily_digest_enabled", "true").lower() == "true",
                digest_time=settings_map.get("daily_digest_time", "08:00"),
                tz_name=settings_map.get("timezone", "Asia/Karachi"),
            )

            if monitoring_enabled:
                self.start_monitoring(self.poll_interval_minutes)
        finally:
            db.close()

    def shutdown(self) -> None:
        if self.scheduler.running:
            self.scheduler.shutdown(wait=False)
        self.is_monitoring_active = False

    def start_monitoring(self, interval_minutes: int | None = None) -> None:
        if interval_minutes is not None:
            self.poll_interval_minutes = max(1, min(60, int(interval_minutes)))
        self.scheduler.add_job(
            self._job_poll_gmail,
            trigger=IntervalTrigger(minutes=self.poll_interval_minutes),
            id="gmail_polling_job",
            replace_existing=True,
            max_instances=1,
        )
        self.is_monitoring_active = True
        logger.info("Automatic Gmail monitoring started (every %d min).", self.poll_interval_minutes)

    def stop_monitoring(self) -> None:
        if self.scheduler.get_job("gmail_polling_job"):
            self.scheduler.remove_job("gmail_polling_job")
        self.is_monitoring_active = False
        logger.info("Automatic Gmail monitoring paused.")

    def configure_daily_digest(self, enabled: bool, digest_time: str = "08:00", tz_name: str = "Asia/Karachi") -> None:
        if self.scheduler.get_job("daily_digest_job"):
            self.scheduler.remove_job("daily_digest_job")
        if not enabled:
            return
        try:
            parts = digest_time.split(":")
            hour = max(0, min(23, int(parts[0])))
            minute = max(0, min(59, int(parts[1]) if len(parts) > 1 else 0))
            tz = ZoneInfo(tz_name)
        except Exception:
            hour, minute, tz = 8, 0, ZoneInfo("Asia/Karachi")

        self.scheduler.add_job(
            self._job_daily_digest,
            trigger=CronTrigger(hour=hour, minute=minute, timezone=tz),
            id="daily_digest_job",
            replace_existing=True,
            max_instances=1,
        )

    def run_gmail_scan_now(self, days: int | None = None, include_spam: bool = True, max_results: int = 30) -> dict:
        """Run a full Gmail Inbox + Spam scan and LangGraph processing cycle."""
        if scan_progress_state["is_scanning"]:
            return {"status": "already_running", "progress": dict(scan_progress_state)}

        db = SessionLocal()
        try:
            user = init_db(db)
            conn = get_active_gmail_connection(db, user.id)
            if not conn:
                return {"status": "not_connected", "message": "No connected Gmail account."}

            settings_map = get_settings_dict(db, user.id)
            scan_days = days or int(settings_map.get("historical_scan_days", "30"))

            scan_progress_state.update(
                {
                    "is_scanning": True,
                    "phase": "fetching_gmail",
                    "total_found": 0,
                    "processed": 0,
                    "skipped_duplicates": 0,
                    "failed": 0,
                    "started_at": datetime.now(timezone.utc).isoformat(),
                    "completed_at": None,
                    "last_error": None,
                    "message": f"Scanning Inbox & Spam from last {scan_days} days...",
                }
            )

            new_emails, skipped = fetch_gmail_messages(
                db,
                conn,
                days=scan_days,
                include_spam=include_spam,
                max_results=max_results,
            )

            scan_progress_state["phase"] = "running_ai_agents"
            scan_progress_state["message"] = f"Analyzing {len(new_emails)} new email(s) via LangGraph agents..."

            processed_count = 0
            failed_count = 0
            for email_obj in new_emails:
                res = process_email_through_workflow(db, email_obj, user_id=user.id)
                if res.get("error"):
                    failed_count += 1
                    scan_progress_state["failed"] = failed_count
                    scan_progress_state["last_error"] = res["error"]
                else:
                    processed_count += 1
                    scan_progress_state["processed"] = processed_count

            summary = (
                f"Scan complete: {processed_count} analyzed, {skipped} duplicates skipped, {failed_count} failed."
            )
            self.last_poll_at = datetime.now(timezone.utc)
            self.last_poll_summary = summary

            scan_progress_state.update(
                {
                    "is_scanning": False,
                    "phase": "completed",
                    "completed_at": datetime.now(timezone.utc).isoformat(),
                    "message": summary,
                }
            )
            return {"status": "completed", "summary": summary, "progress": dict(scan_progress_state)}
        except Exception as exc:
            logger.error("Gmail scan failed: %s", exc)
            scan_progress_state.update(
                {
                    "is_scanning": False,
                    "phase": "error",
                    "last_error": str(exc),
                    "completed_at": datetime.now(timezone.utc).isoformat(),
                    "message": f"Scan failed: {exc}",
                }
            )
            return {"status": "error", "error": str(exc)}
        finally:
            db.close()

    def _job_poll_gmail(self) -> None:
        logger.info("Scheduled Gmail poll triggered.")
        self.run_gmail_scan_now(days=3, include_spam=True, max_results=20)

    def _job_process_reminders(self) -> None:
        db = SessionLocal()
        try:
            stats = process_due_reminders(db)
            if stats["checked"] > 0:
                logger.info("Reminder dispatcher processed: %s", stats)
        except Exception as exc:
            logger.error("Reminder dispatcher error: %s", exc)
        finally:
            db.close()

    def _job_daily_digest(self) -> None:
        db = SessionLocal()
        try:
            user = init_db(db)
            res = send_daily_digest(db, user, force=False)
            logger.info("Daily digest job finished: %s", res.get("status") or res.get("reason"))
        except Exception as exc:
            logger.error("Daily digest error: %s", exc)
        finally:
            db.close()


monitoring_scheduler = MonitoringScheduler()
