import { z } from "zod";

const NON_TRANSLATABLE_EXACT = new Set([
  "ai",
  "api",
  "cpu",
  "deadlock",
  "discord",
  "dmm",
  "fps",
  "gamebanana",
  "gpu",
  "github",
  "linux",
  "macos",
  "nsfw",
  "steam",
  "twitch",
  "url",
  "vpk",
  "windows",
  "wip",
  "youtube",
]);

const MONTH_NAME_DATE =
  /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},\s+\d{4}\b/iu;

export function normalizeSourceText(raw: string) {
  return raw.replace(/\s+/gu, " ").trim();
}

export function splitWhitespace(raw: string) {
  const leading = raw.match(/^\s*/u)?.[0] ?? "";
  const trailing = raw.match(/\s*$/u)?.[0] ?? "";
  const core = raw.slice(leading.length, raw.length - trailing.length);
  return { leading, core, trailing };
}

export function shouldTranslateText(
  raw: string,
  normalized = normalizeSourceText(raw),
) {
  if (normalized.length < 2 || normalized.length > 5000) return false;
  if (/[\u3400-\u9fff]/u.test(normalized)) return false;
  const withoutPlaceholders = normalized.replace(/\{\{[^{}]+\}\}/gu, "");
  if (!/[A-Za-z]{2}/u.test(withoutPlaceholders)) return false;
  if (MONTH_NAME_DATE.test(normalized)) return true;

  const letters = normalized.match(/[A-Za-z]/gu)?.length ?? 0;
  if (letters < 2 || letters / normalized.replace(/\s/gu, "").length < 0.35) {
    return false;
  }
  if (NON_TRANSLATABLE_EXACT.has(normalized.toLowerCase())) return false;
  if (/^(?:https?:\/\/|www\.|mailto:)/iu.test(normalized)) return false;
  if (
    !/\s/u.test(normalized) &&
    (/^[a-f0-9]{16,}$/iu.test(normalized) ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
        normalized,
      ) ||
      /^[^\s]+\.(?:vpk|zip|rar|dll|exe|json|xml|cfg|log|txt|png|jpe?g|webp)$/iu.test(
        normalized,
      ) ||
      normalized.length > 32)
  ) {
    return false;
  }
  if (/^[a-z0-9_-]+(?:[._:/-][a-z0-9_-]+)+$/iu.test(normalized)) {
    return false;
  }
  return true;
}

const storedTranslationsSchema = z.array(
  z.object({ source: z.string(), translation: z.string() }),
);

export class TranslationCache {
  private readonly entries = new Map<string, string>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly maxEntries = 1500;
  private readonly maxCharacters = 750_000;

  constructor(private readonly storage: Storage | null) {
    this.load();
  }

  get(source: string) {
    const value = this.entries.get(source);
    if (value === undefined) return undefined;
    this.entries.delete(source);
    this.entries.set(source, value);
    this.scheduleSave();
    return value;
  }

  set(source: string, translation: string) {
    this.entries.delete(source);
    this.entries.set(source, translation);
    this.prune();
    this.scheduleSave();
  }

  clear() {
    this.entries.clear();
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    try {
      this.storage?.removeItem("dmm-ai-translation-cache-v1");
    } catch {
      // Cache eviction is best-effort.
    }
  }

  flush() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.storage) return;
    const stored = [...this.entries].map(([source, translation]) => ({
      source,
      translation,
    }));
    try {
      this.storage.setItem(
        "dmm-ai-translation-cache-v1",
        JSON.stringify(stored),
      );
    } catch {
      // A full or unavailable store only disables persistence for new entries.
    }
  }

  get size() {
    return this.entries.size;
  }

  private load() {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem("dmm-ai-translation-cache-v1");
      if (!raw) return;
      const parsed = storedTranslationsSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) return;
      for (const entry of parsed.data) {
        this.entries.set(entry.source, entry.translation);
      }
      this.prune();
    } catch {
      this.entries.clear();
    }
  }

  private prune() {
    let characters = 0;
    for (const [source, translation] of this.entries) {
      characters += source.length + translation.length;
    }
    while (
      this.entries.size > this.maxEntries ||
      (characters > this.maxCharacters && this.entries.size > 1)
    ) {
      const oldest = this.entries.entries().next().value;
      if (!oldest) break;
      const [source, translation] = oldest;
      this.entries.delete(source);
      characters -= source.length + translation.length;
    }
  }

  private scheduleSave() {
    if (!this.storage || this.saveTimer) return;
    this.saveTimer = setTimeout(() => this.flush(), 350);
  }
}
