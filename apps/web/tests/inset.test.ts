import assert from "node:assert/strict";
import { test } from "node:test";
import { EYE_COLUMNS, facetDirection } from "@fly/brain";
import type { EyeMap } from "@fly/brain";
import { standInEyes } from "@fly/body";
import { TV_DESIGN_HEIGHT as DESIGN_HEIGHT, TV_DESIGN_WIDTH as DESIGN_WIDTH, TV_HEIGHT as RENDER_HEIGHT, TV_WIDTH as RENDER_WIDTH } from "../src/display.ts";
import { TV_FRAME } from "../src/display.ts";
import { INSET_PICTURE, insetLayout, insetRect, insetWanted, layoutFacets } from "../src/eyes/inset.ts";
import { CORNERS, CornerDeck, CornerPlacement, waitFor } from "../src/ui/corners.ts";
import { hudLayout, safeRect } from "../src/ui/layout.ts";
import { frames } from "./shapes.ts";
import { DEFAULT_SETTINGS, loadSettings } from "../src/settings.ts";

type Rect = { x: number; y: number; width: number; height: number };
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test("it shows only in play, never over the loading screen, Home, a menu or the full picture, nor with the eyes off", () => {
  for (const screen of ["loading", "home", "settings", "about"]) {
    assert.equal(insetWanted("always", screen, false, false, false), "hide", screen);
    assert.equal(insetWanted("always", screen, true, false, false), "hide", `${screen} in the wallpaper`);
  }
  assert.equal(insetWanted("always", "play", false, true, false), "hide", "the full picture is up");
  assert.equal(insetWanted("always", "play", true, false, true), "hide", "the eyes are off");
  assert.equal(insetWanted("off", "play", true, false, false), "hide");
  assert.equal(insetWanted("always", "play", false, false, false), "show");
  assert.equal(insetWanted("always", "play", true, false, false), "show");
  assert.equal(insetWanted("wallpaper", "play", true, false, false), "show");
  assert.equal(insetWanted("wallpaper", "play", false, false, false), "fade", "the controls are back: it fades with them");
});

test("each TV corner is on screen at the expected scale", () => {
  for (const corner of CORNERS) {
    const r = insetRect(corner);
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= DESIGN_WIDTH && r.y + r.height <= DESIGN_HEIGHT, corner);
    assert.ok(r.width > DESIGN_WIDTH * 0.17 && r.width < DESIGN_WIDTH * 0.23, "about a fifth of the screen's width");
  }
});

function brainEyes(): EyeMap {
  const eye = (side: "left" | "right") => ({ directions: Float32Array.from(EYE_COLUMNS[side].flatMap((row) => facetDirection(side, row[0], row[1]))) });
  return { left: eye("left"), right: eye("right"), acceptance: 0.05 };
}

test("every facet gets a dot on whole pixels inside the picture, left eye on the left, after the panel's instance", () => {
  for (const [name, map] of [["the brain's", brainEyes()], ["the stand-in", standInEyes()]] as const) {
    const offsets = layoutFacets(map);
    const left = map.left.directions.length / 3;
    const n = left + map.right.directions.length / 3;
    assert.equal(offsets.length, (n + 1) * 4, name);
    assert.deepEqual([...offsets.slice(0, 3)], [0, 0, 2], "the panel first, at its own corner");
    // The picture's space in frame pixels, half a pixel's rounding either way.
    const x0 = (INSET_PICTURE.x * RENDER_WIDTH) / DESIGN_WIDTH - 0.5;
    const x1 = ((INSET_PICTURE.x + INSET_PICTURE.width) * RENDER_WIDTH) / DESIGN_WIDTH + 0.5;
    const y0 = (INSET_PICTURE.y * RENDER_HEIGHT) / DESIGN_HEIGHT - 0.5;
    const y1 = ((INSET_PICTURE.y + INSET_PICTURE.height) * RENDER_HEIGHT) / DESIGN_HEIGHT + 0.5;
    let leftX = 0;
    let rightX = 0;
    for (let i = 1; i <= n; i++) {
      const [x, y, side, width] = offsets.slice(i * 4, i * 4 + 4);
      assert.ok(Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(width), `${name} facet ${i} on whole pixels`);
      assert.ok(x >= x0 && x + width <= x1 && y >= y0 && y + 3 <= y1, `${name} facet ${i} at ${x}, ${y} inside the picture`);
      assert.equal(side, i <= left ? 0 : 1);
      if (side === 0) leftX += x / left;
      else rightX += x / (n - left);
    }
    assert.ok(leftX < rightX, `${name}: the left eye on the left`);
  }
});

test("the inset stays off by default, and a saved Watch choice is kept", () => {
  assert.equal(DEFAULT_SETTINGS.eyesInset, "off");
  const store = { getItem: () => JSON.stringify({ eyesInset: "wallpaper" }), setItem() {} };
  assert.equal(loadSettings(store).eyesInset, "wallpaper");
});

test("every inset corner fits the safe area and the Play corner stays clear of the HUD", () => {
  for (const [name, frame] of [["TV", TV_FRAME] as const, ...frames()]) for (const pointing of [false, true]) {
    const hud = hudLayout(frame, pointing);
    const layout = insetLayout(frame, hud);
    const a = safeRect(frame);
    const zones = { badge: hud.badge, hand: hud.hand, weather: hud.weather, hint: hud.hint,
      name: { x: hud.cx - 110, y: hud.nameY, w: 220, h: 30 }, ...(pointing ? { home: hud.home } : {}) };
    for (const corner of CORNERS) {
      const r = layout.rects[corner];
      assert.ok(r.x >= a.x && r.y >= a.y && r.x + r.width <= a.x + a.w + 1e-6 && r.y + r.height <= a.y + a.h + 1e-6, `${name}: ${corner} inside the safe area`);
      if (corner === "top-right") {
        for (const [zone, z] of Object.entries(zones)) {
          assert.ok(!overlaps(r, { x: z.x, y: z.y, width: z.w, height: z.h }), `${name}: ${corner} and the ${zone}`);
        }
      }
    }
    assert.ok(layout.rects["top-right"].width <= a.w * 0.45, `${name}: no more than a little under half the width`);
    const offsets = layoutFacets(brainEyes(), layout);
    for (let i = 4; i < offsets.length; i += 4) {
      assert.ok(Number.isInteger(offsets[i]) && Number.isInteger(offsets[i + 1]), `${name}: on whole pixels`);
      assert.ok(offsets[i] >= 0 && offsets[i] + offsets[i + 3] <= layout.panel.width + 1 && offsets[i + 1] >= 0 && offsets[i + 1] + 3 <= layout.panel.height + 1, `${name}: facet ${i / 4} inside the panel`);
    }
  }
});

test("on the TV the corners leave a title-safe gutter", () => {
  const layout = insetLayout(TV_FRAME);
  // Clear of the title-safe line: 80 of 1920 columns at the sides, 60 of 1080 lines at the top and bottom.
  assert.deepEqual(layout.rects["top-right"], { x: 636, y: TV_FRAME.safe.top + 8, width: 176, height: 92 });
  assert.deepEqual(layout.rects["bottom-left"], { x: 42, y: 361 + 1 / 3, width: 176, height: 92 });
  assert.deepEqual(layout.panel, { width: 132, height: 92 });
  assert.deepEqual(layout.origins["top-right"], { x: 477, y: 35 });
});

test("an opted-in Watch picture gives the fly space and moves to another corner", () => {
  const deck = new CornerDeck();
  const picture = { placement: new CornerPlacement(), at: (corner: typeof deck.goal) => insetRect(corner) };
  const frame = insetRect(deck.goal);
  const fly = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2, radius: 20 };
  deck.update(1, true, true, 0);
  assert.equal(waitFor("show", deck, 0, picture, [picture], fly), "fade");
  deck.update(1, true, true, 1);
  assert.equal(deck.goal, "bottom-left");
  assert.equal(waitFor("show", deck, 0, picture, [picture], fly), "show");
});
