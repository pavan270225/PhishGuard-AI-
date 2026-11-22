"""Database models for Indicators of Compromise (IOCs)."""

from sqlalchemy import Column, Integer, String, DateTime, Text
from sqlalchemy.sql import func
from app.database import Base


class IOC(Base):
    """Store indicators of compromise for incident response."""

    __tablename__ = "iocs"

    id = Column(Integer, primary_key=True, index=True)
    indicator_type = Column(String, nullable=False)  # url, domain, ip, hash
    indicator_value = Column(String, nullable=False, index=True)
    threat_type = Column(String, nullable=False)  # phishing, quishing, malware
    source = Column(String, nullable=True)  # phishtank, virustotal, user-reported
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())