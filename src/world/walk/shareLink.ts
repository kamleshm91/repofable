/** What a shared walk link carries: where the courier stands and which way they face, and whether it is night. Quality is the viewer's device, not part of the link. */
export interface WalkLink {
  x: number;
  z: number;
  yaw: number;
  night: boolean;
}

/** Reads `p=x,z`, `r=yaw` and `n=1` from a query string; anything missing or not a number is left out. */
export function parseWalkLink(params: URLSearchParams): Partial<WalkLink> {
  const out: Partial<WalkLink> = {};
  const p = params.get("p")?.split(",").map(Number);
  if (p && p.length === 2 && p.every(Number.isFinite)) {
    out.x = p[0];
    out.z = p[1];
  }
  const rRaw = params.get("r");
  const r = rRaw === null || rRaw === "" ? NaN : Number(rRaw);
  if (Number.isFinite(r)) out.yaw = r;
  if (params.get("n") === "1") out.night = true;
  return out;
}

/** Writes the walk state into a copy of the current query string, leaving every other parameter alone. */
export function writeWalkLink(params: URLSearchParams, link: WalkLink): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set("p", `${link.x.toFixed(1)},${link.z.toFixed(1)}`);
  next.set("r", link.yaw.toFixed(2));
  if (link.night) next.set("n", "1");
  else next.delete("n");
  return next;
}
