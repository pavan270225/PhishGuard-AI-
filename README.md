# PhishGuard AI - QR Threat Detector

> **MCA Project** by Sai Likhitha G M (4VV25MC077)  
> **Guide**: Yashwanth Kumar  
> **College**: Vidyavardhaka College of Engineering

A real-time phishing detection system combining a Chrome Extension and Web Application that analyzes URLs, QR codes, and email screenshots using machine learning and threat intelligence APIs.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                    PhishGuard AI System                         │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────────────┐    ┌──────────────────┐    ┌────────────┐  │
│  │  Chrome Ext     │    │   FastAPI Backend│    │  Web App   │  │
│  │  (Manifest V3)  │◄───│   (Python)       │───►│  (React)   │  │
│  │                 │    │                  │    │            │  │
│  │ • QR Scanner    │    │ • pyzbar decode  │    │ • Email    │  │
│  │ • Camera Access │    │ • Heuristics     │    │   Analyzer │  │
│  │ • File Upload   │    │ • Redirect chain │    │ • Dashboard│  │
│  │ • Paste Support │    │ • VirusTotal     │    │ • History  │  │
│  │ • ZXing WASM    │    │   integration    │    │            │  │
│  └────────┬────────┘    └────────┬─────────┘    └─────┬──────┘  │
│           │                      │                    │          │
│           └──────────────────────┼────────────────────┘          │
│                                  ▼                               │
│                    ┌───────────────────────┐                     │
│                    │   Module 1: URL       │                     │
│                    │   Analyzer (ML + NLP) │                     │
│                    │   • Random Forest     │                     │
│                    │   • SHAP Explain      │                     │
│                    └───────────────────────┘                     │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## Features

### QR Scanner Module (Chrome Extension)
- **Live Camera Scanning**: Real-time QR detection via `getUserMedia`
- **File Upload**: Drag & drop or click to upload QR code images
- **Paste Support**: `Ctrl+V` to scan from clipboard
- **ZXing WASM**: In-browser decoding (no server needed for most codes)
- **Backend Fallback**: pyzbar for damaged/complex QR codes
- **Visual Overlay**: Bounding box + heuristic flags on camera feed
- **Explainable Results**: Per-flag severity, evidence, and risk scoring

### Heuristic Analysis
- URL shortener detection (100+ known services)
- Redirect chain following (loop detection, hop counting)
- Dynamic QR detection (payload changes across frames)
- Structural anomalies: IP literals, suspicious TLDs, excessive subdomains
- Brand impersonation detection (50+ major brands)
- Entropy analysis, homograph attacks, data URI schemes
- Risk scoring (0-100) with verdict: Safe / Suspicious / Phishing

### Backend API (FastAPI)
- `POST /qr/decode` - Decode base64 image
- `POST /qr/decode/file` - Decode uploaded file
- `POST /qr/analyze` - Full heuristic analysis
- `POST /analyze/url` - Module 1 integration endpoint
- CORS enabled for Chrome Extension

---

## Quick Start

### Prerequisites
- **Node.js 18+** (for extension build)
- **Python 3.11+** (for backend)
- **Docker** (optional, for containerized backend)
- **Chrome/Edge** (for extension testing)

### 1. Backend (FastAPI)

```bash
cd backend

# Option A: Local Python
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt
# Install zbar system dependency:
# macOS: brew install zbar
# Ubuntu: apt-get install libzbar0
# Windows: included in pyzbar wheels
python main.py

# Option B: Docker
docker-compose up --build backend
```

Backend runs at: **http://localhost:8000**  
API Docs: **http://localhost:8000/docs**

### 2. Chrome Extension

```bash
cd extension

# Install dependencies
npm install

# Development build (with watch)
npm run dev

# Production build
npm run build
```

**Load in Chrome:**
1. Open `chrome://extensions/`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select `extension/dist` folder

### 3. Test QR Codes

Generate test QR codes:
```bash
cd phishguard
python3 -c "
import qrcode
cases = {
    'safe': 'https://github.com/user/repo',
    'phishing': 'http://paypal-security.com/login',
    'shortened': 'https://bit.ly/3xYzAbC',
    'ip_literal': 'http://192.168.1.100/phish',
}
for name, url in cases.items():
    qrcode.make(url).save(f'test-qr-{name}.png')
"
```

---

## Project Structure

```
phishguard/
├── extension/                 # Chrome Extension (Manifest V3)
│   ├── src/
│   │   ├── qr/               # QR Scanner Module
│   │   │   ├── types.ts           # Shared TypeScript interfaces
│   │   │   ├── qr-scanner.ts      # Main orchestrator
│   │   │   ├── camera-manager.ts  # getUserMedia, torch, switching
│   │   │   ├── image-processor.ts # File/clipboard → ImageBitmap
│   │   │   ├── zxing-worker.ts    # WASM decoder in Web Worker
│   │   │   ├── qr-heuristics.ts   # Threat analysis engine
│   │   │   ├── backend-client.ts  # FastAPI fallback client
│   │   │   ├── overlay-renderer.ts# Canvas visual overlay
│   │   │   ├── shorteners.json    # Known shortener list
│   │   │   └── index.ts           # Public exports
│   │   ├── background/       # Service Worker
│   │   │   └── background.ts      # Messaging, history, Module 1
│   │   └── content/          # Content Script
│   │       └── content.ts         # Page image scanning (future)
│   ├── popup/
│   │   ├── popup.html           # Extension UI
│   │   └── popup.ts             # Popup logic
│   ├── manifest.json
│   ├── webpack.config.js
│   ├── tsconfig.json
│   └── package.json
│
├── backend/                   # FastAPI Backend
│   ├── main.py               # QR decode + heuristic API
│   ├── requirements.txt
│   └── Dockerfile
│
├── webapp/                    # React Dashboard (future)
│
├── ml-training/               # Model training scripts (future)
│
├── docker-compose.yml
└── README.md
```

---

## API Reference

### Decode QR Code (Base64)
```bash
curl -X POST http://localhost:8000/qr/decode \
  -H "Content-Type: application/json" \
  -d '{"imageBase64": "iVBORw0KGgoAAAANSUhEUgAA...", "tryHarder": true}'
```

Response:
```json
{
  "success": true,
  "data": {
    "rawText": "https://example.com",
    "format": "QRCODE",
    "boundingBox": {
      "topLeft": {"x": 100, "y": 100},
      "topRight": {"x": 200, "y": 100},
      "bottomRight": {"x": 200, "y": 200},
      "bottomLeft": {"x": 100, "y": 200}
    }
  }
}
```

### Analyze URL
```bash
curl -X POST http://localhost:8000/qr/analyze \
  -H "Content-Type: application/json" \
  -d '{"url": "https://bit.ly/3xYzAbC", "followRedirects": true}'
```

Response:
```json
{
  "success": true,
  "data": {
    "flags": [
      {
        "type": "url_shortener",
        "severity": "high",
        "message": "URL uses known shortener: bit.ly",
        "evidence": "bit.ly",
        "details": {"shortener": "bit.ly", "originalUrl": "..."}
      }
    ],
    "riskScore": 35,
    "verdict": "suspicious",
    "summary": "1 high-risk issue detected"
  }
}
```

---

## Development

### Extension Commands
```bash
cd extension
npm run build       # Production build to dist/
npm run dev         # Watch mode
npm run lint        # ESLint
npm run typecheck   # TypeScript check
npm run clean       # Remove dist/
```

### Backend Commands
```bash
cd backend
python main.py      # Run server
uvicorn main:app --reload  # Auto-reload
pytest              # Run tests (add tests/)
```

### TypeScript Types
Key interfaces in `src/qr/types.ts`:
- `QRScanResult` / `QRScanError` - Scan outcomes
- `QRHeuristicResult` - Analysis with flags, risk score, verdict
- `ScanOptions` - Camera, interval, fallback settings
- `QRScannerSettings` - Persisted user preferences
- `HeuristicFlag` - Individual threat indicator

---

## Testing

### Manual Test Checklist
- [ ] Camera permission prompt appears
- [ ] Live preview shows camera feed
- [ ] Valid QR code → green "SAFE" badge
- [ ] Phishing QR → red "PHISHING" badge with flags
- [ ] Shortened URL → "SUSPICIOUS" with shortener flag
- [ ] File upload (drag-drop) works
- [ ] Paste (Ctrl+V) works
- [ ] Switch camera toggles front/back
- [ ] History persists across reloads
- [ ] Settings save and apply

### Automated Tests (TODO)
```bash
# Extension
cd extension && npm test        # Vitest unit tests
cd extension && npm run test:e2e # Playwright E2E

# Backend
cd backend && pytest -v
```

---

## Configuration

### Extension Settings (popup → Settings tab)
| Setting | Description | Default |
|---------|-------------|---------|
| Auto-scan on open | Start camera automatically | Enabled |
| Default camera | Back / Front camera | Back |
| Enable heuristics | Run threat analysis | Enabled |
| Backend fallback | Use server if local fails | Enabled |
| Scan interval | Ms between scan attempts | 300ms |
| Backend URL | FastAPI server address | http://localhost:8000 |

### Environment Variables (Backend)
| Variable | Description | Default |
|----------|-------------|---------|
| `HOST` | Bind address | 0.0.0.0 |
| `PORT` | Port | 8000 |
| `VIRUSTOTAL_API_KEY` | VirusTotal API key | - |

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Camera not working | Check HTTPS (required for getUserMedia), try `chrome://flags/#unsafely-treat-insecure-origin-as-secure` |
| WASM not loading | Ensure `worker-src 'self' blob:` in CSP, check network tab |
| Backend decode fails | Verify `libzbar0` installed, check Docker logs |
| CORS errors | Backend allows `chrome-extension://*`, verify extension ID |
| Extension won't load | Run `npm run build`, select `dist` folder not root |

---

## Future Enhancements (Module 2+)

- **Email Screenshot Analyzer** (Module 3): OCR + YOLOv8 logo detection
- **Admin Dashboard** (React): Real-time threat feed, geo heatmap, incident management
- **Module 1 Integration**: Random Forest + SHAP for URL classification
- **VirusTotal/Google Safe Browsing** enrichment
- **Dynamic QR detection** across scan sessions
- **Offline mode** with cached threat lists

---

## License

Academic project - MCA 3rd Semester, VVCE

---

## Acknowledgments

- [ZXing](https://github.com/zxing/zxing) - QR decoding library
- [pyzbar](https://github.com/NaturalHistoryMuseum/pyzbar) - Python QR decoder
- [FastAPI](https://fastapi.tiangolo.com/) - Modern Python API framework
- PhishTank / OpenPhish - Threat intelligence feeds