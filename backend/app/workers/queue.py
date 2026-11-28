import logging
from typing import Optional

from fastapi import BackgroundTasks
from redis import Redis
from rq import Queue, Retry

from app.analysis.pipeline import execute_investigation_job
from app.core.config import get_settings

logger = logging.getLogger(__name__)

QUEUE_NAME = "triage-investigations"


def get_redis_connection() -> Optional[Redis]:
    settings = get_settings()
    try:
        conn = Redis.from_url(settings.REDIS_URL, socket_connect_timeout=2, socket_timeout=2)
        conn.ping()
        return conn
    except Exception as exc:
        logger.warning("Redis unavailable (%s).", exc)
        return None


def enqueue_investigation_job(
    workflow_run_id: int,
    force_reanalyze: bool = False,
    background_tasks: Optional[BackgroundTasks] = None,
) -> tuple[str, str]:
    """
    Enqueue a workflow investigation job onto Redis RQ with retries and idempotency.
    Falls back to FastAPI BackgroundTasks if ALLOW_INLINE_JOB_FALLBACK=True and Redis is unreachable.
    Returns (mode, job_id).
    """
    settings = get_settings()
    job_id = f"triage-run-{workflow_run_id}"
    redis_conn = get_redis_connection()

    if redis_conn is not None:
        queue = Queue(QUEUE_NAME, connection=redis_conn)
        existing_job = queue.fetch_job(job_id)
        if existing_job and existing_job.get_status() in ("queued", "started"):
            return "rq", existing_job.id

        job = queue.enqueue(
            execute_investigation_job,
            kwargs={"workflow_run_id": workflow_run_id, "force_reanalyze": force_reanalyze},
            job_id=job_id,
            retry=Retry(max=3, interval=[5, 15, 30]),
            job_timeout=300,
        )
        return "rq", job.id

    if settings.ALLOW_INLINE_JOB_FALLBACK and background_tasks is not None:
        logger.info("Using inline BackgroundTasks fallback for workflow_run_id=%s", workflow_run_id)
        background_tasks.add_task(execute_investigation_job, workflow_run_id, force_reanalyze)
        return "inline_fallback", f"inline-{workflow_run_id}"

    raise RuntimeError("Redis queue is unavailable and inline fallback is disabled.")
