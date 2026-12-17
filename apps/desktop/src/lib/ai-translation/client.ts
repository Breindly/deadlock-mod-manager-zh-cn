import { invoke } from "@tauri-apps/api/core";
import type {
  AiTranslationStatusResponse,
  FetchAiModelsRequest,
  FetchAiModelsResponse,
  SaveAiProviderRequest,
  TranslateTextsRequest,
  TranslateTextsResponse,
} from "./types";

export function getAiTranslationStatus() {
  return invoke<AiTranslationStatusResponse>("get_ai_translation_status");
}

export function translateTexts(request: TranslateTextsRequest) {
  return invoke<TranslateTextsResponse>("translate_texts", { request });
}

export function saveAiProvider(request: SaveAiProviderRequest) {
  return invoke<AiTranslationStatusResponse>("save_ai_provider", { request });
}

export function activateAiProvider(id: string) {
  return invoke<AiTranslationStatusResponse>("activate_ai_provider", { id });
}

export function deleteAiProvider(id: string) {
  return invoke<AiTranslationStatusResponse>("delete_ai_provider", { id });
}

export function fetchAiModels(request: FetchAiModelsRequest) {
  return invoke<FetchAiModelsResponse>("fetch_ai_models", { request });
}
