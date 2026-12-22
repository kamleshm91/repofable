"""Style baseline statistics for screenshots. Usage: python3 scripts/style_stats.py out.json img1.png img2.png ...
Metrics (all on a 735 px wide downscale, UI chips included equally in every image):
  sat/val mean in HSV, 12-bin hue histogram weighted by saturation*value, shadow luminance (5th percentile of Rec.709 luma),
  edge density (share of pixels with Sobel gradient > 0.12), largest flat region (share of pixels in the biggest connected
  block of cells whose colour is within a tolerance, measured on an 8 px grid)."""
import json, sys
import numpy as np
from PIL import Image

def stats(path):
    im = Image.open(path).convert("RGB")
    im = im.resize((735, int(im.height * 735 / im.width)))
    a = np.asarray(im, dtype=np.float32) / 255
    hsv = np.asarray(im.convert("HSV"), dtype=np.float32) / 255
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    luma = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    w = s * v
    hist, _ = np.histogram(h, bins=12, range=(0, 1), weights=w)
    hist = (hist / max(hist.sum(), 1e-9)).round(4).tolist()
    gy, gx = np.gradient(luma)
    edge = float((np.hypot(gx, gy) * 4 > 0.12).mean())
    # flat region: 8 px cells with low internal variance, grouped by 4-connected similar mean colour
    c = 8
    H, W = luma.shape[0] // c, luma.shape[1] // c
    cells = a[: H * c, : W * c].reshape(H, c, W, c, 3)
    mean = cells.mean((1, 3))
    var = cells.var((1, 3)).sum(-1)
    flat = var < 0.0006
    seen = np.zeros((H, W), bool)
    best = 0
    for i in range(H):
        for j in range(W):
            if seen[i, j] or not flat[i, j]:
                continue
            stack, n = [(i, j)], 0
            seen[i, j] = True
            while stack:
                y, x = stack.pop(); n += 1
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    yy, xx = y + dy, x + dx
                    if 0 <= yy < H and 0 <= xx < W and not seen[yy, xx] and flat[yy, xx] and np.abs(mean[yy, xx] - mean[y, x]).max() < 0.05:
                        seen[yy, xx] = True; stack.append((yy, xx))
            best = max(best, n)
    return {"sat": round(float(s.mean()), 4), "val": round(float(v.mean()), 4), "hueHist12": hist,
            "shadowLuma5": round(float(np.percentile(luma, 5)), 4), "edgeDensity": round(edge, 4),
            "largestFlat": round(best / (H * W), 4)}

out = sys.argv[1]
res = {p.split("/")[-1]: stats(p) for p in sys.argv[2:]}
json.dump(res, open(out, "w"), indent=1)
for k, v in res.items():
    print(f"{k:22s} sat {v['sat']:.3f} val {v['val']:.3f} shadow {v['shadowLuma5']:.3f} edge {v['edgeDensity']:.3f} flat {v['largestFlat']:.3f}")
