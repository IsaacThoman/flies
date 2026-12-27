// Each fly is one fly from launch to launch: its record comes back as it was
// saved, with the time away lived out by the body's own sums; a record from
// another build, or a broken one, never stops the game; and each fly keeps its
// own record however the others come and go.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { BrainDriver } from "@fly/contracts";
import { FLY_HEIGHT, HUNGER, RHYTHM, Rhythm, SUMMER, THIRST_START, createIntent, pressureLeftAlone, usualPressure } from "@fly/body";
import { PICNIC, Pantry, World, createPicnic } from "@fly/world";
import { checkBody, checkReach } from "../../../scripts/fuzz/body.ts";
import { MirroredBrain, unmirrored } from "../src/brain/mirror.ts";
import { COMPANION_RETRIES, Company } from "../src/company.ts";
import { FLY_LIMIT, FLY_NAME_MAX, FLY_VERSION, KEEP_EVERY, LEARNED_VERSION, Remembered, flySlotKey, fromBase64, liveAway, loadFly, mirroredFly, newDeviceKey, newRecap, note, parseFly, readFly, restore, saveFly, toBase64 } from "../src/fly-record.ts";
import { Life, flyNeeds } from "../src/life.ts";
import { sceneFor } from "../src/places/edition.ts";
import { SaveStore } from "../src/save-store.ts";
import { clockHours } from "../src/scene/light.ts";
import { browserStorage } from "../src/settings.ts";

function memory(saved: Record<string, string> = {}) {
  return {
    saved,
    getItem: (key: string) => saved[key] ?? null,
    setItem: (key: string, value: string) => {
      saved[key] = value;
    },
  };
}

/** A brain that runs until it is told it failed. */
const brain = (): BrainDriver & { status: BrainDriver["status"] } => ({
  status: "running", error: null, neurons: 0, connections: 0, eyes: null,
  regionRates: new Float32Array(), state: null, stateAt: 0, tick() {}, dispose() {},
});

let ids = 0;
const make = () => (++ids).toString(16).padStart(32, "0");

const HOUR = 3_600_000;
/** Midday on a summer's day, local time. */
const NOON = new Date(2026, 6, 1, 12).getTime();

function life(pace: "lively" | "natural" = "lively", at = NOON) {
  const l = new Life(createPicnic(), brain());
  l.rhythm = new Rhythm(clockHours(new Date(at)), SUMMER, undefined, pace);
  return l;
}

test("a fly comes back as it was saved: its id, its body and where it stood", () => {
  const store = memory();
  const fly = loadFly(0, NOON, make, store);
  assert.equal(fly.body, null, "a new fly has lived nothing yet");
  assert.ok(store.saved["flies.fly.0"], "a new fly is saved at once, so it is the same fly from now on");
  const before = life();
  before.hunger.level = 0.31;
  before.hunger.fullness = 0.42;
  before.thirst.level = 0.64;
  before.rhythm!.pressure = 0.53;
  before.setDown(30, -20, 1.2);
  note(fly, before, "picnic", NOON);
  assert.ok(saveFly(0, fly, store));
  const saved = JSON.parse(store.saved["flies.fly.0"]);
  assert.equal(saved.v, FLY_VERSION);

  const again = loadFly(0, NOON, make, store);
  assert.deepEqual(again, { ...fly, others: {} });
  const after = life();
  restore(again, after, NOON, SUMMER, "picnic", true);
  assert.deepEqual([after.hunger.level, after.hunger.fullness, after.thirst.level, after.rhythm!.pressure], [0.31, 0.42, 0.64, 0.53]);
  assert.deepEqual([after.body.position.x, after.body.position.z, after.body.yaw], [30, -20, 1.2]);
  assert.equal(after.body.position.y, before.body.position.y);
});

test("a legacy fly gets a stored name and a new name survives the next arrival", () => {
  const id = make();
  const key = "flies.fly.0";
  const store = memory({ [key]: JSON.stringify({ v: FLY_VERSION, id, born: NOON - HOUR, at: NOON - HOUR }) });
  const first = life();
  const remembered = new Remembered(make, store);
  remembered.arrive(0, first, NOON, SUMMER, "picnic", true);
  const suggested = remembered.get(0)?.name;
  assert.ok(suggested);
  assert.equal(JSON.parse(store.saved[key]).name, suggested);
  assert.equal(remembered.rename(0, "   ", first, "picnic", NOON), false);
  const name = "é🪰".repeat(FLY_NAME_MAX / 2);
  assert.equal(remembered.rename(0, `  ${name}extra  `, first, "picnic", NOON), true);
  assert.equal(loadFly(0, NOON, make, store).name, name);
  assert.equal(loadFly(0, NOON, make, store).id, id);
});

test("the needs readout uses body levels and times each modelled sleep state", () => {
  const fly = life();
  const rhythm = fly.rhythm!;
  fly.hunger.level = 0.9;
  fly.hunger.fullness = 0.1;
  fly.thirst.level = 0.3;
  rhythm.pressure = 0.8;
  rhythm.step(1, false);
  assert.deepEqual(flyNeeds(fly), {
    hunger: 0.9,
    thirst: 0.3,
    fullness: 0.1,
    pressure: rhythm.pressure,
    asleep: false,
    sleepStateSeconds: 1,
  });
  assert.notEqual(flyNeeds(fly).pressure, rhythm.felt);
  rhythm.step(RHYTHM.still - 1, false);
  assert.equal(flyNeeds(fly).asleep, true);
  assert.equal(flyNeeds(fly).sleepStateSeconds, 0);
  rhythm.step(2, false);
  assert.equal(flyNeeds(fly).sleepStateSeconds, 2);
  rhythm.step(1, true);
  assert.equal(flyNeeds(fly).asleep, false);
  assert.equal(flyNeeds(fly).sleepStateSeconds, 0);
});

test("only the fly whose antennae meet a detectable plume remembers its source smell", () => {
  const store = memory();
  const remembered = new Remembered(make, store);
  const fly = life();
  const other = life();
  remembered.arrive(0, fly, NOON, SUMMER, "picnic", true);
  remembered.arrive(1, other, NOON, SUMMER, "picnic", true);
  fly.pantry.reset([]);
  other.share(fly.pantry);
  fly.setDown(0, 0, 0);
  other.setDown(-40, 0, 0);
  const fruit = fly.pantry.drop("scent-fruit", 40, 0)!;
  fly.step(1 / 60, NOON);
  assert.deepEqual(remembered.metSmells(0), [], "fruit's trace odorants are below the sensory floor here");
  fruit.amount = 0;
  fly.pantry.drop("scent-banana", 0, 0);
  fly.smells = false;
  fly.step(1 / 60, NOON);
  assert.deepEqual(remembered.metSmells(0), []);
  fly.smells = true;
  fly.step(1 / 60, NOON);
  assert.deepEqual(remembered.metSmells(0), ["banana"], "banana's trace fruit odorants do not credit a fruit source");
  // The other fly is upwind of the drop.
  other.stimuli.wind = { x: 200, y: 0, z: 0 };
  other.step(1 / 60, NOON);
  assert.deepEqual(remembered.metSmells(1), []);
  remembered.save(0, fly, "picnic", NOON);
  assert.deepEqual(loadFly(0, NOON, make, store).metSmells, ["banana"]);
  assert.equal(loadFly(0, NOON, make, store).mealSmells, undefined, "a scent alone is not a meal");
  fly.onSweetBite?.();
  remembered.save(0, fly, "picnic", NOON);
  assert.deepEqual(loadFly(0, NOON, make, store).mealSmells, ["banana"]);
  assert.equal(fly.onSweetBite, undefined, "only the first observed bite records the air around it");
});

test("a new companion skips names already kept in another slot", () => {
  const store = memory();
  let id = 0;
  const sameSuggestion = () => ((++id) * 8).toString(16).padStart(32, "0");
  const remembered = new Remembered(sameSuggestion, store);
  for (const slot of [0, 1, 2, 3]) remembered.arrive(slot, life(), NOON, SUMMER, "picnic", true);
  const names = [0, 1, 2, 3].map((slot) => remembered.get(slot)?.name);
  assert.equal(new Set(names).size, 4);
  const nameless = { v: FLY_VERSION, id: "12345670", born: NOON, at: NOON };
  assert.notEqual(parseFly(nameless, NOON, ["Pip"])?.name, "Pip");
  assert.equal(parseFly({ ...nameless, name: "Pip" }, NOON, ["Pip"])?.name, "Pip");

  remembered.arrive(2, life(), NOON, SUMMER, "picnic", true);
  assert.equal(remembered.get(2)?.name, names[2]);
});

test("time away is lived out: hungrier and thirstier (to a point), the crop emptier, the sleep pressure as a fly left to itself would have it", () => {
  const store = memory();
  const fly = loadFly(0, NOON, make, store);
  const before = life();
  before.hunger.level = 0.1;
  before.hunger.fullness = 0.9;
  before.thirst.level = 0;
  before.rhythm!.pressure = 0.2;
  note(fly, before, "picnic", NOON);
  saveFly(0, fly, store);
  const later = NOON + 3 * HOUR;
  const after = life("lively", later);
  restore(loadFly(0, later, make, store), after, later, SUMMER, "picnic", true);
  assert.equal(after.hunger.level, HUNGER.start, "three hours away at hunger's pace: as hungry as a fly arrives, no more");
  assert.ok(after.hunger.fullness < 1e-6);
  assert.equal(after.thirst.level, THIRST_START, "and as thirsty as a fly arrives, no more");
  assert.equal(after.rhythm!.pressure, pressureLeftAlone(0.2, 12, 3 * 3600, SUMMER, "lively"));
  assert.ok(after.rhythm!.pressure > 0.2, "awake through a lively afternoon, it needs more sleep");

  // Away for days, it is as sleepy as the hour leaves any fly left to itself.
  const days = NOON + 5 * 24 * HOUR;
  const long = life("lively", days);
  restore(loadFly(0, days, make, store), long, days, SUMMER, "picnic", true);
  assert.ok(Math.abs(long.rhythm!.pressure - usualPressure(12, SUMMER, "lively")) < 1e-9);

  // Hidden while the game runs: the same sums, from the hour its clock stopped at.
  const hidden = life();
  hidden.rhythm!.pressure = 0.2;
  hidden.hunger.level = 0.1;
  hidden.thirst.level = 0;
  liveAway(hidden, 3 * 3600, hidden.rhythm!.hours, SUMMER);
  assert.deepEqual([hidden.hunger.level, hidden.thirst.level, hidden.rhythm!.pressure], [after.hunger.level, after.thirst.level, after.rhythm!.pressure]);

  // A fly that left thirstier than a new one comes back no less thirsty.
  const parched = life();
  parched.thirst.level = 0.9;
  liveAway(parched, 3 * 3600, 12, SUMMER);
  assert.ok(parched.thirst.level >= 0.9);
});

test("a clock gone backwards is no time away", () => {
  const store = memory();
  const fly = loadFly(0, NOON, make, store);
  const before = life();
  before.hunger.level = 0.2;
  before.hunger.fullness = 0.6;
  before.rhythm!.pressure = 0.3;
  note(fly, before, "picnic", NOON);
  saveFly(0, fly, store);
  const earlier = NOON - 5 * HOUR;
  const after = life("lively", earlier);
  restore(loadFly(0, earlier, make, store), after, earlier, SUMMER, "picnic", true);
  assert.deepEqual([after.hunger.level, after.hunger.fullness, after.rhythm!.pressure], [0.2, 0.6, 0.3]);
  const hidden = life();
  hidden.hunger.level = 0.2;
  liveAway(hidden, -3600, 12, SUMMER);
  assert.equal(hidden.hunger.level, 0.2);
});

test("its sleep pressure is kept at the pace it was built at; another pace starts as sleepy as that pace leaves it", () => {
  const store = memory();
  const fly = loadFly(0, NOON, make, store);
  const before = life("lively");
  before.rhythm!.pressure = 0.9;
  note(fly, before, "picnic", NOON);
  saveFly(0, fly, store);
  const after = life("natural");
  const usual = after.rhythm!.pressure;
  restore(loadFly(0, NOON + HOUR, make, store), after, NOON + HOUR, SUMMER, "picnic", true);
  assert.equal(after.rhythm!.pressure, usual);
});

test("where it stood only where it is again, alone, and still on the table", () => {
  const store = memory();
  const fly = loadFly(0, NOON, make, store);
  const before = life();
  before.setDown(25, 10, 0.5);
  note(fly, before, "picnic", NOON);
  const start = createPicnic().place.start;
  const at = (l: Life) => [l.body.position.x, l.body.position.z];
  for (const [here, alone] of [["kitchen", true], ["picnic", false]] as const) {
    const after = life();
    restore(fly, after, NOON, SUMMER, here, alone);
    assert.deepEqual(at(after), [start.x, start.z], `${here}, ${alone ? "alone" : "at a table"}: where the place starts it`);
  }
  fly.where = { place: "picnic", x: 1e6, y: 0, z: 0, yaw: 0 };
  const off = life();
  restore(fly, off, NOON, SUMMER, "picnic", true);
  assert.deepEqual(at(off), [start.x, start.z], "a spot off the table (a place changed since) is not stood on");
});

test("a fly saved on a floor now occupied by an object can walk again and keeps its identity and memory", async () => {
  const walk = { ...createIntent(), live: true, walking: true, speed: 5 };
  const still = { air: { x: 0, y: 0, z: 0 }, meal: null };
  for (const [edition, place, x, z] of [
    ["web", "lab", -386, -162],       // wash bottle
    ["tv", "picnic", 181, -83],       // jam
    ["tv", "windowsill", 66, 22],     // the old start, now under the peach
    ["full", "restaurant", 92, -89],  // restaurant floor, now inside the café tumbler
  ] as const) {
    const old = {
      v: 1, id: "12345678", name: "Pip", born: NOON - HOUR, at: NOON,
      body: { hunger: 0.31, fullness: 0.42, thirst: 0.64, sleep: null },
      where: { place, x, y: 0, z, yaw: 0.5 }, learned: { v: 1, data: "AQID" },
    };
    const store = memory({ "flies.fly.0": JSON.stringify(old) });
    const world = new World(sceneFor(place, edition).place);
    const taken: Uint8Array[] = [];
    const after = new Life(world, { ...brain(), importMemory: async (m) => (taken.push(m), true) });
    const remembered = new Remembered(make, store);
    remembered.arrive(0, after, NOON, SUMMER, place, true);
    const start = world.place.start;
    assert.deepEqual(after.body.position, { x: start.x, y: world.heightAt(start.x, start.z, start.y), z: start.z }, place);
    assert.equal(after.body.yaw, start.yaw);
    assert.deepEqual(taken, [Uint8Array.of(1, 2, 3)]);
    await remembered.save(0, after, place, NOON);
    const saved = loadFly(0, NOON, make, store);
    assert.deepEqual(saved.where, { place, ...after.body.position, yaw: start.yaw });
    assert.deepEqual([saved.id, saved.name, saved.born, saved.body, saved.learned], [old.id, old.name, old.born, old.body, old.learned]);
    for (let step = 0; step < 120; step++) after.body.step(walk, still, 1 / 60);
    assert.ok(Math.hypot(after.body.position.x - start.x, after.body.position.z - start.z) > 1, place);
  }
});

test("a low overhang or steep wall leaves the fly at its assigned arrival spot", () => {
  for (const [place, x, z, y] of [
    ["lab", -386, -162, 165],        // bottle top beneath its cap
    ["picnic", 182, -12, 0],         // a sliver of air under the apple
    ["restaurant", 124.5, -89, 98],  // the inside wall of the tumbler
  ] as const) {
    const after = new Life(new World(sceneFor(place, "full").place), brain());
    after.setDown(1, 2, 0.3);
    const fly = loadFly(0, NOON, make, memory());
    fly.where = { place, x, y, z, yaw: 1.2 };
    restore(fly, after, NOON, SUMMER, place, true);
    assert.deepEqual(after.body.position, { x: 1, y: 0, z: 2 }, place);
    assert.equal(after.body.yaw, 0.3);
  }
});

test("an airborne Windowsill save comes down clear of the succulent", () => {
  const world = new World(sceneFor("windowsill", "tv").place);
  const before = new Life(world, brain());
  Object.assign(before.body.position, { x: -177, y: 155, z: -6 });
  before.body.yaw = -0.75;
  before.body.mode = "airborne";
  checkBody(before.body, world);
  checkReach(before.body, world);
  const fly = loadFly(0, NOON, make, memory());
  note(fly, before, "windowsill", NOON);
  const after = new Life(world, brain());
  restore(fly, after, NOON, SUMMER, "windowsill", true);
  checkBody(after.body, world);
  checkReach(after.body, world);
});

test("a new overhang blocks a saved heading only where it crosses the head or abdomen", () => {
  const world = createPicnic();
  const fly = loadFly(0, NOON, make, memory());
  for (const [yaw, bottom, fits] of [
    [0, FLY_HEIGHT - 0.1, false], [Math.PI, FLY_HEIGHT - 0.1, false],
    [Math.PI / 2, FLY_HEIGHT - 0.1, true], [0, FLY_HEIGHT, true],
  ] as const) {
    // Both the centre and the end of the head clear this narrow lip.
    world.load({ ...PICNIC, solids: [{
      name: "lip", footprint: { kind: "box", x: 0, z: 0.7, hx: 0.2, hz: 0.05, angle: 0 },
      bottom, top: { kind: "flat", y: 3 },
    }] });
    fly.where = { place: "picnic", x: 0, y: 20, z: 0, yaw };
    const after = new Life(world, brain());
    after.setDown(4, 5, 0.3);
    restore(fly, after, NOON, SUMMER, "picnic", true);
    const { x, y, z } = after.body.position;
    assert.deepEqual([x, y, z, after.body.yaw], fits ? [0, 0, 0, yaw] : [4, 0, 5, 0.3]);
  }
});

test("a fresh save restores the right layer of the current place, even under another surface", () => {
  for (const [edition, place, x, z, below] of [
    ["web", "lab", -386, -162],            // bottle cap
    ["tv", "picnic", 181, -83],            // jam lid
    ["tv", "picnic", 188, -12],            // walkable slope on the apple
    ["tv", "picnic", 190, -12, 0],         // under the apple
    ["tv", "windowsill", 66, 22],          // peach
    ["full", "restaurant", 92, -89],       // water
    ["full", "restaurant", -56, -19, 4.8], // just enough room between cup and saucer
    ["full", "restaurant", -122, -19, 21], // lower arm of the cup handle
    ["rooms", "restaurant", 92, -89, 0],   // the room still has its original floor
  ] as const) {
    const world = new World(sceneFor(place, edition).place);
    const before = new Life(world, brain());
    before.setDown(x, z, 0.75, below);
    const store = memory();
    const fly = loadFly(0, NOON, make, store);
    note(fly, before, place, NOON);
    saveFly(0, fly, store);
    const after = new Life(world, brain());
    restore(loadFly(0, NOON, make, store), after, NOON, SUMMER, place, true);
    assert.deepEqual(after.body.position, before.body.position, `${edition} ${place} at ${x}, ${z}`);
    assert.equal(after.body.yaw, 0.75);
  }
});

test("the away recap follows the same need and clock sums as the restored body", () => {
  const night = NOON - 12 * HOUR;
  const before = life("natural", night);
  before.hunger.level = 0.1;
  before.thirst.level = 0;
  before.rhythm!.pressure = 0.9;
  const fly = loadFly(0, night - HOUR, make, memory());
  note(fly, before, "picnic", night);
  const recap = newRecap();
  const later = night + 2 * HOUR;
  const after = life("natural", later);
  restore(fly, after, later, SUMMER, "picnic", true, recap);
  assert.ok(Math.abs(recap.slept - 7200) < 1e-8);
  assert.deepEqual({ ...recap, slept: Math.round(recap.slept) }, { seconds: 7200, hungerRose: true, thirstRose: true, hunger: after.hunger.level, thirst: after.thirst.level, slept: 7200 });

  const changedPace = newRecap();
  restore(fly, life("lively", later), later, SUMMER, "picnic", true, changedPace);
  assert.equal(changedPace.slept, 0);
});

test("a broken record is a new fly; a broken part of one is a fresh part", () => {
  for (const broken of ["{", "null", "[]", "7", JSON.stringify({ v: 1 }), JSON.stringify({ v: 0, id: "ab".repeat(16) }), JSON.stringify({ v: 1.5, id: "ab".repeat(16) }), JSON.stringify({ v: 1, id: "not hex" })]) {
    const store = memory({ "flies.fly.2": broken });
    const fly = loadFly(2, NOON, () => "c".repeat(32), store);
    assert.equal(fly.id, "c".repeat(32), broken);
    assert.equal(fly.born, NOON);
    assert.equal(JSON.parse(store.saved["flies.fly.2"]).id, "c".repeat(32), "and it is saved as that");
  }
  const id = "ab".repeat(16);
  const store = memory({
    "flies.fly.0": JSON.stringify({ v: 1, id, born: "yesterday", at: null, body: { hunger: 2, fullness: 0.5, sleep: null }, where: { place: "moon", x: 0, y: 0, z: 0, yaw: 0 } }),
    "flies.fly.1": JSON.stringify({ v: 1, id, born: NOON - HOUR, at: NOON - HOUR, body: { hunger: 0.4, fullness: 0.5, sleep: { pressure: 0.5, pace: "frantic" } }, where: { place: "picnic", x: 1, y: 0, z: "two", yaw: 0 } }),
  });
  const zero = loadFly(0, NOON, make, store);
  assert.deepEqual([zero.id, zero.born, zero.at, zero.body, zero.where], [id, NOON, NOON, null, null]);
  const one = loadFly(1, NOON, make, store);
  assert.deepEqual([one.id, one.born, one.body, one.where], [id, NOON - HOUR, { hunger: 0.4, fullness: 0.5, thirst: null, sleep: null }, null]);
});

test("a record from a newer build keeps its identity and everything it holds, but none of its state is read", () => {
  const id = "ab".repeat(16);
  const learned = { v: 3, connectome: "x", data: "AAAA" };
  const store = memory({ "flies.fly.0": JSON.stringify({ v: FLY_VERSION + 1, id, born: NOON - HOUR, at: NOON - HOUR, body: { hunger: 0.1, fullness: 0.1, sleep: null }, where: null, learned }) });
  const fly = loadFly(0, NOON, make, store);
  assert.deepEqual([fly.id, fly.born, fly.body], [id, NOON - HOUR, null]);
  note(fly, life(), "picnic", NOON);
  saveFly(0, fly, store);
  const saved = JSON.parse(store.saved["flies.fly.0"]);
  assert.deepEqual(saved.learned, learned, "what this build doesn't know is carried through its saves");
  assert.equal(saved.v, FLY_VERSION);
});

test("a record grown past its limit isn't saved, and the one before it stays", () => {
  const store = memory();
  const fly = loadFly(0, NOON, make, store);
  const before = store.saved["flies.fly.0"];
  const big = { ...fly, others: { learned: "A".repeat(FLY_LIMIT) } };
  assert.equal(saveFly(0, big, store), false);
  assert.equal(store.saved["flies.fly.0"], before);
  assert.ok(saveFly(0, { ...fly, others: { learned: "A".repeat(FLY_LIMIT - 1000) } }, store));
});

test("each companion keeps its own record as others come and go", () => {
  const world = createPicnic();
  const pantry = new Pantry(world);
  const store = memory();
  const remembered = new Remembered(make, store);
  const company = new Company(
    world,
    brain,
    (c) => {
      c.life.rhythm = new Rhythm(12, SUMMER, undefined, "lively");
      remembered.arrive(c.slot, c.life, NOON, SUMMER, "picnic", true);
    },
    (c) => remembered.leave(c.slot, c.life, "picnic", NOON),
  );
  company.resize(3, pantry);
  assert.deepEqual(company.list.map((c) => c.slot), [1, 2, 3]);
  const id = (slot: number) => JSON.parse(store.saved[`flies.fly.${slot}`]).id as string;
  const [one, two, three] = [1, 2, 3].map(id);
  company.list[1].life.hunger.level = 0.05;
  // The middle one goes (its brain, and each new one, wouldn't run): the third moves up in line but stays the third fly.
  const middle = company.list[1];
  for (let time = 0; company.list.includes(middle); time += 100) {
    (unmirrored(middle.life.brain) as ReturnType<typeof brain>).status = "failed";
    company.tend(time);
  }
  assert.deepEqual(company.list.map((c) => c.slot), [1, 3]);
  assert.equal(JSON.parse(store.saved["flies.fly.2"]).body.hunger, 0.05, "the fly that went is kept as it went");
  for (const c of company.list) remembered.save(c.slot, c.life, "picnic", NOON);
  assert.deepEqual([1, 2, 3].map(id), [one, two, three], "no fly is saved over another");
  assert.equal(remembered.get(2), undefined);
  // More again: the fly that went comes back, as it was.
  company.resize(3, pantry);
  assert.deepEqual(company.list.map((c) => c.slot), [1, 3, 2]);
  assert.equal(remembered.get(2)?.id, two);
  assert.equal(company.list[2].life.hunger.level, 0.05);
  // Fewer: the last goes first, kept.
  company.resize(1, pantry);
  assert.deepEqual(company.list.map((c) => c.slot), [1]);
  assert.equal(remembered.get(3), undefined);
  assert.equal(id(3), three);
});

test("the flies are saved every half a minute while the game runs", () => {
  const remembered = new Remembered(make, memory());
  let saves = 0;
  for (let t = 0; t < 4 * KEEP_EVERY; t += 0.5) if (remembered.due(0.5)) saves++;
  assert.equal(saves, 4);
});

test("base64 goes both ways at every length, and anything else isn't read", () => {
  for (let n = 0; n < 7; n++) {
    const bytes = Uint8Array.from({ length: n }, (_, k) => (k * 97 + 255) & 255);
    const text = toBase64(bytes);
    assert.equal(text, Buffer.from(bytes).toString("base64"));
    assert.deepEqual(fromBase64(text), bytes);
  }
  for (const bad of ["abc", "ab!d", "a=bc", "===="]) assert.equal(fromBase64(bad), null);
});

test("new coordinates never place an older build in a solid, and its next save wins", () => {
  const store = memory();
  const fly = loadFly(0, NOON, make, store);
  fly.where = { place: "windowsill", x: -4, y: 0, z: 18, yaw: 1 };
  saveFly(0, fly, store);
  const payload = JSON.parse(store.saved["flies.fly.0"]);
  assert.equal(payload.where, null);
  assert.deepEqual(loadFly(0, NOON, make, store).where, fly.where);
  // An old build preserves unknown fields when it writes back.
  payload.where = { place: "windowsill", x: 66, y: 0, z: 22, yaw: 0.5 };
  assert.deepEqual(parseFly(payload, NOON)?.where, payload.where);
});

test("an unavailable place survives local and cloud checkpoints until another print is chosen", async () => {
  const where = { place: "restaurant", x: 0, y: 0, z: 28, yaw: 0.5 };
  for (const cloud of [false, true]) {
    const store = memory({ "flies.fly.0": JSON.stringify({ v: 1, id: "12345678", name: "Pip", born: NOON, at: NOON, where }) });
    const life = new Life(new World(sceneFor("lab", "tv").place), brain());
    const remembered = new Remembered(make, store, ["lab", "picnic", "windowsill"]);
    if (cloud) remembered.sync = {
      record: slot => slot ? null : loadFly(0, NOON, make, store),
      epoch: () => 1,
      checkpoint: (slot, fly) => saveFly(slot, fly, store),
    };
    remembered.arrive(0, life, NOON, SUMMER, "lab", true);
    life.hunger.level = 0.6;
    await remembered.save(0, life, "lab", NOON + 1);
    const saved = loadFly(0, NOON + 1, make, store);
    assert.deepEqual(saved.where, where);
    assert.equal(saved.body?.hunger, 0.6);
    assert.equal(saved.at, NOON + 1);
    remembered.choosePlace(0);
    await remembered.save(0, life, "lab", NOON + 2);
    assert.equal(loadFly(0, NOON + 2, make, store).where?.place, "lab");
  }
});

test("what its brain learned is kept with the fly: given back as it arrives, taken again at each save", async () => {
  const store = memory();
  const taken: Uint8Array[] = [];
  let learned = Uint8Array.of(1, 2, 3);
  const learner = () => ({ ...brain(), importMemory: async (m: Uint8Array) => (taken.push(m), true), exportMemory: async () => learned });
  const remembered = new Remembered(make, store);
  const sighted: Uint8Array[] = [];
  remembered.onMemory = (_life, _place, _at, bytes) => { sighted.push(bytes); };
  const first = new Life(createPicnic(), learner());
  remembered.arrive(0, first, NOON, SUMMER, "picnic", true);
  assert.equal(taken.length, 0, "a new fly has nothing to give back");
  remembered.save(0, first, "picnic", NOON);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const saved = JSON.parse(store.saved["flies.fly.0"]);
  assert.deepEqual(saved.learned, { v: LEARNED_VERSION, data: toBase64(learned) }, "saved again once the brain answered");
  remembered.save(0, first, "picnic", NOON);
  await Promise.resolve();
  assert.deepEqual(sighted, [learned], "repeating the saved export is not a second observation");

  learned = Uint8Array.of(9);
  const again = new Remembered(make, store);
  const second = new Life(createPicnic(), learner());
  again.arrive(0, second, NOON + HOUR, SUMMER, "picnic", true);
  assert.deepEqual(taken, [Uint8Array.of(1, 2, 3)], "the brain is given what it had learned");

  // A brain with no memory to give (a stand-in, or one not running) leaves what was kept.
  const plain = new Remembered(make, store);
  const third = new Life(createPicnic(), brain());
  plain.arrive(0, third, NOON + 2 * HOUR, SUMMER, "picnic", true);
  plain.save(0, third, "picnic", NOON + 2 * HOUR);
  assert.deepEqual(JSON.parse(store.saved["flies.fly.0"]).learned, saved.learned);
});

test("a memory this build can't read is carried through saves as it was; the largest this brain can learn fits in a record", () => {
  const store = memory();
  const fly = loadFly(0, NOON, make, store);
  store.saved["flies.fly.0"] = JSON.stringify({ ...JSON.parse(store.saved["flies.fly.0"]), learned: { v: 99, data: "future" } });
  const back = loadFly(0, NOON, make, store);
  assert.equal(back.learned, null);
  assert.ok(saveFly(0, back, store));
  assert.deepEqual(JSON.parse(store.saved["flies.fly.0"]).learned, { v: 99, data: "future" });
  // Every one of its 33,496 learning synapses changed: the memory's dense form, 24 bytes and one a synapse.
  fly.learned = { v: LEARNED_VERSION, data: toBase64(new Uint8Array(24 + 33_496).fill(200)) };
  fly.body = { hunger: 0.5, fullness: 0.5, thirst: 0.5, sleep: { pressure: 0.5, pace: "natural" } };
  fly.where = { place: "picnic", x: 1, y: 2, z: 3, yaw: 4 };
  assert.ok(saveFly(0, fly, store));
  assert.ok(store.saved["flies.fly.0"].length < FLY_LIMIT / 2);
});

test("half the flies are the traced fly's mirror image, each by its id from launch to launch; a fly from before keeps everything it has", async () => {
  let mirrored = 0;
  const n = 20_000;
  for (let i = 0; i < n; i++) if (mirroredFly(newDeviceKey())) mirrored++;
  // Within 3 standard deviations of half (0.35% at this many).
  assert.ok(Math.abs(mirrored / n - 0.5) < 0.0106, `${mirrored} of ${n}`);

  // A fly saved before there were mirrored flies still gets its lean from its ID.
  const store = memory();
  const old = { v: 1, id: "0123456789abcdef0123456789abcdef", born: NOON - HOUR, at: NOON - HOUR, body: { hunger: 0.2, fullness: 0.3, thirst: 0.4, sleep: null }, where: null, learned: { v: LEARNED_VERSION, data: toBase64(Uint8Array.of(7, 8)) } };
  store.saved["flies.fly.0"] = JSON.stringify(old);
  const taken: Uint8Array[] = [];
  const own = { ...brain(), importMemory: async (m: Uint8Array) => (taken.push(m), true), exportMemory: async () => Uint8Array.of(7, 8) };
  const fly = new Life(createPicnic(), own);
  const remembered = new Remembered(make, store);
  remembered.arrive(0, fly, NOON, SUMMER, "picnic", true);
  assert.ok(fly.mirrored);
  assert.ok(fly.brain instanceof MirroredBrain);
  assert.equal(unmirrored(fly.brain), own);
  assert.deepEqual(taken, [Uint8Array.of(7, 8)], "what it learned still loads: the wiring is the same");
  remembered.save(0, fly, "picnic", NOON);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const saved = JSON.parse(store.saved["flies.fly.0"]);
  assert.deepEqual(Object.keys(saved).sort(), [...Object.keys(old), "metSmells", "name", "whereV2"].sort());
  assert.equal(saved.id, old.id);
  assert.deepEqual(saved.learned, old.learned);
  const again = new Life(createPicnic(), brain());
  new Remembered(make, store).arrive(0, again, NOON + HOUR, SUMMER, "picnic", true);
  assert.ok(again.mirrored, "the same fly, mirrored again");

  // One whose id's last digit is even isn't.
  store.saved["flies.fly.1"] = JSON.stringify({ ...old, id: "0123456789abcdef0123456789abcdee" });
  const plain = brain();
  const other = new Life(createPicnic(), plain);
  remembered.arrive(1, other, NOON, SUMMER, "picnic", true);
  assert.ok(!other.mirrored);
  assert.equal(other.brain, plain);
});

test("a mirrored companion whose brain failed gets its new brain behind the mirror too", () => {
  const world = createPicnic();
  const company = new Company(world, brain, (c) => c.life.mirror(true));
  company.resize(1, new Pantry(world));
  const c = company.list[0];
  const first = unmirrored(c.life.brain);
  (first as ReturnType<typeof brain>).status = "failed";
  company.tend(0);
  company.tend(COMPANION_RETRIES[0]);
  assert.notEqual(unmirrored(c.life.brain), first);
  assert.ok(c.life.brain instanceof MirroredBrain);
});

test("meal saves coalesce behind a transfer and a delayed answer cannot overwrite the same fly's replacement", async () => {
  const store = memory(), remembered = new Remembered(make, store);
  const requests: ((bytes: Uint8Array) => void)[] = [];
  const first = new Life(createPicnic(), {
    ...brain(), exportMemory: () => new Promise<Uint8Array>(resolve => requests.push(resolve)),
  });
  remembered.arrive(0, first, NOON, SUMMER, "picnic", true);
  const transfer = remembered.checkpoint(0, first, "picnic", NOON);
  first.sweetBite = first.pantry.drop("honey", 0, 0);
  const eat = () => {
    for (let frame = 0; frame < 120; frame++) {
      first.time += 1 / 60;
      remembered.saveMeal(first, "picnic", NOON + first.time * 1000);
    }
  };
  eat();
  assert.equal(requests.length, 1, "the transfer doesn't have to chase meal saves");
  requests[0](Uint8Array.of(1, 2, 3));
  assert.equal((await transfer)?.learned?.data, "AQID");
  const before = store.saved["flies.fly.0"];
  eat();
  assert.equal(requests.length, 2, "at most one meal export outstanding");
  assert.equal(store.saved["flies.fly.0"], before, "no write until the worker replies");
  const replacement = { ...remembered.get(0)!, name: "June" };
  assert.ok(saveFly(0, replacement, store));
  requests[1](Uint8Array.of(4));
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(remembered.localSaved, false);
  assert.deepEqual(loadFly(0, NOON, make, store), replacement);
});

test("an outgoing transfer waits for the autosave that overtook its memory export", async () => {
  const store = memory(), remembered = new Remembered(make, store);
  const requests: ((bytes: Uint8Array) => void)[] = [];
  const first = new Life(createPicnic(), {
    ...brain(), exportMemory: () => new Promise<Uint8Array>(resolve => requests.push(resolve)),
  });
  remembered.arrive(0, first, NOON, SUMMER, "picnic", true);
  const outgoing = remembered.checkpoint(0, first, "picnic", NOON)
    .then(fly => fly?.learned?.data);
  const autosave = remembered.save(0, first, "picnic", NOON + 1);
  assert.equal(requests.length, 2);
  requests[0](Uint8Array.of(201));
  // Let an entire export and its promise reactions run before the second reply.
  await new Promise<void>(resolve => setImmediate(resolve));
  requests[1](Uint8Array.of(17));
  assert.equal(await outgoing, toBase64(Uint8Array.of(17)));
  await autosave;
  assert.equal(loadFly(0, NOON + 1, make, store).learned?.data, await outgoing);
});

test("a checkpoint cannot issue a code for a replaced fly or a released lease", async () => {
  const remembered = new Remembered(make, memory());
  const fly = loadFly(0, NOON, make, memory());
  const first = life();
  let epoch: number | null = 42;
  remembered.sync = { record: () => fly, epoch: () => epoch, checkpoint() {} };
  remembered.arrive(0, first, NOON, SUMMER, "picnic", true);
  const out = remembered.checkpoint(0, first, "picnic", NOON);
  epoch = null;
  assert.equal(await out, null);
  remembered.sync = undefined;
  remembered.arrive(0, first, NOON, SUMMER, "picnic", true);
  const code = remembered.checkpoint(0, first, "picnic", NOON);
  remembered.arrive(0, first, NOON + 1, SUMMER, "picnic", true);
  assert.equal(await code, null);
});

test("an older browser tab cannot undo a meal or a transfer when it closes", async () => {
  const key = "flies.fly.0";
  const original = { v: 1, id: make(), name: "June", at: NOON, born: NOON, learned: { v: 1, data: "AAAA" } };
  const raw = memory({ [key]: JSON.stringify(original) });
  const store = new SaveStore(browserStorage(raw));
  const remembered = new Remembered(make, store.legacy);
  const first = new Life(createPicnic(), { ...brain(), exportMemory: async () => Uint8Array.of(1, 2, 3) });
  remembered.arrive(0, first, NOON, SUMMER, "picnic", true);
  assert.equal(remembered.get(0)?.id, original.id);
  first.onSweetBite?.();
  first.hunger.fullness = 0.8;
  await remembered.save(0, first, "picnic", NOON + 1);
  assert.ok(remembered.localSaved);
  raw.setItem(key, JSON.stringify({ ...original, at: NOON + 2 }));
  const fed = loadFly(0, NOON + 2, make, browserStorage(raw));
  assert.deepEqual(fed.mealSmells, []);
  assert.equal(fed.body?.fullness, 0.8);
  assert.equal(fed.learned?.data, "AQID");
  assert.ok(remembered.localMatches(0));
  const imported = { ...original, id: make(), name: "Fig" };
  store.writeLocal([{ key: flySlotKey(0), value: JSON.stringify(imported) }]);
  raw.setItem(key, JSON.stringify({ ...original, at: NOON + 3 }));
  assert.equal(loadFly(0, NOON + 3, make, browserStorage(raw)).id, imported.id);
  assert.equal(remembered.localMatches(0), false);
});

test("browser slots upgrade independently, once, without writing to a resting fly or a new profile's old key", (t) => {
  const raw = memory(), store = browserStorage(raw);
  const write = t.mock.method(raw, "setItem");
  for (const slot of [0, 1, 2, 3]) {
    const key = flySlotKey(slot), current = `flies.web.fly.${slot}`;
    const old = { v: 1, id: make(), name: "June", born: NOON, at: NOON, extra: { from: "legacy" } };
    const source = raw.saved[key] = JSON.stringify(old);
    assert.equal(readFly(slot, NOON, store)?.id, old.id);
    assert.equal(raw.getItem(current), null);
    const migrated = loadFly(slot, NOON, make, store);
    assert.equal(migrated.id, old.id);
    assert.equal(raw.getItem(current), source);
    assert.equal(raw.getItem(key), source);
    raw.saved[key] = JSON.stringify({ ...old, id: make() });
    assert.deepEqual(loadFly(slot, NOON, make, browserStorage(raw)), migrated);
    assert.equal(readFly(slot, NOON, store)?.id, old.id);
    assert.equal(write.mock.callCount(), slot + 1);
  }
  const fresh = memory();
  loadFly(0, NOON, make, browserStorage(fresh));
  assert.deepEqual(Object.keys(fresh.saved), ["flies.web.fly.0"]);
});

test("a rejected browser upgrade can retry without losing the original, or overwriting another tab", async () => {
  for (const rejected of ["quota", "ignored", "replaced"]) {
    const old = { v: 1, id: make(), name: "June", born: NOON, at: NOON, learned: { v: 1, data: "AQID" } };
    const source = JSON.stringify(old);
    const raw = memory({ "flies.fly.0": source }), store = browserStorage(raw);
    const remembered = new Remembered(make, store), first = life();
    const set = raw.setItem;
    raw.setItem = () => { if (rejected !== "ignored") throw Error("quota"); };
    remembered.arrive(0, first, NOON, SUMMER, "picnic", true);
    assert.equal(remembered.get(0)?.id, old.id);
    assert.equal(remembered.localSaved, false);
    const exported = await remembered.checkpoint(0, first, "picnic", NOON + 1);
    assert.deepEqual(exported?.learned, old.learned);
    assert.equal(raw.getItem("flies.fly.0"), source);
    assert.equal(raw.getItem("flies.web.fly.0"), null);
    raw.setItem = set;
    const replacement = { ...old, id: make() };
    if (rejected === "replaced") raw.setItem("flies.web.fly.0", JSON.stringify(replacement));
    raw.setItem("flies.fly.0", JSON.stringify({ ...old, at: NOON + 2 }));
    await remembered.save(0, first, "picnic", NOON + 3);
    assert.equal(remembered.localSaved, rejected !== "replaced");
    const saved = JSON.parse(raw.saved["flies.web.fly.0"]);
    if (rejected === "replaced") assert.deepEqual(saved, replacement);
    else assert.equal(saved.at, NOON + 3);
  }
});

test("a cleared browser slot cannot be filled by a stale tab even when the old copy is identical", async () => {
  const raw = memory({ "flies.fly.0": JSON.stringify({ v: 1, id: make(), name: "June", born: NOON, at: NOON }) });
  const remembered = new Remembered(make, browserStorage(raw)), first = life();
  remembered.arrive(0, first, NOON, SUMMER, "picnic", true);
  delete raw.saved["flies.web.fly.0"];
  assert.equal(remembered.localMatches(0), false);
  await remembered.save(0, first, "picnic", NOON + 1);
  assert.equal(remembered.localSaved, false);
  assert.equal(raw.getItem("flies.web.fly.0"), null);
});

test("a failed read of either browser key cannot authorize a fresh fly to hide the saved one", async () => {
  for (const blocked of ["flies.fly.0", "flies.web.fly.0"]) {
    const raw = memory({ [blocked]: JSON.stringify({ v: 1, id: make(), name: "June", born: NOON, at: NOON }) });
    const before = { ...raw.saved }, get = raw.getItem;
    raw.getItem = key => {
      if (key === blocked) throw Error("blocked");
      return get(key);
    };
    const remembered = new Remembered(make, browserStorage(raw)), first = life();
    remembered.arrive(0, first, NOON, SUMMER, "picnic", true);
    assert.equal(remembered.localSaved, false);
    raw.getItem = get;
    assert.equal(remembered.localMatches(0), false);
    await remembered.save(0, first, "picnic", NOON + 1);
    assert.equal(remembered.localSaved, false);
    assert.deepEqual(raw.saved, before);
  }
});

test("a tab cannot save over another tab's import, even a backup of the same fly", async () => {
  for (const sameFly of [false, true]) {
    const store = memory(), key = "flies.fly.0";
    const first = new Remembered(make, store), second = new Remembered(make, store);
    const old = life(), imported = life();
    const companion = new Life(createPicnic(), { ...brain(), exportMemory: async () => Uint8Array.of(7) });
    first.arrive(0, old, NOON, SUMMER, "picnic", true);
    first.arrive(1, companion, NOON, SUMMER, "picnic", true);
    await first.save(0, old, "picnic", NOON);
    const original = first.get(0)!;
    const backup = { ...original, id: sameFly ? original.id : make(), learned: { v: LEARNED_VERSION, data: "AQID" } };
    assert.ok(saveFly(0, backup, store));
    second.arrive(0, imported, NOON, SUMMER, "picnic", true);
    const saved = store.saved[key];

    old.hunger.level = 0.8;
    await first.save(0, old, "picnic", NOON + 1);
    assert.equal(store.saved[key], saved);
    assert.equal(first.localSaved, false);
    companion.hunger.level = 0.3;
    first.leave(1, companion, "picnic", NOON + 2);
    assert.equal(loadFly(1, NOON + 2, make, store).body?.hunger, 0.3);
    assert.equal(first.localSaved, false, "a companion's save cannot clear the warning");
    assert.equal(await first.checkpoint(0, old, "picnic", NOON + 3), original, "the old tab can still export its own fly");
    assert.equal(loadFly(1, NOON + 3, make, store).learned?.data, toBase64(Uint8Array.of(7)), "the resting companion finished saving");
    assert.equal(first.localSaved, false);
    assert.equal(store.saved[key], saved);

    imported.hunger.level = 0.4;
    await second.save(0, imported, "picnic", NOON + 4);
    assert.equal(second.localSaved, true);
    first.leave(0, old, "picnic", NOON + 5);
    const current = loadFly(0, NOON + 5, make, store);
    assert.equal(current.id, backup.id);
    assert.equal(current.body?.hunger, 0.4);
    assert.deepEqual(current.learned, backup.learned);
    first.arrive(0, life(), NOON + 5, SUMMER, "picnic", true);
    first.leave(0, old, "picnic", NOON + 6);
    assert.equal(first.localSaved, true);
    assert.equal(first.get(0)?.id, backup.id, "the old life cannot retire the new one");
    assert.equal(loadFly(0, NOON + 6, make, store).at, NOON + 4);
  }
});

test("a late worker reply leaves a replacement intact, in this tab or another", async () => {
  for (const inThisTab of [false, true]) {
    const store = memory(), key = "flies.fly.0";
    const first = new Remembered(make, store);
    let reply!: (bytes: Uint8Array) => void;
    const old = new Life(createPicnic(), { ...brain(), exportMemory: () => new Promise(resolve => { reply = resolve; }) });
    first.arrive(0, old, NOON, SUMMER, "picnic", true);
    const pending = first.checkpoint(0, old, "picnic", NOON + 1);
    const replacement = { ...first.get(0)!, id: make(), learned: { v: LEARNED_VERSION, data: "AQID" } };
    assert.ok(saveFly(0, replacement, store));
    const owner = inThisTab ? first : new Remembered(make, store);
    if (inThisTab) old.restart(brain());
    owner.arrive(0, inThisTab ? old : life(), NOON + 2, SUMMER, "picnic", true);
    const saved = store.saved[key];
    reply(Uint8Array.of(9));
    const outgoing = await pending;
    assert.equal(store.saved[key], saved);
    assert.deepEqual(owner.get(0)?.learned, replacement.learned);
    assert.equal(first.localSaved, inThisTab);
    if (inThisTab) assert.equal(outgoing, null, "the restarted life has a different fly");
    else assert.equal(outgoing?.learned?.data, toBase64(Uint8Array.of(9)), "the old tab retains its own learning");
  }
});

test("a blocked or full local store reports unsaved changes until a successful retry", async () => {
  const store = memory(), first = life();
  const remembered = new Remembered(make, store);
  const set = store.setItem;
  store.setItem = () => { throw new Error("quota"); };
  remembered.arrive(0, first, NOON, SUMMER, "picnic", true);
  assert.equal(remembered.localSaved, false);
  const fly = remembered.get(0)!;
  assert.equal(saveFly(0, fly, null), false);
  assert.equal(saveFly(0, fly, store), false);
  assert.equal(await remembered.checkpoint(0, first, "picnic", NOON + 1), fly, "manual export still works");
  assert.equal(remembered.localSaved, false);
  store.setItem = set;
  await remembered.save(0, first, "picnic", NOON + 2);
  assert.equal(remembered.localSaved, true);
  assert.equal(loadFly(0, NOON + 2, make, store).id, fly.id);
});

test("an unreadable slot is only filled after storage recovers and proves it was empty", async () => {
  for (const empty of [true, false]) {
    const store = memory(), key = "flies.fly.0", get = store.getItem;
    if (!empty) loadFly(0, NOON, make, store);
    const before = store.saved[key];
    const remembered = new Remembered(make, store), first = life();
    store.getItem = () => { throw Error("blocked"); };
    remembered.arrive(0, first, NOON, SUMMER, "picnic", true);
    await remembered.save(0, first, "picnic", NOON + 1);
    assert.equal(remembered.localSaved, false);
    assert.equal(store.saved[key], before, "writes still work, but the slot may belong to another fly");
    store.getItem = get;
    await remembered.save(0, first, "picnic", NOON + 2);
    assert.equal(remembered.localSaved, empty);
    if (empty) assert.equal(loadFly(0, NOON, make, store).id, remembered.get(0)?.id);
    else assert.equal(store.saved[key], before);
  }
});

test("an ignored write or failed readback keeps the warning until a verified save", async () => {
  const store = memory(), get = store.getItem, set = store.setItem;
  const remembered = new Remembered(make, store), first = life();
  remembered.arrive(0, first, NOON, SUMMER, "picnic", true);
  store.setItem = () => {};
  await remembered.save(0, first, "picnic", NOON + 1);
  assert.equal(remembered.localSaved, false);
  store.setItem = (key, text) => {
    set(key, text);
    store.getItem = () => { throw Error("blocked"); };
  };
  await remembered.save(0, first, "picnic", NOON + 2);
  assert.equal(remembered.localSaved, false);
  store.getItem = get;
  store.setItem = set;
  await remembered.save(0, first, "picnic", NOON + 3);
  assert.equal(remembered.localSaved, true);
  assert.equal(loadFly(0, NOON, make, store).at, NOON + 3);
});

test("a cleared slot or one changed by a newer build stays untouched", async () => {
  const store = memory(), key = "flies.fly.0";
  const remembered = new Remembered(make, store), first = life();
  remembered.arrive(0, first, NOON, SUMMER, "picnic", true);
  const future = JSON.stringify({ ...JSON.parse(store.saved[key]), v: FLY_VERSION + 1, memo: "new" });
  delete store.saved[key];
  await remembered.save(0, first, "picnic", NOON + 1);
  assert.equal(store.getItem(key), null);
  assert.equal(remembered.localSaved, false);
  store.saved[key] = future;
  await remembered.save(0, first, "picnic", NOON + 2);
  assert.equal(store.saved[key], future);
  assert.equal(remembered.localSaved, false);
});
