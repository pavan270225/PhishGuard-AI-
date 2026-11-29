/**
 * PhishGuard AI - QR Heuristics Engine
 * Analyzes decoded QR payloads for suspicious patterns
 */

import type { QRHeuristicResult, HeuristicFlag, HeuristicType, QRError, QRErrorCode } from './types';
import shortenersData from './shorteners.json';

// ============================================
// Types & Interfaces
// ============================================

interface ShortenerList {
  known_shorteners: string[];
  suspicious_tlds: string[];
  brand_keywords: string[];
}

interface RedirectChainResult {
  finalUrl: string;
  chain: string[];
  loopDetected: boolean;
  hopCount: number;
}

interface EntropyResult {
  entropy: number;
  isHigh: boolean;
}

// ============================================
// Heuristics Engine Class
// ============================================

export class QRHeuristics {
  private shorteners: Set<string>;
  private suspiciousTlds: Set<string>;
  private brandKeywords: Set<string>;
  private redirectCache: Map<string, RedirectChainResult> = new Map();
  private dynamicQRCache: Map<string, { payload: string; timestamp: number }[]> = new Map();

  constructor() {
    const data = shortenersData as ShortenerList;
    this.shorteners = new Set(data.known_shorteners.map((s) => s.toLowerCase()));
    this.suspiciousTlds = new Set(data.suspicious_tlds.map((s) => s.toLowerCase()));
    this.brandKeywords = new Set(data.brand_keywords.map((s) => s.toLowerCase()));
  }

  // ============================================
  // Public API
  // ============================================

  /**
   * Main analysis entry point
   */
  async analyze(rawText: string, sessionId?: string): Promise<QRHeuristicResult> {
    const flags: HeuristicFlag[] = [];

    // 1. Basic URL validation
    const url = this.normalizeUrl(rawText);
    if (!url) {
      flags.push(this.createFlag('data_uri_scheme', 'critical', 'Non-HTTP scheme detected', rawText));
      return this.buildResult(flags);
    }

    // 2. Run all heuristic checks in parallel
    const [
      shortenerFlags,
      redirectFlags,
      dynamicFlags,
      structuralFlags,
      brandFlags,
      entropyFlags,
    ] = await Promise.all([
      this.checkShortener(url),
      this.checkRedirectChain(url),
      this.checkDynamicQR(rawText, sessionId),
      this.checkStructuralAnomalies(url),
      this.checkBrandImpersonation(url),
      this.checkEntropy(url),
    ]);

    flags.push(...shortenerFlags, ...redirectFlags, ...dynamicFlags, ...structuralFlags, ...brandFlags, ...entropyFlags);

    return this.buildResult(flags);
  }

  /**
   * Check if URL uses known shortener
   */
  private async checkShortener(url: string): Promise<HeuristicFlag[]> {
    const flags: HeuristicFlag[] = [];
    const hostname = new URL(url).hostname.toLowerCase();

    // Direct shortener match
    if (this.shorteners.has(hostname)) {
      flags.push(
        this.createFlag(
          'url_shortener',
          'high',
          `URL uses known shortener: ${hostname}`,
          hostname,
          { shortener: hostname, originalUrl: url }
        )
      );

      // Try to resolve
      try {
        const resolved = await this.resolveShortener(url);
        if (resolved && resolved !== url) {
          flags.push(
            this.createFlag(
              'url_shortener',
              'medium',
              `Shortener resolves to: ${new URL(resolved).hostname}`,
              resolved,
              { resolvedUrl: resolved }
            )
          );
        }
      } catch {
        // Ignore resolution errors
      }
    }

    // Check for custom shortener patterns (e.g., brand.short.ly)
    const parts = hostname.split('.');
    if (parts.length >= 3) {
      const potentialShortener = parts.slice(-2).join('.');
      if (this.shorteners.has(potentialShortener)) {
        flags.push(
          this.createFlag(
            'url_shortener',
            'medium',
            `Subdomain uses shortener domain: ${potentialShortener}`,
            potentialShortener
          )
        );
      }
    }

    return flags;
  }

  /**
   * Follow redirect chain
   */
  private async checkRedirectChain(url: string): Promise<HeuristicFlag[]> {
    const flags: HeuristicFlag[] = [];

    try {
      const result = await this.followRedirects(url);

      if (result.loopDetected) {
        flags.push(
          this.createFlag(
            'redirect_chain',
            'critical',
            'Redirect loop detected',
            url,
            { chain: result.chain, loopDetected: true }
          )
        );
      }

      if (result.hopCount > 5) {
        flags.push(
          this.createFlag(
            'redirect_chain',
            'high',
            `Excessive redirects (${result.hopCount} hops)`,
            url,
            { chain: result.chain, hopCount: result.hopCount }
          )
        );
      } else if (result.hopCount > 2) {
        flags.push(
          this.createFlag(
            'redirect_chain',
            'medium',
            `Multiple redirects (${result.hopCount} hops)`,
            url,
            { chain: result.chain, hopCount: result.hopCount }
          )
        );
      }

      // Check if final destination is suspicious
      if (result.finalUrl !== url) {
        const finalFlags = await this.checkStructuralAnomalies(result.finalUrl);
        flags.push(...finalFlags.map((f) => ({ ...f, details: { ...f.details, originalUrl: url, finalUrl: result.finalUrl } })));
      }
    } catch (err) {
      flags.push(
        this.createFlag(
          'redirect_chain',
          'low',
          'Could not analyze redirect chain',
          url,
          { error: String(err) }
        )
      );
    }

    return flags;
  }

  /**
   * Check for dynamic QR (changing payload)
   */
  private checkDynamicQR(rawText: string, sessionId?: string): HeuristicFlag[] {
    const flags: HeuristicFlag[] = [];

    if (!sessionId) return flags;

    const history = this.dynamicQRCache.get(sessionId) || [];
    const now = Date.now();

    // Clean old entries (> 5 minutes)
    const recent = history.filter((h) => now - h.timestamp < 5 * 60 * 1000);

    if (recent.length > 0) {
      const uniquePayloads = new Set(recent.map((h) => h.payload));
      if (uniquePayloads.size > 1) {
        flags.push(
          this.createFlag(
            'dynamic_qr',
            'critical',
            `Dynamic QR detected: ${uniquePayloads.size} different payloads in session`,
            rawText,
            { payloadCount: uniquePayloads.size, payloads: Array.from(uniquePayloads) }
          )
        );
      }
    }

    recent.push({ payload: rawText, timestamp: now });
    this.dynamicQRCache.set(sessionId, recent.slice(-20)); // Keep last 20

    return flags;
  }

  /**
   * Check structural URL anomalies
   */
  private checkStructuralAnomalies(url: string): HeuristicFlag[] {
    const flags: HeuristicFlag[] = [];
    let parsed: URL;

    try {
      parsed = new URL(url);
    } catch {
      return flags;
    }

    const hostname = parsed.hostname.toLowerCase();

    // IP literal
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
      flags.push(
        this.createFlag(
          'ip_literal',
          'high',
          'URL uses IP address instead of domain',
          hostname,
          { ip: hostname }
        )
      );
    }

    // Suspicious TLD
    const tld = hostname.split('.').pop() || '';
    if (this.suspiciousTlds.has(tld)) {
      flags.push(
        this.createFlag(
          'suspicious_tld',
          'medium',
          `Suspicious TLD: .${tld}`,
          `.${tld}`,
          { tld }
        )
      );
    }

    // Excessive subdomains
    const subdomainCount = hostname.split('.').length - 2; // Exclude domain + TLD
    if (subdomainCount > 4) {
      flags.push(
        this.createFlag(
          'excessive_subdomains',
          'medium',
          `Excessive subdomains (${subdomainCount})`,
          hostname,
          { subdomainCount }
        )
      );
    }

    // Unusual port
    if (parsed.port && !['80', '443', '8080', '8443'].includes(parsed.port)) {
      flags.push(
        this.createFlag(
          'unusual_port',
          'low',
          `Non-standard port: ${parsed.port}`,
          `:${parsed.port}`,
          { port: parsed.port }
        )
      );
    }

    // Data URI scheme
    if (parsed.protocol === 'data:') {
      flags.push(
        this.createFlag(
          'data_uri_scheme',
          'critical',
          'Data URI scheme detected',
          url,
          { scheme: 'data:' }
        )
      );
    }

    // Homograph attack (basic check for mixed scripts)
    if (this.hasMixedScripts(hostname)) {
      flags.push(
        this.createFlag(
          'homograph_attack',
          'high',
          'Possible homograph attack (mixed scripts)',
          hostname,
          { hostname }
        )
      );
    }

    return flags;
  }

  /**
   * Check for brand impersonation
   */
  private checkBrandImpersonation(url: string): HeuristicFlag[] {
    const flags: HeuristicFlag[] = [];
    let parsed: URL;

    try {
      parsed = new URL(url);
    } catch {
      return flags;
    }

    const hostname = parsed.hostname.toLowerCase();
    const fullUrl = url.toLowerCase();

    for (const brand of this.brandKeywords) {
      // Check subdomain
      if (hostname.includes(brand + '.') || hostname.endsWith('.' + brand)) {
        // But not the official domain
        if (!this.isOfficialDomain(hostname, brand)) {
          flags.push(
            this.createFlag(
              'brand_impersonation',
              'high',
              `Brand keyword in subdomain: ${brand}`,
              brand,
              { brand, location: 'subdomain', hostname }
            )
          );
        }
      }

      // Check path
      if (parsed.pathname.includes(brand)) {
        flags.push(
          this.createFlag(
            'brand_impersonation',
            'medium',
            `Brand keyword in path: ${brand}`,
            brand,
            { brand, location: 'path', pathname: parsed.pathname }
          )
        );
      }

      // Check query params
      if (parsed.search.includes(brand)) {
        flags.push(
          this.createFlag(
            'brand_impersonation',
            'low',
            `Brand keyword in query: ${brand}`,
            brand,
            { brand, location: 'query', search: parsed.search }
          )
        );
      }
    }

    return flags;
  }

  /**
   * Check URL entropy
   */
  private checkEntropy(url: string): HeuristicFlag[] {
    const flags: HeuristicFlag[] = [];
    const { entropy, isHigh } = this.calculateEntropy(url);

    if (isHigh) {
      flags.push(
        this.createFlag(
          'high_entropy',
          'medium',
          `High URL entropy (${entropy.toFixed(2)})`,
          url,
          { entropy }
        )
      );
    }

    return flags;
  }

  // ============================================
  // Helper Methods
  // ============================================

  private normalizeUrl(text: string): string | null {
    text = text.trim();

    // Handle data: URIs
    if (text.startsWith('data:')) {
      return text;
    }

    // Add protocol if missing
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
      text = 'https://' + text;
    }

    try {
      new URL(text);
      return text;
    } catch {
      return null;
    }
  }

  private async resolveShortener(url: string): Promise<string | null> {
    try {
      const response = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(5000) });
      return response.url;
    } catch {
      return null;
    }
  }

  private async followRedirects(url: string, maxHops: number = 10): Promise<RedirectChainResult> {
    const cacheKey = url;
    if (this.redirectCache.has(cacheKey)) {
      return this.redirectCache.get(cacheKey)!;
    }

    const chain: string[] = [url];
    const visited = new Set<string>([url]);
    let currentUrl = url;
    let loopDetected = false;

    for (let i = 0; i < maxHops; i++) {
      try {
        const response = await fetch(currentUrl, {
          method: 'HEAD',
          redirect: 'manual', // Don't auto-follow
          signal: AbortSignal.timeout(5000),
        });

        const location = response.headers.get('location');
        if (!location || response.status < 300 || response.status >= 400) {
          break;
        }

        const nextUrl = new URL(location, currentUrl).href;

        if (visited.has(nextUrl)) {
          loopDetected = true;
          break;
        }

        chain.push(nextUrl);
        visited.add(nextUrl);
        currentUrl = nextUrl;
      } catch {
        break;
      }
    }

    const result: RedirectChainResult = {
      finalUrl: currentUrl,
      chain,
      loopDetected,
      hopCount: chain.length - 1,
    };

    this.redirectCache.set(cacheKey, result);
    return result;
  }

  private calculateEntropy(str: string): EntropyResult {
    const freq = new Map<string, number>();
    for (const char of str) {
      freq.set(char, (freq.get(char) || 0) + 1);
    }

    let entropy = 0;
    const len = str.length;
    for (const count of freq.values()) {
      const p = count / len;
      entropy -= p * Math.log2(p);
    }

    // High entropy threshold (tunable)
    return { entropy, isHigh: entropy > 4.0 };
  }

  private hasMixedScripts(str: string): boolean {
    const scripts = new Set<string>();
    for (const char of str) {
      const code = char.codePointAt(0);
      if (!code) continue;

      if (code <= 0x007f) scripts.add('latin');
      else if (code >= 0x0400 && code <= 0x04ff) scripts.add('cyrillic');
      else if (code >= 0x0370 && code <= 0x03ff) scripts.add('greek');
      else if (code >= 0x4e00 && code <= 0x9fff) scripts.add('cjk');
      else if (code >= 0x0600 && code <= 0x06ff) scripts.add('arabic');
      else if (code >= 0x0900 && code <= 0x097f) scripts.add('devanagari');
      else scripts.add('other');
    }
    return scripts.size > 1;
  }

  private isOfficialDomain(hostname: string, brand: string): boolean {
    const officialDomains: Record<string, string[]> = {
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

    const official = officialDomains[brand] || [];
    return official.some((d) => hostname === d || hostname.endsWith('.' + d));
  }

  private buildResult(flags: HeuristicFlag[]): QRHeuristicResult {
    // Calculate risk score
    const severityWeights = { low: 5, medium: 15, high: 35, critical: 60 };
    let riskScore = 0;

    for (const flag of flags) {
      riskScore += severityWeights[flag.severity] || 0;
    }

    riskScore = Math.min(100, riskScore);

    // Determine verdict
    let verdict: 'safe' | 'suspicious' | 'phishing' = 'safe';
    if (riskScore >= 70) verdict = 'phishing';
    else if (riskScore >= 30) verdict = 'suspicious';

    // Generate summary
    const criticalCount = flags.filter((f) => f.severity === 'critical').length;
    const highCount = flags.filter((f) => f.severity === 'high').length;

    let summary = '';
    if (criticalCount > 0) {
      summary = `${criticalCount} critical issue${criticalCount > 1 ? 's' : ''} detected`;
    } else if (highCount > 0) {
      summary = `${highCount} high-risk issue${highCount > 1 ? 's' : ''} detected`;
    } else if (flags.length > 0) {
      summary = `${flags.length} suspicious indicator${flags.length > 1 ? 's' : ''} found`;
    } else {
      summary = 'No suspicious indicators detected';
    }

    return {
      flags,
      riskScore,
      verdict,
      summary,
    };
  }

  private createFlag(
    type: HeuristicType,
    severity: HeuristicFlag['severity'],
    message: string,
    evidence: string,
    details?: Record<string, unknown>
  ): HeuristicFlag {
    return { type, severity, message, evidence, details };
  }
}

// ============================================
// Singleton
// ============================================

let heuristicsInstance: QRHeuristics | null = null;

export function getQRHeuristics(): QRHeuristics {
  if (!heuristicsInstance) {
    heuristicsInstance = new QRHeuristics();
  }
  return heuristicsInstance;
}