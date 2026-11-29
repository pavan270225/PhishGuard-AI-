/**
 * PhishGuard AI - Content Script
 * Optional: Scans page images for QR codes
 */

// This content script can be used to scan QR codes in page images
// For now, it's a placeholder for future enhancement

console.log('[PhishGuard] Content script loaded');

// Listen for messages from popup/background
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'QR_SCAN_PAGE_IMAGES') {
    scanPageImages().then(sendResponse);
    return true;
  }
});

async function scanPageImages(): Promise<{ found: number; urls: string[] }> {
  const images = document.querySelectorAll('img');
  const urls: string[] = [];

  for (const img of images) {
    try {
      // Check if image looks like a QR code (square-ish, not too small)
      if (img.width >= 100 && img.height >= 100 && Math.abs(img.width - img.height) < 50) {
        // Could send to background for decoding
        urls.push(img.src);
      }
    } catch {
      // Ignore cross-origin images
    }
  }

  return { found: urls.length, urls };
}

export {};