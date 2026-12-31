"""Pixel-exact foreground color swatch extractor for BloomDay outfits (Pillow + K-means CIELAB)."""
import hashlib, json, math, os, sys
from pathlib import Path
from PIL import Image

ROOT = Path(r"E:/AI-Workspace/projects/bloomday")
OUT_DIR = ROOT / "public" / "images" / "outfits"
DATA_PATH = ROOT / "public" / "data" / "outfits-v100.json"

PALETTE = [
    ("#FFFFFF","أبيض","White"),("#FAF6F0","عاجي","Ivory"),("#F5EDE4","كريمي","Cream"),("#EDE2D2","رملي فاتح","Sand"),
    ("#D9C8B4","بيج","Beige"),("#C8AE92","جملي فاتح","Camel"),("#B58E6B","جملي","Camel Tan"),("#8B6343","بني دافئ","Warm Brown"),
    ("#5C3D2E","شوكولاتة","Chocolate"),("#3A251B","إسبريسو","Espresso"),("#1B1B20","أسود","Black"),("#374151","فحمي","Charcoal"),
    ("#6B7280","رمادي","Gray"),("#9CA3AF","رمادي فاتح","Light Gray"),("#D1D5DB","فضي","Silver"),("#C4B5A5","رمادي دافئ","Taupe"),
    ("#1E2D4D","كحلي","Navy"),("#2C4875","أزرق داكن","Slate Blue"),("#4B73A6","أزرق جينز","Denim Blue"),("#7FA6CC","سماوي","Sky Blue"),
    ("#B8D2E8","أزرق ثلجي","Ice Blue"),("#1D5D5C","بترولي","Teal"),("#3E8E87","فيروزي داكن","Deep Aqua"),("#7EC4B6","مينت","Mint"),
    ("#1F3B2C","أخضر غابي","Forest Green"),("#3D6B4F","أخضر زمردي","Emerald"),("#556B4E","زيتوني","Olive"),("#7E9B76","مريمي","Sage"),
    ("#A8BC9A","أخضر باستيل","Soft Sage"),("#D8E2CE","أخضر فاتح","Pistachio"),("#5B2333","عنابي","Burgundy"),("#7B3F52","برقوقي","Plum"),
    ("#A84A44","قرميدي","Brick Red"),("#C85A53","أحمر ناعم","Soft Red"),("#E07A5F","تيراكوتا","Terracotta"),("#D98E73","خوخي دافئ","Peach"),
    ("#C98296","وردي داكن","Dusty Rose"),("#E8A5B8","وردي ناعم","Blush Pink"),("#F4D0DA","وردي فاتح","Pale Pink"),("#9A4F6B","توت داكن","Berry"),
    ("#4C2F59","باذنجاني","Aubergine"),("#6F5287","بنفسجي","Purple"),("#A28BB8","لافندر","Lavender"),("#CFC1DF","ليلكي","Lilac"),
    ("#9B7228","خردلي داكن","Bronze Gold"),("#C99E3D","خردلي","Mustard"),("#E6BE68","ذهبي ناعم","Soft Gold"),("#F3DFA2","أصفر زبدي","Butter Yellow"),
    ("#8C4A27","نحاسي","Rust"),("#B5653A","قرفة","Cinnamon"),("#D4A373","عسلي","Honey"),("#6B4E3D","موكا","Mocha"),
    ("#4F5D75","رمادي مزرق","Steel Blue"),("#2F4858","أزرق بحري","Deep Ocean"),("#7A545E","موف داكن","Muted Mauve"),("#BFA2AA","موف فاتح","Rose Taupe"),
    ("#8A7968","كاكي","Khaki"),("#4E5841","زيتي غامق","Dark Olive"),("#5D6D7E","دينم رمادي","Gray Denim"),("#E2C7B0","لوزي","Almond"),
]

def rgb_to_lab(rgb):
    def lin(c):
        c /= 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = lin(rgb[0]), lin(rgb[1]), lin(rgb[2])
    x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047
    y = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 1.00000
    z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883
    def f(t): return t ** (1/3) if t > 0.008856 else 7.787 * t + 16/116
    return (116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z)))

PAL_LAB = [(h, ar, en, rgb_to_lab((int(h[1:3],16), int(h[3:5],16), int(h[5:7],16)))) for h, ar, en in PALETTE]

def nearest_name(rgb):
    lab = rgb_to_lab(rgb)
    best = min(PAL_LAB, key=lambda p: (lab[0]-p[3][0])**2 + (lab[1]-p[3][1])**2 + (lab[2]-p[3][2])**2)
    return best[1], best[2]

def dominant_hex(pixels, bg_rgb):
    fg = []
    for r, g, b, a in pixels:
        if a < 180: continue
        dist = math.sqrt((r-bg_rgb[0])**2 + (g-bg_rgb[1])**2 + (b-bg_rgb[2])**2)
        if dist < 24: continue
        # skip bright studio near-white background only if bg itself is bright
        if bg_rgb[0] > 210 and bg_rgb[1] > 205 and bg_rgb[2] > 195 and r > 228 and g > 224 and b > 215: continue
        fg.append((r, g, b))
    if len(fg) < 25:
        fg = [(r, g, b) for r, g, b, a in pixels if a >= 180] or [(180, 160, 150)]
    # 3-cluster k-means (fast 6 iterations on sampled <= 600 px)
    step = max(1, len(fg) // 500)
    samp = fg[::step]
    centers = [samp[0], samp[len(samp)//2], samp[-1]]
    for _ in range(6):
        buckets = [[], [], []]
        for px in samp:
            idx = min(range(3), key=lambda k: (px[0]-centers[k][0])**2 + (px[1]-centers[k][1])**2 + (px[2]-centers[k][2])**2)
            buckets[idx].append(px)
        for k in range(3):
            if buckets[k]:
                n = len(buckets[k])
                centers[k] = (sum(p[0] for p in buckets[k])/n, sum(p[1] for p in buckets[k])/n, sum(p[2] for p in buckets[k])/n)
    buckets = [[], [], []]
    for px in samp:
        idx = min(range(3), key=lambda k: (px[0]-centers[k][0])**2 + (px[1]-centers[k][1])**2 + (px[2]-centers[k][2])**2)
        buckets[idx].append(px)
    best_k = max(range(3), key=lambda k: len(buckets[k]))
    c = tuple(int(round(x)) for x in centers[best_k])
    hex_str = "#{:02X}{:02X}{:02X}".format(*c)
    ar, en = nearest_name(c)
    return hex_str, ar, en

def extract_for_image(path: Path):
    with Image.open(path).convert("RGBA") as im:
        w, h = im.size
        px = im.load()
        # Sample corners for studio bg color
        corners = [px[x, y][:3] for x in (2, w-3) for y in (2, h-3)]
        bg = tuple(sum(c[i] for c in corners)/len(corners) for i in range(3))
        zones = [
            ("hijab",  0.07, 0.22, 0.26, 0.74),
            ("top",    0.25, 0.52, 0.24, 0.76),
            ("bottom", 0.54, 0.81, 0.24, 0.76),
            ("shoes",  0.84, 0.96, 0.24, 0.76),
        ]
        swatches = []
        colors = []
        for part, y0, y1, x0, x1 in zones:
            box = []
            for y in range(int(h*y0), max(int(h*y0)+1, int(h*y1)), 2):
                for x in range(int(w*x0), max(int(w*x0)+1, int(w*x1)), 2):
                    box.append(px[x, y])
            hx, ar, en = dominant_hex(box, bg)
            colors.append(hx)
            swatches.append({"part": part, "ar": ar, "en": en, "hex": hx})
        sha = hashlib.sha256(path.read_bytes()).hexdigest()
        return colors, swatches, sha, w, h

def main():
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    items = data.get("looks") or data.get("items") or []
    updated = 0
    for it in items:
        p = ROOT / "public" / it["photo"]
        if not p.exists(): continue
        colors, swatches, sha, w, h = extract_for_image(p)
        it["colors"] = colors
        it["swatches"] = swatches
        it["sha256"] = sha
        it["width"] = w
        it["height"] = h
        updated += 1
    DATA_PATH.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    print(f"extract-outfit-colors: updated={updated}/{len(items)}")

if __name__ == "__main__":
    main()
