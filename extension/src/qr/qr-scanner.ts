/**
 * PhishGuard AI - QR Scanner Orchestrator
 * Main entry point coordinating camera, decoding, heuristics, and backend fallback
 */

import type {
  QRScanOutcome,
  QRScanResult,
  QRScanError,
  ScanOptions,
  ProcessedImage,
  QRHeuristicResult,
  QRScannerSettings,
  ImageSource,
  QRError,
  QRErrorCode,
} from './types';

import { ImageProcessor } from './image-processor';
import { CameraManager, getCameraManager } from './camera-manager';
import { QRHeuristics, getQRHeuristics } from './qr-heuristics';
import { BackendClient, getBackendClient } from './backend-client';
import { DEFAULT_SCAN_OPTIONS, DEFAULT_SETTINGS, createScanResult, createScanError, isQRScanResult } from './types';

// ============================================
// QR Scanner Class
// ============================================

export class QRScanner {
  private options: ScanOptions;
  private settings: QRScannerSettings;
  private sessionId: string;
  private scanIntervalId: number | null = null;
  private isScanning = false;
  private lastDecodeTime = 0;
  private consecutiveFailures = 0;

  // Components
  private imageProcessor: ImageProcessor;
  private cameraManager: CameraManager;
  private heuristics: QRHeuristics;
  private backendClient: BackendClient;

  // Callbacks
  private onResultCallback: ((result: QRScanOutcome) => void) | null = null;
  private onErrorCallback: ((error: QRError) => void) | null = null;
  private onStateChangeCallback: ((scanning: boolean) => void) | null = null;

  constructor(settings: Partial<QRScannerSettings> = {}) {
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.options = { ...DEFAULT_SCAN_OPTIONS, ...this.settings };
    this.sessionId = this.generateSessionId();

    // Initialize components
    this.imageProcessor = new ImageProcessor(this.options.maxImageDimension);
    this.cameraManager = getCameraManager();
    this.heuristics = getQRHeuristics();
    this.backendClient = getBackendClient({ backendUrl: this.settings.backendUrl });
  }

  // ============================================
  // Public API
  // ============================================

  /**
   * Set callback for scan results
   */
  onResult(callback: (result: QRScanOutcome) => void): void {
    this.onResultCallback = callback;
  }

  /**
   * Set callback for errors
   */
  onError(callback: (error: QRError) => void): void {
    this.onErrorCallback = callback;
  }

  /**
   * Set callback for scanning state changes
   */
  onStateChange(callback: (scanning: boolean) => void): void {
    this.onStateChangeCallback = callback;
  }

  /**
   * Start camera-based scanning
   */
  async startCameraScan(videoElement: HTMLVideoElement): Promise<void> {
    if (this.isScanning) return;

    try {
      // Start camera
      await this.cameraManager.start({
        cameraFacingMode: this.options.cameraFacingMode,
        torchEnabled: this.options.torchEnabled,
      });

      // Attach video element
      this.cameraManager.attachVideoElement(videoElement);

      // Start scan loop
      this.isScanning = true;
      this.consecutiveFailures = 0;
      this.startScanLoop();
      this.notifyStateChange(true);
    } catch (err) {
      this.handleError(err);
      throw err;
    }
  }

  /**
   * Stop camera scanning
   */
  async stopCameraScan(): Promise<void> {
    this.stopScanLoop();
    await this.cameraManager.stop();
    this.cameraManager.detachVideoElement();
    this.isScanning = false;
    this.notifyStateChange(false);
  }

  /**
   * Scan a single image (file, clipboard, or data URL)
   */
  async scanImage(source: ImageSource, input: File | string): Promise<QRScanOutcome> {
    let processed: ProcessedImage;

    try {
      switch (source) {
        case 'file':
          processed = await this.imageProcessor.fromFile(input as File);
          break;
        case 'clipboard':
          processed = await this.imageProcessor.fromClipboard();
          break;
        case 'data-url':
          processed = await this.imageProcessor.fromDataUrl(input as string);
          break;
        default:
          throw createScanError('INVALID_IMAGE', `Unknown image source: ${source}`);
      }

      // Downsample if needed
      const bitmap = await this.imageProcessor.downsampleIfNeeded(processed.bitmap);

      // Decode
      return await this.decodeBitmap(bitmap, source);
    } catch (err) {
      return this.handleError(err) as QRScanError;
    }
  }

  /**
   * Update scan options
   */
  setOptions(options: Partial<ScanOptions>): void {
    this.options = { ...this.options, ...options };
  }

  /**
   * Update settings
   */
  setSettings(settings: Partial<QRScannerSettings>): void {
    this.settings = { ...this.settings, ...settings };
    this.options = { ...this.options, ...settings };
    this.backendClient.setBaseUrl(this.settings.backendUrl);
  }

  /**
   * Get current settings
   */
  getSettings(): QRScannerSettings {
    return { ...this.settings };
  }

  /**
   * Get current scan state
   */
  isActive(): boolean {
    return this.isScanning;
  }

  // ============================================
  // Private Methods
  // ============================================

  private startScanLoop(): void {
    if (this.scanIntervalId) return;

    const loop = async () => {
      if (!this.isScanning) return;

      try {
        await this.performCameraScan();
      } catch (err) {
        console.error('[QRScanner] Scan loop error:', err);
      }

      // Schedule next scan
      this.scanIntervalId = window.setTimeout(loop, this.options.scanIntervalMs);
    };

    loop();
  }

  private stopScanLoop(): void {
    if (this.scanIntervalId) {
      clearTimeout(this.scanIntervalId);
      this.scanIntervalId = null;
    }
  }

  private async performCameraScan(): Promise<void> {
    // Throttle: don't scan more than once per interval
    const now = Date.now();
    if (now - this.lastDecodeTime < this.options.scanIntervalMs) {
      return;
    }

    try {
      const bitmap = await this.cameraManager.captureFrame();
      const result = await this.decodeBitmap(bitmap, 'camera');

      if (isQRScanResult(result)) {
        this.consecutiveFailures = 0;
        this.lastDecodeTime = now;

        // Stop scanning on successful decode (optional: could continue for dynamic QR)
        if (this.options.useCamera) {
          // For dynamic QR detection, continue scanning
          // For single scan, stop: await this.stopCameraScan();
        }
      } else {
        this.consecutiveFailures++;
      }

      this.notifyResult(result);
    } catch (err) {
      this.consecutiveFailures++;
      if (this.consecutiveFailures > 10) {
        // Too many failures, maybe camera issue
        console.warn('[QRScanner] Many consecutive decode failures');
      }
    }
  }

  private async decodeBitmap(bitmap: ImageBitmap, source: ImageSource): Promise<QRScanOutcome> {
    // Try ZXing WASM first
    let result = await this.decodeWithZXing(bitmap);

    // Fallback to backend if enabled and ZXing failed
    if (!isQRScanResult(result) && this.options.enableBackendFallback) {
      console.log('[QRScanner] ZXing failed, trying backend fallback');
      result = await this.decodeWithBackend(bitmap);
    }

    // If still failed, return error
    if (!isQRScanResult(result)) {
      return result;
    }

    // Run heuristics
    let heuristicResult: QRHeuristicResult | undefined;
    if (this.options.enableHeuristics) {
      heuristicResult = await this.heuristics.analyze(result.data.rawText, this.sessionId);
    }

    // Enrich result with heuristics
    const enrichedResult: QRScanResult = {
      ...result,
      data: {
        ...result.data,
        heuristicResult,
      },
    };

    return enrichedResult;
  }

  private async decodeWithZXing(bitmap: ImageBitmap): Promise<QRScanOutcome> {
    // This would communicate with the ZXing worker
    // For now, return a placeholder - actual implementation needs worker messaging
    // TODO: Implement actual ZXing worker communication

    // Placeholder: simulate decode attempt
    return createScanError('DECODE_FAILED', 'ZXing worker not yet connected');
  }

  private async decodeWithBackend(bitmap: ImageBitmap): Promise<QRScanOutcome> {
    try {
      // Convert bitmap to blob
      const blob = await this.bitmapToBlob(bitmap);
      const response = await this.backendClient.decode(blob);

      if (!response.success || !response.data) {
        return createScanError('BACKEND_ERROR', response.error || 'Backend decode failed');
      }

      return {
        success: true,
        data: {
          rawText: response.data.rawText,
          format: response.data.format,
          timestamp: Date.now(),
          boundingBox: response.data.boundingBox,
        },
      };
    } catch (err) {
      return createScanError('BACKEND_ERROR', err instanceof Error ? err.message : 'Backend request failed');
    }
  }

  private async bitmapToBlob(bitmap: ImageBitmap): Promise<Blob> {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      throw new Error('Failed to get canvas context');
    }

    ctx.drawImage(bitmap, 0, 0);
    return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  }

  private notifyResult(result: QRScanOutcome): void {
    if (this.onResultCallback) {
      try {
        this.onResultCallback(result);
      } catch (err) {
        console.error('[QRScanner] Result callback error:', err);
      }
    }
  }

  private notifyStateChange(scanning: boolean): void {
    if (this.onStateChangeCallback) {
      try {
        this.onStateChangeCallback(scanning);
      } catch (err) {
        console.error('[QRScanner] State change callback error:', err);
      }
    }
  }

  private handleError(err: unknown): QRError {
    let error: QRError;

    if (err instanceof QRError) {
      error = err;
    } else if (err instanceof Error) {
      error = new QRError(err.message, 'UNKNOWN_ERROR', { originalError: err.stack });
    } else {
      error = new QRError(String(err), 'UNKNOWN_ERROR');
    }

    if (this.onErrorCallback) {
      try {
        this.onErrorCallback(error);
      } catch (cbErr) {
        console.error('[QRScanner] Error callback error:', cbErr);
      }
    }

    return error;
  }

  private generateSessionId(): string {
    return `qr_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  // ============================================
  // Cleanup
  // ============================================

  async destroy(): Promise<void> {
    await this.stopCameraScan();
    this.onResultCallback = null;
    this.onErrorCallback = null;
    this.onStateChangeCallback = null;
  }
}

// ============================================
// Singleton / Factory
// ============================================

let scannerInstance: QRScanner | null = null;

export function getQRScanner(settings?: Partial<QRScannerSettings>): QRScanner {
  if (!scannerInstance) {
    scannerInstance = new QRScanner(settings);
  }
  return scannerInstance;
}

export function resetQRScanner(): void {
  if (scannerInstance) {
    scannerInstance.destroy().catch(console.error);
    scannerInstance = null;
  }
}