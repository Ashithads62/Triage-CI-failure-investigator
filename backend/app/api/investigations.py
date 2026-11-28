from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.serializers import (
    serialize_commit_ranking,
    serialize_error_group,
    serialize_feedback,
    serialize_investigation,
    serialize_pr_report,
    serialize_test_case,
)
from app.database.session import get_db
from app.models.error import ErrorGroup, ErrorOccurrence
from app.models.investigation import AIInvestigation, InvestigationFeedback
from app.models.repository import Repository
from app.models.test_analysis import TestCaseAnalysis, TestExecution
from app.models.user import User
from app.models.workflow import WorkflowRun
from app.schemas.triage import (
    FeedbackCreate,
    FeedbackOut,
    InvestigationDetailOut,
    InvestigationOut,
)

router = APIRouter(prefix="/api/investigations", tags=["AI Investigations"])


@router.get("", response_model=List[InvestigationOut])
def list_investigations(
    repository_id: Optional[int] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = (
        db.query(AIInvestigation)
        .join(WorkflowRun)
        .join(Repository)
        .filter(Repository.user_id == current_user.id)
    )
    if repository_id is not None:
        query = query.filter(WorkflowRun.repository_id == repository_id)

    investigations = query.order_by(AIInvestigation.created_at.desc()).limit(limit).all()
    return [serialize_investigation(i) for i in investigations]


@router.get("/{investigation_id}", response_model=InvestigationDetailOut)
def get_investigation_detail(
    investigation_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inv = (
        db.query(AIInvestigation)
        .join(WorkflowRun)
        .join(Repository)
        .filter(AIInvestigation.id == investigation_id, Repository.user_id == current_user.id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investigation not found.")

    run = inv.workflow_run
    group_ids = [
        row[0]
        for row in db.query(ErrorOccurrence.error_group_id)
        .filter(ErrorOccurrence.workflow_run_id == run.id)
        .distinct()
        .all()
    ]
    error_groups = (
        db.query(ErrorGroup).filter(ErrorGroup.id.in_(group_ids)).all() if group_ids else []
    )

    test_case_ids = [
        row[0]
        for row in db.query(TestExecution.test_case_id)
        .filter(TestExecution.workflow_run_id == run.id)
        .distinct()
        .all()
    ]
    flaky_tests = (
        db.query(TestCaseAnalysis)
        .filter(TestCaseAnalysis.id.in_(test_case_ids))
        .order_by(TestCaseAnalysis.flakiness_score.desc())
        .all()
        if test_case_ids
        else []
    )

    base = serialize_investigation(inv)
    return InvestigationDetailOut(
        **base.model_dump(),
        error_groups=[serialize_error_group(g) for g in error_groups],
        flaky_tests=[serialize_test_case(t) for t in flaky_tests],
        suspect_commits=[
            serialize_commit_ranking(r)
            for r in sorted(run.commit_rankings, key=lambda x: x.rank)
        ],
        pr_reports=[serialize_pr_report(p) for p in inv.pr_reports],
        feedback_entries=[
            serialize_feedback(f)
            for f in sorted(inv.feedback_entries, key=lambda x: x.created_at, reverse=True)
        ],
    )


@router.post("/{investigation_id}/feedback", response_model=FeedbackOut, status_code=status.HTTP_201_CREATED)
def submit_feedback(
    investigation_id: int,
    payload: FeedbackCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inv = (
        db.query(AIInvestigation)
        .join(WorkflowRun)
        .join(Repository)
        .filter(AIInvestigation.id == investigation_id, Repository.user_id == current_user.id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investigation not found.")

    if (
        payload.is_helpful is None
        and payload.commit_was_responsible is None
        and payload.flaky_classification_confirmed is None
        and not (payload.comment and payload.comment.strip())
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide at least one feedback rating or comment.",
        )

    fb = InvestigationFeedback(
        investigation_id=inv.id,
        user_id=current_user.id,
        is_helpful=payload.is_helpful,
        suspect_commit_id=payload.suspect_commit_id,
        commit_was_responsible=payload.commit_was_responsible,
        test_case_id=payload.test_case_id,
        flaky_classification_confirmed=payload.flaky_classification_confirmed,
        comment=payload.comment.strip() if payload.comment else None,
    )
    db.add(fb)
    db.commit()
    db.refresh(fb)
    return serialize_feedback(fb)
