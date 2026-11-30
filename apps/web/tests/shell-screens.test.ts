import assert from "node:assert/strict";
import { test } from "node:test";
import { Group, Kit, UiLayer } from "@fly/ui";
import type { Hit, Widget } from "@fly/ui";
import { TV_FRAME, frameFor } from "../src/display.ts";
import { Notebook } from "../src/notebook/notebook.ts";
import { newRecap } from "../src/fly-record.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import type { Point, ScreenId, Shell } from "../src/ui/screens/types.ts";
import { hudLayout } from "../src/ui/layout.ts";
import { SyncScreen } from "../src/ui/screens/sync.ts";
import type { SyncView } from "../src/ui/screens/sync.ts";
import { AboutScreen, noticeWrap } from "../src/ui/shell/about.ts";
import { ReturnCard, returnStory } from "../src/ui/shell/return-card.ts";
import { SettingsScreen } from "../src/ui/shell/settings.ts";
import { SoonScreen } from "../src/ui/shell/soon.ts";
import type { KitScreen } from "../src/ui/shell/screen.ts";
import { blankCanvas } from "./canvas.ts";

function setup(frame = TV_FRAME, maxFlies = 3, weatherOutside = true) {
  const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
  const layer = new UiLayer(make);
  layer.resize(frame.design.width, frame.design.height, frame.design.width, frame.design.height);
  const kit = new Kit(layer, make);
  const settings = { ...DEFAULT_SETTINGS };
  const calls: (ScreenId | "back" | "apply")[] = [];
  const shell = {
    shape: frame, maxFlies, weatherOutside, settings,
    weatherAttribution: () => null,
    applySettings: () => calls.push("apply"),
    open: (id: ScreenId) => calls.push(id),
    back: () => calls.push("back"),
  } as unknown as Shell;

  function step(screen: KitScreen, count = 1) {
    for (let i = 0; i < count; i++) {
      screen.update(1 / 60);
      layer.update(1 / 60);
    }
  }

  function open(screen: KitScreen) {
    screen.layout(frame);
    screen.show();
    screen.enter();
    step(screen, 60);
  }

  function tap(screen: KitScreen, widget: Widget) {
    const { x, y, w, h } = widget.bounds({ x: 0, y: 0, w: 0, h: 0 });
    const px = x + w / 2;
    const py = y + h / 2;
    const hit = layer.hitAt(px, py, 0, screen.id)?.screen ?? null;
    assert.equal(hit?.id, widget.id);
    screen.point(point("down", px, py, 0, hit));
    screen.point(point("up", px, py, 0, hit));
  }

  return { kit, layer, shell, settings, calls, open, step, tap };
}

function point(type: Point["type"], x: number, y: number, dy = 0, hit: Hit | null = null): Point {
  return { type, x, y, dy, dx: 0, hit, tap: type === "up" };
}

test("Settings groups follow remote focus and return to the selected tab", () => {
  const { kit, shell, open, step, tap, calls } = setup();
  const screen = new SettingsScreen(shell, kit);
  open(screen);
  screen.press("right", false);
  assert.equal(screen.tab, "screensaver");
  screen.press("right", false);
  assert.equal(screen.tab, "display");
  screen.press("down", false);
  assert.equal(screen.focusId, "eyesInset");
  screen.press("up", false);
  assert.equal(screen.focusId, "page:display");

  const d: DOMStringMap = {};
  screen.publish(d);
  assert.equal(d.tab, "display");
  step(screen, 60);
  tap(screen, screen.surface.widgets.get("page:about")!);
  assert.equal(screen.tab, "about");
  assert.deepEqual(screen.surface.describe().filter((item) => item.group === "about").map((item) => item.id), ["about"]);
  assert.equal(screen.surface.describe().find((item) => item.kind === "tab" && item.selected)?.id, "page:about");
  screen.access({ id: "about", action: "activate" });
  assert.deepEqual(calls, ["about"]);
});

test("Settings writes choices once and reloads every group on re-entry", () => {
  const { kit, shell, settings, calls, open } = setup();
  const screen = new SettingsScreen(shell, kit);
  open(screen);
  screen.access({ id: "wallpaperAfter", action: "focus" });
  screen.press("left", false);
  assert.equal(settings.wallpaperAfter, 60);

  screen.access({ id: "wallpaperAfter", action: "value", value: 4 });
  assert.equal(settings.wallpaperAfter, 300);
  screen.access({ id: "wallpaperAfter", action: "value", value: 99 });
  assert.deepEqual(calls, ["apply", "apply"]);
  screen.access({ id: "page:controls", action: "activate" });
  screen.access({ id: "hints", action: "activate" });
  assert.equal(settings.hints, false);
  const hints = screen.surface.describe().find(({ id }) => id === "hints");
  assert.equal(hints?.kind, "switch");
  assert.equal(hints.checked, false);
  assert.deepEqual(calls, ["apply", "apply", "apply"]);

  screen.hide();
  settings.wallpaperAfter = 15;
  settings.hints = true;
  screen.enter();
  screen.show();
  assert.equal(screen.tab, "controls");
  assert.equal(screen.surface.describe().find(({ id }) => id === "hints")?.checked, true);
  screen.access({ id: "page:screensaver", action: "activate" });
  assert.equal(screen.surface.describe().find(({ id }) => id === "wallpaperAfter")?.value, 0);
  assert.deepEqual(calls, ["apply", "apply", "apply"]);
});

test("Settings scrolls the focused row into the clip across frame shapes", () => {
  const frames = [
    TV_FRAME,
    frameFor(376, 816, { top: 47, right: 0, bottom: 34, left: 0 }, true),
    frameFor(816, 376, { top: 0, right: 47, bottom: 21, left: 47 }, true),
    frameFor(1366, 1024, undefined, true),
  ];
  for (const frame of frames) {
    const { kit, shell, open, step, layer } = setup(frame);
    const screen = new SettingsScreen(shell, kit);
    open(screen);
    screen.access({ id: "page:display", action: "activate" });
    screen.access({ id: `page:${screen.tab}`, action: "focus" });
    step(screen);
    const row = screen.surface.widgets.get("stats")!;
    const clip = row.root.parent!.parent!;
    const box = { x: 0, y: 0, w: 0, h: 0 };
    assert.ok(row.bounds(box).y + box.h > clip.wy + clip.h);
    for (let i = 0; i < 10; i++) screen.press("down", false);
    assert.equal(screen.focusId, "stats");
    step(screen, 1);
    assert.ok(row.drawnBounds(box).y + box.h > clip.wy + clip.h, "it scrolls in, not jumps");
    assert.ok(row.bounds(box).y + box.h <= clip.wy + clip.h, "it is going into the clip");
    step(screen, 60);
    assert.ok(row.drawnBounds(box).y >= clip.wy);
    assert.ok(box.y + box.h <= clip.wy + clip.h);
    assert.equal(layer.hitAt(box.x + box.w / 2, box.y + box.h / 2, 0, screen.id)?.hit.id, "stats");

    const first = screen.surface.widgets.get("eyesInset")!.bounds({ x: 0, y: 0, w: 0, h: 0 });
    assert.ok(first.y < clip.wy);
    assert.notEqual(layer.hitAt(first.x + first.w / 2, first.y + first.h / 2, 0, screen.id)?.hit.id, "eyesInset");
  }
});

test("Settings omits unavailable weather and companion fly controls", () => {
  const { kit, shell, open } = setup(TV_FRAME, 1, false);
  const screen = new SettingsScreen(shell, kit);
  open(screen);
  const ids = screen.surface.describe().map((item) => item.id);
  assert.ok(!ids.includes("realWeather"));
  assert.ok(!ids.includes("flies"));
});

test("About scrolls in line steps and restores the article after notices", () => {
  const { kit, shell, open, calls, step, layer, tap } = setup();
  const screen = new AboutScreen(shell, kit);
  open(screen);
  const d: DOMStringMap = {};
  screen.publish(d);
  assert.equal(d.aboutScroll, "0");
  screen.point(point("wheel", TV_FRAME.design.width / 2, TV_FRAME.design.height / 2, 5));
  step(screen);
  assert.equal(layer.drawn, 0);
  screen.press("down", false);
  step(screen);
  assert.equal(layer.drawn, 1);
  screen.publish(d);
  const reading = Number(d.aboutScroll);
  assert.equal(reading, 74);

  screen.press("right", false);
  screen.publish(d);
  assert.equal(d.acknowledgement, "0");
  assert.equal(d.aboutScroll, "0");
  screen.press("down", false);
  screen.publish(d);
  assert.ok(Number(d.aboutScroll) > 0);
  step(screen, 60);
  tap(screen, screen.surface.widgets.get("next-notice")!);
  screen.publish(d);
  assert.equal(d.acknowledgement, "1");
  assert.equal(d.aboutScroll, "0");
  screen.press("back", false);
  screen.publish(d);
  assert.equal(d.acknowledgement, "");
  assert.equal(Number(d.aboutScroll), reading);
  assert.deepEqual(calls, []);

  step(screen);
  tap(screen, screen.surface.widgets.get("acknowledgements")!);
  screen.publish(d);
  assert.equal(d.acknowledgement, "0");
  screen.press("back", false);
  const { width, height } = TV_FRAME.design;
  screen.point(point("down", width / 2, height / 2));
  screen.point(point("drag", width / 2, height / 2 - 50, -50));
  screen.publish(d);
  assert.equal(Number(d.aboutScroll), reading + 50);
  screen.press("back", false);
  assert.deepEqual(calls, ["back"]);
});

test("About wraps long licence URLs without dropping characters", () => {
  const url = "https://example.org/licenses/a-long-token-without-spaces-or-hyphens-to-wrap-on";
  const g = blankCanvas();
  const lines = noticeWrap(g, url, 180, 16);
  assert.ok(lines.every((line) => g.measureText(line).width <= 180));
  assert.equal(lines.join(""), url);
});

test("Soon returns by remote and pointer", () => {
  const { kit, shell, calls, open, tap } = setup();
  const screen = new SoonScreen(shell, kit);
  screen.about("settings-about", "About");
  open(screen);
  screen.press("back", true);
  screen.press("back", false);
  screen.press("select", false);
  tap(screen, screen.surface.widgets.get("back")!);
  assert.deepEqual(calls, ["back", "back", "back"]);
});

test("an iCloud handoff puts Bring back first and keeps actions inside a short screen", () => {
  const frame = frameFor(568, 320, { top: 4, right: 12, bottom: 8, left: 12 }, true);
  const { kit, shell, open, step, tap } = setup(frame);
  const actions: string[] = [];
  let transfer = false;
  const sync = new SyncScreen(Object.assign(shell, {
    syncView: (): SyncView => transfer ? {
      title: "Transfer code ready",
      detail: "Open the code or file on the other screen.",
      icon: "share",
      canGoBack: true,
      actions: [
        { id: "transfer-copy", label: "Copy code", icon: "share" },
        { id: "transfer-file", label: "Export file", icon: "save" },
        { id: "transfer-paste", label: "Paste code", icon: "pencil" },
        { id: "transfer-read", label: "Import file", icon: "save" },
      ],
    } : {
      title: "Pip is on the iPhone",
      detail: "Bring your fly back to this screen.",
      icon: "settings-display",
      canGoBack: false,
      actions: [
        { id: "icloud-open", label: "Bring back", icon: "home-fly" },
        { id: "icloud-local", label: "Play locally", icon: "place-house" },
        { id: "transfer-open", label: "Transfer fly", icon: "share" },
      ],
    },
    syncAction: (id: string) => { actions.push(id); return true; },
  }), kit);
  open(sync);
  assert.equal(sync.accessName, "Pip is on the iPhone");
  assert.equal(sync.focusedId, "icloud-open");
  assert.ok(!sync.surface.describe().some((item) => item.id === "back"));
  sync.press("select", false);
  step(sync, 60);
  tap(sync, sync.surface.widgets.get("transfer-open")!);
  transfer = true;
  sync.refresh();
  step(sync, 60);
  for (const item of sync.surface.describe()) {
    const button = sync.surface.widgets.get(item.id)!;
    const { x, y, w, h } = button.bounds({ x: 0, y: 0, w: 0, h: 0 });
    assert.ok(x >= frame.safe.left && y >= frame.safe.top && x + w <= frame.design.width - frame.safe.right && y + h <= frame.design.height - frame.safe.bottom);
  }
  tap(sync, sync.surface.widgets.get("transfer-read")!);
  assert.deepEqual(actions, ["icloud-open", "transfer-open", "transfer-read"]);
});

const picnicDay = { place: "picnic", period: "day" } as const;
const date = "2026-11-30";

test("the return recap clears the hand controls on a short landscape phone", () => {
  const frame = frameFor(568, 320, undefined, true);
  const layout = hudLayout(frame);
  const { kit } = setup(frame);
  const card = new ReturnCard(kit, kit.layer.add(new Group()));
  const notebook = new Notebook(null, "fly");
  card.layout(layout);
  const recap = { ...newRecap(), seconds: 4 * 3600, hunger: 0.9, hungerRose: true, thirst: 0.8, thirstRose: true, slept: 3 * 3600 };
  card.show(returnStory(recap, notebook.state, date, picnicDay));
  assert.ok(card.root.y + card.root.h <= layout.hand.y);
  assert.equal(card.announcement, "4 h away. Slept 3 h. Got hungry. Got thirsty. In reach. Jam. 0 of 3 sightings.");
  assert.equal(card.update(15, false), false);
  assert.equal(card.announcement, "");
  assert.equal(card.update(0.1, true), false);
  assert.match(card.announcement, /^4 h away/);
});

test("return lines require modeled sleep or a rise to a notable need", () => {
  const notebook = new Notebook(null, "fly");
  const recap = { ...newRecap(), seconds: 72 * 3600, hunger: 0.7, hungerRose: true, thirst: 0.9, thirstRose: false, slept: 59 };
  const story = () => returnStory(recap, notebook.state, date, picnicDay);
  assert.deepEqual(story().lines, []);
  recap.slept = 13 * 3600;
  assert.deepEqual(story().lines.map(({ text }) => text), ["Slept each night"]);
  recap.seconds = 24 * 3600;
  assert.deepEqual(story().lines.map(({ text }) => text), ["Slept 13 h"]);
  recap.seconds = 48 * 3600;
  recap.slept = 37 * 3600;
  assert.deepEqual(story().lines.map(({ text }) => text), ["Slept 37 h"]);
});

test("the return only shows the nearest seal if close or plausible, and hides a finished trio", () => {
  const notebook = new Notebook(null, "fly");
  const at = new Date(2026, 10, 30, 12).getTime();
  const story = () => returnStory(newRecap(), notebook.state, date, picnicDay);
  notebook.grant("meal:honey", at - 1, "fly", "picnic");
  assert.equal(story().reach?.icon, "piece-dish-blue");
  assert.equal(returnStory(newRecap(), notebook.state, date, { ...picnicDay, building: false }).reach, undefined);
  for (const id of ["meal:orange", "meal:lemonade", "meal:strawberry juice"]) notebook.grant(id, at - 1, "fly", "picnic");
  assert.equal(story().reach?.progress, "Almost open");
  notebook.watchDay(date, picnicDay, at);
  assert.equal(story().today.length, 3);
  for (const { id } of story().today) notebook.grant(id, at + 1, "fly", "picnic");
  assert.deepEqual(story().today, []);
  const state = notebook.state;
  const id = state.today!.entries[0];
  const grant = state.grants[id]!;
  const synced = { ...state, grants: { ...state.grants, [id]: [at - 1, grant[1], grant[2]] as const } };
  assert.deepEqual(returnStory(newRecap(), synced, date, picnicDay).today, []);
});
