"""Unit tests for PhishGuard AI Backend"""
import pytest
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)

API_KEY = "dev-key-change-in-production"
HEADERS = {"X-API-Key": API_KEY}


class TestHealth:
    def test_health_check(self):
        response = client.get("/health")
        assert response.status_code == 200
        assert response.json()["status"] == "healthy"


class TestAuth:
    def test_missing_api_key(self):
        response = client.post("/qr/decode", json={"imageBase64": "invalid"})
        assert response.status_code == 401

    def test_invalid_api_key(self):
        response = client.post("/qr/decode", json={"imageBase64": "invalid"}, headers={"X-API-Key": "wrong"})
        assert response.status_code == 401

    def test_valid_api_key(self):
        response = client.post("/qr/decode", json={"imageBase64": "invalid"}, headers=HEADERS)
        # Should get 400 for invalid base64, not 401 for auth
        assert response.status_code != 401


class TestQRDecode:
    def test_decode_empty_request(self):
        response = client.post("/qr/decode", json={}, headers=HEADERS)
        assert response.status_code == 422  # Validation error

    def test_decode_invalid_base64(self):
        response = client.post("/qr/decode", json={"imageBase64": "not-base64"}, headers=HEADERS)
        assert response.status_code == 200  # Returns 200 with success=False
        data = response.json()
        assert data["success"] is False
        assert "error" in data


class TestQRAnalyze:
    def test_analyze_valid_url(self):
        response = client.post("/qr/analyze", json={"url": "https://example.com"}, headers=HEADERS)
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert "data" in data
        assert "flags" in data["data"]
        assert "riskScore" in data["data"]
        assert "verdict" in data["data"]

    def test_analyze_shortener_url(self):
        response = client.post("/qr/analyze", json={"url": "https://bit.ly/suspicious", "followRedirects": False}, headers=HEADERS)
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        flags = data["data"]["flags"]
        shortener_flags = [f for f in flags if f["type"] == "url_shortener"]
        assert len(shortener_flags) > 0

    def test_analyze_ip_literal(self):
        response = client.post("/qr/analyze", json={"url": "http://192.168.1.1/login", "followRedirects": False}, headers=HEADERS)
        assert response.status_code == 200
        data = response.json()
        flags = data["data"]["flags"]
        ip_flags = [f for f in flags if f["type"] == "ip_literal"]
        assert len(ip_flags) > 0

    def test_analyze_suspicious_tld(self):
        response = client.post("/qr/analyze", json={"url": "https://phish.xyz", "followRedirects": False}, headers=HEADERS)
        assert response.status_code == 200
        data = response.json()
        flags = data["data"]["flags"]
        tld_flags = [f for f in flags if f["type"] == "suspicious_tld"]
        assert len(tld_flags) > 0


class TestAnalyzeUrlModule1:
    def test_analyze_url_endpoint(self):
        response = client.post("/analyze/url", data={"url": "https://example.com"}, headers=HEADERS)
        assert response.status_code == 200
        data = response.json()
        assert "flags" in data
        assert "riskScore" in data
        assert "verdict" in data


class TestEmailAnalyzer:
    def test_email_health(self):
        response = client.get("/api/email-analyzer/health")
        assert response.status_code == 200
        assert response.json()["status"] == "healthy"

    def test_email_analyze_no_auth(self):
        response = client.post("/api/email-analyzer/analyze", files={"file": ("test.png", b"fake", "image/png")})
        assert response.status_code == 401


class TestHeuristics:
    def test_entropy_calculation(self):
        from shared.heuristics import calculate_entropy
        assert calculate_entropy("") == 0.0
        assert calculate_entropy("aaaa") == 0.0
        assert calculate_entropy("abcd") > 0

    def test_mixed_scripts_detection(self):
        from shared.heuristics import has_mixed_scripts
        assert has_mixed_scripts("hello") is False
        assert has_mixed_scripts("hello мир") is True  # Latin + Cyrillic

    def test_official_domain_check(self):
        from shared.heuristics import is_official_domain
        assert is_official_domain("paypal.com", "paypal") is True
        assert is_official_domain("www.paypal.com", "paypal") is True
        assert is_official_domain("security.paypal.com", "paypal") is True
        assert is_official_domain("paypal.phishersite.com", "paypal") is False


if __name__ == "__main__":
    pytest.main([__file__, "-v"])