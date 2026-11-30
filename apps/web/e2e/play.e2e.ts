// Plays the game in a real (GPU-rendered, headless) Chromium with the real
// brain: boots it, waits for the brain, walks the menus with the keys (stepping
// through where the fly lives carries it only where the choice rests), feeds
// the fly and checks its taste senses and feed command, throws the ball until the fly takes
// off, turns the camera with a swipe while the View tool is in hand, checks
// the wallpaper comes and goes with what it sees and its nervous
// system in a corner, that the X-ray comes where the fly is big enough,
// carries the fly to every place, leaving its footprints behind each time,
// feeds it the weather outside as the Apple TV would, reloads and finds the
// settings, the shelf and what the hints taught as it left them, and holds
// the frame to its draw budget throughout. It holds the light at midday and
// the weather clear, so that what the fly does answers what the test does; a
// browser has no weather outside but what the test feeds it.
//
//   npm run e2e            (starts its own Vite server)
//   npm run e2e -- --url http://localhost:5173/
//
// Needs the connectome (npm run brain:fetch) and a Playwright Chromium.

import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { gameUp, openGame, readState, startServer, swipe, waitFor, waitForGameTime, waitWithin } from "../../../scripts/play.ts";
import { dropFood, feedHoney, refuseBitterSugar } from "./feeding.ts";
import { PLACES } from "../src/places/catalog.ts";
import type { Game } from "../src/game.ts";
import { chooseFlies, companyAwake, companyOf, disableScreensaver } from "./settings.ts";

/** The frame's budget on the Apple TV. */
const MAX_CALLS = 150;
const MAX_TRIANGLES = 500_000;
/** How long a move to another place may take (ms). */
const PLACE_BUILT = 240_000;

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
/** Steps along the shelf to a tool, however many tools there are, one step at a time as the game shows each. */
const toTool = async (id: string) => {
  for (let i = 0; i < 12; i++) {
    const at = (await readState(page)).tool;
    if (at === id) return;
    await page.keyboard.press("ArrowRight");
    await waitFor(page, `tool~^(?!${at}$)`);
  }
  await waitFor(page, `tool=${id}`);
};
/** The player's choice of pixels, as Settings makes it: the harness holds the picture at its finest, and this only ever chooses bigger ones. */
const pixels = (choice: string) => page.evaluate((choice) => {
  const game = (globalThis as unknown as { __fly: Game }).__fly;
  game.settings.pixels = choice as Game["settings"]["pixels"];
  game.applySettings();
}, choice);
let currentStep = "startup";
const step = (name: string) => { currentStep = name; console.log(`· ${name}`); };
let failed = false;

try {
  step("the first drawn frame lifts the native splash, once");
  assert.equal((await readState(page)).ready, "true", "the first published game state is ready");
  const startup = await browser.newPage();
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
      // The startup page has no automatic frames: advance past the arrival screen.
      game.frame(4, now);
      game.frame(4, now);
      game.play();
      game.settings.wallpaperAfter = 2;
      key();
      draw(0);
      return [key, tap].map((wake) => {
        const asleep = draw(2001);
        const tool = game.hands.tool;
        wake();
        const awake = draw(0);
        const consumed = game.hands.tool === tool;
        const beforeDeadline = draw(1999);
        const afterDeadline = draw(2);
        return { asleep, awake, consumed, beforeDeadline, afterDeadline };
      });
    } finally {
      if (clock) Object.defineProperty(performance, "now", clock);
      else Reflect.deleteProperty(performance, "now");
    }
  });
  assert.deepEqual(wakes, Array.from({ length: 2 }, () => ({ asleep: "true", awake: "false", consumed: true, beforeDeadline: "false", afterDeadline: "true" })));
  await startup.close();
  step("the brain wakes and the title appears");
  const awake = await waitFor(page, "brain=running,screen=title", 90_000);
  assert.equal(awake.neurons, "166700");
  assert.equal(awake.atRoot, "true");
  assert.equal(awake.focus, "play");
  assert.equal(awake.eyesInset, "hidden", "not over the title");

  step("the menus: the first arrow shows the focus, then Settings and its tabs, About, and back each time");
  // The page starts as a mouse's, with no focus showing: the first arrow only shows where it is.
  assert.equal(awake.ring, "false");
  await press("ArrowDown");
  await waitFor(page, "ring=true,focus=play");
  await press("ArrowDown", 2);
  await waitFor(page, "focus=settings");
  await press("ArrowDown");
  await waitFor(page, "focus=online");
  await press("ArrowUp");
  await waitFor(page, "focus=settings");
  await press("Enter");
  await waitFor(page, "screen=settings,stack=title>settings,focus=page,tab=wallpaper,atRoot=false");
  await press("ArrowDown");
  await waitFor(page, "focus=wallpaperAfter");
  await press("ArrowDown", 2);
  await waitFor(page, "focus=place");
  // Where it lives: stepped through, the fly is carried only to the place it rests on, then (leaving the row) at once back.
  await page.evaluate(() => {
    const game = (globalThis as unknown as { __fly: Game; __carried: string[] }).__fly;
    const carried: string[] = ((globalThis as unknown as { __carried: string[] }).__carried = []);
    const moveTo = game.moveTo.bind(game);
    game.moveTo = (id, table) => {
      carried.push(id);
      moveTo(id, table);
    };
  });
  const carried = () => page.evaluate(() => (globalThis as unknown as { __carried: string[] }).__carried);
  // From the picnic, the next two places, a step at a time, quicker than it settles.
  await press("ArrowRight", 2);
  assert.deepEqual(await carried(), [], "nowhere on the way");
  await waitFor(page, `place=${PLACES[2].id},moving=`, 30_000);
  assert.deepEqual(await carried(), [PLACES[2].id], "once, to where it rested");
  await press("ArrowLeft", 2);
  await press("ArrowUp");
  await waitFor(page, `place=${PLACES[0].id},moving=`, 30_000);
  assert.deepEqual(await carried(), [PLACES[2].id, PLACES[0].id], "leaving the row settles it");
  // Going round the places in the screensaver, chosen here, carries it nowhere now; then back to staying home.
  await press("ArrowDown", 2);
  await waitFor(page, "focus=wallpaperPlaces");
  await press("ArrowRight");
  await waitForGameTime(page, 1.5);
  assert.deepEqual(await carried(), [PLACES[2].id, PLACES[0].id]);
  assert.equal(await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.settings.wallpaperPlaces), "turns");
  await press("ArrowLeft");
  assert.equal(await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.settings.wallpaperPlaces), "home");
  await press("ArrowUp", 4);
  await waitFor(page, "focus=page");
  await press("ArrowRight");
  await waitFor(page, "tab=screen");
  await press("ArrowDown");
  await waitFor(page, "focus=eyesInset");
  await press("ArrowDown", 2);
  await waitFor(page, "focus=statsPanel");
  await press("ArrowUp", 3);
  await waitFor(page, "focus=page");
  await press("ArrowRight");
  await waitFor(page, "tab=picture,focus=page");
  await press("ArrowDown");
  await waitFor(page, "focus=pixels");
  await press("ArrowDown", 3);
  await waitFor(page, "focus=rumble");
  await press("ArrowLeft");
  assert.equal(await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.haptics.enabled), false);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("flies.settings")!).rumble), false);
  await press("ArrowDown");
  await waitFor(page, "focus=stats");
  await press("Escape");
  await waitFor(page, "screen=title,focus=settings");
  await press("ArrowDown", 3);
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
  await waitFor(page, "screen=title,focus=about");
  await press("ArrowUp", 5);
  await waitFor(page, "focus=play");

  step("play: the fly is on the table, and its brain is moving it");
  await press("Enter");
  await waitFor(page, "screen=play,stack=title>play,atRoot=false");

  step("clear weather and daylight: no rain must touch the fly, and the dark ball needs a bright background for it to see");
  // The Sky: Select steps its weather, Up and Down its time of day.
  await toTool("sky");
  await press("Enter");
  await waitFor(page, "sky=clock/clear,weather=clear");
  await press("ArrowDown", 2);
  await waitFor(page, "sky=noon/clear,time=noon");
  // The light changing so much can make it jump (its brain's answer): let it come down and settle before the honey drops at its mouth.
  await waitForGameTime(page, 3);
  await waitWithin(page, "mode~standing|walking", 60);
  await toTool("feed");

  step("feeding: honey at its mouth reaches taste senses and the brain produces a feed command");
  await press("ArrowDown");
  await waitFor(page, "tool=feed,variant=honey");
  await feedHoney(page, () => dropFood(page, () => press("Enter")));
  // Whether it walks off the honey is the brain's choice; footprint generation is also checked with a deterministic walker.
  await waitForGameTime(page, 2);
  const printed = Number((await readState(page)).prints);
  console.log(printed > 0 ? `  walked off the honey, its feet printing (${printed} so far)` : "  no honey prints yet: walking is the brain's choice");

  step("bitter: sugar spoiled with coffee at its mouth is tasted bitter, and the brain leaves it");
  // Clear the honey first: on two foods as sweet, the one dropped first is the one tasted.
  const feedKind = async (kind: string, key: "ArrowDown" | "ArrowUp") => {
    for (let i = 0; i < 12; i++) {
      const before = (await readState(page)).variant;
      if (before === kind) return;
      await press(key);
      await waitFor(page, `variant~^(?!${before}$)`);
    }
  };
  await feedKind("clear", "ArrowDown");
  await waitFor(page, "tool=feed,variant=clear");
  await press("Enter");
  await waitFor(page, "food=0");
  await feedKind("laced", "ArrowUp");
  await waitFor(page, "tool=feed,variant=laced");
  await refuseBitterSugar(page, () => dropFood(page, () => press("Enter")));

  step("startle: the ball dives at it until it takes off (its brain decides; it doesn't every time)");
  await toTool("swoop");
  let tookOff = false;
  // Its looming detectors answer how quickly the ball's darkness grows in its eyes (eyes.ts). A software
  // GPU drawing the whole picture finely hands the eyes their pictures late and few, and it took off
  // from one throw in three; in bigger pixels, as a player may choose, from most.
  await pixels("chunkier");
  for (let throws = 1; throws <= 16 && !tookOff; throws++) {
    const before = Number((await readState(page)).takeoffs);
    await press("Enter");
    await waitForGameTime(page, 2.4);
    const after = await readState(page);
    tookOff = Number(after.takeoffs) > before;
    console.log(`  throw ${throws}: escape peak ${after.escapePeak}, ${tookOff ? "took off" : "stayed"}`);
  }
  assert.ok(tookOff, "the fly never took off");
  await pixels("classic");
  await waitWithin(page, "mode~standing|walking", 60);

  step("the menu with Play/Pause, and Play/Pause carries on; the same with Back");
  await press(" ");
  await waitFor(page, "screen=title,stack=title,focus=play,ring=true");
  await press(" ");
  await waitFor(page, "screen=play,stack=title>play");
  await press("Escape");
  await waitFor(page, "screen=title,focus=play");
  await press("Escape");
  await waitFor(page, "screen=play");

  step("the wallpaper comes when nobody touches the remote, and any press brings the controls back");
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: { settings: { wallpaperAfter: number } } }).__fly.settings.wallpaperAfter = 2;
  });
  await waitFor(page, "wallpaper=true");
  const corner = await waitFor(page, "wallpaper=true,eyesInset~^(top|bottom)-(left|right)$,nerves~^(top|bottom)-(left|right)$");
  assert.equal(corner.nerves, corner.eyesInset, "its nervous system shares the corner with what it sees");
  assert.equal(corner.xray, "0.00", "no X-ray unless asked for");
  assert.equal(corner.statsPanel, "hidden", "no stats unless asked for");
  console.log(`  what it sees and its nervous system, in the ${corner.eyesInset} corner`);
  await waitForGameTime(page, 1.5);
  // A game-time wait after this press can exceed the two wall-clock seconds
  // on software GL. Observe the waking frame and end the idle test together.
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => {
    if (document.getElementById("game")?.dataset.wallpaper !== "false") return false;
    (globalThis as unknown as { __fly: Game }).__fly.settings.wallpaperAfter = 0;
    return true;
  });
  const back = await readState(page);
  assert.equal(back.tool, "swoop", "the press that woke it did nothing else");
  assert.equal(back.screen, "play");

  step("what it sees: while playing by default, but never over the full picture or a menu; on Wallpaper it hides while playing");
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: Game }).__fly.settings.wallpaperAfter = 0;
  });
  await waitFor(page, "screen=play,wallpaper=false,eyesInset=top-right");
  await press("Escape");
  await waitFor(page, "screen=title,eyesInset=hidden");
  await press("Enter");
  await waitFor(page, "screen=play,eyesInset=top-right");
  await toTool("view");
  await waitFor(page, "tool=view,view=follow");
  await press("ArrowDown", 4);
  await waitFor(page, "view=eyes,eyesInset=hidden");
  await press("ArrowUp", 4);
  await waitFor(page, "view=follow,eyesInset=top-right");
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: Game }).__fly.settings.eyesInset = "wallpaper";
  });
  await waitFor(page, "wallpaper=false,eyesInset=hidden");
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: Game }).__fly.settings.eyesInset = "always";
  });
  await waitFor(page, "eyesInset=top-right");

  step("with View in hand a swipe on the touch surface turns the camera round the fly, as far as it went, and it stays there");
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
  await toTool("feather");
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
  await toTool("view");
  await waitFor(page, "tool=view,view=follow,xray>0.9");
  await press("ArrowDown");
  await waitFor(page, "view=wide,xray<0.05");
  await press("ArrowUp");
  await waitFor(page, "view=follow,xray>0.9");
  await press("ArrowDown", 4);
  await waitFor(page, "view=eyes,nerves=hidden");
  // View → Inside it shows it however the setting is.
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: { settings: { xray: string } } }).__fly.settings.xray = "off";
  });
  await press("ArrowDown");
  await waitFor(page, "view=inside,nerves=top-right,xray>0.9");
  await press("ArrowUp", 5);
  await waitFor(page, "view=follow,xray<0.05");
  // Kept for the reload at the end.
  await press("ArrowDown");
  await waitFor(page, "view=wide");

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
  // Only then the wallpaper, sooner: nothing has been pressed for a while, so it comes at once, and
  // a slow machine may draw no frame in between.
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: { settings: { wallpaperAfter: number } } }).__fly.settings.wallpaperAfter = 2;
  });
  const together = await waitFor(page, "wallpaper=true,statsPanel~^(top|bottom)-(left|right)$,eyesInset~^(top|bottom)-(left|right)$");
  assert.equal(together.statsPanel.split("-")[0], together.eyesInset.split("-")[0], "at the same edge as the others");
  assert.notEqual(together.statsPanel, together.eyesInset, "across the screen from them");
  await page.evaluate(() => {
    const settings = (globalThis as unknown as { __fly: { settings: { statsPanel: string; wallpaperAfter: number } } }).__fly.settings;
    settings.statsPanel = "off";
    settings.wallpaperAfter = 0;
  });
  await press("ArrowLeft");
  await waitFor(page, "wallpaper=false,statsPanel=hidden,tool=view", 3000);

  step("carried to each place in turn with the Place tool, it lives there, and the frame keeps to its budget");
  // Each place is built a part a frame with everything in it drawn, and a software GPU draws a frame of
  // it at full size in seconds: built in the biggest pixels, it is a tenth of that.
  await pixels("chunkier");
  await toTool("place");
  for (const place of PLACES.slice(1)) {
    await press("ArrowDown");
    await press("Enter");
    // A place is built a part a frame behind the veil, fifty frames or so: minutes on a software GPU.
    const arrived = await waitFor(page, `place=${place.id},moving=`, PLACE_BUILT);
    assert.equal(arrived.prints, "0", "its prints are left behind where it was");
    // Set down, it may fly first (its brain's choice).
    await waitWithin(page, "mode~standing|walking", 60);
    await waitForGameTime(page, 3);
  }
  await press("ArrowUp", PLACES.length - 1);
  await press("Enter");
  await waitFor(page, `place=${PLACES[0].id},moving=`, PLACE_BUILT);
  await pixels("classic");

  step("the weather outside: on Now it is what the Apple TV says, called Outside, and too old an answer goes back to the forecast");
  const before = await readState(page);
  assert.equal(before.outside, "none", "a browser can't tell the weather outside");
  await toTool("sky");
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

  step("Back to the menu, where (on the Apple TV) Back leaves the app");
  await press("Escape");
  await waitFor(page, "screen=title,atRoot=true,eyesInset=hidden,nerves=hidden");

  step("a reload: the settings, the view, the light and the weather as they were left, the shelf on Feed, and the hints for what was used gone");
  await page.reload();
  await gameUp(page);
  await waitFor(page, "brain=running,screen=title", 90_000);
  assert.equal(await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.haptics.enabled), false, "rumble stays off after reloading");
  await press("Enter");
  const again = await waitFor(page, "screen=play");
  assert.deepEqual([again.tool, again.variant, again.view, again.time, again.weather], ["feed", "sugar", "wide", "noon", "clear"]);
  const learned = await page.evaluate(() => JSON.parse(localStorage.getItem("flies.learned") ?? "{}") as Record<string, true>);
  assert.deepEqual(Object.keys(learned).sort(), ["arrival", "feed", "place", "sky", "swoop", "tools", "view"], "the hints for what was used aren't taught again");

  step("three flies chosen in Settings live, see and meet each other, survive a reload, then return to one");
  await chooseFlies(page, 3);
  const companions = companyOf(await companyAwake(page, 3));
  assert.equal(new Set(companions.map((c) => `${c.x},${c.z}`)).size, 2, "companions stand apart");
  await waitFor(page, "crowd=2");
  await waitFor(page, "screen=play");
  // Rest is a valid answer. Observe the real commands through the game's exposed
  // Life objects, including their handoff to each body's intent, without asking
  // the connectome to choose walking (or any other particular action).
  const driving = await page.evaluate(() => new Promise<{
    updates: number; ownCommands: boolean; ownIntent: boolean; live: boolean;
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
    const sample = () => {
      if ((game.time >= started + 2 && probes.every(({ probe }) => probe.updates >= 2 && probe.live)) || game.time >= until) {
        finish();
        resolve(probes.map(({ probe }) => probe));
      } else frame = requestAnimationFrame(sample);
    };
    sample();
  }));
  for (const [i, result] of driving.entries()) {
    assert.ok(result.updates >= 2, `companion ${i}: its own brain keeps producing motor commands`);
    assert.ok(result.ownCommands, `companion ${i}: behavior consumes its own brain's commands`);
    assert.ok(result.ownIntent && result.live, `companion ${i}: its body receives its own live intent`);
  }
  const living = companyOf(await readState(page));
  assert.equal(living.length, 2);
  for (const [i, c] of living.entries()) {
    assert.equal(c.brain, "running");
    assert.equal(c.crowd, 2, "each fly meets the other two");
    assert.ok(c.eyes > companions[i].eyes, "each fly keeps seeing");
  }
  await page.reload();
  await disableScreensaver(page);
  await waitFor(page, "brain=running,screen=title", 120_000);
  await companyAwake(page, 3);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("flies.settings")!).flies), 3);
  await chooseFlies(page, 1);
  await waitFor(page, "flies=1,company=,crowd=0");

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
  server?.kill();
}
process.exit(failed ? 1 : 0);
