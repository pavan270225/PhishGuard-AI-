"""
PhishGuard AI - URL Classifier Training
Trains Random Forest + NLP models for phishing URL detection
"""

import argparse
import json
import logging
import os
import pickle
import warnings
from pathlib import Path
from typing import List, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import classification_report, confusion_matrix, roc_auc_score
from sklearn.model_selection import cross_val_score, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

warnings.filterwarnings('ignore')

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

def extract_lexical_features(url: str) -> dict:
    """Extract 50+ lexical features from URL"""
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

def extract_nlp_features(texts: List[str], max_features: int = 5000) -> Tuple[np.ndarray, TfidfVectorizer]:
    vectorizer = TfidfVectorizer(analyzer='char_wb', ngram_range=(3, 5), max_features=max_features, lowercase=True, strip_accents='unicode')
    X = vectorizer.fit_transform(texts)
    return X.toarray(), vectorizer

def load_phishtank_data(filepath: str) -> pd.DataFrame:
    df = pd.read_csv(filepath)
    df = df[df['verified'] == 'yes']
    df = df[df['online'] == 'yes']
    df['label'] = 1
    df = df[['url', 'label']].drop_duplicates(subset=['url'])
    logger.info(f"Loaded {len(df)} phishing URLs from PhishTank")
    return df

def load_openphish_data(filepath: str) -> pd.DataFrame:
    urls = []
    with open(filepath, 'r') as f:
        for line in f:
            url = line.strip()
            if url:
                urls.append({'url': url, 'label': 1})
    df = pd.DataFrame(urls).drop_duplicates(subset=['url'])
    logger.info(f"Loaded {len(df)} phishing URLs from OpenPhish")
    return df

def load_tranco_data(filepath: str, limit: int = 100000) -> pd.DataFrame:
    df = pd.read_csv(filepath, header=None, names=['rank', 'domain'])
    df = df.head(limit)
    df['url'] = 'https://' + df['domain']
    df['label'] = 0
    df = df[['url', 'label']]
    logger.info(f"Loaded {len(df)} legitimate URLs from Tranco")
    return df

def load_alexa_data(filepath: str, limit: int = 100000) -> pd.DataFrame:
    df = pd.read_csv(filepath)
    df = df.head(limit)
    df['url'] = 'https://' + df['domain']
    df['label'] = 0
    df = df[['url', 'label']]
    logger.info(f"Loaded {len(df)} legitimate URLs from Alexa")
    return df

def create_synthetic_phishing(n: int = 5000) -> pd.DataFrame:
    import random
    brands = ['paypal', 'amazon', 'apple', 'microsoft', 'google', 'facebook', 'instagram', 'whatsapp', 'linkedin', 'twitter', 'github', 'netflix', 'spotify', 'chase', 'bankofamerica', 'wellsfargo']
    tlds = ['xyz', 'top', 'online', 'site', 'space', 'tech', 'store', 'click', 'link', 'buzz', 'club', 'win', 'loan', 'cf', 'ga', 'tk', 'ml', 'gq']
    paths = ['login', 'signin', 'verify', 'secure', 'account', 'update', 'confirm', 'security', 'auth', 'credential', 'password', 'username']
    shorteners = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd']

    urls = []
    for _ in range(n):
        brand = random.choice(brands)
        tld = random.choice(tlds)
        path = random.choice(paths)
        pattern = random.choice([
            f"https://{brand}-{random.randint(1,999)}.{tld}/{path}",
            f"https://{brand}.{random.choice(['com', 'net', 'org'])}.{tld}/{path}",
            f"https://{brand}{random.randint(10,999)}.{tld}/{path}",
            f"https://security-{brand}.{tld}/{path}",
            f"https://{brand}-security.{tld}/{path}",
            f"https://verify-{brand}.{tld}/{path}",
            f"https://{brand}.{tld}/{path}?session={random.randint(100000,999999)}",
            f"https://{random.choice(shorteners)}/{random.randint(100000,999999)}",
            f"http://{random.randint(1,255)}.{random.randint(1,255)}.{random.randint(1,255)}.{random.randint(1,255)}/{path}",
        ])
        urls.append({'url': pattern, 'label': 1})

    df = pd.DataFrame(urls).drop_duplicates(subset=['url'])
    logger.info(f"Generated {len(df)} synthetic phishing URLs")
    return df

def prepare_dataset(data_dir: str, max_legitimate: int = 50000) -> Tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    data_path = Path(data_dir)
    phishing_dfs = []
    legitimate_dfs = []

    phishtank_file = data_path / 'phishtank.csv'
    if phishtank_file.exists():
        phishing_dfs.append(load_phishtank_data(str(phishtank_file)))

    openphish_file = data_path / 'openphish.txt'
    if openphish_file.exists():
        phishing_dfs.append(load_openphish_data(str(openphish_file)))

    phishing_dfs.append(create_synthetic_phishing(10000))

    tranco_file = data_path / 'tranco_top1m.csv'
    if tranco_file.exists():
        legitimate_dfs.append(load_tranco_data(str(tranco_file), max_legitimate))

    alexa_file = data_path / 'alexa_top1m.csv'
    if alexa_file.exists():
        legitimate_dfs.append(load_alexa_data(str(alexa_file), max_legitimate))

    if not legitimate_dfs:
        legitimate_domains = ['google.com', 'youtube.com', 'facebook.com', 'twitter.com', 'instagram.com', 'linkedin.com', 'github.com', 'stackoverflow.com', 'wikipedia.org', 'amazon.com', 'netflix.com', 'microsoft.com', 'apple.com', 'adobe.com', 'salesforce.com', 'dropbox.com', 'slack.com', 'zoom.us', 'notion.so', 'figma.com']
        legit_urls = [{'url': f'https://{d}', 'label': 0} for d in legitimate_domains]
        legitimate_dfs.append(pd.DataFrame(legit_urls))
        logger.warning("No external legitimate data found, using minimal synthetic data")

    phishing_df = pd.concat(phishing_dfs, ignore_index=True).drop_duplicates(subset=['url'])
    legitimate_df = pd.concat(legitimate_dfs, ignore_index=True).drop_duplicates(subset=['url'])

    min_samples = min(len(phishing_df), len(legitimate_df))
    if len(phishing_df) > min_samples:
        phishing_df = phishing_df.sample(n=min_samples, random_state=42)
    if len(legitimate_df) > min_samples:
        legitimate_df = legitimate_df.sample(n=min_samples, random_state=42)

    df = pd.concat([phishing_df, legitimate_df], ignore_index=True)
    df = df.sample(frac=1, random_state=42).reset_index(drop=True)

    logger.info(f"Final dataset: {len(df)} samples ({len(phishing_df)} phishing, {len(legitimate_df)} legitimate)")
    return df, phishing_df, legitimate_df

def train_model(df: pd.DataFrame, output_dir: str, use_nlp: bool = True):
    from sklearn.model_selection import GridSearchCV

    logger.info("Extracting lexical features...")
    lexical_features = df['url'].apply(extract_lexical_features)
    X_lexical = pd.DataFrame(lexical_features.tolist())
    X_lexical = X_lexical.fillna(0)

    y = df['label'].values

    if use_nlp:
        logger.info("Extracting NLP features (TF-IDF)...")
        X_nlp, vectorizer = extract_nlp_features(df['url'].tolist())
        logger.info(f"NLP feature shape: {X_nlp.shape}")
        X = np.hstack([X_lexical.values, X_nlp])
        logger.info(f"Combined feature shape: {X.shape}")
    else:
        X = X_lexical.values
        vectorizer = None

    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)

    scaler = StandardScaler()
    X_train_scaled = scaler.fit_transform(X_train)
    X_test_scaled = scaler.transform(X_test)

    logger.info("Training Random Forest...")
    rf = RandomForestClassifier(n_estimators=200, max_depth=20, min_samples_split=5, min_samples_leaf=2, class_weight='balanced', random_state=42, n_jobs=-1, verbose=1)
    rf.fit(X_train_scaled, y_train)

    y_pred = rf.predict(X_test_scaled)
    y_proba = rf.predict_proba(X_test_scaled)[:, 1]

    logger.info("\nClassification Report:")
    logger.info(classification_report(y_test, y_pred, target_names=['Legitimate', 'Phishing']))
    logger.info(f"ROC-AUC: {roc_auc_score(y_test, y_proba):.4f}")

    feature_names = list(X_lexical.columns) + [f'nlp_{i}' for i in range(X_nlp.shape[1])] if use_nlp else list(X_lexical.columns)
    importances = rf.feature_importances_
    top_idx = np.argsort(importances)[-20:][::-1]

    logger.info("\nTop 20 Features:")
    for idx in top_idx:
        if idx < len(feature_names):
            logger.info(f"  {feature_names[idx]}: {importances[idx]:.4f}")

    output_path = Path(output_dir)
    output_path.mkdir(parents=True, exist_ok=True)

    joblib.dump(rf, output_path / 'url_classifier_rf.pkl')
    joblib.dump(scaler, output_path / 'feature_scaler.pkl')
    if vectorizer:
        joblib.dump(vectorizer, output_path / 'tfidf_vectorizer.pkl')

    with open(output_path / 'feature_names.json', 'w') as f:
        json.dump(feature_names, f)

    metadata = {
        'model_type': 'RandomForest',
        'n_estimators': 200,
        'max_depth': 20,
        'use_nlp': use_nlp,
        'n_features': X.shape[1],
        'n_samples_train': len(X_train),
        'n_samples_test': len(X_test),
        'roc_auc': float(roc_auc_score(y_test, y_proba)),
        'feature_names': feature_names
    }
    with open(output_path / 'model_metadata.json', 'w') as f:
        json.dump(metadata, f, indent=2)

    logger.info(f"\nModel saved to {output_path}")
    return rf, scaler, vectorizer

def export_onnx(model, scaler, output_dir: str):
    try:
        import skl2onnx
        from skl2onnx import convert_sklearn
        from skl2onnx.common.data_types import FloatTensorType

        logger.info("Exporting to ONNX...")
        from sklearn.pipeline import Pipeline
        pipeline = Pipeline([('scaler', scaler), ('classifier', model)])
        initial_type = [('float_input', FloatTensorType([None, model.n_features_in_]))]
        onnx_model = convert_sklearn(pipeline, initial_types=initial_type)

        with open(Path(output_dir) / 'url_classifier.onnx', 'wb') as f:
            f.write(onnx_model.SerializeToString())
        logger.info("ONNX export successful")
    except ImportError:
        logger.warning("skl2onnx not installed, skipping ONNX export")
    except Exception as e:
        logger.error(f"ONNX export failed: {e}")

def main():
    parser = argparse.ArgumentParser(description='Train PhishGuard URL Classifier')
    parser.add_argument('--data-dir', default='data', help='Directory with training data')
    parser.add_argument('--output-dir', default='models/url_classifier', help='Output directory')
    parser.add_argument('--no-nlp', action='store_true', help='Disable NLP features')
    parser.add_argument('--export-onnx', action='store_true', help='Export to ONNX')
    args = parser.parse_args()

    df, _, _ = prepare_dataset(args.data_dir)
    model, scaler, vectorizer = train_model(df, args.output_dir, use_nlp=not args.no_nlp)

    if args.export_onnx:
        export_onnx(model, scaler, args.output_dir)

    logger.info("Training complete!")

if __name__ == '__main__':
    main()