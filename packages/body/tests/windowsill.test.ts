// Walking from the sill to the last bits of breakfast and the water in the saucer.

import assert from "node:assert/strict";
import { test } from "node:test";
import { PEACH_PLATE, Pantry, SUCCULENT_POT, WINDOWSILL, World } from "@fly/world";
import { FlyBody, createIntent } from "../src/index.ts";
import type { Forces } from "../src/index.ts";

const DT = 1 / 60;
const still: Forces = { air: { x: 0, y: 0, z: 0 }, meal: null };

test("walking, it can get over the porcelain rim and down into the well", () => {
  const { x, z, r, rim, well } = PEACH_PLATE;
  const body = new FlyBody(new World(WINDOWSILL), { x, z: z + r + 3, yaw: Math.PI });
  let peak = 0;
  for (let t = 0; t < 4; t += DT) {
    body.step({ ...createIntent(), live: true, walking: true, speed: 6 }, still, DT);
    peak = Math.max(peak, body.position.y);
    assert.notEqual(body.mode, "airborne", "never falls");
  }
  assert.ok(Math.abs(peak - rim) < 0.1, "over the rim");
  assert.equal(body.position.y, well);
});

test("walking, it can cross the saucer to the water underneath the leaves", () => {
  const { x, saucer } = SUCCULENT_POT;
  const world = new World(WINDOWSILL);
  const pantry = new Pantry(world, WINDOWSILL.patches);
  const water = pantry.foods.find((p) => p.name === "water")!;
  const body = new FlyBody(world, { x: x + saucer + 3, y: 0, z: water.z, yaw: -Math.PI / 2 });
  let peak = 0;
  for (let t = 0; t < 4.5; t += DT) {
    body.step({ ...createIntent(), live: true, walking: true, speed: 6 }, still, DT);
    peak = Math.max(peak, body.position.y);
    assert.notEqual(body.mode, "airborne", "never falls");
    if (Math.abs(body.position.x - water.x) < 0.1) break;
  }
  assert.ok(peak > 6.8, "over the lip");
  assert.equal(body.position.y, SUCCULENT_POT.well);
  assert.equal(pantry.touching(body.position.x, body.position.y, body.position.z, 0.3), water);
});

test("a fly at the highest allowed excursion cannot cross the window", () => {
  const world = new World(WINDOWSILL);
  const body = new FlyBody(world, { x: -80, z: -90, yaw: Math.PI });
  body.mode = "airborne";
  body.position.y = WINDOWSILL.ceiling + 399;
  body.velocity.z = -600;
  for (let i = 0; i < 1200 && !body.onFeet; i++) {
    body.step(createIntent(), still, DT);
    assert.ok(body.position.z > -125, "never gets behind the glass");
    assert.ok(body.position.y >= world.heightAt(body.position.x, body.position.z));
  }
  assert.ok(body.onFeet && world.onTable(body.position.x, body.position.z));
});
