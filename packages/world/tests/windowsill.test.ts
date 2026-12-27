// The windowsill as the fly meets it: the window it can't get through, the
// ledge at the glass's foot, the things on the sill it can climb, and the
// pools it can paddle in.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALARM_CLOCK, BANANA_SLICE, PEACH_PLATE, PEBBLES, Pantry, ROSETTE, SILL, SILL_PATCHES, SILL_PEACH, SILL_SOLIDS,
  SUCCULENT_POT, WINDOW, WINDOWSILL, World, createSurface, inside, topPeak,
} from "../src/index.ts";
import type { RayHit } from "../src/index.ts";

const world = new World(WINDOWSILL);
/** The steepest slope a fly can stand on (packages/body, MAX_SLOPE_COS): 65° from level. */
const STANDABLE = Math.cos((65 * Math.PI) / 180);
const hit = (): RayHit => ({ point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 }, solid: -1, t: 0 });
const patch = (name: string) => SILL_PATCHES.find((p) => p.name === name)!;

test("the glass and the walls either side of it stop a fly and a camera: from the room, a ray into the window meets the glass", () => {
  const n = { x: 0, y: 0, z: 0 };
  // At the glass, above the rail, it is a wall facing the room.
  assert.ok(world.wallNormal(-80, WINDOW.glass - 1, 100, n));
  assert.ok(n.z > 0.99, "the glass faces the room");
  const down = world.raycast({ x: -80, y: 200, z: 300 }, { x: 0, y: -0.2, z: -1 }, hit());
  assert.ok(down && Math.abs(down.point.z - WINDOW.glass) < 1e-6 && down.normal.z > 0.99, "a ray from the room stops at the glass");
  for (const side of [-1, 1]) assert.ok(world.heightAt(side * (SILL.hx + 10), 0) > WINDOWSILL.ceiling, "the wall either side stands higher than a fly flies");
  assert.ok(world.heightAt(0, WINDOW.glass - 20) > WINDOWSILL.ceiling);
});

test("at the foot of the glass is a ledge, too tall to step up onto, level to stand on", () => {
  const s = world.surface(-80, WINDOW.glass + 4, createSurface());
  assert.equal(s.y, WINDOW.rail.top);
  assert.ok(s.onTable && s.normal.y > 0.99);
});

test("the plate can be crossed from the sill over the rim to the fruit", () => {
  const { x, z, r, well, rim } = PEACH_PLATE;
  const s = createSurface();
  let peak = 0;
  for (let d = r + 1; d >= 38; d -= 0.1) {
    world.surface(x, z + d, s);
    assert.ok(s.normal.y >= STANDABLE, `too steep ${d} mm out`);
    peak = Math.max(peak, s.y);
  }
  assert.ok(Math.abs(peak - rim) < 0.01, "over the rim");
  assert.equal(s.y, well, "down onto the porcelain");
  const banana = patch("banana");
  assert.ok(world.heightAt(banana.x, banana.z) > well);
  assert.ok(world.heightAt(BANANA_SLICE.x, BANANA_SLICE.z) > world.heightAt(banana.x, banana.z));
});

test("the peach has a flat cut face, a raised stone and air under the overhanging skin", () => {
  const { x, z, rx, angle, cut } = SILL_PEACH;
  const juice = patch("peach juice");
  const s = world.surface(juice.x, juice.z, createSurface());
  assert.equal(s.y, cut);
  assert.equal(s.normal.y, 1);
  assert.ok(world.heightAt(x, z) > cut);
  assert.equal(world.underside(x, z, PEACH_PLATE.well), PEACH_PLATE.well);
  const u = x + 0.88 * rx * Math.cos(angle);
  const v = z - 0.88 * rx * Math.sin(angle);
  assert.equal(world.heightAt(u, v), cut);
  assert.equal(world.heightAt(u, v, 5), PEACH_PLATE.well);
  const under = world.underside(u, v, PEACH_PLATE.well);
  assert.ok(under > PEACH_PLATE.well + 6 && under < cut, "can walk under its edge");
  assert.ok(world.solidAt(u, under + 0.1, v) >= 0);
});

test("the fly can cross the saucer to water and shelter beneath the pot's rim", () => {
  const { x, z, r, saucer, shoulder } = SUCCULENT_POT;
  const s = createSurface();
  for (let d = saucer + 1; d > r + 0.5; d -= 0.25) {
    world.surface(x + d, z, s, 10);
    assert.ok(s.normal.y >= STANDABLE, `saucer too steep ${d} mm out`);
  }
  assert.equal(s.underside, shoulder);
  const water = patch("water");
  assert.ok(water.pool);
  assert.equal(world.heightAt(water.x, water.z, water.y), s.y);
  assert.equal(new Pantry(world, [water]).foods[0].y, SUCCULENT_POT.well);
  assert.ok(world.solidAt(x + r - 0.1, 12, z) >= 0, "the pot's wall");
});

test("the leaves of the rosette are individual perches with space under their tips", () => {
  const { x, z, rim, lip } = SUCCULENT_POT;
  const tips = ROSETTE.map((leaf) => leaf.layers[leaf.layers.length - 1]);
  const highest = tips.reduce((a, b) => topPeak(a.top) > topPeak(b.top) ? a : b);
  const f = highest.footprint;
  const s = world.surface(f.x, f.z, createSurface());
  assert.equal(s.y, topPeak(highest.top));
  assert.ok(s.y > rim + 30 && s.y < WINDOWSILL.ceiling);
  assert.ok(s.normal.y >= STANDABLE);
  assert.ok(tips.some((tip) => {
    const { footprint: leaf } = tip;
    const u = leaf.x + leaf.rx * 0.6 * Math.cos(leaf.angle);
    const v = leaf.z - leaf.rx * 0.6 * Math.sin(leaf.angle);
    if (Math.hypot(u - x, v - z) <= lip) return false;
    const under = world.underside(u, v, 10);
    return under > rim && under < world.heightAt(u, v);
  }), "a leaf projects over the saucer");
});

test("the alarm clock stands on the sill: a fly can land on its case and walk across its top, round as the drum is, and on its bells", () => {
  const { x, z, r, y, depth, bezel, bells, hammer } = ALARM_CLOCK;
  const s = createSurface();
  const curve = (u: number) => y + Math.sqrt(r * r - u * u);
  // Across the top in front of the bells, from one side to the other where it isn't too steep: level underfoot, within a third of a millimetre of the drum, in steps a fly hardly notices.
  const front = z + bells.r + 1;
  const reach = r * Math.sin((Math.atan(Math.tan((65 * Math.PI) / 180)) * 0.98));
  let last = -1;
  for (let u = -reach; u <= reach; u += 0.05) {
    world.surface(x + u, front, s);
    assert.ok(s.normal.y >= STANDABLE, `level enough ${u.toFixed(2)} mm across`);
    assert.ok(Math.abs(s.y - curve(u)) < 0.36, `on the drum ${u.toFixed(2)} mm across: ${s.y.toFixed(2)} for ${curve(u).toFixed(2)}`);
    if (last >= 0) assert.ok(Math.abs(s.y - last) < 0.9, `a step ${u.toFixed(2)} mm across`);
    last = s.y;
  }
  // Along its shoulder, past a bell, from the back to the bezel it is level: a drum, not a dome.
  const shoulder = bells.x + bells.r + 3;
  for (let w = -depth / 2 + 0.5; w < depth / 2 + bezel - 0.5; w += 0.5) assert.ok(Math.abs(world.heightAt(x + shoulder, z + w) - curve(shoulder)) < 0.36, `along its top ${w} mm`);
  assert.equal(world.heightAt(x, z + depth / 2 + bezel + 0.5), 0, "the sill in front of the bezel");
  assert.equal(world.heightAt(x, z - depth / 2 - 0.5), 0, "the sill behind it");
  // Its sides go down to its widest, as wide as it is, and no wider.
  for (const side of [-1, 1]) {
    assert.ok(world.heightAt(x + side * (r - 0.2), z) > y - 1, "its side, to its widest");
    assert.equal(world.heightAt(x + side * (r + 0.2), z), 0, "the sill beside it");
    assert.equal(world.heightAt(x + side * bells.x, z), bells.base + bells.r, "a bell's crown");
  }
  assert.equal(world.heightAt(x, z), hammer.base + hammer.r, "the hammer's head");
  assert.ok(bells.base + bells.r < WINDOWSILL.ceiling, "within a fly's reach");
  assert.ok(z - depth / 2 > WINDOW.glass + WINDOW.rail.depth, "in front of the ledge");
  assert.ok(z + depth / 2 + bezel < PEACH_PLATE.z - PEACH_PLATE.r, "clear of the plate");
  assert.equal(world.heightAt(x, z, y - r - 1), 0, "the sill continues under the case");
  assert.equal(world.underside(x, z, 1), y - r);
  assert.ok(world.solidAt(x + ALARM_CLOCK.feet.x, 1, z) >= 0, "one of the feet");
});

test("the pebbles, shells and sea glass at the back of the sill can be climbed from the sill, and are clear of everything else", () => {
  const s = createSurface();
  for (const p of PEBBLES) {
    let last = 0;
    // From the sill up its side and over its top, the long way.
    for (let u = -p.rx - 1; u <= 0; u += 0.1) {
      world.surface(p.x + u * Math.cos(p.angle), p.z - u * Math.sin(p.angle), s);
      if (s.y > 0) assert.ok(s.normal.y >= STANDABLE || s.y < 0.9, `${p.name} too steep ${u.toFixed(1)} mm out`);
      assert.ok(s.y - last < 0.9, `${p.name}: a step ${u.toFixed(1)} mm out`);
      last = s.y;
    }
    assert.equal(last, p.height);
    for (const other of SILL_SOLIDS) {
      if (other.name === p.name && other.footprint.x === p.x) continue;
      assert.ok(!inside(other.footprint, p.x, p.z) && !inside(other.footprint, p.x + p.rx, p.z) && !inside(other.footprint, p.x - p.rx, p.z), `${p.name} clear of the ${other.name}`);
    }
    // How far it reaches toward the window, turned as it lies.
    const reach = Math.hypot(p.rx * Math.sin(p.angle), p.rz * Math.cos(p.angle));
    assert.ok(p.z - reach > WINDOW.glass + WINDOW.rail.depth, `${p.name} on the sill, in front of the ledge`);
  }
});

test("room food IDs retain their order and each patch can be tasted at its surface", () => {
  assert.deepEqual(SILL_PATCHES.map((p) => p.name), ["banana", "peach juice", "plum juice", "honey", "orange juice", "water", "spilt sugar"]);
  const pantry = new Pantry(world, SILL_PATCHES);
  for (const food of pantry.foods) {
    assert.ok(Math.abs(food.x) < SILL.hx && Math.abs(food.z) < SILL.hz, food.name);
    assert.equal(pantry.touching(food.x, food.y, food.z, 0.3)?.name, food.name);
  }
  const juice = patch("orange juice");
  assert.ok(juice.pool);
  assert.equal(world.heightAt(juice.x, juice.z), 0);
});

test("the window and surrounding wall close every allowed ceiling excursion", () => {
  const highestFlight = WINDOWSILL.ceiling + 400;
  for (const s of SILL_SOLIDS.filter(s => ["glass", "wall", "jamb", "mullion", "bar"].includes(s.name))) {
    assert.ok(s.top.kind === "flat" && s.top.y > highestFlight, `${s.name} can be flown over`);
  }
  for (const x of [-319, -160, -80, 0, 160, 319]) {
    const ray = world.raycast({ x, y: highestFlight, z: 0 }, { x: 0, y: 0, z: -1 }, hit());
    assert.ok(ray && ray.normal.z > 0.99, `a high flight at x=${x} hits the room wall`);
  }
  assert.ok(world.heightAt(319.64246689820015, -127.12441457700562) > highestFlight, "the old 560 mm starting perch is no longer reachable");
});
