"""Email Screenshot Analyzer API routes — real implementation (Phase 4).

Extracts text from an email screenshot via OCR (pytesseract/tesseract), then
scans the extracted text for URLs, brand/logo impersonation, and urgency
indicators to assess phishing risk. Falls back gracefully when the tesseract
binary is not installed, and also accepts raw ``text`` for direct analysis.
"""

import re
from io import BytesIO

import pytesseract
import requests
from fastapi import APIRouter, HTTPException, Depends
from PIL import Image

from app.core.config import settings
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.detection import EmailAnalysisRequest, EmailAnalysisResponse
from app.ml.url_model import url_model

router = APIRouter()

URGENCY_KEYWORDS = [
    'urgent', 'immediately', 'suspend', 'suspended', 'verify now', 'verify',
    'account', 'login', 'signin', 'security', 'alert', 'within 24 hours',
    'act now', 'limited time', 'expire', 'expired', 'locked', 'unlock',
    'unusual activity', 'confirm your identity', 'payment', 'invoice',
]

BRAND_NAMES = [
    'paypal', 'apple', 'amazon', 'microsoft', 'google', 'facebook',
    'netflix', 'dropbox', 'linkedin', 'instagram', 'twitter', 'chase',
    'wellsfargo', 'citibank', 'hsbc', 'barclays', 'sbi', 'hdfc', 'icici',
    'axisbank', 'kotak', 'bofa', 'usbank',
]

URL_PATTERN = re.compile(
    r'https?://[^\s<>"\'()\[\]{}]+|www\.[^\s<>"\'()\[\]{}]+'
)


def _fetch_image(image_url: str) -> Image.Image:
    """Download an image from a URL and return a PIL RGB image."""
    try:
        response = requests.get(image_url, timeout=20)
        response.raise_for_status()
        return Image.open(BytesIO(response.content)).convert('RGB')
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not fetch image: {exc}")


def _ocr_image(image: Image.Image) -> str:
    """Run OCR via pytesseract. Returns '' if tesseract is unavailable."""
    try:
        return pytesseract.image_to_string(image) or ''
    except Exception:
        return ''


def _extract_urls(text: str):
    return URL_PATTERN.findall(text)


def _detect_logos(text: str):
    text_lower = text.lower()
    found = []
    for brand in BRAND_NAMES:
        if re.search(r'\b' + re.escape(brand) + r'\b', text_lower):
            found.append({'name': brand, 'confidence': 0.6})
    return found


def _urgency_indicators(text: str):
    text_lower = text.lower()
    return [kw for kw in URGENCY_KEYWORDS if kw in text_lower]


def _score(text: str, urls):
    """Compute verdict and risk score from extracted text and URLs."""
    risk = 0.0
    indicators = _urgency_indicators(text)
    risk += 0.15 * min(len(indicators), 3)

    for u in urls:
        try:
            _pred, proba, _contrib = url_model.predict(u)
            risk = max(risk, proba)
        except Exception:
            pass

    if indicators:
        risk = min(risk + 0.1, 1.0)

    if risk >= settings.RISK_THRESHOLD_PHISHING:
        verdict = 'phishing'
    elif risk >= settings.RISK_THRESHOLD_SUSPICIOUS:
        verdict = 'suspicious'
    else:
        verdict = 'safe'

    return verdict, round(min(risk, 1.0), 4)


@router.post("/analyze", response_model=EmailAnalysisResponse)
async def analyze_email(request: EmailAnalysisRequest, current_user: User = Depends(get_current_user)):
    """Analyze an email (screenshot or raw text) for phishing indicators."""
    extracted_text = ''

    if request.image_url:
        image = _fetch_image(request.image_url)
        extracted_text = _ocr_image(image)
    elif request.text:
        extracted_text = request.text
    else:
        raise HTTPException(
            status_code=400,
            detail="Provide either 'image_url' or 'text'",
        )

    detected_urls = _extract_urls(extracted_text)
    detected_logos = _detect_logos(extracted_text)
    urgency_indicators = _urgency_indicators(extracted_text)

    verdict, risk_score = _score(extracted_text, detected_urls)

    return EmailAnalysisResponse(
        extracted_text=extracted_text,
        detected_urls=detected_urls,
        detected_logos=detected_logos,
        verdict=verdict,
        risk_score=risk_score,
        urgency_indicators=urgency_indicators,
    )


@router.get("/health")
async def email_health():
    try:
        pytesseract.get_tesseract_version()
        ocr = "available"
    except Exception:
        ocr = "unavailable (install tesseract-ocr)"
    return {"module": "email-analyzer", "status": "ready", "ocr": ocr}
