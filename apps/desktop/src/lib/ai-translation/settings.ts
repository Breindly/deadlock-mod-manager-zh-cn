import { useSyncExternalStore } from "react";
import { z } from "zod";
import {
  DEFAULT_AI_TRANSLATION_CONCURRENCY,
  MAX_AI_TRANSLATION_CONCURRENCY,
  MIN_AI_TRANSLATION_CONCURRENCY,
  type AiTranslationSettings,
} from "./types";

const STORAGE_KEY = "dmm-ai-translation-settings-v1";
const DEFAULT_SETTINGS: AiTranslationSettings = {
  enabled: true,
  showOriginal: false,
  concurrency: DEFAULT_AI_TRANSLATION_CONCURRENCY,
};
const storedSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  showOriginal: z.boolean().optional(),
  concurrency: z
    .number()
    .int()
    .min(MIN_AI_TRANSLATION_CONCURRENCY)
    .max(MAX_AI_TRANSLATION_CONCURRENCY)
    .optional(),
});

export function normalizeAiTranslationConcurrency(value: number) {
  if (!Number.isFinite(value)) return DEFAULT_AI_TRANSLATION_CONCURRENCY;
  return Math.min(
    MAX_AI_TRANSLATION_CONCURRENCY,
    Math.max(MIN_AI_TRANSLATION_CONCURRENCY, Math.round(value)),
  );
}

function loadSettings(): AiTranslationSettings {
  if (typeof localStorage === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = storedSettingsSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return DEFAULT_SETTINGS;
    return {
      enabled: parsed.data.enabled ?? DEFAULT_SETTINGS.enabled,
      showOriginal: parsed.data.showOriginal ?? DEFAULT_SETTINGS.showOriginal,
      concurrency: normalizeAiTranslationConcurrency(
        parsed.data.concurrency ?? DEFAULT_SETTINGS.concurrency,
      ),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let currentSettings = loadSettings();
const listeners = new Set<() => void>();

function persistSettings(settings: AiTranslationSettings) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Translation is an enhancement; storage failures must not block the app.
  }
}

function updateSettings(patch: Partial<AiTranslationSettings>) {
  currentSettings = { ...currentSettings, ...patch };
  persistSettings(currentSettings);
  for (const listener of listeners) listener();
}

export function subscribeAiTranslationSettings(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getAiTranslationSettingsSnapshot() {
  return currentSettings;
}

export function setAiTranslationEnabled(enabled: boolean) {
  updateSettings({ enabled });
}

export function setAiTranslationShowOriginal(showOriginal: boolean) {
  updateSettings({ showOriginal });
}

export function setAiTranslationConcurrency(concurrency: number) {
  updateSettings({
    concurrency: normalizeAiTranslationConcurrency(concurrency),
  });
}

export function useAiTranslationSettings() {
  return useSyncExternalStore(
    subscribeAiTranslationSettings,
    getAiTranslationSettingsSnapshot,
    getAiTranslationSettingsSnapshot,
  );
}
