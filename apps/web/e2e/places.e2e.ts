// All six places are open from the start: travel, return home, and change home.
// Optional evidence includes the same screen at TV, phone and tablet sizes.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { Page } from "playwright";
import type { Card } from "@fly/ui";
import { Fingers, canvasPoint, contextFor, gameUp, openGame, readState, startServer, stopServer, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { homeTile } from "./shell.ts";

const { values } = parseArgs({ options: { url: { type: "string" }, shots: { type: "string" } } });
const served = values.url ? null : await startServer();
const url = new URL(values.url ?? served!.url);
url.searchParams.set("alone", "");
const errors: string[] = [];

async function openPlacesWithKeys(page: Page) {
  await page.keyboard.press("Escape");
  let { focus } = await waitFor(page, "screen=home,ring=true");
  for (let i = 0; i < 4 && focus !== "places"; i++) {
    await page.keyboard.press("ArrowRight");
    ({ focus } = await waitFor(page, `focus~^(?!${focus}$)`));
  }
  assert.equal(focus, "places");
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=places");
}

async function kitTarget(page: Page, id: string) {
  const at = await page.evaluate((id) => {
    const { ui, shape } = (globalThis as unknown as { __fly: Game }).__fly;
    for (const q of ui.quads) {
      if (q.culled || (q as Card).hits?.at(q.w / 2, q.h / 2)?.id !== id) continue;
      const x = q.wx + (q.wa * q.w + q.wc * q.h) / 2;
      const y = q.wy + (q.wb * q.w + q.wd * q.h) / 2;
      if (ui.hitAt(x, y, 0, "places")?.screen.id === id) return [x / shape.design.width, y / shape.design.height] as [number, number];
    }
    return null;
  }, id);
  assert.ok(at, `no Places target for ${id}`);
  return at;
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
  opened = await openGame({ url: url.href, width: 1280, height: 720, steady: true }, undefined, errors);
  const { page, browser } = opened;
  await waitFor(page, "screen=play,brain=running", 240_000);
  console.log("Opening Places and travelling to the windowsill");
  if (values.shots) await tvLayout(page);
  await openPlacesWithKeys(page);
  await waitFor(page, "placesFocus=places:picnic");
  await shot(page, "tv-collection");
  const { uiDraws } = await readState(page);
  await page.keyboard.press("ArrowRight");
  await waitFor(page, "placesFocus=places:windowsill");
  if (values.shots) {
    await waitForGameTime(page, 0.3);
    assert.equal((await readState(page)).uiDraws, uiDraws, "focus springs reuse the postcard atlas");
  }
  await page.keyboard.press("Enter");
  await waitFor(page, "placesDetail=windowsill,placesFocus=places:travel,place=picnic,home=picnic,moving=");
  await shot(page, "tv-destination");
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=play,place=windowsill,home=picnic,moving=", 120_000);

  await openPlacesWithKeys(page);
  await waitFor(page, "placesFocus=places:windowsill,home=picnic");
  await shot(page, "tv-away");
  await waitForGameTime(page, 0.65);
  const go = await canvasPoint(page, await kitTarget(page, "places:go-home"));
  await page.mouse.click(go.x, go.y);
  await waitFor(page, "screen=play,place=picnic,home=picnic,moving=", 120_000);

  await openPlacesWithKeys(page);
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
  await pad(15, "placesFocus=places:windowsill,device=pad");
  await pad(0, "placesDetail=windowsill,placesFocus=places:travel");
  await pad(0, "screen=play,place=windowsill,home=picnic,moving=");
  await openPlacesWithKeys(page);
  await page.keyboard.press("Enter");
  await waitFor(page, "placesDetail=windowsill,placesFocus=places:make-home");
  await page.keyboard.press("Enter");
  await waitFor(page, "placesDetail=,place=windowsill,home=windowsill");
  await page.reload();
  await waitFor(page, "screen=play,place=windowsill,home=windowsill", 120_000);
  await page.close();

  const layouts = [
    { name: "phone-portrait", device: "iPhone 13", landscape: false },
    { name: "phone-landscape", device: "iPhone 13", landscape: true },
    { name: "tablet", device: "iPad Pro 11", landscape: true },
  ];
  for (const layout of layouts) {
    if (layout.name !== "phone-portrait" && !values.shots) continue;
    const context = await browser.newContext(contextFor({ url: url.href, ...layout }));
    try {
      const mobile = await context.newPage();
      mobile.on("pageerror", (e) => errors.push(e.message));
      await context.addInitScript(() => localStorage.setItem("flies.settings", JSON.stringify({
        wallpaperAfter: 0, realWeather: false, hints: false,
      })));
      await mobile.goto(url.href);
      await gameUp(mobile);
      await waitFor(mobile, "screen=play,brain=running", 240_000);
      await homeTile(mobile, "places", "places");
      await waitFor(mobile, "placesPage=0");
      const fingers = await Fingers.on(mobile);
      await waitForGameTime(mobile, 0.6);
      if (layout.name === "phone-portrait") {
        const from = await kitTarget(mobile, "places:picnic");
        await fingers.drag([0.79, from[1]], [0.22, from[1]]);
        await waitFor(mobile, "placesPage=1");
        await fingers.drag([0.22, from[1]], [0.79, from[1]]);
        await waitFor(mobile, "placesPage=0");
      }
      if (values.shots) {
        await mobile.evaluate(() => {
          (globalThis as unknown as { __fly: Game }).__fly.stage.setTime("noon");
        });
        await fingers.tap([0.02, 0.02]);
        await waitFor(mobile, "device=touch");
        await shot(mobile, layout.name);
        if (layout.name === "phone-portrait") {
          await fingers.tap(await kitTarget(mobile, "places:windowsill"));
          await waitFor(mobile, "placesDetail=windowsill");
          await shot(mobile, "phone-destination");
        }
      }
    } finally { await context.close(); }
  }

  assert.deepEqual(errors, []);
  console.log("Places e2e passed");
} finally {
  await opened?.browser.close();
  if (served) await stopServer(served.server);
}
