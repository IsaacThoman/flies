// Plays the game in a real (GPU-rendered, headless) Chromium with the real
// brain: boots it, waits for the brain, walks the menus with the keys, feeds
// the fly and checks its taste senses and feed command, throws the ball until the fly takes
// off, turns the camera with a swipe while the View tool is in hand, checks
// the wallpaper comes and goes with what it sees and its nervous
// system in a corner, that the X-ray comes where the fly is big enough,
// carries the fly to every place, leaving its footprints behind each time,
// feeds it the weather outside as the Apple TV would, reloads and finds the
// settings, the camera framing, Sky choices and what the hints taught as it left them, and holds
// the frame to its draw budget throughout. It holds the light at midday and
// the weather clear, so that what the fly does answers what the test does; a
// browser has no weather outside but what the test feeds it.
//
//   npm run e2e            (starts its own Vite server)
//   node apps/web/e2e/play.e2e.ts --url http://localhost:5173/
//
// Needs the connectome (npm run brain:fetch) and a Playwright Chromium.

import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { canvasPoint, contextFor, gameUp, openGame, readState, startServer, stopServer, swipe, targetOf, waitFor, waitForGameTime, waitWithin } from "../../../scripts/play.ts";
import { dropFood, feedHoney, refuseBitterSugar } from "./feeding.ts";
import { framing, homeTile, pickCameraKind, pickKind, pickSlot, pickWeather } from "./shell.ts";
import { travelToPlace } from "./places.ts";
import { PLACES } from "../src/places/catalog.ts";
import type { Game } from "../src/game.ts";
import { settingsRow, chooseFlies, companyAwake, companyOf, disableScreensaver } from "./settings.ts";
import { watchSwoop } from "./swoop.ts";

/** The frame's budget on the Apple TV. */
const MAX_CALLS = 150;
const MAX_TRIANGLES = 500_000;

const args = process.argv.slice(2);
let url = args.includes("--url") ? args[args.indexOf("--url") + 1] : "";
let server: ChildProcess | null = null;
if (!url) {
  const started = await startServer();
  url = started.url;
  server = started.server;
}

const { browser, page, errors } = await openGame({ url, steady: true });
let maxCalls = 0;
let maxTriangles = 0;
const watch = setInterval(() => {
  readState(page).then((s) => {
    maxCalls = Math.max(maxCalls, Number(s.calls) || 0);
    maxTriangles = Math.max(maxTriangles, Number(s.triangles) || 0);
  }, () => {});
}, 100);

const press = async (key: string, times = 1) => {
  for (let i = 0; i < times; i++) {
    await page.keyboard.press(key);
    await waitForGameTime(page, 0.15);
  }
};
/** The player's choice of pixels, as Settings makes it: the harness holds the picture at its finest, and this only ever chooses bigger ones. */
const pixels = (choice: string) => page.evaluate((choice) => {
  const game = (globalThis as unknown as { __fly: Game }).__fly;
  game.settings.pixels = choice as Game["settings"]["pixels"];
  game.applySettings();
}, choice);
let currentStep = "startup";
let stepAt = performance.now();
const step = (name: string) => { console.log(`STEP ${((performance.now() - stepAt) / 1000).toFixed(2)} s ${currentStep}`); stepAt = performance.now(); currentStep = name; console.log(`· ${name}`); };
let failed = false;

async function visitPlaces() {
  step("carried to each place in turn from Places, it lives there, and the frame keeps to its budget");
  // Each place is built a part a frame with everything in it drawn, and a software GPU draws a frame of
  // it at full size in seconds: built in the biggest pixels, it is a tenth of that.
  await pixels("chunkier");
  for (const place of PLACES.slice(1)) {
    await travelToPlace(page, place.id);
    const arrived = await readState(page);
    assert.equal(arrived.prints, "0", "its prints are left behind where it was");
    const living = await waitWithin(page, "mode~standing|walking,calls>0", 60);
    assert.ok(Number(living.calls) < MAX_CALLS, `${place.id}: ${living.calls} draws`);
    assert.ok(Number(living.triangles) < MAX_TRIANGLES, `${place.id}: ${living.triangles} triangles`);
  }
  await travelToPlace(page, PLACES[0].id);
  await pixels("classic");
}

try {
  step("the first drawn frame lifts the native splash, once");
  assert.equal((await readState(page)).ready, "true", "the first published game state is ready");
  const startup = await browser.newPage(contextFor({ url }));
  await startup.addInitScript(() => {
    let next: FrameRequestCallback;
    window.requestAnimationFrame = (callback) => { next = callback; return 1; };
    (globalThis as unknown as { __drawFrame: () => void }).__drawFrame = () => next(performance.now());
  });
  await startup.goto(url);
  await startup.waitForFunction(() => !!(globalThis as unknown as { __fly?: unknown }).__fly, null, { polling: 100 });
  const firstFrame = await startup.evaluate(async () => {
    const { __fly: game, __drawFrame: draw } = globalThis as unknown as { __fly: Game; __drawFrame: () => void };
    game.settings.wallpaperAfter = 0;
    const canvas = document.getElementById("game") as HTMLCanvasElement;
    const before = canvas.dataset.ready;
    let writes = 0, renders = 0, early = false;
    const observer = new MutationObserver((changes) => { writes += changes.length; });
    observer.observe(canvas, { attributes: true, attributeFilter: ["data-ready"] });
    const renderer = game.stage.renderer;
    const render = renderer.render;
    renderer.render = function (scene, camera) {
      renders++;
      early ||= canvas.dataset.ready === "true";
      render.call(this, scene, camera);
    };
    draw();
    renderer.render = render;
    const after = canvas.dataset.ready;
    await Promise.resolve();
    draw();
    await Promise.resolve();
    observer.disconnect();
    return { before, after, renders, early, writes };
  });
  assert.equal(firstFrame.before, undefined, "not ready before drawing");
  assert.ok(firstFrame.renders > 0 && !firstFrame.early, "not ready until rendering finishes");
  assert.equal(firstFrame.after, "true", "ready immediately after the first frame");
  assert.equal(firstFrame.writes, 1, "readiness is only published once");
  step("keys and taps wake the wallpaper and restart its full idle countdown");
  await startup.waitForFunction(() => (globalThis as unknown as { __fly: Game }).__fly.brain.status === "running", null, { polling: 100, timeout: 90_000 });
  const wakes = await startup.evaluate(() => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const canvas = document.getElementById("game") as HTMLCanvasElement;
    let now = performance.now();
    const clock = Object.getOwnPropertyDescriptor(performance, "now");
    Object.defineProperty(performance, "now", { configurable: true, value: () => now });
    // Canvas diagnostics publish every 200 ms; inspect the frame itself at the deadline.
    const draw = (ms: number) => { now += ms; game.frame(0.1, now); return String(game.wallpaper); };
    const key = () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
      window.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowRight" }));
    };
    const tap = () => {
      const rect = canvas.getBoundingClientRect();
      const event = { pointerId: 1, pointerType: "touch", clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, button: 0 };
      canvas.dispatchEvent(new PointerEvent("pointerdown", { ...event, buttons: 1 }));
      canvas.dispatchEvent(new PointerEvent("pointerup", { ...event, buttons: 0 }));
    };
    try {
      // The startup page has no automatic frames: advance through the opening.
      game.frame(4, now);
      game.frame(4, now);
      game.play();
      game.settings.wallpaperAfter = 2;
      key();
      draw(0);
      game.life.eating = true;
      const whileEating = draw(2001);
      game.life.eating = false;
      const cycles = [key, tap].map((wake) => {
        const asleep = draw(1);
        const tool = game.hands.tool;
        wake();
        const awake = draw(0);
        const consumed = game.hands.tool === tool;
        const beforeDeadline = draw(1999);
        const afterDeadline = draw(2);
        return { asleep, awake, consumed, beforeDeadline, afterDeadline };
      });
      return { whileEating, cycles };
    } finally {
      if (clock) Object.defineProperty(performance, "now", clock);
      else Reflect.deleteProperty(performance, "now");
    }
  });
  assert.equal(wakes.whileEating, "false", "automatic Watch waits while the fly is eating");
  assert.deepEqual(wakes.cycles, Array.from({ length: 2 }, () => ({ asleep: "true", awake: "false", consumed: true, beforeDeadline: "false", afterDeadline: "true" })));
  await startup.close();
  step("the brain wakes and opens Play");
  const awake = await waitFor(page, "brain=running,screen=play,stack=home>play", 90_000);
  assert.equal(awake.neurons, "166700");
  assert.equal(awake.atRoot, "false");
  assert.equal(awake.ringOpen, "false");
  await waitFor(page, "eyesInset=hidden,nerves=hidden,statsPanel=hidden");

  step("Back opens Home, and Settings groups are reachable by the remote");
  await homeTile(page, "settings", "settings");
  await waitFor(page, "stack=home>settings,tab=screensaver,atRoot=false");
  // Choosing a screensaver tour leaves the fly where it is during Play.
  const beforeTour = (await readState(page)).place;
  await settingsRow(page, "screensaver", "wallpaperPlaces");
  await press("ArrowRight");
  await waitForGameTime(page, 1.5);
  await waitFor(page, `place=${beforeTour},moving=`);
  assert.equal(await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.settings.wallpaperPlaces), "turns");
  await press("ArrowLeft");
  assert.equal(await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.settings.wallpaperPlaces), "home");
  await settingsRow(page, "display", "eyesInset");
  await settingsRow(page, "display", "statsPanel");
  await settingsRow(page, "display", "stats");
  await settingsRow(page, "controls", "rumble");
  await press("ArrowLeft");
  assert.equal(await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.haptics.enabled), false);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("flies.settings")!).rumble), false);
  await settingsRow(page, "about", "about");
  await press("Enter");
  await waitFor(page, "screen=about");
  await press("Enter");
  await waitFor(page, "acknowledgement=0,aboutScroll=0");
  await press("ArrowDown");
  await waitFor(page, "aboutScroll>0");
  await press("ArrowRight");
  await waitFor(page, "acknowledgement=1,aboutScroll=0");
  await press("Escape");
  await waitFor(page, "screen=about,acknowledgement=");
  await press("ArrowDown", 3);
  await press("Escape");
  await waitFor(page, "screen=settings");

  step("Settings opens Fly Transfer, where the followed fly can be exported");
  await settingsRow(page, "about", "sync");
  await press("Enter");
  await waitFor(page, "screen=sync,stack=home>settings>sync");
  const clickSync = async (id: string) => {
    const p = await canvasPoint(page, await targetOf(page, `kit:${id}`));
    await page.mouse.click(p.x, p.y);
    await waitForGameTime(page, 0.15);
  };
  await clickSync("transfer-open");
  await clickSync("transfer-make");
  await targetOf(page, "kit:transfer-file");
  await press("Escape");
  await waitFor(page, "screen=sync");
  await press("Escape");
  await waitFor(page, "screen=settings");
  await press("Escape");
  await waitFor(page, "screen=home");
  await press(" ");
  await waitFor(page, "screen=play,stack=home>play,atRoot=false");

  step("clear weather and daylight: no rain must touch the fly, and the dark ball needs a bright background for it to see");
  // The Sky: Select steps its weather, Left and Right its time of day.
  await pickSlot(page, "sky");
  await pickWeather(page, "clear");
  await waitFor(page, "sky=clock/clear,weather=clear");
  await pickKind(page, "noon");
  await waitFor(page, "sky=noon/clear,time=noon");
  // The light changing so much can make it jump (its brain's answer): let it come down and settle before the honey drops at its mouth.
  await waitForGameTime(page, 3);
  await waitWithin(page, "mode~standing|walking", 60);
  await pickSlot(page, "food");

  step("feeding: honey at its mouth reaches taste senses and the brain produces a feed command");
  await pickKind(page, "honey");
  await feedHoney(page, () => dropFood(page, () => press("Enter")));
  // Whether it walks off the honey is the brain's choice; footprint generation is also checked with a deterministic walker.
  await waitForGameTime(page, 2);
  const printed = Number((await readState(page)).prints);
  console.log(printed > 0 ? `  walked off the honey, its feet printing (${printed} so far)` : "  no honey prints yet: walking is the brain's choice");

  step("bitter: sugar spoiled with coffee at its mouth is tasted bitter, and the brain leaves it");
  // Clear the honey first: on two foods as sweet, the one dropped first is the one tasted.
  await pickKind(page, "clear");
  await press("Enter");
  await waitFor(page, "food=0");
  await pickKind(page, "laced");
  await refuseBitterSugar(page, () => dropFood(page, () => press("Enter")));

  step("startle: the ball dives at it until it takes off (its brain decides; it doesn't every time)");
  await pickSlot(page, "ball");
  let tookOff = false;
  // The larger pixels leave the software GPU less of the player's picture to draw during each throw.
  await pixels("chunkier");
  await waitFor(page, "eyes=brain");
  for (let throws = 1; throws <= 16 && !tookOff; throws++) {
    await waitWithin(page, "mode~standing|walking", 60);
    const result = await watchSwoop(page);
    tookOff = result.tookOff;
    console.log(`  throw ${throws}: ${result.pictures} pictures during the dive, looming detectors ${result.left.toFixed(1)}/${result.right.toFixed(1)} Hz (left/right), DNp01 ${result.giantFiber.toFixed(1)} Hz, escape ${result.escape.toFixed(3)}, ${tookOff ? "took off" : "stayed"}`);
  }
  assert.ok(tookOff, "the fly never took off");
  await pixels("classic");
  await waitWithin(page, "mode~standing|walking", 60);

  step("Play/Pause opens and closes the Ring, arrows and Select take a slot, and Back toggles Play and Home");
  await press(" ");
  await waitFor(page, "screen=play,ringOpen=true,focus=ball");
  await press(" ");
  await waitFor(page, "ringOpen=false");
  await press("ArrowUp");
  await waitFor(page, "ringOpen=true,focus=ball");
  // The arrows step round the Ring, pressed at once while its bubbles are still flying out: Up from
  // the bottom sets off clockwise, Right carries on clockwise, Left goes back.
  await press("ArrowUp");
  await waitFor(page, "focus=camera");
  for (const [key, focus] of [["ArrowRight", "build"], ["ArrowRight", "sky"], ["ArrowLeft", "build"], ["ArrowRight", "sky"], ["ArrowRight", "food"]] as const) {
    await press(key);
    await waitFor(page, `ringOpen=true,focus=${focus}`);
  }
  await press("Enter");
  await waitFor(page, "screen=play,ringOpen=false,slot=food");
  await pickSlot(page, "ball");
  await press("Escape");
  await waitFor(page, "screen=home,stack=home");
  await press("Escape");
  await waitFor(page, "screen=play,stack=home>play");

  step("Watch opens with a clear screen, and the wake press leaves the tool in hand");
  await pickSlot(page, "ball");
  await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.watch());
  const firstWatch = await waitFor(page, "wallpaper=true,eyesInset=hidden,nerves=hidden,statsPanel=hidden");
  assert.equal(firstWatch.hint, "", "Watch has no input cue on first entry");
  await page.evaluate(() => {
    const { settings } = (globalThis as unknown as { __fly: Game }).__fly;
    settings.eyesInset = "always";
    settings.nerves = "wallpaper";
  });
  const corner = await waitFor(page, "wallpaper=true,eyesInset~^(top|bottom)-(left|right)$,nerves~^(top|bottom)-(left|right)$");
  assert.equal(corner.nerves, corner.eyesInset, "its nervous system shares the corner with what it sees");
  assert.equal(corner.xray, "0.00", "no X-ray unless asked for");
  assert.equal(corner.statsPanel, "hidden", "no stats unless asked for");
  console.log(`  what it sees and its nervous system, in the ${corner.eyesInset} corner`);
  await waitForGameTime(page, 1.5);
  await page.keyboard.press("ArrowRight");
  const back = await waitFor(page, "wallpaper=false");
  assert.equal(back.tool, "swoop", "the press that woke it did nothing else");
  assert.equal(back.screen, "play");

  step("what it sees: opt-in in Play, but never over the full picture or a menu; on Wallpaper it hides while playing");
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: Game }).__fly.settings.wallpaperAfter = 0;
  });
  await waitFor(page, "screen=play,wallpaper=false,eyesInset=top-right");
  await press("Escape");
  await waitFor(page, "screen=home,eyesInset=hidden");
  await press("Escape");
  await waitFor(page, "screen=play,eyesInset=top-right");
  await pickCameraKind(page, "eyes");
  await waitFor(page, "view=eyes,eyesInset=hidden");
  await press("ArrowDown");
  await waitFor(page, "screen=play,tool=view,view=follow,eyesInset=top-right");
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: Game }).__fly.settings.eyesInset = "wallpaper";
  });
  await waitFor(page, "wallpaper=false,eyesInset=hidden");
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: Game }).__fly.settings.eyesInset = "always";
  });
  await waitFor(page, "eyesInset=top-right");

  step("with the Camera slot in hand a swipe on the touch surface turns the camera round the fly, as far as it went, and it stays there");
  const unturned = Number((await readState(page)).yaw);
  await swipe(page, [-0.5, 0], [0.3, 0]);
  await page.waitForFunction((yaw) => Math.abs(Number((document.getElementById("game") as HTMLCanvasElement).dataset.yaw) - yaw) > 1, unturned, { timeout: 30_000 });
  await waitForGameTime(page, 0.5);
  const swiped = Number((await readState(page)).yaw);
  // Round by three quarters of a drag across the screen for four tenths of the surface's width: 1.2 rad, the other way.
  assert.ok(Math.abs(Math.atan2(Math.sin(swiped - unturned + 1.2), Math.cos(swiped - unturned + 1.2))) < 0.02, `${unturned} → ${swiped}`);
  await waitForGameTime(page, 3);
  assert.equal(Number((await readState(page)).yaw), swiped, "left alone, it stays");

  step("its nervous system: in the corner with what it sees, the fly as glass where it is big enough to see inside, never over the full picture");
  await page.evaluate(() => {
    const settings = (globalThis as unknown as { __fly: { settings: { nerves: string; xray: string } } }).__fly.settings;
    settings.nerves = "always";
    settings.xray = "always";
  });
  await waitFor(page, "view=follow,eyesInset=top-right,nerves=top-right,xray>0.9");
  // At rest its brain can be all but silent: the fly keeps the real time of day,
  // and in its siesta or at night it lies still with no region glowing. So it is
  // stroked with the feather, which its brain answers at any hour (a sleeping fly
  // included) when it strokes its face, where it rests following the fly, and
  // the glow is read while the stroke goes on.
  await pickSlot(page, "feather");
  // Back to following the fly, at its face, wherever the steps before left the pointer.
  await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.hands.release());
  await waitFor(page, "pointer=following");
  await waitForGameTime(page, 2);
  await page.keyboard.down("Enter");
  const stroked = await waitFor(page, "touch>0.9");
  assert.ok(/FrontLeft 1\.00/.test(stroked.touched) && /FrontRight 1\.00/.test(stroked.touched), `the feather strokes its face: ${stroked.touched}`);
  const inside = await waitWithin(page, "glow~head-bristles|bristles", 10);
  await page.keyboard.up("Enter");
  console.log(`  glowing while stroked: ${inside.glow.split(" ").slice(0, 4).join(" ")}`);
  assert.ok(/head-bristles|bristles/.test(inside.glow), `the touch it feels lights its touch neurons: ${inside.glow}`);
  await framing(page, "wide");
  await waitFor(page, "view=wide,xray<0.05");
  await framing(page, "follow");
  await waitFor(page, "view=follow,xray>0.9");
  await pickCameraKind(page, "eyes");
  await waitFor(page, "view=eyes,nerves=hidden");
  // View → Inside it shows it however the setting is.
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: { settings: { xray: string } } }).__fly.settings.xray = "off";
  });
  await pickKind(page, "inside");
  await waitFor(page, "view=inside,eyesInset=hidden,nerves=hidden,xray>0.9");
  await press("ArrowDown");
  await waitFor(page, "screen=play,tool=view,view=follow");
  await pickSlot(page, "food");
  await waitFor(page, "view=follow,xray<0.05");
  await framing(page, "wide");

  step("its stats: on Always, across the screen from the others while playing, counting its day; in the wallpaper, moving round with them");
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: { settings: { statsPanel: string } } }).__fly.settings.statsPanel = "always";
  });
  const stats = await waitFor(page, "statsPanel=top-left,eyesInset=top-right,nerves=top-right", 5000);
  const counted = /walked ([\d.]+) meals (\d+) takeoffs (\d+) flown ([\d.]+) groomed ([\d.]+)/.exec(stats.day);
  assert.ok(counted, `its day: ${stats.day}`);
  // A fresh browser: today is this run, counted once.
  assert.equal(counted[3], stats.takeoffs, "take-offs today, as the fly's life counted them");
  assert.equal(counted[2], stats.meals, "meals today, as the fly's life counted them");
  console.log(`  its day: ${stats.day}`);
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: { settings: { statsPanel: string } } }).__fly.settings.statsPanel = "wallpaper";
  });
  await waitFor(page, "statsPanel=hidden", 3000);
  await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.watch());
  const together = await waitFor(page, "wallpaper=true,statsPanel~^(top|bottom)-(left|right)$,eyesInset~^(top|bottom)-(left|right)$");
  assert.equal(together.statsPanel.split("-")[0], together.eyesInset.split("-")[0], "at the same edge as the others");
  assert.notEqual(together.statsPanel, together.eyesInset, "across the screen from them");
  await page.evaluate(() => {
    const settings = (globalThis as unknown as { __fly: { settings: { statsPanel: string; wallpaperAfter: number } } }).__fly.settings;
    settings.statsPanel = "off";
    settings.wallpaperAfter = 0;
  });
  await press("ArrowLeft");
  await waitWithin(page, `wallpaper=false,statsPanel=hidden,slot=food,variant=${together.variant}`, 3);

  if (process.env.FLIES_RELOAD_PROBE !== "travel-last") await visitPlaces();

  step("the weather outside: on Now it is what the Apple TV says, called Outside, and too old an answer goes back to the forecast");
  const before = await readState(page);
  assert.equal(before.outside, "none", "a browser can't tell the weather outside");
  await pickSlot(page, "sky");
  // Round the weathers from Clear to Now.
  await press("Enter", 8);
  await waitFor(page, "sky~/now$,weatherFrom=forecast");
  const fog = { cloudCover: 0.8, precipitation: 0, visibility: 300, wind: 1, condition: "foggy", daylight: true, sunrise: 7, sunset: 17, noon: 12 };
  await page.evaluate((c) => (globalThis as unknown as { __fly: { outside: { feed(c: unknown): void } } }).__fly.outside.feed({ ...c, observedAt: Date.now() - 60_000 }), fog);
  const foggy = await waitFor(page, "outside=fed,weatherFrom=outside,weather=mist,outsideAge<120");
  console.log(`  fog outside, ${foggy.outsideAge} s old: ${foggy.weather}`);
  await page.evaluate((c) => (globalThis as unknown as { __fly: { outside: { feed(c: unknown): void } } }).__fly.outside.feed({ ...c, observedAt: Date.now() - 3 * 3_600_000 }), fog);
  await waitFor(page, "weatherFrom=forecast");
  await page.evaluate(() => (globalThis as unknown as { __fly: { outside: { feed(c: null): void } } }).__fly.outside.feed(null));
  await waitFor(page, "outside=none,outsideAge=");
  // Clear again, kept for the reload at the end.
  await press("Enter");
  await waitFor(page, "sky~/clear$,weatherFrom=chosen,weather=clear");

  step("Back to Home, where (on the Apple TV) Back leaves the app");
  await press("Escape");
  await waitFor(page, "screen=home,atRoot=true,eyesInset=hidden,nerves=hidden");

  step("a reload: the settings, the view, the light and the weather as they were left, Food in hand, and the hints for what was used gone");
  // The first rendered state and a running brain are the readiness signals.
  // Leave the browser's resource-load event out of the software-rendered gate.
  const pageCdp = await page.context().newCDPSession(page);
  const browserCdp = await browser.newBrowserCDPSession();
  const started = performance.now();
  const log = (event: string, what?: unknown) => console.log("RELOAD", Math.round(performance.now() - started), event, what);
  const trace: { name: string; dur?: number; ts: number; pid: number; tid: number }[] = [];
  page.on("console", (message) => { if (message.text().startsWith("reload:")) log("page", message.text()); });
  page.on("framenavigated", (frame) => { if (frame === page.mainFrame()) log("framenavigated", frame.url()); });
  page.on("crash", () => log("page crash"));
  pageCdp.on("Page.frameNavigated", ({ frame }) => { if (!frame.parentId) log("CDP frame", { url: frame.url, loader: frame.loaderId }); });
  pageCdp.on("Network.requestWillBeSent", (event) => { if (event.type === "Document") log("document request", event.request.url); });
  pageCdp.on("Network.responseReceived", (event) => { if (event.type === "Document") log("document response", event.response.status); });
  pageCdp.on("Network.loadingFailed", (event) => { if (event.type === "Document") log("document failed", event.errorText); });
  await pageCdp.send("Page.enable");
  await pageCdp.send("Network.enable");
  browserCdp.on("Tracing.dataCollected", ({ value }) => {
    for (const event of value) if (event.dur >= 50_000) trace.push({ name: event.name, dur: event.dur, ts: event.ts, pid: event.pid, tid: event.tid });
  });
  await page.addInitScript(() => console.log("reload:new document", performance.timeOrigin));
  await page.evaluate((probe) => {
    const { __fly: game } = globalThis as unknown as { __fly: Game };
    const save = game.sleep;
    game.sleep = function () {
      const began = performance.now();
      console.log("reload:sleep start", began);
      try { return save.call(this); }
      finally { console.log("reload:sleep end", performance.now() - began); }
    };
    addEventListener("pagehide", (event) => {
      const start = performance.now();
      if (!event.persisted && (probe === "finish" || probe === "resources")) {
        const gl = game.stage.renderer.getContext() as WebGL2RenderingContext;
        if (probe === "finish") gl.finish();
        else (globalThis as unknown as { __freeGl(gl: WebGL2RenderingContext): void }).__freeGl(gl);
      }
      console.log("reload:pagehide", probe, event.persisted, performance.now() - start);
    });
    addEventListener("visibilitychange", () => console.log("reload:visibility", document.visibilityState, performance.now()), { capture: true });
    new PerformanceObserver((entries) => {
      for (const task of entries.getEntries()) if (task.duration >= 500) console.log("reload:longtask", task.startTime, task.duration);
    }).observe({ type: "longtask", buffered: true });
    console.log("reload:old state", game.stage.worldRows, game.stage.worldSamples, game.frameMsAverage, performance.timeOrigin, performance.now(), JSON.stringify(game.stage.cost));
  }, process.env.FLIES_RELOAD_PROBE);
  await browserCdp.send("Tracing.start", { categories: "devtools.timeline,blink.user_timing,loading,blink,gpu,v8,renderer.scheduler,viz,mojom,navigation,disabled-by-default-ipc.flow", transferMode: "ReportEvents" });
  try {
    log("page.reload start");
    const checkServerAt = performance.now();
    const checkServer = fetch(page.url(), { signal: AbortSignal.timeout(5000) })
      .then(async (response) => { await response.arrayBuffer(); log("Vite responds", { status: response.status, ms: Math.round(performance.now() - checkServerAt) }); })
      .catch((error: unknown) => log("Vite error", String(error)));
    await page.reload({ waitUntil: "commit", timeout: 90_000 });
    log("page.reload committed");
    await checkServer;
  } finally {
    const done = new Promise<void>((resolve) => browserCdp.once("Tracing.tracingComplete", () => resolve()));
    await browserCdp.send("Tracing.end");
    await Promise.race([done, new Promise((resolve) => setTimeout(resolve, 3000))]);
    log("trace longest tasks (50ms+)", trace.sort((a, b) => b.dur! - a.dur!).slice(0, 20));
    await pageCdp.detach();
    await browserCdp.detach();
  }
  await gameUp(page, 90_000);
  await waitFor(page, "brain=running,screen=play", 90_000);
  assert.equal(await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.haptics.enabled), false, "rumble stays off after reloading");
  const again = await waitFor(page, "screen=play");
  assert.deepEqual([again.tool, again.variant, again.view, again.time, again.weather], ["feed", "sugar", "wide", "noon", "clear"]);
  const learned = await page.evaluate(() => JSON.parse(localStorage.getItem("flies.learned") ?? "{}") as Record<string, true | number>);
  assert.deepEqual(learned, { arrival: true, name: true, ring: true }, "the Ring, opened more than once, isn't taught again");

  step("three flies on the roster live, see and meet each other, survive a reload, then return to one");
  await chooseFlies(page, 3);
  const companions = companyOf(await companyAwake(page, 3));
  assert.equal(new Set(companions.map((c) => `${c.x},${c.z}`)).size, 2, "companions stand apart");
  await waitFor(page, "crowd=2");
  await waitFor(page, "screen=play");
  // Rest is a valid answer. Observe the real commands through the game's exposed
  // Life objects, including their handoff to each body's intent, without asking
  // the connectome to choose walking (or any other particular action).
  const driving = await page.evaluate((eyesBefore) => new Promise<{
    updates: number; ownCommands: boolean; ownIntent: boolean; live: boolean; eyes: number;
  }[]>((resolve, reject) => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const lives = game.company.list.map((c) => c.life);
    if (new Set([game.brain, ...lives.map((life) => life.brain)]).size !== 3) {
      reject(new Error("each fly must have a separate brain driver"));
      return;
    }
    const probes = lives.map((life) => {
      const update = life.behavior.update;
      const step = life.body.step;
      const probe = { updates: 0, ownCommands: true, ownIntent: true, live: false, at: life.brain.stateAt };
      life.behavior.update = function (command, ...args) {
        probe.ownCommands &&= command === (life.brain.state?.command ?? null);
        if (life.brain.stateAt > probe.at) {
          probe.updates++;
          probe.at = life.brain.stateAt;
        }
        return update.call(this, command, ...args);
      };
      life.body.step = function (intent, ...args) {
        probe.ownIntent &&= intent === life.intent;
        probe.live ||= intent.live;
        return step.call(this, intent, ...args);
      };
      return { probe, restore: () => { life.behavior.update = update; life.body.step = step; } };
    });
    const started = game.time;
    const until = started + 30;
    let frame = 0;
    const finish = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      for (const p of probes) p.restore();
    };
    const timer = setTimeout(() => {
      finish();
      reject(new Error("companion command observation: game did not advance in 120 s"));
    }, 120_000);
    // Eye readbacks can finish later than the motor commands, especially on a software GPU.
    const ready = () => probes.every(({ probe }, i) =>
      probe.updates >= 2 && probe.live && game.eyes.companyUpdates(i) > eyesBefore[i]);
    const sample = () => {
      if ((game.time >= started + 2 && ready()) || game.time >= until) {
        finish();
        resolve(probes.map(({ probe }, i) => ({ ...probe, eyes: game.eyes.companyUpdates(i) })));
      } else frame = requestAnimationFrame(sample);
    };
    sample();
  }), companions.map(({ eyes }) => eyes));
  for (const [i, result] of driving.entries()) {
    assert.ok(result.updates >= 2, `companion ${i}: its own brain keeps producing motor commands`);
    assert.ok(result.ownCommands, `companion ${i}: behavior consumes its own brain's commands`);
    assert.ok(result.ownIntent && result.live, `companion ${i}: its body receives its own live intent`);
    assert.ok(result.eyes > companions[i].eyes, `companion ${i}: each fly keeps seeing`);
  }
  const living = companyOf(await readState(page));
  assert.equal(living.length, 2);
  for (const c of living) {
    assert.equal(c.brain, "running");
    assert.equal(c.crowd, 2, "each fly meets the other two");
  }
  await page.reload({ waitUntil: "commit", timeout: 90_000 });
  await disableScreensaver(page);
  await waitFor(page, "brain=running,screen=play", 120_000);
  await companyAwake(page, 3);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("flies.settings")!).flies), 3);
  await chooseFlies(page, 1);
  await waitFor(page, "flies=1,company=,crowd=0");

  if (process.env.FLIES_RELOAD_PROBE === "travel-last") await visitPlaces();

  step(`the frame's budget: at most ${maxCalls} draws and ${maxTriangles.toLocaleString("en-US")} triangles`);
  assert.ok(maxCalls > 0 && maxCalls < MAX_CALLS, `${maxCalls} draws`);
  assert.ok(maxTriangles < MAX_TRIANGLES, `${maxTriangles} triangles`);
  assert.deepEqual(errors, [], "page errors");
  console.log("passed");
} catch (error) {
  failed = true;
  console.error(`failed (${currentStep}):`, error instanceof Error ? error.message : error);
  console.error("state:", JSON.stringify(await readState(page).catch(() => ({}))));
  if (errors.length) console.error("page errors:\n" + errors.join("\n"));
} finally {
  clearInterval(watch);
  await browser.close();
  if (server) await stopServer(server);
}
process.exit(failed ? 1 : 0);
