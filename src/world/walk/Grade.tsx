"use client";

import { DepthOfField } from "@react-three/postprocessing";
import { useFrame } from "@react-three/fiber";
import { BlendFunction, DepthOfFieldEffect, Effect } from "postprocessing";
import { useEffect, useMemo, useRef } from "react";
import { Color, Uniform, Vector3 } from "three";
import { useWorldStore } from "@/store/world";
import { hour, type Grade } from "../daynight";
import { walkState } from "./state";

const FRAGMENT = /* glsl */ `
uniform vec3 shadowTint;
uniform vec3 highlightTint;
uniform float shadowAmount;
uniform float highlightAmount;
uniform float saturation;
uniform float contrast;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, saturation);
  c = (c - 0.5) * contrast + 0.5;
  // Split toning: a multiplier that is the shadow tint in the dark and the highlight tint in the light.
  vec3 sh = mix(vec3(1.0), shadowTint * 1.35, shadowAmount);
  vec3 hi = mix(vec3(1.0), highlightTint * 1.05, highlightAmount);
  c *= mix(sh, hi, smoothstep(0.05, 0.85, l));
  outputColor = vec4(max(c, 0.0), inputColor.a);
}
`;

/** Colour grading as one cheap full-screen function merged into the composer's single pass. */
export class GradeEffect extends Effect {
  private tmp = new Color();
  constructor() {
    super("GradeEffect", FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([
        ["shadowTint", new Uniform(new Color("#6F8FE8"))],
        ["highlightTint", new Uniform(new Color("#FFD79A"))],
        ["shadowAmount", new Uniform(0.14)],
        ["highlightAmount", new Uniform(0.14)],
        ["saturation", new Uniform(1.1)],
        ["contrast", new Uniform(1.05)],
      ]),
    });
  }
  /** Writes a grade into the uniforms. Colours go through `Color.set`, which reads the hex as sRGB and stores linear, like the rest of the scene. */
  setGrade(g: Grade) {
    const u = this.uniforms;
    (u.get("shadowTint")!.value as Color).copy(this.tmp.set(g.shadow));
    (u.get("highlightTint")!.value as Color).copy(this.tmp.set(g.highlight));
    u.get("shadowAmount")!.value = g.shadowAmount;
    u.get("highlightAmount")!.value = g.highlightAmount;
    u.get("saturation")!.value = g.saturation;
    u.get("contrast")!.value = g.contrast;
  }
}

/** Follows the hour: the grade changes with the day cycle (cool and rich by day, gold and violet at dusk, quiet blue at night). */
export function Grade() {
  const effect = useMemo(() => new GradeEffect(), []);
  useEffect(() => () => effect.dispose(), [effect]);
  const seen = useRef(-1);
  useFrame(() => {
    if (seen.current === hour.version) return;
    seen.current = hour.version;
    effect.setGrade(hour.look.grade);
  });
  return <primitive object={effect} dispose={null} />;
}

/** Plain helper so the per-frame writes are not "modifying a hook value" to the lint rule. */
function aim(fx: DepthOfFieldEffect, target: Vector3, scale: number) {
  fx.target = target;
  fx.bokehScale = scale;
}

/**
 * Depth of field that keeps the courier and the street round them sharp and softens the far hills and skyline, like a tilt-shift diorama.
 * Off inside buildings (everything is near) and in first person, and softer in the aerial view.
 */
export function WalkDepthOfField() {
  const fx = useRef<DepthOfFieldEffect>(null);
  const target = useMemo(() => new Vector3(), []);
  useFrame(() => {
    const e = fx.current;
    if (!e) return;
    const st = useWorldStore.getState().walk;
    target.set(walkState.x, 1.3 * 2.4, walkState.z);
    const ph = useWorldStore.getState().photo;
    // First person: none (the focus would be the eye itself). Third person: light, since the closer camera (D-104) should read as a
    // street at full size, not a tilt-shift miniature.
    aim(e, target, ph.on ? ph.dof : st.inside || (st.view === "first" && !st.aerial) ? 0 : st.aerial ? 1.2 : 1.4);
  });
  return <DepthOfField ref={fx} focusDistance={20} focusRange={90} bokehScale={2.4} resolutionScale={0.5} />;
}
