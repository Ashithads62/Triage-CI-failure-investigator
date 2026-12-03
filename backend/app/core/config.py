from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Triage"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True

    FRONTEND_URL: str = "http://localhost:5173"
    BACKEND_URL: str = "http://localhost:8000"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    DATABASE_URL: str = "sqlite:///./triage_local.db"

    REDIS_URL: str = "redis://localhost:6379/0"
    ALLOW_INLINE_JOB_FALLBACK: bool = True

    JWT_SECRET_KEY: str = "dev-insecure-secret-change-in-production-triage-2026"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440
    ENCRYPTION_KEY: str = ""
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: str = "lax"

    LLM_PROVIDER: str = "gemini"
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"

    GITHUB_CLIENT_ID: str = ""
    GITHUB_CLIENT_SECRET: str = ""
    GITHUB_OAUTH_REDIRECT_URI: str = "http://localhost:8000/api/github/oauth/callback"
    GITHUB_WEBHOOK_SECRET: str = ""

    FLAKY_MIN_RUNS: int = 3
    SIMILARITY_THRESHOLD: float = 0.72

    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "noreply@triage-ci.dev"

    @property
    def cors_origins_list(self) -> List[str]:
        origins = [o.strip().rstrip("/") for o in self.CORS_ORIGINS.split(",") if o.strip()]
        if self.FRONTEND_URL:
            frontend_origin = self.FRONTEND_URL.strip().rstrip("/")
            if frontend_origin and frontend_origin not in origins:
                origins.append(frontend_origin)
        return origins

    @property
    def effective_cookie_samesite(self) -> str:
        samesite = (self.COOKIE_SAMESITE or "lax").strip().lower()
        if (
            "COOKIE_SAMESITE" not in self.model_fields_set
            and self.is_production
            and self.FRONTEND_URL.strip().lower().startswith("https://")
        ):
            return "none"
        if samesite not in {"lax", "strict", "none"}:
            return "lax"
        return samesite

    @property
    def effective_cookie_secure(self) -> bool:
        if self.effective_cookie_samesite == "none":
            return True
        if (
            "COOKIE_SECURE" not in self.model_fields_set
            and self.is_production
            and self.FRONTEND_URL.strip().lower().startswith("https://")
        ):
            return True
        return bool(self.COOKIE_SECURE)

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() == "production"

    @property
    def is_gemini_configured(self) -> bool:
        return bool(self.GEMINI_API_KEY and self.GEMINI_API_KEY.strip())

    @property
    def is_github_oauth_configured(self) -> bool:
        return bool(self.GITHUB_CLIENT_ID and self.GITHUB_CLIENT_SECRET)


@lru_cache
def get_settings() -> Settings:
    return Settings()
