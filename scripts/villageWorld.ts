import type { AuditWorld } from "@/lib/audit/types";
import type { RepoModel } from "@/types";

export function villageWorld(_repo: RepoModel, label: string): AuditWorld {
  throw new Error(`the village planner is not built yet (${label})`);
}
