"""
PhishGuard AI - Email Analyzer Backend
FastAPI endpoints for email screenshot analysis (OCR + Logo Detection + Heuristics)
"""

import base64
import io
import logging
import re
import uuid
from typing import List, Optional, Dict, Any

import cv2
import numpy as np
from fastapi import APIRouter, File, Form, HTTPException, UploadFile, Depends
from fastapi.responses import JSONResponse
from PIL import Image
import pytesseract
from pytesseract import Output

from shared.heuristics import (
    KNOWN_SHORTENERS,
    BRAND_KEYWORDS,
    OFFICIAL_DOMAINS,
    is_official_domain,
    analyze_url_heuristics,
)
from shared.auth import require_auth

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/email-analyzer", tags=["email-analyzer"])

# ============================================
# Pydantic Models
# ============================================

from pydantic import BaseModel

class EmailAnalyzeRequest(BaseModel):
    imageBase64: str
    config: Optional[Dict[str, Any]] = None

class BoundingBox(BaseModel):
    x: int
    y: int
    width: int
    height: int
    confidence: float = 1.0
    className: str = ""
    classId: int = -1

class OCRWord(BaseModel):
    text: str
    confidence: float
    bbox: BoundingBox

class OCRResult(BaseModel):
    text: str
    confidence: float
    bbox: BoundingBox
    words: List[OCRWord]

class LogoDetection(BaseModel):
    bbox: BoundingBox
    brandName: str
    similarityScore: float
    isOfficial: bool
    referenceImage: Optional[str] = None

class HeuristicFlag(BaseModel):
    type: str
    severity: str
    message: str
    evidence: str

class URLExtraction(BaseModel):
    url: str
    bbox: BoundingBox
    context: str
    heuristicFlags: List[HeuristicFlag]

class UrgencyCue(BaseModel):
    text: str
    bbox: BoundingBox
    type: str
    confidence: float

class EmailAnalysisResponse(BaseModel):
    id: str
    timestamp: int
    imageWidth: int
    imageHeight: int
    ocrResults: List[OCRResult]
    logoDetections: List[LogoDetection]
    urlExtractions: List[URLExtraction]
    urgencyCues: List[UrgencyCue]
    overallVerdict: str
    riskScore: int
    summary: str

# ============================================
# Helper Functions
# ============================================

def base64_to_image(base64_str: str) -> Image.Image:
    if ',' in base64_str:
        base64_str = base64_str.split(',')[1]
    image_data = base64.b64decode(base64_str)
    return Image.open(io.BytesIO(image_data))

def image_to_opencv(pil_image: Image.Image) -> np.ndarray:
    if pil_image.mode != 'RGB':
        pil_image = pil_image.convert('RGB')
    return cv2.cvtColor(np.array(pil_image), cv2.COLOR_RGB2BGR)

def draw_detection_boxes(image: np.ndarray, boxes: List[BoundingBox], color: tuple = (0, 0, 255)) -> np.ndarray:
    """Draw bounding boxes on image for visualization"""
    result = image.copy()
    for box in boxes:
        x, y, w, h = int(box.x), int(box.y), int(box.width), int(box.height)
        cv2.rectangle(result, (x, y), (x + w, y + h), color, 2)
        if box.className:
            label = f"{box.className} {box.confidence:.2f}"
            cv2.putText(result, label, (x, y - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 1)
    return result

def extract_urls_from_text(text: str) -> List[Dict]:
    """Extract URLs with context from text"""
    url_pattern = re.compile(r'https?://[^\s<>"{}|\\^`\[\]]+')
    urls = []
    for match in url_pattern.finditer(text):
        urls.append({
            'url': match.group(),
            'start': match.start(),
            'end': match.end(),
            'context': text[max(0, match.start()-50):match.end()+50]
        })
    return urls

def analyze_text_heuristics(text: str) -> List[HeuristicFlag]:
    """Analyze text for phishing indicators"""
    flags = []
    lower_text = text.lower()

    # Extract URLs
    url_pattern = re.compile(r'https?://[^\s<>"{}|\\^`\[\]]+')
    urls = url_pattern.findall(text)

    for url in urls:
        try:
            from urllib.parse import urlparse
            parsed = urlparse(url)
            hostname = parsed.hostname.lower() if parsed.hostname else ""

            # Shortener
            if hostname in KNOWN_SHORTENERS:
                flags.append(HeuristicFlag(
                    type="url_shortener",
                    severity="high",
                    message=f"URL uses known shortener: {hostname}",
                    evidence=hostname
                ))

            # IP literal
            if hostname and re.match(r'^\d{1,3}(\.\d{1,3}){3}$', hostname):
                flags.append(HeuristicFlag(
                    type="ip_literal",
                    severity="high",
                    message="URL uses IP address instead of domain",
                    evidence=hostname
                ))

            # Brand impersonation
            for brand in BRAND_KEYWORDS:
                if brand in hostname and not is_official_domain(hostname, brand):
                    flags.append(HeuristicFlag(
                        type="brand_impersonation",
                        severity="high",
                        message=f"Brand keyword in subdomain: {brand}",
                        evidence=brand
                    ))

            # Urgency patterns
            urgency_patterns = {
                'urgency': ['urgent', 'immediately', 'asap', 'right now', 'hurry', 'act now', 'last chance', 'final notice'],
                'threat': ['suspended', 'closed', 'terminated', 'blocked', 'locked', 'compromised', 'unauthorized', 'breach', 'legal action'],
                'reward': ['refund', 'reward', 'bonus', 'gift', 'prize', 'won', 'winner', 'congratulations', 'claim', 'free', 'credit'],
                'authority': ['security team', 'support team', 'admin', 'official', 'verified', 'compliance', 'audit'],
                'scarcity': ['limited', 'only', 'few left', 'running out', 'exclusive', 'while supplies last'],
            }

            for utype, patterns in urgency_patterns.items():
                for pattern in patterns:
                    if pattern in lower_text:
                        flags.append(HeuristicFlag(
                            type=f"urgency_{utype}",
                            severity='critical' if utype == 'threat' else 'high' if utype == 'urgency' else 'medium',
                            message=f"{utype.capitalize()} language detected: '{pattern}'",
                            evidence=pattern
                        ))
                        break

        except Exception:
            pass

    # Credential harvesting
    credential_keywords = ['password', 'passwd', 'pwd', 'username', 'user id', 'ssn', 'social security', 'date of birth', 'dob', 'cvv', 'pin', 'otp', 'verification code', 'security question']
    for kw in credential_keywords:
        if kw in lower_text:
            flags.append(HeuristicFlag(
                type="credential_harvesting",
                severity="high",
                message=f"Credential harvesting keyword: '{kw}'",
                evidence=kw
            ))
            break

    return flags

# is_official_domain imported from shared.heuristics

def detect_urgency_cues(ocr_results: List[OCRResult]) -> List[UrgencyCue]:
    """Detect urgency cues from OCR results with bounding boxes"""
    cues = []
    urgency_patterns = {
        'urgency': ['urgent', 'immediately', 'asap', 'right now', 'hurry', 'act now', 'last chance', 'final notice'],
        'threat': ['suspended', 'closed', 'terminated', 'blocked', 'locked', 'compromised', 'unauthorized', 'breach', 'legal action'],
        'reward': ['refund', 'reward', 'bonus', 'gift', 'prize', 'won', 'winner', 'congratulations', 'claim', 'free', 'credit'],
        'authority': ['security team', 'support team', 'admin', 'official', 'verified', 'compliance', 'audit'],
        'scarcity': ['limited', 'only', 'few left', 'running out', 'exclusive', 'while supplies last'],
    }

    for ocr in ocr_results:
        for word in ocr.words:
            word_lower = word.text.lower()
            for utype, patterns in urgency_patterns.items():
                for pattern in patterns:
                    if pattern in word_lower:
                        cues.append(UrgencyCue(
                            text=word.text,
                            bbox=word.bbox,
                            type=utype,
                            confidence=word.confidence / 100.0
                        ))
                        break
    return cues

# ============================================
# Logo Detection (Placeholder - would use YOLOv8)
# ============================================

def detect_logos(image: np.ndarray) -> List[LogoDetection]:
    """
    Placeholder for logo detection.
    In production, this would use YOLOv8 model.
    For now, returns empty list.
    """
    # TODO: Implement YOLOv8 inference here
    # model = YOLO('logo_detector.onnx')
    # results = model(image)
    # Convert results to LogoDetection objects
    return []

def compute_visual_similarity(logo_crop: np.ndarray, brand: str) -> float:
    """Compute perceptual hash similarity with reference logo"""
    # TODO: Implement perceptual hashing + Siamese network
    return 0.0

# ============================================
# Annotated Image Generation
# ============================================

def create_annotated_image(
    image: np.ndarray,
    ocr_results: List[OCRResult],
    logo_detections: List[LogoDetection],
    url_extractions: List[URLExtraction],
    urgency_cues: List[UrgencyCue]
) -> str:
    """Create annotated image and return as base64"""
    annotated = image.copy()

    # Draw OCR words (light gray)
    for ocr in ocr_results:
        for word in ocr.words:
            x, y, w, h = int(word.bbox.x), int(word.bbox.y), int(word.bbox.width), int(word.bbox.height)
            cv2.rectangle(annotated, (x, y), (x + w, y + h), (128, 128, 128), 1)

    # Draw logos (green for official, red for suspicious)
    for logo in logo_detections:
        x, y, w, h = int(logo.bbox.x), int(logo.bbox.y), int(logo.bbox.width), int(logo.bbox.height)
        color = (0, 255, 0) if logo.isOfficial else (0, 0, 255)
        cv2.rectangle(annotated, (x, y), (x + w, y + h), color, 3)
        label = f"{logo.brandName} {logo.similarityScore:.0%}"
        cv2.putText(annotated, label, (x, y - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.6, color, 2)

    # Draw URLs (yellow dashed)
    for url_ext in url_extractions:
        x, y, w, h = int(url_ext.bbox.x), int(url_ext.bbox.y), int(url_ext.bbox.width), int(url_ext.bbox.height)
        # Draw dashed rectangle
        for i in range(0, w, 10):
            cv2.line(annotated, (x + i, y), (min(x + i + 5, x + w), y), (0, 255, 255), 2)
            cv2.line(annotated, (x + i, y + h), (min(x + i + 5, x + w), y + h), (0, 255, 255), 2)
        for i in range(0, h, 10):
            cv2.line(annotated, (x, y + i), (x, min(y + i + 5, y + h)), (0, 255, 255), 2)
            cv2.line(annotated, (x + w, y + i), (x + w, min(y + i + 5, y + h)), (0, 255, 255), 2)

    # Draw urgency cues (colored overlay)
    cue_colors = {
        'urgency': (0, 0, 255),
        'threat': (0, 0, 200),
        'reward': (0, 165, 255),
        'authority': (255, 0, 0),
        'scarcity': (139, 0, 255),
    }
    for cue in urgency_cues:
        x, y, w, h = int(cue.bbox.x), int(cue.bbox.y), int(cue.bbox.width), int(cue.bbox.height)
        color = cue_colors.get(cue.type, (0, 0, 255))
        overlay = annotated.copy()
        cv2.rectangle(overlay, (x, y), (x + w, y + h), color, -1)
        cv2.addWeighted(overlay, 0.3, annotated, 0.7, 0, annotated)
        cv2.rectangle(annotated, (x, y), (x + w, y + h), color, 2)

    # Encode to base64
    _, buffer = cv2.imencode('.png', annotated)
    return base64.b64encode(buffer).decode('utf-8')

# ============================================
# API Endpoints
# ============================================

@router.post("/analyze", response_model=EmailAnalysisResponse)
async def analyze_email(file: UploadFile = File(...), config: str = Form("{}"), api_key: str = Depends(require_auth)):
    """Analyze email screenshot from file upload"""
    try:
        import json
        config_dict = json.loads(config) if config else {}

        # Read and process image
        contents = await file.read()
        # Limit file size to 10MB
        if len(contents) > 10 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="File size exceeds 10MB limit")

        pil_image = Image.open(io.BytesIO(contents))
        cv_image = image_to_opencv(pil_image)
        height, width = cv_image.shape[:2]

        # OCR with Tesseract
        logger.info("Running OCR...")
        ocr_data = pytesseract.image_to_data(cv_image, output_type=Output.DICT)

        # Parse OCR results
        ocr_results = []
        n_boxes = len(ocr_data['text'])
        current_block = -1
        block_words = []

        for i in range(n_boxes):
            conf = int(ocr_data['conf'][i]) if ocr_data['conf'][i] != '-1' else 0
            text = ocr_data['text'][i].strip()
            block_num = ocr_data['block_num'][i]

            if conf > 30 and text:  # Confidence threshold
                word_bbox = BoundingBox(
                    x=ocr_data['left'][i],
                    y=ocr_data['top'][i],
                    width=ocr_data['width'][i],
                    height=ocr_data['height'][i],
                    confidence=conf / 100.0,
                    className="text",
                    classId=0
                )
                block_words.append(OCRWord(text=text, confidence=conf / 100.0, bbox=word_bbox))

            # Group by block
            if block_num != current_block and block_words:
                # Create block result
                if block_words:
                    block_text = ' '.join(w.text for w in block_words)
                    avg_conf = sum(w.confidence for w in block_words) / len(block_words)
                    # Calculate bounding box for block
                    min_x = min(w.bbox.x for w in block_words)
                    min_y = min(w.bbox.y for w in block_words)
                    max_x = max(w.bbox.x + w.bbox.width for w in block_words)
                    max_y = max(w.bbox.y + w.bbox.height for w in block_words)
                    block_bbox = BoundingBox(
                        x=min_x, y=min_y,
                        width=max_x - min_x,
                        height=max_y - min_y,
                        confidence=avg_conf
                    )
                    ocr_results.append(OCRResult(
                        text=block_text,
                        confidence=avg_conf,
                        bbox=block_bbox,
                        words=block_words
                    ))
                block_words = []
                current_block = block_num

        # Don't forget last block
        if block_words:
            block_text = ' '.join(w.text for w in block_words)
            avg_conf = sum(w.confidence for w in block_words) / len(block_words)
            min_x = min(w.bbox.x for w in block_words)
            min_y = min(w.bbox.y for w in block_words)
            max_x = max(w.bbox.x + w.bbox.width for w in block_words)
            max_y = max(w.bbox.y + w.bbox.height for w in block_words)
            block_bbox = BoundingBox(x=min_x, y=min_y, width=max_x - min_x, height=max_y - min_y, confidence=avg_conf)
            ocr_results.append(OCRResult(text=block_text, confidence=avg_conf, bbox=block_bbox, words=block_words))

        # Full text for analysis
        full_text = ' '.join(ocr.text for ocr in ocr_results)

        # Extract URLs with bounding boxes
        url_extractions = []
        url_pattern = re.compile(r'https?://[^\s<>"{}|\\^`\[\]]+')
        for ocr in ocr_results:
            for match in url_pattern.finditer(ocr.text):
                url = match.group()
                # Approximate bbox for URL within OCR block
                # This is simplified - in production you'd map character positions
                url_bbox = ocr.bbox
                heuristic_flags = analyze_text_heuristics(url)
                url_extractions.append(URLExtraction(
                    url=url,
                    bbox=url_bbox,
                    context=ocr.text,
                    heuristicFlags=heuristic_flags
                ))

        # Logo detection (placeholder)
        logo_detections = detect_logos(cv_image)

        # Urgency cues
        urgency_cues = detect_urgency_cues(ocr_results)

        # Overall heuristic analysis
        all_flags = []
        for url_ext in url_extractions:
            all_flags.extend(url_ext.heuristicFlags)
        for cue in urgency_cues:
            all_flags.append(HeuristicFlag(
                type=f"urgency_{cue.type}",
                severity='critical' if cue.type == 'threat' else 'high' if cue.type == 'urgency' else 'medium',
                message=f"{cue.type.capitalize()} language: '{cue.text}'",
                evidence=cue.text
            ))

        # Calculate overall verdict
        heuristic_result = analyze_url_heuristics(full_text) if full_text else None
        risk_score = heuristic_result.riskScore if heuristic_result else 0
        verdict = heuristic_result.verdict if heuristic_result else 'safe'
        summary = heuristic_result.summary if heuristic_result else 'No suspicious indicators detected'

        # Create annotated image
        annotated_b64 = create_annotated_image(cv_image, ocr_results, logo_detections, url_extractions, urgency_cues)

        result = EmailAnalysisResponse(
            id=str(uuid.uuid4()),
            timestamp=int(uuid.uuid4().time_low),  # Approximate timestamp
            imageWidth=width,
            imageHeight=height,
            ocrResults=ocr_results,
            logoDetections=logo_detections,
            urlExtractions=url_extractions,
            urgencyCues=urgency_cues,
            overallVerdict=verdict,
            riskScore=risk_score,
            summary=summary,
        )

        # Add annotated image to response
        result_dict = result.model_dump()
        result_dict['annotatedImageBase64'] = annotated_b64

        return JSONResponse(content=result_dict)

    except Exception as e:
        logger.error(f"Email analysis error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/analyze-base64", response_model=EmailAnalysisResponse)
async def analyze_email_base64(request: EmailAnalyzeRequest, api_key: str = Depends(require_auth)):
    """Analyze email screenshot from base64"""
    import tempfile
    import json
    import os

    tmp_path = None
    try:
        # Convert base64 to file-like object
        pil_image = base64_to_image(request.imageBase64)
        cv_image = image_to_opencv(pil_image)

        # Create a temporary file
        with tempfile.NamedTemporaryFile(suffix='.png', delete=False) as tmp:
            tmp_path = tmp.name
            pil_image.save(tmp_path)

        with open(tmp_path, 'rb') as f:
            from fastapi import UploadFile
            upload_file = UploadFile(filename='image.png', file=f)
            return await analyze_email(upload_file, json.dumps(request.config or {}))

    except Exception as e:
        logger.error(f"Base64 analysis error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        # Clean up temp file
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except Exception:
                pass

@router.get("/health")
async def health_check():
    return {"status": "healthy", "service": "email-analyzer"}