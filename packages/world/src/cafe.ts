// All heights are above the marble. The wells of the two drinks are their
// liquid surfaces, so a fly can land inside either rim.
import type { FoodPatch } from "./pantry.ts";
import type { Solid } from "./shapes.ts";
import { TASTES } from "./tastes.ts";
import type { Place } from "./world.ts";

export const CAFE_RADIUS = 330;
export const CAFE_SAUCER = {
  name: "saucer",
  footprint: { kind: "circle", x: -82, z: -19, r: 65 },
  bottom: 2.8,
  top: { kind: "dish", well: 4.8, rim: 7.9, inner: 0.55, lip: 0.95 },
} as const satisfies Solid;
export const CAFE_SAUCER_FOOT = {
  name: "saucer foot",
  footprint: { ...CAFE_SAUCER.footprint, r: 42 },
  top: { kind: "flat", y: CAFE_SAUCER.bottom },
} as const satisfies Solid;
export const CAFE_CUP = {
  name: "espresso cup",
  footprint: { ...CAFE_SAUCER.footprint, r: 33 },
  bottom: 13.2,
  top: { kind: "dish", well: 17.6, rim: 56, inner: 0.745, lip: 0.966 },
} as const satisfies Solid;
// The cup rolls under to a small foot. A dish alone would close off the
// space between it and the saucer. The underside is within 0.4 mm of each
// short slice, including where it turns upward.
export const CAFE_FOOT: readonly (readonly [radius: number, height: number])[] = [
  [24, CAFE_SAUCER.top.well], [24, 6.4], [27, 6.9], [28.9, 7.6], [30.2, 8.4],
  [31.2, 9.2], [31.9, 10], [32.4, 10.8], [32.7, 11.6], [32.9, 12.4], [CAFE_CUP.footprint.r, CAFE_CUP.bottom],
];
const foot = CAFE_FOOT.slice(1).map(([r, y], i): Solid => ({
  name: "cup foot",
  footprint: { ...CAFE_CUP.footprint, r },
  bottom: i === 0 ? CAFE_SAUCER.top.well : (CAFE_FOOT[i][1] + y) / 2,
  top: { kind: "flat", y: CAFE_CUP.bottom },
}));
export const CAFE_GLASS = {
  name: "tumbler",
  footprint: { kind: "circle", x: 92, z: -89, r: 35 },
  top: { kind: "dish", well: 36, rim: 98, inner: 0.895, lip: 0.966 },
} as const satisfies Solid;
export const CAFE_PACKET = {
  name: "sugar packet",
  footprint: { kind: "box", x: 50, z: 44, hx: 34, hz: 16, angle: -0.42 },
  top: { kind: "vault", base: 0.17, height: 1.04, power: 1 },
} as const satisfies Solid;

// A ribbon of porcelain folded into a loop to the left of the cup. The two
// bends share centres. Slice only those bends, bounding the error at each
// end of a slice by half its change in height.
export const CAFE_HANDLE = { root: 31, bend: 46, low: 26, high: 39, inner: 5, outer: 11, halfWidth: 4 };
function handle(): Solid[] {
  const { x, z } = CAFE_CUP.footprint;
  const { root, bend, low, high, inner, outer, halfWidth } = CAFE_HANDLE;
  const pieces: Solid[] = [];
  function band(a: number, b: number, bottom: number, y: number) {
    pieces.push({
      name: "cup handle", bottom, top: { kind: "flat", y },
      footprint: { kind: "box", x: x - (a + b) / 2, z, hx: (b - a) / 2 + 0.00001, hz: halfWidth, angle: 0 },
    });
  }
  band(root, bend, low - outer, low - inner);
  band(root, bend, high + inner, high + outer);
  const arc = (r: number, dx: number) => Math.sqrt(Math.max(0, r * r - dx * dx));
  const outerAtInner = arc(outer, inner);
  let from = 0;
  for (let i = 1; i <= 7; i++) {
    const to = arc(inner, inner * (1 - i / 7));
    const inside = (arc(inner, from) + arc(inner, to)) / 2;
    const outside = (arc(outer, from) + arc(outer, to)) / 2;
    band(bend + from, bend + to, low - outside, low - inside);
    band(bend + from, bend + to, high + inside, high + outside);
    from = to;
  }
  for (let i = 1; i <= 13; i++) {
    const to = arc(outer, outerAtInner * (1 - i / 13));
    const outside = (arc(outer, from) + arc(outer, to)) / 2;
    band(bend + from, bend + to, low - outside, high + outside);
    from = to;
  }
  return pieces;
}

// The grains and drops are below a fly's step height. Both can be reached
// on foot from the bare strip between them.
export const CAFE_SUGAR = [
  { x: 4.1, z: 26.8, r: 1.95 }, { x: 7.6, z: 28.7, r: 0.52 },
  { x: 10.1, z: 25.1, r: 1.15 }, { x: 13.9, z: 28.1, r: 1.8 },
  { x: 17.2, z: 24.6, r: 1.16 }, { x: 14.8, z: 32.7, r: 1.3 },
];
export const CAFE_DROPS = [
  { x: -4.2, z: 26.5, r: 2 }, { x: -6.8, z: 24.8, r: 0.48 }, { x: -9.7, z: 24, r: 0.78 },
];
const patches: FoodPatch[] = [
  ...CAFE_SUGAR.map((p) => ({ name: "spilt sugar", ...p, ...TASTES.sugar })),
  ...CAFE_DROPS.map((p) => ({ name: "espresso", ...p, ...TASTES.espresso })),
  { name: "espresso", x: CAFE_CUP.footprint.x, z: CAFE_CUP.footprint.z, r: CAFE_CUP.footprint.r * CAFE_CUP.top.inner, pool: true, ...TASTES.espresso },
  { name: "water", x: CAFE_GLASS.footprint.x, z: CAFE_GLASS.footprint.z, r: CAFE_GLASS.footprint.r * CAFE_GLASS.top.inner, pool: true, ...TASTES.water },
];

export const CAFE: Place = {
  floor: { kind: "circle", r: CAFE_RADIUS },
  solids: [CAFE_SAUCER, CAFE_CUP, CAFE_GLASS, CAFE_PACKET, CAFE_SAUCER_FOOT, ...foot, ...handle()],
  patches,
  start: { x: 0, z: 28, y: 0, yaw: 1.48 },
  ceiling: 260,
};
