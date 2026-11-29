"""
PhishGuard AI - FastAPI Backend
Provides QR decoding (pyzbar) and heuristic analysis for the Chrome Extension
"""

import base64
import hmac
import io
import logging
import os
import sqlite3
import time
from contextlib import contextmanager
from typing import Optional, List
from urllib.parse import urlparse

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile, Header, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, HttpUrl, Field
from pyzbar.pyzbar import decode as pyzbar_decode, ZBarSymbol
from PIL import Image
import httpx

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Import shared modules
from shared.heuristics import (
    KNOWN_SHORTENERS,
    SUSPICIOUS_TLDS,
    BRAND_KEYWORDS,
    OFFICIAL_DOMAINS,
    calculate_entropy,
    has_mixed_scripts,
    is_official_domain,
    analyze_url_heuristics,
    follow_redirects,
)
from shared.auth import API_KEY, require_auth

# Import email analyzer router (after shared imports to avoid circular import)
from email_analyzer import router as email_analyzer_router

# Import ML inference (optional - model files may not exist)
# ML_AVAILABLE and model_server are initialized at startup

EXTENSION_ID = os.getenv("EXTENSION_ID", "")  # Set to your extension ID in production

# Database configuration
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./phishguard_history.db")
DB_PATH = DATABASE_URL.replace("sqlite:///", "")

# Database initialization
@contextmanager
def get_db():
    """Get database connection with row factory"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


def init_db():
    """Initialize database tables"""
    with get_db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS scan_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scan_id TEXT UNIQUE NOT NULL,
                url TEXT NOT NULL,
                raw_text TEXT,
                verdict TEXT NOT NULL,
                risk_score INTEGER NOT NULL,
                flags TEXT NOT NULL,  -- JSON string
                source TEXT NOT NULL,  -- 'camera', 'upload', 'paste'
                timestamp INTEGER NOT NULL,
                created_at REAL DEFAULT (strftime('%s', 'now'))
            )
        """)
        conn.execute("""
            CREATE INDEX IF NOT EXISTS idx_scan_history_timestamp
            ON scan_history(timestamp DESC)
        """)
        conn.commit()


# Initialize database on startup
init_db()

app = FastAPI(
    title="PhishGuard AI Backend",
    description="QR Code Decoding and Threat Analysis API",
    version="1.0.0"
)

# CORS for extension - restrict to specific extension ID in production
allowed_origins = ["http://localhost:*", "https://localhost:*"]
if EXTENSION_ID:
    allowed_origins.insert(0, f"chrome-extension://{EXTENSION_ID}")
else:
    # Dev mode: allow any extension (but log warning)
    allowed_origins.insert(0, "chrome-extension://*")
    logger.warning("EXTENSION_ID not set - allowing all chrome-extension origins (dev mode only)")

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include email analyzer router
app.include_router(email_analyzer_router)

# ML Model Server singleton (loaded at startup)
model_server = None
ML_AVAILABLE = False

@app.on_event("startup")
async def startup():
    global model_server, ML_AVAILABLE
    try:
        from inference import ModelServer
        import os
        model_dir = os.getenv('MODEL_DIR', 'models/url_classifier')
        model_server = ModelServer(model_dir)
        ML_AVAILABLE = True
        logger.info("ML ModelServer loaded at startup")
    except Exception as e:
        logger.warning(f"ML ModelServer failed to load: {e}")
        ML_AVAILABLE = False


# ============================================
# Authentication
# ============================================

async def verify_api_key(x_api_key: str = Header(None)) -> str:
    """Verify API key from header (constant-time comparison)."""
    if not x_api_key or not hmac.compare_digest(x_api_key, API_KEY):
        raise HTTPException(status_code=401, detail="Invalid or missing API key")
    return x_api_key


def require_auth(api_key: str = Depends(verify_api_key)) -> str:
    """Dependency that requires valid API key."""
    return api_key

# ============================================
# Pydantic Models
# ============================================

# Max 5MB base64 (approx 3.7MB binary)
MAX_BASE64_LENGTH = 5_000_000
MAX_URL_LENGTH = 2048

class DecodeRequest(BaseModel):
    imageBase64: str = Field(..., max_length=MAX_BASE64_LENGTH)
    tryHarder: bool = False
    formats: Optional[List[str]] = None

class DecodeResponse(BaseModel):
    success: bool
    data: Optional[dict] = None
    error: Optional[str] = None

class AnalyzeRequest(BaseModel):
    url: str = Field(..., max_length=MAX_URL_LENGTH)
    followRedirects: bool = True
    maxRedirects: int = Field(default=10, le=20)

class HeuristicFlag(BaseModel):
    type: str
    severity: str
    message: str
    details: Optional[dict] = None
    evidence: Optional[str] = None

class AnalyzeResponse(BaseModel):
    success: bool
    data: Optional[dict] = None
    error: Optional[str] = None

class QRHeuristicResult(BaseModel):
    flags: List[HeuristicFlag]
    riskScore: int
    verdict: str
    summary: str

# ============================================
# Utility Functions
# ============================================

def base64_to_image(base64_str: str) -> Image.Image:
    """Convert base64 string to PIL Image"""
    # Remove data URL prefix if present
    if ',' in base64_str:
        base64_str = base64_str.split(',')[1]

    image_data = base64.b64decode(base64_str)
    return Image.open(io.BytesIO(image_data))

def image_to_opencv(pil_image: Image.Image) -> np.ndarray:
    """Convert PIL Image to OpenCV format"""
    # Convert to RGB if needed
    if pil_image.mode != 'RGB':
        pil_image = pil_image.convert('RGB')
    return cv2.cvtColor(np.array(pil_image), cv2.COLOR_RGB2BGR)

def decode_qr_opencv(image: np.ndarray, try_harder: bool = False) -> List[dict]:
    """Decode QR codes using pyzbar"""
    results = []

    # Try multiple preprocessing approaches for better detection
    images_to_try = [image]

    if try_harder:
        # Add grayscale
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        images_to_try.append(gray)

        # Add thresholded
        _, thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        images_to_try.append(thresh)

        # Add inverted
        inverted = cv2.bitwise_not(gray)
        images_to_try.append(inverted)

        # Add dilated/eroded
        kernel = np.ones((3,3), np.uint8)
        dilated = cv2.dilate(gray, kernel, iterations=1)
        eroded = cv2.erode(gray, kernel, iterations=1)
        images_to_try.extend([dilated, eroded])

    for img in images_to_try:
        decoded = pyzbar_decode(img, symbols=[ZBarSymbol.QRCODE])
        for d in decoded:
            # Get bounding box points
            points = d.polygon
            if len(points) >= 4:
                bbox = {
                    "topLeft": {"x": points[0].x, "y": points[0].y},
                    "topRight": {"x": points[1].x, "y": points[1].y},
                    "bottomRight": {"x": points[2].x, "y": points[2].y},
                    "bottomLeft": {"x": points[3].x, "y": points[3].y},
                }
            else:
                # Fallback from rect
                r = d.rect
                bbox = {
                    "topLeft": {"x": r.left, "y": r.top},
                    "topRight": {"x": r.left + r.width, "y": r.top},
                    "bottomRight": {"x": r.left + r.width, "y": r.top + r.height},
                    "bottomLeft": {"x": r.left, "y": r.top + r.height},
                }

            results.append({
                "rawText": d.data.decode('utf-8', errors='ignore'),
                "format": d.type,
                "boundingBox": bbox,
            })

    # Deduplicate by rawText
    seen = set()
    unique = []
    for r in results:
        if r["rawText"] not in seen:
            seen.add(r["rawText"])
            unique.append(r)

    return unique

# ============================================
# API Endpoints
# ============================================

@app.get("/health")
async def health_check():
    return {"status": "healthy", "service": "phishguard-backend"}

@app.post("/qr/decode", response_model=DecodeResponse)
async def decode_qr(request: DecodeRequest, api_key: str = Depends(require_auth)):
    """Decode QR code from base64 image"""
    try:
        # Convert base64 to image
        pil_image = base64_to_image(request.imageBase64)
        cv_image = image_to_opencv(pil_image)

        # Decode
        results = decode_qr_opencv(cv_image, request.tryHarder)

        if not results:
            return DecodeResponse(success=False, error="No QR code found in image")

        # Return first result
        result = results[0]
        return DecodeResponse(success=True, data=result)

    except Exception as e:
        logger.error(f"Decode error: {e}")
        return DecodeResponse(success=False, error=str(e))

@app.post("/qr/decode/file", response_model=DecodeResponse)
async def decode_qr_file(file: UploadFile = File(...), try_harder: bool = Form(False), api_key: str = Depends(require_auth)):
    """Decode QR code from uploaded file"""
    try:
        # Limit file size to 10MB
        contents = await file.read()
        if len(contents) > 10 * 1024 * 1024:
            return DecodeResponse(success=False, error="File size exceeds 10MB limit")

        pil_image = Image.open(io.BytesIO(contents))
        cv_image = image_to_opencv(pil_image)

        results = decode_qr_opencv(cv_image, try_harder)

        if not results:
            return DecodeResponse(success=False, error="No QR code found in image")

        return DecodeResponse(success=True, data=results[0])

    except Exception as e:
        logger.error(f"File decode error: {e}")
        return DecodeResponse(success=False, error=str(e))

@app.post("/qr/analyze", response_model=AnalyzeResponse)
async def analyze_qr(request: AnalyzeRequest, api_key: str = Depends(require_auth)):
    """Analyze URL for threats"""
    try:
        # Follow redirects if requested
        final_url = request.url
        redirect_info = None

        if request.followRedirects:
            redirect_info = await follow_redirects(request.url, request.maxRedirects)
            final_url = redirect_info["finalUrl"]

            # If redirects found, add redirect chain flag
            if redirect_info["hopCount"] > 0:
                pass  # Will be included in heuristic analysis

        # Analyze final URL
        heuristic_result = analyze_url_heuristics(final_url)

        # Add redirect chain info if present
        if redirect_info and redirect_info["hopCount"] > 0:
            if redirect_info["loopDetected"]:
                heuristic_result.flags.insert(0, HeuristicFlag(
                    type="redirect_chain", severity="critical",
                    message="Redirect loop detected",
                    evidence=request.url,
                    details=redirect_info
                ))
            elif redirect_info["hopCount"] > 5:
                heuristic_result.flags.insert(0, HeuristicFlag(
                    type="redirect_chain", severity="high",
                    message=f"Excessive redirects ({redirect_info['hopCount']} hops)",
                    evidence=request.url,
                    details=redirect_info
                ))
            elif redirect_info["hopCount"] > 2:
                heuristic_result.flags.insert(0, HeuristicFlag(
                    type="redirect_chain", severity="medium",
                    message=f"Multiple redirects ({redirect_info['hopCount']} hops)",
                    evidence=request.url,
                    details=redirect_info
                ))

        return AnalyzeResponse(success=True, data=heuristic_result.model_dump())

    except Exception as e:
        logger.error(f"Analyze error: {e}")
        return AnalyzeResponse(success=False, error=str(e))

@app.get("/qr/history")
async def get_history(limit: int = 50, api_key: str = Depends(require_auth)):
    """Get scan history from database"""
    with get_db() as conn:
        cursor = conn.execute(
            "SELECT scan_id, url, raw_text, verdict, risk_score, flags, source, timestamp FROM scan_history ORDER BY timestamp DESC LIMIT ?",
            (limit,)
        )
        rows = cursor.fetchall()
        entries = []
        for row in rows:
            import json
            entries.append({
                "scanId": row["scan_id"],
                "url": row["url"],
                "rawText": row["raw_text"],
                "verdict": row["verdict"],
                "riskScore": row["risk_score"],
                "flags": json.loads(row["flags"]),
                "source": row["source"],
                "timestamp": row["timestamp"],
            })
        return {"entries": entries}


@app.post("/qr/history/sync")
async def sync_history(entries: List[dict], api_key: str = Depends(require_auth)):
    """Sync history from extension to database"""
    import json
    import uuid
    synced = 0
    with get_db() as conn:
        for entry in entries:
            try:
                scan_id = entry.get("scanId") or str(uuid.uuid4())
                conn.execute(
                    """INSERT OR REPLACE INTO scan_history
                       (scan_id, url, raw_text, verdict, risk_score, flags, source, timestamp)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        scan_id,
                        entry.get("url", ""),
                        entry.get("rawText", entry.get("url", "")),
                        entry.get("verdict", "safe"),
                        entry.get("riskScore", 0),
                        json.dumps(entry.get("flags", [])),
                        entry.get("source", "extension"),
                        entry.get("timestamp", int(time.time() * 1000)),
                    )
                )
                synced += 1
            except Exception as e:
                logger.warning(f"Failed to sync history entry: {e}")
        conn.commit()
    return {"success": True, "synced": synced}

# ============================================
# Module 1 Integration Endpoint (URL Analyzer)
# ============================================

@app.post("/analyze/url")
async def analyze_url_module1(url: str = Form(...), api_key: str = Depends(require_auth)):
    """Module 1 URL Analysis endpoint with ML model integration"""
    try:
        heuristic_result = analyze_url_heuristics(url)

        # Try ML inference if available (uses singleton loaded at startup)
        ml_result = None
        if ML_AVAILABLE and model_server:
            try:
                ml_result = model_server.predict(url, explain=True)
            except Exception as e:
                logger.warning(f"ML inference failed: {e}")

        # Combine results
        response = heuristic_result.model_dump()
        if ml_result:
            response['ml_analysis'] = ml_result
            # Update risk score with ML probability if available
            if 'probability' in ml_result:
                ml_risk = int(ml_result['probability'] * 100)
                response['riskScore'] = max(response.get('riskScore', 0), ml_risk)
                response['verdict'] = 'phishing' if ml_result['prediction'] == 'phishing' else response['verdict']

        return response
    except Exception as e:
        logger.error(f"URL analysis error: {e}")
        return {"error": str(e), "success": False}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)