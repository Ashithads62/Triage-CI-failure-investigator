from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.analysis.report_generator import build_pr_markdown_report
from app.api.deps import get_current_user
from app.api.serializers import serialize_pr_report
from app.core.security import decrypt_secret
from app.database.session import get_db
from app.integrations.github import GitHubAPIError, GitHubClient
from app.models.error import ErrorGroup, ErrorOccurrence
from app.models.investigation import AIInvestigation, PRReport
from app.models.repository import Repository
from app.models.test_analysis import TestCaseAnalysis, TestExecution
from app.models.user import User
from app.schemas.triage import PRReportOut

router = APIRouter(prefix="/api/pr-reports", tags=["PR Reports"])


class GeneratePRReportRequest(BaseModel):
    investigation_id: int
    pr_number: int = 1


def _build_report_for_investigation(
    db: Session, inv: AIInvestigation, pr_number: int
) -> PRReport:
    run = inv.workflow_run
    repo = run.repository
    group_ids = [
        row[0]
        for row in db.query(ErrorOccurrence.error_group_id)
        .filter(ErrorOccurrence.workflow_run_id == run.id)
        .distinct()
        .all()
    ]
    error_groups = db.query(ErrorGroup).filter(ErrorGroup.id.in_(group_ids)).all() if group_ids else []
    tc_ids = [
        row[0]
        for row in db.query(TestExecution.test_case_id)
        .filter(TestExecution.workflow_run_id == run.id)
        .distinct()
        .all()
    ]
    flaky_tests = (
        db.query(TestCaseAnalysis)
        .filter(
            TestCaseAnalysis.id.in_(tc_ids),
            TestCaseAnalysis.classification.in_(["potentially_flaky", "highly_flaky"]),
        )
        .all()
        if tc_ids
        else []
    )
    suspect_rankings = sorted(run.commit_rankings, key=lambda x: x.rank)

    md_content, md_hash = build_pr_markdown_report(
        repo=repo,
        run=run,
        investigation=inv,
        error_groups=error_groups,
        flaky_tests=flaky_tests,
        suspect_rankings=suspect_rankings,
    )

    existing = (
        db.query(PRReport)
        .filter(PRReport.investigation_id == inv.id, PRReport.pr_number == pr_number)
        .first()
    )
    if existing:
        existing.markdown_content = md_content
        existing.content_hash = md_hash
        return existing

    rep = PRReport(
        investigation_id=inv.id,
        repository_id=repo.id,
        workflow_run_id=run.id,
        pr_number=pr_number,
        pr_title=f"PR #{pr_number} — {run.workflow_name}",
        pr_url=f"https://github.com/{repo.full_name}/pull/{pr_number}",
        markdown_content=md_content,
        content_hash=md_hash,
        status="draft",
    )
    db.add(rep)
    return rep


@router.get("", response_model=List[PRReportOut])
def list_pr_reports(
    repository_id: Optional[int] = Query(None),
    report_status: Optional[str] = Query(None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = (
        db.query(PRReport)
        .join(Repository)
        .filter(Repository.user_id == current_user.id)
    )
    if repository_id is not None:
        query = query.filter(PRReport.repository_id == repository_id)
    if report_status:
        query = query.filter(PRReport.status == report_status)

    reports = query.order_by(PRReport.created_at.desc()).all()
    return [serialize_pr_report(r) for r in reports]


@router.post("/generate", response_model=PRReportOut, status_code=status.HTTP_201_CREATED)
def generate_pr_report(
    payload: GeneratePRReportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inv = (
        db.query(AIInvestigation)
        .filter(AIInvestigation.id == payload.investigation_id)
        .first()
    )
    if not inv or inv.workflow_run.repository.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Investigation not found.")

    rep = _build_report_for_investigation(db, inv, payload.pr_number)
    db.commit()
    db.refresh(rep)
    return serialize_pr_report(rep)


@router.post("/{report_id}/regenerate", response_model=PRReportOut)
def regenerate_pr_report(
    report_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rep = (
        db.query(PRReport)
        .join(Repository)
        .filter(PRReport.id == report_id, Repository.user_id == current_user.id)
        .first()
    )
    if not rep:
        raise HTTPException(status_code=404, detail="PR report not found.")

    updated = _build_report_for_investigation(db, rep.investigation, rep.pr_number)
    db.commit()
    db.refresh(updated)
    return serialize_pr_report(updated)


@router.post("/{report_id}/publish", response_model=PRReportOut)
def publish_pr_report(
    report_id: int,
    force: bool = Query(False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rep = (
        db.query(PRReport)
        .join(Repository)
        .filter(PRReport.id == report_id, Repository.user_id == current_user.id)
        .first()
    )
    if not rep:
        raise HTTPException(status_code=404, detail="PR report not found.")

    # Duplicate publication guard
    if rep.status == "published" and not force:
        return serialize_pr_report(rep)

    repo = rep.repository
    if repo.is_demo:
        # Demonstration repositories cannot post to real GitHub PRs; clearly mark simulated publication
        rep.status = "published"
        rep.github_comment_id = f"demo-comment-{rep.id}"
        rep.publish_error = None
        rep.published_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(rep)
        return serialize_pr_report(rep)

    token = decrypt_secret(current_user.encrypted_github_token or "")
    if not token:
        raise HTTPException(
            status_code=400,
            detail="Connect GitHub in Settings before publishing reports to live pull requests.",
        )

    client = GitHubClient(token)
    try:
        comment = client.publish_or_update_pr_comment(
            owner=repo.owner,
            repo=repo.name,
            pr_number=rep.pr_number,
            markdown_body=rep.markdown_content,
            existing_comment_id=rep.github_comment_id,
        )
        rep.status = "published"
        rep.github_comment_id = str(comment.get("id") or "")
        rep.publish_error = None
        rep.published_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(rep)
        return serialize_pr_report(rep)
    except GitHubAPIError as exc:
        rep.status = "failed"
        rep.publish_error = str(exc)
        db.commit()
        raise HTTPException(status_code=exc.status_code, detail=str(exc))
