/**
 * PhishGuard AI - Background Service Worker
 * Handles extension lifecycle, messaging, and Module 1 URL analysis integration
 */

import type { QRMessage, QRMessageType, QRScanRequestPayload, QRScanResultPayload, QRSettingsPayload, QRHistoryPayload, QRCameraDevicesPayload, QRScannerSettings, ScanHistoryEntry } from '../src/qr/types';

import { getQRScanner, resetQRScanner } from '../src/qr/qr-scanner';
import { getCameraManager, resetCameraManager } from '../src/qr/camera-manager';
import { getBackendClient, resetBackendClient } from '../src/qr/backend-client';
import { DEFAULT_SETTINGS } from '../src/qr/types';

// ============================================
// State Management
// ============================================

let currentSettings: QRScannerSettings = { ...DEFAULT_SETTINGS };
let scanHistory: ScanHistoryEntry[] = [];
const MAX_HISTORY = 20;

// ============================================
// Message Handlers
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
      return handleScanRequest(payload as QRScanRequestPayload, sender);

    case 'QR_SCAN_START':
      return handleScanStart(payload as QRScanRequestPayload);

    case 'QR_SCAN_STOP':
      return handleScanStop();

    case 'QR_SETTINGS_GET':
      return { settings: currentSettings };

    case 'QR_SETTINGS_SET':
      return handleSettingsSet(payload as QRSettingsPayload);

    case 'QR_HISTORY_GET':
      return { entries: scanHistory.slice(-currentSettings.maxHistoryEntries) };

    case 'QR_HISTORY_CLEAR':
      scanHistory = [];
      await saveHistory();
      return { success: true };

    case 'QR_CAMERA_DEVICES_REQUEST':
      return handleCameraDevicesRequest();

    default:
      return { success: false, error: `Unknown message type: ${type}` };
  }
}

// ============================================
// Handlers
// ============================================

async function handleScanRequest(payload: QRScanRequestPayload, sender: chrome.runtime.MessageSender): Promise<QRScanResultPayload> {
  const scanner = getQRScanner(currentSettings);
  const { options, imageData } = payload;

  if (options) {
    scanner.setOptions(options);
  }

  let result: QRScanResultPayload;

  if (imageData) {
    // Decode from base64 image data
    const blob = base64ToBlob(imageData);
    result = await scanFromBlob(blob, 'file');
  } else {
    // This would be for camera scanning - handled by QR_SCAN_START
    result = { success: false, error: { message: 'No image data provided', code: 'INVALID_IMAGE', name: 'QRError' } };
  }

  // Store in history
  await addToHistory(result, 'file');

  // If successful, also run Module 1 URL analysis
  if (result.success && result.data.rawText) {
    try {
      const urlAnalysis = await analyzeURLWithModule1(result.data.rawText);
      result.data.urlAnalysisResult = urlAnalysis;
    } catch (err) {
      console.warn('[Background] Module 1 analysis failed:', err);
    }
  }

  return result;
}

async function handleScanStart(payload: QRScanRequestPayload): Promise<{ success: boolean }> {
  const scanner = getQRScanner(currentSettings);
  const { options } = payload;

  if (options) {
    scanner.setOptions(options);
  }

  // Scanner will be started by popup with video element
  // This just prepares the scanner
  return { success: true };
}

async function handleScanStop(): Promise<{ success: boolean }> {
  const scanner = getQRScanner(currentSettings);
  await scanner.stopCameraScan();
  return { success: true };
}

async function handleSettingsSet(payload: QRSettingsPayload): Promise<{ settings: QRScannerSettings }> {
  currentSettings = { ...currentSettings, ...payload.settings };

  // Update scanner and backend client
  const scanner = getQRScanner(currentSettings);
  scanner.setSettings(currentSettings);

  const backendClient = getBackendClient({ backendUrl: currentSettings.backendUrl });
  backendClient.setBaseUrl(currentSettings.backendUrl);

  // Persist settings
  await chrome.storage.local.set({ qrScannerSettings: currentSettings });

  return { settings: currentSettings };
}

async function handleCameraDevicesRequest(): Promise<QRCameraDevicesPayload> {
  const cameraManager = getCameraManager();
  const devices = await cameraManager.getDevices();
  return { devices };
}

// ============================================
// Scanning Helpers
// ============================================

async function scanFromBlob(blob: Blob, source: 'file' | 'clipboard' | 'data-url'): Promise<QRScanResultPayload> {
  const scanner = getQRScanner(currentSettings);
  const imageProcessor = (scanner as any).imageProcessor;

  // Process blob to bitmap
  const bitmap = await createImageBitmap(blob);
  const downsampled = await imageProcessor.downsampleIfNeeded(bitmap);

  // For now, use backend directly since ZXing worker integration pending
  const backendClient = getBackendClient({ backendUrl: currentSettings.backendUrl });
  const response = await backendClient.decode(blob);

  if (!response.success || !response.data) {
    return {
      success: false,
      error: { message: response.error || 'Decode failed', code: 'DECODE_FAILED', name: 'QRError' }
    };
  }

  // Run heuristics
  const heuristics = (scanner as any).heuristics;
  const heuristicResult = await heuristics.analyze(response.data.rawText);

  return {
    success: true,
    data: {
      rawText: response.data.rawText,
      format: response.data.format,
      timestamp: Date.now(),
      boundingBox: response.data.boundingBox,
      heuristicResult,
    }
  };
}

async function analyzeURLWithModule1(url: string): Promise<any> {
  // Call Module 1 (URL Analyzer) backend
  try {
    const response = await fetch(`${currentSettings.backendUrl}/analyze/url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(5000),
    });

    if (response.ok) {
      return response.json();
    }
  } catch (err) {
    console.warn('[Background] Module 1 unavailable:', err);
  }

  return null;
}

// ============================================
// History Management
// ============================================

async function addToHistory(result: QRScanResultPayload, source: 'camera' | 'file' | 'clipboard' | 'data-url'): Promise<void> {
  const entry: ScanHistoryEntry = {
    id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    source,
    result,
    url: result.success ? result.data.rawText : undefined,
    verdict: result.success ? (result.data.heuristicResult?.verdict || 'safe') : undefined,
  };

  scanHistory.unshift(entry);
  if (scanHistory.length > MAX_HISTORY) {
    scanHistory = scanHistory.slice(0, MAX_HISTORY);
  }

  await saveHistory();
}

async function saveHistory(): Promise<void> {
  await chrome.storage.local.set({ qrScanHistory: scanHistory });
}

async function loadHistory(): Promise<void> {
  const data = await chrome.storage.local.get(['qrScanHistory', 'qrScannerSettings']);
  if (data.qrScanHistory) scanHistory = data.qrScanHistory;
  if (data.qrScannerSettings) currentSettings = { ...DEFAULT_SETTINGS, ...data.qrScannerSettings };
}

// ============================================
// Utility Functions
// ============================================

function base64ToBlob(base64: string): Blob {
  // Remove data URL prefix if present
  const base64Data = base64.includes(',') ? base64.split(',')[1] : base64;
  const byteChars = atob(base64Data);
  const byteNumbers = new Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteNumbers[i] = byteChars.charCodeAt(i);
  }
  const byteArray = new Uint8Array(byteNumbers);
  return new Blob([byteArray], { type: 'image/jpeg' });
}

// ============================================
// Extension Lifecycle
// ============================================

chrome.runtime.onInstalled.addListener(async () => {
  await loadHistory();
  console.log('[PhishGuard] Background service worker installed');
});

chrome.runtime.onStartup.addListener(async () => {
  await loadHistory();
  console.log('[PhishGuard] Background service worker started');
});

// Handle extension update
chrome.runtime.onUpdateAvailable.addListener(() => {
  chrome.runtime.reload();
});

export {};