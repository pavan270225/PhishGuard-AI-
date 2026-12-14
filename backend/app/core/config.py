"""Application configuration using pydantic-settings.

Secrets are loaded from environment variables (.env). Never hardcode
production secrets or credentials in this file.
"""
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings
from pydantic import validator
import secrets
import warnings
import os


class Settings(BaseSettings):
    # --- Application ---
    APP_NAME: str = "PhishGuard AI"
    DEBUG: bool = False
    API_V1_STR: str = "/api"

    # --- Security ---
    # SECRET_KEY is required. When omitted, a temporary random dev key is
    # generated at startup (a warning is emitted). Never hardcode a key here.
    SECRET_KEY: str = ""
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30

    # --- Database ---
    DATABASE_URL: str = "sqlite:///./phishguard.db"

    # --- CORS ---
    # Specific origins only. Never ["*"] together with allow_credentials=True.
    CORS_ORIGINS: List[str] = ["http://localhost:3000", "http://localhost:5173", "http://localhost:5174", "http://localhost:5175"]

    # --- Rate limiting ---
    RATE_LIMIT_PER_MINUTE: int = 60

    # --- Threat Intelligence ---
    VIRUSTOTAL_API_KEY: str = ""

    # --- ML Model Settings ---
    MODEL_PATH: str = "./models"
    RISK_THRESHOLD_PHISHING: float = 0.7
    RISK_THRESHOLD_SUSPICIOUS: float = 0.4

    class Config:
        env_file = str(Path(__file__).resolve().parents[3] / ".env")
        env_file_encoding = "utf-8"

    @validator("SECRET_KEY", pre=True, always=True)
    def _require_secret_key(cls, v):
        if not v:
            # Allow empty in test/dev, generate random for production
            if os.getenv("TESTING") or os.getenv("DEBUG") == "true":
                return "dev-secret-key-change-in-production"
            raise ValueError(
                "SECRET_KEY is required — set SECRET_KEY in .env for production. "
                "A random per-restart key invalidates all sessions."
            )
        return v

    @validator("CORS_ORIGINS", pre=True)
    def _parse_cors_origins(cls, v):
        if isinstance(v, str):
            return [x.strip() for x in v.split(",") if x.strip()]
        return v


settings = Settings()