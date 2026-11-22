"""Database models for phishing detections."""

from sqlalchemy import Column, Integer, String, Float, DateTime, Text, Boolean
from sqlalchemy.sql import func
from app.database import Base


class Detection(Base):
    """Store phishing detection results."""

    __tablename__ = "detections"

    id = Column(Integer, primary_key=True, index=True)
    url = Column(String, nullable=True, index=True)
    module = Column(String, nullable=False)  # url, qr, email
    verdict = Column(String, nullable=False)  # safe, suspicious, phishing
    risk_score = Column(Float, nullable=False)
    confidence = Column(Float, nullable=False)
    features = Column(Text, nullable=True)  # JSON string of feature contributions
    source_ip = Column(String, nullable=True)
    user_agent = Column(String, nullable=True)
    is_false_positive = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    def __repr__(self):
        return f"<Detection(id={self.id}, verdict={self.verdict}, score={self.risk_score})>"