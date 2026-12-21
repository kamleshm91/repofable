import { BUILDING_CLASSES, MODEL_RANGES, inRange, type BuildingClass, type ModelKind } from "../scale/bible";
import type { AuditModel } from "./types";

export interface ModelViolation {
  a: string;
  detail: string;
}

export function modelViolations(models: readonly AuditModel[]): ModelViolation[] {
  const out: ModelViolation[] = [];
  for (const m of models) {
    const cls = BUILDING_CLASSES[m.category as BuildingClass];
    const kind = MODEL_RANGES[m.category as ModelKind];
    const f = (n: number) => n.toFixed(1);
    if (cls) {
      const ok = (inRange(m.size.x, cls.width) && inRange(m.size.z, cls.length)) || (inRange(m.size.z, cls.width) && inRange(m.size.x, cls.length));
      if (!ok || !inRange(m.size.y, cls.height)) out.push({ a: m.name, detail: `${f(m.size.x)} x ${f(m.size.z)} x ${f(m.size.y)} m is outside ${m.category}` });
    } else if (kind) {
      const longest = Math.max(m.size.x, m.size.z);
      if (!inRange(longest, kind.longest) || !inRange(m.size.y, kind.height)) out.push({ a: m.name, detail: `${f(longest)} long x ${f(m.size.y)} high is outside ${m.category}` });
    }
  }
  return out;
}
