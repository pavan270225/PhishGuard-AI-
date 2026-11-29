/**
 * PhishGuard AI - Background Service Worker
 * Handles QR scan requests, history, settings, and messaging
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
  QRMessage,
  QRMessageType,
  QRError,
  QRErrorCode,
  ScanHistoryEntry,
  BackendDecodeRequest,
  BackendAnalyzeRequest,
} from '../qr/types';

import { ImageProcessor } from '../qr/image-processor';
import { QRHeuristics } from '../qr/qr-heuristics';
import { BackendClient } from '../qr/backend-client';
import { DEFAULT_SCAN_OPTIONS, DEFAULT_SETTINGS, createScanResult, createScanError, isQRScanResult } from '../qr/types';

// ============================================
// State
// ============================================

let currentSettings: QRScannerSettings = { ...DEFAULT_SETTINGS };
let scanHistory: ScanHistoryEntry[] = [];
let activeScanSession: { sessionId: string; options: ScanOptions } | null = null;

const imageProcessor = new ImageProcessor(DEFAULT_SCAN_OPTIONS.maxImageDimension);
const heuristics = new QRHeuristics();
const backendClient = new BackendClient({ backendUrl: currentSettings.backendUrl });

// ============================================
// Chrome Extension Lifecycle
// ============================================

chrome.runtime.onInstalled.addListener(async () => {
  await loadSettings();
  await loadHistory();
  console.log('[Background] PhishGuard AI installed');
});

chrome.runtime.onStartup.addListener(async () => {
  await loadSettings();
  await loadHistory();
  console.log('[Background] PhishGuard AI started');
});

// ============================================
// Message Handling
// ============================================

chrome.runtime.onMessage.addListener((message: QRMessage, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse).catch((err) => {
    console.error('[Background] Message handler error:', err);
    sendResponse({ success: false, error: err.message });
  });
  return true; // Async response
});

async function handleMessage(message: QRMessage, sender: chrome.runtime.MessageSender): Promise<unknown> {
  const { type, payload, requestId } = message;

  switch (type) {
    case 'QR_SCAN_REQUEST':
      return handleScanRequest(payload, sender);
    case 'QR_SCAN_START':
      return handleScanStart(payload);
    case 'QR_SCAN_STOP':
      return handleScanStop();
    case 'QR_SETTINGS_GET':
      return { success: true, data: currentSettings };
    case 'QR_SETTINGS_SET':
      return handleSettingsSet(payload.settings);
    case 'QR_HISTORY_GET':
      return { success: true, data: { entries: scanHistory } };
    case 'QR_HISTORY_CLEAR':
      return handleHistoryClear();
    case 'QR_CAMERA_DEVICES_REQUEST':
      return handleCameraDevicesRequest();
    case 'PROCESS_CAMERA_FRAME':
      // Called from offscreen document for camera frame processing
      return processCameraFrame(payload.imageBitmap, payload.options);
    default:
      return { success: false, error: `Unknown message type: ${type}` };
  }
}

// ============================================
// Scan Handling
// ============================================

async function handleScanRequest(payload: { options?: Partial<ScanOptions>; imageData?: string }, sender: chrome.runtime.MessageSender): Promise<QRScanOutcome> {
  const { options = {}, imageData } = payload;

  // Merge options with current settings
  const scanOptions: ScanOptions = { ...DEFAULT_SCAN_OPTIONS, ...currentSettings, ...options };

  if (imageData) {
    // Single image scan (file upload, paste, data URL)
    return scanImageData(imageData, scanOptions);
  }

  // Camera scan - start continuous scanning session
  activeScanSession = {
    sessionId: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
    options: scanOptions,
  };

  // Return immediately; results will be sent via QR_SCAN_RESULT messages
  return { success: true, data: { rawText: '', format: 'SCANNING', timestamp: Date.now(), boundingBox: { topLeft: { x: 0, y: 0 }, topRight: { x: 0, y: 0 }, bottomRight: { x: 0, y: 0 }, bottomLeft: { x: 0, y: 0 } } } };
}

async function scanImageData(imageData: string, options: ScanOptions): Promise<QRScanOutcome> {
  try {
    // Convert base64 to blob
    const response = await fetch(imageData);
    const blob = await response.blob();

    // Process image
    const processed = await imageProcessor.fromBlob(blob, 'data-url');
    const bitmap = await imageProcessor.downsampleIfNeeded(processed.bitmap);

    // Try ZXing first (in background, we use a simpler approach - send to backend)
    if (options.enableBackendFallback) {
      return await decodeWithBackend(bitmap, options);
    }

    return createScanError('DECODE_FAILED', 'No decoder available in background context');
  } catch (err) {
    return createScanError('DECODE_FAILED', err instanceof Error ? err.message : 'Unknown error');
  }
}

async function decodeWithBackend(bitmap: ImageBitmap, options: ScanOptions): Promise<QRScanOutcome> {
  try {
    const blob = await bitmapToBlob(bitmap);
    const response = await backendClient.decode(blob, { tryHarder: options.tryHarder || false });

    if (!response.success || !response.data) {
      return createScanError('BACKEND_ERROR', response.error || 'Backend decode failed');
    }

    // Run heuristics
    let heuristicResult: QRHeuristicResult | undefined;
    if (options.enableHeuristics) {
      heuristicResult = await heuristics.analyze(response.data.rawText, activeScanSession?.sessionId);
    }

    const result: QRScanResult = {
      success: true,
      data: {
        rawText: response.data.rawText,
        format: response.data.format,
        timestamp: Date.now(),
        boundingBox: response.data.boundingBox,
        heuristicResult,
      },
    };

    // Save to history
    await saveScanResult(result);

    return result;
  } catch (err) {
    return createScanError('BACKEND_ERROR', err instanceof Error ? err.message : 'Backend request failed');
  }
}

async function handleScanStart(payload: { options?: Partial<ScanOptions> }): Promise<{ success: boolean }> {
  activeScanSession = {
    sessionId: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
    options: { ...DEFAULT_SCAN_OPTIONS, ...currentSettings, ...payload.options },
  };
  return { success: true };
}

async function handleScanStop(): Promise<{ success: boolean }> {
  activeScanSession = null;
  return { success: true };
}

// ============================================
// Camera Frame Processing (called from popup/offscreen)
// ============================================

// This would be called via chrome.runtime.sendMessage from an offscreen document
// For MV3, camera access requires offscreen document
// Handled in main message listener above

async function processCameraFrame(bitmap: ImageBitmap, options: ScanOptions): Promise<QRScanOutcome> {
  if (!activeScanSession) {
    return createScanError('CAMERA_NOT_ACTIVE', 'No active scan session');
  }

  try {
    // Try backend decode
    if (options.enableBackendFallback) {
      const result = await decodeWithBackend(bitmap, options);
      if (isQRScanResult(result)) {
        // Broadcast result to all views
        broadcastScanResult(result);
      }
      return result;
    }
    return createScanError('DECODE_FAILED', 'No decoder available');
  } catch (err) {
    return createScanError('DECODE_FAILED', err instanceof Error ? err.message : 'Unknown error');
  }
}

function broadcastScanResult(result: QRScanOutcome): void {
  chrome.runtime.sendMessage({
    type: 'QR_SCAN_RESULT',
    payload: result,
  } as QRMessage);
}

// ============================================
// Settings
// ============================================

async function handleSettingsSet(newSettings: Partial<QRScannerSettings>): Promise<{ success: boolean }> {
  currentSettings = { ...currentSettings, ...newSettings };
  backendClient.setBaseUrl(currentSettings.backendUrl);
  await chrome.storage.local.set({ qrScannerSettings: currentSettings });
  return { success: true };
}

async function loadSettings(): Promise<void> {
  const data = await chrome.storage.local.get(['qrScannerSettings']);
  if (data.qrScannerSettings) {
    currentSettings = { ...DEFAULT_SETTINGS, ...data.qrScannerSettings };
    backendClient.setBaseUrl(currentSettings.backendUrl);
  }
}

// ============================================
// History
// ============================================

async function saveScanResult(result: QRScanOutcome): Promise<void> {
  if (!isQRScanResult(result)) return;

  const entry: ScanHistoryEntry = {
    id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
    timestamp: Date.now(),
    source: 'camera',
    result,
    url: result.data.rawText,
    verdict: result.data.heuristicResult?.verdict || 'safe',
  };

  scanHistory.unshift(entry);
  if (scanHistory.length > currentSettings.maxHistoryEntries) {
    scanHistory = scanHistory.slice(0, currentSettings.maxHistoryEntries);
  }

  await chrome.storage.local.set({ qrScanHistory: scanHistory });
}

async function loadHistory(): Promise<void> {
  const data = await chrome.storage.local.get(['qrScanHistory']);
  if (data.qrScanHistory) {
    scanHistory = data.qrScanHistory;
  }
}

async function handleHistoryClear(): Promise<{ success: boolean }> {
  scanHistory = [];
  await chrome.storage.local.set({ qrScanHistory: [] });
  return { success: true };
}

// ============================================
// Camera Devices
// ============================================

async function handleCameraDevicesRequest(): Promise<{ success: boolean; devices: unknown[] }> {
  // This would need offscreen document for getUserMedia
  // For now, return empty - popup handles camera directly
  return { success: true, devices: [] };
}

// ============================================
// Utilities
// ============================================

async function bitmapToBlob(bitmap: ImageBitmap): Promise<Blob> {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to get canvas context');
  ctx.drawImage(bitmap, 0, 0);
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
}

// ============================================
// History Sync with Backend
// ============================================

setInterval(async () => {
  if (scanHistory.length === 0) return;
  try {
    await backendClient.syncHistory(scanHistory);
  } catch (err) {
    console.warn('[Background] History sync failed:', err);
  }
}, 5 * 60 * 1000); // Every 5 minutes

// Also sync on startup
setTimeout(async () => {
  try {
    await backendClient.syncHistory(scanHistory);
  } catch (err) {
    console.warn('[Background] Initial history sync failed:', err);
  }
}, 10000);