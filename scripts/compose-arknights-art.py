#!/usr/bin/env python3
"""
Compose all 6 cohesive, watermark-free Arknights: Ashes of Resonance anime art assets
+ refreshed Talulah PWA icons using our verified high-res source illustrations.
"""
from __future__ import annotations

import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ARTIFACT_DIR = Path("/Users/lihan/.gemini/antigravity/brain/6636d69d-2e58-40ba-a453-137636867426")
OUT_ART = ROOT / "public" / "assets" / "art"
OUT_ICONS = ROOT / "public" / "icons"
RAW_TALULAH = ROOT / "scripts" / "raw_arknights" / "char-talulah.jpg"
RAW_RIN = ARTIFACT_DIR / "raw_char_rin_1797991867246.jpg"
RAW_SHIONE = ARTIFACT_DIR / "raw_char_shione_1797991857104.jpg"
RAW_ABYSS = ARTIFACT_DIR / "raw_cg_abyss_1797991858681.jpg"

OUT_ART.mkdir(parents=True, exist_ok=True)
OUT_ICONS.mkdir(parents=True, exist_ok=True)


def screen_blend(base: Image.Image, overlay: Image.Image) -> Image.Image:
    b = np.asarray(base.convert("RGBA"), dtype=np.float32) / 255.0
    o = np.asarray(overlay.convert("RGBA"), dtype=np.float32) / 255.0
    oa = o[..., 3:4]
    rgb = 1.0 - (1.0 - b[..., :3]) * (1.0 - o[..., :3] * oa)
    out = np.concatenate([rgb, np.ones_like(oa)], axis=-1)
    return Image.fromarray(np.clip(out * 255.0, 0, 255).astype(np.uint8), "RGBA")


def extract_portrait_alpha(img: Image.Image, bg_thresh: float = 0.09, feather: float = 0.14) -> Image.Image:
    arr = np.asarray(img.convert("RGB"), dtype=np.float32) / 255.0
    h, w, _ = arr.shape
    samples = np.concatenate([
        arr[:24, :24].reshape(-1, 3),
        arr[:24, w - 24:].reshape(-1, 3),
        arr[h - 32:, :24].reshape(-1, 3),
        arr[h - 32:, w - 24:].reshape(-1, 3),
    ], axis=0)
    bg = np.median(samples, axis=0)
    d_bg = np.linalg.norm(arr - bg, axis=-1)

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    rx = (xx - w * 0.5) / (w * 0.44)
    ry = (yy - h * 0.54) / (h * 0.49)
    center = np.clip(1.0 - (rx * rx + ry * ry - 0.58) * 0.85, 0.0, 1.0)
    alpha = np.clip((d_bg - bg_thresh) / feather, 0.0, 1.0)
    alpha = np.maximum(alpha, center * np.clip((d_bg - 0.03) / 0.09, 0.0, 1.0))

    edge_x = np.minimum(xx / (w * 0.05), (w - 1 - xx) / (w * 0.05))
    edge_y = np.minimum(yy / (h * 0.04), (h - 1 - yy) / (h * 0.06))
    alpha *= np.clip(np.minimum(edge_x, edge_y), 0.0, 1.0)

    a_img = Image.fromarray((alpha * 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(1.4))
    out = img.convert("RGBA")
    out.putalpha(a_img)
    return out


def make_ring(size: tuple[int, int], center: tuple[float, float], radius: float,
              color: tuple[int, int, int], width: int = 4, dashed: bool = False,
              glow: float = 16.0, alpha: int = 230) -> Image.Image:
    w, h = size
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = center
    bbox = [cx - radius, cy - radius, cx + radius, cy + radius]
    if not dashed:
        d.ellipse(bbox, outline=(*color, alpha), width=width)
    else:
        steps = 40
        for i in range(0, steps, 2):
            d.arc(bbox, i * (360 / steps), (i + 1.15) * (360 / steps), fill=(*color, alpha), width=width)
    blur = layer.filter(ImageFilter.GaussianBlur(glow))
    return Image.alpha_composite(blur, layer)


def make_embers(size: tuple[int, int], seed: int, count: int,
                colors: list[tuple[int, int, int]], snow: bool = False) -> Image.Image:
    w, h = size
    rng = np.random.default_rng(seed)
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for i in range(count):
        x = float(rng.uniform(0, w))
        y = float(rng.uniform(0, h))
        r = float(rng.uniform(1.2, 4.2))
        col = colors[i % len(colors)]
        alpha = int(rng.uniform(95, 235))
        if snow:
            d.ellipse([x - r, y - r, x + r, y + r], fill=(*col, alpha))
        else:
            dx = float(rng.uniform(-4, 4))
            dy = float(rng.uniform(-9, -3))
            d.line([x, y, x + dx, y + dy], fill=(*col, alpha), width=max(1, int(r * 0.7)))
            d.ellipse([x - r * 0.8, y - r * 0.8, x + r * 0.8, y + r * 0.8], fill=(255, 245, 200, alpha))
    return Image.alpha_composite(layer.filter(ImageFilter.GaussianBlur(2.2)), layer)


def make_spark(size: tuple[int, int], center: tuple[float, float], radius: float,
               color: tuple[int, int, int] = (245, 158, 11)) -> Image.Image:
    w, h = size
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = center
    for i in range(16):
        r = radius * (1.0 - i / 16.0)
        a = int(22 * ((i / 16.0) ** 1.7) + 6)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(*color, min(255, a)))
    cr = max(3, int(radius * 0.13))
    d.ellipse([cx - cr, cy - cr, cx + cr, cy + cr], fill=(255, 251, 235, 255))
    return layer.filter(ImageFilter.GaussianBlur(2.4))


def build_talulah() -> Image.Image:
    raw = Image.open(RAW_TALULAH).convert("RGB")
    rw, rh = raw.size
    # Cleanly crop bottom 7% to eliminate the pollinations.ai watermark completely
    clean = raw.crop((0, 0, rw, int(rh * 0.925)))
    w, h = 540, 720
    clean = clean.resize((w, h), Image.Resampling.LANCZOS)
    clean = ImageEnhance.Contrast(clean).enhance(1.09)
    clean = ImageEnhance.Color(clean).enhance(1.12)

    base = Image.new("RGBA", (w, h), (9, 12, 18, 255))
    # Subtle warm crimson-amber rim halo behind Talulah
    rim = make_spark((w, h), (w * 0.5, h * 0.42), 255, (225, 29, 72))
    rim2 = make_spark((w, h), (w * 0.52, h * 0.36), 175, (245, 158, 11))
    base = screen_blend(base, rim)
    base = screen_blend(base, rim2)

    # Composite portrait cleanly
    fg = extract_portrait_alpha(clean, bg_thresh=0.075, feather=0.14)
    base.alpha_composite(fg)

    # Burning crimson-gold embers drifting up
    base = screen_blend(base, make_embers((w, h), 101, 28, [(245, 158, 11), (225, 29, 72), (253, 224, 71)]))
    return base.convert("RGB")


def build_frostnova() -> Image.Image:
    w, h = 540, 720
    rin = Image.open(RAW_RIN).convert("RGB").resize((w, h), Image.Resampling.LANCZOS)
    base = Image.new("RGBA", (w, h), (8, 13, 22, 255))

    # Shift tone slightly cooler icy winter-blue
    arr = np.asarray(rin, dtype=np.float32) / 255.0
    arr[..., 0] *= 0.90
    arr[..., 1] *= 0.98
    arr[..., 2] = np.clip(arr[..., 2] * 1.07 + 0.02, 0.0, 1.0)
    cool = Image.fromarray((arr * 255).astype(np.uint8), "RGB")

    # Frost aura behind (keep clean natural anime silhouette without pasted-on polygons)
    base = screen_blend(base, make_spark((w, h), (w * 0.5, h * 0.38), 245, (56, 189, 248)))
    base = screen_blend(base, make_ring((w, h), (w * 0.5, h * 0.36), 192, (125, 211, 252), width=2, dashed=True, glow=12, alpha=170))

    fg = extract_portrait_alpha(cool, bg_thresh=0.085, feather=0.12)
    base.alpha_composite(fg)

    # Subtle icy mist & crystalline snowfall
    base = screen_blend(base, make_embers((w, h), 202, 52, [(224, 242, 254), (125, 211, 252)], snow=True))
    return base.convert("RGB")


def build_snake() -> Image.Image:
    """Create menacing Deathless Black Snake portrait (dark crimson/gold imperial silhouette + serpent visor)."""
    w, h = 540, 720
    src = Image.open(RAW_TALULAH).convert("RGB")
    rw, rh = src.size
    clean = src.crop((0, 0, rw, int(rh * 0.925))).resize((w, h), Image.Resampling.LANCZOS).transpose(Image.Transpose.FLIP_LEFT_RIGHT)

    # Darken & shift into blackened obsidian + molten crimson-gold aura
    arr = np.asarray(clean, dtype=np.float32) / 255.0
    lum = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
    obsidian = np.stack([
        np.clip(lum * 0.65 + arr[..., 0] * 0.28, 0.0, 1.0),
        np.clip(lum * 0.28, 0.0, 1.0),
        np.clip(lum * 0.30, 0.0, 1.0),
    ], axis=-1)
    dark_img = Image.fromarray((obsidian * 255).astype(np.uint8), "RGB")

    base = Image.new("RGBA", (w, h), (7, 5, 10, 255))
    # Ominous crimson-gold serpent halo
    base = screen_blend(base, make_ring((w, h), (w * 0.5, h * 0.35), 182, (225, 29, 72), width=5, glow=22, alpha=230))
    base = screen_blend(base, make_ring((w, h), (w * 0.5, h * 0.35), 152, (234, 179, 8), width=3, dashed=True, glow=12, alpha=210))
    base = screen_blend(base, make_spark((w, h), (w * 0.5, h * 0.38), 240, (225, 29, 72)))

    fg = extract_portrait_alpha(dark_img, bg_thresh=0.05, feather=0.11)
    base.alpha_composite(fg)

    # Subtle glowing molten crimson aura along bottom + floating Black Snake embers (no crude mask polygon!)
    base = screen_blend(base, make_embers((w, h), 303, 46, [(225, 29, 72), (245, 158, 11), (253, 224, 71)]))
    return base.convert("RGB")


def build_chernobog_bg() -> Image.Image:
    w, h = 1280, 720
    abyss = Image.open(RAW_ABYSS).convert("RGB").resize((w, h), Image.Resampling.LANCZOS)
    arr = np.asarray(abyss, dtype=np.float32) / 255.0

    # Shift cold blue underwater ruins -> atmospheric snowy burning Chernobog twilight
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    fire_glow = np.exp(-(((xx - w * 0.68) / 420.0) ** 2 + ((yy - h * 0.72) / 290.0) ** 2))
    dawn_sky = np.clip(1.0 - yy / (h * 0.62), 0.0, 1.0)

    nr = np.clip(arr[..., 0] * 0.92 + fire_glow * 0.42 + arr[..., 2] * 0.14, 0.0, 1.0)
    ng = np.clip(arr[..., 1] * 0.68 + fire_glow * 0.17 + dawn_sky * 0.04, 0.0, 1.0)
    nb = np.clip(arr[..., 2] * 0.62 + dawn_sky * 0.10, 0.0, 1.0)
    img = Image.fromarray((np.stack([nr, ng, nb], axis=-1) * 255).astype(np.uint8), "RGB").convert("RGBA")

    # Amber Originium spire glow + falling snow + burning embers
    img = screen_blend(img, make_spark((w, h), (int(w * 0.70), int(h * 0.72)), 260, (245, 158, 11)))
    img = screen_blend(img, make_embers((w, h), 404, 85, [(224, 242, 254), (203, 213, 225)], snow=True))
    img = screen_blend(img, make_embers((w, h), 405, 42, [(245, 158, 11), (225, 29, 72), (253, 224, 71)]))
    return img.convert("RGB")


def extract_talulah_solid_coat(img: Image.Image) -> Image.Image:
    """Cutout tailored for Talulah's dark military coat so the torso stays 100% opaque."""
    arr = np.asarray(img.convert("RGB"), dtype=np.float32) / 255.0
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    lum = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
    # Keep lower coat silhouette solid using generous elliptical body shield
    body_ell = (((xx - w * 0.50) / (w * 0.44)) ** 2 + ((yy - h * 0.80) / (h * 0.36)) ** 2) < 1.0
    head_ell = (((xx - w * 0.50) / (w * 0.36)) ** 2 + ((yy - h * 0.36) / (h * 0.32)) ** 2) < 1.0
    alpha = np.clip((lum - 0.045) / 0.10, 0.0, 1.0)
    alpha = np.where(body_ell, np.maximum(alpha, 0.96), alpha)
    alpha = np.where(head_ell, np.maximum(alpha, np.clip((lum - 0.025) / 0.06, 0.0, 1.0)), alpha)
    edge_x = np.minimum(xx / (w * 0.08), (w - 1 - xx) / (w * 0.08))
    edge_y = np.minimum(yy / (h * 0.04), (h - 1 - yy) / (h * 0.06))
    alpha *= np.clip(np.minimum(edge_x, edge_y), 0.0, 1.0)
    a_img = Image.fromarray((alpha * 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(2.0))
    out = img.convert("RGBA")
    out.putalpha(a_img)
    return out


def build_title_kv(chernobog: Image.Image, talulah: Image.Image) -> Image.Image:
    w, h = 1280, 720
    bg = chernobog.copy().convert("RGBA")

    # Dark dramatic left-side vignette for razor-sharp Arknights title typography
    sa = np.zeros((h, w, 4), dtype=np.uint8)
    xx = np.linspace(0, 1, w)[None, :]
    yy = np.linspace(0, 1, h)[:, None]
    left_dark = np.clip((0.58 - xx) / 0.58, 0.0, 1.0) * 0.78
    bot_dark = np.clip((yy - 0.60) / 0.40, 0.0, 1.0) * 0.52
    sa[..., 0] = 6
    sa[..., 1] = 8
    sa[..., 2] = 14
    sa[..., 3] = (np.clip(0.16 + np.maximum(left_dark, bot_dark), 0.0, 0.88) * 255).astype(np.uint8)
    bg = Image.alpha_composite(bg, Image.fromarray(sa, "RGBA"))

    # Massive Arknights amber-gold & crimson Arts resonance rings behind Talulah
    bg = screen_blend(bg, make_ring((w, h), (890, 350), 270, (245, 158, 11), width=4, glow=20, alpha=225))
    bg = screen_blend(bg, make_ring((w, h), (890, 350), 232, (225, 29, 72), width=3, dashed=True, glow=14, alpha=205))
    bg = screen_blend(bg, make_ring((w, h), (1020, 350), 210, (253, 224, 71), width=2, dashed=True, glow=12, alpha=155))

    # Talulah standing heroically on right-center stage with solid dark coat
    th = 735
    tw = int(th * (talulah.width / talulah.height))
    tfg = extract_talulah_solid_coat(talulah.copy().resize((tw, th), Image.Resampling.LANCZOS))
    bg.alpha_composite(tfg, dest=(int(w * 0.70 - tw * 0.5), h - th + 32))

    bg = screen_blend(bg, make_embers((w, h), 505, 62, [(245, 158, 11), (225, 29, 72), (253, 224, 71)]))
    return bg.convert("RGB")


def build_finale_cg(chernobog: Image.Image, talulah: Image.Image, frostnova: Image.Image) -> Image.Image:
    w, h = 1280, 720
    bg = chernobog.copy().convert("RGBA")

    # Warm golden dawn sunlight breaking across Chernobog sky
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dawn = np.exp(-(((xx - w * 0.5) / 480.0) ** 2 + ((yy - h * 0.25) / 360.0) ** 2))
    da = np.zeros((h, w, 4), dtype=np.float32)
    da[..., 0] = dawn * 253
    da[..., 1] = dawn * 212
    da[..., 2] = dawn * 115
    da[..., 3] = np.clip(dawn * 210, 0, 255)
    bg = screen_blend(bg, Image.fromarray(da.astype(np.uint8), "RGBA"))

    # Golden halo rings blooming in center
    bg = screen_blend(bg, make_ring((w, h), (640, 330), 250, (253, 224, 71), width=4, glow=22, alpha=230))
    bg = screen_blend(bg, make_ring((w, h), (640, 330), 195, (56, 189, 248), width=3, dashed=True, glow=14, alpha=190))

    p_h = 665
    p_w = int(p_h * (talulah.width / talulah.height))
    t_fg = extract_talulah_solid_coat(talulah.copy().resize((p_w, p_h), Image.Resampling.LANCZOS))
    f_fg = extract_portrait_alpha(frostnova.copy().resize((p_w, p_h), Image.Resampling.LANCZOS), 0.08, 0.14)
    bg.alpha_composite(t_fg, dest=(int(w * 0.28 - p_w * 0.5), h - p_h + 38))
    bg.alpha_composite(f_fg, dest=(int(w * 0.72 - p_w * 0.5), h - p_h + 38))

    bg = screen_blend(bg, make_spark((w, h), (640, 330), 110, (253, 224, 71)))
    bg = screen_blend(bg, make_embers((w, h), 606, 48, [(253, 224, 71), (224, 242, 254)]))
    return bg.convert("RGB")


def build_pwa_icon(talulah: Image.Image, size: int) -> Image.Image:
    sw, sh = talulah.size
    side = min(sw, int(sh * 0.72))
    x0 = (sw - side) // 2
    y0 = max(0, int(sh * 0.03))
    crop = talulah.crop((x0, y0, x0 + side, y0 + side)).resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")

    ring = make_ring((size, size), (size * 0.5, size * 0.5), size * 0.44, (245, 158, 11), max(2, size // 50), glow=max(2, size // 30), alpha=230)
    ring2 = make_ring((size, size), (size * 0.5, size * 0.5), size * 0.48, (225, 29, 72), max(2, size // 64), dashed=True, glow=max(2, size // 32), alpha=210)
    out = screen_blend(crop, ring)
    out = screen_blend(out, ring2)
    out = screen_blend(out, make_spark((size, size), (size * 0.5, size * 0.06), size * 0.09, (253, 224, 71)))
    return out.convert("RGB")


def main() -> None:
    talulah = build_talulah()
    frostnova = build_frostnova()
    snake = build_snake()
    chernobog = build_chernobog_bg()
    title_kv = build_title_kv(chernobog, talulah)
    finale_cg = build_finale_cg(chernobog, talulah, frostnova)

    # Remove old non-Arknights art files cleanly
    for old in ("char-shione.webp", "char-rin.webp", "char-echo0.webp", "cg-abyss.webp"):
        p = OUT_ART / old
        if p.exists():
            p.unlink()

    talulah.save(OUT_ART / "char-talulah.webp", "WEBP", quality=86)
    frostnova.save(OUT_ART / "char-frostnova.webp", "WEBP", quality=86)
    snake.save(OUT_ART / "char-snake.webp", "WEBP", quality=86)
    chernobog.save(OUT_ART / "cg-chernobog.webp", "WEBP", quality=82)
    title_kv.save(OUT_ART / "title-kv.webp", "WEBP", quality=84)
    finale_cg.save(OUT_ART / "cg-finale.webp", "WEBP", quality=84)

    for sz in (180, 192, 512):
        ic = build_pwa_icon(talulah, sz)
        ic.save(OUT_ICONS / f"icon-{sz}.png", "PNG", optimize=True)

    for p in sorted(OUT_ART.glob("*.webp")):
        print(f"[ART] {p.name} ({p.stat().st_size / 1024:.1f} KB)")
    for p in sorted(OUT_ICONS.glob("*.png")):
        print(f"[ICON] {p.name} ({p.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
