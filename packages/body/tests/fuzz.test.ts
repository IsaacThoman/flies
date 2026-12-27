import assert from "node:assert/strict";
import { test } from "node:test";
import { mulberry32 } from "@fly/brain";
import { GREENHOUSE, PICNIC, ROSETTE, WINDOWSILL, World, type Solid } from "@fly/world";
import { FLY_HEIGHT, STEP_UP, FlyBody, createIntent } from "../src/index.ts";
import { DINER } from "../../world/tests/diner.ts";
import { boxedIn, checkBody, checkReach, checkWalkSweep, fuzzBody, places, randomStart, snapshot, still } from "../../../scripts/fuzz/body.ts";
import type { PlaceId } from "../../../scripts/fuzz/body.ts";

for (const id of Object.keys(places) as PlaceId[]) {
  test(`body fuzz: ${id}, fixed seeds, five simulated minutes each`, () => {
    for (const seed of [1, 2, 3]) fuzzBody(id, seed, 300);
  });
}

test("body fuzz: a diner of slabs, rails just over the floor among them, fixed seeds", () => {
  for (const seed of [1, 2, 3]) fuzzBody("diner", seed, 300, seed === 3, DINER);
});

test("Greenhouse high-start seed 12 skips the seedling crossing its head before the first step", () => {
  const world = new World(GREENHOUSE);
  // Mulberry state just before the new start at step 231740.
  const random = mulberry32(2854417649);
  const body = new FlyBody(world, randomStart(world, random, true));
  checkBody(body, world);
  checkReach(body, world);
  assert.deepEqual(body.position, { x: 28.91070857644081, y: 0, z: 178.35098030045629 });
});

test("a random start can brace its legs between two walls, but cannot put a leg through one alone", () => {
  for (const sides of [[1], [-1, 1]]) {
    const world = new World({ ...PICNIC, floor: { kind: "rect", hx: 20, hz: 20 }, ceiling: 2, solids: sides.map(side => ({
      name: "wall", footprint: { kind: "box", x: side * 1.5, z: 0, hx: 0.5, hz: 5, angle: 0 }, top: { kind: "flat", y: 4 },
    })) });
    // Above the ceiling on the wall (no yaw draw), in the gap, then in the open.
    const draws = [0.5375, 0.5, 0.5, 0.5, 0, 0.75, 0.5, 0.5];
    const start = randomStart(world, () => draws.shift()!);
    assert.deepEqual(start, sides.length === 2 ? { x: 0, z: 0, yaw: 0, y: 0 } : { x: 10, z: 0, yaw: Math.PI, y: 0 });
    checkReach(new FlyBody(world, start), world);
  }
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

function block(name: string, x: number, z: number, hx: number, hz: number, y: number, bottom = 0): Solid {
  return { name, footprint: { kind: "box", x, z, hx, hz, angle: 0 }, top: { kind: "flat", y }, bottom };
}

function corridor(...solids: Solid[]) {
  return new World({ ...WINDOWSILL, solids: [
    block("back", -2.5, 0, 0.5, 3, 8),
    ...[-2, 2].map(z => block("side", 0, z, 10, 0.5, 8)),
    ...solids,
  ] });
}

function walkCorridor(world: World, y: number) {
  const body = new FlyBody(world, { x: 0, y, z: 0, yaw: Math.PI / 2 });
  const intent = { ...createIntent(), live: true, speed: 16, walking: true };
  for (let i = 0; i < 180 && body.position.x <= 3; i++) {
    body.step(intent, still, 1 / 60);
    checkBody(body, world);
    checkReach(body, world);
  }
  return body.position;
}

test("walking escape: a lip can catch a middle foot and push the fly off a ledge", () => {
  const ledge = block("ledge", 0, -0.99, 10, 1, 2);
  const lip = (gap: number) => block("lip", 5.85, -gap - 0.5, 4, 0.5, 8);
  const stop = block("stop", 4.4, 1, 2, 1, 1.05);
  const start = { x: 0, y: 2, z: 0 };
  const narrow = corridor(ledge, lip(1.29), stop);
  assert.ok(boxedIn(narrow, start));
  const fallen = walkCorridor(narrow, start.y);
  assert.ok(fallen.y === 0 && fallen.x < 3);
  // At 1.32 mm the foot just touches and the fly stays on top.
  const clear = corridor(ledge, lip(1.32), stop);
  assert.ok(!boxedIn(clear, start));
  const across = walkCorridor(clear, start.y);
  assert.ok(across.y === start.y && across.x > 3);
  // A fall itself needn't trap the fly.
  assert.ok(walkCorridor(corridor(ledge, lip(0.8)), start.y).x > 3);
});

test("walking escape: a step just beyond the walk must leave enough room for the head", () => {
  const step = block("step", 5.35, 0, 2, 3, 0.7);
  const under = (gap: number) => corridor(step, block("shelf", 2, 0, 8, 3, 8, 0.7 + gap));
  const start = { x: 0, y: 0, z: 0 };
  const low = under(FLY_HEIGHT - 0.01);
  assert.ok(boxedIn(low, start));
  assert.ok(walkCorridor(low, 0).x < 3);
  const clear = under(FLY_HEIGHT);
  assert.ok(!boxedIn(clear, start));
  assert.ok(walkCorridor(clear, 0).x > 3);

  // The very same gap measured from 0.4 to 1.7 must survive decimal rounding.
  const exact = corridor(block("step", 5.35, 0, 2, 3, 0.4), block("shelf", 2, 0, 8, 3, 8, 1.7));
  assert.ok(!boxedIn(exact, start));
});

test("walking escape: a middle foot can miss a lip a few degrees off the centreline", () => {
  const world = corridor(block("shelf", 2, 0, 8, 3, 1.5, 1.4), block("lip", 5.85, -1.79, 4, 0.5, 8));
  const yaw = (88 * Math.PI) / 180;
  for (let i = 0; i <= 320; i++) {
    const body = new FlyBody(world, { x: (i / 100) * Math.sin(yaw), y: 0, z: (i / 100) * Math.cos(yaw), yaw });
    checkBody(body, world);
    checkReach(body, world);
  }
  assert.ok(!boxedIn(world, { x: 0, y: 0, z: 0 }));
});

test("the walking sweep catches a fictitious crossing under a cherry even with clear endpoints", () => {
  const world = new World(PICNIC);
  const body = new FlyBody(world, { x: -96.6, y: 0, z: 58, yaw: 0 });
  checkBody(body, world);
  checkReach(body, world);
  const before = snapshot(body);
  const room = world.underside(body.position.x, 63, 0);
  assert.ok(room > STEP_UP + 0.001 && room < FLY_HEIGHT);
  body.place(body.position.x, 68, 0, 0);
  checkBody(body, world);
  checkReach(body, world);
  const intent = { ...createIntent(), live: true, speed: 10 };
  assert.throws(() => checkWalkSweep(before, body, world, intent, still, 1), /walk tunneled through cherry/);
});

test("a straight walk under a rail with exactly enough room clears the sweep", () => {
  const world = new World(DINER);
  const body = new FlyBody(world, { x: 100, y: 0, z: 205, yaw: 0 });
  const before = snapshot(body);
  const intent = { ...createIntent(), live: true, speed: 15 };
  body.step(intent, still, 2);
  assert.equal(world.underside(100, 220, 0), FLY_HEIGHT);
  assert.ok(body.onFeet && body.yaw === before.yaw && body.position.x === 100 && body.position.z > 230);
  checkWalkSweep(before, body, world, intent, still, 2);
});

test("a straight walk can dip under a rail and finish at the starting height", () => {
  const box = (x: number) => ({ kind: "box", x, z: 0, hx: 2, hz: 5, angle: 0 }) as const;
  const world = new World({ ...DINER, solids: [
    { name: "down", footprint: box(-6), top: { kind: "ramp", low: 2, high: 0 } },
    { name: "rail", footprint: box(0), bottom: 2.1, top: { kind: "flat", y: 4 } },
    { name: "up", footprint: box(6), top: { kind: "ramp", low: 0, high: 2 } },
  ] });
  const body = new FlyBody(world, { x: -6, z: 0, yaw: Math.PI / 2 });
  const before = snapshot(body);
  const intent = { ...createIntent(), live: true, speed: 15 };
  body.step(intent, still, 0.8);
  assert.ok(body.onFeet && body.yaw === before.yaw && body.position.x === 6 && body.position.y === before.position.y);
  checkWalkSweep(before, body, world, intent, still, 0.8);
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
