export const DEFAULT_AI_TRANSLATION_MODEL = "deepseek-v4.1-flash";
export const MIN_AI_TRANSLATION_CONCURRENCY = 1;
export const MAX_AI_TRANSLATION_CONCURRENCY = 8;
export const DEFAULT_AI_TRANSLATION_CONCURRENCY = 2;

export type AiProviderProtocol = "openai" | "anthropic";
export type AiProviderAuthMode = "bearer" | "x-api-key" | "api-key" | "none";

export interface AiTranslationSettings {
  enabled: boolean;
  showOriginal: boolean;
  concurrency: number;
}

export type AiTranslationRuntimeStatus =
  | "disabled"
  | "checking"
  | "ready"
  | "translating"
  | "unavailable"
  | "error";

export interface AiProviderView {
  id: string;
  name: string;
  protocol: AiProviderProtocol;
  baseUrl: string;
  authMode: AiProviderAuthMode;
  hasApiKey: boolean;
  models: string[];
  selectedModel: string | null;
}

export interface AiTranslationRuntimeState {
  status: AiTranslationRuntimeStatus;
  configured: boolean | null;
  apiUrl: string | null;
  activeProviderId: string | null;
  providers: AiProviderView[];
  pending: number;
  translated: number;
  failed: number;
  lastError: string | null;
  model: string;
}

export interface AiTranslationStatusResponse {
  configured: boolean;
  model: string;
  apiUrl: string | null;
  activeProviderId: string | null;
  providers: AiProviderView[];
}

export interface SaveAiProviderRequest {
  id: string;
  name: string;
  protocol: AiProviderProtocol;
  baseUrl: string;
  authMode: AiProviderAuthMode;
  apiKey?: string | null;
  clearApiKey?: boolean;
  models: string[];
  selectedModel: string;
}

export interface FetchAiModelsRequest {
  providerId?: string | null;
  protocol: AiProviderProtocol;
  baseUrl: string;
  authMode: AiProviderAuthMode;
  apiKey?: string | null;
}

export interface FetchAiModelsResponse {
  models: string[];
}

export interface AiTranslationItem {
  id: string;
  text: string;
}

export interface TranslateTextsRequest {
  items: AiTranslationItem[];
  targetLanguage: "zh-CN";
  sessionId: string;
}

export interface TranslateTextsResponse {
  translations: Record<string, string>;
  model: string;
}
