import { useState } from "react";
import { Link } from "react-router-dom";
import { Mail } from "lucide-react";
import { analyzeEmail } from "../api";

export function EmailAnalyzer() {
  const [text, setText] = useState("");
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
      if (text) payload.text = text;
      if (imageUrl) payload.image_url = imageUrl;
      const data = await analyzeEmail(payload);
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
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-2xl font-bold">Email Analyzer</h1>
          <p className="text-slate-600">Paste email text or provide a screenshot URL to check for phishing indicators</p>
        </div>
        <Link to="/" className="text-sm text-indigo-600 hover:text-indigo-500">
          ← Back to dashboard
        </Link>
      </div>

      <form onSubmit={handleSubmit} className="card space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Email Screenshot Image URL (optional)
          </label>
          <input
            className="input-field"
            type="text"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            placeholder="https://example.com/email-screenshot.png"
          />
          <p className="text-xs text-slate-400 mt-1">
            OCR will extract text from the image. Requires tesseract-ocr installed on the server.
          </p>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Email Text (or paste extracted text)
          </label>
          <textarea
            className="input-field h-32 font-mono text-sm"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste email content here..."
          />
        </div>
        {error && (
          <div className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded">{error}</div>
        )}
        <button type="submit" className="btn-primary w-full" disabled={loading}>
          {loading ? "Analyzing..." : "Analyze Email"}
        </button>
      </form>

      {result && (
        <div className="card">
          <div className="flex justify-between items-start mb-4">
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-slate-50 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-700 mb-2">Extracted Text</p>
              <pre className="text-xs text-slate-600 whitespace-pre-wrap">{result.extracted_text}</pre>
            </div>
            <div className="bg-slate-50 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-700 mb-2">Detected URLs</p>
              <ul className="text-sm space-y-1">
                {result.detected_urls.length > 0 ? (
                  result.detected_urls.map((u: string, i: number) => (
                    <li key={i} className="flex items-center gap-2">
                      <Mail className="h-3 w-3 text-slate-400" />
                      <span className="text-slate-600 truncate max-w-xs">{u}</span>
                    </li>
                  ))
                ) : (
                  <li className="text-slate-400 text-xs">None found</li>
                )}
              </ul>
            </div>
          </div>
          {result.detected_logos.length > 0 && (
            <div className="bg-amber-50 rounded-lg p-4">
              <p className="text-xs font-medium text-amber-800 mb-2">Brand Logos Detected</p>
              <div className="flex flex-wrap gap-2">
                {result.detected_logos.map((logo: any, i: number) => (
                  <span key={i} className="px-2 py-1 text-xs bg-amber-100 text-amber-700 rounded">
                    {logo.name}
                  </span>
                ))}
              </div>
            </div>
          )}
          {result.urgency_indicators.length > 0 && (
            <div className="bg-red-50 rounded-lg p-4">
              <p className="text-xs font-medium text-red-800 mb-2">Urgency Indicators</p>
              <div className="flex flex-wrap gap-2">
                {result.urgency_indicators.map((ind: string, i: number) => (
                  <span key={i} className="px-2 py-1 text-xs bg-red-100 text-red-700 rounded">
                    {ind}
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
