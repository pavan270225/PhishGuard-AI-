# PhishGuard AI

**GenAI-based Phishing & QR Threat Detector**  
MCA Semester 3 Project — Vidyavardhaka College of Engineering  
**Student:** Sai Likhitha G M (USN: 4vv25mc077)  
**Guide:** Yashwanth Kumar

## Overview

PhishGuard AI is a real-time, explainable phishing detection system with four integrated modules:

1. **URL Analyzer** — Chrome Extension (Manifest V3) + backend that intercepts URLs, runs Random Forest + NLP, VirusTotal lookup, SHAP explanations
2. **QR Scanner** — Camera + file upload QR decoding with QR-specific heuristics
3. **Email Screenshot Analyzer** — OCR + YOLOv8 logo detection for phishing email analysis
4. **Admin Dashboard** — React + FastAPI dashboard for SOC teams with threat monitoring and incident response

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Python 3.11, FastAPI, SQLAlchemy, Alembic, PostgreSQL |
| Frontend | React 18, TypeScript, Tailwind CSS, Recharts, Vite |
| Extension | Chrome Extension Manifest V3, JavaScript, ZXing WASM |
| ML | scikit-learn (Random Forest), DistilBERT, YOLOv8, spaCy |
| CV/OCR | OpenCV, Tesseract, imagehash |
| Threat Intel | VirusTotal API v3 |
| DevOps | Docker, Docker Compose |

## Quick Start

### 1. Clone & Setup
```bash
cd PhishGuard-AI
python -m venv venv
# Windows:
venv\Scripts\activate
# Linux/Mac:
source venv/bin/activate
```

### 2. Install Python Dependencies
```bash
pip install -r backend/requirements.txt
```

### 3. Download Datasets
```bash
# Download Tranco (legitimate domains, no API key needed)
python download_datasets.py

# Download PhishTank (requires free API key from phishtank.com)
python download_datasets.py --phishtank-key YOUR_API_KEY
```

### 4. Configure Environment
```bash
cp .env.example .env
# Edit .env with your API keys and database URL
```

### 5. Run with Docker
```bash
docker compose up -d
```

Backend: http://localhost:8000  
API docs: http://localhost:8000/docs  
PostgreSQL: localhost:5432

### 6. Load Chrome Extension
1. Open Chrome → `chrome://extensions/`
2. Enable "Developer mode"
3. Click "Load unpacked" → select `extension/` folder

### 7. Run Frontend
```bash
cd frontend
npm install
npm run dev
```
Dashboard: http://localhost:5173

## Project Structure

```
PhishGuard-AI/
├── backend/              # FastAPI backend
│   ├── app/
│   │   ├── api/          # API route modules
│   │   ├── core/         # Configuration
│   │   ├── models/       # SQLAlchemy models
│   │   ├── schemas/      # Pydantic schemas
│   │   └── ml/           # ML model wrappers
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/             # React dashboard
├── extension/            # Chrome Extension MV3
├── data/                 # Datasets (downloaded)
├── download_datasets.py  # Dataset download script
├── docker-compose.yml
└── README.md
```

## Development Phases

| Phase | Module | Duration |
|-------|--------|----------|
| 1 | Foundation & Setup | Week 1 |
| 2 | URL Analyzer (Chrome Extension + ML) | Weeks 2-3 |
| 3 | QR Scanner | Week 4 |
| 4 | Email Screenshot Analyzer | Weeks 5-6 |
| 5 | Admin Dashboard | Weeks 7-8 |
| 6 | Integration, Testing & Deployment | Weeks 9-10 |

## License

Academic project — Vidyavardhaka College of Engineering