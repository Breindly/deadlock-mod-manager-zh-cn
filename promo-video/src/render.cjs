#!/usr/bin/env node
"use strict";

/**
 * Code-rendered motion graphics pipeline.
 *
 * The browser never records the desktop. It opens a local HTML/CSS/SVG
 * composition, calls window.renderAt(t) for every frame, and captures only
 * that deterministic 1920x1080 page. FFmpeg then encodes the frame sequence.
 */

const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const promoRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(promoRoot, "..");
const sourceRoot = path.join(repoRoot, "source");
const puppeteerPackage = path.join(
  "node_modules",
  ".pnpm",
  "puppeteer-core@24.43.1_supports-color@10.2.2",
  "node_modules",
  "puppeteer-core",
);
const puppeteerPath = [
  path.join(repoRoot, puppeteerPackage),
  path.join(sourceRoot, puppeteerPackage),
].find((candidate) => fs.existsSync(candidate));
if (!puppeteerPath) {
  throw new Error("puppeteer-core not found. Run pnpm install in the repository first.");
}
const puppeteer = require(puppeteerPath);

const edgePath = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const timeline = JSON.parse(fs.readFileSync(path.join(__dirname, "timeline.json"), "utf8"));
const htmlUrl = pathToFileURL(path.join(__dirname, "template.html")).href;
const previewDir = path.join(promoRoot, "preview");
const framesDir = path.join(promoRoot, "frames");
fs.mkdirSync(previewDir, { recursive: true });
fs.mkdirSync(framesDir, { recursive: true });

function argValue(name, fallback = null) {
  const index = process.argv.indexOf(name);
  return index >= 0 && index + 1 < process.argv.length ? process.argv[index + 1] : fallback;
}

async function openComposition(browser) {
  const page = await browser.newPage();
  await page.setViewport({ width: timeline.width, height: timeline.height, deviceScaleFactor: 1 });
  page.on("pageerror", (error) => console.error(`[pageerror] ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") console.error(`[browser] ${message.text()}`);
  });
  await page.goto(htmlUrl, { waitUntil: "load", timeout: 30_000 });
  await page.evaluate(() => window.promoReady());
  await page.evaluate((config) => window.configure(config), timeline);
  return page;
}

async function renderPreview(browser, times) {
  const page = await openComposition(browser);
  for (let index = 0; index < times.length; index += 1) {
    const time = times[index];
    const state = await page.evaluate((t) => window.renderAt(t), time);
    const filename = `preview-${String(index + 1).padStart(2, "0")}-${time.toFixed(2).replace(".", "_")}s-${state.scene}.png`;
    const output = path.join(previewDir, filename);
    await page.screenshot({ path: output, type: "png" });
    console.log(`preview ${filename}`);
  }
  await page.close();
}

async function renderCover(browser) {
  const page = await openComposition(browser);
  await page.evaluate(() => window.renderAt(68.0));
  await page.addStyleTag({
    content: "#captionWrap,#progress,#topBrand{display:none!important}",
  });
  const output = path.join(promoRoot, "交付", "封面_B站16比9.png");
  await page.screenshot({ path: output, type: "png" });
  console.log(`cover ${output}`);
  await page.close();
}

async function renderFrames(browser, options) {
  const { fps, totalDuration } = timeline;
  const totalFrames = Math.round(fps * totalDuration);
  const startFrame = options.startFrame;
  const endFrame = Math.min(options.endFrame ?? totalFrames, totalFrames);
  const workers = Math.max(1, Math.min(options.workers, endFrame - startFrame));
  const pages = await Promise.all(Array.from({ length: workers }, () => openComposition(browser)));
  let nextFrame = startFrame;
  let rendered = 0;
  const started = Date.now();
  const worker = async (page) => {
    while (true) {
      const frame = nextFrame;
      if (frame >= endFrame) return;
      nextFrame += 1;
      const time = frame / fps;
      await page.evaluate((t) => window.renderAt(t), time);
      const name = `frame-${String(frame).padStart(5, "0")}.jpg`;
      await page.screenshot({
        path: path.join(framesDir, name),
        type: "jpeg",
        quality: 95,
        optimizeForSpeed: false,
      });
      rendered += 1;
      if (rendered === 1 || rendered % 60 === 0 || frame === endFrame - 1) {
        const elapsed = (Date.now() - started) / 1000;
        const rate = rendered / Math.max(elapsed, 0.001);
        console.log(`frames ${rendered}/${endFrame - startFrame} · frame ${frame}/${endFrame - 1} · ${rate.toFixed(1)} fps · ${elapsed.toFixed(0)}s`);
      }
    }
  };
  await Promise.all(pages.map((page) => worker(page)));
  await Promise.all(pages.map((page) => page.close()));
  console.log(`done: ${rendered} frames in ${((Date.now() - started) / 1000).toFixed(1)}s`);
}

(async () => {
  const mode = argValue("--mode", "preview");
  const browser = await puppeteer.launch({
    executablePath: edgePath,
    headless: true,
    defaultViewport: null,
    args: [
      "--no-sandbox",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--force-color-profile=srgb",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--allow-file-access-from-files",
      "--disable-dev-shm-usage",
      "--font-render-hinting=none",
    ],
  });
  try {
    if (mode === "cover") {
      await renderCover(browser);
    } else if (mode === "preview") {
      const rawTimes = argValue("--times", "1.2,3.2,6.2,9.2,14.8,21.5,27.4,32.2,39.4,48.0,53.2,59.2,65.0,69.2");
      const times = rawTimes.split(",").map((value) => Number.parseFloat(value.trim())).filter(Number.isFinite);
      await renderPreview(browser, times);
    } else if (mode === "frames") {
      await renderFrames(browser, {
        workers: Number.parseInt(argValue("--workers", "2"), 10),
        startFrame: Number.parseInt(argValue("--start", "0"), 10),
        endFrame: argValue("--end") === null ? undefined : Number.parseInt(argValue("--end"), 10),
      });
    } else {
      throw new Error(`Unknown mode: ${mode}`);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
