import { describe, expect, test } from "bun:test";
import { normalizeAiTranslationConcurrency } from "./settings";

describe("AI translation concurrency setting", () => {
  test("clamps values to the supported 1-8 range", () => {
    expect(normalizeAiTranslationConcurrency(-5)).toBe(1);
    expect(normalizeAiTranslationConcurrency(1)).toBe(1);
    expect(normalizeAiTranslationConcurrency(2)).toBe(2);
    expect(normalizeAiTranslationConcurrency(8)).toBe(8);
    expect(normalizeAiTranslationConcurrency(99)).toBe(8);
  });

  test("rounds fractional values and falls back for invalid numbers", () => {
    expect(normalizeAiTranslationConcurrency(3.6)).toBe(4);
    expect(normalizeAiTranslationConcurrency(Number.NaN)).toBe(2);
    expect(normalizeAiTranslationConcurrency(Number.POSITIVE_INFINITY)).toBe(2);
  });
});
