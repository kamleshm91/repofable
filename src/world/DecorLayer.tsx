"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, Object3D } from "three";
import { useWorldStore } from "@/store/world";
import type { LayoutModel } from "@/types";
import { planDecor, type DecorItem } from "./decor";
import { useKit, type DecorPiece } from "./kit";
import { createKitMaterial } from "./materials";
import { QUALITY_SETTINGS } from "./quality";

function DecorMesh({ piece, items, material }: { piece: DecorPiece; items: DecorItem[]; material: ReturnType<typeof createKitMaterial> }) {
  const kit = useKit();
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new Object3D();
    const color = new Color();
    items.forEach((item, i) => {
      dummy.position.set(item.x, 0, item.z);
      dummy.rotation.set(0, item.rotationY, 0);
      dummy.scale.set(...item.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.set(item.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);
  // Scenery casts shadows but is never pickable: clicks go through to the ground and buildings.
  return <instancedMesh ref={ref} args={[kit[piece], material, items.length]} castShadow receiveShadow frustumCulled={false} raycast={() => null} />;
}

/** Trees, hedges, fences, lamps and stalls: one InstancedMesh per kind, sized by the quality tier. */
export function DecorLayer({ layout }: { layout: LayoutModel }) {
  const budget = useWorldStore((s) => QUALITY_SETTINGS[s.quality].decor);
  const material = useMemo(() => createKitMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);
  const groups = useMemo(() => {
    const map = new Map<DecorPiece, DecorItem[]>();
    for (const item of planDecor(layout, budget)) {
      const list = map.get(item.piece);
      if (list) list.push(item);
      else map.set(item.piece, [item]);
    }
    return map;
  }, [layout, budget]);
  return (
    <group>
      {[...groups.entries()].map(([piece, items]) => (
        <DecorMesh key={`${piece}:${items.length}`} piece={piece} items={items} material={material} />
      ))}
    </group>
  );
}
