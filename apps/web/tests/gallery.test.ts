import assert from "node:assert/strict";
import test from "node:test";
import { Card, FocusRing, Scrim, UiLayer, uiPreferences } from "@fly/ui";
import { frameFor, TV_FRAME } from "../src/display.ts";
import type { Display } from "../src/display.ts";
import { Gallery } from "../src/ui/gallery.ts";
import { STRINGS } from "../src/ui/strings.ts";
import { blankCanvas, writtenOn } from "./canvas.ts";

for (const [device, frame] of [
  ["TV", TV_FRAME],
  ["phone", frameFor(390, 844, { left: 0, right: 0, top: 59, bottom: 34 }, true)],
  ["small phone", frameFor(320, 568, undefined, true)],
  ["tablet", frameFor(1024, 768, undefined, true)],
] as const) {
  test(`the ${device} gallery keeps both palettes and lifted tabs in view at large text without redrawing`, (t) => {
    const scale = uiPreferences.textScale;
    t.after(() => {
      uiPreferences.textScale = scale;
      Reflect.deleteProperty(globalThis, "document");
    });
    uiPreferences.textScale = 1.2;
    const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
    Object.assign(globalThis, { document: { createElement: () => make(1, 1) } });
    const { design, safe } = frame;
    const layer = new UiLayer(make);
    layer.resize(design.width, design.height, frame.width, frame.height);
    const canvas = { dataset: {} } as HTMLCanvasElement;
    const gallery = new Gallery(layer, { frame, version: 1 } as Display, canvas, true);
    const page = (name: string, button?: "left" | "right") => {
      if (button) gallery.input([{ button, repeat: false }], undefined);
      for (let i = 0; i < 30; i++) {
        gallery.update(0.05);
        layer.update(0.05);
      }
      assert.equal(canvas.dataset.galleryPage, name);
      assert.equal(canvas.dataset.galleryFocus, "page:" + name);
      assert.equal(layer.drawn, 0);
      assert.equal(layer.atlas.stats.failed, 0);
      const ring = layer.quads.find((q) => q instanceof FocusRing && !q.culled);
      assert.ok(ring);
      const rail = layer.quads.find((q) => q instanceof Scrim && !q.culled);
      assert.ok(rail && rail.opacity === 1);
      assert.ok(ring.wx - 5 * ring.wa >= rail.wx && ring.wy - 5 * ring.wd >= rail.wy);
      assert.ok(ring.wx + (ring.w + 5) * ring.wa <= rail.wx + rail.w * rail.wa);
      assert.ok(ring.wx - 5 * ring.wa >= safe.left);
      assert.ok(ring.wy - 5 * ring.wd >= safe.top);
      assert.ok(ring.wx + (ring.w + 5) * ring.wa <= design.width - safe.right);
    };
    page("keys");
    const cards = layer.quads.filter((q): q is Card => q instanceof Card && q.image.name.startsWith("gallery:keys:"));
    assert.equal(cards.length, 2);
    const [day, night] = cards;
    if (design.width > design.height) assert.ok(day.wx + day.wa * day.w < night.wx);
    else assert.ok(day.wy + day.wd * day.h < night.wy);
    const words = STRINGS.gallery;
    for (const card of cards) {
      assert.ok(!card.culled && card.wx >= safe.left && card.wy >= safe.top);
      assert.ok(card.wx + card.wa * card.w <= design.width - safe.right);
      assert.ok(card.wy + card.wd * card.h <= design.height - safe.bottom);
      const g = blankCanvas();
      card.image.paint(g, card.w, card.h, card.image.hits);
      const text = writtenOn(g).map((s) => s.text);
      for (const label of [card === day ? words.day : words.night, ...words.states, ...words.signals, words.scale, words.rate]) {
        assert.ok(text.includes(label), label);
      }
    }
    for (const name of ["buttons", "rows", "grid", "icons"]) page(name, "right");
    for (const name of ["grid", "rows", "buttons", "keys"]) page(name, "left");
    for (const card of cards) assert.equal(card.image.draws, 1);
  });
}
