import os
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Ensure test isolation before importing app
os.environ["DATABASE_URL"] = "sqlite:///./test_triage.db"
os.environ["GITHUB_WEBHOOK_SECRET"] = "test-webhook-secret-123"
os.environ["ALLOW_INLINE_JOB_FALLBACK"] = "true"
os.environ["GEMINI_API_KEY"] = ""

from app.core.config import get_settings
get_settings.cache_clear()

from app.database.base import Base
from app.database.session import get_db
from app.main import app


TEST_DB_URL = "sqlite:///./test_triage.db"
engine = create_engine(TEST_DB_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture(autouse=True)
def setup_database():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def db_session():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture()
def client(db_session):
    def _override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
