import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import type { BrowserContext, BrowserContextOptions, JSHandle, Page } from "playwright";
import { Fingers, canvasPoint, chromiumPath, contextFor, gameUp, gpuFlags, holdSteady, readState, screenOf, startServer, stopServer, swipe, targetOf, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import type { Pt } from "../../../scripts/play.ts";
import { startServer as startRooms } from "../../server/src/server.ts";
import { FLY_VERSION, flySlotKey, suggestedName } from "../src/fly-record.ts";
import type { Game } from "../src/game.ts";
import { LEVELS } from "../src/quality.ts";

const { values } = parseArgs({ options: { url: { type: "string" }, shots: { type: "string" } } });
const started = values.url ? null : await startServer();
const url = values.url ?? started!.url;
const shots = values.shots;

const launch = (page: Page, at = url) => page.goto(at, { waitUntil: "domcontentloaded" }).then(() => gameUp(page));
const enter = (page: Page) => page.keyboard.press("Enter");
type MealChange = { fed: true; latest: string } | { fed: false; spent: true } | { fed: false; spent?: false; hint: boolean };
const learned = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("flies.learned") ?? "{}") as Record<string, boolean>);

async function shot(page: Page, name: string) {
  if (!shots) return;
  const file = path.join(shots, name + ".png");
  await mkdir(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file });
}

function roomSockets(page: Page) {
  const sockets: string[] = [];
  page.on("websocket", (socket) => {
    if (new URL(socket.url()).pathname === "/rooms") sockets.push(socket.url());
  });
  return sockets;
}

async function gateBrain(context: BrowserContext) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await context.route("**/brain/connectome.*", async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}

async function run() {
  const browser = await chromium.launch({ executablePath: chromiumPath(), args: gpuFlags() });
  const deadline = setTimeout(() => { void browser.close(); }, 20 * 60_000);
  async function check(name: string, options: BrowserContextOptions, test: (page: Page, context: BrowserContext) => Promise<void>) {
    const context = await browser.newContext(options);
    try {
      if (!shots) await holdSteady(context, LEVELS.length - 1);
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await test(page, context);
        assert.deepEqual(errors, [], "page errors");
      } catch (error) {
        console.error(name, JSON.stringify(await readState(page).catch(() => ({}))));
        throw error;
      }
      console.log(`passed: ${name}`);
    } finally {
      await context.close();
    }
  }

  const returning = contextFor({ url });
  const fresh = contextFor({ url, arrival: true });
  try {
    await check("bootstrap script failure and keyboard retry", returning, async (page) => {
      let failEntry = true;
      await page.route((entry) => /\/src\/main\.ts$|\/assets\/index-[^/]+\.js$/.test(entry.pathname), async (route) => {
        if (failEntry) {
          failEntry = false;
          await route.abort("failed");
        } else await route.continue();
      });
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.getElementById("game")?.dataset.bootFailure === "true");
      await shot(page, "bootstrap-failure");
      await enter(page);
      await gameUp(page);
      if ((await readState(page)).screen === "loading") await enter(page);
      await waitFor(page, "screen=play,brain=running");
      await shot(page, "bootstrap-recovered");
      // Discoveries in Play can postpone Watch while their prints are showing.
      await page.keyboard.press("Escape");
      await waitFor(page, "screen=home");
      await page.evaluate(() => { (globalThis as unknown as { __fly: Game }).__fly.settings.wallpaperAfter = 1; });
      await waitFor(page, "wallpaper=true");
    });

    const roomData = await mkdtemp(path.join(tmpdir(), "flies-arrival-"));
    try {
      const rooms = await startRooms({ port: 0, dataDir: roomData, log: () => {} });
      try {
        const at = new URL(url);
        at.searchParams.set("rooms", `ws://127.0.0.1:${rooms.port}/rooms`);
        await check("a fresh profile starts at home, alone", fresh, async (page) => {
          const sockets = roomSockets(page);
          await launch(page, at.href);
          await waitFor(page, "screen=arrival,nameCard=open");
          await enter(page);
          await waitFor(page, "screen=play,brain=running");
          await waitForGameTime(page, 5);
          const home = await readState(page);
          assert.deepEqual([home.table, home.visit, home.home, home.place], ["", "-1", "picnic", "picnic"]);
          assert.deepEqual(sockets, [], "a fresh profile never joins a room by itself");
        });

        await check("a kept visit enters Play and waits for the real brain before joining", returning, async (page, context) => {
          await page.addInitScript(() => localStorage.setItem("flies.settings", JSON.stringify({ visit: 0 })));
          const release = await gateBrain(context);
          try {
            const sockets = roomSockets(page);
            await launch(page, at.href);
            await waitFor(page, "screen=play,brain=loading,autoJoin=waiting,visit=0,waking=true,brainDownload~^\\d+$");
            assert.deepEqual(sockets, [], "a kept visit cannot connect while the brain is loading");
            release();
            await waitFor(page, "screen=play,brain=running,online=joined,everyone=yes");
            assert.equal(sockets.length, 1, "the real brain waking starts one room connection");
            await shot(page, "kept-visit-joined");
          } finally {
            release();
          }
        });
      } finally {
        await rooms.stop();
      }
    } finally {
      await rm(roomData, { recursive: true, force: true });
    }

    const glyphs = { keys: "key-enter", remote: "remote-press", mouse: "mouse-click", touch: "tap" } as const;
    for (const device of ["keys", "remote", "mouse", "touch"] as const) {
      const options = device === "touch" ? contextFor({ url, arrival: true, device: "iPhone 15" }) : fresh;
      await check(`${device} arrival and reload`, options, async (page) => {
        // The TV host's DOM input is exercised here with the real worker brain.
        if (device === "remote") await page.addInitScript(() => { (globalThis as unknown as { __native: object }).__native = {}; });
        const fingers = device === "touch" ? await Fingers.on(page) : null;
        const press = async (target: () => Promise<Pt>) => {
          if (device === "keys" || device === "remote") return enter(page);
          const point = await target();
          if (fingers) await fingers.tap(point);
          else {
            const { x, y } = await canvasPoint(page, point);
            await page.mouse.click(x, y);
          }
        };

        const began = performance.now();
        await launch(page);
        // A software GPU can stretch one frame across several display ticks.
        const until = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.time + 60);
        if (device === "remote") {
          await swipe(page, [0, 0], [0.02, 0.01]);
          await waitForGameTime(page, 0.6);
          assert.equal((await readState(page)).arrival, "dawn", "a touch-surface swipe leaves the opening playing");
        }
        const opened = await waitFor(page, "screen=arrival,arrival=name,nameCard=open");
        let name = opened.flyName;
        assert.ok(name, "the fly has a suggested name");
        // The frame that publishes the name can precede the portrait's first
        // visible atlas draw, especially when software rendering stretches frames.
        const portraitUntil = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.time + 2);
        const portrait = await page.waitForFunction((until) => {
          const game = (globalThis as unknown as { __fly: Game }).__fly;
          const { atlas } = game.ui;
          const icon = atlas.images.find((image) => image.name.startsWith("fly:portrait:") && image.shown === atlas.frame);
          if (icon && icon.page >= 0) {
            const { data } = atlas.pages[icon.page].g.getImageData(icon.px, icon.py, icon.pw, icon.ph);
            for (let i = 0; i < data.length; i += 4) {
              if (data[i + 3] > 200 && data[i] - data[i + 2] > 50) return "painted";
            }
          }
          return game.time >= until ? "missing" : null;
        }, portraitUntil, { timeout: 60_000 });
        try {
          assert.equal(await portrait.jsonValue(), "painted", "the name card shows the painted portrait");
        } finally {
          await portrait.dispose();
        }
        if (shots) {
          await waitForGameTime(page, 0.6);
          await shot(page, `${device}/name`);
        }
        if (device === "keys") {
          name = "Bean";
          await page.keyboard.press("ArrowLeft");
          await enter(page);
          await waitFor(page, "nameCard=typing");
          await page.keyboard.press("ControlOrMeta+A");
          await page.keyboard.type(name);
          await enter(page);
          await waitFor(page, "nameCard=open");
        }
        await press(() => targetOf(page, "kit:name-keep"));
        const offered = await waitFor(page, `screen=play,arrival=offer,nameCard=,flyName=${name},offer=sugar,ringOpen=false,focus=,tool=feed,variant=sugar,hint=${glyphs[device]}`);
        if (shots) {
          await waitForGameTime(page, 0.6);
          await shot(page, `${device}/sugar`);
        }
        await press(() => targetOf(page, "kit:drop-sugar"));
        await waitFor(page, `arrival=meal,offer=,ringOpen=false,tool=feed,variant=sugar,food>${offered.food}`, 5_000);
        let prompted: boolean = false;
        let spent = false;
        let reminders = 0;
        for (;;) {
          const change: JSHandle<MealChange | false> = await page.waitForFunction(([glyph, prompted, until]): MealChange | false => {
            const game = (globalThis as unknown as { __fly: Game }).__fly;
            if (game.time >= until) throw new Error("No first meal in the first minute of play");
            const state = document.getElementById("game")?.dataset;
            if (state?.arrival === "fed") return { fed: true, latest: state.notebookLatest ?? "" };
            // A fly that only tastes or wanders: the arrival steps aside, and the meal comes when it comes.
            if (state?.arrival === "") return state.notebookLatest?.startsWith("meal:") ? { fed: false, spent: true } : false;
            const hint = state?.arrival === "meal" && state.hint === glyph;
            return hint !== prompted ? { fed: false, hint } : false;
          }, [glyphs[device], prompted, until] as const, { timeout: 120_000 });
          const next = await change.jsonValue();
          await change.dispose();
          assert.ok(next);
          if (next.fed) {
            assert.match(next.latest, /^meal:/);
            break;
          }
          if (next.spent) {
            spent = true;
            break;
          }
          prompted = next.hint;
          // The brain can walk away from the food. Follow each new hand prompt once.
          if (prompted) {
            await press(() => screenOf(page, "hand"));
            reminders++;
          }
        }
        const firstMealMs = Math.round(performance.now() - began);
        console.log(JSON.stringify({ device, firstMealMs, reminders, spent }));
        if (shots && !spent) {
          await waitFor(page, "arrival=fed,notebookReward=sighting");
          await waitForGameTime(page, 0.6);
          await shot(page, `${device}/fed`);
        }
        await waitFor(page, "screen=play,arrival=");
        assert.equal((await learned(page)).arrival, true);
        await page.reload({ waitUntil: "domcontentloaded" });
        await gameUp(page);
        const relaunch = await readState(page);
        assert.equal(relaunch.arrival, "");
        assert.equal(relaunch.nameCard, "");
        await waitFor(page, `screen=play,arrival=,nameCard=,flyName=${name}`);
        assert.equal((await learned(page)).name, true);
        await shot(page, `${device}/returning`);
      });
    }

    await check("iPhone landscape ignores a tap on the fly during the sugar offer", contextFor({ url, arrival: true, device: "iPhone 15 landscape" }), async (page) => {
      const fingers = await Fingers.on(page);
      const at = new URL(url);
      at.searchParams.set("accessibility", "1");
      await launch(page, at.href);
      await waitFor(page, "screen=arrival,nameCard=open");
      await fingers.tap(await targetOf(page, "kit:name-keep"));
      const transition = await waitFor(page, "screen=play,arrival=offer,nameCard=,offer=");
      await fingers.tap(await screenOf(page, "fly"));
      const offered = await waitFor(page, "arrival=offer,offer=sugar,ringOpen=false,tool=feed,variant=sugar,hint=tap");
      assert.equal(offered.food, transition.food, "the transition tap didn't drop the held food");
      const mirror = page.getByRole("button", { name: "Drop sugar", exact: true });
      await mirror.waitFor({ state: "attached" });
      assert.equal(await mirror.count(), 1);
      assert.equal(await page.getByRole("button", { name: "Fingertip", exact: true }).count(), 0);
      await fingers.tap(await screenOf(page, "fly"));
      // Read after input and a canvas publish, so a stray selection cannot pass on stale state.
      await waitForGameTime(page, 0.5);
      const afterTap = await readState(page);
      assert.deepEqual(
        [afterTap.offer, afterTap.ringOpen, afterTap.tool, afterTap.variant, afterTap.finger, afterTap.food],
        ["sugar", "false", "feed", "sugar", "away", offered.food],
      );
      await fingers.tap(await targetOf(page, "kit:drop-sugar"));
      await waitFor(page, `arrival=meal,offer=,ringOpen=false,food>${offered.food}`);
    });

    for (const touch of [false, true]) {
      const options = touch ? contextFor({ url, arrival: true, device: "iPhone 15" }) : fresh;
      await check(`${touch ? "Touch Back" : "Escape"} dismisses the offer and leaves sugar in hand`, options, async (page) => {
        const fingers = touch ? await Fingers.on(page) : null;
        await launch(page);
        await waitFor(page, "screen=arrival,nameCard=open");
        if (fingers) await fingers.tap(await targetOf(page, "kit:name-keep"));
        else await enter(page);
        const offered = await waitFor(page, "screen=play,offer=sugar,ringOpen=false");
        if (fingers) {
          const back = await page.evaluate((): Pt => {
            const { hud, shape } = (globalThis as unknown as { __fly: Game }).__fly;
            const { x, y, w, h } = hud.home.root;
            return [(x + w / 2) / shape.design.width, (y + h / 2) / shape.design.height];
          });
          await fingers.tap(back);
        } else await page.keyboard.press("Escape");
        const dismissed = await waitFor(page, "screen=play,arrival=,offer=,ringOpen=false,tool=feed,variant=sugar");
        assert.equal(dismissed.food, offered.food);
        assert.equal((await learned(page)).arrival, true);
      });
    }

    const id = "a1234567";
    const name = suggestedName(id);
    await check("a previously met fly is offered its name once in Play", {
      ...fresh,
      storageState: {
        cookies: [],
        origins: [{
          origin: new URL(url).origin,
          localStorage: [
            { name: "flies.learned", value: JSON.stringify({ arrival: true }) },
            { name: flySlotKey(0), value: JSON.stringify({ v: FLY_VERSION, id, name }) },
          ],
        }],
      },
    }, async (page) => {
      await launch(page);
      await waitFor(page, `screen=play,arrival=,nameCard=open,flyName=${name}`);
      await enter(page);
      await waitFor(page, "nameCard=");
      assert.equal((await learned(page)).name, true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await gameUp(page);
      await waitFor(page, "screen=play,nameCard=,arrival=");
      // The offer is delayed by 2.5 seconds in Play for a previously met fly.
      await waitForGameTime(page, 3);
      assert.equal((await readState(page)).nameCard, "");
    });

    await check("slow brain shows waking, allows early Play and offers sugar after wake", fresh, async (page, context) => {
      const release = await gateBrain(context);
      try {
        await launch(page);
        await waitFor(page, "screen=arrival,arrival=name,nameCard=open");
        await enter(page);
        await waitFor(page, "screen=arrival,arrival=wake,nameCard=,brain=loading,waking=true");
        await shot(page, "slow-brain/waking");
        await enter(page);
        await waitFor(page, "screen=play,arrival=wake,brain=loading,waking=true,ringOpen=false");
        release();
        const offered = await waitFor(page, "screen=play,arrival=offer,brain=running,offer=sugar,ringOpen=false,hint=key-enter");
        await page.keyboard.press("Tab");
        const ring = await waitFor(page, "screen=play,arrival=,offer=,ringOpen=true,focus=food");
        assert.equal(ring.food, offered.food);
        await page.keyboard.press("ArrowRight");
        await enter(page);
        await waitFor(page, "offer=,ringOpen=false,slot=feather");
      } finally {
        release();
      }
    });
  } finally {
    clearTimeout(deadline);
    await browser.close();
  }
}

try {
  await run();
} finally {
  if (started) await stopServer(started.server);
}
