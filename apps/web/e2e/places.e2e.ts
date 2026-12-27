// One row of worlds on the full shelf. Moving focus leaves the fly where it
// is until a single press chooses the new place. The next launch remembers it.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { Page } from "playwright";
import {
  Fingers, contextFor, holdSteady, openGame, readState, startServer, stopServer,
  targetOf, waitFor, waitForGameTime,
} from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { LEVELS } from "../src/quality.ts";
import { focusPlace, shelfOrder } from "./places.ts";
import { clickKit, openShelf, shelfItems, useEdition } from "./shell.ts";

const { values } = parseArgs({ options: { url: { type: "string" }, shots: { type: "string" } } });
const served = values.url ? null : await startServer();
const url = values.url ?? served!.url;
const errors: string[] = [];

async function checkSelection(page: Page, selected: string) {
  const choices = (await shelfItems(page)).filter((item) => item.id.startsWith("place:"));
  assert.deepEqual(choices.map((item) => item.id), shelfOrder.map((place) => `place:${place}`));
  assert.deepEqual(choices.map((item) => item.name), ["Lab bench", "Garden table", "Windowsill", "Café table"]);
  assert.deepEqual(choices.filter((item) => item.selected).map((item) => item.id), [`place:${selected}`]);
}

async function shot(page: Page, name: string) {
  if (!values.shots) return;
  await waitForGameTime(page, 0.85);
  await page.screenshot({ path: path.join(values.shots, `${name}.png`) });
}

async function tvLayout(page: Page) {
  await page.evaluate(async (displayModule) => {
    const { TV_FRAME } = await import(displayModule);
    const { display, stage } = (globalThis as unknown as { __fly: Game }).__fly;
    display.frame = TV_FRAME;
    stage.resize(TV_FRAME);
    display.version++;
  }, "/src/display.ts");
}

let opened: Awaited<ReturnType<typeof openGame>> | undefined;
try {
  if (values.shots) await mkdir(values.shots, { recursive: true });
  opened = await openGame({ url, width: 1280, height: 720, steady: true, edition: "full" }, undefined, errors);
  const { page, browser } = opened;
  await waitFor(page, "screen=play,brain=running,flies=1,place=lab,view=follow", 240_000);
  if (values.shots) await tvLayout(page);

  console.log("The shelf opens on the current place and separates focus from selection");
  await openShelf(page);
  await waitFor(page, "focus=place:lab,atRoot=true");
  await checkSelection(page, "lab");
  await shot(page, "tv-shelf");
  const { uiDraws } = await readState(page);
  await page.keyboard.press("ArrowRight");
  await waitFor(page, "screen=shelf,focus=place:picnic,place=lab,moving=");
  await checkSelection(page, "lab");
  await shot(page, "tv-focus");
  if (values.shots) assert.equal((await readState(page)).uiDraws, uiDraws, "focus reuses the postcard atlas");
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=play,place=picnic,moving=,depth=2.00,atRoot=false", 240_000);

  console.log("The remote reaches all four worlds and a mouse can choose the Café table");
  await openShelf(page);
  await waitFor(page, "focus=place:picnic");
  await focusPlace(page, "restaurant");
  await targetOf(page, "kit:place:restaurant");
  await checkSelection(page, "picnic");
  await shot(page, "tv-last");
  await clickKit(page, "place:restaurant");
  await waitFor(page, "screen=play,place=restaurant,moving=,device=mouse", 240_000);

  console.log("A gamepad picks the windowsill, which is still selected on the next launch");
  await openShelf(page);
  await page.evaluate(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const pad = { connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons };
    const { __fly: game } = globalThis as unknown as { __fly: Game };
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad] });
    // A slow UI wait can outlast the D-pad's repeat delay. Give the game
    // exactly one frame with the button held and one to observe its release.
    Object.assign(window, { tapTestPad: (i: number) => new Promise<void>((resolve) => {
      const frame = game.frame;
      buttons[i] = { pressed: true, value: 1 };
      game.frame = (dt, now) => {
        frame.call(game, dt, now);
        if (buttons[i].pressed) buttons[i] = { pressed: false, value: 0 };
        else {
          game.frame = frame;
          resolve();
        }
      };
    }) });
    window.dispatchEvent(new Event("gamepadconnected"));
  });
  await waitForGameTime(page, 0.1);
  const pad = async (button: number, condition: string) => {
    await page.evaluate((i) => (window as unknown as { tapTestPad(i: number): Promise<void> }).tapTestPad(i), button);
    await waitFor(page, condition);
    await waitForGameTime(page, 0.1);
  };
  await pad(14, "screen=shelf,focus=place:windowsill,device=pad");
  await pad(0, "screen=play,place=windowsill,moving=");
  await page.reload();
  await waitFor(page, "screen=play,place=windowsill,flies=1,depth=2.00", 120_000);
  await openShelf(page);
  await waitFor(page, "focus=place:windowsill");
  await checkSelection(page, "windowsill");
  await page.close();

  const layouts = [
    { name: "phone-portrait", device: "iPhone 13", landscape: false },
    { name: "phone-landscape", device: "iPhone 13", landscape: true },
    { name: "tablet", device: "iPad Pro 11", landscape: true },
  ];
  for (const layout of layouts) {
    const context = await browser.newContext(contextFor({ url, ...layout }));
    try {
      await holdSteady(context, LEVELS.length - 1);
      await useEdition(context, "full");
      const mobile = await context.newPage();
      mobile.on("pageerror", (error) => errors.push(error.message));
      await mobile.goto(url);
      await waitFor(mobile, "edition=full,screen=play,brain=running,place=lab", 240_000);
      const fingers = await Fingers.on(mobile);
      await fingers.tap(await targetOf(mobile, "depth", 0));
      await waitFor(mobile, "screen=shelf,device=touch");
      await shot(mobile, layout.name);
      if (layout.name === "phone-portrait") {
        const [, y] = await targetOf(mobile, "kit:place:lab");
        const swipeTo = async (forward: boolean) => {
          const place = forward ? "picnic" : "lab";
          await fingers.drag([forward ? 0.78 : 0.22, y], [forward ? 0.22 : 0.78, y]);
          // During the drag the cards track the finger exactly. The snap
          // starts only when the shelf has handled the release.
          await mobile.waitForFunction((id) =>
            (globalThis as unknown as { __fly: Game }).__fly.screens.shelf.focusedId === id, `place:${place}`);
          const [x] = await targetOf(mobile, `kit:place:${place}`);
          assert.ok(Math.abs(x - 0.5) < 0.05, `${place} centred after dragging the row`);
          assert.equal((await readState(mobile)).place, "lab", "browsing leaves the fly on the bench");
        };
        await swipeTo(true);
        await swipeTo(false);
        await swipeTo(true);
        await shot(mobile, "phone-garden");
      }
      await fingers.tap(await targetOf(mobile, "kit:place:picnic"));
      await waitFor(mobile, "screen=play,place=picnic,moving=,device=touch", 240_000);
    } finally {
      await context.close();
    }
  }
  assert.deepEqual(errors, []);
  console.log("Shelf places e2e passed");
} finally {
  await opened?.browser.close();
  if (served) await stopServer(served.server);
}
