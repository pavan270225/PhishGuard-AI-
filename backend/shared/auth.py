"""
PhishGuard AI - Shared Authentication Module
Single source of truth for API key verification used by all endpoints.
"""
import hmac
import os
from fastapi import Header, HTTPException, Depends

# API Key for authentication (set via environment variable)
API_KEY = os.getenv("API_KEY", "dev-key-change-in-production")


async def verify_api_key(x_api_key: str = Header(None)) -> str:
    """Verify API key from header (constant-time comparison)."""
    if not x_api_key or not hmac.compare_digest(x_api_key, API_KEY):
        raise HTTPException(status_code=401, detail="Invalid or missing API key")
    return x_api_key


def require_auth(api_key: str = Depends(verify_api_key)) -> str:
    """Dependency that requires valid API key."""
    return api_key