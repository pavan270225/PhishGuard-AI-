"""
PhishGuard AI - Shared Heuristics Module
Single source of truth for URL threat detection logic used by backend and extension.
"""

import httpx
import math
import re
from urllib.parse import urlparse
from typing import List, Dict, Any

# ============================================
# Threat Intelligence Lists
# ============================================

KNOWN_SHORTENERS = {
    "bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly",
    "adf.ly", "bc.vc", "cutt.ly", "rebrand.ly", "short.io", "shorturl.at",
    "urlzs.com", "v.gd", "x.co", "yourls.org", "lnkd.in", "fb.me", "g.co",
    "youtu.be", "amzn.to", "amzn.eu", "bit.do", "cli.gs", "cur.lv", "db.tt",
    "dlvr.it", "dld.bz", "fur.ly", "href.li", "ity.im", "j.mp", "lc.chat",
    "liip.to", "lru.jp", "mcaf.ee", "migre.me", "moourl.com", "mrte.ch",
    "mu.lt", "myurl.in", "n9.cl", "om.ly", "p.ps", "piurl.com", "po.st",
    "qr.ae", "qr.net", "rb.gy", "scrnch.me", "sh.st", "shorl.com",
    "short.ie", "short.to", "simurl.com", "snip.ly", "snurl.com",
    "start.page", "su.pr", "t2m.io", "tiny.cc", "tiny.pl", "tny.im",
    "tr.im", "twurl.cc", "twurl.nl", "u.nu", "u.to", "vzturl.com",
    "waa.ai", "wp.me", "y.ahoo.it", "yep.it", "yuarel.com", "zpr.io", "zud.me"
}

SUSPICIOUS_TLDS = {
    "xyz", "top", "loan", "win", "club", "online", "site", "space",
    "website", "tech", "store", "fun", "live", "click", "link", "buzz",
    "party", "review", "date", "faith", "stream", "download", "racing",
    "bid", "trade", "webcam", "science", "work", "accountant", "cricket",
    "gdn", "mom", "men", "rest", "cloud", "earth", "host", "press", "pro",
    "pw", "tk", "ml", "ga", "cf", "gq", "cc", "ws", "to", "nu", "ms",
    "vg", "tc", "gd", "vc", "mn", "la", "me", "tv", "fm", "am", "biz",
    "info", "name", "mobi", "asia", "tel", "travel", "jobs", "cat", "post",
    "xxx", "aero", "coop", "museum"
}

BRAND_KEYWORDS = {
    "paypal", "amazon", "apple", "microsoft", "google", "facebook",
    "instagram", "whatsapp", "linkedin", "twitter", "github", "gitlab",
    "bitbucket", "dropbox", "onedrive", "icloud", "gmail", "outlook",
    "yahoo", "hotmail", "protonmail", "chase", "bankofamerica",
    "wellsfargo", "citibank", "hsbc", "barclays", "santander",
    "americanexpress", "discover", "capitalone", "venmo", "cashapp",
    "zelle", "paytm", "phonepe", "gpay", "googlepay", "amazonpay"
}

OFFICIAL_DOMAINS = {
    "paypal": ["paypal.com", "paypal.me"],
    "amazon": ["amazon.com", "amazonaws.com", "amzn.com"],
    "apple": ["apple.com", "icloud.com", "me.com"],
    "microsoft": ["microsoft.com", "office.com", "live.com", "outlook.com"],
    "google": ["google.com", "gmail.com", "youtube.com", "googleapis.com"],
    "facebook": ["facebook.com", "fb.com", "instagram.com", "whatsapp.com"],
    "linkedin": ["linkedin.com", "lnkd.in"],
    "github": ["github.com", "github.io"],
    "gitlab": ["gitlab.com"],
    "dropbox": ["dropbox.com", "db.tt"],
    "chase": ["chase.com", "jpmorganchase.com"],
    "bankofamerica": ["bankofamerica.com", "bofa.com"],
    "wellsfargo": ["wellsfargo.com"],
    "citibank": ["citibank.com", "citi.com"],
    "hsbc": ["hsbc.com"],
    "americanexpress": ["americanexpress.com", "amex.com"],
    "venmo": ["venmo.com"],
    "paytm": ["paytm.com"],
    "phonepe": ["phonepe.com"],
}

# ============================================
# Utility Functions
# ============================================

def calculate_entropy(text: str) -> float:
    """Calculate Shannon entropy of a string"""
    if not text:
        return 0.0
    freq = {}
    for char in text:
        freq[char] = freq.get(char, 0) + 1
    entropy = 0.0
    length = len(text)
    for count in freq.values():
        p = count / length
        entropy -= p * math.log2(p)
    return entropy


def has_mixed_scripts(text: str) -> bool:
    """Check for mixed Unicode scripts (homograph attack indicator)"""
    scripts = set()
    for char in text:
        code = ord(char)
        if code <= 0x007F:
            scripts.add('latin')
        elif 0x0400 <= code <= 0x04FF:
            scripts.add('cyrillic')
        elif 0x0370 <= code <= 0x03FF:
            scripts.add('greek')
        elif 0x4E00 <= code <= 0x9FFF:
            scripts.add('cjk')
        elif 0x0600 <= code <= 0x06FF:
            scripts.add('arabic')
        elif 0x0900 <= code <= 0x097F:
            scripts.add('devanagari')
        else:
            scripts.add('other')
    return len(scripts) > 1


def is_official_domain(hostname: str, brand: str) -> bool:
    """Check if hostname is official for a brand"""
    official = OFFICIAL_DOMAINS.get(brand, [])
    return any(hostname == d or hostname.endswith('.' + d) for d in official)


def extract_hostname(url: str) -> str:
    """Extract and normalize hostname from URL"""
    try:
        parsed = urlparse(url)
        return parsed.hostname.lower() if parsed.hostname else ""
    except Exception:
        return ""


# ============================================
# Heuristic Config Export (for extension consumption)
# ============================================

HEURISTIC_CONFIG = {
    "knownShorteners": list(KNOWN_SHORTENERS),
    "suspiciousTlds": list(SUSPICIOUS_TLDS),
    "brandKeywords": list(BRAND_KEYWORDS),
    "officialDomains": OFFICIAL_DOMAINS,
}


# ============================================
# Heuristic Analysis Functions
# ============================================

from typing import List, Dict, Any
from pydantic import BaseModel

class HeuristicFlag(BaseModel):
    type: str
    severity: str
    message: str
    details: Dict[str, Any] = {}
    evidence: str = ""

class QRHeuristicResult(BaseModel):
    flags: List[HeuristicFlag]
    riskScore: int
    verdict: str
    summary: str


def analyze_url_heuristics(url: str) -> QRHeuristicResult:
    """Analyze URL for suspicious patterns"""
    flags = []

    try:
        parsed = urlparse(url)
    except Exception:
        return QRHeuristicResult(
            flags=[HeuristicFlag(type="data_uri_scheme", severity="critical",
                                message="Invalid URL format", evidence=url)],
            riskScore=100, verdict="phishing", summary="Invalid URL"
        )

    hostname = parsed.hostname.lower() if parsed.hostname else ""

    # Check for shortener
    if hostname in KNOWN_SHORTENERS:
        flags.append(HeuristicFlag(
            type="url_shortener", severity="high",
            message=f"URL uses known shortener: {hostname}",
            evidence=hostname,
            details={"shortener": hostname, "originalUrl": url}
        ))

    # Check for IP literal
    if hostname and all(c.isdigit() or c == '.' for c in hostname):
        parts = hostname.split('.')
        if len(parts) == 4 and all(0 <= int(p) <= 255 for p in parts):
            flags.append(HeuristicFlag(
                type="ip_literal", severity="high",
                message="URL uses IP address instead of domain",
                evidence=hostname,
                details={"ip": hostname}
            ))

    # Check suspicious TLD
    if hostname:
        tld = hostname.split('.')[-1] if '.' in hostname else hostname
        if tld in SUSPICIOUS_TLDS:
            flags.append(HeuristicFlag(
                type="suspicious_tld", severity="medium",
                message=f"Suspicious TLD: .{tld}",
                evidence=f".{tld}",
                details={"tld": tld}
            ))

    # Check excessive subdomains
    if hostname:
        subdomain_count = len(hostname.split('.')) - 2
        if subdomain_count > 4:
            flags.append(HeuristicFlag(
                type="excessive_subdomains", severity="medium",
                message=f"Excessive subdomains ({subdomain_count})",
                evidence=hostname,
                details={"subdomainCount": subdomain_count}
            ))

    # Check unusual port
    if parsed.port and parsed.port not in [80, 443, 8080, 8443]:
        flags.append(HeuristicFlag(
            type="unusual_port", severity="low",
            message=f"Unusual port: {parsed.port}",
            evidence=str(parsed.port),
            details={"port": parsed.port}
        ))

    # Brand impersonation check
    for brand in BRAND_KEYWORDS:
        if brand in hostname and not is_official_domain(hostname, brand):
            flags.append(HeuristicFlag(
                type="brand_impersonation", severity="high",
                message=f"Brand keyword in subdomain: {brand}",
                evidence=brand,
                details={"brand": brand, "hostname": hostname}
            ))

    # High entropy check
    entropy = calculate_entropy(hostname)
    if entropy > 3.5:
        flags.append(HeuristicFlag(
            type="high_entropy", severity="medium",
            message=f"High entropy hostname (possible DGA): {entropy:.2f}",
            evidence=hostname,
            details={"entropy": entropy}
        ))

    # Data URI scheme
    if parsed.scheme == "data":
        flags.append(HeuristicFlag(
            type="data_uri_scheme", severity="critical",
            message="Data URI scheme detected",
            evidence=url[:100],
            details={"scheme": "data"}
        ))

    # Credential harvesting patterns
    cred_patterns = ['password', 'passwd', 'pwd', 'username', 'user_id', 'ssn', 'social_security', 'date_of_birth', 'dob', 'cvv', 'pin', 'otp', 'verification_code', 'security_question']
    url_lower = url.lower()
    for pattern in cred_patterns:
        if pattern in url_lower:
            flags.append(HeuristicFlag(
                type="credential_harvesting", severity="high",
                message=f"Credential harvesting keyword in URL: '{pattern}'",
                evidence=pattern,
                details={"keyword": pattern}
            ))
            break

    # Homograph attack
    if has_mixed_scripts(hostname):
        flags.append(HeuristicFlag(
            type="homograph_attack", severity="high",
            message="Mixed scripts in hostname (homograph attack)",
            evidence=hostname,
            details={"hostname": hostname}
        ))

    # Calculate risk score
    severity_weights = {"low": 5, "medium": 15, "high": 30, "critical": 50}
    risk_score = min(100, sum(severity_weights.get(f.severity, 0) for f in flags))

    if risk_score >= 70:
        verdict = "phishing"
    elif risk_score >= 40:
        verdict = "suspicious"
    else:
        verdict = "safe"

    # Summary
    if not flags:
        summary = "No suspicious indicators detected"
    else:
        summary = f"{len(flags)} suspicious indicator(s) found. Highest: {max(f.severity for f in flags)}"

    return QRHeuristicResult(
        flags=flags,
        riskScore=risk_score,
        verdict=verdict,
        summary=summary
    )


async def follow_redirects(url: str, max_hops: int = 10) -> dict:
    """Follow redirect chain and return analysis"""
    chain = [url]
    visited = {url}
    current = url
    loop_detected = False

    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(connect=2.0, read=5.0, write=5.0, pool=5.0), follow_redirects=False) as client:
            for _ in range(max_hops):
                try:
                    resp = await client.head(current)
                    location = resp.headers.get('location')
                    if not location or resp.status_code < 300 or resp.status_code >= 400:
                        break

                    from urllib.parse import urljoin
                    next_url = urljoin(current, location)

                    if next_url in visited:
                        loop_detected = True
                        break

                    chain.append(next_url)
                    visited.add(next_url)
                    current = next_url
                except Exception:
                    break
    except Exception:
        # Network unavailable or other error - return original URL
        pass

    return {
        "finalUrl": current,
        "chain": chain,
        "loopDetected": loop_detected,
        "hopCount": len(chain) - 1
    }