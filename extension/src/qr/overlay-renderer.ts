/**
 * PhishGuard AI - Overlay Renderer
 * Draws visual overlays on video/canvas showing QR detection and suspicious regions
 */

import type { BoundingBox, Point, HeuristicFlag, HeuristicType, QRHeuristicResult } from './types';

// ============================================
// Configuration
// ============================================

const COLORS = {
  safe: '#22c55e',        // Green
  suspicious: '#f59e0b',  // Amber
  phishing: '#ef4444',    // Red
  bbox: '#3b82f6',        // Blue
  text: '#ffffff',
  textBg: 'rgba(0, 0, 0, 0.7)',
};

const SEVERITY_COLORS: Record<string, string> = {
  low: '#22c55e',
  medium: '#f59e0b',
  high: '#ef4444',
  critical: '#dc2626',
};

const HEURISTIC_ICONS: Record<HeuristicType, string> = {
  url_shortener: '🔗',
  redirect_chain: '🔄',
  dynamic_qr: '⚡',
  ip_literal: '🌐',
  suspicious_tld: '🏷️',
  brand_impersonation: '🎭',
  high_entropy: '📊',
  data_uri_scheme: '📄',
  credential_harvesting: '🔐',
  unusual_port: '🚪',
  homograph_attack: '🔤',
  excessive_subdomains: '🌳',
};

// ============================================
// Overlay Renderer Class
// ============================================

export class OverlayRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private videoElement: HTMLVideoElement | null = null;
  private animationFrameId: number | null = null;
  private currentBBox: BoundingBox | null = null;
  private currentHeuristics: QRHeuristicResult | null = null;
  private isStaticImage = false;
  private staticImageBitmap: ImageBitmap | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to get canvas 2D context');
    }
    this.ctx = ctx;
  }

  // ============================================
  // Public API
  // ============================================

  /**
   * Attach to video element for live camera overlay
   */
  attachVideo(video: HTMLVideoElement): void {
    this.videoElement = video;
    this.isStaticImage = false;
    this.resizeToVideo();
    this.startRenderLoop();
  }

  /**
   * Render static image with overlay (for file upload results)
   */
  async renderStaticImage(bitmap: ImageBitmap, bbox: BoundingBox, heuristics: QRHeuristicResult): Promise<void> {
    this.isStaticImage = true;
    this.staticImageBitmap = bitmap;
    this.currentBBox = bbox;
    this.currentHeuristics = heuristics;

    this.resizeToImage(bitmap);
    this.drawFrame();
  }

  /**
   * Update detection results for live camera
   */
  updateDetection(bbox: BoundingBox | null, heuristics: QRHeuristicResult | null): void {
    this.currentBBox = bbox;
    this.currentHeuristics = heuristics;
  }

  /**
   * Clear overlay
   */
  clear(): void {
    this.stopRenderLoop();
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.currentBBox = null;
    this.currentHeuristics = null;
  }

  /**
   * Resize canvas to match video dimensions
   */
  resizeToVideo(): void {
    if (!this.videoElement) return;

    const { videoWidth, videoHeight } = this.videoElement;
    if (videoWidth > 0 && videoHeight > 0) {
      this.canvas.width = videoWidth;
      this.canvas.height = videoHeight;
      this.canvas.style.width = `${videoWidth}px`;
      this.canvas.style.height = `${videoHeight}px`;
    }
  }

  /**
   * Resize canvas to match image dimensions
   */
  resizeToImage(bitmap: ImageBitmap): void {
    this.canvas.width = bitmap.width;
    this.canvas.height = bitmap.height;
    this.canvas.style.width = `${bitmap.width}px`;
    this.canvas.style.height = `${bitmap.height}px`;
  }

  /**
   * Cleanup
   */
  destroy(): void {
    this.stopRenderLoop();
    this.videoElement = null;
    this.staticImageBitmap = null;
  }

  // ============================================
  // Render Loop
  // ============================================

  private startRenderLoop(): void {
    if (this.animationFrameId) return;

    const loop = () => {
      this.drawFrame();
      this.animationFrameId = requestAnimationFrame(loop);
    };
    loop();
  }

  private stopRenderLoop(): void {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  private drawFrame(): void {
    // Clear canvas
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // Draw video frame or static image
    if (this.isStaticImage && this.staticImageBitmap) {
      this.ctx.drawImage(this.staticImageBitmap, 0, 0);
    } else if (this.videoElement && this.videoElement.readyState >= 2) {
      this.ctx.drawImage(this.videoElement, 0, 0, this.canvas.width, this.canvas.height);
    }

    // Draw bounding box if detected
    if (this.currentBBox) {
      this.drawBoundingBox(this.currentBBox);
    }

    // Draw heuristic flags
    if (this.currentHeuristics) {
      this.drawHeuristicFlags(this.currentHeuristics);
    }
  }

  // ============================================
  // Drawing Methods
  // ============================================

  private drawBoundingBox(bbox: BoundingBox): void {
    const { topLeft, topRight, bottomRight, bottomLeft } = bbox;

    this.ctx.strokeStyle = COLORS.bbox;
    this.ctx.lineWidth = 3;
    this.ctx.lineJoin = 'round';

    this.ctx.beginPath();
    this.ctx.moveTo(topLeft.x, topLeft.y);
    this.ctx.lineTo(topRight.x, topRight.y);
    this.ctx.lineTo(bottomRight.x, bottomRight.y);
    this.ctx.lineTo(bottomLeft.x, bottomLeft.y);
    this.ctx.closePath();
    this.ctx.stroke();

    // Draw corner markers
    this.drawCornerMarkers(bbox);
  }

  private drawCornerMarkers(bbox: BoundingBox): void {
    const corners = [bbox.topLeft, bbox.topRight, bbox.bottomRight, bbox.bottomLeft];
    const markerSize = 20;
    const markerWidth = 4;

    this.ctx.strokeStyle = COLORS.bbox;
    this.ctx.lineWidth = markerWidth;
    this.ctx.lineCap = 'round';

    for (const corner of corners) {
      this.ctx.beginPath();
      // Top-left style corner
      this.ctx.moveTo(corner.x - markerSize, corner.y);
      this.ctx.lineTo(corner.x + markerSize, corner.y);
      this.ctx.moveTo(corner.x, corner.y - markerSize);
      this.ctx.lineTo(corner.x, corner.y + markerSize);
      this.ctx.stroke();
    }
  }

  private drawHeuristicFlags(heuristics: QRHeuristicResult): void {
    if (heuristics.flags.length === 0) return;

    const verdictColor = COLORS[heuristics.verdict];
    const startY = 20;
    const lineHeight = 28;
    const padding = 12;
    const maxWidth = this.canvas.width - 40;

    // Background panel
    const panelHeight = heuristics.flags.length * lineHeight + padding * 2 + 40;
    this.ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
    this.ctx.fillRect(10, 10, maxWidth, panelHeight);

    // Verdict badge
    this.drawVerdictBadge(heuristics.verdict, heuristics.riskScore, 20, 20);

    // Flags list
    let y = 60;
    for (const flag of heuristics.flags) {
      this.drawFlagRow(flag, 20, y, maxWidth - 20);
      y += lineHeight;
    }
  }

  private drawVerdictBadge(verdict: 'safe' | 'suspicious' | 'phishing', riskScore: number, x: number, y: number): void {
    const color = COLORS[verdict];
    const label = verdict.toUpperCase();
    const fontSize = 14;

    this.ctx.font = `bold ${fontSize}px system-ui, sans-serif`;
    const textWidth = this.ctx.measureText(`${label} ${riskScore}%`).width;

    // Badge background
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, textWidth + 20, 24, 12);
    this.ctx.fill();

    // Badge text
    this.ctx.fillStyle = '#fff';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(`${label} ${riskScore}%`, x + 10, y + 12);
  }

  private drawFlagRow(flag: HeuristicFlag, x: number, y: number, maxWidth: number): void {
    const icon = HEURISTIC_ICONS[flag.type] || '⚠️';
    const color = SEVERITY_COLORS[flag.severity];
    const fontSize = 12;

    this.ctx.font = `${fontSize}px system-ui, sans-serif`;
    this.ctx.fillStyle = color;
    this.ctx.textBaseline = 'middle';

    // Severity indicator dot
    this.ctx.beginPath();
    this.ctx.arc(x + 6, y + 10, 4, 0, Math.PI * 2);
    this.ctx.fill();

    // Icon + message
    const text = `${icon} ${flag.message}`;
    this.ctx.fillStyle = '#fff';
    this.ctx.fillText(text, x + 16, y + 10);

    // Evidence (truncated)
    if (flag.evidence) {
      this.ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
      this.ctx.font = `${fontSize - 1}px system-ui, sans-serif`;
      const evidenceText = flag.evidence.length > 50
        ? flag.evidence.slice(0, 47) + '...'
        : flag.evidence;
      this.ctx.fillText(evidenceText, x + 16, y + 22);
    }
  }

  // ============================================
  // Coordinate Helpers
  // ============================================

  /**
   * Convert canvas coordinates to video/image coordinates
   */
  canvasToVideoPoint(canvasX: number, canvasY: number): Point {
    if (!this.videoElement) return { x: canvasX, y: canvasY };

    const scaleX = this.videoElement.videoWidth / this.canvas.width;
    const scaleY = this.videoElement.videoHeight / this.canvas.height;

    return {
      x: canvasX * scaleX,
      y: canvasY * scaleY,
    };
  }

  /**
   * Check if point is inside bounding box
   */
  isPointInBBox(point: Point, bbox: BoundingBox): boolean {
    // Ray casting algorithm for quadrilateral
    const corners = [bbox.topLeft, bbox.topRight, bbox.bottomRight, bbox.bottomLeft];
    let inside = false;

    for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
      const xi = corners[i].x, yi = corners[i].y;
      const xj = corners[j].x, yj = corners[j].y;

      const intersect = ((yi > point.y) !== (yj > point.y)) &&
        (point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi);

      if (intersect) inside = !inside;
    }

    return inside;
  }
}

// ============================================
// Factory Function
// ============================================

export function createOverlayRenderer(canvas: HTMLCanvasElement): OverlayRenderer {
  return new OverlayRenderer(canvas);
}