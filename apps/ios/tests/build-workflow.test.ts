import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { Script } from "node:vm";
import { PerspectiveCamera, Scene } from "three";
import { Pantry, World } from "@fly/world";
import { STOPS } from "../../web/src/instrument.ts";
import { Hands, TRAY_TOOLS, selectTrayTool } from "../../web/src/tools/hands.ts";
import { HandsView } from "../../web/src/tools/view.ts";
import { cardLayout, contains } from "../../web/src/why/layout.ts";
import { TOOL } from "../../web/src/why/signals.ts";
import { blankCanvas } from "../../web/tests/canvas.ts";
import { fly, run } from "../../web/tests/recording.ts";
import { frames } from "../../web/tests/shapes.ts";
import { playRig, screenRig } from "../../web/tests/shell-rig.ts";
import { startup } from "./startup.ts";

const root = path.join(import.meta.dirname, "../../..");

test("Apple host changes get an unsigned simulator compile without booting devices", () => {
  const workflow = readFileSync(path.join(root, ".github/workflows/apple-compile.yml"), "utf8");
  const paths = [...workflow.matchAll(/^ {6}- '([^']+)'$/gm)].map((m) => m[1]);
  for (const file of ["apps/ios/src/App.swift", "apps/tvos/src/Host.mm", "packages/brain-native/src/brain.cpp", "scripts/ios.ts", "scripts/tvos.ts", "scripts/apple.ts", "scripts/appleConfig.ts", "scripts/iosAssets.ts", "scripts/tvosAssets.ts", "scripts/webBuild.ts", "vite.config.ts", "tsconfig.json", "package-lock.json", ".github/workflows/apple-compile.yml"]) {
    assert.ok(paths.some((glob) => path.matchesGlob(file, glob)), `${file} triggers compilation`);
  }
  assert.ok(!paths.some((glob) => path.matchesGlob("docs/web.md", glob)), "documentation alone spends no macOS minutes");
  assert.match(workflow, /runs-on: macos-/);
  assert.match(workflow, /actions\/cache@v4/);
  assert.match(workflow, /\.\/\.github\/actions\/brain/);
  assert.match(workflow, /node scripts\/ios.ts build --sim --no-sign/);
  assert.match(workflow, /node scripts\/tvos.ts build --sim/);
  assert.match(workflow, /TVOS_WEATHERKIT: 1/);
  assert.doesNotMatch(workflow, /simctl|boot|secrets\.|allowProvisioning|archive|upload/i);
});

test("unsigned iOS compilation cannot accidentally sign a device build or run tests", async () => {
  const { spawnSync } = await import("node:child_process");
  for (const args of [["--no-sign"], ["--sim", "--no-sign", "--for-testing"]]) {
    const result = spawnSync(process.execPath, ["scripts/ios.ts", "build", ...args], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /--no-sign requires --sim and cannot be used with --for-testing/);
  }
});

test("draft PRs skip Apple compilation and marking them ready triggers it", () => {
  const workflow = readFileSync(path.join(root, ".github/workflows/apple-compile.yml"), "utf8");
  assert.match(workflow, /pull_request:\n {4}types: \[opened, synchronize, reopened, ready_for_review\]/);
  assert.match(workflow, /jobs:\n {2}compile:\n {4}if: github.event_name != 'pull_request' \|\| !github.event.pull_request.draft\n/);
});

// The injected script isn't part of the TypeScript build. Exercise it against
// the actual controls here so a renamed property fails before the next iOS run.
function pageScript(name: "host" | "read" | "counters") {
  const swift = readFileSync(path.join(root, "apps/ios/src", name === "host" ? "PageScripts.swift" : "Report.swift"), "utf8");
  const body = swift.split(`static let ${name} = """`)[1]?.split('"""')[0];
  assert.ok(body);
  return new Script(body.replace("\\(PageScripts.safeAreaProperty)", "__flySafeArea")
    .replace("\\(PageScripts.channel)", "host").replace("\\(channel)", "host"));
}

function host(initial?: Record<string, string>) {
  let canvas = initial && { dataset: initial };
  const document = { getElementById: (id: string) => id === "game" ? canvas : null };
  const active = new Map<object, { options: MutationObserverInit; notify: () => void }>();
  const messages: unknown[] = [];
  let hide: () => void = () => assert.fail("no cleanup");
  pageScript("host").runInNewContext({
    document,
    webkit: { messageHandlers: { host: { postMessage: (m: unknown) => messages.push(structuredClone(m)) } } },
    addEventListener: (name: string, fn: () => void) => { if (name === "pagehide") hide = fn; },
    MutationObserver: class {
      target!: object;
      notify: () => void;
      constructor(notify: () => void) { this.notify = notify; }
      observe(target: object, options: MutationObserverInit) {
        this.target = target;
        active.set(target, { options, notify: this.notify });
      }
      disconnect() { active.delete(this.target); }
    },
  });
  return {
    messages, active,
    replace(dataset: Record<string, string>) {
      canvas = { dataset };
      const watch = active.get(document);
      assert.ok(watch?.options.childList && watch.options.subtree);
      watch.notify();
    },
    set(key: string, value: string) {
      assert.ok(canvas);
      canvas.dataset[key] = value;
      const watch = active.get(canvas) ?? active.get(document);
      const attribute = "data-" + key.replace(/[A-Z]/g, (s) => "-" + s.toLowerCase());
      assert.ok(watch?.options.attributes && watch.options.attributeFilter?.includes(attribute));
      watch.notify();
    },
    close() { hide(); assert.equal(active.size, 0); },
  };
}

test("the iOS splash reads the current frame, then only Watch changes cross the bridge", () => {
  const live = host({ ready: "true", screen: "loading", brain: "loading", wallpaper: "true" });
  assert.deepEqual(live.messages, [{ ready: true, wallpaper: true }]);
  assert.equal(live.active.size, 1);
  assert.equal([...live.active.values()][0].options.attributeFilter?.join(), "data-wallpaper");
  live.set("wallpaper", "true");
  live.set("wallpaper", "false");
  live.set("wallpaper", "false");
  assert.deepEqual(live.messages, [{ ready: true, wallpaper: true }, { wallpaper: false }]);
  live.close();

  const loading = host();
  loading.replace({ boot: "true" });
  loading.replace({ screen: "loading" });
  assert.deepEqual(loading.messages, []);
  loading.set("ready", "true");
  assert.deepEqual(loading.messages, [{ ready: true, wallpaper: false }]);
  loading.close();
  host().close();
});

test("Retry gets past the iOS splash on the boot canvas or a replacement without starting the game", () => {
  const fallback = { screen: "loading", brain: "failed", failure: "webgl" };
  const boot = host({ boot: "true" });
  boot.set("bootFailure", "true");
  const replaced = host({ boot: "true" });
  replaced.replace({});
  replaced.replace(fallback);
  const later = host({});
  later.replace({ screen: "loading" });
  later.set("brain", "failed");
  for (const page of [host({ bootFailure: "true" }), host(fallback), boot, replaced, later]) {
    assert.deepEqual(page.messages, [{ failed: true }]);
    assert.equal(page.active.size, 0);
    page.close();
  }
});

test("startup records usable controls and the brain independently of report polling", () => {
  const [, shape] = frames().find(([, shape]) => shape.coarse)!;
  for (const controlsFirst of [true, false]) {
    const { panel, tray } = playRig(shape);
    const brain = { status: "loading", stateAt: 0, state: null as null | { stats: { simMs: number; wallMs: number } } };
    const game = {
      panel, tray, shape, life: { brain }, hands: { variant: "sugar" }, canvas: { dataset: { ready: "true" } },
      screen: "play", loading: true, controlsVisible: true, time: 0,
    };
    let now = 10;
    const log = ["host: first screen at 10 ms", "host: splash removed at 410 ms"];
    const postMessage = ({ milestone, console }: { milestone?: string; console?: string }) => {
      log.push(milestone ? `host: ${milestone} at ${now} ms` : `page: ${console}`);
    };
    let frame: () => void = () => assert.fail("no frame");
    const listeners = new Map<string, (event: object) => void>();
    pageScript("counters").runInNewContext({
      __fly: game, webkit: { messageHandlers: { host: { postMessage } } },
      performance: { now: () => now }, innerWidth: shape.width, innerHeight: shape.height,
      addEventListener: (name: string, fn: (event: object) => void) => listeners.set(name, fn),
      removeEventListener: (name: string) => listeners.delete(name),
      requestAnimationFrame: (fn: () => void) => { frame = fn; },
      setInterval() {}, console: { warn() {}, error() {} },
    });
    frame();
    game.loading = false;
    panel.root.visible = false;
    frame();
    assert.equal(log.length, 2);
    for (const controls of [controlsFirst, !controlsFirst]) {
      now += 20;
      if (controls) panel.root.visible = true;
      else brain.status = "running";
      frame();
    }
    now = 65;
    brain.stateAt = now;
    brain.state = { stats: { simMs: 10, wallMs: 2 } };
    frame();
    frame();
    assert.equal(log.length, 5, "each milestone once");
    const released = listeners.get("pointerup")!;
    const key = tray.keyRect(1);
    const touch = {
      pointerType: "touch", clientX: (key.x + key.w / 2) * shape.width / shape.design.width,
      clientY: (key.y + key.h / 2) * shape.height / shape.design.height,
    };
    released(touch);
    game.time += 0.02;
    frame();
    game.hands.variant = "ball";
    game.time += 0.02;
    frame();
    assert.equal(log.length, 5, "a later change does not count for a missed tap");
    now = 1000;
    released(touch);
    frame();
    assert.equal(log.length, 5, "a release alone is not feedback");
    now += 27;
    game.hands.variant = "laced";
    game.time += 0.02;
    frame();
    assert.equal(listeners.has("pointerup"), false);
    assert.deepEqual(startup(log.join("\n")), {
      reason: "first screen", revealMs: 10, removedMs: 410,
      controlsMs: controlsFirst ? 30 : 50, runningMs: controlsFirst ? 50 : 30, replyMs: 65, trayMs: 27,
    });
  }
});

test("the launch summary distinguishes a fallback, preserves first observations and requires a reply", () => {
  const log = [
    "host: splash timeout at 30001 ms", "host: splash removed at 30404 ms",
    "host: Play controls at 31420 ms", "host: brain running at 31530 ms",
    "host: Play controls at 42000 ms",
  ];
  assert.throws(() => startup(log.join("\n")), /first brain state/);
  log.push("host: first brain state at 42100 ms");
  assert.deepEqual(startup(log.join("\n")), {
    reason: "splash timeout", revealMs: 30001, removedMs: 30404, controlsMs: 31420,
    runningMs: 31530, replyMs: 42100, trayMs: undefined,
  });
  log.push("page: first Sugar landing in 17 ms", "page: first Bitter landing in 171 ms, drop shadow in 20 ms");
  assert.deepEqual(startup(log.join("\n")).placement, { tool: "Sugar", landingMs: 17, shadowMs: undefined });
});

test("the first food placement needs a new rendered drop and a matching landing, independently of Tray selection", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.assign(globalThis, { document: { createElement: () => ({ getContext: blankCanvas }) } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "document", original);
    else Reflect.deleteProperty(globalThis, "document");
  });
  const [, shape] = frames().find(([, shape]) => shape.coarse)!;
  const { panel, tray, fader } = playRig(shape);
  const world = new World({ floor: { kind: "circle", r: 200 }, solids: [], patches: [], start: { x: 0, z: 0, yaw: 0 }, ceiling: 300 });
  const hands = new Hands(world), pantry = new Pantry(world);
  const handsView = new HandsView(new Scene(), world);
  t.after(() => handsView.dispose());
  const camera = new PerspectiveCamera();
  const body = { position: { x: 0, y: 0, z: 0 }, yaw: 0, onFeet: true };
  hands.movePointer(body.position, { x: 0, y: 1, z: 0 });
  const render = { frame: 0 };
  const game = {
    panel, tray, fader, hands, handsView, shape, life: { pantry }, stage: { renderer: { info: { render } } },
    canvas: { dataset: {} }, screen: "play", controlsVisible: true, time: 0,
  };
  let now = 0;
  const log: string[] = [];
  const postMessage = ({ console }: { console: string }) => log.push(`page: ${console}`);
  const listeners = new Set<(event: object) => void>();
  const framesDue: (() => void)[] = [];
  pageScript("counters").runInNewContext({
    __fly: game, webkit: { messageHandlers: { host: { postMessage } } },
    performance: { now: () => now }, innerWidth: shape.design.width, innerHeight: shape.design.height,
    addEventListener: (name: string, fn: (event: object) => void) => { if (name === "pointerup") listeners.add(fn); },
    removeEventListener: (name: string, fn: (event: object) => void) => { if (name === "pointerup") listeners.delete(fn); },
    requestAnimationFrame: (fn: () => void) => framesDue.push(fn),
    setInterval() {}, console: { warn() {}, error() {} },
  });
  const release = (extra: object = {}) => {
    const touch = { pointerType: "touch", isPrimary: true, target: game.canvas, clientX: 180, clientY: 300, ...extra };
    for (const fn of listeners) fn(touch);
  };
  const refresh = (ms: number, action: "draw" | "use" | "skip" = "draw") => {
    now += ms;
    if (action !== "skip") {
      const dt = ms / 1000;
      hands.update(dt, { use: action === "use", holding: false, eye: camera.position }, body, pantry);
      handsView.update(hands, pantry, camera, game.time += dt, dt, () => 0);
      hands.clearEvents();
      render.frame++;
    }
    for (const next of framesDue.splice(0)) next();
  };
  const key = tray.keyRect(1);
  release({ clientX: key.x + key.w / 2, clientY: key.y + key.h / 2 });
  selectTrayTool(hands, 1);
  refresh(16);
  release();
  refresh(16); // The touch missed. A later drop belongs to another input.
  release({ pointerType: "mouse" });
  refresh(20, "use");
  release(); // Already in flight.
  refresh(100);
  refresh(50);
  assert.deepEqual(log, ["page: first Tray change in 16 ms"]);
  release();
  refresh(80, "skip");
  release(); // Two releases in a single rendered frame. Neither timing is reliable.
  refresh(20, "use");
  refresh(160);
  assert.equal(log.length, 1, "a missed tap cannot claim the next tap's landing");
  release({ pointerType: "mouse" });
  release();
  refresh(20, "use");
  refresh(160);
  assert.equal(log.length, 1, "a missed tap cannot claim a mouse release queued in the same frame");
  release({ pointerType: "mouse" });
  refresh(20, "use");
  release();
  refresh(160); // A miss in the frame when the mouse drop lands.
  assert.equal(log.length, 1, "do not credit an earlier landing on the first observed frame");
  release();
  refresh(20, "use");
  hands.clear();
  refresh(20);
  assert.equal(log.length, 1, "an old landing at the same spot cannot confirm a cancelled drop");

  // A touch can place food with the controls faded and a mouse drop still falling.
  release({ pointerType: "mouse" });
  refresh(20, "use");
  game.controlsVisible = panel.root.visible = false;
  release();
  game.controlsVisible = panel.root.visible = true;
  refresh(9, "skip");
  handsView.opacity = 0;
  refresh(10, "use");
  handsView.opacity = 1;
  refresh(12);
  selectTrayTool(hands, 0);
  refresh(90);
  assert.equal(log.length, 1, "wait for the landing before reporting the shadow");
  refresh(46);
  assert.equal(listeners.size, 0);
  assert.equal(log[1], "page: first Bitter landing in 167 ms, drop shadow in 31 ms");
  const summary = startup([
    "host: first screen at 1 ms", "host: splash removed at 2 ms", "host: Play controls at 3 ms",
    "host: brain running at 4 ms", "host: first brain state at 5 ms", ...log,
  ].join("\n"));
  assert.deepEqual(summary.placement, { tool: "Bitter", landingMs: 167, shadowMs: 31 });
});

test("the bundled report targets the drawn Tray, Fader, Rewind and Shelf on phones and tablets", () => {
  const read = pageScript("read");
  for (const [label, shape] of frames()) {
    if (!shape.coarse) continue;
    const { width, height } = shape.design;
    const rig = playRig(shape);
    const camera = new PerspectiveCamera();
    camera.position.set(0, 0.75, 20);
    camera.updateMatrixWorld();
    const game = {
      ...rig, shape, screen: "play", controlsVisible: true, director: { camera },
      life: { body: { position: { x: 0, y: 0, z: 0 } } },
    };
    const sample = (extra: object = {}) => {
      const dataset = { screen: game.screen, drawn: "120", brainSpeed: "0.987" };
      const page = JSON.parse(read.runInNewContext({
        __fly: { ...game, ...extra }, __hostReport: { brainSimMs: 100, brainWallMs: 10 },
        document: { getElementById: () => ({ dataset }), visibilityState: "visible" },
        innerWidth: shape.width, innerHeight: shape.height, devicePixelRatio: 2,
      }));
      assert.deepEqual(page.dataset, dataset);
      const point = (key: string): [number, number] => {
        const target = page.targets[key];
        assert.ok(target?.length === 2 && target.every((n: number) => n >= 0 && n <= 1), `${label}: ${key}`);
        return [target[0] * width, target[1] * height];
      };
      return { point, page };
    };

    const body = fly();
    for (const input of Object.values(TOOL)) run(rig.recorder, body, 0.1, input);
    rig.draw();
    const live = sample();
    assert.deepEqual(live.page.inputs, [1, 2, 3, 4, 5]);
    assert.deepEqual(live.page.targets.fly, [0.5, 0.5]);
    assert.ok(Math.abs(live.point("hold")[1] - live.point("fly")[1] - 28) < 1e-6);
    assert.ok(contains(rig.tray.traceRect, ...live.point("trace")));
    for (const i of TRAY_TOOLS.keys()) assert.equal(rig.tray.hit(...live.point("tray:" + i)), i, label);
    for (const i of STOPS.keys()) {
      const [x, y] = live.point("depth:" + i);
      assert.ok(Math.abs(y - rig.fader.stopY(i)) < 1e-6, label);
      let chosen = -1;
      rig.fader.onDepth = depth => { chosen = depth; };
      assert.ok(rig.fader.press(x, y), label);
      rig.fader.release(y);
      assert.equal(chosen, i, label);
    }
    const faded = sample({ controlsVisible: false });
    assert.deepEqual(Object.keys(faded.page.targets), ["cancel"]);
    assert.equal(rig.tray.hit(...faded.point("cancel")), 2, label);

    const layout = cardLayout(shape);
    const replay = sample({ replaying: true, why: { bounds: layout.bounds } });
    for (const key of ["play", "close"] as const) {
      const [x, y] = replay.point(key);
      assert.ok(contains(layout[key], x - layout.bounds.x, y - layout.bounds.y), label);
    }

    const { layer, shelf, step } = screenRig(shape);
    const calls: Array<number | string | null> = [];
    const screen = shelf("full", { setLight: (h) => calls.push(h), choose: (id) => calls.push(id) });
    game.screen = "shelf";
    const plate = sample({ screens: { shelf: screen }, ui: layer });
    assert.deepEqual(plate.page.places, [
      ["place:lab", "Lab bench"], ["place:picnic", "Garden table"], ["place:windowsill", "Windowsill"], ["place:restaurant", "Café table"],
    ]);
    for (const key of ["noon", "light", "place:lab"]) {
      const [x, y] = plate.point(key);
      const hit = layer.hitAt(x, y, 0, "shelf")?.screen;
      assert.ok(hit, label);
      const p = { x, y, hit, dx: 0, dy: 0 };
      screen.point({ ...p, type: "down", tap: false });
      screen.point({ ...p, type: "up", tap: true });
      step(screen, 30);
    }
    assert.deepEqual(calls, [12, null, "lab"], label);
  }
});

test("the iOS diagnostic keeps both ends of a hidden interval even with no intervening report", () => {
  let now = 1000;
  let hiddenChanged: () => void = () => assert.fail("no observer");
  const listeners = new Map<string, () => void>();
  const canvas = { dataset: { hidden: "false", drawn: "" } };
  const life = { time: 2 };
  const context = {
    __fly: { life }, __hostReport: { lastHidden: undefined as unknown },
    Date: { now: () => now },
    document: { getElementById: () => canvas },
    addEventListener: (event: string, listener: () => void) => listeners.set(event, listener),
    MutationObserver: class {
      constructor(callback: () => void) { hiddenChanged = callback; }
      observe(target: object, options: MutationObserverInit) {
        assert.equal(target, canvas);
        assert.equal(options.attributeFilter?.join(), "data-hidden");
      }
    },
    requestAnimationFrame() {}, setInterval() {}, console: { warn() {}, error() {} },
  };
  pageScript("counters").runInNewContext(context);
  listeners.get("DOMContentLoaded")!();
  const visibility = (hidden: boolean) => {
    canvas.dataset.hidden = String(hidden);
    hiddenChanged();
  };
  // The page can start out hidden before a single frame has been published.
  visibility(true);
  canvas.dataset.drawn = "11";
  visibility(false);
  assert.equal(context.__hostReport.lastHidden, undefined);
  visibility(true);
  now += 2000;
  visibility(true); // Page can publish again while releasing a wake lock.
  now += 3000;
  visibility(false);
  const pause = () => JSON.parse(JSON.stringify(context.__hostReport.lastHidden));
  assert.deepEqual(pause(), { count: 1, ms: 5000, lifeMs: 0, drawn: 0 });
  // A broken pause must remain visible to the test, even after another report.
  visibility(true);
  now += 1000;
  life.time += 0.5;
  canvas.dataset.drawn = "15";
  visibility(false);
  visibility(false);
  assert.deepEqual(pause(), { count: 2, ms: 1000, lifeMs: 500, drawn: 4 });
});
