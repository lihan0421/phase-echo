#!/usr/bin/env python3
"""
Fetch bespoke Arknights-themed anime illustrations from Pollinations.ai
and optimize them to WebP + generate refreshed Talulah PWA icons.
"""
from __future__ import annotations

import io
import math
import time
import urllib.parse
import urllib.request
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT_ART = ROOT / "public" / "assets" / "art"
OUT_ICONS = ROOT / "public" / "icons"
RAW_DIR = ROOT / "scripts" / "raw_arknights"
OUT_ART.mkdir(parents=True, exist_ok=True)
OUT_ICONS.mkdir(parents=True, exist_ok=True)
RAW_DIR.mkdir(parents=True, exist_ok=True)

ASSETS = [
    {
        "name": "char-talulah",
        "w": 768,
        "h": 1024,
        "out_w": 540,
        "out_h": 720,
        "q": 85,
        "seed": 801,
        "prompt": (
            "anime visual novel bust portrait of a silver-white haired dragon girl leader with curved black dragon horns, "
            "fierce amber gold eyes, black and crimson military trench coat with white collar, subtle glowing fire embers, "
            "solid dark slate navy background #0b0e14, Arknights cel-shaded anime game illustration style, "
            "high detail linework, centered head and shoulders, no text, no watermark, no frame"
        ),
    },
    {
        "name": "char-frostnova",
        "w": 768,
        "h": 1024,
        "out_w": 540,
        "out_h": 720,
        "q": 85,
        "seed": 802,
        "prompt": (
            "anime visual novel bust portrait of a pale white-blue haired girl with tall white rabbit ears, "
            "serene icy cyan blue eyes, black and white winter tactical coat with scarf, delicate floating ice crystals, "
            "solid dark slate navy background #0b0e14, Arknights cel-shaded anime game illustration style, "
            "high detail linework, centered head and shoulders, no text, no watermark, no frame"
        ),
    },
    {
        "name": "char-snake",
        "w": 768,
        "h": 1024,
        "out_w": 540,
        "out_h": 720,
        "q": 85,
        "seed": 803,
        "prompt": (
            "anime visual novel bust portrait of a mysterious dark aristocratic villain wearing an ornate black and gold serpent mask visor, "
            "glowing molten amber eyes, tattered black imperial mantle with gold embroidery and floating dark crimson fire embers, "
            "solid dark slate navy background #0b0e14, Arknights cel-shaded anime game illustration style, "
            "dramatic rim lighting, centered head and shoulders, no text, no watermark, no frame"
        ),
    },
    {
        "name": "cg-chernobog",
        "w": 1280,
        "h": 720,
        "out_w": 1280,
        "out_h": 720,
        "q": 82,
        "seed": 804,
        "prompt": (
            "atmospheric anime sci-fi environment painting of a ruined snowy industrial citadel city at twilight, "
            "shattered concrete bridges, dark steel towers, glowing amber orange originium crystal spires, "
            "falling snow and distant burning embers in dark cloudy sky, Arknights visual novel background art, "
            "cinematic lighting, no characters, no people, no text, no watermark"
        ),
    },
    {
        "name": "title-kv",
        "w": 1280,
        "h": 720,
        "out_w": 1280,
        "out_h": 720,
        "q": 84,
        "seed": 805,
        "prompt": (
            "cinematic widescreen anime game key visual of a silver-white haired dragon girl with curved black dragon horns "
            "wearing a flowing black and crimson military coat standing on the right side of a snowy ruined industrial rooftop at night, "
            "holding a blazing crimson-gold burning sword, swirling golden fire embers and dark sky with open darker space on the left side, "
            "Arknights AAA anime illustration style, dramatic rim lighting, no text, no logo, no watermark"
        ),
    },
    {
        "name": "cg-finale",
        "w": 1280,
        "h": 720,
        "out_w": 1280,
        "out_h": 720,
        "q": 84,
        "seed": 806,
        "prompt": (
            "emotional widescreen anime cutscene illustration of a silver-white haired dragon girl with curved black horns "
            "in a black and crimson coat standing atop a tall snowy ruined tower as crimson embers dissolve into warm golden dawn sunlight "
            "breaking through dark clouds, breathtaking volumetric light rays, Arknights ending CG anime style, "
            "no text, no logo, no watermark"
        ),
    },
]


def fetch_one(item: dict) -> Path:
    name = item["name"]
    raw_path = RAW_DIR / f"{name}.jpg"
    out_path = OUT_ART / f"{name}.webp"
    encoded = urllib.parse.quote(item["prompt"])
    url = (
        f"https://image.pollinations.ai/prompt/{encoded}"
        f"?width={item['w']}&height={item['h']}&seed={item['seed']}&model=flux&nologo=true&enhance=false"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 PhaseEcho-AssetBot/1.0"})

    last_err = None
    for attempt in range(4):
        try:
            print(f"[ART] Fetching {name} (attempt {attempt + 1})...", flush=True)
            with urllib.request.urlopen(req, timeout=75) as resp:
                data = resp.read()
            if len(data) < 8000:
                raise RuntimeError(f"Tiny response ({len(data)} bytes)")
            img = Image.open(io.BytesIO(data)).convert("RGB")
            img.save(raw_path, "JPEG", quality=92)
            resized = img.resize((item["out_w"], item["out_h"]), Image.Resampling.LANCZOS)
            resized.save(out_path, "WEBP", quality=item["q"])
            print(f"[ART] SAVED {out_path.name} ({out_path.stat().st_size / 1024:.1f} KB)", flush=True)
            return out_path
        except Exception as e:
            last_err = e
            print(f"[ART] Retry {name} after error: {e}", flush=True)
            time.sleep(2.5 * (attempt + 1))

    raise RuntimeError(f"Failed fetching {name}: {last_err}")


def screen_blend(base: Image.Image, overlay: Image.Image) -> Image.Image:
    b = np.asarray(base.convert("RGBA"), dtype=np.float32) / 255.0
    o = np.asarray(overlay.convert("RGBA"), dtype=np.float32) / 255.0
    oa = o[..., 3:4]
    rgb = 1.0 - (1.0 - b[..., :3]) * (1.0 - o[..., :3] * oa)
    out = np.concatenate([rgb, np.ones_like(oa)], axis=-1)
    return Image.fromarray(np.clip(out * 255.0, 0, 255).astype(np.uint8), "RGBA")


def build_talulah_icon(talulah_path: Path, size: int) -> Image.Image:
    src = Image.open(talulah_path).convert("RGB")
    sw, sh = src.size
    # Square upper-body crop centered on Talulah's face & horns
    side = min(sw, int(sh * 0.72))
    x0 = (sw - side) // 2
    y0 = max(0, int(sh * 0.02))
    crop = src.crop((x0, y0, x0 + side, y0 + side)).resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")

    # Crisp Arknights amber-gold & crimson tactical framing rings
    ring = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(ring)
    pad1 = max(4, size // 28)
    d.ellipse([pad1, pad1, size - pad1, size - pad1], outline=(245, 158, 11, 235), width=max(2, size // 48))
    pad2 = max(2, size // 64)
    for i in range(0, 24, 2):
        a0 = i * 15
        a1 = a0 + 8
        d.arc([pad2, pad2, size - pad2, size - pad2], a0, a1, fill=(225, 29, 72, 220), width=max(2, size // 56))
    # Subtle corner crosshair ticks
    mid = size // 2
    tick = max(6, size // 18)
    d.line([mid, 0, mid, tick], fill=(253, 224, 71, 240), width=max(2, size // 72))
    d.line([mid, size - tick, mid, size], fill=(253, 224, 71, 240), width=max(2, size // 72))
    d.line([0, mid, tick, mid], fill=(253, 224, 71, 240), width=max(2, size // 72))
    d.line([size - tick, mid, size, mid], fill=(253, 224, 71, 240), width=max(2, size // 72))

    glow = ring.filter(ImageFilter.GaussianBlur(max(2, size // 42)))
    out = screen_blend(crop, glow)
    out = Image.alpha_composite(out, ring)
    return out.convert("RGB")


def main() -> None:
    for item in ASSETS:
        fetch_one(item)
        time.sleep(0.8)

    talulah_webp = OUT_ART / "char-talulah.webp"
    for sz in (180, 192, 512):
        ic = build_talulah_icon(talulah_webp, sz)
        p = OUT_ICONS / f"icon-{sz}.png"
        ic.save(p, "PNG", optimize=True)
        print(f"[ICON] SAVED {p.name} ({p.stat().st_size / 1024:.1f} KB)", flush=True)


if __name__ == "__main__":
    main()
