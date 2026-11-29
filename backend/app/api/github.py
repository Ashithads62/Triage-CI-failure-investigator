import logging
import secrets
from datetime import datetime, timezone
from urllib.parse import urlencode

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query, Request, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.analysis.pipeline import run_investigation_pipeline
from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    decode_access_token,
    decrypt_secret,
    encrypt_secret,
    verify_github_webhook_signature,
)
from app.database.session import get_db
from app.integrations.github import GitHubAPIError, GitHubClient, exchange_oauth_code
from app.models.repository import Repository
from app.models.user import User
from app.models.workflow import WorkflowRun
from app.workers.queue import enqueue_investigation_job

logger = logging.getLogger(__name__)
router = APIRouter(tags=["GitHub Integration & Webhooks"])


class GitHubPATRequest(BaseModel):
    access_token: str = Field(..., min_length=10)


@router.get("/api/github/oauth/login")
def github_oauth_login(current_user: User = Depends(get_current_user)):
    settings = get_settings()
    if not settings.is_github_oauth_configured:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "GitHub OAuth App credentials (GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET) are not configured. "
                "You can connect using a scoped Personal Access Token in Settings or explore Demo Mode."
            ),
        )
    state_token = create_access_token(
        subject=str(current_user.id),
        extra_claims={"purpose": "github_oauth", "nonce": secrets.token_hex(8)},
    )
    params = urlencode(
        {
            "client_id": settings.GITHUB_CLIENT_ID,
            "redirect_uri": settings.GITHUB_OAUTH_REDIRECT_URI,
            "scope": "repo read:user",
            "state": state_token,
        }
    )
    return {"authorization_url": f"https://github.com/login/oauth/authorize?{params}"}


@router.get("/api/github/oauth/callback")
def github_oauth_callback(
    code: str = Query(...),
    state: str = Query(...),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    payload = decode_access_token(state)
    if not payload or payload.get("purpose") != "github_oauth":
        raise HTTPException(status_code=400, detail="Invalid OAuth state parameter.")

    user = db.query(User).filter(User.id == int(payload["sub"])).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    try:
        gh_token = exchange_oauth_code(
            settings.GITHUB_CLIENT_ID,
            settings.GITHUB_CLIENT_SECRET,
            code,
            settings.GITHUB_OAUTH_REDIRECT_URI,
        )
        gh_user = GitHubClient(gh_token).get_authenticated_user()
        user.github_id = str(gh_user.get("id"))
        user.github_username = gh_user.get("login")
        user.encrypted_github_token = encrypt_secret(gh_token)
        db.commit()
    except Exception as exc:
        logger.warning("GitHub OAuth callback failed: %s", exc)
        return RedirectResponse(url=f"{settings.FRONTEND_URL}/repositories?github_error=oauth_failed")

    return RedirectResponse(url=f"{settings.FRONTEND_URL}/repositories?github_connected=true")


@router.post("/api/github/token")
def connect_github_pat(
    payload: GitHubPATRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Connect GitHub via a scoped Personal Access Token (stored encrypted server-side, never returned)."""
    client = GitHubClient(payload.access_token.strip())
    try:
        gh_user = client.get_authenticated_user()
    except GitHubAPIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))

    current_user.github_id = str(gh_user.get("id"))
    current_user.github_username = gh_user.get("login")
    current_user.encrypted_github_token = encrypt_secret(payload.access_token.strip())
    db.commit()
    return {
        "connected": True,
        "github_username": current_user.github_username,
        "message": f"Connected GitHub account @{current_user.github_username}.",
    }


@router.post("/api/github/disconnect")
def disconnect_github(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user.encrypted_github_token = None
    current_user.github_username = None
    current_user.github_id = None
    db.commit()
    return {"connected": False, "message": "GitHub credentials removed."}


@router.get("/api/github/remote-repos")
def list_remote_github_repos(current_user: User = Depends(get_current_user)):
    token = decrypt_secret(current_user.encrypted_github_token or "")
    if not token:
        raise HTTPException(status_code=400, detail="GitHub account is not connected.")
    try:
        repos = GitHubClient(token).list_repositories(per_page=40)
        return [
            {
                "github_repo_id": str(r["id"]),
                "owner": r["owner"]["login"],
                "name": r["name"],
                "full_name": r["full_name"],
                "description": r.get("description") or "",
                "default_branch": r.get("default_branch", "main"),
                "private": r.get("private", False),
                "html_url": r.get("html_url"),
            }
            for r in repos
        ]
    except GitHubAPIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/api/webhooks/github")
async def github_webhook(
    request: Request,
    background_tasks: BackgroundTasks,
    x_github_event: str = Header(default=""),
    x_hub_signature_256: str = Header(default=""),
    db: Session = Depends(get_db),
):
    """Receive and verify GitHub Actions workflow_run completion webhooks."""
    settings = get_settings()
    body = await request.body()

    if settings.GITHUB_WEBHOOK_SECRET:
        if not verify_github_webhook_signature(body, x_hub_signature_256, settings.GITHUB_WEBHOOK_SECRET):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid webhook signature.")
    elif settings.is_production:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="GITHUB_WEBHOOK_SECRET must be configured in production.",
        )

    if x_github_event == "ping":
        return {"status": "pong"}

    if x_github_event != "workflow_run":
        return {"status": "ignored", "event": x_github_event}

    payload = await request.json()
    action = payload.get("action")
    if action != "completed":
        return {"status": "ignored", "action": action}

    repo_info = payload.get("repository") or {}
    full_name = repo_info.get("full_name")
    wf = payload.get("workflow_run") or {}
    if not full_name or not wf:
        return {"status": "ignored", "reason": "missing repository or workflow_run payload"}

    matching_repos = (
        db.query(Repository)
        .filter(Repository.full_name == full_name, Repository.is_selected.is_(True))
        .all()
    )
    if not matching_repos:
        return {"status": "ignored", "reason": "no connected repository matches webhook"}

    gh_run_id = str(wf["id"])
    conclusion = wf.get("conclusion") or "unknown"
    prs = wf.get("pull_requests") or []
    pr_number = prs[0]["number"] if prs else None
    started_str = wf.get("run_started_at") or wf.get("created_at")
    updated_str = wf.get("updated_at")
    started_at = (
        datetime.fromisoformat(started_str.replace("Z", "+00:00"))
        if started_str
        else datetime.now(timezone.utc)
    )
    completed_at = (
        datetime.fromisoformat(updated_str.replace("Z", "+00:00"))
        if updated_str
        else datetime.now(timezone.utc)
    )
    duration = max(0, int((completed_at - started_at).total_seconds()))

    queued_runs = []
    for repo in matching_repos:
        existing = (
            db.query(WorkflowRun)
            .filter(WorkflowRun.repository_id == repo.id, WorkflowRun.github_run_id == gh_run_id)
            .first()
        )
        if existing:
            continue

        run = WorkflowRun(
            repository_id=repo.id,
            github_run_id=gh_run_id,
            run_number=wf.get("run_number"),
            workflow_name=wf.get("name") or "GitHub Actions",
            branch=wf.get("head_branch") or repo.default_branch,
            commit_sha=wf.get("head_sha") or "",
            commit_message=(wf.get("head_commit") or {}).get("message"),
            pr_number=pr_number,
            status="completed",
            conclusion=conclusion,
            duration_seconds=duration,
            html_url=wf.get("html_url"),
            started_at=started_at,
            completed_at=completed_at,
            analysis_status="queued" if conclusion == "failure" else "completed",
            is_demo=False,
        )
        db.add(run)
        db.commit()
        db.refresh(run)

        if conclusion == "failure":
            mode, job_id = enqueue_investigation_job(run.id, background_tasks=background_tasks)
            run.rq_job_id = job_id
            db.commit()
            if mode == "inline_fallback":
                run_investigation_pipeline(db, run.id)
            queued_runs.append(run.id)

    return {"status": "processed", "queued_investigations": queued_runs}
