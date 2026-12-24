"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Group } from "three";
import { useWorldStore } from "@/store/world";
import type { LayoutModel } from "@/types";
import { propPath } from "../assets";
import { planAnimals, planCattle } from "../life";
import { QUALITY_SETTINGS } from "../quality";
import { loadGeometry } from "./glbKit";
import { Herd, SPECIES } from "./herd";
import { meadowsFor } from "./propPlan";
import { townsfolk } from "./tripPlan";

/** Sheep, dogs, cats, hens and townspeople on the streets and anywhere open. Routes come from `planAnimals`, so the same repo always has the same creatures. */
export function WalkAnimals({ layout }: { layout: LayoutModel }) {
  const count = useWorldStore((s) => QUALITY_SETTINGS[s.quality].animals);
  // Same meadows as the PropLayer dresses (decor budget / 120), so herds graze among their own haystacks.
  const decor = useWorldStore((s) => QUALITY_SETTINGS[s.quality].decor);
  const reduced = useWorldStore((s) => s.reducedMotion);
  const folk = useWorldStore((s) => QUALITY_SETTINGS[s.quality].villagers);
  // Import links from a deep scan send townspeople on errands between the houses of files that import each other (D-093).
  const links = useWorldStore((s) => s.deps?.links ?? null);
  // Animals and townspeople share one herd: same routes, same batching.
  const animals = useMemo(() => (reduced ? [] : [...planAnimals(layout, count, { roam: true, fenced: count > 0 ? meadowsFor(layout, decor) : [] }), ...townsfolk(layout, links, decor), ...(count > 0 ? planCattle(meadowsFor(layout, decor)) : [])]), [layout, count, reduced, decor, links]);
  const [ready, setReady] = useState(false);
  const root = useRef<Group>(null);
  const herd = useMemo(() => new Herd(), []);

  useEffect(() => {
    let live = true;
    void Promise.all(SPECIES.map((n) => loadGeometry(propPath(n)))).then(() => live && setReady(true), () => undefined);
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (root.current && ready) herd.build(root.current, animals, folk);
    return () => herd.dispose();
  }, [ready, animals, herd, folk]);

  useFrame(({ clock }) => herd.frame(clock.elapsedTime));
  return <group ref={root} />;
}
