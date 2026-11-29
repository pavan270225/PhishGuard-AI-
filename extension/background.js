// background.js — PhishGuard AI extension service worker (Manifest V3)
// Auto-scans navigated URLs against the backend API and surfaces threats.

const API_BASE = "http://localhost:8000"; // TODO: make configurable (chrome.storage or manifest) for non-localhost deployments
const STORAGE_KEY = "pg_detections";
const MAX_DETECTIONS = 50;

/**
 * Send a URL to the backend /api/urls/analyze endpoint.
 * Returns the analysis result or null on failure.
 */
async function analyzeUrl(url) {
  try {
    const res = await fetch(`${API_BASE}/api/urls/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    console.warn("PhishGuard: backend unreachable", e);
    return null;
  }
}

async function getDetections() {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  return data[STORAGE_KEY] || [];
}

async function saveDetection(entry) {
  const detections = await getDetections();
  detections.unshift(entry);
  detections.splice(MAX_DETECTIONS);
  await chrome.storage.local.set({ [STORAGE_KEY]: detections });
}

/**
 * Analyze a URL, persist the result, update the badge, and notify the user
 * of phishing/suspicious verdicts.
 */
async function scanUrl(url, tabId) {
  if (!url || url.startsWith("chrome://") || url.startsWith("chrome-extension://")) {
    return;
  }

  const result = await analyzeUrl(url);
  if (!result) return;

  await saveDetection({
    url,
    module: "url",
    verdict: result.verdict,
    risk_score: result.risk_score,
    confidence: result.confidence,
    scannedAt: Date.now(),
  });

  // Update extension badge
  if (result.verdict === "phishing" || result.verdict === "suspicious") {
    await chrome.action.setBadgeText({ text: "!" });
    await chrome.action.setBadgeBackgroundColor({
      color: result.verdict === "phishing" ? "#dc2626" : "#d97706",
    });

    // Desktop notification for threats
    try {
      await chrome.notifications.create({
        type: "basic",
        iconUrl: chrome.runtime.getURL("icons/icon48.svg"),
        title: `PhishGuard AI: ${result.verdict.toUpperCase()}`,
        message: `${url}\nRisk: ${(result.risk_score * 100).toFixed(1)}%`,
      });
    } catch (e) {
      // notifications permission may not be granted yet
    }
  } else {
    await chrome.action.setBadgeText({ text: "" });
  }

  // Notify the content script on the active tab so it can render a banner
  if (tabId) {
    chrome.tabs.sendMessage(tabId, { type: "scan-result", result }).catch(() => {});
  }
}

// Auto-scan on page load
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.url) {
    scanUrl(tab.url, tabId);
  }
});

// Message bridge for content script & popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const { type } = message;

  if (type === "scan-current") {
    scanUrl(message.url, sender.tab?.id).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (type === "get-detections") {
    getDetections().then((d) => sendResponse({ detections: d }));
    return true;
  }

  if (type === "clear-detections") {
    chrome.storage.local.remove(STORAGE_KEY).then(() => sendResponse({ ok: true }));
    return true;
  }

  return false;
});
