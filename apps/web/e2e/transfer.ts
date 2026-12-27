import assert from "node:assert/strict";
import { buffer } from "node:stream/consumers";
import type { Page } from "playwright";
import { targetOf, waitFor, waitWithin } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { decodeTransfer, encodeTransfer } from "../src/transfer.ts";
import { clickKit, openShelf, shelfItems } from "./shell.ts";

async function exportFile(page: Page) {
  await clickKit(page, "transfer-make");
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 30_000 }), clickKit(page, "transfer-file")]);
  const file = await buffer(await download.createReadStream());
  return { file, fly: (await decodeTransfer(file.toString())).fly };
}

/** Hold just this file's read across Back, leaving the next transfer free to finish first. */
async function slowFile(page: Page, contents: Buffer) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 30_000 }), clickKit(page, "transfer-read")]);
  const pending = await page.evaluateHandle((input) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let started = false;
    input.addEventListener("change", () => {
      const file = (input as HTMLInputElement).files![0];
      const text = file.text();
      file.text = () => { started = true; return gate.then(() => text); };
    }, { capture: true, once: true });
    return { release, started: () => started };
  }, chooser.element());
  await chooser.setFiles({ name: "fly.flies", mimeType: "text/plain", buffer: contents });
  assert.ok(await pending.evaluate((read) => read.started()), "the file was being read before Back");
  return pending;
}

async function paste(page: Page, code: string) {
  await clickKit(page, "transfer-paste");
  await page.keyboard.insertText(code);
  await page.keyboard.press("Enter");
}

export async function transferFly(page: Page, other: Page, id: string, saved: Buffer) {
  const game = await page.evaluateHandle(() => (globalThis as unknown as { __fly: Game }).__fly);
  await openShelf(page);
  await clickKit(page, "sync");
  await waitFor(page, "edition=web,screen=sync,followedFly=0");

  // Change the banana edge in the worker alone, between regular saves.
  const fresh = Buffer.from(saved);
  fresh[fresh.length - 1] = 127;
  assert.ok(await game.evaluate((g, bytes) => g.brain.importMemory!(Uint8Array.from(bytes)), [...fresh]));
  assert.notEqual(await game.evaluate((g) => g.remembered.get(0)?.learned?.data), fresh.toString("base64"));
  const { file, fly } = await exportFile(page);
  const name = await game.evaluate((g) => g.remembered.get(0)!.name);
  assert.equal(fly.id, id);
  assert.equal(fly.name, name);
  assert.deepEqual(fly.learned, { v: 1, data: fresh.toString("base64") }, "export includes the worker's latest memory");

  await paste(page, "not a fly code");
  await page.waitForFunction((g) => g.screens.sync.accessBody === "Cannot read this transfer", game);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("flies.web.fly.0")!).id), id, "invalid data preserves the save");
  const pending = await slowFile(page, file);
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=shelf");
  await clickKit(page, "sync");
  await clickKit(page, "transfer-make");
  await targetOf(page, "kit:transfer-file");

  // Leave a real confirmation outstanding while the other tab replaces June.
  await other.goto(page.url());
  await waitFor(other, `screen=play,brain=running,kept~^0:${id}:`, 120_000);
  await openShelf(other);
  await clickKit(other, "sync");
  await paste(other, await encodeTransfer({ fly: { ...fly, id: "fedcba9876543210".repeat(2), name: "Fig" } }));
  await targetOf(other, "kit:transfer-apply");
  const prompt = () => other.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.screens.sync.accessBody ?? "");
  assert.match(await prompt(), /Fig will replace June/);

  const chosen = {
    ...fly, id: "0123456789abcdef".repeat(2), name: "Clementine", born: Number(fly.born) - 60_000,
    learned: { v: 1, data: saved.toString("base64") },
  };
  await paste(page, await encodeTransfer({ fly: chosen }));
  await targetOf(page, "kit:transfer-apply");
  await pending.evaluate((read) => read.release());
  await pending.dispose();
  // The first arrow after pointing reveals the safe default, Back.
  await page.keyboard.press("ArrowDown");
  await waitWithin(page, "screen=sync,focus=back", 8);
  await page.keyboard.press("ArrowDown");
  await waitWithin(page, "screen=sync,focus=transfer-apply", 8);
  const before = await game.evaluate((g) => ({
    id: g.remembered.get(0)?.id, prompt: g.screens.sync.accessBody, recorded: g.recorder.time, time: g.time,
  }));
  assert.ok(before.prompt?.includes(chosen.name) && before.prompt.includes(name), "confirmation identifies both flies");
  assert.equal(before.id, id, "no replacement before confirmation");
  assert.ok(before.recorded > 0);
  await page.keyboard.press("Enter");
  await page.waitForFunction((g) => g.screens.sync.accessBody === "Fly imported", game);
  const after = await game.evaluate((g) => ({
    fly: JSON.parse(localStorage.getItem("flies.web.fly.0")!), recorded: g.recorder.time, time: g.time,
    actions: g.screens.sync.surface.describe().map((a) => a.id),
  }));
  assert.equal(after.fly.id, chosen.id, "a late file cannot supersede the confirmed code");
  assert.equal(after.fly.name, chosen.name);
  assert.deepEqual(after.fly.learned, chosen.learned);
  assert.ok(after.recorded <= after.time - before.time + 1e-6, "Rewind contains only the new fly's life");
  assert.ok(after.actions.includes("transfer-make") && !after.actions.includes("transfer-file") &&
    !after.actions.includes("transfer-copy"), "the previous fly's code is no longer offered");
  await waitFor(page, `screen=sync,brain=running,kept=0:${chosen.id}:${chosen.born}`, 120_000);
  const { fly: restored } = await exportFile(page);
  assert.equal(restored.id, chosen.id);
  assert.equal(restored.name, chosen.name);
  assert.deepEqual(restored.learned, chosen.learned, "the replacement brain exports the chosen fly's memory");
  // A tab on the previous build still checkpoints June as it closes.
  await other.evaluate(fly => localStorage.setItem("flies.fly.0", JSON.stringify(fly)), fly);
  await clickKit(other, "transfer-apply");
  await targetOf(other, "kit:transfer-make");
  const kept = await other.evaluate(() => JSON.parse(localStorage.getItem("flies.web.fly.0")!));
  assert.equal(kept.id, chosen.id, "consent to replace June cannot replace Clementine");
  assert.equal(kept.name, chosen.name);
  assert.deepEqual(kept.learned, chosen.learned);
  assert.match(await prompt(), /saved fly has changed/i);
  await game.dispose();
  return chosen.id;
}

/** A phone that receives a café fly must open and stay at the café. */
export async function transferPlace(page: Page) {
  await waitFor(page, "edition=full,brain=running,screen=play,place=lab", 120_000);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("flies.web.fly.0")!));
  const id = "ef0dcba789123456".repeat(2);
  const whereV2 = { place: "restaurant", x: 0, z: 28, y: 0, yaw: 1.48 };
  const code = await encodeTransfer({ fly: { ...saved, id, name: "Fig", where: null, whereV2 } });
  await openShelf(page);
  await clickKit(page, "sync");
  await paste(page, code);
  await targetOf(page, "kit:transfer-apply");
  await page.keyboard.press("Escape");
  await waitWithin(page, "screen=sync,place=lab", 8);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("flies.web.fly.0")!).id), saved.id);
  await paste(page, code);
  await clickKit(page, "transfer-apply");
  const verify = async (screen: "sync" | "play") => {
    await waitFor(page, `screen=${screen},place=restaurant,brain=running,kept=0:${id}:${saved.born}`, 120_000);
    const places = await page.evaluate(() => {
      const g = (globalThis as unknown as { __fly: Game }).__fly;
      return [g.here, g.settings.place, g.remembered.get(0)?.where?.place,
        JSON.parse(localStorage.getItem("flies.settings")!).place];
    });
    assert.deepEqual(places, Array(4).fill("restaurant"));
  };
  await verify("sync");
  await page.reload();
  await verify("play");
}

/** The fly record no longer fits, but small preferences still do. */
export async function withFullStorage(page: Page, slot: string, check: () => Promise<void>) {
  const previous = await page.evaluateHandle(slot => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === slot) throw new DOMException("Storage is full", "QuotaExceededError");
      write.call(this, key, value);
    };
    return write;
  }, slot);
  try {
    await check();
  } finally {
    await previous.evaluate(write => { Storage.prototype.setItem = write; });
    await previous.dispose();
  }
}

/** Failure of the primary checkpoint must leave a working way to take the fly home. */
export async function transferUnsaved(page: Page) {
  await withFullStorage(page, "flies.web.fly.0", async () => {
    const saved = await page.evaluate(() => localStorage.getItem("flies.web.fly.0")!);
    const game = await page.evaluateHandle(() => (globalThis as unknown as { __fly: Game }).__fly);
    const id = await game.evaluate(async (g) => (await g.remembered.checkpoint(0, g.life, g.here, Date.now()))?.id);
    assert.equal(id, JSON.parse(saved).id);
    await openShelf(page);
    assert.equal((await shelfItems(page)).find(item => item.id === "sync")?.name, "Not saved");
    await clickKit(page, "sync");
    await waitFor(page, "screen=sync");
    assert.match(await game.evaluate(g => g.screens.sync.accessBody ?? ""), /Export your fly/);
    const { fly } = await exportFile(page);
    assert.equal(fly.id, id);
    assert.equal(fly.name, JSON.parse(saved).name);
    assert.equal(await page.evaluate(() => localStorage.getItem("flies.web.fly.0")), saved);
    await game.dispose();
  });
}
