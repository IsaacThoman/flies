// Repeated menu tours in one session per profile, including the landscape
// phone where the visible cards put the most pressure on the atlas.
//
//   node apps/web/e2e/atlas-soak.e2e.ts [--url http://localhost:5173/]
//
// Needs the connectome (npm run brain:fetch) and a Playwright Chromium.

import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import type { Page } from "playwright";
import { startServer as startRooms } from "../../server/src/server.ts";
import {
  Fingers, canvasPoint, chromiumPath, contextFor, gameUp, gpuFlags, holdSteady,
  readState, startServer, stopServer, targetOf, waitFor, waitForGameTime, waitWithin,
} from "../../../scripts/play.ts";
import type { Pt } from "../../../scripts/play.ts";
import { SLOTS } from "../src/ui/shell/slots.ts";
import type { SlotId } from "../src/ui/shell/slots.ts";
import type { HomeTileId } from "../src/ui/shell/home.ts";
import type { Game } from "../src/game.ts";
import { LEVELS } from "../src/quality.ts";
import { focusHome, focusRingSlot, revealFlyBookFocus, seedHomeSightings, waitForCameraFocus } from "./shell.ts";

const profiles = [
  { name: "iPhone 15 landscape", input: "touch", device: "iPhone 15", landscape: true, rounds: 8 },
  { name: "TV-sized keyboard", input: "keys", width: 1920, height: 1080, rounds: 5 },
  { name: "Desktop mouse", input: "mouse", width: 1440, height: 900, rounds: 5 },
  { name: "iPhone 15 upright", input: "touch", device: "iPhone 15", rounds: 5 },
  { name: "iPad Pro 11 landscape", input: "touch", device: "iPad Pro 11", landscape: true, rounds: 5 },
] as const;
type Profile = (typeof profiles)[number];

const flyBookPages = ["profile", "needs", "today", "memories", "companions"];
const settingsPages = ["screensaver", "display", "controls", "about"];
const imageGrowthAllowance = 4;
const rewardImages = new Set([
  "notebook-reward:paper",
  "notebook-reward:postmark",
  "notebook-reward:news",
  "notebook-reward:flap-open",
  "notebook-reward:envelope-back",
  "notebook-reward:slip",
  "notebook-reward:envelope-front",
  "notebook-reward:flap-closed",
  "notebook-reward-stamp:stamp:rim",
]);

const atlasState = (page: Page) => page.evaluate(async () => {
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
    visible: visible.length,
    // Placing and drawing happen inside the frame's update, so a card on screen always has its place by now. Game
    // code running after the update may change a card's content: then it is dirty until the next frame draws it.
    undrawn: visible.filter(({ page, draws }) => page < 0 || draws === 0)
      .map(({ name, page, dirty, w, h, scale }) => ({ name, page, dirty, w, h, scale })),
  };
});

async function checkAtlas(page: Page, where: string, expectLabels = true) {
  const state = await atlasState(page);
  const diagnostic = `${where}: ${JSON.stringify(state)}`;
  assert.equal(state.counters.atlasFailed, "0", diagnostic);
  assert.equal(state.counters.atlasLowered, "0", diagnostic);
  // Live counts cover the frames between canvas publications.
  assert.equal(state.live.failed, 0, diagnostic);
  assert.equal(state.live.lowered, 0, diagnostic);
  assert.ok(Number(state.counters.atlasPages) <= 3 && state.live.pages <= 3, diagnostic);
  if (expectLabels) assert.ok(state.visible > 0, diagnostic);
  assert.deepEqual(state.undrawn, [], diagnostic);
  return state;
}

const imageNames = (page: Page) => page.evaluate(() =>
  (globalThis as unknown as { __fly: Game }).__fly.ui.atlas.images.map(({ name }) => name),
);

async function soak(page: Page, profile: Profile) {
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
  const tap = async (id: string) => point(await targetOf(page, `kit:${id}`));
  const activate = (id: string) => keys ? press("Enter") : tap(id);
  const back = async (id: string, to: string) => {
    if (keys) await press("Escape");
    else await tap(id);
    await wait(to);
  };
  const check = (where: string) => checkAtlas(page, where);

  const openTile = async (tile: HomeTileId, to: string) => {
    if (keys) await focusHome(page, tile);
    await activate(tile);
    await wait(to);
    if (tile !== "watch") await check(to);
  };

  const selectSlot = async (slot: SlotId, to: string) => {
    if (keys) await press("ArrowUp");
    else await tap("in-hand");
    await wait("screen=play,ringOpen=true");
    await check(`Ring before ${slot}`);
    if (keys) await focusRingSlot(page, slot);
    if (slot === "camera") {
      if (keys) {
        await press("ArrowUp");
        await waitForCameraFocus(page, "photo");
      } else await tap("slot-camera");
      const photo = await targetOf(page, "kit:camera-photo");
      await check("Ring / Camera kinds");
      if (keys) await press("Enter");
      else await point(photo);
    } else {
      await activate(`slot-${slot}`);
    }
    await wait(`ringOpen=false,${to}`);
    await check(to);
  };

  let first: string[] = [];
  let completed = 0;
  try {
    await waitFor(page, "screen=play,brain=running", 120_000);
    await seedHomeSightings(page);
    for (let round = 1; round <= profile.rounds; round++) {
      if (keys) await press("Escape");
      else await tap("home");
      await wait("screen=home");
      await check("Home");

      await openTile("fly", "screen=fly-book,flyBookPage=profile");
      if (keys) await revealFlyBookFocus(page);
      for (const tab of flyBookPages.slice(1)) {
        if (keys) await press("ArrowRight");
        else await tap(`fly-book-tab:${tab}`);
        await wait(`flyBookPage=${tab}`);
        await check(`Fly book / ${tab}`);
      }
      await back("fly-book-back", "screen=home");

      await openTile("notebook", "screen=notebook,notebookChapter=today");
      if (keys) {
        await press("ArrowRight");
        await wait("notebookFocus=book:chapters:meals");
      }
      await activate("book:chapters:meals");
      await wait("notebookChapter=meals");
      await check("Notebook / meals");
      if (keys) {
        await press("ArrowDown");
        await wait("notebookFocus=book:entry:0");
      }
      await activate("book:entry:0");
      await wait("notebookDetail~^meal:");
      await check("Notebook entry");
      await back("detail:close", "screen=notebook,notebookDetail=");
      await back("notebook:back", "screen=home");

      await openTile("album", "screen=album");
      await back("album:back", "screen=home");
      await openTile("places", "screen=places");
      await back("places:back", "screen=home");
      await openTile("lessons", "screen=lessons");
      await back("back", "screen=home");
      await openTile("visit", "screen=online,onlineView=rooms,rooms~.+");
      await back("back", "screen=home");

      await openTile("settings", "screen=settings");
      let { tab: selected } = await readState(page);
      for (const tab of settingsPages) {
        if (selected !== tab) {
          if (keys) {
            for (let i = settingsPages.indexOf(selected); i !== settingsPages.indexOf(tab);) {
              const dir = Math.sign(settingsPages.indexOf(tab) - i);
              await press(dir > 0 ? "ArrowRight" : "ArrowLeft");
              i += dir;
              await wait(`tab=${settingsPages[i]}`);
            }
          } else await tap(`page:${tab}`);
          await wait(`tab=${tab}`);
          selected = tab;
        }
        await check(`Settings / ${tab}`);
      }
      if (keys) {
        await press("ArrowDown");
        await wait("focus=about");
      }
      await activate("about");
      await wait("screen=about");
      await check("About");
      await back("back", "screen=settings,tab=about");

      if (keys) {
        await press("ArrowDown");
        await wait("focus=about");
        await press("ArrowDown");
        await wait("focus=sync");
      }
      await activate("sync");
      await wait("screen=sync");
      await check("Fly storage");
      await back("back", "screen=settings");
      await back("back", "screen=home");

      if (round === 1) {
        // Home publishes while its returning board is still coming back.
        await waitForGameTime(page, 0.6);
        await openTile("lessons", "screen=lessons,lessonsLocked~.+,lessonsFocus=today");
        await activate("today");
        await wait(keys ? "screen=home,focus=try-0" : "screen=home");
        await check("Home / Today's sightings");
        await activate("try-0");
        await wait("screen=places,placesDetail=kitchen");
        await check("Try / kitchen postcard");
        await back("places:close", "screen=places,placesDetail=");
        // The postcard still consumes taps while it shrinks into the grid.
        if (!keys) await waitForGameTime(page, 0.6);
        await back("places:back", "screen=home");
        if (keys) await focusHome(page, "play");
        await activate("play");
        await wait("screen=play");
        await check("Play from Home footer");
        await back("home", "screen=home");
      }

      await openTile("watch", "screen=play,wallpaper=true");
      await checkAtlas(page, "Watch", false);
      // Wallpaper consumes the first input to wake, with no controls to hit.
      if (keys) await press("Escape");
      else await point([0.5, 0.5]);
      await wait("screen=play,wallpaper=false");
      await check("Play after waking");

      for (const { id } of SLOTS) {
        if (id === "camera") {
          await selectSlot(id, "screen=photo,slot=camera");
          await back("photo-back", "screen=play");
        } else if (id === "build") {
          await selectSlot(id, "screen=play,buildMode=on");
          await back("exit", "screen=play,buildMode=off");
        } else await selectSlot(id, `screen=play,slot=${id}`);
      }
      const last = await check("Play after the tour");
      const names = await imageNames(page);
      // Rewards are built on first use, which can happen in any round. Each
      // part has one card at most, and their sprites use the kit's shared icons.
      const rewards = names.filter((name) => name.startsWith("notebook-reward"));
      assert.ok(rewards.every((name) => rewardImages.has(name)) && rewards.length === new Set(rewards).size,
        `round ${round}: unexpected reward images ${JSON.stringify(rewards)}`);
      if (round === 1) first = names;
      completed = round;
      if (round === profile.rounds) {
        const remaining = new Map<string, number>();
        for (const name of first) remaining.set(name, (remaining.get(name) ?? 0) + 1);
        const added = names.filter((name) => {
          const count = remaining.get(name) ?? 0;
          if (count === 0) return true;
          remaining.set(name, count - 1);
          return false;
        });
        // Allow the first copy of each shared image first used after round one.
        const newShared = new Set(added.filter((name) => !remaining.has(name) && (name.startsWith("icon:") || rewardImages.has(name))));
        const growth = names.length - first.length;
        assert.ok(growth <= newShared.size + imageGrowthAllowance,
          `atlasImages grew from ${first.length} to ${names.length} (added ${JSON.stringify(added)})`);
        const { atlasEvicted, atlasRepacks, atlasBytes } = last.counters;
        console.log(`${profile.name}: ${round} rounds, atlasEvicted=${atlasEvicted}, atlasRepacks=${atlasRepacks}, atlasImages=${first.length}/${names.length}, atlasBytes=${atlasBytes}, new shared images=${newShared.size}, reward images=${rewards.length}`);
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
const served = values.url ? undefined : await startServer();
try {
  const rooms = await startRooms({ port: 0, dataDir: null, log() {} });
  try {
    const url = new URL(values.url ?? served!.url);
    url.searchParams.set("alone", "");
    url.searchParams.set("rooms", `ws://127.0.0.1:${rooms.port}/rooms`);
    const browserServer = await chromium.launchServer({ executablePath: chromiumPath(), args: gpuFlags() });
    console.log(`Atlas soak processes: Vite ${served?.server.pid ?? "external"}, rooms ${process.pid}, Chromium ${browserServer.process().pid}`);
    try {
      const browser = await chromium.connect(browserServer.wsEndpoint());
      for (const profile of profiles) {
        console.log(`Atlas soak on ${profile.name}`);
        const context = await browser.newContext(contextFor({ ...profile, url: url.href, arrival: false }));
        try {
          // Software rendering can use cheaper world graphics at the same atlas density.
          await holdSteady(context, process.env.CI ? LEVELS.length - 1 : 0);
          const page = await context.newPage();
          const errors: string[] = [];
          page.on("pageerror", (error) => errors.push(error.message));
          await page.goto(url.href);
          await gameUp(page, 120_000);
          await soak(page, profile);
          assert.deepEqual(errors, [], `${profile.name} page errors`);
        } finally {
          await context.close();
        }
      }
    } finally {
      await browserServer.kill();
    }
  } finally {
    await rooms.stop();
  }
} finally {
  if (served) await stopServer(served.server);
}
