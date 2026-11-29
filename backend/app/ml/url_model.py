"""
URL phishing detection model (Random Forest) with feature extraction.

Loads trained model and provides prediction with SHAP explanations.
"""

import joblib
import numpy as np
import json
from pathlib import Path
from typing import Dict, Any, Tuple, Optional, List
from app.ml.feature_extraction import extract_url_features, get_feature_names, features_to_vector


class URLPhishingModel:
    """Random Forest classifier for URL phishing detection with SHAP explanations."""

    def __init__(
        self,
        model_path: Path = None,
        feature_names_path: Path = None,
    ):
        self.model = None
        self.model_path = model_path or Path("models/url_rf.pkl")
        self.feature_names_path = feature_names_path or Path("models/feature_names.json")
        self.feature_names: List[str] = []
        self.is_loaded = False
        self._explainer = None

    def load(self) -> bool:
        """Load trained model and feature names from disk."""
        try:
            if self.model_path.exists():
                self.model = joblib.load(self.model_path)
                print(f"[OK] Model loaded from {self.model_path}")
            else:
                print(f"[WARN] Model file not found: {self.model_path}")
                return False

            if self.feature_names_path.exists():
                with open(self.feature_names_path) as f:
                    self.feature_names = json.load(f)
                print(f"[OK] Feature names loaded ({len(self.feature_names)} features)")
            else:
                print(f"[WARN] Feature names file not found: {self.feature_names_path}")
                self.feature_names = get_feature_names()

            self.is_loaded = True
            return True
        except Exception as e:
            print(f"[ERR] Failed to load model: {e}")
            return False

    def save(self, model) -> None:
        """Save trained model to disk."""
        self.model_path.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(model, self.model_path)
        self.model = model
        self.is_loaded = True

    def _get_explainer(self):
        """Lazy-load SHAP explainer."""
        if self._explainer is None and self.is_loaded:
            try:
                import shap
                self._explainer = shap.TreeExplainer(self.model)
            except Exception:
                self._explainer = None
        return self._explainer

    def predict(self, url: str) -> Tuple[int, float, Dict[str, float]]:
        """
        Predict phishing probability for a URL.

        Returns:
            (prediction, probability, feature_contributions)
            prediction: 0 = legitimate, 1 = phishing
            probability: probability of being phishing (0-1)
            feature_contributions: dict of feature_name -> contribution score
        """
        if not self.is_loaded or self.model is None:
            raise RuntimeError(
                "ML model not loaded — ensure models/url_rf.pkl exists and the "
                "app startup loaded it successfully."
            )

        # Extract features
        feats = extract_url_features(url)
        vec = np.array(features_to_vector(feats, self.feature_names)).reshape(1, -1)

        # Predict
        proba = float(self.model.predict_proba(vec)[0][1])
        prediction = int(proba > 0.5)

        # SHAP explanations
        contributions = {}
        explainer = self._get_explainer()
        if explainer is not None:
            try:
                shap_values = explainer.shap_values(vec)
                if isinstance(shap_values, list):
                    shap_values = shap_values[1]  # Positive class
                for i, name in enumerate(self.feature_names):
                    contributions[name] = float(shap_values[0][i])
            except Exception:
                pass

        return prediction, proba, contributions

    def extract_features(self, url: str) -> Dict[str, Any]:
        """Extract raw features from a URL."""
        return extract_url_features(url)


# Global model instance
url_model = URLPhishingModel()