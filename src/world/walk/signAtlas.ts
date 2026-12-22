import { BufferAttribute, BufferGeometry, CanvasTexture, Matrix4, SRGBColorSpace } from "three";

const ROW = 64;

/** A sign's text area in its owner's local frame: width, height, centre height and how far in front (+z). */
export interface SignRect {
  w: number;
  h: number;
  y: number;
  z: number;
}

/**
 * Names painted on boards: one row per name in a single canvas, and one quad per board that shows its row. However many signs,
 * it is one texture and one draw call. Each item gives its owner's position, rotation and sign rectangle.
 */
export function signAtlas(items: ReadonlyArray<{ label: string; x: number; z: number; rotationY: number; rect: SignRect }>): { geometry: BufferGeometry; texture: CanvasTexture } | null {
  if (items.length === 0 || typeof document === "undefined") return null;
  // One row per distinct name: boards that share a name (both faces of a plate, a street's every corner) share its row.
  const labels = [...new Set(items.map((i) => i.label))];
  const rowOf = new Map(labels.map((l, i) => [l, i] as const));
  const n = labels.length;
  const aspect = Math.max(...items.map((i) => i.rect.w / i.rect.h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(1024, Math.round(ROW * aspect));
  canvas.height = ROW * n;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 ${ROW * 0.62}px system-ui, sans-serif`;
    ctx.fillStyle = "#5A3418";
    labels.forEach((label, i) => {
      // The narrowest board that shows this name sets how wide it may be painted.
      const r = Math.min(...items.filter((it) => it.label === label).map((it) => it.rect.w / it.rect.h));
      ctx.fillText(label, canvas.width / 2, ROW * (i + 0.54), ((canvas.width * r) / aspect) * 0.92);
    });
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const pos: number[] = [];
  const uv: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const m = new Matrix4();
  items.forEach((it) => {
    const i = rowOf.get(it.label)!;
    const r = it.rect;
    m.makeRotationY(it.rotationY).setPosition(it.x, 0, it.z);
    const e = m.elements;
    const v0 = 1 - (i + 1) / n;
    const v1 = 1 - i / n;
    // Narrower boards use the middle of their row.
    const du = (1 - r.w / r.h / aspect) / 2;
    const corners: Array<[number, number, number, number]> = [
      [-r.w / 2, r.y - r.h / 2, du, v0],
      [r.w / 2, r.y - r.h / 2, 1 - du, v0],
      [r.w / 2, r.y + r.h / 2, 1 - du, v1],
      [-r.w / 2, r.y + r.h / 2, du, v1],
    ];
    const base = pos.length / 3;
    const lz = r.z + 0.012;
    for (const [lx, ly, u, v] of corners) {
      pos.push(e[0] * lx + e[8] * lz + e[12], ly, e[2] * lx + e[10] * lz + e[14]);
      uv.push(u, v);
      nrm.push(e[8], 0, e[10]);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(nrm), 3));
  geometry.setIndex(idx);
  return { geometry, texture };
}
