// node scripts/week.ts --out <directory> [--profile engaged|casual|watcher] [--days 7] [--seconds <smoke-test limit>]
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { mkdir, rename, rmdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import type { BrowserServer, Page } from "playwright";
import type { Game } from "../apps/web/src/game.ts";
import { clickKit, homeTile, pickKind, pickSlot } from "../apps/web/e2e/shell.ts";
import { ENTRY_BY_ID } from "../apps/web/src/notebook/catalog.ts";
import { NOTEBOOK_KEY, STARTER_UNLOCKS, UNLOCKS, sightedToday, towardUnlocks } from "../apps/web/src/notebook/notebook.ts";
import type { NotebookDocument } from "../apps/web/src/notebook/notebook.ts";
import { PLACES } from "../apps/web/src/places/catalog.ts";
import { canvasPoint, chromiumPath, contextFor, gameUp, gpuFlags, readState, startServer, stopServer, waitFor, waitForGameTime } from "./play.ts";
import type { Pt } from "./play.ts";

type Profile = "engaged" | "casual" | "watcher";
const durations = { engaged: 720, casual: 300, watcher: 240 } as const;
const hours = [17, 18, 8, 17, 22, 16, 18];
const foodKinds = new Set(["sugar", "honey", "jam", "banana", "berry", "water"]);
const round = (n: number) => Math.round(n * 10_000) / 10_000;

export type WeekMoment = { day: number; minute: number; at: number };
export type WeekGrant = WeekMoment & { id: string; rarity: string; quiet: boolean; place: string };
type Action = WeekMoment & { action: string; result: string };
type Day = {
  day: number; startsAt: number; localDate: string; localHour: number; lastAt: number;
  gameSeconds: number; today: string[]; completed: string[]; dayStamp: string | null;
  places: string[]; unlocks: (WeekMoment & { id: string })[]; towardUnlocks: number;
  actions: Action[]; brainEngine: string; brainSpeed: number; complete: boolean;
};
type Log = {
  profile: Profile; days: Day[]; grants: WeekGrant[]; errors: string[]; gpu: string;
  sessionSeconds: number; timeZone: string; arrival: string;
};

async function slot(signal: AbortSignal) {
  const root = "/tmp/flies-heavy";
  await mkdir(root, { recursive: true });
  for (;;) {
    signal.throwIfAborted();
    for (let i = 1; i <= 4; i++) {
      const dir = path.join(root, `slot-${i}`);
      try {
        await mkdir(dir);
        return dir;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    await delay(5_000, undefined, { signal });
  }
}

async function pointAhead(page: Page, distance: number, side = 0): Promise<Pt | null> {
  return page.evaluate(([distance, side]) => {
    const { life, director } = (globalThis as unknown as { __fly: Game }).__fly;
    const { position, yaw } = life.body;
    const x = position.x + Math.sin(yaw) * distance + Math.cos(yaw) * side;
    const z = position.z + Math.cos(yaw) * distance - Math.sin(yaw) * side;
    const y = life.world.heightAt(x, z, position.y + 2);
    const p = director.camera.position.clone().set(x, y, z).project(director.camera);
    return Math.abs(p.x) < 0.94 && Math.abs(p.y) < 0.9 && Math.abs(p.z) <= 1 ? [(p.x + 1) / 2, (1 - p.y) / 2] : null;
  }, [distance, side]);
}

async function click(page: Page, point: Pt) {
  const { x, y } = await canvasPoint(page, point);
  await page.mouse.click(x, y);
}

async function play(page: Page) {
  for (let i = 0; i < 5; i++) {
    const state = await readState(page);
    if (state.screen === "play" && state.wallpaper === "false" && state.buildMode === "off" && state.ringOpen === "false") return;
    if (state.screen === "home") await clickKit(page, "play");
    else await page.keyboard.press("Escape");
    await waitForGameTime(page, 0.2);
  }
  throw new Error("Could not return to Play");
}

async function home(page: Page) {
  await play(page);
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=home", 5_000);
}

async function drop(page: Page, distance = 4) {
  const before = await readState(page);
  const point = await pointAhead(page, distance);
  if (point) await click(page, point);
  else await page.keyboard.press("Enter");
  await waitForGameTime(page, 0.45);
  return Number((await readState(page)).food) > Number(before.food);
}

async function feed(page: Page, kind: string) {
  await play(page);
  await pickSlot(page, "food");
  const { kinds } = await readState(page);
  if (!kinds.split(" ").includes(kind)) return "unavailable";
  await pickKind(page, kind);
  for (const distance of [4, 2, 7]) if (await drop(page, distance)) return "dropped";
  return "no extra food remained";
}

async function placePiece(page: Page, offset: number) {
  const before = await readState(page);
  const aims = [[9, offset], [16, offset], [25, offset], [5, offset], [13, offset + 8], [13, offset - 8]];
  for (const [distance, side] of aims) {
    const point = await pointAhead(page, distance, side);
    if (!point) continue;
    const p = await canvasPoint(page, point);
    await page.mouse.move(p.x, p.y);
    await waitForGameTime(page, 0.12);
    if (!(await readState(page)).buildAim.startsWith(`${before.buildKind} ok`)) continue;
    await page.mouse.click(p.x, p.y);
    await waitForGameTime(page, 0.3);
    if (Number((await readState(page)).built) > Number(before.built)) return true;
  }
  return false;
}

async function build(page: Page, unlocks: ReadonlySet<string>, day: number) {
  await play(page);
  const { place, home: homePlace } = await readState(page);
  if (place !== homePlace) return "available at home only";
  await pickSlot(page, "build");
  const { buildItems } = await waitFor(page, "buildMode=on", 5_000);
  const items = buildItems.split(" ").filter(Boolean);
  const pieces = items.filter((item) => !item.startsWith("blueprint-"));
  const blueprint = items.find((item) => item.startsWith("blueprint-") && unlocks.has(item));
  const kinds = [pieces[(day - 1) % pieces.length], pieces[day % pieces.length], blueprint ?? pieces[(day + 1) % pieces.length]];
  const results: string[] = [];
  for (const [i, kind] of kinds.entries()) {
    const current = items.indexOf((await readState(page)).buildKind);
    const to = items.indexOf(kind);
    for (let j = current; j !== to;) {
      const dir = Math.sign(to - j);
      await page.keyboard.press(dir > 0 ? "ArrowRight" : "ArrowLeft");
      j += dir;
      await waitFor(page, `buildKind=${items[j]}`, 4_000);
    }
    results.push(`${kind}: ${await placePiece(page, (i - 1) * 5) ? "placed" : "no valid aim"}`);
  }
  await play(page);
  return results.join(", ");
}

async function travel(page: Page, id: string) {
  let state = await readState(page);
  if (state.place === id && !state.moving) {
    await play(page);
    return "already here";
  }
  if (state.screen !== "places") {
    await play(page);
    state = await homeTile(page, "places", "places");
  }
  if (state.placesDetail !== id) {
    if (state.placesDetail) {
      await page.keyboard.press("Escape");
      await waitFor(page, "placesDetail=", 5_000);
    }
    await clickKit(page, `places:${id}`);
    await waitFor(page, `placesDetail=${id}`, 5_000);
  }
  await clickKit(page, "places:travel");
  await waitFor(page, `place=${id},moving=,screen=play`, 45_000);
  return "arrived";
}

async function tryToday(page: Page, id: string, row: number, unlocks: ReadonlySet<string>) {
  await home(page);
  await clickKit(page, `try-${row}`);
  const state = await waitFor(page, "screen~^(play|places)$", 6_000);
  if (state.screen === "places") {
    if (unlocks.has(state.placesDetail)) return travel(page, state.placesDetail);
    await play(page);
    return "destination locked";
  }
  if (state.buildMode === "on") {
    const placed = await placePiece(page, 0);
    await play(page);
    return `${state.buildKind}: ${placed ? "placed" : "no valid aim"}`;
  }
  if (state.tool === "feed") return `${state.variant}: ${await drop(page) ? "dropped" : "no extra food remained"}`;
  if (["feather", "finger", "swoop", "blow"].includes(state.tool)) {
    for (let i = 0; i < 3; i++) {
      const point = await pointAhead(page, state.tool === "finger" ? 5 : 1, i - 1);
      if (!point) continue;
      const p = await canvasPoint(page, point);
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
      try { await waitForGameTime(page, 0.65); }
      finally { await page.mouse.up(); }
      await waitForGameTime(page, 1);
    }
    return `used ${state.tool}`;
  }
  return `watching for ${id}`;
}

async function startLesson(page: Page) {
  await play(page);
  await homeTile(page, "lessons", "lessons");
  await clickKit(page, "banana:sweet");
  await waitFor(page, "lesson=banana:sweet:running", 10_000);
}

async function snapshot(page: Page) {
  return page.evaluate((key) => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const raw = localStorage.getItem(key);
    const notebook = raw ? JSON.parse(raw) as NotebookDocument : null;
    return { notebook, state: { ...game.canvas.dataset }, at: Date.now(), gameSeconds: game.time };
  }, NOTEBOOK_KEY);
}

async function save(dir: string, log: Log) {
  const file = path.join(dir, `grants-${log.profile}.json`);
  await writeFile(file + ".tmp", JSON.stringify(log, null, 2) + "\n");
  await rename(file + ".tmp", file);
}

async function session(page: Page, url: string, log: Log, dir: string, start: Date, dayNumber: number, priorPlaces: Set<string>, lesson: { started: boolean }) {
  const target = start.getTime();
  if (dayNumber > 1) {
    await page.evaluate((at) => sessionStorage.setItem("week.nextSession", String(at)), target);
    await page.reload({ waitUntil: "domcontentloaded" });
  } else {
    await page.addInitScript((initial) => {
      const next = Number(sessionStorage.getItem("week.nextSession") ?? initial);
      const NativeDate = Date;
      const offset = next - NativeDate.now();
      class SessionDate extends NativeDate {
        constructor(...args: unknown[]) {
          if (args.length) super(...args as [number]);
          else super(NativeDate.now() + offset);
        }
        static now() { return NativeDate.now() + offset; }
      }
      globalThis.Date = SessionDate as DateConstructor;
    }, target);
    await page.goto(url, { waitUntil: "domcontentloaded" });
  }
  await gameUp(page);
  const first = dayNumber === 1;
  const arriving = first && log.profile !== "watcher";
  const expectedDate = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
  const day: Day = {
    day: dayNumber, startsAt: target, localDate: expectedDate, localHour: start.getHours(), lastAt: target, gameSeconds: 0,
    today: [], completed: [], dayStamp: null, places: [], unlocks: [], towardUnlocks: 0, actions: [],
    brainEngine: "", brainSpeed: 0, complete: false,
  };
  log.days.push(day);
  const known = new Set(log.grants.map(({ id }) => id));
  const unlocked = new Set<string>([...STARTER_UNLOCKS, ...log.days.flatMap((entry) => entry.unlocks.map(({ id }) => id))]);
  const earnedAt = new Map<string, WeekMoment>();
  let count = log.grants.filter(({ quiet }) => !quiet).length;
  const moment = (at: number): WeekMoment => ({ day: dayNumber, minute: round((at - target) / 60_000), at });
  async function collect() {
    const { notebook, state, at, gameSeconds } = await snapshot(page);
    assert.notEqual(state.brain, "failed", "real brain failed");
    day.lastAt = at;
    day.gameSeconds = round(gameSeconds);
    if (state.brainEngine) day.brainEngine = state.brainEngine;
    day.brainSpeed = Number(state.brainSpeed ?? 0);
    if (state.place && !day.places.includes(state.place)) day.places.push(state.place);
    if (notebook) {
      day.towardUnlocks = towardUnlocks(notebook);
      if (notebook.today?.date === expectedDate) {
        day.today = [...notebook.today.entries];
        day.completed = day.today.filter((id) => sightedToday(notebook, id));
        day.dayStamp = notebook.stamps.includes(`day:${expectedDate}`) ? `day:${expectedDate}` : null;
      }
      for (const [id, [at, , place]] of Object.entries(notebook.grants)) {
        if (known.has(id)) continue;
        const entry = ENTRY_BY_ID[id];
        assert.ok(entry, `Unknown sighting ${id}`);
        known.add(id);
        log.grants.push({ id, ...moment(at), rarity: entry.rarity, quiet: entry.quiet === true, place });
        if (!entry.quiet) count++;
        for (const rule of UNLOCKS) {
          if (count >= rule.count || [...rule.after ?? [], ...rule.watching ?? []].some((after) => known.has(after))) {
            for (const unlock of rule.ids) {
              if (!unlocked.has(unlock) && !earnedAt.has(unlock)) earnedAt.set(unlock, moment(at));
            }
          }
        }
        console.log(`${log.profile} day ${dayNumber} minute ${moment(at).minute}: ${id}`);
      }
      const newUnlocks = notebook.unlocks.filter((id) => !unlocked.has(id));
      for (const id of newUnlocks) {
        unlocked.add(id);
        day.unlocks.push({ id, ...(earnedAt.get(id) ?? moment(at)) });
      }
    }
    return state;
  }
  async function action(label: string, run: () => Promise<string>) {
    const at = (await snapshot(page)).at;
    try {
      day.actions.push({ ...moment(at), action: label, result: await run() });
    } catch (error) {
      day.actions.push({ ...moment(at), action: label, result: String(error).split("\n")[0] });
      console.error(log.profile, dayNumber, label, error);
      await play(page).catch(() => {});
    }
    await collect();
    await save(dir, log);
  }

  try {
    if (arriving) {
      await waitFor(page, "screen=arrival,nameCard=open", 90_000);
      await page.keyboard.press("Enter");
      await waitFor(page, "screen=play,arrival=offer,brain=running,offer=sugar", 120_000);
      await action("arrival sugar", async () => {
        await page.keyboard.press("Enter");
        await waitFor(page, "arrival~^(meal|fed)$", 6_000);
        return "dropped";
      });
    }
    const ready = await waitFor(page, "brain=running,screen=play,arrival=", 120_000);
    assert.equal(ready.brainEngine, "wasm");
    await collect();
    await save(dir, log);

    let tryRow = 0;
    let foodTurn = 0;
    let nextTry = 40;
    let nextFood = log.profile === "casual" ? 20 : 85;
    let built = false;
    let nextLessonDrop = 0;
    let nextSave = 30;
    const end = target + log.sessionSeconds * 1_000;
    for (;;) {
      const state = await collect();
      const elapsed = (day.lastAt - target) / 1_000;
      const remaining = (end - day.lastAt) / 1_000;
      if (remaining <= 0) break;
      if (elapsed >= nextSave) {
        await save(dir, log);
        nextSave = elapsed + 30;
      }

      if (state.lesson?.endsWith(":running")) {
        if (elapsed >= nextLessonDrop && /stimulus 0/.test(state.lessonState ?? "") && state.lessonMark) {
          const [x, y] = state.lessonMark.split(",").map(Number);
          await click(page, [x, y]);
          nextLessonDrop = elapsed + 2.5;
        }
      } else if (state.screen === "lesson" && state.lessonResult === "after") {
        await action("lesson result", async () => {
          await page.keyboard.press("Enter");
          await waitFor(page, "screen=play", 8_000);
          return `${state.lessonEnd}: ${state.lessonBefore} → ${state.lessonAfter}`;
        });
      } else if (log.profile === "engaged" && remaining > 25) {
        const destination = PLACES.find(({ id }) => unlocked.has(id) && !priorPlaces.has(id) && !day.places.includes(id));
        if (!built && elapsed >= 130) {
          built = true;
          await action("build", () => build(page, unlocked, dayNumber));
        } else if (destination && (built || elapsed >= 135)) {
          await action(`travel ${destination.id}`, () => travel(page, destination.id));
          priorPlaces.add(destination.id);
        } else if (!lesson.started && unlocked.has("scent-drops") && remaining > 165) {
          await action("banana + sugar lesson", async () => {
            await startLesson(page);
            lesson.started = true;
            return "started";
          });
        } else if (tryRow < day.today.length && elapsed >= nextTry) {
          const row = tryRow++;
          const id = day.today[row];
          nextTry = elapsed + 170;
          if (!day.completed.includes(id)) await action(`Try ${id}`, () => tryToday(page, id, row, unlocked));
        } else if (elapsed >= nextFood) {
          nextFood = elapsed + 55;
          await action("cycle Food", async () => {
            await play(page);
            await pickSlot(page, "food");
            const kinds = (await readState(page)).kinds.split(" ").filter((kind) => foodKinds.has(kind));
            const kind = kinds[foodTurn++ % kinds.length];
            return `${kind}: ${await feed(page, kind)}`;
          });
        }
      } else if (log.profile === "casual" && foodTurn < 4 && elapsed >= nextFood && remaining > 12) {
        const kind = ["sugar", "honey", "sugar", "honey"][foodTurn++];
        nextFood = elapsed + 68;
        await action(`offer ${kind}`, () => feed(page, kind));
      }
      // A page stalled by a loaded machine is waited out, not counted as a failure: the next look reads where it got to.
      await page.waitForFunction((until) => Date.now() >= until, Math.min(end, day.lastAt + 2_000), { timeout: 60_000, polling: 250 })
        .then((handle) => handle.dispose(), (error: unknown) => { if (!(error instanceof Error && error.name === "TimeoutError")) throw error; });
    }
    await collect();
    assert.ok(day.today.length || (await snapshot(page)).notebook?.today?.date === expectedDate, "Today did not advance to the session date");
    day.complete = true;
    console.log(`${log.profile} day ${dayNumber} done: ${log.grants.filter((grant) => grant.day === dayNumber).length} sightings, ${day.towardUnlocks} toward unlocks`);
  } finally {
    for (const place of day.places) priorPlaces.add(place);
    await save(dir, log);
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    out: { type: "string" }, profile: { type: "string" }, days: { type: "string", default: "7" }, seconds: { type: "string" },
  } });
  const days = Number(values.days);
  const seconds = values.seconds === undefined ? undefined : Number(values.seconds);
  assert.ok(values.out && Number.isInteger(days) && days > 0 && (seconds === undefined || (Number.isFinite(seconds) && seconds > 0)),
    "Use --out DIRECTORY [--profile engaged|casual|watcher] [--days 7] [--seconds N]");
  const dir = path.resolve(values.out);
  const profiles = Object.keys(durations) as Profile[];
  assert.ok(!values.profile || profiles.includes(values.profile as Profile), "Unknown profile");
  await mkdir(dir, { recursive: true });

  const controller = new AbortController();
  let heavy: string | undefined;
  let server: ChildProcess | undefined;
  let browserServer: BrowserServer | undefined;
  let closing: Promise<void> | undefined;
  const close = () => closing ??= (async () => {
    try {
      await browserServer?.close();
    } finally {
      try { if (server) await stopServer(server); }
      finally { if (heavy) await rmdir(heavy); }
    }
  })();
  const interrupt = (signal: NodeJS.Signals) => {
    controller.abort(new Error(signal));
    // A pending slot or launch must settle so its resources can be released.
    if (browserServer) void browserServer.kill().catch(console.error);
  };
  const sigterm = () => interrupt("SIGTERM");
  const sigint = () => interrupt("SIGINT");
  process.on("SIGTERM", sigterm);
  process.on("SIGINT", sigint);
  try {
    heavy = await slot(controller.signal);
    const { url: base } = await startServer((child) => { server = child; });
    controller.signal.throwIfAborted();
    const url = new URL(base);
    url.searchParams.set("brain", "wasm");
    url.searchParams.set("alone", "");
    browserServer = await chromium.launchServer({ executablePath: chromiumPath(), args: gpuFlags(), handleSIGINT: false, handleSIGTERM: false });
    controller.signal.throwIfAborted();
    console.log(`Slot ${heavy}, Vite PID ${server?.pid}, Chromium PID ${browserServer.process().pid}`);
    const browser = await chromium.connect(browserServer.wsEndpoint());
    const cdp = await browser.newBrowserCDPSession();
    const { gpu } = await cdp.send("SystemInfo.getInfo");
    const renderer = String(gpu.auxAttributes?.glRenderer ?? gpu.devices[0]?.deviceString ?? "");
    await cdp.detach();
    console.log(`GPU: ${renderer}`);
    assert.ok(renderer && !/swiftshader|llvmpipe|software rasterizer/i.test(renderer), "Expected GPU rendering");

    for (const profile of profiles) {
      if (values.profile && values.profile !== profile) continue;
      const context = await browser.newContext(contextFor({ url: url.href, arrival: profile !== "watcher" }));
      const log: Log = {
        profile, days: [], grants: [], errors: [], gpu: renderer, sessionSeconds: seconds ?? durations[profile],
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        arrival: profile === "watcher" ? "just arrived (no input)" : "first launch with name and sugar prompts",
      };
      const page = await context.newPage();
      page.on("pageerror", (error) => log.errors.push(error.message));
      const priorPlaces = new Set<string>();
      const lesson = { started: false };
      try {
        for (let day = 1; day <= days; day++) {
          const date = new Date(2026, 5, day, hours[(day - 1) % hours.length]);
          await session(page, url.href, log, dir, date, day, priorPlaces, lesson);
        }
      } finally {
        await context.close();
        await save(dir, log);
      }
    }
    await browser.close();
  } finally {
    process.off("SIGTERM", sigterm);
    process.off("SIGINT", sigint);
    await close();
  }
}

await main();
