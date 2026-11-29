/**
 * PhishGuard AI - Email Analyzer Types
 * TypeScript interfaces for email screenshot analysis
 */

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
  className: string;
  classId: number;
}

export interface OCRResult {
  text: string;
  confidence: number;
  bbox: BoundingBox;
  words: OCRWord[];
}

export interface OCRWord {
  text: string;
  confidence: number;
  bbox: BoundingBox;
}

export interface LogoDetection {
  bbox: BoundingBox;
  brandName: string;
  similarityScore: number;
  isOfficial: boolean;
  referenceImage?: string;
}

export interface URLExtraction {
  url: string;
  bbox: BoundingBox;
  context: string;
  heuristicFlags: HeuristicFlag[];
}

export interface HeuristicFlag {
  type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  evidence: string;
}

export interface UrgencyCue {
  text: string;
  bbox: BoundingBox;
  type: 'urgency' | 'threat' | 'reward' | 'authority' | 'scarcity';
  confidence: number;
}

export interface EmailAnalysisResult {
  id: string;
  timestamp: number;
  imageWidth: number;
  imageHeight: number;
  ocrResults: OCRResult[];
  logoDetections: LogoDetection[];
  urlExtractions: URLExtraction[];
  urgencyCues: UrgencyCue[];
  overallVerdict: 'safe' | 'suspicious' | 'phishing';
  riskScore: number;
  summary: string;
  annotatedImageUrl?: string;
}

export interface EmailAnalyzerConfig {
  ocrLanguage: string;
  confidenceThreshold: number;
  logoConfidenceThreshold: number;
  similarityThreshold: number;
  enableVisualSimilarity: boolean;
}

export const DEFAULT_CONFIG: EmailAnalyzerConfig = {
  ocrLanguage: 'eng',
  confidenceThreshold: 0.5,
  logoConfidenceThreshold: 0.3,
  similarityThreshold: 0.85,
  enableVisualSimilarity: true,
};

export interface AnalysisProgress {
  stage: 'upload' | 'ocr' | 'logo_detection' | 'url_extraction' | 'heuristics' | 'visual_similarity' | 'complete' | 'error';
  progress: number;
  message: string;
}