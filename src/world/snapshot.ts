/** Set by the scene while it is mounted: renders one frame and returns it as a PNG. */
export const snapshot: { capture: (() => Promise<Blob | null>) | null } = { capture: null };
