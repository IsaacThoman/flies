// The real brain chooses to eat sugar. The viewfinder takes the picture,
// offers that bite to the Notebook, and opens the same print in the Album.
//
//   node apps/web/e2e/photo.e2e.ts [--url http://localhost:5173/] [--shots dir]

import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { Page } from "playwright";
import { mouseDrag, openGame, readState, startServer, stopServer, swipe, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { dropFood } from "./feeding.ts";
import { clickKit, pickSlot } from "./shell.ts";

const { values } = parseArgs({ options: { url: { type: "string" }, shots: { type: "string" } } });
const served = values.url ? null : await startServer();
const url = new URL(values.url ?? served!.url);
url.searchParams.set("alone", "");

async function shot(page: Page, name: string) {
  if (!values.shots) return;
  await mkdir(values.shots, { recursive: true });
  await waitForGameTime(page, 0.65);
  await page.screenshot({ path: path.join(values.shots, `${name}.png`) });
}

async function enterCamera(page: Page) {
  await page.keyboard.press("Tab");
  await waitFor(page, "ringOpen=true");
  // Point at the Camera slot as the TV remote does.
  await swipe(page, [0, 0], [-0.71, -0.71]);
  await waitFor(page, "focus=camera");
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=photo,photoFocus=shutter,ringOpen=false");
}

/** Time an ordinary shutter key to a real bite without making the fly eat. */
function shutterOnBite(page: Page) {
  return page.evaluate(() => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const { director, life, photos } = game;
    const original = game.frame;
    const until = game.time + 8;
    let fired = false;
    game.frame = function (...args) {
      if (this.time >= until || this.nav.current !== "photo") {
        director.pinned = null;
        this.frame = original;
      } else if (!fired && life.sweetBite?.name.toLowerCase() === "sugar" && photos.state.startsWith("idle")) {
        // A close view from where the fly actually is keeps the bite legible.
        const { x, y, z } = life.body.position;
        const yaw = life.body.yaw + 1.4;
        director.pinned = { eye: { x: x + 9 * Math.sin(yaw), y: y + 4.8, z: z + 9 * Math.cos(yaw) }, target: { x, y: y + 0.8, z }, fov: 37 };
        fired = true;
        for (const type of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter" }));
      }
      original.apply(this, args);
    };
  });
}

/** End on a save or let one drop have a bounded number of the fly's seconds. */
async function waitForPrint(page: Page) {
  const until = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.time + 8);
  const result = await page.waitForFunction((until) => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const id = game.canvas.dataset.photoPrint;
    return id || game.time >= until ? { id: id ?? "" } : undefined;
  }, until, { timeout: 120_000 });
  try {
    return (await result.jsonValue())!.id;
  } finally {
    await result.dispose();
  }
}

let opened: Awaited<ReturnType<typeof openGame>> | undefined;
try {
  opened = await openGame({ url: url.href, steady: true });
  const { page, errors } = opened;
  await waitFor(page, "screen=play,brain=running,photos~^idle", 240_000);
  console.log("Camera opens from the Ring, then orbits and zooms");
  await enterCamera(page);
  const before = await readState(page);
  await swipe(page, [0, 0], [0.3, 0]);
  await waitFor(page, `yaw<${Number(before.yaw) - 0.1}`);
  const swiped = await readState(page);
  await mouseDrag(page, [0.55, 0.45], [0.4, 0.45]);
  const dragged = await waitFor(page, `yaw>${Number(swiped.yaw) + 0.1}`);
  await page.keyboard.press("ArrowUp");
  const nearer = await waitFor(page, `reach<${Number(dragged.reach) - 0.1}`);
  await page.mouse.wheel(0, 120);
  await waitFor(page, `reach>${Number(nearer.reach) + 0.1}`);
  await shot(page, "photo-tv-viewfinder");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=play");

  console.log("Taking a picture while the fly eats sugar");
  let id = "";
  for (let drop = 1; drop <= 8 && !id; drop++) {
    await pickSlot(page, "food");
    await waitFor(page, "tool=feed,variant=sugar");
    await page.evaluate(() => {
      const { hands, life } = (globalThis as unknown as { __fly: Game }).__fly;
      hands.release();
      const start = life.world.place.start;
      life.body.place(start.x, start.z, start.yaw, start.y);
    });
    await waitForGameTime(page, 1.5);
    await dropFood(page, () => page.keyboard.press("Enter"));
    await enterCamera(page);
    await shutterOnBite(page);
    const snapped = await waitForPrint(page);
    const state = await readState(page);
    console.log(`  drop ${drop}: ${snapped ? state.photoOffer || "no offer" : "no picture"}`);
    if (state.photoOffer === "meal:sugar") id = snapped;
    else {
      await page.keyboard.press("Escape");
      await waitFor(page, "screen=play");
    }
  }
  assert.ok(id, "eight drops of sugar with no photo offered for the meal");
  const assessment = await page.evaluate((id) => {
    const { journal } = (globalThis as unknown as { __fly: Game }).__fly;
    return journal?.entries.find((entry) => entry.id === id)?.assessment;
  }, id);
  assert.equal(assessment?.matches[0], "meal:sugar");
  assert.ok(assessment?.score.inFrame && assessment.score.stars >= 2);
  await waitFor(page, "photoReady=true,photoOffer=meal:sugar,photoNew=true");
  await page.keyboard.press("ArrowRight");
  await waitFor(page, "photoFocus=offer");
  await shot(page, "photo-tv-print");
  await page.keyboard.press("Enter");
  const saved = await page.waitForFunction(() => (globalThis as unknown as { __fly: Game }).__fly.notebook.state.grants["meal:sugar"]?.[4]);
  assert.deepEqual(await saved.jsonValue(), [id, assessment.score.stars]);
  await saved.dispose();

  console.log("The print opens in the Album and the Notebook shows the attached meal");
  await clickKit(page, "photo-print");
  await waitFor(page, `screen=album,albumPhoto=${id},journalShown=1`);
  await shot(page, "photo-tv-album");
  await clickKit(page, "album:link:0");
  await waitFor(page, "screen=notebook,notebookDetail=meal:sugar,notebookDetailState=photographed");
  await shot(page, "photo-tv-notebook");
  assert.deepEqual(errors, []);
  console.log("passed: Photo mode");
} finally {
  await opened?.browser.close();
  if (served) await stopServer(served.server);
}
