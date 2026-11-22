import { useState } from "react";
import { Link } from "react-router-dom";
import { analyzeQr } from "../api";

export function QrAnalyzer() {
  const [decodedUrl, setDecodedUrl] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const payload: any = {};
      if (decodedUrl) payload.decoded_url = decodedUrl;
      if (imageUrl) payload.image_url = imageUrl;
      const data = await analyzeQr(payload);
      setResult(data);
    } catch (err: any) {
      setError(err.message || "Analysis failed");
    } finally {
      setLoading(false);
    }
  };

  const badgeClass = (v: string) => {
    if (v === "phishing") return "badge-phishing";
    if (v === "suspicious") return "badge-suspicious";
    return "badge-safe";
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-2xl font-bold">QR Scanner</h1>
          <p className="text-slate-600">Decode and analyze QR codes for phishing risk</p>
        </div>
        <Link to="/" className="text-sm text-indigo-600 hover:text-indigo-500">
          ← Back to dashboard
        </Link>
      </div>

      <form onSubmit={handleSubmit} className="card space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            QR Code Image URL (optional)
          </label>
          <input
            className="input-field"
            type="text"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            placeholder="https://example.com/qr-code.png"
          />
          <p className="text-xs text-slate-400 mt-1">
            Provide a direct link to a QR code image. Leave blank to analyze a decoded URL directly.
          </p>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Decoded URL (optional)
          </label>
          <input
            className="input-field"
            type="text"
            value={decodedUrl}
            onChange={(e) => setDecodedUrl(e.target.value)}
            placeholder="https://example.com/login"
          />
        </div>
        {error && (
          <div className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded">{error}</div>
        )}
        <button type="submit" className="btn-primary w-full" disabled={loading}>
          {loading ? "Analyzing..." : "Analyze QR"}
        </button>
      </form>

      {result && (
        <div className="card">
          <div className="flex justify-between items-start mb-4">
            <div>
              <p className="text-sm text-slate-500 truncate">{result.decoded_url || "No URL decoded"}</p>
            </div>
            <span className={`px-3 py-1 rounded-full text-xs font-bold ${badgeClass(result.verdict)}`}>
              {result.verdict}
            </span>
          </div>
          <div className="flex items-center justify-between mb-4">
            <div className="flex-1">
              <p className="text-xs text-slate-500">Risk Score</p>
              <div className="text-2xl font-mono font-bold">
                {(result.risk_score * 100).toFixed(1)}%
              </div>
            </div>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-medium text-slate-700 mb-2">QR Heuristics</p>
            <div className="space-y-1 text-sm">
              {Object.entries(result.qr_heuristics || {}).map(([key, val]) => (
                <div key={key} className="flex justify-between">
                  <span className="text-slate-500">{key}</span>
                  <span className="font-mono">{String(val)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
