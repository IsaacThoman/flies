// Detail on the garden table follows the same solids the fly sees and
// stands on. Relief below half a millimetre is smaller than a step.

import assert from "node:assert/strict";
import { test } from "node:test";
import { DECOR, PATCHES, PICNIC_OBJECTS, Pantry, SOLIDS, TABLE_RADIUS, TASTES, createPicnic, inside, picnicFruitCurve } from "@fly/world";
import { calyx } from "../src/places/picnic/strawberry.ts";
import { JAR_RING, roundFruit } from "../src/places/picnic/table.ts";
import { LIP, glassWall } from "../src/places/picnic/tableware.ts";

test("the tumbler's rolled lip and fluted sides follow its solid to within half a millimetre", () => {
  const wall = glassWall();
  const positions = wall.attributes.position;
  const { x, z, r, y, inner } = LIP;
  let rim = 0;
  for (let i = 0; i < positions.count; i++) {
    const d = Math.hypot(positions.getX(i) - x, positions.getZ(i) - z);
    const height = positions.getY(i);
    if (height >= y) {
      assert.ok(d >= inner - 1e-4 && d <= r + 1e-4);
      assert.ok(height - y < 0.5);
      rim++;
    } else if (height > 2 && height < y - 2) assert.ok(Math.abs(d - r) < 0.5);
  }
  assert.ok(rim > 0);
  wall.dispose();
});

test("the open lemonade and the spill in its moat are separately drinkable and keep the existing food IDs", () => {
  const world = createPicnic();
  const pantry = new Pantry(world, PATCHES);
  const pools = pantry.foods.filter(f => f.pool);
  assert.equal(pools.length, 2);
  const [spill, drink] = pools;
  assert.equal(spill.id, 5);
  assert.equal(drink.id, 12);
  assert.equal(drink.r, LIP.inner);
  for (const f of pools) {
    assert.equal(f.name, "lemonade");
    assert.ok(f.sweet > 0);
    assert.equal(pantry.touching(f.x, f.y, f.z, 0), f);
  }
  // Even the last drops at the edge must lie in the flat well, clear
  // of both the glass and the sloping rim of the saucer.
  for (let i = 0; i < 64; i++) {
    const a = i * Math.PI / 32;
    const x = spill.x + Math.cos(a) * (spill.r - 0.001);
    const z = spill.z + Math.sin(a) * (spill.r - 0.001);
    assert.equal(world.heightAt(x, z), spill.y);
    assert.equal(pantry.touching(x, spill.y, z, 0), spill);
  }
  assert.equal(pantry.touching(spill.x, drink.y, spill.z, 0), null);
  assert.equal(pantry.touching(drink.x, spill.y, drink.z, 0), null);
  assert.ok(pantry.eat(drink, 1, 1) > 0);
  assert.equal(spill.amount, 1);
  for (let i = 0; i < 16; i++) {
    for (let r = 0.25; r < LIP.r; r += 0.5) {
      const a = i * Math.PI / 8;
      const x = LIP.x + Math.cos(a) * r, z = LIP.z + Math.sin(a) * r;
      assert.equal(world.heightAt(x, z), LIP.y);
      assert.equal(pantry.touching(x, LIP.y, z, 0), r < drink.r ? drink : null);
    }
  }
});

test("the strawberry's leaves hug its walkable shoulder, with juice on the whole and cut fruit", () => {
  const world = createPicnic();
  const berry = SOLIDS.find(s => s.name === "strawberry")!;
  const leaves = calyx();
  const p = leaves.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    assert.ok(inside(berry.footprint, x, z));
    const lift = p.getY(i) - world.heightAt(x, z);
    assert.ok(lift >= 0 && lift < 0.5, `${lift} mm above the fruit`);
  }
  leaves.dispose();
  const pantry = new Pantry(world, PATCHES);
  for (const f of [berry, SOLIDS.find(s => s.name === "strawberry half")!]) {
    const { x, z } = f.footprint;
    const food = pantry.touching(x, world.heightAt(x, z), z, 0);
    assert.equal(food?.name, "strawberry juice");
    assert.deepEqual(food.odor, TASTES.strawberry.odor);
  }
});

test("a fly can walk under the rounded edges of the cherries and apple until it meets the skin", () => {
  const world = createPicnic();
  for (const solid of PICNIC_OBJECTS.filter(s => s.name === "cherry" || s.name === "apple")) {
    const f = solid.footprint;
    assert.ok(f.kind === "circle" && solid.bottom);
    assert.equal(world.solidAt(f.x + f.r - 1, 1, f.z), -1);
    assert.ok(world.solidAt(f.x, 1, f.z) >= 0);
    // Check both ends of every contact band. A polygon lies furthest
    // in at the middle of a facet, and furthest out along its meridian.
    const mesh = roundFruit(solid);
    const { segments } = mesh.parameters;
    const p = mesh.attributes.position;
    const curve = picnicFruitCurve(solid);
    for (let i = 1; i < curve.length; i++) {
      for (const y of [curve[i - 1].y + 0.0001, curve[i].y - 0.0001]) {
        let j = 1;
        while (p.getY(j) < y) j++;
        const t = (y - p.getY(j - 1)) / (p.getY(j) - p.getY(j - 1));
        const r: number = p.getZ(j - 1) * (1 - t) + p.getZ(j) * t - f.z;
        assert.ok(world.solidAt(f.x, y, f.z + r - 0.1) >= 0);
        assert.equal(world.solidAt(f.x, y, f.z + r * Math.cos(Math.PI / segments) + 0.5), -1);
      }
    }
    mesh.dispose();
  }
});

test("the upper cube rests on the other two with open space under the overhang", () => {
  const world = createPicnic();
  const [left, right, top] = SOLIDS.filter(s => s.name === "sugar");
  assert.equal(top.bottom, 16);
  for (const cube of [left, right]) {
    const { x, z } = cube.footprint;
    assert.equal(world.heightAt(x, z, top.bottom), top.bottom);
  }
  assert.equal(world.heightAt(126, 55), 32);
  assert.equal(world.solidAt(126, 2, 55), -1);
});

test("the ring the jar left lies on bare enamel, on the table and clear of everything on it", () => {
  const world = createPicnic();
  const { napkin } = DECOR;
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    for (const r of [JAR_RING.r - 1, JAR_RING.r + 1]) {
      const x = JAR_RING.x + Math.cos(a) * r;
      const z = JAR_RING.z + Math.sin(a) * r;
      assert.ok(Math.hypot(x, z) < TABLE_RADIUS - 10);
      assert.equal(world.heightAt(x, z), 0, `under something at ${x.toFixed(0)}, ${z.toFixed(0)}`);
      const dx = x - napkin.x;
      const dz = z - napkin.z;
      const c = Math.cos(napkin.angle);
      const s = Math.sin(napkin.angle);
      assert.ok(Math.max(Math.abs(dx * c - dz * s), Math.abs(dx * s + dz * c)) > napkin.size / 2);
    }
  }
});
