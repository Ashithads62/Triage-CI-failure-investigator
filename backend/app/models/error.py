from datetime import datetime, timezone
from sqlalchemy import DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class ErrorGroup(Base):
    __tablename__ = "error_groups"
    __table_args__ = (
        Index("ix_error_groups_repo_fp", "repository_id", "fingerprint"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    repository_id: Mapped[int] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), nullable=False, index=True
    )

    fingerprint: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(64), default="exception", nullable=False, index=True)
    severity: Mapped[str] = mapped_column(String(32), default="high", nullable=False, index=True)
    normalized_message: Mapped[str] = mapped_column(Text, nullable=False)
    sample_stack_trace: Mapped[str | None] = mapped_column(Text, nullable=True)

    occurrence_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="new", nullable=False, index=True)
    first_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    repository = relationship("Repository", back_populates="error_groups")
    occurrences = relationship("ErrorOccurrence", back_populates="error_group", cascade="all, delete-orphan")


class ErrorOccurrence(Base):
    __tablename__ = "error_occurrences"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    error_group_id: Mapped[int] = mapped_column(
        ForeignKey("error_groups.id", ondelete="CASCADE"), nullable=False, index=True
    )
    workflow_run_id: Mapped[int] = mapped_column(
        ForeignKey("workflow_runs.id", ondelete="CASCADE"), nullable=False, index=True
    )

    raw_message: Mapped[str] = mapped_column(Text, nullable=False)
    file_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    line_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    log_excerpt: Mapped[str | None] = mapped_column(Text, nullable=True)
    similarity_score: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    error_group = relationship("ErrorGroup", back_populates="occurrences")
    workflow_run = relationship("WorkflowRun", back_populates="error_occurrences")
