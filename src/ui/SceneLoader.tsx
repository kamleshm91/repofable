"use client";

import dynamic from "next/dynamic";

// ssr: false is only allowed in Client Components, hence this wrapper. WebGL
// needs a browser, and keeping three.js out of the server render avoids
// hydration mismatches.
const Scene = dynamic(() => import("@/world/Scene").then((m) => m.Scene), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-sky-200" />,
});

export function SceneLoader() {
  return <Scene />;
}
