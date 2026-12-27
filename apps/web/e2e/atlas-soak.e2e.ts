// Keep the same atlas for repeated trips through the whole instrument. The
// short landscape phone has to scroll the plate to reach the last controls.
//
//   node apps/web/e2e/atlas-soak.e2e.ts [--url http://localhost:5173/]
//
// Needs the connectome (npm run brain:fetch) and a Playwright Chromium.

import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { SAFE_AREA_PROPERTY } from "@fly/contracts";
import { chromium } from "playwright";
import type { Page } from "playwright";
import {
  Fingers, canvasPoint, chromiumPath, contextFor, gameUp, gpuFlags, holdSteady,
  readState, startServer, stopServer, targetOf, waitFor, waitForGameTime, waitWithin,
} from "../../../scripts/play.ts";
import type { Pt } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { LEVELS } from "../src/quality.ts";
import { cardLayout } from "../src/why/layout.ts";
import { TOOL } from "../src/why/signals.ts";
import { atlasProfiles } from "./atlas-profiles.ts";
import type { AtlasProfile } from "./atlas-profiles.ts";
import { shelfOrder } from "./places.ts";
import { focusPlate } from "./settings.ts";
import { goToDepth, openShelf, shelfItems, useEdition } from "./shell.ts";

const tools = [
  ["sugar", "feed", "sugar"], ["bitter", "feed", "laced"], ["feather", "feather", "feather"],
  ["air", "blow", "gentle"], ["ball", "swoop", "ball"],
] as const;
const views = ["shelf", "table", "follow", "inside", "brain", "eyes"];
const imageGrowthAllowance = 4;

const atlasState = (page: Page, track = false) => page.evaluate(async (track) => {
  const { ui: { atlas }, canvas } = (globalThis as unknown as { __fly: Game }).__fly;
  // Game code after a frame's update can resize a card, which then takes its new place in the next frame's:
  // read the atlas just after a frame has been drawn, not between whatever ran after it.
  await new Promise((done) => requestAnimationFrame(() => queueMicrotask(() => done(null))));
  // The previous frame's cards may already have been evicted as another screen comes in.
  const visible = atlas.images.filter((image) => image.shown === atlas.frame);
  return {
    counters: Object.fromEntries(Object.entries(canvas.dataset).filter(([key]) => key.startsWith("atlas"))),
    live: { ...atlas.stats, pages: atlas.pages.length },
    scale: atlas.scale,
    frame: atlas.frame,
    draws: atlas.draws,
    paints: track ? atlas.images.map(({ name, page, draws }) => ({ name, page, draws })) : [],
    published: {
      draws: Number(canvas.dataset.uiDraws),
      uploads: Number(canvas.dataset.uiUploads) + Number(canvas.dataset.uiPages),
    },
    visible: visible.length,
    // Placing and drawing happen inside the frame's update, so a card on screen always has its place by now. Game
    // code running after the update may change a card's content: then it is dirty until the next frame draws it.
    undrawn: visible.filter(({ page, draws }) => page < 0 || draws === 0)
      .map(({ name, page, dirty, w, h, scale }) => ({ name, page, dirty, w, h, scale })),
  };
}, track);

async function checkAtlas(page: Page, where: string, mode: "still" | "moving" | "hidden" = "still") {
  const state = await atlasState(page, mode === "moving");
  const diagnostic = `${where}: ${JSON.stringify({ ...state, paints: undefined })}`;
  assert.equal(state.counters.atlasFailed, "0", diagnostic);
  assert.equal(state.counters.atlasLowered, "0", diagnostic);
  // Live counts cover the frames between canvas publications.
  assert.equal(state.live.failed, 0, diagnostic);
  assert.equal(state.live.lowered, 0, diagnostic);
  assert.ok(Number(state.counters.atlasPages) <= 3 && state.live.pages <= 3, diagnostic);
  if (mode === "hidden") assert.equal(state.visible, 0, diagnostic);
  else assert.ok(state.visible > 0, diagnostic);
  assert.deepEqual(state.undrawn, [], diagnostic);
  return state;
}

const imageNames = (page: Page) => page.evaluate(() =>
  (globalThis as unknown as { __fly: Game }).__fly.ui.atlas.images.map(({ name }) => name),
);

/** A new event can reveal a glyph the Shelf evicted. Moving a mark never repaints one already on the page. */
async function checkAnimation(page: Page, where: string, seconds: number) {
  const before = await checkAtlas(page, where, "moving");
  await waitForGameTime(page, seconds);
  const after = await checkAtlas(page, where, "moving");
  assert.ok(after.frame > before.frame, `${where} kept drawing`);
  assert.equal(after.paints.length, before.paints.length, `${where} allocated no atlas images`);
  let glyphs = 0;
  for (const [i, { name, draws }] of after.paints.entries()) {
    const prior = before.paints[i];
    if (draws === prior.draws) continue;
    assert.ok((prior.page < 0 || prior.draws === 0) && draws === prior.draws + 1,
      `${where} repainted ${name} ${draws - prior.draws} times from page ${prior.page}`);
    assert.match(name, /^(trace:|tray:glyph:|fader:|rewind:digit:)/);
    glyphs++;
  }
  assert.equal(after.draws - before.draws, glyphs, `only missing glyphs painted during ${where}`);
  // Rectangles and full pages are published together with their paint count.
  assert.ok(after.published.uploads - before.published.uploads <= after.published.draws - before.published.draws,
    `extra atlas uploads during ${where}`);
}

async function liveTrace(page: Page) {
  await page.waitForFunction((air) => {
    const { hands, trace } = (globalThis as unknown as { __fly: Game }).__fly;
    const mark = trace.events.input;
    return hands.blowing && trace.visibleIn > 0 && mark?.open && mark.input === air;
  }, TOOL.air);
  await checkAnimation(page, "live Trace", 1.25);
  const speed = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.hands.puffSpeed);
  assert.equal(speed, 1300, "Air reaches full strength while held");
}

async function soak(page: Page, profile: AtlasProfile) {
  const keys = profile.input === "keys";
  const fingers = profile.input === "touch" ? await Fingers.on(page) : undefined;
  const press = (key: string) => page.keyboard.press(key);
  const wait = (spec: string) => waitWithin(page, spec, 8);
  const point = async (at: Pt) => {
    if (fingers) {
      // Input processes both edges of a quick tap even when they share a frame.
      await fingers.hold(at, async () => {});
    } else {
      const p = await canvasPoint(page, at);
      await page.mouse.click(p.x, p.y);
    }
  };
  const tap = async (kind: string, index?: number) => point(await targetOf(page, kind, index));
  // Learned smells lengthen the plate while the fly lives. A short phone
  // can need more than one swipe to see the links below the new readings.
  const tapShelf = async (id: string) => {
    if (fingers) for (let swipes = 0; ; swipes++) {
      const direction = await page.evaluate((id) => {
        const { panel, surface } = (globalThis as unknown as { __fly: Game }).__fly.screens.shelf;
        const { y, h } = surface.widgets.get(id)!.bounds({ x: 0, y: 0, w: 0, h: 0 });
        return y < panel.root.y ? -1 : y + h > panel.root.y + panel.root.h ? 1 : 0;
      }, id);
      if (!direction) break;
      assert.ok(swipes < 4, `could not scroll to ${id}`);
      const high: Pt = [0.7, 0.22], low: Pt = [0.7, 0.74];
      await fingers.drag(direction > 0 ? low : high, direction > 0 ? high : low, 0, 4);
      await waitForGameTime(page, 0.05);
    }
    await tap(`kit:${id}`);
  };
  const blow = async () => {
    // Aim clear of the Tray, the Fader and the tablet's anatomy drawing.
    const at: Pt = [0.42, 0.45];
    if (fingers) return fingers.hold(at, () => liveTrace(page));
    if (keys) await page.keyboard.down("Enter");
    else {
      const p = await canvasPoint(page, at);
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
    }
    try {
      await liveTrace(page);
    } finally {
      if (keys) await page.keyboard.up("Enter");
      else await page.mouse.up();
    }
  };
  const depth = async (stop: 1 | 2 | 3 | 4 | 5) => {
    if (keys) await goToDepth(page, stop);
    else await tap("depth", stop);
    await wait(`screen=play,depth=${stop.toFixed(2)},view=${views[stop]},controls=true`);
    await checkAtlas(page, views[stop]);
  };

  let first: string[] = [];
  let completed = 0;
  try {
    await waitFor(page, `screen=play,brain=running,edition=${profile.edition},place=lab,slot=sugar`, 120_000);
    for (let round = 1; round <= profile.rounds; round++) {
      // One complete turn of the remote, or one tap on each cap.
      for (const i of [1, 2, 3, 4, 0]) {
        const [slot, tool, variant] = tools[i];
        if (keys) await press("ArrowRight");
        else await tap("tray", i);
        await wait(`screen=play,controls=true,slot=${slot},tool=${tool},variant=${variant}`);
        await checkAtlas(page, slot);
        if (slot === "air") await blow();
      }

      if (keys) await press("Space");
      else await tap("trace");
      await wait("screen=play,rewind=true,whyPlaying=true");
      await checkAnimation(page, "Rewind", 0.6);
      if (keys) await press("Space");
      else {
        const frame = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.shape);
        const { bounds, close } = cardLayout(frame);
        await point([(bounds.x + close.x + close.w / 2) / frame.design.width, (bounds.y + close.y + close.h / 2) / frame.design.height]);
      }
      await wait("screen=play,rewind=false,controls=true");

      for (const stop of [1, 2, 3, 4, 5] as const) await depth(stop);
      if (keys) await openShelf(page);
      else await tap("depth", 0);
      await wait("screen=shelf,atRoot=true");
      await checkAtlas(page, "Shelf");
      const items = await shelfItems(page);
      const places = items.filter((item) => item.id.startsWith("place:")).map((item) => item.id);
      const worlds = profile.edition === "full" ? shelfOrder : ["lab"];
      assert.deepEqual(places, worlds.map((place) => "place:" + place));
      for (const link of ["about", "sync"] as const) {
        if (keys) {
          await focusPlate(page, link);
          await press("Enter");
        } else await tapShelf(link);
        await wait(`screen=${link},atRoot=false`);
        await checkAtlas(page, link);
        if (keys) await press("Escape");
        else await tap("kit:back");
        await wait("screen=shelf,atRoot=true");
        await checkAtlas(page, `Shelf after ${link}`);
      }
      if (keys) await press("Space");
      else await tapShelf("place:lab");
      await wait("screen=play,view=follow,depth=2.00,atRoot=false");
      await checkAtlas(page, "Fly after the Shelf");

      // Watching now starts from idleness. Enter it directly to exercise
      // repeated hide/wake cycles without waiting out the delay each round.
      await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.watch());
      await wait("screen=play,wallpaper=true,controls=false");
      await waitForGameTime(page, 0.5);
      await checkAtlas(page, "Watch", "hidden");
      if (keys) await press("Escape");
      else await point([0.5, 0.5]);
      await wait("screen=play,wallpaper=false,controls=true,slot=sugar,food=0");
      const last = await checkAtlas(page, "Play after waking");
      if (round === 1) first = await imageNames(page);
      completed = round;
      if (round === profile.rounds) {
        const names = await imageNames(page);
        const remaining = new Map<string, number>();
        for (const name of first) remaining.set(name, (remaining.get(name) ?? 0) + 1);
        const added = names.filter((name) => {
          const count = remaining.get(name) ?? 0;
          if (count === 0) return true;
          remaining.set(name, count - 1);
          return false;
        });
        const newShared = new Set(added.filter((name) => !remaining.has(name) && name.startsWith("icon:")));
        const growth = names.length - first.length;
        assert.ok(growth <= newShared.size + imageGrowthAllowance,
          `atlasImages grew from ${first.length} to ${names.length} (added ${JSON.stringify(added)})`);
        const { atlasEvicted, atlasRepacks, atlasBytes } = last.counters;
        console.log(`${profile.name}: ${round} rounds, atlasEvicted=${atlasEvicted}, atlasRepacks=${atlasRepacks}, atlasImages=${first.length}/${names.length}, atlasBytes=${atlasBytes}, new shared images=${newShared.size}`);
      }
    }
  } catch (error) {
    console.error(`${profile.name}: failed after ${completed}/${profile.rounds} rounds`);
    console.error("canvas state", await readState(page));
    console.error("atlas state", await atlasState(page));
    throw error;
  }
}

const { values } = parseArgs({ options: { url: { type: "string" } } });
const selected = process.env.FLIES_ATLAS_PROFILE;
const profiles = selected ? atlasProfiles.filter(({ id }) => id === selected) : atlasProfiles;
assert.ok(profiles.length, `unknown atlas profile: ${selected}`);
const served = values.url ? undefined : await startServer();
try {
  const url = values.url ?? served!.url;
  const browserServer = await chromium.launchServer({ executablePath: chromiumPath(), args: gpuFlags() });
  console.log(`Atlas soak processes: Vite ${served?.server.pid ?? "external"}, Chromium ${browserServer.process().pid}`);
  try {
    const browser = await chromium.connect(browserServer.wsEndpoint());
    for (const profile of profiles) {
      console.log(`Atlas soak on ${profile.name}`);
      const began = performance.now();
      const { edition, ...screen } = profile;
      const context = await browser.newContext(contextFor({ ...screen, url }));
      try {
        // Keep the atlas at the device's density while making the background cheap.
        await holdSteady(context, LEVELS.length - 1);
        if (edition === "full") await useEdition(context, edition);
        await context.addInitScript(({ property, insets }) => {
          Object.defineProperty(window, property, { value: insets });
        }, { property: SAFE_AREA_PROPERTY, insets: profile.insets });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(url);
        await gameUp(page);
        await soak(page, profile);
        assert.deepEqual(errors, [], `${profile.name} page errors`);
        console.log(`${profile.name}: ${((performance.now() - began) / 1_000).toFixed(1)} s`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browserServer.kill();
  }
} finally {
  if (served) await stopServer(served.server);
}
