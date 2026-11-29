from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class RepositoryCreate(BaseModel):
    owner: str = Field(..., min_length=1, max_length=120)
    name: str = Field(..., min_length=1, max_length=120)
    description: Optional[str] = None
    default_branch: str = Field(default="main", min_length=1, max_length=120)
    github_repo_id: Optional[str] = None
    auto_publish_pr_reports: bool = False


class RepositoryUpdate(BaseModel):
    is_selected: Optional[bool] = None
    default_branch: Optional[str] = Field(None, min_length=1, max_length=120)
    auto_publish_pr_reports: Optional[bool] = None
    webhook_configured: Optional[bool] = None


class RepositoryOut(BaseModel):
    id: int
    owner: str
    name: str
    full_name: str
    description: Optional[str] = None
    default_branch: str
    github_repo_id: Optional[str] = None
    is_connected: bool
    is_selected: bool
    is_demo: bool
    webhook_configured: bool
    auto_publish_pr_reports: bool
    created_at: datetime
    run_count: int = 0
    failed_count: int = 0

    model_config = {"from_attributes": True}


class SimulateSampleRunRequest(BaseModel):
    workflow_name: str = Field(default="CI Test & Build", min_length=2, max_length=200)
    branch: str = Field(default="main", min_length=1, max_length=120)
    commit_message: str = Field(default="feat: update service dependency configuration", max_length=300)
    pr_number: Optional[int] = 45
    raw_log: Optional[str] = None
    auto_investigate: bool = True


class WorkflowRunOut(BaseModel):
    id: int
    repository_id: int
    repository_name: str = ""
    github_run_id: Optional[str] = None
    run_number: Optional[int] = None
    workflow_name: str
    branch: str
    commit_sha: str
    commit_message: Optional[str] = None
    pr_number: Optional[int] = None
    status: str
    conclusion: str
    duration_seconds: int
    html_url: Optional[str] = None
    started_at: datetime
    completed_at: Optional[datetime] = None
    analysis_status: str
    analysis_error: Optional[str] = None
    rq_job_id: Optional[str] = None
    is_demo: bool
    investigation_id: Optional[int] = None

    model_config = {"from_attributes": True}


class ErrorOccurrenceOut(BaseModel):
    id: int
    error_group_id: int
    workflow_run_id: int
    workflow_name: str = ""
    run_number: Optional[int] = None
    branch: str = ""
    raw_message: str
    file_path: Optional[str] = None
    line_number: Optional[int] = None
    log_excerpt: Optional[str] = None
    similarity_score: float
    occurred_at: datetime


class ErrorGroupOut(BaseModel):
    id: int
    repository_id: int
    repository_name: str = ""
    is_demo: bool = False
    fingerprint: str
    title: str
    category: str
    severity: str
    normalized_message: str
    sample_stack_trace: Optional[str] = None
    occurrence_count: int
    status: str
    first_seen_at: datetime
    last_seen_at: datetime


class ErrorGroupDetailOut(ErrorGroupOut):
    occurrences: List[ErrorOccurrenceOut] = Field(default_factory=list)


class TestExecutionOut(BaseModel):
    id: int
    workflow_run_id: int
    test_name: str = ""
    run_number: Optional[int] = None
    branch: str = ""
    status: str
    duration_ms: Optional[int] = None
    error_message: Optional[str] = None
    executed_at: datetime


class TestCaseOut(BaseModel):
    id: int
    repository_id: int
    repository_name: str = ""
    is_demo: bool = False
    test_name: str
    file_path: Optional[str] = None
    total_runs: int
    pass_count: int
    fail_count: int
    transition_count: int
    flakiness_score: float
    classification: str
    last_status: Optional[str] = None
    last_run_at: Optional[datetime] = None


class TestCaseDetailOut(TestCaseOut):
    executions: List[TestExecutionOut] = Field(default_factory=list)


class CommitRankingOut(BaseModel):
    id: int
    workflow_run_id: int
    workflow_name: str = ""
    repository_id: int = 0
    repository_name: str = ""
    is_demo: bool = False
    commit_id: int
    sha: str
    author_name: str
    author_email: Optional[str] = None
    message: str
    committed_at: datetime
    changed_files: List[str] = Field(default_factory=list)
    html_url: Optional[str] = None
    suspicion_score: float
    rank: int
    reasons: List[str] = Field(default_factory=list)
    matched_files: List[str] = Field(default_factory=list)
    correlation_note: str


class InvestigationOut(BaseModel):
    id: int
    workflow_run_id: int
    repository_id: int = 0
    repository_name: str = ""
    workflow_name: str = ""
    branch: str = ""
    commit_sha: str = ""
    is_demo: bool = False
    provider: str
    model_name: str
    failure_summary: str
    likely_root_cause: str
    supporting_evidence: List[str] = Field(default_factory=list)
    observed_facts: List[str] = Field(default_factory=list)
    ai_hypotheses: List[str] = Field(default_factory=list)
    related_files: List[str] = Field(default_factory=list)
    potentially_relevant_commits: List[Dict[str, Any]] = Field(default_factory=list)
    suggested_steps: List[str] = Field(default_factory=list)
    confidence_score: float
    confidence_label: str
    uncertainty_notes: Optional[str] = None
    created_at: datetime


class WorkflowRunDetailOut(WorkflowRunOut):
    raw_log: Optional[str] = None
    error_occurrences: List[ErrorOccurrenceOut] = Field(default_factory=list)
    test_executions: List[TestExecutionOut] = Field(default_factory=list)
    commit_rankings: List[CommitRankingOut] = Field(default_factory=list)
    investigation: Optional[InvestigationOut] = None


class PRReportOut(BaseModel):
    id: int
    investigation_id: int
    repository_id: int
    repository_name: str = ""
    is_demo: bool = False
    workflow_run_id: int
    pr_number: int
    pr_title: Optional[str] = None
    pr_url: Optional[str] = None
    markdown_content: str
    status: str
    github_comment_id: Optional[str] = None
    publish_error: Optional[str] = None
    published_at: Optional[datetime] = None
    created_at: datetime


class FeedbackCreate(BaseModel):
    is_helpful: Optional[bool] = None
    suspect_commit_id: Optional[int] = None
    commit_was_responsible: Optional[bool] = None
    test_case_id: Optional[int] = None
    flaky_classification_confirmed: Optional[bool] = None
    comment: Optional[str] = Field(None, max_length=1500)


class FeedbackOut(BaseModel):
    id: int
    investigation_id: int
    user_id: int
    is_helpful: Optional[bool] = None
    suspect_commit_id: Optional[int] = None
    commit_was_responsible: Optional[bool] = None
    test_case_id: Optional[int] = None
    flaky_classification_confirmed: Optional[bool] = None
    comment: Optional[str] = None
    created_at: datetime


class InvestigationDetailOut(InvestigationOut):
    error_groups: List[ErrorGroupOut] = Field(default_factory=list)
    flaky_tests: List[TestCaseOut] = Field(default_factory=list)
    suspect_commits: List[CommitRankingOut] = Field(default_factory=list)
    pr_reports: List[PRReportOut] = Field(default_factory=list)
    feedback_entries: List[FeedbackOut] = Field(default_factory=list)
