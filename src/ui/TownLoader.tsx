"use client";

import dynamic from "next/dynamic";

// The 3D scene is client-only: it needs WebGL and the DOM.
export const TownLoader = dynamic(() => import("@/world/Town"), {
  ssr: false,
  loading: () => <div className="grid h-full w-full place-items-center bg-sky-100 text-sm text-slate-600">Loading 3D scene…</div>,
});
