// The fly remembers: in a real (headless) Chromium with the real brain, it
// gives the followed fly a body no new fly has (just fed, its crop full,
// parched, needing sleep) at a spot the place never starts it at, reloads, and finds
// the same fly, as the canvas's state says: its id, its hunger and crop, its
// thirst, its sleep pressure, where it stood. Then a second fly: it comes back after a
// reload, and after the count goes down to one and up again.
//
//   node apps/web/e2e/remembers.e2e.ts            (starts its own Vite server)
//   node apps/web/e2e/remembers.e2e.ts --url http://localhost:5173/
//
// Needs the connectome (npm run brain:fetch) and a Playwright Chromium.

import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { gameUp, openGame, readState, startServer, stopServer, waitFor } from "../../../scripts/play.ts";
import { MEMORY } from "../../../packages/brain/src/learning.ts";
import type { Game } from "../src/game.ts";
import { smellMemoryMap } from "../src/smell-memory-map.ts";
import { readMemory } from "../src/smell-memory.ts";
import { chooseFlies, companyAwake, disableScreensaver } from "./settings.ts";

const args = process.argv.slice(2);
let url = args.includes("--url") ? args[args.indexOf("--url") + 1] : "";
let server: ChildProcess | null = null;
if (!url) {
  const started = await startServer();
  url = started.url;
  server = started.server;
}

const { browser, page, errors } = await openGame({ url, steady: true });
let currentStep = "startup";
const step = (name: string) => { currentStep = name; console.log(`· ${name}`); };
let failed = false;

/** Each fly's place in line and id, as the canvas says. */
const kept = (s: Record<string, string>) => new Map((s.kept ?? "").split(";").filter(Boolean).map((entry) => {
  const [slot, id] = entry.split(":");
  return [Number(slot), id] as const;
}));
const pressureOf = (s: Record<string, string>) => Number(/pressure ([\d.]+)/.exec(s.rhythm ?? "")?.[1]);
const atOf = (s: Record<string, string>) => (s.at ?? "").split(",").map(Number);

try {
  step("a new fly: an id of its own, kept from the start");
  await waitFor(page, "brain=running", 90_000);
  const first = kept(await readState(page));
  const id = first.get(0)!;
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("flies.fly.0")!).id), id);

  step("given a body no new fly has, at a spot the place never starts it at, then reloaded with saved wiring");
  const map = smellMemoryMap();
  const banana = map.smells.find((smell) => smell.smell === "banana")!;
  assert.ok(banana.sweet.length);
  const bytes = Buffer.alloc(MEMORY.header + MEMORY.entry, 0);
  bytes.writeUInt32LE(MEMORY.magic, 0);
  bytes.writeUInt32LE(MEMORY.version, 4);
  bytes.writeUInt32LE(map.layoutHash, 8);
  bytes.writeUInt32LE(map.edgeCount, 12);
  bytes.writeUInt32LE(1, 20);
  bytes.writeUInt32LE(banana.sweet[0], MEMORY.header);
  const spot = await page.evaluate(() => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const { life } = game;
    // Hold the fixture while Chromium starts the reload. The pagehide handler
    // still saves that body through the same path a player uses.
    game.frame = () => {};
    const start = life.world.place.start;
    // Halfway from where it starts to the middle of the table, and a fly's length or two across.
    const x = start.x / 2 + 4;
    const z = start.z / 2 - 4;
    life.setDown(x, z, start.yaw + 1);
    life.hunger.level = 0.05;
    life.hunger.fullness = 0.9;
    life.thirst.level = 0.9;
    life.rhythm!.pressure = 0.95;
    return { x, z, start: [start.x, start.z] };
  });
  // A new page reads the body saved on pagehide. Install the wiring fixture
  // before the game starts, after any last export by the page we're leaving.
  await page.addInitScript((data) => {
    const marker = "test.smell-memory";
    if (sessionStorage.getItem(marker)) return;
    sessionStorage.setItem(marker, "true");
    const key = "flies.fly.0";
    const saved = localStorage.getItem(key);
    if (!saved) return;
    const record = JSON.parse(saved);
    record.learned = { v: 1, data };
    localStorage.setItem(key, JSON.stringify(record));
  }, bytes.toString("base64"));
  await page.reload();
  await gameUp(page);
  const back = await readState(page);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("flies.fly.0")!) as { id: string; body: { hunger: number; fullness: number; thirst: number; sleep: { pressure: number } }; where: { x: number; z: number } });

  step("the same fly: its id, its hunger and crop, its thirst, its need for sleep and where it stood");
  assert.equal(kept(back).get(0), id);
  const reading = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.smellMemory());
  assert.ok(reading);
  assert.deepEqual(JSON.parse(back.smellMemory), reading, "the canvas publishes the saved-memory readout");
  assert.ok(Math.abs(reading.find((smell) => smell.smell === "banana")!.sweet! - 1 / banana.sweet.length) < 1e-12, "exactly one saved banana sweet edge was weakened");
  assert.equal(saved.id, id);
  assert.ok(Math.abs(saved.where.x - spot.x) < 2 && Math.abs(saved.where.z - spot.z) < 2, `saved where it was put: ${JSON.stringify(saved.where)}`);
  // The canvas gives hunger to three places: a saved 0.0504 reads back as 0.050.
  const hunger = Number(back.hunger);
  assert.ok(hunger >= saved.body.hunger - 0.0005 && hunger < 0.2, `hunger ${hunger}: as it was, a little hungrier for the time away (a new fly arrives at 0.7)`);
  const thirst = Number(back.thirst);
  assert.ok(thirst >= saved.body.thirst - 0.0005 && thirst > 0.85, `thirst ${thirst}: as it was, or a little thirstier (a new fly arrives at 0.28)`);
  assert.ok(Number(back.fullness) > 0.3, `fullness ${back.fullness}: its crop still full (a new fly's is empty)`);
  assert.ok(Math.abs(pressureOf(back) - saved.body.sleep.pressure) < 0.01, `pressure ${pressureOf(back)} against ${saved.body.sleep.pressure} saved`);
  const [x, z] = atOf(back);
  assert.ok(Math.hypot(x - saved.where.x, z - saved.where.z) < 0.5, `standing at ${back.at}, where it was`);

  step("the browser brain takes the saved wiring and exports it in the mapped layout");
  await waitFor(page, "brain=running", 90_000);
  const exported = await page.evaluate(async () => {
    const memory = await (globalThis as unknown as { __fly: Game }).__fly.brain.exportMemory?.();
    return memory ? Array.from(memory) : null;
  });
  assert.ok(exported);
  const liveReading = readMemory(Uint8Array.from(exported), map);
  assert.ok(liveReading, "the browser brain exports the mapped layout");
  assert.equal(liveReading.find((smell) => smell.smell === "banana")!.sweet, 1 / banana.sweet.length);
  assert.ok(Math.hypot(x - spot.start[0], z - spot.start[1]) > 4, "not where the place starts a fly");

  step("a second fly is a fly of its own, the same after a reload");
  await disableScreensaver(page);
  await waitFor(page, "brain=running", 90_000);
  await chooseFlies(page, 2);
  const two = kept(await companyAwake(page, 2));
  const second = two.get(1)!;
  assert.match(second, /^[0-9a-f]{32}$/);
  assert.notEqual(second, id);
  await page.reload();
  await disableScreensaver(page);
  await waitFor(page, "brain=running", 90_000);
  const again = kept(await companyAwake(page, 2));
  assert.deepEqual([again.get(0), again.get(1)], [id, second]);

  step("one fly, then two again: the second comes back, not a new one");
  await chooseFlies(page, 1);
  await waitFor(page, "flies=1,company=");
  assert.deepEqual([...kept(await readState(page))], [[0, id]]);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("flies.fly.1")!).id), second, "kept while it is away");
  await chooseFlies(page, 2);
  const returned = kept(await companyAwake(page, 2));
  assert.equal(returned.get(1), second);
  await chooseFlies(page, 1);
  await waitFor(page, "flies=1,company=");

  step("a day away holds back the visible Stats corner for a short story");
  await page.addInitScript(() => {
    const settings = JSON.parse(localStorage.getItem("flies.settings") ?? "{}");
    localStorage.setItem("flies.settings", JSON.stringify({ ...settings, statsPanel: "always" }));
  });
  await page.reload({ waitUntil: "commit" });
  await waitFor(page, "brain=running", 90_000);
  // The story holds for eight game seconds. On a software renderer its
  // hold and the corner's fade can outlast Playwright's wall-clock default.
  const corners = async (after: boolean, seconds: number) => {
    const until = await page.evaluate((seconds) => (globalThis as unknown as { __fly: Game }).__fly.time + seconds, seconds);
    const result = await page.waitForFunction(({ after, until }) => {
      const game = (globalThis as unknown as { __fly: Game }).__fly;
      const { alpha } = game.statsPanel.placement;
      const story = game.hud.returning.announcement;
      if (alpha === 1 && (!after || !story)) return { ready: true, alpha, story };
      return game.time >= until ? { ready: false, alpha, story } : null;
    }, { after, until }, { timeout: 120_000 });
    try {
      const state = await result.jsonValue();
      assert.ok(state?.ready, `Stats did not return within ${seconds} game seconds: ${JSON.stringify(state)}`);
    } finally {
      await result.dispose();
    }
  };
  await corners(false, 8);
  await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.wake(24 * 3600_000));
  const recap = await page.waitForFunction(() => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const text = game.hud.returning.announcement;
    return text && { text, stats: game.statsPanel.placement.alpha };
  }, undefined, { timeout: 120_000 });
  const { text, stats } = await recap.jsonValue() as { text: string; stats: number };
  await recap.dispose();
  assert.match(text, /^24 h away\. Slept /);
  assert.doesNotMatch(text, /Got hungry|Got thirsty/);
  assert.equal(stats, 0);
  await corners(true, 14);

  assert.deepEqual(errors, [], "page errors");
  console.log("passed");
} catch (error) {
  failed = true;
  console.error(`failed (${currentStep}):`, error instanceof Error ? error.message : error);
  console.error("state:", JSON.stringify(await readState(page).catch(() => ({}))));
  if (errors.length) console.error("page errors:\n" + errors.join("\n"));
} finally {
  await browser.close();
  if (server) await stopServer(server);
}
process.exit(failed ? 1 : 0);
