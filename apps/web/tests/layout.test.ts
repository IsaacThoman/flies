import assert from "node:assert/strict";
import { test } from "node:test";
import { HitMap } from "@fly/ui";
import { TV_FRAME } from "../src/display.ts";
import type { Frame } from "../src/display.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { hudLayout, loadingLayout, safeRect } from "../src/ui/layout.ts";
import { LOADING_HITS, drawBrainFailure } from "../src/ui/loading.ts";
import type { Rect } from "../src/ui/layout.ts";
import NOTICES from "../src/ui/notices.json" with { type: "json" };
import { AboutScreen } from "../src/ui/shell/about.ts";
import { HomeScreen } from "../src/ui/shell/home.ts";
import { SoonScreen } from "../src/ui/shell/soon.ts";
import { SettingsScreen } from "../src/ui/shell/settings.ts";
import { kitRig } from "./shell-rig.ts";
import type { Shell } from "../src/ui/screens/types.ts";
import { blankCanvas } from "./canvas.ts";
import { frames } from "./shapes.ts";

const inside = (r: Rect, a: Rect, slack = 0.5) => r.x >= a.x - slack && r.y >= a.y - slack && r.x + r.w <= a.x + a.w + slack && r.y + r.h <= a.y + a.h + slack;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function shell(frame: Frame, glyphs: Shell["glyphs"] = null, online = true): Shell {
  return {
    settings: { ...DEFAULT_SETTINGS },
    maxFlies: 4,
    brain: { status: "running", neurons: 166700, connections: 6242118, state: null } as unknown as Shell["brain"],
    meter: { history: new Float32Array(120), head: 0, spikesPerSecond: 0, active: 0, speed: 1 } as unknown as Shell["meter"],
    life: { sensed: { loomLeft: 0, loomRight: 0, touch: 0, bumpLeft: 0, bumpRight: 0, wind: 0, sweet: 0, grounded: true, light: null }, activity: "resting" } as unknown as Shell["life"],
    smellMemory: () => null,
    weatherOutside: false,
    weatherAttribution: () => null,
    shape: frame,
    glyphs,
    open() {},
    back() {},
    play() {},
    watch() {},
    applySettings() {},
    canPlayOnline: online,
    table: null,
    tableEnded: null,
    knock: null,
    door() {},
    here: "picnic",
    rooms: null,
    typing: null,
    canShare: true,
    startRoom() {},
    joinRoom() {},
    shareTable: async () => "failed",
    removeFly() {},
    visiting: true,
    goHome() {},
  };
}

/** Equal to the hundredth of a design unit. */
function near(actual: Record<string, number>, expected: Record<string, number>) {
  for (const key of Object.keys(expected)) assert.ok(Math.abs(actual[key] - expected[key]) < 0.01, `${key}: ${actual[key]}, expected ${expected[key]}`);
}

test("a brain's failure panel: where it always was on the TV, and at every shape inside the safe area, with Try again a finger can press", () => {
  const tv = loadingLayout(TV_FRAME);
  near(tv.failure, { x: 167, y: 253.41, w: 520, h: 150 });
  near(tv.retry, { x: 337, y: 357.41, w: 180, h: 34 });
  const failed = { status: "failed", error: "", neurons: 0, failure: "download", phase: "download", progress: 0.4, source: { received: 4e6, total: 14.2e6, from: "network" }, retry() {} } as unknown as Parameters<typeof drawBrainFailure>[1];
  for (const [name, frame] of frames()) {
    const l = loadingLayout(frame);
    const a = safeRect(frame);
    for (const [part, r] of Object.entries({ failure: l.failure, retry: l.retry })) assert.ok(inside(r, a), `${name}: the ${part} inside the safe area`);
    assert.ok(inside(l.retry, l.failure), `${name}: Try again inside its panel`);
    assert.ok(l.wordmark.y + l.wordmark.size * 0.25 <= l.failure.y && l.wordmark.y - l.wordmark.size * 0.8 >= a.y, `${name}: the name clear of the panes, inside the safe area`);
    if (frame.coarse) assert.ok(l.retry.h * frame.unit >= 42 && l.retry.w * frame.unit >= 120, `${name}: Try again ${(l.retry.w * frame.unit).toFixed(0)}×${(l.retry.h * frame.unit).toFixed(0)} px`);
    const hits = new HitMap();
    hits.begin("loading");
    drawBrainFailure(blankCanvas(), failed, l, hits);
    const hit = hits.at(l.retry.x + l.retry.w / 2, l.retry.y + l.retry.h / 2);
    assert.equal(hit?.kind, LOADING_HITS.retry, `${name}: Try again is where it is drawn`);
  }
});








test("the TV HUD keeps to the title-safe area: the badge and Home at the top, the hand in the middle", () => {
  const hud = hudLayout(TV_FRAME, true);
  // About 5% in from each side, and on the title-safe line at the top and bottom, where a television may cut the picture.
  near(hud.badge, { x: 854 * 0.045, y: 60 / 2.25, w: 240, h: 48 });
  near(hud.home, { x: 854 - 854 * 0.045 - 52, y: 60 / 2.25, w: 52, h: 52 });
  near({ x: hud.hand.x + hud.hand.w / 2 }, { x: 427 });
  near({ y: hud.hand.y + hud.hand.h, name: hud.nameY }, { y: 415.33, name: 423.33 });
  assert.ok(hud.topRight > hud.home.y + hud.home.h);
  assert.ok(hudLayout(TV_FRAME).topRight < hud.home.y + hud.home.h, "a remote leaves room at the top right");
});

test("Play HUD and the full eye picture fit the safe area without overlap", () => {
  for (const [name, frame] of [["TV", TV_FRAME] as const, ...frames()]) {
    const hud = hudLayout(frame, true);
    const parts = Object.entries({
      badge: hud.badge, home: hud.home, hand: hud.hand, weather: hud.weather, hint: hud.hint, picture: hud.picture,
      name: { x: hud.cx - 100, w: 200, y: hud.nameY, h: 30 },
    });
    for (const [i, [id, rect]] of parts.entries()) {
      assert.ok(rect.w > 0 && rect.h > 0 && inside(rect, safeRect(frame)), `${name}: ${id} inside safe area`);
      for (const [other, r] of parts.slice(i + 1)) assert.ok(!overlaps(rect, r), `${name}: ${id} and ${other}`);
    }
    if (frame.coarse) {
      assert.ok(hud.home.w * frame.unit >= 44, name);
      assert.ok(hud.weather.w * frame.unit >= 44, name);
    }
  }
});

test("Settings keeps the tab targets and Back inside the safe area while rows can scroll", () => {
  for (const [name, frame] of [["TV", TV_FRAME] as const, ...frames()]) {
    const { kit, layer, step } = kitRig(frame);
    const screen = new SettingsScreen(shell(frame), kit);
    screen.layout(frame);
    screen.show();
    screen.enter();
    screen.access({ id: `page:${screen.tab}`, action: "focus" });
    step((dt) => screen.update(dt));
    const pane = screen.pane!;
    assert.ok(inside(pane, safeRect(frame)), name);
    const controls = ["page:screensaver", "page:display", "page:controls", "page:about", "back"];
    for (const id of controls) {
      const bounds = screen.surface.widgets.get(id)!.bounds({ x: 0, y: 0, w: 0, h: 0 });
      assert.ok(inside(bounds, pane), `${name}: ${id}`);
      assert.equal(layer.hitAt(bounds.x + bounds.w / 2, bounds.y + bounds.h / 2, 0, screen.id)?.hit.id, id);
    }
    screen.access({ id: "page:display", action: "activate" });
    screen.access({ id: "stats", action: "focus" });
    step((dt) => screen.update(dt));
    const stats = screen.surface.widgets.get("stats")!.bounds({ x: 0, y: 0, w: 0, h: 0 });
    assert.equal(layer.hitAt(stats.x + stats.w / 2, stats.y + stats.h / 2, 0, screen.id)?.hit.id, "stats", name);
    const tab = screen.surface.widgets.get("page:display")!.bounds({ x: 0, y: 0, w: 0, h: 0 });
    assert.ok(!overlaps(tab, stats), name);
  }
});

test("About keeps its reading and notice controls safe and every notice reachable by remote", () => {
  for (const [name, frame] of [["TV", TV_FRAME] as const, ...frames()]) {
    const { kit, layer, step } = kitRig(frame);
    const screen = new AboutScreen(shell(frame), kit);
    screen.layout(frame);
    screen.show();
    const tick = () => step((dt) => screen.update(dt));
    const check = (id: string) => {
      const { x, y, w, h } = screen.surface.widgets.get(id)!.bounds({ x: 0, y: 0, w: 0, h: 0 });
      assert.ok(inside({ x, y, w, h }, safeRect(frame)), `${name}: ${id}`);
      assert.equal(layer.hitAt(x + w / 2, y + h / 2, 0, screen.id)?.hit.id, id, name);
    };
    tick();
    assert.ok(inside(screen.pane!, safeRect(frame)), name);
    check("acknowledgements");
    check("back");

    screen.press("select", false);
    tick();
    check("next-notice");
    check("previous-notice");
    const d: DOMStringMap = {};
    for (let i = 0; i < NOTICES.length; i++) {
      screen.publish(d);
      assert.equal(d.acknowledgement, String(i), name);
      screen.press("right", false);
    }
    screen.press("back", false);
    screen.publish(d);
    assert.equal(d.acknowledgement, "", name);
  }
});

test("Home makes the fly's book, Notebook and Album reachable by remote", () => {
  const destinations = ["fly-book", "notebook", "album"];
  for (const [steps, target] of destinations.entries()) {
    const game = shell(TV_FRAME, "remote");
    const opened: string[] = [];
    game.open = (id) => { opened.push(id); };
    game.openFlyBook = () => {};
    const { kit, step } = kitRig();
    const home = new HomeScreen(game, kit, new SoonScreen(game, kit));
    home.layout(TV_FRAME);
    home.show();
    home.enter();
    home.surface.showFocus(true);
    step((dt) => home.update(dt));
    for (let i = 0; i < steps; i++) home.press("right", false);
    home.press("select", false);
    step((dt) => home.update(dt));
    assert.deepEqual(opened, [target]);
  }
});
