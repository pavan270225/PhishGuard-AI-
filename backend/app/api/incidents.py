"""Incident management API routes for Admin Dashboard (RBAC protected)."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.core.security import require_role
from app.database import get_db
from app.models.detection import Detection
from app.models.user import User
from app.schemas.detection import DetectionResponse

router = APIRouter()


@router.get("/", response_model=list[DetectionResponse])
async def list_detections(
    current_user: User = Depends(require_role(["admin", "manager"])),
    db: Session = Depends(get_db),
):
    """List all detections (admin/manager only)."""
    detections = db.query(Detection).all()
    return detections


@router.get("/health")
async def incidents_health():
    return {"module": "incidents", "status": "ready"}
