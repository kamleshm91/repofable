/** Rewrites tests/lib/scale/known-out-of-range.json from the models in public/models. Run only to shrink the list after fixing assets. */
import { writeFileSync } from "node:fs";
import { modelViolations } from "@/lib/audit/modelScale";
import { readModels } from "./legacyWorld";

const names = modelViolations(readModels()).map((v) => v.a).sort();
writeFileSync("tests/lib/scale/known-out-of-range.json", JSON.stringify(names, null, 1) + "\n");
console.log(`${names.length} models outside their scale range`);
