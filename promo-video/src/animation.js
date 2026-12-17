(() => {
  "use strict";

  let timeline = null;
  const nodeCache = new Map();
  const $ = (id) => {
    if (!nodeCache.has(id)) nodeCache.set(id, document.getElementById(id));
    return nodeCache.get(id);
  };
  const all = (selector) => Array.from(document.querySelectorAll(selector));

  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const ramp = (value, from, to) => clamp((value - from) / (to - from));
  const lerp = (a, b, p) => a + (b - a) * p;
  const outCubic = (p) => 1 - Math.pow(1 - clamp(p), 3);
  const outQuint = (p) => 1 - Math.pow(1 - clamp(p), 5);
  const smooth = (p) => {
    const x = clamp(p);
    return x * x * (3 - 2 * x);
  };
  const inOutCubic = (p) => {
    const x = clamp(p);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const outBack = (p, tension = 1.2) => {
    const x = clamp(p);
    const c3 = tension + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + tension * Math.pow(x - 1, 2);
  };
  const px = (value) => `${value.toFixed(2)}px`;
  const fixed = (value, digits = 3) => clamp(value).toFixed(digits);
  const mod = (value, size) => ((value % size) + size) % size;
  const hexA = (hex, alpha) => {
    const clean = hex.replace("#", "");
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  };
  const mixHex = (a, b, p) => {
    const pa = a.replace("#", "");
    const pb = b.replace("#", "");
    const ch = (offset) =>
      Math.round(
        lerp(
          parseInt(pa.slice(offset, offset + 2), 16),
          parseInt(pb.slice(offset, offset + 2), 16),
          clamp(p),
        ),
      );
    return `#${[0, 2, 4].map((i) => ch(i).toString(16).padStart(2, "0")).join("")}`;
  };
  const rampColor = (a, b, p) => mixHex(a, b, p);

  function animateHead(el, local, start = 0.05, duration = 0.5) {
    const p = outCubic(ramp(local, start, start + duration));
    el.style.opacity = fixed(p);
    el.style.transform = `translate3d(0,${px((1 - p) * 24)},0)`;
  }

  /* ------------------------------------------------------------------ */
  /* Setup: particles, progress bar, caption timing                      */
  /* ------------------------------------------------------------------ */
  let particles = [];
  let progressFills = [];
  let captionChunks = [];
  let headPositions = [390, 960, 1530, 390, 960, 1530];

  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildParticles() {
    const container = $("particles");
    const rand = mulberry32(835721);
    const palette = ["#8feaff", "#6e9cff", "#b493ff", "#7ff2d3", "#ffffff"];
    for (let i = 0; i < 44; i += 1) {
      const el = document.createElement("i");
      el.className = "particle";
      const size = lerp(2.2, 6.2, rand());
      const color = palette[Math.floor(rand() * palette.length)];
      el.style.width = px(size);
      el.style.height = px(size);
      el.style.background = color;
      el.style.color = color;
      container.appendChild(el);
      particles.push({
        el,
        x: rand() * 1920,
        y: rand() * 1080,
        driftX: lerp(-11, 11, rand()),
        rise: lerp(7, 29, rand()),
        amp: lerp(9, 34, rand()),
        phase: rand() * Math.PI * 2,
        sway: lerp(0.22, 0.58, rand()),
        twinkle: lerp(0.7, 2.0, rand()),
        alpha: lerp(0.18, 0.58, rand()),
      });
    }
  }

  function buildProgress() {
    const holder = $("progress");
    holder.innerHTML = "";
    progressFills = [];
    timeline.scenes.forEach((scene) => {
      const seg = document.createElement("div");
      seg.className = "progress-seg";
      seg.style.flexGrow = String(scene.duration);
      const fill = document.createElement("div");
      fill.className = "progress-fill";
      seg.appendChild(fill);
      holder.appendChild(seg);
      progressFills.push(fill);
    });
  }

  function prepareChunks() {
    captionChunks = [];
    timeline.scenes.forEach((scene) => {
      const weights = scene.captions.map((text) => {
        const cleaned = text.replace(/[\s，。；、？！,.!?：:–—\-]/gu, "");
        return Math.max(1, Array.from(cleaned).length);
      });
      const total = weights.reduce((a, b) => a + b, 0);
      let elapsed = 0;
      scene._chunks = scene.captions.map((text, index) => {
        const duration = (scene.voiceDuration * weights[index]) / total;
        const chunk = {
          scene,
          text,
          localStart: scene.voiceStart + elapsed,
          localEnd: scene.voiceStart + elapsed + duration,
        };
        elapsed += duration;
        captionChunks.push(chunk);
        return chunk;
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Global background                                                   */
  /* ------------------------------------------------------------------ */
  function renderBackground(t) {
    $("blobA").style.transform = `translate3d(${px(Math.sin(t * 0.23) * 82)},${px(Math.cos(t * 0.19) * 56)},0) scale(${(1 + 0.09 * Math.sin(t * 0.17)).toFixed(3)})`;
    $("blobB").style.transform = `translate3d(${px(Math.cos(t * 0.21) * 76)},${px(Math.sin(t * 0.26) * 62)},0) scale(${(1 + 0.1 * Math.cos(t * 0.15)).toFixed(3)})`;
    $("blobC").style.transform = `translate3d(${px(Math.sin(t * 0.25 + 1.4) * 110)},${px(Math.sin(t * 0.2) * 48)},0) scale(${(1 + 0.12 * Math.sin(t * 0.2 + 0.5)).toFixed(3)})`;
    $("blobD").style.transform = `translate3d(${px(Math.cos(t * 0.3) * 66)},${px(Math.sin(t * 0.23 + 1.2) * 44)},0)`;
    $("grid").style.transform = `translate3d(0,${px((t * 7.5) % 76)},0) scale(${(1.03 + 0.015 * Math.sin(t * 0.17)).toFixed(3)})`;
    $("grid").style.opacity = (0.2 + 0.035 * Math.sin(t * 0.42)).toFixed(3);
    $("beams").style.transform = `translate3d(${px(Math.sin(t * 0.15) * 62)},${px(Math.cos(t * 0.12) * 28)},0) scale(1.12)`;
    $("beams").style.opacity = (0.15 + 0.035 * Math.sin(t * 0.31 + 1)).toFixed(3);

    for (const p of particles) {
      const x = mod(p.x + t * p.driftX + Math.sin(t * p.sway + p.phase) * p.amp, 1940) - 10;
      const y = mod(p.y - t * p.rise + Math.cos(t * p.sway * 0.8 + p.phase) * p.amp, 1100) - 10;
      const alpha = p.alpha * (0.56 + 0.44 * Math.sin(t * p.twinkle + p.phase));
      p.el.style.opacity = fixed(Math.max(0.04, alpha));
      p.el.style.transform = `translate3d(${px(x)},${px(y)},0)`;
    }
  }

  function renderChrome(t, currentScene, currentIndex) {
    let brandIn = outCubic(ramp(t, timeline.scenes[1].start - 0.2, timeline.scenes[1].start + 0.35));
    const brandOut = inOutCubic(ramp(t, timeline.scenes[timeline.scenes.length - 1].start - 0.25, timeline.scenes[timeline.scenes.length - 1].start + 0.15));
    const brandOpacity = brandIn * (1 - brandOut);
    $("topBrand").style.opacity = fixed(brandOpacity);
    $("topBrand").style.transform = `translate3d(0,${px((1 - brandIn) * -10 - brandOut * 8)},0)`;
    $("sceneCounter").textContent = `${String(currentIndex + 1).padStart(2, "0")} / ${String(timeline.scenes.length).padStart(2, "0")} · ${currentScene.title}`;

    timeline.scenes.forEach((scene, index) => {
      const p = ramp(t, scene.start, scene.start + scene.duration);
      const fill = progressFills[index];
      fill.style.width = `${(p * 100).toFixed(3)}%`;
      fill.style.opacity = index === currentIndex ? "1" : p >= 1 ? "0.66" : "1";
    });

    const activeChunk = captionChunks.find((chunk) => t >= chunk.scene.start + chunk.localStart && t < chunk.scene.start + chunk.localEnd + 0.04);
    if (activeChunk) {
      const absStart = activeChunk.scene.start + activeChunk.localStart;
      const absEnd = activeChunk.scene.start + activeChunk.localEnd;
      const p = outCubic(ramp(t, absStart, absStart + 0.14));
      const q = inOutCubic(ramp(t, absEnd - 0.045, absEnd + 0.04));
      if ($("caption").textContent !== activeChunk.text) $("caption").textContent = activeChunk.text;
      $("captionWrap").style.opacity = fixed(p * (1 - q));
      $("caption").style.transform = `translate3d(0,${px((1 - p) * 6)},0) scale(${(0.975 + 0.025 * p).toFixed(3)})`;
    } else {
      $("captionWrap").style.opacity = "0";
    }

    let nearest = null;
    for (let i = 1; i < timeline.scenes.length; i += 1) {
      const boundary = timeline.scenes[i].start;
      const d = t - boundary;
      if (d >= -0.26 && d <= 0.26 && (!nearest || Math.abs(d) < Math.abs(nearest.d))) {
        nearest = { d, boundary };
      }
    }
    if (nearest) {
      const p = ramp(nearest.d, -0.26, 0.26);
      const wave = Math.sin(Math.PI * p);
      $("transitionWipe").style.opacity = fixed(Math.pow(wave, 0.82) * 0.86);
      $("transitionWipe").style.transform = `translate3d(${px(lerp(-1260, 2020, p))},0,0) skewX(-16deg)`;
      $("flash").style.opacity = fixed(Math.pow(wave, 2.35) * 0.68);
    } else {
      $("transitionWipe").style.opacity = "0";
      $("flash").style.opacity = "0";
    }
  }

  /* ------------------------------------------------------------------ */
  /* Scene 1: hook                                                       */
  /* ------------------------------------------------------------------ */
  const hookCards = [
    { en: "Install Mod", zh: "安装模组" },
    { en: "Recently Updated", zh: "最近更新" },
    { en: "Mod Requirements", zh: "模组运行要求" },
    { en: "Changelog", zh: "更新日志" },
    { en: "View Profile", zh: "查看个人资料" },
    { en: "Compatibility Notes", zh: "兼容性说明" },
  ];
  let hookCardNodes = null;

  function renderHook(scene, local) {
    const kickerP = outCubic(ramp(local, 0.05, 0.48));
    $("hookKicker").style.opacity = fixed(kickerP);
    $("hookKicker").style.transform = `translate3d(${px((1 - kickerP) * -22)},${px((1 - kickerP) * 12)},0)`;

    const scanT = inOutCubic(ramp(local, 0.98, 4.52));
    const scanX = lerp(-130, 2045, scanT);
    const scanOpacity = outCubic(ramp(local, 0.82, 1.12)) * (1 - ramp(local, 4.4, 4.68));
    $("hookScan").style.opacity = fixed(scanOpacity);
    $("hookScan").style.transform = `translate3d(${px(scanX)},0,0)`;

    const strikeP = outCubic(ramp(local, 1.02, 1.9));
    $("hookStrike").style.width = `${(strikeP * 100).toFixed(2)}%`;
    $("hookStrike").style.opacity = fixed(strikeP);
    const enFade = inOutCubic(ramp(local, 1.32, 2.38));
    $("hookEn").style.opacity = (1 - 0.48 * enFade).toFixed(3);
    $("hookEn").style.transform = `translate3d(${px(-15 * enFade)},0,0)`;

    const arrowP = outCubic(ramp(local, 1.22, 1.95));
    $("hookArrow").style.opacity = fixed(arrowP);
    $("hookArrow").style.transform = `translate3d(${px(lerp(-24, 0, arrowP) + Math.sin(local * 2.2) * 4)},0,0)`;

    const zhP = outCubic(ramp(local, 1.5, 2.42));
    const zhScale = lerp(0.82, 1, zhP) + 0.009 * Math.sin(local * 2.6) * zhP;
    $("hookZh").style.opacity = fixed(zhP);
    $("hookZh").style.transform = `translate3d(${px((1 - zhP) * 28)},${px((1 - zhP) * 16)},0) scale(${zhScale.toFixed(4)})`;

    const subP = outCubic(ramp(local, 0.48, 0.95));
    $("hookSub").style.opacity = fixed(subP);
    $("hookSub").style.transform = `translate3d(0,${px((1 - subP) * 16)},0)`;

    if (!hookCardNodes) hookCardNodes = all(".hook-card");
    hookCardNodes.forEach((card, i) => {
      const enter = outCubic(ramp(local, 0.25 + i * 0.075, 0.72 + i * 0.075));
      const center = headPositions[i];
      const morph = outCubic(ramp(scanX, center - 135, center + 115));
      const en = card.querySelector(".hc-en");
      const zh = card.querySelector(".hc-zh");
      const check = card.querySelector(".hc-check");
      en.style.opacity = fixed(1 - morph);
      en.style.transform = `translate3d(0,${px(-11 * morph)},0) scale(${(1 - 0.035 * morph).toFixed(4)})`;
      en.style.filter = `blur(${px(2.2 * morph)})`;
      zh.style.opacity = fixed(morph);
      zh.style.transform = `translate3d(0,${px(12 * (1 - morph))},0) scale(${(0.965 + 0.035 * morph).toFixed(4)})`;
      const checkIn = outCubic(ramp(scanX, center - 30, center + 165));
      check.style.opacity = fixed(checkIn);
      check.style.transform = `scale(${Math.max(0.01, outBack(checkIn, 1.4)).toFixed(4)})`;
      const floatY = Math.sin(local * 1.45 + i * 0.8) * 2.4;
      card.style.opacity = fixed(enter);
      card.style.transform = `translate3d(0,${px((1 - enter) * 27 + floatY)},0) scale(${(1 + 0.022 * morph).toFixed(4)})`;
      card.style.borderColor = `rgba(${Math.round(lerp(125, 58, morph))},${Math.round(lerp(165, 240, morph))},${Math.round(lerp(255, 173, morph))},${(0.2 + 0.2 * morph).toFixed(3)})`;
      card.style.boxShadow = `0 18px 52px rgba(0,0,12,0.3), ${morph > 0.03 ? `0 0 ${px(28 * morph)} ${hexA("#3af0ad", 0.14 * morph)}` : "0 0 0 rgba(0,0,0,0)"}, inset 0 1px rgba(255,255,255,0.05)`;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Scene 2: reveal                                                     */
  /* ------------------------------------------------------------------ */
  let revealSteps = null;
  let orbitTags = null;

  function renderReveal(scene, local) {
    const eyebrowP = outCubic(ramp(local, 0.05, 0.46));
    $("revealEyebrow").style.opacity = fixed(eyebrowP);
    $("revealEyebrow").style.transform = `translate3d(${px(-18 * (1 - eyebrowP))},0,0)`;

    const l1 = outCubic(ramp(local, 0.13, 0.62));
    $("revealLine1").style.display = "inline-block";
    $("revealLine1").style.opacity = fixed(l1);
    $("revealLine1").style.transform = `translate3d(0,${px((1 - l1) * 36)},0)`;
    const l2 = outCubic(ramp(local, 0.24, 0.76));
    $("revealLine2").style.display = "inline-block";
    $("revealLine2").style.opacity = fixed(l2);
    $("revealLine2").style.transform = `translate3d(${px((1 - l2) * -18)},${px((1 - l2) * 36)},0) scale(${(0.92 + 0.08 * l2).toFixed(4)})`;

    const leadP = outCubic(ramp(local, 0.35, 0.82));
    $("revealLead").style.opacity = fixed(leadP);
    $("revealLead").style.transform = `translate3d(0,${px((1 - leadP) * 18)},0)`;

    if (!revealSteps) revealSteps = all(".reveal-step");
    revealSteps.forEach((step, i) => {
      const p = outCubic(ramp(local, 0.53 + i * 0.16, 1.02 + i * 0.16));
      const activeStart = 1.05 + i * 0.55;
      const glow = Math.sin(Math.PI * ramp(local, activeStart, activeStart + 0.66));
      step.style.opacity = fixed(p);
      step.style.transform = `translate3d(${px(-34 * (1 - p) + 6 * glow)},${px(Math.sin(local * 1.4 + i) * 1.5)},0) scale(${(0.985 + 0.015 * p + 0.008 * glow).toFixed(4)})`;
      step.style.borderColor = `rgba(${Math.round(lerp(137, 72, glow))},${Math.round(lerp(174, 222, glow))},${Math.round(lerp(255, 255, glow))},${(0.16 + 0.34 * glow).toFixed(3)})`;
      step.style.boxShadow = `inset 0 1px rgba(255,255,255,0.035), 0 0 ${px(26 * glow)} ${hexA("#4f9cff", 0.22 * glow)}, 0 12px 32px rgba(0,0,15,0.15)`;
      step.querySelector(".step-no").style.color = rampColor("#67e6ff", "#a8f7ff", glow);
    });

    const visualP = outCubic(ramp(local, 0.14, 0.86));
    $("revealVisual").style.opacity = fixed(visualP);
    $("revealVisual").style.transform = `translate3d(${px(lerp(200, 0, visualP))},${px((1 - visualP) * 24)},0)`;
    $("appFloat").style.transform = `translate3d(0,${px(Math.sin(local * 1.55) * 7)},0)`;

    const hotP = outCubic(ramp(local, 0.98, 1.38));
    const hotPulse = 0.76 + 0.24 * Math.sin(local * 4.4);
    $("revealHotspot").style.opacity = fixed(hotP * hotPulse);
    $("revealHotLabel").style.opacity = fixed(hotP);
    $("revealHotLabel").style.transform = `translate3d(0,${px(Math.sin(local * 2.1) * 2)},0)`;

    if (!orbitTags) orbitTags = all(".orbit-tag");
    const starts = [1.45, 2.03, 2.62];
    orbitTags.forEach((tag, i) => {
      const p = outCubic(ramp(local, starts[i], starts[i] + 0.46));
      tag.style.opacity = fixed(p);
      tag.style.transform = `translate3d(${px((1 - p) * (i === 1 ? -22 : 22))},${px((1 - p) * 18 + Math.sin(local * 1.9 + i * 1.4) * 5)},0) scale(${(0.88 + 0.12 * p).toFixed(4)})`;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Scene 3: static localization                                        */
  /* ------------------------------------------------------------------ */
  let staticTiles = null;

  function renderStatic(scene, local) {
    animateHead($("staticHead"), local, 0.04, 0.55);
    const heroP = outCubic(ramp(local, 0.12, 0.68));
    $("staticHero").style.opacity = fixed(heroP);
    $("staticHero").style.transform = `translate3d(${px((1 - heroP) * -36)},${px((1 - heroP) * 20 + Math.sin(local * 1.25) * 2)},0)`;

    const countP = outQuint(ramp(local, 0.34, 3.1));
    const value = Math.round(6641 * countP);
    const formatted = value.toLocaleString("en-US");
    if ($("staticNumber").textContent !== formatted) $("staticNumber").textContent = formatted;
    const pct = `${Math.round(countP * 100)}%`;
    if ($("staticPct").textContent !== pct) $("staticPct").textContent = pct;
    $("ringFg").style.strokeDashoffset = (502.655 * (1 - countP)).toFixed(2);
    $("staticBarFill").style.width = `${(countP * 100).toFixed(2)}%`;
    const unitP = outCubic(ramp(local, 0.38, 0.88));
    $("staticUnit").style.opacity = fixed(unitP);
    $("staticSub").style.opacity = fixed(outCubic(ramp(local, 0.55, 1.0)));

    if (!staticTiles) staticTiles = all(".static-tile");
    staticTiles.forEach((tile, i) => {
      const start = 2.68 + i * 0.205;
      const p = outCubic(ramp(local, start, start + 0.42));
      const checkP = outCubic(ramp(local, start + 0.26, start + 0.68));
      const check = tile.querySelector(".tile-check");
      const activeWave = Math.sin(Math.PI * ramp(local, start, start + 0.72));
      tile.style.opacity = fixed(p);
      tile.style.transform = `translate3d(${px((1 - p) * -32)},0,0) scale(${(0.955 + 0.045 * p + 0.012 * activeWave).toFixed(4)})`;
      tile.style.borderColor = `rgba(${Math.round(lerp(132, 74, activeWave))},${Math.round(lerp(168, 218, activeWave))},${Math.round(lerp(255, 255, activeWave))},${(0.17 + 0.26 * activeWave).toFixed(3)})`;
      tile.style.boxShadow = `inset 0 1px rgba(255,255,255,0.04), 0 12px 30px rgba(0,0,12,0.2), 0 0 ${px(24 * activeWave)} ${hexA("#4ebcff", 0.18 * activeWave)}`;
      check.style.opacity = fixed(checkP);
      check.style.transform = `scale(${Math.max(0.01, outBack(checkP, 1.5)).toFixed(4)}) rotate(${px(-18 * (1 - checkP))})`;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Scene 4: safe install                                               */
  /* ------------------------------------------------------------------ */
  let safeNodes = null;
  let safeBranches = null;

  function renderSafe(scene, local) {
    animateHead($("safeHead"), local, 0.04, 0.55);
    if (!safeNodes) safeNodes = [$("safeNode1"), $("safeNode2"), $("safeNode3")];
    const startTimes = [0.12, 0.28, 0.44];
    const active = [
      Math.sin(Math.PI * ramp(local, 0.42, 1.95)),
      Math.sin(Math.PI * ramp(local, 1.45, 3.28)),
      Math.sin(Math.PI * ramp(local, 2.95, 4.9)),
    ];
    safeNodes.forEach((node, i) => {
      const p = outCubic(ramp(local, startTimes[i], startTimes[i] + 0.46));
      const glow = active[i];
      const accent = i === 0 ? "#64dcff" : i === 1 ? "#5eeeff" : "#50f1b8";
      node.style.opacity = fixed(p);
      node.style.transform = `translate3d(0,${px((1 - p) * 29 + Math.sin(local * 1.45 + i) * 1.6)},0) scale(${(0.965 + 0.035 * p + 0.012 * glow).toFixed(4)})`;
      node.style.borderColor = hexA(accent, 0.18 + 0.4 * glow);
      node.style.boxShadow = `0 22px 52px rgba(0,0,15,0.3), inset 0 1px rgba(255,255,255,0.05), 0 0 ${px(34 * glow)} ${hexA(accent, 0.22 * glow)}`;
      node.querySelector(".step-tag").style.color = mixHex("#72ecff", "#b9faff", glow);
    });

    const hashP = outCubic(ramp(local, 1.62, 3.06));
    $("hashBar").style.width = `${(hashP * 100).toFixed(2)}%`;
    const hashDot = $("safeNode2").querySelector(".hash-dot");
    hashDot.style.background = mixHex("#6ba9dd", "#3af0ad", hashP);
    hashDot.style.boxShadow = `0 0 ${px(8 + 8 * hashP)} ${mixHex("#6ba9dd", "#3af0ad", hashP)}`;

    const packets = [
      { el: $("safePacket1"), start: 1.15, end: 2.45 },
      { el: $("safePacket2"), start: 2.65, end: 3.95 },
    ];
    packets.forEach((packet, i) => {
      const p = inOutCubic(ramp(local, packet.start, packet.end));
      const visible = local >= packet.start && local <= packet.end;
      packet.el.style.opacity = visible ? fixed(Math.pow(Math.sin(Math.PI * p), 0.6)) : "0";
      packet.el.style.transform = `translate3d(${px(lerp(-4, 62, p))},0,0) scale(${(0.8 + 0.35 * Math.sin(Math.PI * p)).toFixed(3)})`;
      packet.el.style.background = i === 0 ? "#b9f6ff" : "#a6ffdd";
      packet.el.style.boxShadow = `0 0 18px ${i === 0 ? "#42e6ff" : "#3af0ad"}`;
    });

    const buttonIn = outCubic(ramp(local, 0.78, 1.24));
    const buttonBack = outBack(ramp(local, 0.78, 1.36), 1.05);
    const clickTime = 3.25;
    const press = Math.exp(-Math.pow((local - clickTime) / 0.105, 2));
    const release = Math.exp(-Math.pow((local - clickTime - 0.2) / 0.16, 2));
    const clickGlow = Math.exp(-Math.pow((local - clickTime - 0.14) / 0.48, 2));
    const floatY = Math.sin(local * 1.5) * 2;
    const buttonScale = (0.82 + 0.18 * buttonBack) * (1 - 0.055 * press + 0.032 * release) * (1 + 0.008 * Math.sin(local * 4.2) * clickGlow);
    const buttonY = (1 - buttonIn) * 32 + floatY + 2 * press;
    $("safeButton").style.opacity = fixed(buttonIn);
    $("safeButton").style.transform = `translate3d(0,${px(buttonY)},0) scale(${buttonScale.toFixed(4)})`;
    $("safeButton").style.boxShadow = `0 20px 56px rgba(52,124,255,0.45), 0 0 ${px(52 * clickGlow)} rgba(70,206,255,${(0.32 + 0.32 * clickGlow).toFixed(3)}), inset 0 1px rgba(255,255,255,0.54)`;

    const shineP = outCubic(ramp(local, clickTime - 0.28, clickTime + 0.42));
    if (local >= clickTime - 0.28 && local <= clickTime + 0.42) {
      $("safeShine").style.opacity = "1";
      $("safeShine").style.transform = `skewX(-23deg) translateX(${px(lerp(-210, 700, shineP))})`;
    } else {
      $("safeShine").style.opacity = "0";
      $("safeShine").style.transform = "skewX(-23deg) translateX(-210px)";
    }
    [$("safePulse1"), $("safePulse2")].forEach((ring, i) => {
      const start = clickTime + i * 0.16;
      const p = ramp(local, start, start + 0.82);
      if (local >= start && local <= start + 0.82) {
        ring.style.opacity = fixed((1 - p) * 0.7);
        ring.style.transform = `scale(${(1 + 0.38 * outCubic(p)).toFixed(4)})`;
      } else {
        ring.style.opacity = "0";
      }
    });

    if (!safeBranches) safeBranches = [$("safeBackup"), $("safeRestore")];
    const branchStarts = [4.02, 5.5];
    safeBranches.forEach((branch, i) => {
      const p = outCubic(ramp(local, branchStarts[i], branchStarts[i] + 0.5));
      const status = branch.querySelector(".branch-status");
      const statusP = outCubic(ramp(local, branchStarts[i] + 0.26, branchStarts[i] + 0.65));
      branch.style.opacity = fixed(p);
      branch.style.transform = `translate3d(0,${px((1 - p) * 28 + Math.sin(local * 1.6 + i * 1.1) * 1.5)},0) scale(${(0.94 + 0.06 * p).toFixed(4)})`;
      status.style.opacity = fixed(statusP);
      status.style.transform = `scale(${Math.max(0.01, outBack(statusP, 1.3)).toFixed(4)})`;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Scene 5: realtime AI                                                */
  /* ------------------------------------------------------------------ */
  let aiTags = null;

  function renderAi(scene, local) {
    animateHead($("aiHead"), local, 0.04, 0.55);
    const beforeIn = outCubic(ramp(local, 0.12, 0.74));
    const afterIn = outCubic(ramp(local, 0.22, 0.84));
    const coreIn = outCubic(ramp(local, 0.22, 0.8));
    const sweepLinear = ramp(local, 2.12, 5.12);
    const sweep = inOutCubic(sweepLinear);
    const energy = Math.sin(Math.PI * ramp(local, 2.0, 5.3));

    $("aiBefore").style.opacity = fixed(beforeIn * lerp(1, 0.58, sweep));
    $("aiBefore").style.transform = `translate3d(${px(lerp(-96, 0, beforeIn))},${px(Math.sin(local * 1.25) * 2)},0) scale(${(0.965 + 0.035 * beforeIn - 0.018 * sweep).toFixed(4)})`;
    $("aiAfter").style.opacity = fixed(afterIn);
    $("aiAfter").style.transform = `translate3d(${px(lerp(96, 0, afterIn) + Math.sin(local * 1.25) * 1.5 * sweep)},${px(Math.sin(local * 1.25 + 0.4) * 1.6)},0) scale(${(0.965 + 0.035 * afterIn + 0.014 * sweep).toFixed(4)})`;
    $("aiAfter").style.clipPath = `inset(0 ${((1 - sweep) * 100).toFixed(3)}% 0 0 round 29px)`;
    $("aiAfter").style.filter = `brightness(${(1 + 0.065 * energy + 0.04 * sweep).toFixed(3)})`;
    $("aiAfter").style.boxShadow = `0 28px 70px rgba(0,0,14,0.42), 0 0 ${px(42 * sweep)} rgba(58,240,173,${(0.14 * sweep).toFixed(3)}), inset 0 1px rgba(255,255,255,0.055)`;

    const sweepOpacity = local >= 1.94 && local <= 5.36 ? Math.pow(Math.sin(Math.PI * ramp(local, 1.94, 5.36)), 0.55) : 0;
    $("aiSweep").style.opacity = fixed(sweepOpacity);
    $("aiSweep").style.transform = `translate3d(${px(lerp(-3, 690, sweep))},0,0)`;

    $("aiCore").style.opacity = fixed(coreIn);
    $("aiCore").style.transform = `translate3d(0,${px((1 - coreIn) * 18)},0)`;
    const ringScale = 1 + 0.03 * Math.sin(local * 3.1) + 0.1 * energy;
    $("orbRing").style.transform = `rotate(${(local * 38 + 205 * sweep).toFixed(2)}deg) scale(${ringScale.toFixed(4)})`;
    $("orbRing").style.opacity = fixed(coreIn * (0.58 + 0.38 * energy));
    const orbScale = 1 + 0.034 * Math.sin(local * 3.4) + 0.07 * energy;
    $("aiOrb").style.transform = `scale(${orbScale.toFixed(4)})`;
    $("aiOrb").style.boxShadow = `0 0 ${px(34 + 18 * energy)} rgba(88,177,255,${(0.68 + 0.24 * energy).toFixed(3)}), 0 0 ${px(80 + 30 * energy)} rgba(103,86,255,${(0.38 + 0.24 * energy).toFixed(3)}), inset -9px -12px 26px rgba(10,9,58,0.43), inset 7px 8px 22px rgba(213,249,255,0.28)`;
    $("orbSparkA").style.transform = `rotate(${(local * 45).toFixed(2)}deg) scale(${(0.9 + 0.25 * Math.sin(local * 4.2)).toFixed(3)})`;
    $("orbSparkB").style.transform = `rotate(${(-local * 38).toFixed(2)}deg) scale(${(0.9 + 0.25 * Math.cos(local * 4)).toFixed(3)})`;

    const beamStrength = coreIn * (0.26 + 0.68 * energy);
    $("beamLeft").style.opacity = fixed(beamStrength);
    $("beamRight").style.opacity = fixed(beamStrength);
    $("beamLeft").style.boxShadow = `0 0 ${px(15 + 18 * energy)} rgba(76,207,255,0.7)`;
    $("beamRight").style.boxShadow = `0 0 ${px(15 + 18 * energy)} rgba(76,207,255,0.7)`;
    const dotP = mod(local * 1.55, 1);
    $("beamDotRight").style.left = "214px";
    $("beamDotLeft").style.left = "0px";
    $("beamDotRight").style.opacity = fixed(beamStrength * Math.pow(Math.sin(Math.PI * dotP), 0.5));
    $("beamDotLeft").style.opacity = fixed(beamStrength * Math.pow(Math.sin(Math.PI * mod(dotP + 0.5, 1)), 0.5));
    $("beamDotRight").style.transform = `translate3d(${px(lerp(0, 38, dotP))},0,0)`;
    $("beamDotLeft").style.transform = `translate3d(${px(lerp(-38, 0, mod(dotP + 0.5, 1)))},0,0)`;

    if (!aiTags) aiTags = all(".ai-tag");
    const tagStarts = [3.28, 3.82, 4.36, 4.9, 5.44];
    aiTags.forEach((tag, i) => {
      const p = outCubic(ramp(local, tagStarts[i], tagStarts[i] + 0.42));
      tag.style.opacity = fixed(p);
      tag.style.transform = `translate3d(0,${px((1 - p) * 22)},0) scale(${(0.88 + 0.12 * p).toFixed(4)})`;
      tag.style.borderColor = `rgba(${Math.round(lerp(105, 58, p))},${Math.round(lerp(203, 240, p))},${Math.round(lerp(255, 185, p))},${(0.26 + 0.12 * p).toFixed(3)})`;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Scene 6: providers and model selector                               */
  /* ------------------------------------------------------------------ */
  const providers = [
    { name: "OpenCode Go", short: "OpenCode Go", sub: "订阅额度", tag: "订阅额度", color: "#4f8cff", url: "https://opencode.ai/inference/go/openai/v1", models: ["deepseek-v4.1-flash"], free: [false, false, false] },
    { name: "DeepSeek 官方", short: "DeepSeek 官方", sub: "官方 API", tag: "官方 API", color: "#4ad8ff", url: "https://api.deepseek.com", models: ["deepseek-flash", "deepseek-v4-pro"], free: [false, false, false] },
    { name: "智谱 BigModel", short: "智谱 BigModel", sub: "含官方免费模型", tag: "含官方免费模型", color: "#aa7dff", url: "https://open.bigmodel.cn/api/paas/v4", models: ["glm-4.7-flash", "glm-4.5-flash", "glm-5.4"], free: [true, true, false] },
    { name: "通义千问", short: "通义千问", sub: "阿里云百炼", tag: "百炼", color: "#ff9f5c", url: "https://dashscope.aliyuncs.com/compatible-mode/v1", models: ["qwen3.8-flash", "qwen-plus", "qwen-max"], free: [false, false, false] },
    { name: "豆包", short: "豆包", sub: "火山方舟", tag: "火山方舟", color: "#659fff", url: "https://ark.cn-beijing.volces.com/api/v3", models: ["doubao-seed-2-1-turbo", "doubao-seed-2-1-pro", "doubao-pro-256k"], free: [false, false, false] },
    { name: "Kimi", short: "Kimi", sub: "月之暗面", tag: "月之暗面", color: "#bd80ff", url: "https://api.moonshot.cn/v1", models: ["kimi-k3.1-pro", "kimi-k3", "kimi-k2.7-code"], free: [false, false, false] },
    { name: "MiniMax", short: "MiniMax", sub: "国内兼容接口", tag: "国内兼容接口", color: "#ff79c8", url: "https://api.minimax.cn/v1", models: ["MiniMax-M3.1-Flash", "MiniMax-M4-Highspeed", "MiniMax-M4"], free: [false, false, false] },
    { name: "硅基流动", short: "硅基流动", sub: "含免费模型", tag: "含免费模型", color: "#45edba", url: "https://api.siliconflow.cn/v1", models: ["THUDM/GLM-Z1-9B-0414", "deepseek-ai/DeepSeek-V4.1-Flash", "Qwen/Qwen3.8-27B"], free: [true, false, false] },
    { name: "OpenRouter", short: "OpenRouter", sub: ":free 免费模型", tag: "含 :free", color: "#8390ff", url: "https://openrouter.ai/api/v1", models: ["z-ai/glm-5.3:free", "google/gemma-4-31b-it:free", "nvidia/nemotron-3.5-lightning:free"], free: [true, true, true] },
    { name: "OpenAI", short: "OpenAI", sub: "GPT 模型", tag: "OpenAI", color: "#36e0c4", url: "https://api.openai.com/v1", models: ["gpt-4o-mini", "gpt-4.1-mini"], free: [false, false, false] },
    { name: "Anthropic", short: "Anthropic", sub: "原生协议", tag: "原生协议", color: "#ffa36b", url: "https://api.anthropic.com/v1", models: ["claude-sonnet-4-20250514", "claude-3-5-haiku-latest"], free: [false, false, false] },
    { name: "Gemini", short: "Gemini", sub: "OpenAI 兼容", tag: "OpenAI 兼容", color: "#59a8ff", url: "https://generativelanguage.googleapis.com/v1beta/openai", models: ["gemini-2.5-flash", "gemini-2.5-pro"], free: [false, false, false] },
  ];
  const providerSequence = [2, 3, 4, 5, 6, 1, 8, 7, 0, 2];
  let providerChips = null;
  let modelRows = null;
  let lastProviderIndex = -1;
  let lastConcValue = -1;
  let lastConcMode = "";
  let lastStaticValue = -1;

  function initProviders() {
    const grid = $("providerGrid");
    providers.forEach((provider, index) => {
      const chip = document.createElement("div");
      chip.className = "provider-chip";
      chip.style.setProperty("--provider-color", provider.color);
      chip.innerHTML = `<i class="chip-dot"></i><span class="chip-text"><b>${provider.short}</b><small>${provider.sub}</small></span>`;
      grid.appendChild(chip);
    });
    providerChips = all(".provider-chip");
    modelRows = all(".model-row");
  }

  function updateModelConsole(index, local) {
    if (index !== lastProviderIndex) {
      lastProviderIndex = index;
      const provider = providers[index];
      $("selectedProvider").textContent = provider.name;
      $("selectedTag").textContent = provider.tag;
      $("selectedTag").style.color = provider.color;
      $("selectedTag").style.background = hexA(provider.color, 0.12);
      $("selectedTag").style.border = `1px solid ${hexA(provider.color, 0.24)}`;
      $("selectedUrl").textContent = provider.url;
      modelRows.forEach((row, rowIndex) => {
        const name = provider.models[rowIndex] || "";
        row.style.display = name ? "flex" : "none";
        const label = row.querySelector("span");
        if (label) label.textContent = name;
        const free = row.querySelector(".model-free");
        if (free) free.style.display = provider.free[rowIndex] ? "inline-block" : "none";
      });
    }
    const provider = providers[index];
    $("modelConsole").style.borderColor = hexA(provider.color, 0.33);
    $("modelConsole").style.boxShadow = `0 26px 64px rgba(0,0,15,0.36), 0 0 42px ${hexA(provider.color, 0.1)}, inset 0 1px rgba(255,255,255,0.055)`;
    modelRows.forEach((row, rowIndex) => {
      row.classList.toggle("active", rowIndex === 0);
    });
    const fetchHot = Math.exp(-Math.pow((local - 1.35) / 0.6, 2));
    const manualHot = outCubic(ramp(local, 6.35, 6.85));
    $("fetchBtn").style.boxShadow = `0 10px 27px rgba(55,139,255,${(0.28 + 0.25 * fetchHot).toFixed(3)}), 0 0 ${px(24 * fetchHot)} rgba(67,216,255,${(0.36 * fetchHot).toFixed(3)})`;
    $("fetchBtn").style.filter = `brightness(${(1 + 0.08 * fetchHot).toFixed(3)})`;
    $("manualBtn").style.background = `rgba(95,129,220,${(0.11 + 0.18 * manualHot).toFixed(3)})`;
    $("manualBtn").style.borderColor = `rgba(${Math.round(lerp(127, 110, manualHot))},${Math.round(lerp(163, 218, manualHot))},255,${(0.27 + 0.48 * manualHot).toFixed(3)})`;
    $("manualBtn").style.color = mixHex("#d9e7ff", "#ffffff", manualHot);
    $("manualBtn").style.boxShadow = `0 0 ${px(25 * manualHot)} rgba(106,155,255,${(0.34 * manualHot).toFixed(3)})`;
  }

  function renderModels(scene, local) {
    animateHead($("modelsHead"), local, 0.04, 0.55);
    const panelIn = outCubic(ramp(local, 0.1, 0.68));
    const consoleIn = outCubic(ramp(local, 0.2, 0.78));
    $("providerPanel").style.opacity = fixed(panelIn);
    $("providerPanel").style.transform = `translate3d(${px(-60 * (1 - panelIn))},${px((1 - panelIn) * 20 + Math.sin(local * 1.3) * 1.5)},0)`;
    $("modelConsole").style.opacity = fixed(consoleIn);
    $("modelConsole").style.transform = `translate3d(${px(68 * (1 - consoleIn))},${px((1 - consoleIn) * 20 + Math.sin(local * 1.3 + 0.8) * 1.6)},0)`;

    const cycleStart = 0.88;
    const stepDuration = 0.56;
    const cycle = Math.floor((local - cycleStart) / stepDuration);
    const selectedIndex = cycle < 0 ? 0 : cycle >= providerSequence.length ? providerSequence[providerSequence.length - 1] : providerSequence[cycle];
    updateModelConsole(selectedIndex, local);

    providerChips.forEach((chip, i) => {
      const provider = providers[i];
      const p = outCubic(ramp(local, 0.26 + i * 0.048, 0.72 + i * 0.048));
      const active = i === selectedIndex && local > 0.72;
      const floatY = Math.sin(local * 1.45 + i * 0.65) * 0.9;
      chip.style.opacity = fixed(p * (active ? 1 : 0.72));
      chip.style.transform = `translate3d(0,${px((1 - p) * 25 + floatY)},0) scale(${active ? 1.045 : 1})`;
      chip.style.background = active ? `linear-gradient(135deg,${hexA(provider.color, 0.22)},${hexA(provider.color, 0.075)})` : "rgba(255,255,255,0.04)";
      chip.style.borderColor = active ? hexA(provider.color, 0.66) : "rgba(143,177,255,0.14)";
      chip.style.boxShadow = active ? `0 10px 32px ${hexA(provider.color, 0.22)}, inset 0 1px rgba(255,255,255,0.08)` : "none";
      chip.querySelector(".chip-text b").style.color = active ? "#ffffff" : "#e7efff";
    });
  }

  /* ------------------------------------------------------------------ */
  /* Scene 7: free models vs API key vs Ollama                           */
  /* ------------------------------------------------------------------ */
  let freeCards = null;

  function renderFree(scene, local) {
    animateHead($("freeHead"), local, 0.04, 0.55);
    if (!freeCards) freeCards = [$("freeCard1"), $("freeCard2"), $("freeCard3")];
    const c2 = scene._chunks[2].localStart - 0.08;
    const c3 = scene._chunks[3].localStart - 0.08;
    const secondOn = outCubic(ramp(local, c2, c2 + 0.42));
    const thirdOn = outCubic(ramp(local, c3, c3 + 0.42));
    const focus = [1 - secondOn, secondOn - thirdOn, thirdOn];
    const accents = ["#3edfff", "#73a4ff", "#46f0b4"];
    freeCards.forEach((card, i) => {
      const p = outCubic(ramp(local, 0.16 + i * 0.13, 0.64 + i * 0.13));
      const f = clamp(focus[i]);
      const breathe = Math.sin(local * 3.8 + i * 1.5) * 0.004 * f;
      card.style.opacity = fixed(p * lerp(0.61, 1, f));
      card.style.transform = `translate3d(0,${px((1 - p) * 38 + lerp(12, -5, f) + Math.sin(local * 1.3 + i * 0.9) * 1.8)},0) scale(${(lerp(0.972, 1.018, f) + breathe).toFixed(4)})`;
      card.style.borderColor = hexA(accents[i], lerp(0.18, 0.78, f));
      card.style.boxShadow = `0 25px 62px rgba(0,0,15,0.36), 0 0 ${px(48 * f)} ${hexA(accents[i], 0.17 * f)}, inset 0 1px rgba(255,255,255,0.06)`;
      card.style.filter = `saturate(${lerp(0.72, 1.08, f).toFixed(3)}) brightness(${lerp(0.8, 1.04, f).toFixed(3)})`;
      const icon = card.querySelector(".free-icon");
      icon.style.transform = `translate3d(0,${px(Math.sin(local * 1.9 + i * 1.2) * 2.5 * f)},0) scale(${(lerp(0.96, 1.045, f)).toFixed(4)})`;
      icon.style.boxShadow = `inset 0 1px rgba(255,255,255,0.06), 0 0 ${px(28 * f)} ${hexA(accents[i], 0.22 * f)}`;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Scene 8: privacy and concurrency                                    */
  /* ------------------------------------------------------------------ */
  let concNodes = null;
  const concSequence = [1, 2, 3, 4, 5, 6, 7, 8, 2];

  function concModeText(value) {
    if (value === 1) return "稳定优先 · 最省额度";
    if (value === 2) return "均衡推荐 · 默认";
    if (value <= 4) return "均衡加速";
    if (value <= 6) return "高效并发";
    return "极速冲刺 · 注意限流";
  }

  function renderControl(scene, local) {
    animateHead($("controlHead"), local, 0.04, 0.55);
    if (!concNodes) concNodes = all(".conc-node");
    const leftIn = outCubic(ramp(local, 0.12, 0.72));
    const rightIn = outCubic(ramp(local, 0.22, 0.82));
    const secondPhrase = scene._chunks[1].localStart;
    const focusRight = outCubic(ramp(local, secondPhrase - 0.12, secondPhrase + 0.38));

    $("privacyCard").style.opacity = fixed(leftIn * lerp(1, 0.78, focusRight));
    $("privacyCard").style.transform = `translate3d(${px(-74 * (1 - leftIn))},${px((1 - leftIn) * 20 + Math.sin(local * 1.35) * 1.6)},0) scale(${(0.98 + 0.02 * leftIn + 0.012 * (1 - focusRight)).toFixed(4)})`;
    $("privacyCard").style.borderColor = `rgba(${Math.round(lerp(58, 126, focusRight))},${Math.round(lerp(240, 162, focusRight))},${Math.round(lerp(173, 240, focusRight))},${lerp(0.55, 0.16, focusRight).toFixed(3)})`;
    $("privacyCard").style.boxShadow = `0 26px 64px rgba(0,0,14,0.38), 0 0 ${px(38 * (1 - focusRight))} rgba(58,240,173,${(0.18 * (1 - focusRight)).toFixed(3)}), inset 0 1px rgba(255,255,255,0.05)`;

    $("concurrencyCard").style.opacity = fixed(rightIn * lerp(0.82, 1, focusRight));
    $("concurrencyCard").style.transform = `translate3d(${px(74 * (1 - rightIn))},${px((1 - rightIn) * 20 + Math.sin(local * 1.35 + 0.8) * 1.6)},0) scale(${(0.98 + 0.02 * rightIn + 0.012 * focusRight).toFixed(4)})`;
    $("concurrencyCard").style.borderColor = `rgba(94,223,255,${(0.17 + 0.38 * focusRight).toFixed(3)})`;
    $("concurrencyCard").style.boxShadow = `0 26px 64px rgba(0,0,14,0.38), 0 0 ${px(40 * focusRight)} rgba(94,223,255,${(0.17 * focusRight).toFixed(3)}), inset 0 1px rgba(255,255,255,0.05)`;

    const animStart = secondPhrase + 0.05;
    const stepDuration = 0.19;
    let value = 2;
    if (local >= animStart) {
      const index = Math.min(concSequence.length - 1, Math.floor((local - animStart) / stepDuration));
      value = concSequence[index];
    }
    const stepPhase = local >= animStart ? mod((local - animStart) / stepDuration, 1) : 0;
    const pop = local >= animStart && local < animStart + concSequence.length * stepDuration ? Math.exp(-stepPhase * 6.5) : 0;
    const color = rampColor("#62e7ff", "#ffc069", (value - 1) / 7);
    if ($("concValue").textContent !== String(value)) $("concValue").textContent = String(value);
    $("concValue").style.color = color;
    $("concValue").style.textShadow = `0 0 32px ${hexA(color, 0.34)}`;
    $("concValue").style.transform = `scale(${(1 + 0.1 * pop).toFixed(4)})`;
    $("concFill").style.width = `${(29 + 754 * ((value - 1) / 7)).toFixed(2)}px`;
    const mode = concModeText(value);
    if ($("concMode").textContent !== mode) $("concMode").textContent = mode;
    $("concMode").style.color = color;
    $("concMode").style.background = hexA(color, 0.11);
    $("concMode").style.borderColor = hexA(color, 0.3);
    concNodes.forEach((node, i) => {
      const number = i + 1;
      const filled = number <= value;
      const nodeColor = rampColor("#38e3ff", "#ffb45a", i / 7);
      const active = number === value;
      node.style.background = filled ? nodeColor : "rgba(17,31,64,0.95)";
      node.style.color = filled ? "#061326" : "#7f93c2";
      node.style.borderColor = filled ? hexA("#ffffff", 0.38) : "rgba(123,157,231,0.23)";
      node.style.boxShadow = filled ? (active ? `0 0 0 5px ${hexA(nodeColor, 0.16)}, 0 0 ${px(26 + 9 * pop)} ${hexA(nodeColor, 0.65)}` : `0 0 12px ${hexA(nodeColor, 0.22)}`) : "none";
      node.style.transform = `scale(${active ? 1.13 + 0.07 * pop : filled ? 1.02 : 1})`;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Scene 9: call to action                                             */
  /* ------------------------------------------------------------------ */
  let ctaChips = null;

  function renderCta(scene, local) {
    const markP = outCubic(ramp(local, 0.08, 0.72));
    $("ctaMarkWrap").style.opacity = fixed(markP);
    $("ctaMarkWrap").style.transform = `translate3d(0,${px((1 - markP) * -18 + Math.sin(local * 1.7) * 3)},0) scale(${lerp(0.28, 1, markP).toFixed(4)}) rotate(${lerp(-42, 0, markP).toFixed(2)}deg)`;

    const kickerP = outCubic(ramp(local, 0.36, 0.82));
    $("ctaKicker").style.opacity = fixed(kickerP);
    $("ctaKicker").style.transform = `translate3d(0,${px((1 - kickerP) * 16)},0)`;
    const brandP = outCubic(ramp(local, 0.47, 0.99));
    $("ctaBrand").style.opacity = fixed(brandP);
    $("ctaBrand").style.transform = `translate3d(0,${px((1 - brandP) * 34)},0)`;
    const productP = outCubic(ramp(local, 0.66, 1.16));
    $("ctaProduct").style.opacity = fixed(productP);
    $("ctaProduct").style.transform = `translate3d(0,${px((1 - productP) * 34)},0) scale(${(0.86 + 0.14 * productP + 0.006 * Math.sin(local * 2.5) * productP).toFixed(4)})`;
    const tagP = outCubic(ramp(local, 0.88, 1.38));
    $("ctaTagline").style.opacity = fixed(tagP);
    $("ctaTagline").style.transform = `translate3d(0,${px((1 - tagP) * 22)},0)`;

    if (!ctaChips) ctaChips = all(".cta-chip");
    ctaChips.forEach((chip, i) => {
      const start = 1.04 + i * 0.11;
      const p = outCubic(ramp(local, start, start + 0.38));
      chip.style.opacity = fixed(p);
      chip.style.transform = `translate3d(0,${px((1 - p) * 20 + Math.sin(local * 1.55 + i * 0.8) * 1.6)},0) scale(${(0.88 + 0.12 * p).toFixed(4)})`;
      chip.style.borderColor = `rgba(117,174,255,${(0.24 + 0.1 * p).toFixed(3)})`;
    });

    const buttonRaw = ramp(local, 1.4, 1.94);
    const buttonP = buttonRaw <= 0 ? 0 : outCubic(buttonRaw);
    const buttonBack = buttonRaw <= 0 ? 0 : outBack(buttonRaw, 1.25);
    const btnBreath = 1 + 0.012 * Math.sin(local * 4.1) * buttonP;
    $("ctaButtonWrap").style.opacity = fixed(buttonP);
    $("ctaButtonWrap").style.transform = `translate3d(0,${px((1 - buttonP) * 28 + Math.sin(local * 1.65) * 1.5 * buttonP)},0) scale(${Math.max(0.01, buttonBack * btnBreath).toFixed(4)})`;
    const heat = 0.5 + 0.5 * Math.sin(local * 2.2);
    $("ctaButton").style.boxShadow = `0 22px 62px rgba(54,134,255,${(0.42 + 0.12 * heat).toFixed(3)}), 0 0 ${px(58 + 16 * heat)} rgba(78,177,255,${(0.2 + 0.12 * heat).toFixed(3)}), inset 0 1px rgba(255,255,255,0.58)`;

    const shineLoop = mod(local - 2.0, 2.35);
    if (local >= 2.0 && shineLoop <= 0.62) {
      const sp = outCubic(shineLoop / 0.62);
      $("ctaShine").style.opacity = fixed(Math.sin(Math.PI * clamp(shineLoop / 0.62)));
      $("ctaShine").style.transform = `skewX(-24deg) translateX(${px(lerp(-230, 720, sp))})`;
    } else {
      $("ctaShine").style.opacity = "0";
      $("ctaShine").style.transform = "skewX(-24deg) translateX(-230px)";
    }

    if (local >= 2.02) {
      const ringLoop = mod(local - 2.02, 1.65);
      const rp = ringLoop / 0.92;
      if (rp <= 1) {
        $("ctaRing").style.opacity = fixed((1 - rp) * 0.68);
        $("ctaRing").style.transform = `scale(${(1 + 0.25 * outCubic(rp)).toFixed(4)})`;
      } else {
        $("ctaRing").style.opacity = "0";
      }
    } else {
      $("ctaRing").style.opacity = "0";
    }
    const metaP = outCubic(ramp(local, 1.74, 2.24));
    $("ctaMeta").style.opacity = fixed(metaP);
    $("ctaMeta").style.transform = `translate3d(0,${px((1 - metaP) * 13)},0)`;
    const noteP = outCubic(ramp(local, 1.98, 2.48));
    $("ctaNote").style.opacity = fixed(noteP);
    $("ctaNote").style.transform = `translate3d(0,${px((1 - noteP) * 10)},0)`;
  }

  const renderers = {
    hook: renderHook,
    reveal: renderReveal,
    static: renderStatic,
    safe: renderSafe,
    ai: renderAi,
    models: renderModels,
    free: renderFree,
    control: renderControl,
    cta: renderCta,
  };

  /* ------------------------------------------------------------------ */
  /* Public API used by the headless renderer                            */
  /* ------------------------------------------------------------------ */
  window.configure = (config) => {
    timeline = config;
    buildParticles();
    buildProgress();
    prepareChunks();
    initProviders();
    return { scenes: timeline.scenes.length, particles: particles.length };
  };

  window.renderAt = (time) => {
    if (!timeline) throw new Error("configure(timeline) must be called first");
    const t = clamp(time, 0, timeline.totalDuration);
    renderBackground(t);

    let currentScene = timeline.scenes[timeline.scenes.length - 1];
    let currentIndex = timeline.scenes.length - 1;
    for (let i = 0; i < timeline.scenes.length; i += 1) {
      if (t >= timeline.scenes[i].start && t < timeline.scenes[i].start + timeline.scenes[i].duration) {
        currentScene = timeline.scenes[i];
        currentIndex = i;
        break;
      }
    }

    timeline.scenes.forEach((scene, index) => {
      const el = $(`scene-${scene.id}`);
      const local = t - scene.start;
      const last = index === timeline.scenes.length - 1;
      const first = index === 0;
      const innerStart = first ? -999 : -0.18;
      const innerEnd = last ? 999 : scene.duration + 0.18;
      if (local < innerStart || local > innerEnd) {
        el.style.display = "none";
        return;
      }
      const inP = first ? 1 : smooth(ramp(local, -0.16, 0.18));
      const outP = last ? 1 : 1 - smooth(ramp(local, scene.duration - 0.18, scene.duration + 0.08));
      const opacity = inP * outP;
      if (opacity <= 0.002) {
        el.style.display = "none";
        return;
      }
      el.style.display = "block";
      el.style.opacity = fixed(opacity);
      el.style.transform = `translate3d(0,${px((1 - inP) * 24 - (1 - outP) * 20)},0)`;
      el.style.filter = opacity < 0.995 ? `blur(${px((1 - opacity) * 1.6)})` : "none";
      // Non-first scenes pre-roll their entrance while the luminous wipe is
      // still crossing the screen, so there is never an empty transition beat.
      renderers[scene.id](scene, first ? local : local + 0.14);
    });

    renderChrome(t, currentScene, currentIndex);
    return { time: t, scene: currentScene.id };
  };

  window.promoReady = () =>
    Promise.all(
      Array.from(document.images).map((img) =>
        img.complete ? Promise.resolve() : new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; }),
      ),
    ).then(() => document.fonts.ready);
})();
