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
