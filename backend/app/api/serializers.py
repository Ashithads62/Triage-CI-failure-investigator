from app.models.commit import CommitSuspectRanking
from app.models.error import ErrorGroup, ErrorOccurrence
from app.models.investigation import AIInvestigation, InvestigationFeedback, PRReport
from app.models.repository import Repository
from app.models.test_analysis import TestCaseAnalysis, TestExecution
from app.models.user import User
from app.models.workflow import WorkflowRun
from app.schemas.auth import UserResponse
from app.schemas.triage import (
    CommitRankingOut,
    ErrorGroupOut,
    ErrorOccurrenceOut,
    FeedbackOut,
    InvestigationOut,
    PRReportOut,
    RepositoryOut,
    TestCaseOut,
    TestExecutionOut,
    WorkflowRunOut,
)


def serialize_user(user: User) -> UserResponse:
    return UserResponse(
        id=user.id,
        name=user.name,
        email=user.email,
        is_active=user.is_active,
        github_connected=bool(user.encrypted_github_token),
        github_username=user.github_username,
        preferred_theme=user.preferred_theme,
        flaky_min_runs=user.flaky_min_runs,
        created_at=user.created_at,
    )


def serialize_repository(repo: Repository, run_count: int = 0, failed_count: int = 0) -> RepositoryOut:
    return RepositoryOut(
        id=repo.id,
        owner=repo.owner,
        name=repo.name,
        full_name=repo.full_name,
        description=repo.description,
        default_branch=repo.default_branch,
        github_repo_id=repo.github_repo_id,
        is_connected=repo.is_connected,
        is_selected=repo.is_selected,
        is_demo=repo.is_demo,
        webhook_configured=repo.webhook_configured,
        auto_publish_pr_reports=repo.auto_publish_pr_reports,
        created_at=repo.created_at,
        run_count=run_count,
        failed_count=failed_count,
    )


def serialize_workflow_run(run: WorkflowRun) -> WorkflowRunOut:
    return WorkflowRunOut(
        id=run.id,
        repository_id=run.repository_id,
        repository_name=run.repository.full_name if run.repository else "",
        github_run_id=run.github_run_id,
        run_number=run.run_number,
        workflow_name=run.workflow_name,
        branch=run.branch,
        commit_sha=run.commit_sha,
        commit_message=run.commit_message,
        pr_number=run.pr_number,
        status=run.status,
        conclusion=run.conclusion,
        duration_seconds=run.duration_seconds,
        html_url=run.html_url,
        started_at=run.started_at,
        completed_at=run.completed_at,
        analysis_status=run.analysis_status,
        analysis_error=run.analysis_error,
        rq_job_id=run.rq_job_id,
        is_demo=run.is_demo,
        investigation_id=run.investigation.id if run.investigation else None,
    )


def serialize_error_group(group: ErrorGroup) -> ErrorGroupOut:
    return ErrorGroupOut(
        id=group.id,
        repository_id=group.repository_id,
        repository_name=group.repository.full_name if group.repository else "",
        is_demo=group.repository.is_demo if group.repository else False,
        fingerprint=group.fingerprint,
        title=group.title,
        category=group.category,
        severity=group.severity,
        normalized_message=group.normalized_message,
        sample_stack_trace=group.sample_stack_trace,
        occurrence_count=group.occurrence_count,
        status=group.status,
        first_seen_at=group.first_seen_at,
        last_seen_at=group.last_seen_at,
    )


def serialize_occurrence(occ: ErrorOccurrence) -> ErrorOccurrenceOut:
    return ErrorOccurrenceOut(
        id=occ.id,
        error_group_id=occ.error_group_id,
        workflow_run_id=occ.workflow_run_id,
        workflow_name=occ.workflow_run.workflow_name if occ.workflow_run else "",
        run_number=occ.workflow_run.run_number if occ.workflow_run else None,
        branch=occ.workflow_run.branch if occ.workflow_run else "",
        raw_message=occ.raw_message,
        file_path=occ.file_path,
        line_number=occ.line_number,
        log_excerpt=occ.log_excerpt,
        similarity_score=occ.similarity_score,
        occurred_at=occ.occurred_at,
    )


def serialize_test_case(tc: TestCaseAnalysis) -> TestCaseOut:
    return TestCaseOut(
        id=tc.id,
        repository_id=tc.repository_id,
        repository_name=tc.repository.full_name if tc.repository else "",
        is_demo=tc.repository.is_demo if tc.repository else False,
        test_name=tc.test_name,
        file_path=tc.file_path,
        total_runs=tc.total_runs,
        pass_count=tc.pass_count,
        fail_count=tc.fail_count,
        transition_count=tc.transition_count,
        flakiness_score=tc.flakiness_score,
        classification=tc.classification,
        last_status=tc.last_status,
        last_run_at=tc.last_run_at,
    )


def serialize_test_execution(ex: TestExecution) -> TestExecutionOut:
    return TestExecutionOut(
        id=ex.id,
        workflow_run_id=ex.workflow_run_id,
        test_name=ex.test_name,
        run_number=ex.workflow_run.run_number if ex.workflow_run else None,
        branch=ex.workflow_run.branch if ex.workflow_run else "",
        status=ex.status,
        duration_ms=ex.duration_ms,
        error_message=ex.error_message,
        executed_at=ex.executed_at,
    )


def serialize_commit_ranking(r: CommitSuspectRanking) -> CommitRankingOut:
    c = r.commit
    run = r.workflow_run
    repo = run.repository if run else None
    return CommitRankingOut(
        id=r.id,
        workflow_run_id=r.workflow_run_id,
        workflow_name=run.workflow_name if run else "",
        repository_id=repo.id if repo else 0,
        repository_name=repo.full_name if repo else "",
        is_demo=repo.is_demo if repo else False,
        commit_id=c.id,
        sha=c.sha,
        author_name=c.author_name,
        author_email=c.author_email,
        message=c.message,
        committed_at=c.committed_at,
        changed_files=c.changed_files or [],
        html_url=c.html_url,
        suspicion_score=r.suspicion_score,
        rank=r.rank,
        reasons=r.reasons or [],
        matched_files=r.matched_files or [],
        correlation_note=r.correlation_note,
    )


def serialize_investigation(inv: AIInvestigation) -> InvestigationOut:
    run = inv.workflow_run
    repo = run.repository if run else None
    return InvestigationOut(
        id=inv.id,
        workflow_run_id=inv.workflow_run_id,
        repository_id=repo.id if repo else 0,
        repository_name=repo.full_name if repo else "",
        workflow_name=run.workflow_name if run else "",
        branch=run.branch if run else "",
        commit_sha=run.commit_sha if run else "",
        is_demo=run.is_demo if run else False,
        provider=inv.provider,
        model_name=inv.model_name,
        failure_summary=inv.failure_summary,
        likely_root_cause=inv.likely_root_cause,
        supporting_evidence=inv.supporting_evidence or [],
        observed_facts=inv.observed_facts or [],
        ai_hypotheses=inv.ai_hypotheses or [],
        related_files=inv.related_files or [],
        potentially_relevant_commits=inv.potentially_relevant_commits or [],
        suggested_steps=inv.suggested_steps or [],
        confidence_score=inv.confidence_score,
        confidence_label=inv.confidence_label,
        uncertainty_notes=inv.uncertainty_notes,
        created_at=inv.created_at,
    )


def serialize_pr_report(rep: PRReport) -> PRReportOut:
    return PRReportOut(
        id=rep.id,
        investigation_id=rep.investigation_id,
        repository_id=rep.repository_id,
        repository_name=rep.repository.full_name if rep.repository else "",
        is_demo=rep.repository.is_demo if rep.repository else False,
        workflow_run_id=rep.workflow_run_id,
        pr_number=rep.pr_number,
        pr_title=rep.pr_title,
        pr_url=rep.pr_url,
        markdown_content=rep.markdown_content,
        status=rep.status,
        github_comment_id=rep.github_comment_id,
        publish_error=rep.publish_error,
        published_at=rep.published_at,
        created_at=rep.created_at,
    )


def serialize_feedback(fb: InvestigationFeedback) -> FeedbackOut:
    return FeedbackOut(
        id=fb.id,
        investigation_id=fb.investigation_id,
        user_id=fb.user_id,
        is_helpful=fb.is_helpful,
        suspect_commit_id=fb.suspect_commit_id,
        commit_was_responsible=fb.commit_was_responsible,
        test_case_id=fb.test_case_id,
        flaky_classification_confirmed=fb.flaky_classification_confirmed,
        comment=fb.comment,
        created_at=fb.created_at,
    )
