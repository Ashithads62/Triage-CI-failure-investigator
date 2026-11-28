from datetime import datetime, timezone
from typing import Any, Dict, List
from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AIInvestigation(Base):
    __tablename__ = "ai_investigations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    workflow_run_id: Mapped[int] = mapped_column(
        ForeignKey("workflow_runs.id", ondelete="CASCADE"), unique=True, nullable=False, index=True
    )

    provider: Mapped[str] = mapped_column(String(64), default="rule_based", nullable=False)
    model_name: Mapped[str] = mapped_column(String(120), default="heuristic-v1", nullable=False)

    failure_summary: Mapped[str] = mapped_column(Text, nullable=False)
    likely_root_cause: Mapped[str] = mapped_column(Text, nullable=False)
    supporting_evidence: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    observed_facts: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    ai_hypotheses: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    related_files: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    potentially_relevant_commits: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSON, default=list, nullable=False
    )
    suggested_steps: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)

    confidence_score: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    confidence_label: Mapped[str] = mapped_column(String(32), default="medium", nullable=False)
    uncertainty_notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    workflow_run = relationship("WorkflowRun", back_populates="investigation")
    pr_reports = relationship("PRReport", back_populates="investigation", cascade="all, delete-orphan")
    feedback_entries = relationship(
        "InvestigationFeedback", back_populates="investigation", cascade="all, delete-orphan"
    )


class PRReport(Base):
    __tablename__ = "pr_reports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    investigation_id: Mapped[int] = mapped_column(
        ForeignKey("ai_investigations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    repository_id: Mapped[int] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    workflow_run_id: Mapped[int] = mapped_column(
        ForeignKey("workflow_runs.id", ondelete="CASCADE"), nullable=False, index=True
    )

    pr_number: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    pr_title: Mapped[str | None] = mapped_column(String(300), nullable=True)
    pr_url: Mapped[str | None] = mapped_column(String(500), nullable=True)

    markdown_content: Mapped[str] = mapped_column(Text, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), default="draft", nullable=False, index=True)
    github_comment_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    publish_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    investigation = relationship("AIInvestigation", back_populates="pr_reports")
    repository = relationship("Repository", back_populates="pr_reports")
    workflow_run = relationship("WorkflowRun", back_populates="pr_reports")


class InvestigationFeedback(Base):
    __tablename__ = "investigation_feedback"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    investigation_id: Mapped[int] = mapped_column(
        ForeignKey("ai_investigations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )

    is_helpful: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    suspect_commit_id: Mapped[int | None] = mapped_column(
        ForeignKey("commit_records.id", ondelete="SET NULL"), nullable=True
    )
    commit_was_responsible: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    test_case_id: Mapped[int | None] = mapped_column(
        ForeignKey("test_case_analyses.id", ondelete="SET NULL"), nullable=True
    )
    flaky_classification_confirmed: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    investigation = relationship("AIInvestigation", back_populates="feedback_entries")
    user = relationship("User", back_populates="feedback_entries")
