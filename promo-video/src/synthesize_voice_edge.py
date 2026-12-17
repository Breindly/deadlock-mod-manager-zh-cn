#!/usr/bin/env python3
"""Generate natural Mandarin narration with Microsoft Edge neural TTS.

The generated MP3 files are decoded to 48 kHz mono PCM WAV so the existing
procedural mixer can place and duck them sample-accurately. Actual durations
are written back to timeline.json so captions and scene emphasis stay in sync.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import math
import os
import shutil
import subprocess
import sys
import time
import wave
from pathlib import Path

import edge_tts


ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT = ROOT / "audio" / "voice"
TIMELINE_PATH = Path(__file__).resolve().parent / "timeline.json"


def find_ffmpeg(explicit: str | None) -> str:
    candidates = []
    if explicit:
        candidates.append(explicit)
    for name in ("ffmpeg", "ffmpeg.exe"):
        found = shutil.which(name)
        if found:
            candidates.append(found)
    local = os.environ.get("LOCALAPPDATA", "")
    candidates.extend(
        [
            str(Path(local) / "oopz" / "ffmpeg.exe"),
            r"C:\MOZA\bin\ffmpeg.exe",
        ]
    )
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            check = subprocess.run(
                [candidate, "-hide_banner", "-encoders"],
                capture_output=True,
                text=True,
                check=False,
            )
            if "libx264" in check.stdout and "aac" in check.stdout:
                return candidate
    raise RuntimeError(
        "A full FFmpeg build with libx264 + AAC is required. Pass --ffmpeg PATH."
    )


async def synthesize_one(
    text: str,
    voice: str,
    rate_percent: int,
    pitch_hz: int,
    mp3_path: Path,
    proxy: str | None,
) -> None:
    last_error: Exception | None = None
    for attempt in range(1, 7):
        try:
            communicate = edge_tts.Communicate(
                text=text,
                voice=voice,
                rate=f"{rate_percent:+d}%",
                pitch=f"{pitch_hz:+d}Hz",
                volume="+0%",
                proxy=proxy,
            )
            await communicate.save(str(mp3_path))
            if mp3_path.exists() and mp3_path.stat().st_size > 4_000:
                return
            raise RuntimeError("TTS returned an empty audio stream")
        except Exception as error:  # network/service resets are retried
            last_error = error
            if attempt == 6:
                break
            delay = min(12.0, 1.2 * attempt**1.6)
            print(f"  retry {attempt}/5 after {delay:.1f}s: {type(error).__name__}")
            await asyncio.sleep(delay)
    raise RuntimeError(f"Edge TTS failed after retries: {last_error}")


def decode_to_wav(ffmpeg: str, mp3_path: Path, wav_path: Path) -> float:
    subprocess.run(
        [
            ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(mp3_path),
            "-ar",
            "48000",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            str(wav_path),
        ],
        check=True,
    )
    with wave.open(str(wav_path), "rb") as wav:
        return round(wav.getnframes() / wav.getframerate(), 3)


async def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--voice", default="zh-CN-XiaoxiaoNeural")
    parser.add_argument("--rate", type=int, default=12, help="Percent, e.g. 12 for +12%%")
    parser.add_argument("--pitch", type=int, default=0, help="Hz offset")
    parser.add_argument("--ffmpeg", default=None)
    parser.add_argument("--proxy", default=os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy"))
    parser.add_argument("--output", default=str(DEFAULT_OUTPUT))
    args = parser.parse_args()

    ffmpeg = find_ffmpeg(args.ffmpeg)
    output_dir = Path(args.output).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    timeline = json.loads(TIMELINE_PATH.read_text(encoding="utf-8"))
    durations: dict[str, float] = {}

    print(f"voice={args.voice} initial_rate={args.rate:+d}% pitch={args.pitch:+d}Hz")
    for scene in timeline["scenes"]:
        scene_id = scene["id"]
        stem = Path(scene["voice"]).stem
        mp3_path = output_dir / f"{stem}.mp3"
        wav_path = output_dir / f"{stem}.wav"
        available = scene["duration"] - scene["voiceStart"] - 0.12
        target = float(scene["voiceDuration"])
        rate = args.rate
        print(f"[{scene_id}] synthesizing {len(scene['narration'])} chars...", flush=True)
        for fit_attempt in range(4):
            await synthesize_one(
                scene["narration"], args.voice, rate, args.pitch, mp3_path, args.proxy
            )
            duration = decode_to_wav(ffmpeg, mp3_path, wav_path)
            upper = min(available, target * 1.065)
            lower = target * 0.90
            if lower <= duration <= upper:
                break
            # Speaking rate in Edge TTS is approximately linear in audio duration.
            needed = math.ceil(((1 + rate / 100) * (duration / target) - 1) * 100)
            next_rate = max(-20, min(60, needed))
            if duration > upper and next_rate <= rate:
                next_rate = min(60, rate + 2)
            if duration < lower and next_rate >= rate:
                next_rate = max(-20, rate - 2)
            if next_rate == rate or fit_attempt == 3:
                raise RuntimeError(
                    f"{scene_id} narration is {duration:.3f}s; target {target:.3f}s, "
                    f"limit {available:.3f}s at rate {rate:+d}%"
                )
            print(
                f"  {duration:.3f}s -> retune rate {rate:+d}% to {next_rate:+d}% "
                f"(target {target:.3f}s)",
                flush=True,
            )
            rate = next_rate
            await asyncio.sleep(0.45)
        scene["voiceDuration"] = duration
        durations[Path(scene["voice"]).name] = duration
        print(
            f"  ok {duration:.3f}s / {available:.3f}s available at {rate:+d}%",
            flush=True,
        )
        await asyncio.sleep(0.35)

    durations_path = output_dir / "durations.json"
    durations_path.write_text(json.dumps(durations, indent=2) + "\n", encoding="utf-8")
    TIMELINE_PATH.write_text(
        json.dumps(timeline, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"done - timeline voiceDuration updated - {durations_path}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(asyncio.run(main()))
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
