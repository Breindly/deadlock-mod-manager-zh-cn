import { z } from "zod";
import {
  normalizeSourceText,
  shouldTranslateText,
  splitWhitespace,
  type TranslationCache,
} from "./text-utils";
import type { AiTranslationItem } from "./types";

type AttributeName = "title" | "placeholder";

interface SourceEntry {
  source: string;
  status: "pending" | "inflight";
  textTargets: Map<Text, string>;
  attributeTargets: Map<Element, Map<AttributeName, string>>;
}

interface AppliedRecord {
  originalValue: string;
  renderedValue: string;
  source: string;
}

export interface TranslatorActivity {
  pending: number;
  inFlight: number;
  translated: number;
  failed: number;
  lastError: string | null;
}

interface DomTranslatorOptions {
  cache: TranslationCache;
  translateBatch: (
    items: AiTranslationItem[],
  ) => Promise<Record<string, string>>;
  onActivity: (activity: TranslatorActivity) => void;
}

const TEXT_EXCLUDED_SELECTOR = [
  "script",
  "style",
  "noscript",
  "code",
  "pre",
  "kbd",
  "samp",
  "svg",
  "canvas",
  "textarea",
  "select",
  "option",
  '[contenteditable]:not([contenteditable="false"])',
  "[data-dmm-no-translate]",
  '[translate="no"]',
].join(",");

const ATTRIBUTE_EXCLUDED_SELECTOR = [
  "script",
  "style",
  "noscript",
  "code",
  "pre",
  "kbd",
  "samp",
  "svg",
  "canvas",
  '[contenteditable]:not([contenteditable="false"])',
  "[data-dmm-no-translate]",
  '[translate="no"]',
].join(",");

const ATTRIBUTE_NAMES: AttributeName[] = ["title", "placeholder"];
const FLUSH_DELAY_MS = 120;
const MAX_BATCH_ITEMS = 20;
const MAX_BATCH_CHARS = 5000;
const DEFAULT_MAX_CONCURRENT_BATCHES = 2;
const RETRY_COOLDOWN_MS = 30_000;

const translationErrorSchema = z.union([
  z.instanceof(Error).transform((error) => error.message),
  z.string(),
  z.object({ message: z.string() }).transform((error) => error.message),
]);

export class DomTranslator {
  private observer: MutationObserver | null = null;
  private running = false;
  private generation = 0;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = 0;
  private maxConcurrentBatches = DEFAULT_MAX_CONCURRENT_BATCHES;
  private translatedCount = 0;
  private failedCount = 0;
  private lastError: string | null = null;
  private nextRequestId = 0;
  private readonly entries = new Map<string, SourceEntry>();
  private readonly failedUntil = new Map<string, number>();
  private readonly countedSources = new Set<string>();
  private readonly textRecords = new WeakMap<Text, AppliedRecord>();
  private readonly activeTexts = new Set<Text>();
  private readonly attributeRecords = new WeakMap<
    Element,
    Map<AttributeName, AppliedRecord>
  >();
  private readonly activeAttributeElements = new Set<Element>();

  constructor(private readonly options: DomTranslatorOptions) {}

  start(root: HTMLElement = document.body) {
    if (this.running) {
      this.scanSubtree(root);
      return;
    }
    this.running = true;
    this.generation += 1;
    this.observer = new MutationObserver((mutations) => {
      this.handleMutations(mutations);
    });
    this.observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRIBUTE_NAMES,
    });
    this.scanSubtree(root);
    this.publishActivity();
  }

  stop() {
    if (!this.running && this.activeTexts.size === 0) return;
    this.running = false;
    this.generation += 1;
    this.observer?.disconnect();
    this.observer = null;
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    this.entries.clear();
    this.inFlight = 0;
    this.nextRequestId = 0;
    this.restoreAll();
    this.publishActivity();
  }

  retry() {
    this.failedUntil.clear();
    this.failedCount = 0;
    this.lastError = null;
    if (this.running && document.body) this.scanSubtree(document.body);
    this.publishActivity();
  }

  flushCache() {
    this.options.cache.flush();
  }

  setConcurrency(value: number) {
    const next = Math.min(8, Math.max(1, Math.round(value)));
    if (!Number.isFinite(next) || next === this.maxConcurrentBatches) return;
    this.maxConcurrentBatches = next;
    if (this.running) {
      this.flush();
      this.publishActivity();
    }
  }

  clearCache() {
    this.options.cache.clear();
  }

  private handleMutations(mutations: MutationRecord[]) {
    if (!this.running) return;
    for (const mutation of mutations) {
      if (mutation.type === "characterData") {
        if (mutation.target instanceof Text) this.handleText(mutation.target);
      } else if (mutation.type === "attributes") {
        if (mutation.target instanceof Element && mutation.attributeName) {
          const name = mutation.attributeName;
          if (name === "title" || name === "placeholder") {
            this.handleAttribute(mutation.target, name);
          }
        }
      } else {
        for (const node of mutation.addedNodes) {
          if (node instanceof Text) this.handleText(node);
          else if (node instanceof HTMLElement) this.scanSubtree(node);
        }
        for (const node of mutation.removedNodes) {
          this.cleanupSubtree(node);
        }
      }
    }
  }

  private scanSubtree(root: HTMLElement) {
    if (!this.running || !root.isConnected) return;
    if (root instanceof HTMLElement) this.handleElementAttributes(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      if (node instanceof Text) this.handleText(node);
      node = walker.nextNode();
    }
    if (!(root instanceof Element)) return;
    for (const element of root.querySelectorAll("[title], [placeholder]")) {
      this.handleElementAttributes(element);
    }
  }

  private handleElementAttributes(element: Element) {
    for (const name of ATTRIBUTE_NAMES) {
      if (element.hasAttribute(name)) this.handleAttribute(element, name);
    }
  }

  private handleText(node: Text) {
    if (!this.running || !node.isConnected || this.textRecords.has(node)) {
      const record = this.textRecords.get(node);
      if (
        !this.running ||
        !node.isConnected ||
        (record && node.nodeValue === record.renderedValue)
      ) {
        return;
      }
      this.textRecords.delete(node);
      this.activeTexts.delete(node);
    }
    const parent = node.parentElement;
    if (!parent || parent.closest(TEXT_EXCLUDED_SELECTOR)) return;
    const raw = node.nodeValue ?? "";
    const source = normalizeSourceText(raw);
    if (!shouldTranslateText(raw, source)) return;
    const cached = this.options.cache.get(source);
    if (cached !== undefined) {
      this.applyText(node, raw, source, cached);
      return;
    }
    const failedUntil = this.failedUntil.get(source);
    if (failedUntil && failedUntil > Date.now()) return;
    const entry = this.getEntry(source);
    entry.textTargets.set(node, source);
    this.scheduleFlush();
  }

  private handleAttribute(element: Element, name: AttributeName) {
    if (
      !this.running ||
      !element.isConnected ||
      element.closest(ATTRIBUTE_EXCLUDED_SELECTOR)
    ) {
      return;
    }
    if (
      element instanceof HTMLInputElement &&
      element.getAttribute("type")?.toLowerCase() === "password"
    ) {
      return;
    }
    const raw = element.getAttribute(name);
    if (!raw) return;
    const records = this.attributeRecords.get(element);
    const record = records?.get(name);
    if (record && raw !== record.renderedValue) {
      records?.delete(name);
      if (records?.size === 0) {
        this.attributeRecords.delete(element);
        this.activeAttributeElements.delete(element);
      }
    } else if (record) {
      return;
    }
    const source = normalizeSourceText(raw);
    if (!shouldTranslateText(raw, source)) return;
    const cached = this.options.cache.get(source);
    if (cached !== undefined) {
      this.applyAttribute(element, name, raw, source, cached);
      return;
    }
    const failedUntil = this.failedUntil.get(source);
    if (failedUntil && failedUntil > Date.now()) return;
    const entry = this.getEntry(source);
    let attributes = entry.attributeTargets.get(element);
    if (!attributes) {
      attributes = new Map();
      entry.attributeTargets.set(element, attributes);
    }
    attributes.set(name, source);
    this.scheduleFlush();
  }

  private getEntry(source: string) {
    let entry = this.entries.get(source);
    if (!entry) {
      entry = {
        source,
        status: "pending",
        textTargets: new Map(),
        attributeTargets: new Map(),
      };
      this.entries.set(source, entry);
    }
    return entry;
  }

  private scheduleFlush() {
    this.publishActivity();
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.flush();
    }, FLUSH_DELAY_MS);
  }

  private flush() {
    if (!this.running || this.inFlight >= this.maxConcurrentBatches) return;
    const batch: { request: AiTranslationItem; entry: SourceEntry }[] = [];
    let characters = 0;
    for (const entry of this.entries.values()) {
      if (entry.status !== "pending") continue;
      const cost = entry.source.length + 16;
      if (
        batch.length > 0 &&
        (batch.length >= MAX_BATCH_ITEMS || characters + cost > MAX_BATCH_CHARS)
      ) {
        break;
      }
      entry.status = "inflight";
      batch.push({
        request: { id: `s${this.nextRequestId}`, text: entry.source },
        entry,
      });
      this.nextRequestId += 1;
      characters += cost;
    }
    if (batch.length === 0) return;
    this.inFlight += 1;
    this.publishActivity();
    const generation = this.generation;
    void this.options
      .translateBatch(batch.map(({ request }) => request))
      .then((translations) => {
        if (generation !== this.generation) return;
        for (const { request, entry } of batch) {
          this.entries.delete(entry.source);
          const translation = translations[request.id]?.trim();
          if (!translation) {
            this.markFailed(entry.source);
            continue;
          }
          this.options.cache.set(entry.source, translation);
          this.applyTargets(entry, translation);
        }
        this.lastError = null;
        this.failedCount = 0;
      })
      .catch((error) => {
        if (generation !== this.generation) return;
        for (const { entry } of batch) {
          this.entries.delete(entry.source);
          this.markFailed(entry.source);
        }
        const parsedError = translationErrorSchema.safeParse(error);
        this.lastError = parsedError.success
          ? parsedError.data
          : "AI translation request failed";
      })
      .finally(() => {
        if (generation !== this.generation) return;
        this.inFlight = Math.max(0, this.inFlight - 1);
        this.publishActivity();
        this.flush();
      });
    if (this.inFlight < this.maxConcurrentBatches) this.flush();
  }

  private markFailed(source: string) {
    this.failedCount += 1;
    this.failedUntil.set(source, Date.now() + RETRY_COOLDOWN_MS);
  }

  private applyTargets(entry: SourceEntry, translation: string) {
    let applied = false;
    for (const [node, source] of entry.textTargets) {
      if (
        !node.isConnected ||
        node.parentElement?.closest(TEXT_EXCLUDED_SELECTOR)
      ) {
        continue;
      }
      const raw = node.nodeValue ?? "";
      if (normalizeSourceText(raw) !== source) continue;
      applied = this.applyText(node, raw, source, translation) || applied;
    }
    for (const [element, attributes] of entry.attributeTargets) {
      if (!element.isConnected) continue;
      for (const [name, source] of attributes) {
        const raw = element.getAttribute(name);
        if (!raw || normalizeSourceText(raw) !== source) continue;
        applied =
          this.applyAttribute(element, name, raw, source, translation) ||
          applied;
      }
    }
    if (applied && !this.countedSources.has(entry.source)) {
      this.countedSources.add(entry.source);
      this.translatedCount += 1;
    }
  }

  private applyText(
    node: Text,
    raw: string,
    source: string,
    translation: string,
  ) {
    if (translation === source) return false;
    if (this.textRecords.has(node)) return false;
    const { leading, trailing } = splitWhitespace(raw);
    const renderedValue = `${leading}${translation}${trailing}`;
    this.textRecords.set(node, {
      originalValue: raw,
      renderedValue,
      source,
    });
    this.activeTexts.add(node);
    node.nodeValue = renderedValue;
    if (!this.countedSources.has(source)) {
      this.countedSources.add(source);
      this.translatedCount += 1;
    }
    return true;
  }

  private applyAttribute(
    element: Element,
    name: AttributeName,
    raw: string,
    source: string,
    translation: string,
  ) {
    if (translation === source) return false;
    let records = this.attributeRecords.get(element);
    if (records?.has(name)) return false;
    if (!records) {
      records = new Map();
      this.attributeRecords.set(element, records);
    }
    const renderedValue = translation;
    records.set(name, {
      originalValue: raw,
      renderedValue,
      source,
    });
    this.activeAttributeElements.add(element);
    element.setAttribute(name, renderedValue);
    if (!this.countedSources.has(source)) {
      this.countedSources.add(source);
      this.translatedCount += 1;
    }
    return true;
  }

  private restoreAll() {
    for (const node of this.activeTexts) {
      const record = this.textRecords.get(node);
      if (
        node.isConnected &&
        record &&
        node.nodeValue === record.renderedValue
      ) {
        node.nodeValue = record.originalValue;
      }
      this.textRecords.delete(node);
    }
    this.activeTexts.clear();
    for (const element of this.activeAttributeElements) {
      const records = this.attributeRecords.get(element);
      if (!records) continue;
      for (const [name, record] of records) {
        if (element.getAttribute(name) === record.renderedValue) {
          element.setAttribute(name, record.originalValue);
        }
      }
      this.attributeRecords.delete(element);
    }
    this.activeAttributeElements.clear();
  }

  private cleanupSubtree(node: Node) {
    if (node instanceof Text) {
      this.textRecords.delete(node);
      this.activeTexts.delete(node);
      return;
    }
    if (!(node instanceof Element)) return;
    this.attributeRecords.delete(node);
    this.activeAttributeElements.delete(node);
    const walker = document.createTreeWalker(
      node,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    );
    let current = walker.nextNode();
    while (current) {
      if (current instanceof Text) {
        this.textRecords.delete(current);
        this.activeTexts.delete(current);
      } else if (current instanceof Element) {
        this.attributeRecords.delete(current);
        this.activeAttributeElements.delete(current);
      }
      current = walker.nextNode();
    }
  }

  private publishActivity() {
    if (this.running) this.publishRunningActivity();
    else {
      this.options.onActivity({
        pending: 0,
        inFlight: 0,
        translated: this.translatedCount,
        failed: this.failedCount,
        lastError: this.lastError,
      });
    }
  }

  private publishRunningActivity() {
    this.options.onActivity({
      pending: this.entries.size,
      inFlight: this.inFlight,
      translated: this.translatedCount,
      failed: this.failedCount,
      lastError: this.lastError,
    });
  }
}
