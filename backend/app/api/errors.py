from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.serializers import serialize_error_group, serialize_occurrence
from app.database.session import get_db
from app.models.error import ErrorGroup, ErrorOccurrence
from app.models.repository import Repository
from app.models.user import User
from app.schemas.triage import ErrorGroupDetailOut, ErrorGroupOut

router = APIRouter(prefix="/api/errors", tags=["Error Groups"])


class ErrorStatusUpdate(BaseModel):
    status: str  # new, recurring, resolved


@router.get("", response_model=List[ErrorGroupOut])
def list_error_groups(
    repository_id: Optional[int] = Query(None),
    category: Optional[str] = Query(None),
    severity: Optional[str] = Query(None),
    group_status: Optional[str] = Query(None, alias="status"),
    date_from: Optional[datetime] = Query(None),
    date_to: Optional[datetime] = Query(None),
    search: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = (
        db.query(ErrorGroup)
        .join(Repository)
        .filter(Repository.user_id == current_user.id)
    )
    if repository_id is not None:
        query = query.filter(ErrorGroup.repository_id == repository_id)
    if category:
        query = query.filter(ErrorGroup.category == category)
    if severity:
        query = query.filter(ErrorGroup.severity == severity)
    if group_status:
        query = query.filter(ErrorGroup.status == group_status)
    if date_from:
        query = query.filter(ErrorGroup.last_seen_at >= date_from)
    if date_to:
        query = query.filter(ErrorGroup.last_seen_at <= date_to)
    if search:
        like_term = f"%{search.strip()}%"
        query = query.filter(
            (ErrorGroup.title.ilike(like_term)) | (ErrorGroup.normalized_message.ilike(like_term))
        )

    groups = query.order_by(ErrorGroup.occurrence_count.desc(), ErrorGroup.last_seen_at.desc()).all()
    return [serialize_error_group(g) for g in groups]


@router.get("/{group_id}", response_model=ErrorGroupDetailOut)
def get_error_group_detail(
    group_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    group = (
        db.query(ErrorGroup)
        .join(Repository)
        .filter(ErrorGroup.id == group_id, Repository.user_id == current_user.id)
        .first()
    )
    if not group:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Error group not found.")

    occs = (
        db.query(ErrorOccurrence)
        .filter(ErrorOccurrence.error_group_id == group.id)
        .order_by(ErrorOccurrence.occurred_at.desc())
        .all()
    )
    base = serialize_error_group(group)
    return ErrorGroupDetailOut(
        **base.model_dump(),
        occurrences=[serialize_occurrence(o) for o in occs],
    )


@router.patch("/{group_id}/status", response_model=ErrorGroupOut)
def update_error_group_status(
    group_id: int,
    payload: ErrorStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.status not in ("new", "recurring", "resolved"):
        raise HTTPException(status_code=400, detail="Invalid status.")
    group = (
        db.query(ErrorGroup)
        .join(Repository)
        .filter(ErrorGroup.id == group_id, Repository.user_id == current_user.id)
        .first()
    )
    if not group:
        raise HTTPException(status_code=404, detail="Error group not found.")
    group.status = payload.status
    db.commit()
    db.refresh(group)
    return serialize_error_group(group)
