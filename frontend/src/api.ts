/// <reference types="vite/client" />

import axios, { AxiosError } from "axios";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8000";

export const api = axios.create({
  baseURL: API_BASE,
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("pg_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export interface User {
  id: number;
  username: string;
  email: string;
  role: string;
  is_active: boolean;
}

export interface RegisterData {
  username: string;
  email: string;
  password: string;
  role?: string;
}

export interface LoginData {
  username: string;
  password: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

export interface QRAnalysisRequest {
  image_url?: string;
  decoded_url?: string;
}

export interface QRAnalysisResponse {
  decoded_url: string | null;
  verdict: string;
  risk_score: number;
  qr_heuristics: Record<string, any>;
}

export interface EmailAnalysisRequest {
  image_url?: string;
  text?: string;
}

export interface EmailAnalysisResponse {
  extracted_text: string;
  detected_urls: string[];
  detected_logos: Array<{ name: string; confidence: number }>;
  verdict: string;
  risk_score: number;
  urgency_indicators: string[];
}

export interface DetectionResponse {
  id: number;
  url: string | null;
  module: string;
  verdict: string;
  risk_score: number;
  confidence: number;
  created_at: string;
}

export async function register(data: RegisterData): Promise<User> {
  const res = await api.post("/api/auth/register", data);
  return res.data;
}

export async function login(data: LoginData): Promise<TokenResponse> {
  const res = await api.post("/api/auth/login", data);
  return res.data;
}

export async function getMe(): Promise<User> {
  const res = await api.get("/api/auth/me");
  return res.data;
}

export async function analyzeUrl(url: string): Promise<any> {
  const res = await api.post("/api/urls/analyze", { url });
  return res.data;
}

export async function analyzeQr(request: QRAnalysisRequest): Promise<QRAnalysisResponse> {
  const res = await api.post("/api/qr/analyze", request);
  return res.data;
}

export async function analyzeEmail(request: EmailAnalysisRequest): Promise<EmailAnalysisResponse> {
  const res = await api.post("/api/email/analyze", request);
  return res.data;
}

export async function listDetections(): Promise<DetectionResponse[]> {
  const res = await api.get("/api/incidents/");
  return res.data;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export function extractErrorMessage(err: unknown): string {
  if (err instanceof AxiosError && err.response?.data?.detail) {
    return err.response.data.detail;
  }
  return err instanceof Error ? err.message : "An unexpected error occurred";
}
