"""
PhishGuard AI - Model Inference Service
Serves trained ML models for URL classification and SHAP explanations
"""

import json
import logging
import os
from pathlib import Path
from typing import Dict, List, Optional, Any

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class URLPredictRequest(BaseModel):
    url: str
    explain: bool = True

class URLPredictResponse(BaseModel):
    url: str
    prediction: str
    probability: float
    risk_score: int
    shap_explanation: Optional[Dict] = None
    features: Optional[Dict] = None

class BatchPredictRequest(BaseModel):
    urls: List[str]
    explain: bool = False

def extract_lexical_features(url: str) -> dict:
    from urllib.parse import urlparse
    import re
    import math

    parsed = urlparse(url)
    hostname = parsed.netloc.lower()
    path = parsed.path
    query = parsed.query

    features = {}

    features['url_length'] = len(url)
    features['hostname_length'] = len(hostname)
    features['path_length'] = len(path)
    features['query_length'] = len(query)

    def entropy(s: str) -> float:
        if not s:
            return 0.0
        freq = {}
        for c in s:
            freq[c] = freq.get(c, 0) + 1
        ent = 0.0
        for count in freq.values():
            p = count / len(s)
            ent -= p * math.log2(p)
        return ent

    features['url_entropy'] = entropy(url)
    features['hostname_entropy'] = entropy(hostname)
    features['subdomain_count'] = max(0, hostname.count('.') - 1)

    special_chars = ['-', '_', '@', '?', '=', '&', '%', '+', '$', '!', '*', '~']
    for char in special_chars:
        key = f'count_{char.replace("@", "at").replace("?", "qm").replace("=", "eq").replace("&", "amp").replace("%", "pct").replace("+", "plus").replace("$", "dollar").replace("!", "excl").replace("*", "star").replace("~", "tilde")}'
        features[key] = url.count(char)

    features['digit_ratio'] = sum(c.isdigit() for c in url) / len(url) if url else 0
    features['hostname_digit_ratio'] = sum(c.isdigit() for c in hostname) / len(hostname) if hostname else 0
    features['is_ip'] = 1 if re.match(r'^\d{1,3}(\.\d{1,3}){3}$', hostname) else 0

    suspicious_tlds = {'xyz', 'top', 'loan', 'win', 'club', 'online', 'site', 'space', 'website', 'tech', 'store', 'fun', 'live', 'click', 'link', 'buzz', 'party', 'review', 'date', 'faith', 'stream', 'download', 'racing', 'bid', 'trade', 'webcam', 'science', 'work', 'accountant', 'cricket', 'gdn', 'mom', 'men', 'rest', 'cloud', 'earth', 'host', 'press', 'pro', 'pw', 'tk', 'ml', 'ga', 'cf', 'gq', 'cc', 'ws', 'to', 'nu', 'ms', 'vg', 'tc', 'gd', 'vc', 'mn', 'la', 'me', 'tv', 'fm', 'am'}
    tld = hostname.split('.')[-1] if '.' in hostname else hostname
    features['suspicious_tld'] = 1 if tld in suspicious_tlds else 0

    brand_keywords = ['paypal', 'amazon', 'apple', 'microsoft', 'google', 'facebook', 'instagram', 'whatsapp', 'linkedin', 'twitter', 'github', 'gitlab', 'bitbucket', 'dropbox', 'onedrive', 'icloud', 'gmail', 'outlook', 'yahoo', 'hotmail', 'protonmail', 'chase', 'bankofamerica', 'wellsfargo', 'citibank', 'hsbc', 'barclays', 'santander', 'americanexpress', 'discover', 'capitalone', 'venmo', 'cashapp', 'zelle', 'paytm', 'phonepe', 'gpay', 'googlepay', 'amazonpay']
    features['brand_in_hostname'] = sum(1 for brand in brand_keywords if brand in hostname)

    known_shorteners = {'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'adf.ly', 'bc.vc', 'cutt.ly', 'rebrand.ly', 'short.io', 'shorturl.at', 'urlzs.com', 'v.gd', 'x.co', 'yourls.org', 'lnkd.in', 'fb.me', 'g.co', 'youtu.be', 'amzn.to', 'amzn.eu'}
    features['is_shortener'] = 1 if hostname in known_shorteners else 0

    features['path_depth'] = len([p for p in path.split('/') if p])
    features['query_param_count'] = len(query.split('&')) if query else 0
    features['has_port'] = 1 if ':' in parsed.netloc and not parsed.netloc.startswith('[') else 0
    features['is_https'] = 1 if parsed.scheme == 'https' else 0
    features['has_non_ascii'] = 1 if any(ord(c) > 127 for c in hostname) else 0

    suspicious_paths = ['login', 'signin', 'verify', 'secure', 'account', 'update', 'confirm', 'bank', 'paypal', 'security', 'auth', 'credential', 'password', 'username', 'ssn', 'dob']
    features['suspicious_path_count'] = sum(1 for kw in suspicious_paths if kw in path.lower())

    suspicious_queries = ['password', 'passwd', 'pwd', 'user', 'username', 'email', 'login', 'auth', 'token', 'session', 'csrf', 'xsrf']
    features['suspicious_query_count'] = sum(1 for kw in suspicious_queries if kw in query.lower())

    features['redirect_pattern'] = 1 if any(p in path.lower() for p in ['redirect', 'goto', 'url=', 'link=', 'target=', 'dest=', 'destination=']) else 0
    features['double_slash'] = 1 if '//' in path else 0
    features['has_at_symbol'] = 1 if '@' in url else 0
    features['has_hex_encoding'] = 1 if '%' in url and any(c in url for c in '0123456789abcdefABCDEF') else 0

    return features

class ModelServer:
    def __init__(self, model_dir: str):
        self.model_dir = Path(model_dir)
        self.model = None
        self.scaler = None
        self.vectorizer = None
        self.feature_names = None
        self.metadata = None
        self.explainer = None
        self._load_model()

    def _load_model(self):
        try:
            self.model = joblib.load(self.model_dir / 'url_classifier_rf.pkl')
            self.scaler = joblib.load(self.model_dir / 'feature_scaler.pkl')
            logger.info("Loaded Random Forest model and scaler")

            vectorizer_path = self.model_dir / 'tfidf_vectorizer.pkl'
            if vectorizer_path.exists():
                self.vectorizer = joblib.load(vectorizer_path)
                logger.info("Loaded TF-IDF vectorizer")

            with open(self.model_dir / 'feature_names.json', 'r') as f:
                self.feature_names = json.load(f)

            with open(self.model_dir / 'model_metadata.json', 'r') as f:
                self.metadata = json.load(f)

            self._init_shap()
            logger.info(f"Model loaded: {self.metadata.get('model_type', 'unknown')}")
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            raise

    def _init_shap(self):
        try:
            import shap
            self.explainer = shap.TreeExplainer(self.model)
            logger.info("SHAP explainer initialized")
        except ImportError:
            logger.warning("SHAP not installed, explanations disabled")
        except Exception as e:
            logger.warning(f"SHAP initialization failed: {e}")

    def predict(self, url: str, explain: bool = True) -> Dict:
        lexical_features = extract_lexical_features(url)
        X_lexical = pd.DataFrame([lexical_features])
        lexical_cols = [f for f in self.feature_names if not f.startswith('nlp_')]
        X_lexical = X_lexical.reindex(columns=lexical_cols, fill_value=0)

        if self.vectorizer:
            X_nlp = self.vectorizer.transform([url]).toarray()
            X = np.hstack([X_lexical.values, X_nlp])
        else:
            X = X_lexical.values

        X_scaled = self.scaler.transform(X)

        proba = self.model.predict_proba(X_scaled)[0, 1]
        pred = int(proba >= 0.5)

        result = {
            'url': url,
            'prediction': 'phishing' if pred == 1 else 'legitimate',
            'probability': float(proba),
            'risk_score': int(proba * 100),
        }

        if explain and self.explainer:
            try:
                shap_values = self.explainer.shap_values(X_scaled)
                if isinstance(shap_values, list):
                    shap_values = shap_values[1]
                shap_values = shap_values[0]

                feature_importance = list(zip(self.feature_names, shap_values))
                feature_importance.sort(key=lambda x: abs(x[1]), reverse=True)
                top_features = feature_importance[:10]

                result['shap_explanation'] = {
                    'base_value': float(self.explainer.expected_value[1] if isinstance(self.explainer.expected_value, list) else self.explainer.expected_value),
                    'feature_contributions': [
                        {'feature': f, 'value': float(X_scaled[0, i]) if i < X_scaled.shape[1] else 0, 'contribution': float(v)}
                        for i, (f, v) in enumerate(top_features) if i < X_scaled.shape[1]
                    ],
                    'top_features': [
                        {'feature': f, 'contribution': float(v)} for f, v in top_features
                    ]
                }
                result['features'] = dict(zip(self.feature_names, X_scaled[0].tolist()))
            except Exception as e:
                logger.warning(f"SHAP explanation failed: {e}")

        return result

    def predict_batch(self, urls: List[str]) -> List[Dict]:
        return [self.predict(url, explain=False) for url in urls]

app = FastAPI(title="PhishGuard ML Inference", version="1.0.0")

model_server: Optional[ModelServer] = None

@app.on_event("startup")
async def startup():
    global model_server
    model_dir = os.getenv('MODEL_DIR', 'models/url_classifier')
    model_server = ModelServer(model_dir)

@app.get("/health")
async def health():
    return {"status": "healthy", "model_loaded": model_server is not None}

@app.post("/predict", response_model=URLPredictResponse)
async def predict(request: URLPredictRequest):
    if not model_server:
        raise HTTPException(status_code=503, detail="Model not loaded")
    result = model_server.predict(request.url, request.explain)
    return URLPredictResponse(**result)

@app.post("/predict/batch")
async def predict_batch(request: BatchPredictRequest):
    if not model_server:
        raise HTTPException(status_code=503, detail="Model not loaded")
    results = model_server.predict_batch(request.urls)
    return {"predictions": results}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)