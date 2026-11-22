"""
Model Training Script for PhishGuard AI URL Analyzer

Trains a Random Forest classifier on phishing vs legitimate URLs.
Usage:
    python -m app.ml.train --data-dir data/urls --model-out models/url_rf.pkl
"""

import argparse
import json
import joblib
import numpy as np
import pandas as pd
from pathlib import Path
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, confusion_matrix, roc_auc_score
from app.ml.feature_extraction import extract_url_features, get_feature_names, features_to_vector


def load_urls_from_csv(path: Path, label: int) -> pd.DataFrame:
    """Load URLs from a CSV file (assumes 'url' column or first column)."""
    df = pd.read_csv(path)
    # Find URL column
    url_col = None
    for col in df.columns:
        if 'url' in col.lower() or 'domain' in col.lower():
            url_col = col
            break
    if url_col is None:
        url_col = df.columns[0]

    urls = df[url_col].dropna().astype(str).tolist()
    # Filter out non-http URLs
    urls = [u for u in urls if u.startswith(('http://', 'https://'))]
    return pd.DataFrame({'url': urls, 'label': label})


def load_urls_from_txt(path: Path, label: int) -> pd.DataFrame:
    """Load URLs/domains from a text file (one per line)."""
    urls = []
    with open(path, 'r', encoding='utf-8', errors='ignore') as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith('#'):
                if not line.startswith(('http://', 'https://')):
                    line = 'https://' + line
                urls.append(line)
    return pd.DataFrame({'url': urls, 'label': label})


def build_dataset(data_dir: Path) -> pd.DataFrame:
    """Build combined dataset from legitimate and phishing directories."""
    frames = []

    legit_dir = data_dir / "legitimate"
    phish_dir = data_dir / "phishing"

    if legit_dir.exists():
        for f in legit_dir.iterdir():
            if f.suffix == '.csv':
                frames.append(load_urls_from_csv(f, label=0))
            elif f.suffix == '.txt':
                frames.append(load_urls_from_txt(f, label=0))

    if phish_dir.exists():
        for f in phish_dir.iterdir():
            if f.suffix == '.csv':
                frames.append(load_urls_from_csv(f, label=1))
            elif f.suffix == '.txt':
                frames.append(load_urls_from_txt(f, label=1))

    if not frames:
        raise ValueError(f"No dataset files found in {data_dir}")

    dataset = pd.concat(frames, ignore_index=True)
    dataset = dataset.drop_duplicates(subset=['url'])
    return dataset


def extract_features(dataset: pd.DataFrame) -> tuple:
    """Extract feature vectors from all URLs in dataset."""
    feature_names = get_feature_names()
    vectors = []
    labels = []
    failed = 0

    for _, row in dataset.iterrows():
        try:
            feats = extract_url_features(row['url'])
            vec = features_to_vector(feats, feature_names)
            vectors.append(vec)
            labels.append(int(row['label']))
        except Exception:
            failed += 1

    if failed > 0:
        print(f"[WARN] {failed} URLs failed feature extraction")

    X = np.array(vectors)
    y = np.array(labels)
    return X, y, feature_names


def train_model(X: np.ndarray, y: np.ndarray) -> RandomForestClassifier:
    """Train Random Forest classifier."""
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    model = RandomForestClassifier(
        n_estimators=200,
        max_depth=15,
        min_samples_split=10,
        min_samples_leaf=5,
        max_features='sqrt',
        class_weight='balanced',
        n_jobs=-1,
        random_state=42,
        verbose=1,
    )

    print(f"\n[*] Training on {len(X_train)} samples, testing on {len(X_test)} samples")
    model.fit(X_train, y_train)

    # Evaluate
    y_pred = model.predict(X_test)
    y_proba = model.predict_proba(X_test)[:, 1]

    print("\n=== Classification Report ===")
    print(classification_report(y_test, y_pred, target_names=['Legitimate', 'Phishing']))

    print("\n=== Confusion Matrix ===")
    print(confusion_matrix(y_test, y_pred))

    try:
        auc = roc_auc_score(y_test, y_proba)
        print(f"\nROC-AUC: {auc:.4f}")
    except Exception:
        pass

    return model


def main():
    parser = argparse.ArgumentParser(description="Train PhishGuard URL phishing model")
    parser.add_argument("--data-dir", type=str, default="data/urls", help="Dataset directory")
    parser.add_argument("--model-out", type=str, default="models/url_rf.pkl", help="Output model path")
    parser.add_argument("--feature-names-out", type=str, default="models/feature_names.json", help="Feature names output")
    args = parser.parse_args()

    data_dir = Path(args.data_dir)
    model_out = Path(args.model_out)
    feature_names_out = Path(args.feature_names_out)

    print(f"[*] Building dataset from {data_dir}")
    dataset = build_dataset(data_dir)
    print(f"[OK] Loaded {len(dataset)} URLs ({dataset['label'].sum()} phishing, {len(dataset) - dataset['label'].sum()} legitimate)")

    print("\n[*] Extracting features...")
    X, y, feature_names = extract_features(dataset)
    print(f"[OK] Extracted {X.shape[1]} features from {X.shape[0]} samples")

    print("\n[*] Training Random Forest...")
    model = train_model(X, y)

    # Save model
    model_out.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, model_out)
    print(f"\n[OK] Model saved to {model_out}")

    # Save feature names
    feature_names_out.parent.mkdir(parents=True, exist_ok=True)
    with open(feature_names_out, 'w') as f:
        json.dump(feature_names, f, indent=2)
    print(f"[OK] Feature names saved to {feature_names_out}")

    # Feature importance
    importance = pd.DataFrame({
        'feature': feature_names,
        'importance': model.feature_importances_
    }).sort_values('importance', ascending=False)
    print("\n=== Top 10 Feature Importance ===")
    print(importance.head(10).to_string(index=False))


if __name__ == "__main__":
    main()