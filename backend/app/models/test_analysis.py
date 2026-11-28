from datetime import datetime, timezone
from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class TestCaseAnalysis(Base):
    __tablename__ = "test_case_analyses"
    __table_args__ = (
        UniqueConstraint("repository_id", "test_name", name="uq_repo_test_name"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    repository_id: Mapped[int] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), nullable=False, index=True
    )

    test_name: Mapped[str] = mapped_column(String(350), nullable=False, index=True)
    file_path: Mapped[str | None] = mapped_column(String(500), nullable=True)

    total_runs: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    pass_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    fail_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    transition_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    flakiness_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False, index=True)
    classification: Mapped[str] = mapped_column(
        String(32), default="insufficient_data", nullable=False, index=True
    )
    last_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    repository = relationship("Repository", back_populates="test_cases")
    executions = relationship(
        "TestExecution",
        back_populates="test_case",
        cascade="all, delete-orphan",
        order_by="TestExecution.executed_at.asc()",
    )


class TestExecution(Base):
    __tablename__ = "test_executions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    workflow_run_id: Mapped[int] = mapped_column(
        ForeignKey("workflow_runs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    test_case_id: Mapped[int] = mapped_column(
        ForeignKey("test_case_analyses.id", ondelete="CASCADE"), nullable=False, index=True
    )

    test_name: Mapped[str] = mapped_column(String(350), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False)  # passed, failed, skipped
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    executed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    workflow_run = relationship("WorkflowRun", back_populates="test_executions")
    test_case = relationship("TestCaseAnalysis", back_populates="executions")
