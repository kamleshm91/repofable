"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, Group, MeshBasicMaterial } from "three";
import { useWorldStore } from "@/store/world";
import type { LayoutModel, LotLayout } from "@/types";
import { FADE, FADE_AMOUNT, BOTH_TINT, IN_TINT, LINK_IN, LINK_OUT, OUT_TINT, PieceMesh, useVisibility } from "./Buildings";
import { cutaway } from "./walk/glbKit";
import { BuildingBatcher } from "./walk/GlbBuildings";
import { fitScale, pickAsset } from "./walk/buildingKit";
import type { PieceInstance } from "./pieces";
import { BoxGeometry } from "three";

/** Most lots drawn with the full model, by tier. The rest of the town is the 32-triangle silhouette. */
const NEAR_CAP = { high: 260, medium: 150, low: 60 } as const;

/**
 * The orbit view's buildings: the same Blender kit as walk mode. The lots nearest the camera's target get the full model, every other lot the
 * far silhouette, re-chosen a few times a second as the camera moves. Picking uses invisible boxes (the full models are too heavy to ray cast),
 * and focus fade and dependency colours are written into each lot's tints.
 */
export function OrbitBuildings({ layout }: { layout: LayoutModel }) {
  const lots = layout.lots;
  const root = useRef<Group>(null);
  const batcher = useRef<BuildingBatcher | null>(null);
  const picked = useRef("");
  const clock = useRef(0);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as { target: { x: number; z: number } } | null;
  const quality = useWorldStore((s) => s.quality);
  const cap = NEAR_CAP[quality];
  const hallId = useMemo(() => layout.landmarks.find((l) => l.kind === "town_hall")?.refId, [layout]);
  const { hidden, lit, links } = useVisibility(lots);

  const select = (force: boolean) => {
    const b = batcher.current;
    if (!b) return;
    const tx = controls?.target.x ?? 0;
    const tz = controls?.target.z ?? 0;
    const d = Math.hypot(camera.position.x - tx, camera.position.y, camera.position.z - tz);
    const radius = Math.max(70, d * 0.9);
    const ranked = lots
      .map((lot) => ({ lot, d: Math.hypot(lot.x - tx, lot.z - tz) }))
      .filter((e) => e.d < radius)
      .sort((a, b2) => a.d - b2.d)
      .slice(0, cap);
    const key = ranked.map((e) => e.lot.fileId).join("|");
    if (!force && key === picked.current) return;
    picked.current = key;
    const near = ranked.map((e) => e.lot);
    const isNear = new Set(near.map((l) => l.fileId));
    b.update(near, lots.filter((l) => !isNear.has(l.fileId)));
  };

  useEffect(() => {
    const b = new BuildingBatcher(root.current as Group, hallId);
    batcher.current = b;
    // The courier's cutaway makes no sense from above; with radius 0 nothing is discarded.
    cutaway.radius.value = 0;
    picked.current = "";
    select(true);
    return () => {
      b.dispose();
      batcher.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hallId, lots, cap]);

  // Focus fade and dependency colours, and the entered building (and those in its way) left out.
  useEffect(() => {
    const index = new Map(lots.map((l, i) => [l.fileId, i] as const));
    const recolor = (lot: LotLayout, c: Color) => {
      const i = index.get(lot.fileId);
      if (i === undefined) return;
      const link = links ? links[i] : 0;
      if (link) c.lerp(link === LINK_OUT ? OUT_TINT : link === LINK_IN ? IN_TINT : BOTH_TINT, 0.4);
      else if (!lit[i]) c.lerp(FADE, FADE_AMOUNT);
    };
    batcher.current?.setView(hidden, recolor);
  }, [hidden, lit, links, lots, cap]);

  useFrame((_, delta) => {
    clock.current += delta;
    if (clock.current < 0.4) return;
    clock.current = 0;
    select(false);
  });

  // Invisible boxes the size of each model, for hover and click only.
  const box = useMemo(() => new BoxGeometry(1, 1, 1), []);
  const ghost = useMemo(() => new MeshBasicMaterial({ colorWrite: false, depthWrite: false }), []);
  useEffect(() => () => { box.dispose(); ghost.dispose(); }, [box, ghost]);
  const proxies = useMemo<PieceInstance[]>(
    () =>
      lots.map((lot, i) => {
        const asset = pickAsset(lot, lot.fileId === hallId);
        const s = fitScale(asset, lot);
        return { piece: "body", lot: i, position: [lot.x, (asset.height * s) / 2, lot.z], rotationY: lot.rotationY, scale: [asset.width * s, asset.height * s, asset.depth * s], color: "#ffffff" };
      }),
    [lots, hallId],
  );
  return (
    <group>
      <group ref={root} />
      <PieceMesh geometry={box} material={ghost} instances={proxies} lots={lots} hidden={hidden} lit={lit} links={null} interactive ghost />
    </group>
  );
}
