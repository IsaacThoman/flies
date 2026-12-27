import assert from "node:assert/strict";
import { test } from "node:test";
import { EAT_RATE, GRAIN_COUNT, LAB, Pantry, SOLIDS, WINDOWSILL, World, createGrainPoint, createPicnic, nearestGrain } from "@fly/world";
import type { Food } from "@fly/world";
import { FlyBody, GRAIN_SLOP, MOUTH_AHEAD, WALL_PATIENCE, createIntent, standingHeight } from "../src/index.ts";
import type { Forces, Intent } from "../src/index.ts";

/** A bare round table this wide, with nothing on it. */
const openTable = (r: number) => new World({ floor: { kind: "circle", r }, solids: [], patches: [], start: { x: 0, z: 0, yaw: 0 }, ceiling: 320 });

const DT = 1 / 60;
const still: Forces = { air: { x: 0, y: 0, z: 0 }, meal: null };
const intent = (i: Partial<Intent> = {}): Intent => ({ ...createIntent(), live: true, ...i });

function run(body: FlyBody, i: Intent, seconds: number, forces: Forces = still) {
  for (let t = 0; t < seconds; t += DT) body.step(i, forces, DT);
}

test("it walks the way it faces, at the speed asked", () => {
  const body = new FlyBody(createPicnic(), { x: 0, z: -150, yaw: Math.PI / 2 });
  run(body, intent({ speed: 10, walking: true }), 1);
  assert.ok(Math.abs(body.position.x - 10) < 0.2);
  assert.ok(Math.abs(body.position.z + 150) < 1e-6);
  assert.equal(body.mode, "walking");
});

test("it turns at the yaw rate asked", () => {
  const body = new FlyBody(createPicnic(), { x: 0, z: -150, yaw: 0 });
  run(body, intent({ yawRate: 1 }), 1);
  assert.ok(Math.abs(body.yaw - 1) < 0.03);
});

test("a wall stops it, and it slides along a wall it meets at a slant", () => {
  const world = createPicnic();
  const jam = SOLIDS.find((s) => s.name === "jam")!.footprint as { x: number; z: number; r: number };
  const head = new FlyBody(world, { x: jam.x - jam.r - 5, z: jam.z, yaw: Math.PI / 2 });
  run(head, intent({ speed: 10, walking: true }), 1.5);
  assert.ok(head.position.x < jam.x - jam.r + 0.5, "never inside");
  assert.equal(head.position.y, 0);
  assert.equal(head.blocked, true);
  const slant = new FlyBody(world, { x: jam.x - jam.r - 5, z: jam.z + 6, yaw: Math.PI / 2 - 0.5 });
  const z0 = slant.position.z;
  run(slant, intent({ speed: 10, walking: true }), 2);
  assert.ok(slant.position.z > z0 + 5, "slid round");
});

test("pressed against a wall it faces, the body turns it away after a while", () => {
  const world = createPicnic();
  const jam = SOLIDS.find((s) => s.name === "jam")!.footprint as { x: number; z: number; r: number };
  const body = new FlyBody(world, { x: jam.x - jam.r - 2, z: jam.z, yaw: Math.PI / 2 });
  const walk = intent({ speed: 10, walking: true });
  assert.equal(body.probing, 0);
  run(body, walk, 0.2);
  const first = body.probing;
  assert.ok(body.blocked && first > 0 && first < 1);
  run(body, walk, WALL_PATIENCE - 0.2);
  assert.ok(body.probing > first && body.probing <= 1);
  for (let i = 0; i < 60 && !body.turnRate; i++) body.step(walk, still, DT);
  assert.ok(body.turnRate);
  assert.equal(body.probing, 0);
  run(body, walk, 1.5);
  assert.ok(Math.abs(Math.sin(body.yaw)) < 0.9, "no longer facing straight at it");
});

test("backing off an edge ends probing immediately", () => {
  const body = new FlyBody(openTable(12), { x: 0, z: 10, yaw: 0 });
  run(body, intent({ speed: 10, walking: true }), 0.5);
  assert.ok(body.blocked && body.probing > 0);
  body.step(intent({ speed: -5, backing: true }), still, DT);
  assert.equal(body.blocked, false);
  assert.equal(body.probing, 0);
});

test("it doesn't walk off the table", () => {
  const body = new FlyBody(createPicnic(), { x: 0, z: -300, yaw: Math.PI });
  run(body, intent({ speed: 10, walking: true }), 5);
  assert.ok(Math.hypot(body.position.x, body.position.z) < 320);
  assert.equal(body.onFeet, true);
});

function stepUnderShelf(step: number, bottom: number, top = 8) {
  return new World({ ...WINDOWSILL, solids: [
    { name: "step", footprint: { kind: "box", x: 5.35, z: 0, hx: 2, hz: 3, angle: 0 }, top: { kind: "flat", y: step } },
    { name: "shelf", footprint: { kind: "box", x: 2, z: 0, hx: 8, hz: 3, angle: 0 }, top: { kind: "flat", y: top }, bottom },
  ] });
}

function walkUnderShelf(world: World) {
  const body = new FlyBody(world, { x: 0, y: 0, z: 0, yaw: Math.PI / 2 });
  body.step(intent({ speed: 16, walking: true }), still, 0.3);
  assert.ok(body.onFeet);
  return body.position;
}

test("placing the fly on a step accepts exactly its height of headroom despite rounding", () => {
  // The surfaces are specified separately, and 0.4 + 1.3 rounds above 1.7.
  assert.equal(standingHeight(stepUnderShelf(0.4, 1.7), 4, 0, 0.4), 0.4);
  assert.equal(standingHeight(stepUnderShelf(0.4, 1.69999), 4, 0, 0.4), null);
});

test("it touches down on a step with exactly enough room under the shelf", () => {
  const world = stepUnderShelf(0.4, 1.7);
  const body = new FlyBody(world, { x: 5, y: 0.4, z: 0, yaw: Math.PI / 2 });
  body.mode = "airborne";
  body.step(createIntent(), still, DT);
  assert.ok(body.onFeet && body.events.landed);
  assert.equal(body.position.y, 0.4);
  assert.equal(world.solids[body.surface.solid].name, "step");
});

test("walking onto a step just fits under a shelf, but a real shortfall stops its head", () => {
  const clear = walkUnderShelf(stepUnderShelf(0.4, 1.7));
  assert.ok(clear.x > 4 && clear.y === 0.4);
  const low = walkUnderShelf(stepUnderShelf(0.4, 1.69999));
  assert.ok(low.x < 2.4 && low.y === 0);
});

test("it walks under a thin shelf and still checks the step beneath it", () => {
  const clear = walkUnderShelf(stepUnderShelf(0.1, 1.4, 1.5));
  assert.ok(clear.x > 4 && clear.y === 0.1);
  const low = walkUnderShelf(stepUnderShelf(0.2, 1.4, 1.5));
  assert.ok(low.x > 2 && low.x < 2.4 && low.y === 0);
});

test("walking off a ledge it falls, and lands on what's below", () => {
  const world = createPicnic();
  const body = new FlyBody(world, { x: 112, z: 56, yaw: -Math.PI / 2 });
  assert.equal(body.position.y, 16);
  let fell = false;
  let landed = false;
  for (let t = 0; t < 3; t += DT) {
    body.step(intent({ speed: 10, walking: true }), still, DT);
    fell ||= body.mode === "airborne";
    landed ||= body.events.landed;
  }
  assert.ok(fell && landed);
  assert.ok(body.position.y < 1);
});

test("a take-off goes up and along its heading, backward when asked; without wings it comes back down", () => {
  const ahead = new FlyBody(createPicnic(), { x: 0, z: -150, yaw: 0 });
  ahead.step(intent({ takeOff: 1 }), still, DT);
  assert.ok(ahead.velocity.y > 0 && ahead.velocity.z > 0 && Math.abs(ahead.velocity.x) < 1e-9);
  const body = new FlyBody(createPicnic(), { x: 0, z: -150, yaw: Math.PI / 2 });
  body.step(intent({ takeOff: 1, takeOffAhead: -1 }), still, DT);
  assert.equal(body.mode, "airborne");
  assert.ok(body.velocity.y > 0 && body.velocity.x < 0);
  let top = 0;
  for (let t = 0; t < 4 && body.mode === "airborne"; t += DT) {
    body.step(intent(), still, DT);
    top = Math.max(top, body.position.y);
  }
  assert.ok(top > 5, `rose ${top}`);
  assert.equal(body.mode, "standing");
  assert.ok(body.position.x < -5);
});

test("a take-off with the wings beating climbs well clear of the table", () => {
  const body = new FlyBody(createPicnic(), { x: 0, z: -150, yaw: 0 });
  body.step(intent({ takeOff: 1 }), still, DT);
  run(body, intent({ wings: 0.8 }), 0.35);
  assert.ok(body.position.y > 60, `climbed ${body.position.y}`);
});

test("its wings hold it up in proportion to their drive", () => {
  const world = openTable(300);
  const flap = (wings: number) => {
    const body = new FlyBody(world, { x: 0, z: 0, yaw: 0 });
    body.step(intent({ takeOff: 0 }), still, DT);
    run(body, intent({ wings }), 0.6);
    return body.position.y;
  };
  assert.ok(flap(0.9) > flap(0.5));
  assert.ok(flap(0.9) > 40);
});

test("in the air it is drawn back toward the table", () => {
  const body = new FlyBody(openTable(300), { x: 0, z: 0, yaw: Math.PI / 2 });
  body.step(intent({ takeOff: 1 }), still, DT);
  run(body, intent({ wings: 0.62, airYawRate: 0 }), 8);
  assert.ok(Math.hypot(body.position.x, body.position.z) < 300 + 60);
});

test("it lands on top of a perch it comes down on", () => {
  const world = createPicnic();
  const body = new FlyBody(world, { x: 126, z: 61, yaw: 0 });
  body.position.y = 60;
  body.mode = "airborne";
  run(body, intent(), 2);
  assert.equal(body.onFeet, true);
  assert.equal(body.position.y, 32);
});

test("with food to eat, the body brings its mouth to it", () => {
  const body = new FlyBody(openTable(300), { x: 0, z: 0, yaw: 0 });
  const meal: Food = { id: 1, kind: "sugar", name: "Sugar", x: 1.5, y: 0, z: 2.5, r: 1.6, sweet: 1, water: 0, bitter: 0, amount: 1, pool: false };
  run(body, intent({ feeding: true, feed: 0.5 }), 2, { ...still, meal });
  const mouth = body.point(MOUTH_AHEAD, 0, 0, { x: 0, y: 0, z: 0 });
  assert.ok(Math.hypot(mouth.x - meal.x, mouth.z - meal.z) < meal.r, `mouth ${JSON.stringify(mouth)}`);
});

test("the feeding shuffle stops over a crystal and turns to the nearest survivor after a bite", () => {
  const world = openTable(300);
  const body = new FlyBody(world, world.place.start);
  const pantry = new Pantry(world);
  const mouth = body.point(MOUTH_AHEAD, 0, 0, { x: 0, y: 0, z: 0 });
  const meal = pantry.drop("sugar", mouth.x, mouth.z);
  const forces = { ...still, meal };
  const feeding = intent({ feeding: true, feed: 1 });
  run(body, feeding, 0.25, forces);
  assert.deepEqual(body.position, { x: 0, y: 0, z: 0 });
  pantry.eat(meal, 1, 1 / GRAIN_COUNT / EAT_RATE, mouth.x, mouth.z);
  const target = createGrainPoint();
  assert.ok(nearestGrain(meal, mouth.x, mouth.z, target));
  assert.notEqual(target.index, 0);
  run(body, intent(), 0.25, forces);
  assert.equal(body.yaw, 0, "an offering alone gives no command");
  run(body, feeding, 0.5, forces);
  body.point(MOUTH_AHEAD, 0, 0, mouth);
  assert.ok(Math.hypot(mouth.x - target.x, mouth.z - target.z) <= GRAIN_SLOP);
  assert.ok(Math.abs(body.yaw) > 0);
  const settled = { ...mouth };
  run(body, feeding, 0.5, forces);
  assert.deepEqual(body.point(MOUTH_AHEAD, 0, 0, mouth), settled, "no oscillation about the speck");
});

test("walking, it climbs into the lemonade's saucer, over the rim and down to the pool", () => {
  const world = createPicnic();
  const saucer = SOLIDS.find((s) => s.name === "saucer")!.footprint as { x: number; z: number; r: number };
  // From outside, facing the jar.
  const body = new FlyBody(world, { x: saucer.x + saucer.r + 4, z: saucer.z, yaw: -Math.PI / 2 });
  let peak = 0;
  for (let t = 0; t < 4; t += DT) {
    body.step(intent({ speed: 6, walking: true }), still, DT);
    peak = Math.max(peak, body.position.y);
    assert.notEqual(body.mode, "airborne", "never falls");
  }
  assert.ok(peak > 3.5, "over the rim");
  assert.ok(Math.abs(body.position.y - 0.8) < 1e-6, `in the moat at ${body.position.y}`);
});

test("walking, it climbs the whole strawberry to the top", () => {
  const world = createPicnic();
  const berry = SOLIDS.find((s) => s.name === "strawberry")!.footprint as { x: number; z: number; rx: number };
  const body = new FlyBody(world, { x: berry.x - 30, z: berry.z, yaw: Math.PI / 2 });
  let peak = 0;
  for (let t = 0; t < 8; t += DT) {
    body.step(intent({ speed: 8, walking: true }), still, DT);
    peak = Math.max(peak, body.position.y);
  }
  assert.ok(peak > 20, `reached ${peak.toFixed(1)} mm`);
});

test("a long frame cannot walk through a thin wall", () => {
  const world = new World({ floor: { kind: "rect", hx: 100, hz: 100 }, solids: [{ name: "pane", footprint: { kind: "box", x: 0, z: 0, hx: 0.5, hz: 20, angle: 0 }, top: { kind: "flat", y: 100 } }], patches: [], start: { x: -10, z: 0, yaw: Math.PI / 2 }, ceiling: 320 });
  const body = new FlyBody(world, world.place.start);
  body.step(intent({ speed: 16, walking: true }), still, 2);
  assert.ok(body.position.x < -0.5, `crossed pane to ${body.position.x}`);
});

test("long frames keep flight stable and report a landing anywhere within the frame", () => {
  const body = new FlyBody(openTable(300), { x: 0, z: 0, yaw: 0 });
  body.step(intent({ takeOff: 1, wings: 1 }), still, 1);
  assert.ok(body.position.y < 700, `climbed to ${body.position.y}`);
  assert.ok(Math.hypot(body.position.x, body.position.z) < 500);
  body.step(intent(), still, 2);
  assert.equal(body.mode, "standing");
  assert.equal(body.events.landed, true);
  assert.equal(body.position.y, 0);
});

test("a descending side collision cannot leave the fly below the floor", () => {
  const world = new World({ floor: { kind: "rect", hx: 100, hz: 100 }, solids: [{ name: "wall", footprint: { kind: "box", x: 5, z: 0, hx: 5, hz: 20, angle: 0 }, top: { kind: "flat", y: 100 } }], patches: [], start: { x: -0.7, z: 0, yaw: Math.PI / 2 }, ceiling: 320 });
  const body = new FlyBody(world, world.place.start);
  body.position.y = 1;
  body.mode = "airborne";
  Object.assign(body.velocity, { x: 100, y: -100, z: 0 });
  body.step(intent(), still, DT);
  assert.ok(body.position.y >= world.heightAt(body.position.x, body.position.z), JSON.stringify(body.position));
});

test("flight hits a thin solid even when both frame endpoints are outside it", () => {
  const world = new World({ floor: { kind: "rect", hx: 100, hz: 100 }, solids: [{ name: "pane", footprint: { kind: "box", x: 0, z: 0, hx: 0.5, hz: 20, angle: 0 }, top: { kind: "flat", y: 100 } }], patches: [], start: { x: -2, z: 0, yaw: Math.PI / 2 }, ceiling: 320 });
  const body = new FlyBody(world, world.place.start);
  body.position.y = 20;
  body.mode = "airborne";
  body.velocity.x = 600;
  body.step(intent(), still, DT);
  assert.ok(body.position.x < -0.5, `crossed pane to ${body.position.x}`);
  assert.ok(body.events.hit > 0);
  assert.ok(body.velocity.x < 0);
});

test("walls beyond the floor stop a falling fly before the edge height clamp", () => {
  const world = new World({ floor: { kind: "rect", hx: 20, hz: 20 }, solids: [{ name: "reveal", footprint: { kind: "box", x: 30, z: -10, hx: 10, hz: 10, angle: 0 }, top: { kind: "flat", y: 100 } }], patches: [], start: { x: 25, z: 0.1, yaw: Math.PI }, ceiling: 100 });
  const body = new FlyBody(world, world.place.start);
  body.position.y = 1;
  body.mode = "airborne";
  Object.assign(body.velocity, { x: 0, y: 0, z: -30 });
  body.step(intent(), still, DT);
  assert.ok(body.position.z > 0, `inside reveal: ${JSON.stringify(body.position)}`);
  assert.ok(body.position.y < 100, "did not teleport onto the wall");
});

test("walking cannot cut through the corner of the lab's tip box", () => {
  const body = new FlyBody(new World(LAB), { x: -265.9581632354974, z: 161.12309437589366, yaw: -2.821201696394096 });
  const before = { ...body.position };
  body.step(intent({ speed: 16.29026827067137 }), still, 0.016399991242681648);
  const dx = body.position.x - before.x;
  const dz = body.position.z - before.z;
  assert.ok(Math.abs(dx) < 1e-9 || Math.abs(dz - dx / Math.tan(body.yaw)) > 1e-6, "blocked or slid, never crossed the corner");
});

test("being placed elsewhere clears the old wall turn, motion and contact", () => {
  const world = createPicnic();
  const jam = SOLIDS.find(s => s.name === "jam")!.footprint as { x: number; z: number; r: number };
  const body = new FlyBody(world, { x: jam.x - jam.r - 2, z: jam.z, yaw: Math.PI / 2 });
  run(body, intent({ speed: 10 }), WALL_PATIENCE + 0.4);
  body.events.hit = 300;
  body.place(0, -150, 0);
  assert.equal(body.blocked, false);
  assert.deepEqual(body.events, { tookOff: false, jumped: false, landed: false, hit: 0, hitFrom: body.events.hitFrom });
  assert.equal(body.groundSpeed, 0);
  assert.equal(body.turnRate, 0);
  assert.deepEqual(body.up, { x: 0, y: 1, z: 0 });
  body.step(intent({ speed: 10 }), still, DT);
  assert.equal(body.yaw, 0, "no turn carried over from the old wall");
  assert.ok(body.position.z > -150, "walks immediately on the new floor");
});

test("the top of an outside wall cannot strand a landed fly", () => {
  const world = new World({ ...WINDOWSILL, solids: [{ name: "wall", footprint: { kind: "box", x: 0, z: -150, hx: 340, hz: 25, angle: 0 }, top: { kind: "flat", y: 560 } }] });
  const body = new FlyBody(world, { x: 319.64246689820015, z: -127.12441457700562, yaw: 1.6266740085034517 });
  body.position.y = 561.7095573431452;
  body.mode = "airborne";
  Object.assign(body.velocity, { x: 190.55379881361213, y: -166.33772141858546, z: -103.20124930930517 });
  body.step(intent(), still, 0.015151695601475305);
  assert.equal(body.onFeet, false, "outside walls are barriers, not off-floor perches");
  run(body, intent(), 20);
  assert.equal(body.onFeet, true);
  assert.equal(world.onTable(body.position.x, body.position.z), true);
});
