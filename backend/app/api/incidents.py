"""Incident management API routes for Admin Dashboard (RBAC protected)."""

from fastapi import APIRouter, Depends
from app.core.security import require_role
from app.models.user import User
from app.schemas.detection import DetectionResponse

router = APIRouter()


@router.get("/", response_model=list[DetectionResponse])
async def list_detections(
    current_user: User = Depends(require_role(["admin", "manager"])),
):
    """List all detections (admin/manager only)."""
    return []


@router.get("/health")
async def incidents_health():
    return {"module": "incidents", "status": "ready"}
