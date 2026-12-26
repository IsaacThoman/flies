import assert from "node:assert/strict";
import { test } from "node:test";
import { ROSETTE, WINDOWSILL, World } from "@fly/world";
import { FLY_HEIGHT, STEP_UP, FlyBody, createIntent } from "../src/index.ts";
import { DINER } from "../../world/tests/diner.ts";
import { boxedIn, checkWalkSweep, fuzzBody, places, snapshot, still } from "../../../scripts/fuzz/body.ts";
import type { PlaceId } from "../../../scripts/fuzz/body.ts";

for (const id of Object.keys(places) as PlaceId[]) {
  test(`body fuzz: ${id}, fixed seeds, five simulated minutes each`, () => {
    for (const seed of [1, 2, 3]) fuzzBody(id, seed, 300);
  });
}

test("body fuzz: a diner of slabs, rails just over the floor among them, fixed seeds", () => {
  for (const seed of [1, 2, 3]) fuzzBody("diner", seed, 300, seed === 3, DINER);
});

test("walking escape: the stem slopes down before a leaf that looks low enough to step onto", () => {
  const world = new World(WINDOWSILL);
  const a = { x: -190.27446805254183, y: 107.54472051411967, z: -25.615823497348327 };
  const b = { x: -190.7326781448605, y: 107.53646073743948, z: -25.143904390149135 };
  assert.ok(boxedIn(world, a));
  assert.ok(boxedIn(world, b));

  // From b the layer is beyond 3 mm but within head reach. Without it the fly can walk straight out.
  const open = new World({ ...WINDOWSILL, solids: world.solids.filter(s => s !== ROSETTE[16].layers[6]) });
  assert.ok(!boxedIn(open, b));
  const body = new FlyBody(open, { ...b, yaw: (5 * Math.PI) / 8 });
  body.step({ ...createIntent(), live: true, speed: 16, walking: true }, still, 0.2);
  assert.ok(body.onFeet && Math.hypot(body.position.x - b.x, body.position.z - b.z) > 3);
});

test("walking escape: at the foot of a ramp the fly can step up or pass under a shelf if it just fits", () => {
  // Walls leave only the way down the ramp. Its foot is 2 mm below the start.
  const box = (x: number, z: number, hx: number, hz: number) => ({ kind: "box", x, z, hx, hz, angle: 0 }) as const;
  const flat = (y: number) => ({ kind: "flat", y }) as const;
  const lane = (y: number, bottom = 0) => new World({ ...WINDOWSILL, solids: [
    ...[-2, 2].map(z => ({ name: "side", footprint: box(0, z, 10, 0.5), top: flat(10) })),
    { name: "back", footprint: box(-2.5, 0, 0.5, 2), top: flat(10) },
    { name: "ramp", footprint: box(0, 0, 2, 2), top: { kind: "ramp", low: 4, high: 0 } },
    { name: "barrier", footprint: box(6, 0, 2.5, 2), top: flat(y), bottom },
  ] });
  const start = { x: 0, y: 2, z: 0, yaw: Math.PI / 2 };
  assert.ok(boxedIn(lane(STEP_UP + 0.01), start));
  assert.ok(boxedIn(lane(8, FLY_HEIGHT - 0.01), start));
  for (const world of [lane(STEP_UP), lane(8, FLY_HEIGHT)]) {
    assert.ok(!boxedIn(world, start));
    const body = new FlyBody(world, start);
    body.step({ ...createIntent(), live: true, speed: 16, walking: true }, still, 0.3);
    assert.ok(body.onFeet && body.position.x > 3.5);
  }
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
