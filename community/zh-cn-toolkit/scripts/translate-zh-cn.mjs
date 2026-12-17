import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Static localization helper for the GPL source tree.
// Run from the repository root with OPENCODE_API_KEY set in the environment.
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const toolkitRoot = path.resolve(scriptDir, "..");
const repoRoot = path.resolve(toolkitRoot, "..", "..");
const localesRoot = path.join(repoRoot, "apps", "desktop", "src", "locales");
const englishPath = path.join(localesRoot, "en.json");
const chinesePath = path.join(localesRoot, "zh-CN.json");
const analysisRoot = path.join(toolkitRoot, ".translation-cache");
const cachePath = path.join(analysisRoot, "zh-CN-cache.json");
const backupPath = path.join(analysisRoot, "zh-CN.original.json");

const endpoint =
  process.env.OPENCODE_GO_BASE_URL ??
  "https://opencode.ai/inference/go/openai/v1/chat/completions";
const model = process.env.OPENCODE_TRANSLATION_MODEL ?? "deepseek-v4.1-flash";
const apiKey = process.env.OPENCODE_API_KEY;
const workerCount = Number.parseInt(process.env.TRANSLATION_WORKERS ?? "4", 10);
const maxBatchItems = 70;
const maxBatchChars = 6500;
const sessionId = "dmm-zh-cn-static-full-20261216";

if (!apiKey) {
  throw new Error("OPENCODE_API_KEY is not set");
}

const systemPrompt = `You are a senior software localizer translating the Deadlock Mod Manager desktop app from English to Simplified Chinese (zh-CN).

Translate every source string accurately, naturally, and concisely for a dense desktop UI. Use context from the key path. Keep the tone practical and direct, matching the English. Do not explain, summarize, omit, or add information.

Terminology:
- mod = 模组; mod manager = 模组管理器; profile = 配置档案; plugin = 插件
- skin = 英雄皮肤; crosshair = 准星; backup = 备份; launch = 启动; vanilla = 原版
- performance config = 性能配置; mod health = 模组健康检查; load order = 加载顺序
- Keep product names and technical identifiers unchanged: Deadlock, Steam, GameBanana, OpenCode, VPK, VPKM, DMM, gameinfo.gi, ConVar(s), Source 2, GMod, Discord, GitHub, Windows, Linux, macOS, FPS, GPU, CPU, HDR, UI, API, URL, JSON, AI.
- Keep "模组" consistently for mod. Avoid 模组/模块 switching.

Formatting rules:
- Preserve every placeholder exactly, including {{name}}, {{count}}, {{index}}, and plural suffixes.
- Preserve HTML/XML-like tags, entities, markdown markers, newlines, bullets, arrows, and punctuation that carries structure.
- Never translate JSON keys. Return one valid JSON object with exactly the requested keys and string values, with no Markdown fence.
- For short labels, prefer the standard Chinese UI term. For full sentences, avoid stiff word-for-word phrasing.
- Use Chinese full-width punctuation in prose, but keep punctuation inside code, paths, URLs, globals, and placeholders unchanged.
- Use a normal space between Chinese text and adjacent Latin words/numbers when it improves readability.`;

function flattenStrings(value, keyPath, output) {
  if (typeof value === "string") {
    output.push({ path: keyPath, source: value });
    return;
  }
  if (Array.isArray(value)) {
    for (const [index, child] of value.entries()) {
      flattenStrings(child, [...keyPath, index], output);
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      flattenStrings(child, [...keyPath, key], output);
    }
  }
}

function idForPath(keyPath) {
  let id = "";
  for (const key of keyPath) {
    if (typeof key === "number") id += `[${key}]`;
    else id += id ? `.${key}` : key;
  }
  return id;
}

function getAtPath(root, keyPath) {
  let current = root;
  for (const key of keyPath) {
    if (!current || typeof current !== "object" || !(key in current)) {
      return undefined;
    }
    current = current[key];
  }
  return current;
}

function setAtPath(root, keyPath, value) {
  let current = root;
  for (let index = 0; index < keyPath.length - 1; index += 1) {
    const key = keyPath[index];
    const nextKey = keyPath[index + 1];
    if (current[key] === undefined || current[key] === null) {
      current[key] = typeof nextKey === "number" ? [] : {};
    }
    current = current[key];
  }
  current[keyPath.at(-1)] = value;
}

function flattenObject(value, prefix, output) {
  const entries = Array.isArray(value)
    ? value.map((child, index) => [index, child])
    : Object.entries(value);
  for (const [key, child] of entries) {
    const nextKey =
      typeof key === "number"
        ? `${prefix}[${key}]`
        : prefix
          ? `${prefix}.${key}`
          : key;
    if (typeof child === "string") {
      output.set(nextKey, child);
    } else if (child && typeof child === "object") {
      flattenObject(child, nextKey, output);
    }
  }
}

function tokenCounts(text, pattern) {
  const counts = new Map();
  for (const match of text.matchAll(pattern)) {
    const token = match[0];
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return counts;
}

function sameCounts(left, right) {
  if (left.size !== right.size) return false;
  for (const [token, count] of left) {
    if (right.get(token) !== count) return false;
  }
  return true;
}

function validateTranslation(source, translated) {
  if (typeof translated !== "string" || !translated.trim()) {
    return "translation is empty";
  }
  const patterns = [
    /\{\{[^{}]+\}\}/gu,
    /<\/?[A-Za-z][^>]*>/gu,
    /&(?:[A-Za-z]+|#\d+|#x[0-9a-f]+);/giu,
    /\n/gu,
  ];
  for (const pattern of patterns) {
    if (!sameCounts(tokenCounts(source, pattern), tokenCounts(translated, pattern))) {
      return `protected tokens changed for ${pattern}`;
    }
  }
  if (/https?:\/\/\S+/iu.test(source)) {
    const normalizeUrl = (value) => value.replace(/[.,;:!?)\]}]+$/u, "");
    const sourceUrls = (source.match(/https?:\/\/[^\s<>"']+/giu) ?? []).map(normalizeUrl);
    const translatedUrls = (
      translated.match(/https?:\/\/[^\s<>"'，。！？；：）】》]+/giu) ?? []
    ).map(normalizeUrl);
    for (const url of sourceUrls) {
      if (!translatedUrls.includes(url)) return `URL changed: ${url}`;
    }
  }
  return null;
}

function parseJsonObject(content) {
  const clean = content
    .trim()
    .replace(/^```(?:json)?\s*/iu, "")
    .replace(/\s*```$/u, "");
  const first = clean.indexOf("{");
  const last = clean.lastIndexOf("}");
  if (first < 0 || last <= first) {
    throw new Error("model output did not contain a JSON object");
  }
  const parsed = JSON.parse(clean.slice(first, last + 1));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("model output was not a JSON object");
  }
  return parsed;
}

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function requestTranslations(items, attempt = 0) {
  const payload = Object.fromEntries(items.map((item) => [item.id, item.source]));
  const body = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `Translate these UI strings. The keys are context and must be preserved:\n${JSON.stringify(payload, null, 2)}`,
      },
    ],
    response_format: { type: "json_object" },
    reasoning_effort: "low",
    temperature: 0.2,
    max_tokens: 24000,
  };

  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "DeadlockModManager-Localizer/1.0",
        "x-opencode-session": sessionId,
      },
      body: JSON.stringify(body),
    });
  } catch (error) {
    if (attempt >= 6) throw error;
    await sleep(Math.min(30000, 1000 * 2 ** attempt));
    return requestTranslations(items, attempt + 1);
  }

  if (!response.ok) {
    const errorText = await response.text();
    if ((response.status === 429 || response.status >= 500) && attempt < 6) {
      const retryAfter = Number.parseInt(response.headers.get("retry-after") ?? "", 10);
      const delay = Number.isFinite(retryAfter)
        ? retryAfter * 1000
        : Math.min(30000, 1500 * 2 ** attempt);
      await sleep(delay);
      return requestTranslations(items, attempt + 1);
    }
    throw new Error(`OpenCode Go HTTP ${response.status}: ${errorText.slice(0, 1200)}`);
  }

  const completion = await response.json();
  const choice = completion.choices?.[0];
  const content = choice?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    if (attempt < 3) {
      await sleep(1000 * 2 ** attempt);
      return requestTranslations(items, attempt + 1);
    }
    throw new Error(
      `OpenCode Go returned no content (finish=${choice?.finish_reason ?? "unknown"})`,
    );
  }

  let parsed;
  try {
    parsed = parseJsonObject(content);
  } catch (error) {
    if (attempt < 3) {
      await sleep(1000 * 2 ** attempt);
      return requestTranslations(items, attempt + 1);
    }
    throw error;
  }

  const accepted = {};
  const rejected = [];
  for (const item of items) {
    const translation = parsed[item.id];
    const problem = validateTranslation(item.source, translation);
    if (problem) rejected.push(item);
    else accepted[item.id] = translation.trim();
  }

  if (rejected.length > 0) {
    if (items.length > 1 && attempt >= 1) {
      const middle = Math.ceil(items.length / 2);
      const left = await translateBatch(items.slice(0, middle), 0);
      const right = await translateBatch(items.slice(middle), 0);
      return { ...accepted, ...left, ...right };
    }
    if (attempt < 4) {
      await sleep(800 * (attempt + 1));
      const retried = await translateBatch(rejected, attempt + 1);
      return { ...accepted, ...retried };
    }
    throw new Error(
      `Could not validate ${rejected.length} translation(s): ${rejected
        .slice(0, 5)
        .map((item) => `${item.id}: ${JSON.stringify(parsed[item.id])}`)
        .join("; ")}`,
    );
  }
  return accepted;
}

async function translateBatch(items, attempt = 0) {
  try {
    return await requestTranslations(items, attempt);
  } catch (error) {
    if (items.length > 1 && attempt >= 1) {
      const middle = Math.ceil(items.length / 2);
      const left = await translateBatch(items.slice(0, middle), 0);
      const right = await translateBatch(items.slice(middle), 0);
      return { ...left, ...right };
    }
    throw error;
  }
}

function makeBatches(items) {
  const batches = [];
  let batch = [];
  let chars = 0;
  for (const item of items) {
    const size = item.id.length + item.source.length + 20;
    if (batch.length > 0 && (batch.length >= maxBatchItems || chars + size > maxBatchChars)) {
      batches.push(batch);
      batch = [];
      chars = 0;
    }
    batch.push(item);
    chars += size;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

async function exists(filePath) {
  try {
    await fs.access(filePath, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

const english = JSON.parse(await fs.readFile(englishPath, "utf8"));
const chinese = JSON.parse(await fs.readFile(chinesePath, "utf8"));
await fs.mkdir(analysisRoot, { recursive: true });
if (!(await exists(backupPath))) {
  await fs.copyFile(chinesePath, backupPath);
}

const englishEntries = [];
flattenStrings(english, [], englishEntries);
const existingZh = new Map();
flattenObject(chinese, "", existingZh);

const cache = (await exists(cachePath))
  ? JSON.parse(await fs.readFile(cachePath, "utf8"))
  : {};

const itemsToTranslate = [];
let retainedSymbols = 0;
let alreadyTranslated = 0;
for (const entry of englishEntries) {
  const id = idForPath(entry.path);
  const existing = existingZh.get(id);
  if (typeof existing === "string" && existing.trim()) {
    alreadyTranslated += 1;
    continue;
  }
  if (typeof cache[id] === "string" && cache[id].trim()) continue;
  if (!/[A-Za-z]/u.test(entry.source) || /^[A-Z0-9_./:+\-\\ ]+$/u.test(entry.source)) {
    cache[id] = entry.source;
    retainedSymbols += 1;
    continue;
  }
  itemsToTranslate.push({ id, source: entry.source });
}

const batches = makeBatches(itemsToTranslate);
console.log(
  JSON.stringify(
    {
      endpoint,
      model,
      englishKeys: englishEntries.length,
      alreadyTranslated,
      cached: Object.keys(cache).length - retainedSymbols,
      remaining: itemsToTranslate.length,
      batches: batches.length,
      workers: workerCount,
    },
    null,
    2,
  ),
);

const startedAt = Date.now();
let nextBatch = 0;
let completedItems = 0;
let completedBatches = 0;
let cacheWrite = Promise.resolve();

function queueCacheWrite() {
  cacheWrite = cacheWrite.then(() =>
    fs.writeFile(cachePath, `${JSON.stringify(cache, null, 2)}\n`, "utf8"),
  );
  return cacheWrite;
}

async function worker() {
  while (true) {
    const batchIndex = nextBatch;
    nextBatch += 1;
    const batch = batches[batchIndex];
    if (!batch) return;
    const result = await translateBatch(batch);
    Object.assign(cache, result);
    completedItems += batch.length;
    completedBatches += 1;
    await queueCacheWrite();
    const elapsed = Math.round((Date.now() - startedAt) / 1000);
    console.log(
      `[${completedBatches}/${batches.length}] ${completedItems}/${itemsToTranslate.length} strings (${elapsed}s)`,
    );
  }
}

await Promise.all(Array.from({ length: Math.max(1, workerCount) }, () => worker()));
await cacheWrite;

let added = 0;
let unresolved = 0;
for (const entry of englishEntries) {
  const id = idForPath(entry.path);
  const existing = getAtPath(chinese, entry.path);
  if (typeof existing === "string" && existing.trim()) continue;
  if (typeof cache[id] === "string" && cache[id].trim()) {
    setAtPath(chinese, entry.path, cache[id]);
    added += 1;
  } else {
    unresolved += 1;
  }
}

await fs.writeFile(chinesePath, `${JSON.stringify(chinese, null, 2)}\n`, "utf8");
console.log(
  JSON.stringify(
    {
      added,
      alreadyTranslated,
      retainedSymbols,
      unresolved,
      totalEnglishKeys: englishEntries.length,
      output: chinesePath,
    },
    null,
    2,
  ),
);
if (unresolved > 0) process.exitCode = 1;
