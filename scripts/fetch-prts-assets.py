#!/usr/bin/env python3
"""
Process official PRTS Wiki Arknights assets (Talulah E1/E2, FrostNova, Deathless Black Snake,
Chernobog background, Talulah Operator Icon) into optimized WebP + RGBA PNG PWA icons.
"""
from __future__ import annotations

from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RAW = Path("/tmp/prts_raw")
OUT_ART = ROOT / "public" / "assets" / "art"
OUT_ICONS = ROOT / "public" / "icons"
OUT_ART.mkdir(parents=True, exist_ok=True)
OUT_ICONS.mkdir(parents=True, exist_ok=True)


def trim_alpha(img: Image.Image, pad: int = 8) -> Image.Image:
    rgba = img.convert("RGBA")
    bbox = rgba.getbbox()
    if not bbox:
        return rgba
    x0 = max(0, bbox[0] - pad)
    y0 = max(0, bbox[1] - pad)
    x1 = min(rgba.width, bbox[2] + pad)
    y1 = min(rgba.height, bbox[3] + pad)
    return rgba.crop((x0, y0, x1, y1))


def save_vn_portrait(src: Path, out: Path, max_h: int = 820, crop_bottom_ratio: float = 0.0) -> Image.Image:
    """Save crisp RGBA transparent WebP VN standing portrait trimmed tightly."""
    img = trim_alpha(Image.open(src))
    if crop_bottom_ratio > 0:
        img = img.crop((0, 0, img.width, int(img.height * (1.0 - crop_bottom_ratio))))
        img = trim_alpha(img)
    scale = max_h / img.height
    nw = max(1, int(img.width * scale))
    nh = max(1, int(img.height * scale))
    resized = img.resize((nw, nh), Image.Resampling.LANCZOS)
    resized.save(out, "WEBP", quality=88, method=6)
    print(f"[VN] {out.name} ({nw}x{nh}, {out.stat().st_size / 1024:.1f} KB, mode={resized.mode})")
    return resized


def crop_cover(img: Image.Image, tw: int, th: int) -> Image.Image:
    src_ratio = img.width / img.height
    dst_ratio = tw / th
    if src_ratio > dst_ratio:
        nh = img.height
        nw = int(nh * dst_ratio)
        x0 = (img.width - nw) // 2
        y0 = 0
    else:
        nw = img.width
        nh = int(nw / dst_ratio)
        x0 = 0
        y0 = (img.height - nh) // 2
    return img.crop((x0, y0, x0 + nw, y0 + nh)).resize((tw, th), Image.Resampling.LANCZOS)


def screen_blend(base: Image.Image, overlay: Image.Image) -> Image.Image:
    b = np.asarray(base.convert("RGBA"), dtype=np.float32) / 255.0
    o = np.asarray(overlay.convert("RGBA"), dtype=np.float32) / 255.0
    oa = o[..., 3:4]
    rgb = 1.0 - (1.0 - b[..., :3]) * (1.0 - o[..., :3] * oa)
    out = np.concatenate([rgb, np.ones_like(oa)], axis=-1)
    return Image.fromarray(np.clip(out * 255.0, 0, 255).astype(np.uint8), "RGBA")


def make_embers(size: tuple[int, int], seed: int, count: int,
                colors: list[tuple[int, int, int]]) -> Image.Image:
    w, h = size
    rng = np.random.default_rng(seed)
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for i in range(count):
        x = float(rng.uniform(0, w))
        y = float(rng.uniform(0, h))
        r = float(rng.uniform(1.2, 3.6))
        col = colors[i % len(colors)]
        alpha = int(rng.uniform(110, 235))
        dx = float(rng.uniform(-3, 3))
        dy = float(rng.uniform(-10, -3))
        d.line([x, y, x + dx, y + dy], fill=(*col, alpha), width=max(1, int(r * 0.7)))
        d.ellipse([x - r * 0.7, y - r * 0.7, x + r * 0.7, y + r * 0.7], fill=(255, 248, 220, alpha))
    return Image.alpha_composite(layer.filter(ImageFilter.GaussianBlur(1.8)), layer)


def build_title_kv(bg_raw: Image.Image, talula_e2_raw: Image.Image) -> Image.Image:
    w, h = 1280, 720
    bg = crop_cover(bg_raw.convert("RGB"), w, h).convert("RGBA")

    # Moody dark-left gradient scrim for sharp Arknights title UI contrast
    sa = np.zeros((h, w, 4), dtype=np.uint8)
    xx = np.linspace(0, 1, w)[None, :]
    yy = np.linspace(0, 1, h)[:, None]
    left_dark = np.clip((0.56 - xx) / 0.56, 0.0, 1.0) * 0.80
    bot_dark = np.clip((yy - 0.65) / 0.35, 0.0, 1.0) * 0.45
    sa[..., 0] = 8
    sa[..., 1] = 8
    sa[..., 2] = 12
    sa[..., 3] = (np.clip(0.14 + np.maximum(left_dark, bot_dark), 0.0, 0.88) * 255).astype(np.uint8)
    bg = Image.alpha_composite(bg, Image.fromarray(sa, "RGBA"))

    # Composite official Talulah E2 (with blazing Draco dragon!) on the right-center stage
    e2 = trim_alpha(talula_e2_raw, pad=10)
    eh = 710
    ew = int(eh * (e2.width / e2.height))
    e2_scaled = e2.resize((ew, eh), Image.Resampling.LANCZOS)
    dest_x = int(w * 0.67 - ew * 0.5)
    dest_y = int(h - eh + 16)
    bg.alpha_composite(e2_scaled, dest=(dest_x, dest_y))

    bg = screen_blend(bg, make_embers((w, h), 808, 48, [(245, 158, 11), (225, 29, 72), (253, 224, 71)]))
    return bg.convert("RGB")


def build_finale_cg(bg_raw: Image.Image, talula_e1_raw: Image.Image, frost_raw: Image.Image) -> Image.Image:
    w, h = 1280, 720
    bg = crop_cover(bg_raw.convert("RGB"), w, h).convert("RGBA")

    # Warm golden dawn bloom across center sky
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dawn = np.exp(-(((xx - w * 0.5) / 470.0) ** 2 + ((yy - h * 0.28) / 360.0) ** 2))
    da = np.zeros((h, w, 4), dtype=np.float32)
    da[..., 0] = dawn * 253
    da[..., 1] = dawn * 214
    da[..., 2] = dawn * 128
    da[..., 3] = np.clip(dawn * 175, 0, 255)
    bg = screen_blend(bg, Image.fromarray(da.astype(np.uint8), "RGBA"))

    # Talulah E1 on left, FrostNova on right — real official transparent sprites
    t_img = trim_alpha(talula_e1_raw)
    th = 760
    tw = int(th * (t_img.width / t_img.height))
    t_scaled = t_img.resize((tw, th), Image.Resampling.LANCZOS)
    bg.alpha_composite(t_scaled, dest=(int(w * 0.27 - tw * 0.5), 14))

    f_img = trim_alpha(frost_raw)
    fh = 760
    fw = int(fh * (f_img.width / f_img.height))
    f_scaled = f_img.resize((fw, fh), Image.Resampling.LANCZOS)
    bg.alpha_composite(f_scaled, dest=(int(w * 0.74 - fw * 0.5), 14))

    bg = screen_blend(bg, make_embers((w, h), 909, 44, [(253, 224, 71), (224, 242, 254)]))
    return bg.convert("RGB")


def build_square_avatar(src: Path, out: Path, crop_box_frac: tuple[float, float, float, float] | None = None,
                        size: int = 256) -> Image.Image:
    img = Image.open(src).convert("RGBA")
    if crop_box_frac:
        img = trim_alpha(img)
        l, t, r, b = crop_box_frac
        img = img.crop((int(img.width * l), int(img.height * t), int(img.width * r), int(img.height * b)))
    bg = Image.new("RGBA", img.size, (14, 16, 22, 255))
    bg.alpha_composite(img)
    out_img = bg.resize((size, size), Image.Resampling.LANCZOS).convert("RGB")
    out_img.save(out, "WEBP", quality=88)
    print(f"[AVATAR] {out.name} ({out.stat().st_size / 1024:.1f} KB)")
    return out_img


def main() -> None:
    # 1. Official transparent RGBA VN portraits
    save_vn_portrait(RAW / "talula_e1.png", OUT_ART / "char-talulah.webp", max_h=820, crop_bottom_ratio=0.06)
    save_vn_portrait(RAW / "frostnova_avg1.png", OUT_ART / "char-frostnova.webp", max_h=820, crop_bottom_ratio=0.06)
    save_vn_portrait(RAW / "snake.png", OUT_ART / "char-snake.webp", max_h=820, crop_bottom_ratio=0.06)

    # 2. Official backgrounds & CGs
    bg_cher = Image.open(RAW / "bg_cher.png")
    bg_out = crop_cover(bg_cher.convert("RGB"), 1280, 720)
    bg_out.save(OUT_ART / "cg-chernobog.webp", "WEBP", quality=84)
    print(f"[BG] cg-chernobog.webp ({(OUT_ART / 'cg-chernobog.webp').stat().st_size / 1024:.1f} KB)")

    talula_e2 = Image.open(RAW / "talula_e2.png")
    title_kv = build_title_kv(bg_cher, talula_e2)
    title_kv.save(OUT_ART / "title-kv.webp", "WEBP", quality=86)
    print(f"[KV] title-kv.webp ({(OUT_ART / 'title-kv.webp').stat().st_size / 1024:.1f} KB)")

    talula_e1 = Image.open(RAW / "talula_e1.png")
    frost_avg = Image.open(RAW / "frostnova_avg1.png")
    finale = build_finale_cg(bg_cher, talula_e1, frost_avg)
    finale.save(OUT_ART / "cg-finale.webp", "WEBP", quality=86)
    print(f"[CG] cg-finale.webp ({(OUT_ART / 'cg-finale.webp').stat().st_size / 1024:.1f} KB)")

    # 3. Crisp official square avatars for Battle HUD & Tactical Comms Toast
    icon_src = RAW / "talula_icon2.png"
    build_square_avatar(icon_src, OUT_ART / "avatar-talulah.webp", None, 256)
    build_square_avatar(RAW / "frostnova_avg1.png", OUT_ART / "avatar-frostnova.webp", (0.36, 0.01, 0.72, 0.36), 256)

    # 4. Refresh PWA Home Screen Icons from official Talulah E2 avatar
    ic_raw = Image.open(icon_src).convert("RGBA")
    for sz in (180, 192, 512):
        canvas = Image.new("RGBA", (sz, sz), (12, 13, 18, 255))
        resized = ic_raw.resize((sz, sz), Image.Resampling.LANCZOS)
        canvas.alpha_composite(resized)
        out_p = OUT_ICONS / f"icon-{sz}.png"
        canvas.convert("RGB").save(out_p, "PNG", optimize=True)
        print(f"[ICON] {out_p.name} ({out_p.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
