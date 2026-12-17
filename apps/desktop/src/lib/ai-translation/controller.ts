import { useSyncExternalStore } from "react";
import i18n from "@/lib/i18n";
import logger from "@/lib/logger";
import {
  activateAiProvider,
  deleteAiProvider,
  fetchAiModels,
  getAiTranslationStatus,
  saveAiProvider,
  translateTexts,
} from "./client";
import { DomTranslator, type TranslatorActivity } from "./dom-translator";
import {
  getAiTranslationSettingsSnapshot,
  subscribeAiTranslationSettings,
} from "./settings";
import { TranslationCache } from "./text-utils";
import type {
  AiTranslationItem,
  AiTranslationRuntimeState,
  AiTranslationStatusResponse,
  FetchAiModelsRequest,
  SaveAiProviderRequest,
} from "./types";

const SESSION_STORAGE_KEY = "dmm-ai-translation-session-v1";
const DEFAULT_MODEL = "deepseek-v4.1-flash";

let runtimeState: AiTranslationRuntimeState = {
  status: "disabled",
  configured: null,
  apiUrl: null,
  activeProviderId: null,
  providers: [],
  pending: 0,
  translated: 0,
  failed: 0,
  lastError: null,
  model: DEFAULT_MODEL,
};

const runtimeListeners = new Set<() => void>();

function publishRuntime(patch: Partial<AiTranslationRuntimeState>) {
  runtimeState = { ...runtimeState, ...patch };
  for (const listener of runtimeListeners) listener();
}

export function subscribeAiTranslationRuntime(listener: () => void) {
  runtimeListeners.add(listener);
  return () => runtimeListeners.delete(listener);
}

export function getAiTranslationRuntimeSnapshot() {
  return runtimeState;
}

export function useAiTranslationRuntime() {
  return useSyncExternalStore(
    subscribeAiTranslationRuntime,
    getAiTranslationRuntimeSnapshot,
    getAiTranslationRuntimeSnapshot,
  );
}

function getSessionId() {
  try {
    const existing = localStorage.getItem(SESSION_STORAGE_KEY);
    if (existing && /^[A-Za-z0-9_-]{1,96}$/u.test(existing)) return existing;
    const created = `dmm-${crypto.randomUUID()}`;
    localStorage.setItem(SESSION_STORAGE_KEY, created);
    return created;
  } catch {
    return "dmm-zh-cn-live-translation";
  }
}

function isChineseTarget(language: string) {
  return language === "zh-CN" || language.startsWith("zh-CN-");
}

class AiTranslationController {
  private initialized = false;
  private configured: boolean | null = null;
  private model = DEFAULT_MODEL;
  private readonly sessionId = getSessionId();
  private readonly cache = new TranslationCache(
    typeof localStorage === "undefined" ? null : localStorage,
  );
  private readonly translator = new DomTranslator({
    cache: this.cache,
    translateBatch: (items) => this.translateBatch(items),
    onActivity: (activity) => this.handleActivity(activity),
  });

  async initialize() {
    if (this.initialized) return;
    this.initialized = true;
    subscribeAiTranslationSettings(() => this.reconcile());
    i18n.on("languageChanged", this.reconcile);
    window.addEventListener("beforeunload", () => this.translator.flushCache());
    await this.refreshStatus();
    this.reconcile();
  }

  rescan() {
    this.translator.retry();
  }

  async saveProvider(request: SaveAiProviderRequest) {
    try {
      const status = await saveAiProvider(request);
      this.applyStatus(status);
      this.reconcile();
      return status;
    } catch (error) {
      logger.withError(error).warn("Failed to save AI translation settings");
      await this.refreshStatus();
      throw error;
    }
  }

  async activateProvider(id: string) {
    try {
      const status = await activateAiProvider(id);
      this.applyStatus(status);
      this.reconcile();
      return status;
    } catch (error) {
      logger.withError(error).warn("Failed to activate AI provider");
      await this.refreshStatus();
      throw error;
    }
  }

  async deleteProvider(id: string) {
    try {
      const status = await deleteAiProvider(id);
      this.applyStatus(status);
      this.reconcile();
      return status;
    } catch (error) {
      logger.withError(error).warn("Failed to delete AI provider");
      await this.refreshStatus();
      throw error;
    }
  }

  fetchModels(request: FetchAiModelsRequest) {
    return fetchAiModels(request);
  }

  clearCache() {
    this.translator.clearCache();
  }

  private readonly reconcile = () => {
    const settings = getAiTranslationSettingsSnapshot();
    this.translator.setConcurrency(settings.concurrency);
    const wantsChinese =
      settings.enabled &&
      !settings.showOriginal &&
      isChineseTarget(i18n.language);
    if (wantsChinese && this.configured === true) {
      this.translator.start();
      if (
        runtimeState.status !== "translating" &&
        runtimeState.status !== "error"
      ) {
        publishRuntime({ status: "ready" });
      }
      return;
    }
    this.translator.stop();
    if (wantsChinese && this.configured === false) {
      publishRuntime({ status: "unavailable", pending: 0 });
    } else if (this.configured === null && wantsChinese) {
      publishRuntime({ status: "checking", pending: 0 });
    } else {
      publishRuntime({ status: "disabled", pending: 0 });
    }
  };

  private async refreshStatus() {
    publishRuntime({ status: "checking" });
    try {
      const status: AiTranslationStatusResponse =
        await getAiTranslationStatus();
      this.applyStatus(status);
    } catch (error) {
      this.configured = false;
      logger.withError(error).warn("Failed to check AI translation status");
      publishRuntime({
        configured: false,
        apiUrl: null,
        activeProviderId: null,
        providers: [],
        status: "unavailable",
      });
    }
  }

  private applyStatus(status: AiTranslationStatusResponse) {
    this.configured = status.configured;
    this.model = status.model;
    publishRuntime({
      configured: status.configured,
      model: status.model,
      apiUrl: status.apiUrl,
      activeProviderId: status.activeProviderId,
      providers: status.providers,
    });
  }

  private async translateBatch(items: AiTranslationItem[]) {
    try {
      const response = await translateTexts({
        items,
        targetLanguage: "zh-CN",
        sessionId: this.sessionId,
      });
      if (response.model) this.model = response.model;
      return response.translations;
    } catch (error) {
      logger.withError(error).warn("AI translation batch failed");
      throw error;
    }
  }

  private handleActivity(activity: TranslatorActivity) {
    const settings = getAiTranslationSettingsSnapshot();
    const active =
      settings.enabled &&
      !settings.showOriginal &&
      isChineseTarget(i18n.language) &&
      this.configured === true;
    if (!active) return;
    let status: AiTranslationRuntimeState["status"] = "ready";
    if (activity.lastError && activity.failed > 0) status = "error";
    else if (activity.pending > 0 || activity.inFlight > 0) {
      status = "translating";
    }
    publishRuntime({
      status,
      pending: activity.pending,
      translated: activity.translated,
      failed: activity.failed,
      lastError: activity.lastError,
      model: this.model,
    });
  }
}

export const aiTranslationController = new AiTranslationController();

export function initializeAiTranslation() {
  return aiTranslationController.initialize();
}
