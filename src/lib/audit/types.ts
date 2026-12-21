import type { Obb, Pt } from "./geometry";

/** What the audit looks at. The legacy layout and the new village plan are both adapted to this. */
export interface AuditBuilding extends Obb {
  id: string;
  /** Top-level district (neighbourhood) id. */
  district: string;
  /** Building class, when known: checked against the scale bible. */
  cls?: string;
  height?: number;
}
export interface AuditRoad {
  id: string;
  kind: "main" | "lane" | "path" | "bridge" | "ford";
  points: Pt[];
  /** Carriageway width. */
  width: number;
  /** Extra paved width on each side. */
  sidewalk: number;
}
export interface AuditProp {
  id: string;
  kind: string;
  x: number;
  z: number;
  /** Footprint radius; 0 for a thin post. */
  r: number;
}
export interface AuditWater {
  /** Centerline of a river, and its half width. */
  center: Pt[];
  halfWidth: number;
}
export interface AuditDistrict {
  id: string;
  name: string;
  hasSignpost: boolean;
  hasBuffer: boolean;
}
export interface AuditModel {
  name: string;
  /** Scale-bible category, a building class or a model kind. */
  category: string;
  size: { x: number; y: number; z: number };
}
export interface AuditWorld {
  label: string;
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
  buildings: AuditBuilding[];
  roads: AuditRoad[];
  props: AuditProp[];
  lamps: Pt[];
  water: AuditWater[];
  districts: AuditDistrict[];
  /** Plaza center: every door must connect to it. */
  plaza: Pt | null;
  models: AuditModel[];
  /** The village's own nav-graph polylines, drawn in the debug image when present. */
  nav?: Pt[][];
  /** Why a check cannot be run on this world (a legacy world has no water, for instance). */
  notes: string[];
}

export type CheckId =
  | "building-building"
  | "building-road"
  | "prop-in-building"
  | "prop-on-road"
  | "in-water"
  | "door-unreachable"
  | "lamp-gap"
  | "model-scale"
  | "district-buffer";

export interface Violation {
  check: CheckId;
  a: string;
  b?: string;
  x: number;
  z: number;
  detail: string;
}
export interface AuditReport {
  label: string;
  counts: Record<CheckId, number>;
  violations: Violation[];
  pass: boolean;
  stats: { buildings: number; roads: number; props: number; lamps: number; roadMeters: number; maxLampGap: number };
}
