// The fly at home, under its sky: the Sky reaches every time of day and every
// weather from the remote (Left and Right step time, Select steps weather)
// and from a mouse (the carousel, weather bubble, wheel and drag); and the fly goes round the places only in the screensaver,
// when chosen, and is carried home when play begins.
//
//   node apps/web/e2e/home.e2e.ts [--url http://localhost:5173/]
//
// Needs the connectome (npm run brain:fetch) and a Playwright Chromium.

import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { parseArgs } from "node:util";
import type { Page } from "playwright";
import { canvasPoint, contextFor, Fingers, holdSteady, mouseDrag, openGame, readState, startServer, stopServer, targetOf, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import { clickKit, pickSlot, tapNextKind } from "./shell.ts";
import { LABEL_SWIPE } from "../src/controls.ts";
import { LESSONS_UNLOCK } from "../src/lessons/catalog.ts";
import { UNLOCKS } from "../src/notebook/notebook.ts";
import type { Game } from "../src/game.ts";
import { PLACES } from "../src/places/catalog.ts";
import { LEVELS } from "../src/quality.ts";
import { TOOLS } from "../src/tools/hands.ts";

const lessonCount = UNLOCKS.find(({ ids }) => ids.includes(LESSONS_UNLOCK))!.count;

const { values } = parseArgs({ options: { url: { type: "string" } } });
let url = values.url;
let server: ChildProcess | null = null;
if (!url) {
  const started = await startServer();
  url = started.url;
  server = started.server;
}
const sky = TOOLS.find((t) => t.id === "sky")!;
const TIMES = sky.variants.map((v) => v.id);
const WEATHERS = sky.second!.map((v) => v.id);
const step = (what: string) => console.log(`- ${what}`);
const game = <T>(page: Page, js: string) => page.evaluate((js) => new Function("g", `return (${js});`)((globalThis as unknown as { __fly: Game }).__fly) as T, js);

let opened: Awaited<ReturnType<typeof openGame>> | undefined;
try {
  opened = await openGame({ url, width: 1280, height: 720, steady: true });
  const { page, errors } = opened;
  await waitFor(page, "brain=running,screen=play", 120_000);
  await page.keyboard.press("Enter");
  const press = async (key: string, times = 1) => {
    for (let i = 0; i < times; i++) {
      await page.keyboard.press(key);
      await waitForGameTime(page, 0.12);
    }
  };

  step("Home returns to Play from the footer or the uncovered world");
  async function openHome() {
    await page.keyboard.press("Escape");
    await waitFor(page, "screen=home");
    await waitForGameTime(page, 0.45);
  }
  await openHome();
  await mouseDrag(page, [0.08, 0.52], [0.20, 0.57]);
  assert.equal((await readState(page)).screen, "home", "moving across the world leaves Home open");
  const uncovered = await canvasPoint(page, [0.10, 0.55]);
  await page.mouse.click(uncovered.x, uncovered.y);
  await waitFor(page, "screen=play");
  await openHome();
  await clickKit(page, "play");
  await waitFor(page, "screen=play");

  step("a sealed Lesson leads to today's Try actions, and Try readies the selected tool")
  await game(page, `(() => {
    const old = g.notebook.state;
    g.notebook.apply({ ...old, today: { ...old.today, entries: ["feather:face", "meal:honey", "kit:tile"] } });
  })()`);
  await openHome();
  await clickKit(page, "lessons");
  await waitFor(page, `screen=lessons,lessonsLocked=${lessonCount},lessonsFocus=today`);
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=home,focus=try-0");
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=play,tool=feather,variant=feather");
  await openHome();
  await clickKit(page, "try-1");
  await waitFor(page, "screen=play,tool=feed,variant=honey");
  await openHome();
  await clickKit(page, "try-2");
  await waitFor(page, "screen=play,tool=build");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=play,tool=feed");

  await game(page, `(() => {
    g.notebook.unlock("kitchen");
    const old = g.notebook.state;
    g.notebook.apply({ ...old, today: { ...old.today, entries: ["spot:kitchen", "feather:face", "meal:honey"] } });
  })()`);
  await openHome();
  await clickKit(page, "try-0");
  await waitFor(page, "screen=places,placesDetail=kitchen");
  assert.equal((await readState(page)).place, "picnic", "Try offers the postcard and leaves travel for the player");
  await page.keyboard.press("Escape");
  await waitFor(page, "placesDetail=");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=home");
  await clickKit(page, "play");
  await waitFor(page, "screen=play");

  step("an idle Home wakes into Play, with the wake press spent")
  await openHome();
  // Put the fly on a clear part of the table so a meal can't postpone Watch.
  await game(page, "(g.life.setDown(-40, -190, 0), g.settings.wallpaperAfter = 1)");
  await waitFor(page, "wallpaper=true,screen=play");
  await game(page, "g.settings.wallpaperAfter = 0");
  await page.keyboard.press("Escape");
  await waitFor(page, "wallpaper=false,screen=play");

  step("the remote: the Sky slot, Right through every time of day, Select round every weather");
  await pickSlot(page, "sky");
  await waitFor(page, "tool=sky,sky=clock/now");
  for (const time of TIMES.slice(1)) {
    await press("ArrowRight");
    await waitFor(page, `sky=${time}/now,time=${time},sunFrom=chosen`);
  }
  for (const weather of [...WEATHERS.slice(1), WEATHERS[0]]) {
    await press("Enter");
    await waitFor(page, `sky=night/${weather}`);
  }
  await waitFor(page, "weatherFrom=forecast");
  await press("ArrowRight");
  await waitFor(page, "sky=clock/now,sunFrom=clock");
  assert.equal(await game<boolean>(page, "g.hands.fixed.size === 0"), true, "cycling the Sky leaves no tool fixed to the table");

  step("a mouse: carousel neighbours, a wheel notch and a drag step time, and the weather bubble cycles weather");
  const click = async (point: [number, number]) => {
    const p = await canvasPoint(page, point);
    await page.mouse.click(p.x, p.y);
  };
  for (const time of TIMES.slice(1)) {
    await tapNextKind(page, click);
    await waitFor(page, `sky=${time}/now`);
  }
  for (const time of TIMES.slice(0, -1).reverse()) {
    await tapNextKind(page, click, -1);
    await waitFor(page, `sky=${time}/now`);
  }
  const centre = await canvasPoint(page, await targetOf(page, "kit:in-hand"));
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.wheel(0, 100);
  await waitFor(page, "sky=morning/now");
  await page.mouse.wheel(0, -100);
  await waitFor(page, "sky=clock/now");
  const along = ((LABEL_SWIPE * 1.5) / (await game<number>(page, "g.shape.design.width"))) * centre.width;
  await page.mouse.down();
  await page.mouse.move(centre.x - along, centre.y, { steps: 6 });
  await page.mouse.up();
  await waitFor(page, "sky=morning/now");
  for (const weather of [...WEATHERS.slice(1), WEATHERS[0]]) {
    await clickKit(page, "weather");
    await waitFor(page, `sky=morning/${weather}`);
  }

  step("the places go round only in the screensaver, and play is at home");
  await game(page, "(g.settings.wallpaperPlaces = 'turns', g.tour.turn = 2, g.applySettings())");
  await waitForGameTime(page, 5);
  assert.equal((await readState(page)).place, "picnic", "playing, it stays home");
  await game(page, "g.settings.wallpaperAfter = 1");
  await waitFor(page, "wallpaper=true");
  const away = await waitFor(page, `place=${PLACES[1].id},moving=`, 240_000);
  assert.equal(away.home, "picnic", "home stays where it is");
  await game(page, "(g.tour.turn = 1e9, g.settings.wallpaperAfter = 0)");
  await page.keyboard.press("ArrowLeft");
  await waitFor(page, "wallpaper=false");
  await waitFor(page, "place=picnic,moving=", 240_000);
  // Staying home: watched as long, it goes nowhere.
  await game(page, "(g.settings.wallpaperPlaces = 'home', g.applySettings(), g.watch())");
  await waitFor(page, "wallpaper=true");
  await waitForGameTime(page, 6);
  assert.deepEqual([(await readState(page)).place, (await readState(page)).moving], ["picnic", ""], "staying home, it goes nowhere");

  await page.close();

  step("touch returns to the fly in both orientations and on a tablet")
  for (const [device, landscape] of [["iPhone 15", false], ["iPhone 15", true], ["iPad Pro 11", true]] as const) {
    const context = await opened.browser.newContext(contextFor({ url, device, landscape }));
    try {
      await holdSteady(context, LEVELS.length - 1);
      const touch = await context.newPage();
      await touch.goto(url);
      await waitFor(touch, "brain=running,screen=play", 120_000);
      const fingers = await Fingers.on(touch);
      const home = async () => {
        await fingers.tap(await targetOf(touch, "kit:home"));
        await waitFor(touch, "screen=home");
        await waitForGameTime(touch, 0.45);
      };
      await home();
      await fingers.tap(await targetOf(touch, "kit:play"));
      await waitFor(touch, "screen=play");
      await home();
      await fingers.tap(landscape && device === "iPad Pro 11" ? [0.06, 0.55] : [0.45, 0.12]);
      await waitFor(touch, "screen=play");
    } finally {
      await context.close();
    }
  }

  assert.deepEqual(errors, []);
  console.log("home e2e passed");
} finally {
  await opened?.browser.close();
  if (server) await stopServer(server);
}
