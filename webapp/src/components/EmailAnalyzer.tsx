/**
 * PhishGuard AI - Email Analyzer Component
 * React component for email screenshot analysis UI
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { EmailAnalyzerService, analyzeTextHeuristics, createAnnotatedCanvas, downloadCanvas } from '../services/emailAnalyzer';
import type { EmailAnalysisResult, AnalysisProgress, HeuristicFlag } from '../types/email-analyzer';

interface EmailAnalyzerProps {
  onAnalysisComplete?: (result: EmailAnalysisResult) => void;
}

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

const STAGE_LABELS: Record<string, string> = {
  upload: 'Uploading image...',
  ocr: 'Extracting text (OCR)...',
  logo_detection: 'Detecting logos...',
  url_extraction: 'Extracting URLs...',
  heuristics: 'Analyzing threats...',
  visual_similarity: 'Comparing with known brands...',
  complete: 'Analysis complete!',
  error: 'Analysis failed',
};

export const EmailAnalyzer: React.FC<EmailAnalyzerProps> = ({ onAnalysisComplete }) => {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [result, setResult] = useState<EmailAnalysisResult | null>(null);
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'result' | 'annotated' | 'flags' | 'raw'>('result');
  const [showOriginal, setShowOriginal] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const serviceRef = useRef(new EmailAnalyzerService());

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile && selectedFile.type.startsWith('image/')) {
      setFile(selectedFile);
      setPreviewUrl(URL.createObjectURL(selectedFile));
      setResult(null);
      setError(null);
      setActiveTab('result');
    }
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile && droppedFile.type.startsWith('image/')) {
      setFile(droppedFile);
      setPreviewUrl(URL.createObjectURL(droppedFile));
      setResult(null);
      setError(null);
      setActiveTab('result');
    }
  }, []);

  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    const items = e.clipboardData.items;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          setFile(blob);
          setPreviewUrl(URL.createObjectURL(blob));
          setResult(null);
          setError(null);
          setActiveTab('result');
        }
        break;
      }
    }
  }, []);

  const handleAnalyze = useCallback(async () => {
    if (!file || isAnalyzing) return;

    setIsAnalyzing(true);
    setError(null);
    setResult(null);

    try {
      const analysisResult = await serviceRef.current.analyzeImage(file, (p) => {
        setProgress(p);
      });
      setResult(analysisResult);
      setActiveTab('result');
      onAnalysisComplete?.(analysisResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setIsAnalyzing(false);
      setProgress(null);
    }
  }, [file, isAnalyzing, onAnalysisComplete]);

  const handleCancel = useCallback(() => {
    serviceRef.current.cancel();
    setIsAnalyzing(false);
    setProgress(null);
  }, []);

  const handleDownload = useCallback(() => {
    if (canvasRef.current) {
      downloadCanvas(canvasRef.current, `phishguard-analysis-${Date.now()}.png`);
    }
  }, []);

  const handleNewAnalysis = useCallback(() => {
    setFile(null);
    setPreviewUrl(null);
    setResult(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  useEffect(() => {
    if (result && imageRef.current && canvasRef.current) {
      const annotated = createAnnotatedCanvas(imageRef.current, result);
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) {
        canvasRef.current.width = annotated.width;
        canvasRef.current.height = annotated.height;
        ctx.drawImage(annotated, 0, 0);
      }
    }
  }, [result, showOriginal]);

  const getSeverityColor = (severity: string) => SEVERITY_COLORS[severity as keyof typeof SEVERITY_COLORS] || '#6b7280';

  const getVerdictColor = (verdict: string) => VERDICT_COLORS[verdict as keyof typeof VERDICT_COLORS] || '#6b7280';

  if (!file) {
    return (
      <div className="email-analyzer">
        <div className="upload-zone" onDragOver={handleDragOver} onDrop={handleDrop} onClick={() => fileInputRef.current?.click()}>
          <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileSelect} hidden />
          <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ color: '#9ca3af', marginBottom: '16px' }}>
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 10l-5 5-5-5M12 15V3" />
          </svg>
          <h3 style={{ marginBottom: '8px', color: '#374151' }}>Upload Email Screenshot</h3>
          <p style={{ color: '#6b7280', marginBottom: '4px' }}>Drag & drop, click, or paste (Ctrl+V)</p>
          <p style={{ color: '#9ca3af', fontSize: '12px' }}>Supports PNG, JPG, WebP • Max 10MB</p>
        </div>
      </div>
    );
  }

  return (
    <div className="email-analyzer" onPaste={handlePaste}>
      {(isAnalyzing || progress) && (
        <div className="progress-container" style={{ marginBottom: '20px' }}>
          <div className="progress-bar" style={{ background: '#e5e7eb', borderRadius: '8px', height: '8px', overflow: 'hidden' }}>
            <div
              className="progress-fill"
              style={{
                background: progress?.stage === 'error' ? '#ef4444' : '#3b82f6',
                height: '100%',
                width: `${progress?.progress || 0}%`,
                transition: 'width 0.3s ease',
              }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', fontSize: '12px', color: '#6b7280' }}>
            <span>{progress ? STAGE_LABELS[progress.stage] : 'Ready'}</span>
            <span>{progress ? `${progress.progress}%` : ''}</span>
          </div>
        </div>
      )}

      {error && (
        <div className="error-banner" style={{ background: '#fee2e2', border: '1px solid #fecaca', color: '#dc2626', padding: '12px', borderRadius: '8px', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{error}</span>
          <button onClick={handleNewAnalysis} style={{ background: 'none', border: 'none', color: '#dc2626', textDecoration: 'underline', cursor: 'pointer' }}>Try again</button>
        </div>
      )}

      {result && (
        <div className="result-tabs" style={{ marginBottom: '16px', borderBottom: '1px solid #e5e7eb' }}>
          <button className={activeTab === 'result' ? 'active' : ''} onClick={() => setActiveTab('result')} style={tabStyle(activeTab === 'result')}>Result</button>
          <button className={activeTab === 'annotated' ? 'active' : ''} onClick={() => setActiveTab('annotated')} style={tabStyle(activeTab === 'annotated')}>Annotated</button>
          <button className={activeTab === 'flags' ? 'active' : ''} onClick={() => setActiveTab('flags')} style={tabStyle(activeTab === 'flags')}>Flags ({result.urlExtractions.reduce((a, u) => a + u.heuristicFlags.length, 0) + result.urgencyCues.length})</button>
          <button className={activeTab === 'raw' ? 'active' : ''} onClick={() => setActiveTab('raw')} style={tabStyle(activeTab === 'raw')}>Raw Text</button>
        </div>
      )}

      <div className="content-panels">
        {result && activeTab === 'result' && (
          <div className="verdict-panel" style={{ marginBottom: '20px', padding: '16px', borderRadius: '12px', background: `${getVerdictColor(result.overallVerdict)}15`, border: `1px solid ${getVerdictColor(result.overallVerdict)}40` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
              <div style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                background: getVerdictColor(result.overallVerdict),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'white',
                fontSize: '20px',
                fontWeight: 'bold',
              }}>
                {result.overallVerdict === 'safe' ? '✓' : result.overallVerdict === 'suspicious' ? '⚠' : '🛑'}
              </div>
              <div>
                <h3 style={{ margin: 0, color: getVerdictColor(result.overallVerdict), textTransform: 'capitalize' }}>
                  {result.overallVerdict}
                </h3>
                <p style={{ margin: '4px 0 0', color: '#6b7280' }}>Risk Score: {result.riskScore}%</p>
              </div>
            </div>
            <p style={{ margin: 0, color: '#374151' }}>{result.summary}</p>
          </div>
        )}

        {result && activeTab === 'annotated' && (
          <div className="annotated-panel" style={{ marginBottom: '20px' }}>
            <div style={{ position: 'relative', display: 'inline-block' }}>
              <canvas ref={canvasRef} style={{ maxWidth: '100%', borderRadius: '8px', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }} />
              <img ref={imageRef} src={previewUrl!} alt="Original" style={{ display: 'none' }} />
              <label style={{ position: 'absolute', bottom: '12px', right: '12px', background: 'rgba(0,0,0,0.7)', color: 'white', padding: '4px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input type="checkbox" checked={showOriginal} onChange={(e) => setShowOriginal(e.target.checked)} />
                Show Original
              </label>
            </div>
            <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
              <button onClick={handleDownload} style={buttonStyle('secondary')}>Download Annotated</button>
              <button onClick={handleNewAnalysis} style={buttonStyle('secondary')}>New Analysis</button>
            </div>
          </div>
        )}

        {result && activeTab === 'flags' && (
          <div className="flags-panel">
            <h4 style={{ marginBottom: '12px', color: '#374151' }}>Detected Threat Indicators</h4>
            {(() => {
              const allFlags: (HeuristicFlag & { source: string })[] = [];

              result.urlExtractions.forEach((ext) => {
                ext.heuristicFlags.forEach((flag) => allFlags.push({ ...flag, source: `URL: ${ext.url.slice(0, 50)}...` }));
              });

              result.urgencyCues.forEach((cue) => allFlags.push({
                type: `urgency_${cue.type}`,
                severity: cue.type === 'threat' ? 'critical' : cue.type === 'urgency' ? 'high' : 'medium',
                message: `${cue.type.charAt(0).toUpperCase() + cue.type.slice(1)} language: "${cue.text}"`,
                evidence: cue.text,
                source: 'Text analysis',
              }));

              if (allFlags.length === 0) {
                return <p style={{ color: '#22c55e', textAlign: 'center', padding: '24px' }}>No threat indicators detected ✓</p>;
              }

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {allFlags.sort((a, b) => {
                    const severityOrder = { critical: 4, high: 3, medium: 2, low: 1 };
                    return (severityOrder[b.severity as keyof typeof severityOrder] || 0) - (severityOrder[a.severity as keyof typeof severityOrder] || 0);
                  }).map((flag, idx) => (
                    <div key={idx} style={{ borderLeft: `4px solid ${getSeverityColor(flag.severity)}`, background: '#f9fafb', padding: '12px', borderRadius: '0 8px 8px 0' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <span style={{ fontWeight: 600, color: '#374151' }}>{flag.message}</span>
                        <span style={{ background: getSeverityColor(flag.severity), color: 'white', padding: '2px 8px', borderRadius: '9999px', fontSize: '10px', fontWeight: 600, textTransform: 'uppercase' }}>{flag.severity}</span>
                      </div>
                      <p style={{ margin: 0, fontSize: '12px', color: '#6b7280', fontFamily: 'monospace' }}>{flag.evidence}</p>
                      <p style={{ margin: '4px 0 0', fontSize: '11px', color: '#9ca3af' }}>Source: {flag.source}</p>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        )}

        {result && activeTab === 'raw' && (
          <div className="raw-panel">
            <h4 style={{ marginBottom: '12px', color: '#374151' }}>Extracted Text (OCR)</h4>
            <div style={{ background: '#1f2937', color: '#e5e7eb', padding: '16px', borderRadius: '8px', fontFamily: 'monospace', fontSize: '12px', whiteSpace: 'pre-wrap', maxHeight: '400px', overflow: 'auto' }}>
              {result.ocrResults.map((ocr, i) => (
                <div key={i} style={{ marginBottom: '16px' }}>
                  <div style={{ color: '#9ca3af', marginBottom: '4px', fontSize: '11px' }}>Block {i + 1} (confidence: {(ocr.confidence * 100).toFixed(1)}%)</div>
                  <div>{ocr.text}</div>
                </div>
              )).join('') || 'No text extracted'}
            </div>
            {result.logoDetections.length > 0 && (
              <div style={{ marginTop: '20px' }}>
                <h4 style={{ marginBottom: '12px', color: '#374151' }}>Detected Logos</h4>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                  {result.logoDetections.map((logo, i) => (
                    <div key={i} style={{ border: `2px solid ${logo.isOfficial ? '#22c55e' : '#ef4444'}`, borderRadius: '8px', padding: '12px', minWidth: '200px' }}>
                      <div style={{ fontWeight: 600, color: logo.isOfficial ? '#22c55e' : '#ef4444' }}>{logo.brandName}</div>
                      <div style={{ fontSize: '12px', color: '#6b7280' }}>Similarity: {(logo.similarityScore * 100).toFixed(1)}%</div>
                      <div style={{ fontSize: '12px', color: '#6b7280' }}>{logo.isOfficial ? '✓ Official domain' : '⚠ Suspicious'}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {(!result || activeTab !== 'annotated') && (
          <div style={{ display: 'flex', gap: '12px', marginTop: '20px', justifyContent: 'center' }}>
            <button onClick={handleAnalyze} disabled={isAnalyzing || !file} style={buttonStyle('primary', isAnalyzing || !file)}>
              {isAnalyzing ? 'Analyzing...' : 'Analyze Email'}
            </button>
            {isAnalyzing && <button onClick={handleCancel} style={buttonStyle('danger')}>Cancel</button>}
            {!isAnalyzing && result && <button onClick={handleNewAnalysis} style={buttonStyle('secondary')}>New Analysis</button>}
          </div>
        )}
      </div>
    </div>
  );
};

function tabStyle(active: boolean) {
  return {
    padding: '10px 16px',
    border: 'none',
    background: 'transparent',
    color: active ? '#3b82f6' : '#6b7280',
    fontWeight: active ? 600 : 500,
    fontSize: '13px',
    cursor: 'pointer',
    borderBottom: `2px solid ${active ? '#3b82f6' : 'transparent'}`,
    transition: 'all 0.2s',
  };
}

function buttonStyle(variant: 'primary' | 'secondary' | 'danger', disabled = false) {
  const styles: Record<string, React.CSSProperties> = {
    primary: { background: '#3b82f6', color: 'white' },
    secondary: { background: '#e5e7eb', color: '#374151' },
    danger: { background: '#fee2e2', color: '#dc2626' },
  };
  return {
    ...styles[variant],
    padding: '12px 24px',
    borderRadius: '8px',
    fontSize: '13px',
    fontWeight: 500,
    border: 'none',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.5 : 1,
    transition: 'all 0.2s',
  };
}

export default EmailAnalyzer;