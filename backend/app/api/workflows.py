from typing import List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.analysis.pipeline import run_investigation_pipeline
from app.api.deps import get_current_user
from app.api.serializers import (
    serialize_commit_ranking,
    serialize_investigation,
    serialize_occurrence,
    serialize_test_execution,
    serialize_workflow_run,
)
from app.database.session import get_db
from app.models.repository import Repository
from app.models.user import User
from app.models.workflow import WorkflowRun
from app.schemas.triage import WorkflowRunDetailOut, WorkflowRunOut
from app.workers.queue import enqueue_investigation_job

router = APIRouter(prefix="/api/workflows", tags=["Workflow Runs"])


@router.get("", response_model=List[WorkflowRunOut])
def list_workflow_runs(
    repository_id: Optional[int] = Query(None),
    conclusion: Optional[str] = Query(None),
    run_status: Optional[str] = Query(None, alias="status"),
    analysis_status: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = (
        db.query(WorkflowRun)
        .join(Repository)
        .filter(Repository.user_id == current_user.id)
    )
    if repository_id is not None:
        query = query.filter(WorkflowRun.repository_id == repository_id)
    if conclusion:
        query = query.filter(WorkflowRun.conclusion == conclusion)
    if run_status:
        query = query.filter(WorkflowRun.status == run_status)
    if analysis_status:
        query = query.filter(WorkflowRun.analysis_status == analysis_status)

    runs = query.order_by(WorkflowRun.started_at.desc()).limit(limit).all()
    return [serialize_workflow_run(r) for r in runs]


@router.get("/{run_id}", response_model=WorkflowRunDetailOut)
def get_workflow_run_detail(
    run_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    run = (
        db.query(WorkflowRun)
        .join(Repository)
        .filter(WorkflowRun.id == run_id, Repository.user_id == current_user.id)
        .first()
    )
    if not run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow run not found.")

    base = serialize_workflow_run(run)
    return WorkflowRunDetailOut(
        **base.model_dump(),
        raw_log=run.log_ref.raw_log if run.log_ref else None,
        error_occurrences=[serialize_occurrence(o) for o in run.error_occurrences],
        test_executions=[serialize_test_execution(t) for t in run.test_executions],
        commit_rankings=[
            serialize_commit_ranking(r)
            for r in sorted(run.commit_rankings, key=lambda x: x.rank)
        ],
        investigation=serialize_investigation(run.investigation) if run.investigation else None,
    )


@router.post("/{run_id}/investigate", response_model=WorkflowRunOut)
def trigger_investigation(
    run_id: int,
    background_tasks: BackgroundTasks,
    force: bool = Query(False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    run = (
        db.query(WorkflowRun)
        .join(Repository)
        .filter(WorkflowRun.id == run_id, Repository.user_id == current_user.id)
        .first()
    )
    if not run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow run not found.")

    run.analysis_status = "queued"
    run.analysis_error = None
    db.commit()

    mode, job_id = enqueue_investigation_job(
        run.id, force_reanalyze=force, background_tasks=background_tasks
    )
    run.rq_job_id = job_id
    db.commit()

    if mode == "inline_fallback":
        run_investigation_pipeline(db, run.id, force_reanalyze=force)

    db.refresh(run)
    return serialize_workflow_run(run)
