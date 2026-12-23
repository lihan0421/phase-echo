#!/usr/bin/env python3
"""
Compose and optimize all 6 bespoke anime sci-fi art assets + refreshed PWA icons
from the high-resolution generated anime portraits and abyssal cathedral painting.
"""
from __future__ import annotations

import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ART_DIR = Path("/Users/lihan/.gemini/antigravity/brain/6636d69d-2e58-40ba-a453-137636867426")
OUT_ART = Path(__file__).resolve().parent.parent / "public" / "assets" / "art"
OUT_ICONS = Path(__file__).resolve().parent.parent / "public" / "icons"
OUT_ART.mkdir(parents=True, exist_ok=True)
OUT_ICONS.mkdir(parents=True, exist_ok=True)

SHIONE_SRC = ART_DIR / "raw_char_shione_1797991857104.jpg"
RIN_SRC = ART_DIR / "raw_char_rin_1797991867246.jpg"
ABYSS_SRC = ART_DIR / "raw_cg_abyss_1797991858681.jpg"


def screen_blend(base: Image.Image, overlay: Image.Image) -> Image.Image:
    b = np.asarray(base.convert("RGBA"), dtype=np.float32) / 255.0
    o = np.asarray(overlay.convert("RGBA"), dtype=np.float32) / 255.0
    oa = o[..., 3:4]
    rgb = 1.0 - (1.0 - b[..., :3]) * (1.0 - o[..., :3] * oa)
    out = np.concatenate([rgb, np.ones_like(oa)], axis=-1)
    return Image.fromarray(np.clip(out * 255.0, 0, 255).astype(np.uint8), "RGBA")


def extract_foreground_alpha(img: Image.Image, bg_thresh: float = 0.095, feather: float = 0.14) -> Image.Image:
    """Create smooth alpha cutout for anime bust portraits on dark #050a18 backdrop."""
    arr = np.asarray(img.convert("RGB"), dtype=np.float32) / 255.0
    h, w, _ = arr.shape
    # Sample corner background color
    samples = np.concatenate([
        arr[:20, :20].reshape(-1, 3),
        arr[:20, w - 20:].reshape(-1, 3),
        arr[h - 30:, :20].reshape(-1, 3),
        arr[h - 30:, w - 20:].reshape(-1, 3),
    ], axis=0)
    bg = np.median(samples, axis=0)
    dist_bg = np.linalg.norm(arr - bg, axis=-1)

    # Also protect center face/body region softly
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    rx = (xx - w * 0.5) / (w * 0.42)
    ry = (yy - h * 0.56) / (h * 0.48)
    center_mask = np.clip(1.0 - (rx * rx + ry * ry - 0.55) * 0.85, 0.0, 1.0)

    alpha = np.clip((dist_bg - bg_thresh) / feather, 0.0, 1.0)
    alpha = np.maximum(alpha, center_mask * np.clip((dist_bg - 0.03) / 0.08, 0.0, 1.0))

    # Flood-like soft edge vignette to guarantee no hard borders
    edge_x = np.minimum(xx / (w * 0.06), (w - 1 - xx) / (w * 0.06))
    edge_y = np.minimum(yy / (h * 0.04), (h - 1 - yy) / (h * 0.08))
    alpha *= np.clip(np.minimum(edge_x, edge_y), 0.0, 1.0)

    a_img = Image.fromarray((alpha * 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(1.4))
    out = img.convert("RGBA")
    out.putalpha(a_img)
    return out


def make_sonar_ring_layer(size: tuple[int, int], center: tuple[float, float], radius: float,
                          color: tuple[int, int, int], width: int = 4, dashed: bool = False,
                          glow: float = 16.0, alpha: int = 230) -> Image.Image:
    w, h = size
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    cx, cy = center
    if not dashed:
        bbox = [cx - radius, cy - radius, cx + radius, cy + radius]
        draw.ellipse(bbox, outline=(*color, alpha), width=width)
    else:
        steps = 44
        for i in range(0, steps, 2):
            a0 = (360.0 * i) / steps
            a1 = (360.0 * (i + 1.15)) / steps
            bbox = [cx - radius, cy - radius, cx + radius, cy + radius]
            draw.arc(bbox, start=a0, end=a1, fill=(*color, alpha), width=width)

    blur = layer.filter(ImageFilter.GaussianBlur(glow))
    return Image.alpha_composite(blur, layer)


def make_spark_layer(size: tuple[int, int], center: tuple[float, float], radius: float,
                     color: tuple[int, int, int] = (253, 224, 71)) -> Image.Image:
    w, h = size
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    cx, cy = center
    for i in range(18):
        r = radius * (1.0 - i / 18.0)
        a = int(22 * ((i / 18.0) ** 1.8) + 8)
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(*color, min(255, a)))
    # Crisp white-gold star core
    cr = max(3, int(radius * 0.14))
    draw.ellipse([cx - cr, cy - cr, cx + cr, cy + cr], fill=(255, 251, 235, 255))
    draw.line([cx - cr * 4, cy, cx + cr * 4, cy], fill=(255, 251, 235, 210), width=2)
    draw.line([cx, cy - cr * 4, cx, cy + cr * 4], fill=(255, 251, 235, 210), width=2)
    return layer.filter(ImageFilter.GaussianBlur(2.0))


def build_echo0(shione: Image.Image) -> Image.Image:
    """Create ethereal crystalline Echo-0 portrait (Shione's resonance twin) with magenta-gold halo."""
    w, h = 540, 720
    base = Image.new("RGBA", (w, h), (5, 10, 24, 255))
    src = shione.copy().resize((w, h), Image.Resampling.LANCZOS).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    arr = np.asarray(src.convert("RGB"), dtype=np.float32) / 255.0

    # Shift cyan highlights -> ethereal magenta/gold crystalline palette while keeping anime skin tones warm
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    cyan_mask = np.clip((b - r) * 2.2 + (g - r) * 0.6, 0.0, 1.0)
    # Shift cyan hair/jacket trim to glowing rose-magenta & pale lavender
    nr = np.clip(r * (1.0 - cyan_mask * 0.35) + (b * 0.92 + 0.12) * cyan_mask * 0.85, 0.0, 1.0)
    ng = np.clip(g * (1.0 - cyan_mask * 0.62) + r * cyan_mask * 0.28, 0.0, 1.0)
    nb = np.clip(b * (1.0 - cyan_mask * 0.12) + 0.10 * cyan_mask, 0.0, 1.0)

    # Slight pale ethereal contrast boost
    recolored = np.stack([nr, ng, nb], axis=-1)
    recolored = np.clip((recolored - 0.04) * 1.08 + 0.02, 0.0, 1.0)
    re_img = Image.fromarray((recolored * 255).astype(np.uint8), "RGB")
    re_img = ImageEnhance.Brightness(re_img).enhance(0.96)
    re_img = ImageEnhance.Contrast(re_img).enhance(1.06)

    # Golden harmonic halo behind her head
    halo_cx, halo_cy = w * 0.50, h * 0.27
    halo_outer = make_sonar_ring_layer((w, h), (halo_cx, halo_cy), 162, (253, 224, 71), width=4, glow=18, alpha=235)
    halo_mid = make_sonar_ring_layer((w, h), (halo_cx, halo_cy), 140, (244, 63, 94), width=3, dashed=True, glow=12, alpha=210)
    halo_inner = make_sonar_ring_layer((w, h), (halo_cx, halo_cy), 184, (244, 63, 94), width=2, dashed=True, glow=10, alpha=140)
    base = screen_blend(base, halo_outer)
    base = screen_blend(base, halo_mid)
    base = screen_blend(base, halo_inner)

    # Composite recolored Echo-0 foreground over the halo
    fg = extract_foreground_alpha(re_img, bg_thresh=0.09, feather=0.14)
    base.alpha_composite(fg)

    # Magenta-gold acoustic light ribbons sweeping across front
    ribbon = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ribbon)
    pts1 = []
    pts2 = []
    for x in range(-20, w + 20, 8):
        t = x / w
        y1 = h * 0.72 + math.sin(t * math.pi * 2.1 + 0.5) * 48 - t * 50
        y2 = h * 0.64 + math.sin(t * math.pi * 2.4 + 2.2) * 34 + t * 25
        pts1.append((x, y1))
        pts2.append((x, y2))
    rd.line(pts1, fill=(244, 63, 94, 155), width=3)
    rd.line(pts2, fill=(253, 224, 71, 130), width=2)
    ribbon = Image.alpha_composite(ribbon.filter(ImageFilter.GaussianBlur(8)), ribbon)
    base = screen_blend(base, ribbon)

    # Subtle floating resonance sparks
    for sx, sy, sr, col in [
        (110, 180, 18, (253, 224, 71)),
        (430, 210, 22, (244, 63, 94)),
        (150, 480, 16, (244, 63, 94)),
        (415, 440, 15, (253, 224, 71)),
    ]:
        base = screen_blend(base, make_spark_layer((w, h), (sx, sy), sr, col))

    return base.convert("RGB")


def build_title_kv(abyss: Image.Image, shione: Image.Image) -> Image.Image:
    w, h = 1280, 720
    bg = abyss.copy().resize((w, h), Image.Resampling.LANCZOS).convert("RGBA")

    # Deepen slightly on left/lower for crisp title UI readability
    shade = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sa = np.zeros((h, w, 4), dtype=np.uint8)
    xx = np.linspace(0, 1, w)[None, :]
    yy = np.linspace(0, 1, h)[:, None]
    left_dark = np.clip((0.55 - xx) / 0.55, 0.0, 1.0) * 0.62
    bot_dark = np.clip((yy - 0.55) / 0.45, 0.0, 1.0) * 0.55
    alpha = np.clip(0.18 + np.maximum(left_dark, bot_dark), 0.0, 0.82)
    sa[..., 0] = 3
    sa[..., 1] = 7
    sa[..., 2] = 18
    sa[..., 3] = (alpha * 255).astype(np.uint8)
    shade = Image.fromarray(sa, "RGBA")
    bg = Image.alpha_composite(bg, shade)

    # Intersecting giant cyan & magenta sonar rings behind Shione
    cx1, cy1, r1 = 760, 355, 255
    cx2, cy2, r2 = 960, 355, 255
    bg = screen_blend(bg, make_sonar_ring_layer((w, h), (cx1, cy1), r1, (56, 189, 248), width=5, glow=22, alpha=230))
    bg = screen_blend(bg, make_sonar_ring_layer((w, h), (cx1, cy1), 175, (56, 189, 248), width=2, dashed=True, glow=12, alpha=165))
    bg = screen_blend(bg, make_sonar_ring_layer((w, h), (cx2, cy2), r2, (244, 63, 94), width=5, glow=22, alpha=215))
    bg = screen_blend(bg, make_sonar_ring_layer((w, h), (cx2, cy2), 185, (244, 63, 94), width=2, dashed=True, glow=12, alpha=160))

    # Exact circle intersection golden sparks
    dx = (cx2 - cx1) * 0.5
    iy_off = math.sqrt(max(0.0, r1 * r1 - dx * dx))
    bg = screen_blend(bg, make_spark_layer((w, h), (860, cy1 - iy_off), 54, (253, 224, 71)))
    bg = screen_blend(bg, make_spark_layer((w, h), (860, cy1 + iy_off), 48, (253, 224, 71)))

    # Place Shione on the right-center stage
    sh_h = 740
    sh_w = int(sh_h * (shione.width / shione.height))
    sh_resized = shione.copy().resize((sh_w, sh_h), Image.Resampling.LANCZOS)
    sh_fg = extract_foreground_alpha(sh_resized, bg_thresh=0.095, feather=0.14)
    bg.alpha_composite(sh_fg, dest=(int(w * 0.67 - sh_w * 0.5), int(h - sh_h + 44)))

    # Subtle foreground light arc sweeping in front
    fg_arc = make_sonar_ring_layer((w, h), (860, 390), 340, (56, 189, 248), width=2, dashed=True, glow=10, alpha=110)
    bg = screen_blend(bg, fg_arc)

    return bg.convert("RGB")


def build_finale_cg(abyss: Image.Image, shione: Image.Image, echo0: Image.Image) -> Image.Image:
    w, h = 1280, 720
    bg = abyss.copy().resize((w, h), Image.Resampling.LANCZOS).convert("RGBA")
    bg = ImageEnhance.Brightness(bg.convert("RGB")).enhance(0.82).convert("RGBA")

    # Blazing golden harmonic aurora core in center
    aurora = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx = (xx - w * 0.5) / 260.0
    dy = (yy - h * 0.44) / 210.0
    glow_gold = np.exp(-(dx * dx + dy * dy))
    glow_cyan = np.exp(-(((xx - w * 0.25) / 360.0) ** 2 + ((yy - h * 0.5) / 260.0) ** 2)) * 0.55
    glow_rose = np.exp(-(((xx - w * 0.75) / 360.0) ** 2 + ((yy - h * 0.5) / 260.0) ** 2)) * 0.55
    aa = np.zeros((h, w, 4), dtype=np.float32)
    aa[..., 0] = glow_gold * 253 + glow_cyan * 56 + glow_rose * 244
    aa[..., 1] = glow_gold * 224 + glow_cyan * 189 + glow_rose * 63
    aa[..., 2] = glow_gold * 120 + glow_cyan * 248 + glow_rose * 94
    aa[..., 3] = np.clip((glow_gold * 0.85 + glow_cyan * 0.5 + glow_rose * 0.5) * 255, 0, 255)
    aurora = Image.fromarray(np.clip(aa, 0, 255).astype(np.uint8), "RGBA")
    bg = screen_blend(bg, aurora)

    # Intersecting harmonic wave rings
    bg = screen_blend(bg, make_sonar_ring_layer((w, h), (470, 355), 250, (56, 189, 248), width=4, glow=18, alpha=210))
    bg = screen_blend(bg, make_sonar_ring_layer((w, h), (810, 355), 250, (244, 63, 94), width=4, glow=18, alpha=210))
    bg = screen_blend(bg, make_sonar_ring_layer((w, h), (640, 355), 140, (253, 224, 71), width=3, dashed=True, glow=14, alpha=220))

    # Shione on left, Echo-0 on right facing each other
    p_h = 680
    p_w = int(p_h * (shione.width / shione.height))
    sh_fg = extract_foreground_alpha(shione.copy().resize((p_w, p_h), Image.Resampling.LANCZOS), 0.09, 0.14)
    ec_fg = extract_foreground_alpha(echo0.copy().resize((p_w, p_h), Image.Resampling.LANCZOS), 0.09, 0.14)
    bg.alpha_composite(sh_fg, dest=(int(w * 0.25 - p_w * 0.5), h - p_h + 45))
    bg.alpha_composite(ec_fg, dest=(int(w * 0.75 - p_w * 0.5), h - p_h + 45))

    # Central blooming golden spark
    bg = screen_blend(bg, make_spark_layer((w, h), (640, 345), 95, (253, 224, 71)))
    bg = screen_blend(bg, make_spark_layer((w, h), (640, 210), 42, (255, 251, 235)))
    bg = screen_blend(bg, make_spark_layer((w, h), (640, 490), 38, (255, 251, 235)))

    return bg.convert("RGB")


def build_pwa_icon(shione: Image.Image, size: int) -> Image.Image:
    base = Image.new("RGBA", (size, size), (4, 9, 22, 255))
    # Subtle radial glow
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    d = np.hypot(xx - size * 0.5, yy - size * 0.5) / (size * 0.6)
    g = np.clip(1.0 - d, 0.0, 1.0)
    bg_arr = np.zeros((size, size, 4), dtype=np.uint8)
    bg_arr[..., 0] = (4 + g * 12).astype(np.uint8)
    bg_arr[..., 1] = (9 + g * 28).astype(np.uint8)
    bg_arr[..., 2] = (22 + g * 50).astype(np.uint8)
    bg_arr[..., 3] = 255
    base = Image.fromarray(bg_arr, "RGBA")

    # Cropped Shione face centered nicely
    sw, sh = shione.size
    crop = shione.crop((int(sw * 0.14), int(sh * 0.05), int(sw * 0.86), int(sh * 0.59)))
    crop = crop.resize((size, size), Image.Resampling.LANCZOS)
    fg = extract_foreground_alpha(crop, bg_thresh=0.08, feather=0.14)
    base.alpha_composite(fg)

    # Intersecting cyan/magenta frame rings cleanly outside the face
    base = screen_blend(base, make_sonar_ring_layer((size, size), (size * 0.5, size * 0.5), size * 0.44, (56, 189, 248), max(2, size // 50), dashed=False, glow=max(3, size // 28), alpha=220))
    base = screen_blend(base, make_sonar_ring_layer((size, size), (size * 0.5, size * 0.5), size * 0.48, (244, 63, 94), max(2, size // 64), dashed=True, glow=max(3, size // 32), alpha=205))
    base = screen_blend(base, make_spark_layer((size, size), (size * 0.5, size * 0.06), size * 0.095, (253, 224, 71)))
    base = screen_blend(base, make_spark_layer((size, size), (size * 0.94, size * 0.5), size * 0.075, (253, 224, 71)))
    return base.convert("RGB")


def main() -> None:
    shione = Image.open(SHIONE_SRC).convert("RGB")
    rin = Image.open(RIN_SRC).convert("RGB")
    abyss = Image.open(ABYSS_SRC).convert("RGB")

    # 1. Save portraits
    shione_out = shione.resize((540, 720), Image.Resampling.LANCZOS)
    rin_out = rin.resize((540, 720), Image.Resampling.LANCZOS)
    echo0_out = build_echo0(shione)
    shione_out.save(OUT_ART / "char-shione.webp", "WEBP", quality=85)
    rin_out.save(OUT_ART / "char-rin.webp", "WEBP", quality=85)
    echo0_out.save(OUT_ART / "char-echo0.webp", "WEBP", quality=85)

    # 2. Save environment & CGs
    abyss_out = abyss.resize((1280, 720), Image.Resampling.LANCZOS)
    title_out = build_title_kv(abyss, shione)
    finale_out = build_finale_cg(abyss, shione, echo0_out)
    abyss_out.save(OUT_ART / "cg-abyss.webp", "WEBP", quality=82)
    title_out.save(OUT_ART / "title-kv.webp", "WEBP", quality=84)
    finale_out.save(OUT_ART / "cg-finale.webp", "WEBP", quality=84)

    # 3. Refresh PWA icons with Shione + sonar rings
    for sz in (180, 192, 512):
        ic = build_pwa_icon(shione, sz)
        ic.save(OUT_ICONS / f"icon-{sz}.png", "PNG", optimize=True)

    for p in sorted(OUT_ART.glob("*.webp")):
        print(f"[ART] {p.name} ({p.stat().st_size / 1024:.1f} KB)")
    for p in sorted(OUT_ICONS.glob("*.png")):
        print(f"[ICON] {p.name} ({p.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
