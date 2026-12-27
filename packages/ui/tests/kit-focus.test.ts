import assert from "node:assert/strict";
import { test } from "node:test";
import { blankCanvas } from "../../../apps/web/tests/canvas.ts";
import { FocusMap } from "../src/kit/focus.ts";
import type { Box, Focusable } from "../src/kit/focus.ts";
import { KIT_HIT, Kit, Surface } from "../src/kit/widget.ts";
import { Button } from "../src/kit/parts/button.ts";
import { IconBubble } from "../src/kit/parts/bubble.ts";
import { Tile } from "../src/kit/parts/tile.ts";
import { UiLayer } from "../src/cards/layer.ts";
import { popIn } from "../src/cards/transitions.ts";

const DT = 1 / 60;
const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });

function box(id: string, x: number, y: number, w = 40, h = 40, group = ""): Focusable & { focusable: boolean } {
  return {
    id, group, focusable: true,
    bounds(out: Box) {
      out.x = x;
      out.y = y;
      out.w = w;
      out.h = h;
      return out;
    },
  };
}

/** A 3 × 2 grid of 40-unit cells 60 apart, under a row of two wide tabs. */
function screen(wrap: "none" | "row" | "column" | "both" = "none") {
  const map = new FocusMap(wrap);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) map.add(box(`c${r}${c}`, 100 + c * 60, 200 + r * 60, 40, 40, "grid"));
  map.add(box("tabA", 100, 100, 70, 40, "tabs"));
  map.add(box("tabB", 180, 100, 70, 40, "tabs"));
  return map;
}

test("arrows move to the nearest item that way, preferring the same row or column", () => {
  const map = screen();
  map.focus("c00");
  assert.equal(map.move("right")?.id, "c01");
  assert.equal(map.move("right")?.id, "c02");
  assert.equal(map.move("down")?.id, "c12");
  assert.equal(map.move("left")?.id, "c11");
  assert.equal(map.move("up")?.id, "c01");
});

test("at an edge it stays put unless that axis wraps, and then wraps within the row or column", () => {
  const map = screen();
  map.focus("c02");
  assert.equal(map.move("right"), null);
  assert.equal(map.current?.id, "c02");
  const rows = screen("row");
  rows.focus("c12");
  assert.equal(rows.move("right")?.id, "c10");
  assert.equal(rows.move("left")?.id, "c12");
  rows.focus("c10");
  assert.equal(rows.move("down"), null, "rows wrap, columns don't");
  const both = screen("both");
  both.focus("c12");
  assert.equal(both.move("down")?.id, "tabB", "wrapping a column lands on the top of the same column");
});

test("a group is entered where it was left", () => {
  const map = screen();
  map.focus("c12");
  assert.equal(map.move("up")?.id, "c02");
  assert.equal(map.move("up")?.id, "tabB");
  assert.equal(map.move("left")?.id, "tabA");
  assert.equal(map.move("down")?.id, "c02", "back into the grid at the cell it left");
  assert.equal(map.move("up")?.id, "tabA", "and back up to the tab last chosen");
});

test("items that can't take focus are skipped, and settle finds something sensible", () => {
  const map = screen();
  const middle = map.items.find((i) => i.id === "c01") as { focusable: boolean };
  middle.focusable = false;
  map.focus("c00");
  assert.equal(map.move("right")?.id, "c02");
  const fresh = screen();
  assert.equal(fresh.settle()?.id, "tabA", "the top-left item first");
  assert.equal(screen().settle("c11")?.id, "c11");
  (fresh.current as { focusable: boolean }).focusable = false;
  assert.notEqual(fresh.settle()?.id, "tabA");
});

test("off-axis items are reached when nothing lies in the beam", () => {
  const map = new FocusMap();
  map.add(box("a", 0, 0));
  map.add(box("near", 100, 60));
  map.add(box("far", 300, 0, 40, 40));
  map.focus("a");
  assert.equal(map.move("right")?.id, "far", "in the same row beats a nearer one off it");
  map.remove(map.items[2]);
  map.focus("a");
  assert.equal(map.move("right")?.id, "near");
});

function surface() {
  const layer = new UiLayer(make);
  layer.resize(854, 480, 854, 480);
  const kit = new Kit(layer, make);
  const s = new Surface(kit, "test");
  const ok = new Button(s, "ok", { label: "Go", primary: true }).place(100, 380, Button.widthFor(kit, { label: "Go" }), 44);
  const tiles = [0, 1, 2].map((i) => new Tile(s, `tile${i}`, { icon: "home-fly", label: `Tile ${i}` }).place(100 + i * 140, 100, 112, 112));
  const bubble = new IconBubble(s, "back", { icon: "back" }).place(20, 20, 56, 56);
  const settle = () => {
    for (let i = 0; i < 120; i++) {
      s.update(DT);
      layer.update(DT);
    }
  };
  settle();
  return { layer, kit, s, ok, tiles, bubble, settle };
}

test("a surface reveals focus with the first arrow, then moves it; Select uses what has focus", () => {
  const { s, tiles, ok, settle } = surface();
  let used = "";
  for (const t of tiles) t.onActivate = () => (used = t.id);
  ok.onActivate = () => (used = "ok");
  assert.equal(s.showingFocus, false);
  assert.equal(s.press("right"), "revealed");
  assert.equal(s.focus.current?.id, "back", "the top-left first");
  assert.equal(s.press("right"), "moved");
  assert.equal(s.focus.current?.id, "tile0");
  assert.equal(s.press("right"), "moved");
  settle();
  assert.equal(tiles[1].root.scale, 1.06);
  assert.equal(tiles[1].root.dy, -4);
  assert.ok(s.ring.opacity > 0.9);
  assert.equal(s.press("select"), "activated");
  settle();
  assert.equal(tiles[1].root.scale, 1.06, "a press returns to the focused scale");
  assert.equal(used, "tile1");
  assert.equal(s.press("down"), "moved");
  assert.equal(s.focus.current?.id, "ok");
  assert.equal(s.press("down"), "blocked");
  assert.equal(s.press("back"), "back");
});

test("the ring surrounds what has focus as it is drawn, lift and all", () => {
  const { s, tiles, settle } = surface();
  s.showFocus(true);
  s.focusOn("tile2");
  settle();
  const b = tiles[2].bounds({ x: 0, y: 0, w: 0, h: 0 });
  assert.ok(Math.abs(s.ring.x - b.x) < 0.5 && Math.abs(s.ring.w - b.w) < 0.5, `ring at ${s.ring.x},${s.ring.w}; tile at ${b.x},${b.w}`);
  assert.ok(b.w > 112, "grown by focus");
});

test("pointing hides focus; a tap on a widget uses it, a drag off it doesn't", () => {
  const { s, layer, tiles, settle } = surface();
  let used = 0;
  tiles[0].onActivate = () => used++;
  s.showFocus(true);
  const hit = layer.hitAt(156, 156, 0, "test");
  assert.equal(hit?.screen.kind, KIT_HIT);
  assert.equal(hit?.screen.id, "tile0");
  const point = { x: 156, y: 156, tap: true, dx: 0, dy: 0, hit: hit!.screen };
  s.point({ ...point, type: "down" });
  assert.equal(s.showingFocus, false);
  layer.update(DT);
  assert.equal(tiles[0].root.dy, 2);
  assert.equal(tiles[0].root.scale, 0.97);
  settle();
  assert.equal(tiles[0].root.dy, 2, "the key stays down while held");
  s.point({ ...point, type: "up" });
  layer.update(DT);
  assert.ok(tiles[0].root.dy < 2 && tiles[0].root.scale > 0.97, "release starts back immediately");
  assert.equal(used, 1);
  s.point({ ...point, type: "down" });
  s.point({ ...point, type: "up", tap: false, hit: null });
  assert.equal(used, 1);
  settle();
  assert.equal(layer.hitAt(400, 300, 0, "test"), null, "empty space is nothing");
  assert.equal(layer.hitAt(156, 156, 0, "other"), null, "another screen's pointer finds nothing here");
});

test("hover lifts and shows a tile's label; leaving puts both back", () => {
  const { s, layer, tiles, settle } = surface();
  const hit = layer.hitAt(300, 150, 0, "test")!;
  assert.equal(hit.screen.id, "tile1");
  s.point({ type: "hover", x: 300, y: 150, tap: false, dx: 0, dy: 0, hit: hit.screen });
  settle();
  assert.ok(Math.abs(tiles[1].root.scale - 1.05) < 1e-3);
  assert.ok(tiles[1].label.root.opacity > 0.99);
  assert.ok(tiles[0].label.root.opacity < 0.01);
  s.point({ type: "leave", x: 0, y: 0, tap: false, dx: 0, dy: 0, hit: null });
  settle();
  assert.equal(tiles[1].root.scale, 1);
  assert.equal(tiles[1].label.root.opacity, 0);
});

test("hits follow a widget through its transform: a grown tile takes the tap at its grown edge", () => {
  const { s, layer, settle } = surface();
  s.showFocus(true);
  s.focusOn("tile0");
  settle();
  // 112 units scaled 1.06 about the middle reaches 3.36 units past each edge.
  assert.equal(layer.hitAt(97, 156, 0, "test")?.screen.id, "tile0");
  assert.equal(layer.hitAt(95, 156, 0, "test"), null);
});

test("nothing is drawn again while things move; only a content change redraws its card", () => {
  const { s, layer, ok, settle } = surface();
  s.showFocus(true);
  let drawn = 0;
  for (const dir of ["right", "right", "down", "up", "left"] as const) {
    s.press(dir);
    for (let i = 0; i < 30; i++) {
      s.update(DT);
      layer.update(DT);
      drawn += layer.drawn;
    }
  }
  assert.equal(drawn, 0);
  ok.label = "Go on";
  settle();
  assert.equal(ok.label, "Go on");
});

test("a dropped widget leaves focus, the layer and its hits", () => {
  const { s, layer, tiles, settle } = surface();
  s.showFocus(true);
  s.focusOn("tile1");
  s.drop(tiles[1]);
  settle();
  assert.equal(layer.hitAt(300, 150, 0, "test"), null);
  assert.notEqual(s.focus.settle()?.id, "tile1");
  assert.ok(!layer.quads.includes(tiles[1].root));
});

test("arrows pressed while widgets fly into place move by where they are going", () => {
  const { layer, s, tiles, ok, bubble } = surface();
  s.showFocus(true);
  s.focusOn(tiles[1]);
  // The tiles swoop in from scattered places, as a screen's do as it opens: mid-flight the middle tile is left of the first.
  const from = [[300, -200], [-260, 150], [40, 260]];
  tiles.forEach((t, i) => {
    const m = t.root.motion();
    m.dx.snap(from[i][0]).to(0);
    m.dy.snap(from[i][1]).to(0);
  });
  popIn(ok.root, 0.2);
  s.update(DT);
  layer.update(DT);
  assert.ok(tiles[1].drawnBounds({ x: 0, y: 0, w: 0, h: 0 }).x < tiles[0].drawnBounds({ x: 0, y: 0, w: 0, h: 0 }).x);
  assert.equal(s.press("right"), "moved");
  assert.equal(s.focus.current?.id, "tile2");
  assert.equal(s.press("left"), "moved");
  assert.equal(s.focus.current?.id, "tile1");
  assert.equal(s.press("left"), "moved");
  assert.equal(s.focus.current?.id, "tile0");
  assert.equal(s.press("down"), "moved");
  assert.equal(s.focus.current?.id, "ok", "the button below, though it is still growing from nothing");
  assert.equal(s.press("up"), "moved");
  assert.equal(s.press("left"), "moved");
  assert.equal(s.focus.current, bubble);
  assert.notDeepEqual(tiles[0].drawnBounds({ x: 0, y: 0, w: 0, h: 0 }), tiles[0].bounds({ x: 0, y: 0, w: 0, h: 0 }), "all that while, still flying");
});
