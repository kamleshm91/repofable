import type { BufferGeometry } from "three";
import type { CarryKind } from "../goods";
import { Mesher } from "./vehicles/builder";

/**
 * What a customer carries away from a shop (D-121), in a townsperson's model units (a person is about 1.3 tall), centred on where the
 * hands hold it. White parts take the instance colour (the shop's colour); the rest is drawn light so the tint reads as a darker shade.
 */
export function carryGeometry(kind: CarryKind): BufferGeometry {
  const m = new Mesher({ lite: true });
  const W = "#ffffff";
  if (kind === "bag") {
    // A paper shopping bag with a folded top and two rope handles.
    m.box(0.2, 0.22, 0.12, W, [0, -0.05, 0], [0, 0, 0], 0.01).box(0.205, 0.03, 0.125, "#e8e2d6", [0, 0.06, 0], [0, 0, 0], 0.005);
    m.ring(0.04, 0.007, "#d8d0c0", [-0.045, 0.085, 0], [0, 0, 0]).ring(0.04, 0.007, "#d8d0c0", [0.045, 0.085, 0], [0, 0, 0]);
  } else if (kind === "loaf") {
    // A crusty loaf in a paper sleeve.
    m.ball(0.11, "#C98B4A", [0, 0, 0], [1.25, 0.62, 0.7]).box(0.12, 0.1, 0.11, "#F2EBDD", [-0.07, -0.02, 0], [0, 0, 0], 0.01);
    for (const x of [-0.05, 0.02, 0.09]) m.box(0.012, 0.012, 0.08, "#9A6430", [x, 0.065, 0], [0, 0, 0.5], 0.003);
  } else if (kind === "book") {
    // A hardback: cover in the shop's colour, pale pages.
    m.box(0.17, 0.22, 0.045, W, [0, 0, 0], [0, 0, 0], 0.006).box(0.155, 0.205, 0.035, "#F7F1E3", [0.01, 0, 0], [0, 0, 0], 0.003);
  } else if (kind === "jug") {
    // A glazed jug with a handle.
    m.cyl(0.055, 0.075, 0.2, W, [0, 0, 0], [0, 0, 0], 12).cyl(0.045, 0.055, 0.04, W, [0, 0.12, 0], [0, 0, 0], 12);
    m.ring(0.045, 0.012, W, [0.075, 0.03, 0], [Math.PI / 2, 0, 0]);
  } else if (kind === "bouquet") {
    // Flowers wrapped in paper: blooms in the shop's colour over green stems.
    m.cyl(0.06, 0.02, 0.2, "#F2EEE4", [0, -0.04, 0], [0, 0, 0], 8);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      m.ball(0.04, W, [Math.cos(a) * 0.045, 0.08 + (i % 2) * 0.02, Math.sin(a) * 0.045]);
    }
    m.ball(0.04, W, [0, 0.11, 0]);
  } else {
    // An ice-cream cone: a waffle cone with a scoop in the cart's colour.
    m.cyl(0.04, 0.008, 0.14, "#D9A45A", [0, -0.05, 0], [0, 0, 0], 8).ball(0.048, W, [0, 0.045, 0]);
  }
  return m.build();
}

/** Whether a kind's own colours are kept (a loaf is bread-coloured whatever the bakery's awning). */
export const KEEPS_COLOUR: ReadonlySet<CarryKind> = new Set(["loaf"]);
