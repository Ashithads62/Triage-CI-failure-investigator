from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.serializers import serialize_test_case, serialize_test_execution
from app.database.session import get_db
from app.models.repository import Repository
from app.models.test_analysis import TestCaseAnalysis
from app.models.user import User
from app.schemas.triage import TestCaseDetailOut, TestCaseOut

router = APIRouter(prefix="/api/flaky-tests", tags=["Flaky Tests"])


@router.get("", response_model=List[TestCaseOut])
def list_flaky_tests(
    repository_id: Optional[int] = Query(None),
    classification: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = (
        db.query(TestCaseAnalysis)
        .join(Repository)
        .filter(Repository.user_id == current_user.id)
    )
    if repository_id is not None:
        query = query.filter(TestCaseAnalysis.repository_id == repository_id)
    if classification:
        query = query.filter(TestCaseAnalysis.classification == classification)
    if search:
        query = query.filter(TestCaseAnalysis.test_name.ilike(f"%{search.strip()}%"))

    tests = query.order_by(TestCaseAnalysis.flakiness_score.desc(), TestCaseAnalysis.fail_count.desc()).all()
    return [serialize_test_case(t) for t in tests]


@router.get("/{test_case_id}", response_model=TestCaseDetailOut)
def get_flaky_test_detail(
    test_case_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tc = (
        db.query(TestCaseAnalysis)
        .join(Repository)
        .filter(TestCaseAnalysis.id == test_case_id, Repository.user_id == current_user.id)
        .first()
    )
    if not tc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Test case analysis not found.")

    base = serialize_test_case(tc)
    return TestCaseDetailOut(
        **base.model_dump(),
        executions=[serialize_test_execution(e) for e in tc.executions],
    )
