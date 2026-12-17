#!/usr/bin/env node
"use strict";

/**
 * Fully procedural soundtrack + offline narration mix.
 * No third-party music samples are used. The pad, bass, arpeggio, drums,
 * transitions, ducking, and final stereo WAV are synthesized here.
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
/* Procedural music                                                    */
/* ------------------------------------------------------------------ */
const musicL = new Float32Array(totalSamples);
const musicR = new Float32Array(totalSamples);
const sfxL = new Float32Array(totalSamples);
const sfxR = new Float32Array(totalSamples);
const BPM = 120;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;

// Am7 -> Fmaj7 -> Cmaj -> G6, an uplifting four-chord loop.
const chords = [
  { bass: midi(45), pad: [midi(57), midi(60), midi(64), midi(67)], arp: [midi(69), midi(72), midi(76), midi(79)] },
  { bass: midi(41), pad: [midi(53), midi(57), midi(60), midi(64)], arp: [midi(65), midi(69), midi(72), midi(76)] },
  { bass: midi(48), pad: [midi(55), midi(60), midi(64), midi(67)], arp: [midi(67), midi(72), midi(76), midi(79)] },
  { bass: midi(43), pad: [midi(55), midi(59), midi(62), midi(64)], arp: [midi(67), midi(71), midi(74), midi(76)] },
];
const arpPattern = [0, 2, 1, 3, 2, 3, 1, 2];

function addPad() {
  const barCount = Math.ceil(duration / BAR);
  for (let bar = 0; bar < barCount; bar += 1) {
    const chord = chords[bar % chords.length];
    const start = Math.round(bar * BAR * SR);
    const length = Math.min(Math.round(BAR * SR), totalSamples - start);
    for (let n = 0; n < length; n += 1) {
      const t = n / SR;
      const env = Math.min(1, t / 0.22) * Math.min(1, (BAR - t) / 0.34);
      const swell = 0.72 + 0.28 * Math.sin((t / BAR) * Math.PI);
      let l = 0;
      let r = 0;
      for (let v = 0; v < chord.pad.length; v += 1) {
        const f = chord.pad[v];
        const pan = (v - 1.5) / 1.5;
        const gl = 0.5 - pan * 0.25;
        const gr = 0.5 + pan * 0.25;
        const phaseL = TAU * f * 0.998 * t + v * 0.7;
        const phaseR = TAU * f * 1.002 * t + v * 0.4;
        const waveL = Math.sin(phaseL) + 0.23 * Math.sin(phaseL * 2 + 0.5) + 0.075 * Math.sin(phaseL * 3);
        const waveR = Math.sin(phaseR) + 0.23 * Math.sin(phaseR * 2 + 0.2) + 0.075 * Math.sin(phaseR * 3);
        l += waveL * gl;
        r += waveR * gr;
      }
      const gain = 0.037 * env * swell;
      musicL[start + n] += l * gain;
      musicR[start + n] += r * gain;
    }
  }
}

function addPlucks() {
  const eighth = BEAT / 2;
  const steps = Math.floor(duration / eighth);
  for (let step = 0; step < steps; step += 1) {
    const startTime = step * eighth;
    const bar = Math.floor(startTime / BAR);
    const chord = chords[bar % chords.length];
    const note = chord.arp[arpPattern[step % arpPattern.length]];
    const start = Math.round(startTime * SR);
    const length = Math.min(Math.round(0.33 * SR), totalSamples - start);
    const pan = step % 2 === 0 ? -0.36 : 0.36;
    const gl = Math.cos((pan + 1) * Math.PI / 4);
    const gr = Math.sin((pan + 1) * Math.PI / 4);
    const level = 0.068 + (step % 4 === 0 ? 0.017 : 0);
    for (let n = 0; n < length; n += 1) {
      const t = n / SR;
      const env = Math.exp(-t * 12.5) * Math.min(1, t / 0.006);
      const ph = TAU * note * t;
      const wave = Math.sin(ph) + 0.31 * Math.sin(ph * 2 + 0.2) + 0.1 * Math.sin(ph * 3);
      const v = wave * env * level;
      musicL[start + n] += v * gl;
      musicR[start + n] += v * gr;
    }
  }
}

function addBass() {
  const eighth = BEAT / 2;
  const steps = Math.floor(duration / eighth);
  for (let step = 0; step < steps; step += 1) {
    const startTime = step * eighth;
    const bar = Math.floor(startTime / BAR);
    const chord = chords[bar % chords.length];
    const stepInBar = step % 8;
    let frequency = chord.bass;
    if (stepInBar === 3 || stepInBar === 7) frequency *= 2;
    if (stepInBar === 6) frequency *= 1.5;
    const start = Math.round(startTime * SR);
    const length = Math.min(Math.round(0.235 * SR), totalSamples - start);
    for (let n = 0; n < length; n += 1) {
      const t = n / SR;
      const env = Math.min(1, t / 0.008) * Math.exp(-t * 6.4) * Math.min(1, (0.235 - t) / 0.025);
      const ph = TAU * frequency * t;
      const wave = Math.sin(ph) + 0.28 * Math.sin(ph * 2) + 0.09 * Math.sin(ph * 3);
      const v = wave * env * 0.118;
      musicL[start + n] += v;
      musicR[start + n] += v;
    }
  }
}

function addKick(t0, gain = 0.25) {
  const start = Math.round(t0 * SR);
  const length = Math.min(Math.round(0.36 * SR), totalSamples - start);
  let phase = 0;
  for (let n = 0; n < length; n += 1) {
    const t = n / SR;
    const f = 46 + 104 * Math.exp(-t * 36);
    phase += (TAU * f) / SR;
    const env = Math.exp(-t * 18) * Math.min(1, t / 0.002);
    const click = n < 180 ? (Math.random() * 2 - 1) * 0.1 * (1 - n / 180) : 0;
    const v = (Math.sin(phase) * env + click) * gain;
    musicL[start + n] += v;
    musicR[start + n] += v;
  }
}

function addSnare(t0, rand, gain = 0.09) {
  const start = Math.round(t0 * SR);
  const length = Math.min(Math.round(0.25 * SR), totalSamples - start);
  let prev = 0;
  for (let n = 0; n < length; n += 1) {
    const t = n / SR;
    const noise = rand() * 2 - 1;
    const high = noise - prev * 0.72;
    prev = noise;
    const env = Math.exp(-t * 24) * Math.min(1, t / 0.003);
    const body = Math.sin(TAU * 185 * t) * Math.exp(-t * 28) * 0.4;
    const v = (high * 0.56 + body) * env * gain;
    musicL[start + n] += v * 0.92;
    musicR[start + n] += v * 1.08;
  }
}

function addHat(t0, rand, gain = 0.035, open = false) {
  const start = Math.round(t0 * SR);
  const dur = open ? 0.16 : 0.075;
  const length = Math.min(Math.round(dur * SR), totalSamples - start);
  let p1 = 0;
  let p2 = 0;
  for (let n = 0; n < length; n += 1) {
    const t = n / SR;
    const noise = rand() * 2 - 1;
    const high = noise - 1.65 * p1 + 0.78 * p2;
    p2 = p1;
    p1 = noise;
    const env = Math.exp(-t * (open ? 20 : 56)) * Math.min(1, t / 0.0015);
    const v = high * env * gain;
    musicL[start + n] += v * 0.84;
    musicR[start + n] += v * 1.12;
  }
}

function addDrums() {
  const rand = seededRandom(20261217);
  const beats = Math.floor(duration / BEAT);
  for (let beat = 0; beat < beats; beat += 1) {
    const t = beat * BEAT;
    const beatInBar = beat % 4;
    addKick(t, 0.22 + 0.02 * Math.sin(beat * 0.7));
    if (beatInBar === 1 || beatInBar === 3) addSnare(t, rand, 0.082);
    addHat(t + BEAT / 2, rand, 0.027, beat % 8 === 7);
    addHat(t + BEAT / 4, rand, 0.012);
    addHat(t + BEAT * 0.75, rand, 0.014);
  }
}

function addTransitionSfx() {
  const rand = seededRandom(90210);
  for (let i = 1; i < timeline.scenes.length; i += 1) {
    const boundary = timeline.scenes[i].start;
    const startTime = boundary - 0.34;
    const dur = 0.72;
    const start = Math.round(startTime * SR);
    const length = Math.min(Math.round(dur * SR), totalSamples - start);
    let low = 0;
    for (let n = 0; n < length; n += 1) {
      const p = n / length;
      const env = Math.pow(Math.sin(Math.PI * p), 2.2);
      const white = rand() * 2 - 1;
      low += (white - low) * lerp(0.04, 0.38, p);
      const airy = white - low * 0.7;
      const pan = lerp(-0.8, 0.8, p);
      const gl = Math.cos((pan + 1) * Math.PI / 4);
      const gr = Math.sin((pan + 1) * Math.PI / 4);
      const v = airy * env * 0.105;
      sfxL[start + n] += v * gl;
      sfxR[start + n] += v * gr;
    }
    // Soft sub impact right after the visual wipe peaks.
    const impactStart = Math.round(boundary * SR);
    const impactLength = Math.min(Math.round(0.42 * SR), totalSamples - impactStart);
    for (let n = 0; n < impactLength; n += 1) {
      const t = n / SR;
      const env = Math.exp(-t * 10.5) * Math.min(1, t / 0.004);
      const v = Math.sin(TAU * (54 - 12 * t) * t) * env * 0.1;
      sfxL[impactStart + n] += v;
      sfxR[impactStart + n] += v;
    }
  }
}

console.log("synthesizing original background score…");
addPad();
addPlucks();
addBass();
addDrums();
addTransitionSfx();

// Apply a gentle sidechain-style pump on the harmonic bed at each beat.
for (let n = 0; n < totalSamples; n += 1) {
  const t = n / SR;
  const beatPhase = (t / BEAT) % 1;
  const pump = 1 - 0.12 * Math.exp(-beatPhase * 9);
  musicL[n] *= pump;
  musicR[n] *= pump;
}

// Master fade-in/out for the score itself.
for (let n = 0; n < totalSamples; n += 1) {
  const t = n / SR;
  const fade = Math.min(1, t / 0.8) * Math.min(1, (duration - t) / 0.65);
  musicL[n] *= fade;
  musicR[n] *= fade;
  sfxL[n] *= fade;
  sfxR[n] *= fade;
}
writeWav(path.join(audioDir, "bgm.wav"), musicL, musicR);

/* ------------------------------------------------------------------ */
/* Narration placement + sidechain ducking                             */
/* ------------------------------------------------------------------ */
console.log("placing offline narration…");
const voiceTrack = new Float32Array(totalSamples);
const voiceReport = [];
for (const scene of timeline.scenes) {
  const wav = readWav(path.join(voiceDir, scene.voice));
  const samples = resampleLinear(wav.samples, wav.sampleRate, SR);
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) peak = Math.max(peak, Math.abs(samples[i]));
  const gain = peak > 0 ? 0.88 / peak : 1;
  const start = Math.round((scene.start + scene.voiceStart) * SR);
  const fadeIn = Math.round(0.008 * SR);
  const fadeOut = Math.round(0.016 * SR);
  for (let i = 0; i < samples.length && start + i < totalSamples; i += 1) {
    let env = 1;
    if (i < fadeIn) env *= i / fadeIn;
    if (i > samples.length - fadeOut) env *= Math.max(0, (samples.length - i) / fadeOut);
    voiceTrack[start + i] += samples[i] * gain * env;
  }
  voiceReport.push({ scene: scene.id, seconds: +(samples.length / SR).toFixed(3), peakBefore: +peak.toFixed(4), start: +(scene.start + scene.voiceStart).toFixed(3) });
}

const mixL = new Float32Array(totalSamples);
const mixR = new Float32Array(totalSamples);
let envelope = 0;
let duck = 0;
const attack = 1 - Math.exp(-1 / (SR * 0.012));
const release = Math.exp(-1 / (SR * 0.24));
const duckAttack = 1 - Math.exp(-1 / (SR * 0.028));
const duckRelease = Math.exp(-1 / (SR * 0.32));
let peak = 0;

for (let n = 0; n < totalSamples; n += 1) {
  const absVoice = Math.abs(voiceTrack[n]);
  envelope = absVoice > envelope ? envelope + (absVoice - envelope) * attack : envelope * release;
  const targetDuck = 1 - 0.62 * clamp(envelope / 0.105);
  duck = targetDuck < duck ? duck + (targetDuck - duck) * duckAttack : duck + (targetDuck - duck) * (1 - duckRelease);
  const musicGain = 0.72 * duck;
  const l = voiceTrack[n] * 0.93 + musicL[n] * musicGain + sfxL[n] * 0.68;
  const r = voiceTrack[n] * 0.93 + musicR[n] * musicGain + sfxR[n] * 0.68;
  mixL[n] = l;
  mixR[n] = r;
  peak = Math.max(peak, Math.abs(l), Math.abs(r));
}

// Normalize to -1.5 dBFS before FFmpeg loudness normalization.
const preGain = peak > 0.88 ? 0.88 / peak : 1;
for (let n = 0; n < totalSamples; n += 1) {
  mixL[n] *= preGain;
  mixR[n] *= preGain;
}
writeWav(path.join(audioDir, "mix.wav"), mixL, mixR);
fs.writeFileSync(path.join(audioDir, "mix-report.json"), JSON.stringify({ duration, sampleRate: SR, preGain: +preGain.toFixed(5), peakBeforeGain: +peak.toFixed(5), voiceReport }, null, 2));
console.log(`mix ready · peak ${peak.toFixed(3)} · pregain ${preGain.toFixed(3)} · ${duration}s`);

/* ------------------------------------------------------------------ */
/* SRT subtitles from the same caption timing used by the renderer     */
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
  const weights = scene.captions.map((text) => Math.max(1, Array.from(text.replace(/[\s，。；、？！,.!?：:–—\-]/gu, "")).length));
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
console.log(`subtitles ready · ${index - 1} cues`);
