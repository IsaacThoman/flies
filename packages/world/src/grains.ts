// Loose sugar is a body-scale approximation. The room owns the amount of
// a drop. Which grains have dissolved or slid where is local to the table.

import type { Food, Pantry } from "./pantry.ts";
import type { Vec3 } from "./shapes.ts";
import { TOUCH, createSurface } from "./world.ts";
import type { RayHit, World } from "./world.ts";

export const GRAIN_COUNT = 20;
/** Even a sustained puff leaves the food within the room's bite allowance. */
const MAX_SLIDE = 1.35;
const DRAG = 12;

export type Grain = {
  /** Offset from the drop, and the height of the support at this offset, mm. */
  dx: number; dz: number; y: number;
  size: number; lift: number; rotation: number;
  amount: number; wet: number;
  /** Current dimensions after dissolving, shared by contact and drawing. */
  radius: number; height: number;
  vx: number; vz: number;
};

export type GrainPile = {
  grains: Grain[];
  solid: number;
  /** A bound for quick rejection. The drop's original radius stays on the wire. */
  reach: number;
  moving: boolean;
  /** The view can leave a stationary pile in its instance buffer for many frames. */
  version: number;
};

export type GrainPoint = Vec3 & { index: number; radius: number };
export const createGrainPoint = (): GrainPoint => ({ x: 0, y: 0, z: 0, index: -1, radius: 0 });

/** The same golden-angle spiral in the air and at rest, turned differently for each drop. */
export function createGrains(r: number, spin = 0): Grain[] {
  const grains: Grain[] = [];
  for (let i = 0; i < GRAIN_COUNT; i++) {
    const angle = i * 2.399963 - spin;
    const size = r * (0.155 + 0.065 * Math.sin(i * 7.6));
    const lift = size * (0.75 + 0.13 * Math.sin(i * 4.3));
    const d = Math.sqrt(i / (GRAIN_COUNT - 1)) * (r - size);
    grains.push({
      dx: d * Math.cos(angle), dz: d * Math.sin(angle), y: 0,
      size, lift, rotation: spin + i * 1.37, amount: 1, wet: 0,
      radius: size, height: lift, vx: 0, vz: 0,
    });
  }
  return grains;
}

const surface = createSurface();
const origin: Vec3 = { x: 0, y: 0, z: 0 };
const dir: Vec3 = { x: 0, y: 0, z: 0 };
const hit: RayHit = { point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 }, solid: -1, t: 0 };

function slide(world: World, food: Food, solid: number, g: Grain, dx: number, dz: number) {
  const x = food.x + dx, z = food.z + dz;
  const length = Math.sqrt((dx - g.dx) ** 2 + (dz - g.dz) ** 2);
  // Allow a continuous slope, but neither a ledge nor the inside of a wall.
  world.surface(x, z, surface, g.y + length * 2.2);
  if (!surface.onTable || surface.solid !== solid || surface.underside - surface.y < g.height * 1.44 ||
      Math.abs(surface.y - g.y) > length * 2.2 + TOUCH) return false;
  if (length > 0 && world.solids.length) {
    // A thin upright can be missed by both endpoints.
    origin.x = food.x + g.dx;
    origin.y = g.y + TOUCH;
    origin.z = food.z + g.dz;
    const distance = Math.sqrt(length * length + (surface.y - g.y) ** 2);
    dir.x = (dx - g.dx) / distance;
    dir.y = (surface.y - g.y) / distance;
    dir.z = (dz - g.dz) / distance;
    if (world.raycast(origin, dir, hit, distance, g.height * 1.44) && hit.solid !== solid) return false;
  }
  g.dx = dx;
  g.dz = dz;
  g.y = surface.y;
  return true;
}

/** Fit a new drop to its support, including one beside a rim or under a shelf. */
export function settleGrains(world: World, food: Food): Food {
  if (food.kind !== "sugar" && food.kind !== "laced") return food;
  const solid = world.surface(food.x, food.z, surface, food.y).solid;
  const grains = createGrains(food.r, food.id * 1.7);
  for (let i = 0; i < grains.length; i++) {
    const g = grains[i];
    const dx = g.dx, dz = g.dz;
    g.dx = g.dz = 0;
    g.y = food.y;
    for (let k = 1; k > 0.01; k *= 0.5) {
      if (slide(world, food, solid, g, dx * k, dz * k)) break;
    }
  }
  food.pile = { grains, solid, reach: food.r, moving: false, version: 0 };
  if (food.amount < 1) setFoodAmount(food, food.amount);
  return food;
}

/** The nearest surviving centre in the horizontal plane. The caller owns the result. */
export function nearestGrain(food: Food, x: number, z: number, out: GrainPoint): Grain | null {
  const grains = food.pile?.grains;
  if (!grains) return null;
  let best = Infinity, index = -1;
  for (let i = 0; i < grains.length; i++) {
    const g = grains[i];
    if (g.amount <= 0) continue;
    const dx = food.x + g.dx - x, dz = food.z + g.dz - z;
    const d = dx * dx + dz * dz;
    if (d < best) {
      best = d;
      index = i;
    }
  }
  if (index < 0) return null;
  const g = grains[index];
  out.x = food.x + g.dx;
  out.z = food.z + g.dz;
  out.y = g.y;
  out.radius = g.radius;
  out.index = index;
  return g;
}

export function touchesGrain(pile: GrainPile, dx: number, dz: number, reach: number) {
  for (let i = 0; i < pile.grains.length; i++) {
    const g = pile.grains[i];
    if (g.amount > 0 && (dx - g.dx) ** 2 + (dz - g.dz) ** 2 <= (reach + g.radius) ** 2) return true;
  }
  return false;
}

function dissolve(g: Grain, amount: number) {
  g.amount = amount;
  g.wet = 1 - amount;
  const scale = Math.cbrt(amount);
  g.radius = g.size * scale;
  g.height = g.lift * scale * (1 - 0.32 * g.wet);
  if (!amount) g.vx = g.vz = 0;
}

const target = createGrainPoint();

/** A local bite has a mouth position. A room correction only has a total. */
export function setFoodAmount(food: Food, amount: number, x = food.x, z = food.z) {
  const pile = food.pile;
  if (!pile) {
    food.amount = amount;
    return;
  }
  const grains = pile.grains;
  let left = 0;
  for (let i = 0; i < grains.length; i++) left += grains[i].amount;
  let delta = left - amount * grains.length;
  if (amount === 0 || amount === 1) {
    for (let i = 0; i < grains.length; i++) dissolve(grains[i], amount);
  } else if (delta < 0) {
    // A rejected bite fills partial crystals before reviving any that vanished.
    for (let pass = 0; pass < 2 && delta < 0; pass++) {
      for (let i = grains.length - 1; i >= 0 && delta < 0; i--) {
        const g = grains[i];
        if (g.amount === 1 || (!pass && !g.amount)) continue;
        const fill = Math.min(-delta, 1 - g.amount);
        dissolve(g, g.amount + fill);
        delta += fill;
      }
    }
  } else {
    while (delta > 0) {
      const g = nearestGrain(food, x, z, target);
      if (!g) break;
      const take = Math.min(delta, g.amount);
      // A last bit of round-off isn't another speck to turn back for.
      dissolve(g, g.amount - take < 1e-12 ? 0 : g.amount - take);
      delta -= take;
    }
  }
  left = 0;
  for (let i = 0; i < grains.length; i++) left += grains[i].amount;
  food.amount = left / grains.length;
  pile.version++;
}

/**
 * A kick of velocity (mm/s) on the origin's support. A downward puff or
 * pressure directly on the spot (zero horizontal direction) pushes outwards.
 * All hands and feet contribute before the pantry advances the slide once.
 */
export function scatterGrains(foods: readonly Food[], world: World, at: Vec3, dirX: number, dirZ: number, radius: number, impulse: number) {
  if (!(impulse > 0 && radius > 0)) return;
  let solid: number | undefined;
  const length = Math.sqrt(dirX * dirX + dirZ * dirZ);
  const forwardX = length ? dirX / length : 0, forwardZ = length ? dirZ / length : 0;
  for (let i = 0; i < foods.length; i++) {
    const f = foods[i], pile = f.pile;
    if (!pile || !f.amount) continue;
    const dx = f.x - at.x, dz = f.z - at.z;
    if (dx * dx + dz * dz > (pile.reach + radius) ** 2) continue;
    solid ??= world.surface(at.x, at.z, surface, at.y).solid;
    if (solid !== pile.solid) continue;
    for (let j = 0; j < pile.grains.length; j++) {
      const g = pile.grains[j];
      if (!g.amount) continue;
      const x = dx + g.dx, z = dz + g.dz;
      const d2 = x * x + z * z;
      if (d2 >= radius * radius) continue;
      // The smaller, drier specks come loose first.
      const kick = impulse * (1 - d2 / (radius * radius)) * (1.5 - 4 * g.size) * (1 - 0.85 * g.wet);
      if (length) {
        // Glancing contact deflects a grain away from the path of a foot or brush.
        const side = 0.6 * (x * forwardZ - z * forwardX) / radius;
        g.vx += kick * (forwardX + side * forwardZ);
        g.vz += kick * (forwardZ - side * forwardX);
      } else {
        const d = Math.sqrt(d2);
        g.vx += kick * (d ? x / d : Math.cos(g.rotation));
        g.vz += kick * (d ? z / d : Math.sin(g.rotation));
      }
      pile.moving = true;
    }
  }
}

export function stepGrains(world: World, food: Food, pile: GrainPile, dt: number) {
  const decay = Math.exp(-DRAG * dt);
  const travel = (1 - decay) / DRAG;
  pile.moving = false;
  for (let i = 0; i < pile.grains.length; i++) {
    const g = pile.grains[i];
    if (!g.vx && !g.vz) continue;
    const dx = g.dx + travel * g.vx, dz = g.dz + travel * g.vz;
    // Leave room for a predicted bite to be restored at the new position.
    const r = Math.sqrt(dx * dx + dz * dz) + g.size;
    if (r > food.r + MAX_SLIDE || !slide(world, food, pile.solid, g, dx, dz)) {
      g.vx = g.vz = 0;
      continue;
    }
    pile.reach = Math.max(pile.reach, r);
    g.vx *= decay;
    g.vz *= decay;
    if (g.vx * g.vx + g.vz * g.vz < 0.0001) g.vx = g.vz = 0;
    else pile.moving = true;
  }
  pile.version++;
}

/** Extra height under a foot, approximating each faceted top by its rounded envelope. */
export function grainHeightAt(pantry: Pantry, x: number, z: number, surfaceY: number): number {
  let height = 0;
  for (let i = 0; i < pantry.foods.length; i++) {
    const f = pantry.foods[i], pile = f.pile;
    if (!pile || (x - f.x) ** 2 + (z - f.z) ** 2 > pile.reach ** 2) continue;
    const support = pantry.world.surface(x, z, surface, surfaceY);
    if (support.solid !== pile.solid || Math.abs(support.y - surfaceY) > TOUCH) continue;
    for (let j = 0; j < pile.grains.length; j++) {
      const g = pile.grains[j];
      if (!g.amount) continue;
      const d2 = (x - f.x - g.dx) ** 2 + (z - f.z - g.dz) ** 2;
      if (d2 < g.radius ** 2) height = Math.max(height, g.y - surfaceY + g.height * (0.44 + Math.sqrt(1 - d2 / (g.radius ** 2))));
    }
  }
  return height;
}
