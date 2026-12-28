#!/usr/bin/env python3
"""Пересборка всех иконок Roul (iOS, Android, PWA) из мастер-слоёв и обновление preview.html."""

import base64
import io
import json
import math
import os
import re
from PIL import Image

# =====================================================================
# НАСТРОЙКИ КАДРИРОВАНИЯ (меняйте эти числа, подобрав их в preview.html)
# =====================================================================

# Оптический центр персонажа на мастер-холсте 1024x1024 (в долях от 0 до 1)
ORIG_CX = 490.0 / 1024.0
ORIG_CY = 512.0 / 1024.0

# iOS (и Google Play, apple-touch-icon.png)
IOS_SCALE = 120          # масштаб от центра, %
IOS_OFFSET_Y = 13.0      # сдвиг по высоте, % (- выше / + ниже)

# Android Adaptive (108dp: 1024x1024 и 432x432)
ANDROID_SCALE = 85       # масштаб от центра, %
ANDROID_OFFSET_Y = 9.5   # сдвиг по высоте, % (- выше / + ниже)

# PWA (pwa-512x512, pwa-192x192, favicon-48x48, favicon-32x32)
PWA_SCALE = 98           # масштаб от центра, %
PWA_OFFSET_Y = 13.0      # сдвиг по высоте, % (- выше / + ниже)

# =====================================================================

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(BASE_DIR, "..", ".."))
MASTER_DIR = os.path.join(BASE_DIR, "master")
IOS_DIR = os.path.join(BASE_DIR, "ios")
ANDROID_DIR = os.path.join(BASE_DIR, "android")
PUBLIC_DIR = os.path.join(REPO_ROOT, "public")
PREVIEW_HTML = os.path.join(BASE_DIR, "preview.html")

BG_PATH = os.path.join(MASTER_DIR, "background-1024.png")
FG_PATH = os.path.join(MASTER_DIR, "foreground-1024.png")
REF_PATH = os.path.join(MASTER_DIR, "original-ref.jpg")
MONO_MASTER_PATH = os.path.join(MASTER_DIR, "monochrome-grayscale-1024.png")

W = H = 1024


def build_monochrome_grayscale(fg_rgba: Image.Image) -> Image.Image:
    """Строит 4-ступенчатый полутоновой ч/б портрет без инверсии лица и шара."""
    w, h = fg_rgba.size
    src = fg_rgba.load()
    mono = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dst = mono.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = src[x, y]
            if a == 0:
                continue
            lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
            warmth = max(0.0, (r - b) / 255.0)
            if lum < 25.0:
                out_l = 16.0 + lum * 0.85
            elif lum < 120.0:
                t = (lum - 25.0) / 95.0
                out_l = 37.25 + t * 102.0
            else:
                t = (lum - 120.0) / 135.0
                out_l = 139.25 + (t ** 0.92) * 115.75
            # Слегка осветляем тёплые тёмно-рыжие волосы, чтобы они отделялись от тёмного плаща
            if 22.0 < lum < 165.0 and warmth > 0.08:
                hair_weight = min(1.0, (warmth - 0.08) / 0.28)
                if lum > 115.0:
                    hair_weight *= max(0.0, 1.0 - (lum - 115.0) / 50.0)
                out_l += hair_weight * 34.0
            val = max(0, min(255, int(round(out_l))))
            dst[x, y] = (val, val, val, a)
    return mono


def build_android_alpha_mono(mono_rgba: Image.Image) -> Image.Image:
    """Кодирует яркость монохромного портрета в альфа-канал (белый RGB для Material You)."""
    w, h = mono_rgba.size
    src = mono_rgba.load()
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dst = out.load()
    for y in range(h):
        for x in range(w):
            v, _, _, a = src[x, y]
            if a == 0:
                continue
            norm = v / 255.0
            encoded_a = int(round((a / 255.0) * (28.0 + (norm ** 1.08) * 227.0)))
            dst[x, y] = (255, 255, 255, max(0, min(255, encoded_a)))
    return out


def place_layer(layer_rgba: Image.Image, scale_pct: float, offset_y_pct: float) -> Image.Image:
    """Размещает слой на холсте 1024x1024 по формуле, единой с preview.html."""
    scale = scale_pct / 100.0
    offset_y = offset_y_pct / 100.0
    dw = int(round(W * scale))
    dh = int(round(H * scale))
    dx = int(round(W * (0.5 - ORIG_CX * scale)))
    dy = int(round(H * (0.5 + offset_y - ORIG_CY * scale)))

    resized = layer_rgba.resize((dw, dh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    canvas.paste(resized, (dx, dy), resized)
    return canvas


def composite_rgb(bg_rgb: Image.Image, fg_rgba: Image.Image) -> Image.Image:
    out = bg_rgb.convert("RGBA")
    out.alpha_composite(fg_rgba)
    return out.convert("RGB")


def to_webp_data_uri(im: Image.Image, size: int) -> str:
    if im.size != (size, size):
        im = im.resize((size, size), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, format="WEBP", quality=86, alpha_quality=92, method=6)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/webp;base64,{b64}"


def update_preview_html(
    bg_master: Image.Image,
    fg_master: Image.Image,
    mono_master: Image.Image,
    mono_alpha_master: Image.Image,
) -> None:
    if not os.path.exists(PREVIEW_HTML):
        print(f"SKIP: {PREVIEW_HTML} not found")
        return

    ref_img = Image.open(REF_PATH).convert("RGB") if os.path.exists(REF_PATH) else bg_master
    assets = {
        "orig": to_webp_data_uri(ref_img, 280),
        "bg": to_webp_data_uri(bg_master, 384),
        "fgMaster": to_webp_data_uri(fg_master, 384),
        "monoMaster": to_webp_data_uri(mono_master, 384),
        "monoAlphaMaster": to_webp_data_uri(mono_alpha_master, 384),
    }
    defaults = {
        "iosScale": IOS_SCALE,
        "iosOffsetY": IOS_OFFSET_Y,
        "andScale": ANDROID_SCALE,
        "andOffsetY": ANDROID_OFFSET_Y,
        "pwaScale": PWA_SCALE,
        "pwaOffsetY": PWA_OFFSET_Y,
    }

    html = open(PREVIEW_HTML, "r", encoding="utf-8").read()

    d_pat = r"(/\*__ROUL_DEFAULTS_START__\*/)[\s\S]*?(/\*__ROUL_DEFAULTS_END__\*/)"
    a_pat = r"(/\*__ROUL_ASSETS_START__\*/)[\s\S]*?(/\*__ROUL_ASSETS_END__\*/)"
    if not re.search(d_pat, html) or not re.search(a_pat, html):
        raise RuntimeError("В preview.html не найдены маркеры __ROUL_DEFAULTS__ / __ROUL_ASSETS__")

    html = re.sub(d_pat, lambda m: f"{m.group(1)}{json.dumps(defaults)}{m.group(2)}", html, count=1)
    html = re.sub(a_pat, lambda m: f"{m.group(1)}{json.dumps(assets, separators=(',', ':'))}{m.group(2)}", html, count=1)
    open(PREVIEW_HTML, "w", encoding="utf-8").write(html)
    print(f"Updated {os.path.relpath(PREVIEW_HTML, REPO_ROOT)} ({os.path.getsize(PREVIEW_HTML) // 1024} KB)")


def check_safe_zone(fg_img: Image.Image, label: str, safe_r_frac: float, check_y_max: int) -> None:
    w, h = fg_img.size
    px = fg_img.load()
    cx, cy = w / 2.0, h / 2.0
    sr = w * safe_r_frac
    max_r = 0.0
    worst_pt = (0, 0)
    top_y = h
    for y in range(check_y_max):
        for x in range(w):
            if px[x, y][3] > 64:
                if y < top_y:
                    top_y = y
                d = math.hypot(x - cx, y - cy)
                if d > max_r:
                    max_r = d
                    worst_pt = (x, y)
    bottom_opaque = sum(1 for x in range(w) if px[x, h - 1][3] > 180)
    status = "OK" if max_r <= sr else "BEYOND_SAFE_CIRCLE"
    print(
        f"  [{label}] top_y={top_y} ({top_y/h*100:.1f}%), "
        f"max_r(y<{check_y_max})={max_r:.1f} vs safe_r={sr:.1f} at {worst_pt} -> {status}, "
        f"bottom_row_opaque={bottom_opaque}px"
    )


def main() -> None:
    for d in (IOS_DIR, ANDROID_DIR, PUBLIC_DIR):
        os.makedirs(d, exist_ok=True)

    bg_master = Image.open(BG_PATH).convert("RGB")
    if bg_master.size != (W, H):
        bg_master = bg_master.resize((W, H), Image.Resampling.LANCZOS)

    fg_master = Image.open(FG_PATH).convert("RGBA")
    if fg_master.size != (W, H):
        fg_master = fg_master.resize((W, H), Image.Resampling.LANCZOS)

    print("Parameters:")
    print(f"  iOS / Play / apple-touch-icon : scale={IOS_SCALE}%, offset_y={IOS_OFFSET_Y:+.1f}%")
    print(f"  Android Adaptive (108dp)      : scale={ANDROID_SCALE}%, offset_y={ANDROID_OFFSET_Y:+.1f}%")
    print(f"  PWA (any, maskable, favicon)  : scale={PWA_SCALE}%, offset_y={PWA_OFFSET_Y:+.1f}%")

    # 1. Master monochrome layers
    mono_master = build_monochrome_grayscale(fg_master)
    mono_master.save(MONO_MASTER_PATH, "PNG")
    mono_alpha_master = build_android_alpha_mono(mono_master)

    # 2. iOS (+ Google Play & apple-touch-icon)
    ios_fg = place_layer(fg_master, IOS_SCALE, IOS_OFFSET_Y)
    ios_mono = place_layer(mono_master, IOS_SCALE, IOS_OFFSET_Y)
    ios_flat = composite_rgb(bg_master, ios_fg)
    ios_touch = ios_flat.resize((180, 180), Image.Resampling.LANCZOS)

    bg_master.save(os.path.join(IOS_DIR, "layer-background-1024.png"), "PNG")
    ios_fg.save(os.path.join(IOS_DIR, "layer-foreground-1024.png"), "PNG")
    ios_mono.save(os.path.join(IOS_DIR, "layer-tinted-mono-1024.png"), "PNG")
    ios_flat.save(os.path.join(IOS_DIR, "AppIcon-1024.png"), "PNG")
    ios_touch.save(os.path.join(IOS_DIR, "apple-touch-icon-180.png"), "PNG")

    # 3. Android Adaptive (108dp) + Google Play 512
    play_512 = ios_flat.resize((512, 512), Image.Resampling.LANCZOS)
    and_bg_432 = bg_master.resize((432, 432), Image.Resampling.LANCZOS)
    and_fg_1024 = place_layer(fg_master, ANDROID_SCALE, ANDROID_OFFSET_Y)
    and_fg_432 = and_fg_1024.resize((432, 432), Image.Resampling.LANCZOS)
    and_mono_1024 = build_android_alpha_mono(place_layer(mono_master, ANDROID_SCALE, ANDROID_OFFSET_Y))
    and_mono_432 = and_mono_1024.resize((432, 432), Image.Resampling.LANCZOS)

    play_512.save(os.path.join(ANDROID_DIR, "play-store-512.png"), "PNG")
    bg_master.save(os.path.join(ANDROID_DIR, "ic_launcher_background-1024.png"), "PNG")
    and_bg_432.save(os.path.join(ANDROID_DIR, "ic_launcher_background-432.png"), "PNG")
    and_fg_1024.save(os.path.join(ANDROID_DIR, "ic_launcher_foreground-1024.png"), "PNG")
    and_fg_432.save(os.path.join(ANDROID_DIR, "ic_launcher_foreground-432.png"), "PNG")
    and_mono_1024.save(os.path.join(ANDROID_DIR, "ic_launcher_monochrome-1024.png"), "PNG")
    and_mono_432.save(os.path.join(ANDROID_DIR, "ic_launcher_monochrome-432.png"), "PNG")

    with open(os.path.join(ANDROID_DIR, "ic_launcher.xml"), "w", encoding="utf-8") as f:
        f.write(
            '<?xml version="1.0" encoding="utf-8"?>\n'
            '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
            '    <background android:drawable="@mipmap/ic_launcher_background" />\n'
            '    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n'
            '    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />\n'
            '</adaptive-icon>\n'
        )

    # 4. Live PWA icons in public/
    pwa_fg = place_layer(fg_master, PWA_SCALE, PWA_OFFSET_Y)
    pwa_flat = composite_rgb(bg_master, pwa_fg)

    ios_touch.save(os.path.join(PUBLIC_DIR, "apple-touch-icon.png"), "PNG")
    pwa_flat.resize((512, 512), Image.Resampling.LANCZOS).save(os.path.join(PUBLIC_DIR, "pwa-512x512.png"), "PNG")
    pwa_flat.resize((192, 192), Image.Resampling.LANCZOS).save(os.path.join(PUBLIC_DIR, "pwa-192x192.png"), "PNG")
    pwa_flat.resize((48, 48), Image.Resampling.LANCZOS).save(os.path.join(PUBLIC_DIR, "favicon-48x48.png"), "PNG")
    pwa_flat.resize((32, 32), Image.Resampling.LANCZOS).save(os.path.join(PUBLIC_DIR, "favicon-32x32.png"), "PNG")

    # 5. Embed updated defaults + WebP layers into preview.html
    update_preview_html(bg_master, fg_master, mono_master, mono_alpha_master)

    # 6. Verification table
    print("\n=== OUTPUT FILES ===")
    for folder in (MASTER_DIR, IOS_DIR, ANDROID_DIR, PUBLIC_DIR):
        for fn in sorted(os.listdir(folder)):
            fp = os.path.join(folder, fn)
            rel = os.path.relpath(fp, REPO_ROOT)
            if fn.endswith(".png"):
                im = Image.open(fp)
                has_a = "A" in im.mode
                print(f"  {rel:52s} {im.size[0]:4d}x{im.size[1]:<4d} {im.mode:4s} alpha={str(has_a):5s} {os.path.getsize(fp)//1024:4d} KB")
            elif fn.endswith((".xml", ".jpg")):
                print(f"  {rel:52s} {os.path.getsize(fp)//1024:4d} KB")

    print("\n=== SAFE ZONE CHECKS ===")
    check_safe_zone(ios_fg, "iOS Portrait (120%, +13.0%)", 0.50, 780)
    check_safe_zone(and_fg_1024, "Android 66dp (85%, +9.5%)", 66.0 / 108.0 / 2.0, 740)
    check_safe_zone(pwa_fg, "PWA 80% (98%, +13.0%)", 0.40, 780)


if __name__ == "__main__":
    main()
