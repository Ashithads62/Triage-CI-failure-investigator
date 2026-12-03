def test_register_login_and_me(client):
    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Alice Engineer",
            "email": "alice@example.com",
            "password": "StrongPassword123!",
            "seed_demo": False,
        },
    )
    assert reg.status_code == 201
    data = reg.json()
    assert data["user"]["email"] == "alice@example.com"
    assert "access_token" in data

    token = data["access_token"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["name"] == "Alice Engineer"


def test_duplicate_email_rejected(client):
    payload = {
        "name": "Bob",
        "email": "bob@example.com",
        "password": "StrongPassword123!",
        "seed_demo": False,
    }
    assert client.post("/api/auth/register", json=payload).status_code == 201
    dup = client.post("/api/auth/register", json=payload)
    assert dup.status_code == 409


def test_invalid_login_rejected(client):
    client.post(
        "/api/auth/register",
        json={
            "name": "Carol",
            "email": "carol@example.com",
            "password": "CorrectPassword123!",
            "seed_demo": False,
        },
    )
    bad = client.post(
        "/api/auth/login",
        json={"email": "carol@example.com", "password": "WrongPassword!"},
    )
    assert bad.status_code == 401


def test_cookie_csrf_protection_enforced(client):
    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Dana",
            "email": "dana@example.com",
            "password": "StrongPassword123!",
            "seed_demo": False,
        },
    )
    assert reg.status_code == 201
    csrf = reg.json()["csrf_token"]

    # Mutating call using cookies without X-CSRF-Token should be blocked (403)
    blocked = client.patch("/api/auth/profile", json={"name": "Dana Updated"})
    assert blocked.status_code == 403

    # With matching X-CSRF-Token header it succeeds
    ok = client.patch(
        "/api/auth/profile",
        json={"name": "Dana Updated"},
        headers={"X-CSRF-Token": csrf},
    )
    assert ok.status_code == 200
    assert ok.json()["name"] == "Dana Updated"


def test_forgot_and_reset_password_flow(client):
    client.post(
        "/api/auth/register",
        json={
            "name": "Evan",
            "email": "evan@example.com",
            "password": "OldPassword123!",
            "seed_demo": False,
        },
    )
    forgot = client.post("/api/auth/forgot-password", json={"email": "evan@example.com"})
    assert forgot.status_code == 200
    reset_token = forgot.json().get("dev_reset_token")
    assert reset_token

    reset = client.post(
        "/api/auth/reset-password",
        json={"token": reset_token, "new_password": "NewPassword456!"},
    )
    assert reset.status_code == 200

    # Old password fails, new password succeeds
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "evan@example.com", "password": "OldPassword123!"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "evan@example.com", "password": "NewPassword456!"},
        ).status_code
        == 200
    )


def test_cross_origin_csrf_endpoint_and_github_pat_protection(client, monkeypatch):
    from app.integrations.github import GitHubClient

    monkeypatch.setattr(
        GitHubClient,
        "get_authenticated_user",
        lambda self: {"id": 4242, "login": "octocat"},
    )

    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Frank",
            "email": "frank@example.com",
            "password": "StrongPassword123!",
            "seed_demo": False,
        },
    )
    assert reg.status_code == 201

    # Simulate cross-origin SPA refresh: fetch CSRF token from /api/auth/csrf and /api/auth/me header
    csrf_resp = client.get("/api/auth/csrf")
    assert csrf_resp.status_code == 200
    csrf_token = csrf_resp.json()["csrf_token"]
    assert csrf_token
    assert csrf_resp.headers.get("X-CSRF-Token") == csrf_token

    me_resp = client.get("/api/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.headers.get("X-CSRF-Token") == csrf_token

    # POST /api/github/token without X-CSRF-Token must still fail with 403
    blocked = client.post(
        "/api/github/token",
        json={"access_token": "ghp_test_token_1234567890"},
    )
    assert blocked.status_code == 403
    assert blocked.json()["detail"] == "CSRF token validation failed."

    # POST /api/github/token with mismatched X-CSRF-Token must fail with 403
    mismatched = client.post(
        "/api/github/token",
        json={"access_token": "ghp_test_token_1234567890"},
        headers={"X-CSRF-Token": "wrong-token"},
    )
    assert mismatched.status_code == 403

    # POST /api/github/token with valid X-CSRF-Token succeeds
    ok = client.post(
        "/api/github/token",
        json={"access_token": "ghp_test_token_1234567890"},
        headers={"X-CSRF-Token": csrf_token},
    )
    assert ok.status_code == 200
    assert ok.json()["connected"] is True
    assert ok.json()["github_username"] == "octocat"


def test_production_cookie_and_cors_config():
    from app.core.config import Settings

    prod = Settings(
        ENVIRONMENT="production",
        FRONTEND_URL="https://triage-frontend-o2td.onrender.com/",
        CORS_ORIGINS="https://triage-frontend-o2td.onrender.com/",
    )
    assert prod.effective_cookie_samesite == "none"
    assert prod.effective_cookie_secure is True
    assert "https://triage-frontend-o2td.onrender.com" in prod.cors_origins_list
    assert "https://triage-frontend-o2td.onrender.com/" not in prod.cors_origins_list

    local = Settings(ENVIRONMENT="development", FRONTEND_URL="http://localhost:5173")
    assert local.effective_cookie_samesite == "lax"
    assert local.effective_cookie_secure is False
