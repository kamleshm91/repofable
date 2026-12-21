import type { LotLayout } from "@/types";
import type { Appearance, RoofShape } from "./appearance";

export type PieceName = "body" | "roof_gable" | "roof_hip" | "roof_cone" | "roof_flat" | "roof_dome" | "chimney" | "awning" | "castle_tower" | "dormer" | "porch";

export const ROOF_PIECE: Record<RoofShape, PieceName> = {
  gable: "roof_gable",
  hip: "roof_hip",
  cone: "roof_cone",
  flat: "roof_flat",
  dome: "roof_dome",
};

/** One box-like instance of a kit piece. `lot` is the index into the layout's lots, for hover, fading and hiding. */
export interface PieceInstance {
  piece: PieceName;
  lot: number;
  position: [number, number, number];
  rotationY: number;
  scale: [number, number, number];
  color: string;
}

/** Local offset (x to the right of the building, z toward its front) to world offset, for a rotation about Y. */
export function rotateOffset(x: number, z: number, rotationY: number): [number, number] {
  const c = Math.cos(rotationY);
  const s = Math.sin(rotationY);
  return [x * c + z * s, -x * s + z * c];
}

const WHITE = "#ffffff";
/** Minimum height of the hall's tower above its walls, so it stands out of any neighbourhood. */
const TOWER_BASE = 16;

/** Every far-view instance of one building: body, roof, and the extras its archetype asks for. */
export function piecesForLot(lot: LotLayout, index: number, a: Appearance): PieceInstance[] {
  const out: PieceInstance[] = [];
  const { x, z, width: w, length: l, height: h, rotationY } = lot;
  out.push({ piece: "body", lot: index, position: [x, h / 2, z], rotationY, scale: [w, h, l], color: a.wall });

  // Roofs overhang the walls a little, except flat parapets and domes, which sit flush.
  const overhang = a.roofShape === "flat" ? 1.02 : a.roofShape === "dome" ? 0.96 : a.roofShape === "cone" ? 1.15 : 1.1;
  out.push({ piece: ROOF_PIECE[a.roofShape], lot: index, position: [x, h, z], rotationY, scale: [w * overhang, a.roofHeight, l * overhang], color: a.roof });

  if (a.crossGable) {
    // A gable whose ridge runs front to back, crossing the main one. Its eaves are the main eaves, and it is a bit lower than the main ridge.
    const [dx, dz] = rotateOffset(-w * 0.2, 0, rotationY);
    out.push({ piece: "roof_gable", lot: index, position: [x + dx, h, z + dz], rotationY: rotationY + Math.PI / 2, scale: [l * overhang, a.roofHeight * 0.85, w * 0.36], color: a.roof });
  }
  if (a.dormer) {
    // On the front slope, a third of the way up. The box runs back into the roof from its front face, and its own small gable sits on it.
    const t = 0.4;
    const size = Math.min(2.4, Math.max(1.4, w * 0.16));
    const [sx, sy, sz] = [size, size * 0.85, 2.2];
    const lx = a.crossGable ? w * 0.22 : -w * 0.18;
    const front = (l / 2) * overhang * (1 - t) + 0.4;
    const base = h + a.roofHeight * t - 0.2;
    const [dx, dz] = rotateOffset(lx, front, rotationY);
    out.push({ piece: "dormer", lot: index, position: [x + dx, base, z + dz], rotationY, scale: [sx, sy, sz], color: WHITE });
    const [rx, rz] = rotateOffset(lx, front - sz / 2, rotationY);
    out.push({ piece: "roof_gable", lot: index, position: [x + rx, base + sy * 0.55, z + rz], rotationY: rotationY + Math.PI / 2, scale: [sz * 1.1, sy * 0.5, sx * 1.16], color: a.roof });
  }
  if (a.porch) {
    const sx = Math.min(3.6, w * 0.3);
    const [sy, sz] = [3.2, 1.0];
    const lx = a.awning ? -w * 0.3 : 0;
    const [dx, dz] = rotateOffset(lx, l / 2, rotationY);
    out.push({ piece: "porch", lot: index, position: [x + dx, 0, z + dz], rotationY, scale: [sx, sy, sz], color: WHITE });
    const [rx, rz] = rotateOffset(lx, l / 2 + sz / 2, rotationY);
    out.push({ piece: "roof_gable", lot: index, position: [x + rx, sy * 0.72, z + rz], rotationY: rotationY + Math.PI / 2, scale: [sz * 1.1, sy * 0.28, sx * 1.1], color: a.roof });
  }
  if (a.chimney) {
    const [dx, dz] = rotateOffset(w * 0.27, -l * 0.12, rotationY);
    const sloped = a.roofShape === "gable" || a.roofShape === "hip";
    const base = sloped ? h + a.roofHeight * 0.1 : h;
    const height = sloped ? a.roofHeight * 0.75 + 1 : 2.4;
    out.push({ piece: "chimney", lot: index, position: [x + dx, base, z + dz], rotationY, scale: [1.1, height, 1.1], color: WHITE });
  }
  if (a.awning) {
    const [dx, dz] = rotateOffset(0, l / 2, rotationY);
    out.push({ piece: "awning", lot: index, position: [x + dx, 2.3, z + dz], rotationY, scale: [w * 0.7, 1.1, 1.0], color: a.accent });
  }
  if (a.castle) {
    // The entry point is the town's landmark: a round keep with a rainbow cone roof rising through the middle of the hall,
    // taller than any house around it.
    const side = Math.min(w, l) * 0.8;
    out.push({ piece: "castle_tower", lot: index, position: [x, h * 0.6, z], rotationY, scale: [side, TOWER_BASE + side * 2 + h * 0.4, side], color: WHITE });
  }
  return out;
}

export function groupByPiece(instances: readonly PieceInstance[]): Map<PieceName, PieceInstance[]> {
  const groups = new Map<PieceName, PieceInstance[]>();
  for (const inst of instances) {
    const list = groups.get(inst.piece);
    if (list) list.push(inst);
    else groups.set(inst.piece, [inst]);
  }
  return groups;
}
