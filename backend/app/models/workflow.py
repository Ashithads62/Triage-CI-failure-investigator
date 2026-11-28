from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class WorkflowLog(Base):
    """Content-addressed log storage to avoid duplicating identical raw CI logs."""
    __tablename__ = "workflow_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    content_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    raw_log: Mapped[str] = mapped_column(Text, nullable=False)
    line_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    workflow_runs = relationship("WorkflowRun", back_populates="log_ref")


class WorkflowRun(Base):
    __tablename__ = "workflow_runs"
    __table_args__ = (
        Index("ix_workflow_runs_repo_completed", "repository_id", "completed_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    repository_id: Mapped[int] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    log_id: Mapped[int | None] = mapped_column(
        ForeignKey("workflow_logs.id", ondelete="SET NULL"), nullable=True, index=True
    )

    github_run_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    run_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    workflow_name: Mapped[str] = mapped_column(String(200), nullable=False)
    branch: Mapped[str] = mapped_column(String(120), default="main", nullable=False, index=True)
    commit_sha: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    commit_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    pr_number: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)

    status: Mapped[str] = mapped_column(String(32), default="completed", nullable=False)
    conclusion: Mapped[str] = mapped_column(String(32), default="failure", nullable=False, index=True)
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    html_url: Mapped[str | None] = mapped_column(String(500), nullable=True)

    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    analysis_status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False, index=True)
    analysis_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    rq_job_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    repository = relationship("Repository", back_populates="workflow_runs")
    log_ref = relationship("WorkflowLog", back_populates="workflow_runs")
    error_occurrences = relationship("ErrorOccurrence", back_populates="workflow_run", cascade="all, delete-orphan")
    test_executions = relationship("TestExecution", back_populates="workflow_run", cascade="all, delete-orphan")
    commit_rankings = relationship("CommitSuspectRanking", back_populates="workflow_run", cascade="all, delete-orphan")
    investigation = relationship(
        "AIInvestigation", back_populates="workflow_run", uselist=False, cascade="all, delete-orphan"
    )
    pr_reports = relationship("PRReport", back_populates="workflow_run", cascade="all, delete-orphan")
