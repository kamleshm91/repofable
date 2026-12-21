"use client";

import { Component, type ReactNode } from "react";

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

function Fallback({ reason, onBack }: { reason: string; onBack: () => void }) {
  return (
    <div role="alert" className="grid h-full w-full place-items-center bg-sky-100 p-6 text-center text-slate-700">
      <div className="max-w-md space-y-3">
        <h2 className="text-xl font-semibold text-slate-900">The 3D town could not start</h2>
        <p>{reason}</p>
        <div className="flex justify-center gap-3">
          <button type="button" onClick={() => window.location.reload()} className="rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white hover:bg-emerald-800">
            Reload
          </button>
          <button type="button" onClick={onBack} className="rounded-lg bg-white px-4 py-2 font-medium text-slate-700 shadow hover:bg-slate-50">
            Try another repository
          </button>
        </div>
      </div>
    </div>
  );
}

interface Props {
  children: ReactNode;
  onBack: () => void;
}

/** Catches a scene that fails to start (no WebGL, a lost context at load, a bug) and offers a way out instead of a blank page. */
export class SceneBoundary extends Component<Props, { error: string | null }> {
  state = { error: null as string | null };

  static getDerivedStateFromError(): { error: string } {
    return { error: webglAvailable() ? "Something went wrong while drawing the town. Reloading usually fixes it." : "Your browser or device does not support WebGL, which the town needs. Try another browser, or turn on hardware acceleration." };
  }

  render() {
    if (this.state.error) return <Fallback reason={this.state.error} onBack={this.props.onBack} />;
    return this.props.children;
  }
}
