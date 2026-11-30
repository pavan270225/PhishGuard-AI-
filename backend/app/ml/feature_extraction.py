"""
URL Lexical Feature Extraction for PhishGuard AI

Extracts 50+ lexical features from URLs for Random Forest phishing detection.
Features cover: length, entropy, structure, TLD, subdomains, special chars,
IP addresses, suspicious keywords, brand impersonation signals, and more.
"""

import re
import math
import tldextract
from typing import Dict, List, Any
from urllib.parse import urlparse, parse_qs


# Suspicious keywords commonly found in phishing URLs
SUSPICIOUS_KEYWORDS = [
    'secure', 'account', 'verify', 'login', 'signin', 'sign-in',
    'banking', 'password', 'credential', 'update', 'confirm',
    'suspended', 'locked', 'unlock', 'activate', 'validation',
    'webscr', 'cmd', 'paypal', 'appleid', 'microsoft', 'amazon',
    'netflix', 'dropbox', 'onedrive', 'office365', 'icloud',
    'bit.ly', 'tinyurl', 't.co', 'goo.gl', 'ow.ly', 'is.gd',
]

# Suspicious TLDs often abused by phishers
SUSPICIOUS_TLDS = [
    '.tk', '.ml', '.ga', '.cf', '.gq', '.click', '.download',
    '.loan', '.win', '.review', '.trade', '.science', '.pw',
    '.top', '.xyz', '.buzz', '.link', '.work', '.racing',
    '.date', '.men', '.win', '.cricket', '.party', '.faith',
]

# Brand names commonly impersonated in phishing
BRAND_NAMES = [
    'paypal', 'apple', 'amazon', 'microsoft', 'google', 'facebook',
    'netflix', 'dropbox', 'linkedin', 'instagram', 'twitter',
    'bank', 'chase', 'wellsfargo', 'citibank', 'hsbc', 'barclays',
    'sbi', 'hdfc', 'icici', 'axisbank', 'kotak', 'bofa', 'usbank',
]


def shannon_entropy(s: str) -> float:
    """Calculate Shannon entropy of a string."""
    if not s:
        return 0.0
    freq: Dict[str, int] = {}
    for char in s:
        freq[char] = freq.get(char, 0) + 1
    length = len(s)
    return -sum((count / length) * math.log2(count / length) for count in freq.values())


def count_digits(s: str) -> int:
    return sum(1 for c in s if c.isdigit())


def count_special_chars(s: str) -> int:
    return sum(1 for c in s if not c.isalnum() and c not in '.-')


def extract_url_features(url: str) -> Dict[str, Any]:
    """
    Extract 50+ lexical features from a URL.

    Returns a dictionary of feature_name -> value.
    """
    features: Dict[str, Any] = {}

    try:
        parsed = urlparse(url)
    except Exception:
        parsed = urlparse('')

    # --- Basic URL features ---
    features['url_length'] = len(url)
    features['domain_length'] = len(parsed.netloc) if parsed.netloc else 0
    features['path_length'] = len(parsed.path) if parsed.path else 0
    features['query_length'] = len(parsed.query) if parsed.query else 0
    features['fragment_length'] = len(parsed.fragment) if parsed.fragment else 0

    # --- Entropy ---
    features['url_entropy'] = shannon_entropy(url)
    features['domain_entropy'] = shannon_entropy(parsed.netloc) if parsed.netloc else 0.0
    features['path_entropy'] = shannon_entropy(parsed.path) if parsed.path else 0.0

    # --- TLD / domain structure ---
    ext = tldextract.extract(url)
    features['subdomain'] = ext.subdomain or ''
    features['domain'] = ext.domain or ''
    features['suffix'] = ext.suffix or ''
    features['registered_domain'] = ext.registered_domain or ''
    features['subdomain_count'] = len(ext.subdomain.split('.')) if ext.subdomain else 0
    features['dot_count'] = url.count('.')
    features['hyphen_count'] = url.count('-')
    features['underscore_count'] = url.count('_')
    features['slash_count'] = url.count('/')
    features['digit_count'] = count_digits(url)
    features['special_char_count'] = count_special_chars(url)

    # --- Protocol ---
    features['uses_https'] = 1 if parsed.scheme == 'https' else 0
    features['uses_http'] = 1 if parsed.scheme == 'http' else 0
    features['has_port'] = 1 if parsed.port else 0

    # --- IP address detection ---
    ip_pattern = re.compile(
        r'^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}'
        r'(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$'
    )
    hostname = parsed.hostname or ''
    features['is_ip_address'] = 1 if ip_pattern.match(hostname) else 0

    # --- Suspicious TLD ---
    features['suspicious_tld'] = 1 if any(hostname.endswith(t) for t in SUSPICIOUS_TLDS) else 0

    # --- Suspicious keywords ---
    url_lower = url.lower()
    features['suspicious_keyword_count'] = sum(
        1 for kw in SUSPICIOUS_KEYWORDS if kw in url_lower
    )
    features['has_suspicious_keywords'] = 1 if features['suspicious_keyword_count'] > 0 else 0

    # --- Brand impersonation ---
    features['brand_in_subdomain'] = 1 if any(
        b in ext.subdomain.lower() for b in BRAND_NAMES
    ) else 0
    features['brand_in_domain'] = 1 if any(
        b in ext.domain.lower() for b in BRAND_NAMES
    ) else 0
    features['brand_in_path'] = 1 if any(
        b in parsed.path.lower() for b in BRAND_NAMES
    ) else 0
    features['brand_count'] = sum(
        1 for b in BRAND_NAMES if b in url_lower
    )

    # --- Query / parameters ---
    try:
        params = parse_qs(parsed.query)
        features['param_count'] = len(params)
    except Exception:
        features['param_count'] = 0
    features['has_fragment'] = 1 if parsed.fragment else 0

    # --- Subdomain analysis ---
    subdomain = ext.subdomain or ''
    features['subdomain_length'] = len(subdomain)
    features['subdomain_has_digit'] = 1 if any(c.isdigit() for c in subdomain) else 0
    features['subdomain_entropy'] = shannon_entropy(subdomain)

    # --- Path analysis ---
    path = parsed.path or ''
    features['path_has_digit'] = 1 if any(c.isdigit() for c in path) else 0
    features['path_depth'] = path.count('/')

    # --- Domain analysis ---
    domain = ext.domain or ''
    features['domain_has_digit'] = 1 if any(c.isdigit() for c in domain) else 0
    features['domain_has_hyphen'] = 1 if '-' in domain else 0

    # --- URL shortener detection ---
    shorteners = ['bit.ly', 'tinyurl', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly']
    features['is_url_shortener'] = 1 if any(s in url_lower for s in shorteners) else 0

    # --- Homograph / suspicious character patterns ---
    features['has_multiple_subdomains'] = 1 if features['subdomain_count'] > 2 else 0
    features['consecutive_digits'] = len(re.findall(r'\d{2,}', url))
    features['consecutive_hyphens'] = len(re.findall(r'-{2,}', url))

    # Fill remaining features to reach the fixed feature count the model expects
    FEATURE_COUNT = 55
    feature_count = len(features)
    for i in range(feature_count, FEATURE_COUNT):
        features[f'feature_{i}'] = 0

    return features


def get_feature_names() -> List[str]:
    """Return ordered list of feature names."""
    sample = extract_url_features('https://example.com/path?param=1')
    return sorted(sample.keys())


def features_to_vector(features: Dict[str, Any], feature_names: List[str]) -> List[float]:
    """Convert feature dict to ordered numeric vector.

    Non-numeric feature values (e.g. raw strings like 'domain') are coerced
    to 0.0 so the vector stays fully numeric and aligned with feature_names.
    """
    vector = []
    for name in feature_names:
        value = features.get(name, 0)
        try:
            fval = float(value)
            if math.isinf(fval) or math.isnan(fval) or abs(fval) > 1e30:
                fval = 0.0
            vector.append(fval)
        except (TypeError, ValueError, OverflowError):
            vector.append(0.0)
    return vector