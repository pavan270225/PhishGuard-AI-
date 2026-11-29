/**
 * PhishGuard AI - QR Scanner Module
 * Main exports for the QR scanning functionality
 */

// Types
export * from './types';

// Core Components
export { QRScanner, getQRScanner, resetQRScanner } from './qr-scanner';
export { CameraManager, getCameraManager, resetCameraManager } from './camera-manager';
export { ImageProcessor, createThumbnail, captureVideoFrame, cropToROI } from './image-processor';
export { QRHeuristics, getQRHeuristics } from './qr-heuristics';
export { BackendClient, getBackendClient, resetBackendClient } from './backend-client';
export { OverlayRenderer, createOverlayRenderer } from './overlay-renderer';

// ZXing Worker (for direct use if needed)
export type { WorkerMessage, WorkerResponse, InitPayload, DecodePayload } from './zxing-worker';

// Constants
export { DEFAULT_SCAN_OPTIONS, DEFAULT_SETTINGS } from './types';