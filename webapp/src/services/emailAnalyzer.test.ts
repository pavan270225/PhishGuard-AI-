import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EmailAnalyzerService } from './emailAnalyzer';

describe('EmailAnalyzerService', () => {
  let service: EmailAnalyzerService;

  beforeEach(() => {
    service = new EmailAnalyzerService();
    vi.clearAllMocks();
  });

  it('should initialize', () => {
    expect(service).toBeInstanceOf(EmailAnalyzerService);
  });

  it('should analyze email screenshot', async () => {
    const mockResponse = {
      id: 'test-1',
      timestamp: Date.now(),
      imageWidth: 800,
      imageHeight: 600,
      ocrResults: [],
      logoDetections: [],
      urlExtractions: [],
      urgencyCues: [],
      overallVerdict: 'safe',
      riskScore: 0,
      summary: 'No threats detected',
      annotatedImageBase64: 'base64string',
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(mockResponse),
      blob: () => Promise.resolve(new Blob(['test'], { type: 'image/png' })),
    });

    const file = new File(['fake image data'], 'test.png', { type: 'image/png' });
    const result = await service.analyzeImage(file);

    expect(result).toEqual(mockResponse);
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/email-analyzer/analyze',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('should handle analysis error', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: () => Promise.resolve({ message: 'Analysis failed' }),
    });

    const file = new File(['fake'], 'test.png', { type: 'image/png' });
    await expect(service.analyzeImage(file)).rejects.toThrow('Analysis failed');
  });

  it('should analyze base64 image', async () => {
    const mockResponse = {
      id: 'test-1',
      timestamp: Date.now(),
      imageWidth: 800,
      imageHeight: 600,
      ocrResults: [],
      logoDetections: [],
      urlExtractions: [],
      urgencyCues: [],
      overallVerdict: 'safe',
      riskScore: 0,
      summary: 'No threats detected',
      annotatedImageBase64: 'base64string',
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(mockResponse),
    });

    const result = await service.analyzeImageBase64('data:image/png;base64,fake');
    expect(result).toEqual(mockResponse);
  });

  it('should check health', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ status: 'healthy', service: 'email-analyzer' }),
    });

    const result = await fetch('/api/email-analyzer/health').then(r => r.json());
    expect(result.status).toBe('healthy');
  });
});