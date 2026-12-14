"""
PhishGuard AI - Dataset Download Script

Downloads training/evaluation datasets for the phishing detection system.

Usage:
    python download_datasets.py [--phishtank-key API_KEY] [--all]

Datasets:
    - Tranco Top 1M (legitimate domains, negative class)
    - PhishTank (phishing URLs, positive class) - requires API key
    - OpenPhish (phishing URLs, positive class) - may require subscription

Output structure:
    data/urls/legitimate/   -> Tranco top domains + starter list
    data/urls/phishing/     -> PhishTank + OpenPhish URLs
"""

import argparse
import csv
import os
import shutil
import sys
import zipfile
from pathlib import Path
from urllib.request import urlretrieve
from urllib.error import URLError, HTTPError

# Project root
PROJECT_ROOT = Path(__file__).parent
DATA_DIR = PROJECT_ROOT / "data" / "urls"

# Dataset URLs
TRANCO_URLS = [
    "https://tranco-list.eu/download/daily/top-1m.csv.zip",
    "https://tranco-list.eu/top/1m.csv",
]
PHISHTANK_URL = "https://data.phishtank.com/data/{api_key}/online-valid.csv"
OPENPHISH_URL = "https://openphish.com/feed.txt"


def ensure_dirs():
    """Create data directory structure."""
    (DATA_DIR / "legitimate").mkdir(parents=True, exist_ok=True)
    (DATA_DIR / "phishing").mkdir(parents=True, exist_ok=True)
    print(f"[OK] Data directories ready at {DATA_DIR}")


def download_tranco():
    """Download Tranco Top 1M legitimate domains."""
    print("[*] Downloading Tranco Top 1M (legitimate domains)...")
    output_path = DATA_DIR / "legitimate" / "tranco-top-1m.csv"

    for url in TRANCO_URLS:
        try:
            if url.endswith('.zip'):
                zip_path = DATA_DIR / "legitimate" / "tranco-top-1m.csv.zip"
                urlretrieve(url, zip_path)
                # Decompress ZIP
                with zipfile.ZipFile(zip_path, 'r') as zf:
                    # Find CSV inside
                    csv_name = next((n for n in zf.namelist() if n.endswith('.csv')), None)
                    if csv_name:
                        zf.extract(csv_name, DATA_DIR / "legitimate")
                        (DATA_DIR / "legitimate" / csv_name).rename(output_path)
                    else:
                        raise ValueError("No CSV found in ZIP")
                zip_path.unlink()
            else:
                urlretrieve(url, output_path)
            print(f"[OK] Tranco downloaded: {output_path} ({output_path.stat().st_size / 1024 / 1024:.1f} MB)")
            return True
        except (URLError, HTTPError, zipfile.BadZipFile, ValueError) as e:
            print(f"    Failed {url}: {e}")
            continue

    print("[WARN] Tranco download failed — using starter domains instead")
    starter_path = DATA_DIR / "legitimate" / "starter-domains.txt"
    if starter_path.exists():
        print(f"[OK] Starter domains available: {starter_path}")
    return False


def download_phishtank(api_key: str):
    """Download PhishTank phishing URLs."""
    print("[*] Downloading PhishTank (phishing URLs)...")
    url = PHISHTANK_URL.format(api_key=api_key)
    output_path = DATA_DIR / "phishing" / "phishtank-online-valid.csv"
    try:
        urlretrieve(url, output_path)
        print(f"[OK] PhishTank downloaded: {output_path} ({output_path.stat().st_size / 1024 / 1024:.1f} MB)")
    except (URLError, HTTPError) as e:
        print(f"[ERR] Failed to download PhishTank: {e}")
        print("    Hint: Get a free API key at https://www.phishtank.com/developer_info.php")
        return False
    return True


def download_openphish():
    """Download OpenPhish phishing URL feed."""
    print("[*] Downloading OpenPhish (phishing URLs)...")
    output_path = DATA_DIR / "phishing" / "openphish-feed.txt"
    try:
        urlretrieve(OPENPHISH_URL, output_path)
        print(f"[OK] OpenPhish downloaded: {output_path} ({output_path.stat().st_size / 1024 / 1024:.1f} MB)")
    except (URLError, HTTPError) as e:
        print(f"[ERR] Failed to download OpenPhish: {e}")
        print("    OpenPhish may require a subscription now.")
        return False
    return True




def count_lines(path: Path) -> int:
    """Count non-empty lines in a file."""
    if not path.exists():
        return 0
    with open(path, "r", encoding="utf-8", errors="ignore") as f:
        return sum(1 for line in f if line.strip() and not line.startswith("#"))


def main():
    parser = argparse.ArgumentParser(description="Download PhishGuard AI datasets")
    parser.add_argument("--phishtank-key", type=str, help="PhishTank API key")
    parser.add_argument("--all", action="store_true", help="Download all available datasets")
    args = parser.parse_args()

    ensure_dirs()

    if args.all or not any([args.phishtank_key]):
        download_tranco()

    if args.phishtank_key:
        download_phishtank(args.phishtank_key)

    if args.all:
        download_openphish()

    # Summary
    print("\n" + "=" * 50)
    print("DATASET DOWNLOAD SUMMARY")
    print("=" * 50)

    legitimate = DATA_DIR / "legitimate" / "tranco-top-1m.csv"
    starter = DATA_DIR / "legitimate" / "starter-domains.txt"
    if legitimate.exists():
        print(f"Legitimate URLs: {count_lines(legitimate):,} (Tranco)")
    elif starter.exists():
        print(f"Legitimate domains: {count_lines(starter):,} (starter list)")

    phishtank = DATA_DIR / "phishing" / "phishtank-online-valid.csv"
    if phishtank.exists():
        print(f"Phishing URLs: {count_lines(phishtank):,} (PhishTank)")

    openphish = DATA_DIR / "phishing" / "openphish-feed.txt"
    if openphish.exists():
        print(f"Phishing URLs: {count_lines(openphish):,} (OpenPhish)")

    
    print("\nNext step: Run feature extraction and model training (Phase 2)")


if __name__ == "__main__":
    main()