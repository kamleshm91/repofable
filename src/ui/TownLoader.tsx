"use client";

import dynamic from "next/dynamic";

// The 3D scene is client-only: it needs WebGL and the DOM.
export const TownLoader = dynamic(() => import("@/world/Town"), {
  ssr: false,
  loading: () => <div className="grid h-full w-full place-items-center bg-sky-100 text-sm text-slate-600">Loading 3D scene…</div>,
});

/** Walk mode (D-028): the streamed, walkable village. Opened with ?walk=1 until it replaces the orbit view. */
export const WalkLoader = dynamic(() => import("@/world/walk/WalkTown"), {
  ssr: false,
  loading: () => <div className="grid h-full w-full place-items-center bg-sky-100 text-sm text-slate-600">Loading the village…</div>,
});

/** Village planner scene (R2 onward): the street-based plan with real ground, roads and water. Opened with ?village=1. */
export const VillageLoader = dynamic(() => import("@/world/village/VillageScene"), {
  ssr: false,
  loading: () => <div className="grid h-full w-full place-items-center bg-sky-100 text-sm text-slate-600">Planning the village…</div>,
});

/** The coastal hillside town (P3 onward): the planTown plan drawn with the colour script, CSM shadows and the post chain. Opened with ?town=1. */
export const CoastTownLoader = dynamic(() => import("@/world/town/TownScene"), {
  ssr: false,
  loading: () => <div className="grid h-full w-full place-items-center bg-sky-100 text-sm text-slate-600">Building the town…</div>,
});
