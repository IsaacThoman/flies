// Hold the real connectome at the network boundary: exploration must work
// without a surrogate brain, then remain quiet after real use and a relaunch.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ChildProcess } from "node:child_process";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { Fingers, canvasPoint, chromiumPath, contextFor, gameUp, gpuFlags, mouseDrag, readState, screenOf, startServer, swipe, targetOf, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import type { Pt } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { SLOTS } from "../src/ui/shell/slots.ts";
import { pickCameraKind, tapSlot } from "./shell.ts";
import { startServer as startRooms } from "../../server/src/server.ts";

const { values } = parseArgs({ options: { url: { type: "string" }, shots: { type: "string" } } });
let url = values.url;
let server: ChildProcess | null = null;
if (!url) {
  const started = await startServer();
  url = started.url;
  server = started.server;
}
const browser = await chromium.launch({ executablePath: chromiumPath(), args: gpuFlags() });
const deadline = setTimeout(() => { void browser.close(); }, 8 * 60_000);
try {
  const recovery = await browser.newContext();
  try {
    let failEntry = true;
    await recovery.route((url) => /\/src\/main\.ts$|\/assets\/index-[^/]+\.js$/.test(url.pathname), async (route) => {
      if (failEntry) { failEntry = false; await route.abort("failed"); }
      else await route.continue();
    });
    const page = await recovery.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.getElementById("game")?.dataset.bootFailure === "true");
    if (values.shots) {
      await mkdir(values.shots, { recursive: true });
      await page.screenshot({ path: path.join(values.shots, "bootstrap-failure.png") });
    }
    await page.keyboard.press("Enter");
    await gameUp(page);
    await waitFor(page, "screen=play,brain=running");
    if (values.shots) await page.screenshot({ path: path.join(values.shots, "bootstrap-recovered.png") });
    await page.evaluate(() => { (globalThis as unknown as { __fly: Game }).__fly.settings.wallpaperAfter = 1; });
    await waitFor(page, "wallpaper=true");
    console.log("passed: bootstrap script failure and keyboard retry");
  } finally { await recovery.close(); }
  const roomData = await mkdtemp(path.join(tmpdir(), "flies-first-minute-"));
  const rooms = await startRooms({ port: 0, dataDir: roomData, log: () => {} });
  const roomsAt = `ws://127.0.0.1:${rooms.port}/rooms`;
  try {
    // A fresh profile: at home, alone in the picnic, however long it lives, with the room server there to be found.
    const fresh = await browser.newContext();
    try {
      const page = await fresh.newPage();
      const sockets: string[] = [];
      page.on("websocket", (socket) => {
        if (new URL(socket.url()).pathname === "/rooms") sockets.push(socket.url());
      });
      const launch = new URL(url);
      launch.searchParams.set("rooms", roomsAt);
      await page.goto(launch.href);
      await gameUp(page);
      await waitFor(page, "screen=play,brain=running", 120_000);
      await page.keyboard.press("Enter");
      await waitFor(page, "screen=play");
      await waitForGameTime(page, 5);
      const home = await readState(page);
      assert.deepEqual([home.table, home.visit, home.home, home.place], ["", "-1", "picnic", "picnic"], "at home, alone, in the picnic");
      assert.deepEqual(sockets, [], "a fresh profile never joins a room by itself");
      console.log("passed: a fresh profile starts at home, alone");
    } finally { await fresh.close(); }

    // On a visit kept from an earlier launch: back to its room, but only once the real brain is awake.
    const arriving = await browser.newContext();
    let letBrainArrive!: () => void;
    const brainGate = new Promise<void>((resolve) => { letBrainArrive = resolve; });
    try {
      await arriving.addInitScript(() => localStorage.setItem("flies.settings", JSON.stringify({ visit: 0 })));
      await arriving.route("**/brain/connectome.*", async (route) => { await brainGate; await route.continue(); });
      const page = await arriving.newPage();
      const sockets: string[] = [];
      page.on("websocket", (socket) => {
        if (new URL(socket.url()).pathname === "/rooms") sockets.push(socket.url());
      });
      const launch = new URL(url);
      launch.searchParams.set("rooms", roomsAt);
      await page.goto(launch.href);
      await gameUp(page);
      await waitFor(page, "screen=loading,brain=loading,autoJoin=waiting,visit=0");
      await waitForGameTime(page, 0.5);
      assert.deepEqual(sockets, [], "the loading screen never joins before the real brain arrives");
      await page.keyboard.press("Enter");
      await waitFor(page, "screen=play,brain=loading,autoJoin=waiting");
      await waitForGameTime(page, 0.5);
      assert.deepEqual(sockets, [], "Explore keeps the brain gate on a visit's joining");
      letBrainArrive();
      await waitFor(page, "screen=play,brain=running,online=joined,everyone=yes");
      assert.equal(sockets.length, 1, "the real brain waking starts one room connection");
      if (values.shots) await page.screenshot({ path: path.join(values.shots, "explore-visit-joined.png") });
      console.log("passed: a kept visit waits for the real brain, including early Explore");
    } finally {
      letBrainArrive();
      await arriving.close();
    }
  } finally {
    await rooms.stop();
    await rm(roomData, { recursive: true, force: true });
  }
  for (const device of ["mouse", "touch", "remote"] as const) {
    const context = await browser.newContext(contextFor({ url, ...(device === "touch" ? { device: "iPhone 15" } : {}) }));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await context.route("**/brain/connectome.*", async (route) => { await gate; await route.continue(); });
    try {
      // The native host uses the same DOM button events, but identifies them as
      // remote input. Its brain is still the actual worker brain in this harness.
      if (device === "remote") await context.addInitScript(() => { (globalThis as unknown as { __native: object }).__native = {}; });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(url);
      await gameUp(page);
      await page.evaluate(() => { (globalThis as unknown as { __fly: Game }).__fly.settings.wallpaperAfter = 0; });
      const fingers = await Fingers.on(page);
      const shot = async (name: string) => {
        if (!values.shots) return;
        await mkdir(path.join(values.shots, device), { recursive: true });
        await page.screenshot({ path: path.join(values.shots, device, `${name}.png`) });
      };
      const press = async (kind: string, index?: number) => {
        const point = await targetOf(page, kind, index);
        if (device === "touch") await fingers.tap(point);
        else { const p = await canvasPoint(page, point); await page.mouse.click(p.x, p.y); }
      };
      const learned = () => page.evaluate(() => JSON.parse(localStorage.getItem("flies.learned") ?? "{}") as Record<string, true>);
      const lesson = (name: string) => page.waitForFunction((name) => JSON.parse(localStorage.getItem("flies.learned") ?? "{}")[name] === true, name);
      await shot("download");
      if (device === "remote") {
        await swipe(page, [0, 0], [0.05, 0.01]);
        await waitFor(page, "screen=loading,device=remote");
      }
      if (device === "remote") await page.keyboard.press("Enter");
      else await press("explore");
      await waitFor(page, "screen=play,brain=loading,activity=waiting");
      assert.equal((await readState(page)).neurons, "0");
      await shot("exploring");
      if (device === "remote") {
        await swipe(page, [0, 0], [0.01, 0]);
        await lesson("hand");
      }
      for (const [i, slot] of SLOTS.entries()) {
        const [id] = slot.tools;
        const building = slot.id === "build";
        if (building) await page.evaluate(() => {
          const { life, hands } = (globalThis as unknown as { __fly: Game }).__fly;
          life.setDown(-40, -199, 0);
          hands.movePointer({ x: -40, y: 0, z: -175 }, { x: 0, y: 1, z: 0 });
        });
        if (device === "remote") {
          await page.keyboard.press("Tab");
          await waitFor(page, "ringOpen=true");
          // An absolute compass direction works from any slot previously held.
          const angle = i * Math.PI / 4;
          await swipe(page, [0, 0], [Math.sin(angle), Math.cos(angle)]);
          await waitFor(page, `focus=${slot.id}`);
          await page.keyboard.press("Enter");
          await waitFor(page, `${building ? "buildMode=on" : `slot=${slot.id}`},ringOpen=false`);
        } else if (building) {
          await press("kit:in-hand");
          await waitFor(page, "ringOpen=true");
          await press("kit:slot-build");
        } else {
          await tapSlot(page, slot.id, async (point) => {
            if (device === "touch") await fingers.tap(point);
            else {
              const p = await canvasPoint(page, point);
              await page.mouse.click(p.x, p.y);
            }
          });
        }
        if (building) {
          const state = await waitFor(page, "buildMode=on,ringOpen=false");
          await waitForGameTime(page, 1.5);
          await shot("build-gesture");
          if (device === "remote") {
            await page.evaluate(() => {
              const { hands } = (globalThis as unknown as { __fly: Game }).__fly;
              hands.movePointer({ x: -40, y: 0, z: -165 }, { x: 0, y: 1, z: 0 });
            });
            await waitFor(page, "buildAim~^tile-blue ok");
            await page.keyboard.press("Enter");
          } else {
            const targets: Pt[] = [[0.5, 0.5], [0.43, 0.45], [0.57, 0.45]];
            for (const to of targets) {
              const from = await targetOf(page, "kit:palette", state.buildItems.split(" ").indexOf("tile-blue"));
              if (device === "touch") await fingers.drag(from, to);
              else await mouseDrag(page, from, to);
              await waitForGameTime(page, 0.15);
              // Earlier tools can leave food in a cell on this same table.
              if ((await readState(page)).built === "1") break;
            }
          }
          await waitFor(page, "built=1");
          await shot("build-used");
          if (device === "remote") await page.keyboard.press("Escape");
          else await press("kit:exit");
          await waitFor(page, "buildMode=off");
          if (device === "remote") await lesson("build-place");
          continue;
        }
        if (slot.id === "camera") {
          await waitFor(page, "screen=photo");
          await shot("photo-gesture");
          if (device === "remote") await page.keyboard.press("Enter");
          else await press("kit:photo-shutter");
          await waitFor(page, "photoReady=true,photoPrint~.");
          await shot("photo-used");
          if (device === "remote") await page.keyboard.press("Escape");
          else await press("kit:photo-back");
          await waitFor(page, "screen=play");
          await pickCameraKind(page, "eyes");
          await lesson("view");
          await page.keyboard.press("ArrowDown");
          await waitFor(page, "screen=play,view=follow");
          continue;
        }
        await shot(`${id}-gesture`);
        if (id === "sky") {
          if (device === "remote") await page.keyboard.press("Enter");
          else await press("kit:weather");
        } else if (device === "remote") {
          await page.keyboard.down("Enter");
          try {
            if (id === "feather" || id === "blow") await lesson(id);
            else await waitForGameTime(page, 0.1);
          } finally { await page.keyboard.up("Enter"); }
        } else {
          const point = await screenOf(page, "hand");
          if (device === "touch") await fingers.hold(point, async () => {
            if (id === "feather" || id === "blow") await lesson(id);
            else await waitForGameTime(page, 0.1);
          });
          else {
            const p = await canvasPoint(page, point);
            await page.mouse.move(p.x, p.y);
            await page.mouse.down();
            try {
              if (id === "feather" || id === "blow") await lesson(id);
              else await waitForGameTime(page, 0.1);
            } finally { await page.mouse.up(); }
          }
        }
        await lesson(id);
        await shot(`${id}-used`);
      }
      // Exercise gestures before the brain arrives so a spontaneous takeoff
      // cannot turn a held feather into a test of the fly landing by chance.
      // The actual brain handoff and persistence are checked immediately after.
      release();
      await waitFor(page, "brain=running");
      if (device === "remote") assert.equal((await readState(page)).device, "remote");
      const completed = await learned();
      const redrawProbe = await page.evaluate(async () => {
        const game = (globalThis as unknown as { __fly: Game }).__fly;
        const overlay = game.overlay;
        const original = overlay.redraw.bind(overlay);
        const callbacks = new Set<unknown>();
        let calls = 0;
        overlay.redraw = (...args: Parameters<typeof overlay.redraw>) => {
          if (args[1] === "play") { calls++; callbacks.add(args[2]); }
          return original(...args);
        };
        const at = overlay.redraws;
        const began = game.time;
        try {
          await new Promise<void>((resolve) => {
            const observe = () => game.time - began >= 2 ? resolve() : requestAnimationFrame(observe);
            requestAnimationFrame(observe);
          });
          return { frames: calls, distinctCallbacks: callbacks.size, redraws: overlay.redraws - at };
        } finally { overlay.redraw = original; }
      });
      assert.equal(redrawProbe.distinctCallbacks, 1, "play reuses its draw callback on every frame");
      for (const id of ["tools", "ring", "view", ...SLOTS.filter(({ id }) => id !== "build").map(({ tools }) => tools[0])]) assert.equal(completed[id], true, `${device}: ${id}`);
      assert.equal(completed["build-place"], true, `${device}: Build remembers the first placement`);
      // Switching hints off and on must not erase a player's history.
      await page.evaluate(() => {
        const game = (globalThis as unknown as { __fly: Game }).__fly;
        game.settings.hints = false; game.applySettings();
        game.settings.hints = true; game.applySettings();
      });
      assert.deepEqual(await learned(), completed);
      await page.reload();
      await gameUp(page);
      await waitFor(page, "brain=running,screen=play");
      assert.deepEqual(await learned(), completed);
      await shot("returning");
      assert.deepEqual(errors, []);
      if (values.shots) await writeFile(path.join(values.shots, device, "result.json"), JSON.stringify({ completed, redrawProbe, input: device === "remote" ? "native-host DOM events in Chromium; not physical hardware" : device, state: await readState(page), errors }, null, 2));
      console.log(`passed: ${device}, early exploration and all tool lessons persist`);
    } catch (error) {
      const page = context.pages()[0];
      console.error(await readState(page));
      console.error(await page.evaluate(() => (globalThis as unknown as { __fly?: Game }).__fly?.brain.error));
      throw error;
    } finally {
      release();
      await context.close();
    }
  }
} finally {
  clearTimeout(deadline);
  await browser.close();
  server?.kill();
}
