import assert from "node:assert/strict";
import { test } from "node:test";
import { REGIONS } from "@fly/brain";
import type { BrainState } from "@fly/brain";
import type { BrainDriver } from "@fly/contracts";
import { World } from "@fly/world";
import { Photographer, pictureSize } from "../src/journal/capture.ts";
import type { Picture } from "../src/journal/capture.ts";
import { FLIGHT_SECONDS, GROOM_SECONDS, Moments } from "../src/journal/moments.ts";
import type { Lived, Moment } from "../src/journal/moments.ts";
import { Photos } from "../src/journal/photos.ts";
import type { PhotoAssessment, Stars } from "../src/journal/framing.ts";
import { Notebook } from "../src/notebook/notebook.ts";
import type { PhotographChange } from "../src/notebook/notebook.ts";
import { Journal, LARGE, SMALL, evictions, journalKey, memoryShelf, readEntry } from "../src/journal/store.ts";
import type { Adding, Entry, Shelf } from "../src/journal/store.ts";
import { Life } from "../src/life.ts";
import { entryForMoment } from "../src/notebook/catalog.ts";
import { places } from "../../../scripts/fuzz/body.ts";

class Commands implements BrainDriver {
  readonly status = "running";
  readonly error = null;
  readonly neurons = 0;
  readonly connections = 0;
  readonly eyes = null;
  readonly regionRates = new Float32Array(REGIONS.length);
  stateAt = 0;
  state: BrainState = { command: { walk: 0, turn: 0, back: 0, escape: 0, wings: 0, groom: 0, feed: 0, sing: 0, lean: 0 }, stats: { simMs: 0, wallMs: 0, spikes: 0, active: 0, rates: {} } };
  tick() { this.stateAt = performance.now(); }
  dispose() {}
}

/** A life as the moments read it, set by hand. */
function lived(): { -readonly [K in keyof Lived]: Lived[K] } {
  return { activity: "resting", sweetBite: null, walkedOnto: -1, body: { events: { jumped: false } }, world: { solids: [{ name: "terracotta pot" }, { name: "fallen tomato" }] } };
}

const keys = (found: Moment[]) => found.map((m) => m.key);

test("a real life's first meal of each food is a first, once; a meal before the watching began isn't", () => {
  const brain = new Commands();
  const life = new Life(new World(places.picnic), brain);
  const moments = new Moments();
  const found: Moment[] = [];
  const at = life.body.position;
  life.pantry.drop("honey", at.x, at.z, at.y);
  moments.watch(life, 0, found);
  brain.state.command.feed = 1;
  for (let i = 0; i < 30 && !life.meals; i++) {
    life.step(1 / 30, performance.now());
    moments.watch(life, 1 / 30, found);
  }
  assert.equal(life.meals, 1, "it ate");
  assert.deepEqual(keys(found), ["meal:honey"]);
  assert.equal(found[0].label, "honey");
  // Stops, and eats honey again: not a first.
  brain.state.command.feed = 0;
  const live = () => {
    life.step(1 / 30, performance.now());
    moments.watch(life, 1 / 30, found);
  };
  for (let i = 0; i < 10; i++) live();
  brain.state.command.feed = 1;
  const before = life.eaten;
  for (let i = 0; i < 30; i++) live();
  assert.ok(life.eaten > before, "it resumed eating");
  assert.equal(life.meals, 1, "the short stop was part of the same meal");
  assert.deepEqual(keys(found), ["meal:honey"]);
  // Watched only from now on, an earlier meal is no first.
  brain.state.command.feed = 0;
  for (let i = 0; i < 30; i++) live();
  const later = new Moments();
  const none: Moment[] = [];
  later.watch(life, 1 / 30, none);
  assert.deepEqual(none, []);
});

test("dropped jam and banana share their place food's notebook meal", () => {
  const pantry = new Life(new World(places.picnic), new Commands()).pantry;
  const life = lived();
  const moments = new Moments();
  const found: Moment[] = [];
  for (const kind of ["jam", "banana"] as const) {
    life.sweetBite = pantry.drop(kind, 20, 20);
    moments.watch(life, 1 / 60, found);
    life.sweetBite = { name: kind };
    moments.watch(life, 1 / 60, found);
  }
  assert.deepEqual(found.map((moment) => entryForMoment(moment.key)?.id), ["meal:jam", "meal:banana"]);
});

test("a real life's escape is a first at the jump; flight a first only after a second of wings beating", () => {
  const brain = new Commands();
  const life = new Life(new World(places.picnic), brain);
  const moments = new Moments();
  const found: Moment[] = [];
  // Its escape is armed once the command has been low.
  life.step(1 / 60, performance.now());
  moments.watch(life, 0, found);
  brain.state.command.escape = 1;
  brain.state.command.wings = 1;
  let flying = 0;
  for (let i = 0; i < 120 && !found.some((m) => m.kind === "flight"); i++) {
    life.step(1 / 60, performance.now());
    moments.watch(life, 1 / 60, found);
    if (life.activity === "flying") flying += 1 / 60;
    if (flying < FLIGHT_SECONDS - 1e-6) assert.ok(!found.some((m) => m.kind === "flight"), "not a flight yet");
  }
  assert.deepEqual(keys(found), ["escape", "flight"]);
});

test("grooming, sleep and walking onto something are firsts as the life does them, never before", () => {
  const life = lived();
  const moments = new Moments();
  const found: Moment[] = [];
  const step = (dt = 0.1) => moments.watch(life, dt, found);
  step();
  life.activity = "grooming";
  step(GROOM_SECONDS / 2);
  life.activity = "resting";
  step();
  life.activity = "grooming";
  step(GROOM_SECONDS / 2);
  assert.deepEqual(found, [], "two short grooms aren't a groom");
  step(GROOM_SECONDS / 2 + 0.01);
  assert.deepEqual(keys(found), ["groom"]);
  life.activity = "sleeping";
  step();
  assert.deepEqual(keys(found), ["groom", "sleep"]);
  // Landing on the pot from the air isn't walking onto it.
  life.activity = "falling";
  step();
  life.activity = "resting";
  step();
  assert.deepEqual(keys(found), ["groom", "sleep"]);
  // Walking from the pot onto the tomato is.
  life.walkedOnto = 1;
  step();
  assert.deepEqual(found.at(-1), { kind: "climb", key: "climb", label: "fallen tomato" });
  life.walkedOnto = 0;
  step();
  assert.equal(found.length, 3, "only the first time");
});

test("arriving somewhere is a first visit once per place, and resets ongoing flight and groom observations", () => {
  const moments = new Moments();
  const found: Moment[] = [];
  moments.arrived("picnic", "Picnic table", found);
  moments.arrived("kitchen", "Kitchen counter", found);
  moments.arrived("picnic", "Picnic table", found);
  assert.deepEqual(keys(found), ["place:picnic", "place:kitchen"]);
  const life = lived();
  life.activity = "flying";
  moments.watch(life, FLIGHT_SECONDS / 2, found);
  moments.arrived("lab", "Lab bench", found);
  moments.watch(life, FLIGHT_SECONDS / 2, found);
  assert.ok(!found.some((m) => m.kind === "flight"));
});

test("a journal's firsts are not had again", () => {
  const moments = new Moments(["meal:sugar", "sleep", "place:picnic"]);
  const found: Moment[] = [];
  moments.arrived("picnic", "Picnic table", found);
  const life = lived();
  moments.watch(life, 0.1, found);
  life.activity = "sleeping";
  life.sweetBite = { name: "Sugar" };
  moments.watch(life, 0.1, found);
  assert.deepEqual(found, []);
});

const jpeg = (chars: number) => `data:image/jpeg;base64,${"A".repeat(Math.max(0, chars - 23))}`;
const first = (key: string, at: number, chars = 100): Adding => ({ kind: key.split(":")[0] as Adding["kind"], key, label: "", at, place: "picnic", picture: chars ? { url: jpeg(chars), w: 192, h: 108 } : null });
const photo = (at: number, chars = 100): Adding => ({ kind: "photo", key: "", label: "", at, place: "picnic", picture: { url: jpeg(chars), w: 256, h: 144 } });

test("the journal keeps entries and pictures across opening, oldest first", async () => {
  const map = new Map<string, string>();
  const journal = await Journal.open(memoryShelf(map), "fly", SMALL.budget);
  await journal.add(photo(2000));
  await journal.add(first("meal:sugar", 1000));
  assert.equal(await journal.add(first("meal:sugar", 3000)), null, "a first only once");
  const again = await Journal.open(memoryShelf(map), "fly", SMALL.budget);
  assert.deepEqual(again.entries.map((e) => e.key), ["meal:sugar", ""]);
  assert.equal(await again.picture(again.entries[0]), jpeg(100));
  assert.ok(again.has("meal:sugar"));
  // Another fly's journal is its own.
  const other = await Journal.open(memoryShelf(map), "another", SMALL.budget);
  assert.equal(other.entries.length, 0);
  assert.ok(map.has(journalKey("fly")));
});

test("out of room, the player's photos go first, oldest first; a first loses only its picture, and only with no photo left", () => {
  const budget = { chars: 1000, pictures: 4 };
  const entries: Entry[] = [
    readEntry({ id: "a", kind: "meal", key: "meal:sugar", label: "", at: 1, place: "", w: 1, h: 1, size: 300 })!,
    readEntry({ id: "b", kind: "photo", key: "", label: "", at: 2, place: "", w: 1, h: 1, size: 300 })!,
    readEntry({ id: "c", kind: "photo", key: "", label: "", at: 3, place: "", w: 1, h: 1, size: 300 })!,
    readEntry({ id: "d", kind: "sleep", key: "sleep", label: "", at: 4, place: "", w: 1, h: 1, size: 300 })!,
  ];
  assert.deepEqual(evictions(entries, budget), [entries[1]]);
  assert.deepEqual(evictions(entries, { chars: 500, pictures: 4 }), [entries[1], entries[2], entries[0]]);
  assert.deepEqual(evictions(entries, { chars: 10_000, pictures: 3 }), [entries[1]]);
});

test("adding past the budget drops loose photos whole and keeps firsts when their pictures go", async () => {
  const map = new Map<string, string>();
  const journal = await Journal.open(memoryShelf(map), "fly", { chars: 250, pictures: 10 });
  await journal.add(photo(1));
  await journal.add(photo(2));
  await journal.add(first("groom", 3));
  assert.deepEqual(journal.entries.map((e) => e.kind), ["photo", "groom"], "the oldest photo went");
  await journal.add(first("sleep", 4));
  assert.deepEqual(journal.entries.map((e) => `${e.kind}${e.size ? "+" : ""}`), ["groom+", "sleep+"], "then the other photo");
  await journal.add(first("flight", 5));
  assert.deepEqual(journal.entries.map((e) => `${e.kind}${e.size ? "+" : ""}`), ["groom", "sleep+", "flight+"], "then the oldest first's picture, not the first");
  assert.ok(await journal.add(photo(6)), "a new shutter can use an automatic picture’s slot");
  assert.ok(journal.has("sleep") && !journal.entries.find((e) => e.key === "sleep")?.size);
  assert.ok(![...map.keys()].some((k) => k.endsWith(`/${journal.entries[0].id}`)), "the bare first's picture is gone from the shelf");
});

/** A shelf that is full past `room` characters, as a real one is. */
function fullShelf(room: number): Shelf & { map: Map<string, string> } {
  const map = new Map<string, string>();
  const shelf = memoryShelf(map);
  const used = () => [...map.values()].reduce((sum, v) => sum + v.length, 0);
  return { ...shelf, map, set: async (key, value) => {
    if (used() - (map.get(key)?.length ?? 0) + value.length > room) throw new DOMException("full", "QuotaExceededError");
    map.set(key, value);
  } };
}

test("a shelf full of everything else: photos make room, and a first is kept without its picture rather than lost", async () => {
  const shelf = fullShelf(2500);
  const journal = await Journal.open(shelf, "fly", LARGE.budget);
  for (let i = 0; i < 3; i++) await journal.add(photo(i, 600));
  assert.equal(journal.entries.length, 3);
  const meal = await journal.add(first("meal:honey", 10, 1200));
  assert.ok(meal && meal.size > 0, "it fits once photos make room");
  assert.ok(journal.entries.filter((e) => e.kind === "photo").length < 3, "a photo went for it");
  const big = await journal.add(first("flight", 11, 5000));
  assert.ok(big, "kept");
  assert.equal(big.size, 0, "without a picture it had no room for");
  const again = await Journal.open(shelf, "fly", LARGE.budget);
  assert.ok(again.has("flight") && again.has("meal:honey"));
});

test("a broken save: an unreadable index starts afresh, broken entries are left out, and pictures nothing refers to are cleared", async () => {
  const map = new Map<string, string>();
  const key = journalKey("fly");
  map.set(key, "{not json");
  map.set(`${key}/zzz`, jpeg(50));
  const fresh = await Journal.open(memoryShelf(map), "fly", SMALL.budget);
  assert.equal(fresh.entries.length, 0);
  assert.ok(!map.has(`${key}/zzz`), "the orphan picture is cleared");

  map.set(key, JSON.stringify([
    { id: "ok1", kind: "meal", key: "meal:jam", label: "jam", at: 5, place: "kitchen", w: 192, h: 108, size: 60 },
    { id: "ok1", kind: "sleep", key: "sleep", label: "", at: 6, place: "", w: 0, h: 0, size: 0 },
    { id: "BAD!", kind: "sleep", key: "sleep", label: "", at: 6, place: "", w: 0, h: 0, size: 0 },
    { id: "p1", kind: "photo", key: "", label: "", at: 7, place: "", w: 0, h: 0, size: 0 },
    { id: "x1", kind: "dance", key: "dance", label: "", at: 8, place: "", w: 0, h: 0, size: 0 },
    { id: "m2", kind: "meal", key: "meal:jam", label: "", at: 9, place: "", w: 0, h: 0, size: 0 },
    "nonsense",
    { id: "ok2", kind: "photo", key: "", label: "", at: 10, place: "lab", w: 256, h: 144, size: 60 },
  ]));
  map.set(`${key}/ok1`, "data:text/html;base64,PHNjcmlwdD4=");
  map.set(`${key}/ok2`, jpeg(60));
  const journal = await Journal.open(memoryShelf(map), "fly", SMALL.budget);
  assert.deepEqual(journal.entries.map((e) => e.id), ["ok1", "ok2"]);
  // A picture that isn't a JPEG is let go, and its first kept without it.
  assert.equal(await journal.picture(journal.entries[0]), null);
  assert.equal(journal.entries[0].size, 0);
  assert.ok(!map.has(`${key}/ok1`));
  assert.equal(await journal.picture(journal.entries[1]), jpeg(60));
  // A photo whose picture has gone is gone.
  map.delete(`${key}/ok2`);
  assert.equal(await journal.picture(journal.entries[1]), null);
  assert.deepEqual(journal.entries.map((e) => e.id), ["ok1"]);
});

test("a build with less room brings a save from one with more within its budget", async () => {
  const map = new Map<string, string>();
  const big = await Journal.open(memoryShelf(map), "fly", LARGE.budget);
  for (let i = 0; i < 30; i++) await big.add(photo(i, 100));
  await big.add(first("sleep", 100, 100));
  const small = await Journal.open(memoryShelf(map), "fly", SMALL.budget);
  assert.equal(small.entries.filter((e) => e.size).length, SMALL.budget.pictures);
  assert.ok(small.has("sleep") && small.entries.find((e) => e.key === "sleep")!.size > 0, "the first keeps its picture");
  assert.equal(small.entries.at(-2)!.at, 29, "the newest photos stay");
});

test("removing: the player's photo goes, a first stays", async () => {
  const journal = await Journal.open(memoryShelf(), "fly", SMALL.budget);
  const p = (await journal.add(photo(1)))!;
  const f = (await journal.add(first("escape", 2)))!;
  await journal.remove(p);
  await journal.remove(f);
  assert.deepEqual(journal.entries.map((e) => e.key), ["escape"]);
});

test("pictures take the screen's shape, at the host's size", () => {
  assert.deepEqual(pictureSize(16 / 9, SMALL.auto), { w: 192, h: 108 });
  assert.deepEqual(pictureSize(376 / 816, LARGE.auto), { w: 147, h: 320 });
  assert.deepEqual(pictureSize(1, 256), { w: 256, h: 256 });
  // Past the frame's own range of shapes, as stretched as the frame is.
  assert.deepEqual(pictureSize(10, 320), { w: 320, h: 80 });
});

const yes = () => true;
const no = () => false;
const arrival: Moment = { kind: "place", key: "place:picnic", label: "Picnic table" };

/** A renderer that counts what the journal asks of the GPU, and reads back at once. */
function countingRenderer() {
  const gpu = { copies: 0, draws: 0, reads: 0 };
  let target: unknown = null;
  const renderer = {
    copyFramebufferToTexture: () => void gpu.copies++,
    render: () => void gpu.draws++,
    getRenderTarget: () => target,
    setRenderTarget: (t: unknown) => void (target = t),
    readRenderTargetPixelsAsync: () => (gpu.reads++, Promise.resolve()),
  };
  return { gpu, renderer: renderer as unknown as Parameters<Photos["shoot"]>[0] };
}

test("an offscreen follow-camera print reads the print-sized target directly", async () => {
  const { gpu, renderer } = countingRenderer();
  const photographer = new Photographer(SMALL.quality);
  const { w, h } = pictureSize(16 / 9, SMALL.auto);
  const source = { width: w, height: h } as ReturnType<typeof renderer.getRenderTarget>;
  renderer.setRenderTarget(source);
  let saved = false;
  photographer.take(renderer, w, h, w, h, (picture) => { saved = !!picture; });
  await Promise.resolve();
  for (let i = 0; i < 200 && photographer.busy; i++) photographer.update();
  assert.equal(saved, true);
  assert.equal(renderer.getRenderTarget(), source);
  assert.deepEqual(gpu, { copies: 0, draws: 0, reads: 1 });
});

test("a first waiting for a frame that shows the fly costs the GPU nothing; it is taken once, one copy and one draw, on that frame alone", async () => {
  const photos = new Photos(Promise.resolve({ shelf: memoryShelf(), keeping: SMALL }), "fly");
  await new Promise((resolve) => setTimeout(resolve, 0));
  const { gpu, renderer } = countingRenderer();
  let shows = false;
  let asked = 0;
  let pictureId: string | undefined;
  const good = () => (asked++, shows);
  const frame = (time: number) => {
    if (photos.wants(time, "picnic", good)) photos.shoot(renderer, 640, 480, 16 / 9, "picnic");
    photos.update();
  };
  photos.record(arrival, 5, 0, "picnic", null, (id) => { pictureId = id; });
  // Before it is due, nothing is even asked of the frame.
  for (let f = 0; f < 120; f++) frame(f / 60);
  assert.equal(asked, 0);
  // Due, waiting for the fly to be in the picture: asked each frame (on the CPU), drawn nothing.
  for (let f = 0; f < 300; f++) frame(3 + f / 60);
  assert.ok(asked > 200);
  assert.deepEqual(gpu, { copies: 0, draws: 0, reads: 0 });
  shows = true;
  for (let f = 0; f < 600; f++) {
    frame(8 + f / 60);
    await Promise.resolve();
  }
  assert.deepEqual(gpu, { copies: 1, draws: 1, reads: 1 }, "one picture, taken once");
  assert.equal(photos.shots, 1);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(photos.journal!.entries.map((e) => [e.key, e.size > 0]), [["place:picnic", true]]);
  assert.equal(pictureId, photos.journal!.entries[0].id);
});

test("the player's photo is taken from the next frame, whatever it shows; a first's only from one that shows the fly, or kept bare in time", async () => {
  const photos = new Photos(Promise.resolve({ shelf: memoryShelf(), keeping: SMALL }), "fly");
  assert.equal(photos.snap(), false, "not before the journal is open");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(photos.journal);
  assert.equal(photos.wants(0, "picnic", no), null);
  assert.ok(photos.snap());
  assert.equal(photos.snap(), false, "a second press waits for another frame");
  assert.equal(photos.wants(0, "picnic", no), "own");
  photos.record(arrival, 1, 0, "picnic", null);
  assert.equal(photos.wants(4, "picnic", yes), "own", "the player's photo first");
  photos.shoot(countingRenderer().renderer, 640, 480, 16 / 9, "picnic");
  assert.equal(photos.snap(), false, "a press during encoding cannot queue a later picture");
  // Arriving, its picture waits for the place to be seen.
  const fresh = new Photos(Promise.resolve({ shelf: memoryShelf(), keeping: SMALL }), "fly");
  await new Promise((resolve) => setTimeout(resolve, 0));
  let missed = 0;
  fresh.record(arrival, 1, 0, "picnic", null, () => assert.fail("no picture was taken"), () => missed++);
  assert.equal(fresh.wants(1, "picnic", yes), null);
  assert.equal(fresh.wants(4, "kitchen", yes), null, "cannot picture a picnic first in the kitchen");
  assert.equal(fresh.wants(4, "picnic", no), null, "not with the fly out of the picture");
  assert.equal(fresh.wants(4, "picnic", yes), "moment");
  // Never framed: kept without a picture.
  fresh.wants(1000, "picnic", no);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(fresh.journal!.entries.map((e) => [e.key, e.size]), [["place:picnic", 0]]);
  assert.equal(missed, 1);
});

const assessment = (stars: Stars, matches = ["meal:sugar"]): PhotoAssessment => ({
  score: { stars, inFrame: true, fill: 0.4, size: 1, facing: 1, visibility: 1, sharpness: 1 },
  matches,
});

test("a better automatic frame replaces the held target and is read only when the window ends", async () => {
  const photos = new Photos(Promise.resolve({ shelf: memoryShelf(), keeping: SMALL }), "fly");
  await new Promise<void>((resolve) => setImmediate(resolve));
  const { gpu, renderer } = countingRenderer();
  let picture: (Picture & { id: string }) | undefined;
  photos.record(arrival, 1, 0, "picnic", null, (id, saved) => { picture = { id, ...saved }; }, () => assert.fail("the held frame should be kept"));
  const score = (size: number) => () => ({ ...assessment(2).score, size });
  assert.equal(photos.wants(3, "picnic", score(0.4)), "hold");
  photos.shoot(renderer, 640, 480, 16 / 9, "picnic");
  assert.equal(photos.wants(4, "picnic", score(0.41)), null);
  assert.equal(photos.wants(5, "picnic", score(0.65)), "hold");
  photos.shoot(renderer, 480, 640, 3 / 4, "picnic");
  assert.deepEqual(gpu, { copies: 2, draws: 2, reads: 0 });

  assert.equal(photos.wants(5.5, "kitchen", no), null, "development doesn't take a new frame");
  assert.deepEqual(gpu, { copies: 2, draws: 2, reads: 1 });
  for (let f = 0; f < 60; f++) {
    await Promise.resolve();
    photos.update();
  }
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.ok(picture);
  const entry = photos.journal!.entries[0];
  assert.equal(picture.id, entry.id);
  assert.equal(picture.url, await photos.journal!.picture(entry));
  assert.deepEqual([picture.w, picture.h], [144, 192], "the held frame's shape survives development");
});

test("a lost readback leaves the sighting and reports a missed picture", async () => {
  const photos = new Photos(Promise.resolve({ shelf: memoryShelf(), keeping: SMALL }), "fly");
  await new Promise<void>((resolve) => setImmediate(resolve));
  const { renderer } = countingRenderer();
  let missed = 0;
  photos.record(arrival, 1, 0, "picnic", null, () => assert.fail("the readback was lost"), () => missed++);
  assert.equal(photos.wants(3, "picnic", () => assessment(3).score), "moment");
  photos.shoot(renderer, 640, 480, 16 / 9, "picnic");
  photos.contextLost();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(missed, 1);
  assert.deepEqual(photos.journal!.entries.map((entry) => [entry.key, entry.size]), [["place:picnic", 0]]);
});

test("overlapping sightings can hold different frames in the same window", async () => {
  const photos = new Photos(Promise.resolve({ shelf: memoryShelf(), keeping: SMALL }), "fly");
  await new Promise<void>((resolve) => setImmediate(resolve));
  const { gpu, renderer } = countingRenderer();
  const score = () => assessment(2).score;
  photos.record(arrival, 1, 0, "picnic", null);
  photos.record({ kind: "meal", key: "meal:sugar", label: "Sugar" }, 2, 3, "picnic", null);
  assert.equal(photos.wants(3, "picnic", score), "hold");
  photos.shoot(renderer, 640, 480, 16 / 9, "picnic");
  assert.equal(photos.wants(3.02, "picnic", score), "hold");
  photos.shoot(renderer, 480, 640, 3 / 4, "picnic");
  assert.equal(photos.wants(3.04, "picnic", score), null);
  assert.deepEqual(gpu, { copies: 2, draws: 2, reads: 0 });

  for (let f = 0; f < 60; f++) {
    photos.wants(5.5 + f / 60, "picnic", no);
    await Promise.resolve();
    photos.update();
  }
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(gpu, { copies: 2, draws: 2, reads: 2 });
  assert.deepEqual(photos.journal!.entries.map(({ key, w, h }) => [key, w, h]), [
    ["place:picnic", 192, 108],
    ["meal:sugar", 144, 192],
  ]);
});

test("an excellent frame can be held while another picture is still reading back", async () => {
  const photos = new Photos(Promise.resolve({ shelf: memoryShelf(), keeping: SMALL }), "fly");
  await new Promise<void>((resolve) => setImmediate(resolve));
  const { gpu, renderer } = countingRenderer();
  const excellent = () => assessment(3).score;
  photos.record(arrival, 1, 0, "picnic", null);
  photos.record({ kind: "meal", key: "meal:sugar", label: "Sugar" }, 2, 3, "picnic", null);
  for (const time of [3, 3.02]) {
    assert.equal(photos.wants(time, "picnic", excellent), "moment");
    photos.shoot(renderer, 640, 480, 16 / 9, "picnic");
  }
  assert.deepEqual(gpu, { copies: 2, draws: 2, reads: 1 });
  for (let f = 0; f < 60; f++) {
    photos.wants(3.04 + f / 60, "picnic", no);
    await Promise.resolve();
    photos.update();
  }
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(gpu, { copies: 2, draws: 2, reads: 2 });
  assert.deepEqual(photos.journal!.entries.map(({ key }) => key), ["place:picnic", "meal:sugar"]);
});

test("a saved shutter result offers only its matches, uses its own stars and emits the best link", async () => {
  const shelf = memoryShelf();
  const book = new Notebook(null, "fly");
  book.grant("meal:sugar", 1, "fly", "picnic");
  book.grant("sleep", 1, "fly", "picnic");
  const changes: PhotographChange[] = [];
  book.onPhotograph((change) => changes.push(change));
  const photos = new Photos(Promise.resolve({ shelf, keeping: SMALL }), "fly", { notebook: book });
  await new Promise<void>((resolve) => setImmediate(resolve));
  const journal = photos.journal!;
  const { renderer } = countingRenderer();
  let taken: Entry | undefined;
  const unsubscribe = photos.onPhoto((entry) => { taken = entry; });
  assert.ok(photos.snap());
  assert.equal(photos.wants(0, "picnic", no), "own");
  const result = assessment(2, ["meal:sugar", "groom"]);
  photos.shoot(renderer, 16, 16, 1, "picnic", result);
  for (let i = 0; i < 30 && !taken; i++) {
    await Promise.resolve();
    photos.update();
  }
  assert.ok(taken && taken.size);
  unsubscribe();
  const id = taken.id;
  assert.deepEqual(taken.assessment, result);
  assert.equal(await photos.attach("sleep", id), false, "seen but absent at shutter");
  assert.equal(await photos.attach("groom", id), false, "no grant for this entry");
  assert.equal(await photos.attach("meal:sugar", "missing"), false);
  assert.equal(await photos.attach("meal:sugar", id), true);
  assert.equal(await photos.attach("meal:sugar", id), false, "repeated attachment is a no-op");
  assert.deepEqual(changes, [{ entryId: "meal:sugar", photo: [id, 2] }]);

  const lesser = (await journal.add({ ...photo(taken.at + 1), assessment: assessment(1) }))!;
  assert.equal(await photos.attach("meal:sugar", lesser.id), false);
  const better = (await journal.add({ ...photo(taken.at + 2), assessment: assessment(3) }))!;
  assert.equal(await photos.attach("meal:sugar", better.id), true);
  assert.equal(book.hasPhoto(id), false, "a replaced photo is eligible for eviction");
  const reopened = await Journal.open(shelf, "fly", SMALL.budget, book);
  assert.deepEqual(reopened.entries.find((e) => e.id === id)?.assessment, result);

  await journal.remove(better);
  assert.equal(book.hasPhoto(better.id), false);
  assert.equal(book.state.grants["meal:sugar"][0], 1, "deleting the photo preserves the sighting");
  assert.deepEqual(changes.at(-1), { entryId: "meal:sugar", photo: null });
  assert.equal(await photos.attach("meal:sugar", better.id), false);
});

test("journal fitting preserves attached photos before loose photos and automatic pictures", async () => {
  const shelf = memoryShelf();
  const book = new Notebook(null, "fly");
  book.grant("meal:sugar", 1, "fly", "picnic");
  const journal = await Journal.open(shelf, "fly", { chars: 1000, pictures: 3 }, book);
  const attached = (await journal.add(photo(1)))!;
  book.photograph("meal:sugar", attached.id, 2);
  const loose = (await journal.add(photo(2)))!;
  await journal.add(first("sleep", 3));
  const latest = (await journal.add(photo(4)))!;
  assert.deepEqual(evictions(journal.entries, { chars: 0, pictures: 0 }, book).map((e) => e.id), [latest.id, journal.entries[1].id, attached.id]);
  assert.ok(journal.entries.includes(attached));
  assert.ok(!journal.entries.includes(loose));
  const small = await Journal.open(shelf, "fly", { chars: 1000, pictures: 1 }, book);
  assert.deepEqual(small.entries.map((e) => [e.kind, !!e.size]), [["photo", true], ["sleep", false]]);
  assert.ok(await small.picture(small.entries[0]));
  assert.equal(await small.add(photo(5)), null, "a full album can decline a new photo");
  const smaller = await Journal.open(shelf, "fly", { chars: 0, pictures: 0 }, book);
  assert.deepEqual(smaller.entries.map((e) => e.kind), ["sleep"]);
  assert.equal(book.state.grants["meal:sugar"][4], undefined);
});

test("a shelf quota error retries without removing an attached photo", async () => {
  const shelf = fullShelf(1800);
  const book = new Notebook(null, "fly");
  book.grant("meal:sugar", 1, "fly", "picnic");
  const journal = await Journal.open(shelf, "fly", LARGE.budget, book);
  const attached = (await journal.add(photo(1, 550)))!;
  const loose = (await journal.add(photo(2, 450)))!;
  book.photograph("meal:sugar", attached.id, 3);
  const next = (await journal.add(photo(3, 900)))!;
  assert.deepEqual(journal.entries.map((e) => e.id), [attached.id, next.id]);
  assert.ok(!journal.entries.includes(loose));
  assert.equal(await journal.add(photo(4, 1400)), null);
  assert.equal(await journal.picture(attached), jpeg(550));
  assert.ok(book.hasPhoto(attached.id));
});

test("an oversized photo leaves the album alone and an unsuccessful index write publishes no photo", async () => {
  const shelf = memoryShelf();
  const journal = await Journal.open(shelf, "fly", { chars: 350, pictures: 3 });
  const old = (await journal.add(photo(1, 100)))!;
  assert.equal(await journal.add(photo(2, 400)), null);
  assert.deepEqual(journal.entries, [old]);
  const broken: Shelf = { ...shelf, set: async (key, value) => {
    if (key === journalKey("fly")) throw new Error("index full");
    await shelf.set(key, value);
  } };
  const reopened = await Journal.open(broken, "fly", SMALL.budget);
  assert.equal(await reopened.add({ ...photo(3), assessment: assessment(3) }), null);
  assert.deepEqual(reopened.entries, [old]);
  assert.deepEqual(await shelf.keys(`${journalKey("fly")}/`), [`${journalKey("fly")}/${old.id}`]);
});

test("missing or invalid album JPEGs cannot be attached and a missing best photo is cleared on open", async () => {
  const shelf = memoryShelf();
  const book = new Notebook(null, "fly");
  book.grant("meal:sugar", 1, "fly", "picnic");
  const journal = await Journal.open(shelf, "fly", SMALL.budget, book);
  const invalid = (await journal.add({ ...photo(1), assessment: assessment(2) }))!;
  await shelf.set(`${journalKey("fly")}/${invalid.id}`, "corrupt data");
  assert.equal(await journal.withPhoto(invalid.id, () => assert.fail("invalid photo offered")), false);
  assert.equal(journal.entries.length, 0);

  const lost = (await journal.add({ ...photo(2), assessment: assessment(2) }))!;
  book.photograph("meal:sugar", lost.id, 2);
  await shelf.remove(`${journalKey("fly")}/${lost.id}`);
  const reopened = await Journal.open(shelf, "fly", SMALL.budget, book);
  assert.equal(reopened.entries.length, 0);
  assert.ok(book.state.grants["meal:sugar"]);
  assert.equal(book.hasPhoto(lost.id), false);
});
