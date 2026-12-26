import assert from "node:assert/strict";
import { test } from "node:test";
import { WINDOWSILL, World } from "@fly/world";
import { FlyBody, createIntent } from "../src/index.ts";
import { DINER } from "../../world/tests/diner.ts";
import { checkWalkSweep, fuzzBody, places, snapshot, still } from "../../../scripts/fuzz/body.ts";
import type { PlaceId } from "../../../scripts/fuzz/body.ts";

for (const id of Object.keys(places) as PlaceId[]) {
  test(`body fuzz: ${id}, fixed seeds, five simulated minutes each`, () => {
    for (const seed of [1, 2, 3]) fuzzBody(id, seed, 300);
  });
}

test("body fuzz: a diner of slabs, rails just over the floor among them, fixed seeds", () => {
  for (const seed of [1, 2, 3]) fuzzBody("diner", seed, 300, seed === 3, DINER);
});

test("a long walk down the plate can clear the underside of the peach, but cannot cross its skin", () => {
  const world = new World(WINDOWSILL);
  const body = new FlyBody(world, { x: 44, z: 19, yaw: 0.57 });
  const intent = { ...createIntent(), live: true, speed: 18.62 };
  const before = snapshot(body);
  body.step(intent, still, 1.524);
  assert.ok(body.onFeet && body.position.y < before.position.y && body.position.z > 42);
  checkWalkSweep(before, body, world, intent, still, 1.524);
  // A fictitious extension into the same fruit cannot be reproduced.
  body.position.x += 6 * Math.sin(body.yaw);
  body.position.z += 6 * Math.cos(body.yaw);
  assert.ok(world.solidAt(body.position.x, body.position.y + 1, body.position.z) >= 0);
  assert.throws(() => checkWalkSweep(before, body, world, intent, still, 1.524), /walk tunneled through peach/);
});

test("windowsill high-start seed 4 no longer reaches the perch behind the glass", () => {
  fuzzBody("windowsill", 4, 2017, true);
});

// What the reach check first found, each replayed past where it failed.
test("body fuzz finds: the fly wedged between the pane's rail and a pebble, at the restaurant wall on the banquette's back, on the alarm clock's stairs", () => {
  fuzzBody("windowsill", 508, 30);
  fuzzBody("restaurant", 0, 910);
  fuzzBody("windowsill", 101, 1160);
});
