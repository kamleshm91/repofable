import { LoopOnce, LoopRepeat, type AnimationAction } from "three";
import { PLAYER_SCALE, type WalkState } from "./state";

export type Clip = "idle" | "walk" | "run" | "jump" | "wave" | "look" | "sit" | "interact";
const ONE_SHOT = new Set<Clip>(["jump", "wave", "look", "interact"]);
/** After a few quiet seconds the courier looks around, then waves, and so on (no randomness, so it is the same every visit). */
const FIDGETS: Clip[] = ["look", "wave"];
export const FIDGET_AFTER = 7;
/** Ground covered per second by each gait at timeScale 1: two steps per cycle of 4 * leg length (0.42) * sin(swing) * PLAYER_SCALE, over the clip length (walk 1 s, run 0.667 s). Keeps feet from sliding. */
export const WALK_CYCLE_SPEED = 4 * 0.42 * Math.sin((36 * Math.PI) / 180) * PLAYER_SCALE;
export const RUN_CYCLE_SPEED = (4 * 0.42 * Math.sin((56 * Math.PI) / 180) * PLAYER_SCALE) / (16 / 24);

/** Chooses the clip from the walk state. Pure: returns the clip and time scale without touching three.js. */
export function chooseClip(s: Pick<WalkState, "jumpT" | "emote" | "speed" | "running">): { clip: Clip; timeScale: number } {
  if (s.jumpT > 0) return { clip: "jump", timeScale: 1 };
  if (s.emote) return { clip: s.emote, timeScale: 1 };
  if (s.speed > 0.5) return s.running ? { clip: "run", timeScale: s.speed / RUN_CYCLE_SPEED } : { clip: "walk", timeScale: s.speed / WALK_CYCLE_SPEED };
  return { clip: "idle", timeScale: 1 };
}

/** Cross-fades between actions and runs idle fidgets. Plain class so React's mutation rules do not apply to three.js objects. */
export class AnimController {
  current: Clip | null = null;
  private idleFor = 0;
  private fidgets = 0;

  constructor(
    private readonly actions: Partial<Record<string, AnimationAction | null>>,
    private readonly state: WalkState,
  ) {}

  private play(clip: Clip, fade: number, timeScale: number) {
    const next = this.actions[clip];
    if (!next) return;
    next.timeScale = timeScale;
    if (this.current === clip) return;
    const prev = this.current ? this.actions[this.current] : undefined;
    next.reset();
    next.setLoop(ONE_SHOT.has(clip) ? LoopOnce : LoopRepeat, Infinity);
    next.clampWhenFinished = true;
    next.fadeIn(fade).play();
    prev?.fadeOut(fade);
    this.current = clip;
  }

  /** Called when any one-shot clip finishes. */
  onFinished() {
    if (this.current && ONE_SHOT.has(this.current)) {
      if (this.current === "jump") this.state.jumpT = 0;
      if (this.current === "wave" || this.current === "interact") this.state.emote = null;
      this.current = null;
    }
  }

  update(dt: number) {
    const { clip, timeScale } = chooseClip(this.state);
    const fidgeting = this.current === "look" || (this.current === "wave" && !this.state.emote);
    if (clip === "idle" && fidgeting) {
      this.idleFor = 0; // let it play out
      return;
    }
    if (clip === "idle") {
      this.idleFor += dt;
      if (this.idleFor > FIDGET_AFTER) {
        this.idleFor = 0;
        this.play(FIDGETS[this.fidgets++ % FIDGETS.length], 0.3, 1);
        return;
      }
    } else this.idleFor = 0;
    this.play(clip, clip === "jump" ? 0.08 : 0.2, timeScale);
  }
}
