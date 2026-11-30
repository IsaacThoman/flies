// The fly's journal with the real brain: its first visit and first meal of
// sugar (dropped at its mouth; whether it eats is its brain's choice, so the
// drops are bounded), each kept in the notebook and with a picture taken as
// it happened, and a photo taken with the Photo tool. The journal shows their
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
import type { Card } from "@fly/ui";
import { canvasPoint, gameUp, openGame, readState, startServer, stopServer, targetOf, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { TOOLS } from "../src/tools/hands.ts";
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
/** The arrows to a row of the title menu, one step at a time as the game shows each. */
async function toRow(page: Page, id: string) {
  for (let i = 0; i < 8 && (await readState(page)).focus !== id; i++) {
    await page.keyboard.press("ArrowUp");
    await waitForGameTime(page, 0.15);
  }
  await waitFor(page, `focus=${id}`);
}

async function clickAlbum(page: Page) {
  await waitForGameTime(page, 0.5);
  const at = await page.evaluate(() => {
    const { ui, shape } = (globalThis as unknown as { __fly: Game }).__fly;
    for (const quad of ui.quads) {
      if (quad.culled || (quad as Card).hits?.at(quad.w / 2, quad.h / 2)?.id !== "notebook:album") continue;
      const x = quad.wx + quad.wa * quad.w / 2;
      const y = quad.wy + quad.wd * quad.h / 2;
      if (ui.hitAt(x, y, 0, "notebook")?.screen.id === "notebook:album") {
        return [x / shape.design.width, y / shape.design.height] as const;
      }
    }
    return null;
  });
  assert.ok(at, "the Notebook has an Album button");
  const { x, y } = await canvasPoint(page, [...at]);
  await page.mouse.click(x, y);
  await waitFor(page, "screen=journal");
}

/** The fly can add other firsts between these pictures. Look for the wanted one in the viewer. */
async function openPicture(page: Page, key: string) {
  const entries = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.journal?.entries.length ?? 0);
  for (;;) {
    const state = await readState(page);
    if (state.journalOpen === key) break;
    const next = Number(state.journalFocus) + 1;
    assert.ok(next < entries, `no ${key} in the picture viewer`);
    await page.keyboard.press("ArrowRight");
    await waitFor(page, `journalFocus=${next}`);
  }
  await waitFor(page, `journalOpen=${key},journalShown=1`);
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
  await waitFor(page, "screen=title,brain=running", 240_000);
  step("arriving: its first visit to the picnic table is kept with a picture once it has been seen there");
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=play");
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
      const yaw = this.body.yaw + 0.55;
      director.pinned = { eye: { x: x + 9 * Math.sin(yaw), y: y + 4, z: z + 9 * Math.cos(yaw) }, target: { x, y: y + 0.8, z }, fov: 37 };
    };
  });
  const countBeforeMeal = Number((await readState(page)).notebookCount);
  let ate = false;
  for (let drop = 1; drop <= 8 && !ate; drop++) {
    await page.evaluate(() => {
      const { hands, life } = (globalThis as unknown as { __fly: Game }).__fly;
      hands.release();
      const start = life.world.place.start;
      life.body.place(start.x, start.z, start.yaw, start.y);
    });
    await waitForGameTime(page, 1.5);
    await dropFood(page, () => page.keyboard.press("Enter"));
    ate = await journalHas(page, /meal:sugar\+/, 8);
    const s = await readState(page);
    console.log(`  drop ${drop}: sweet ${s.sweet}, feed ${s.feed}, meals ${s.meals}${ate ? ", kept in the journal" : ""}`);
  }
  assert.ok(ate, `eight drops of sugar and no first meal kept: ${await journal(page)}`);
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
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=title");
  await toRow(page, "notebook");
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=notebook,notebookChapter=today");
  await shot(page, "notebook-today");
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
  await waitFor(page, "screen=journal,journalOpen=meal:sugar,journalShown=1");
  await page.keyboard.press("Escape");
  await waitFor(page, "journalOpen=");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=notebook");

  step("the Album offers a scored picture of the actual bite for the sugar entry");
  const scored = await page.evaluate(() => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const photo = game.journal?.entries.find((entry) => entry.kind === "photo");
    return photo?.assessment ? { id: photo.id, ...photo.assessment } : null;
  });
  assert.ok(scored, "a photo was taken while the fly ate");
  assert.equal(scored.matches[0], "meal:sugar");
  assert.ok(scored.score.inFrame && scored.score.stars >= 2, JSON.stringify(scored.score));
  await clickAlbum(page);
  await waitFor(page, "journalShown>1");
  await page.keyboard.press("Enter");
  await waitFor(page, "journalOpen~.,journalFocus=0");
  await openPicture(page, "photo");
  const attach = await canvasPoint(page, await targetOf(page, "attach"));
  await page.mouse.click(attach.x, attach.y);
  await page.waitForFunction(() => (globalThis as unknown as { __fly: Game }).__fly.notebook.state.grants["meal:sugar"]?.[4]);
  console.log(`  attached ${scored.matches[0]} with ${scored.score.stars} stars`);
  await page.keyboard.press("Escape");
  await waitFor(page, "journalOpen=");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=notebook,notebookEntries~meal:sugar=photographed");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=title");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=play");
  await shot(page, "first-meal-play");

  step("the Photo tool: Select takes the world as the camera shows it, without the HUD");
  // The number keys pick a tool, 1 the first and 0 the tenth.
  await page.keyboard.press(`Digit${(TOOLS.findIndex((t) => t.id === "photo") + 1) % 10}`);
  await waitFor(page, "tool=photo");
  await page.keyboard.press("ArrowUp");
  await waitForGameTime(page, 1);
  await page.keyboard.press("Enter");
  assert.ok(await journalHas(page, /photo\+.*photo\+/, 10), `no second photo: ${await journal(page)}`);

  step("the journal from the menu: newest first, the pictures drawn, one opened big");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=title");
  const notebookIndex = await page.evaluate(() =>
    (globalThis as unknown as { __fly: Game }).__fly.screens.title.menu.items.findIndex(({ id }) => id === "notebook"),
  );
  assert.ok(notebookIndex >= 0, "the menu has a Notebook row");
  const notebookRow = await canvasPoint(page, await targetOf(page, "row", notebookIndex));
  await page.mouse.click(notebookRow.x, notebookRow.y);
  await waitFor(page, "screen=notebook");
  await clickAlbum(page);
  await waitFor(page, "screen=journal,journalShown>2");
  await shot(page, "journal");
  await page.keyboard.press("Enter");
  await waitFor(page, "journalOpen~.,journalFocus=0");
  await openPicture(page, "photo");
  await shot(page, "journal-photo");
  await openPicture(page, "meal:sugar");
  await shot(page, "journal-meal");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=journal,journalOpen=");

  step("after a reload, everything is still there, pictures and all");
  // Each picture was one frame's copy: none taken again, none taken while a first waited for the fly to be in view.
  const state = await waitFor(page, "photos=idle pending 0 own 0");
  assert.equal(state.photosShots, state.pictures, "a frame copied for each picture, and no more");
  const before = await savedPictures(page);
  await page.reload();
  await gameUp(page);
  await waitFor(page, "photos~^idle");
  const reopened = new Map(await savedPictures(page));
  for (const [id, size] of before) assert.equal(reopened.get(id), size, `journal entry ${id} survived reload`);
  const restoredMeal = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.notebook.state.grants["meal:sugar"]);
  assert.deepEqual(restoredMeal, [...meal.grant.slice(0, 4), [scored.id, scored.score.stars]]);
  await waitFor(page, "screen=title", 240_000);
  await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.open("journal"));
  await waitFor(page, "screen=journal,journalShown>2");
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
  assert.deepEqual(errors, []);
  console.log("passed: the journal");
} finally {
  await browser.close();
  if (server) await stopServer(server);
}
