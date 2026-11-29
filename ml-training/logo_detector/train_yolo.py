"""
PhishGuard AI - Logo Detector Training
Trains YOLOv8 for brand logo detection in email screenshots
"""

import argparse
import logging
import os
import shutil
from pathlib import Path
from typing import Dict, List

import yaml
from ultralytics import YOLO

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

BRAND_CLASSES = [
    "paypal", "amazon", "apple", "microsoft", "google",
    "facebook", "instagram", "whatsapp", "linkedin", "twitter",
    "github", "gitlab", "bitbucket", "dropbox", "onedrive",
    "icloud", "gmail", "outlook", "yahoo", "hotmail",
    "protonmail", "chase", "bankofamerica", "wellsfargo", "citibank",
    "hsbc", "barclays", "santander", "americanexpress", "discover",
    "capitalone", "venmo", "cashapp", "zelle", "paytm",
    "phonepe", "gpay", "googlepay", "amazonpay", "flipkart",
    "myntra", "netflix", "spotify", "steam", "epicgames",
    "discord", "slack", "teams", "zoom", "adobe",
    "salesforce", "stripe", "shopify", "wordpress", "godaddy"
]

def prepare_yolo_dataset(data_dir: str, output_dir: str, val_split: float = 0.2):
    from sklearn.model_selection import train_test_split
    import cv2

    data_path = Path(data_dir)
    output_path = Path(output_dir)

    for split in ['train', 'val']:
        for subdir in ['images', 'labels']:
            (output_path / split / subdir).mkdir(parents=True, exist_ok=True)

    class_to_idx = {cls: idx for idx, cls in enumerate(BRAND_CLASSES)}

    image_files = list(data_path.glob('**/*.jpg')) + list(data_path.glob('**/*.png')) + list(data_path.glob('**/*.jpeg'))
    logger.info(f"Found {len(image_files)} images")

    annotations = []
    for img_file in image_files:
        brand = infer_brand_from_path(img_file)
        if brand and brand in class_to_idx:
            annotations.append((img_file, brand))

    logger.info(f"Found {len(annotations)} labeled images")

    train_anns, val_anns = train_test_split(annotations, test_size=val_split, random_state=42, stratify=[a[1] for a in annotations])

    for split, anns in [('train', train_anns), ('val', val_anns)]:
        for img_file, brand in anns:
            dst_img = output_path / split / 'images' / img_file.name
            shutil.copy2(img_file, dst_img)

            label_file = output_path / split / 'labels' / f"{img_file.stem}.txt"
            with open(label_file, 'w') as f:
                class_id = class_to_idx[brand]
                f.write(f"{class_id} 0.5 0.5 0.8 0.8\n")

    data_yaml = {
        'path': str(output_path.absolute()),
        'train': 'train/images',
        'val': 'val/images',
        'nc': len(BRAND_CLASSES),
        'names': BRAND_CLASSES
    }

    with open(output_path / 'data.yaml', 'w') as f:
        yaml.dump(data_yaml, f, default_flow_style=False)

    logger.info(f"Dataset prepared at {output_path}")
    logger.info(f"Train: {len(train_anns)}, Val: {len(val_anns)}")

    return str(output_path / 'data.yaml')

def infer_brand_from_path(filepath: Path) -> str:
    parts = [p.lower() for p in filepath.parts]
    for brand in BRAND_CLASSES:
        if brand in parts:
            return brand
    return None

def create_synthetic_dataset(output_dir: str, n_per_class: int = 50):
    import cv2
    import numpy as np
    from PIL import Image, ImageDraw, ImageFont

    output_path = Path(output_dir)
    output_path.mkdir(parents=True, exist_ok=True)

    for brand in BRAND_CLASSES:
        brand_dir = output_path / brand
        brand_dir.mkdir(exist_ok=True)

        for i in range(n_per_class):
            img = np.ones((640, 640, 3), dtype=np.uint8) * 255
            pil_img = Image.fromarray(img)
            draw = ImageDraw.Draw(pil_img)

            try:
                font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 48)
            except:
                font = ImageFont.load_default()

            text = brand.upper()
            bbox = draw.textbbox((0, 0), text, font=font)
            text_w = bbox[2] - bbox[0]
            text_h = bbox[3] - bbox[1]
            x = (640 - text_w) // 2
            y = (640 - text_h) // 2
            draw.text((x, y), text, fill=(0, 0, 0), font=font)

            noise = np.random.randint(0, 30, (640, 640, 3), dtype=np.uint8)
            img = cv2.add(np.array(pil_img), noise)

            cv2.imwrite(str(brand_dir / f"{brand}_{i:04d}.jpg"), img)

    logger.info(f"Created synthetic dataset at {output_path}")

def train_yolo(data_yaml: str, epochs: int = 50, imgsz: int = 640, batch: int = 16, model_size: str = 'n'):
    logger.info(f"Training YOLOv8{model_size} on {data_yaml}")

    model = YOLO(f'yolov8{model_size}.pt')

    results = model.train(
        data=data_yaml,
        epochs=epochs,
        imgsz=imgsz,
        batch=batch,
        device='auto',
        workers=4,
        patience=10,
        save=True,
        save_period=10,
        cache=True,
        augment=True,
        degrees=10,
        translate=0.1,
        scale=0.5,
        shear=2,
        perspective=0.001,
        flipud=0.0,
        fliplr=0.5,
        mosaic=1.0,
        mixup=0.1,
        copy_paste=0.1,
    )

    metrics = model.val()
    logger.info(f"Validation mAP50: {metrics.box.map50:.4f}")
    logger.info(f"Validation mAP50-95: {metrics.box.map:.4f}")

    export_path = model.export(format='onnx', imgsz=imgsz, simplify=True)
    logger.info(f"Model exported to ONNX: {export_path}")

    return model, results

def export_for_browser(model_path: str, output_dir: str):
    import json
    from ultralytics import YOLO

    model = YOLO(model_path)
    onnx_path = model.export(format='onnx', imgsz=640, simplify=True)

    output_path = Path(output_dir)
    output_path.mkdir(parents=True, exist_ok=True)

    shutil.copy2(onnx_path, output_path / 'logo_detector.onnx')

    metadata = {
        'model_type': 'YOLOv8',
        'task': 'detect',
        'classes': BRAND_CLASSES,
        'nc': len(BRAND_CLASSES),
        'input_shape': [1, 3, 640, 640],
        'conf_threshold': 0.25,
        'iou_threshold': 0.45,
        'max_det': 100
    }

    with open(output_path / 'logo_detector_metadata.json', 'w') as f:
        json.dump(metadata, f, indent=2)

    logger.info(f"Browser-ready model saved to {output_path}")

def main():
    parser = argparse.ArgumentParser(description='Train PhishGuard Logo Detector (YOLOv8)')
    parser.add_argument('--data-dir', default='data/logos', help='Directory with logo images organized by brand folder')
    parser.add_argument('--dataset-dir', default='datasets/logo_detector', help='Output directory for YOLO dataset')
    parser.add_argument('--model-dir', default='models/logo_detector', help='Output directory for trained model')
    parser.add_argument('--epochs', type=int, default=50, help='Training epochs')
    parser.add_argument('--imgsz', type=int, default=640, help='Image size')
    parser.add_argument('--batch', type=int, default=16, help='Batch size')
    parser.add_argument('--model-size', default='n', choices=['n', 's', 'm', 'l', 'x'], help='YOLOv8 model size')
    parser.add_argument('--synthetic', action='store_true', help='Create synthetic dataset for testing')
    parser.add_argument('--export-browser', action='store_true', help='Export ONNX for browser inference')
    args = parser.parse_args()

    if args.synthetic:
        create_synthetic_dataset(args.data_dir)

    data_yaml = prepare_yolo_dataset(args.data_dir, args.dataset_dir)

    model, results = train_yolo(
        data_yaml,
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        model_size=args.model_size
    )

    if args.export_browser:
        export_for_browser(str(model.trainer.best), args.model_dir)

    logger.info("Training complete!")

if __name__ == '__main__':
    main()