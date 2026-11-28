"""Standalone RQ worker entrypoint for Render Background Worker and Docker Compose."""
import logging

from redis import Redis
from rq import Worker

from app.core.config import get_settings
from app.core.logging_config import configure_logging
from app.workers.queue import QUEUE_NAME

logger = logging.getLogger(__name__)


def main() -> None:
    settings = get_settings()
    configure_logging(settings.DEBUG)
    logger.info("Starting Triage RQ worker on queue '%s'...", QUEUE_NAME)
    conn = Redis.from_url(settings.REDIS_URL)
    worker = Worker([QUEUE_NAME], connection=conn)
    worker.work(with_scheduler=True)


if __name__ == "__main__":
    main()
