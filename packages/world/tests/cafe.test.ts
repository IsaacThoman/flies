import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CAFE, CAFE_CUP, CAFE_DROPS, CAFE_GLASS, CAFE_HANDLE, CAFE_SAUCER, CAFE_SUGAR,
  Pantry, World, createSurface,
} from "../src/index.ts";

test("the café starts on plain marble a short walk from both tastes", () => {
  const world = new World(CAFE);
  const pantry = new Pantry(world, CAFE.patches);
  assert.deepEqual(CAFE.floor, { kind: "circle", r: 330 });
  const { x, z } = CAFE.start;
  assert.equal(pantry.touching(x, 0, z, 1.65), null);
  for (const target of [CAFE_SUGAR[0], CAFE_DROPS[0]]) {
    assert.ok(Math.hypot(target.x - x, target.z - z) < 5);
    for (let i = 0; i <= 20; i++) {
      const at = world.surface(x + (target.x - x) * i / 20, z + (target.z - z) * i / 20, createSurface());
      assert.equal(at.solid, -1);
      assert.equal(at.underside, Infinity);
    }
  }
  for (const patch of CAFE.patches) {
    const y = world.heightAt(patch.x, patch.z);
    const food = pantry.touching(patch.x, y, patch.z, 0);
    assert.ok(food);
    assert.equal(food.name, patch.name);
    if (food.name === "spilt sugar") {
      assert.ok(food.sweet > 0.9);
      assert.equal(food.bitter, 0);
    } else {
      assert.equal(food.sweet, 0);
      assert.equal(food.bitter, food.name === "espresso" ? 1 : 0);
      assert.equal(food.water, 1);
    }
    if (!food.pool) assert.equal(y, 0);
  }
});

test("espresso and water can be tasted inside the rims, never through the base", () => {
  const world = new World(CAFE);
  const pantry = new Pantry(world, CAFE.patches);
  for (const vessel of [CAFE_CUP, CAFE_GLASS]) {
    const { x, z, r } = vessel.footprint;
    const { well, rim, inner, lip } = vessel.top;
    const edge = x + r * lip;
    assert.equal(world.heightAt(x, z), well);
    assert.ok(Math.abs(world.heightAt(edge, z) - rim) < 1e-6);
    assert.equal(pantry.touching(edge, rim, z, 0), null);
    assert.equal(pantry.touching(x, 0, z, 0.3), null);
    assert.equal(pantry.touching(x + r * inner - 0.1, well, z, 0)?.pool, true);
    assert.ok(world.solidAt(edge, well + 3, z) >= 0);
    assert.equal(world.solidAt(x, well + 3, z), -1);
  }
});

test("the café handle has a through hole and the saucer has a solid foot and an open underside", () => {
  const world = new World(CAFE);
  const { x, z } = CAFE_CUP.footprint;
  const { low, high, inner, outer, bend } = CAFE_HANDLE;
  const mid = (high + low) / 2;
  const arm = x - bend + 3;
  assert.equal(world.heightAt(arm, z, mid), low - inner);
  assert.equal(world.underside(arm, z, mid), high + inner);
  assert.equal(world.solidAt(arm, mid, z), -1);
  assert.ok(world.solidAt(x - bend - (inner + outer) / 2, mid, z) >= 0);
  assert.equal(world.solidAt(x - bend - outer - 1, mid, z), -1);
  assert.equal(world.underside(x + 51, z, 0), CAFE_SAUCER.bottom);
  assert.equal(world.underside(x, z, 0), 0);
  assert.equal(world.solidAt(x + 29, 6, z), -1);
  assert.ok(world.solidAt(x + 29, 11, z) >= 0);
});
