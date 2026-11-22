import { useState } from "react";
import { Link } from "react-router-dom";
import { analyzeUrl } from "../api";

export function UrlAnalyzer() {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await analyzeUrl(url);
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
          <h1 className="text-2xl font-bold">URL Analyzer</h1>
          <p className="text-slate-600">Check any URL for phishing risk</p>
        </div>
        <Link to="/" className="text-sm text-indigo-600 hover:text-indigo-500">
          ← Back to dashboard
        </Link>
      </div>

      <form onSubmit={handleSubmit} className="card space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            URL to analyze
          </label>
          <div className="relative">
            <input
              className="input-field pr-12"
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/page"
              required
            />
            <button
              type="submit"
              className="absolute right-2 top-2 btn-primary text-xs py-1.5 px-3 disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={loading}
            >
              Analyze
            </button>
          </div>
        </div>
        {error && (
          <div className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded">{error}</div>
        )}
      </form>

      {result && (
        <div className="card">
          <div className="flex justify-between items-start mb-4">
            <div>
              <p className="text-sm text-slate-500 truncate max-w-[80%]">{result.url}</p>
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
            <div className="flex-1">
              <p className="text-xs text-slate-500">Confidence</p>
              <div className="text-2xl font-mono font-bold">
                {(result.confidence * 100).toFixed(1)}%
              </div>
            </div>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-medium text-slate-700 mb-2">Explanation</p>
            <p className="text-sm">{result.explanation}</p>
          </div>
          {Object.keys(result.top_features || {}).length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-medium text-slate-700 mb-2">Top Features</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(result.top_features as Record<string, number>).map(([key, val]) => (
                  <span key={key} className="px-2 py-1 text-xs bg-slate-200 rounded">
                    {key}: {val.toFixed(2)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
