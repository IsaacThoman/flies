import assert from "node:assert/strict";
import type { Page } from "playwright";
import { openGame, readState, startServer, stopServer, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { clickKit, homeTile, revealFlyBookFocus } from "./shell.ts";

/** Locate the engine's current target and tap it through the browser's normal input path. */
async function click(page: Page, id: string) {
  const found = await page.waitForFunction((wanted) => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const { width, height } = game.shape.design;
    const owner = game.canvas.dataset.flyBookDialog === "confirm" ? "fly-book-dialog" : "fly-book";
    for (let y = 4; y < height; y += 8) for (let x = 4; x < width; x += 8) {
      const hit = game.ui.hitAt(x, y, 0, owner)?.screen;
      if (hit?.id !== wanted) continue;
      const canvas = game.canvas.getBoundingClientRect();
      return [canvas.left + (hit.x + hit.w / 2) / width * canvas.width, canvas.top + (hit.y + hit.h / 2) / height * canvas.height] as const;
    }
    return null;
  }, id);
  const [x, y] = await found.jsonValue() as [number, number];
  await page.mouse.click(x, y);
}

async function openBook(page: Page) {
  await waitFor(page, "screen=play,brain=running", 120_000);
  await homeTile(page, "fly", "fly-book");
  await waitFor(page, "flyBookPage=profile");
}

const supplied = process.argv.indexOf("--url");
const launched = supplied === -1 ? await startServer() : null;
const url = new URL(launched?.url ?? process.argv[supplied + 1]);
url.searchParams.set("alone", "");
let run: Awaited<ReturnType<typeof openGame>> | undefined;
try {
  run = await openGame({ url: url.href, steady: true });
  const { page } = run;
  await openBook(page);
  const before = await readState(page);
  assert.ok(before.flyName, "an unnamed fly has a suggested name");
  await click(page, "fly-book-rename");
  await waitFor(page, "flyBookDialog=name");
  await page.locator('input[name="fly-book-name"]').fill("Cloverseed");
  await page.keyboard.press("Enter");
  await waitFor(page, "flyBookDialog=confirm");
  assert.equal((await readState(page)).flyName, before.flyName);
  await page.keyboard.press("Enter");
  await waitFor(page, "flyName=Cloverseed,flyBookDialog=");

  await page.reload();
  await waitFor(page, "screen=play,brain=running", 120_000);
  await clickKit(page, "badge", 0);
  await waitFor(page, "screen=fly-book,stack=home>play>fly-book,flyBookPage=profile");
  assert.equal((await readState(page)).flyName, "Cloverseed");
  console.log("✓ A name is confirmed and kept across reloads");

  await page.evaluate(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    Object.defineProperty(navigator, "getGamepads", { value: () => [{ connected: true, mapping: "standard", buttons, axes: [0, 0, 0, 0] }] });
    window.addEventListener("book-pad-right", (e) => { buttons[15].pressed = (e as CustomEvent<boolean>).detail; });
    window.dispatchEvent(new Event("gamepadconnected"));
  });
  const right = (detail: boolean) => page.evaluate((detail) => window.dispatchEvent(new CustomEvent("book-pad-right", { detail })), detail);
  await waitForGameTime(page, 0.1);
  await right(true);
  await waitFor(page, "device=pad");
  await right(false);
  await waitForGameTime(page, 0.1);
  await right(true);
  await waitFor(page, "flyBookPage=needs");
  await right(false);
  console.log("✓ A standard gamepad can turn the book's pages");

  await click(page, "fly-book-tab:companions");
  await waitFor(page, "flyBookPage=companions");
  await click(page, "fly-book-add");
  await waitFor(page, "flyBookDialog=confirm");
  await click(page, "dialog-action");
  await waitFor(page, "flies=2", 120_000);
  // The roster refreshes its own snapshot after the companion's brain starts.
  await (await page.waitForFunction(() => {
    const { flyBook } = (globalThis as unknown as { __fly: Game }).__fly;
    return flyBook?.accessSurface?.widgets.get("fly-book-follow")?.focusable;
  }, undefined, { timeout: 120_000 })).dispose();
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: Game }).__fly.company.list[0].life.meals += 3;
  });
  await waitFor(page, "flyBookSlot=1,focus=fly-book-fly-1");
  await revealFlyBookFocus(page);
  await page.keyboard.press("ArrowDown");
  await waitFor(page, "focus=fly-book-follow");
  await click(page, "fly-book-follow");
  await waitFor(page, "flyBookDialog=confirm");
  await click(page, "dialog-action");
  await waitFor(page, "followedFly=1,flies=2,flyBookDialog=");
  assert.notEqual((await readState(page)).flyName, "");
  const actual = await page.evaluate(() => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    return {
      followingCompanion: game.life === game.company.list[0].life,
      album: game.photos.album,
      companionId: game.remembered.get(1)?.id,
    };
  });
  assert.ok(actual.followingCompanion);
  assert.equal(actual.album, actual.companionId);
  assert.match((await readState(page)).day, /meals [3-9]/);
  console.log("✓ Adding and following a fly switches the live target and its journal");

  await page.keyboard.press("Escape");
  await waitFor(page, "screen=play");
  await page.keyboard.down("ArrowUp");
  try {
    await waitFor(page, "screen=play,followedFly=0");
  } finally {
    await page.keyboard.up("ArrowUp");
  }
  await clickKit(page, "badge", 1);
  await waitFor(page, "screen=play,followedFly=1");
  await clickKit(page, "badge", 0);
  await waitFor(page, "screen=fly-book,flyBookPage=profile,flyBookSlot=1");
  await click(page, "fly-book-tab:companions");
  await waitFor(page, "flyBookPage=companions");

  await click(page, "fly-book-fly-0");
  await waitFor(page, "flyBookSlot=0");
  await click(page, "fly-book-rest");
  await waitFor(page, "flyBookDialog=confirm");
  await click(page, "dialog-action");
  await waitFor(page, "flies=1,followedFly=1");
  await page.reload();
  await waitFor(page, "screen=play,flies=1,followedFly=1", 120_000);
  assert.equal((await readState(page)).kept.split(";").map((fly) => fly.split(":").slice(0, 2).join(":")).join(";"), `1:${actual.companionId}`);
  console.log("✓ Letting the first fly rest keeps the chosen fly and its slot after reload");
  assert.deepEqual(run.errors, []);
} finally {
  await run?.browser.close();
  if (launched) await stopServer(launched.server);
}
