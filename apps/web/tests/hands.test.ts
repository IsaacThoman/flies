import assert from "node:assert/strict";
import { test } from "node:test";
import { Pantry, SCENT_DROPS, World } from "@fly/world";
import type { Place } from "@fly/world";
import { DINER } from "../../../packages/world/tests/diner.ts";
import { Contacts, FLY_LENGTH, FlyBody, MOUTH_AHEAD, MOUTH_REACH, SenseTracker } from "@fly/body";
import { FEATHER_REACH, FEATHER_REST, FEED_KINDS, POINTER_RETURN, PUFF_RADIUS, PUFF_SPEED, Hands, TOOLS, TRAY_TOOLS, selectTrayTool, toolFromWire, toolToWire, trayIndex } from "../src/tools/hands.ts";
import { FINGER_HALF_WIDTH } from "../src/tools/finger.ts";
import { SMELL_MEMORY_DATA } from "../src/smell-memory-data.ts";

const bare: Place = { floor: { kind: "rect", hx: 500, hz: 500 }, solids: [], patches: [], start: { x: 0, z: 0, yaw: 0 }, ceiling: 300 };

function setup() {
  const world = new World(bare);
  const hands = new Hands(world, {});
  const pantry = new Pantry(world);
  const fly = { position: { x: 0, y: 0, z: 0 }, yaw: 0, onFeet: true };
  const eye = { x: 0, y: 5, z: -10 };
  const update = (dt: number, use = false) => hands.update(dt, { use, holding: use, eye }, fly, pantry);
  return { hands, pantry, fly, eye, update };
}

test("five tray keys select without using the hand or changing any saved dials", () => {
  const hands = new Hands(new World(bare), { view: { kind: "wide" }, light: { kind: "dusk" }, weather: { kind: "mist" } });
  assert.deepEqual(TRAY_TOOLS.map((key) => key.name), ["Sugar", "Bitter", "Feather", "Air", "Ball"]);
  assert.deepEqual(TRAY_TOOLS.map((key) => key.hold), [false, false, true, true, false]);
  assert.equal(trayIndex(hands), 0);
  const expected = ["feed:sugar", "feed:laced", "feather:feather", "blow:gentle", "swoop:ball"];
  for (const i of [1, 2, 3, 4, 0]) {
    assert.ok(selectTrayTool(hands, i));
    assert.equal(trayIndex(hands), i);
    assert.equal(hands.current.id + ":" + hands.variant.id, expected[i]);
    hands.clearEvents();
    assert.ok(!selectTrayTool(hands, i));
    assert.ok(!hands.events.toolChanged && !hands.events.variantChanged);
  }
  for (const i of [-1, 5, 1.5, NaN]) assert.ok(!selectTrayTool(hands, i));
  assert.equal(trayIndex(hands), 0);
  assert.deepEqual([hands.view, hands.timeOfDay, hands.weather], ["wide", "dusk", "mist"]);
  assert.ok(!hands.falling.length && !hands.ball.active && !hands.blowing && !hands.stroking);
});

test("Sugar and Bitter each take one press to switch and one to drop", () => {
  const { hands, update, pantry } = setup();
  for (const i of [1, 0]) {
    assert.ok(selectTrayTool(hands, i));
    assert.equal(hands.falling.length, 0);
    update(0, true);
    assert.equal(hands.falling.length, 1);
    update(0.2);
  }
  assert.deepEqual(pantry.foods.map((food) => food.kind), ["laced", "sugar"]);
});

test("Air reaches the fly at 450 to 1300 mm/s over 1.2 seconds, at any frame rate", () => {
  const world = new World(bare);
  const body = new FlyBody(world, bare.start);
  const pantry = new Pantry(world);
  const hands = new Hands(world);
  const eye = { x: 4, y: 5, z: -10 };
  selectTrayTool(hands, 3);
  hands.movePointer(body.position, { x: 0, y: 1, z: 0 });
  for (const fps of [30, 60, 120]) {
    const tracker = new SenseTracker();
    for (let frame = 0; frame <= 1.5 * fps; frame++) {
      const dt = frame ? 1 / fps : 0;
      hands.update(dt, { use: frame === 0, holding: true, eye }, body, pantry);
      const speed = 450 + 850 * Math.min(1, frame / (1.2 * fps));
      const { x, y, z } = hands.air;
      assert.ok(Math.abs(hands.puffSpeed - speed) < 1e-8);
      assert.ok(Math.abs(Math.hypot(x, y, z) - speed) < 1e-8);
      const wind = tracker.update({ dt, body, world, pantry, air: hands.air, looming: [], eyesOpen: true, proboscis: 0 }).wind;
      if (frame === 0.6 * fps) assert.ok(wind > 0.82 && wind < 0.85);
      if (frame === 1.2 * fps) assert.ok(wind > 0.99);
    }
    hands.update(0, { use: false, holding: false, eye }, body, pantry);
    assert.equal(hands.puffSpeed, 0);
    assert.deepEqual(hands.air, { x: 0, y: 0, z: 0 });
  }
});

for (const key of [2, 3]) test(`${key === 2 ? "Feather" : "Air"} moves loose sugar near the pointer even away from the fly`, () => {
  const { hands, pantry, fly, eye } = setup();
  selectTrayTool(hands, key);
  const food = pantry.drop("sugar", 10, 0);
  const far = pantry.drop("laced", 60, 0);
  const first = food.pile!.grains[0];
  const before = structuredClone(food.pile);
  const distant = structuredClone(far.pile);
  hands.movePointer({ x: 9.8, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  const input = { eye, use: false, holding: false, liftOnRelease: true };
  hands.update(1 / 60, input, fly, pantry);
  pantry.update(1 / 60);
  assert.deepEqual(food.pile, before);
  input.holding = true;
  for (let i = 0; i < 12; i++) {
    hands.update(1 / 60, input, fly, pantry);
    pantry.update(1 / 60);
  }
  assert.ok(first.dx > 0);
  assert.ok(food.pile!.moving);
  assert.deepEqual(far.pile, distant);
  assert.equal(food.amount, 1);
  assert.equal(hands.stroke, 0);
  input.holding = false;
  hands.update(1 / 60, input, fly, pantry);
  pantry.update(1);
  assert.equal(food.pile!.moving, false);
});

test("Air resets on another press, a tool change or a move to another place", () => {
  const { hands, update } = setup();
  selectTrayTool(hands, 3);
  update(0.6, true);
  assert.equal(hands.puffSpeed, 875);
  update(0, true);
  assert.equal(hands.puffSpeed, 450);
  selectTrayTool(hands, 2);
  update(0, true);
  assert.equal(hands.puffSpeed, 0);
  selectTrayTool(hands, 3);
  update(0, true);
  assert.equal(hands.puffSpeed, 450);
  hands.clear();
  assert.equal(hands.puffSpeed, 0);
  assert.deepEqual(hands.air, { x: 0, y: 0, z: 0 });
});

test("a hidden hand stops all contact, including the resting feather, but food already falling lands", () => {
  const { hands, pantry, fly, eye, update } = setup();
  const contacts = new Contacts();
  hands.movePointer(fly.position, { x: 0, y: 1, z: 0 });
  update(0, true);
  hands.clearEvents();
  for (const i of [0, 1, 2, 3, 4]) {
    selectTrayTool(hands, i);
    for (const holding of [true, false]) {
      hands.update(0.02, { inactive: true, use: true, holding, eye }, fly, pantry);
      assert.ok(hands.inactive && !hands.stroking && !hands.blowing);
      assert.equal(hands.stroke, 0);
      assert.equal(hands.reach(fly, hands.air), 0);
      hands.touch(fly, contacts);
      assert.equal(contacts.count, 0);
    }
  }
  assert.equal(hands.events.dropped, null);
  assert.ok(!hands.ball.active);
  assert.equal(hands.events.landed, "sugar");
  selectTrayTool(hands, 2);
  update(0);
  hands.touch(fly, contacts);
  assert.equal(contacts.strongest, FEATHER_REST);
  update(0, true);
  hands.touch(fly, contacts);
  assert.equal(contacts.strongest, 1);
});

test("a Tray feather needs a press, stays put through a long stroke and lifts cleanly on release", () => {
  const { hands, pantry, fly, eye } = setup();
  const contacts = new Contacts();
  const frame = { eye, use: false, holding: false, liftOnRelease: true };
  selectTrayTool(hands, 2);
  hands.catchUp(fly);
  hands.update(0.02, frame, fly, pantry);
  assert.equal(hands.stroke, 0);
  assert.equal(hands.inactive, false);
  hands.touch(fly, contacts);
  assert.equal(contacts.count, 0);

  hands.movePointer(fly.position, { x: 0, y: 1, z: 0 });
  frame.holding = true;
  for (let i = 0; i < 60 * (POINTER_RETURN + 1); i++) hands.update(1 / 60, frame, fly, pantry);
  assert.equal(hands.following, false);
  assert.equal(hands.stroke, 1);
  hands.touch(fly, contacts);
  assert.equal(contacts.strongest, 1);

  frame.holding = false;
  hands.update(0.02, frame, fly, pantry);
  const after = new Contacts();
  hands.touch(fly, after);
  assert.equal(after.count, 0);
  assert.equal(hands.stroke, 0);
  assert.equal(hands.stroking, false);
});

test("putting away a held tool interrupts its stroke or puff on that frame", () => {
  const { hands, pantry, fly } = setup();
  const eye = { x: 0, y: 5, z: 0 };
  const contacts = new Contacts();
  const hold = (dt: number, inactive: boolean) => hands.update(dt, { inactive, use: false, holding: true, eye }, fly, pantry);
  hands.movePointer(fly.position, { x: 0, y: 1, z: 0 });
  selectTrayTool(hands, 2);
  hold(0, false);
  assert.ok(hands.stroking && hands.stroke > 0);
  hold(0, true);
  hands.touch(fly, contacts);
  assert.equal(contacts.count, 0);
  assert.equal(hands.stroke, 0);
  assert.ok(!hands.stroking);

  selectTrayTool(hands, 3);
  hold(1.2, false);
  assert.deepEqual(hands.air, { x: 0, y: -1300, z: 0 });
  hold(0, true);
  assert.equal(hands.puffSpeed, 0);
  assert.deepEqual(hands.air, { x: 0, y: 0, z: 0 });
  hold(0, false);
  assert.equal(hands.puffSpeed, 450);
});

for (const [tool, event, value] of [["feed", "dropped", "sugar"], ["swoop", "swooped", true]] as const) {
  test(`a Select press with ${tool} leaves one event for the frame's reactions`, () => {
    const { hands, update } = setup();
    hands.tool = TOOLS.findIndex((t) => t.id === tool);
    // Input uses the tool before the frame's regular update and reactions.
    update(0, true);
    assert.equal(hands.events[event], value);
    update(1 / 60);
    assert.equal(hands.events[event], value, "the regular update preserves the press for haptics");
    hands.clearEvents();
    update(1 / 60);
    assert.equal(hands.events[event], tool === "feed" ? null : false, "the next frame does not repeat it");
  });
}

test("food landing leaves one event across updates in the same frame", () => {
  const { hands, update } = setup();
  update(0, true);
  hands.clearEvents();
  update(0.2);
  assert.equal(hands.events.landed, "sugar");
  update(0);
  assert.equal(hands.events.landed, "sugar", "the landing stays until the frame's reactions");
  assert.equal(hands.events.dropped, null);
  hands.clearEvents();
  update(1 / 60);
  assert.equal(hands.events.landed, null, "the next frame does not repeat it");
});

test("the following Feed hand drops bitter sugar within reach of a resting mouth", () => {
  const { hands, pantry, update } = setup();
  hands.variants[hands.tool] = hands.current.variants.findIndex((v) => v.id === "laced");
  for (let i = 0; i < 120; i++) update(1 / 60);
  update(0, true);
  update(0.2);
  assert.equal(pantry.foods[0]?.kind, "laced");
  assert.equal(pantry.touching(0, 0, MOUTH_AHEAD * FLY_LENGTH, MOUTH_REACH)?.kind, "laced");
});

test("throwing while the ball is still active is blocked without another swoop event", () => {
  const { hands, update } = setup();
  hands.tool = TOOLS.findIndex((t) => t.id === "swoop");
  update(0, true);
  update(1 / 60);
  assert.equal(hands.events.swooped, true);
  assert.equal(hands.events.blocked, false);
  hands.clearEvents();
  update(0, true);
  assert.equal(hands.events.blocked, true);
  update(1 / 60);
  assert.equal(hands.events.blocked, true, "the refusal stays until the frame's reactions");
  assert.equal(hands.events.swooped, false);
  hands.clearEvents();
  update(1 / 60);
  assert.equal(hands.events.blocked, false, "the next frame does not repeat it");
  assert.equal(hands.events.swooped, false);
});

test("frame end clears every hands event even when a pause skips the regular update", () => {
  const { hands, update } = setup();
  update(0, true);
  update(0.2);
  hands.chooseTool(TOOLS.findIndex((t) => t.id === "swoop"));
  update(0, true);
  hands.chooseTool(0);
  hands.stepVariant(1);
  hands.stepVariant(-1);
  hands.stepVariant(-1);
  assert.deepEqual(hands.events, { dropped: "sugar", landed: "sugar", swooped: true, toolChanged: true, variantChanged: true, blocked: true });
  hands.clearEvents();
  assert.deepEqual(hands.events, { dropped: null, landed: null, swooped: false, toolChanged: false, variantChanged: false, blocked: false });
});

test("food dropped where the pointer is under a table falls from under its top onto the floor there", () => {
  const world = new World(DINER);
  const hands = new Hands(world);
  const pantry = new Pantry(world);
  const fly = { position: { x: -50, y: 0, z: 20 }, yaw: 0, onFeet: true };
  const eye = { x: -50, y: 3, z: 0 };
  hands.tool = TOOLS.findIndex((t) => t.id === "feed");
  hands.movePointer({ x: -50, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  hands.update(0, { use: true, holding: true, eye }, fly, pantry);
  const falling = hands.falling[0];
  assert.ok(falling.y < 72 && falling.floor === 0, `falls from ${falling.y} to ${falling.floor}`);
  for (let i = 0; i < 60; i++) hands.update(1 / 60, { use: false, holding: false, eye }, fly, pantry);
  assert.equal(pantry.foods.length, 1);
  assert.equal(pantry.foods[0].y, 0);
});

test("food lands on what is under it, and the hands say where and which way it faces, for its ripple", () => {
  const place: Place = { ...bare, solids: [{ name: "pot", footprint: { kind: "circle", x: 0, z: 30, r: 10 }, top: { kind: "flat", y: 12 } }] };
  const world = new World(place);
  const hands = new Hands(world);
  const pantry = new Pantry(world);
  const fly = { position: { x: 0, y: 0, z: 0 }, yaw: 0, onFeet: true };
  const eye = { x: 0, y: 5, z: -10 };
  hands.following = false;
  hands.pointer.x = 2;
  hands.pointer.y = 12;
  hands.pointer.z = 31;
  hands.update(0, { use: true, holding: true, eye }, fly, pantry);
  hands.clearEvents();
  let landed = false;
  for (let i = 0; i < 60 && !landed; i++) {
    hands.update(1 / 60, { use: false, holding: false, eye }, fly, pantry);
    landed = hands.events.landed === "sugar";
    hands.clearEvents();
  }
  assert.ok(landed);
  assert.deepEqual(hands.landedAt, { x: 2, y: 12, z: 31 });
  assert.deepEqual(hands.landedNormal, { x: 0, y: 1, z: 0 });
});


test("the feather reaches another fly at the pointer, resting and stroking, but not beyond reach or off its feet", () => {
  const { hands, update } = setup();
  hands.tool = TOOLS.findIndex((t) => t.id === "feather");
  hands.movePointer({ x: 25, y: 0, z: 30 }, { x: 0, y: 1, z: 0 });
  const other = { position: { x: 25 + FEATHER_REACH / 2, y: 0, z: 30 }, onFeet: true };
  const air = { x: 0, y: 0, z: 0 };
  update(0);
  assert.equal(hands.stroke, 0, "the followed fly is far from the pointer");
  assert.equal(hands.reach(other, air), FEATHER_REST);
  update(0, true);
  assert.equal(hands.reach(other, air), 1);
  assert.deepEqual(air, { x: 0, y: 0, z: 0 });
  assert.equal(hands.reach({ ...other, onFeet: false }, air), 0);
  other.position.x = 25 + FEATHER_REACH + 0.1;
  assert.equal(hands.reach(other, air), 0);
});

for (const [variant, speed] of Object.entries(PUFF_SPEED)) {
  test(`a ${variant} puff adds air at another fly and leaves a fly outside the puff alone`, () => {
    const { hands, update } = setup();
    hands.tool = TOOLS.findIndex((t) => t.id === "blow");
    hands.variants[hands.tool] = hands.current.variants.findIndex((v) => v.id === variant);
    hands.movePointer({ x: 30, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    update(0, true);
    const air = { x: 2, y: 3, z: 4 };
    const other = { position: { x: 30 + PUFF_RADIUS / 2, y: 0, z: 0 }, onFeet: false };
    assert.equal(hands.reach(other, air), 0);
    assert.deepEqual(air, { x: 2 + hands.puffDirection.x * speed / 2, y: 3 + hands.puffDirection.y * speed / 2, z: 4 + hands.puffDirection.z * speed / 2 });
    const far = { x: 2, y: 3, z: 4 };
    other.position.x = 30 + PUFF_RADIUS;
    hands.reach(other, far);
    assert.deepEqual(far, { x: 2, y: 3, z: 4 });
    update(0);
    hands.reach({ ...other, position: hands.pointer }, far);
    assert.deepEqual(far, { x: 2, y: 3, z: 4 }, "releasing stops the puff");
  });
}

for (const kind of ["coffee", "laced"] as const) {
  test(`Feed drops ${kind} through the usual kind controls, and it lands as that kind`, () => {
    const world = new World(bare);
    const hands = new Hands(world);
    const pantry = new Pantry(world);
    hands.variants[0] = TOOLS[0].variants.findIndex((v) => v.id === kind);
    assert.ok(hands.variants[0] >= 0);
    const fly = { position: { x: 0, y: 0, z: 0 }, yaw: 0, onFeet: true };
    const eye = { x: 0, y: 5, z: -10 };
    hands.update(0, { use: true, holding: true, eye }, fly, pantry);
    assert.equal(hands.events.dropped, kind);
    hands.update(1, { use: false, holding: false, eye }, fly, pantry);
    assert.deepEqual(pantry.foods.map((f) => f.kind), [kind]);
  });
}

test("Feed makes every food and scent drop available from the start", () => {
  const { hands, pantry, update } = setup();
  const ids = [hands.variant.id];
  while (hands.stepVariant(1)) ids.push(hands.variant.id);
  assert.deepEqual(ids, [...FEED_KINDS.map(({ id }) => id), "clear"]);
  for (const { id } of FEED_KINDS) {
    hands.variants[0] = hands.current.variants.findIndex((v) => v.id === id);
    hands.clearEvents();
    update(0, true);
    assert.equal(hands.events.dropped, id);
    update(1);
    assert.equal(pantry.foods.at(-1)?.kind, id);
  }
});

test("each smell-memory probe has one matching scent drop", () => {
  assert.deepEqual(Object.values(SCENT_DROPS).map((scent) => scent.memory).sort(), SMELL_MEMORY_DATA.smells.map((probe) => probe.smell).sort());
});

test("Feed's Clear dropped kind removes offerings and falling food, leaving patches and finds", () => {
  const world = new World(bare);
  const hands = new Hands(world);
  const pantry = new Pantry(world, [{ name: "jam", x: 0, z: 0, r: 3, sweet: 1 }]);
  const patch = pantry.foods[0];
  const found = pantry.add("crumb", 0, 0, 1, 0.8);
  pantry.drop("honey", 0, 0);
  pantry.drop("water", 10, 0);
  hands.falling.push({ kind: "sugar", x: 0, z: 0, y: 10, floor: 0, vy: 0 });
  hands.variants[0] = TOOLS[0].variants.findIndex((v) => v.id === "clear");
  assert.ok(hands.variants[0] >= 0, "clear is selectable through the usual kind controls");
  const fly = { position: { x: 0, y: 0, z: 0 }, yaw: 0, onFeet: true };
  const eye = { x: 0, y: 5, z: 10 };
  hands.update(0, { use: true, holding: true, eye }, fly, pantry);
  hands.update(1, { use: false, holding: false, eye }, fly, pantry);
  assert.deepEqual(pantry.foods, [patch, found]);
  assert.equal(hands.falling.length, 0);
  assert.equal(hands.events.dropped, null, "clear never tries to drop a food kind");
  assert.equal(hands.events.landed, null);
  hands.update(0, { use: true, holding: true, eye }, fly, pantry);
  assert.deepEqual(pantry.foods, [patch, found], "clearing an empty table is harmless");
});

test("tools keep their wire codes across reordering, and unknown codes select no tool", () => {
  const codes = TOOLS.map((_, i) => toolToWire(i));
  assert.equal(new Set(codes).size, TOOLS.length, "each its own");
  for (let i = 0; i < TOOLS.length; i++) assert.equal(toolFromWire(codes[i]), i);
  // The codes released builds send keep their meaning (the Sky taking Light's and Weather's): an older device reads them as it always has.
  for (const [code, id] of ["feed", "swoop", "feather", "blow", "sky", "sky", "view", "place", "finger"].entries()) assert.equal(TOOLS[toolFromWire(code)].id, id);
  assert.equal(toolFromWire(9), -1, "retired tools have no world action");
  assert.equal(toolFromWire(10), -1);
  assert.equal(toolFromWire(200), -1);
});

test("taken up while the hand waits by the fly, the fingertip comes to a spot just ahead of it and stays there, never drifting back", () => {
  const world = new World({ floor: { kind: "rect", hx: 500, hz: 500 }, solids: [], patches: [], start: { x: 0, z: 0, yaw: 0 }, ceiling: 300 });
  const hands = new Hands(world);
  const pantry = new Pantry(world);
  const fly = { position: { x: 0, y: 0, z: 0 }, yaw: 0, onFeet: true };
  const eye = { x: 0, y: 5, z: -10 };
  hands.tool = TOOLS.findIndex((t) => t.id === "finger");
  hands.update(1 / 60, { use: false, holding: false, eye }, fly, pantry);
  assert.equal(hands.following, false);
  assert.ok(hands.pointer.z > MOUTH_AHEAD * FLY_LENGTH + FINGER_HALF_WIDTH, `at ${hands.pointer.z}`);
  const at = hands.pointer.z;
  fly.position.z = 30;
  for (let t = 0; t < POINTER_RETURN + 1; t += 0.5) hands.update(0.5, { use: false, holding: false, eye }, fly, pantry);
  assert.equal(hands.pointer.z, at);
});
