from datetime import datetime, timedelta, timezone
from typing import Dict

from sqlalchemy.orm import Session

from app.analysis.pipeline import run_investigation_pipeline, store_deduplicated_log
from app.models.commit import CommitRecord
from app.models.investigation import InvestigationFeedback
from app.models.repository import Repository
from app.models.test_analysis import TestCaseAnalysis, TestExecution
from app.models.user import User
from app.models.workflow import WorkflowRun


def seed_demo_workspace(db: Session, user: User) -> Dict[str, int]:
    """
    Seed two realistic sample repositories with workflow runs, recurring errors,
    flaky test history, suspect commits, AI investigations, PR reports, and feedback.
    Idempotent: skips repos that already exist for the user.
    """
    now = datetime.now(timezone.utc)
    created_repos = 0
    created_runs = 0

    existing_demo = (
        db.query(Repository)
        .filter(Repository.user_id == user.id, Repository.is_demo.is_(True))
        .count()
    )
    if existing_demo >= 2:
        return {"repositories_created": 0, "workflow_runs_created": 0}

    # ------------------------------------------------------------------
    # REPOSITORY 1: acme-cloud/payment-gateway-api (Python / FastAPI)
    # ------------------------------------------------------------------
    repo1 = (
        db.query(Repository)
        .filter(Repository.user_id == user.id, Repository.full_name == "acme-cloud/payment-gateway-api")
        .first()
    )
    if not repo1:
        repo1 = Repository(
            user_id=user.id,
            owner="acme-cloud",
            name="payment-gateway-api",
            full_name="acme-cloud/payment-gateway-api",
            default_branch="main",
            is_connected=True,
            is_selected=True,
            is_demo=True,
            webhook_configured=True,
            auto_publish_pr_reports=False,
        )
        db.add(repo1)
        db.flush()
        created_repos += 1

        # Commits for repo1
        c1 = CommitRecord(
            repository_id=repo1.id,
            sha="9a1b2c3d4e5f60718293a4b5c6d7e8f901234567",
            author_name="Priya Sharma",
            author_email="priya@acme-cloud.dev",
            message="chore: tighten pytest timeout defaults in CI",
            committed_at=now - timedelta(days=4, hours=2),
            changed_files=[".github/workflows/ci.yml", "pytest.ini"],
            html_url="https://github.com/acme-cloud/payment-gateway-api/commit/9a1b2c3d",
            is_demo=True,
        )
        c2 = CommitRecord(
            repository_id=repo1.id,
            sha="7f8e9d0c1b2a3f4e5d6c7b8a90123456789abcde",
            author_name="Rohan Verma",
            author_email="rohan@acme-cloud.dev",
            message="feat(auth): rotate JWT signing middleware and add pyotp 2FA check",
            committed_at=now - timedelta(days=2, hours=5),
            changed_files=["app/auth/jwt_service.py", "app/api/auth.py", "tests/test_auth.py"],
            html_url="https://github.com/acme-cloud/payment-gateway-api/commit/7f8e9d0c",
            is_demo=True,
        )
        c3 = CommitRecord(
            repository_id=repo1.id,
            sha="abc123def45678901234567890abcdef12345678",
            author_name="Rohan Verma",
            author_email="rohan@acme-cloud.dev",
            message="fix(deps): update auth token verification helper",
            committed_at=now - timedelta(hours=6),
            changed_files=["app/auth/jwt_service.py", "requirements.txt"],
            html_url="https://github.com/acme-cloud/payment-gateway-api/commit/abc123de",
            is_demo=True,
        )
        db.add_all([c1, c2, c3])
        db.flush()

        pass_log = store_deduplicated_log(
            db,
            raw_log=(
                "2026-11-24T09:00:01Z ##[group]Run pytest\n"
                "2026-11-24T09:00:05Z tests/test_auth.py::test_user_login PASSED [ 25%]\n"
                "2026-11-24T09:00:06Z tests/test_auth.py::test_token_refresh PASSED [ 50%]\n"
                "2026-11-24T09:00:08Z tests/test_payments.py::test_stripe_webhook PASSED [ 75%]\n"
                "2026-11-24T09:00:09Z tests/test_payments.py::test_idempotency_key PASSED [100%]\n"
                "2026-11-24T09:00:10Z 4 passed in 4.12s\n"
            ),
        )
        fail_log_flaky_1 = store_deduplicated_log(
            db,
            raw_log=(
                "2026-11-25T11:10:02Z ##[group]Run pytest -v\n"
                "2026-11-25T11:10:06Z tests/test_auth.py::test_user_login FAILED [ 25%]\n"
                "2026-11-25T11:10:07Z tests/test_auth.py::test_token_refresh PASSED [ 50%]\n"
                "2026-11-25T11:10:08Z tests/test_payments.py::test_stripe_webhook PASSED [ 75%]\n"
                "2026-11-25T11:10:09Z tests/test_payments.py::test_idempotency_key PASSED [100%]\n"
                "2026-11-25T11:10:10Z Traceback (most recent call last):\n"
                '2026-11-25T11:10:10Z   File "tests/test_auth.py", line 44, in test_user_login\n'
                "2026-11-25T11:10:10Z     assert resp.status_code == 200\n"
                "2026-11-25T11:10:10Z AssertionError: expected 200, got 401 (clock skew on token iat=1732533010)\n"
                "2026-11-25T11:10:10Z FAILED tests/test_auth.py::test_user_login - AssertionError: expected 200\n"
            ),
        )
        pass_log_2 = store_deduplicated_log(
            db,
            raw_log=(
                "2026-11-26T14:20:01Z ##[group]Run pytest -v\n"
                "2026-11-26T14:20:04Z tests/test_auth.py::test_user_login PASSED [ 25%]\n"
                "2026-11-26T14:20:05Z tests/test_auth.py::test_token_refresh PASSED [ 50%]\n"
                "2026-11-26T14:20:06Z tests/test_payments.py::test_stripe_webhook FAILED [ 75%]\n"
                "2026-11-26T14:20:07Z tests/test_payments.py::test_idempotency_key PASSED [100%]\n"
                "2026-11-26T14:20:08Z Traceback (most recent call last):\n"
                '2026-11-26T14:20:08Z   File "app/auth/jwt_service.py", line 18, in <module>\n'
                "2026-11-26T14:20:08Z     import pyotp\n"
                "2026-11-26T14:20:08Z ModuleNotFoundError: No module named 'pyotp'\n"
            ),
        )
        fail_log_latest = store_deduplicated_log(
            db,
            raw_log=(
                "2026-11-28T15:30:01Z ##[group]Run pytest -v\n"
                "2026-11-28T15:30:05Z tests/test_auth.py::test_user_login FAILED [ 25%]\n"
                "2026-11-28T15:30:06Z tests/test_auth.py::test_token_refresh PASSED [ 50%]\n"
                "2026-11-28T15:30:07Z tests/test_payments.py::test_stripe_webhook PASSED [ 75%]\n"
                "2026-11-28T15:30:08Z tests/test_payments.py::test_idempotency_key PASSED [100%]\n"
                "2026-11-28T15:30:09Z Traceback (most recent call last):\n"
                '2026-11-28T15:30:09Z   File "app/auth/jwt_service.py", line 18, in <module>\n'
                "2026-11-28T15:30:09Z     import pyotp\n"
                "2026-11-28T15:30:09Z ModuleNotFoundError: No module named 'pyotp'\n"
                "2026-11-28T15:30:09Z Traceback (most recent call last):\n"
                '2026-11-28T15:30:09Z   File "tests/test_auth.py", line 44, in test_user_login\n'
                "2026-11-28T15:30:09Z     assert resp.status_code == 200\n"
                "2026-11-28T15:30:09Z AssertionError: expected 200, got 401 (clock skew on token iat=1732807809)\n"
                "2026-11-28T15:30:09Z ##[error]Process completed with exit code 1.\n"
            ),
        )

        # Build 4 chronological runs for repo1
        r1 = WorkflowRun(
            repository_id=repo1.id,
            log_id=pass_log.id,
            run_number=101,
            workflow_name="Backend CI & Pytest",
            branch="main",
            commit_sha=c1.sha,
            commit_message=c1.message,
            status="completed",
            conclusion="success",
            duration_seconds=48,
            html_url="https://github.com/acme-cloud/payment-gateway-api/actions/runs/101",
            started_at=now - timedelta(days=4),
            completed_at=now - timedelta(days=4) + timedelta(seconds=48),
            analysis_status="completed",
            is_demo=True,
        )
        r2 = WorkflowRun(
            repository_id=repo1.id,
            log_id=fail_log_flaky_1.id,
            run_number=102,
            workflow_name="Backend CI & Pytest",
            branch="main",
            commit_sha=c2.sha,
            commit_message=c2.message,
            pr_number=41,
            status="completed",
            conclusion="failure",
            duration_seconds=54,
            html_url="https://github.com/acme-cloud/payment-gateway-api/actions/runs/102",
            started_at=now - timedelta(days=2, hours=4),
            completed_at=now - timedelta(days=2, hours=4) + timedelta(seconds=54),
            analysis_status="pending",
            is_demo=True,
        )
        r3 = WorkflowRun(
            repository_id=repo1.id,
            log_id=pass_log_2.id,
            run_number=103,
            workflow_name="Backend CI & Pytest",
            branch="main",
            commit_sha=c2.sha,
            commit_message=c2.message,
            pr_number=41,
            status="completed",
            conclusion="failure",
            duration_seconds=41,
            html_url="https://github.com/acme-cloud/payment-gateway-api/actions/runs/103",
            started_at=now - timedelta(days=1, hours=3),
            completed_at=now - timedelta(days=1, hours=3) + timedelta(seconds=41),
            analysis_status="pending",
            is_demo=True,
        )
        # Leave r4 pending or run pipeline on r2, r3, and leave r4 ready for user click OR auto-analyzed!
        # We run pipeline on r1 (for test baseline), r2, r3 so dashboard is rich immediately,
        # and keep r4 in "pending" so the user can also click "Investigate" live in the demo journey!
        r4 = WorkflowRun(
            repository_id=repo1.id,
            log_id=fail_log_latest.id,
            run_number=104,
            workflow_name="Backend CI & Pytest",
            branch="main",
            commit_sha=c3.sha,
            commit_message=c3.message,
            pr_number=42,
            status="completed",
            conclusion="failure",
            duration_seconds=37,
            html_url="https://github.com/acme-cloud/payment-gateway-api/actions/runs/104",
            started_at=now - timedelta(hours=4),
            completed_at=now - timedelta(hours=4) + timedelta(seconds=37),
            analysis_status="pending",
            is_demo=True,
        )
        db.add_all([r1, r2, r3, r4])
        db.flush()
        created_runs += 4

        # Record passing baseline test executions for r1
        for t_name, f_path in [
            ("tests/test_auth.py::test_user_login", "tests/test_auth.py"),
            ("tests/test_auth.py::test_token_refresh", "tests/test_auth.py"),
            ("tests/test_payments.py::test_stripe_webhook", "tests/test_payments.py"),
            ("tests/test_payments.py::test_idempotency_key", "tests/test_payments.py"),
        ]:
            tc = TestCaseAnalysis(
                repository_id=repo1.id,
                test_name=t_name,
                file_path=f_path,
                total_runs=1,
                pass_count=1,
                fail_count=0,
                transition_count=0,
                flakiness_score=0.0,
                classification="insufficient_data",
                last_status="passed",
                last_run_at=r1.completed_at,
            )
            db.add(tc)
            db.flush()
            db.add(
                TestExecution(
                    workflow_run_id=r1.id,
                    test_case_id=tc.id,
                    test_name=t_name,
                    status="passed",
                    duration_ms=110,
                    executed_at=r1.completed_at,
                )
            )
        db.commit()

        inv2 = run_investigation_pipeline(db, r2.id)
        run_investigation_pipeline(db, r3.id)

        if inv2:
            db.add(
                InvestigationFeedback(
                    investigation_id=inv2.id,
                    user_id=user.id,
                    is_helpful=True,
                    suspect_commit_id=c2.id,
                    commit_was_responsible=True,
                    flaky_classification_confirmed=True,
                    comment="Accurately flagged the JWT clock-skew assertion and auth commit.",
                )
            )
            db.commit()

    # ------------------------------------------------------------------
    # REPOSITORY 2: acme-cloud/checkout-web-app (TypeScript / React)
    # ------------------------------------------------------------------
    repo2 = (
        db.query(Repository)
        .filter(Repository.user_id == user.id, Repository.full_name == "acme-cloud/checkout-web-app")
        .first()
    )
    if not repo2:
        repo2 = Repository(
            user_id=user.id,
            owner="acme-cloud",
            name="checkout-web-app",
            full_name="acme-cloud/checkout-web-app",
            default_branch="main",
            is_connected=True,
            is_selected=True,
            is_demo=True,
            webhook_configured=True,
            auto_publish_pr_reports=False,
        )
        db.add(repo2)
        db.flush()
        created_repos += 1

        fe_c1 = CommitRecord(
            repository_id=repo2.id,
            sha="d4e5f6a7b8c90123456789abcdef0123456789ab",
            author_name="Ananya Nair",
            author_email="ananya@acme-cloud.dev",
            message="feat(cart): refactor discount coupon calculation",
            committed_at=now - timedelta(days=3, hours=1),
            changed_files=["src/checkout/PriceSummary.tsx", "src/checkout/PriceSummary.test.tsx"],
            html_url="https://github.com/acme-cloud/checkout-web-app/commit/d4e5f6a7",
            is_demo=True,
        )
        fe_c2 = CommitRecord(
            repository_id=repo2.id,
            sha="e5f6a7b8c90123456789abcdef0123456789abcd",
            author_name="Ananya Nair",
            author_email="ananya@acme-cloud.dev",
            message="fix(ui): guard null coupon metadata in checkout",
            committed_at=now - timedelta(days=1, hours=2),
            changed_files=["src/checkout/PriceSummary.tsx", "src/types/cart.ts"],
            html_url="https://github.com/acme-cloud/checkout-web-app/commit/e5f6a7b8",
            is_demo=True,
        )
        db.add_all([fe_c1, fe_c2])
        db.flush()

        fe_fail_1 = store_deduplicated_log(
            db,
            raw_log=(
                "2026-11-26T08:12:00Z ##[group]Run npm test\n"
                "2026-11-26T08:12:04Z ✓ renders cart subtotal correctly (28 ms)\n"
                "2026-11-26T08:12:05Z × applies promo code discount without crashing (61 ms)\n"
                "2026-11-26T08:12:05Z TypeError: Cannot read properties of undefined (reading 'discountPercent')\n"
                "2026-11-26T08:12:05Z     at calculateTotal (src/checkout/PriceSummary.tsx:42:19)\n"
                "2026-11-26T08:12:05Z     at Object.<anonymous> (src/checkout/PriceSummary.test.tsx:27:12)\n"
                "2026-11-26T08:12:06Z ##[error]Process completed with exit code 1.\n"
            ),
        )
        fe_fail_2 = store_deduplicated_log(
            db,
            raw_log=(
                "2026-11-27T16:45:00Z ##[group]Run npm test\n"
                "2026-11-27T16:45:04Z ✓ renders cart subtotal correctly (31 ms)\n"
                "2026-11-27T16:45:05Z × applies promo code discount without crashing (58 ms)\n"
                "2026-11-27T16:45:05Z TypeError: Cannot read properties of undefined (reading 'discountPercent')\n"
                "2026-11-27T16:45:05Z     at calculateTotal (src/checkout/PriceSummary.tsx:45:21)\n"
                "2026-11-27T16:45:06Z TimeoutError: Async waitFor timed out after 5000ms\n"
                "2026-11-27T16:45:06Z ##[error]Process completed with exit code 1.\n"
            ),
        )

        fe_r1 = WorkflowRun(
            repository_id=repo2.id,
            log_id=fe_fail_1.id,
            run_number=210,
            workflow_name="Frontend Vitest & Build",
            branch="feat/promo-coupons",
            commit_sha=fe_c1.sha,
            commit_message=fe_c1.message,
            pr_number=19,
            status="completed",
            conclusion="failure",
            duration_seconds=64,
            html_url="https://github.com/acme-cloud/checkout-web-app/actions/runs/210",
            started_at=now - timedelta(days=2, hours=10),
            completed_at=now - timedelta(days=2, hours=10) + timedelta(seconds=64),
            analysis_status="pending",
            is_demo=True,
        )
        fe_r2 = WorkflowRun(
            repository_id=repo2.id,
            log_id=fe_fail_2.id,
            run_number=211,
            workflow_name="Frontend Vitest & Build",
            branch="feat/promo-coupons",
            commit_sha=fe_c2.sha,
            commit_message=fe_c2.message,
            pr_number=19,
            status="completed",
            conclusion="failure",
            duration_seconds=72,
            html_url="https://github.com/acme-cloud/checkout-web-app/actions/runs/211",
            started_at=now - timedelta(days=1),
            completed_at=now - timedelta(days=1) + timedelta(seconds=72),
            analysis_status="pending",
            is_demo=True,
        )
        db.add_all([fe_r1, fe_r2])
        db.flush()
        created_runs += 2
        db.commit()

        inv_fe1 = run_investigation_pipeline(db, fe_r1.id)
        run_investigation_pipeline(db, fe_r2.id)

        if inv_fe1:
            db.add(
                InvestigationFeedback(
                    investigation_id=inv_fe1.id,
                    user_id=user.id,
                    is_helpful=True,
                    suspect_commit_id=fe_c1.id,
                    commit_was_responsible=True,
                    comment="Pinpointed the exact undefined coupon access in PriceSummary.tsx.",
                )
            )
            db.commit()

    return {"repositories_created": created_repos, "workflow_runs_created": created_runs}
