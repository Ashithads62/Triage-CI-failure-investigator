from typing import List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.serializers import serialize_commit_ranking
from app.database.session import get_db
from app.models.commit import CommitSuspectRanking
from app.models.repository import Repository
from app.models.user import User
from app.models.workflow import WorkflowRun
from app.schemas.triage import CommitRankingOut

router = APIRouter(prefix="/api/commits", tags=["Commit Analysis"])


@router.get("", response_model=List[CommitRankingOut])
def list_suspect_commits(
    repository_id: Optional[int] = Query(None),
    workflow_run_id: Optional[int] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = (
        db.query(CommitSuspectRanking)
        .join(WorkflowRun)
        .join(Repository)
        .filter(Repository.user_id == current_user.id)
    )
    if repository_id is not None:
        query = query.filter(WorkflowRun.repository_id == repository_id)
    if workflow_run_id is not None:
        query = query.filter(CommitSuspectRanking.workflow_run_id == workflow_run_id)

    rankings = (
        query.order_by(CommitSuspectRanking.suspicion_score.desc(), CommitSuspectRanking.created_at.desc())
        .limit(limit)
        .all()
    )
    return [serialize_commit_ranking(r) for r in rankings]
