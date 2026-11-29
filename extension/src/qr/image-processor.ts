/**
 * PhishGuard AI - Image Processor
 * Handles file upload, clipboard paste, and camera frame conversion to ImageBitmap
 */

import type { ProcessedImage, ImageSource, QRError, QRErrorCode } from './types';

// ============================================
// Configuration
// ============================================

const MAX_DIMENSION = 1920;
const SUPPORTED_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/bmp',
  'image/gif',
  'image/tiff',
];

// ============================================
// Main Processor Class
// ============================================

export class ImageProcessor {
  private maxDimension: number;

  constructor(maxDimension: number = MAX_DIMENSION) {
    this.maxDimension = maxDimension;
  }

  // ============================================
  // Public API
  // ============================================

  /**
   * Process a File object (from drag-drop or file input)
   */
  async fromFile(file: File): Promise<ProcessedImage> {
    this.validateFile(file);

    const bitmap = await this.createBitmapFromFile(file);
    const oriented = await this.correctOrientation(bitmap, file);

    return {
      bitmap: oriented,
      width: oriented.width,
      height: oriented.height,
      source: 'file',
      timestamp: Date.now(),
      originalFile: file,
    };
  }

  /**
   * Process image from clipboard (paste)
   */
  async fromClipboard(): Promise<ProcessedImage> {
    if (!navigator.clipboard?.read) {
      throw this.createError('CLIPBOARD_UNSUPPORTED', 'Clipboard API not available');
    }

    try {
      const clipboardItems = await navigator.clipboard.read();

      for (const item of clipboardItems) {
        // Find image type
        const imageType = item.types.find((type) => type.startsWith('image/'));
        if (!imageType) continue;

        const blob = await item.getType(imageType);
        return this.fromBlob(blob, 'clipboard');
      }

      throw this.createError('NO_IMAGE_IN_CLIPBOARD', 'No image found in clipboard');
    } catch (err) {
      if (err instanceof QRError) throw err;
      throw this.createError('CLIPBOARD_READ_FAILED', 'Failed to read clipboard', { originalError: String(err) });
    }
  }

  /**
   * Process from data URL (base64)
   */
  async fromDataUrl(dataUrl: string): Promise<ProcessedImage> {
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    return this.fromBlob(blob, 'data-url');
  }

  /**
   * Convert ImageBitmap to ImageData for ZXing
   */
  async toImageData(bitmap: ImageBitmap): Promise<ImageData> {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      throw this.createError('CANVAS_CONTEXT_FAILED', 'Failed to get OffscreenCanvas context');
    }

    ctx.drawImage(bitmap, 0, 0);
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  }

  /**
   * Downsample ImageBitmap if too large
   */
  async downsampleIfNeeded(bitmap: ImageBitmap): Promise<ImageBitmap> {
    if (bitmap.width <= this.maxDimension && bitmap.height <= this.maxDimension) {
      return bitmap;
    }

    const scale = Math.min(
      this.maxDimension / bitmap.width,
      this.maxDimension / bitmap.height
    );

    const newWidth = Math.round(bitmap.width * scale);
    const newHeight = Math.round(bitmap.height * scale);

    const canvas = new OffscreenCanvas(newWidth, newHeight);
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      throw this.createError('CANVAS_CONTEXT_FAILED', 'Failed to get OffscreenCanvas context for downsample');
    }

    // High quality downscaling
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, newWidth, newHeight);

    return canvas.transferToImageBitmap();
  }

  // ============================================
  // Private Methods
  // ============================================

  private validateFile(file: File): void {
    if (!SUPPORTED_MIME_TYPES.includes(file.type)) {
      throw this.createError(
        'UNSUPPORTED_FILE_TYPE',
        `Unsupported file type: ${file.type}. Supported: ${SUPPORTED_MIME_TYPES.join(', ')}`
      );
    }

    // Check file size (max 10MB)
    if (file.size > 10 * 1024 * 1024) {
      throw this.createError('FILE_TOO_LARGE', 'File size exceeds 10MB limit');
    }
  }

  private async createBitmapFromFile(file: File): Promise<ImageBitmap> {
    // Use createImageBitmap for efficient decoding
    try {
      return await createImageBitmap(file);
    } catch {
      // Fallback: blob -> bitmap
      return createImageBitmap(await file.slice().arrayBuffer());
    }
  }

  private async fromBlob(blob: Blob, source: ImageSource): Promise<ProcessedImage> {
    const bitmap = await createImageBitmap(blob);
    const downsampled = await this.downsampleIfNeeded(bitmap);

    return {
      bitmap: downsampled,
      width: downsampled.width,
      height: downsampled.height,
      source,
      timestamp: Date.now(),
    };
  }

  private async correctOrientation(bitmap: ImageBitmap, file: File): Promise<ImageBitmap> {
    // For now, skip EXIF orientation correction
    // Would need exif-js or similar library
    // TODO: Implement EXIF orientation handling
    return bitmap;
  }

  private createError(code: QRErrorCode, message: string, details?: Record<string, unknown>): QRError {
    return new QRError(message, code, details);
  }
}

// ============================================
// Utility Functions
// ============================================

/**
 * Create a thumbnail data URL from ImageBitmap
 */
export async function createThumbnail(
  bitmap: ImageBitmap,
  maxSize: number = 128,
  quality: number = 0.7
): Promise<string> {
  const scale = Math.min(maxSize / bitmap.width, maxSize / bitmap.height);
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Failed to get canvas context for thumbnail');
  }

  ctx.drawImage(bitmap, 0, 0, width, height);

  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  return blobToDataUrl(blob);
}

/**
 * Convert blob to data URL
 */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Extract frames from video element for camera scanning
 */
export async function captureVideoFrame(video: HTMLVideoElement): Promise<ImageBitmap> {
  if (video.readyState < 2) {
    throw new Error('Video not ready for frame capture');
  }

  const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight);
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Failed to get canvas context for video capture');
  }

  ctx.drawImage(video, 0, 0);
  return canvas.transferToImageBitmap();
}

/**
 * Crop ImageBitmap to region of interest
 */
export async function cropToROI(
  bitmap: ImageBitmap,
  roi: { x: number; y: number; width: number; height: number } // 0-1 relative
): Promise<ImageBitmap> {
  const x = Math.round(bitmap.width * roi.x);
  const y = Math.round(bitmap.height * roi.y);
  const width = Math.round(bitmap.width * roi.width);
  const height = Math.round(bitmap.height * roi.height);

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Failed to get canvas context for ROI crop');
  }

  ctx.drawImage(bitmap, x, y, width, height, 0, 0, width, height);
  return canvas.transferToImageBitmap();
}