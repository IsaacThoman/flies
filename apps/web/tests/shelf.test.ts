import assert from "node:assert/strict";
import { test } from "node:test";
import { Card, HitMap, Scrim, Sprite, uiPreferences } from "@fly/ui";
import { MenuAccess } from "../src/accessibility/model.ts";
import { TV_FRAME, frameFor } from "../src/display.ts";
import type { Frame } from "../src/display.ts";
import type { Game } from "../src/game.ts";
import { availablePlaces } from "../src/instrument.ts";
import { DEFAULT_SETTINGS, WALLPAPER_DELAYS } from "../src/settings.ts";
import type { SmellMemoryReading } from "../src/smell-memory.ts";
import { safeRect } from "../src/ui/layout.ts";
import NOTICES from "../src/ui/notices.json" with { type: "json" };
import { SyncScreen } from "../src/ui/screens/sync.ts";
import type { SyncView } from "../src/ui/screens/sync.ts";
import type { Point, Shell } from "../src/ui/screens/types.ts";
import { AboutScreen } from "../src/ui/shell/about.ts";
import { ShelfScreen } from "../src/ui/shell/shelf.ts";
import { CAVEAT } from "../src/ui/shell/shelf-dials.ts";
import { blankCanvas, writtenOn } from "./canvas.ts";
import { frames } from "./shapes.ts";
import { kitRig, screenRig } from "./shell-rig.ts";

const full = availablePlaces("full");
const tv = availablePlaces("tv");
const web = availablePlaces("web");
const phone = new Map(frames()).get("a small phone upright")!;

function reading(smell: string, sweet: number | null, fright: number | null): SmellMemoryReading {
  return { smell, sweet, fright, edges: { sweet: 1, fright: 1 }, kcs: 1 };
}

const changed = [reading("banana", 0.25, 0.004), reading("fruit", 0.05, null), reading("fly food", 0.32, 0.6)];
const met = changed.map(({ smell }) => smell);

function setup(frame: Frame = TV_FRAME, places = full, extras = true, syncLabel = extras ? "iCloud & transfer" : undefined) {
  const { layer, kit, step: animate } = kitRig(frame);
  const settings = { ...DEFAULT_SETTINGS };
  const saved = {
    here: places[0], light: null as number | null, night: false,
    memory: null as SmellMemoryReading[] | null, met,
  };
  const life = { hunger: { level: 0.24 }, rhythm: { pressure: 0.38 } as { pressure: number } | null };
  const calls: (string | number | null)[] = [];
  const shell = {
    shape: frame, glyphs: frame.coarse ? null : "remote", settings, life,
    get here() { return saved.here; },
    weatherOutside: extras, syncLabel,
    smellMemory: () => saved.memory, applySettings: () => calls.push("apply"),
    open: (id: string) => calls.push(id), back: () => calls.push("back"),
  } as unknown as Shell;
  const screen = new ShelfScreen(shell, kit, {
    places, getNight: () => saved.night, getLight: () => saved.light, metSmells: () => saved.met,
    setLight: (hour) => { calls.push(hour); saved.light = hour; },
    choose: (id) => calls.push(id),
  });
  function step(count = 60) {
    animate((dt) => screen.update(dt), count);
  }
  screen.layout(frame);
  screen.show();
  screen.enter();
  step();

  const item = (id: string) => screen.accessItems().find((it) => it.id === id);
  const box = (id: string) => screen.surface.widgets.get(id)!.drawnBounds({ x: 0, y: 0, w: 0, h: 0 });
  function target(id: string, across = 0.5): Point {
    const b = box(id);
    const x = b.x + b.w * across, y = b.y + b.h / 2;
    const hit = layer.hitAt(x, y, 0, screen.id)?.screen;
    assert.equal(hit?.id, id);
    return { x, y, dx: 0, dy: 0, hit: { ...hit }, tap: false, type: "down" };
  }
  function tap(id: string, across = 0.5) {
    const p = target(id, across);
    screen.point(p);
    screen.point({ ...p, type: "up", tap: true });
    step();
  }
  function swipe(id: string, dx: number, type: "cancel" | "up" = "up") {
    const p = target(id);
    screen.point(p);
    screen.point({ ...p, type: "drag", x: p.x + dx, dx });
    step(1);
    screen.point({ ...p, type, x: p.x + dx, dx });
    step();
  }
  return { layer, kit, shell, screen, settings, saved, life, calls, step, item, box, target, tap, swipe };
}

test("Shelf lists just this edition’s places and controls, and opens on the world left behind", () => {
  for (const places of [web, tv, full]) {
    const { screen, saved, item, calls } = setup(TV_FRAME, places, places !== web);
    assert.deepEqual(screen.accessItems().filter((it) => it.group === "Places").map((it) => it.id),
      places.map((p) => "place:" + p));
    assert.equal(!!item("sync"), places !== web);
    assert.equal(!!item("weather"), places !== web);
    assert.equal(screen.focusId, "place:lab");
    for (let i = 1; i < places.length; i++) {
      screen.press("right", false);
      assert.equal(screen.focusId, "place:" + places[i]);
      assert.equal(item("place:lab")?.selected, true);
      assert.equal(item(screen.focusId)?.selected, false);
    }
    screen.press("select", true);
    screen.press("back", false);
    screen.press("playPause", false);
    assert.deepEqual(calls, []);
    screen.press("select", false);
    saved.here = places.at(-1)!;
    assert.deepEqual(calls, [saved.here]);
    screen.enter();
    assert.equal(screen.focusId, "place:" + saved.here);
    assert.deepEqual(screen.accessItems().filter((it) => it.group === "Places" && it.selected).map((it) => it.id), [screen.focusId]);
  }
});

test("Return to fly is the last accessible action exactly once and only has a key on pointer screens", () => {
  for (const [frame, places, extras] of [[TV_FRAME, tv, true], [phone, full, true], [frameFor(1280, 720), web, false]] as const) {
    const { screen, shell, calls, step, layer } = setup(frame, places, extras);
    const access = new MenuAccess({
      screen: "shelf", screens: { shelf: screen }, back: shell.back, accessInput() {}, menuChanged() {},
    } as unknown as Game);
    const { items } = access.read();
    assert.deepEqual(items.map((item) => item.id), [
      ...places.map((id) => "place:" + id), "light", "hunger", "pressure", "pace", "delay",
      ...(extras ? ["weather", "about", "sync"] : ["about"]), "back",
    ]);
    assert.equal(items.at(-1)?.name, "Return to fly");
    const key = screen.surface.widgets.get("back");
    assert.equal(!!key, frame !== TV_FRAME);
    const before = layer.atlas.draws;
    access.send({ id: "back", action: "focus" });
    step();
    assert.deepEqual(calls, []);
    assert.equal(access.read().focus, key ? "back" : "place:lab");
    if (key) {
      assert.ok(key.focused);
      assert.ok(layer.quads.some((q) => q.parent === key.root && q.visible && !q.culled && q.x < 0 && q.y < 0));
    }
    assert.equal(layer.atlas.draws, before);
    access.send({ id: "back", action: "activate" });
    assert.deepEqual(calls, ["back"]);
  }
});

test("Pointing hides keyboard focus and only a complete tap on the backdrop or exit returns to play", () => {
  for (const frame of [phone, frameFor(1280, 720)]) {
    const { screen, step, tap, calls, target } = setup(frame, full, false);
    const place = screen.surface.widgets.get("place:lab")!;
    assert.equal(place.focused, !frame.coarse);
    screen.press("right", false);
    step();
    assert.equal(screen.focusId, "place:picnic");
    const pane = screen.pane!;
    const outside: Point = { type: "down", x: pane.x - 2, y: pane.y + pane.h / 2, dx: 0, dy: 0, tap: false, hit: null };
    const inside = { ...outside, x: pane.x + 2 };
    const exit = target("back");
    screen.point(exit);
    screen.point({ ...exit, type: "cancel" });
    assert.equal(screen.focusId, "");
    assert.ok([...screen.surface.widgets.values()].every((key) => !key.focused));
    for (const [start, end] of [[outside, inside], [inside, outside], [inside, inside]]) {
      screen.point(start);
      screen.point({ ...end, type: "up", tap: true });
    }
    screen.point(outside);
    screen.point({ ...outside, type: "cancel" });
    screen.point(outside);
    screen.point({ ...outside, type: "up", dy: 90 });
    assert.deepEqual(calls, []);
    screen.point(outside);
    screen.point({ ...outside, type: "up", tap: true });
    assert.deepEqual(calls, ["back"]);
    tap("back");
    assert.deepEqual(calls, ["back", "back"]);
  }
});

test("The smallest phones keep all three actions visible as the settings and readings scroll at large type", (t) => {
  const before = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = before; });
  uiPreferences.textScale = 1.2;
  for (const frame of [frameFor(320, 480, undefined, true), frameFor(480, 320, undefined, true)]) {
    const { screen, layer, saved, step, box, target } = setup(frame);
    saved.memory = changed;
    step(30);
    const ids = ["about", "sync", "back"];
    const row = ids.map(box);
    const pane = screen.pane!;
    row.forEach(({ x, y, w, h }, i) => {
      assert.ok(x >= pane.x && x + w <= pane.x + pane.w && y + h <= pane.y + pane.h);
      assert.ok(w >= 36 && h >= 36 && y === row[0].y);
      if (i) assert.ok(x > row[i - 1].x + row[i - 1].w);
      target(ids[i]);
    });
    const cap = layer.atlas.images.find((image) => image.name === "shelf:sync:cap")!;
    const g = blankCanvas();
    cap.paint(g, cap.w, cap.h, new HitMap());
    const text = writtenOn(g);
    assert.equal(text.map(({ text }) => text).join(" "), "iCloud & transfer");
    for (const { y, width, size } of text) {
      assert.ok(size >= 14 * uiPreferences.textScale && width <= cap.w);
      assert.ok(y - size / 2 >= 0 && y + size / 2 <= cap.h);
    }
    const start = box("place:lab").y;
    const p: Point = { type: "down", x: pane.x + 2, y: row[0].y - 20, dx: 0, dy: 0, tap: false, hit: null };
    screen.point(p);
    screen.point({ ...p, type: "drag", y: 0, dy: -p.y });
    screen.point({ ...p, type: "up", y: 0, dy: -p.y });
    step();
    assert.ok(box("place:lab").y < start);
    assert.deepEqual(ids.map(box), row);
    for (const id of ids) target(id);
    assert.equal(layer.atlas.stats.failed, 0);
  }
});

test("TV shows the whole memory explanation beside the settings, including with larger type and all three smells", (t) => {
  const before = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = before; });
  for (const scale of [1, 1.2]) {
    uiPreferences.textScale = scale;
    const { screen, layer, saved, step, box } = setup(TV_FRAME, tv);
    saved.memory = changed;
    step();
    const memory = layer.quads.find((q) => q instanceof Card && q.image.name === "shelf:smells");
    assert.ok(memory && !memory.culled);
    const top = memory.wy;
    assert.ok(top + memory.h * memory.wd <= memory.cy1);
    for (const id of ["light", "pace", "delay", "weather", "about", "sync"]) {
      screen.press("down", false);
      step();
      assert.equal(screen.focusId, id);
      assert.equal(memory.wy, top);
      assert.ok(box(id).x + box(id).w + 5 < memory.wx);
    }
  }
});

test("A short Shelf shows the settings, Light and both readings with a full row of places", (t) => {
  const before = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = before; });
  uiPreferences.textScale = 1.2;
  const wide = frameFor(758, 320, { left: 47, top: 0, right: 47, bottom: 17 }, true);
  const sizes = [
    wide, frameFor(812, 375, { left: 44, top: 0, right: 44, bottom: 21 }, true),
    frameFor(511, 500, { left: 0, top: 24, right: 0, bottom: 20 }, true),
    frameFor(400, 330, undefined, true), frameFor(428, 320, undefined, true), frameFor(320, 446, undefined, true),
    frameFor(740, 292, { left: 44, right: 44, top: 0, bottom: 16 }, true),
  ];
  for (const places of [web, full]) for (const frame of sizes) {
    const { screen, box, target, item, saved, step } = setup(frame, places, false);
    const edge = box("about").y - 5;
    const message = `${places.length} places at ${frame.design.width} × ${frame.design.height}`;
    for (const memory of [null, changed]) {
      saved.memory = memory;
      step();
      target("place:lab");
      target("light");
      for (const id of ["light", "hunger", "pressure"]) {
        const b = id === "light" ? box(id) : item(id)!.bounds!;
        assert.ok(b.y >= screen.pane!.y && b.y + b.h <= edge, id + " " + message);
      }
      for (const id of ["pace", "delay"]) {
        const row = box(id);
        assert.ok(row.y + row.h <= edge, id + " " + message);
        target(id);
      }
      if (frame === wide && !memory) {
        const y = box("pace").y;
        screen.point({ ...target("pace"), type: "wheel", dy: 30 });
        step();
        assert.equal(box("pace").y, y, "the complete landscape panel should not scroll");
      }
    }
  }
});

test("Narrow phones and split windows fit both settings above the footer without scrolling", (t) => {
  const before = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = before; });
  for (const scale of [1, 1.2]) for (const [width, height] of [
    [320, 420], [320, 446], [345, 446], [375, 446], [390, 420], [400, 446], [511, 464],
  ]) {
    uiPreferences.textScale = scale;
    const { screen, box, target, step } = setup(frameFor(width, height, undefined, true), full, false, "Transfer fly");
    const message = `${width} × ${height} at ${scale}×`;
    const delay = box("delay");
    assert.ok(delay.y + delay.h <= box("about").y - 5, message);
    for (const id of ["place:lab", "light", "pace", "delay", "about", "sync", "back"]) target(id);
    const y = box("place:lab").y;
    screen.point({ ...target("pace"), type: "wheel", dy: 60 });
    step();
    assert.equal(box("place:lab").y, y, message);
  }
});

test("The next postcard stays in reach and clear of the scroll thumb when smells fill a narrow Shelf", (t) => {
  const before = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = before; });
  uiPreferences.textScale = 1.2;
  const { screen, layer, saved, step, target, box } = setup(frameFor(320, 446, undefined, true), full, false, "Transfer fly");
  saved.memory = changed;
  step();
  const next = screen.surface.widgets.get("place:picnic")!.root;
  const thumb = layer.quads.find((q) => q instanceof Scrim && q.parent === screen.panel.root && q.w < screen.panel.root.w);
  assert.ok(thumb && !thumb.culled && thumb.wx >= next.cx1 + 5);
  assert.ok(next.cx1 - next.wx >= 12);
  target("place:picnic", 6 / next.w);
  screen.press("down", false);
  screen.press("down", false);
  step();
  const pace = screen.surface.widgets.get("pace")!.root;
  const ring = layer.quads.find((q) => q.parent === pace && q.x === -5);
  assert.ok(ring && !ring.culled && ring.wx + ring.w * ring.wa < thumb.wx);
  const footer = box("about");
  screen.point({ ...target("pace"), type: "wheel", dy: 400 });
  step();
  assert.ok(thumb.dy > 0);
  assert.deepEqual(box("about"), footer);
});

test("Swiping either way leaves photographs at the edges and a name on the whole postcard", (t) => {
  const before = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = before; });
  uiPreferences.textScale = 1.2;
  for (const frame of [
    frameFor(320, 446, undefined, true),
    frameFor(390, 655, { top: 48, right: 0, bottom: 34, left: 0 }, true),
    frameFor(511, 510, undefined, true),
    frameFor(740, 292, { top: 0, right: 44, bottom: 16, left: 44 }, true),
  ]) {
    const { screen, layer, swipe, calls } = setup(frame, full, false, "Transfer fly");
    swipe("place:lab", -85);
    assert.equal(screen.focusedId, "place:picnic");
    for (const id of ["place:lab", "place:picnic", "place:windowsill"]) {
      const root = screen.surface.widgets.get(id)!.root;
      const g = blankCanvas();
      for (const q of layer.quads) if (q.parent === root && q instanceof Card && !q.culled) {
        if (q.image.name.endsWith(":picture")) {
          assert.ok(Math.min(q.cx1, q.wx + q.w) - Math.max(q.cx0, q.wx) >= 8, id);
        } else q.image.paint(g, q.w, q.h, new HitMap());
      }
      assert.equal(writtenOn(g).map(({ text }) => text).join(" "), id === "place:picnic" ? "Garden table" : "");
    }
    const draws = layer.atlas.draws;
    swipe("place:picnic", 85);
    assert.equal(screen.focusedId, "place:lab");
    assert.equal(layer.atlas.draws, draws);
    assert.deepEqual(calls, []);
  }
});

test("The compact readings follow the controls in both drawing and VoiceOver order", () => {
  const { screen, box, item } = setup(frameFor(400, 330, undefined, true), full, false);
  const hunger = item("hunger")!.bounds!, sleep = item("pressure")!.bounds!;
  assert.ok(hunger.y > box("delay").y + box("delay").h);
  assert.ok(hunger.x + hunger.w <= sleep.x + 1e-5);
  assert.ok(sleep.y === hunger.y && sleep.y + sleep.h < box("about").y);
  assert.deepEqual(screen.accessItems().slice(full.length, full.length + 5).map((it) => it.id),
    ["light", "pace", "delay", "hunger", "pressure"]);
});

test("A short landscape leaves the next picture in reach and the active one fully visible", (t) => {
  const before = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = before; });
  uiPreferences.textScale = 1.2;
  const { screen, box, target, step } = setup(frameFor(758, 320, { left: 47, right: 47, top: 0, bottom: 17 }, true), full, false);
  const pane = screen.pane!;
  target("place:lab");
  const end = pane.x + pane.w;
  // The mock font and the device font may fit different numbers of whole prints.
  assert.ok(full.slice(1).some((place) => {
    const b = box("place:" + place);
    return b.x + 12 < end && b.x + b.w > end;
  }));
  for (let i = 1; i < full.length; i++) {
    screen.press("right", false);
    step();
    target("place:" + full[i]);
  }
});

test("All four postcards share one row on a TV-sized screen", () => {
  const { screen, target, box, layer, step } = setup();
  const prints = screen.accessItems().filter((item) => item.group === "Places");
  assert.deepEqual(prints.map((it) => it.name), ["Lab bench", "Garden table", "Windowsill", "Café table"]);
  let right = screen.pane!.x;
  const draws = layer.atlas.draws;
  for (const { id } of prints) {
    const { x, w } = box(id);
    assert.ok(x > right && x + w < screen.pane!.x + screen.pane!.w);
    right = x + w;
    target(id);
  }
  for (let i = 1; i < prints.length; i++) {
    screen.press("right", false);
    step();
    assert.equal(screen.focusId, prints[i].id);
  }
  assert.equal(layer.atlas.draws, draws);
});

test("Focusing each place reveals the whole 16:9 print and its raised outline on the same row", (t) => {
  const before = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = before; });
  const sizes = [
    TV_FRAME, frameFor(1280, 720), frameFor(834, 1194, undefined, true), frameFor(1194, 834, undefined, true),
    frameFor(758, 320, { left: 47, right: 47, top: 0, bottom: 17 }, true), frameFor(400, 330, undefined, true),
    frameFor(659, 393, undefined, true), frameFor(480, 320, undefined, true), frameFor(320, 480, undefined, true), phone,
    frameFor(320, 446, undefined, true), frameFor(320, 420, undefined, true),
    frameFor(400, 410, undefined, true), frameFor(740, 292, { left: 44, right: 44, bottom: 16, top: 0 }, true),
  ];
  for (const scale of [1, 1.2]) for (const frame of sizes) for (const places of [web, tv, full, availablePlaces("rooms")]) {
    uiPreferences.textScale = scale;
    const { screen, layer, saved, step, target } = setup(frame, places, places !== web);
    if (frame === TV_FRAME) saved.memory = changed;
    const prints = layer.quads.filter((q) => q instanceof Card && q.image.name.endsWith(":picture"));
    assert.equal(prints.length, places.length);
    for (const [i, place] of places.entries()) {
      const id = "place:" + place;
      screen.press(i ? "right" : "left", false);
      step();
      assert.equal(screen.focusId, id);
      const root = screen.surface.widgets.get(id)!.root;
      const photo = prints.find((q) => q.parent === root)!;
      const ring = layer.quads.find((q) => q.parent === root && q.x < 0 && q.w > root.w && !q.culled);
      const message = `${id}, ${places.length} places, ${frame.design.width} × ${frame.design.height} at ${scale}×`;
      assert.equal(root.y, prints[0].parent!.y, message);
      assert.ok(ring, message);
      assert.ok(ring.wy >= ring.cy0 - 0.01 && ring.wy + ring.h * ring.wd <= ring.cy1 + 0.01, message);
      assert.ok(ring.wx >= ring.cx0 - 0.01 && ring.wx + ring.w * ring.wa <= ring.cx1 + 0.01, message);
      assert.ok(photo.h >= 44 && Math.abs(photo.w / photo.h - 16 / 9) < 1e-6, message);
      assert.ok(!photo.culled && photo.wx >= photo.cx0 && photo.wx + photo.w * photo.wa <= photo.cx1, message);
      assert.ok(photo.wy >= photo.cy0 && photo.wy + photo.h * photo.wd <= photo.cy1, message);
      target(id);
    }
    assert.equal(layer.atlas.stats.failed, 0);
  }
});

test("An accepted choice grows the existing print, unless Reduce Motion is on", (t) => {
  const before = uiPreferences.reduceMotion;
  t.after(() => { uiPreferences.reduceMotion = before; });
  for (const reduce of [false, true]) {
    uiPreferences.reduceMotion = reduce;
    const { layer, shelf, step } = screenRig();
    let accepted = false;
    const screen = shelf("full", { choose() { if (accepted) screen.hide(); } });
    const draws = layer.atlas.draws;
    const growing = () => layer.quads.some((q) => q instanceof Sprite && q.visible && q.scale > 1);
    screen.press("select", false);
    step(screen, 4);
    assert.equal(growing(), false, "a busy host can leave the Shelf open");
    accepted = true;
    screen.press("select", false);
    step(screen, 4);
    assert.equal(growing(), !reduce);
    screen.show();
    screen.enter();
    step(screen, 60);
    assert.equal(growing(), false);
    assert.equal(layer.atlas.draws, draws);
  }
});

test("Shelf focus, idle time and turning through every hour reuse the painted atlas", () => {
  const { screen, layer, step, item, saved, calls } = setup(TV_FRAME, tv);
  const draws = layer.atlas.draws;
  screen.press("right", false);
  step();
  assert.equal(screen.surface.ring.visible, false);
  screen.press("down", false);
  assert.equal(screen.focusId, "light");
  assert.equal(item("light")?.valueText, "Now");
  for (let hour = 0; hour < 24; hour++) {
    screen.press("right", hour !== 0);
    step(1);
    assert.equal(saved.light, hour);
  }
  screen.press("right", true);
  screen.press("right", true);
  assert.equal(saved.light, null);
  screen.press("left", false);
  assert.equal(saved.light, 23);
  screen.press("select", false);
  assert.equal(saved.light, null);
  assert.equal(calls.length, 27);
  step(120);
  assert.equal(layer.atlas.draws, draws);
  screen.press("up", false);
  assert.equal(screen.focusId, "place:picnic");
});

test("A night layout updates both the hour and postcard focus while the Shelf stays open", () => {
  const { screen, layer, saved, item, step, calls } = setup();
  saved.light = 12;
  screen.enter();
  assert.equal(item("light")?.valueText, "12:00");
  const key = screen.surface.widgets.get("place:lab")!;
  const outline = layer.quads.find((q) => q.parent === key.root && q.x === -5)!;
  const day = outline.tintR;
  saved.light = 1;
  saved.night = true;
  step();
  assert.equal(item("light")?.valueText, "01:00");
  assert.notEqual(outline.tintR, day);
  assert.deepEqual(calls, []);
});

test("Light uses the same hour and Now on a wheel, a radial drag, a tap and an accessible slider", () => {
  const { screen, layer, step, saved, item, target, tap, calls, box } = setup();
  const draws = layer.atlas.draws;
  const hub = target("light");
  screen.point({ ...hub, type: "wheel", dy: 100 });
  assert.equal(saved.light, 0);
  screen.point({ ...hub, type: "wheel", dy: -100 });
  assert.equal(saved.light, null);
  const dx = box("light").w * 0.4;
  screen.point(hub);
  screen.point({ ...hub, type: "drag", x: hub.x + dx, dx });
  screen.point({ ...hub, type: "up", x: hub.x + dx, dx });
  assert.equal(saved.light, 6);
  step();
  tap("light");
  assert.equal(saved.light, null);
  for (const value of [17, 17, 25, -2, "x"]) screen.access({ id: "light", action: "value", value });
  assert.equal(item("light")?.valueText, "17:00");
  screen.access({ id: "light", action: "activate" });
  assert.deepEqual(calls, [0, null, 6, null, 17, null]);
  step();
  assert.equal(layer.atlas.draws, draws);
});

test("Pace, Idle camera and weather save once per change, and the links give focus back on return", () => {
  const { screen, settings, step, calls, item, tap } = setup();
  screen.press("down", false);
  screen.press("down", false);
  assert.equal(screen.focusId, "pace");
  screen.press("right", false);
  assert.equal(settings.pace, "natural");
  step();
  tap("pace", 0.1);
  assert.equal(settings.pace, "lively");
  screen.press("down", false);
  assert.equal(screen.focusId, "delay");
  assert.equal(item("delay")?.name, "Idle camera");
  const never = WALLPAPER_DELAYS.findIndex(({ value }) => value === 0);
  for (const value of [never, never, 200, -1]) screen.access({ id: "delay", action: "value", value });
  assert.equal(settings.wallpaperAfter, 0);
  screen.press("select", false);
  assert.equal(settings.wallpaperAfter, WALLPAPER_DELAYS[0].value);
  screen.press("down", false);
  assert.equal(screen.focusId, "weather");
  assert.equal(item("weather")?.checked, false);
  screen.access({ id: "weather", action: "activate" });
  assert.equal(settings.realWeather, true);
  assert.equal(item("weather")?.checked, true);
  assert.deepEqual(calls, Array(5).fill("apply"));

  screen.press("down", false);
  assert.equal(screen.focusId, "about");
  screen.press("select", false);
  screen.hide();
  screen.show();
  screen.enter();
  assert.equal(screen.focusId, "about");
  screen.press("right", false);
  assert.equal(screen.focusId, "sync");
  screen.access({ id: "sync", action: "activate" });
  screen.enter();
  assert.equal(screen.focusId, "sync");
  assert.deepEqual(calls.slice(-2), ["about", "sync"]);
});

test("Modelled readings follow the body and keep only the strongest changed smells encountered", () => {
  const { screen, life, saved, item, step, layer } = setup();
  assert.equal(item("hunger")?.value, 24);
  assert.equal(item("pressure")?.valueText, "38 percent, modelled");
  assert.equal(screen.access({ id: "hunger", action: "activate" }), false);
  assert.equal(item("smells"), undefined);
  const draws = layer.atlas.draws;
  life.hunger.level += 0.001;
  step(30);
  assert.equal(layer.atlas.draws, draws);
  life.hunger.level = 0.72;
  life.rhythm = null;
  saved.memory = [...changed, reading("never met", 1, 1), reading("unchanged", 0, 0), reading("weak", 0.01, 0)];
  saved.met = [...met, "unchanged", "weak"];
  step(30);
  assert.equal(item("hunger")?.value, 72);
  assert.equal(item("pressure")?.value, "Unavailable");
  assert.equal(item("smells")?.description, CAVEAT);
  assert.deepEqual(screen.accessItems().filter((it) => it.id.startsWith("smell:")).map((it) => it.name), ["fly food", "banana", "fruit"]);
  assert.match(String(item("smell:fruit")?.value), /fright, unavailable/);
  assert.match(String(item("smell:banana")?.value), /less than 1 percent/);
  const newDraws = layer.atlas.draws;
  saved.memory = saved.memory.map((row) => ({ ...row }));
  step(30);
  assert.equal(layer.atlas.draws, newDraws);
  saved.met = ["unchanged"];
  step(30);
  assert.equal(item("smells"), undefined);
});

test("VoiceOver can bring a reading into view without activating or changing it", () => {
  const { screen, saved, item, step, calls } = setup(phone);
  saved.memory = changed;
  step(30);
  const pane = screen.pane!;
  const order = screen.accessItems().map((it) => it.id);
  assert.ok(order.indexOf("weather") < order.indexOf("smells") && order.indexOf("smell:fruit") < order.indexOf("about"));
  for (const id of ["smell:fruit", "hunger", "pressure"]) {
    assert.equal(screen.access({ id, action: "focus" }), true);
    step();
    const b = item(id)?.bounds;
    assert.ok(b && b.y >= pane.y && b.y + b.h <= pane.y + pane.h, id);
    assert.equal(screen.access({ id, action: "activate" }), false);
  }
  assert.equal(screen.access({ id: "smell:unknown", action: "focus" }), false);
  assert.deepEqual(calls, []);
});

test("Swiping the postcard row browses without choosing, and cancellation restores the current card", () => {
  const { screen, calls, swipe, tap } = setup(phone);
  swipe("place:lab", -85, "cancel");
  assert.equal(screen.focusedId, "place:lab");
  swipe("place:lab", -85, "up");
  assert.equal(screen.focusedId, "place:picnic");
  assert.deepEqual(calls, []);
  tap("place:picnic");
  assert.deepEqual(calls, ["picnic"]);
});

test("Every Shelf action is reachable inside the safe area at large type, including clipped postcards", (t) => {
  const before = { ...uiPreferences };
  t.after(() => Object.assign(uiPreferences, before));
  uiPreferences.textScale = 1.2;
  uiPreferences.reduceMotion = true;
  const sizes: [string, Frame][] = [["Apple TV", TV_FRAME], ...frames()];
  for (const [name, frame] of sizes) {
    const { screen, layer, saved, step, target, box } = setup(frame);
    saved.memory = changed;
    saved.night = true;
    step(20);
    const safe = safeRect(frame);
    const pane = screen.pane!;
    assert.ok(pane.x >= safe.x + 7.99 && pane.y >= safe.y + 7.99, name);
    assert.ok(pane.x + pane.w <= safe.x + safe.w - 7.99 && pane.y + pane.h <= safe.y + safe.h - 7.99, name);
    const min = frame.coarse ? 36 : 44;
    for (const { id, kind } of screen.accessItems()) {
      if (kind === "meter" || kind === "text") continue;
      assert.ok(screen.access({ id, action: "focus" }), name + " " + id);
      step(2);
      const { x, y, w, h } = box(id);
      const message = name + " " + id;
      assert.equal(screen.focusId, id, message);
      assert.ok(w >= min && h >= min, message);
      assert.ok(x >= pane.x + 5 && x + w <= pane.x + pane.w - 5, message);
      assert.ok(y >= pane.y + 5 && y + h <= pane.y + pane.h - 5, message);
      assert.equal(screen.surface.widgets.get(id)!.root.scale, 1);
      target(id);
    }
    assert.equal(layer.atlas.stats.failed, 0, name);
  }
});

test("Cloud handoff blocks Back, and a pending import requires choosing Replace fly", () => {
  const { kit, shell, screen, calls } = setup();
  screen.hide();
  let view: SyncView = {
    title: "Your fly is on another device", detail: "Your fly lives on one screen at a time.",
    icon: "home-fly", canGoBack: false, actions: [
      { id: "icloud-open", label: "Bring back", icon: "back" },
      { id: "icloud-local", label: "Play locally", icon: "place-house" },
    ],
  };
  const sync = new SyncScreen(Object.assign(shell, {
    syncView: () => view, syncAction: (id: string) => { calls.push(id); return true; },
  }), kit);
  sync.show();
  sync.surface.showFocus(true);
  sync.enter();
  sync.press("back", false);
  assert.equal(sync.surface.access({ id: "back", action: "activate" }), false);
  assert.deepEqual(calls, []);
  sync.press("select", false);
  assert.deepEqual(calls, ["icloud-open"]);
  view = {
    title: "Bring in transferred fly?", detail: "This replaces the fly and its saved memory on this device.",
    icon: "home-fly", canGoBack: true, actions: [{ id: "transfer-apply", label: "Replace fly", icon: "check" }],
  };
  sync.refresh();
  assert.equal(sync.focusId, "back");
  assert.equal(sync.surface.access({ id: "icloud-open", action: "activate" }), false);
  sync.press("select", true);
  assert.deepEqual(calls, ["icloud-open"]);
  sync.press("down", false);
  assert.equal(sync.focusId, "transfer-apply");
  sync.press("select", false);
  assert.deepEqual(calls, ["icloud-open", "transfer-apply"]);
});

test("About shares weather attribution, credits and every complete licence with VoiceOver", () => {
  const { shell, kit, screen, calls } = setup();
  screen.hide();
  const credit = { service: "Apple Weather", legalText: "Weather credit", legalPage: "https://example.org/weather" };
  const about = new AboutScreen(Object.assign(shell, { weatherAttribution: () => credit }), kit);
  about.layout(shell.shape);
  about.show();
  about.enter();
  for (const name of ["FlyEM", "Shiu", ...Object.values(credit)]) assert.ok(about.accessBody.includes(name));
  about.surface.access({ id: "acknowledgements", action: "activate" });
  for (const notice of NOTICES) {
    assert.ok(about.accessBody.includes(notice.body), notice.heading);
    about.surface.access({ id: "next-notice", action: "activate" });
  }
  assert.ok(about.accessBody.includes(NOTICES[0].body));
  about.press("back", false);
  assert.deepEqual(calls, []);
  about.press("back", false);
  assert.deepEqual(calls, ["back"]);
});
