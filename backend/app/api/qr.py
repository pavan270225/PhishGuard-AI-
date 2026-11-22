"""QR Scanner API routes — real implementation (Phase 3).

Decodes QR codes from images using OpenCV's QRCodeDetector, then scores any
decoded URL through the URL phishing model. Accepts either an already-decoded
payload or a URL to a QR-code image which is downloaded and decoded.
"""

import cv2
import numpy as np
import requests
from fastapi import APIRouter, HTTPException

from app.core.config import settings
from app.schemas.detection import QRAnalysisRequest, QRAnalysisResponse
from app.ml.url_model import url_model

router = APIRouter()

# Single reusable detector instance
_qr_detector = cv2.QRCodeDetector()


def _fetch_image(image_url: str) -> np.ndarray:
    """Download an image from a URL and return it as an OpenCV BGR array."""
    try:
        response = requests.get(image_url, timeout=20)
        response.raise_for_status()
        buffer = np.frombuffer(response.content, dtype=np.uint8)
        image = cv2.imdecode(buffer, cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError("OpenCV could not decode the image content")
        return image
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not fetch image: {exc}")


def _decode_qr(image: np.ndarray) -> str:
    """Return the decoded payload of the first QR code found in `image`."""
    data, _points, _straight = _qr_detector.detectAndDecode(image)
    return data or ""


def _verdict_from_probability(probability: float) -> str:
    if probability >= settings.RISK_THRESHOLD_PHISHING:
        return "phishing"
    if probability >= settings.RISK_THRESHOLD_SUSPICIOUS:
        return "suspicious"
    return "safe"


@router.post("/analyze", response_model=QRAnalysisResponse)
async def analyze_qr(request: QRAnalysisRequest):
    """Analyze a QR code for phishing risk.

    Provide either ``decoded_url`` (an already-decoded payload) or
    ``image_url`` (a link to a QR-code image, which is downloaded and decoded).
    """
    decoded_url = request.decoded_url

    if not decoded_url:
        if not request.image_url:
            raise HTTPException(
                status_code=400,
                detail="Provide either 'decoded_url' or 'image_url'",
            )
        image = _fetch_image(request.image_url)
        decoded_url = _decode_qr(image)
        if not decoded_url:
            return QRAnalysisResponse(
                decoded_url=None,
                verdict="safe",
                risk_score=0.0,
                qr_heuristics={"qr_found": False, "source": "image_url"},
            )

    # Score the decoded URL through the phishing model
    _prediction, probability, contributions = url_model.predict(decoded_url)
    verdict = _verdict_from_probability(probability)

    top_features = dict(
        sorted(contributions.items(), key=lambda item: abs(item[1]), reverse=True)[:5]
    )

    heuristics = {
        "qr_found": True,
        "source": "image_url" if request.image_url else "direct",
        "ml_prediction": _prediction,
        "top_features": top_features,
    }

    return QRAnalysisResponse(
        decoded_url=decoded_url,
        verdict=verdict,
        risk_score=round(probability, 4),
        qr_heuristics=heuristics,
    )


@router.get("/health")
async def qr_health():
    return {"module": "qr-scanner", "status": "ready", "opencv": cv2.__version__}
