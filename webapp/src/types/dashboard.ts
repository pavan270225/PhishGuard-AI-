/**
 * PhishGuard AI - Admin Dashboard Types
 * TypeScript interfaces for SOC dashboard
 */

export interface DetectionEvent {
  id: string;
  timestamp: number;
  userId?: string;
  source: 'extension' | 'webapp' | 'api';
  threatType: 'url' | 'qr' | 'email';
  verdict: 'safe' | 'suspicious' | 'phishing';
  riskScore: number;
  url?: string;
  urlDisplay?: string;
  heuristicFlags: HeuristicFlag[];
  location?: GeoLocation;
  userAgent?: string;
  status: 'new' | 'investigating' | 'resolved' | 'false_positive';
  assignedTo?: string;
  notes?: string;
}

export interface HeuristicFlag {
  type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  evidence: string;
}

export interface GeoLocation {
  country?: string;
  countryCode?: string;
  region?: string;
  city?: string;
  lat?: number;
  lon?: number;
  isp?: string;
}

export interface ThreatTrends {
  period: 'hour' | 'day' | 'week' | 'month';
  totalDetections: number;
  byVerdict: Record<'safe' | 'suspicious' | 'phishing', number>;
  byThreatType: Record<'url' | 'qr' | 'email', number>;
  byCountry: Record<string, number>;
  byBrand: Record<string, number>;
  hourlyData: Array<{ hour: string; count: number }>;
  dailyData: Array<{ date: string; count: number }>;
}

export interface ModelMetrics {
  modelVersion: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  falsePositiveRate: number;
  latencyMs: number;
  driftScore: number;
  lastRetrained: number;
  datasetSize: number;
}

export interface Incident {
  id: string;
  detectionId: string;
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'investigating' | 'contained' | 'resolved' | 'closed';
  createdAt: number;
  updatedAt: number;
  assignedTo?: string;
  tags: string[];
  iocs: IOC[];
  timeline: IncidentEvent[];
}

export interface IOC {
  type: 'url' | 'domain' | 'ip' | 'hash' | 'email';
  value: string;
  description?: string;
}

export interface IncidentEvent {
  id: string;
  timestamp: number;
  type: 'created' | 'assigned' | 'status_changed' | 'note_added' | 'ioc_added' | 'contained';
  user: string;
  details: string;
}

export interface DashboardStats {
  totalDetections: number;
  detectionsLast24h: number;
  detectionsLast7d: number;
  phishingRate: number;
  falsePositiveRate: number;
  avgResponseTime: number;
  activeIncidents: number;
  modelHealth: 'healthy' | 'degraded' | 'critical';
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'analyst' | 'manager' | 'admin';
  lastActive: number;
  createdAt: number;
}

export interface Settings {
  detectionThresholds: {
    safe: number;
    suspicious: number;
    phishing: number;
  };
  autoAssign: boolean;
  notificationChannels: {
    email: boolean;
    slack: boolean;
    webhook: string;
  };
  retentionDays: number;
  apiRateLimit: number;
}

export interface WebSocketMessage {
  type: 'new_detection' | 'detection_updated' | 'incident_created' | 'incident_updated' | 'model_update' | 'stats_update';
  payload: any;
  timestamp: number;
}

export type TimeRange = '1h' | '6h' | '24h' | '7d' | '30d' | 'custom';