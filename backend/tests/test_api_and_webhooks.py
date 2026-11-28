import hashlib
import hmac
import json


def _register_user(client, email: str, seed_demo: bool = False):
    resp = client.post(
        "/api/auth/register",
        json={
            "name": "Test User",
            "email": email,
            "password": "StrongPassword123!",
            "seed_demo": seed_demo,
        },
    )
    assert resp.status_code == 201
    return resp.json()["access_token"]


def test_user_isolation_and_demo_pipeline_end_to_end(client):
    token_a = _register_user(client, "usera@example.com", seed_demo=True)
    token_b = _register_user(client, "userb@example.com", seed_demo=False)

    # User A has 2 seeded demo repositories
    repos_a = client.get("/api/repositories", headers={"Authorization": f"Bearer {token_a}"}).json()
    assert len(repos_a) == 2

    # User B has 0 repositories and cannot access User A's repo
    repos_b = client.get("/api/repositories", headers={"Authorization": f"Bearer {token_b}"}).json()
    assert len(repos_b) == 0
    forbidden = client.patch(
        f"/api/repositories/{repos_a[0]['id']}",
        json={"is_selected": False},
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert forbidden.status_code == 404

    # Trigger investigation on pending demo workflow run
    runs = client.get("/api/workflows", headers={"Authorization": f"Bearer {token_a}"}).json()
    pending_runs = [r for r in runs if r["analysis_status"] == "pending"]
    assert len(pending_runs) >= 1

    inv_resp = client.post(
        f"/api/workflows/{pending_runs[0]['id']}/investigate",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert inv_resp.status_code == 200
    assert inv_resp.json()["analysis_status"] == "completed"
    inv_id = inv_resp.json()["investigation_id"]
    assert inv_id is not None

    # Submit feedback and check analytics reflect it
    fb_resp = client.post(
        f"/api/investigations/{inv_id}/feedback",
        json={"is_helpful": True, "commit_was_responsible": True, "comment": "Spot on!"},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert fb_resp.status_code == 201

    analytics = client.get(
        "/api/analytics/feedback", headers={"Authorization": f"Bearer {token_a}"}
    ).json()
    assert analytics["summary"]["helpful_count"] >= 1
    assert analytics["summary"]["total_investigations"] >= 3

    # PR reports exist and publish prevents duplicate errors
    reports = client.get("/api/pr-reports", headers={"Authorization": f"Bearer {token_a}"}).json()
    assert len(reports) >= 1
    pub = client.post(
        f"/api/pr-reports/{reports[0]['id']}/publish",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert pub.status_code == 200
    assert pub.json()["status"] == "published"


def test_github_webhook_hmac_verification(client):
    payload = json.dumps({"zen": "Keep it logically awesome."}).encode("utf-8")
    # Invalid signature rejected
    bad = client.post(
        "/api/webhooks/github",
        content=payload,
        headers={
            "X-GitHub-Event": "ping",
            "X-Hub-Signature-256": "sha256=0000000000",
            "Content-Type": "application/json",
        },
    )
    assert bad.status_code == 401

    # Valid signature accepted
    sig = "sha256=" + hmac.new(b"test-webhook-secret-123", payload, hashlib.sha256).hexdigest()
    good = client.post(
        "/api/webhooks/github",
        content=payload,
        headers={
            "X-GitHub-Event": "ping",
            "X-Hub-Signature-256": sig,
            "Content-Type": "application/json",
        },
    )
    assert good.status_code == 200
    assert good.json()["status"] == "pong"
