"use client";

import { useEffect, useMemo } from "react";
import { BufferGeometry, Matrix4, MeshToonMaterial } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { toonGradient } from "../materials";
import { shopperGeometry, VENDOR_SIGN, vendorGeometry } from "./marketModels";
import { signAtlas } from "./signAtlas";
import { crowdSpots, shopperSpot, type Vendor } from "./vendorPlan";

/** Every street vendor of the town (D-087): stands, sellers and shoppers in one geometry, and all their name boards in one atlas. */
export function VendorLayer({ vendors }: { vendors: readonly Vendor[] }) {
  const geo = useMemo(() => {
    if (vendors.length === 0) return null;
    const m = new Matrix4();
    const parts: BufferGeometry[] = [];
    for (const v of vendors) {
      parts.push(vendorGeometry(v).applyMatrix4(m.makeRotationY(v.rotationY).setPosition(v.x, 0, v.z)));
      if (v.shopper) {
        const p = shopperSpot(v);
        parts.push(shopperGeometry(v.shopper).applyMatrix4(m.makeRotationY(Math.atan2(v.x - p.x, v.z - p.z)).setPosition(p.x, 0, p.z)));
      }
      // A show's audience, each turned to watch it.
      crowdSpots(v).forEach((p, i) => parts.push(shopperGeometry(v.crowd[i]).applyMatrix4(m.makeRotationY(Math.atan2(v.x - p.x, v.z - p.z)).setPosition(p.x, 0, p.z))));
    }
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return merged;
  }, [vendors]);
  const sign = useMemo(() => signAtlas(vendors.map((v) => ({ label: v.label, x: v.x, z: v.z, rotationY: v.rotationY, rect: VENDOR_SIGN[v.kind] }))), [vendors]);
  const mat = useMemo(() => new MeshToonMaterial({ gradientMap: toonGradient(), vertexColors: true }), []);
  const signMat = useMemo(() => (sign ? new MeshToonMaterial({ gradientMap: toonGradient(), map: sign.texture, transparent: true, alphaTest: 0.2 }) : null), [sign]);
  useEffect(
    () => () => {
      geo?.dispose();
      mat.dispose();
      sign?.geometry.dispose();
      sign?.texture.dispose();
      signMat?.dispose();
    },
    [geo, mat, sign, signMat],
  );
  return (
    <group>
      {geo && <mesh geometry={geo} material={mat} castShadow receiveShadow raycast={() => null} />}
      {sign && signMat && <mesh geometry={sign.geometry} material={signMat} raycast={() => null} />}
    </group>
  );
}
