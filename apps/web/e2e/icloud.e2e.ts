// npm run e2e -- icloud   or   node apps/web/e2e/icloud.e2e.ts --url http://localhost:5173/
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import type { Page } from "playwright";
import { MEMORY, readMemory } from "../../../packages/brain/src/learning.ts";
import { chromiumPath, gpuFlags, holdSteady, startServer, stopServer, waitFor } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { LEVELS } from "../src/quality.ts";
import { smellMemoryMap } from "../src/smell-memory-map.ts";
import { installCloud } from "./icloud.ts";
import { clickKit, openShelf } from "./shell.ts";
import { withFullStorage } from "./transfer.ts";

const { layoutHash, edgeCount, smells } = smellMemoryMap();
const edge = smells.find(s => s.smell === "banana")!.sweet[0];
const local = 40, latest = 127;

function memory(weight: number) {
  const bytes = Buffer.alloc(MEMORY.header + MEMORY.entry);
  [MEMORY.magic, MEMORY.version, layoutHash, edgeCount, 0, 1, edge].forEach((value, i) => bytes.writeUInt32LE(value, i * 4));
  bytes[MEMORY.header + 4] = weight;
  return bytes;
}

// The brain keeps learning between clicks. Only the edge we changed identifies the save.
function weight(bytes: Uint8Array) {
  const { index, factor } = readMemory(bytes, layoutHash, edgeCount);
  return Math.round((factor[index.indexOf(edge)] ?? 1) * MEMORY.steps);
}

const savedWeight = (data?: string) => data && weight(Buffer.from(data, "base64"));
const remote = "abcdef0123456789".repeat(2);
type TestWindow = { __fly: Game; testCloud: ReturnType<typeof installCloud> };

async function saves(page: Page) {
  await openShelf(page);
  await clickKit(page, "sync");
  await waitFor(page, "screen=sync");
}

async function controls(page: Page) {
  const game = await page.evaluateHandle(() => (globalThis as unknown as TestWindow).__fly);
  const host = await page.evaluateHandle(() => (globalThis as unknown as TestWindow).testCloud);
  const learn = async (value: number) => {
    assert.ok(await game.evaluate((g, bytes) => g.brain.importMemory!(Uint8Array.from(bytes)), [...memory(value)]));
    assert.notEqual(savedWeight(await game.evaluate(g => g.remembered.get(0)?.learned?.data)), value, "only the worker has the new weight");
  };
  const live = async () => {
    const data = await game.evaluate(async g => {
      const bytes = await g.brain.exportMemory!();
      return bytes && Array.from(bytes);
    });
    assert.ok(data, "the worker exported its memory");
    return weight(Uint8Array.from(data));
  };
  const button = async (name: string) => {
    const id = await game.evaluate((g, name) => g.screens.sync.surface.describe().find(item => item.name === name)?.id, name);
    assert.ok(id, name);
    await clickKit(page, id);
  };
  return { page, host, game, learn, live, button };
}

async function localFly(page: Page) {
  const first = await waitFor(page, "icloud=local,brain=running,screen=play", 120_000);
  const device = await controls(page);
  await saves(page);
  await device.learn(local);
  return { ...device, id: first.kept.split(":")[1], kept: first.kept };
}

type Device = Awaited<ReturnType<typeof localFly>>;

async function optIn({ page, host, game, button, id, live }: Device, { conflict = false, expected = local } = {}) {
  if (conflict) await host.evaluate((h, id) => h.seed(id), remote);
  await button("Use iCloud");
  if (conflict) {
    console.log("· A different iCloud fly needs consent before copying this fly and its learning");
    await waitFor(page, "icloud=choice,screen=sync");
    assert.equal(await game.evaluate(g => g.screens.sync.accessBody), "iCloud may also save this device’s fly and its learned memory.");
    assert.deepEqual(await host.evaluate(h => h.writes), []);
    await button("Use iCloud fly");
  }
  const primary = conflict ? remote : id;
  await waitFor(page, `icloud=here,screen=play,brain=running,kept~^0:${primary}:`, 120_000);
  assert.deepEqual(await host.evaluate(h => h.slots().filter(Boolean)), conflict ? [remote, id] : [id]);
  const uploaded = await host.evaluate((h, id) => h.fly(id).payload.learned?.data, id);
  assert.ok(uploaded, "the cloud copy includes the local fly’s memory");
  assert.equal(savedWeight(uploaded), expected, "opt-in exports the live worker");
  assert.equal(await live(), conflict ? MEMORY.steps : expected, "the worker takes the chosen fly's learning");
}

async function changeAccount(device: Device, scenario: "account" | "first-refresh" | "interrupted" | "refresh" | "relaunch") {
  const { page, id } = device;
  const duringOptIn = scenario === "first-refresh";
  const replicaFailed = scenario === "refresh" || scenario === "relaunch";
  if (duringOptIn) {
    console.log("· The account changes during the first opt-in, before either account marker exists");
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("flies.icloud"))), []);
    await device.host.evaluate(h => { h.changeOnRefresh = true; });
    await device.button("Use iCloud");
  } else if (scenario !== "account") {
    const failed = replicaFailed ? "flies.icloud.replica" : "flies.icloud.legacy-owner";
    console.log(`· Storage rejects only the first ${failed} write after opt-in`);
    await page.evaluate(failed => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key !== failed || localStorage.getItem("flies.icloud") !== "1") return set.call(this, key, value);
        Storage.prototype.setItem = set;
        // Leave before the next frame can retry the failed binding on account A.
        if (key === "flies.icloud.replica") queueMicrotask(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
        throw new DOMException("Full", "QuotaExceededError");
      };
    }, failed);
    await device.button("Use iCloud");
    await waitFor(page, replicaFailed ? "hidden=true" : "icloud=account,screen=sync");
    assert.match(await device.game.evaluate(g => g.screens.sync.accessBody ?? ""), /Can’t save this account/);
    assert.equal(await page.evaluate(() => localStorage.getItem("flies.icloud.replica")), replicaFailed ? null : "first");
    assert.deepEqual(await device.host.evaluate(h => h.writes), []);
  } else await optIn(device);
  console.log("· The new account starts with its own fly and learning");
  if (!duringOptIn) await device.host.evaluate(h => h.changeAccount());
  if (scenario === "relaunch") await page.reload();
  else if (scenario === "refresh") await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  const after = await waitFor(page, replicaFailed || duringOptIn ? "hidden=false,icloud~^(account|here)$" : "icloud=account,screen=sync");
  const { host, button, live } = scenario === "relaunch" ? await controls(page) : device;
  if (duringOptIn) assert.deepEqual(await host.evaluate(h => h.activeReads), ["refresh:first", "open:second"]);
  assert.equal(await host.evaluate(h => h.replica), "second");
  assert.deepEqual(await host.evaluate(h => h.writes.map(w => w.op)), [], "no writes or claims to account B before consent");
  const { replica, owner, saved } = await page.evaluate(() => ({
    replica: localStorage.getItem("flies.icloud.replica"),
    owner: JSON.parse(localStorage.getItem("flies.icloud.legacy-owner") ?? "null")?.replica,
    saved: JSON.parse(localStorage.getItem("flies.fly.0")!),
  }));
  assert.notEqual(replica, "second", "no binding to account B before consent");
  assert.notEqual(owner, "second", "account B does not own the local fly");
  assert.equal(saved.id, id);
  assert.equal(savedWeight(saved.learned?.data), local);
  assert.equal(after.icloud, "account", "account B needs its own consent");
  assert.equal(after.screen, "sync");
  await button("Use this iCloud account");
  const fresh = await waitFor(page, "icloud=here,screen=play,brain=running", 120_000);
  const other = fresh.kept.split(":")[1];
  assert.notEqual(other, id);
  assert.deepEqual(await host.evaluate(h => h.slots().filter(Boolean)), [other]);
  const writes = await host.evaluate(h => JSON.stringify(h.writes));
  assert.ok(!writes.includes(id) && !writes.includes(saved.learned.data), "no old identity or learning in the new account's writes");
  assert.equal(await live(), MEMORY.steps, "the new worker did not inherit the old weight");
}

async function fullDevice(device: Device) {
  const { page, host, game, button, learn, live, kept } = device;
  const saved = await game.evaluate(async g => {
    await g.remembered.checkpoint(0, g.life, g.here, Date.now());
    return JSON.parse(localStorage.getItem("flies.fly.0")!);
  });
  assert.equal(savedWeight(saved.learned.data), local);
  assert.ok(saved.body.hunger > 0.5);
  await learn(latest);
  await game.evaluate(g => {
    g.life.hunger.level = 0.05;
    g.life.hunger.fullness = 0.9;
  });
  await withFullStorage(page, "flies.fly.0", async () => {
    await button("Use iCloud");
    await page.waitForFunction(g => g.brain.status === "running" &&
      (g.screens.sync.accessName === "Not saved" || g.screen === "play"), game);
    assert.equal(await live(), latest, "the worker keeps the learning that didn't fit on disk");
    await waitFor(page, `brain=running,screen=sync,icloud=local,kept=${kept},hunger<0.2,fullness>0.5`);
    assert.match(await game.evaluate(g => g.screens.sync.accessBody ?? ""), /Couldn’t save this fly/);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("flies.fly.0")!)), saved);
    assert.notEqual(await page.evaluate(() => localStorage.getItem("flies.icloud")), "1");
    assert.deepEqual(await host.evaluate(h => h.writes), []);
  });
  await optIn(device, { expected: latest });
  await waitFor(page, "hunger<0.2,fullness>0.5");
}

async function playLocally(device: Device) {
  await optIn(device, { conflict: true });
  const { page, host, learn, live, button, kept } = device;
  console.log("· Play locally releases the latest cloud memory and restores the independent local save");
  await saves(page);
  await learn(latest);
  await button("Play locally");
  await waitFor(page, `icloud=local,screen=sync,brain=running,kept=${kept}`, 120_000);
  await page.waitForFunction(h => h.deactivated, host);
  const released = await host.evaluate((h, id) => h.fly(id), remote);
  assert.equal(released.lease.holder, null);
  assert.equal(savedWeight(released.payload.learned?.data), latest);
  assert.equal(await live(), local);
  assert.equal(await page.evaluate(() => localStorage.getItem("flies.icloud")), "0");
}

async function lateGrant(device: Device) {
  await optIn(device);
  const { page, host, id, live } = device;
  console.log("· Hiding between grant and arrival must preserve what this fly learned elsewhere");
  const wake = () => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
  await waitFor(page, "hidden=true");
  await page.waitForFunction(h => h.fly(h.slots()[0]!).lease.holder === null, host);
  const newer = await host.evaluate((h, { id, data }) => {
    h.hideOnGrant = true;
    return h.playElsewhere(id, { v: 1, data });
  }, { id, data: memory(latest).toString("base64") });
  await wake();
  await page.waitForFunction(h => h.statusAtHide && h.fly(h.slots()[0]!).lease.holder === null, host);
  assert.equal(await host.evaluate(h => h.statusAtHide), "here");
  const after = await host.evaluate((h, id) => h.fly(id), id);
  assert.deepEqual(after.payload, newer.payload);
  assert.equal(after.sequence, newer.sequence);
  // Page publishes hidden immediately, but the game still shows its last frame until the next draw.
  const asleep = await waitFor(page, "hidden=true");
  await wake();
  await waitFor(page, `drawnAt>${asleep.drawnAt},hidden=false,icloud=here,screen=play,brain=running`, 120_000);
  assert.equal(await live(), latest);
}

const { values } = parseArgs({ options: { url: { type: "string" } } });
const served = values.url ? null : await startServer();
try {
  const browser = await chromium.launch({ executablePath: chromiumPath(), args: gpuFlags() });
  try {
    for (const scenario of ["empty", "conflict", "account", "first-refresh", "interrupted", "relaunch", "refresh", "full"] as const) {
      console.log(`· Opting in with live local memory (${scenario})`);
      const context = await browser.newContext();
      await holdSteady(context, LEVELS.length - 1);
      await context.addInitScript(installCloud);
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(values.url ?? served!.url);
      const device = await localFly(page);
      if (scenario === "empty") await lateGrant(device);
      else if (scenario === "conflict") await playLocally(device);
      else if (scenario === "full") await fullDevice(device);
      else await changeAccount(device, scenario);
      assert.deepEqual(errors, [], "page errors");
      await context.close();
    }
  } finally {
    await browser.close();
  }
  console.log("iCloud e2e passed");
} finally {
  if (served) await stopServer(served.server);
}
