"""
APScheduler integration for background jobs (weekly digest).
"""

import logging
import datetime as dt
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from weekly_digest_service import generate_and_store_digest

logger = logging.getLogger(__name__)

scheduler = AsyncIOScheduler()

# Default: run every Sunday at 23:59
DEFAULT_CRON = "59 23 * * 0"

def start_scheduler():
    if not scheduler.running:
        scheduler.start()
        # Remove existing jobs to avoid duplicates
        scheduler.remove_all_jobs()
        scheduler.add_job(
            lambda: generate_and_store_digest(),
            CronTrigger.from_crontab(DEFAULT_CRON),
            name="Weekly Memory Digest"
        )
        logger.info("APScheduler started for weekly digest.")

def shutdown_scheduler():
    if scheduler.running:
        scheduler.shutdown()
        logger.info("APScheduler shut down.")
