import { useState, useEffect } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Shield } from "lucide-react";
import { listDetections, DetectionResponse } from "../api";

const requiredRoles = ["admin", "manager"];

export function Admin() {
  const { user } = useOutletContext() as any;
  const [detections, setDetections] = useState<DetectionResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    listDetections()
      .then(setDetections)
      .catch((err) => setError(err.message || "Failed to load detections"))
      .finally(() => setLoading(false));
  }, []);

  const verdictClass = (v: string) => {
    if (v === "phishing") return "badge-phishing";
    if (v === "suspicious") return "badge-suspicious";
    return "badge-safe";
  };

  if (!requiredRoles.includes(user?.role)) {
    return (
      <div className="max-w-xl mx-auto py-12 text-center">
        <Shield className="mx-auto h-12 w-12 text-red-400 mb-4" />
        <h2 className="text-2xl font-bold">Access Denied</h2>
        <p className="text-slate-600">Admin dashboard requires admin or manager role.</p>
        <Link to="/" className="mt-4 inline-block text-indigo-600 hover:text-indigo-500">
          Back to dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-2xl font-bold">Admin Dashboard</h1>
          <p className="text-slate-600">View all detections across the platform</p>
        </div>
        <Link to="/" className="text-sm text-indigo-600 hover:text-indigo-500">
          ← Back
        </Link>
      </div>

      {error && (
        <div className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded">{error}</div>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-slate-200">
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Module</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase">URL</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Verdict</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Risk</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  Loading detections...
                </td>
              </tr>
            ) : detections.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  No detections yet.
                </td>
              </tr>
            ) : (
              detections.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3 text-sm text-slate-600">{d.module}</td>
                  <td className="px-4 py-3 text-sm text-slate-600 truncate max-w-xs">
                    {d.url || "N/A"}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 rounded-full text-xs font-bold ${verdictClass(d.verdict)}`}>
                      {d.verdict}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm font-mono text-slate-600">
                    {(d.risk_score * 100).toFixed(1)}%
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-500">
                    {new Date(d.created_at).toLocaleDateString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
