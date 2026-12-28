import assert from "node:assert/strict";
import { test } from "node:test";
import { STRUCTURES } from "../src/nerves/structures.ts";
import { Kit, Scrim, Sprite, Surface, UiLayer, uiPreferences } from "@fly/ui";
import { depthLayout } from "../src/depth.ts";
import { TV_FRAME, frameFor } from "../src/display.ts";
import type { Frame } from "../src/display.ts";
import { benchMode } from "../src/nerves/panel.ts";
import { RegionReadout } from "../src/ui/region.ts";
import { blankCanvas, writtenOn } from "./canvas.ts";
import { frames } from "./shapes.ts";

function rig() {
  const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
  const layer = new UiLayer(make);
  const readout = new RegionReadout(new Surface(new Kit(layer, make), "play"));
  const layout = (frame: Frame) => {
    const { width, height } = frame.design;
    layer.resize(width, height, width * 2, height * 2);
    const bench = benchMode(frame);
    const fader = depthLayout(frame, height - frame.safe.bottom - 112, bench);
    readout.layout(frame, fader.x, bench);
    return fader;
  };
  const update = (region: number, hz: number, dt = 0.25, night = false) => {
    readout.update(dt, region, hz, night);
    layer.update(dt);
  };
  layout(TV_FRAME);
  update(-1, 0);
  const digits = layer.quads.filter((q): q is Sprite => q instanceof Sprite && q.image.name !== "region:label");
  const label = layer.quads.find((q) => q instanceof Sprite && q.image.name === "region:label");
  assert.ok(label instanceof Sprite && label.parent instanceof Scrim);
  const words = () => {
    const g = blankCanvas();
    const image = label.image;
    image.paint(g, image.w, image.h, image.hits);
    return writtenOn(g);
  };
  const number = () => digits.filter((digit) => !digit.culled).map((digit) => digit.image.name.slice(-1)).join("");
  return { layout, update, layer, back: label.parent, label, digits, words, number };
}

test("a held region identifies the side and the average, without intercepting a finger", () => {
  const { back, update, words, number, layer } = rig();
  assert.ok(back.culled);
  update(4, 1.75);
  assert.deepEqual(words().map((w) => w.text), ["Medulla, left", "Average", "Hz"]);
  assert.equal(number(), "1.8");
  assert.equal(layer.hitAt(back.x + 10, back.y + 10), null);
  update(5, 22.9, 0.1);
  assert.ok(back.culled, "no mismatched name and rate while moving between regions");
  update(5, 21.2, 0.15);
  assert.equal(words()[0].text, "Medulla, right");
  assert.equal(number(), "21.2");
  update(-1, 0, 0);
  assert.ok(back.culled);
  update(1, NaN);
  assert.ok(back.culled);
  update(1, 0);
  assert.equal(number(), "0.0");
  update(1, 99.97);
  assert.equal(number(), "100");
  update(1, 1000);
  assert.equal(number(), "1000");
});

test("four samples a second at most, with all digits warm and no atlas work on a hold or at dusk", () => {
  const { layer, label, number, update } = rig();
  const glyphs = layer.atlas.images.filter((image) => image.name.startsWith("region:") && image !== label.image);
  assert.equal(glyphs.length, 11);
  assert.ok(glyphs.every((image) => image.draws === 1));
  update(0, 0);
  assert.equal(layer.drawn, 1);
  const ink = label.tintR;
  const changed: number[] = [];
  for (let i = 1; i < 120; i++) {
    const last = number();
    update(0, i, 1 / 120, true);
    if (last !== number()) changed.push(i);
    assert.equal(layer.drawn, 0);
  }
  assert.deepEqual(changed, [30, 60, 90]);
  assert.notEqual(ink, label.tintR);
  update(0, 5, 2);
  update(0, 7, 0);
  assert.equal(number(), "5.0", "a stalled frame creates no backlog");
});

test("every name wraps within the safe area on the world side of the fader, including larger type", () => {
  const { layout, update, words, label, digits, back } = rig();
  const original = uiPreferences.textScale;
  try {
    for (const scale of [1, 1.2]) {
      uiPreferences.textScale = scale;
      for (const [, frame] of [...frames(), ["tiny", frameFor(280, 600, undefined, true)] as const]) {
        const fader = layout(frame);
        for (let i = 0; i < STRUCTURES.length; i++) {
          update(i, 13.8);
          const text = words();
          assert.ok(!back.culled && back.x >= frame.safe.left && back.y >= frame.safe.top);
          assert.ok(back.x + back.w * back.scale <= fader.x - 7.99);
          assert.ok(back.y + back.h * back.scale <= frame.design.height - frame.safe.bottom - 112);
          assert.equal(text.slice(0, -2).map((w) => w.text).join(" "), STRUCTURES[i].label);
          for (const word of text) {
            assert.ok(word.width <= label.w && word.size >= 14, word.text);
            assert.ok(word.y + word.size / 2 + label.y <= back.h);
          }
          const average = text.at(-2)!, unit = text.at(-1)!;
          assert.ok(label.x + average.width < digits[0].x, STRUCTURES[i].id);
          assert.ok(digits[3].x + digits[3].w < label.x + unit.x - unit.width);
        }
      }
    }
  } finally {
    uiPreferences.textScale = original;
  }
});
