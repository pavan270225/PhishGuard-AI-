"""
VirusTotal API v3 integration for threat intelligence enrichment.

Provides domain and URL reputation scoring from VirusTotal.
Requires a free VirusTotal API key (https://www.virustotal.com/gui/join-us).
"""

import requests
from typing import Dict, Any, Optional
from app.core.config import settings


class VirusTotalClient:
    """Client for VirusTotal API v3."""

    BASE_URL = "https://www.virustotal.com/api/v3"

    def __init__(self, api_key: Optional[str] = None):
        self.api_key = api_key or settings.VIRUSTOTAL_API_KEY
        self.session = requests.Session()
        if self.api_key:
            self.session.headers.update({"x-apikey": self.api_key})

    def get_domain_report(self, domain: str) -> Dict[str, Any]:
        """Get domain reputation report from VirusTotal."""
        if not self.api_key:
            return {"error": "No API key configured", "reputation": 0, "malicious": 0}

        try:
            url = f"{self.BASE_URL}/domains/{domain}"
            resp = self.session.get(url, timeout=10)
            if resp.status_code == 200:
                data = resp.json()["data"]["attributes"]
                return {
                    "reputation": data.get("reputation", 0),
                    "malicious": data.get("last_analysis_stats", {}).get("malicious", 0),
                    "suspicious": data.get("last_analysis_stats", {}).get("suspicious", 0),
                    "harmless": data.get("last_analysis_stats", {}).get("harmless", 0),
                    "undetected": data.get("last_analysis_stats", {}).get("undetected", 0),
                    "total_votes_harmless": data.get("total_votes", {}).get("harmless", 0),
                    "total_votes_malicious": data.get("total_votes", {}).get("malicious", 0),
                }
            elif resp.status_code == 404:
                return {"error": "Domain not found", "reputation": 0, "malicious": 0}
            else:
                return {"error": f"API error {resp.status_code}", "reputation": 0, "malicious": 0}
        except Exception as e:
            return {"error": str(e), "reputation": 0, "malicious": 0}

    def get_url_report(self, url: str) -> Dict[str, Any]:
        """Get URL reputation report from VirusTotal."""
        if not self.api_key:
            return {"error": "No API key configured", "reputation": 0, "malicious": 0}

        try:
            import base64
            url_id = base64.urlsafe_b64encode(url.encode()).decode().strip("=")
            api_url = f"{self.BASE_URL}/urls/{url_id}"
            resp = self.session.get(api_url, timeout=10)
            if resp.status_code == 200:
                data = resp.json()["data"]["attributes"]
                return {
                    "reputation": data.get("reputation", 0),
                    "malicious": data.get("last_analysis_stats", {}).get("malicious", 0),
                    "suspicious": data.get("last_analysis_stats", {}).get("suspicious", 0),
                    "harmless": data.get("last_analysis_stats", {}).get("harmless", 0),
                    "undetected": data.get("last_analysis_stats", {}).get("undetected", 0),
                }
            elif resp.status_code == 404:
                return {"error": "URL not found", "reputation": 0, "malicious": 0}
            else:
                return {"error": f"API error {resp.status_code}", "reputation": 0, "malicious": 0}
        except Exception as e:
            return {"error": str(e), "reputation": 0, "malicious": 0}