/**
 * PhishGuard AI - Admin Dashboard Component
 * Main dashboard with real-time threat monitoring
 */

import React, { useState, useEffect, useCallback } from 'react';
import { dashboardService } from '../services/dashboard';
import type { DashboardStats, DetectionEvent, ThreatTrends, ModelMetrics, Incident, TimeRange } from '../types/dashboard';

const SEVERITY_COLORS = {
  low: '#22c55e',
  medium: '#f59e0b',
  high: '#ef4444',
  critical: '#dc2626',
};

const VERDICT_COLORS = {
  safe: '#22c55e',
  suspicious: '#f59e0b',
  phishing: '#ef4444',
};

const THREAT_TYPE_LABELS = {
  url: 'URL',
  qr: 'QR Code',
  email: 'Email',
};

export const Dashboard: React.FC = () => {
  const [timeRange, setTimeRange] = useState<TimeRange>('24h');
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [detections, setDetections] = useState<DetectionEvent[]>([]);
  const [trends, setTrends] = useState<ThreatTrends | null>(null);
  const [modelMetrics, setModelMetrics] = useState<ModelMetrics | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [activeTab, setActiveTab] = useState<'overview' | 'detections' | 'trends' | 'incidents' | 'model'>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDetection, setSelectedDetection] = useState<DetectionEvent | null>(null);
  const [detectionPage, setDetectionPage] = useState(1);
  const [detectionFilters, setDetectionFilters] = useState({ verdict: '', threatType: '', search: '' });

  // Load data
  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsData, detectionsData, trendsData, modelData, incidentsData] = await Promise.all([
        dashboardService.getStats(timeRange),
        dashboardService.getDetections({ page: detectionPage, limit: 50, ...detectionFilters }),
        dashboardService.getTrends(timeRange),
        dashboardService.getModelMetrics(),
        dashboardService.getIncidents({ limit: 20 }),
      ]);
      setStats(statsData);
      setDetections(detectionsData.detections);
      setTrends(trendsData);
      setModelMetrics(modelData);
      setIncidents(incidentsData.incidents);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  }, [timeRange, detectionPage, detectionFilters]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // WebSocket for real-time updates
  useEffect(() => {
    dashboardService.connect().catch(console.error);

    const unsubNew = dashboardService.onNewDetection((detection) => {
      setDetections((prev) => [detection, ...prev.slice(0, 49)]);
      if (stats) setStats({ ...stats, totalDetections: stats.totalDetections + 1, detectionsLast24h: stats.detectionsLast24h + 1 });
    });

    const unsubStats = dashboardService.onStatsUpdate((newStats) => {
      setStats(newStats);
    });

    return () => {
      unsubNew();
      unsubStats();
      dashboardService.disconnect();
    };
  }, [stats]);

  if (loading && !stats) {
    return <div className="dashboard-loading">Loading dashboard...</div>;
  }

  if (error) {
    return <div className="dashboard-error">Error: {error} <button onClick={loadData}>Retry</button></div>;
  }

  return (
    <div className="dashboard">
      {/* Header */}
      <header className="dashboard-header">
        <div className="header-left">
          <h1>PhishGuard AI</h1>
          <span className="subtitle">SOC Threat Intelligence Dashboard</span>
        </div>
        <div className="header-right">
          <select value={timeRange} onChange={(e) => setTimeRange(e.target as TimeRange)} className="time-range-select">
            <option value="1h">Last Hour</option>
            <option value="6h">Last 6 Hours</option>
            <option value="24h">Last 24 Hours</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>
          <button className="btn-refresh" onClick={loadData} disabled={loading}>Refresh</button>
        </div>
      </header>

      {/* Stats Cards */}
      {stats && (
        <div className="stats-grid">
          <StatCard title="Total Detections" value={stats.totalDetections.toLocaleString()} icon="📊" />
          <StatCard title="Last 24h" value={stats.detectionsLast24h.toLocaleString()} icon="⏱️" trend="+12%" />
          <StatCard title="Last 7d" value={stats.detectionsLast7d.toLocaleString()} icon="📅" />
          <StatCard title="Phishing Rate" value={`${stats.phishingRate.toFixed(1)}%`} icon="🛑" color={stats.phishingRate > 10 ? 'danger' : 'success'} />
          <StatCard title="False Positive Rate" value={`${stats.falsePositiveRate.toFixed(2)}%`} icon="✅" color={stats.falsePositiveRate < 2 ? 'success' : 'warning'} />
          <StatCard title="Avg Response" value={`${Math.round(stats.avgResponseTime / 60)}m`} icon="⚡" />
          <StatCard title="Active Incidents" value={stats.activeIncidents} icon="🚨" color={stats.activeIncidents > 0 ? 'danger' : 'success'} />
          <StatCard title="Model Health" value={stats.modelHealth} icon="🤖" color={stats.modelHealth === 'healthy' ? 'success' : stats.modelHealth === 'degraded' ? 'warning' : 'danger'} />
        </div>
      )}

      {/* Tabs */}
      <nav className="dashboard-tabs">
        {['overview', 'detections', 'trends', 'incidents', 'model'].map((tab) => (
          <button
            key={tab}
            className={activeTab === tab ? 'active' : ''}
            onClick={() => setActiveTab(tab as typeof activeTab)}
          >
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </nav>

      {/* Tab Content */}
      <div className="dashboard-content">
        {activeTab === 'overview' && stats && <OverviewTab stats={stats} trends={trends} />}
        {activeTab === 'detections' && <DetectionsTab detections={detections} onPageChange={setDetectionPage} filters={detectionFilters} onFiltersChange={setDetectionFilters} onSelect={setSelectedDetection} />}
        {activeTab === 'trends' && trends && <TrendsTab trends={trends} />}
        {activeTab === 'incidents' && <IncidentsTab incidents={incidents} />}
        {activeTab === 'model' && modelMetrics && <ModelTab metrics={modelMetrics} />}
      </div>

      {/* Detection Detail Modal */}
      {selectedDetection && (
        <DetectionModal detection={selectedDetection} onClose={() => setSelectedDetection(null)} />
      )}
    </div>
  );
};

function StatCard({ title, value, icon, trend, color = 'default' }: { title: string; value: string | number; icon: string; trend?: string; color?: string }) {
  const colors = {
    default: '#3b82f6',
    success: '#22c55e',
    warning: '#f59e0b',
    danger: '#ef4444',
  };
  return (
    <div className="stat-card">
      <div className="stat-icon" style={{ background: `${colors[color as keyof typeof colors]}20`, color: colors[color as keyof typeof colors] }}>{icon}</div>
      <div className="stat-info">
        <div className="stat-value" style={{ color: colors[color as keyof typeof colors] }}>{value}</div>
        <div className="stat-title">{title}</div>
        {trend && <div className="stat-trend" style={{ color: trend.startsWith('+') ? '#ef4444' : '#22c55e' }}>{trend}</div>}
      </div>
    </div>
  );
}

function OverviewTab({ stats, trends }: { stats: DashboardStats; trends: ThreatTrends | null }) {
  return (
    <div className="overview-tab">
      <div className="overview-section">
        <h3>Threat Distribution</h3>
        <div className="chart-grid">
          <div className="chart-card">
            <h4>By Verdict</h4>
            <VerdictChart data={trends?.byVerdict || {}} />
          </div>
          <div className="chart-card">
            <h4>By Threat Type</h4>
            <ThreatTypeChart data={trends?.byThreatType || {}} />
          </div>
          <div className="chart-card">
            <h4>Top Targeted Brands</h4>
            <BrandChart data={trends?.byBrand || {}} />
          </div>
          <div className="chart-card">
            <h4>Geographic Distribution</h4>
            <GeoChart data={trends?.byCountry || {}} />
          </div>
        </div>
      </div>
      <div className="overview-section">
        <h3>Recent Activity</h3>
        <p className="overview-summary">
          {stats.detectionsLast24h} detections in the last 24 hours •
          {stats.phishingRate.toFixed(1)}% phishing rate •
          {stats.activeIncidents} active incidents
        </p>
      </div>
    </div>
  );
}

function VerdictChart({ data }: { data: Record<string, number> }) {
  const total = Object.values(data).reduce((a, b) => a + b, 0) || 1;
  return (
    <div className="verdict-chart">
      {(['phishing', 'suspicious', 'safe'] as const).map((verdict) => {
        const count = data[verdict] || 0;
        const pct = ((count / total) * 100).toFixed(1);
        return (
          <div key={verdict} className="verdict-bar">
            <span className="verdict-label" style={{ color: VERDICT_COLORS[verdict] }}>{verdict}</span>
            <div className="bar-container">
              <div className="bar-fill" style={{ width: `${pct}%`, background: VERDICT_COLORS[verdict] }} />
            </div>
            <span className="bar-value">{count} ({pct}%)</span>
          </div>
        );
      })}
    </div>
  );
}

function ThreatTypeChart({ data }: { data: Record<string, number> }) {
  return (
    <div className="threat-type-chart">
      {Object.entries(data).map(([type, count]) => (
        <div key={type} className="threat-type-item">
          <span className="type-label">{THREAT_TYPE_LABELS[type as keyof typeof THREAT_TYPE_LABELS] || type}</span>
          <span className="type-count">{count}</span>
        </div>
      ))}
    </div>
  );
}

function BrandChart({ data }: { data: Record<string, number> }) {
  const sorted = Object.entries(data).sort((a, b) => b[1] - a[1]).slice(0, 10);
  return (
    <div className="brand-chart">
      {sorted.map(([brand, count]) => (
        <div key={brand} className="brand-item">
          <span className="brand-name">{brand}</span>
          <span className="brand-count">{count}</span>
        </div>
      ))}
    </div>
  );
}

function GeoChart({ data }: { data: Record<string, number> }) {
  const sorted = Object.entries(data).sort((a, b) => b[1] - a[1]).slice(0, 10);
  return (
    <div className="geo-chart">
      {sorted.map(([country, count]) => (
        <div key={country} className="geo-item">
          <span className="geo-name">{country}</span>
          <span className="geo-count">{count}</span>
        </div>
      ))}
    </div>
  );
}

function DetectionsTab({ detections, onPageChange, filters, onFiltersChange, onSelect }: {
  detections: DetectionEvent[];
  onPageChange: (page: number) => void;
  filters: { verdict: string; threatType: string; search: string };
  onFiltersChange: (filters: typeof filters) => void;
  onSelect: (detection: DetectionEvent) => void;
}) {
  return (
    <div className="detections-tab">
      <div className="detections-filters">
        <input
          type="text"
          placeholder="Search URLs..."
          value={filters.search}
          onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
          className="filter-input"
        />
        <select value={filters.verdict} onChange={(e) => onFiltersChange({ ...filters, verdict: e.target.value })} className="filter-select">
          <option value="">All Verdicts</option>
          <option value="safe">Safe</option>
          <option value="suspicious">Suspicious</option>
          <option value="phishing">Phishing</option>
        </select>
        <select value={filters.threatType} onChange={(e) => onFiltersChange({ ...filters, threatType: e.target.value })} className="filter-select">
          <option value="">All Types</option>
          <option value="url">URL</option>
          <option value="qr">QR Code</option>
          <option value="email">Email</option>
        </select>
      </div>

      <div className="detections-table-container">
        <table className="detections-table">
          <thead>
            <tr>
              <th>Time</th>
              <th>Type</th>
              <th>Verdict</th>
              <th>Risk</th>
              <th>URL</th>
              <th>Flags</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {detections.map((detection) => (
              <tr key={detection.id} onClick={() => onSelect(detection)} style={{ cursor: 'pointer' }}>
                <td>{new Date(detection.timestamp).toLocaleString()}</td>
                <td><span className="type-badge">{THREAT_TYPE_LABELS[detection.threatType]}</span></td>
                <td><span className={`verdict-badge ${detection.verdict}`}>{detection.verdict}</span></td>
                <td>{detection.riskScore}%</td>
                <td className="url-cell">{detection.urlDisplay || detection.url || '-'}</td>
                <td>{detection.heuristicFlags.length} flags</td>
                <td><span className={`status-badge ${detection.status}`}>{detection.status}</span></td>
                <td>
                  <button onClick={(e) => { e.stopPropagation(); onSelect(detection); }} className="btn-sm">View</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="pagination">
        <button onClick={() => onPageChange(p => Math.max(1, p - 1))} disabled={detections.length < 50}>Previous</button>
        <span>Page {detections.length ? '1' : '0'}</span>
        <button onClick={() => onPageChange(p => p + 1)} disabled={detections.length < 50}>Next</button>
      </div>
    </div>
  );
}

function TrendsTab({ trends }: { trends: ThreatTrends }) {
  return (
    <div className="trends-tab">
      <div className="trends-grid">
        <div className="trend-card">
          <h3>Hourly Detections (24h)</h3>
          <SimpleLineChart data={trends.hourlyData} />
        </div>
        <div className="trend-card">
          <h3>Daily Detections (7d)</h3>
          <SimpleLineChart data={trends.dailyData} />
        </div>
      </div>
    </div>
  );
}

function SimpleLineChart({ data }: { data: Array<{ hour?: string; date?: string; count: number }> }) {
  const points = data.map((d, i) => `${(i / (data.length - 1)) * 100}%,${100 - (d.count / Math.max(...data.map(x => x.count), 1)) * 90}%`).join(' ');
  return (
    <svg viewBox="0 0 100 100" className="line-chart" preserveAspectRatio="none">
      <polyline fill="none" stroke="#3b82f6" strokeWidth="2" points={points} />
      {data.map((d, i) => (
        <circle key={i} cx={`${(i / (data.length - 1)) * 100}%`} cy={`${100 - (d.count / Math.max(...data.map(x => x.count), 1)) * 90}%`} r="3" fill="#3b82f6" />
      ))}
    </svg>
  );
}

function IncidentsTab({ incidents }: { incidents: Incident[] }) {
  return (
    <div className="incidents-tab">
      <table className="incidents-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Title</th>
            <th>Severity</th>
            <th>Status</th>
            <th>Assigned</th>
            <th>Created</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {incidents.map((incident) => (
            <tr key={incident.id}>
              <td>{incident.id.slice(0, 8)}...</td>
              <td>{incident.title}</td>
              <td><span className={`severity-badge ${incident.severity}`}>{incident.severity}</span></td>
              <td><span className={`status-badge ${incident.status}`}>{incident.status}</span></td>
              <td>{incident.assignedTo || 'Unassigned'}</td>
              <td>{new Date(incident.createdAt).toLocaleDateString()}</td>
              <td><button className="btn-sm">View</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ModelTab({ metrics }: { metrics: ModelMetrics }) {
  return (
    <div className="model-tab">
      <div className="model-metrics-grid">
        <ModelMetricCard title="Accuracy" value={`${(metrics.accuracy * 100).toFixed(2)}%`} />
        <ModelMetricCard title="Precision" value={`${(metrics.precision * 100).toFixed(2)}%`} />
        <ModelMetricCard title="Recall" value={`${(metrics.recall * 100).toFixed(2)}%`} />
        <ModelMetricCard title="F1 Score" value={`${(metrics.f1Score * 100).toFixed(2)}%`} />
        <ModelMetricCard title="False Positive Rate" value={`${(metrics.falsePositiveRate * 100).toFixed(2)}%`} />
        <ModelMetricCard title="Latency" value={`${metrics.latencyMs}ms`} />
        <ModelMetricCard title="Drift Score" value={metrics.driftScore.toFixed(3)} />
        <ModelMetricCard title="Dataset Size" value={metrics.datasetSize.toLocaleString()} />
      </div>
      <div className="model-info">
        <p><strong>Version:</strong> {metrics.modelVersion}</p>
        <p><strong>Last Retrained:</strong> {new Date(metrics.lastRetrained).toLocaleString()}</p>
        <button className="btn-primary" onClick={async () => {
          const result = await dashboardService.triggerRetraining();
          alert(`Retraining triggered: ${result.jobId}`);
        }}>Trigger Retraining</button>
      </div>
    </div>
  );
}

function ModelMetricCard({ title, value }: { title: string; value: string }) {
  return (
    <div className="model-metric-card">
      <div className="metric-value">{value}</div>
      <div className="metric-title">{title}</div>
    </div>
  );
}

function DetectionModal({ detection, onClose }: { detection: DetectionEvent; onClose: () => void }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Detection Details</h3>
          <button onClick={onClose} className="modal-close">×</button>
        </div>
        <div className="modal-body">
          <div className="detail-row"><strong>ID:</strong> {detection.id}</div>
          <div className="detail-row"><strong>Time:</strong> {new Date(detection.timestamp).toLocaleString()}</div>
          <div className="detail-row"><strong>Type:</strong> {THREAT_TYPE_LABELS[detection.threatType]}</div>
          <div className="detail-row"><strong>Verdict:</strong> <span className={`verdict-badge ${detection.verdict}`}>{detection.verdict}</span></div>
          <div className="detail-row"><strong>Risk Score:</strong> {detection.riskScore}%</div>
          <div className="detail-row"><strong>URL:</strong> <a href={detection.url} target="_blank" rel="noopener noreferrer">{detection.urlDisplay || detection.url}</a></div>
          <div className="detail-row"><strong>Location:</strong> {detection.location?.city}, {detection.location?.country}</div>
          <div className="detail-row"><strong>User Agent:</strong> {detection.userAgent}</div>
          <div className="detail-row"><strong>Status:</strong> <span className={`status-badge ${detection.status}`}>{detection.status}</span></div>
          <div className="detail-row"><strong>Flags:</strong></div>
          <div className="flags-list">
            {detection.heuristicFlags.map((flag, i) => (
              <div key={i} className={`flag-item ${flag.severity}`}>
                <span className="flag-type">{flag.type}</span>
                <span className="flag-severity">{flag.severity}</span>
                <span className="flag-message">{flag.message}</span>
                <span className="flag-evidence">{flag.evidence}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="btn-secondary">Close</button>
        </div>
      </div>
    </div>
  );
}

export default Dashboard;