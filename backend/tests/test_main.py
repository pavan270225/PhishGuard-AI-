"""Unit tests for PhishGuard AI Backend against the real API routes."""
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Use a local sqlite database for tests (no postgres server required).
os.environ["DATABASE_URL"] = "sqlite:///./phishguard.db"

from app.main import app
from app.ml.url_model import url_model

client = TestClient(app)

BACKEND_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module", autouse=True)
def load_ml_model():
    """Load the trained URL model once so /analyze endpoints work in tests."""
    url_model.model_path = BACKEND_DIR / "models" / "url_rf.pkl"
    url_model.feature_names_path = BACKEND_DIR / "models" / "feature_names.json"
    assert url_model.load(), "ML model must load for endpoint tests"


class TestRootAndHealth:
    def test_health_check(self):
        response = client.get("/health")
        assert response.status_code == 200
        assert response.json()["status"] == "healthy"

    def test_root(self):
        response = client.get("/")
        assert response.status_code == 200
        data = response.json()
        assert data["message"] == "PhishGuard AI API"
        assert data["version"] == "1.0.0"
        assert isinstance(data["modules"], list)


class TestUrlAnalyzer:
    def test_urls_health(self):
        response = client.get("/api/urls/health")
        assert response.status_code == 200
        data = response.json()
        assert data["module"] == "url-analyzer"
        assert data["status"] == "ready"

    def test_analyze_safe_url(self):
        response = client.post("/api/urls/analyze", json={"url": "https://example.com"})
        assert response.status_code == 200
        data = response.json()
        assert data["url"] == "https://example.com"
        assert data["verdict"] in ("safe", "suspicious", "phishing")
        assert 0.0 <= data["risk_score"] <= 1.0
        assert 0.0 <= data["confidence"] <= 1.0
        assert "features" in data
        assert "explanation" in data

    def test_analyze_requires_url(self):
        response = client.post("/api/urls/analyze", json={"url": ""})
        assert response.status_code == 400


class TestQrScanner:
    def test_qr_health(self):
        response = client.get("/api/qr/health")
        assert response.status_code == 200
        data = response.json()
        assert data["module"] == "qr-scanner"
        assert data["status"] == "ready"

    def test_analyze_qr_with_decoded_url(self):
        response = client.post(
            "/api/qr/analyze", json={"decoded_url": "https://example.com"}
        )
        assert response.status_code == 200
        data = response.json()
        assert data["decoded_url"] == "https://example.com"
        assert data["verdict"] in ("safe", "suspicious", "phishing")

    def test_analyze_qr_missing_payload(self):
        response = client.post("/api/qr/analyze", json={})
        assert response.status_code == 400


class TestEmailAnalyzer:
    def test_email_health(self):
        response = client.get("/api/email/health")
        assert response.status_code == 200
        data = response.json()
        assert data["module"] == "email-analyzer"
        assert data["status"] == "ready"

    def test_analyze_email_text(self):
        response = client.post(
            "/api/email/analyze", json={"text": "Hello, this is a normal message."}
        )
        assert response.status_code == 200
        data = response.json()
        assert data["extracted_text"] == "Hello, this is a normal message."
        assert data["verdict"] in ("safe", "suspicious", "phishing")
        assert isinstance(data["detected_urls"], list)
        assert isinstance(data["urgency_indicators"], list)

    def test_analyze_email_requires_input(self):
        response = client.post("/api/email/analyze", json={})
        assert response.status_code == 400


class TestIncidents:
    def test_incidents_health(self):
        response = client.get("/api/incidents/health")
        assert response.status_code == 200
        assert response.json()["module"] == "incidents"

    def test_list_detections_requires_auth(self):
        response = client.get("/api/incidents/")
        assert response.status_code in (401, 403)
