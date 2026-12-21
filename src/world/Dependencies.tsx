"use client";

import { useMemo } from "react";
import { Line } from "@react-three/drei";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { useWorldStore } from "@/store/world";
import type { LotLayout } from "@/types";
import { arcPoints, spread, type Vec3 } from "./arcs";
import { fileOf } from "./navigation";
import { QUALITY_SETTINGS } from "./quality";

const OUT_COLOR = "#2F7FE0";
const IN_COLOR = "#F28A1E";
/** Most links drawn thick for one selected file; busier files list the rest in the card. */
const MAX_SELECTED = 40;

const topOf = (lot: LotLayout): Vec3 => [lot.x, lot.height + 1, lot.z];

/**
 * Import links as arched bridges. The selected file's links are drawn thick, blue for what it imports and
 * orange for what imports it. With "show all" on, every link is drawn faintly (capped by quality tier).
 */
export function Dependencies({ lots }: { lots: readonly LotLayout[] }) {
  const deps = useWorldStore((s) => s.deps);
  const showDeps = useWorldStore((s) => s.showDeps);
  const focus = useWorldStore((s) => s.focus);
  const edgeCap = useWorldStore((s) => QUALITY_SETTINGS[s.quality].dependencyEdges);
  const byId = useMemo(() => new Map(lots.map((l) => [l.fileId, l] as const)), [lots]);
  const selected = fileOf(focus);

  const mine = useMemo(() => {
    if (!deps || !selected) return null;
    const lot = byId.get(selected);
    const links = deps.links.get(selected);
    if (!lot || !links) return null;
    const make = (ids: readonly string[], toSelected: boolean) =>
      spread(ids, MAX_SELECTED).flatMap((id) => {
        const other = byId.get(id);
        if (!other) return [];
        return [arcPoints(toSelected ? topOf(other) : topOf(lot), toSelected ? topOf(lot) : topOf(other))];
      });
    return { out: make(links.out, false), in: make(links.in, true) };
  }, [deps, selected, byId]);

  const all = useMemo(() => {
    if (!deps || !showDeps || edgeCap <= 0) return null;
    const edges: Array<[LotLayout, LotLayout]> = [];
    for (const [from, links] of deps.links) {
      const a = byId.get(from);
      if (!a) continue;
      for (const to of links.out) {
        const b = byId.get(to);
        if (b) edges.push([a, b]);
      }
    }
    const kept = spread(edges, edgeCap);
    const positions: number[] = [];
    for (const [a, b] of kept) {
      const pts = arcPoints(topOf(a), topOf(b), 8);
      for (let i = 1; i < pts.length; i++) positions.push(...pts[i - 1], ...pts[i]);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    return geometry;
  }, [deps, showDeps, edgeCap, byId]);

  return (
    <group>
      {all && (
        <lineSegments geometry={all} frustumCulled={false} raycast={() => null}>
          <lineBasicMaterial color="#5B7FA6" transparent opacity={0.35} depthWrite={false} />
        </lineSegments>
      )}
      {mine?.out.map((pts, i) => <Line key={`o${i}`} points={pts} color={OUT_COLOR} lineWidth={3} raycast={() => null} />)}
      {mine?.in.map((pts, i) => <Line key={`i${i}`} points={pts} color={IN_COLOR} lineWidth={3} raycast={() => null} />)}
    </group>
  );
}
