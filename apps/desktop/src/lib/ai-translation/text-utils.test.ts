import { describe, expect, test } from "bun:test";
import {
  normalizeSourceText,
  shouldTranslateText,
  splitWhitespace,
  TranslationCache,
} from "./text-utils";

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length() {
    return this.values.size;
  }

  clear() {
    this.values.clear();
  }

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  key(index: number) {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string) {
    this.values.delete(key);
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
}

describe("AI translation text selection", () => {
  test("normalizes prose whitespace without changing the content", () => {
    expect(normalizeSourceText("  Better\tmods\nfor  Deadlock  ")).toBe(
      "Better mods for Deadlock",
    );
    expect(splitWhitespace("\n  Better mods  ")).toEqual({
      leading: "\n  ",
      core: "Better mods",
      trailing: "  ",
    });
  });

  test("selects visible natural language", () => {
    expect(shouldTranslateText("Install mod")).toBe(true);
    expect(
      shouldTranslateText("This skin replaces the hero model and voice lines."),
    ).toBe(true);
    expect(shouldTranslateText("QOL Lock [INSTANT SAVE/LOAD UPDATE]")).toBe(
      true,
    );
    expect(shouldTranslateText("Dec 15, 2026")).toBe(true);
  });

  test("skips localized, technical, and identifier-like text", () => {
    for (const text of [
      "已经翻译好的文本",
      "{{count}}",
      "https://example.com/mod",
      "/panorama/layout/hud_hero_testing.xml",
      "hero_model_v2.vpk",
      "deepseek-v4.1-flash",
      "550e8400-e29b-41d4-a716-446655440000",
      "GameBanana",
      "WIP",
      "12345",
    ]) {
      expect(shouldTranslateText(text)).toBe(false);
    }
  });
});

describe("AI translation cache", () => {
  test("persists and restores recent translations", () => {
    const storage = new MemoryStorage();
    const cache = new TranslationCache(storage);
    cache.set("Install mod", "安装模组");
    cache.set("Open settings", "打开设置");
    expect(cache.get("Install mod")).toBe("安装模组");
    cache.flush();

    const restored = new TranslationCache(storage);
    expect(restored.size).toBe(2);
    expect(restored.get("Open settings")).toBe("打开设置");
    restored.flush();
  });

  test("ignores malformed stored data", () => {
    const storage = new MemoryStorage();
    storage.setItem("dmm-ai-translation-cache-v1", "{not-json");
    const cache = new TranslationCache(storage);
    expect(cache.size).toBe(0);
  });
});
