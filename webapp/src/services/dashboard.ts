/**
 * PhishGuard AI - Dashboard Service
 * Frontend service for Admin Dashboard API communication
 */

import type {
  DetectionEvent,
  ThreatTrends,
  ModelMetrics,
  Incident,
  DashboardStats,
  User,
  Settings,
  TimeRange,
  WebSocketMessage,
} from '../types/dashboard';

const API_BASE = '/api/dashboard';
// WebSocket URL from env var, defaults to localhost for dev
const WS_BASE = import.meta.env.VITE_WS_URL || 'ws://localhost:8000/ws/dashboard';

export class DashboardService {
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 1000;
  private maxReconnectDelay = 30000; // Cap at 30 seconds

  // Event callbacks
  private onNewDetectionCallback?: (detection: DetectionEvent) => void;
  private onDetectionUpdateCallback?: (detection: DetectionEvent) => void;
  private onIncidentCreateCallback?: (incident: Incident) => void;
  private onIncidentUpdateCallback?: (incident: Incident) => void;
  private onModelUpdateCallback?: (metrics: ModelMetrics) => void;
  private onStatsUpdateCallback?: (stats: DashboardStats) => void;

  // ============================================
  // WebSocket Connection
  // ============================================

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(WS_BASE);

        this.ws.onopen = () => {
          console.log('[Dashboard] WebSocket connected');
          this.reconnectAttempts = 0;
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const message: WebSocketMessage = JSON.parse(event.data);
            this.handleWebSocketMessage(message);
          } catch (err) {
            console.error('[Dashboard] Failed to parse WS message:', err);
          }
        };

        this.ws.onclose = () => {
          console.log('[Dashboard] WebSocket closed');
          this.attemptReconnect();
        };

        this.ws.onerror = (error) => {
          console.error('[Dashboard] WebSocket error:', error);
          reject(error);
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      const delay = Math.min(this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1), this.maxReconnectDelay);
      console.log(`[Dashboard] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);
      setTimeout(() => this.connect(), delay);
    }
  }

  private handleWebSocketMessage(message: WebSocketMessage): void {
    switch (message.type) {
      case 'new_detection':
        this.onNewDetectionCallback?.(message.payload);
        break;
      case 'detection_updated':
        this.onDetectionUpdateCallback?.(message.payload);
        break;
      case 'incident_created':
        this.onIncidentCreateCallback?.(message.payload);
        break;
      case 'incident_updated':
        this.onIncidentUpdateCallback?.(message.payload);
        break;
      case 'model_update':
        this.onModelUpdateCallback?.(message.payload);
        break;
      case 'stats_update':
        this.onStatsUpdateCallback?.(message.payload);
        break;
    }
  }

  // ============================================
  // Event Subscriptions
  // ============================================

  onNewDetection(callback: (detection: DetectionEvent) => void): () => void {
    this.onNewDetectionCallback = callback;
    return () => { this.onNewDetectionCallback = undefined; };
  }

  onDetectionUpdate(callback: (detection: DetectionEvent) => void): () => void {
    this.onDetectionUpdateCallback = callback;
    return () => { this.onDetectionUpdateCallback = undefined; };
  }

  onIncidentCreate(callback: (incident: Incident) => void): () => void {
    this.onIncidentCreateCallback = callback;
    return () => { this.onIncidentCreateCallback = undefined; };
  }

  onIncidentUpdate(callback: (incident: Incident) => void): () => void {
    this.onIncidentUpdateCallback = callback;
    return () => { this.onIncidentUpdateCallback = undefined; };
  }

  onModelUpdate(callback: (metrics: ModelMetrics) => void): () => void {
    this.onModelUpdateCallback = callback;
    return () => { this.onModelUpdateCallback = undefined; };
  }

  onStatsUpdate(callback: (stats: DashboardStats) => void): () => void {
    this.onStatsUpdateCallback = callback;
    return () => { this.onStatsUpdateCallback = undefined; };
  }

  // ============================================
  // REST API Methods
  // ============================================

  async getStats(timeRange: TimeRange = '24h'): Promise<DashboardStats> {
    const response = await fetch(`${API_BASE}/stats?range=${timeRange}`);
    if (!response.ok) throw new Error('Failed to fetch stats');
    return response.json();
  }

  async getDetections(params: {
    page?: number;
    limit?: number;
    verdict?: string;
    threatType?: string;
    startDate?: number;
    endDate?: number;
    search?: string;
  } = {}): Promise<{ detections: DetectionEvent[]; total: number; page: number; totalPages: number }> {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined) query.append(key, String(value));
    });

    const response = await fetch(`${API_BASE}/detections?${query}`);
    if (!response.ok) throw new Error('Failed to fetch detections');
    return response.json();
  }

  async getDetection(id: string): Promise<DetectionEvent> {
    const response = await fetch(`${API_BASE}/detections/${id}`);
    if (!response.ok) throw new Error('Failed to fetch detection');
    return response.json();
  }

  async updateDetection(id: string, updates: Partial<DetectionEvent>): Promise<DetectionEvent> {
    const response = await fetch(`${API_BASE}/detections/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    if (!response.ok) throw new Error('Failed to update detection');
    return response.json();
  }

  async getTrends(timeRange: TimeRange = '7d'): Promise<ThreatTrends> {
    const response = await fetch(`${API_BASE}/trends?range=${timeRange}`);
    if (!response.ok) throw new Error('Failed to fetch trends');
    return response.json();
  }

  async getModelMetrics(): Promise<ModelMetrics> {
    const response = await fetch(`${API_BASE}/model/metrics`);
    if (!response.ok) throw new Error('Failed to fetch model metrics');
    return response.json();
  }

  async triggerRetraining(): Promise<{ success: boolean; jobId: string }> {
    const response = await fetch(`${API_BASE}/model/retrain`, { method: 'POST' });
    if (!response.ok) throw new Error('Failed to trigger retraining');
    return response.json();
  }

  async getIncidents(params: {
    page?: number;
    limit?: number;
    status?: string;
    severity?: string;
  } = {}): Promise<{ incidents: Incident[]; total: number }> {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined) query.append(key, String(value));
    });

    const response = await fetch(`${API_BASE}/incidents?${query}`);
    if (!response.ok) throw new Error('Failed to fetch incidents');
    return response.json();
  }

  async createIncident(incident: Omit<Incident, 'id' | 'createdAt' | 'updatedAt' | 'timeline'>): Promise<Incident> {
    const response = await fetch(`${API_BASE}/incidents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(incident),
    });
    if (!response.ok) throw new Error('Failed to create incident');
    return response.json();
  }

  async updateIncident(id: string, updates: Partial<Incident>): Promise<Incident> {
    const response = await fetch(`${API_BASE}/incidents/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    if (!response.ok) throw new Error('Failed to update incident');
    return response.json();
  }

  async addIncidentEvent(incidentId: string, event: Omit<IncidentEvent, 'id' | 'timestamp'>): Promise<IncidentEvent> {
    const response = await fetch(`${API_BASE}/incidents/${incidentId}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
    });
    if (!response.ok) throw new Error('Failed to add incident event');
    return response.json();
  }

  async exportIOCs(incidentId: string, format: 'stix' | 'json' = 'json'): Promise<Blob> {
    const response = await fetch(`${API_BASE}/incidents/${incidentId}/export?format=${format}`);
    if (!response.ok) throw new Error('Failed to export IOCs');
    return response.blob();
  }

  async getUsers(): Promise<User[]> {
    const response = await fetch(`${API_BASE}/users`);
    if (!response.ok) throw new Error('Failed to fetch users');
    return response.json();
  }

  async getSettings(): Promise<Settings> {
    const response = await fetch(`${API_BASE}/settings`);
    if (!response.ok) throw new Error('Failed to fetch settings');
    return response.json();
  }

  async updateSettings(settings: Partial<Settings>): Promise<Settings> {
    const response = await fetch(`${API_BASE}/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    if (!response.ok) throw new Error('Failed to update settings');
    return response.json();
  }
}

// Singleton instance
export const dashboardService = new DashboardService();