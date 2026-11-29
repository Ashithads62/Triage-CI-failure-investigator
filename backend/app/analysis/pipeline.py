import hashlib
import logging
from datetime import datetime, timezone
from typing import List, Optional

from sqlalchemy.orm import Session

from app.analysis.commit_analyzer import rank_suspect_commits
from app.analysis.fingerprinter import (
    compute_fingerprint,
    derive_group_title,
    find_matching_error_group,
    normalize_error_message,
)
from app.analysis.flaky_detector import calculate_flakiness
from app.analysis.llm_service import InvestigationContext, generate_grounded_investigation
from app.analysis.log_parser import parse_workflow_log
from app.analysis.report_generator import build_pr_markdown_report
from app.core.config import get_settings
from app.core.security import decrypt_secret
from app.database.session import SessionLocal
from app.integrations.github import GitHubAPIError, GitHubClient
from app.models.commit import CommitRecord, CommitSuspectRanking
from app.models.error import ErrorGroup, ErrorOccurrence
from app.models.investigation import AIInvestigation, PRReport
from app.models.repository import Repository
from app.models.test_analysis import TestCaseAnalysis, TestExecution
from app.models.workflow import WorkflowLog, WorkflowRun

logger = logging.getLogger(__name__)


def store_deduplicated_log(db: Session, raw_log: str) -> WorkflowLog:
    """Store raw workflow logs by content hash so duplicate logs are stored once."""
    encoded = raw_log.encode("utf-8", errors="replace")
    content_hash = hashlib.sha256(encoded).hexdigest()
    existing = db.query(WorkflowLog).filter(WorkflowLog.content_hash == content_hash).first()
    if existing:
        return existing

    log_row = WorkflowLog(
        content_hash=content_hash,
        raw_log=raw_log,
        line_count=len(raw_log.splitlines()),
        size_bytes=len(encoded),
    )
    db.add(log_row)
    db.flush()
    return log_row


def _sync_live_github_context(db: Session, repo: Repository, run: WorkflowRun) -> None:
    """Fetch logs and recent commits from GitHub if this is a live workflow run missing local data."""
    if run.is_demo or repo.is_demo:
        return
    token = decrypt_secret(repo.user.encrypted_github_token or "")
    if not token:
        return

    client = GitHubClient(token)
    if not run.log_id and run.github_run_id:
        try:
            raw_log = client.download_workflow_run_logs(repo.owner, repo.name, run.github_run_id)
            if raw_log:
                log_row = store_deduplicated_log(db, raw_log)
                run.log_id = log_row.id
                db.flush()
        except GitHubAPIError as exc:
            logger.warning("Could not download GitHub logs for run %s: %s", run.id, exc)
            if exc.status_code in (401, 403, 410):
                raise RuntimeError(str(exc)) from exc

    existing_commits = (
        db.query(CommitRecord)
        .filter(CommitRecord.repository_id == repo.id, CommitRecord.sha == run.commit_sha)
        .first()
    )
    if not existing_commits and run.commit_sha:
        try:
            raw_commits = client.list_commits(repo.owner, repo.name, sha=run.branch, per_page=10)
            for item in raw_commits:
                sha = item["sha"]
                if db.query(CommitRecord).filter(
                    CommitRecord.repository_id == repo.id, CommitRecord.sha == sha
                ).first():
                    continue
                detail = client.get_commit_detail(repo.owner, repo.name, sha)
                changed_files = [f["filename"] for f in detail.get("files", [])]
                author_info = item.get("commit", {}).get("author", {})
                committed_str = author_info.get("date")
                committed_at = (
                    datetime.fromisoformat(committed_str.replace("Z", "+00:00"))
                    if committed_str
                    else datetime.now(timezone.utc)
                )
                db.add(
                    CommitRecord(
                        repository_id=repo.id,
                        sha=sha,
                        author_name=author_info.get("name") or "Unknown",
                        author_email=author_info.get("email"),
                        message=item.get("commit", {}).get("message") or "",
                        committed_at=committed_at,
                        changed_files=changed_files,
                        html_url=item.get("html_url"),
                        is_demo=False,
                    )
                )
            db.flush()
        except GitHubAPIError as exc:
            logger.warning("Could not fetch commits from GitHub for %s: %s", repo.full_name, exc)


def run_investigation_pipeline(
    db: Session, workflow_run_id: int, force_reanalyze: bool = False
) -> Optional[AIInvestigation]:
    """Execute the end-to-end log parsing, grouping, flaky detection, commit ranking, and AI diagnosis."""
    settings = get_settings()
    run = db.query(WorkflowRun).filter(WorkflowRun.id == workflow_run_id).first()
    if not run:
        logger.error("WorkflowRun %s not found.", workflow_run_id)
        return None

    repo = db.query(Repository).filter(Repository.id == run.repository_id).first()
    if not repo:
        return None

    if run.analysis_status == "completed" and run.investigation and not force_reanalyze:
        return run.investigation

    run.analysis_status = "processing"
    run.analysis_error = None
    db.commit()

    try:
        _sync_live_github_context(db, repo, run)

        raw_log = run.log_ref.raw_log if run.log_ref else ""
        parsed = parse_workflow_log(raw_log)

        # Clear any previous per-run occurrences/executions/rankings for idempotency on re-run
        db.query(ErrorOccurrence).filter(ErrorOccurrence.workflow_run_id == run.id).delete()
        db.query(TestExecution).filter(TestExecution.workflow_run_id == run.id).delete()
        db.query(CommitSuspectRanking).filter(CommitSuspectRanking.workflow_run_id == run.id).delete()
        db.flush()

        # 1. Error Fingerprinting & Grouping
        existing_groups = db.query(ErrorGroup).filter(ErrorGroup.repository_id == repo.id).all()
        matched_groups: List[ErrorGroup] = []
        occurred_at = run.completed_at or run.started_at or datetime.now(timezone.utc)

        for err in parsed.errors:
            norm_msg = normalize_error_message(err.raw_message)
            fp = compute_fingerprint(err.category, norm_msg)
            group, sim_score = find_matching_error_group(
                existing_groups=existing_groups,
                category=err.category,
                fingerprint=fp,
                normalized_message=norm_msg,
                threshold=settings.SIMILARITY_THRESHOLD,
            )
            if group is None:
                group = ErrorGroup(
                    repository_id=repo.id,
                    fingerprint=fp,
                    title=derive_group_title(err.category, norm_msg),
                    category=err.category,
                    severity=err.severity,
                    normalized_message=norm_msg,
                    sample_stack_trace=err.stack_trace,
                    occurrence_count=0,
                    status="new",
                    first_seen_at=occurred_at,
                    last_seen_at=occurred_at,
                )
                db.add(group)
                db.flush()
                existing_groups.append(group)

            occ = ErrorOccurrence(
                error_group_id=group.id,
                workflow_run_id=run.id,
                raw_message=err.raw_message,
                file_path=err.file_path,
                line_number=err.line_number,
                log_excerpt=err.log_excerpt,
                similarity_score=sim_score or 1.0,
                occurred_at=occurred_at,
            )
            db.add(occ)
            if group not in matched_groups:
                matched_groups.append(group)

        db.flush()

        # Recompute exact occurrence counts & timestamps for affected groups
        for grp in existing_groups:
            occs = (
                db.query(ErrorOccurrence)
                .filter(ErrorOccurrence.error_group_id == grp.id)
                .order_by(ErrorOccurrence.occurred_at.asc())
                .all()
            )
            if occs:
                grp.occurrence_count = len(occs)
                grp.first_seen_at = occs[0].occurred_at
                grp.last_seen_at = occs[-1].occurred_at
                grp.status = "recurring" if len(occs) > 1 else "new"

        # 2. Test Execution & Flaky Detection
        min_runs = repo.user.flaky_min_runs if repo.user and repo.user.flaky_min_runs else settings.FLAKY_MIN_RUNS
        touched_test_cases: List[TestCaseAnalysis] = []

        for tr in parsed.test_results:
            tc = (
                db.query(TestCaseAnalysis)
                .filter(
                    TestCaseAnalysis.repository_id == repo.id,
                    TestCaseAnalysis.test_name == tr.test_name,
                )
                .first()
            )
            if tc is None:
                tc = TestCaseAnalysis(
                    repository_id=repo.id,
                    test_name=tr.test_name,
                    file_path=tr.file_path,
                )
                db.add(tc)
                db.flush()
            elif tr.file_path and not tc.file_path:
                tc.file_path = tr.file_path

            db.add(
                TestExecution(
                    workflow_run_id=run.id,
                    test_case_id=tc.id,
                    test_name=tr.test_name,
                    status=tr.status,
                    duration_ms=tr.duration_ms,
                    error_message=tr.error_message,
                    executed_at=occurred_at,
                )
            )
            if tc not in touched_test_cases:
                touched_test_cases.append(tc)

        db.flush()

        for tc in touched_test_cases:
            execs = (
                db.query(TestExecution)
                .filter(TestExecution.test_case_id == tc.id)
                .order_by(TestExecution.executed_at.asc())
                .all()
            )
            metrics = calculate_flakiness([e.status for e in execs], min_runs=min_runs)
            tc.total_runs = metrics.total_runs
            tc.pass_count = metrics.pass_count
            tc.fail_count = metrics.fail_count
            tc.transition_count = metrics.transition_count
            tc.flakiness_score = metrics.flakiness_score
            tc.classification = metrics.classification
            if execs:
                tc.last_status = execs[-1].status
                tc.last_run_at = execs[-1].executed_at

        flaky_findings = [
            tc for tc in touched_test_cases if tc.classification in ("potentially_flaky", "highly_flaky")
        ]

        # 3. Suspect Commit Identification
        last_success = (
            db.query(WorkflowRun)
            .filter(
                WorkflowRun.repository_id == repo.id,
                WorkflowRun.branch == run.branch,
                WorkflowRun.conclusion == "success",
                WorkflowRun.started_at < run.started_at,
            )
            .order_by(WorkflowRun.started_at.desc())
            .first()
        )
        repo_commits = (
            db.query(CommitRecord)
            .filter(CommitRecord.repository_id == repo.id)
            .order_by(CommitRecord.committed_at.desc())
            .limit(25)
            .all()
        )
        candidates = rank_suspect_commits(
            commits=repo_commits,
            run_commit_sha=run.commit_sha,
            run_started_at=run.started_at,
            last_success_at=last_success.started_at if last_success else None,
            error_files=parsed.referenced_files,
            error_messages=[e.raw_message for e in parsed.errors],
        )

        stored_rankings: List[CommitSuspectRanking] = []
        for cand in candidates:
            ranking = CommitSuspectRanking(
                workflow_run_id=run.id,
                commit_id=cand.commit.id,
                suspicion_score=cand.suspicion_score,
                rank=cand.rank,
                reasons=cand.reasons,
                matched_files=cand.matched_files,
                correlation_note=cand.correlation_note,
            )
            db.add(ranking)
            stored_rankings.append(ranking)
        db.flush()

        # 4. AI-Powered Root Cause Investigation (Only for non-success or forced runs)
        context = InvestigationContext(
            repository_name=repo.full_name,
            workflow_name=run.workflow_name,
            branch=run.branch,
            commit_sha=run.commit_sha,
            errors=[
                {
                    "category": e.category,
                    "severity": e.severity,
                    "raw_message": e.raw_message,
                    "file_path": e.file_path,
                    "line_number": e.line_number,
                }
                for e in parsed.errors[:8]
            ],
            log_excerpts=[e.log_excerpt for e in parsed.errors[:5] if e.log_excerpt],
            flaky_tests=[
                {
                    "test_name": t.test_name,
                    "classification": t.classification,
                    "flakiness_score": t.flakiness_score,
                    "pass_count": t.pass_count,
                    "fail_count": t.fail_count,
                }
                for t in flaky_findings
            ],
            suspect_commits=[
                {
                    "sha": r.commit.sha,
                    "author": r.commit.author_name,
                    "message": r.commit.message,
                    "changed_files": r.commit.changed_files,
                    "suspicion_score": r.suspicion_score,
                    "reasons": r.reasons,
                }
                for r in stored_rankings
            ],
            referenced_files=parsed.referenced_files[:15],
        )

        output = generate_grounded_investigation(context)

        investigation = (
            db.query(AIInvestigation).filter(AIInvestigation.workflow_run_id == run.id).first()
        )
        if investigation is None:
            investigation = AIInvestigation(workflow_run_id=run.id)
            db.add(investigation)

        investigation.provider = output.provider
        investigation.model_name = output.model_name
        investigation.failure_summary = output.failure_summary
        investigation.likely_root_cause = output.likely_root_cause
        investigation.supporting_evidence = output.supporting_evidence
        investigation.observed_facts = output.observed_facts
        investigation.ai_hypotheses = output.ai_hypotheses
        investigation.related_files = output.related_files
        investigation.potentially_relevant_commits = output.potentially_relevant_commits
        investigation.suggested_steps = output.suggested_steps
        investigation.confidence_score = output.confidence_score
        investigation.confidence_label = output.confidence_label
        investigation.uncertainty_notes = output.uncertainty_notes
        db.flush()

        # 5. Generate PR Report draft if linked to a PR
        if run.pr_number:
            md_content, md_hash = build_pr_markdown_report(
                repo=repo,
                run=run,
                investigation=investigation,
                error_groups=matched_groups,
                flaky_tests=flaky_findings,
                suspect_rankings=stored_rankings,
            )
            existing_report = (
                db.query(PRReport)
                .filter(
                    PRReport.workflow_run_id == run.id,
                    PRReport.pr_number == run.pr_number,
                )
                .first()
            )
            if existing_report is None:
                pr_url = f"https://github.com/{repo.full_name}/pull/{run.pr_number}"
                existing_report = PRReport(
                    investigation_id=investigation.id,
                    repository_id=repo.id,
                    workflow_run_id=run.id,
                    pr_number=run.pr_number,
                    pr_title=f"PR #{run.pr_number} — {run.workflow_name}",
                    pr_url=pr_url,
                    markdown_content=md_content,
                    content_hash=md_hash,
                    status="draft",
                )
                db.add(existing_report)
            elif existing_report.content_hash != md_hash:
                existing_report.markdown_content = md_content
                existing_report.content_hash = md_hash

        run.analysis_status = "completed"
        db.commit()
        db.refresh(investigation)
        return investigation

    except Exception as exc:
        logger.exception("Investigation pipeline failed for workflow_run_id=%s", workflow_run_id)
        db.rollback()
        run = db.query(WorkflowRun).filter(WorkflowRun.id == workflow_run_id).first()
        if run:
            run.analysis_status = "failed"
            run.analysis_error = str(exc)[:500]
            db.commit()
        return None


def execute_investigation_job(workflow_run_id: int, force_reanalyze: bool = False) -> None:
    """RQ worker entry point that manages its own SQLAlchemy session."""
    db = SessionLocal()
    try:
        run_investigation_pipeline(db, workflow_run_id=workflow_run_id, force_reanalyze=force_reanalyze)
    finally:
        db.close()
