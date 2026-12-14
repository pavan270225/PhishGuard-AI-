"""PhishGuard AI - Main FastAPI Application (security-hardened)."""

import time
from collections import defaultdict
from typing import Callable

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.api import auth, urls, qr, email, incidents
from app.core.config import settings
from app.ml.url_model import url_model


app = FastAPI(
    title="PhishGuard AI",
    description="GenAI-based Phishing & QR Threat Detection System",
    version="1.0.0",
)

# --- CORS (restricted origins; never wildcard + credentials together) ---
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
)


# --- Security headers middleware ---
class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: Callable):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = (
            "geolocation=(), microphone=(), camera=(), payment=()"
        )
        response.headers["Content-Security-Policy"] = "default-src 'self';"
        return response


app.add_middleware(SecurityHeadersMiddleware)


# --- Rate limiting middleware (in-memory, per-IP) ---
# NOTE: This is in-memory and does NOT work across multiple worker processes.
# For production multi-worker deployments, replace with Redis-backed rate limiting.
EXEMPT_PATHS = {"/health", "/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"}


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, calls: int = 60, period: int = 60):
        super().__init__(app)
        self.calls = calls
        self.period = period
        self.clients = defaultdict(list)

    async def dispatch(self, request: Request, call_next: Callable):
        if request.url.path in EXEMPT_PATHS:
            return await call_next(request)
        key = request.client.host if request.client else "unknown"
        now = time.time()
        window = self.clients[key]
        self.clients[key] = [t for t in window if now - t < self.period]
        if len(self.clients[key]) >= self.calls:
            return JSONResponse(
                status_code=429, content={"detail": "Rate limit exceeded"}
            )
        self.clients[key].append(now)
        return await call_next(request)


app.add_middleware(RateLimitMiddleware, calls=settings.RATE_LIMIT_PER_MINUTE, period=60)


# --- Health check ---
@app.get("/health")
async def health_check():
    return {"status": "healthy", "service": "phishguard-ai"}


# --- Root endpoint ---
@app.get("/")
async def root():
    return {
        "message": "PhishGuard AI API",
        "version": "1.0.0",
        "modules": ["url-analyzer", "qr-scanner", "email-analyzer", "admin-dashboard"],
    }


# --- Startup: load ML model ---
@app.on_event("startup")
async def startup_load_model():
    url_model.load()


# --- Include API routers ---
app.include_router(auth.router, prefix="/api/auth", tags=["Authentication"])
app.include_router(urls.router, prefix="/api/urls", tags=["URL Analyzer"])
app.include_router(qr.router, prefix="/api/qr", tags=["QR Scanner"])
app.include_router(email.router, prefix="/api/email", tags=["Email Analyzer"])
app.include_router(incidents.router, prefix="/api/incidents", tags=["Incidents"])


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
