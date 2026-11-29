from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Repository(Base):
    __tablename__ = "repositories"
    __table_args__ = (
        UniqueConstraint("user_id", "full_name", name="uq_user_repository_full_name"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    owner: Mapped[str] = mapped_column(String(120), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    default_branch: Mapped[str] = mapped_column(String(120), default="main", nullable=False)
    github_repo_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)

    is_connected: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_selected: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    webhook_configured: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    auto_publish_pr_reports: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    user = relationship("User", back_populates="repositories")
    workflow_runs = relationship("WorkflowRun", back_populates="repository", cascade="all, delete-orphan")
    error_groups = relationship("ErrorGroup", back_populates="repository", cascade="all, delete-orphan")
    test_cases = relationship("TestCaseAnalysis", back_populates="repository", cascade="all, delete-orphan")
    commits = relationship("CommitRecord", back_populates="repository", cascade="all, delete-orphan")
    pr_reports = relationship("PRReport", back_populates="repository", cascade="all, delete-orphan")
