#!/usr/bin/env python3
"""
Generate neural Chinese voice acting for all PhaseEcho story lines & combat barks
using edge-tts + ffmpeg character acoustic filters.
"""
from __future__ import annotations

import asyncio
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "scripts" / "voice-lines.json"
OUT_DIR = ROOT / "public" / "assets" / "audio" / "voice"
OUT_DIR.mkdir(parents=True, exist_ok=True)
TMP_DIR = Path(tempfile.mkdtemp(prefix="phaseecho_tts_"))

VOICE_PROFILES = {
    "shione": {
        "voice": "zh-CN-XiaoyiNeural",
        "rate": "+4%",
        "pitch": "+2Hz",
        "filter": "silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB,loudnorm=I=-14:TP=-1.5:LRA=9",
    },
    "rin": {
        "voice": "zh-CN-XiaoxiaoNeural",
        "rate": "+6%",
        "pitch": "+0Hz",
        # Subtle orbital radio-comms sheen
        "filter": (
            "silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB,"
            "highpass=f=240,lowpass=f=5400,aecho=0.82:0.78:16:0.14,"
            "loudnorm=I=-14:TP=-1.5:LRA=9"
        ),
    },
    "echo0": {
        "voice": "zh-CN-XiaohanNeural",
        "fallback_voice": "zh-CN-XiaochenNeural",
        "rate": "-8%",
        "pitch": "-2Hz",
        # Ethereal abyssal echo reverb
        "filter": (
            "silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB,"
            "aecho=0.8:0.72:65|130:0.32|0.2,"
            "loudnorm=I=-14:TP=-1.5:LRA=9"
        ),
    },
    "narrator": {
        "voice": "zh-CN-YunxiNeural",
        "rate": "-4%",
        "pitch": "-1Hz",
        "filter": "silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB,loudnorm=I=-14:TP=-1.5:LRA=9",
    },
}


async def synth_one(sem: asyncio.Semaphore, item: dict[str, str]) -> None:
    import edge_tts

    vid = item["id"]
    speaker = item["speaker"]
    text = item["text"]
    prof = VOICE_PROFILES[speaker]
    raw_mp3 = TMP_DIR / f"{vid}_raw.mp3"
    out_mp3 = OUT_DIR / f"{vid}.mp3"

    if out_mp3.exists() and out_mp3.stat().st_size > 1500:
        print(f"[TTS] SKIP {out_mp3.name} (cached)", flush=True)
        return

    async with sem:
        last_err = None
        candidates = [prof["voice"]]
        if "fallback_voice" in prof:
            candidates.append(prof["fallback_voice"])

        for voice_name in candidates:
            for attempt in range(4):
                try:
                    comm = edge_tts.Communicate(
                        text=text,
                        voice=voice_name,
                        rate=prof["rate"],
                        pitch=prof["pitch"],
                    )
                    await comm.save(str(raw_mp3))
                    if raw_mp3.exists() and raw_mp3.stat().st_size > 500:
                        last_err = None
                        break
                except Exception as e:
                    last_err = e
                    await asyncio.sleep(0.8 * (attempt + 1))
            if last_err is None:
                break

        # Also try running edge-tts CLI or macOS Tingting/Meijia neural-ish fallback if Bing resets socket
        if last_err is not None or not raw_mp3.exists():
            aiff_tmp = TMP_DIR / f"{vid}_mac.aiff"
            mac_voice = "Tingting" if speaker in ("shione", "rin", "echo0") else "Eddy (Chinese (China mainland))"
            mac_rate = "195" if speaker == "shione" else "205" if speaker == "rin" else "165"
            res_mac = subprocess.run(
                ["say", "-v", mac_voice, "-r", mac_rate, "-o", str(aiff_tmp), text],
                capture_output=True,
                text=True,
            )
            if res_mac.returncode != 0:
                res_mac = subprocess.run(
                    ["say", "-v", "Tingting", "-r", mac_rate, "-o", str(aiff_tmp), text],
                    capture_output=True,
                    text=True,
                )
            if res_mac.returncode == 0 and aiff_tmp.exists():
                raw_mp3 = aiff_tmp
                last_err = None
                print(f"[TTS] FALLBACK macOS voice for {vid} ({speaker})", flush=True)

        await asyncio.sleep(0.25)

        if last_err is not None or not raw_mp3.exists():
            raise RuntimeError(f"TTS failed for {vid}: {last_err}")

        cmd = [
            "ffmpeg",
            "-y",
            "-i",
            str(raw_mp3),
            "-af",
            prof["filter"],
            "-ar",
            "24000",
            "-ac",
            "1",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "64k",
            str(out_mp3),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0:
            raise RuntimeError(f"ffmpeg failed for {vid}: {res.stderr[-200:]}")

        print(f"[TTS] DONE {out_mp3.name} ({out_mp3.stat().st_size / 1024:.1f} KB) [{speaker}]", flush=True)


async def main() -> None:
    lines = json.loads(MANIFEST.read_text(encoding="utf-8"))
    sem = asyncio.Semaphore(1)
    await asyncio.gather(*(synth_one(sem, item) for item in lines))
    shutil.rmtree(TMP_DIR, ignore_errors=True)
    print(f"[TTS] All {len(lines)} voice clips generated cleanly.", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
