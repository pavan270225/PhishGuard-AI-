/**
 * PhishGuard AI - Email Analyzer Service
 * Frontend service for email screenshot analysis
 */

import {
  EmailAnalysisResult,
  EmailAnalyzerConfig,
  AnalysisProgress,
  BoundingBox,
  OCRResult,
  LogoDetection,
  URLExtraction,
  UrgencyCue,
  HeuristicFlag,
  DEFAULT_CONFIG,
} from '../types/email-analyzer';

const API_BASE = '/api/email-analyzer';

export class EmailAnalyzerService {
  private config: EmailAnalyzerConfig;
  private abortController: AbortController | null = null;

  constructor(config: Partial<EmailAnalyzerConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  async analyzeImage(
    file: File,
    onProgress?: (progress: AnalysisProgress) => void
  ): Promise<EmailAnalysisResult> {
    this.abortController = new AbortController();

    const formData = new FormData();
    formData.append('image', file);
    formData.append('config', JSON.stringify(this.config));

    this.reportProgress(onProgress, 'upload', 10, 'Uploading image...');

    try {
      const response = await fetch(`${API_BASE}/analyze`, {
        method: 'POST',
        body: formData,
        signal: this.abortController.signal,
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({ message: 'Analysis failed' }));
        throw new Error(error.message || `HTTP ${response.status}`);
      }

      this.reportProgress(onProgress, 'complete', 100, 'Analysis complete');
      return response.json();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Analysis cancelled');
      }
      this.reportProgress(onProgress, 'error', 0, err instanceof Error ? err.message : 'Analysis failed');
      throw err;
    }
  }

  async analyzeImageBase64(
    base64: string,
    onProgress?: (progress: AnalysisProgress) => void
  ): Promise<EmailAnalysisResult> {
    this.abortController = new AbortController();

    this.reportProgress(onProgress, 'upload', 10, 'Processing image...');

    try {
      const response = await fetch(`${API_BASE}/analyze-base64`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, config: this.config }),
        signal: this.abortController.signal,
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({ message: 'Analysis failed' }));
        throw new Error(error.message || `HTTP ${response.status}`);
      }

      this.reportProgress(onProgress, 'complete', 100, 'Analysis complete');
      return response.json();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Analysis cancelled');
      }
      this.reportProgress(onProgress, 'error', 0, err instanceof Error ? err.message : 'Analysis failed');
      throw err;
    }
  }

  cancel(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }

  updateConfig(config: Partial<EmailAnalyzerConfig>): void {
    this.config = { ...this.config, ...config };
  }

  getConfig(): EmailAnalyzerConfig {
    return { ...this.config };
  }

  private reportProgress(
    callback: ((progress: AnalysisProgress) => void) | undefined,
    stage: AnalysisProgress['stage'],
    progress: number,
    message: string
  ): void {
    if (callback) {
      callback({ stage, progress, message });
    }
  }
}

export function drawBoundingBoxes(
  ctx: CanvasRenderingContext2D,
  boxes: BoundingBox[],
  options: {
    color?: string;
    lineWidth?: number;
    showLabel?: boolean;
    showConfidence?: boolean;
    fontSize?: number;
  } = {}
): void {
  const { color = '#ef4444', lineWidth = 2, showLabel = true, showConfidence = true, fontSize = 12 } = options;

  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.font = `${fontSize}px system-ui, sans-serif`;
  ctx.fillStyle = color;

  for (const box of boxes) {
    ctx.strokeRect(box.x, box.y, box.width, box.height);

    if (showLabel) {
      const label = box.className || 'Detection';
      const conf = showConfidence && box.confidence ? ` ${(box.confidence * 100).toFixed(0)}%` : '';
      const text = `${label}${conf}`;

      const textWidth = ctx.measureText(text).width;
      const padding = 4;

      ctx.fillRect(box.x, box.y - fontSize - padding * 2, textWidth + padding * 2, fontSize + padding * 2);
      ctx.fillStyle = '#fff';
      ctx.fillText(text, box.x + padding, box.y - padding);
      ctx.fillStyle = color;
    }
  }
}

export function drawLogoDetections(
  ctx: CanvasRenderingContext2D,
  detections: LogoDetection[],
  options: { officialColor?: string; suspiciousColor?: string; lineWidth?: number; showSimilarity?: boolean } = {}
): void {
  const { officialColor = '#22c55e', suspiciousColor = '#ef4444', lineWidth = 3 } = options;

  for (const detection of detections) {
    const color = detection.isOfficial ? officialColor : suspiciousColor;
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.strokeRect(detection.bbox.x, detection.bbox.y, detection.bbox.width, detection.bbox.height);

    ctx.font = '12px system-ui, sans-serif';
    const label = `${detection.brandName} ${(detection.similarityScore * 100).toFixed(0)}%`;
    const textWidth = ctx.measureText(label).width;
    ctx.fillStyle = color;
    ctx.fillRect(detection.bbox.x, detection.bbox.y - 20, textWidth + 8, 18);
    ctx.fillStyle = '#fff';
    ctx.fillText(label, detection.bbox.x + 4, detection.bbox.y - 6);

    if (detection.isOfficial) {
      ctx.fillStyle = officialColor;
      ctx.beginPath();
      ctx.arc(detection.bbox.x + detection.bbox.width - 10, detection.bbox.y + 10, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('✓', detection.bbox.x + detection.bbox.width - 10, detection.bbox.y + 13);
      ctx.textAlign = 'left';
    }
  }
}

export function drawURLExtractions(
  ctx: CanvasRenderingContext2D,
  extractions: URLExtraction[],
  options: { color?: string; lineWidth?: number } = {}
): void {
  const { color = '#f59e0b', lineWidth = 2 } = options;

  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.setLineDash([5, 5]);

  for (const extraction of extractions) {
    ctx.strokeRect(extraction.bbox.x, extraction.bbox.y, extraction.bbox.width, extraction.bbox.height);
  }

  ctx.setLineDash([]);
}

export function drawUrgencyCues(
  ctx: CanvasRenderingContext2D,
  cues: UrgencyCue[],
  options: { colors?: Record<string, string> } = {}
): void {
  const defaultColors = {
    urgency: '#ef4444',
    threat: '#dc2626',
    reward: '#f59e0b',
    authority: '#3b82f6',
    scarcity: '#8b5cf6',
  };
  const colors = { ...defaultColors, ...options.colors };

  for (const cue of cues) {
    const color = colors[cue.type] || '#ef4444';
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.3;
    ctx.fillRect(cue.bbox.x, cue.bbox.y, cue.bbox.width, cue.bbox.height);
    ctx.globalAlpha = 1;

    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(cue.bbox.x, cue.bbox.y, cue.bbox.width, cue.bbox.height);

    ctx.font = '10px system-ui, sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(cue.type.toUpperCase(), cue.bbox.x, cue.bbox.y - 4);
  }
}

export function createAnnotatedCanvas(
  originalImage: HTMLImageElement | HTMLCanvasElement,
  result: EmailAnalysisResult
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = originalImage.width;
  canvas.height = originalImage.height;
  const ctx = canvas.getContext('2d')!;

  ctx.drawImage(originalImage, 0, 0);

  if (result.logoDetections.length) {
    drawLogoDetections(ctx, result.logoDetections);
  }

  if (result.urlExtractions.length) {
    drawURLExtractions(ctx, result.urlExtractions);
  }

  if (result.urgencyCues.length) {
    drawUrgencyCues(ctx, result.urgencyCues);
  }

  if (result.ocrResults.length) {
    const ocrBoxes = result.ocrResults.flatMap(r => r.words.map(w => w.bbox));
    drawBoundingBoxes(ctx, ocrBoxes, { color: '#6b7280', lineWidth: 1, showLabel: false });
  }

  return canvas;
}

export function downloadCanvas(canvas: HTMLCanvasElement, filename: string = 'annotated-email.png'): void {
  const link = document.createElement('a');
  link.download = filename;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

const KNOWN_SHORTENERS = new Set([
  'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly',
  'adf.ly', 'bc.vc', 'cutt.ly', 'rebrand.ly', 'short.io', 'shorturl.at',
  'urlzs.com', 'v.gd', 'x.co', 'yourls.org', 'lnkd.in', 'fb.me', 'g.co',
  'youtu.be', 'amzn.to', 'amzn.eu',
]);

const BRAND_KEYWORDS = new Set([
  'paypal', 'amazon', 'apple', 'microsoft', 'google', 'facebook',
  'instagram', 'whatsapp', 'linkedin', 'twitter', 'github', 'gitlab',
  'dropbox', 'onedrive', 'icloud', 'gmail', 'outlook', 'yahoo',
  'hotmail', 'protonmail', 'chase', 'bankofamerica', 'wellsfargo',
  'citibank', 'hsbc', 'barclays', 'santander', 'americanexpress',
  'discover', 'capitalone', 'venmo', 'cashapp', 'zelle', 'paytm',
  'phonepe', 'gpay', 'googlepay', 'amazonpay',
]);

const URGENCY_PATTERNS = {
  urgency: ['urgent', 'immediately', 'asap', 'right now', 'hurry', 'quick', 'fast', 'expires today', 'limited time', 'act now', 'don\'t wait', 'last chance', 'final notice'],
  threat: ['suspended', 'closed', 'terminated', 'blocked', 'locked', 'disabled', 'compromised', 'unauthorized', 'breach', 'hacked', 'stolen', 'fraud', 'investigation', 'legal action', 'lawsuit'],
  reward: ['refund', 'reward', 'bonus', 'gift', 'prize', 'won', 'winner', 'congratulations', 'claim', 'free', 'credit', 'cashback', 'discount', 'offer', 'deal'],
  authority: ['security team', 'support team', 'admin', 'administrator', 'official', 'verified', 'department', 'headquarters', 'corporate', 'management', 'ceo', 'director', 'compliance', 'audit'],
  scarcity: ['limited', 'only', 'few left', 'running out', 'last few', 'exclusive', 'select customers', 'invitation only', 'while supplies last', 'selling fast'],
};

export function analyzeTextHeuristics(text: string): HeuristicFlag[] {
  const flags: HeuristicFlag[] = [];
  const lowerText = text.toLowerCase();

  const urlRegex = /https?:\/\/[^\s<>"{}|\\^`\[\]]+/gi;
  const urls = text.match(urlRegex) || [];

  for (const url of urls) {
    try {
      const parsed = new URL(url);
      const hostname = parsed.hostname.toLowerCase();

      if (KNOWN_SHORTENERS.has(hostname)) {
        flags.push({
          type: 'url_shortener',
          severity: 'high',
          message: `URL uses known shortener: ${hostname}`,
          evidence: hostname,
        });
      }

      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
        flags.push({
          type: 'ip_literal',
          severity: 'high',
          message: 'URL uses IP address instead of domain',
          evidence: hostname,
        });
      }

      for (const brand of BRAND_KEYWORDS) {
        if (hostname.includes(brand) && !isOfficialDomain(hostname, brand)) {
          flags.push({
            type: 'brand_impersonation',
            severity: 'high',
            message: `Brand keyword in subdomain: ${brand}`,
            evidence: brand,
          });
        }
      }
    } catch {
    }
  }

  for (const [type, patterns] of Object.entries(URGENCY_PATTERNS)) {
    for (const pattern of patterns) {
      if (lowerText.includes(pattern)) {
        flags.push({
          type: `urgency_${type}`,
          severity: type === 'threat' ? 'critical' : type === 'urgency' ? 'high' : 'medium',
          message: `${type.charAt(0).toUpperCase() + type.slice(1)} language detected: "${pattern}"`,
          evidence: pattern,
        });
        break;
      }
    }
  }

  const credentialKeywords = ['password', 'passwd', 'pwd', 'username', 'user id', 'ssn', 'social security', 'date of birth', 'dob', 'cvv', 'pin', 'otp', 'verification code', 'security question'];
  for (const kw of credentialKeywords) {
    if (lowerText.includes(kw)) {
      flags.push({
        type: 'credential_harvesting',
        severity: 'high',
        message: `Credential harvesting keyword: "${kw}"`,
        evidence: kw,
      });
      break;
    }
  }

  return flags;
}

function isOfficialDomain(hostname: string, brand: string): boolean {
  const official: Record<string, string[]> = {
    paypal: ['paypal.com', 'paypal.me'],
    amazon: ['amazon.com', 'amazonaws.com', 'amzn.com'],
    apple: ['apple.com', 'icloud.com', 'me.com'],
    microsoft: ['microsoft.com', 'live.com', 'outlook.com', 'office.com', 'azure.com'],
    google: ['google.com', 'gmail.com', 'youtube.com', 'blogger.com', 'goo.gl'],
    facebook: ['facebook.com', 'fb.com', 'instagram.com', 'whatsapp.com'],
    github: ['github.com', 'github.io'],
    gitlab: ['gitlab.com'],
    dropbox: ['dropbox.com'],
    netflix: ['netflix.com'],
    chase: ['chase.com'],
    bankofamerica: ['bankofamerica.com'],
    wellsfargo: ['wellsfargo.com'],
    citibank: ['citi.com', 'citibank.com'],
  };

  const domains = official[brand] || [];
  return domains.some(d => hostname === d || hostname.endsWith('.' + d));
}