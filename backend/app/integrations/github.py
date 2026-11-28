import io
import logging
import zipfile
from typing import Any, Dict, List, Optional

import httpx

logger = logging.getLogger(__name__)

GITHUB_API_BASE = "https://api.github.com"


class GitHubAPIError(Exception):
    def __init__(self, message: str, status_code: int = 500, rate_limited: bool = False) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.rate_limited = rate_limited


class GitHubClient:
    """Async/Sync GitHub REST API wrapper with rate-limit and token-expiry handling."""

    def __init__(self, access_token: str) -> None:
        self.access_token = access_token

    def _headers(self) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {self.access_token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "Triage-CI-Investigator",
        }

    def _handle_response_errors(self, resp: httpx.Response) -> None:
        if resp.status_code == 401:
            raise GitHubAPIError(
                "GitHub token is invalid or expired. Please reconnect GitHub in Settings.",
                status_code=401,
            )
        if resp.status_code in (403, 429):
            remaining = resp.headers.get("X-RateLimit-Remaining")
            if remaining == "0" or resp.status_code == 429:
                reset_at = resp.headers.get("X-RateLimit-Reset", "")
                raise GitHubAPIError(
                    f"GitHub API rate limit exceeded (resets at {reset_at}). Please retry shortly.",
                    status_code=resp.status_code,
                    rate_limited=True,
                )
            raise GitHubAPIError("GitHub access forbidden for this repository or scope.", status_code=403)
        if resp.status_code >= 400:
            detail = resp.text[:300]
            raise GitHubAPIError(f"GitHub API error ({resp.status_code}): {detail}", status_code=resp.status_code)

    def get_authenticated_user(self) -> Dict[str, Any]:
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(f"{GITHUB_API_BASE}/user", headers=self._headers())
            self._handle_response_errors(resp)
            return resp.json()

    def list_repositories(self, per_page: int = 50) -> List[Dict[str, Any]]:
        with httpx.Client(timeout=20.0) as client:
            resp = client.get(
                f"{GITHUB_API_BASE}/user/repos",
                headers=self._headers(),
                params={"sort": "updated", "per_page": per_page, "affiliation": "owner,collaborator,organization_member"},
            )
            self._handle_response_errors(resp)
            return resp.json()

    def get_repository(self, owner: str, repo: str) -> Dict[str, Any]:
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(f"{GITHUB_API_BASE}/repos/{owner}/{repo}", headers=self._headers())
            self._handle_response_errors(resp)
            return resp.json()

    def list_workflow_runs(self, owner: str, repo: str, per_page: int = 20) -> List[Dict[str, Any]]:
        with httpx.Client(timeout=20.0) as client:
            resp = client.get(
                f"{GITHUB_API_BASE}/repos/{owner}/{repo}/actions/runs",
                headers=self._headers(),
                params={"per_page": per_page},
            )
            self._handle_response_errors(resp)
            return resp.json().get("workflow_runs", [])

    def download_workflow_run_logs(self, owner: str, repo: str, run_id: str) -> str:
        """Download GitHub Actions workflow run ZIP archive and concatenate job log text."""
        with httpx.Client(timeout=30.0, follow_redirects=True) as client:
            resp = client.get(
                f"{GITHUB_API_BASE}/repos/{owner}/{repo}/actions/runs/{run_id}/logs",
                headers=self._headers(),
            )
            if resp.status_code == 410:
                raise GitHubAPIError("Workflow logs have expired on GitHub (>90 days).", status_code=410)
            self._handle_response_errors(resp)

            buffer = io.BytesIO(resp.content)
            sections: List[str] = []
            with zipfile.ZipFile(buffer) as zf:
                for name in sorted(zf.namelist()):
                    if name.endswith("/"):
                        continue
                    try:
                        text = zf.read(name).decode("utf-8", errors="replace")
                        sections.append(f"===== JOB LOG: {name} =====\n{text}")
                    except Exception as exc:
                        logger.warning("Failed reading log entry %s: %s", name, exc)
            return "\n".join(sections)

    def list_commits(
        self, owner: str, repo: str, sha: Optional[str] = None, per_page: int = 15
    ) -> List[Dict[str, Any]]:
        params: Dict[str, Any] = {"per_page": per_page}
        if sha:
            params["sha"] = sha
        with httpx.Client(timeout=20.0) as client:
            resp = client.get(
                f"{GITHUB_API_BASE}/repos/{owner}/{repo}/commits",
                headers=self._headers(),
                params=params,
            )
            self._handle_response_errors(resp)
            return resp.json()

    def get_commit_detail(self, owner: str, repo: str, sha: str) -> Dict[str, Any]:
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(
                f"{GITHUB_API_BASE}/repos/{owner}/{repo}/commits/{sha}",
                headers=self._headers(),
            )
            self._handle_response_errors(resp)
            return resp.json()

    def get_pull_request(self, owner: str, repo: str, pr_number: int) -> Dict[str, Any]:
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(
                f"{GITHUB_API_BASE}/repos/{owner}/{repo}/pulls/{pr_number}",
                headers=self._headers(),
            )
            self._handle_response_errors(resp)
            return resp.json()

    def list_issue_comments(self, owner: str, repo: str, pr_number: int) -> List[Dict[str, Any]]:
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(
                f"{GITHUB_API_BASE}/repos/{owner}/{repo}/issues/{pr_number}/comments",
                headers=self._headers(),
                params={"per_page": 50},
            )
            self._handle_response_errors(resp)
            return resp.json()

    def publish_or_update_pr_comment(
        self,
        owner: str,
        repo: str,
        pr_number: int,
        markdown_body: str,
        existing_comment_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Publish a new Triage PR comment or update the existing Triage-marked comment to avoid duplicates."""
        with httpx.Client(timeout=20.0) as client:
            if existing_comment_id:
                resp = client.patch(
                    f"{GITHUB_API_BASE}/repos/{owner}/{repo}/issues/comments/{existing_comment_id}",
                    headers=self._headers(),
                    json={"body": markdown_body},
                )
                if resp.status_code != 404:
                    self._handle_response_errors(resp)
                    return resp.json()

            # Check for existing Triage marker comment on PR
            for comment in self.list_issue_comments(owner, repo, pr_number):
                if "<!-- triage-ci-report -->" in (comment.get("body") or ""):
                    cid = str(comment["id"])
                    resp = client.patch(
                        f"{GITHUB_API_BASE}/repos/{owner}/{repo}/issues/comments/{cid}",
                        headers=self._headers(),
                        json={"body": markdown_body},
                    )
                    self._handle_response_errors(resp)
                    return resp.json()

            resp = client.post(
                f"{GITHUB_API_BASE}/repos/{owner}/{repo}/issues/{pr_number}/comments",
                headers=self._headers(),
                json={"body": markdown_body},
            )
            self._handle_response_errors(resp)
            return resp.json()


def exchange_oauth_code(client_id: str, client_secret: str, code: str, redirect_uri: str) -> str:
    """Exchange GitHub OAuth authorization code for an access token."""
    with httpx.Client(timeout=15.0) as client:
        resp = client.post(
            "https://github.com/login/oauth/access_token",
            headers={"Accept": "application/json"},
            data={
                "client_id": client_id,
                "client_secret": client_secret,
                "code": code,
                "redirect_uri": redirect_uri,
            },
        )
        resp.raise_for_status()
        payload = resp.json()
        if "error" in payload:
            raise GitHubAPIError(payload.get("error_description") or payload["error"], status_code=400)
        return payload["access_token"]
