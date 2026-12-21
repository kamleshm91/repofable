import { beforeEach, describe, expect, it } from "vitest";
import { useWorldStore } from "@/store/world";

beforeEach(() => useWorldStore.getState().reset());

describe("world store", () => {
  it("starts at the town level with nothing hovered", () => {
    expect(useWorldStore.getState()).toMatchObject({ zoomLevel: "town", focusId: null, hoverId: null, selectedSymbolId: null, timeIndex: null, quality: "high" });
  });

  it("sets hover with the pointer position", () => {
    useWorldStore.getState().setHover("a", 10, 20);
    expect(useWorldStore.getState()).toMatchObject({ hoverId: "a", pointer: { x: 10, y: 20 } });
  });

  it("clearHoverIf only clears a matching hover", () => {
    const s = useWorldStore.getState();
    s.setHover("a", 1, 1);
    s.clearHoverIf("b"); // a late "out" from a previous building must not erase the new hover
    expect(useWorldStore.getState().hoverId).toBe("a");
    s.clearHoverIf("a");
    expect(useWorldStore.getState().hoverId).toBeNull();
    s.setHover("c", 1, 1);
    s.clearHoverIf(null);
    expect(useWorldStore.getState().hoverId).toBeNull();
  });

  it("reset restores the initial state", () => {
    const s = useWorldStore.getState();
    s.setHover("a", 5, 5);
    s.setFps(60);
    s.reset();
    expect(useWorldStore.getState()).toMatchObject({ hoverId: null, fps: null, pointer: { x: 0, y: 0 } });
  });
});

describe("symbol selection", () => {
  it("is cleared by any change of focus", async () => {
    const { layoutRepo } = await import("@/lib/layout");
    const { buildNav } = await import("@/world/navigation");
    const { smallRepo } = await import("../fixtures/repos");
    const nav = buildNav(layoutRepo(smallRepo()), "x")!;
    const s = useWorldStore.getState();
    s.setNav(nav);
    const file = [...nav.lots.keys()][0];
    s.focusOn({ kind: "building", id: file });
    useWorldStore.getState().selectSymbol("sym");
    expect(useWorldStore.getState().selectedSymbolId).toBe("sym");
    useWorldStore.getState().goUp();
    expect(useWorldStore.getState().selectedSymbolId).toBeNull();
    useWorldStore.getState().selectSymbol("sym2");
    useWorldStore.getState().focusOn({ kind: "building", id: file });
    expect(useWorldStore.getState().selectedSymbolId).toBeNull();
  });
});
