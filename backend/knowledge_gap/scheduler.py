from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.interval import IntervalTrigger
from service import run_gap_detection
from kg_config import config
import logging

logger = logging.getLogger(__name__)
scheduler = AsyncIOScheduler()

def start_gap_scheduler(llm_validate):
    if not scheduler.running:
        scheduler.start()
        scheduler.remove_all_jobs()
        scheduler.add_job(
            lambda: run_gap_detection(llm_validate),
            IntervalTrigger(minutes=config.DETECTION_INTERVAL_MINUTES),
            name="Knowledge Gap Detection"
        )
        logger.info("Knowledge Gap Detection scheduler started.")

def shutdown_gap_scheduler():
    if scheduler.running:
        scheduler.shutdown()
        logger.info("Knowledge Gap Detection scheduler shut down.")
