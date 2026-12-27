// Placing a fly has no previous clear pose to fall back to as a step does.
// Check the surface first, then what the fly reaches at its chosen heading.

import { TOUCH, createSurface, topHeight } from "@fly/world";
import type { Vec3, World } from "@fly/world";
import { BODY_REACH, FEET_REACH, FLY_HEIGHT, FLY_LENGTH, MAX_SLOPE_COS, MIN_HEADROOM, STEP_UP } from "./motion.ts";

/** Where its feet would come down, if the surface and the air over it allow it. */
export function standingHeight(world: World, x: number, z: number, below?: number): number | null {
  const s = world.surface(x, z, createSurface(), below);
  return s.onTable && s.normal.y >= MAX_SLOPE_COS && s.underside - s.y >= MIN_HEADROOM ? s.y : null;
}

const REACH = [...BODY_REACH, ...FEET_REACH];
/** A point this close to a side (mm) still counts as touching it. */
const REACH_SLOP = 0.02;

/** At the standing height, can it face this way without putting its body or legs through a wall? */
export function clearStance(world: World, { x, y, z, yaw }: Vec3 & { yaw: number }): boolean {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const origin = { x, y, z };
  const dir = { x: 0, y: 0, z: 0 };
  const hit = { point: { x, y, z }, normal: { x: 0, y: 0, z: 0 }, solid: -1, t: 0 };
  const sides: number[] = [];
  let legBlocked = false;
  for (let k = 0; k < REACH.length; k += 2) {
    const leg = k >= BODY_REACH.length;
    const dx = (s * REACH[k] + c * REACH[k + 1]) * FLY_LENGTH;
    const dz = (c * REACH[k] - s * REACH[k + 1]) * FLY_LENGTH;
    const length = Math.hypot(dx, dz);
    dir.x = dx / length;
    dir.z = dz / length;
    origin.x = x;
    origin.y = y + STEP_UP + TOUCH;
    origin.z = z;
    let remaining = length;
    for (let stair = 0; stair < 8; stair++) {
      // A slab can clear a step but catch the top of the body. Look just
      // beyond each point too, for a side the fly can brace against.
      const height = leg ? 0 : Math.max(0, y + FLY_HEIGHT - 1e-4 - origin.y);
      if (!world.raycast(origin, dir, hit, remaining + 0.05, height)) break;
      const { normal, point } = hit;
      const across = Math.hypot(normal.x, normal.z);
      if (stair === 0 && across > 1e-9) sides.push(normal.x / across, normal.z / across);
      if (normal.y >= MAX_SLOPE_COS || remaining - hit.t <= REACH_SLOP) break;
      // A low stair can hide another rise behind it.
      if (normal.y === 0 && stair < 7) {
        const ground = world.heightAt(point.x - dir.x * 1e-3, point.z - dir.z * 1e-3, origin.y);
        const top = topHeight(world.solids[hit.solid], point.x + dir.x * 1e-3, point.z + dir.z * 1e-3);
        if (top - ground <= STEP_UP) {
          remaining -= hit.t + 1e-3;
          origin.x = point.x + dir.x * 1e-3;
          origin.y = top + STEP_UP + TOUCH;
          origin.z = point.z + dir.z * 1e-3;
          continue;
        }
      }
      if (!leg) return false;
      legBlocked = true;
      break;
    }
  }
  // In a narrow gap only the legs can fold against opposing sides.
  if (!legBlocked) return true;
  for (let i = 0; i < sides.length; i += 2) {
    for (let j = 0; j < i; j += 2) if (sides[i] * sides[j] + sides[i + 1] * sides[j + 1] < -0.5) return true;
  }
  return false;
}
