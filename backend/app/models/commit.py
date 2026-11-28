from datetime import datetime, timezone
from typing import List
from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class CommitRecord(Base):
    __tablename__ = "commit_records"
    __table_args__ = (
        UniqueConstraint("repository_id", "sha", name="uq_repo_commit_sha"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    repository_id: Mapped[int] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), nullable=False, index=True
    )

    sha: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    author_name: Mapped[str] = mapped_column(String(120), nullable=False)
    author_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    committed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    changed_files: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    html_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    repository = relationship("Repository", back_populates="commits")
    rankings = relationship("CommitSuspectRanking", back_populates="commit", cascade="all, delete-orphan")


class CommitSuspectRanking(Base):
    __tablename__ = "commit_suspect_rankings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    workflow_run_id: Mapped[int] = mapped_column(
        ForeignKey("workflow_runs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    commit_id: Mapped[int] = mapped_column(
        ForeignKey("commit_records.id", ondelete="CASCADE"), nullable=False, index=True
    )

    suspicion_score: Mapped[float] = mapped_column(Float, nullable=False, index=True)
    rank: Mapped[int] = mapped_column(Integer, nullable=False)
    reasons: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    matched_files: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    correlation_note: Mapped[str] = mapped_column(
        Text,
        default="Heuristic correlation based on commit timing and modified file overlap; not proven causation.",
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    workflow_run = relationship("WorkflowRun", back_populates="commit_rankings")
    commit = relationship("CommitRecord", back_populates="rankings")
