import assert from "node:assert/strict";
import { test } from "node:test";
import { frameFor, TV_FRAME } from "../src/display.ts";
import { Overlay } from "../src/ui/overlay.ts";
import { blankCanvas } from "./canvas.ts";

test("provisional feedback can draw at once while ordinary overlay updates keep their upload cap", () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "document");
  const canvas = { width: 0, height: 0, getContext: () => blankCanvas() };
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => canvas } });
  try {
    const overlay = new Overlay();
    const draw = () => {};
    assert.equal(overlay.redraw(1 / 60, "play", draw), true);
    overlay.dirty = true;
    assert.equal(overlay.redraw(1 / 60, "play", draw), false);
    assert.equal(overlay.redraw(0, "play", draw, true), true, "an input preview need not wait another frame");
    assert.equal(overlay.redraw(0, "play", draw, true), false, "unchanged feedback does not upload");
    overlay.dirty = true;
    assert.equal(overlay.redraw(1 / 60, "play", draw), false, "the normal cap resumes afterward");
    assert.equal(overlay.redraw(1 / 60, "play", draw), true);
    overlay.texture.dispose();
    overlay.material.dispose();
  } finally {
    if (before) Object.defineProperty(globalThis, "document", before);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

test("overlay pixels can differ from the world while targets stay in design units", () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "document");
  const g = blankCanvas();
  const transforms: number[][] = [];
  g.setTransform = (...values: unknown[]) => transforms.push(values.map(Number));
  const canvas = { width: 0, height: 0, getContext: () => g };
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => canvas } });
  try {
    const tv = new Overlay({ width: 1280, height: 720, enable() {}, begin() {} });
    tv.redraw(0, "title", (_g, hits) => hits.add("row", 100, 100, 50, 50));
    assert.deepEqual(transforms.at(-1), [1280 / TV_FRAME.design.width, 0, 0, 720 / TV_FRAME.design.height, 0, 0]);
    assert.deepEqual([TV_FRAME.width, TV_FRAME.height], [640, 480]);
    assert.equal(tv.hits.at(125, 125)?.kind, "row");
    tv.texture.dispose();
    tv.material.dispose();

    const browser = new Overlay();
    const frame = frameFor(390, 844);
    browser.resize(frame);
    browser.redraw(0, "title", () => {});
    assert.deepEqual([canvas.width, canvas.height], [frame.width, frame.height]);
    assert.deepEqual(transforms.at(-1), [frame.width / frame.design.width, 0, 0, frame.height / frame.design.height, 0, 0]);
    browser.texture.dispose();
    browser.material.dispose();
  } finally {
    if (before) Object.defineProperty(globalThis, "document", before);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
