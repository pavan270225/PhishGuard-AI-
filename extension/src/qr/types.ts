/**
 * PhishGuard AI - QR Scanner Types
 * Shared TypeScript interfaces for QR scanning module
 */

// ============================================
// Core Scan Types
// ============================================

export interface QRScanResult {
  success: true;
  data: {
    rawText: string;
    format: string;
    formatDetails?: string;
    timestamp: number;
    boundingBox: BoundingBox;
    rotation?: number;
    heuristicResult?: QRHeuristicResult;
    urlAnalysisResult?: URLAnalysisResult;
  };
}

export interface QRScanError {
  success: false;
  error: QRError;
}

export type QRScanOutcome = QRScanResult | QRScanError;

export interface BoundingBox {
  topLeft: Point;
  topRight: Point;
  bottomRight: Point;
  bottomLeft: Point;
}

export interface Point {
  x: number;
  y: number;
}

// ============================================
// Heuristic Types
// ============================================

export interface QRHeuristicResult {
  flags: HeuristicFlag[];
  riskScore: number;
  verdict: 'safe' | 'suspicious' | 'phishing';
  summary: string;
}

export interface HeuristicFlag {
  type: HeuristicType;
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  details?: Record<string, unknown>;
  evidence?: string;
}

export type HeuristicType =
  | 'url_shortener'
  | 'redirect_chain'
  | 'dynamic_qr'
  | 'ip_literal'
  | 'suspicious_tld'
  | 'brand_impersonation'
  | 'high_entropy'
  | 'data_uri_scheme'
  | 'credential_harvesting'
  | 'unusual_port'
  | 'homograph_attack'
  | 'excessive_subdomains';

// ============================================
// URL Analysis (Module 1 Integration)
// ============================================

export interface URLAnalysisResult {
  riskScore: number;
  verdict: 'safe' | 'suspicious' | 'phishing';
  shapExplanation?: SHAPExplanation;
  features?: Record<string, number>;
  modelVersion: string;
}

export interface SHAPExplanation {
  baseValue: number;
  featureContributions: Array<{
    feature: string;
    value: number;
    contribution: number;
  }>;
  topFeatures: Array<{ feature: string; contribution: number }>;
}

// ============================================
// Scan Options & Configuration
// ============================================

export interface ScanOptions {
  useCamera: boolean;
  cameraFacingMode: 'environment' | 'user';
  scanIntervalMs: number;
  regionOfInterest?: ROI;
  enableHeuristics: boolean;
  enableBackendFallback: boolean;
  maxImageDimension: number;
  torchEnabled: boolean;
}

export interface ROI {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEFAULT_SCAN_OPTIONS: ScanOptions = {
  useCamera: true,
  cameraFacingMode: 'environment',
  scanIntervalMs: 300,
  enableHeuristics: true,
  enableBackendFallback: true,
  maxImageDimension: 1920,
  torchEnabled: false,
};

// ============================================
// Camera Types
// ============================================

export interface CameraDevice {
  deviceId: string;
  label: string;
  kind: 'videoinput';
  facingMode?: 'environment' | 'user';
}

export interface CameraState {
  active: boolean;
  stream?: MediaStream;
  currentDevice?: CameraDevice;
  facingMode: 'environment' | 'user';
  torchAvailable: boolean;
  torchEnabled: boolean;
  videoWidth: number;
  videoHeight: number;
  error?: string;
}

// ============================================
// Image Input Types
// ============================================

export type ImageSource = 'camera' | 'file' | 'clipboard' | 'data-url';

export interface ProcessedImage {
  bitmap: ImageBitmap;
  width: number;
  height: number;
  source: ImageSource;
  timestamp: number;
  originalFile?: File;
}

// ============================================
// Backend API Types
// ============================================

export interface BackendDecodeRequest {
  imageBase64: string;
  options?: {
    tryHarder?: boolean;
    formats?: string[];
  };
}

export interface BackendDecodeResponse {
  success: boolean;
  data?: {
    rawText: string;
    format: string;
    boundingBox: BoundingBox;
  };
  error?: string;
}

export interface BackendAnalyzeRequest {
  url: string;
  followRedirects?: boolean;
  maxRedirects?: number;
}

export interface BackendAnalyzeResponse {
  success: boolean;
  data?: QRHeuristicResult;
  error?: string;
}

// ============================================
// Scan History
// ============================================

export interface ScanHistoryEntry {
  id: string;
  timestamp: number;
  source: ImageSource;
  result: QRScanOutcome;
  thumbnail?: string;
  url?: string;
  verdict?: 'safe' | 'suspicious' | 'phishing';
}

// ============================================
// Settings (persisted in chrome.storage)
// ============================================

export interface QRScannerSettings {
  scanIntervalMs: number;
  cameraFacingMode: 'environment' | 'user';
  torchEnabled: boolean;
  enableHeuristics: boolean;
  enableBackendFallback: boolean;
  autoScanOnOpen: boolean;
  maxHistoryEntries: number;
  backendUrl: string;
}

export const DEFAULT_SETTINGS: QRScannerSettings = {
  scanIntervalMs: 300,
  cameraFacingMode: 'environment',
  torchEnabled: false,
  enableHeuristics: true,
  enableBackendFallback: true,
  autoScanOnOpen: true,
  maxHistoryEntries: 20,
  backendUrl: 'http://localhost:8000',
};

// ============================================
// Message Types (Extension Messaging)
// ============================================

export type QRMessageType =
  | 'QR_SCAN_REQUEST'
  | 'QR_SCAN_RESULT'
  | 'QR_SCAN_START'
  | 'QR_SCAN_STOP'
  | 'QR_SETTINGS_GET'
  | 'QR_SETTINGS_SET'
  | 'QR_HISTORY_GET'
  | 'QR_HISTORY_CLEAR'
  | 'QR_CAMERA_DEVICES_REQUEST'
  | 'QR_CAMERA_DEVICES_RESPONSE';

export interface QRMessage<T = unknown> {
  type: QRMessageType;
  payload: T;
  requestId?: string;
}

export interface QRScanRequestPayload {
  options?: Partial<ScanOptions>;
  imageData?: string;
}

export interface QRScanResultPayload extends QRScanOutcome {}

export interface QRSettingsPayload {
  settings: Partial<QRScannerSettings>;
}

export interface QRHistoryPayload {
  entries: ScanHistoryEntry[];
}

export interface QRCameraDevicesPayload {
  devices: CameraDevice[];
}

// ============================================
// Error Types
// ============================================

export class QRError extends Error {
  constructor(
    message: string,
    public readonly code: QRErrorCode,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'QRError';
  }

  toJSON() {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      details: this.details,
    };
  }

  static fromJSON(obj: QRErrorJSON): QRError {
    return new QRError(obj.message, obj.code, obj.details);
  }
}

export interface QRErrorJSON {
  name: 'QRError';
  message: string;
  code: QRErrorCode;
  details?: Record<string, unknown>;
}

export type QRErrorCode =
  | 'CAMERA_PERMISSION_DENIED'
  | 'CAMERA_NOT_FOUND'
  | 'CAMERA_ALREADY_IN_USE'
  | 'CAMERA_START_FAILED'
  | 'CAMERA_STOP_FAILED'
  | 'DECODE_FAILED'
  | 'DECODE_TIMEOUT'
  | 'INVALID_IMAGE'
  | 'IMAGE_TOO_LARGE'
  | 'WASM_LOAD_FAILED'
  | 'WORKER_ERROR'
  | 'BACKEND_UNAVAILABLE'
  | 'BACKEND_ERROR'
  | 'NETWORK_ERROR'
  | 'HEURISTIC_ERROR'
  | 'SETTINGS_ERROR'
  | 'STORAGE_ERROR'
  | 'UNKNOWN_ERROR';

// ============================================
// Utility Type Guards
// ============================================

export function isQRScanResult(outcome: QRScanOutcome): outcome is QRScanResult {
  return outcome.success === true;
}

export function isQRScanError(outcome: QRScanOutcome): outcome is QRScanError {
  return outcome.success === false;
}

export function createScanResult(data: QRScanResult['data']): QRScanResult {
  return { success: true, data };
}

export function createScanError(code: QRErrorCode, message: string, details?: Record<string, unknown>): QRScanError {
  return { success: false, error: new QRError(message, code, details) };
}