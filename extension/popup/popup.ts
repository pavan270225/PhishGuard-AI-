/**
 * PhishGuard AI - Popup UI Logic
 * Handles user interactions, camera, file upload, and result display
 */

import type { QRScanOutcome, QRScanResult, QRScanError, ScanOptions, QRScannerSettings, ScanHistoryEntry, CameraDevice, QRMessage, QRError } from '../src/qr/types';

// ============================================
// DOM Elements
// ============================================

const elements = {
  // Tabs
  tabs: document.querySelectorAll('.tab'),
  panels: document.querySelectorAll('.tab-panel'),

  // Camera
  video: document.getElementById('camera-video') as HTMLVideoElement,
  overlay: document.getElementById('camera-overlay') as HTMLCanvasElement,
  placeholder: document.getElementById('camera-placeholder') as HTMLDivElement,
  cameraContainer: document.getElementById('camera-container') as HTMLDivElement,
  cameraControls: document.getElementById('camera-controls') as HTMLDivElement,
  uploadControls: document.getElementById('upload-controls') as HTMLDivElement,

  // Buttons
  btnStartScan: document.getElementById('btn-start-scan') as HTMLButtonElement,
  btnStopScan: document.getElementById('btn-stop-scan') as HTMLButtonElement,
  btnSwitchCamera: document.getElementById('btn-switch-camera') as HTMLButtonElement,
  btnScanUpload: document.getElementById('btn-scan-upload') as HTMLButtonElement,
  btnClearResult: document.getElementById('btn-clear-result') as HTMLButtonElement,
  btnClearHistory: document.getElementById('btn-clear-history') as HTMLButtonElement,

  // Upload
  uploadZone: document.getElementById('upload-zone') as HTMLDivElement,
  fileInput: document.getElementById('file-input') as HTMLInputElement,

  // Result
  scanResult: document.getElementById('scan-result') as HTMLDivElement,
  verdictBadge: document.getElementById('verdict-badge') as HTMLSpanElement,
  riskScore: document.getElementById('risk-score') as HTMLSpanElement,
  resultUrl: document.getElementById('result-url') as HTMLDivElement,
  flagsList: document.getElementById('flags-list') as HTMLDivElement,

  // History
  historyList: document.getElementById('history-list') as HTMLDivElement,

  // Settings
  settingAutoScan: document.getElementById('setting-auto-scan') as HTMLInputElement,
  settingCameraFacing: document.getElementById('setting-camera-facing') as HTMLSelectElement,
  settingHeuristics: document.getElementById('setting-heuristics') as HTMLInputElement,
  settingBackendFallback: document.getElementById('setting-backend-fallback') as HTMLInputElement,
  settingScanInterval: document.getElementById('setting-scan-interval') as HTMLSelectElement,
  settingBackendUrl: document.getElementById('setting-backend-url') as HTMLInputElement,

  // Status
  scanStatus: document.getElementById('scan-status') as HTMLDivElement,
};

// ============================================
// State
// ============================================

let currentSettings: QRScannerSettings = {
  scanIntervalMs: 300,
  cameraFacingMode: 'environment',
  torchEnabled: false,
  enableHeuristics: true,
  enableBackendFallback: true,
  autoScanOnOpen: true,
  maxHistoryEntries: 20,
  backendUrl: 'http://localhost:8000',
};

let scanHistory: ScanHistoryEntry[] = [];
let isScanning = false;
let currentStream: MediaStream | null = null;
let overlayCtx: CanvasRenderingContext2D | null = null;
let animationFrameId: number | null = null;
let lastBBox: any = null;
let lastHeuristics: any = null;

// ============================================
// Initialization
// ============================================

document.addEventListener('DOMContentLoaded', async () => {
  await loadSettings();
  await loadHistory();
  setupEventListeners();
  updateUIFromSettings();
  renderHistory();

  // Auto-start camera if enabled
  if (currentSettings.autoScanOnOpen) {
    await startCameraScan();
  }
});

// ============================================
// Event Listeners
// ============================================

function setupEventListeners(): void {
  // Tab switching
  elements.tabs.forEach((tab) => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab!));
  });

  // Camera controls
  elements.btnStartScan.addEventListener('click', startCameraScan);
  elements.btnStopScan.addEventListener('click', stopCameraScan);
  elements.btnSwitchCamera.addEventListener('click', switchCamera);

  // Upload
  elements.uploadZone.addEventListener('click', () => elements.fileInput.click());
  elements.uploadZone.addEventListener('dragover', handleDragOver);
  elements.uploadZone.addEventListener('dragleave', handleDragLeave);
  elements.uploadZone.addEventListener('drop', handleDrop);
  elements.fileInput.addEventListener('change', handleFileSelect);
  elements.btnScanUpload.addEventListener('click', scanUploadedImage);

  // Paste support
  document.addEventListener('paste', handlePaste);

  // Result
  elements.btnClearResult.addEventListener('click', clearResult);

  // History
  elements.btnClearHistory.addEventListener('click', clearHistory);

  // Settings
  elements.settingAutoScan.addEventListener('change', saveSettings);
  elements.settingCameraFacing.addEventListener('change', saveSettings);
  elements.settingHeuristics.addEventListener('change', saveSettings);
  elements.settingBackendFallback.addEventListener('change', saveSettings);
  elements.settingScanInterval.addEventListener('change', saveSettings);
  elements.settingBackendUrl.addEventListener('change', saveSettings);
}

// ============================================
// Tab Management
// ============================================

function switchTab(tabName: string): void {
  elements.tabs.forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.tab === tabName);
  });
  elements.panels.forEach((panel) => {
    panel.classList.toggle('active', panel.id === `panel-${tabName}`);
  });

  // Load history when switching to history tab
  if (tabName === 'history') {
    renderHistory();
  }
}

// ============================================
// Camera Scanning
// ============================================

async function startCameraScan(): Promise<void> {
  if (isScanning) return;

  try {
    setStatus('Requesting camera access...', 'loading');

    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: currentSettings.cameraFacingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 },
      },
      audio: false,
    });

    currentStream = stream;
    elements.video.srcObject = stream;
    elements.video.onloadedmetadata = () => {
      setupOverlayCanvas();
      startScanLoop();
    };

    elements.placeholder.style.display = 'none';
    elements.cameraControls.style.display = 'flex';
    elements.uploadControls.style.display = 'none';
    elements.btnStartScan.style.display = 'none';
    elements.btnStopScan.style.display = 'inline-flex';
    isScanning = true;

    setStatus('Camera active - point at QR code', 'success');
  } catch (err) {
    const error = err as Error;
    let message = 'Camera access denied';
    if (error.name === 'NotFoundError') message = 'No camera found';
    else if (error.name === 'NotAllowedError') message = 'Camera permission denied';
    else if (error.name === 'NotReadableError') message = 'Camera in use by another app';

    setStatus(message, 'error');
    elements.placeholder.style.display = 'flex';
    elements.cameraControls.style.display = 'none';
  }
}

async function stopCameraScan(): Promise<void> {
  if (!isScanning) return;

  isScanning = false;

  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }

  if (currentStream) {
    currentStream.getTracks().forEach((track) => track.stop());
    currentStream = null;
  }

  elements.video.srcObject = null;
  elements.placeholder.style.display = 'flex';
  elements.cameraControls.style.display = 'none';
  elements.uploadControls.style.display = 'flex';
  elements.btnStartScan.style.display = 'inline-flex';
  elements.btnStopScan.style.display = 'none';

  clearOverlay();
  setStatus('Camera stopped', 'success');
}

async function switchCamera(): Promise<void> {
  if (!isScanning) return;

  const newFacingMode = currentSettings.cameraFacingMode === 'environment' ? 'user' : 'environment';
  currentSettings.cameraFacingMode = newFacingMode;
  await saveSettings();

  await stopCameraScan();
  await startCameraScan();
}

function setupOverlayCanvas(): void {
  elements.overlay.width = elements.video.videoWidth;
  elements.overlay.height = elements.video.videoHeight;
  elements.overlay.style.width = `${elements.video.videoWidth}px`;
  elements.overlay.style.height = `${elements.video.videoHeight}px`;
  overlayCtx = elements.overlay.getContext('2d')!;
}

function startScanLoop(): void {
  if (!isScanning) return;

  const scanFrame = async () => {
    if (!isScanning) return;

    try {
      await performScan();
    } catch (err) {
      console.error('[Popup] Scan error:', err);
    }

    animationFrameId = requestAnimationFrame(scanFrame);
  };

  scanFrame();
}

async function performScan(): Promise<void> {
  if (!overlayCtx || !elements.video.videoWidth) return;

  // Capture frame
  const canvas = new OffscreenCanvas(elements.video.videoWidth, elements.video.videoHeight);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(elements.video, 0, 0);
  const bitmap = canvas.transferToImageBitmap();

  // Send to background for decoding
  const blob = await bitmapToBlob(bitmap);
  const imageData = await blobToBase64(blob);
  const result = await sendToBackground('QR_SCAN_REQUEST', { imageData });

  // Draw overlay
  drawOverlay();

  if (result.success) {
    displayResult(result);
    // Optionally stop on first detection
    // await stopCameraScan();
  }
}

function drawOverlay(): void {
  if (!overlayCtx) return;

  overlayCtx.clearRect(0, 0, elements.overlay.width, elements.overlay.height);

  if (lastBBox) {
    drawBoundingBox(lastBBox);
  }

  if (lastHeuristics) {
    drawHeuristicFlags(lastHeuristics);
  }
}

function drawBoundingBox(bbox: any): void {
  if (!overlayCtx) return;

  const { topLeft, topRight, bottomRight, bottomLeft } = bbox;

  overlayCtx.strokeStyle = '#3b82f6';
  overlayCtx.lineWidth = 3;
  overlayCtx.lineJoin = 'round';

  overlayCtx.beginPath();
  overlayCtx.moveTo(topLeft.x, topLeft.y);
  overlayCtx.lineTo(topRight.x, topRight.y);
  overlayCtx.lineTo(bottomRight.x, bottomRight.y);
  overlayCtx.lineTo(bottomLeft.x, bottomLeft.y);
  overlayCtx.closePath();
  overlayCtx.stroke();

  // Corner markers
  const corners = [topLeft, topRight, bottomRight, bottomLeft];
  const markerSize = 20;
  overlayCtx.lineWidth = 4;
  overlayCtx.lineCap = 'round';

  for (const corner of corners) {
    overlayCtx.beginPath();
    overlayCtx.moveTo(corner.x - markerSize, corner.y);
    overlayCtx.lineTo(corner.x + markerSize, corner.y);
    overlayCtx.moveTo(corner.x, corner.y - markerSize);
    overlayCtx.lineTo(corner.x, corner.y + markerSize);
    overlayCtx.stroke();
  }
}

function drawHeuristicFlags(heuristics: any): void {
  if (!overlayCtx || !heuristics.flags.length) return;

  const verdictColors = { safe: '#22c55e', suspicious: '#f59e0b', phishing: '#ef4444' };
  const color = verdictColors[heuristics.verdict as keyof typeof verdictColors] || '#3b82f6';

  // Verdict badge
  overlayCtx.fillStyle = color;
  overlayCtx.font = 'bold 14px system-ui, sans-serif';
  const text = `${heuristics.verdict.toUpperCase()} ${heuristics.riskScore}%`;
  const textWidth = overlayCtx.measureText(text).width;

  overlayCtx.beginPath();
  overlayCtx.roundRect(20, 20, textWidth + 20, 28, 14);
  overlayCtx.fill();

  overlayCtx.fillStyle = '#fff';
  overlayCtx.textBaseline = 'middle';
  overlayCtx.fillText(text, 30, 34);

  // Flags
  let y = 60;
  for (const flag of heuristics.flags) {
    const severityColors = { low: '#22c55e', medium: '#f59e0b', high: '#ef4444', critical: '#dc2626' };
    const flagColor = severityColors[flag.severity as keyof typeof severityColors] || '#3b82f6';

    overlayCtx.fillStyle = flagColor;
    overlayCtx.beginPath();
    overlayCtx.arc(30, y + 8, 5, 0, Math.PI * 2);
    overlayCtx.fill();

    overlayCtx.fillStyle = '#fff';
    overlayCtx.font = '12px system-ui, sans-serif';
    overlayCtx.textBaseline = 'middle';
    overlayCtx.fillText(flag.message, 44, y + 10);
    y += 28;
  }
}

function clearOverlay(): void {
  if (overlayCtx) {
    overlayCtx.clearRect(0, 0, elements.overlay.width, elements.overlay.height);
  }
  lastBBox = null;
  lastHeuristics = null;
}

// ============================================
// File Upload & Paste
// ============================================

function handleDragOver(e: DragEvent): void {
  e.preventDefault();
  elements.uploadZone.classList.add('drag-over');
}

function handleDragLeave(e: DragEvent): void {
  e.preventDefault();
  elements.uploadZone.classList.remove('drag-over');
}

function handleDrop(e: DragEvent): void {
  e.preventDefault();
  elements.uploadZone.classList.remove('drag-over');

  const file = e.dataTransfer?.files[0];
  if (file && file.type.startsWith('image/')) {
    handleFile(file);
  }
}

function handleFileSelect(e: Event): void {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (file) handleFile(file);
}

async function handlePaste(e: ClipboardEvent): void {
  const items = e.clipboardData?.items;
  if (!items) return;

  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const blob = item.getAsFile();
      if (blob) await handleFile(blob);
      break;
    }
  }
}

async function handleFile(file: File): Promise<void> {
  elements.uploadControls.style.display = 'none';
  setStatus('Processing image...', 'loading');

  try {
    const blob = file;
    const imageData = await blobToBase64(blob);
    const result = await sendToBackground('QR_SCAN_REQUEST', { imageData });
    displayResult(result);
    setStatus('Scan complete', 'success');
  } catch (err) {
    setStatus('Scan failed', 'error');
    console.error('[Popup] File scan error:', err);
  } finally {
    elements.uploadControls.style.display = 'flex';
  }
}

async function scanUploadedImage(): Promise<void> {
  elements.fileInput.click();
}

// ============================================
// Result Display
// ============================================

function displayResult(result: QRScanOutcome): void {
  if (!result.success) {
    showError(result.error.message);
    return;
  }

  const data = result.data;
  elements.scanResult.className = `result show ${data.heuristicResult?.verdict || 'safe'}`;
  elements.verdictBadge.textContent = (data.heuristicResult?.verdict || 'safe').toUpperCase();
  elements.verdictBadge.className = `verdict-badge ${data.heuristicResult?.verdict || 'safe'}`;
  elements.riskScore.textContent = `Risk: ${data.heuristicResult?.riskScore || 0}%`;
  elements.resultUrl.textContent = data.rawText;

  // Update overlay state
  lastBBox = data.boundingBox;
  lastHeuristics = data.heuristicResult;

  // Render flags
  renderFlags(data.heuristicResult?.flags || []);

  elements.scanResult.style.display = 'block';
}

function renderFlags(flags: any[]): void {
  elements.flagsList.innerHTML = '';

  if (!flags.length) {
    elements.flagsList.innerHTML = '<div style="color: #22c55e; font-size: 12px; text-align: center; padding: 8px;">No suspicious indicators detected ✓</div>';
    return;
  }

  const icons: Record<string, string> = {
    url_shortener: '🔗',
    redirect_chain: '🔄',
    dynamic_qr: '⚡',
    ip_literal: '🌐',
    suspicious_tld: '🏷️',
    brand_impersonation: '🎭',
    high_entropy: '📊',
    data_uri_scheme: '📄',
    credential_harvesting: '🔐',
    unusual_port: '🚪',
    homograph_attack: '🔤',
    excessive_subdomains: '🌳',
  };

  for (const flag of flags) {
    const div = document.createElement('div');
    div.className = `flag-item ${flag.severity}`;
    div.innerHTML = `
      <span class="flag-icon">${icons[flag.type] || '⚠️'}</span>
      <div class="flag-content">
        <div class="flag-message">${flag.message}</div>
        ${flag.evidence ? `<div class="flag-evidence">${flag.evidence}</div>` : ''}
      </div>
    `;
    elements.flagsList.appendChild(div);
  }
}

function clearResult(): void {
  elements.scanResult.style.display = 'none';
  elements.scanResult.className = 'result';
  clearOverlay();
  elements.resultUrl.textContent = '';
  elements.flagsList.innerHTML = '';
}

function showError(message: string): void {
  setStatus(message, 'error');
}

// ============================================
// History
// ============================================

function renderHistory(): void {
  elements.historyList.innerHTML = '';

  if (!scanHistory.length) {
    elements.historyList.innerHTML = '<div class="history-item empty">No scan history yet</div>';
    return;
  }

  for (const entry of scanHistory) {
    const div = document.createElement('div');
    div.className = 'history-item';
    const time = new Date(entry.timestamp).toLocaleTimeString();
    const verdict = entry.verdict || 'safe';

    div.innerHTML = `
      <div class="history-verdict ${verdict}"></div>
      <div class="history-info">
        <div class="history-url">${entry.url || 'No URL'}</div>
        <div class="history-time">${time} • ${entry.source}</div>
      </div>
    `;
    elements.historyList.appendChild(div);
  }
}

async function clearHistory(): Promise<void> {
  scanHistory = [];
  await sendToBackground('QR_HISTORY_CLEAR', {});
  renderHistory();
  setStatus('History cleared', 'success');
}

// ============================================
// Settings
// ============================================

async function loadSettings(): Promise<void> {
  const data = await chrome.storage.local.get(['qrScannerSettings', 'qrScanHistory']);
  if (data.qrScannerSettings) {
    currentSettings = { ...currentSettings, ...data.qrScannerSettings };
  }
  if (data.qrScanHistory) {
    scanHistory = data.qrScanHistory;
  }
}

async function saveSettings(): Promise<void> {
  currentSettings = {
    ...currentSettings,
    autoScanOnOpen: elements.settingAutoScan.checked,
    cameraFacingMode: elements.settingCameraFacing.value as 'environment' | 'user',
    enableHeuristics: elements.settingHeuristics.checked,
    enableBackendFallback: elements.settingBackendFallback.checked,
    scanIntervalMs: parseInt(elements.settingScanInterval.value, 10),
    backendUrl: elements.settingBackendUrl.value,
  };

  await chrome.storage.local.set({ qrScannerSettings: currentSettings });
  await sendToBackground('QR_SETTINGS_SET', { settings: currentSettings });
  setStatus('Settings saved', 'success');
}

function updateUIFromSettings(): void {
  elements.settingAutoScan.checked = currentSettings.autoScanOnOpen;
  elements.settingCameraFacing.value = currentSettings.cameraFacingMode;
  elements.settingHeuristics.checked = currentSettings.enableHeuristics;
  elements.settingBackendFallback.checked = currentSettings.enableBackendFallback;
  elements.settingScanInterval.value = String(currentSettings.scanIntervalMs);
  elements.settingBackendUrl.value = currentSettings.backendUrl;
}

// ============================================
// Background Communication
// ============================================

function sendToBackground(type: QRMessage['type'], payload: any): Promise<any> {
  return new Promise((resolve, reject) => {
    const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const message: QRMessage = { type, payload, requestId };

    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else if (response?.success === false) {
        reject(new Error(response.error || 'Background error'));
      } else {
        resolve(response);
      }
    });
  });
}

// ============================================
// Utilities
// ============================================

async function bitmapToBlob(bitmap: ImageBitmap): Promise<Blob> {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function setStatus(message: string, type: 'loading' | 'success' | 'error'): void {
  elements.scanStatus.textContent = message;
  elements.scanStatus.className = `status ${type}`;
  elements.scanStatus.style.display = 'block';

  if (type !== 'loading') {
    setTimeout(() => {
      elements.scanStatus.style.display = 'none';
    }, 3000);
  }
}

// Handle messages from background (e.g., scan results from camera)
chrome.runtime.onMessage.addListener((message: QRMessage) => {
  if (message.type === 'QR_SCAN_RESULT' && message.payload.success) {
    displayResult(message.payload);
  }
});