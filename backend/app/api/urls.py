"""
URL Analyzer API routes — real implementation.

Endpoints:
    POST /api/urls/analyze   — Analyze a URL for phishing risk
    GET  /api/urls/health    — Module health check
"""

from fastapi import APIRouter, HTTPException, Depends, status
from app.schemas.detection import URLAnalysisRequest, URLAnalysisResponse
from app.ml.url_model import url_model
from app.ml.virustotal import VirusTotalClient
<<<<<<< HEAD
from app.database import SessionLocal
from app.models.detection import Detection
from app.core.security import get_current_user
from app.models.user import User
import json
=======
from shared.heuristics import analyze_url_heuristics
>>>>>>> b6843ed (feat: Email Analyzer UI + ML model integration + E2E tests)

router = APIRouter()
vt_client = VirusTotalClient()


@router.post("/analyze", response_model=URLAnalysisResponse)
async def analyze_url(request: URLAnalysisRequest, current_user: User = Depends(get_current_user)):
    """Analyze a URL for phishing risk with explainable AI."""
    url = request.url.strip()

    if not url:
        raise HTTPException(status_code=400, detail="URL is required")

    # Sanitize: reject null bytes / control characters
    if "\x00" in url or any(ord(c) < 32 for c in url):
        raise HTTPException(status_code=400, detail="URL contains invalid characters")

    # Limit URL length to avoid abuse
    if len(url) > 2048:
        raise HTTPException(status_code=400, detail="URL too long")

    # Ensure URL has scheme
    if not url.startswith(('http://', 'https://')):
        url = 'https://' + url

<<<<<<< HEAD
    # ML prediction
    try:
        prediction, probability, contributions = url_model.predict(url)
    except RuntimeError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="ML model not loaded — train or place models/url_rf.pkl and restart.",
        )
=======
    # ML prediction (if model loaded) or heuristic fallback
    ml_probability = 0.0
    ml_contributions = {}
    if url_model.is_loaded:
        prediction, probability, contributions = url_model.predict(url)
        ml_probability = probability
        ml_contributions = contributions
    else:
        # Fallback to heuristics when ML model not available
        heuristic_result = analyze_url_heuristics(url)
        ml_probability = heuristic_result.riskScore / 100.0
        # Convert heuristic flags to feature contributions format
        for flag in heuristic_result.flags:
            ml_contributions[f"heuristic_{flag.type}"] = 0.1 if flag.severity == "high" else 0.05
>>>>>>> b6843ed (feat: Email Analyzer UI + ML model integration + E2E tests)

    # Determine verdict
    if ml_probability >= 0.7:
        verdict = "phishing"
    elif ml_probability >= 0.4:
        verdict = "suspicious"
    else:
        verdict = "safe"

    # VirusTotal enrichment
    vt_result = {}
    try:
        from tldextract import extract
        ext = extract(url)
        domain = ext.registered_domain or ext.domain
        if domain:
            vt_result = vt_client.get_domain_report(domain)
            # Adjust risk based on VirusTotal
            if vt_result.get('malicious', 0) > 0:
                ml_probability = min(ml_probability + 0.2, 1.0)
                if ml_probability >= 0.7:
                    verdict = "phishing"
    except Exception:
        pass

    # Build explanation from top contributing features
    sorted_contribs = sorted(
        ml_contributions.items(), key=lambda x: abs(x[1]), reverse=True
    )[:8]

    explanation_parts = []
    for feat_name, contrib in sorted_contribs:
        if abs(contrib) > 0.01:
            direction = "increases" if contrib > 0 else "decreases"
            explanation_parts.append(f"{feat_name} {direction} risk")

    explanation = "; ".join(explanation_parts) if explanation_parts else "No significant risk indicators"

    # Save detection to database
    db = SessionLocal()
    try:
        detection = Detection(
            url=url,
            module="url",
            verdict=verdict,
            risk_score=round(probability, 4),
            confidence=round(abs(probability - 0.5) * 2, 4),
            features=json.dumps(dict(sorted_contribs)),
            source_ip=None,
            user_agent=None,
        )
        db.add(detection)
        db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()

    return URLAnalysisResponse(
        url=url,
        verdict=verdict,
        risk_score=round(ml_probability, 4),
        confidence=round(abs(ml_probability - 0.5) * 2, 4),
        features={
            "ml_probability": round(ml_probability, 4),
            "virustotal": vt_result,
            "top_features": dict(sorted_contribs),
        },
        explanation=explanation,
    )


@router.get("/health")
async def urls_health():
    model_status = "loaded" if url_model.is_loaded else "not_loaded"
    return {"module": "url-analyzer", "status": "ready", "model": model_status}