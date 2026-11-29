from datetime import datetime, timedelta, timezone

from app.analysis.commit_analyzer import rank_suspect_commits
from app.analysis.fingerprinter import (
    compute_fingerprint,
    compute_similarity,
    normalize_error_message,
)
from app.analysis.flaky_detector import calculate_flakiness
from app.analysis.llm_service import (
    InvestigationContext,
    _sanitize_grounding,
    generate_grounded_investigation,
)
from app.analysis.log_parser import parse_workflow_log
from app.models.commit import CommitRecord


def test_log_parser_extracts_python_traceback_and_tests():
    raw = (
        "2026-11-28T10:00:01Z tests/test_auth.py::test_login FAILED [ 50%]\n"
        "2026-11-28T10:00:02Z tests/test_auth.py::test_logout PASSED [100%]\n"
        "2026-11-28T10:00:03Z Traceback (most recent call last):\n"
        '2026-11-28T10:00:03Z   File "app/auth.py", line 27, in verify\n'
        "2026-11-28T10:00:03Z     import pyotp\n"
        "2026-11-28T10:00:03Z ModuleNotFoundError: No module named 'pyotp'\n"
    )
    bundle = parse_workflow_log(raw)
    assert len(bundle.test_results) == 2
    assert bundle.test_results[0].test_name == "tests/test_auth.py::test_login"
    assert bundle.test_results[0].status == "failed"
    assert bundle.test_results[1].status == "passed"
    assert any(e.category == "import_error" and "pyotp" in e.raw_message for e in bundle.errors)
    assert "app/auth.py" in bundle.referenced_files


def test_log_parser_extracts_pytest_assertions_and_did_not_raise():
    sample_log = (
        "===== JOB LOG: test.txt =====\n"
        "2026-11-29T10:00:01Z tests/test_library.py::test_borrow_book FAILED [ 33%]\n"
        "2026-11-29T10:00:01Z tests/test_library.py::test_duplicate_member FAILED [ 66%]\n"
        "2026-11-29T10:00:01Z tests/test_library.py::test_list_books PASSED [100%]\n"
        "2026-11-29T10:00:02Z FAILED tests/test_library.py::test_borrow_book - AssertionError: assert 3 == 4\n"
        "2026-11-29T10:00:02Z FAILED tests/test_library.py::test_duplicate_member - Failed: DID NOT RAISE <class 'ValueError'>\n"
    )
    parsed = parse_workflow_log(sample_log)
    assert len(parsed.test_results) == 3
    assert sum(1 for t in parsed.test_results if t.status == "failed") == 2
    assert sum(1 for t in parsed.test_results if t.status == "passed") == 1
    assert len(parsed.errors) == 2
    assert all(e.category == "assertion" for e in parsed.errors)


def test_error_normalization_and_similarity():
    msg1 = "2026-11-28T10:00:01Z TypeError: Cannot read properties of undefined at line 42 (0x7fff1234)"
    msg2 = "2026-11-29T11:22:33Z TypeError: Cannot read properties of undefined at line 88 (0x7fffabcd)"
    norm1 = normalize_error_message(msg1)
    norm2 = normalize_error_message(msg2)
    assert norm1 == norm2
    assert compute_fingerprint("exception", norm1) == compute_fingerprint("exception", norm2)
    assert compute_similarity(norm1, norm2) == 1.0


def test_flaky_detector_respects_min_threshold():
    # Single failure must not classify as flaky
    insufficient = calculate_flakiness(["failed"], min_runs=3)
    assert insufficient.classification == "insufficient_data"

    # Consistently failing is deterministic, not flaky
    consistent = calculate_flakiness(["failed", "failed", "failed"], min_runs=3)
    assert consistent.classification == "stable"
    assert consistent.flakiness_score == 0.0

    # Alternating pass/fail/pass/fail is flagged
    flaky = calculate_flakiness(["passed", "failed", "passed", "failed"], min_runs=3)
    assert flaky.classification in ("potentially_flaky", "highly_flaky")
    assert flaky.transition_count == 3
    assert flaky.flakiness_score >= 0.55


def test_commit_analyzer_ranks_matching_file_commit_highest():
    now = datetime.now(timezone.utc)
    c_unrelated = CommitRecord(
        id=1,
        repository_id=1,
        sha="1111111111111111111111111111111111111111",
        author_name="Dev A",
        message="docs: update README",
        committed_at=now - timedelta(hours=5),
        changed_files=["README.md"],
    )
    c_auth = CommitRecord(
        id=2,
        repository_id=1,
        sha="2222222222222222222222222222222222222222",
        author_name="Dev B",
        message="feat: modify jwt verification",
        committed_at=now - timedelta(hours=1),
        changed_files=["app/auth/jwt_service.py", "requirements.txt"],
    )
    ranked = rank_suspect_commits(
        commits=[c_unrelated, c_auth],
        run_commit_sha=c_auth.sha,
        run_started_at=now,
        last_success_at=now - timedelta(hours=3),
        error_files=["app/auth/jwt_service.py"],
        error_messages=["ModuleNotFoundError: No module named 'pyotp'"],
    )
    assert len(ranked) >= 1
    assert ranked[0].commit.sha == c_auth.sha
    assert ranked[0].suspicion_score >= 0.50
    assert "not proven causation" in ranked[0].correlation_note.lower()
    if len(ranked) >= 2:
        assert ranked[0].suspicion_score > ranked[1].suspicion_score


def test_ai_grounding_strips_hallucinated_files_and_commits():
    ctx = InvestigationContext(
        repository_name="org/repo",
        workflow_name="CI",
        branch="main",
        commit_sha="abc1234",
        errors=[{"category": "import_error", "raw_message": "ModuleNotFoundError: pyotp", "file_path": "app/auth.py"}],
        log_excerpts=["ModuleNotFoundError: No module named 'pyotp'"],
        suspect_commits=[{"sha": "abc123456789", "message": "update auth", "changed_files": ["app/auth.py"], "reasons": ["file match"]}],
        referenced_files=["app/auth.py"],
    )
    fake_llm_json = {
        "failure_summary": "Import failed for pyotp.",
        "likely_root_cause": "Missing dependency.",
        "supporting_evidence": ["ModuleNotFoundError: No module named 'pyotp'"],
        "observed_facts": ["pyotp import failed"],
        "ai_hypotheses": ["requirements.txt may be missing pyotp"],
        "related_files": ["app/auth.py", "invented/fake_file.py"],
        "potentially_relevant_commits": [
            {"sha": "abc1234", "reason": "touched auth"},
            {"sha": "deadbeef", "reason": "hallucinated commit"},
        ],
        "suggested_steps": ["Add pyotp to requirements.txt"],
        "confidence_score": 0.85,
    }
    sanitized = _sanitize_grounding(fake_llm_json, ctx, "gemini", "gemini-2.5-flash")
    assert "invented/fake_file.py" not in sanitized.related_files
    assert "app/auth.py" in sanitized.related_files
    assert all(c["sha"].startswith("abc1234") for c in sanitized.potentially_relevant_commits)

    fallback = generate_grounded_investigation(ctx)
    assert fallback.provider == "rule_based"
    assert "dependency" in fallback.likely_root_cause.lower() or "module" in fallback.likely_root_cause.lower()
