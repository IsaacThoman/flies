// Restore a fly's identity, body, position and learned smells in Chromium.
// The private rooms harness can also restore a second fly. Opening the same
// save in the single-fly game leaves that companion's record intact, even
// when Transfer fly replaces the followed fly.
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
import { openShelf, shelfItems, useEdition } from "./shell.ts";
import { transferFly, transferPlace, transferUnsaved } from "./transfer.ts";

const args = process.argv.slice(2);
let url = args.includes("--url") ? args[args.indexOf("--url") + 1] : "";
let server: ChildProcess | null = null;
if (!url) {
  const started = await startServer();
  url = started.url;
  server = started.server;
}

let opened: Awaited<ReturnType<typeof openGame>> | undefined;
const errors: string[] = [];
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
  opened = await openGame({ url, steady: true }, undefined, errors);
  const { page } = opened;
  step("a new fly: an id of its own, kept from the start");
  const first = kept(await waitFor(page, "brain=running,screen=play,flies=1,company=", 120_000));
  assert.equal(first.size, 1);
  const id = first.get(0)!;
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("flies.web.fly.0")!).id), id);
  assert.equal(await page.evaluate(() => localStorage.getItem("flies.fly.0")), null, "new profiles use only the browser slot");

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
    const life = (globalThis as unknown as { __fly: Game }).__fly.life;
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
  // Before the new page starts, put the body saved on pagehide and the
  // wiring fixture in the previous build's slot to exercise the upgrade.
  await page.addInitScript((data) => {
    const marker = "test.smell-memory";
    if (sessionStorage.getItem(marker)) return;
    sessionStorage.setItem(marker, "true");
    const key = "flies.web.fly.0";
    const saved = localStorage.getItem(key);
    if (!saved) return;
    const record = JSON.parse(saved);
    record.name = "June";
    record.learned = { v: 1, data };
    record.metSmells = ["banana"];
    localStorage.setItem("flies.fly.0", JSON.stringify(record));
    localStorage.removeItem(key);
  }, bytes.toString("base64"));
  await page.reload();
  await gameUp(page);
  const back = await readState(page);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("flies.web.fly.0")!) as { id: string; body: { hunger: number; fullness: number; thirst: number; sleep: { pressure: number } }; whereV2: { x: number; z: number } });

  step("the same fly: its id, its hunger and crop, its thirst, its need for sleep and where it stood");
  assert.equal(kept(back).get(0), id);
  const reading = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.smellMemory());
  assert.ok(reading);
  assert.deepEqual(JSON.parse(back.smellMemory), reading, "the canvas publishes the saved-memory readout");
  assert.ok(Math.abs(reading.find((smell) => smell.smell === "banana")!.sweet! - 1 / banana.sweet.length) < 1e-12, "exactly one saved banana sweet edge was weakened");
  assert.equal(saved.id, id);
  assert.ok(Math.abs(saved.whereV2.x - spot.x) < 2 && Math.abs(saved.whereV2.z - spot.z) < 2, `saved where it was put: ${JSON.stringify(saved.whereV2)}`);
  // The canvas gives hunger to three places: a saved 0.0504 reads back as 0.050.
  const hunger = Number(back.hunger);
  assert.ok(hunger >= saved.body.hunger - 0.0005 && hunger < 0.2, `hunger ${hunger}: as it was, a little hungrier for the time away (a new fly arrives at 0.7)`);
  const thirst = Number(back.thirst);
  assert.ok(thirst >= saved.body.thirst - 0.0005 && thirst > 0.85, `thirst ${thirst}: as it was, or a little thirstier (a new fly arrives at 0.28)`);
  assert.ok(Number(back.fullness) > 0.3, `fullness ${back.fullness}: its crop still full (a new fly's is empty)`);
  assert.ok(Math.abs(pressureOf(back) - saved.body.sleep.pressure) < 0.01, `pressure ${pressureOf(back)} against ${saved.body.sleep.pressure} saved`);
  const [x, z] = atOf(back);
  assert.ok(Math.hypot(x - saved.whereV2.x, z - saved.whereV2.z) < 0.5, `standing at ${back.at}, where it was`);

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

  step("the shelf shows the saved banana reading with the model's limits");
  await openShelf(page);
  const plate = await shelfItems(page);
  assert.match(plate.find((item) => item.id === "smells")?.description ?? "", /don't change what this model does/);
  const bananaRow = plate.find((item) => item.id === "smell:banana");
  assert.ok(bananaRow);
  assert.equal(bananaRow.kind, "text");
  assert.match(String(bananaRow.value), /Met with food, less than 1 percent/);

  step("the rooms harness keeps a second fly across reloads");
  await useEdition(page, "rooms");
  await page.reload();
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
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("flies.web.fly.1")!).id), second, "kept while it is away");
  await chooseFlies(page, 2);
  const returned = kept(await companyAwake(page, 2));
  assert.equal(returned.get(1), second);

  step("a regular web launch keeps just the first fly active and preserves the second's record");
  const context = page.context();
  await page.close();
  const solo = await context.newPage();
  opened.page = solo;
  solo.on("pageerror", (error) => errors.push(error.message));
  await solo.goto(url);
  const single = await waitFor(solo, "brain=running,screen=play,flies=1,company=", 120_000);
  assert.deepEqual([...kept(single)], [[0, id]]);
  const companion = await solo.evaluate(() => localStorage.getItem("flies.web.fly.1")!);
  assert.equal(JSON.parse(companion).id, second);

  step("Transfer fly exports live memory and resists a late file read and a stale confirmation in another tab");
  const other = await context.newPage();
  other.on("pageerror", (error) => errors.push(error.message));
  let imported: string;
  try {
    imported = await transferFly(solo, other, id, bytes);
  } finally {
    await other.close();
  }
  assert.equal(await solo.evaluate(() => localStorage.getItem("flies.web.fly.1")), companion, "the companion's whole record stays intact");
  step("accepting a café fly changes the active place across reloads, cancelling keeps Lab");
  await useEdition(solo, "full");
  await solo.reload();
  assert.equal(kept(await waitFor(solo, "screen=play")).get(0), imported, "an older tab's final save cannot undo the import");
  await transferPlace(solo);
  step("a full device flags the unsaved fly on the Shelf and still exports it");
  await transferUnsaved(solo);
  assert.deepEqual(errors, [], "page errors");
  console.log("passed");
} catch (error) {
  failed = true;
  console.error(`failed (${currentStep}):`, error instanceof Error ? error.message : error);
  if (opened) console.error("state:", JSON.stringify(await readState(opened.page).catch(() => ({}))));
  if (errors.length) console.error("page errors:\n" + errors.join("\n"));
} finally {
  await opened?.browser.close();
  if (server) await stopServer(server);
}
process.exit(failed ? 1 : 0);
