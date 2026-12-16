"""Generate sleek original circular gradient-ring icons and matching promo tile for RowTuner for YouTube."""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "extension" / "icons"
STORE_ASSETS_DIR = ROOT / "store-assets"


def lerp_color(c1, c2, t):
    return tuple(int(round(a + (b - a) * t)) for a, b in zip(c1, c2))


def gradient_color_3(c1, c2, c3, t):
    if t <= 0.5:
        return lerp_color(c1, c2, t * 2.0)
    return lerp_color(c2, c3, (t - 0.5) * 2.0)


def create_diagonal_gradient(size: int, c1, c2, c3) -> Image.Image:
    # Fast pixel-perfect diagonal gradient via small canvas resized with BICUBIC
    small = 128
    grad = Image.new("RGBA", (small, small), (0, 0, 0, 0))
    px = grad.load()
    denom = float(2 * (small - 1))
    for y in range(small):
        for x in range(small):
            t = (x + y) / denom
            r, g, b = gradient_color_3(c1, c2, c3, t)
            px[x, y] = (r, g, b, 255)
    return grad.resize((size, size), Image.Resampling.BICUBIC)


def render_icon(target_size: int) -> Image.Image:
    scale = 8
    s = target_size * scale
    margin = max(scale // 2, int(round(s * 0.03)))

    # 1. Outer vibrant diagonal sky-blue -> electric cobalt -> indigo circle
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    grad = create_diagonal_gradient(
        s,
        (0, 180, 255),    # #00B4FF sky-blue
        (10, 132, 255),   # #0A84FF electric cobalt
        (94, 92, 230),    # #5E5CE6 indigo
    )

    outer_mask = Image.new("L", (s, s), 0)
    outer_draw = ImageDraw.Draw(outer_mask)
    outer_bbox = [margin, margin, s - margin - 1, s - margin - 1]
    outer_draw.ellipse(outer_bbox, fill=255)
    img.paste(grad, (0, 0), outer_mask)

    # 2. Deep dark obsidian circular center (~82% diameter, slightly thicker ring at 16px)
    ring_ratio = 0.11 if target_size <= 16 else 0.088
    inner_margin = margin + int(round((s - 2 * margin) * ring_ratio))
    inner_bbox = [inner_margin, inner_margin, s - inner_margin - 1, s - inner_margin - 1]

    dark_layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    dark_draw = ImageDraw.Draw(dark_layer)
    dark_draw.ellipse(inner_bbox, fill=(14, 17, 23, 255))  # #0E1117
    img = Image.alpha_composite(img, dark_layer)

    # Subtle crisp white inner hairline ring for polished depth
    if target_size >= 32:
        rim_layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        rim_draw = ImageDraw.Draw(rim_layer)
        rim_w = max(2, int(round(s * 0.014)))
        rim_draw.ellipse(inner_bbox, outline=(255, 255, 255, 72), width=rim_w)
        img = Image.alpha_composite(img, rim_layer)

    # 3. Original pure-white 2-row minimalist tuner glyph (two horizontal tracks + offset slider knobs)
    glyph = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glyph)

    cx = s / 2.0
    cy = s / 2.0
    inner_d = s - 2 * inner_margin

    bar_w = inner_d * (0.58 if target_size <= 16 else 0.54)
    bar_h = max(scale, int(round(inner_d * (0.105 if target_size <= 16 else 0.082))))
    bar_r = bar_h // 2
    row_offset = inner_d * (0.165 if target_size <= 16 else 0.145)
    knob_r = inner_d * (0.115 if target_size <= 16 else 0.095)

    x_left = int(round(cx - bar_w / 2.0))
    x_right = int(round(cx + bar_w / 2.0))

    # Row 1 (top): bar + knob shifted right
    y1 = cy - row_offset
    gdraw.rounded_rectangle(
        [x_left, int(round(y1 - bar_h / 2.0)), x_right, int(round(y1 + bar_h / 2.0))],
        radius=bar_r,
        fill=(255, 255, 255, 255),
    )
    k1_x = cx + bar_w * 0.16
    gdraw.ellipse(
        [
            int(round(k1_x - knob_r)),
            int(round(y1 - knob_r)),
            int(round(k1_x + knob_r)),
            int(round(y1 + knob_r)),
        ],
        fill=(255, 255, 255, 255),
    )

    # Row 2 (bottom): bar + knob shifted left
    y2 = cy + row_offset
    gdraw.rounded_rectangle(
        [x_left, int(round(y2 - bar_h / 2.0)), x_right, int(round(y2 + bar_h / 2.0))],
        radius=bar_r,
        fill=(255, 255, 255, 255),
    )
    k2_x = cx - bar_w * 0.16
    gdraw.ellipse(
        [
            int(round(k2_x - knob_r)),
            int(round(y2 - knob_r)),
            int(round(k2_x + knob_r)),
            int(round(y2 + knob_r)),
        ],
        fill=(255, 255, 255, 255),
    )

    img = Image.alpha_composite(img, glyph)
    return img.resize((target_size, target_size), Image.Resampling.LANCZOS)


def render_small_promo_tile() -> Image.Image:
    w, h = 440, 280
    img = Image.new("RGB", (w, h), (10, 10, 12))
    draw = ImageDraw.Draw(img)

    for y in range(h):
        t = y / (h - 1)
        color = lerp_color((16, 17, 22), (8, 8, 10), t)
        draw.line([(0, y), (w, y)], fill=color)

    draw.rectangle([0, 0, w - 1, h - 1], outline=(34, 36, 44), width=1)

    icon_72 = render_icon(72)
    img.paste(icon_72, (28, 28), icon_72)

    try:
        font_title = ImageFont.truetype("segoeui.ttf", 26)
        font_sub = ImageFont.truetype("segoeui.ttf", 13)
    except OSError:
        font_title = ImageFont.load_default()
        font_sub = ImageFont.load_default()

    draw.text((114, 34), "RowTuner", fill=(244, 244, 248), font=font_title)
    draw.text((115, 68), "Custom Grid & Layout for YouTube", fill=(138, 142, 156), font=font_sub)

    # Clean 5-column dark grid preview with electric-blue accent
    grid_x = 28
    grid_y = 124
    cols = 5
    rows = 2
    gap = 10
    card_w = (w - 2 * grid_x - (cols - 1) * gap) / cols
    thumb_h = 42
    row_h = 66

    for r in range(rows):
        for c in range(cols):
            x0 = int(round(grid_x + c * (card_w + gap)))
            y0 = int(round(grid_y + r * (row_h + 10)))
            x1 = int(round(x0 + card_w))
            y1 = int(round(y0 + thumb_h))

            thumb_color = (10, 132, 255) if (r == 0 and c == 0) else (28, 29, 36)
            draw.rounded_rectangle([x0, y0, x1, y1], radius=6, fill=thumb_color)
            draw.rounded_rectangle([x0, y1 + 6, x1 - 4, y1 + 10], radius=2, fill=(195, 198, 208))
            draw.rounded_rectangle([x0, y1 + 13, x0 + int(card_w * 0.68), y1 + 17], radius=2, fill=(92, 96, 110))

    return img


def main():
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    STORE_ASSETS_DIR.mkdir(parents=True, exist_ok=True)

    for size in (16, 32, 48, 128):
        out_path = ICONS_DIR / f"icon-{size}.png"
        icon = render_icon(size)
        icon.save(out_path, format="PNG")
        print(f"Created {out_path.relative_to(ROOT)} ({icon.width}x{icon.height})")

    promo_path = STORE_ASSETS_DIR / "promo-small-440x280.png"
    promo = render_small_promo_tile()
    promo.save(promo_path, format="PNG")
    print(f"Created {promo_path.relative_to(ROOT)} ({promo.width}x{promo.height})")


if __name__ == "__main__":
    main()
