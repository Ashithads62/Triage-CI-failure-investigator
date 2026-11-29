import secrets
from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.serializers import serialize_repository, serialize_workflow_run
from app.core.security import decrypt_secret
from app.database.session import get_db
from app.integrations.github import GitHubAPIError, GitHubClient
from app.models.commit import CommitRecord
from app.models.repository import Repository
from app.models.user import User
from app.models.workflow import WorkflowRun
from app.analysis.pipeline import run_investigation_pipeline, store_deduplicated_log
from app.schemas.triage import (
    RepositoryCreate,
    RepositoryOut,
    RepositoryUpdate,
    SimulateSampleRunRequest,
    WorkflowRunOut,
)
from app.services.demo_seed import seed_demo_workspace
from app.workers.queue import enqueue_investigation_job

router = APIRouter(prefix="/api/repositories", tags=["Repositories"])


def _get_user_repo(db: Session, repo_id: int, user_id: int) -> Repository:
    repo = db.query(Repository).filter(Repository.id == repo_id, Repository.user_id == user_id).first()
    if not repo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repository not found.")
    return repo


@router.get("", response_model=List[RepositoryOut])
def list_repositories(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    repos = (
        db.query(Repository)
        .filter(Repository.user_id == current_user.id)
        .order_by(Repository.created_at.desc())
        .all()
    )
    run_counts = dict(
        db.query(WorkflowRun.repository_id, func.count(WorkflowRun.id))
        .join(Repository)
        .filter(Repository.user_id == current_user.id)
        .group_by(WorkflowRun.repository_id)
        .all()
    )
    fail_counts = dict(
        db.query(WorkflowRun.repository_id, func.count(WorkflowRun.id))
        .join(Repository)
        .filter(Repository.user_id == current_user.id, WorkflowRun.conclusion == "failure")
        .group_by(WorkflowRun.repository_id)
        .all()
    )
    return [
        serialize_repository(r, run_count=run_counts.get(r.id, 0), failed_count=fail_counts.get(r.id, 0))
        for r in repos
    ]


@router.post("", response_model=RepositoryOut, status_code=status.HTTP_201_CREATED)
def connect_repository(
    payload: RepositoryCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    full_name = f"{payload.owner.strip()}/{payload.name.strip()}"
    existing = (
        db.query(Repository)
        .filter(Repository.user_id == current_user.id, Repository.full_name == full_name)
        .first()
    )
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Repository is already connected.")

    # Verify access via GitHub if user has connected a token
    gh_repo_id = payload.github_repo_id
    default_branch = payload.default_branch
    description = payload.description
    token = decrypt_secret(current_user.encrypted_github_token or "")
    if token:
        try:
            gh_data = GitHubClient(token).get_repository(payload.owner.strip(), payload.name.strip())
            gh_repo_id = str(gh_data.get("id") or gh_repo_id or "")
            default_branch = gh_data.get("default_branch") or default_branch
            description = gh_data.get("description") if gh_data.get("description") is not None else description
        except GitHubAPIError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc))

    repo = Repository(
        user_id=current_user.id,
        owner=payload.owner.strip(),
        name=payload.name.strip(),
        full_name=full_name,
        description=description,
        default_branch=default_branch,
        github_repo_id=gh_repo_id,
        is_connected=True,
        is_selected=True,
        is_demo=False,
        auto_publish_pr_reports=payload.auto_publish_pr_reports,
    )
    db.add(repo)
    db.commit()
    db.refresh(repo)

    run_count = 0
    failed_count = 0
    if token:
        try:
            _sync_runs_for_repo(db, repo, token)
            run_count = db.query(WorkflowRun).filter(WorkflowRun.repository_id == repo.id).count()
            failed_count = (
                db.query(WorkflowRun)
                .filter(WorkflowRun.repository_id == repo.id, WorkflowRun.conclusion == "failure")
                .count()
            )
        except GitHubAPIError:
            pass

    return serialize_repository(repo, run_count=run_count, failed_count=failed_count)


@router.post("/seed-demo")
def seed_demo(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stats = seed_demo_workspace(db, current_user)
    return {"message": "Demonstration workspace ready.", **stats}


@router.patch("/{repo_id}", response_model=RepositoryOut)
def update_repository(
    repo_id: int,
    payload: RepositoryUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    repo = _get_user_repo(db, repo_id, current_user.id)
    if payload.is_selected is not None:
        repo.is_selected = payload.is_selected
    if payload.default_branch is not None:
        repo.default_branch = payload.default_branch
    if payload.auto_publish_pr_reports is not None:
        repo.auto_publish_pr_reports = payload.auto_publish_pr_reports
    if payload.webhook_configured is not None:
        repo.webhook_configured = payload.webhook_configured
    db.commit()
    db.refresh(repo)
    run_count = db.query(WorkflowRun).filter(WorkflowRun.repository_id == repo.id).count()
    fail_count = (
        db.query(WorkflowRun)
        .filter(WorkflowRun.repository_id == repo.id, WorkflowRun.conclusion == "failure")
        .count()
    )
    return serialize_repository(repo, run_count=run_count, failed_count=fail_count)


@router.delete("/{repo_id}", status_code=status.HTTP_204_NO_CONTENT)
def disconnect_repository(
    repo_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    repo = _get_user_repo(db, repo_id, current_user.id)
    db.delete(repo)
    db.commit()
    return None


def _sync_runs_for_repo(db: Session, repo: Repository, token: str, per_page: int = 20) -> int:
    """Fetch workflow runs from GitHub, inserting new runs and updating status/conclusion on existing ones."""
    client = GitHubClient(token)
    gh_runs = client.list_workflow_runs(repo.owner, repo.name, per_page=per_page)

    imported = 0
    for item in gh_runs:
        gh_id = str(item["id"])
        started_str = item.get("run_started_at") or item.get("created_at")
        updated_str = item.get("updated_at")
        started_at = (
            datetime.fromisoformat(started_str.replace("Z", "+00:00"))
            if started_str
            else datetime.now(timezone.utc)
        )
        completed_at = (
            datetime.fromisoformat(updated_str.replace("Z", "+00:00"))
            if updated_str and item.get("status") == "completed"
            else None
        )
        duration = int((completed_at - started_at).total_seconds()) if completed_at else 0
        run_status = item.get("status") or "completed"
        conclusion = item.get("conclusion") or ("running" if run_status != "completed" else "unknown")
        prs = item.get("pull_requests") or []
        pr_number = prs[0]["number"] if prs else None
        head_commit = item.get("head_commit") or {}

        existing = (
            db.query(WorkflowRun)
            .filter(WorkflowRun.repository_id == repo.id, WorkflowRun.github_run_id == gh_id)
            .first()
        )
        if existing:
            existing.status = run_status
            existing.conclusion = conclusion
            existing.completed_at = completed_at
            existing.duration_seconds = max(0, duration)
            if conclusion == "failure" and existing.analysis_status not in ("completed", "processing"):
                existing.analysis_status = "pending"
            continue

        run = WorkflowRun(
            repository_id=repo.id,
            github_run_id=gh_id,
            run_number=item.get("run_number"),
            workflow_name=item.get("name") or "GitHub Actions Workflow",
            branch=item.get("head_branch") or repo.default_branch,
            commit_sha=item.get("head_sha") or "",
            commit_message=head_commit.get("message"),
            pr_number=pr_number,
            status=run_status,
            conclusion=conclusion,
            duration_seconds=max(0, duration),
            html_url=item.get("html_url"),
            started_at=started_at,
            completed_at=completed_at,
            analysis_status="pending" if conclusion == "failure" else "completed",
            is_demo=False,
        )
        db.add(run)
        imported += 1

    db.commit()
    return imported


@router.post("/{repo_id}/sync")
def sync_github_workflow_runs(
    repo_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Sync recent GitHub Actions workflow runs for a live connected repository."""
    repo = _get_user_repo(db, repo_id, current_user.id)
    if repo.is_demo:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Demo repositories use local demonstration logs. Use Simulate Sample Run instead.",
        )

    token = decrypt_secret(current_user.encrypted_github_token or "")
    if not token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Connect your GitHub account or Personal Access Token in Settings to sync live runs.",
        )

    try:
        imported = _sync_runs_for_repo(db, repo, token, per_page=20)
    except GitHubAPIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))

    total_runs = db.query(WorkflowRun).filter(WorkflowRun.repository_id == repo.id).count()
    if total_runs == 0:
        return {
            "message": (
                f"No GitHub Actions workflow runs found in {repo.full_name}. "
                "Verify that .github/workflows/*.yml is at the repository root and has been triggered."
            ),
            "imported": 0,
        }

    return {"message": f"Synced {imported} new workflow run(s) from GitHub.", "imported": imported}


@router.post("/{repo_id}/sample-run", response_model=WorkflowRunOut, status_code=status.HTTP_201_CREATED)
def simulate_sample_workflow_run(
    repo_id: int,
    payload: SimulateSampleRunRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a sample failed workflow run and optionally run the investigation pipeline."""
    repo = _get_user_repo(db, repo_id, current_user.id)
    now = datetime.now(timezone.utc)
    fake_sha = secrets.token_hex(20)

    default_log = (
        f"{now.isoformat()} ##[group]Run pytest -v\n"
        f"{now.isoformat()} tests/test_auth.py::test_user_login FAILED [ 50%]\n"
        f"{now.isoformat()} tests/test_auth.py::test_token_refresh PASSED [100%]\n"
        f"{now.isoformat()} Traceback (most recent call last):\n"
        '  File "app/auth/jwt_service.py", line 18, in <module>\n'
        "    import pyotp\n"
        "ModuleNotFoundError: No module named 'pyotp'\n"
        f"{now.isoformat()} ##[error]Process completed with exit code 1.\n"
    )
    raw_log = payload.raw_log.strip() if payload.raw_log and payload.raw_log.strip() else default_log
    log_row = store_deduplicated_log(db, raw_log)

    commit = CommitRecord(
        repository_id=repo.id,
        sha=fake_sha,
        author_name=current_user.name,
        author_email=current_user.email,
        message=payload.commit_message,
        committed_at=now,
        changed_files=["app/auth/jwt_service.py", "requirements.txt"],
        html_url=f"https://github.com/{repo.full_name}/commit/{fake_sha[:7]}",
        is_demo=True,
    )
    db.add(commit)
    db.flush()

    max_num = (
        db.query(func.max(WorkflowRun.run_number))
        .filter(WorkflowRun.repository_id == repo.id)
        .scalar()
        or 100
    )

    run = WorkflowRun(
        repository_id=repo.id,
        log_id=log_row.id,
        run_number=max_num + 1,
        workflow_name=payload.workflow_name,
        branch=payload.branch,
        commit_sha=fake_sha,
        commit_message=payload.commit_message,
        pr_number=payload.pr_number,
        status="completed",
        conclusion="failure",
        duration_seconds=34,
        html_url=f"https://github.com/{repo.full_name}/actions/runs/{max_num + 1}",
        started_at=now,
        completed_at=now,
        analysis_status="queued" if payload.auto_investigate else "pending",
        is_demo=True,
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    if payload.auto_investigate:
        mode, job_id = enqueue_investigation_job(run.id, background_tasks=background_tasks)
        run.rq_job_id = job_id
        db.commit()
        if mode == "inline_fallback":
            # Execute immediately for interactive demo responsiveness when Redis is absent
            run_investigation_pipeline(db, run.id)
        db.refresh(run)

    return serialize_workflow_run(run)
