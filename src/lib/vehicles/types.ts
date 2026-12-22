/** World units per "meter" of the brief: the walker is drawn at this multiple of the 1.3-unit courier model (PLAYER_SCALE). */
export const UNITS_PER_M = 2.4;

export type VehicleKind = "donkey-cart" | "horse-wagon" | "handcart" | "bicycle" | "scooter" | "market-trike" | "stagecoach";

export interface Pt {
  x: number;
  z: number;
}

/** What a kind looks like to the planner and the simulator. Sizes are in world units. */
export interface KindInfo {
  /** Half width used to keep the vehicle off buildings (swept path). */
  halfWidth: number;
  length: number;
  /** Speed range in m/s (brief: 1.5 to 4). */
  speed: [number, number];
  /** Relative frequency among ambient vehicles. */
  weight: number;
}

export const KINDS: Record<VehicleKind, KindInfo> = {
  "donkey-cart": { halfWidth: 1.5, length: 6.4, speed: [1.8, 2.4], weight: 4 },
  "horse-wagon": { halfWidth: 1.7, length: 8.2, speed: [2.4, 3.1], weight: 3 },
  handcart: { halfWidth: 1.2, length: 5.2, speed: [1.5, 1.9], weight: 3 },
  bicycle: { halfWidth: 0.8, length: 3.4, speed: [3.0, 3.8], weight: 4 },
  scooter: { halfWidth: 0.9, length: 3.8, speed: [3.2, 4.0], weight: 3 },
  "market-trike": { halfWidth: 1.3, length: 4.6, speed: [2.2, 2.8], weight: 3 },
  stagecoach: { halfWidth: 1.9, length: 13, speed: [3.0, 3.8], weight: 1 },
};

export const KIND_LIST = Object.keys(KINDS) as VehicleKind[];

/** Largest half width of any kind: routes are cleared for this, so every kind fits every route. */
export const ROUTE_HALF_WIDTH = Math.max(...Object.values(KINDS).map((k) => k.halfWidth)) + 0.9;


export interface Route {
  id: string;
  roadId: string;
  /** Road width (priority at junctions: the wider road goes first). */
  width: number;
  points: Pt[];
  /** Cumulative arc length at each point. */
  cum: number[];
  length: number;
}

export interface Junction extends Pt {
  /** Indices into the route list. */
  routes: number[];
}

export interface VehicleSpec {
  id: string;
  kind: VehicleKind;
  route: number;
  /** Arc position at time 0 and travel direction (+1 toward the route's end). */
  s0: number;
  dir: 1 | -1;
  /** Cruising speed in world units per second. */
  speed: number;
  /** Index into the kind's colorways. */
  colorway: number;
  seed: number;
}

export interface ParkedSpec {
  id: string;
  kind: VehicleKind;
  x: number;
  z: number;
  rotationY: number;
  colorway: number;
  /** Why it is here: the nearest building's archetype or "plaza" / "harbor". */
  near: string;
}

export type VehicleState = "drive" | "yield" | "pedestrian" | "queue" | "turn" | "signal";

/** Live state of a simulated vehicle. */
export interface Live {
  spec: VehicleSpec;
  s: number;
  dir: 1 | -1;
  v: number;
  x: number;
  z: number;
  heading: number;
  state: VehicleState;
  /** Current sideways offset from the road center (eases to the lane when the direction flips). */
  lane: number;
  /** Seconds spent waiting at a junction (a long wait is broken so nothing jams forever). */
  waited: number;
  /** Total distance travelled, for wheel spin. */
  odo: number;
  /** Time of the last save while inactive. */
  tSaved: number;
  /** The route it is on now. Starts as `spec.route`; changes when it turns into a cross street at a junction. */
  route: number;
  /** Junction it just turned at (or passed), so it is not taken twice, and how many it has passed (seeds the next choice). */
  lastJ: number;
  turns: number;
  /** Leftover sideways jump from the last turn, eased away so a turn is a curve and not a teleport. */
  slipX: number;
  slipZ: number;
  /** Progress (0 to 1) of a U-turn at the end of a route, or -1 when not turning round. */
  uturn: number;
  /** The turning circle (index into `VehicleWorld.circles`) the U-turn goes round, -1 for a turn on the spot (D-095); and the lane it entered in. */
  ring?: number;
  ringLane?: number;
}
