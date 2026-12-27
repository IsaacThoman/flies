// A full shelf and a real brain in Chromium. Keep the first TV frame and wake
// gestures under a manual clock, then play with the remote and check what the
// body sent, what its brain answered and what it actually did.
//
//   node apps/web/e2e/play.e2e.ts [--url http://localhost:5173/]

import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import type { Browser, Page } from "playwright";
import { REMOTE_SWIPE_CODE } from "@fly/contracts";
import {
  contextFor, gameUp, holdSteady, openGame, readState, screenOf, startServer, stopServer,
  swipe, targetOf, waitFor, waitForGameTime, waitWithin,
} from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { IDLE_SECONDS } from "../src/instrument.ts";
import { feedSugar, offerings, refuseBitterSugar } from "./feeding.ts";
import { shelfOrder, travelToPlace } from "./places.ts";
import { chooseFlies, companyAwake, companyOf, disableScreensaver, feedWeather, focusPlate } from "./settings.ts";
import { clickKit, goToDepth, openShelf, pickTool, shelfItems, useEdition } from "./shell.ts";
import { watchSwoop } from "./swoop.ts";

const MAX_CALLS = 150;
const MAX_TRIANGLES = 500_000;
const { values } = parseArgs({ options: { url: { type: "string" } } });
const served = values.url ? null : await startServer();
const url = values.url ?? served!.url;
const errors: string[] = [];
const step = (name: string) => console.log(`· ${name}`);

async function beforeFirstFrame(browser: Browser, device?: string) {
  const startup = await browser.newPage(contextFor({ url, device }));
  startup.on("pageerror", (error) => errors.push(error.message));
  await startup.addInitScript((tv) => {
    // The TV has a remote and no screen pointers. Keep the browser's real worker brain.
    if (tv) Object.assign(globalThis, { __native: {} });
    let next: FrameRequestCallback;
    window.requestAnimationFrame = (callback) => { next = callback; return 1; };
    (globalThis as unknown as { __drawFrame: () => void }).__drawFrame = () => next(performance.now());
  }, !device);
  await startup.goto(url);
  await startup.waitForFunction(() => !!(globalThis as unknown as { __fly?: unknown }).__fly, null, { polling: 100 });
  return startup;
}

async function firstTouch(browser: Browser) {
  step("a tap on the first picture uses the opening camera, once");
  const startup = await beforeFirstFrame(browser, "iPhone 13");
  try {
    await startup.touchscreen.tap(205, 333);
    const drops = await startup.evaluate(() => {
      const { __fly: game, __drawFrame: draw } = globalThis as unknown as { __fly: Game; __drawFrame: () => void };
      draw();
      const falling = game.hands.falling.map(drop => drop.kind);
      draw();
      const landed = game.life.pantry.foods.filter(food => food.kind === "sugar").length;
      return { falling, remaining: game.hands.falling.length + landed };
    });
    assert.deepEqual(drops, { falling: ["sugar"], remaining: 1 });
  } finally {
    await startup.close();
  }
}

async function firstFrameAndWake(browser: Browser, page: Page) {
  step("the first drawn frame lifts the native splash, once");
  assert.equal((await readState(page)).ready, "true", "the first published game state is ready");
  const startup = await beforeFirstFrame(browser);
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
    // A key can land while a cold device is compiling its first frame.
    // Don't lose the press, or treat its release as a second use.
    game.remote.button("select", true, false, "remote");
    draw();
    renderer.render = render;
    const after = canvas.dataset.ready;
    const playable = !game.loading && game.screen === "play" && game.panel.root.visible && game.stage.veil === 0;
    const falling = game.hands.falling.map(drop => drop.kind);
    game.remote.button("select", false, false, "remote");
    await Promise.resolve();
    draw();
    await Promise.resolve();
    observer.disconnect();
    const landed = game.life.pantry.foods.filter(food => food.kind === "sugar").length;
    return { before, after, renders, early, writes, playable, falling, remaining: game.hands.falling.length + landed };
  });
  assert.equal(firstFrame.before, undefined, "not ready before drawing");
  assert.ok(firstFrame.renders > 0 && !firstFrame.early, "not ready until rendering finishes");
  assert.equal(firstFrame.after, "true", "ready immediately after the first frame");
  assert.equal(firstFrame.writes, 1, "readiness is only published once");
  assert.ok(firstFrame.playable, "the first drawn frame is usable without an opening hold");
  assert.deepEqual(firstFrame.falling, ["sugar"], "a queued Select drops one grain");
  assert.equal(firstFrame.remaining, 1);
  step("a meal delays watching, then waking restarts the entire countdown");
  await startup.waitForFunction(() => (globalThis as unknown as { __fly: Game }).__fly.brain.status === "running", null, { polling: 100, timeout: 120_000 });
  const wake = await startup.evaluate(({ idle, swipeCode }) => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    let now = performance.now();
    const clock = Object.getOwnPropertyDescriptor(performance, "now");
    Object.defineProperty(performance, "now", { configurable: true, value: () => now });
    // A canvas publication every 200 ms cannot distinguish the two sides of a deadline.
    const draw = (ms: number) => { now += ms; game.frame(0.1, now); return game.wallpaper; };
    const key = (key: string, type: "keydown" | "keyup", code = key, repeat = false) =>
      window.dispatchEvent(new KeyboardEvent(type, { key, code, repeat }));
    const press = (name: string) => { key(name, "keydown"); key(name, "keyup"); };
    try {
      game.frame(2, now);
      game.settings.wallpaperAfter = 2;
      press("ArrowRight");
      draw(0);
      game.life.eating = true;
      const eating = draw(2001);
      game.life.eating = false;
      const watching = draw(1);
      press("ArrowRight");
      const awake = draw(0);
      const variant = game.hands.variant.id;
      const before = draw(1999);
      const after = draw(2);
      press("Escape");
      draw(0);
      const screen = game.screen;
      game.settings.wallpaperAfter = 0;
      draw(idle - 1);
      const visible = game.controlsVisible;
      draw(2);
      const hidden = !game.controlsVisible && !game.wallpaper;
      press("ArrowRight");
      draw(0);
      const first = game.hands.variant.id;
      press("ArrowRight");
      draw(1);
      const second = game.hands.variant.id;

      // A centre press can span many frames. A wake must spend the whole hold.
      press("ArrowRight");
      draw(1);
      draw(idle + 1);
      const airHidden = !game.controlsVisible;
      key("Enter", "keydown");
      draw(0);
      const onWake = game.hands.puffSpeed;
      draw(350);
      const held = game.hands.puffSpeed;
      key("Enter", "keyup");
      draw(1);
      key("Enter", "keydown");
      draw(1);
      const again = game.hands.blowing;
      key("Enter", "keyup");
      draw(1);
      const released = !game.hands.blowing;

      // The host can recognise a swipe as the ring button under the thumb
      // goes down. Its keyup mustn't release that physical button or eat its repeat.
      const mixed: string[] = [];
      for (const direction of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) {
        key(direction, "keydown");
        key(direction, "keydown", swipeCode);
        key(direction, "keyup", swipeCode);
        draw(16);
        mixed.push(`${game.hands.variant.id} ${game.depth.target}`);
        key(direction, "keydown", direction, true);
        key(direction, "keyup");
        draw(120);
        mixed.push(`${game.hands.variant.id} ${game.depth.target}`);
      }
      return { eating, watching, awake, variant, before, after, screen, visible, hidden, first, second,
        airHidden, onWake, held, again, released, mixed };
    } finally {
      if (clock) Object.defineProperty(performance, "now", clock);
      else Reflect.deleteProperty(performance, "now");
    }
  }, { idle: IDLE_SECONDS * 1000, swipeCode: REMOTE_SWIPE_CODE });
  assert.deepEqual(wake, {
    eating: false, watching: true, awake: false, variant: "laced", before: false, after: true, screen: "play",
    visible: true, hidden: true, first: "laced", second: "feather", airHidden: true,
    onWake: 0, held: 0, again: true, released: true,
    mixed: ["feather 2", "laced 2", "feather 2", "gentle 2", "gentle 3", "gentle 4", "gentle 3", "gentle 2"],
  });
  await startup.close();
}

async function companions(page: Page) {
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
  await page.reload({ waitUntil: "commit" });
  await disableScreensaver(page);
  await waitFor(page, "brain=running,screen=play", 120_000);
  await companyAwake(page, 3);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("flies.settings")!).flies), 3);
  await chooseFlies(page, 1);
  await waitFor(page, "flies=1,company=,crowd=0");
}

async function play(page: Page) {
  const press = async (key: string, expect: string) => {
    await page.keyboard.press(key);
    return waitWithin(page, expect, 8);
  };
  const swipeKey = (key: string) => page.evaluate(([key, code]) => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key, code }));
    window.dispatchEvent(new KeyboardEvent("keyup", { key, code }));
  }, [key, REMOTE_SWIPE_CODE]);

  step("Play begins at Fly with Sugar in hand, one brain and no focus");
  const ready = await waitFor(page, "brain=running,screen=play,place=lab,view=follow,depth=2.00,slot=sugar", 120_000);
  assert.deepEqual([ready.neurons, ready.flies, ready.atRoot, ready.focus, ready.rewind], ["166700", "1", "false", "", "false"]);
  assert.equal(ready.outside, "none");
  await waitFor(page, "eyes=brain,eyesUpdates>0,xray<0.05");

  const camera = () => page.evaluate(() => {
    const { director } = (globalThis as unknown as { __fly: Game }).__fly;
    return { watch: director.wallpaper, yaw: director.yaw, pitch: director.pitch };
  });
  const orbit = await camera();
  step("a swipe steps shelf focus once, without selecting the world");
  await openShelf(page);
  await waitFor(page, "screen=shelf,atRoot=true,focus=place:lab");
  assert.deepEqual((await shelfItems(page)).filter((item) => item.id.startsWith("place:")).map((item) => item.id),
    shelfOrder.map((id) => `place:${id}`));
  await swipeKey("ArrowRight");
  await waitWithin(page, "focus=place:picnic,place=lab,moving=", 8);
  await swipeKey("ArrowLeft");
  await waitWithin(page, "focus=place:lab", 8);

  step("the shelf opens the licence reader and returns focus on Back");
  await focusPlate(page, "about");
  await press("Enter", "screen=about,atRoot=false");
  await press("Enter", "screen=about,acknowledgement=0,aboutScroll=0");
  await press("ArrowDown", "aboutScroll>0");
  await press("ArrowRight", "acknowledgement=1,aboutScroll=0");
  await press("Escape", "screen=about,acknowledgement=");
  await press("ArrowDown", "aboutScroll>0");
  assert.deepEqual(await camera(), orbit, "opening the Shelf and reading About leaves the user's camera in place");
  await press("Escape", "screen=shelf,focus=about,atRoot=true");

  step("the followed fly can be exported through Transfer fly");
  await focusPlate(page, "sync");
  await press("Enter", "screen=sync,atRoot=false");
  await clickKit(page, "transfer-make");
  await targetOf(page, "kit:transfer-file");
  await press("Escape", "screen=shelf,focus=sync");

  step("midday light and clear weather isolate taste and the dark ball against a bright table");
  await focusPlate(page, "light");
  for (let i = 0; i <= 12; i++) await page.keyboard.press("ArrowRight");
  await waitWithin(page, "screen=shelf,hours=12.00,time=noon", 8);
  await feedWeather(page, "clear");
  await press("Space", "screen=play,controls=true,weatherFrom=outside,weather=clear,atRoot=false");
  await waitForGameTime(page, 3);
  await waitWithin(page, "mode~standing|walking", 60);

  step("left and right pick all five Tray keys directly, without using them");
  const empty = await offerings(page);
  for (const slot of ["bitter", "feather", "air", "ball", "sugar"]) {
    await press("ArrowRight", `screen=play,slot=${slot},depth=2.00,focus=`);
  }
  await press("ArrowLeft", "slot=ball");
  await press("ArrowRight", "slot=sugar");
  assert.deepEqual(await offerings(page), empty);
  assert.equal(await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.hands.ball.active), false);

  step("Swipe moves only the hand in play, including a slow swipe followed by a physical direction");
  const yaw = (await readState(page)).yaw;
  for (const key of ["ArrowRight", "ArrowUp", "ArrowLeft", "ArrowDown"]) {
    await swipeKey(key);
    await waitForGameTime(page, 0.35);
    const state = await readState(page);
    assert.deepEqual([state.slot, state.depth, state.screen], ["sugar", "2.00", "play"]);
  }
  // The fly can walk or turn while moving the thumb. Start with a fixed
  // table point near the centre of a stationary overhead picture.
  await page.evaluate(() => {
    const { director, hands, life } = (globalThis as unknown as { __fly: Game }).__fly;
    const { x, z, y = 0 } = life.world.place.start;
    director.pinned = { eye: { x, y: y + 30, z }, target: { x, y, z: z - 0.1 } };
    hands.movePointer({ x, y, z }, { x: 0, y: 1, z: 0 });
  });
  try {
    await waitForGameTime(page, 0.2);
    const [x, y] = await screenOf(page, "hand");
    await swipe(page, [-0.2, -0.2], [0.2, 0.2], 20);
    const [right, up] = await screenOf(page, "hand");
    assert.ok(right > x + 0.1 && up < y - 0.1, `thumb moved the hand from ${[x, y]} to ${[right, up]}`);
    await press("ArrowRight", "slot=bitter,view=follow");
    assert.equal((await readState(page)).yaw, yaw, "a thumb slide leaves the camera alone");
  } finally {
    await page.evaluate(() => { (globalThis as unknown as { __fly: Game }).__fly.director.pinned = null; });
  }

  step("Sugar reaches the taste senses and the brain produces a feed command");
  await pickTool(page, "sugar");
  await feedSugar(page, () => page.keyboard.press("Enter"));

  step("Bitter reaches both tastes and the fly leaves it");
  await pickTool(page, "bitter");
  await refuseBitterSugar(page, () => page.keyboard.press("Enter"));

  step("a real Ball dive reaches its eyes and can evoke a jump");
  await pickTool(page, "ball");
  let tookOff = false;
  for (let throws = 1; throws <= 16 && !tookOff; throws++) {
    await waitWithin(page, "mode~standing|walking,eyes=brain", 60);
    const result = await watchSwoop(page);
    tookOff = result.tookOff;
    console.log(`  throw ${throws}: ${result.pictures} pictures during the dive, looming detectors ${result.left.toFixed(1)}/${result.right.toFixed(1)} Hz (left/right), DNp01 ${result.giantFiber.toFixed(1)} Hz, escape ${result.escape.toFixed(3)}, ${tookOff ? "took off" : "stayed"}`);
  }
  assert.ok(tookOff, "the fly never took off in sixteen throws");

  step("Space opens rewind, keeps the brain alive and returns to the same hand and depth");
  await press("Space", "screen=play,rewind=true,view=why,slot=ball,atRoot=false");
  const lived = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.life.time);
  await waitForGameTime(page, 0.5);
  assert.ok(await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.life.time) > lived + 0.4);
  await press("Space", "rewind=false,view=follow,slot=ball,depth=2.00");
  await waitWithin(page, "mode~standing|walking", 60);

  step("a face stroke inside lights the bristle regions while the tool stays in hand");
  await pickTool(page, "feather");
  await goToDepth(page, 3);
  await waitWithin(page, "slot=feather,pointer=following,xray>0.9", 8);
  await page.keyboard.down("Enter");
  try {
    const stroked = await waitWithin(page, "touch>0.9,touched~FrontLeft 1.00.*FrontRight 1.00", 10);
    assert.match(stroked.touched, /FrontLeft 1\.00.*FrontRight 1\.00/);
    const inside = await waitWithin(page, "glow~head-bristles|bristles", 10);
    console.log(`  glowing while stroked: ${inside.glow.split(" ").slice(0, 4).join(" ")}`);
  } finally {
    await page.keyboard.up("Enter");
  }
  await press("Space", "rewind=true,view=why");
  await press("Escape", "rewind=false,view=inside,depth=3.00,slot=feather");
  await press("Escape", "screen=play,view=follow,depth=2.00,xray<0.05,slot=feather");

  step("Back leaves Eyes for Fly, then Shelf, including a reversal mid-move");
  await goToDepth(page, 4);
  await waitFor(page, "eyes=brain,view=eyes,slot=feather");
  await press("Escape", "view=follow,depth=2.00,xray<0.05,atRoot=false");
  await press("Escape", "screen=shelf,atRoot=true");
  await press("Space", "screen=play,depth=2.00");
  // Deliver these in one frame so the first Back sees an in-flight target.
  const burst = (keys: string[]) => page.evaluate((keys) => {
    for (const key of keys) {
      window.dispatchEvent(new KeyboardEvent("keydown", { key }));
      window.dispatchEvent(new KeyboardEvent("keyup", { key }));
    }
  }, keys);
  await burst(["ArrowUp", "Escape"]);
  await waitForGameTime(page, 0.6);
  await waitWithin(page, "screen=play,depth=2.00,view=follow", 3);
  await burst(["ArrowUp", "ArrowUp", "Escape", "Escape"]);
  await waitWithin(page, "screen=shelf,atRoot=true", 8);
  await press("Space", "screen=play,depth=2.00");
  await goToDepth(page, 1);
  await press("Escape", "screen=shelf,atRoot=true");
  await press("Space", "screen=play,view=follow,slot=feather");
  await goToDepth(page, 1);
  await press("ArrowDown", "screen=shelf,atRoot=true");
  await press("Enter", "screen=play,view=follow,depth=2.00,atRoot=false");

  step("Watch clears the screen and spends the waking key");
  await pickTool(page, "ball");
  await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.watch());
  await waitFor(page, "wallpaper=true,controls=false,rewind=false,atRoot=false,eyesView=hidden");
  await waitForGameTime(page, 1.5);
  await press("ArrowRight", "wallpaper=false,screen=play,controls=true,slot=ball");
  const totals = await page.evaluate(() => {
    const { tally, life } = (globalThis as unknown as { __fly: Game }).__fly;
    return { day: [tally.day.meals, tally.day.takeOffs], lived: [life.meals, life.takeOffs] };
  });
  assert.deepEqual(totals.day, totals.lived, "meals and jumps in this fresh day are counted exactly once");

  step("the four full-edition worlds each keep to budget and leave the previous place's tracks behind");
  for (const place of [...shelfOrder.slice(1), shelfOrder[0]]) {
    const arrived = await travelToPlace(page, place);
    assert.equal(arrived.prints, "0", "prints stay where they were made");
    assert.equal(arrived.food, "0", "a new world gets its own pantry");
    const living = await waitWithin(page, "mode~standing|walking,calls>0", 60);
    assert.ok(Number(living.calls) < MAX_CALLS, `${place}: ${living.calls} draws`);
    assert.ok(Number(living.triangles) < MAX_TRIANGLES, `${place}: ${living.triangles} triangles`);
  }

  step("the host can report mist and a stale report gives way to the forecast");
  await feedWeather(page, "mist", 60_000);
  await waitFor(page, "outside=fed,weatherFrom=outside,weather=mist,outsideAge<120");
  await feedWeather(page, "mist", 3 * 3_600_000);
  await waitFor(page, "weatherFrom=forecast");
  await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.outside.feed(null));
  await waitFor(page, "outside=none,outsideAge=");

  step("a fresh launch remembers light and pace, opens on Fly and puts Sugar in hand");
  await openShelf(page);
  await focusPlate(page, "pace");
  await press("ArrowRight", "screen=shelf,rhythm~pace natural");
  await press("Space", "screen=play");
  await pickTool(page, "air");
  await goToDepth(page, 3);
  await page.reload({ waitUntil: "commit" });
  await gameUp(page, 120_000);
  await waitFor(page, "screen=play,brain=running,place=lab,view=follow,depth=2.00,slot=sugar,variant=sugar,tool=feed,hours=12.00,weatherFrom=forecast,rhythm~pace natural", 120_000);
}

let opened: Awaited<ReturnType<typeof openGame>> | undefined;
let watch: ReturnType<typeof setInterval> | undefined;
try {
  opened = await openGame({ url, steady: true, edition: "full" }, undefined, errors);
  const { browser } = opened;
  let page = opened.page;
  let maxCalls = 0;
  let maxTriangles = 0;
  watch = setInterval(() => {
    readState(page).then((s) => {
      maxCalls = Math.max(maxCalls, Number(s.calls) || 0);
      maxTriangles = Math.max(maxTriangles, Number(s.triangles) || 0);
    }, () => {});
  }, 100);
  await firstTouch(browser);
  await firstFrameAndWake(browser, page);
  await play(page);

  step("the rooms harness still lives three separate brains, each with its own eyes, commands and intent");
  await page.close();
  const context = await browser.newContext(contextFor({ url }));
  await holdSteady(context);
  await useEdition(context, "rooms");
  page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.goto(url);
  await waitFor(page, "brain=running,screen=play", 120_000);
  await companions(page);

  step(`the frame's budget: at most ${maxCalls} draws and ${maxTriangles.toLocaleString("en-US")} triangles`);
  assert.ok(maxCalls > 0 && maxCalls < MAX_CALLS, `${maxCalls} draws`);
  assert.ok(maxTriangles > 0 && maxTriangles < MAX_TRIANGLES, `${maxTriangles} triangles`);
  assert.deepEqual(errors, [], "page errors");
  console.log("passed");
} finally {
  clearInterval(watch);
  await opened?.browser.close();
  if (served) await stopServer(served.server);
}
