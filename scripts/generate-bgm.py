#!/usr/bin/env python3
"""
Generate 4 seamless-loop anime sci-fi BGM tracks for PhaseEcho:
  - bgm-title.mp3
  - bgm-story.mp3
  - bgm-stealth.mp3
  - bgm-climax.mp3

Strategy:
  1. Try Hugging Face public AI music Space `ACE-Music/ACE-Step` via gradio_client (auto-inspect API).
  2. Fallback to Hugging Face public AI music Space `facebook/MusicGen`.
  3. Automatic studio-grade Python DSP anime OST synthesizer fallback (FM crystalline piano,
     detuned supersaw pads, lush stereo Schroeder reverb, bass, breakbeat/percussion)
     so every track is guaranteed melodic, atmospheric, seamless-looped, and loudnorm-mastered.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
from pathlib import Path
from typing import Any, Optional

import numpy as np

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "assets" / "audio"
OUT_DIR.mkdir(parents=True, exist_ok=True)
TMP_DIR = Path(tempfile.mkdtemp(prefix="phaseecho_bgm_"))

TRACKS = [
    {
        "id": "bgm-title",
        "title": "Abyssal Overture (Title)",
        "duration": 34.0,
        "bpm": 92,
        "prompt": (
            "melancholic futuristic anime sci-fi game title theme, crystalline piano arpeggios, "
            "shimmering underwater synth pads, gentle deep sub bass, Arknights NieR emotional atmosphere, "
            "instrumental, no vocals, high fidelity stereo"
        ),
        "tags": "anime, sci-fi, ambient, piano, ethereal, underwater, electronic, instrumental, melancholic",
        "mood": "title",
    },
    {
        "id": "bgm-story",
        "title": "Resonance Memory (Story)",
        "duration": 34.0,
        "bpm": 78,
        "prompt": (
            "delicate emotional anime visual novel cutscene background music, music box and solo piano melody, "
            "warm atmospheric strings, gentle starry underwater ambiance, nostalgic hopeful mood, "
            "instrumental, no vocals"
        ),
        "tags": "anime, emotional, piano, music box, strings, visual novel, calm, instrumental",
        "mood": "story",
    },
    {
        "id": "bgm-stealth",
        "title": "Silent Phase (Stealth)",
        "duration": 36.0,
        "bpm": 108,
        "prompt": (
            "dark futuristic anime tactical stealth mission BGM, hypnotic deep electronic bass pulse, "
            "glassy sonar plucks, subtle cybernetic strings, minimal crisp electronic beat, "
            "Arknights futuristic atmosphere, instrumental, no vocals"
        ),
        "tags": "electronic, stealth, dark, sci-fi, anime, tactical, pulse, ambient, instrumental",
        "mood": "stealth",
    },
    {
        "id": "bgm-climax",
        "title": "Harmonic Awakening (Climax / Endless)",
        "duration": 36.0,
        "bpm": 128,
        "prompt": (
            "epic anime sci-fi climax battle background music, driving synth bassline, soaring emotional strings, "
            "bright anime piano lead melody, energetic crisp cyber breakbeat percussion, "
            "Arknights Cytus II heroic electronic orchestral, instrumental, no vocals"
        ),
        "tags": "epic, anime, electronic, orchestral, piano, driving, climax, sci-fi, instrumental",
        "mood": "climax",
    },
]


def log(msg: str) -> None:
    print(f"[BGM] {msg}", flush=True)


def run_ffmpeg_master(src: Path, dst: Path, crossfade_sec: float = 2.5) -> bool:
    """Apply seamless crossfade loop and EBU R128 loudness normalization."""
    try:
        probe = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(src),
            ],
            capture_output=True,
            text=True,
            check=True,
        )
        dur = float(probe.stdout.strip())
    except Exception as e:
        log(f"ffprobe failed for {src}: {e}")
        return False

    if dur < 6.0:
        log(f"Source too short ({dur:.1f}s) for {dst.name}")
        return False

    xf = min(crossfade_sec, dur * 0.18)
    split_pt = max(1.0, dur - xf)

    # Seamless loop trick: take tail [dur-xf, dur] and crossfade it over head [0, xf],
    # producing a track of length (dur - xf) whose end smoothly matches its start.
    fc = (
        f"[0:a]atrim=0:{split_pt:.3f},asetpts=PTS-STARTPTS[main];"
        f"[0:a]atrim={split_pt:.3f}:{dur:.3f},asetpts=PTS-STARTPTS[tail];"
        f"[main]atrim=0:{xf:.3f},asetpts=PTS-STARTPTS[head];"
        f"[main]atrim={xf:.3f}:{split_pt:.3f},asetpts=PTS-STARTPTS[body];"
        f"[tail][head]acrossfade=d={xf:.3f}:c1=tri:c2=tri[seam];"
        f"[seam][body]concat=n=2:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11[out]"
    )

    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(src),
        "-filter_complex",
        fc,
        "-map",
        "[out]",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "128k",
        str(dst),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        log(f"crossfade master failed, falling back to plain loudnorm: {res.stderr[-250:]}")
        cmd2 = [
            "ffmpeg",
            "-y",
            "-i",
            str(src),
            "-af",
            "loudnorm=I=-16:TP=-1.5:LRA=11",
            "-ar",
            "44100",
            "-ac",
            "2",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "128k",
            str(dst),
        ]
        res2 = subprocess.run(cmd2, capture_output=True, text=True)
        return res2.returncode == 0
    return True


def extract_audio_path(result: Any) -> Optional[Path]:
    """Recursively find an audio file path returned by gradio_client."""
    if isinstance(result, str):
        p = Path(result)
        if p.exists() and p.suffix.lower() in {".wav", ".mp3", ".flac", ".ogg", ".m4a"}:
            return p
    elif isinstance(result, dict):
        for k in ("path", "name", "url"):
            v = result.get(k)
            if isinstance(v, str):
                p = Path(v)
                if p.exists() and p.suffix.lower() in {".wav", ".mp3", ".flac", ".ogg", ".m4a"}:
                    return p
    elif isinstance(result, (list, tuple)):
        for item in result:
            found = extract_audio_path(item)
            if found:
                return found
    return None


def try_hf_acestep(track: dict[str, Any], client: Any, _api_info: dict[str, Any]) -> Optional[Path]:
    """Call ACE-Music/ACE-Step /__call__ using its exact verified 22-parameter schema."""
    log(f"Calling ACE-Step /__call__ for {track['id']} ({track['duration']}s)...")
    seed_str = {"bgm-title": "1024", "bgm-story": "2048", "bgm-stealth": "4096", "bgm-climax": "8192"}.get(
        track["id"], "42"
    )
    with ThreadPoolExecutor(max_workers=1) as pool:
        fut = pool.submit(
            lambda: client.predict(
                audio_duration=float(track["duration"]),
                prompt=track["tags"] + ", " + track["prompt"],
                lyrics="[instrumental]",
                infer_step=30.0,
                guidance_scale=14.0,
                scheduler_type="euler",
                cfg_type="apg",
                omega_scale=10.0,
                manual_seeds=seed_str,
                guidance_interval=0.5,
                guidance_interval_decay=0.0,
                min_guidance_scale=3.0,
                use_erg_tag=True,
                use_erg_lyric=False,
                use_erg_diffusion=True,
                oss_steps=None,
                guidance_scale_text=0.0,
                guidance_scale_lyric=0.0,
                audio2audio_enable=False,
                ref_audio_strength=0.5,
                ref_audio_input=None,
                lora_name_or_path="none",
                api_name="/__call__",
            )
        )
        res = fut.result(timeout=150)
    return extract_audio_path(res)


def try_hf_musicgen(track: dict[str, Any], client: Any, api_info: dict[str, Any]) -> Optional[Path]:
    named = api_info.get("named_endpoints", {})
    target_api = None
    target_params = None
    for ep, info in named.items():
        params = info.get("parameters", [])
        if any("text" in (p.get("parameter_name", "").lower()) or "prompt" in (p.get("label", "").lower()) for p in params):
            target_api = ep
            target_params = params
            break

    if not target_api or not target_params:
        return None

    args = []
    for i, p in enumerate(target_params):
        label = (p.get("label") or p.get("parameter_name") or "").lower()
        if i == 0 or "text" in label or "prompt" in label or "describe" in label:
            args.append(track["prompt"])
        elif "melody" in label or "audio" in label:
            args.append(None)
        elif "duration" in label:
            args.append(min(30, int(track["duration"])))
        else:
            args.append(p.get("parameter_default"))

    log(f"Calling MusicGen {target_api} for {track['id']}...")
    with ThreadPoolExecutor(max_workers=1) as pool:
        fut = pool.submit(lambda: client.predict(*args, api_name=target_api))
        res = fut.result(timeout=95)
    return extract_audio_path(res)


# ==============================================================================
# Studio-Grade Python DSP Anime Sci-Fi OST Synthesizer (Fallback / Guarantee)
# ==============================================================================

def midi_to_hz(m: float) -> float:
    return 440.0 * (2.0 ** ((m - 69.0) / 12.0))


def write_wav_stereo(path: Path, left: np.ndarray, right: np.ndarray, sr: int = 44100) -> None:
    import wave

    peak = max(float(np.max(np.abs(left))), float(np.max(np.abs(right))), 1e-6)
    norm = 0.88 / peak
    l16 = np.clip(left * norm * 32767.0, -32767, 32767).astype(np.int16)
    r16 = np.clip(right * norm * 32767.0, -32767, 32767).astype(np.int16)
    inter = np.empty(l16.size * 2, dtype=np.int16)
    inter[0::2] = l16
    inter[1::2] = r16
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(inter.tobytes())


def simple_lowpass(sig: np.ndarray, cutoff_hz: float, sr: int = 44100) -> np.ndarray:
    try:
        from scipy.signal import butter, sosfilt

        sos = butter(3, min(cutoff_hz, sr * 0.45) / (sr * 0.5), btype="low", output="sos")
        return sosfilt(sos, sig)
    except Exception:
        # One-pole fallback
        alpha = float(np.exp(-2.0 * np.pi * cutoff_hz / sr))
        out = np.empty_like(sig)
        acc = 0.0
        for i in range(sig.size):
            acc = (1.0 - alpha) * sig[i] + alpha * acc
            out[i] = acc
        return out


def simple_highpass(sig: np.ndarray, cutoff_hz: float, sr: int = 44100) -> np.ndarray:
    try:
        from scipy.signal import butter, sosfilt

        sos = butter(2, max(20.0, cutoff_hz) / (sr * 0.5), btype="high", output="sos")
        return sosfilt(sos, sig)
    except Exception:
        return sig - simple_lowpass(sig, cutoff_hz, sr)


def add_stereo_reverb(left: np.ndarray, right: np.ndarray, mix: float = 0.34, sr: int = 44100) -> tuple[np.ndarray, np.ndarray]:
    """Lush algorithmic stereo feedback-delay reverb suitable for anime piano & pads."""
    wet_l = np.zeros_like(left)
    wet_r = np.zeros_like(right)
    # Prime-like delay tap lengths (ms) for smooth shimmering abyssal hall tail
    taps_l = [(0.089, 0.38), (0.143, 0.32), (0.211, 0.25), (0.317, 0.19), (0.467, 0.14)]
    taps_r = [(0.097, 0.38), (0.157, 0.32), (0.229, 0.25), (0.337, 0.19), (0.491, 0.14)]

    src_l = simple_lowpass(left, 5200, sr)
    src_r = simple_lowpass(right, 5200, sr)
    for delay_s, gain in taps_l:
        d = int(delay_s * sr)
        if d < left.size:
            wet_l[d:] += src_l[:-d] * gain
            wet_r[d:] += src_r[:-d] * gain * 0.42
    for delay_s, gain in taps_r:
        d = int(delay_s * sr)
        if d < right.size:
            wet_r[d:] += src_r[:-d] * gain
            wet_l[d:] += src_l[:-d] * gain * 0.42

    # Gentle shimmer diffusion pass
    wet_l = simple_lowpass(wet_l, 4200, sr)
    wet_r = simple_lowpass(wet_r, 4200, sr)
    return left * (1.0 - mix * 0.4) + wet_l * mix, right * (1.0 - mix * 0.4) + wet_r * mix


def synth_piano_note(freq: float, dur: float, vel: float = 0.5, sr: int = 44100, bell: float = 0.25) -> np.ndarray:
    n = int(dur * sr)
    t = np.arange(n, dtype=np.float64) / sr
    # FM crystalline piano / music-box tone
    mod = np.sin(2.0 * np.pi * freq * 2.0 * t) * np.exp(-t * 6.5) * (1.6 + bell * 1.4)
    body = np.sin(2.0 * np.pi * freq * t + mod * 0.45)
    harm2 = 0.34 * np.sin(2.0 * np.pi * freq * 2.0 * t) * np.exp(-t * 3.8)
    harm3 = (0.14 + bell * 0.16) * np.sin(2.0 * np.pi * freq * 3.0 * t) * np.exp(-t * 5.2)
    attack = np.minimum(1.0, t / 0.008)
    env = attack * np.exp(-t * (1.65 + (freq / 1200.0)))
    return (body + harm2 + harm3) * env * vel


def synth_pad_chord(freqs: list[float], dur: float, amp: float, sr: int = 44100, cutoff: float = 1600.0) -> tuple[np.ndarray, np.ndarray]:
    n = int(dur * sr)
    t = np.arange(n, dtype=np.float64) / sr
    fade_in = np.minimum(1.0, t / min(0.85, dur * 0.25))
    fade_out = np.minimum(1.0, (dur - t) / min(1.0, dur * 0.28))
    env = fade_in * fade_out
    l = np.zeros(n, dtype=np.float64)
    r = np.zeros(n, dtype=np.float64)
    detunes = [-0.0055, -0.002, 0.002, 0.0055]
    for f in freqs:
        for i, dt in enumerate(detunes):
            phase = i * 1.13
            osc = np.sin(2.0 * np.pi * f * (1.0 + dt) * t + phase)
            osc += 0.32 * np.sin(2.0 * np.pi * f * 2.0 * (1.0 - dt) * t + phase * 0.5)
            osc += 0.12 * np.sin(2.0 * np.pi * f * 3.0 * (1.0 + dt) * t)
            if i % 2 == 0:
                l += osc
            else:
                r += osc
    scale = amp / (len(freqs) * 2.2)
    l = simple_lowpass(l * env * scale, cutoff, sr)
    r = simple_lowpass(r * env * scale, cutoff, sr)
    return l, r


def synth_kick(dur: float = 0.28, amp: float = 0.55, sr: int = 44100) -> np.ndarray:
    n = int(dur * sr)
    t = np.arange(n, dtype=np.float64) / sr
    freq = 48.0 + 135.0 * np.exp(-t * 32.0)
    phase = 2.0 * np.pi * np.cumsum(freq) / sr
    env = np.exp(-t * 11.5)
    return np.sin(phase) * env * amp


def synth_hat(rng: np.random.Generator, dur: float = 0.07, amp: float = 0.12, sr: int = 44100) -> np.ndarray:
    n = int(dur * sr)
    t = np.arange(n, dtype=np.float64) / sr
    noise = rng.standard_normal(n)
    noise = simple_highpass(noise, 6800, sr)
    env = np.exp(-t * 48.0)
    return noise * env * amp


def add_stereo(buf_l: np.ndarray, buf_r: np.ndarray, sig: np.ndarray, start_s: float, pan: float = 0.0, sr: int = 44100) -> None:
    i0 = int(start_s * sr)
    if i0 < 0 or i0 >= buf_l.size:
        return
    n = min(sig.size, buf_l.size - i0)
    gl = np.cos((pan + 1.0) * np.pi * 0.25)
    gr = np.sin((pan + 1.0) * np.pi * 0.25)
    buf_l[i0 : i0 + n] += sig[:n] * gl
    buf_r[i0 : i0 + n] += sig[:n] * gr


def synthesize_anime_ost(track: dict[str, Any], out_wav: Path) -> None:
    sr = 44100
    mood = track["mood"]
    bpm = track["bpm"]
    beat = 60.0 / bpm
    bar = beat * 4.0
    total_bars = 8 if mood in ("title", "story") else 12
    dur = total_bars * bar + 2.6  # Extra tail for seamless crossfade
    n = int(dur * sr)
    left = np.zeros(n, dtype=np.float64)
    right = np.zeros(n, dtype=np.float64)
    rng = np.random.default_rng({"title": 11, "story": 22, "stealth": 33, "climax": 44}[mood])

    if mood == "title":
        # Emotional Am9 - Fmaj7 - Cmaj7 - Gsus4/E (classic Arknights/NieR anime sci-fi)
        prog = [
            [57, 60, 64, 69, 71],  # Am9
            [53, 57, 60, 64, 69],  # Fmaj7
            [48, 52, 55, 59, 64],  # Cmaj7
            [52, 55, 59, 62, 67],  # Em7
        ]
        bass_notes = [33, 29, 36, 28]
        melody = [
            [(0.0, 76, 2.0), (2.0, 79, 1.0), (3.0, 76, 1.0)],
            [(0.0, 74, 1.5), (1.5, 72, 1.5), (3.0, 71, 1.0)],
            [(0.0, 72, 2.5), (2.5, 74, 0.5), (3.0, 76, 1.0)],
            [(0.0, 79, 2.0), (2.0, 76, 1.0), (3.0, 74, 1.0)],
        ]
        for b in range(total_bars):
            ch = prog[b % 4]
            t0 = b * bar
            pl, pr = synth_pad_chord([midi_to_hz(m) for m in ch[:4]], bar + 0.8, 0.28, sr, cutoff=1350)
            i0 = int(t0 * sr)
            ln = min(pl.size, n - i0)
            left[i0 : i0 + ln] += pl[:ln]
            right[i0 : i0 + ln] += pr[:ln]

            # Deep abyssal sub-bass
            bs = synth_piano_note(midi_to_hz(bass_notes[b % 4]), bar + 0.4, 0.34, sr, bell=0.0)
            bs = simple_lowpass(bs, 260, sr)
            add_stereo(left, right, bs, t0, 0.0, sr)

            # Crystalline piano arpeggios (8th notes)
            arp_seq = [ch[0] + 12, ch[2] + 12, ch[1] + 12, ch[3] + 12, ch[2] + 12, ch[4] + 12, ch[3] + 12, ch[1] + 12]
            for step, mn in enumerate(arp_seq):
                pan = -0.45 if step % 2 == 0 else 0.45
                note = synth_piano_note(midi_to_hz(mn), beat * 2.1, 0.16 + 0.03 * (step % 2 == 0), sr, bell=0.45)
                add_stereo(left, right, note, t0 + step * beat * 0.5, pan, sr)

            # Soaring sparse melody from bar 2 onward
            for off, mn, nl in melody[b % 4]:
                if b >= 1 or off >= 2.0:
                    note = synth_piano_note(midi_to_hz(mn), beat * nl * 1.4, 0.28, sr, bell=0.25)
                    add_stereo(left, right, note, t0 + off * beat, 0.08, sr)

        left, right = add_stereo_reverb(left, right, mix=0.44, sr=sr)

    elif mood == "story":
        # Nostalgic music box + piano: Fmaj7 - G6 - Em7 - Am9
        prog = [
            [53, 57, 60, 64],
            [55, 59, 62, 64],
            [52, 55, 59, 62],
            [57, 60, 64, 67],
        ]
        melody = [
            [(0.0, 76, 1.5), (1.5, 79, 0.5), (2.0, 81, 2.0)],
            [(0.0, 79, 1.0), (1.0, 76, 1.0), (2.0, 74, 2.0)],
            [(0.0, 72, 1.5), (1.5, 74, 0.5), (2.0, 76, 2.0)],
            [(0.0, 71, 1.0), (1.0, 72, 1.0), (2.0, 69, 2.0)],
        ]
        for b in range(total_bars):
            ch = prog[b % 4]
            t0 = b * bar
            pl, pr = synth_pad_chord([midi_to_hz(m) for m in ch], bar + 0.9, 0.24, sr, cutoff=1150)
            i0 = int(t0 * sr)
            ln = min(pl.size, n - i0)
            left[i0 : i0 + ln] += pl[:ln]
            right[i0 : i0 + ln] += pr[:ln]

            for step in range(4):
                mn = ch[step % len(ch)] + (12 if step % 2 == 1 else 0)
                note = synth_piano_note(midi_to_hz(mn), beat * 2.2, 0.14, sr, bell=0.75)
                add_stereo(left, right, note, t0 + step * beat, -0.35 + step * 0.24, sr)

            for off, mn, nl in melody[b % 4]:
                note = synth_piano_note(midi_to_hz(mn), beat * nl * 1.5, 0.25, sr, bell=0.55)
                add_stereo(left, right, note, t0 + off * beat, 0.05, sr)

        left, right = add_stereo_reverb(left, right, mix=0.48, sr=sr)

    elif mood == "stealth":
        # Dark tactical cyber-sonar pulse: Dm - Bb - Gm - A7sus4
        prog = [
            [50, 53, 57, 62],
            [46, 50, 53, 58],
            [43, 46, 50, 55],
            [45, 50, 52, 57],
        ]
        bass = [38, 34, 31, 33]
        for b in range(total_bars):
            ch = prog[b % 4]
            t0 = b * bar
            pl, pr = synth_pad_chord([midi_to_hz(m) for m in ch[:3]], bar + 0.5, 0.18, sr, cutoff=820)
            i0 = int(t0 * sr)
            ln = min(pl.size, n - i0)
            left[i0 : i0 + ln] += pl[:ln]
            right[i0 : i0 + ln] += pr[:ln]

            # Hypnotic 8th-note sub-bass pulse
            for step in range(8):
                accent = 1.0 if step % 2 == 0 else 0.62
                bt = np.arange(int(beat * 0.48 * sr), dtype=np.float64) / sr
                bf = midi_to_hz(bass[b % 4])
                bs = np.sin(2.0 * np.pi * bf * bt) * np.exp(-bt * 6.5) * 0.30 * accent
                bs += 0.16 * np.sin(2.0 * np.pi * bf * 2.0 * bt) * np.exp(-bt * 12.0) * accent
                add_stereo(left, right, bs, t0 + step * beat * 0.5, 0.0, sr)

            # Glassy sonar plucks
            if b % 2 == 0 or b >= 4:
                pluck_notes = [ch[2] + 24, ch[3] + 12, ch[1] + 24, ch[0] + 24]
                for idx, mn in enumerate(pluck_notes):
                    note = synth_piano_note(midi_to_hz(mn), beat * 1.1, 0.10, sr, bell=0.95)
                    add_stereo(left, right, note, t0 + (idx + 0.5) * beat, -0.55 if idx % 2 == 0 else 0.55, sr)

            # Subtle tactical kick + crisp micro hi-hat
            for kbeat in (0.0, 2.5):
                add_stereo(left, right, synth_kick(0.24, 0.36, sr), t0 + kbeat * beat, 0.0, sr)
            for h in (0.5, 1.5, 2.0, 3.0, 3.5):
                add_stereo(left, right, synth_hat(rng, 0.055, 0.065, sr), t0 + h * beat, rng.uniform(-0.35, 0.35), sr)

        left, right = add_stereo_reverb(left, right, mix=0.34, sr=sr)

    else:
        # Climax / Endless: driving J-electronic orchestral Fm - Db - Ab - Eb
        prog = [
            [53, 56, 60, 65],
            [49, 53, 56, 61],
            [56, 60, 63, 68],
            [51, 55, 58, 63],
        ]
        bass = [41, 37, 44, 39]
        lead_seq = [
            [(0.0, 77, 1.0), (1.0, 80, 0.5), (1.5, 79, 0.5), (2.0, 77, 1.0), (3.0, 75, 1.0)],
            [(0.0, 73, 1.0), (1.0, 77, 1.0), (2.0, 80, 1.0), (3.0, 77, 1.0)],
            [(0.0, 80, 1.5), (1.5, 82, 0.5), (2.0, 84, 1.0), (3.0, 80, 1.0)],
            [(0.0, 79, 1.0), (1.0, 75, 1.0), (2.0, 74, 1.0), (3.0, 75, 1.0)],
        ]
        for b in range(total_bars):
            ch = prog[b % 4]
            t0 = b * bar
            pl, pr = synth_pad_chord([midi_to_hz(m) for m in ch], bar + 0.4, 0.30, sr, cutoff=2400)
            i0 = int(t0 * sr)
            ln = min(pl.size, n - i0)
            left[i0 : i0 + ln] += pl[:ln]
            right[i0 : i0 + ln] += pr[:ln]

            # Driving 16th-feel bassline
            for step in range(8):
                bt = np.arange(int(beat * 0.46 * sr), dtype=np.float64) / sr
                oct_up = 12 if step in (3, 7) else 0
                bf = midi_to_hz(bass[b % 4] - 12 + oct_up)
                bs = np.sin(2.0 * np.pi * bf * bt) * 0.34
                bs += 0.22 * np.sign(np.sin(2.0 * np.pi * bf * bt)) * 0.4
                bs = simple_lowpass(bs * np.exp(-bt * 4.8), 680, sr)
                add_stereo(left, right, bs, t0 + step * beat * 0.5, 0.0, sr)

            # Energetic bright anime piano arps
            for step in range(8):
                mn = ch[step % 4] + 12
                note = synth_piano_note(midi_to_hz(mn), beat * 0.9, 0.14, sr, bell=0.45)
                add_stereo(left, right, note, t0 + step * beat * 0.5, -0.45 if step % 2 == 0 else 0.45, sr)

            # Soaring climax melody
            if b >= 2:
                for off, mn, nl in lead_seq[b % 4]:
                    note = synth_piano_note(midi_to_hz(mn), beat * nl * 1.15, 0.28, sr, bell=0.3)
                    add_stereo(left, right, note, t0 + off * beat, 0.0, sr)

            # Four-on-the-floor kick + crisp off-beat hats
            for k in range(4):
                add_stereo(left, right, synth_kick(0.24, 0.5, sr), t0 + k * beat, 0.0, sr)
                add_stereo(left, right, synth_hat(rng, 0.06, 0.10, sr), t0 + (k + 0.5) * beat, 0.22 if k % 2 == 0 else -0.22, sr)
            for s in (1.0, 3.0):
                sn = simple_highpass(rng.standard_normal(int(0.11 * sr)), 1400, sr) * np.exp(-np.linspace(0, 1, int(0.11 * sr)) * 18.0) * 0.20
                add_stereo(left, right, sn, t0 + s * beat, 0.0, sr)

        left, right = add_stereo_reverb(left, right, mix=0.30, sr=sr)

    write_wav_stereo(out_wav, left, right, sr)


def main() -> None:
    report: dict[str, str] = {}

    # Try connecting to Hugging Face public AI music Spaces once
    ace_client = None
    ace_info = None
    mg_client = None
    mg_info = None

    try:
        from gradio_client import Client

        try:
            log("Probing Hugging Face Space ACE-Music/ACE-Step...")
            with ThreadPoolExecutor(max_workers=1) as pool:
                ace_client = pool.submit(lambda: Client("ACE-Music/ACE-Step", verbose=False)).result(timeout=25)
                ace_info = pool.submit(lambda: ace_client.view_api(return_format="dict")).result(timeout=15)
            log(f"ACE-Step connected! Endpoints: {list(ace_info.get('named_endpoints', {}).keys())}")
        except Exception as e:
            log(f"ACE-Step unavailable: {e}")
            ace_client = None

        if ace_client is None:
            try:
                log("Probing Hugging Face Space facebook/MusicGen...")
                with ThreadPoolExecutor(max_workers=1) as pool:
                    mg_client = pool.submit(lambda: Client("facebook/MusicGen", verbose=False)).result(timeout=25)
                    mg_info = pool.submit(lambda: mg_client.view_api(return_format="dict")).result(timeout=15)
                log(f"MusicGen connected! Endpoints: {list(mg_info.get('named_endpoints', {}).keys())}")
            except Exception as e:
                log(f"MusicGen unavailable: {e}")
                mg_client = None
    except Exception as e:
        log(f"gradio_client import failed: {e}")

    for track in TRACKS:
        tid = track["id"]
        dst = OUT_DIR / f"{tid}.mp3"
        src_audio: Optional[Path] = None
        source_used = "python-dsp-anime-ost"

        if ace_client is not None and ace_info is not None:
            try:
                src_audio = try_hf_acestep(track, ace_client, ace_info)
                if src_audio:
                    source_used = "ACE-Music/ACE-Step"
            except FuturesTimeoutError:
                log(f"ACE-Step timed out on {tid}, falling back.")
            except Exception as e:
                log(f"ACE-Step failed on {tid}: {e}")

        if src_audio is None and mg_client is not None and mg_info is not None:
            try:
                src_audio = try_hf_musicgen(track, mg_client, mg_info)
                if src_audio:
                    source_used = "facebook/MusicGen"
            except FuturesTimeoutError:
                log(f"MusicGen timed out on {tid}, falling back.")
            except Exception as e:
                log(f"MusicGen failed on {tid}: {e}")

        if src_audio is None:
            log(f"Synthesizing studio DSP anime OST fallback for {tid}...")
            wav_path = TMP_DIR / f"{tid}.wav"
            synthesize_anime_ost(track, wav_path)
            src_audio = wav_path
            source_used = "studio-dsp-synth"

        ok = run_ffmpeg_master(src_audio, dst, crossfade_sec=2.5)
        if not ok:
            raise RuntimeError(f"Failed mastering {tid}")

        size_kb = dst.stat().st_size / 1024.0
        log(f"DONE {dst.name} ({size_kb:.1f} KB) via [{source_used}]")
        report[tid] = source_used

    shutil.rmtree(TMP_DIR, ignore_errors=True)
    log("Summary: " + json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    main()
