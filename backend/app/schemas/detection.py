"""Pydantic schemas for detection API."""

from pydantic import BaseModel, HttpUrl
from typing import Optional, Dict, Any
from datetime import datetime


class URLAnalysisRequest(BaseModel):
    url: str


class URLAnalysisResponse(BaseModel):
    url: str
    verdict: str  # safe, suspicious, phishing
    risk_score: float
    confidence: float
    features: Dict[str, Any]
    explanation: str


class QRAnalysisRequest(BaseModel):
    image_url: Optional[str] = None
    decoded_url: Optional[str] = None


class QRAnalysisResponse(BaseModel):
    decoded_url: Optional[str]
    verdict: str
    risk_score: float
    qr_heuristics: Dict[str, Any]


class QRDecodeRequest(BaseModel):
    imageBase64: str


class QRDecodeResponse(BaseModel):
    decoded_url: Optional[str] = None
    success: bool = False


class QRHistoryEntry(BaseModel):
    url: Optional[str] = None
    module: str = "qr"
    verdict: str = "safe"
    risk_score: float = 0.0
    confidence: float = 0.0


class EmailAnalysisRequest(BaseModel):
    image_url: Optional[str] = None
    text: Optional[str] = None


class EmailAnalysisResponse(BaseModel):
    extracted_text: str
    detected_urls: list[str]
    detected_logos: list[dict]
    verdict: str
    risk_score: float
    urgency_indicators: list[str]


class DetectionResponse(BaseModel):
    id: int
    url: Optional[str]
    module: str
    verdict: str
    risk_score: float
    confidence: float
    created_at: datetime

    class Config:
        from_attributes = True