// The browser's native-safe-area contract with a 1080p viewport and keyboard remote.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { SAFE_AREA_PROPERTY } from "@fly/contracts";
import { chromium } from "playwright";
import type { Page } from "playwright";
import { startServer as startRooms } from "../../server/src/server.ts";
import {
  chromiumPath, contextFor, gameUp, gpuFlags, holdSteady, readState, startServer,
  stopServer, waitFor, waitForGameTime,
} from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { safeRect } from "../src/ui/layout.ts";
import type { HomeTileId } from "../src/ui/shell/home.ts";
import { SLOTS } from "../src/ui/shell/slots.ts";
import type { SlotId } from "../src/ui/shell/slots.ts";
import { outsideSafe, quadOverflows } from "../tests/tv-safe-bounds.ts";
import { pickCameraKind } from "./shell.ts";

const viewport = { width: 1920, height: 1080 };
const insets = { top: 60, right: 80, bottom: 60, left: 80 };
const homeOrder: readonly HomeTileId[] = ["fly", "notebook", "album", "places", "lessons", "visit", "watch", "settings"];

async function tour(page: Page) {
  const failures: string[] = [];
  const press = (key: string) => page.keyboard.press(key);
  const wait = (spec: string) => waitFor(page, spec, 10_000);
  const back = async (spec: string) => {
    await press("Escape");
    await wait(spec);
  };
  const check = async (screen: string, lenses = false) => {
    // Navigation can publish its new screen while the old one is still fading out.
    await waitForGameTime(page, 0.9);
    const { frame, quads, corners } = await page.evaluate((lenses) => {
      const { shape, ui, inset, nerves, statsPanel } = (globalThis as unknown as { __fly: Game }).__fly;
      const corners = lenses
        ? [inset, nerves, statsPanel].map((panel) => {
          const { corner, slot, alpha } = panel.placement;
          return { name: panel.constructor.name, alpha, ...panel.at(corner, slot) };
        }) : [];
      return {
        frame: shape,
        quads: ui.quads.map(({ kind, culled, wOpacity, wa, wb, wc, wd, wx, wy, w, h, cx0, cy0, cx1, cy1 }, i) => {
          const q = ui.quads[i];
          const name = q === ui.legacy ? "legacy overlay" : "image" in q
            ? (q.image as { name: string }).name : `${q.constructor.name} in ${q.parent?.constructor.name}`;
          return { name, kind, culled, wOpacity, wa, wb, wc, wd, wx, wy, w, h, cx0, cy0, cx1, cy1 };
        }),
        corners,
      };
    }, lenses);
    assert.ok(Math.abs(frame.design.width * frame.unit - viewport.width) < 0.01, `${screen}: viewport width`);
    assert.ok(Math.abs(frame.design.height * frame.unit - viewport.height) < 0.01, `${screen}: viewport height`);
    for (const [side, inset] of Object.entries(frame.safe)) {
      assert.ok(Math.abs(inset * frame.unit - insets[side as keyof typeof insets]) < 0.01, `${screen}: ${side} inset`);
    }
    const results = quadOverflows(quads, frame);
    const area = JSON.stringify(safeRect(frame));
    assert.ok(results.checked > 0, `${screen} should have visible quads`);
    for (const { name, rect } of results.failures) failures.push(`${screen} / ${name} ${JSON.stringify(rect)} outside ${area}`);
    for (const { name, alpha, x, y, width: w, height: h } of corners) {
      assert.ok(alpha >= 0.05, `${screen} / ${name} should be visible`);
      if (outsideSafe({ x, y, w, h }, frame)) failures.push(`${screen} / ${name} ${JSON.stringify({ x, y, w, h })} outside ${area}`);
    }
    console.log(`${screen}: ${results.checked} quads`);
  };
  const openTile = async (tile: HomeTileId, spec: string) => {
    let { focus } = await wait("screen=home,ring=true");
    const wanted = homeOrder.indexOf(tile);
    for (let step = 0; step < homeOrder.length && focus !== tile; step++) {
      const from = homeOrder.indexOf(focus as HomeTileId);
      assert.ok(from >= 0, `Home focus ${focus}`);
      await press(from < 4 && wanted >= 4 ? "ArrowDown" : from >= 4 && wanted < 4 ? "ArrowUp"
        : from < wanted ? "ArrowRight" : "ArrowLeft");
      ({ focus } = await wait(`focus~^(?!${focus}$).+`));
    }
    assert.equal(focus, tile);
    await press("Enter");
    await wait(spec);
  };

  const openSlot = async (slot: SlotId, spec: string) => {
    await press("ArrowUp");
    const { focus } = await wait("screen=play,ringOpen=true");
    await check(`Tool ring / ${slot}`);
    const from = SLOTS.findIndex(({ id }) => id === focus);
    const to = SLOTS.findIndex(({ id }) => id === slot);
    assert.ok(from >= 0, `Tool ring focus ${focus}`);
    for (let i = from; i !== to; i = (i + 1) % SLOTS.length) {
      await press("ArrowRight");
      await wait(`focus=${SLOTS[(i + 1) % SLOTS.length].id}`);
    }
    await press("Enter");
    await wait(`ringOpen=false,${spec}`);
  };

  await waitFor(page, "screen=play,brain=running", 120_000);
  await wait("eyesInset=top-right,nerves=top-right,statsPanel~^top-(?:left|right)$");
  await check("Play with corner lenses", true);
  await back("screen=home");
  await check("Home");

  await openTile("fly", "screen=fly-book,flyBookPage=profile");
  await check("Fly Book / profile");
  // The first arrow restores the focus ring on the current tab.
  await press("ArrowRight");
  await waitForGameTime(page, 0.03);
  for (const tab of ["needs", "today", "memories", "companions"]) {
    await press("ArrowRight");
    await wait(`flyBookPage=${tab}`);
    await check(`Fly Book / ${tab}`);
  }
  await back("screen=home");

  await openTile("notebook", "screen=notebook,notebookChapter=today");
  await check("Notebook / Today");
  await press("ArrowRight");
  await wait("notebookFocus=book:chapters:meals");
  await press("Enter");
  await wait("notebookChapter=meals");
  await check("Notebook / Meals");
  await press("ArrowDown");
  await wait("notebookFocus=book:entry:0");
  await press("Enter");
  await wait("notebookDetail~^meal:");
  await check("Notebook / entry");
  await back("screen=notebook,notebookDetail=");
  await back("screen=home");

  for (const [tile, spec] of [
    ["album", "screen=album"], ["places", "screen=places"], ["lessons", "screen=lessons"],
    ["visit", "screen=online,onlineView=rooms,rooms~.+"],
  ] as const) {
    await openTile(tile, spec);
    await check(tile);
    await back("screen=home");
  }

  await openTile("settings", "screen=settings,tab=screensaver");
  await check("Settings / screensaver");
  for (const tab of ["display", "controls", "about"]) {
    await press("ArrowRight");
    await wait(`tab=${tab}`);
    await check(`Settings / ${tab}`);
  }
  await press("ArrowDown");
  await wait("focus=about");
  await press("Enter");
  await wait("screen=about");
  await check("About");
  await back("screen=settings");
  await back("screen=home");
  await back("screen=play");

  await openSlot("build", "screen=play,buildMode=on");
  await check("Build");
  await back("screen=play,buildMode=off");

  await openSlot("camera", "screen=photo,slot=camera");
  await check("Photo viewfinder");
  await pickCameraKind(page, "why");
  await wait("screen=play,view=why,why~.+");
  await check("Why?");
  assert.deepEqual(failures, [], "UI outside the 1080p title-safe area (design units)");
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
    console.log(`TV title-safe processes: Vite ${served?.server.pid ?? "external"}, rooms ${process.pid}, Chromium ${browserServer.process().pid}`);
    try {
      const browser = await chromium.connect(browserServer.wsEndpoint());
      const context = await browser.newContext(contextFor({ ...viewport, url: url.href }));
      try {
        await holdSteady(context);
        await context.addInitScript(({ property, insets, origin }) => {
          if (location.origin !== origin) return;
          Object.defineProperty(window, property, { value: insets });
          localStorage.setItem("flies.settings", JSON.stringify({
            eyesInset: "always", nerves: "always", statsPanel: "always", wallpaperAfter: 0,
          }));
        }, { property: SAFE_AREA_PROPERTY, insets, origin: url.origin });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(url.href);
        await gameUp(page);
        try {
          await tour(page);
        } catch (error) {
          console.error("Canvas state", await readState(page));
          throw error;
        }
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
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
