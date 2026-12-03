from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api import (
    analytics,
    auth,
    commits,
    errors,
    flaky_tests,
    github,
    investigations,
    pr_reports,
    repositories,
    workflows,
)
from app.core.config import get_settings
from app.core.logging_config import configure_logging
from app.database.base import Base
from app.database.session import engine
import app.models  # noqa: F401


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    configure_logging(settings.DEBUG)
    # Ensure tables exist in local SQLite dev; production uses Alembic migrations
    if settings.DATABASE_URL.startswith("sqlite"):
        Base.metadata.create_all(bind=engine)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Triage — AI-Powered CI Failure Investigator API",
        description=(
            "Backend API for automated GitHub Actions log parsing, error fingerprinting, "
            "flaky test detection, suspect commit ranking, Gemini AI root-cause investigation, "
            "PR report generation, and developer feedback analytics."
        ),
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "X-CSRF-Token",
            "Accept",
            "Origin",
            "X-Requested-With",
            "Cache-Control",
        ],
        expose_headers=["X-CSRF-Token"],
    )

    app.include_router(auth.router)
    app.include_router(repositories.router)
    app.include_router(workflows.router)
    app.include_router(errors.router)
    app.include_router(flaky_tests.router)
    app.include_router(commits.router)
    app.include_router(investigations.router)
    app.include_router(pr_reports.router)
    app.include_router(analytics.router)
    app.include_router(github.router)

    @app.get("/health", tags=["Health"])
    @app.get("/api/health", tags=["Health"])
    def health_check():
        db_ok = False
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            db_ok = True
        except Exception:
            db_ok = False

        return {
            "status": "ok" if db_ok else "degraded",
            "service": "triage-backend",
            "database": "connected" if db_ok else "unreachable",
            "environment": settings.ENVIRONMENT,
        }

    return app


app = create_app()
