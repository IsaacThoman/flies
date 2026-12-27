// A deep kitchen windowsill in late morning light. Everything the fly can
// stand on, bump into or eat is here, in millimetres; a fruit fly is about
// 2.5 mm long. The sill's middle is the origin, its top is y = 0, the window
// stands along its back edge (toward -z) and the kitchen lies toward +z.

import { TASTES } from "./tastes.ts";
import type { FoodPatch } from "./pantry.ts";
import type { Solid } from "./shapes.ts";
import { World } from "./world.ts";
import type { Place } from "./world.ts";

/** The sill's half-sizes: 640 mm along the window, 250 mm from the glass to its front edge. */
export const SILL = { hx: 320, hz: 125 };

/**
 * The window: a painted timber casement of two sashes, each two panes wide
 * and two high. The glass stands on the sill's back edge (`glass`), above a
 * bottom rail whose top is a ledge at its foot; the jambs, the mullion where
 * the sashes meet and the glazing bars stand proud of the glass on the room
 * side. `wall` is where the room's wall face is: the sill's rounded front
 * edge stands out past it.
 */
export const WINDOW = {
  glass: -SILL.hz,
  head: 560,
  /** The wall continues above the opening to the kitchen ceiling. */
  ceiling: 1350,
  rail: { top: 34, depth: 22 },
  jamb: { width: 26, depth: 24 },
  mullion: { half: 16, depth: 16 },
  bar: { half: 6, depth: 10, at: [-160, 160] as readonly number[] },
  /** The glazing bar across each sash, above the fly's ceiling. */
  transom: { y: 300, half: 6 },
  wall: SILL.hz - 20,
};

const { glass, ceiling, rail, jamb, mullion, bar } = WINDOW;

/** The window's sashes and the wall it is set in, as the fly (and the camera) meets them. */
const WINDOW_SOLIDS: Solid[] = [
  // The glass, and the wall either side of the opening (its reveals), stand off the sill's edges: walls to the fly, and nowhere for the camera to stand.
  { name: "glass", footprint: { kind: "box", x: 0, z: glass - 25, hx: SILL.hx + 20, hz: 25, angle: 0 }, top: { kind: "flat", y: ceiling } },
  { name: "wall", footprint: { kind: "box", x: SILL.hx + 690, z: (WINDOW.wall - 420) / 2, hx: 690, hz: (WINDOW.wall + 420) / 2, angle: 0 }, top: { kind: "flat", y: ceiling } },
  { name: "wall", footprint: { kind: "box", x: -SILL.hx - 690, z: (WINDOW.wall - 420) / 2, hx: 690, hz: (WINDOW.wall + 420) / 2, angle: 0 }, top: { kind: "flat", y: ceiling } },
  // The bottom rail: a ledge at the foot of the glass, too tall to step up onto, for a fly that flies there.
  { name: "rail", footprint: { kind: "box", x: 0, z: glass + rail.depth / 2, hx: SILL.hx, hz: rail.depth / 2, angle: 0 }, top: { kind: "flat", y: rail.top } },
  { name: "jamb", footprint: { kind: "box", x: -SILL.hx + jamb.width / 2, z: glass + jamb.depth / 2, hx: jamb.width / 2, hz: jamb.depth / 2, angle: 0 }, top: { kind: "flat", y: ceiling } },
  { name: "jamb", footprint: { kind: "box", x: SILL.hx - jamb.width / 2, z: glass + jamb.depth / 2, hx: jamb.width / 2, hz: jamb.depth / 2, angle: 0 }, top: { kind: "flat", y: ceiling } },
  { name: "mullion", footprint: { kind: "box", x: 0, z: glass + mullion.depth / 2, hx: mullion.half, hz: mullion.depth / 2, angle: 0 }, top: { kind: "flat", y: ceiling } },
  ...bar.at.map((x): Solid => ({ name: "bar", footprint: { kind: "box", x, z: glass + bar.depth / 2, hx: bar.half, hz: bar.depth / 2, angle: 0 }, top: { kind: "flat", y: ceiling } })),
];

/** A wheel-thrown pot with a wider rolled rim. The space under the rim and the leaves is open. */
export const SUCCULENT_POT = { x: -194, z: -25, r: 46, lip: 54, shoulder: 66, rim: 82, soil: 75, saucer: 68, well: 1.6 };
const pot = SUCCULENT_POT;

const leaves = 21;
/**
 * New leaves in a golden-angle spiral grow more upright. Stacking short
 * ovals leaves room to fly underneath the blades that overhang the pot.
 */
export const ROSETTE = Array.from({ length: leaves }, (_, i) => {
  const angle = i * Math.PI * (3 - Math.sqrt(5)) - 0.05;
  const young = i / (leaves - 1);
  const length = (71 - young ** 1.3 * 65) * (1 + 0.07 * Math.sin(i * 19.7));
  const width = 5.5 + 14.5 * (1 - young) ** 0.72;
  const root = pot.rim - 4 + i * 0.79 + Math.sin(angle - 1.4) * 2;
  const lift = 12 + Math.sin(young * Math.PI * 0.59) * 30 + Math.sin(3.4 * i) * 2;
  const steps = 9;
  const height = lift * (0.34 + 0.075 * young);
  // Arch the eighth leaf a little higher where it crosses the third leaf's
  // sloping tip, leaving room for the fly to walk out from underneath.
  const level = (n: number) => root + (n / steps) * (lift - height) + (i === 7 && n === 5 ? 0.25 : 0);
  const layers = Array.from({ length: steps }, (_, j) => {
    const t = (j + 1) / steps;
    const along = (0.13 + t * 0.605) * length;
    const size = Math.sqrt(1 - (1 - 1.39 * t) ** 2);
    const footprint = {
      kind: "ellipse", x: pot.x + Math.cos(angle) * along, z: pot.z - Math.sin(angle) * along,
      rx: (length * 0.27 + 2.2) * size, rz: width * size, angle,
    } as const;
    const base = level(j + 1);
    const top = j === steps - 1 ? { kind: "dome", base, height, power: 0.7 + young * 0.18 } as const : { kind: "flat", y: base } as const;
    return { name: "succulent", footprint, top, bottom: level(j) };
  });
  return { layers, angle, length, width, young, lift };
});

/** A wind-up clock with a red enamel case, two bells and a little brass hammer. */
export const ALARM_CLOCK = {
  x: 182, z: -61, r: 46, y: 56, depth: 34, bezel: 4, segments: 96,
  bells: { x: 22, r: 15, base: 103 }, hammer: { r: 3.5, base: 109 },
  feet: { x: 27, r: 4.2 },
};

/**
 * A drum on its side. Each facet across the top is a ramp between the
 * very same two vertices as the enamel. The bottom of each strip leaves
 * room for a fly to walk under the case, between its feet.
 */
function clockSolids(): Solid[] {
  const { x, z, r, y, depth, bezel, segments, bells, hammer, feet } = ALARM_CLOCK;
  const out: Solid[] = [];
  const curve = (u: number) => Math.sqrt(Math.max(0, r * r - u * u));
  let left = -r;
  for (let i = 1; i <= segments / 2; i++) {
    const right = -r * Math.cos((2 * Math.PI * i) / segments);
    const a = curve(left), b = curve(right);
    // Overlap the seams by a micron. Footprint boundaries are open.
    out.push({
      name: "clock",
      footprint: { kind: "box", x: x + (left + right) * 0.5, z: z + bezel / 2, hx: (right - left) * 0.5 + 0.001, hz: (depth + bezel) / 2, angle: 0 },
      bottom: y - Math.max(a, b), top: { kind: "ramp", low: y + a, high: y + b },
    });
    left = right;
  }
  for (const side of [-1, 1]) {
    out.push(
      { name: "clock foot", footprint: { kind: "circle", x: x + side * feet.x, z, r: feet.r }, top: { kind: "flat", y: y - curve(feet.x + feet.r) } },
      { name: "bell post", footprint: { kind: "circle", x: x + side * bells.x, z, r: 1.8 }, bottom: y, top: { kind: "flat", y: bells.base } },
      { name: "bell", footprint: { kind: "circle", x: x + side * bells.x, z, r: bells.r }, bottom: bells.base, top: { kind: "dome", base: bells.base, height: bells.r, power: 0.5 } },
    );
  }
  out.push(
    { name: "hammer post", footprint: { kind: "circle", x, z, r: 1.3 }, bottom: y, top: { kind: "flat", y: hammer.base } },
    { name: "hammer", footprint: { kind: "circle", x, z, r: hammer.r }, bottom: hammer.base - 2, top: { kind: "dome", base: hammer.base, height: hammer.r, power: 0.5 } },
  );
  return out;
}

export const PEACH_PLATE = { x: 82, z: 53, r: 59, well: 2, rim: 5.5, lip: 0.92 };
export const SILL_PEACH = { x: PEACH_PLATE.x - 7, z: PEACH_PLATE.z - 4, rx: 33, rz: 30, angle: -0.48, cut: 28, curvature: 0.94 };
const peach = SILL_PEACH;
export const PEACH_STONE = { x: peach.x, z: peach.z, rx: 8.4, rz: 12.5, angle: peach.angle };

const bands = 32;
/**
 * The peach flattens where it rests on the plate. In the world the widest
 * band comes first so the cut face is a single surface for tasting.
 */
export const SILL_PEACH_BANDS = Array.from({ length: bands }, (_, i) => {
  const t = (i + 1) / bands;
  const scale = Math.sqrt(1 - (1 - t) ** 2 * peach.curvature);
  const bottom = PEACH_PLATE.well + ((peach.cut - PEACH_PLATE.well) * i) / bands;
  return { scale, bottom };
});

/** The last slice of banana at the edge of the plate. */
export const BANANA_SLICE = { x: PEACH_PLATE.x + 31, z: PEACH_PLATE.z + 14, rx: 9.5, rz: 10.5, angle: 0.2 };

/** Small finds from the beach kept together in the corner by the flowerpot. */
export const PEBBLES = [
  { name: "pebble", x: -113, z: -85, rx: 11, rz: 7.5, angle: 0.25, height: 6 },
  { name: "sea glass", x: -100, z: -71, rx: 7, rz: 5, angle: -0.4, height: 3.5 },
  { name: "shell", x: -88, z: -89, rx: 9, rz: 7, angle: 0.7, height: 7 },
];

export const SILL_SOLIDS: readonly Solid[] = [
  ...WINDOW_SOLIDS,
  { name: "saucer", footprint: { kind: "circle", x: pot.x, z: pot.z, r: pot.saucer }, top: { kind: "dish", well: pot.well, rim: 7, inner: 0.8, lip: 0.91 } },
  { name: "pot", footprint: { kind: "circle", x: pot.x, z: pot.z, r: pot.r }, top: { kind: "flat", y: pot.shoulder } },
  { name: "pot rim", footprint: { kind: "circle", x: pot.x, z: pot.z, r: pot.lip }, bottom: pot.shoulder, top: { kind: "dish", well: pot.soil, rim: pot.rim, inner: 0.81, lip: 0.94 } },
  { name: "stem", footprint: { kind: "circle", x: pot.x, z: pot.z, r: 14 }, bottom: pot.soil, top: { kind: "dome", base: 94, height: 14, power: 0.6 } },
  ...ROSETTE.flatMap((leaf) => leaf.layers),
  ...clockSolids(),
  ...PEBBLES.map((p): Solid => ({ name: p.name, footprint: { kind: "ellipse", x: p.x, z: p.z, rx: p.rx, rz: p.rz, angle: p.angle }, top: { kind: "dome", base: 0, height: p.height, power: 0.85 } })),
  { name: "plate", footprint: { kind: "circle", x: PEACH_PLATE.x, z: PEACH_PLATE.z, r: PEACH_PLATE.r }, top: { kind: "dish", well: PEACH_PLATE.well, rim: PEACH_PLATE.rim, inner: 0.77, lip: PEACH_PLATE.lip } },
  ...SILL_PEACH_BANDS.toReversed().map(({ scale, bottom }): Solid => ({
    name: "peach half", bottom,
    footprint: { kind: "ellipse", x: peach.x, z: peach.z, rx: peach.rx * scale, rz: peach.rz * scale, angle: peach.angle },
    top: { kind: "flat", y: peach.cut },
  })),
  { name: "stone", footprint: { kind: "ellipse", ...PEACH_STONE }, bottom: peach.cut, top: { kind: "dome", base: peach.cut, height: 6.4, power: 0.75 } },
  { name: "banana", footprint: { kind: "ellipse", ...BANANA_SLICE }, bottom: PEACH_PLATE.well, top: { kind: "dome", base: PEACH_PLATE.well, height: 4.8, power: 0.4 } },
  // Toast crumbs are boulders at fly scale, low and round enough to climb.
  { name: "crumb", footprint: { kind: "ellipse", x: -39, z: 51, rx: 2.7, rz: 2.3, angle: 0.3 }, top: { kind: "dome", base: 0, height: 1.85, power: 1 } },
  { name: "crumb", footprint: { kind: "ellipse", x: -32, z: 46, rx: 1.6, rz: 1.3, angle: -0.4 }, top: { kind: "dome", base: 0, height: 1.1, power: 1 } },
  { name: "crumb", footprint: { kind: "ellipse", x: -48, z: 48, rx: 1.4, rz: 1.1, angle: 0.8 }, top: { kind: "dome", base: 0, height: 0.85, power: 1 } },
  // A little water spilt watering the succulent.
  { name: "drop", footprint: { kind: "circle", x: -141, z: 40, r: 3.6 }, top: { kind: "dome", base: 0, height: 2.6, power: 0.5 } },
  { name: "drop", footprint: { kind: "circle", x: -132, z: 48, r: 2.4 }, top: { kind: "dome", base: 0, height: 1.8, power: 0.5 } },
  { name: "drop", footprint: { kind: "circle", x: -125, z: 45, r: 1.2 }, top: { kind: "dome", base: 0, height: 0.9, power: 0.5 } },
];

/** Keep the room's patch ids in order. The small spills remain after breakfast has been cleared away. */
export const SILL_PATCHES: readonly FoodPatch[] = [
  { name: "banana", x: BANANA_SLICE.x - 3, z: BANANA_SLICE.z - 1, r: 6, ...TASTES.banana },
  { name: "peach juice", x: peach.x + 16, z: peach.z + 8, r: 8, ...TASTES.peach },
  { name: "plum juice", x: -38, z: 63, r: 5, ...TASTES.plum },
  { name: "honey", x: 213, z: 46, r: 4.5, ...TASTES.honey },
  { name: "orange juice", x: 167, z: 1, r: 8, ...TASTES.orangeJuice, pool: true },
  // The rim and the leaves also cover this spot. Water belongs on the saucer.
  { name: "water", x: pot.x + 50, z: pot.z + 6, y: pot.well, r: 3.2, ...TASTES.water, pool: true },
  { name: "spilt sugar", x: 10, z: 46, r: 4, ...TASTES.sugar },
];

/** In the light between two panes, with room to turn and walk on the paint. */
export const SILL_START = { x: -4, z: 18, yaw: 1.2 };

/** Things too thin to feel underfoot, in millimetres. */
export const SILL_DECOR = {
  towel: { x: 256, z: 67, width: 91, hang: 64 },
  ring: { x: 190, z: 20, r: 30 },
  crumbs: [
    { x: -39, z: 51, r: 13, count: 25 },
    { x: -13, z: 22, r: 4, count: 6 },
    { x: 7, z: 12, r: 4, count: 5 },
  ],
};

export const WINDOWSILL: Place = { floor: { kind: "rect", hx: SILL.hx, hz: SILL.hz }, solids: SILL_SOLIDS, patches: SILL_PATCHES, start: SILL_START, ceiling: 260 };

export function createWindowsill(): World {
  return new World(WINDOWSILL);
}
