// Real-time browser soak. Raw samples belong outside the repository.
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { appendFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { build } from "vite";
import { serveSite } from "./serve.ts";
import { startServer as startRooms } from "../apps/server/src/server.ts";
import { fakeFly } from "./tables.ts";
import type { FakeFly } from "./tables.ts";
import { HANDS, HOLDING, PLAYING } from "@fly/net";
import type { Browser, CDPSession, Page } from "playwright";
import type { InstancedMesh, Mesh, Object3D } from "three";
import type { Game } from "../apps/web/src/game.ts";
import { BRAIN, EYES, availablePlaces } from "../apps/web/src/instrument.ts";
import type { PlaceId } from "../apps/web/src/places/catalog.ts";
import { LEVELS } from "../apps/web/src/quality.ts";
import { TIMES } from "../apps/web/src/scene/light.ts";
import { STALE } from "../apps/web/src/scene/outside.ts";
import { WATER } from "../apps/web/src/scene/prints.ts";
import type { WeatherKind } from "../apps/web/src/scene/weather.ts";
import { feedWeather, focusPlate, weatherKinds } from "../apps/web/e2e/settings.ts";
import { travelToPlace } from "../apps/web/e2e/places.ts";
import { clickKit, goToDepth, openShelf, pickTool, useEdition } from "../apps/web/e2e/shell.ts";
import { PUFF_SPEED, TOOLS, TRAY_TOOLS, toolToWire } from "../apps/web/src/tools/hands.ts";
import { AT } from "../apps/web/src/why/recorder.ts";
import { TOOL } from "../apps/web/src/why/signals.ts";
import { checkEdition, chromiumPath, contextFor, fullChromiumPath, gameUp, gpuFlags, readState, startServer, stopServer, waitFor, waitForGameTime, waitWithin } from "./play.ts";
import { LIGHT_HOURS, setClimate, watch } from "./webPerfControls.ts";

declare global { var __fly: Game; }

const PHASES = ["places", "climate", "tools", "menus", "eyes", "tables", "wallpaper"] as const;
type Phase = typeof PHASES[number];
type Sample = { seconds: number; phase: string; place: string; checkpoint: boolean; [metric: string]: number | string | boolean };
const STATE = [
  "edition", "screen", "focus", "table", "online", "brainEngine", "weather", "weatherFrom", "time", "hours", "view", "depth", "slot", "variant",
  "controls", "wallpaper", "rewind", "why", "whyPlaying", "eyes", "eyesView", "pictureOnly", "quality", "fps", "pixels", "world",
  "eyesDetail", "eyesRate", "frame", "hidden", "bench", "xray", "prints", "traceIn", "traceOut", "traceHatched", "traceEvents",
  "traceDraws", "uiDraws", "uiUploads", "food", "puffSpeed", "stroking", "ball", "whyHatched", "whyIndex", "whyCount",
];
const CLOCKS = ["gameSeconds", "eyesUpdates"];
const METRICS = ["geometries", "textures", "programs", "calls", "triangles", "heap", "backing", "workerHeap", "workerBacking", "workerWasm", "nodes", "listeners", "frameMs", "brainSpeed", "storage"];
const RESOURCE_ALLOWANCE = { geometries: 1, textures: 0, programs: 2 };
const MIN_RELEASES = 4;

/** Rejoining the same table doesn't rebuild the place. Each release must give back the whole hand. */
export function checkReleases(samples: readonly Sample[]) {
  let baseline: Sample | undefined;
  let joined = false;
  let releases = 0;
  for (const row of samples) {
    if (row.edition !== "rooms") continue;
    if (row.checkpoint && row.phase === "rooms:baseline") {
      assert.ok(!baseline && row.table === "", "rooms: expected one solo baseline");
      baseline = row;
    }
    if (row.phase === "rooms:tables" && row.table === "yes" && row.online === "joined") joined = true;
    if (!row.checkpoint || row.phase !== "rooms:release") continue;
    assert.ok(baseline, "rooms: missing solo baseline before rejoining");
    assert.ok(joined, "rooms: missing join before release");
    joined = false;
    releases++;
    assert.equal(row.table, "", "still at a table after release");
    for (const key of ["place", "screen", "view", "depth", "slot", "variant", "hours", "weather", "weatherFrom", "quality", "world"]) {
      assert.equal(row[key], baseline[key], `rooms: unmatched ${key} after release`);
    }
    for (const key of Object.keys(RESOURCE_ALLOWANCE)) {
      assert.ok(Number(row[key]) <= Number(baseline[key]), `rooms/${row.place}: released ${key} ${baseline[key]} → ${row[key]}`);
    }
  }
  assert.ok(releases >= MIN_RELEASES, `rooms: need at least ${MIN_RELEASES} table releases`);
  assert.ok(!joined, "rooms: missing release after the last join");
}

/** The Café and the old room's Restaurant share a wire ID but have different scenes. */
export function checkResources(samples: readonly Sample[], edition: "full" | "rooms") {
  for (const place of availablePlaces(edition)) {
    const rows = samples.filter((s) => s.checkpoint && s.edition === edition && s.place === place &&
      (s.phase.endsWith(":places") || s.phase.endsWith(":tables")));
    const name = `${edition}/${place}`;
    assert.ok(rows.length >= 3, `${name}: need three matched checkpoints`);
    if (edition === "rooms") assert.ok(rows.some((s) => s.phase.endsWith(":tables")), `${name}: missing table cleanup`);
    for (const [metric, extra] of Object.entries(RESOURCE_ALLOWANCE)) {
      const baseline = Number(rows[0][metric]);
      for (const row of rows) {
        assert.ok(Number(row[metric]) <= baseline + extra, `${name}: ${metric} ${baseline} → ${row[metric]}`);
      }
    }
  }
}

/** Disjoint early/late quarters avoid calling a warmup spike a sustained slope. */
export function trend(rows: { seconds: number; value: number }[], tolerance: number) {
  if (rows.length < 4) return null;
  const n = Math.max(1, Math.floor(rows.length / 4));
  const mean = (a: typeof rows, key: "value" | "seconds") => a.reduce((s, r) => s + r[key], 0) / a.length;
  const early = rows.slice(0, n), late = rows.slice(-n);
  const first = mean(early, "value"), last = mean(late, "value");
  const delta = last - first;
  return { first, last, perHour: delta * 3600 / (mean(late, "seconds") - mean(early, "seconds")), verdict: Math.abs(delta) <= tolerance ? "flat" : delta > 0 ? "growing" : "falling" };
}

// Workers are separate V8 isolates: the page's Performance metrics omit the brain.
export class WorkerHeap {
  #cdp: CDPSession;
  #sessions = new Set<string>();
  #pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  #id = 0;
  constructor(cdp: CDPSession) {
    this.#cdp = cdp;
    cdp.on("Target.attachedToTarget", ({ sessionId, targetInfo }) => { if (targetInfo.type === "worker") this.#sessions.add(sessionId); });
    cdp.on("Target.detachedFromTarget", ({ sessionId }) => this.#sessions.delete(sessionId));
    cdp.on("Target.receivedMessageFromTarget", ({ message }) => {
      const m = JSON.parse(message);
      const pending = this.#pending.get(m.id);
      if (!pending) return;
      this.#pending.delete(m.id);
      if (m.error) pending.reject(new Error(m.error.message));
      else pending.resolve(m.result);
    });
  }
  async start() { await this.#cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: false }); }
  async #send<T = Record<string, number>>(sessionId: string, method: string, params: Record<string, unknown> = {}) {
    const id = ++this.#id;
    return new Promise<T>((resolve, reject) => {
      const timeout = setTimeout(() => { this.#pending.delete(id); reject(new Error(`Worker CDP timed out: ${method}`)); }, 30_000);
      this.#pending.set(id, { resolve: (v) => { clearTimeout(timeout); resolve(v as T); }, reject: (e) => { clearTimeout(timeout); reject(e); } });
      void this.#cdp.send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id, method, params }) }).catch((e) => { clearTimeout(timeout); this.#pending.delete(id); reject(e); });
    });
  }
  async sample() {
    let heap = 0, backing = 0, wasm = 0;
    for (const session of this.#sessions) {
      await this.#send(session, "HeapProfiler.collectGarbage");
      const m = await this.#send(session, "Runtime.getHeapUsage");
      heap += m.usedSize;
      backing += m.backingStorageSize ?? 0;
      // V8's backing-store metric omits Wasm linear memory. Release inspector handles after every query.
      try {
        const proto = await this.#send<{ result: { objectId?: string } }>(session, "Runtime.evaluate", { expression: "typeof WebAssembly === 'object' ? WebAssembly.Memory.prototype : null", objectGroup: "soak-wasm" });
        if (proto.result.objectId) {
          const objects = await this.#send<{ objects: { objectId: string } }>(session, "Runtime.queryObjects", { prototypeObjectId: proto.result.objectId, objectGroup: "soak-wasm" });
          const size = await this.#send<{ result: { value: number } }>(session, "Runtime.callFunctionOn", { objectId: objects.objects.objectId, functionDeclaration: "function() { return this.reduce((n, m) => n + m.buffer.byteLength, 0); }", returnByValue: true });
          assert.ok(Number.isFinite(size.result.value), "worker Wasm memory unavailable");
          wasm += size.result.value;
        }
      } finally { await this.#send(session, "Runtime.releaseObjectGroup", { objectGroup: "soak-wasm" }); }
    }
    return { workerHeap: this.#sessions.size ? heap : NaN, workerBacking: this.#sessions.size ? backing : NaN, workerWasm: this.#sessions.size ? wasm : NaN };
  }
}

async function move(page: Page, place: PlaceId) {
  // Other pages' GPU load must not change the render target used for a place's baseline.
  await page.evaluate(() => globalThis.__fly.quality?.reset());
  await travelToPlace(page, place);
}

type Checkpoint = boolean | "baseline" | "release";
type SampleNow = (checkpoint?: Checkpoint, force?: boolean) => Promise<void>;

async function visitTools(page: Page, sample?: SampleNow) {
  for (const key of TRAY_TOOLS) {
    await pickTool(page, key.id);
    const first = await page.evaluate(() => globalThis.__fly.recorder.written);
    if (key.hold) await page.keyboard.down("Enter");
    else await page.keyboard.press("Enter");
    try {
      if (key.id === "air") await waitWithin(page, `puffSpeed=${PUFF_SPEED.strong}`, 4);
      else await waitForGameTime(page, key.hold ? 0.4 : 0.25);
      // A fly can take off before the feather touches it. The Trace records the
      // press either way, so check the input and leave the response in the CSV.
      const found = await page.evaluate(({ first, field, tool }) => {
        const { recorder } = globalThis.__fly;
        for (let i = first; i < recorder.written; i++) if (recorder.sampleAt(i, field) === tool) return true;
        return false;
      }, { first, field: AT.input, tool: TOOL[key.id] });
      assert.ok(found, `Trace missed ${key.id}`);
      await sample?.(false, true);
      // A ball still in flight occupies the input lane even after picking Sugar.
      if (key.id === "ball") await page.waitForFunction(() => !globalThis.__fly.hands.ball.active);
    } finally { if (key.hold) await page.keyboard.up("Enter"); }
  }
}

async function rewind(page: Page, sample?: SampleNow) {
  await page.keyboard.press("Space");
  const before = await waitWithin(page, "rewind=true,controls=false", 8);
  await sample?.(false, true);
  await page.keyboard.press("Enter");
  await waitWithin(page, `rewind=true,whyPlaying=${before.whyPlaying !== "true"}`, 8);
  await page.keyboard.press("ArrowLeft");
  await waitForGameTime(page, 0.25);
  await page.keyboard.press("ArrowRight");
  await waitForGameTime(page, 0.25);
  await sample?.(false, true);
  await page.keyboard.press("Space");
  await waitWithin(page, "rewind=false,controls=true", 8);
}

async function warmPictures(page: Page) {
  // Public settings no longer choose pixels. Exercise every governor target,
  // finishing at full resolution before the matched checkpoints.
  for (let level = LEVELS.length - 1; level >= 0; level--) {
    await page.evaluate((level) => {
      const quality = globalThis.__fly.quality!;
      quality.reset();
      quality.level = level;
      quality.changes++;
    }, level);
    await waitFor(page, `quality=${level},pixels=${LEVELS[level].pixels}`);
    await waitForGameTime(page, 0.25);
  }
}

async function canonical(page: Page) {
  if ((await readState(page)).wallpaper === "true") {
    await page.keyboard.press("Enter");
    await waitFor(page, "wallpaper=false");
  }
  await page.evaluate(() => {
    const g = globalThis.__fly;
    g.settings.wallpaperAfter = 0;
    g.settings.eyes = "high";
    g.settings.pixels = "classic";
    g.applySettings(false);
  });
  await goToDepth(page, 2);
  await pickTool(page, "sugar");
  await setClimate(page, "noon", "clear");
  await waitFor(page, "controls=true,hours=12.00,weather=clear,weatherFrom=outside");
  await waitForGameTime(page, 2.5);
}

async function visitShelf(page: Page, sample: SampleNow) {
  await openShelf(page);
  await focusPlate(page, "light");
  await page.keyboard.press("ArrowRight");
  await waitWithin(page, "hours=13.00,sunFrom=chosen", 8);
  await sample(false, true);
  await page.keyboard.press("ArrowLeft");
  await waitWithin(page, "hours=12.00,sunFrom=chosen", 8);
  await focusPlate(page, "pace");
  await page.keyboard.press("ArrowRight");
  await waitWithin(page, "rhythm~pace natural", 8);
  await sample(false, true);
  await page.keyboard.press("ArrowLeft");
  await waitWithin(page, "rhythm~pace lively", 8);
  await focusPlate(page, "delay");
  await page.keyboard.press("ArrowLeft");
  await page.waitForFunction(() => globalThis.__fly.settings.wallpaperAfter > 0);
  await sample(false, true);
  // Return to Never so the cameraman cannot change a later checkpoint.
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => globalThis.__fly.settings.wallpaperAfter === 0);
  await focusPlate(page, "about");
  await clickKit(page, "about");
  await waitWithin(page, "screen=about", 8);
  await sample(false, true);
  await page.keyboard.press("Escape");
  await waitWithin(page, "screen=shelf,focus=about", 8);
  await page.keyboard.press("Space");
  await waitWithin(page, "screen=play,controls=true", 8);
  await openShelf(page);
  await page.keyboard.press("Enter");
  await waitWithin(page, "screen=play,depth=2.00", 8);
}

async function visitEyes(page: Page, sample: SampleNow) {
  // Rotate the same touch surface through the narrow, short and bench layouts.
  const original = page.viewportSize()!;
  for (const size of [{ width: 390, height: 844 }, { width: 844, height: 390 }, original]) {
    await page.setViewportSize(size);
    await page.waitForFunction(({ width, height }) => globalThis.__fly.shape.aspect === width / height, size);
    const bench = size === original;
    await waitWithin(page, `bench=${bench}`, 8);
    for (const detail of ["off", "high", "low"] as const) for (const time of ["noon", "night"] as const) {
      await setClimate(page, time, "clear");
      await waitWithin(page, `time=${time}`, 8);
      for (const depth of [1, 2, 3, BRAIN, EYES, BRAIN, 3, 2] as const) {
        await goToDepth(page, depth);
        // Force the renderer's picture-only path even on hosts with a sighted brain.
        await page.evaluate((detail) => {
          const g = globalThis.__fly;
          g.quality?.reset();
          g.applySettings(false);
          g.eyes.detail = detail;
        }, detail);
        await waitForGameTime(page, depth === 3 ? 1.5 : 0.5);
        const panel = depth === EYES ? `eyesView=eyes,pictureOnly=${detail === "off"}` :
          `eyesView=${bench ? "bench" : "hidden"}${depth === BRAIN ? ",xray>0.9" : ""}`;
        await waitWithin(page, `eyesDetail=${detail},${panel}`, 8);
        await sample(false, true);
      }
      await rewind(page, sample);
      await watch(page);
      await waitForGameTime(page, 0.5);
      await sample(false, true);
      await page.keyboard.press("Escape");
      await waitWithin(page, "wallpaper=false,controls=true", 8);
    }
  }
}

async function checkArrivalActors(page: Page, to: PlaceId) {
  const inventory = await page.evaluate(async (to) => {
    const g = globalThis.__fly;
    const stage = g.stage, parent = stage.scene, rendered = stage.renderScene;
    const oldPlace = stage.set.group;
    const actors = parent.children.filter((o) => o !== oldPlace);
    const labels = new Map<Object3D | undefined, string>([
      [g.fly.root, "fly"], [g.fly.shadow ?? undefined, "fly shadow"],
      [g.fly.model.object.getObjectByName("fly-nerves"), "X-ray nerves"],
      [g.bubbles!.mesh, "bubbles"], [g.handsView.group, "hands view"],
      [g.fireflies!.mesh, "fireflies"], [g.prints.prints.mesh, "footprints"],
      [parent.children.find((o) => o.renderOrder === -10), "eyes sky sphere"],
      ...g.online!.others.list.flatMap((o) => (o.view ? [[o.view.root, `remote fly ${o.id}`] as const] : [])),
    ]);
    const retained: Object3D[] = [];
    for (const actor of actors) actor.traverse((o) => retained.push(o));
    const listed = retained.filter((o) => labels.has(o) || actors.includes(o));
    const list = () => {
      const found: { name: string; id: number }[] = [];
      parent.traverse((o) => { if (listed.includes(o)) found.push({ name: labels.get(o) ?? o.type, id: o.id }); });
      return found;
    };
    const before = list();
    const fail = (why: string) => { throw Error(`arrival actors: ${why}`); };
    for (const [object, label] of labels) if (!object || !retained.includes(object)) fail(`missing ${label} before arrival`);
    g.moveTo(to, true);
    const started = performance.now();
    await new Promise<void>((resolve, reject) => {
      const frame = () => {
        if (stage.current.id === to && stage.veil === 0) resolve();
        else if (performance.now() - started > 60_000) reject(Error("arrival actors: move timed out"));
        else requestAnimationFrame(frame);
      };
      frame();
    });
    if (stage.scene !== parent || stage.renderScene === rendered || rendered.children.length) fail("scene container was not replaced around the same parent");
    if (stage.set.group === oldPlace || oldPlace.parent) fail("old place was not replaced");
    for (const object of retained) {
      let root = object;
      while (root.parent) root = root.parent;
      if (root !== stage.renderScene) fail(`lost ${labels.get(object) ?? object.type} ${object.id}`);
    }
    return { before, after: list(), retained: retained.length };
  }, to);
  assert.deepEqual(inventory.after, inventory.before, "arrival preserves every listed actor by identity");
  console.log(`arrival actors (${inventory.retained} retained objects): ${JSON.stringify(inventory)}`);
  await waitFor(page, `place=${to},moving=`);
}

/** The peer stays at the table so a long run needs only one room creation. */
type SoakTable = { url: string; code?: string; peer?: FakeFly };

async function settleTable(page: Page) {
  await page.evaluate(() => globalThis.__fly.quality?.reset());
  await waitFor(page, "screen=play,table=,moving=,controls=true,depth=2.00,hours=12.00,weather=clear,weatherFrom=outside,quality=0");
  await waitForGameTime(page, 0.5);
}

async function visitTable(page: Page, table: SoakTable, sample?: SampleNow) {
  await page.evaluate(() => globalThis.__fly.open("online"));
  await waitFor(page, "screen=online");
  await page.waitForFunction(() => globalThis.__fly.lobbyStatus === "open");
  await sample?.(false, true);
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=play");
  await page.evaluate((code) => {
    const g = globalThis.__fly;
    if (code) g.joinRoom(code);
    else g.startRoom({ name: "Soak", listed: false, password: "", place: g.here });
  }, table.code);
  await waitFor(page, "online=joined", 30_000);
  if (!table.peer) {
    table.code = await page.evaluate(() => globalThis.__fly.online!.code);
    table.peer = await fakeFly(table.url, table.code, 0, new Set());
  }
  const peer = table.peer;
  const at = await page.evaluate(() => globalThis.__fly.life.body.position);
  const tool = toolToWire(TOOLS.findIndex((t) => t.id === "blow"));
  Object.assign(peer.state.hand, { x: at.x, y: at.y, z: at.z, eyeX: at.x, eyeY: at.y + 10, eyeZ: at.z + 10, tool, variant: 1 });
  peer.state.flags = HANDS | HOLDING | PLAYING;
  await page.waitForFunction(({ id, flags, tool }) => {
    const other = globalThis.__fly.online?.others.get(id);
    return other?.present && !other.resting && (other.state.flags & flags) === flags && other.state.hand.tool === tool;
  }, { id: peer.id, flags: peer.state.flags, tool });
  if (!sample) {
    // The peer can be close enough to pose but outside the player's field of view.
    // Frame it once so the pooled body, wings and wing map actually reach the GPU.
    await page.evaluate((id) => {
      const g = globalThis.__fly;
      const { x, y, z } = g.others!.get(id)!.position;
      g.director.pinned = { eye: { x, y: y + 30, z: z + 20 }, target: { x, y, z } };
    }, peer.id);
    await waitFor(page, `others~${peer.id}:1:0:1`, 30_000);
    await waitForGameTime(page, 0.25);
    const from = (await readState(page)).place as PlaceId;
    await checkArrivalActors(page, availablePlaces("rooms").find((p) => p !== from)!);
    await page.evaluate((id) => {
      globalThis.__fly.director.pinned = null;
      globalThis.__fly.moveTo(id, true);
    }, from);
    await waitFor(page, `place=${from},moving=`);
    // The distant stand-in and the shared aim texture are lazy too.
    await goToDepth(page, 1);
    await waitFor(page, `others~${peer.id}:1:0:0`, 30_000);
    await goToDepth(page, 2);
  }
  // A posed fly's model must be attached to the visible place. Distant flies have none.
  assert.ok(await page.evaluate(() => globalThis.__fly.online!.others.list.every((o) => {
    if (!o.view) return true;
    for (let p = o.view.root.parent; p; p = p.parent) if (p === globalThis.__fly.stage.scene) return true;
    return false;
  })), "joined fly is attached to the visible place");
  await waitForGameTime(page, 1.5);
  await sample?.(false, true);
  peer.state.flags = PLAYING;
  const released = await page.evaluate(() => {
    const g = globalThis.__fly;
    const hand = g.stage.scene.children.find((o) => o !== g.handsView.group && o.getObjectByName("aim"));
    if (!hand) throw Error("missing remote hand at the table");
    // Three's counters omit instance buffers. Check disposal even on the first,
    // unmeasured visit, excluding the textures shared with the local hand.
    const pending = new Set<{ addEventListener(type: "dispose", listener: () => void): void }>();
    hand.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh) pending.add(mesh.geometry);
      if ((o as InstancedMesh).isInstancedMesh) pending.add(o as InstancedMesh);
      if (mesh.material) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) pending.add(material);
    });
    for (const resource of pending) resource.addEventListener("dispose", () => pending.delete(resource));
    g.leaveTable();
    return { pending: pending.size, attached: !!hand.parent, peers: g.others!.list.length };
  });
  assert.deepEqual(released, { pending: 0, attached: false, peers: 0 }, "release frees the remote hand and clears the table");
  await settleTable(page);
  await sample?.("release");
}

export async function run(args = process.argv.slice(2)) {
  const flag = (name: string, fallback: string) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
  const quick = args.includes("--quick");
  const minutes = Number(flag("--minutes", quick ? "0.25" : "30"));
  const wallpaperMinutes = Number(flag("--wallpaper-minutes", "60"));
  const publicPlaces = availablePlaces("full");
  const wallpaperTime = flag("--wallpaper-time", "clock") as keyof typeof LIGHT_HOURS;
  const wallpaperWeather = flag("--wallpaper-weather", "now") as WeatherKind | "now";
  const wallpaperPlaces = flag("--places", publicPlaces.join(",")).split(",");
  assert.ok(["clock", ...TIMES].includes(wallpaperTime), "invalid --wallpaper-time");
  assert.ok(["now", ...weatherKinds].includes(wallpaperWeather), "invalid --wallpaper-weather");
  assert.ok(wallpaperPlaces.length && wallpaperPlaces.every((id) => publicPlaces.some((p) => p === id)), "invalid --places");
  const cycles = Number(flag("--cycles", quick ? "4" : "200"));
  const interval = Number(flag("--interval", quick ? "5" : "10")) * 1000;
  const phases = flag("--phases", quick ? "places,tables" : PHASES.join(",")).split(",") as Phase[];
  assert.ok(phases.length && phases.every((p) => PHASES.includes(p)), `--phases: ${PHASES.join(",")}`);
  if (quick) assert.ok(phases.includes("places"), "--quick requires the places phase for matched baselines");
  assert.ok([minutes, wallpaperMinutes, cycles, interval].every((n) => Number.isFinite(n) && n > 0), "durations, cycles and interval must be positive");
  const csv = path.resolve(flag("--csv", path.join(os.tmpdir(), `web-soak-${Date.now()}.csv`)));
  writeFileSync(csv, ["seconds", "phase", "place", "checkpoint", ...STATE, ...CLOCKS, ...METRICS].join(",") + "\n");
  let server: ChildProcess | undefined;
  let site: Awaited<ReturnType<typeof serveSite>> | undefined;
  let built: string | undefined;
  let rooms: Awaited<ReturnType<typeof startRooms>> | undefined;
  let table: SoakTable | undefined;
  let url = flag("--url", "");
  let browser: Browser | undefined;
  const samples: Sample[] = [];
  const errors: string[] = [];
  let started = Date.now();
  console.log(`CSV ${csv}; real time, ${cycles} circuits; ${minutes} min/interaction phase, ${wallpaperMinutes} min/place wallpaper`);
  console.log("GPU bytes unavailable in CDP; frameMs is CPU submission, not GPU/display time.");

  async function lane(name: string, edition: "full" | "rooms", work: (page: Page, sample: SampleNow, phase: (p: string) => void) => Promise<void>) {
    const context = await browser!.newContext({ ...contextFor({ url }), hasTouch: name === "eyes" });
    await useEdition(context, edition);
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error") errors.push(`${name}: ${m.text()}`); });
    const cdp = await context.newCDPSession(page);
    const worker = new WorkerHeap(cdp);
    await cdp.send("Performance.enable");
    await cdp.send("HeapProfiler.enable");
    await worker.start();
    let current = "warmup";
    let lastLive: { gameSeconds: number; eyesUpdates: number; at: number } | undefined;
    const sample = async (checkpoint: Checkpoint = false) => {
      await cdp.send("HeapProfiler.collectGarbage");
      const wm = await worker.sample();
      const perf = await cdp.send("Performance.getMetrics");
      const metrics = Object.fromEntries(perf.metrics.map((m) => [m.name, m.value]));
      const heap = await cdp.send("Runtime.getHeapUsage");
      const dom = await cdp.send("Memory.getDOMCounters");
      const state = await readState(page);
      assert.equal(state.brain, "running", `${name}: brain stopped`);
      if (current === "wallpaper") {
        assert.equal(state.wallpaper, "true", `${name}: left Watch`);
        assert.equal(state.place, name, `${name}: Watch changed place`);
        if (wallpaperWeather !== "now") assert.equal(state.weather, wallpaperWeather, `${name}: weather changed`);
        if (wallpaperTime !== "clock") assert.equal(state.time, wallpaperTime, `${name}: light changed`);
      }
      const live = await page.evaluate(() => ({
        storage: Object.entries(localStorage).reduce((n, [k, v]) => n + k.length + v.length, 0),
        gameSeconds: globalThis.__fly.time,
        eyesUpdates: globalThis.__fly.eyes.updates,
      }));
      if (current === "wallpaper" && lastLive && Date.now() - lastLive.at >= 2000) {
        assert.ok(live.gameSeconds > lastLive.gameSeconds, `${name}: frames stopped`);
        if (state.eyes === "brain") assert.ok(live.eyesUpdates > lastLive.eyesUpdates, `${name}: eye readbacks stopped`);
      }
      lastLive = { ...live, at: Date.now() };
      const row: Sample = { seconds: (Date.now() - started) / 1000, phase: `${name}:${typeof checkpoint === "string" ? checkpoint : current}`, place: state.place, checkpoint: !!checkpoint,
        ...Object.fromEntries(STATE.map((k) => [k, state[k]])),
        ...Object.fromEntries(["geometries", "textures", "programs", "calls", "triangles", "frameMs", "brainSpeed"].map((k) => [k, Number(state[k])])),
        heap: metrics.JSHeapUsedSize, backing: heap.backingStorageSize ?? NaN, ...wm, nodes: dom.nodes, listeners: dom.jsEventListeners, ...live };
      samples.push(row);
      appendFileSync(csv, [row.seconds, row.phase, row.place, row.checkpoint, ...STATE.map((k) => row[k]), ...CLOCKS.map((k) => Number.isFinite(row[k]) ? row[k] : ""), ...METRICS.map((m) => Number.isFinite(row[m]) ? row[m] : "")].join(",") + "\n");
    };
    let inSample: Promise<void> = Promise.resolve();
    let sampling = false;
    let sampleError: unknown;
    let timer: ReturnType<typeof setInterval> | undefined;
    const enqueue = (checkpoint: Checkpoint) => {
      const next = inSample.then(() => sample(checkpoint));
      inSample = next.catch((e) => { sampleError = e; });
      return next;
    };
    const due: SampleNow = async (checkpoint = false, force = false) => {
      if (sampleError) throw sampleError;
      if (checkpoint || force) await enqueue(checkpoint);
    };
    try {
      await page.goto(url);
      await gameUp(page);
      await checkEdition(page, edition);
      await waitFor(page, "brain=running,screen=play", 120_000);
      await canonical(page);
      console.log(`${name}: GPU ${await page.evaluate(() => {
        const gl = globalThis.__fly.stage.renderer.getContext();
        const debug = gl.getExtension("WEBGL_debug_renderer_info");
        return debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : "unavailable";
      })}`);
      // Upload the persistent, initially hidden tool/eye/blit resources before taking baselines.
      await visitTools(page);
      await goToDepth(page, EYES);
      await goToDepth(page, 2);
      await rewind(page);
      for (const weather of weatherKinds) {
        await setClimate(page, "noon", weather);
        await waitFor(page, `weather=${weather},weatherFrom=outside`);
      }
      await canonical(page);
      // Touch every place before measuring: shader variants are lazy.
      for (const place of availablePlaces(edition)) {
        await move(page, place);
        await warmPictures(page);
        if (edition === "rooms" && place === "picnic") {
          // The host clock may put the picnic after dark. Likewise the first wet
          // footprint may come during a later circuit through the kitchen.
          await setClimate(page, "night", "clear");
          await page.evaluate((ink) => {
            const g = globalThis.__fly;
            const { x, y, z } = g.life.body.position;
            g.prints.prints.add(x, y, z, 0, 0, 0, 1, ink, g.time);
          }, WATER);
          await page.waitForFunction(() => globalThis.__fly.fireflies!.mesh.visible && globalThis.__fly.prints.prints.mesh.visible);
          await setClimate(page, "noon", "clear");
        }
      }
      if (edition === "rooms") await visitTable(page, table!);
      timer = setInterval(() => {
        // Skip an overrun rather than queue GCs that could themselves slow the game indefinitely.
        if (sampling || sampleError) return;
        sampling = true;
        void enqueue(false).catch((e) => { sampleError = e; }).finally(() => { sampling = false; });
      }, interval);
      await work(page, due, (p) => { current = p; console.log(`${name}: ${p}`); });
      if (sampleError) throw sampleError;
    } finally {
      clearInterval(timer);
      if (edition === "rooms") table?.peer?.close();
      await inSample;
      await context.close();
    }
  }

  async function interaction(page: Page, sample: SampleNow, phase: (p: string) => void, selected: Phase[], places: readonly PlaceId[]) {
    const checkpoints = async () => {
      await canonical(page);
      for (const place of places) {
        await move(page, place);
        await waitForGameTime(page, 2.5);
        await sample(true);
      }
    };
    for (const p of selected) {
      phase(p);
      if (p === "places") {
        for (let cycle = 0; cycle < cycles; cycle++) await checkpoints();
        continue;
      }
      await canonical(page);
      if (p === "tables") {
        await settleTable(page);
        await sample("baseline");
      }
      const until = Date.now() + minutes * 60_000;
      let checkpointAt = Date.now() + 60_000;
      let releases = 0;
      do {
        if (p === "climate") {
          for (const place of places) {
            await move(page, place);
            for (const weather of weatherKinds) {
              // Let the sky and rain ease to a new observation before settling the light wheel.
              await feedWeather(page, weather);
              await waitFor(page, `weather=${weather},weatherFrom=outside`);
              for (const time of [...TIMES, "clock"] as const) {
                await page.evaluate((hours) => globalThis.__fly.setLight(hours), LIGHT_HOURS[time]);
                await waitFor(page, time === "clock" ? "sunFrom=outside" : `time=${time},sunFrom=chosen`);
                await waitForGameTime(page, 12);
                await sample(false, true);
              }
              // A fresh copy after each weather gives comparable early/late climate samples.
              await canonical(page);
              await move(page, places.find((p) => p !== place)!);
              await move(page, place);
              await waitForGameTime(page, 2.5);
              await sample(true);
            }
          }
        } else if (p === "tools") {
          for (const depth of [2, 3, BRAIN, EYES, 1] as const) {
            await goToDepth(page, depth);
            if (depth !== BRAIN) {
              await visitTools(page, sample);
              continue;
            }
            // At Focus the same controls step through the anatomy.
            for (const part of ["medulla-left", "lobula-left"]) {
              await page.keyboard.press("ArrowRight");
              await waitWithin(page, `focusPart=${part}`, 8);
              await waitForGameTime(page, 0.5);
              await sample(false, true);
            }
            await page.keyboard.press("Escape");
            await waitWithin(page, "focusPart=,depth=4.00", 8);
          }
        } else if (p === "menus") {
          await visitShelf(page, sample);
        } else if (p === "tables") {
          await visitTable(page, table!, sample);
          releases++;
        } else if (p === "eyes") {
          await visitEyes(page, sample);
        }
        await sample();
        if (Date.now() >= checkpointAt) {
          // Repeat matched states during stress phases, not just once when they finish.
          await checkpoints();
          checkpointAt = Date.now() + 60_000;
        }
      } while (Date.now() < until || (p === "tables" && releases < MIN_RELEASES));
      await checkpoints();
    }
  }
  try {
    if (!url && args.includes("--built")) {
      built = mkdtempSync(path.join(os.tmpdir(), "fly-soak-"));
      await build({ configFile: path.join(import.meta.dirname, "../vite.config.ts"), mode: "instrument-test", logLevel: "warn", build: { outDir: built, emptyOutDir: true } });
      site = await serveSite({ dir: built, base: "/fly/" });
      url = site.url;
    } else if (!url) ({ url, server } = await startServer());
    browser = await chromium.launch({ executablePath: args.includes("--built") ? fullChromiumPath() : chromiumPath(), args: [...gpuFlags(), "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });
    console.log(`Chromium ${browser.version()}; ${os.cpus()[0]?.model ?? process.arch}; ${os.release()}`);
    started = Date.now();
    if (phases.includes("tables")) {
      rooms = await startRooms({ port: 0, dataDir: null, log: () => {} });
      const at = new URL(url);
      table = { url: `ws://127.0.0.1:${rooms.port}/rooms` };
      at.searchParams.set("rooms", table.url);
      url = at.href;
    }
    const lanes: { name: string; edition: "full" | "rooms"; selected: Phase[] }[] = [
      { name: "interaction", edition: "full", selected: phases.filter((p) => p !== "wallpaper" && p !== "tables" && p !== "eyes") },
      { name: "eyes", edition: "full", selected: phases.filter((p) => p === "eyes") },
    ];
    if (rooms) lanes.push({ name: "rooms", edition: "rooms", selected: quick ? ["places", "tables"] : ["tables"] });
    const jobs: Promise<void>[] = [];
    // One interaction context at a time, alongside the uninterrupted wallpaper contexts.
    jobs.push((async () => {
      for (const { name, edition, selected } of lanes) {
        if (selected.length) await lane(name, edition, (page, sample, phase) => interaction(page, sample, phase, selected, availablePlaces(edition)));
      }
    })());
    if (phases.includes("wallpaper")) for (const place of publicPlaces.filter((p) => wallpaperPlaces.includes(p))) jobs.push(lane(place, "full", async (page, sample, phase) => {
      await move(page, place);
      await setClimate(page, wallpaperTime, wallpaperWeather);
      await watch(page);
      if (wallpaperWeather !== "now") await waitFor(page, `weather=${wallpaperWeather},weatherFrom=outside`);
      else await waitFor(page, "weatherFrom=forecast");
      if (wallpaperTime !== "clock") await waitFor(page, `time=${wallpaperTime},sunFrom=chosen`);
      phase("wallpaper");
      const until = Date.now() + wallpaperMinutes * 60_000;
      let refresh = Date.now() + STALE / 2;
      while (Date.now() < until) {
        // A fixed weather run can outlast the validity of a host observation.
        if (wallpaperWeather !== "now" && Date.now() >= refresh) {
          await feedWeather(page, wallpaperWeather);
          refresh = Date.now() + STALE / 2;
        }
        await sample();
        await page.waitForTimeout(Math.min(1000, until - Date.now()));
      }
      await sample(true);
    }));
    await Promise.all(jobs);
    assert.deepEqual(errors, [], "browser errors");
    if (rooms) checkReleases(samples);
    if (quick) {
      checkResources(samples, "full");
      if (rooms) checkResources(samples, "rooms");
    }
  } finally {
    try { await browser?.close(); }
    finally {
      try { await Promise.all([server && stopServer(server), rooms?.stop(), site?.close()]); }
      finally { if (built) rmSync(built, { recursive: true, force: true }); }
    }
    const groups = new Map<string, Sample[]>();
    for (const s of samples) {
      // Climate/tool/menu counts are intentionally variable. Only matched checkpoints or steady wallpaper have meaningful slopes.
      if (!s.checkpoint && !s.phase.endsWith(":wallpaper")) continue;
      const key = `${s.phase}/${s.place}`;
      const rows = groups.get(key) ?? []; rows.push(s); groups.set(key, rows);
    }
    for (const [key, rows] of groups) for (const metric of METRICS) {
      const values = rows.map((r) => ({ seconds: r.seconds, value: Number(r[metric]) })).filter((r) => Number.isFinite(r.value));
      const first = values[0]?.value ?? 0;
      const tolerance = metric.includes("Heap") || metric === "heap" || metric.toLowerCase().includes("backing") ? Math.max(256 * 1024, first * 0.02) : ["frameMs", "brainSpeed", "calls", "triangles"].includes(metric) ? Math.max(0.1, first * 0.1) : metric === "storage" ? 16 : 0;
      const t = trend(values, tolerance);
      console.log(`${key} ${metric}: ${t ? `${t.verdict} ${t.first.toFixed(2)} → ${t.last.toFixed(2)} (${t.perHour.toFixed(2)}/hour)` : "insufficient samples"}`);
    }
    console.log(`${samples.length} samples, ${((Date.now() - started) / 60_000).toFixed(1)} wall minutes; ${csv}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run();
