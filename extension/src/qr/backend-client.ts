/**
 * PhishGuard AI - Backend Client
 * Handles fallback to FastAPI backend for pyzbar decoding and heuristic analysis
 */

import type {
  BackendDecodeRequest,
  BackendDecodeResponse,
  BackendAnalyzeRequest,
  BackendAnalyzeResponse,
  QRHeuristicResult,
  QRError,
  QRErrorCode,
  QRScannerSettings,
} from './types';

// ============================================
// Configuration
// ============================================

const DEFAULT_TIMEOUT = 10000; // 10 seconds
const MAX_RETRIES = 3;
const RETRY_BASE_DELAY = 1000; // 1 second

// ============================================
// Backend Client Class
// ============================================

export class BackendClient {
  private baseUrl: string;
  private cache: Map<string, { data: unknown; expires: number }> = new Map();
  private cacheTTL = 60 * 60 * 1000; // 1 hour

  constructor(settings: Pick<QRScannerSettings, 'backendUrl'> = { backendUrl: 'http://localhost:8000' }) {
    this.baseUrl = settings.backendUrl.replace(/\/$/, '');
  }

  /**
   * Update backend URL (e.g., from settings change)
   */
  setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\/$/, '');
  }

  /**
   * Decode QR code via backend (pyzbar)
   */
  async decode(imageBlob: Blob, options?: BackendDecodeRequest['options']): Promise<BackendDecodeResponse> {
    const base64 = await this.blobToBase64(imageBlob);

    const request: BackendDecodeRequest = {
      imageBase64: base64,
      options,
    };

    return this.request<BackendDecodeResponse>('/api/qr/decode', request);
  }

  /**
   * Analyze URL via backend heuristics
   */
  async analyze(url: string, options?: BackendAnalyzeRequest): Promise<BackendAnalyzeResponse> {
    const request: BackendAnalyzeRequest = {
      url,
      followRedirects: true,
      maxRedirects: 10,
      ...options,
    };

    return this.request<BackendAnalyzeResponse>('/api/qr/analyze', request);
  }

  /**
   * Get scan history from backend
   */
  async getHistory(limit: number = 50): Promise<unknown> {
    return this.request(`${this.baseUrl}/api/qr/history?limit=${limit}`, { method: 'GET' });
  }

  /**
   * Sync local history to backend
   */
  async syncHistory(entries: unknown[]): Promise<unknown> {
    return this.request(`${this.baseUrl}/api/qr/history/sync`, {
      method: 'POST',
      body: JSON.stringify({ entries }),
    });
  }

  // ============================================
  // Private Methods
  // ============================================

  private async request<T>(endpoint: string, init: RequestInit = {}): Promise<T> {
    const url = endpoint.startsWith('http') ? endpoint : `${this.baseUrl}${endpoint}`;
    const cacheKey = `${init.method || 'POST'}:${url}:${JSON.stringify(init.body)}`;

    // Check cache for GET requests
    if ((init.method || 'POST') === 'GET') {
      const cached = this.cache.get(cacheKey);
      if (cached && cached.expires > Date.now()) {
        return cached.data as T;
      }
    }

    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT);

        const response = await fetch(url, {
          ...init,
          headers: {
            'Content-Type': 'application/json',
            ...init.headers,
          },
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
          const errorText = await response.text().catch(() => 'Unknown error');
          throw new Error(`HTTP ${response.status}: ${errorText}`);
        }

        const data = await response.json();

        // Cache successful GET responses
        if ((init.method || 'POST') === 'GET') {
          this.cache.set(cacheKey, { data, expires: Date.now() + this.cacheTTL });
        }

        return data;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));

        // Don't retry on client errors (4xx)
        if (lastError.message.includes('HTTP 4')) {
          break;
        }

        // Wait before retry (exponential backoff)
        if (attempt < MAX_RETRIES) {
          const delay = RETRY_BASE_DELAY * Math.pow(2, attempt) + Math.random() * 500;
          await this.sleep(delay);
        }
      }
    }

    // All retries failed
    throw this.createError('BACKEND_ERROR', `Backend request failed after ${MAX_RETRIES + 1} attempts`, {
      originalError: lastError?.message,
      endpoint,
    });
  }

  private async blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        // Remove data URL prefix if present
        const base64 = result.split(',')[1] || result;
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private createError(code: QRErrorCode, message: string, details?: Record<string, unknown>): QRError {
    return new QRError(message, code, details);
  }

  /**
   * Clear cache
   */
  clearCache(): void {
    this.cache.clear();
  }
}

// ============================================
// Singleton
// ============================================

let backendClientInstance: BackendClient | null = null;

export function getBackendClient(settings?: Pick<QRScannerSettings, 'backendUrl'>): BackendClient {
  if (!backendClientInstance) {
    backendClientInstance = new BackendClient(settings);
  }
  return backendClientInstance;
}

export function resetBackendClient(): void {
  if (backendClientInstance) {
    backendClientInstance.clearCache();
    backendClientInstance = null;
  }
}