import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, type Texture } from "three";
import { mulberry32 } from "@/lib/layout/random";

/*
 * Painted surface textures, generated in the browser from a fixed seed (no downloads, deterministic): stucco with trowel strokes, cracks and
 * patches of exposed brick; barrel roof tiles with irregular rows; a picket-fence mask. Each comes as albedo and a normal map derived from its height.
 */

type Rng = () => number;

/** Tileable value noise in [0, 1] on a size x size grid with `cells` lattice cells per side. */
function tileNoise(size: number, cells: number, rng: Rng): Float32Array {
  const lat = new Float32Array(cells * cells).map(() => rng());
  const out = new Float32Array(size * size);
  const s = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cells;
    const y0 = Math.floor(fy);
    const ty = s(fy - y0);
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const x0 = Math.floor(fx);
      const tx = s(fx - x0);
      const a = lat[(y0 % cells) * cells + (x0 % cells)];
      const b = lat[(y0 % cells) * cells + ((x0 + 1) % cells)];
      const c = lat[((y0 + 1) % cells) * cells + (x0 % cells)];
      const d = lat[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
      out[y * size + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    }
  }
  return out;
}

function fbm(size: number, rng: Rng, cells: number[], weights: number[]): Float32Array {
  const out = new Float32Array(size * size);
  cells.forEach((c, i) => {
    const n = tileNoise(size, c, rng);
    for (let k = 0; k < out.length; k++) out[k] += n[k] * weights[i];
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  for (let k = 0; k < out.length; k++) out[k] /= sum;
  return out;
}

function toTexture(size: number, rgba: Uint8ClampedArray, srgb: boolean): Texture {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  cv.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(rgba), size, size), 0, 0);
  const t = new CanvasTexture(cv);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  if (srgb) t.colorSpace = SRGBColorSpace;
  return t;
}

/** Tangent-space normal map from a height field (wraps at the edges so the texture tiles). */
function normalFrom(height: Float32Array, size: number, strength: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(size * size * 4);
  const h = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const o = (y * size + x) * 4;
      out[o] = (-dx / l) * 127.5 + 127.5;
      out[o + 1] = (dy / l) * 127.5 + 127.5; // y flipped: canvas rows grow downward, uv.y upward
      out[o + 2] = (1 / l) * 127.5 + 127.5;
      out[o + 3] = 255;
    }
  return out;
}

export interface SurfaceSet {
  map: Texture;
  normalMap: Texture;
}

/** Hand-troweled stucco: mottled, with strokes, hairline cracks, damp stains and rare patches of exposed brick. Grey-warm so the vertex colour carries the paint. */
export function stuccoSet(size = 512, seed = 7): SurfaceSet {
  const rng = mulberry32(seed);
  const base = fbm(size, rng, [4, 9, 24, 64], [0.5, 0.3, 0.14, 0.06]);
  const hgt = new Float32Array(base);
  const alb = new Uint8ClampedArray(size * size * 4);
  const col = new Float32Array(size * size * 3).fill(0);
  for (let k = 0; k < size * size; k++) {
    const v = 0.8 + (base[k] - 0.5) * 0.35;
    col[k * 3] = v;
    col[k * 3 + 1] = v * 0.98;
    col[k * 3 + 2] = v * 0.94;
  }
  const px = (x: number, y: number) => ((((y % size) + size) % size) * size + (((x % size) + size) % size));
  // trowel strokes: short soft arcs, a little lighter on one side
  for (let s = 0; s < 260; s++) {
    const x0 = rng() * size;
    const y0 = rng() * size;
    const a = rng() * Math.PI;
    const len = 30 + rng() * 60;
    for (let t = 0; t < len; t++) {
      const x = Math.round(x0 + Math.cos(a + t * 0.004) * t);
      const y = Math.round(y0 + Math.sin(a + t * 0.004) * t);
      for (let w = -2; w <= 2; w++) {
        const k = px(x + w, y);
        const d = (w / 2) * 0.03 * (1 - t / len);
        hgt[k] += d;
        col[k * 3] += d;
        col[k * 3 + 1] += d;
        col[k * 3 + 2] += d;
      }
    }
  }
  // patches of exposed brick where the plaster fell off: rare, small, with mortar lines
  for (let p = 0; p < 3; p++) {
    const bx = Math.floor(rng() * (size - 110));
    const by = Math.floor(rng() * (size - 80));
    const bw = 50 + Math.floor(rng() * 50);
    const bh = 30 + Math.floor(rng() * 40);
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < bw; x++) {
        // ragged edge
        const edge = Math.min(x, bw - x, y, bh - y);
        if (edge < 3 && rng() < 0.7 - edge * 0.2) continue;
        const k = px(bx + x, by + y);
        const row = Math.floor(y / 9);
        const mortar = y % 9 < 1.4 || (x + (row % 2) * 12) % 24 < 1.4;
        const j = 0.85 + rng() * 0.2;
        col[k * 3] = mortar ? 0.72 : 0.7 * j;
        col[k * 3 + 1] = mortar ? 0.66 : 0.34 * j;
        col[k * 3 + 2] = mortar ? 0.58 : 0.25 * j;
        hgt[k] = mortar ? 0.35 : 0.5;
      }
  }
  // hairline cracks
  for (let c = 0; c < 5; c++) {
    let x = rng() * size;
    let y = rng() * size;
    let a = rng() * Math.PI * 2;
    for (let t = 0; t < 140; t++) {
      a += (rng() - 0.5) * 0.7;
      x += Math.cos(a);
      y += Math.sin(a);
      const k = px(Math.round(x), Math.round(y));
      col[k * 3] *= 0.55;
      col[k * 3 + 1] *= 0.55;
      col[k * 3 + 2] *= 0.55;
      hgt[k] -= 0.12;
    }
  }
  // damp stains: slow dark clouds
  const stain = fbm(size, rng, [2, 5], [0.7, 0.3]);
  for (let k = 0; k < size * size; k++) {
    const d = Math.max(0, stain[k] - 0.62) * 1.1;
    for (let c = 0; c < 3; c++) col[k * 3 + c] *= 1 - d;
    alb.set([Math.min(255, col[k * 3] * 255), Math.min(255, col[k * 3 + 1] * 255), Math.min(255, col[k * 3 + 2] * 255), 255], k * 4);
  }
  return { map: toTexture(size, alb, true), normalMap: toTexture(size, normalFrom(hgt, size, 3), false) };
}

/** Barrel roof tiles: half-round tiles in rows with irregular brightness, chips and a little moss; thick relief in the normal map. */
export function roofTileSet(size = 512, seed = 11): SurfaceSet {
  const rng = mulberry32(seed);
  const tilesAcross = 8;
  const rows = 8;
  const hgt = new Float32Array(size * size);
  const alb = new Uint8ClampedArray(size * size * 4);
  const rowH = size / rows;
  const tileW = size / tilesAcross;
  const tint = new Float32Array(rows * tilesAcross).map(() => 0.72 + rng() * 0.3);
  const moss = fbm(size, rng, [3, 8], [0.6, 0.4]);
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / rowH);
    const ry = (y % rowH) / rowH; // 0 at the upper (covered) edge, 1 at the free lower edge
    for (let x = 0; x < size; x++) {
      const off = (row % 2) * 0 + 0; // barrel tiles line up in columns; rows overlap
      const tx = (((x + off) % tileW) / tileW) * 2 - 1; // -1..1 across a tile
      const tile = Math.floor(x / tileW);
      const barrel = Math.sqrt(Math.max(0, 1 - tx * tx)); // half-round profile
      const lip = Math.pow(ry, 2.2); // each tile rises towards its free edge
      const k = y * size + x;
      hgt[k] = barrel * (0.5 + 0.5 * lip) - (1 - barrel) * 0.2 - (ry < 0.06 ? 0.3 : 0);
      const t = tint[row * tilesAcross + tile] * (0.9 + 0.1 * barrel) * (0.82 + 0.18 * lip);
      const m = Math.max(0, moss[k] - 0.66) * 1.5;
      const o = k * 4;
      alb[o] = Math.min(255, 255 * t * (1 - m * 0.35));
      alb[o + 1] = Math.min(255, 255 * t * (0.86 + m * 0.12));
      alb[o + 2] = Math.min(255, 255 * t * (0.78 - m * 0.1));
      alb[o + 3] = 255;
    }
  }
  return { map: toTexture(size, alb, true), normalMap: toTexture(size, normalFrom(hgt, size, 2.2), false) };
}

/** Alpha mask for a picket fence: vertical boards with a pointed top, used on a thin box. Returns a canvas texture with alpha. */
export function picketMask(): Texture {
  const w = 256;
  const h = 128;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d")!;
  g.clearRect(0, 0, w, h);
  const n = 8;
  const bw = w / n;
  g.fillStyle = "#f5efe2";
  for (let i = 0; i < n; i++) {
    g.beginPath();
    g.moveTo(i * bw + 4, h);
    g.lineTo(i * bw + 4, 26);
    g.lineTo(i * bw + bw / 2, 6);
    g.lineTo((i + 1) * bw - 4, 26);
    g.lineTo((i + 1) * bw - 4, h);
    g.closePath();
    g.fill();
  }
  g.fillStyle = "#d9d0bd";
  g.fillRect(0, 44, w, 10);
  g.fillRect(0, 92, w, 10);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  return t;
}
