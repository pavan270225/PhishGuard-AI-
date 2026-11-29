import { describe, it, expect, vi } from 'vitest';
import { QRHeuristics } from './qr-heuristics';

describe('QRHeuristics', () => {
  const heuristics = new QRHeuristics();

  beforeEach(() => {
    vi.clearAllMocks();
    // Mock fetch for redirect following
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      url: 'https://example.com',
      headers: new Headers(),
      status: 200,
    });
  });

  it('should detect URL shortener', async () => {
    const result = await heuristics.analyze('https://bit.ly/suspicious-link');
    const shortenerFlag = result.flags.find(f => f.type === 'url_shortener');
    expect(shortenerFlag).toBeDefined();
    expect(shortenerFlag?.severity).toBe('high');
  });

  it('should detect IP literal', async () => {
    const result = await heuristics.analyze('http://192.168.1.1/login');
    const ipFlag = result.flags.find(f => f.type === 'ip_literal');
    expect(ipFlag).toBeDefined();
    expect(ipFlag?.severity).toBe('high');
  });

  it('should detect suspicious TLD', async () => {
    const result = await heuristics.analyze('https://phishing-site.xyz');
    const tldFlag = result.flags.find(f => f.type === 'suspicious_tld');
    expect(tldFlag).toBeDefined();
    expect(tldFlag?.severity).toBe('medium');
  });

  it('should detect brand impersonation in subdomain', async () => {
    const result = await heuristics.analyze('https://paypal.fake-site.com');
    const brandFlag = result.flags.find(f => f.type === 'brand_impersonation');
    expect(brandFlag).toBeDefined();
    expect(brandFlag?.severity).toBe('high');
  });

  it('should detect brand impersonation in path', async () => {
    const result = await heuristics.analyze('https://example.com/paypal/login');
    const brandFlag = result.flags.find(f => f.type === 'brand_impersonation');
    expect(brandFlag).toBeDefined();
    expect(brandFlag?.severity).toBe('medium');
  });

  it('should detect excessive subdomains', async () => {
    const result = await heuristics.analyze('https://a.b.c.d.e.f.g.example.com');
    const subdomainFlag = result.flags.find(f => f.type === 'excessive_subdomains');
    expect(subdomainFlag).toBeDefined();
    expect(subdomainFlag?.severity).toBe('medium');
  });

  it('should detect unusual port', async () => {
    const result = await heuristics.analyze('https://example.com:8081/path');
    const portFlag = result.flags.find(f => f.type === 'unusual_port');
    expect(portFlag).toBeDefined();
    expect(portFlag?.severity).toBe('low');
  });

  it('should return safe verdict for clean URL', async () => {
    const result = await heuristics.analyze('https://github.com/user/repo');
    expect(result.verdict).toBe('safe');
    expect(result.riskScore).toBeLessThan(30);
  });

  it('should return suspicious verdict for risky URL', async () => {
    const result = await heuristics.analyze('https://bit.ly/phish');
    expect(result.verdict).toBe('suspicious');
    expect(result.riskScore).toBeGreaterThanOrEqual(40);
  });

  it('should return phishing verdict for highly suspicious URL', async () => {
    // IP literal (high=35) + suspicious TLD (medium=15) + brand in path (medium=15) = 65
    // Need more: add shortener (high=35) = 100
    const result = await heuristics.analyze('https://bit.ly/192.168.1.1/paypal-login.xyz');
    expect(result.verdict).toBe('phishing');
    expect(result.riskScore).toBeGreaterThanOrEqual(70);
  });
});