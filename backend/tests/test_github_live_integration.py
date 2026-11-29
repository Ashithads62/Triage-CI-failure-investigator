from datetime import datetime, timezone

from app.integrations.github import GitHubAPIError, GitHubClient


def _register_and_login(client, email: str):
    client.post(
        "/api/auth/register",
        json={"name": "Mentor Demo", "email": email, "password": "StrongPassword123!", "seed_demo": False},
    )
    res = client.post("/api/auth/login", json={"email": email, "password": "StrongPassword123!"})
    assert res.status_code == 200
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_real_github_repo_connect_sync_and_investigate(client, monkeypatch):
    headers = _register_and_login(client, "gh_live@example.com")

    monkeypatch.setattr(
        GitHubClient,
        "get_authenticated_user",
        lambda self: {"id": 9991, "login": "ashitha-dev"},
    )
    monkeypatch.setattr(
        GitHubClient,
        "list_repositories",
        lambda self, per_page=50: [
            {
                "id": 123456,
                "name": "campus-api",
                "full_name": "ashitha-dev/campus-api",
                "owner": {"login": "ashitha-dev"},
                "description": "Real FastAPI service for college project",
                "default_branch": "main",
                "private": False,
                "html_url": "https://github.com/ashitha-dev/campus-api",
            }
        ],
    )
    monkeypatch.setattr(
        GitHubClient,
        "get_repository",
        lambda self, owner, repo: {
            "id": 123456,
            "name": repo,
            "full_name": f"{owner}/{repo}",
            "description": "Real FastAPI service for college project",
            "default_branch": "main",
        },
    )

    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    monkeypatch.setattr(
        GitHubClient,
        "list_workflow_runs",
        lambda self, owner, repo, per_page=20: [
            {
                "id": 5001,
                "run_number": 12,
                "name": "Python CI",
                "head_branch": "test-ci-failure",
                "head_sha": "deadbeef1234567890abcdef1234567890abcdef",
                "head_commit": {"message": "test: break import on purpose"},
                "status": "completed",
                "conclusion": "failure",
                "run_started_at": now_iso,
                "updated_at": now_iso,
                "html_url": "https://github.com/ashitha-dev/campus-api/actions/runs/5001",
                "pull_requests": [],
            },
            {
                "id": 5002,
                "run_number": 13,
                "name": "Python CI",
                "head_branch": "main",
                "head_sha": "1111111122222222333333334444444455555555",
                "status": "in_progress",
                "conclusion": None,
                "run_started_at": now_iso,
                "updated_at": now_iso,
                "html_url": "https://github.com/ashitha-dev/campus-api/actions/runs/5002",
                "pull_requests": [],
            },
        ],
    )
    monkeypatch.setattr(
        GitHubClient,
        "download_workflow_run_logs",
        lambda self, owner, repo, run_id: (
            "===== JOB LOG: test.txt =====\n"
            "2026-11-29T10:00:01Z Traceback (most recent call last):\n"
            "2026-11-29T10:00:01Z   File \"app/main.py\", line 14, in <module>\n"
            "2026-11-29T10:00:01Z ModuleNotFoundError: No module named 'nonexistent_pkg'\n"
        ),
    )
    monkeypatch.setattr(
        GitHubClient,
        "list_commits",
        lambda self, owner, repo, sha=None, per_page=15: [
            {
                "sha": "deadbeef1234567890abcdef1234567890abcdef",
                "commit": {
                    "message": "test: break import on purpose",
                    "author": {"name": "Ashitha", "email": "ashitha@example.com", "date": now_iso},
                },
                "html_url": "https://github.com/ashitha-dev/campus-api/commit/deadbeef",
            }
        ],
    )
    monkeypatch.setattr(
        GitHubClient,
        "get_commit_detail",
        lambda self, owner, repo, sha: {"files": [{"filename": "app/main.py"}]},
    )

    # 1. Connect PAT
    pat_res = client.post("/api/github/token", json={"access_token": "ghp_test_token_1234567890"}, headers=headers)
    assert pat_res.status_code == 200
    assert pat_res.json()["github_username"] == "ashitha-dev"

    # 2. List remote repositories
    remote_res = client.get("/api/github/remote-repos", headers=headers)
    assert remote_res.status_code == 200
    assert remote_res.json()[0]["description"] == "Real FastAPI service for college project"

    # 3. Connect real repository (auto-syncs runs)
    conn_res = client.post(
        "/api/repositories",
        json={"owner": "ashitha-dev", "name": "campus-api", "default_branch": "main", "github_repo_id": "123456"},
        headers=headers,
    )
    assert conn_res.status_code == 201
    repo_data = conn_res.json()
    assert repo_data["is_demo"] is False
    assert repo_data["description"] == "Real FastAPI service for college project"
    assert repo_data["run_count"] == 2
    assert repo_data["failed_count"] == 1

    # 4. Filter in_progress runs
    in_prog = client.get("/api/workflows", params={"repository_id": repo_data["id"], "status": "in_progress"}, headers=headers)
    assert in_prog.status_code == 200
    assert len(in_prog.json()) == 1

    # 5. Investigate failed live run
    failed_runs = client.get("/api/workflows", params={"repository_id": repo_data["id"], "conclusion": "failure"}, headers=headers).json()
    assert len(failed_runs) == 1
    inv_res = client.post(f"/api/workflows/{failed_runs[0]['id']}/investigate", headers=headers)
    assert inv_res.status_code == 200
    assert inv_res.json()["analysis_status"] == "completed"
    assert inv_res.json()["investigation_id"] is not None

    detail = client.get(f"/api/workflows/{failed_runs[0]['id']}", headers=headers).json()
    assert "ModuleNotFoundError" in detail["raw_log"]
    assert len(detail["error_occurrences"]) >= 1
    assert len(detail["commit_rankings"]) >= 1


def test_revoked_github_token_handled_gracefully(client, monkeypatch):
    headers = _register_and_login(client, "gh_revoked@example.com")
    monkeypatch.setattr(GitHubClient, "get_authenticated_user", lambda self: {"id": 9992, "login": "revoked-user"})
    client.post("/api/github/token", json={"access_token": "ghp_valid_then_revoked_123"}, headers=headers)

    def raise_401(self, per_page=50):
        raise GitHubAPIError("GitHub token is invalid or expired. Please reconnect GitHub in Settings.", status_code=401)

    monkeypatch.setattr(GitHubClient, "list_repositories", raise_401)
    res = client.get("/api/github/remote-repos", headers=headers)
    assert res.status_code == 401
    assert "invalid or expired" in res.json()["detail"].lower()
