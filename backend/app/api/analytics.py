from collections import defaultdict
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.serializers import serialize_error_group, serialize_investigation
from app.core.config import get_settings
from app.database.session import get_db
from app.models.error import ErrorGroup
from app.models.investigation import AIInvestigation, InvestigationFeedback
from app.models.repository import Repository
from app.models.test_analysis import TestCaseAnalysis
from app.models.user import User
from app.models.workflow import WorkflowRun
from app.workers.queue import get_redis_connection

router = APIRouter(prefix="/api/analytics", tags=["Analytics & Status"])


@router.get("/dashboard")
def get_dashboard_analytics(
    repository_id: Optional[int] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    repo_query = db.query(Repository).filter(Repository.user_id == current_user.id)
    if repository_id is not None:
        repo_query = repo_query.filter(Repository.id == repository_id)
    repos = repo_query.all()
    repo_ids = [r.id for r in repos]

    if not repo_ids:
        return {
            "metrics": {
                "connected_repositories": 0,
                "total_workflow_runs": 0,
                "failed_workflows": 0,
                "error_groups_detected": 0,
                "flaky_tests_identified": 0,
                "investigations_completed": 0,
            },
            "failure_trends": [],
            "most_common_errors": [],
            "recent_investigations": [],
            "has_demo_data": False,
        }

    runs = db.query(WorkflowRun).filter(WorkflowRun.repository_id.in_(repo_ids)).all()
    failed_runs = [r for r in runs if r.conclusion == "failure"]

    error_groups = (
        db.query(ErrorGroup)
        .filter(ErrorGroup.repository_id.in_(repo_ids))
        .order_by(ErrorGroup.occurrence_count.desc())
        .all()
    )
    flaky_tests = (
        db.query(TestCaseAnalysis)
        .filter(
            TestCaseAnalysis.repository_id.in_(repo_ids),
            TestCaseAnalysis.classification.in_(["potentially_flaky", "highly_flaky"]),
        )
        .count()
    )
    investigations = (
        db.query(AIInvestigation)
        .join(WorkflowRun)
        .filter(WorkflowRun.repository_id.in_(repo_ids))
        .order_by(AIInvestigation.created_at.desc())
        .all()
    )

    # Daily trend grouping from actual stored workflow runs
    daily_buckets: dict[str, dict[str, int]] = defaultdict(lambda: {"passed": 0, "failed": 0, "total": 0})
    for r in runs:
        day_key = (r.started_at or r.created_at).strftime("%Y-%m-%d")
        daily_buckets[day_key]["total"] += 1
        if r.conclusion == "success":
            daily_buckets[day_key]["passed"] += 1
        elif r.conclusion == "failure":
            daily_buckets[day_key]["failed"] += 1

    trends = [
        {"date": day, **counts}
        for day, counts in sorted(daily_buckets.items(), key=lambda x: x[0])
    ]

    return {
        "metrics": {
            "connected_repositories": len(repos),
            "total_workflow_runs": len(runs),
            "failed_workflows": len(failed_runs),
            "error_groups_detected": len(error_groups),
            "flaky_tests_identified": flaky_tests,
            "investigations_completed": len(investigations),
        },
        "failure_trends": trends,
        "most_common_errors": [serialize_error_group(g).model_dump() for g in error_groups[:5]],
        "recent_investigations": [serialize_investigation(i).model_dump() for i in investigations[:5]],
        "has_demo_data": any(r.is_demo for r in repos),
    }


@router.get("/feedback")
def get_feedback_analytics(
    repository_id: Optional[int] = Query(None),
    date_from: Optional[datetime] = Query(None),
    date_to: Optional[datetime] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    repo_ids = [
        r.id
        for r in db.query(Repository).filter(Repository.user_id == current_user.id).all()
        if repository_id is None or r.id == repository_id
    ]
    if not repo_ids:
        return {
            "summary": {
                "total_investigations": 0,
                "total_feedback_submissions": 0,
                "helpful_count": 0,
                "not_helpful_count": 0,
                "helpful_percentage": 0.0,
                "commit_suggestions_accepted": 0,
                "commit_suggestions_rejected": 0,
                "flaky_confirmed": 0,
                "flaky_rejected": 0,
            },
            "methodology_note": (
                "These metrics reflect developer-submitted feedback ratings, which are distinct from "
                "objectively benchmarked ground-truth model accuracy."
            ),
            "trends": [],
            "recent_comments": [],
        }

    inv_query = (
        db.query(AIInvestigation)
        .join(WorkflowRun)
        .filter(WorkflowRun.repository_id.in_(repo_ids))
    )
    if date_from:
        inv_query = inv_query.filter(AIInvestigation.created_at >= date_from)
    if date_to:
        inv_query = inv_query.filter(AIInvestigation.created_at <= date_to)
    total_investigations = inv_query.count()

    fb_query = (
        db.query(InvestigationFeedback)
        .join(AIInvestigation)
        .join(WorkflowRun)
        .filter(WorkflowRun.repository_id.in_(repo_ids))
    )
    if date_from:
        fb_query = fb_query.filter(InvestigationFeedback.created_at >= date_from)
    if date_to:
        fb_query = fb_query.filter(InvestigationFeedback.created_at <= date_to)
    feedback_rows = fb_query.order_by(InvestigationFeedback.created_at.desc()).all()

    helpful_yes = sum(1 for f in feedback_rows if f.is_helpful is True)
    helpful_no = sum(1 for f in feedback_rows if f.is_helpful is False)
    helpful_total = helpful_yes + helpful_no
    helpful_pct = round((helpful_yes / helpful_total) * 100, 1) if helpful_total else 0.0

    commit_acc = sum(1 for f in feedback_rows if f.commit_was_responsible is True)
    commit_rej = sum(1 for f in feedback_rows if f.commit_was_responsible is False)
    flaky_acc = sum(1 for f in feedback_rows if f.flaky_classification_confirmed is True)
    flaky_rej = sum(1 for f in feedback_rows if f.flaky_classification_confirmed is False)

    trend_buckets: dict[str, dict[str, int]] = defaultdict(
        lambda: {"helpful": 0, "not_helpful": 0, "commit_accepted": 0}
    )
    for f in feedback_rows:
        day = f.created_at.strftime("%Y-%m-%d")
        if f.is_helpful is True:
            trend_buckets[day]["helpful"] += 1
        elif f.is_helpful is False:
            trend_buckets[day]["not_helpful"] += 1
        if f.commit_was_responsible is True:
            trend_buckets[day]["commit_accepted"] += 1

    trends = [{"date": d, **vals} for d, vals in sorted(trend_buckets.items(), key=lambda x: x[0])]
    recent_comments = [
        {
            "id": f.id,
            "investigation_id": f.investigation_id,
            "workflow_name": f.investigation.workflow_run.workflow_name if f.investigation else "",
            "repository_name": (
                f.investigation.workflow_run.repository.full_name
                if f.investigation and f.investigation.workflow_run and f.investigation.workflow_run.repository
                else ""
            ),
            "is_helpful": f.is_helpful,
            "commit_was_responsible": f.commit_was_responsible,
            "flaky_classification_confirmed": f.flaky_classification_confirmed,
            "comment": f.comment,
            "created_at": f.created_at,
        }
        for f in feedback_rows[:15]
    ]

    return {
        "summary": {
            "total_investigations": total_investigations,
            "total_feedback_submissions": len(feedback_rows),
            "helpful_count": helpful_yes,
            "not_helpful_count": helpful_no,
            "helpful_percentage": helpful_pct,
            "commit_suggestions_accepted": commit_acc,
            "commit_suggestions_rejected": commit_rej,
            "flaky_confirmed": flaky_acc,
            "flaky_rejected": flaky_rej,
        },
        "methodology_note": (
            "These metrics summarize developer-submitted feedback (helpful ratings, confirmed commits, "
            "and validated flaky classifications). Subjective user feedback is tracked separately from "
            "objectively verified ground-truth model accuracy."
        ),
        "trends": trends,
        "recent_comments": recent_comments,
    }


@router.get("/system-status")
def get_system_status(current_user: User = Depends(get_current_user)):
    settings = get_settings()
    redis_ok = get_redis_connection() is not None
    return {
        "ai_provider": settings.LLM_PROVIDER,
        "gemini_configured": settings.is_gemini_configured,
        "gemini_model": settings.GEMINI_MODEL if settings.is_gemini_configured else "triage-heuristic-v1 (fallback)",
        "github_oauth_configured": settings.is_github_oauth_configured,
        "github_webhook_secret_configured": bool(settings.GITHUB_WEBHOOK_SECRET),
        "github_user_connected": bool(current_user.encrypted_github_token),
        "github_username": current_user.github_username,
        "redis_connected": redis_ok,
        "queue_mode": "redis_rq" if redis_ok else "inline_fallback",
        "flaky_min_runs": current_user.flaky_min_runs,
    }
