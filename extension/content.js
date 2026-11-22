// content.js — PhishGuard AI content script
// Runs on every page. Asks the background worker to analyze the current URL
// and injects a warning banner when the page is flagged as phishing/suspicious.

(function () {
  const API_BASE = "http://localhost:8000";

  let banner = null;

  function showBanner(severity, text) {
    removeBanner();
    banner = document.createElement("div");
    banner.id = "phishguard-banner";
    banner.className = `phishguard-banner phishguard-${severity}`;
    banner.innerHTML = `
      <div class="phishguard-banner-content">
        <span class="phishguard-icon">${severity === "danger" ? "⚡" : "⚠"}</span>
        <span class="phishguard-text">${escapeHtml(text)}</span>
        <button class="phishguard-close" id="phishguard-close">×</button>
      </div>
    `;
    banner.querySelector("#phishguard-close").onclick = removeBanner;
    document.documentElement.insertBefore(banner, document.documentElement.firstChild);
  }

  function removeBanner() {
    if (banner) {
      banner.remove();
      banner = null;
    }
    const existing = document.getElementById("phishguard-banner");
    if (existing) existing.remove();
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  function handleResult(result) {
    if (!result) return;
    if (result.verdict === "phishing") {
      showBanner("danger", `Phishing site detected — Risk: ${(result.risk_score * 100).toFixed(1)}%`);
    } else if (result.verdict === "suspicious") {
      showBanner("warning", `Suspicious site — Risk: ${(result.risk_score * 100).toFixed(1)}%`);
    } else {
      removeBanner();
    }
  }

  // Ask the background service worker to analyze the current page URL
  chrome.runtime.sendMessage({ type: "scan-current", url: window.location.href }, () => {
    // The real result arrives via the scan-result message below
  });

  // Listen for the analysis result broadcast by background.js
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "scan-result") {
      handleResult(message.result);
    }
  });
})();
