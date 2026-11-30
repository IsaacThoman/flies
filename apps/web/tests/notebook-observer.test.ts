import assert from "node:assert/strict";
import { test } from "node:test";
import { Rhythm } from "@fly/body";
import type { BrainDriver } from "@fly/contracts";
import { FOODS, FOUND_TASTES, TABLE_RADIUS, WORLDS, World, withPieces } from "@fly/world";
import type { Food, Piece } from "@fly/world";
import { Moments } from "../src/journal/moments.ts";
import type { Moment } from "../src/journal/moments.ts";
import { Photos } from "../src/journal/photos.ts";
import { memoryShelf, SMALL } from "../src/journal/store.ts";
import { Notebook } from "../src/notebook/notebook.ts";
import { Witness } from "../src/notebook/witness.ts";
import { Life } from "../src/life.ts";
import { CATALOG, entryForMemory, entryForMoment } from "../src/notebook/catalog.ts";
import type { NotebookEntry } from "../src/notebook/catalog.ts";
import { NotebookObserver } from "../src/notebook/observer.ts";
import type { NotebookContext, WalkedOntoPiece } from "../src/notebook/observer.ts";
import { PLACES } from "../src/places/catalog.ts";
import type { PlaceId } from "../src/places/catalog.ts";

const brain: BrainDriver = {
  status: "running", error: null, neurons: 0, connections: 0, eyes: null, regionRates: new Float32Array(0),
  state: null, stateAt: 0, tick() {}, dispose() {},
};

function setup(place: PlaceId = "picnic", kit: readonly Piece[] = []) {
  const life = new Life(new World(withPieces(WORLDS[place], kit)), brain);
  const context: NotebookContext = {
    place, dayKey: "2026-12-01", kit, rain: false, leaf: false, bubble: false, gust: false, shadow: false, snow: false,
    featherFace: false, swoop: false, onFinger: false, carried: false, peers: [],
  };
  const found: string[] = [];
  const observer = new NotebookObserver();
  const emit = (entry: NotebookEntry) => found.push(entry.id);
  const step = (dt = 0.1, onto?: WalkedOntoPiece) => observer.watch(life, context, dt, emit, onto);
  const seen = (id: string) => found.includes(id);
  return { life, body: life.body, context, step, found, seen };
}

test("the catalog's meal detectors use observed bites for all edible food names", () => {
  const { life } = setup();
  const moments = new Moments();
  const out: Moment[] = [];
  const foods = new Set<string>(Object.keys(FOUND_TASTES));
  for (const food of Object.values(FOODS)) if (food.sweet > 0 && food.bitter === 0) foods.add(food.name.toLowerCase());
  for (const place of Object.values(WORLDS)) for (const patch of place.patches) {
    if (patch.sweet > 0 && !patch.bitter) foods.add(patch.name.toLowerCase());
  }
  const found = new Set<string>();
  for (const name of foods) {
    life.senses.tasting.food = { name } as Food;
    life.eating = true;
    life.sweetBite = null;
    moments.watch(life, 1 / 60, out);
    assert.equal(out.length, 0, `${name} contact isn't a bite`);
    life.sweetBite = life.senses.tasting.food;
    moments.watch(life, 1 / 60, out);
    const entry = entryForMoment(out.pop()!.key);
    assert.equal(entry?.chapter, "Meals", name);
    found.add(entry!.id);
  }
  assert.deepEqual(found, new Set(CATALOG.filter((e) => e.chapter === "Meals").map((e) => e.id)));
  for (const key of ["meal:water", "meal:coffee", "meal:bitter sugar", "meal:espresso", "meal:unknown", "walk"]) {
    assert.equal(entryForMoment(key), undefined, key);
  }
});

test("every place arrival is observed by Moments, and a chosen destination is not an arrival", () => {
  const { life } = setup();
  for (const { id, name } of PLACES) {
    const moments = new Moments();
    const out: Moment[] = [];
    life.move(WORLDS[id]);
    moments.watch(life, 0.1, out);
    assert.equal(out.length, 0);
    moments.arrived(id, name, out);
    assert.equal(entryForMoment(out[0].key)?.id, `place:${id}`);
  }
});

test("first flight, groom, jump, sleep and climb share Journal detection", () => {
  for (const [id, missed, met] of [
    ["flight", (life) => { life.activity = "falling"; }, (life) => { life.activity = "flying"; }],
    ["groom", (life) => { life.activity = "waiting"; }, (life) => { life.activity = "grooming"; }],
    ["sleep", (life) => { life.activity = "resting"; }, (life) => { life.activity = "sleeping"; }],
    ["escape", (life) => { life.body.events.tookOff = true; }, (life) => { life.body.events.jumped = true; }],
    ["climb", (life) => { life.body.events.landed = true; }, (life) => { life.walkedOnto = 0; }],
  ] satisfies [string, (life: Life) => void, (life: Life) => void][]) {
    const { life } = setup();
    const out: Moment[] = [];
    const moments = new Moments();
    missed(life);
    moments.watch(life, 1, out);
    assert.equal(out.length, 0, id);
    met(life);
    moments.watch(life, 1, out);
    assert.equal(entryForMoment(out[0].key)?.id, id);
  }
});

test("walking needs displacement, and its metre starts over at midnight", () => {
  const { life, context, step, seen } = setup();
  life.activity = "walking";
  step();
  assert.equal(seen("walk"), false);
  life.walkedStep = 500;
  step();
  assert.equal(seen("walk"), true);
  context.dayKey = "2026-12-02";
  step();
  assert.equal(seen("walk:metre"), false);
  step();
  assert.equal(seen("walk:metre"), true);
});

test("backing needs movement along the rearward axis", () => {
  const { life, body, step, found } = setup();
  life.activity = "backing";
  life.walkedStep = 1;
  body.groundSpeed = 1;
  step();
  assert.deepEqual(found, []);
  body.groundSpeed = -1;
  step();
  assert.deepEqual(found, ["backing"]);
});

test("the table edge is reached on foot, not by placement", () => {
  const { life, body, step, seen } = setup();
  life.setDown(TABLE_RADIUS - 5, 0, 0);
  step();
  assert.equal(seen("edge"), false);
  body.position.x = TABLE_RADIUS - 20;
  step();
  body.position.x = TABLE_RADIUS - 5;
  life.activity = "walking";
  life.walkedStep = 0.5;
  step();
  assert.equal(seen("edge"), true);
});

test("the build-use witness listens only to walking and can hear repeat transitions", () => {
  const { life, body, step, found } = setup("picnic", [{ x: 0, z: 150, turns: 0, y: 0, kind: "tile-yellow" }]);
  const index = life.world.place.solids.length - 1;
  const walked: string[] = [];
  const onto: WalkedOntoPiece = (kind, entry) => walked.push(`${kind}/${entry?.id}`);
  body.surface.solid = index;
  step(0.1, onto);
  body.events.landed = true;
  step(0.1, onto);
  assert.deepEqual(walked, []);
  assert.deepEqual(found, ["kit:tile"]);
  body.events.landed = false;
  life.walkedOnto = index;
  step(0.1, onto);
  life.walkedOnto = -1;
  step(0.1, onto);
  life.walkedOnto = index;
  step(0.1, onto);
  assert.deepEqual(walked, ["tile-yellow/kit:tile", "tile-yellow/kit:tile"]);
  assert.deepEqual(found, ["kit:tile"]);
});

for (const entry of CATALOG) {
  const detector = entry.detector;
  if (detector.kind === "piece") for (const kind of detector.pieces) {
    test(`a ${kind} sighting requires moving onto that kit piece`, () => {
      const { life, body, step, seen } = setup("picnic", [{ x: 0, z: 150, turns: 0, y: 0, kind }]);
      const index = life.world.place.solids.length - 1;
      body.surface.solid = index;
      step();
      assert.equal(seen(entry.id), false, "stationary support");
      life.walkedOnto = life.world.solids.findIndex((s) => s.name === "crumb");
      step();
      assert.equal(seen(entry.id), false, "a static crumb is never a kit piece");
      life.walkedOnto = index;
      step();
      assert.equal(seen(entry.id), true);
    });
  }
  if (detector.kind === "support") test(`the ${detector.place} spot requires arriving on its named solid`, () => {
    const { life, body, step, seen } = setup(detector.place);
    const index = life.world.solids.findIndex((s) => s.name === detector.solid);
    assert.notEqual(index, -1, "the catalog names a real collider");
    body.surface.solid = index;
    step();
    assert.equal(seen(entry.id), false, "standing there");
    life.walkedOnto = life.world.solids.findIndex((s) => s.name !== detector.solid);
    step();
    assert.equal(seen(entry.id), false, "another solid");
    life.walkedOnto = -1;
    body.events.landed = true;
    step();
    assert.equal(seen(entry.id), true);
  });
}

for (const [ahead, id] of [[1, "takeoff:forward"], [-1, "takeoff:backward"]] as const) {
  test(`${id} follows the body jump rather than the direction signal alone`, () => {
    const { life, body, step, seen } = setup();
    life.intent.takeOffAhead = ahead;
    body.events.tookOff = true;
    step();
    assert.equal(seen(id), false);
    body.events.jumped = true;
    body.mode = "airborne";
    step();
    assert.equal(seen(id), true);
    assert.equal(seen(ahead === 1 ? "takeoff:backward" : "takeoff:forward"), false);
  });
}

test("a crossing requires a powered launch and real across-table displacement", () => {
  const { life, body, step, seen } = setup();
  body.position.x = -280;
  step();
  body.events.tookOff = true;
  body.events.jumped = true;
  body.mode = "airborne";
  life.activity = "falling";
  step();
  body.events.tookOff = body.events.jumped = false;
  body.position.x = 225;
  step();
  assert.equal(seen("flight:crossing"), false);
  life.activity = "flying";
  step();
  assert.equal(seen("flight:crossing"), true);
});

test("a high landing needs actual contact above the launch point", () => {
  const { life, body, step, seen } = setup();
  step();
  body.events.tookOff = true;
  body.mode = "airborne";
  step();
  assert.equal(seen("ledge"), true);
  body.events.tookOff = false;
  body.position.y += 30;
  life.activity = "flying";
  step();
  assert.equal(seen("land:high"), false);
  body.mode = "standing";
  body.events.landed = true;
  step();
  assert.equal(seen("land:high"), true);
});

test("jumping and just being airborne are not walking off a ledge", () => {
  const { body, step, seen } = setup();
  step();
  body.events.tookOff = body.events.jumped = true;
  body.mode = "airborne";
  step();
  assert.equal(seen("ledge"), false);
  body.events.tookOff = body.events.jumped = false;
  step();
  assert.equal(seen("ledge"), false);
});

test("a pause needs sustained stillness", () => {
  const { life, body, step, seen } = setup();
  life.activity = "resting";
  step(1);
  body.turnRate = 1;
  step(0.1);
  body.turnRate = 0;
  step(1);
  assert.equal(seen("rest"), false);
  step(1);
  assert.equal(seen("rest"), true);
});

test("waking and sleeping through rain use the rhythm and a real drop", () => {
  const { life, context, step, seen } = setup();
  life.activity = "resting";
  life.rhythm = new Rhythm(2);
  context.rain = true;
  step();
  assert.equal(seen("wake"), false);
  assert.equal(seen("sleep:rain"), false);
  life.rhythm.step(301, false);
  life.activity = "sleeping";
  step();
  assert.equal(seen("sleep:rain"), false, "sleep must precede the contact");
  step();
  assert.equal(seen("sleep:rain"), true);
  life.rhythm.step(0.1, true);
  life.activity = "walking";
  step();
  assert.equal(seen("wake"), true);
});

for (const [signal, id] of [
  ["rain", "rain"], ["gust", "gust"], ["shadow", "shadow"], ["leaf", "leaf:brush"], ["bubble", "bubble"], ["snow", "snow"], ["featherFace", "feather:face"],
] as const) {
  test(`${id} follows its source event`, () => {
    const { context, step, found } = setup();
    step();
    assert.deepEqual(found, []);
    context[signal] = true;
    step();
    step();
    assert.deepEqual(found, [id]);
  });
}

test("finger sights require boarding on foot or a moving carry", () => {
  const { life, body, context, step, found } = setup();
  context.onFinger = true;
  const solid = life.world.place.solids.length;
  body.surface.solid = solid;
  step();
  assert.deepEqual(found, []);
  life.walkedOnto = solid;
  step();
  assert.deepEqual(found, ["finger:board"]);
  context.carried = true;
  step();
  assert.deepEqual(found, ["finger:board", "finger:ride"]);
});

test("only a real jump during an approach records a swoop jump", () => {
  const { body, context, step, seen } = setup();
  context.swoop = true;
  body.events.tookOff = true;
  step();
  assert.equal(seen("swoop"), false);
  body.events.jumped = true;
  step();
  assert.equal(seen("swoop"), true);
});

test("companions need proximity dwell, actual contact or bites from the same food", () => {
  const { life, body, context, step, seen } = setup();
  const other = new Life(life.world, brain);
  context.peers = [life, other];
  life.sweetBite = life.pantry.foods[0];
  other.sweetBite = life.pantry.foods[1];
  const near = life.crowd.add()!;
  near.x = body.position.x + 5;
  near.y = body.position.y;
  near.z = body.position.z;
  step(0.25);
  assert.equal(seen("company:near"), false);
  assert.equal(seen("company:meal"), false, "different food");
  assert.equal(seen("company:bump"), false, "no contact");
  step(0.25);
  assert.equal(seen("company:near"), true);
  life.crowd.touch = 0.3;
  other.sweetBite = life.sweetBite;
  step();
  assert.equal(seen("company:bump"), true);
  assert.equal(seen("company:meal"), true);
});

test("photo offers rank present activity before its setting and require a genuine sighting", () => {
  const kit = [{ kind: "tile-blue", x: 0, z: 0, turns: 0, y: 0 }] as const;
  const { life, context, body } = setup("picnic", kit);
  const notebook = new Notebook(null, "fly");
  const photos = new Photos(Promise.resolve({ shelf: memoryShelf(), keeping: SMALL }), "fly");
  const witness = new Witness(notebook, photos, life, "fly", true);
  const matches = (visible = true) => witness.photoMatches(context, () => visible);

  body.surface.solid = life.world.place.solids.length - 1;
  life.activity = "grooming";
  const nearby = life.crowd.add()!;
  Object.assign(nearby, body.position);
  witness.watch(context, 0.25, 1, 1);
  assert.deepEqual(matches(), [], "standing on a piece, a brief groom and a passing neighbour grant nothing");
  life.walkedOnto = body.surface.solid;
  witness.watch(context, 0.25, 2, 2);
  const kitEntry = CATALOG.find((e) => e.detector.kind === "piece" && e.detector.pieces.includes("tile-blue"))!;
  assert.deepEqual(matches(), ["groom", kitEntry.id, "company:near"]);
  assert.deepEqual(matches(false), ["groom", kitEntry.id], "a neighbour outside the picture is skipped");

  life.activity = "feeding";
  life.sweetBite = { name: "Spilt sugar" } as Food;
  life.walkedOnto = -1;
  witness.watch(context, 0.1, 3, 3);
  assert.deepEqual(matches(), ["meal:sugar", kitEntry.id, "company:near"], "the first real bite grants and offers the canonical meal");

  body.surface.solid = life.world.place.solids.length;
  context.onFinger = true;
  life.walkedOnto = body.surface.solid;
  life.sweetBite = null;
  life.activity = "resting";
  life.crowd.clear();
  witness.watch(context, 0.1, 4, 4);
  life.walkedOnto = -1;
  context.carried = true;
  witness.watch(context, 0.1, 5, 5);
  assert.deepEqual(matches(), ["finger:ride", "finger:board"]);
  context.carried = false;
  witness.watch(context, 0.1, 6, 6);
  assert.deepEqual(matches(), ["finger:board"], "a stationary fingertip is still in the picture");
});

test("a memory export must have an actual changed factor", () => {
  const bytes = new Uint8Array(29);
  const header = new DataView(bytes.buffer);
  header.setUint32(0, 0x4d594c46, true);
  header.setUint32(4, 1, true);
  header.setUint32(12, 10, true);
  header.setUint32(20, 1, true);
  bytes[28] = 255;
  assert.equal(entryForMemory(bytes), undefined);
  assert.equal(entryForMemory(bytes.subarray(0, 24)), undefined, "short payload");
  bytes[28] = 254;
  assert.equal(entryForMemory(bytes)?.id, "memory:changed");
  const dense = new Uint8Array(34);
  dense.set(bytes.subarray(0, 24));
  const denseHeader = new DataView(dense.buffer);
  denseHeader.setUint32(16, 1, true);
  denseHeader.setUint32(20, 10, true);
  dense.fill(255, 24);
  assert.equal(entryForMemory(dense), undefined);
  dense[31] = 0;
  assert.equal(entryForMemory(dense)?.id, "memory:changed");
});
