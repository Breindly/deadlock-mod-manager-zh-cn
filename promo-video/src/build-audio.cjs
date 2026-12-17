#!/usr/bin/env node
"use strict";

/**
 * Original cinematic-electronic promo score + voice mix (v2).
 *
 * Sound design goals:
 * - keep the center channel clear for natural neural narration
 * - warm, slow-attack pads with a musical Bm7 -> Gmaj9 -> Dmaj7 -> Aadd9 loop
 * - sparse glass bells with stereo echoes instead of busy arcade arpeggios
 * - half-time soft drums, warm sub bass, and quiet transition sweeps
 * - smooth narration-controlled ducking and clean loudness headroom
 *
 * Everything is synthesized locally from sine/noise math. No samples,
 * soundfonts, third-party music, or cloud audio generation are used.
 */

const fs = require("node:fs");
const path = require("node:path");

const promoRoot = path.resolve(__dirname, "..");
const timeline = JSON.parse(fs.readFileSync(path.join(__dirname, "timeline.json"), "utf8"));
const SR = 48000;
const duration = timeline.totalDuration;
const totalSamples = Math.round(duration * SR);
const voiceDir = path.join(promoRoot, "audio", "voice");
const audioDir = path.join(promoRoot, "audio");
const deliveryDir = path.join(promoRoot, "交付");
fs.mkdirSync(audioDir, { recursive: true });
fs.mkdirSync(deliveryDir, { recursive: true });

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, p) => a + (b - a) * p;
const ramp = (x, a, b) => clamp((x - a) / (b - a));
const midi = (note) => 440 * Math.pow(2, (note - 69) / 12);
const TAU = Math.PI * 2;

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function readWav(file) {
  const buffer = fs.readFileSync(file);
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error(`Not a RIFF/WAVE file: ${file}`);
  }
  let offset = 12;
  let fmt = null;
  let data = null;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt ") {
      fmt = {
        format: buffer.readUInt16LE(body),
        channels: buffer.readUInt16LE(body + 2),
        sampleRate: buffer.readUInt32LE(body + 4),
        byteRate: buffer.readUInt32LE(body + 8),
        bits: buffer.readUInt16LE(body + 14),
      };
    } else if (id === "data") {
      data = buffer.subarray(body, body + size);
      break;
    }
    offset = body + size + (size % 2);
  }
  if (!fmt || !data) throw new Error(`Incomplete WAV: ${file}`);
  if (fmt.format !== 1 || fmt.bits !== 16) throw new Error(`Expected PCM16 WAV: ${file}`);
  const count = Math.floor(data.length / 2 / fmt.channels);
  const mono = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    let sum = 0;
    for (let c = 0; c < fmt.channels; c += 1) sum += data.readInt16LE((i * fmt.channels + c) * 2) / 32768;
    mono[i] = sum / fmt.channels;
  }
  return { sampleRate: fmt.sampleRate, samples: mono };
}

function resampleLinear(samples, fromRate, toRate) {
  if (fromRate === toRate) return samples;
  const ratio = fromRate / toRate;
  const length = Math.floor(samples.length / ratio);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    out[i] = lerp(samples[i0] || 0, samples[i0 + 1] || samples[i0] || 0, frac);
  }
  return out;
}

function writeWav(file, left, right) {
  const channels = 2;
  const bytesPerSample = 2;
  const dataSize = left.length * channels * bytesPerSample;
  const buffer = Buffer.allocUnsafe(44 + dataSize);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(SR, 24);
  buffer.writeUInt32LE(SR * channels * bytesPerSample, 28);
  buffer.writeUInt16LE(channels * bytesPerSample, 32);
  buffer.writeUInt16LE(bytesPerSample * 8, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);
  let cursor = 44;
  for (let i = 0; i < left.length; i += 1) {
    buffer.writeInt16LE(Math.round(clamp(left[i], -1, 1) * 32767), cursor);
    buffer.writeInt16LE(Math.round(clamp(right[i], -1, 1) * 32767), cursor + 2);
    cursor += 4;
  }
  fs.writeFileSync(file, buffer);
}

/* ------------------------------------------------------------------ */
/* Original score · 100 BPM · half-time cinematic-electronic            */
/* ------------------------------------------------------------------ */
const musicL = new Float32Array(totalSamples);
const musicR = new Float32Array(totalSamples);
const sfxL = new Float32Array(totalSamples);
const sfxR = new Float32Array(totalSamples);
const BPM = 100;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;

// Warm four-chord loop in D major / relative B minor.
const chords = [
  {
    name: "Bm7",
    bass: midi(47), // B2
    pad: [midi(59), midi(62), midi(66), midi(69)], // B3 D4 F#4 A4
    bells: [midi(71), midi(74), midi(78), midi(81)], // B4 D5 F#5 A5
  },
  {
    name: "Gmaj9",
    bass: midi(43), // G2
    pad: [midi(55), midi(59), midi(62), midi(66)], // G3 B3 D4 F#4
    bells: [midi(67), midi(71), midi(74), midi(78)], // G4 B4 D5 F#5
  },
  {
    name: "Dmaj9",
    bass: midi(50), // D3
    pad: [midi(54), midi(57), midi(61), midi(64)], // F#3 A3 C#4 E4
    bells: [midi(66), midi(69), midi(73), midi(76)], // F#4 A4 C#5 E5
  },
  {
    name: "Aadd9",
    bass: midi(45), // A2
    pad: [midi(52), midi(57), midi(59), midi(61), midi(64)], // E3 A3 B3 C#4 E4
    bells: [midi(69), midi(71), midi(73), midi(76)], // A4 B4 C#5 E5
  },
];

function addWarmPads() {
  const bars = Math.ceil(duration / BAR);
  const attack = 0.62;
  const release = 0.9;
  for (let bar = 0; bar < bars; bar += 1) {
    const chord = chords[bar % chords.length];
    const startTime = bar * BAR;
    const start = Math.round(startTime * SR);
    const length = Math.min(Math.round((BAR + release + 0.18) * SR), totalSamples - start);
    for (let n = 0; n < length; n += 1) {
      const t = n / SR;
      let env;
      if (t < BAR) env = Math.pow(clamp(t / attack), 1.4);
      else env = Math.pow(clamp(1 - (t - BAR) / release), 1.6);
      const slowSwell = 0.86 + 0.14 * Math.sin((Math.min(t, BAR) / BAR) * Math.PI);
      let l = 0;
      let r = 0;
      for (let v = 0; v < chord.pad.length; v += 1) {
        const f = chord.pad[v];
        const position = chord.pad.length === 1 ? 0 : (v / (chord.pad.length - 1)) * 2 - 1;
        const pan = position * 0.72;
        const gl = Math.cos((pan + 1) * Math.PI * 0.25);
        const gr = Math.sin((pan + 1) * Math.PI * 0.25);
        // Slow phase drift acts like gentle analog chorus, without harsh saw waves.
        const phL = TAU * f * 0.9978 * t + 0.17 * Math.sin(TAU * 0.11 * t + v * 0.83);
        const phR = TAU * f * 1.0022 * t + 0.17 * Math.sin(TAU * 0.13 * t + v * 0.71 + 0.6);
        const waveL =
          Math.sin(phL) +
          0.18 * Math.sin(phL * 2 + 0.2 + 0.08 * Math.sin(TAU * 0.09 * t)) +
          0.038 * Math.sin(phL * 3 + 0.4);
        const waveR =
          Math.sin(phR) +
          0.18 * Math.sin(phR * 2 + 0.35 + 0.08 * Math.sin(TAU * 0.08 * t + 1)) +
          0.038 * Math.sin(phR * 3 + 0.55);
        l += waveL * gl;
        r += waveR * gr;
      }
      const gain = 0.0245 * env * slowSwell;
      musicL[start + n] += l * gain;
      musicR[start + n] += r * gain;
    }
  }
}

function addGlassBells() {
  const eighth = BEAT / 2;
  const pattern = [
    { step: 0, note: 0, vel: 1.0, pan: -0.42 },
    { step: 2, note: 1, vel: 0.67, pan: 0.3 },
    { step: 3, note: 2, vel: 0.82, pan: -0.1 },
    { step: 5, note: 1, vel: 0.6, pan: 0.48 },
    { step: 6, note: 3, vel: 0.73, pan: -0.3 },
    { step: 7, note: 2, vel: 0.53, pan: 0.16 },
  ];
  const bars = Math.ceil(duration / BAR);
  for (let bar = 0; bar < bars; bar += 1) {
    const chord = chords[bar % chords.length];
    for (let pIndex = 0; pIndex < pattern.length; pIndex += 1) {
      const motif = pattern[pIndex];
      // Alternate slightly between two motifs so the hook is memorable but not mechanical.
      if (bar % 2 === 1 && pIndex === 5) continue;
      const note = chord.bells[(motif.note + (bar % 2)) % chord.bells.length];
      const startTime = bar * BAR + motif.step * eighth;
      const start = Math.round(startTime * SR);
      const ring = 1.5;
      const length = Math.min(Math.round(ring * SR), totalSamples - start);
      const pan = motif.pan * (bar % 2 === 0 ? 1 : -1);
      const gl = Math.cos((pan + 1) * Math.PI * 0.25);
      const gr = Math.sin((pan + 1) * Math.PI * 0.25);
      const level = 0.042 * motif.vel;
      const delaySamples = Math.round(0.375 * SR);
      for (let n = 0; n < length; n += 1) {
        const t = n / SR;
        const env = Math.min(1, t / 0.008) * Math.exp(-t * 4.7);
        const ph = TAU * note * t;
        const wave =
          Math.sin(ph) +
          0.24 * Math.sin(ph * 2.003 + 0.2) * Math.exp(-t * 2.8) +
          0.09 * Math.sin(ph * 3.01 + 0.5) * Math.exp(-t * 5.2);
        const v = wave * env * level;
        const index = start + n;
        musicL[index] += v * gl;
        musicR[index] += v * gr;
        // A quiet cross-fed dotted-eighth echo gives air and depth.
        if (index + delaySamples < totalSamples) {
          musicL[index + delaySamples] += v * gr * 0.24;
          musicR[index + delaySamples] += v * gl * 0.24;
        }
        const secondDelay = delaySamples * 2;
        if (index + secondDelay < totalSamples) {
          musicL[index + secondDelay] += v * gl * 0.085;
          musicR[index + secondDelay] += v * gr * 0.085;
        }
      }
    }
  }
}

function addSubBass() {
  const bars = Math.ceil(duration / BAR);
  const pulses = [
    { step: 0, duration: 0.82, vel: 1.0 },
    { step: 3, duration: 0.3, vel: 0.6 },
    { step: 5, duration: 0.34, vel: 0.72 },
    { step: 6, duration: 0.24, vel: 0.5 },
  ];
  for (let bar = 0; bar < bars; bar += 1) {
    const chord = chords[bar % chords.length];
    const root = chord.bass;
    // Long, soft sub foundation.
    {
      const start = Math.round(bar * BAR * SR);
      const length = Math.min(Math.round((BAR + 0.12) * SR), totalSamples - start);
      for (let n = 0; n < length; n += 1) {
        const t = n / SR;
        const env = Math.min(1, t / 0.09) * Math.min(1, (BAR + 0.12 - t) / 0.18);
        const ph = TAU * root * 0.5 * t;
        const v = (Math.sin(ph) + 0.12 * Math.sin(ph * 2)) * env * 0.053;
        musicL[start + n] += v;
        musicR[start + n] += v;
      }
    }
    // Gentle root pulses for pulse without aggressive EDM pumping.
    for (const pulse of pulses) {
      const startTime = bar * BAR + pulse.step * (BEAT / 2);
      const start = Math.round(startTime * SR);
      const length = Math.min(Math.round((pulse.duration + 0.08) * SR), totalSamples - start);
      for (let n = 0; n < length; n += 1) {
        const t = n / SR;
        const env =
          Math.min(1, t / 0.018) *
          Math.exp(-t * 3.0) *
          Math.min(1, (pulse.duration + 0.08 - t) / 0.08);
        const ph = TAU * root * t;
        const wave = Math.sin(ph) + 0.2 * Math.sin(ph * 2) + 0.045 * Math.sin(ph * 3);
        const v = wave * env * pulse.vel * 0.058;
        musicL[start + n] += v;
        musicR[start + n] += v;
      }
    }
  }
}

function addSoftKick(t0, gain, rand) {
  const start = Math.round(t0 * SR);
  const length = Math.min(Math.round(0.46 * SR), totalSamples - start);
  let phase = 0;
  let lastNoise = 0;
  for (let n = 0; n < length; n += 1) {
    const t = n / SR;
    const frequency = 47 + 76 * Math.exp(-t * 31);
    phase += (TAU * frequency) / SR;
    const body = Math.sin(phase) * Math.exp(-t * 14.5) * Math.min(1, t / 0.003);
    const noise = rand() * 2 - 1;
    const click = (noise - lastNoise) * Math.exp(-t * 200) * 0.022;
    lastNoise = noise;
    const v = (body + click) * gain;
    musicL[start + n] += v;
    musicR[start + n] += v * 0.985;
  }
}

function addSoftBackbeat(t0, rand, gain) {
  const start = Math.round(t0 * SR);
  const length = Math.min(Math.round(0.32 * SR), totalSamples - start);
  let low = 0;
  for (let n = 0; n < length; n += 1) {
    const t = n / SR;
    const noise = rand() * 2 - 1;
    low += (noise - low) * 0.12;
    const airy = noise - low * 0.52;
    const noiseEnv = Math.exp(-t * 23) * Math.min(1, t / 0.003);
    const body = Math.sin(TAU * 172 * t + 2.8 * Math.exp(-t * 32)) * Math.exp(-t * 26);
    const v = (airy * 0.43 + body * 0.35) * noiseEnv * gain;
    musicL[start + n] += v * 0.91;
    musicR[start + n] += v * 1.04;
  }
}

function addAirHat(t0, rand, gain, decay) {
  const start = Math.round(t0 * SR);
  const length = Math.min(Math.round((0.06 + 3.4 / decay) * SR), totalSamples - start);
  let previous = 0;
  let slower = 0;
  for (let n = 0; n < length; n += 1) {
    const t = n / SR;
    const noise = rand() * 2 - 1;
    slower += (noise - slower) * 0.05;
    const airy = noise - previous * 0.62 - slower * 0.1;
    previous = noise;
    const env = Math.exp(-t * decay) * Math.min(1, t / 0.0015);
    const v = airy * env * gain;
    musicL[start + n] += v * 0.78;
    musicR[start + n] += v * 1.06;
  }
}

function addMellowDrums() {
  const rand = seededRandom(2026121702);
  const bars = Math.ceil(duration / BAR);
  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * BAR;
    // Half-time pulse: strong on beat 1, softer on beat 3.
    addSoftKick(barStart, 0.155, rand);
    addSoftKick(barStart + BEAT * 2, 0.118, rand);
    if (bar % 2 === 1) addSoftKick(barStart + BEAT * 3.5, 0.052, rand);
    // Warm backbeat on beat 3, leaving pauses around narration.
    addSoftBackbeat(barStart + BEAT * 2, rand, 0.052);
    // Soft offbeat shaker on eighth notes.
    for (let b = 0; b < 4; b += 1) {
      addAirHat(barStart + b * BEAT + BEAT * 0.5, rand, 0.0115, 54);
      if (bar % 4 === 3) addAirHat(barStart + b * BEAT + BEAT * 0.75, rand, 0.006, 66);
    }
  }
}

function addTransitionAir() {
  const rand = seededRandom(2026121703);
  for (let i = 1; i < timeline.scenes.length; i += 1) {
    const boundary = timeline.scenes[i].start;
    const startTime = boundary - 0.42;
    const dur = 0.86;
    const start = Math.round(startTime * SR);
    const length = Math.min(Math.round(dur * SR), totalSamples - start);
    let lowL = 0;
    let lowR = 0;
    for (let n = 0; n < length; n += 1) {
      const p = n / length;
      const env = Math.pow(Math.sin(Math.PI * p), 2.6);
      const noiseL = rand() * 2 - 1;
      const noiseR = rand() * 2 - 1;
      lowL += (noiseL - lowL) * lerp(0.035, 0.24, p);
      lowR += (noiseR - lowR) * lerp(0.035, 0.24, p);
      const airL = noiseL - lowL * 0.55;
      const airR = noiseR - lowR * 0.55;
      const pan = lerp(-0.65, 0.65, p);
      const gl = Math.cos((pan + 1) * Math.PI * 0.25);
      const gr = Math.sin((pan + 1) * Math.PI * 0.25);
      sfxL[start + n] += airL * env * 0.042 * gl;
      sfxR[start + n] += airR * env * 0.042 * gr;
    }
    // A soft sub swell marks the wipe instead of a loud synthetic impact.
    const impactStart = Math.round(boundary * SR);
    const impactLength = Math.min(Math.round(0.55 * SR), totalSamples - impactStart);
    for (let n = 0; n < impactLength; n += 1) {
      const t = n / SR;
      const env = Math.exp(-t * 8.5) * Math.min(1, t / 0.008);
      const v = Math.sin(TAU * (48 - 9 * t) * t) * env * 0.057;
      sfxL[impactStart + n] += v;
      sfxR[impactStart + n] += v;
    }
  }
}

console.log("synthesizing warm cinematic-electronic score v2...");
addWarmPads();
addGlassBells();
addSubBass();
addMellowDrums();
addTransitionAir();

// Gentle beat-synchronous breathing on the musical bed.
for (let n = 0; n < totalSamples; n += 1) {
  const t = n / SR;
  const beatPhase = (t / BEAT) % 1;
  const pump = 1 - 0.065 * Math.exp(-beatPhase * 8);
  musicL[n] *= pump;
  musicR[n] *= pump;
}

// Smooth opening/closing for the score.
for (let n = 0; n < totalSamples; n += 1) {
  const t = n / SR;
  const fade = Math.pow(Math.min(1, t / 1.15), 1.2) * Math.pow(Math.min(1, (duration - t) / 1.15), 1.2);
  musicL[n] *= fade;
  musicR[n] *= fade;
  sfxL[n] *= fade;
  sfxR[n] *= fade;
}
writeWav(path.join(audioDir, "bgm.wav"), musicL, musicR);

/* ------------------------------------------------------------------ */
/* Neural narration placement + clean sidechain ducking                */
/* ------------------------------------------------------------------ */
console.log("placing neural Mandarin narration...");
const voiceTrack = new Float32Array(totalSamples);
const voiceReport = [];
for (const scene of timeline.scenes) {
  const wavPath = path.join(voiceDir, scene.voice);
  const wav = readWav(wavPath);
  const samples = resampleLinear(wav.samples, wav.sampleRate, SR);
  let peak = 0;
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const abs = Math.abs(samples[i]);
    peak = Math.max(peak, abs);
    sumSquares += samples[i] * samples[i];
  }
  const gain = peak > 0 ? 0.86 / peak : 1;
  const start = Math.round((scene.start + scene.voiceStart) * SR);
  const fadeIn = Math.round(0.012 * SR);
  const fadeOut = Math.round(0.022 * SR);
  for (let i = 0; i < samples.length && start + i < totalSamples; i += 1) {
    let env = 1;
    if (i < fadeIn) env *= i / fadeIn;
    if (i > samples.length - fadeOut) env *= Math.max(0, (samples.length - i) / fadeOut);
    voiceTrack[start + i] += samples[i] * gain * env;
  }
  voiceReport.push({
    scene: scene.id,
    seconds: +(samples.length / SR).toFixed(3),
    peakBefore: +peak.toFixed(4),
    rmsDb: +(10 * Math.log10(sumSquares / samples.length + 1e-12)).toFixed(2),
    start: +(scene.start + scene.voiceStart).toFixed(3),
  });
}

const mixL = new Float32Array(totalSamples);
const mixR = new Float32Array(totalSamples);
let envelope = 0;
let duck = 0;
const attack = 1 - Math.exp(-1 / (SR * 0.012));
const release = Math.exp(-1 / (SR * 0.23));
const duckAttack = 1 - Math.exp(-1 / (SR * 0.025));
const duckRelease = Math.exp(-1 / (SR * 0.36));
let peak = 0;
let sidechainSum = 0;
let sidechainCount = 0;

for (let n = 0; n < totalSamples; n += 1) {
  const absVoice = Math.abs(voiceTrack[n]);
  envelope = absVoice > envelope ? envelope + (absVoice - envelope) * attack : envelope * release;
  const targetDuck = 1 - 0.68 * clamp(envelope / 0.095);
  duck = targetDuck < duck ? duck + (targetDuck - duck) * duckAttack : duck + (targetDuck - duck) * (1 - duckRelease);
  const musicGain = 0.7 * duck;
  const l = voiceTrack[n] * 0.94 + musicL[n] * musicGain + sfxL[n] * 0.62;
  const r = voiceTrack[n] * 0.94 + musicR[n] * musicGain + sfxR[n] * 0.62;
  mixL[n] = l;
  mixR[n] = r;
  peak = Math.max(peak, Math.abs(l), Math.abs(r));
  if (absVoice > 0.02) {
    sidechainSum += duck;
    sidechainCount += 1;
  }
}

const preGain = peak > 0.89 ? 0.89 / peak : 1;
for (let n = 0; n < totalSamples; n += 1) {
  mixL[n] *= preGain;
  mixR[n] *= preGain;
}
writeWav(path.join(audioDir, "mix.wav"), mixL, mixR);
fs.writeFileSync(
  path.join(audioDir, "mix-report.json"),
  JSON.stringify(
    {
      profile: "warm cinematic-electronic v2",
      bpm: BPM,
      duration,
      sampleRate: SR,
      preGain: +preGain.toFixed(5),
      peakBeforeGain: +peak.toFixed(5),
      averageDuckWhileSpeaking: sidechainCount > 0 ? +(sidechainSum / sidechainCount).toFixed(4) : 1,
      voiceReport,
    },
    null,
    2,
  ),
);
console.log(`mix ready - peak ${peak.toFixed(3)} - pregain ${preGain.toFixed(3)} - ${duration}s`);

/* ------------------------------------------------------------------ */
/* SRT subtitles from the same updated timing as the animation score   */
/* ------------------------------------------------------------------ */
function srtTime(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const rem = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(rem).padStart(3, "0")}`;
}

const srt = [];
let index = 1;
for (const scene of timeline.scenes) {
  const weights = scene.captions.map((text) =>
    Math.max(1, Array.from(text.replace(/[\s，。；、？！,.!?：:–—\-]/gu, "")).length),
  );
  const total = weights.reduce((a, b) => a + b, 0);
  let elapsed = 0;
  for (let i = 0; i < scene.captions.length; i += 1) {
    const span = (scene.voiceDuration * weights[i]) / total;
    const start = scene.start + scene.voiceStart + elapsed;
    elapsed += span;
    const end = scene.start + scene.voiceStart + elapsed;
    srt.push(`${index}\n${srtTime(start)} --> ${srtTime(end)}\n${scene.captions[i]}\n`);
    index += 1;
  }
}
fs.writeFileSync(path.join(deliveryDir, "字幕.srt"), `\uFEFF${srt.join("\n")}`, "utf8");
console.log(`subtitles ready - ${index - 1} cues`);
