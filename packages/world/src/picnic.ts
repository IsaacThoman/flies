// The garden table: a round enamel café table by a lake. Everything the
// fly can stand on, bump into or eat is here, in millimetres. A fruit fly
// is about 2.5 mm long. The tabletop is at y = 0 with the origin at its
// centre, and the lake lies toward -z.

import { TASTES } from "./tastes.ts";
import type { FoodPatch } from "./pantry.ts";
import type { Solid } from "./shapes.ts";
import { World } from "./world.ts";
import type { Place } from "./world.ts";

export const TABLE_RADIUS = 320;
const glass = { x: -112, z: -64, r: 34 };

/** What each solid is, for the scene builder to draw it: the names below. */
export const PICNIC_OBJECTS: readonly Solid[] = [
  // A tumbler filled to its lip. Lemonade has run over into the shallow
  // moat between the foot of the glass and the saucer's walkable rim.
  { name: "saucer", footprint: { kind: "circle", ...glass, r: 62 }, top: { kind: "dish", well: 0.8, rim: 4, inner: 0.72, lip: 0.88 } },
  { name: "lemonade", footprint: { kind: "circle", ...glass }, top: { kind: "flat", y: 112 } },
  { name: "jam", footprint: { kind: "circle", x: 181, z: -83, r: 24 }, top: { kind: "flat", y: 42 } },
  // A whole strawberry lying on its side, its foot spreading onto the cloth so a fly can walk up and over it, and a half one, cut face up.
  { name: "strawberry", footprint: { kind: "ellipse", x: 18, z: 52, rx: 21, rz: 27, angle: -1.04 }, top: { kind: "dome", base: 0, height: 22, power: 1.04 } },
  { name: "strawberry half", footprint: { kind: "ellipse", x: 64, z: 62, rx: 16, rz: 20, angle: -0.4 }, top: { kind: "dome", base: 0, height: 9, power: 1 } },
  // Two cherries.
  { name: "cherry", footprint: { kind: "circle", x: -89, z: 63, r: 11 }, bottom: 11, top: { kind: "dome", base: 11, height: 11, power: 0.5 } },
  { name: "cherry", footprint: { kind: "circle", x: -70, z: 78, r: 10.5 }, bottom: 10.5, top: { kind: "dome", base: 10.5, height: 10.5, power: 0.5 } },
  // A slice of orange lying flat.
  { name: "orange slice", footprint: { kind: "circle", x: -128, z: 54, r: 27 }, top: { kind: "flat", y: 7 } },
  // A green apple, a high round perch.
  { name: "apple", footprint: { kind: "circle", x: 162, z: -12, r: 31 }, bottom: 24, top: { kind: "dome", base: 24, height: 31, power: 0.5 } },
  // Sugar cubes: two side by side and one on top.
  { name: "sugar", footprint: { kind: "box", x: 118, z: 58, hx: 8, hz: 8, angle: 0.25 }, top: { kind: "flat", y: 16 } },
  { name: "sugar", footprint: { kind: "box", x: 134, z: 64, hx: 8, hz: 8, angle: 0.4 }, top: { kind: "flat", y: 16 } },
  { name: "sugar", footprint: { kind: "box", x: 126, z: 61, hx: 8, hz: 8, angle: 0.1 }, bottom: 16, top: { kind: "flat", y: 32 } },
  // Drops of dew: low enough to see over, too steep to walk onto.
  { name: "dew", footprint: { kind: "circle", x: -22, z: -36, r: 3.2 }, top: { kind: "dome", base: 0, height: 2.4, power: 0.5 } },
  { name: "dew", footprint: { kind: "circle", x: 36, z: -18, r: 2.4 }, top: { kind: "dome", base: 0, height: 1.8, power: 0.5 } },
  { name: "dew", footprint: { kind: "circle", x: -46, z: 12, r: 4 }, top: { kind: "dome", base: 0, height: 3, power: 0.5 } },
  { name: "dew", footprint: { kind: "circle", x: 22, z: 8, r: 2 }, top: { kind: "dome", base: 0, height: 1.5, power: 0.5 } },
  { name: "dew", footprint: { kind: "circle", x: -70, z: -12, r: 2.6 }, top: { kind: "dome", base: 0, height: 2, power: 0.5 } },
  { name: "dew", footprint: { kind: "circle", x: 58, z: -44, r: 3.4 }, top: { kind: "dome", base: 0, height: 2.6, power: 0.5 } },
  // Crumbs of a biscuit near where the fly starts: boulders at its scale, low and round enough to climb.
  { name: "crumb", footprint: { kind: "ellipse", x: -2, z: -33, rx: 3.2, rz: 2.4, angle: 0.4 }, top: { kind: "dome", base: 0, height: 1.9, power: 1 } },
  { name: "crumb", footprint: { kind: "ellipse", x: 6, z: -26, rx: 2.6, rz: 1.9, angle: 0.7 }, top: { kind: "dome", base: 0, height: 1.5, power: 1 } },
  { name: "crumb", footprint: { kind: "ellipse", x: 14, z: -31, rx: 1.8, rz: 1.5, angle: -0.3 }, top: { kind: "dome", base: 0, height: 1.1, power: 1 } },
  // Two lemon pips, fallen from the slice in the lemonade.
  { name: "pip", footprint: { kind: "ellipse", x: -46, z: -14, rx: 1.0, rz: 1.8, angle: 0.9 }, top: { kind: "dome", base: 0, height: 0.95, power: 1 } },
  { name: "pip", footprint: { kind: "ellipse", x: -40, z: -21, rx: 0.95, rz: 1.7, angle: -0.5 }, top: { kind: "dome", base: 0, height: 0.9, power: 1 } },
];

/** A quarter ellipse joins each fruit's flat foot to its widest point.
 * A tangential fly meets a step no wider than a fraction of a millimetre. */
export function picnicFruitCurve(s: Solid) {
  if (s.top.kind !== "dome" || !s.bottom || s.footprint.kind !== "circle") return [];
  const { r } = s.footprint;
  const foot = r * (s.name === "apple" ? 0.62 : 0.43);
  const count = Math.ceil((r - foot) / 0.4);
  const curve = [];
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    curve.push({ r: foot + (r - foot) * u, y: s.bottom * (1 - Math.sqrt(1 - u * u)) });
  }
  return curve;
}

/** Leave the space under the overhang walkable. Place each wall close to
 * the outer end of the curve above it so a fly cannot step into the skin. */
function underFruit(s: Solid): Solid[] {
  if (!s.bottom) return [];
  const curve = picnicFruitCurve(s);
  const { x, z } = s.footprint;
  const bands: Solid[] = [];
  for (let i = 1; i < curve.length; i++) {
    const r = curve[i].r - 0.08;
    bands.push({ name: s.name, footprint: { kind: "circle", x, z, r }, bottom: curve[i - 1].y, top: { kind: "flat", y: s.bottom + 0.1 } });
  }
  return bands;
}

export const SOLIDS: readonly Solid[] = [...PICNIC_OBJECTS, ...PICNIC_OBJECTS.flatMap(underFruit)];

/** The table's own food. Heights come from the surface under each. */
export const PATCHES: readonly FoodPatch[] = [
  { name: "honey", x: 30, z: -64, r: 7, ...TASTES.honey },
  { name: "jam", x: 72, z: -58, r: 6, ...TASTES.jam },
  { name: "strawberry juice", x: 64, z: 62, r: 9, ...TASTES.strawberry },
  // A bruise on top of the whole strawberry, for a fly that climbs it.
  { name: "strawberry juice", x: 18, z: 52, r: 4, ...TASTES.strawberry },
  // Lemonade pooled in the saucer's moat, on the side toward the middle of the table.
  { name: "lemonade", x: -77.3, z: -45.5, r: 5.2, ...TASTES.lemonade, pool: true },
  { name: "orange", x: -128, z: 54, r: 18, ...TASTES.orange },
  { name: "sugar", x: 126, z: 61, r: 8, ...TASTES.sugar },
  { name: "sugar", x: 112, z: 56, r: 5, ...TASTES.sugar },
  { name: "sugar", x: 140, z: 66, r: 5, ...TASTES.sugar },
  { name: "spilt sugar", x: 98, z: 40, r: 6, ...TASTES.sugar },
  // A few grains of sugar spilt near where the fly starts: something to find on a walk.
  { name: "spilt sugar", x: -36, z: -24, r: 4, ...TASTES.sugar },
  // The open surface inside the glass. Append it to keep the other patch IDs stable in a room.
  { name: "lemonade", ...glass, r: glass.r - 2, ...TASTES.lemonade, pool: true },
];

/** The breeze over the picnic, mm/s: toward +x and a little toward the lake. Bubbles drift on it, and the rain slants with it. */
export const BREEZE = { x: 38, z: -9 };

/** Where the fly first stands, and which way it faces. */
export const START = { x: -8, z: -8, yaw: 0.6 };

/** Flat things lying on the table that change nothing for the fly: they are drawn, not felt. */
export const DECOR = {
  napkin: { x: 24, z: 39, size: 180, angle: 0.18 },
  leaf: { x: -200, z: 0, length: 70, angle: -0.6 },
  /** Specks of biscuit no taller than half a millimetre, well under a step: where they lie, how far round, and how many. */
  crumbs: [
    { x: 4, z: -30, r: 14, count: 46 },
    { x: -40, z: 30, r: 10, count: 18 },
    { x: 46, z: 12, r: 9, count: 14 },
  ],
};

export const PICNIC: Place = { floor: { kind: "circle", r: TABLE_RADIUS }, solids: SOLIDS, patches: PATCHES, start: START, ceiling: 320 };

export function createPicnic(): World {
  return new World(PICNIC);
}
