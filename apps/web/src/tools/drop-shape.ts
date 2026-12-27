// The glossy surface and the rings on it must shrink together. Radii and
// the height of the centre are fractions of the original taste radius.
import type { FoodKind } from "@fly/world";

type Shape = { x: number; y: number; z: number; lift: number };
export const BANANA_TILT = -0.16;
export const DROP_SHAPE = {
  honey:  { x: 1, y: 0.38, z: 1, lift: 0 },
  water:  { x: 1, y: 0.50, z: 1, lift: 0 },
  coffee: { x: 1, y: 0.42, z: 1, lift: 0 },
  jam:    { x: 1, y: 0.46, z: 0.8, lift: 0 },
  berry:  { x: 0.7, y: 0.49, z: 0.7, lift: 0.45 },
  banana: { x: 0.9, y: 0.306, z: 0.711, lift: 0.35 },
} as const;

const profiles: Partial<Record<FoodKind, Shape>> = DROP_SHAPE;
export const dropShape = (kind: FoodKind) => profiles[kind];
export const dropScale = (amount: number) => 0.35 + 0.65 * Math.cbrt(amount);
export const dropSpin = (id: number) => id * 1.7;
