// The fly's journal with the real brain: its first visit and first meal of
// sugar (dropped at its mouth; whether it eats is its brain's choice, so the
// drops are bounded), each kept in the notebook and with a picture taken as
// it happened, and a photo taken in Photo mode. The journal shows their
// pictures, and after a reload they are all still there.
//
//   node apps/web/e2e/journal.e2e.ts [--url http://localhost:5173/] [--shots dir]
//
// Needs the connectome (npm run brain:fetch) and a Playwright Chromium.

import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { Page } from "playwright";
import { gameUp, openGame, readState, startServer, stopServer, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { MAX_MOMENT_HOLDS } from "../src/journal/moment-frame.ts";
import { clickKit, homeTile, pickSlot } from "./shell.ts";
import { dropFood } from "./feeding.ts";

const { values } = parseArgs({ options: { url: { type: "string" }, shots: { type: "string" } } });
let url = values.url;
let server: ChildProcess | null = null;
if (!url) {
  const started = await startServer();
  url = started.url;
  server = started.server;
}
const shots = values.shots;
if (shots) await mkdir(shots, { recursive: true });
const shot = async (page: Page, name: string) => {
  if (shots) {
    await waitForGameTime(page, 0.6);
    await page.screenshot({ path: path.join(shots, `${name}.png`) });
  }
};
const journal = async (page: Page) => (await readState(page)).journal ?? "";
/** Waits, in game time, for the journal to have an entry matching `entry`. */
async function journalHas(page: Page, entry: RegExp, seconds: number) {
  const until = (await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.time)) + seconds;
  for (;;) {
    if (entry.test(await journal(page))) return true;
    if ((await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.time)) > until) return false;
    await waitForGameTime(page, 0.2);
  }
}

/** The sighting and the queued shutter each write a separate print. */
async function mealPrints(page: Page) {
  const until = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.time + 8);
  const result = await page.waitForFunction((until) => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const entries = game.journal?.entries;
    const meal = entries?.find((entry) => entry.key === "meal:sugar");
    const shot = entries?.find((entry) => entry.kind === "photo");
    if (meal?.size && shot?.assessment) return { photo: { id: shot.id, ...shot.assessment } };
    return game.time >= until ? { photo: null } : undefined;
  }, until, { timeout: 240_000 });
  try {
    return (await result.jsonValue())!.photo;
  } finally {
    await result.dispose();
  }
}
/** The fly can add other firsts between these pictures. Look for the wanted one in the viewer. */
async function openPicture(page: Page, key: string) {
  const entries = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.journal?.entries.length ?? 0);
  for (let step = 0; step < entries; step++) {
    const state = await readState(page);
    if (state.journalOpen === key) {
      await waitFor(page, `journalOpen=${key},journalShown=1`);
      return;
    }
    await page.keyboard.press("ArrowRight");
    await waitFor(page, `albumPhoto~^(?!${state.albumPhoto}$).+`);
  }
  assert.fail(`no ${key} in the picture viewer`);
}

const savedPictures = (page: Page) => page.evaluate(() =>
  (globalThis as unknown as { __fly: Game }).__fly.journal!.entries.map((entry) => [entry.id, entry.size] as const),
);

const launch = new URL(url);
launch.searchParams.set("alone", "");
const { browser, page, errors } = await openGame({ url: launch.href, steady: true });
const step = (name: string) => console.log(`- ${name}`);
// A JPEG's bytes start "/9j/" in base64: no request may carry one.
const sent: string[] = [];
page.on("request", (request) => {
  if ((request.postData() ?? "").includes("/9j/")) sent.push(request.url());
});
try {
  // The offered sugar must be the first sugar sighting. The picnic's spilt
  // sugar has its own journal key but shares this Notebook entry.
  await page.evaluate(() => {
    const { life: { pantry } } = (globalThis as unknown as { __fly: Game }).__fly;
    for (const food of pantry.foods.slice()) if (food.name === "spilt sugar") pantry.remove(food);
  });
  await waitFor(page, "screen=play,brain=running", 240_000);
  step("arriving: its first visit to the picnic table is kept with a picture once it has been seen there");
  assert.ok(await journalHas(page, /place:picnic\+/, 30), `no picture of its first visit: ${await journal(page)}`);

  step("a first meal: sugar dropped at its mouth until its brain chooses to eat, kept with a picture of it eating");
  await waitFor(page, "tool=feed,variant=sugar");
  // Ask for a shot on the actual feeding frame, before the observer and
  // world capture run. Pin a close view until its photo is kept.
  await page.evaluate(() => {
    const { life, director, photos } = (globalThis as unknown as { __fly: Game }).__fly;
    const stepLife = life.step;
    const fov = director.camera.fov;
    const stop = photos.onPhoto(() => {
      director.pinned = null;
      director.camera.fov = fov;
      director.camera.updateProjectionMatrix();
      stop();
    });
    life.step = function (dt, now) {
      stepLife.call(this, dt, now);
      if (this.sweetBite?.name.toLowerCase() !== "sugar" || !photos.state.startsWith("idle") || !photos.snap()) return;
      this.step = stepLife;
      const { x, y, z } = this.body.position;
      const yaw = this.body.yaw + 1.4;
      director.pinned = { eye: { x: x + 9 * Math.sin(yaw), y: y + 4.8, z: z + 9 * Math.cos(yaw) }, target: { x, y: y + 0.8, z }, fov: 37 };
    };
  });
  const countBeforeMeal = Number((await readState(page)).notebookCount);
  let scored: Awaited<ReturnType<typeof mealPrints>> = null;
  for (let drop = 1; drop <= 8 && !scored; drop++) {
    await page.evaluate(() => {
      const { hands, life } = (globalThis as unknown as { __fly: Game }).__fly;
      hands.release();
      const start = life.world.place.start;
      life.body.place(start.x, start.z, start.yaw, start.y);
    });
    await waitForGameTime(page, 1.5);
    await dropFood(page, () => page.keyboard.press("Enter"));
    scored = await mealPrints(page);
    const s = await readState(page);
    console.log(`  drop ${drop}: sweet ${s.sweet}, feed ${s.feed}, meals ${s.meals}${scored ? ", sighting and photo kept" : ""}`);
  }
  assert.ok(scored, `eight drops of sugar without both the sighting and a photo: ${await journal(page)}`);
  await waitFor(page, `notebookCount>${countBeforeMeal}`);
  const meal = await page.evaluate(() => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const grant = game.notebook.state.grants["meal:sugar"];
    const picture = game.journal?.entries.find((entry) => entry.key === "meal:sugar");
    return { grant, picture: picture?.id, fly: game.remembered.get(0)?.id };
  });
  assert.ok(meal.grant, "the notebook granted the meal");
  assert.equal(meal.grant[1], meal.fly);
  assert.equal(meal.grant[2], "picnic");
  assert.ok(meal.picture);
  assert.deepEqual(meal.grant[3], [meal.fly, meal.picture]);
  step("the Notebook opens the measured first meal as seen and sends its print to the Album");
  await homeTile(page, "notebook", "notebook");
  await waitFor(page, "screen=notebook,notebookChapter=today");
  await shot(page, "notebook-today");
  // Home was opened by pointing, so the first arrow reveals focus.
  await page.keyboard.press("ArrowRight");
  await waitForGameTime(page, 0.1);
  await page.keyboard.press("ArrowRight");
  await waitFor(page, "notebookFocus=book:chapters:meals");
  await page.keyboard.press("Enter");
  await waitFor(page, "notebookChapter=meals,notebookEntries~meal:sugar=seen");
  await shot(page, "notebook-meals");
  await page.keyboard.press("ArrowDown");
  await waitFor(page, "notebookFocus=book:entry:0");
  await page.keyboard.press("Enter");
  await waitFor(page, "notebookDetail=meal:sugar,notebookDetailState=seen");
  await shot(page, "notebook-sighting");
  await page.keyboard.press("ArrowRight");
  await waitFor(page, "notebookFocus=detail:album");
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=album,journalOpen=meal:sugar,journalShown=1");
  await page.keyboard.press("Escape");
  await waitFor(page, "journalOpen=");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=notebook");

  step("the Album offers a scored picture of the actual bite for the sugar entry");
  assert.equal(scored.matches[0], "meal:sugar");
  assert.ok(scored.score.inFrame && scored.score.stars >= 2, JSON.stringify(scored.score));
  await clickKit(page, "notebook:album");
  await waitFor(page, "screen=album");
  await waitFor(page, "journalShown>1");
  await page.keyboard.press("Enter");
  await waitFor(page, "albumPhoto~.");
  await openPicture(page, "photo");
  await clickKit(page, "album:attach");
  await waitFor(page, "albumModal=attach");
  await clickKit(page, "album:choice:0");
  await page.waitForFunction(() => (globalThis as unknown as { __fly: Game }).__fly.notebook.state.grants["meal:sugar"]?.[4]);
  console.log(`  attached ${scored.matches[0]} with ${scored.score.stars} stars`);
  await page.keyboard.press("Escape");
  await waitFor(page, "journalOpen=");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=notebook,notebookEntries~meal:sugar=photographed");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=home");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=play");
  await shot(page, "first-meal-play");

  step("Photo mode: Select takes the world as the camera shows it, without the HUD");
  await pickSlot(page, "camera");
  await waitFor(page, "screen=photo");
  await page.keyboard.press("ArrowUp");
  await waitForGameTime(page, 1);
  // Queue Select once the photographer is idle, before an automatic print can take it.
  await page.waitForFunction(() => {
    const { photos } = (globalThis as unknown as { __fly: Game }).__fly;
    if (!photos.canSnap) return false;
    for (const type of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter" }));
    return true;
  });
  assert.ok(await journalHas(page, /photo\+.*photo\+/, 10), `no second photo: ${await journal(page)}`);
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=play");

  step("the Album from Home: newest first, the pictures drawn, one opened big");
  await homeTile(page, "album", "album");
  await waitFor(page, "screen=album,journalShown>2");
  await shot(page, "journal");
  await page.keyboard.press("Enter");
  await waitFor(page, "albumPhoto~.");
  await openPicture(page, "photo");
  await shot(page, "journal-photo");
  await openPicture(page, "meal:sugar");
  await shot(page, "journal-meal");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=album,journalOpen=");

  step("after a reload, everything is still there, pictures and all");
  // Each picture was one frame's copy: none taken again, none taken while a first waited for the fly to be in view.
  const state = await waitFor(page, "photos=idle pending 0 own 0");
  const manual = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.photos.taken);
  const pictures = Number(state.pictures);
  const copies = Number(state.photosShots);
  assert.ok(copies >= pictures && copies <= manual + MAX_MOMENT_HOLDS * (pictures - manual), "frame copies stay within the capture budget");
  const before = await savedPictures(page);
  await page.reload();
  await gameUp(page);
  await waitFor(page, "photos~^idle");
  const reopened = new Map(await savedPictures(page));
  for (const [id, size] of before) assert.equal(reopened.get(id), size, `journal entry ${id} survived reload`);
  const restoredMeal = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.notebook.state.grants["meal:sugar"]);
  assert.deepEqual(restoredMeal, [...meal.grant.slice(0, 4), [scored.id, scored.score.stars]]);
  await waitFor(page, "screen=play", 240_000);
  await homeTile(page, "album", "album");
  await waitFor(page, "screen=album,journalShown>2");
  // Nothing personal leaves the device: the journal is in this browser's IndexedDB, and no request carried a picture.
  assert.deepEqual(sent, []);
  const kept = await page.evaluate(() => new Promise<number>((resolve) => {
    const open = indexedDB.open("flies-journal");
    open.onsuccess = () => {
      const keys = open.result.transaction("kept").objectStore("kept").getAllKeys();
      keys.onsuccess = () => resolve(keys.result.length);
    };
  }));
  assert.ok(kept >= 4, `${kept} kept in IndexedDB`);
  step("filters and the remove dialog leave firsts intact and clear the photo's attachment");
  await clickKit(page, "album:filter:photos");
  await waitFor(page, "albumFilter=photos");
  await clickKit(page, "album:cell:1");
  await waitFor(page, `albumPhoto=${scored.id},journalShown=1`);
  await clickKit(page, "album:link:0");
  await waitFor(page, "screen=notebook,notebookDetail=meal:sugar,notebookDetailState=photographed");
  await page.keyboard.press("Escape");
  await waitFor(page, "notebookDetail=");
  await page.keyboard.press("Escape");
  await waitFor(page, `screen=album,albumPhoto=${scored.id}`);
  await clickKit(page, "album:remove");
  await waitFor(page, "albumModal=remove");
  await page.keyboard.press("Enter");
  await waitFor(page, `albumModal=,albumPhoto=${scored.id}`);
  await clickKit(page, "album:remove");
  await waitFor(page, "albumModal=remove");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await waitFor(page, "albumModal=,journalOpen=");
  const removed = await page.evaluate((id) => {
    const { journal, notebook } = (globalThis as unknown as { __fly: Game }).__fly;
    return !journal!.entries.some((entry) => entry.id === id) && !notebook.state.grants["meal:sugar"][4];
  }, scored.id);
  assert.ok(removed);
  await clickKit(page, "album:filter:firsts");
  await waitFor(page, "albumFilter=firsts");
  await clickKit(page, "album:cell:0");
  assert.notEqual((await waitFor(page, "journalOpen~.")).journalOpen, "photo");
  assert.deepEqual(errors, []);
  console.log("passed: the journal");
} finally {
  await browser.close();
  if (server) await stopServer(server);
}
