import assert from "node:assert/strict";
import { test } from "node:test";
import { Kit, Scrim, Sprite, Surface, UiLayer, uiPreferences } from "@fly/ui";
import { TV_FRAME, frameFor } from "../src/display.ts";
import type { Frame } from "../src/display.ts";
import { benchMode } from "../src/nerves/panel.ts";
import { safeRect } from "../src/ui/layout.ts";
import type { Rect } from "../src/ui/layout.ts";
import { Tray, trayGlyph } from "../src/ui/shell/tray.ts";
import { blankCanvas, writtenOn } from "./canvas.ts";
import { frames } from "./shapes.ts";

const phone = frameFor(390, 844, { top: 47, right: 0, bottom: 34, left: 0 }, true);
const tablet = frameFor(1194, 834, { top: 24, right: 0, bottom: 20, left: 0 }, true);
const inside = (a: Rect, b: Rect) => a.x >= b.x - 1e-6 && a.y >= b.y - 1e-6 && a.x + a.w <= b.x + b.w + 1e-6 && a.y + a.h <= b.y + b.h + 1e-6;

function rig() {
  const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
  const layer = new UiLayer(make);
  const kit = new Kit(layer, make);
  const tray = new Tray(new Surface(kit, "play"));
  tray.layout(TV_FRAME, false);
  const step = (selected: number, pressed = -1, dt = 1 / 60, night = false) => {
    tray.update(dt, night, selected, pressed);
    layer.update(dt);
  };
  const face = (index: number) => {
    const glyph = layer.quads.find((q) => q instanceof Sprite && q.image === trayGlyph(kit, index));
    assert.ok(glyph?.parent instanceof Sprite);
    return glyph.parent;
  };
  const name = () => {
    const label = layer.quads.find((q) => q instanceof Sprite && !q.culled && q.wy + q.h <= tray.bounds.y);
    if (!(label instanceof Sprite)) return undefined;
    const g = blankCanvas();
    const { image } = label;
    image.paint(g, image.w, image.h, image.hits);
    return writtenOn(g)[0];
  };
  return { tray, layer, kit, face, step, name };
}

test("one housing leaves the full Trace clear above all five keys", () => {
  const { tray } = rig();
  const { bounds, traceRect } = tray;
  assert.equal(bounds.w, 328);
  assert.equal(bounds.h, 100);
  assert.equal(traceRect.w, 312);
  assert.ok(Math.abs(bounds.y + bounds.h - (480 - TV_FRAME.safe.bottom)) < 1e-6);
  assert.equal(tray.keyRect(0).w, 56);
  assert.equal(tray.keyRect(0).h, 44);
  tray.layout(phone, false);
  assert.equal(bounds.w, 296);
  assert.equal(bounds.h, 104);
  assert.equal(traceRect.w, 280);
  assert.equal(tray.keyRect(0).h, 48);
  assert.equal(tray.keyRect(0).w, 51.2);
  tray.layout(tablet, true);
  assert.equal(bounds.w, 328);
  assert.equal(traceRect.w, 312);
  assert.equal(tray.keyRect(0).w, 56);
  assert.equal(tray.keyRect(0).h, 48);
});

test("keys remain distinct, reachable and clear of notches after resizing and rotation", () => {
  const { tray, step, layer } = rig();
  const cases: [string, Frame][] = [
    ...frames(), ["TV", TV_FRAME], ["tiny", frameFor(280, 600, undefined, true)],
    ["offset", frameFor(640, 320, { left: 42, right: 4, top: 0, bottom: 20 }, true)],
    ["compact bench", frameFor(512, 500, { left: 12, right: 4, top: 24, bottom: 20 }, true)],
    ["iPad Pro", frameFor(1376, 1032, { left: 0, right: 0, top: 24, bottom: 20 }, true)],
    ["iPad Pro turned", frameFor(1032, 1376, { left: 0, right: 0, top: 24, bottom: 20 }, true)],
  ];
  for (const [label, frame] of cases) {
    const { width, height } = frame.design;
    layer.resize(width, height, 2 * width, 2 * height);
    const bench = benchMode(frame);
    tray.layout(frame, bench);
    const area = safeRect(frame);
    if (bench) area.w = width * 0.6 - area.x;
    const { bounds, traceRect: strip } = tray;
    assert.ok(inside(bounds, area) && inside(strip, bounds), label);
    assert.equal(strip.h, 34);
    assert.ok(Math.abs(bounds.x + bounds.w / 2 - (area.x + area.w / 2)) < 1e-6, label);
    assert.ok(bounds.w <= 328 && bounds.x >= area.x + 8 - 1e-6, label);
    for (let i = 0; i < 5; i++) {
      step(i, i);
      const r = tray.keyRect(i);
      assert.ok(inside(r, bounds) && r.y > strip.y + strip.h, label);
      assert.ok(r.w >= 36 && r.h >= 36, label);
      if (i) assert.ok(tray.keyRect(i - 1).x + r.w < r.x, label);
      const centre = r.x + r.w / 2;
      assert.equal(tray.hit(centre, r.y + r.h / 2), i);
      assert.equal(tray.hit(centre, strip.y + strip.h - 0.1), -1);
      assert.equal(tray.hit(centre, bounds.y + bounds.h + 1), -1);
      assert.equal(tray.hit(bounds.x - 1, r.y), -1);
    }
    assert.equal(layer.atlas.stats.failed, 0, label);
  }
});

test("a held key sinks on the first frame and its shadow tightens, then it rises to the selected depth", () => {
  const { tray, layer, face, step } = rig();
  step(2);
  const cap = face(2);
  const shadow = layer.quads.find((q) => q instanceof Scrim && q.x === cap.x);
  assert.ok(shadow instanceof Scrim);
  const rest = cap.dy;
  assert.ok(rest > face(1).dy);
  const rect = { ...tray.keyRect(2) };
  step(2, 2);
  assert.equal(cap.dy, rest + 2);
  assert.equal(cap.scale, 0.97);
  assert.equal(shadow.feather, 1.5);
  step(2, 2, 1);
  assert.equal(cap.dy, rest + 2);
  assert.deepEqual(tray.keyRect(2), rect);
  step(2);
  assert.ok(cap.dy > rest && cap.dy < rest + 2);
  step(2, -1, 1);
  assert.equal(cap.dy, rest);
  assert.equal(cap.scale, 1);
  assert.ok(shadow.feather > 1.5);
  step(4);
  assert.ok(cap.dy < rest && cap.dy > 0 && face(4).dy > 0);
  step(2);
  step(1);
  step(1, -1, 1);
  assert.equal(cap.dy, 0);
  assert.equal(face(1).dy, rest);
  assert.equal(shadow.feather, 6);
});

test("the initial key introduces itself on its first use, once even if held or pressed again", () => {
  const { step, name } = rig();
  step(0);
  assert.equal(name(), undefined);
  step(0, 1);
  assert.equal(name(), undefined, "pressing another key is not a selection yet");
  step(0, 0);
  assert.equal(name()?.text, "Sugar");
  step(0, 0, 1.19, true);
  assert.equal(name()?.text, "Sugar");
  step(0, 0, 0.02, true);
  assert.equal(name(), undefined);
  step(0);
  step(0, 0);
  assert.equal(name(), undefined);
});

test("a quick tap on the starting key can identify it between frames, without extending the label", () => {
  const { tray, step, name } = rig();
  step(0);
  tray.identifyInitial();
  step(0, -1, 0.75);
  assert.equal(name()?.text, "Sugar");
  tray.identifyInitial();
  step(0, -1, 0.5);
  assert.equal(name(), undefined);
  tray.identifyInitial();
  step(0);
  assert.equal(name(), undefined);
});

test("a selection names the new key for 1.2 seconds without repeating on use", () => {
  const { step, name } = rig();
  step(0);
  assert.equal(name(), undefined);
  step(2);
  assert.equal(name()?.text, "Feather");
  assert.equal(name()?.size, 22);
  step(2, 2, 1);
  assert.equal(name()?.text, "Feather");
  step(1);
  step(1, -1, 1.19, true);
  assert.equal(name()?.text, "Bitter");
  step(1, 1, 0.02, true);
  assert.equal(name(), undefined);
});

test("Trace shares the five masks and animated presses, releases and dusk leave the atlas untouched", () => {
  const { layer, step, kit } = rig();
  step(0);
  const count = layer.atlas.images.length;
  const drawings = layer.atlas.draws;
  const icons = Array.from({ length: 5 }, (_, i) => trayGlyph(kit, i));
  assert.equal(new Set(icons).size, 5);
  for (const page of layer.atlas.pages) page.uploaded();
  for (let i = 0; i < 120; i++) {
    const key = Math.floor(i / 6) % 5;
    step(key, i % 6 < 3 ? key : -1, 1 / 60, i > 60);
    assert.equal(trayGlyph(kit, key), icons[key]);
  }
  assert.equal(layer.atlas.draws, drawings);
  assert.equal(layer.atlas.images.length, count);
  assert.ok(layer.atlas.pages.every((page) => !page.full && page.dirtyCount === 0));
});

test("reduced motion seats each key immediately, with larger labels clear of the housing", (t) => {
  const prefs = { ...uiPreferences };
  t.after(() => { Object.assign(uiPreferences, prefs); });
  const { tray, step, face, name } = rig();
  step(1);
  uiPreferences.textScale = 1.2;
  uiPreferences.reduceMotion = true;
  tray.layout(phone, false);
  step(2, 2);
  step(2);
  assert.equal(face(1).dy, 0);
  assert.equal(face(2).scale, 1);
  assert.equal(face(2).dy, 1.5);
  const word = name();
  assert.ok(word && word.size === 26.4 && word.width < word.x * 2);
});
