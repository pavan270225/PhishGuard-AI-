// popup.js — PhishGuard AI extension popup logic

(function () {
  const API_BASE = "http://localhost:8000";

  const btnScan = document.getElementById("btnScan");
  const resultEl = document.getElementById("result");
  const verdictBadge = document.getElementById("verdictBadge");
  const riskScore = document.getElementById("riskScore");
  const riskLabel = document.getElementById("riskLabel");
  const detectionsList = document.getElementById("detectionsList");
  const btnClear = document.getElementById("btnClear");

  function verdictClass(v) {
    if (v === "phishing") return "verdict-phishing";
    if (v === "suspicious") return "verdict-suspicious";
    return "verdict-safe";
  }

  function setLoading(loading) {
    btnScan.disabled = loading;
    btnScan.textContent = loading ? "Scanning..." : "Scan current page";
  }

  function showResult(url, result) {
    resultEl.style.display = "block";
    verdictBadge.textContent = result.verdict;
    verdictBadge.className = "verdict " + verdictClass(result.verdict);
    riskScore.textContent = (result.risk_score * 100).toFixed(1) + "%";
    riskLabel.textContent = `Risk score for ${truncate(url, 60)}`;
  }

  function hideResult() {
    resultEl.style.display = "none";
  }

  function truncate(str, n) {
    return str.length > n ? str.slice(0, n) + "…" : str;
  }

  async function loadDetections() {
    const res = await chrome.runtime.sendMessage({ type: "get-detections" });
    const detections = (res && res.detections) || [];
    detectionsList.innerHTML = "";
    if (detections.length === 0) {
      detectionsList.innerHTML = '<li class="empty">No detections yet.</li>';
      return;
    }
    detections.slice(0, 10).forEach((d) => {
      const li = document.createElement("li");
      li.innerHTML = `
        <div style="font-weight:600; font-size:12px; color:#0f172a;">${escapeHtml(truncate(d.url, 45))}</div>
        <div style="display:flex; gap:8px; align-items:center; font-size:11px;">
          <span class="verdict ${verdictClass(d.verdict)}">${d.verdict}</span>
          <span class="muted">${(d.risk_score * 100).toFixed(1)}%</span>
          <span class="muted">${new Date(d.scannedAt || 0).toLocaleString()}</span>
        </div>
      `;
      detectionsList.appendChild(li);
    });
  }

  async function scanCurrentTab() {
    setLoading(true);
    hideResult();
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.url) {
        alert("Could not determine the current page URL.");
        return;
      }
      if (tab.url.startsWith("chrome://") || tab.url.startsWith("chrome-extension://")) {
        alert("PhishGuard cannot scan internal Chrome pages.");
        return;
      }

      // Ask background to scan and store the result
      await chrome.runtime.sendMessage({ type: "scan-current", url: tab.url });

      // Call the API directly for the popup result too
      const res = await fetch(`${API_BASE}/api/urls/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: tab.url }),
      });
      if (!res.ok) throw new Error("Analysis failed");
      const result = await res.json();
      showResult(tab.url, result);
    } catch (e) {
      alert("Scan failed: " + e.message);
    } finally {
      setLoading(false);
      loadDetections();
    }
  }

  async function clearDetections() {
    await chrome.runtime.sendMessage({ type: "clear-detections" });
    loadDetections();
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  btnScan.addEventListener("click", scanCurrentTab);
  btnClear.addEventListener("click", clearDetections);

  loadDetections();
})();
