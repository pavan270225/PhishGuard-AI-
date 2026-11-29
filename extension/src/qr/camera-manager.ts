/**
 * PhishGuard AI - Camera Manager
 * Handles getUserMedia, stream lifecycle, camera switching, and torch control
 */

import type { CameraDevice, CameraState, QRError, QRErrorCode, ScanOptions } from './types';

// ============================================
// Camera Manager Class
// ============================================

export class CameraManager {
  private state: CameraState = {
    active: false,
    facingMode: 'environment',
    torchAvailable: false,
    torchEnabled: false,
    videoWidth: 0,
    videoHeight: 0,
  };

  private videoElement: HTMLVideoElement | null = null;
  private deviceChangeHandler: (() => void) | null = null;
  private onStateChangeCallbacks: Array<(state: CameraState) => void> = [];

  // ============================================
  // Public API
  // ============================================

  /**
   * Get current camera state (read-only)
   */
  getState(): Readonly<CameraState> {
    return { ...this.state };
  }

  /**
   * Subscribe to state changes
   */
  onStateChange(callback: (state: CameraState) => void): () => void {
    this.onStateChangeCallbacks.push(callback);
    return () => {
      const idx = this.onStateChangeCallbacks.indexOf(callback);
      if (idx >= 0) this.onStateChangeCallbacks.splice(idx, 1);
    };
  }

  /**
   * Get available camera devices
   */
  async getDevices(): Promise<CameraDevice[]> {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter((d): d is MediaDeviceInfo & { kind: 'videoinput' } => d.kind === 'videoinput')
        .map((d) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${d.deviceId.slice(0, 8)}`,
          kind: 'videoinput' as const,
          facingMode: this.inferFacingMode(d.label),
        }));
    } catch (err) {
      throw this.createError('CAMERA_ENUMERATE_FAILED', 'Failed to enumerate cameras', { originalError: String(err) });
    }
  }

  /**
   * Start camera with given options
   */
  async start(options: Pick<ScanOptions, 'cameraFacingMode' | 'torchEnabled'> = {}): Promise<MediaStream> {
    const { cameraFacingMode = 'environment', torchEnabled = false } = options;

    if (this.state.active) {
      await this.stop();
    }

    try {
      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: { ideal: cameraFacingMode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: false,
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.state.stream = stream;
      this.state.active = true;
      this.state.facingMode = cameraFacingMode;
      this.state.torchEnabled = false;

      // Get video track for torch control
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        this.state.torchAvailable = 'torch' in videoTrack.getSettings();
        if (torchEnabled && this.state.torchAvailable) {
          await this.setTorch(true);
        }
      }

      // Listen for device changes
      this.setupDeviceChangeListener();

      this.notifyStateChange();
      return stream;
    } catch (err) {
      const error = this.normalizeCameraError(err);
      this.state.error = error.message;
      this.state.active = false;
      this.notifyStateChange();
      throw error;
    }
  }

  /**
   * Stop camera and release resources
   */
  async stop(): Promise<void> {
    if (this.state.stream) {
      this.state.stream.getTracks().forEach((track) => track.stop());
      this.state.stream = undefined;
    }

    if (this.videoElement) {
      this.videoElement.srcObject = null;
      this.videoElement = null;
    }

    this.cleanupDeviceChangeListener();

    this.state = {
      active: false,
      facingMode: this.state.facingMode,
      torchAvailable: false,
      torchEnabled: false,
      videoWidth: 0,
      videoHeight: 0,
    };

    this.notifyStateChange();
  }

  /**
   * Switch to different camera
   */
  async switchCamera(deviceId?: string): Promise<void> {
    if (!this.state.active) {
      throw this.createError('CAMERA_NOT_ACTIVE', 'Camera not started');
    }

    const devices = await this.getDevices();
    let targetDevice: CameraDevice | undefined;

    if (deviceId) {
      targetDevice = devices.find((d) => d.deviceId === deviceId);
    } else {
      // Toggle between front/back
      const currentFacing = this.state.facingMode;
      targetDevice = devices.find((d) => d.facingMode !== currentFacing);
    }

    if (!targetDevice) {
      throw this.createError('CAMERA_NOT_FOUND', 'No suitable camera found');
    }

    await this.start({ cameraFacingMode: targetDevice.facingMode || 'environment' });
  }

  /**
   * Toggle torch (flashlight)
   */
  async setTorch(enabled: boolean): Promise<void> {
    if (!this.state.stream) {
      throw this.createError('CAMERA_NOT_ACTIVE', 'Camera not active');
    }

    const videoTrack = this.state.stream.getVideoTracks()[0];
    if (!videoTrack || !('torch' in videoTrack.getSettings())) {
      throw this.createError('TORCH_UNAVAILABLE', 'Torch not supported on this device');
    }

    try {
      await videoTrack.applyConstraints({ advanced: [{ torch: enabled }] });
      this.state.torchEnabled = enabled;
      this.notifyStateChange();
    } catch (err) {
      throw this.createError('TORCH_FAILED', 'Failed to toggle torch', { originalError: String(err) });
    }
  }

  /**
   * Attach video element for preview
   */
  attachVideoElement(video: HTMLVideoElement): void {
    this.videoElement = video;
    if (this.state.stream) {
      video.srcObject = this.state.stream;
      video.play().catch((err) => {
        console.warn('[CameraManager] Video play failed:', err);
      });
    }

    // Update dimensions when video metadata loads
    video.onloadedmetadata = () => {
      this.state.videoWidth = video.videoWidth;
      this.state.videoHeight = video.videoHeight;
      this.notifyStateChange();
    };
  }

  /**
   * Detach video element
   */
  detachVideoElement(): void {
    if (this.videoElement) {
      this.videoElement.srcObject = null;
      this.videoElement.onloadedmetadata = null;
      this.videoElement = null;
    }
  }

  /**
   * Capture current frame as ImageBitmap
   */
  async captureFrame(): Promise<ImageBitmap> {
    if (!this.videoElement || this.state.videoWidth === 0 || this.state.videoHeight === 0) {
      throw this.createError('VIDEO_NOT_READY', 'Video element not ready for capture');
    }

    const canvas = new OffscreenCanvas(this.state.videoWidth, this.state.videoHeight);
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      throw this.createError('CANVAS_CONTEXT_FAILED', 'Failed to get OffscreenCanvas context');
    }

    ctx.drawImage(this.videoElement, 0, 0);
    return canvas.transferToImageBitmap();
  }

  // ============================================
  // Private Methods
  // ============================================

  private inferFacingMode(label: string): 'environment' | 'user' | undefined {
    const lower = label.toLowerCase();
    if (lower.includes('back') || lower.includes('rear') || lower.includes('environment')) {
      return 'environment';
    }
    if (lower.includes('front') || lower.includes('user') || lower.includes('selfie')) {
      return 'user';
    }
    return undefined;
  }

  private setupDeviceChangeListener(): void {
    this.deviceChangeHandler = () => {
      // Re-enumerate on device change
      this.getDevices().then((devices) => {
        // Check if current device still exists
        if (this.state.currentDevice && !devices.find((d) => d.deviceId === this.state.currentDevice!.deviceId)) {
          // Current device gone - try to switch
          this.switchCamera().catch((err) => {
            console.error('[CameraManager] Auto-switch failed:', err);
          });
        }
      });
    };

    navigator.mediaDevices.addEventListener('devicechange', this.deviceChangeHandler);
  }

  private cleanupDeviceChangeListener(): void {
    if (this.deviceChangeHandler) {
      navigator.mediaDevices.removeEventListener('devicechange', this.deviceChangeHandler);
      this.deviceChangeHandler = null;
    }
  }

  private normalizeCameraError(err: unknown): QRError {
    if (err instanceof QRError) return err;

    const error = err as Error & { name?: string; code?: string; constraint?: string };

    // Handle specific MediaStreamError names
    switch (error.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return this.createError('CAMERA_PERMISSION_DENIED', 'Camera permission denied. Please allow camera access in browser settings.');
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return this.createError('CAMERA_NOT_FOUND', 'No camera found on this device.');
      case 'NotReadableError':
      case 'TrackStartError':
        return this.createError('CAMERA_ALREADY_IN_USE', 'Camera is already in use by another application.');
      case 'OverconstrainedError':
        return this.createError('CAMERA_START_FAILED', 'Camera constraints could not be satisfied.', { constraint: error.constraint });
      case 'AbortError':
        return this.createError('CAMERA_START_FAILED', 'Camera access was aborted.');
      default:
        return this.createError('CAMERA_START_FAILED', `Camera error: ${error.message || 'Unknown error'}`);
    }
  }

  private notifyStateChange(): void {
    const stateCopy = { ...this.state };
    this.onStateChangeCallbacks.forEach((cb) => {
      try {
        cb(stateCopy);
      } catch (err) {
        console.error('[CameraManager] State change callback error:', err);
      }
    });
  }

  private createError(code: QRErrorCode, message: string, details?: Record<string, unknown>): QRError {
    return new QRError(message, code, details);
  }
}

// ============================================
// Singleton Instance (for extension-wide use)
// ============================================

let cameraManagerInstance: CameraManager | null = null;

export function getCameraManager(): CameraManager {
  if (!cameraManagerInstance) {
    cameraManagerInstance = new CameraManager();
  }
  return cameraManagerInstance;
}

export function resetCameraManager(): void {
  if (cameraManagerInstance) {
    cameraManagerInstance.stop().catch(console.error);
    cameraManagerInstance = null;
  }
}