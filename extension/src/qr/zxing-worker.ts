/**
 * PhishGuard AI - ZXing WASM Worker
 * Runs QR/barcode decoding in a Web Worker to avoid blocking main thread
 */

import type { QRScanOutcome, BoundingBox, Point, QRError, QRErrorCode } from './types';

// ============================================
// Worker Message Types
// ============================================

interface WorkerMessage {
  type: 'INIT' | 'DECODE' | 'TERMINATE';
  payload?: unknown;
  requestId: string;
}

interface InitPayload {
  wasmUrl: string;
}

interface DecodePayload {
  imageData: ImageData;
  tryHarder?: boolean;
  formats?: string[];
}

interface WorkerResponse {
  type: 'INIT_COMPLETE' | 'DECODE_RESULT' | 'ERROR';
  requestId: string;
  payload?: unknown;
  error?: QRError;
}

// ============================================
// ZXing Worker Implementation
// ============================================

let reader: unknown = null;
let isInitialized = false;

// Type for ZXing BrowserMultiFormatReader (loaded dynamically)
interface ZXingReader {
  decodeFromImageData(imageData: ImageData): Promise<ZXingResult>;
  reset(): void;
}

interface ZXingResult {
  text: string;
  format: string;
  formatDetails?: string;
  resultPoints: Array<{ x: number; y: number }>;
  getBarcodeFormat(): string;
  getText(): string;
  getResultPoints(): Array<{ x: number; y: number }>;
}

// ============================================
// Message Handler
// ============================================

self.onmessage = async (event: MessageEvent<WorkerMessage>) => {
  const { type, payload, requestId } = event.data;

  try {
    switch (type) {
      case 'INIT':
        await handleInit(payload as InitPayload, requestId);
        break;
      case 'DECODE':
        await handleDecode(payload as DecodePayload, requestId);
        break;
      case 'TERMINATE':
        handleTerminate(requestId);
        break;
      default:
        sendError(requestId, 'UNKNOWN_MESSAGE_TYPE', `Unknown message type: ${type}`);
    }
  } catch (err) {
    sendError(requestId, 'WORKER_ERROR', err instanceof Error ? err.message : 'Unknown error');
  }
};

// ============================================
// Handlers
// ============================================

async function handleInit(payload: InitPayload, requestId: string): Promise<void> {
  if (isInitialized) {
    sendResponse(requestId, 'INIT_COMPLETE', { success: true });
    return;
  }

  try {
    // Load ZXing library dynamically
    const ZXingModule = await import(/* webpackIgnore: true */ payload.wasmUrl);

    // Initialize BrowserMultiFormatReader
    reader = new ZXingModule.BrowserMultiFormatReader();
    isInitialized = true;

    sendResponse(requestId, 'INIT_COMPLETE', { success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to initialize ZXing';
    sendError(requestId, 'WASM_LOAD_FAILED', message);
  }
}

async function handleDecode(payload: DecodePayload, requestId: string): Promise<void> {
  if (!isInitialized || !reader) {
    sendError(requestId, 'WORKER_ERROR', 'ZXing not initialized');
    return;
  }

  const { imageData, tryHarder = false, formats } = payload;

  try {
    // Note: ZXing's BrowserMultiFormatReader doesn't directly support tryHarder/formats
    // in the same way as the core library. These would need hints passed differently.
    const result = await (reader as ZXingReader).decodeFromImageData(imageData);

    const scanResult = convertZXingResult(result);
    sendResponse(requestId, 'DECODE_RESULT', scanResult);
  } catch (err) {
    // ZXing throws on no barcode found - this is expected
    const message = err instanceof Error ? err.message : 'Decode failed';
    const isNotFound = message.includes('NotFoundException') || message.includes('No barcode found');

    if (isNotFound) {
      sendResponse(requestId, 'DECODE_RESULT', createNotFoundResult());
    } else {
      sendError(requestId, 'DECODE_FAILED', message);
    }
  }
}

function handleTerminate(requestId: string): void {
  if (reader) {
    try {
      (reader as ZXingReader).reset();
    } catch {
      // Ignore cleanup errors
    }
    reader = null;
    isInitialized = false;
  }
  sendResponse(requestId, 'INIT_COMPLETE', { success: true, terminated: true });
  // Close worker
  self.close();
}

// ============================================
// Result Conversion
// ============================================

function convertZXingResult(result: ZXingResult): QRScanOutcome {
  const points = result.getResultPoints ? result.getResultPoints() : result.resultPoints;

  // ZXing returns 4 corner points for QR codes
  // Order: topLeft, topRight, bottomRight, bottomLeft (approximately)
  let boundingBox: BoundingBox;

  if (points.length >= 4) {
    // Sort points to get consistent ordering
    const sorted = [...points].sort((a, b) => a.y - b.y || a.x - b.x);
    const top = sorted.slice(0, 2).sort((a, b) => a.x - b.x);
    const bottom = sorted.slice(2, 4).sort((a, b) => b.x - a.x);

    boundingBox = {
      topLeft: { x: top[0].x, y: top[0].y },
      topRight: { x: top[1].x, y: top[1].y },
      bottomRight: { x: bottom[0].x, y: bottom[0].y },
      bottomLeft: { x: bottom[1].x, y: bottom[1].y },
    };
  } else {
    // Fallback: create bounding box from center
    const centerX = points.reduce((sum, p) => sum + p.x, 0) / points.length;
    const centerY = points.reduce((sum, p) => sum + p.y, 0) / points.length;
    const size = 50; // Default size
    boundingBox = {
      topLeft: { x: centerX - size, y: centerY - size },
      topRight: { x: centerX + size, y: centerY - size },
      bottomRight: { x: centerX + size, y: centerY + size },
      bottomLeft: { x: centerX - size, y: centerY + size },
    };
  }

  return {
    success: true,
    data: {
      rawText: result.getText ? result.getText() : result.text,
      format: result.getBarcodeFormat ? result.getBarcodeFormat() : result.format,
      formatDetails: result.formatDetails,
      timestamp: Date.now(),
      boundingBox,
    },
  };
}

function createNotFoundResult(): QRScanOutcome {
  return {
    success: false,
    error: new (self as unknown as { QRError: typeof QRError }).QRError(
      'No QR code found in image',
      'DECODE_FAILED',
      { reason: 'not_found' }
    ),
  };
}

// ============================================
// Communication Helpers
// ============================================

function sendResponse(requestId: string, type: WorkerResponse['type'], payload: unknown): void {
  (self as unknown as Worker).postMessage({
    type,
    requestId,
    payload,
  } as WorkerResponse);
}

function sendError(requestId: string, code: QRErrorCode, message: string, details?: Record<string, unknown>): void {
  const error = new (self as unknown as { QRError: typeof QRError }).QRError(message, code, details);
  (self as unknown as Worker).postMessage({
    type: 'ERROR',
    requestId,
    error: error.toJSON(),
  } as WorkerResponse);
}

// Export for TypeScript (not used at runtime)
export type { WorkerMessage, WorkerResponse, InitPayload, DecodePayload };