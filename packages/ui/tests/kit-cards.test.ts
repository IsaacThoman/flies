import assert from "node:assert/strict";
import test from "node:test";
import type { SafeArea } from "@fly/contracts";
import { blankCanvas, writtenOn } from "../../../apps/web/tests/canvas.ts";
import { UiLayer } from "../src/cards/layer.ts";
import { Card, Glass, Group, Scrim, Sprite } from "../src/cards/quad.ts";
import type { Quad } from "../src/cards/quad.ts";
import { IconBubble } from "../src/kit/parts/bubble.ts";
import { CounterChip, StarRow } from "../src/kit/parts/chip.ts";
import { Dialog } from "../src/kit/parts/dialog.ts";
import { Gauge } from "../src/kit/parts/gauge.ts";
import { StampEmblem } from "../src/kit/parts/stamp.ts";
import { PrintDrop, Sparkle, Toast } from "../src/kit/parts/toast.ts";
import { COLOR, DIM, MOTION, SPACE, TYPE } from "../src/kit/tokens.ts";
import { KIT_HIT, Kit, Surface } from "../src/kit/widget.ts";
import type { KitPoint } from "../src/kit/widget.ts";
import { uiPreferences } from "../src/preferences.ts";

const TV = { width: 854, height: 480, safe: { top: 24, right: 43, bottom: 24, left: 43 } };
const PHONE = { width: 376, height: 816, safe: { top: 48, right: 8, bottom: 34, left: 16 } };
const DT = 1 / 60;

function fixture({ width, height }: typeof TV = TV) {
  const make = (w: number, h: number) => ({ width: w, height: h, getContext: blankCanvas });
  const layer = new UiLayer(make);
  layer.resize(width, height, width, height);
  return { layer, kit: new Kit(layer, make) };
}

function advance(layer: UiLayer, part: { update(dt: number): void }, seconds: number) {
  for (let i = 0; i < Math.ceil(seconds / DT); i++) {
    part.update(DT);
    layer.update(DT);
    assert.equal(layer.drawn, 0, "animation must only move quads");
  }
}

function child<Q extends Quad>(layer: UiLayer, root: Quad, kind: abstract new (...args: never[]) => Q): Q {
  const q = layer.quads.find((q) => q.parent === root && q instanceof kind);
  assert.ok(q instanceof kind);
  return q;
}

function pointer(layer: UiLayer, type: KitPoint["type"], x: number, y: number): KitPoint {
  return { type, x, y, tap: type === "up", dx: 0, dy: 0, hit: layer.hitAt(x, y, 0, "screen")?.screen ?? null };
}

function inside(q: Quad, width: number, height: number, safe: SafeArea) {
  assert.ok(q.x >= safe.left && q.x + q.w <= width - safe.right);
  assert.ok(q.y >= safe.top && q.y + q.h <= height - safe.bottom);
}

for (const screen of [TV, PHONE]) {
  test(`dialog, toast and print respect a ${screen.width}×${screen.height} safe area`, () => {
    const { layer, kit } = fixture(screen);
    const { width, height, safe } = screen;
    const dialog = new Dialog(kit, "screen");
    dialog.layout(width, height, safe);
    const copy = "You can put food on the table and watch what the fly decides to do next.";
    dialog.open({ icon: "need-hungry", text: copy });
    const panel = dialog.action.root.parent;
    assert.ok(panel);
    inside(panel, width, height, safe);
    assert.ok(Math.abs(panel.x + panel.w / 2 - (width + safe.left - safe.right) / 2) <= 1);
    if (height > width) assert.ok(panel.y + panel.h / 2 > height * 2 / 3);
    else assert.equal(panel.w, 424);
    assert.equal(dialog.action.icon, "chevron-right");
    assert.equal(dialog.action.root.w, 96);
    assert.equal(dialog.action.root.h, 44);
    assert.equal(dialog.action.root.x + dialog.action.root.w / 2, panel.w / 2);
    assert.ok(dialog.action.focused, "focus is immediate");

    const toast = new Toast(kit, "screen");
    toast.layout(width, height, safe);
    toast.show({ icon: "check", icons: ["need-hungry", "star", "star-empty"] });
    inside(toast.root, width, height, safe);
    assert.equal(toast.root.y, safe.top + SPACE.lg);
    assert.ok(Math.abs(toast.root.x + toast.root.w / 2 - (width + safe.left - safe.right) / 2) <= 1);

    const print = new PrintDrop(kit, "screen");
    print.layout(width, height, safe);
    inside(print.root, width, height, safe);
    assert.equal(width - safe.right - print.root.x - print.root.w, SPACE.xl);
    assert.equal(height - safe.bottom - print.root.y - print.root.h, SPACE.xl);

    layer.update(DT);
    const card = child(layer, panel, Card);
    const text = writtenOn(layer.atlas.pages[card.image.page].g).filter((line) => line.size === TYPE.body);
    assert.equal(text.map(({ text }) => text).join(" "), copy);
    assert.ok(text.every((line) => line.align === "center" && line.width <= card.w));
  });
}

test("larger text is measured and drawn within a narrow dialog's safe area", () => {
  const { layer, kit } = fixture(PHONE);
  const dialog = new Dialog(kit, "screen");
  uiPreferences.textScale = 1.2;
  try {
    dialog.layout(PHONE.width, PHONE.height, PHONE.safe);
    const copy = "You can put food on the table and watch what the fly decides to do next.";
    dialog.open({ icon: "need-hungry", text: copy });
    const panel = dialog.action.root.parent;
    assert.ok(panel);
    inside(panel, PHONE.width, PHONE.height, PHONE.safe);
    layer.update(DT);
    const card = child(layer, panel, Card);
    const text = writtenOn(layer.atlas.pages[card.image.page].g).filter((line) => line.size === TYPE.body * 1.2);
    assert.equal(text.map(({ text }) => text).join(" "), copy);
    assert.ok(text.every((line) => line.width <= card.w));
  } finally {
    uiPreferences.textScale = 1;
  }
});

test("dialog shields the scene, closes by Back, tap or Select, and calls back after exit", () => {
  const { layer, kit } = fixture();
  const surface = new Surface(kit, "screen");
  const behind = new IconBubble(surface, "behind", { icon: "check" }).place(0, 0, TV.width, TV.height);
  const dialog = new Dialog(kit, "screen");
  let closed = 0;
  dialog.onClose = () => closed++;
  dialog.open({ text: "Watch the fly." });
  const panel = dialog.action.root.parent;
  assert.ok(panel);
  assert.equal(dialog.action.surface.focus.current, dialog.action);
  const scrim = layer.quads.find((q) => q instanceof Scrim);
  assert.ok(scrim);
  assert.equal(scrim.w, TV.width);
  assert.equal(scrim.h, TV.height);
  layer.update(DT);
  assert.ok(panel.dy > 0);
  assert.ok(scrim.opacity > 0 && scrim.opacity < DIM.opacity);
  advance(layer, dialog, MOTION.rise + 0.4);
  assert.equal(scrim.opacity, DIM.opacity);

  const blankX = panel.x + SPACE.md;
  const blankY = panel.y + SPACE.md;
  assert.equal(layer.hitAt(blankX, blankY, 0, "screen"), null);
  assert.equal(dialog.point(pointer(layer, "down", blankX, blankY)), false);
  assert.equal(dialog.point(pointer(layer, "up", blankX, blankY)), false);
  assert.equal(dialog.isOpen, true);

  assert.equal(dialog.press("back", true), "none");
  assert.equal(dialog.press("back"), "back");
  dialog.close();
  advance(layer, dialog, MOTION.rise / 2);
  assert.equal(closed, 0);
  assert.ok(dialog.isOpen && panel.dy > 0 && scrim.opacity < DIM.opacity);
  assert.equal(dialog.press("select"), "blocked");
  advance(layer, dialog, MOTION.rise);
  assert.equal(closed, 1);
  assert.equal(dialog.isOpen, false);
  assert.equal(layer.hitAt(blankX, blankY, 0, "screen")?.hit.id, behind.id);

  dialog.open({ text: "Watch the fly.", action: "chevron-right" });
  assert.equal(dialog.action.icon, "chevron-right");
  layer.update(DT);
  advance(layer, dialog, MOTION.rise + 0.2);
  const action = dialog.action.bounds({ x: 0, y: 0, w: 0, h: 0 });
  const x = action.x + action.w / 2;
  const y = action.y + action.h / 2;
  assert.equal(layer.hitAt(x, y, 0, "screen")?.hit.id, dialog.action.id);
  assert.equal(dialog.point(pointer(layer, "down", x, y)), true);
  assert.equal(dialog.point(pointer(layer, "up", x, y)), true);
  advance(layer, dialog, MOTION.rise + DT);
  assert.equal(closed, 2);

  dialog.open({ text: "Watch the fly." });
  assert.equal(dialog.press("select"), "activated");
  advance(layer, dialog, MOTION.rise + DT);
  assert.equal(closed, 3);
  assert.equal(dialog.press("back"), "none");
});

test("a confirm dialog can be cancelled by pointer without taking its action", () => {
  const { kit, layer } = fixture(PHONE);
  const dialog = new Dialog(kit, "screen");
  dialog.layout(PHONE.width, PHONE.height, PHONE.safe);
  let confirmed = false;
  dialog.action.onActivate = () => { confirmed = true; };
  dialog.open({ text: "Follow Pip?", icon: "frame-follow", cancel: true });
  layer.update(DT);
  advance(layer, dialog, MOTION.rise * 2);
  const cancel = dialog.action.surface.widgets.get("dialog-cancel");
  assert.ok(cancel?.focusable);
  const box = cancel.bounds({ x: 0, y: 0, w: 0, h: 0 });
  const x = box.x + box.w / 2;
  const y = box.y + box.h / 2;
  assert.equal(layer.hitAt(x, y, 0, "screen")?.hit.id, cancel.id);
  assert.equal(dialog.point(pointer(layer, "down", x, y)), true);
  assert.equal(dialog.point(pointer(layer, "up", x, y)), true);
  advance(layer, dialog, MOTION.rise + DT);
  assert.equal(dialog.isOpen, false);
  assert.equal(confirmed, false);
  dialog.open({ text: "Follow Pip?" });
  assert.equal(cancel.focusable, false);
});

test("a reopened dialog keeps its new content and cancels the pending close", () => {
  const { layer, kit } = fixture();
  const dialog = new Dialog(kit, "screen");
  let closed = 0;
  dialog.onClose = () => closed++;
  dialog.open({ text: "Look at the table." });
  layer.update(DT);
  dialog.close();
  advance(layer, dialog, MOTION.rise / 2);
  dialog.open({ text: "Look at the sky.", icon: "star" });
  layer.update(DT);
  advance(layer, dialog, MOTION.rise * 2);
  assert.equal(closed, 0);
  assert.ok(dialog.isOpen && dialog.action.focused);
});

test("the dialog ring moves with the button inside a transformed parent", () => {
  const { layer, kit } = fixture();
  const parent = layer.add(new Group()).place(75, 48, TV.width, TV.height);
  parent.scale = 0.8;
  const dialog = new Dialog(kit, "screen", parent);
  dialog.open({ text: "Watch the fly." });
  layer.update(DT);
  advance(layer, dialog, 1);
  const ring = dialog.action.surface.ring;
  const action = dialog.action.bounds({ x: 0, y: 0, w: 0, h: 0 });
  assert.ok(Math.abs(ring.wx - action.x) < 1);
  assert.ok(Math.abs(ring.w * ring.wa - action.w) < 1);
  assert.ok(Math.abs(ring.wy - action.y) < 1);
});

test("toast refreshes the linger timer and bounces when content is replaced", () => {
  const { kit, layer } = fixture();
  const toast = new Toast(kit, "screen");
  toast.show({ icon: "check", text: "Welcome back" });
  layer.update(DT);
  assert.ok(toast.root.dy < 0 && toast.root.opacity < 1);
  advance(layer, toast, MOTION.rise + MOTION.linger - 0.2);

  toast.show({ icon: "check", icons: ["need-hungry", "star"] });
  layer.update(DT);
  assert.ok(toast.root.scale < 1);
  assert.equal(child(layer, toast.root, Card).visible, false);
  assert.equal(layer.hitAt(toast.root.x + toast.root.w / 2, toast.root.y + toast.root.h / 2), null);
  advance(layer, toast, MOTION.rise + MOTION.linger - 0.1);
  assert.ok(toast.root.visible);
  advance(layer, toast, 0.15);
  assert.ok(toast.root.visible && toast.root.dy < 0 && toast.root.opacity < 1);
  advance(layer, toast, MOTION.fade);
  assert.equal(toast.root.visible, false);
});

test("sparkles reuse their sprites and move, turn and fade without drawing", () => {
  const { kit, layer } = fixture();
  const sparkle = new Sparkle(kit, null, 5);
  const sprites = layer.quads.filter((q) => q.parent === sparkle.root);
  assert.equal(sprites.length, 5);
  sparkle.burst(80, 90);
  layer.update(0);
  const first = sprites[0];
  const x = first.wx;
  layer.update(0.1);
  assert.equal(layer.drawn, 0);
  assert.ok(first.wx > x && first.rotation !== 0 && first.wOpacity < 1);
  layer.update(1);
  assert.ok(sprites.every((q) => q.culled));
  sparkle.burst(120, 140);
  layer.update(0);
  assert.equal(layer.drawn, 0);
  assert.deepEqual(layer.quads.filter((q) => q.parent === sparkle.root), sprites);
  assert.ok(sprites.every((q) => !q.culled));
});

test("print lands once, squashes, emits sparkles and exits after lingering", () => {
  const { kit, layer } = fixture(PHONE);
  const print = new PrintDrop(kit, "screen", { corner: "top-left" });
  print.layout(PHONE.width, PHONE.height, PHONE.safe);
  assert.equal(print.root.x, PHONE.safe.left + SPACE.xl);
  assert.equal(print.root.y, PHONE.safe.top + SPACE.xl);

  const image = layer.icon("landscape", 100, 50, () => {});
  let landed = 0;
  print.onLanded = () => landed++;
  print.drop({ picture: image, caption: "First sighting" });
  assert.ok(print.root.y + print.root.dy + print.root.h < 0);
  const picture = child(layer, print.root, Sprite);
  const card = child(layer, print.root, Card);
  assert.equal(picture.image, image);
  assert.equal(picture.w / picture.h, 2);
  layer.update(DT);
  assert.ok(layer.drawn > 0);
  assert.equal(card.image.draws, 1);
  advance(layer, print, MOTION.land.response - 2 * DT);
  assert.equal(landed, 0);
  advance(layer, print, 3 * DT);
  assert.equal(landed, 1);
  assert.ok(print.root.scale < 1);
  assert.ok(layer.quads.some((q) => q instanceof Sprite && q.image === kit.icon("sparkle") && !q.culled));
  advance(layer, print, MOTION.linger - 0.1);
  assert.ok(print.root.visible);
  advance(layer, print, 0.2);
  assert.ok(print.root.visible && print.root.dy < 0 && print.root.opacity < 1);
  advance(layer, print, MOTION.rise);
  assert.equal(print.root.visible, false);
  assert.equal(landed, 1);

  print.drop({ icon: "star", color: COLOR.gold });
  layer.update(DT);
  assert.equal(card.image.draws, 2);
  assert.equal(picture.image, kit.icon("star"));
  advance(layer, print, MOTION.land.response + DT);
  assert.equal(landed, 2);
});

test("stamp changes its rim once per earned change and lands with a sparkle ring", () => {
  const { kit, layer } = fixture();
  const surface = new Surface(kit, "screen");
  const stamp = new StampEmblem(surface, "stamp", { icon: "star" }).place(30, 40, 110, 90);
  const face = child(layer, stamp.root, Group);
  const card = child(layer, face, Card);
  const motif = child(layer, face, Sprite);
  assert.equal(face.w, face.h);
  assert.equal(face.x, 10);
  assert.ok(motif.opacity < 1 && motif.tintR < 1);
  assert.equal(surface.press("right"), "revealed");
  assert.equal(surface.focus.current, stamp);
  layer.update(DT);
  assert.equal(layer.hitAt(85, 85, 0, "screen")?.hit.kind, KIT_HIT);

  const draws = card.image.draws;
  stamp.earned = true;
  stamp.land();
  assert.ok(face.scale > 1.6 && face.dy < 0 && face.rotation !== 0);
  layer.update(DT);
  assert.equal(card.image.draws, draws + 1);
  assert.equal(motif.opacity, 1);
  advance(layer, surface, MOTION.land.response * 0.6 + DT);
  assert.ok(face.scale < 1);
  assert.ok(layer.quads.some((q) => q instanceof Sprite && q.image.name === "icon:sparkle" && !q.culled));
  advance(layer, surface, 1.5);
  assert.equal(face.scale, 1);
  assert.equal(Math.abs(face.dy), 0);
  stamp.earned = true;
  layer.update(DT);
  assert.equal(layer.drawn, 0);
});

test("gauge springs its fill across compact and wide layouts, opting into focus only when requested", () => {
  const { kit, layer } = fixture();
  const surface = new Surface(kit, "screen");
  const gauge = new Gauge(surface, "need", { icon: "need-hungry", color: COLOR.hunger, value: 0.25 }).place(12, 16, 120, 40);
  const fill = child(layer, gauge.root, Scrim);
  const gloss = layer.quads.find((q) => q instanceof Scrim && q.parent === gauge.root && q !== fill)!;
  const track = child(layer, gauge.root, Glass);
  const focused = new Gauge(surface, "other", { icon: "need-hungry", color: "#fa8", value: 0, focusable: true }).place(12, 72, 400, 40);
  layer.update(DT);
  assert.ok(fill.w > 0 && fill.x + fill.w < track.x + track.w);
  assert.equal(layer.hitAt(20, 30, 0, "screen"), null);
  assert.equal(layer.hitAt(20, 80, 0, "screen")?.hit.id, focused.id);
  assert.equal(gauge.focusable, false);
  surface.press("right");
  assert.equal(surface.focus.current, focused);

  const oldWidth = fill.w;
  gauge.value = 1;
  advance(layer, surface, 0.1);
  assert.ok(fill.w > oldWidth && fill.x + fill.w < track.x + track.w);
  assert.ok(gloss.visible && gloss.w < fill.w && gloss.y + gloss.h <= fill.y + fill.h / 2);
  gauge.place(12, 16, 400, 40);
  advance(layer, surface, 1);
  assert.equal(fill.x + fill.w, 400 - SPACE.xs);
  gauge.value = -1;
  advance(layer, surface, 1);
  assert.equal(fill.w, 0);
  assert.equal(fill.visible, false);
  assert.equal(gloss.visible, false);
});

test("changing a counter redraws its text once and stars appear in order without redraws", () => {
  const { kit, layer } = fixture();
  const surface = new Surface(kit, "screen");
  const options = { icon: "check", text: "14/40" } as const;
  const chip = new CounterChip(surface, "count", options).place(12, 16, CounterChip.widthFor(kit, options), 36);
  const card = child(layer, chip.root, Card);
  const stars = new StarRow(surface, "score", { count: 3 }).place(12, 60, 120, 36);
  const sprites = layer.quads.filter((q): q is Sprite => q instanceof Sprite && q.parent === stars.root);
  layer.update(DT);
  const initialDraws = card.image.draws;
  assert.equal(surface.focus.items.length, 0);
  assert.equal(layer.hitAt(40, 30), null);

  chip.text = "15/40";
  stars.show(2);
  layer.update(DT);
  assert.equal(card.image.draws, initialDraws + 1);
  assert.ok(chip.root.scale < 1);
  assert.equal(sprites.filter((q) => q.visible).length, 1);
  advance(layer, surface, MOTION.spring.response / 4);
  assert.equal(sprites.filter((q) => q.visible).length, 2);
  advance(layer, surface, MOTION.spring.response / 4);
  assert.equal(sprites.filter((q) => q.visible).length, 3);
  assert.deepEqual(sprites.map((q) => q.image.name), ["icon:star", "icon:star", "icon:star-empty"]);
  assert.ok(sprites[0].x < sprites[1].x && sprites[1].x < sprites[2].x);

  stars.hide();
  chip.text = "15/40";
  advance(layer, surface, 1);
  assert.ok(sprites.every((q) => q.culled));
});
