import { Color, Group, Mesh } from "three";
import { LOOKDEV } from "../../lookdev";
import { PLAYER_SCALE } from "../state";
import { Mesher } from "./builder";
import { COURIER_LOOK, geo, group, mesh, newRig, person, wheelPair, type Rig } from "./models";

const V = LOOKDEV.vehicles;

/** The courier's delivery tricycle: teal frame, a rear basket for parcels, a bell on the handlebar, and the courier on the saddle. */
export function buildCourierTrike(): Rig {
  const rig = newRig("market-trike", false);
  const b = rig.body;
  b.add(
    mesh(
      geo("courier-trike:frame", (m) => {
        // frame, saddle, mudguards
        m.cyl(0.03, 0.03, 1.0, V.hats[0], [0, 0.42, 0.12], [Math.PI / 2 - 0.2, 0, 0], 6);
        m.box(0.2, 0.06, 0.26, V.darkWood, [0, 0.74, 0.0], [0, 0, 0], 0.02);
        m.box(0.5, 0.05, 0.9, V.hats[0], [0, 0.5, -0.62], [0, 0, 0], 0.02);
        // rear basket: open crate of slats on the rear axle
        m.box(0.86, 0.06, 0.8, V.wood, [0, 0.56, -0.78], [0, 0, 0], 0.02);
        for (const s of [-1, 1]) m.box(0.06, 0.34, 0.8, V.wood, [s * 0.4, 0.74, -0.78], [0, 0, 0], 0.02);
        m.box(0.86, 0.34, 0.06, V.wood, [0, 0.74, -1.18], [0, 0, 0], 0.02);
        m.box(0.86, 0.34, 0.06, V.wood, [0, 0.74, -0.38], [0, 0, 0], 0.02);
        // painted rim
        for (const s of [-1, 1]) m.box(0.08, 0.05, 0.86, V.bodies[0], [s * 0.4, 0.92, -0.78], [0, 0, 0], 0.02);
        for (const z of [-0.38, -1.18]) m.box(0.88, 0.05, 0.08, V.bodies[0], [0, 0.92, z], [0, 0, 0], 0.02);
      }),
    ),
  );
  const axle = wheelPair("axle0", "courier:b", 0.3, 0.5, 0, 0.3, -0.78, 0.07);
  b.add(axle);
  rig.axles.push({ g: axle, r: 0.3 * PLAYER_SCALE });
  const steer = group("steer", 0, 0, 0.62);
  const front = wheelPair("axle1", "courier:f", 0.3, 0.0, 0, 0.3, 0, 0.07);
  steer.add(front);
  steer.add(
    mesh(
      geo("courier-trike:fork", (m) => {
        m.cyl(0.03, 0.03, 0.42, V.metal, [0, 0.5, 0], [0, 0, 0], 6);
        m.cyl(0.03, 0.03, 0.56, V.metal, [0, 0.82, -0.05], [0, 0, Math.PI / 2], 6);
        // the bell
        m.ball(0.07, V.lamp, [0.16, 0.9, -0.05], [1, 0.8, 1]);
      }),
    ),
  );
  rig.axles.push({ g: front, r: 0.3 * PLAYER_SCALE });
  b.add(steer);
  rig.steer = steer;
  const rider = person("rider", 0, "ride", COURIER_LOOK);
  rider.g.position.set(0, 0.76, 0.0);
  b.add(rider.g);
  rig.sockets.seat = rider.g;
  rig.pedals.push(...rider.legs);
  const basket = group("basket", 0, 0, -0.78);
  b.add(basket);
  rig.sockets.basket = basket;
  rig.root.scale.setScalar(PLAYER_SCALE);
  return rig;
}

/** Fills the basket with one small wrapped parcel per active delivery, each tinted with the destination building's wall color. */
export function fillBasket(basket: Group, colors: readonly string[]): void {
  for (const c of [...basket.children]) basket.remove(c);
  colors.slice(0, 4).forEach((color, i) => {
    const key = `parcel:${color}`;
    const m: Mesh = mesh(
      geo(key, (mm: Mesher) => {
        mm.box(0.3, 0.26, 0.26, "#" + new Color(color).getHexString(), [0, 0, 0], [0, 0, 0], 0.05);
        mm.box(0.32, 0.275, 0.05, V.bodies[0], [0, 0, 0], [0, 0, 0], 0.01);
        mm.box(0.05, 0.275, 0.28, V.bodies[0], [0, 0, 0], [0, 0, 0], 0.01);
      }),
    );
    m.position.set(i % 2 === 0 ? -0.18 : 0.18, i > 1 ? 1.04 : 0.78, i < 2 ? -0.12 : 0.12);
    m.rotation.y = i * 0.5 - 0.3;
    basket.add(m);
  });
}
