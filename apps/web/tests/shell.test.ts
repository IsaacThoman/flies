import assert from "node:assert/strict";
import { test } from "node:test";
import { Card, Glass, HitMap, ICON_IDS, MOTION, Sprite, Target, SIZE } from "@fly/ui";
import { TV_FRAME, frameFor } from "../src/display.ts";
import { LESSONS_UNLOCK } from "../src/lessons/catalog.ts";
import { Notebook, UNLOCKS } from "../src/notebook/notebook.ts";
import { TOOLS } from "../src/tools/hands.ts";
import { hudLayout, safeRect } from "../src/ui/layout.ts";
import { PhotoMode } from "../src/ui/screens/photo.ts";
import type { Shell } from "../src/ui/screens/types.ts";
import { BuildPalette } from "../src/ui/shell/build.ts";
import type { HomeTileId } from "../src/ui/shell/home.ts";
import { PlayHud } from "../src/ui/shell/hud.ts";
import type { BadgeState } from "../src/ui/shell/hud.ts";
import { Ring, ringStep } from "../src/ui/shell/ring.ts";
import { SLOTS, kindsOf, slotOf } from "../src/ui/shell/slots.ts";
import { homeRig, kitRig } from "./shell-rig.ts";
import { blankCanvas, writtenOn } from "./canvas.ts";
import { frames } from "./shapes.ts";

test("Ring slots expose the kinds they hold and each kind has artwork", () => {
  const notebook = new Notebook(null, "slots-test");
  const kinds = (index: number) => kindsOf(SLOTS[index], (id) => notebook.isUnlocked(id));
  const ids = (index: number) => kinds(index).map(({ tool, variant }) => TOOLS[tool].variants[variant].id);
  assert.deepEqual(SLOTS.map(({ id }) => id), ["food", "feather", "finger", "breeze", "ball", "camera", "build", "sky"]);
  assert.deepEqual(SLOTS.map((_, i) => ids(i)), [
    ["sugar", "honey", "water", "coffee", "laced", "clear"],
    ["feather"], ["fingertip"], ["gentle", "strong"], ["ball"],
    ["follow", "eyes", "inside", "why"], [],
    ["clock", "morning", "noon", "golden", "dusk", "night"],
  ]);
  const scents = TOOLS.find(({ id }) => id === "feed")!.variants.filter((v) => "unlock" in v && v.unlock === "scent-drops");
  assert.ok(scents.length > 1);
  notebook.unlock(scents[0].id);
  assert.ok(!ids(0).includes(scents[0].id), "a single scent ID does not unlock the family");
  notebook.unlock("scent-drops");
  for (const scent of scents) assert.ok(ids(0).includes(scent.id));
  for (const { ids } of UNLOCKS) for (const id of ids) notebook.unlock(id);
  for (const [i, slot] of SLOTS.entries()) {
    assert.ok(ICON_IDS.includes(slot.icon));
    for (const kind of kinds(i)) {
      assert.ok(ICON_IDS.includes(kind.icon) && kind.icon !== "sparkle", kind.label);
      assert.equal(slotOf(TOOLS[kind.tool].id), i);
    }
  }
  for (const food of ["jam", "banana", "berry"]) assert.ok(ids(0).includes(food));
  assert.equal(slotOf("place"), -1);
  assert.equal(kinds(slotOf("view"))[0].photo, true);
});

test("Ring arrows and compass aim take slots by Select or tap, and Back and the outside close it", () => {
  const { kit, step, tap, layer } = kitRig();
  const ring = new Ring(kit);
  ring.layout(TV_FRAME);
  const open = () => ring.open(427, 240, 0, false, true);
  const tick = (count?: number) => step((dt) => ring.update(dt), count);
  const calls: number[] = [];
  ring.onTake = (index) => calls.push(index);

  assert.equal(ring.isOpen, false);
  open();
  assert.equal(ring.pointed, 0);
  tick();
  ring.press("right", false);
  assert.equal(ring.pointed, 1);
  ring.aim(0.1, 0);
  assert.equal(ring.pointed, 1);
  ring.aim(0.7, 0);
  assert.equal(ring.pointed, 2);
  ring.press("select", false);
  assert.deepEqual(calls, [2]);
  assert.equal(ring.isOpen, false);
  tick(120);
  assert.equal(layer.hitAt(427, 240, 0, "ring"), null);

  open();
  tick();
  assert.equal(tap("ring", 427, 336, (p) => ring.point(p))?.id, "slot-ball");
  open();
  tick();
  assert.equal(tap("ring", 20, 20, (p) => ring.point(p))?.kind, "outside");
  assert.equal(ring.isOpen, false);
  open();
  ring.press("back", true);
  assert.ok(ring.isOpen);
  ring.press("back", false);
  assert.equal(ring.isOpen, false);
  assert.deepEqual(calls, [2, 4]);
});

test("the Ring's arrows step round it, even pressed as it opens, and a swipe picks the slot it points at", () => {
  const { kit, step } = kitRig();
  const ring = new Ring(kit);
  ring.layout(TV_FRAME);
  const open = (at: number) => ring.open(427, 240, at, false, true);
  // Slots run clockwise from the top: Food, Feather, Fingertip, Breeze, Ball, Camera, Build, Sky.
  const walks: [number, ("up" | "down" | "left" | "right")[], number[]][] = [
    [0, ["right", "right", "right", "right", "right", "right", "right", "right"], [1, 2, 3, 4, 5, 6, 7, 0]],
    [0, ["left", "left"], [7, 6]],
    [6, ["left", "right"], [5, 6]],
    [2, ["up", "up", "up"], [1, 0, 0]],
    [2, ["down", "down", "down"], [3, 4, 4]],
    [6, ["up", "up", "down"], [7, 0, 1]],
    // Up on the Camera opens its kinds: still the Camera's slot, and Down comes back to it.
    [4, ["down", "up"], [4, 5]],
    [5, ["up", "right", "down", "left"], [5, 5, 5, 4]],
    [7, ["down", "down", "down"], [6, 5, 4]],
  ];
  for (const [from, presses, expected] of walks) {
    // Pressed in the first frame, the bubbles still at the middle, as fast as the remote's own repeat.
    open(from);
    step((dt) => ring.update(dt), 1);
    const seen = presses.map((button, i) => {
      ring.press(button, i > 0 && button === presses[i - 1]);
      return ring.pointed;
    });
    assert.deepEqual(seen, expected, `from ${SLOTS[from].id}: ${presses.join(" ")}`);
    ring.close();
    step((dt) => ring.update(dt), 60);
  }
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((at) => [ringStep("up", at, 8), ringStep("down", at, 8)]), [[0, 1], [-1, 1], [-1, 1], [-1, 1], [1, 0], [1, -1], [1, -1], [1, -1]]);

  // A swipe on the remote (y up) points like a compass, whichever way it goes.
  for (let slot = 0; slot < 8; slot++) {
    open(slot === 0 ? 4 : 0);
    const a = (slot / 8) * Math.PI * 2;
    for (let i = 0; i < 4; i++) ring.aim(Math.sin(a) * 0.15, Math.cos(a) * 0.15);
    assert.equal(ring.pointed, slot, `a swipe towards ${SLOTS[slot].id}`);
    ring.close();
  }
});

test("a pointer-opened Ring shows focus at the first arrow before stepping", () => {
  const { kit, step } = kitRig();
  const ring = new Ring(kit);
  ring.layout(TV_FRAME);
  ring.open(427, 240, 3, false, false);
  step((dt) => ring.update(dt), 1);
  ring.press("right", false);
  assert.equal(ring.pointed, 3);
  assert.ok(ring.surface.showingFocus);
  ring.press("right", false);
  assert.equal(ring.pointed, 4);
});

test("the phone Ring and all Camera views stay in thumb reach when rotated", () => {
  const portrait = frameFor(393, 852, { top: 59, right: 0, bottom: 34, left: 0 }, true);
  const landscape = frameFor(852, 393, { top: 0, right: 59, bottom: 21, left: 59 }, true);
  const { kit, step, tap } = kitRig(portrait);
  const ring = new Ring(kit);
  const tick = () => step((dt) => ring.update(dt));
  const press = (id: string) => {
    const { x, y, w, h } = ring.surface.widgets.get(id)!.root;
    assert.equal(tap("ring", x + w / 2, y + h / 2, (p) => ring.point(p))?.id, id);
    tick();
  };
  const checkReach = (frame: typeof portrait) => {
    const a = safeRect(frame);
    for (const widget of ring.surface.widgets.values()) {
      const { visible, x, y, w, h } = widget.root;
      if (!visible) continue;
      assert.ok(w >= SIZE.target && h >= SIZE.target, widget.id);
      assert.ok(x >= a.x && x + w <= a.x + a.w, widget.id);
      assert.ok(y >= a.y && y + h <= a.y + a.h, widget.id);
      assert.ok(y + h / 2 >= frame.design.height * 2 / 3, widget.id);
    }
  };

  ring.layout(portrait);
  ring.open(20, 30, 0, false, false);
  tick();
  checkReach(portrait);
  press("slot-camera");
  assert.equal(ring.bubbles[0].root.visible, false);
  checkReach(portrait);
  ring.layout(landscape);
  tick();
  checkReach(landscape);
  press("ring-tools");
  checkReach(landscape);
  press("slot-camera");
  let chosen = "";
  ring.onCamera = (kind) => { chosen = kind; };
  press("camera-inside");
  assert.equal(chosen, "inside");
  assert.equal(ring.isOpen, false);

  ring.open(20, 30, 0, false, false);
  tick();
  assert.ok(ring.surface.access({ id: "slot-camera", action: "activate" }));
  tick();
  assert.equal(ring.surface.focus.current?.id, "camera-photo");
  assert.ok(ring.surface.describe().some(({ id }) => id === "camera-above"));
});

test("small phones leave space for Photo zoom and the landscape print", () => {
  const portrait = frameFor(320, 568, undefined, true);
  const landscape = frameFor(852, 393, { top: 0, right: 59, bottom: 21, left: 59 }, true);
  const { kit } = kitRig(portrait);
  const noop = () => {};
  const photo = new PhotoMode(kit, { zoom: noop, back: noop, snap: noop, album: noop, refused: noop, changed: noop });
  const box = (id: string) => photo.surface.widgets.get(id)!.root;
  for (const frame of [portrait, landscape]) {
    photo.layout(frame);
    const ids = ["photo-back", "photo-far", "photo-shutter", "photo-near"];
    const a = safeRect(frame);
    let edge = a.x;
    for (const id of ids) {
      const { x, y, w, h } = box(id);
      assert.ok(x >= edge && x + w <= a.x + a.w, id);
      assert.ok(y + h / 2 >= frame.design.height * 2 / 3 && y + h <= a.y + a.h, id);
      edge = x + w;
    }
  }
  assert.ok(box("photo-print").h > 60, "there is room for an image over the print's caption");
});

test("Play HUD holds a kind, shows its name, and routes badge presses", () => {
  const { kit, layer, step, tap } = kitRig();
  const hud = new PlayHud(kit);
  const layout = hudLayout(TV_FRAME, true);
  hud.layout(layout, 854, 480, TV_FRAME.safe);
  const items = [
    { id: "sugar", icon: "food-sugar", label: "Sugar" },
    { id: "honey", icon: "food-honey", label: "Honey" },
  ] as const;
  const state: BadgeState = { colour: "#ffbb00", activity: "walking", needs: [], companions: [], name: "Clover" };
  const tick = (count?: number) => step((dt) => hud.update(dt, state), count);
  const name = layer.quads.find((q) => q instanceof Card && q.image.name === "play:in-hand:name");
  assert.ok(name instanceof Card);
  hud.hold(items, 0);
  hud.showWeather(null);
  tick();
  assert.equal(hud.inHand.index, 0);
  assert.ok(name.wOpacity > 0.9);
  assert.ok(hud.home.root.culled);
  assert.ok(hud.weather.root.culled);

  // A slot with exactly two kinds shows the other kind on both sides.
  const [cx, cy] = hud.inHandCentre;
  const neighbour = (x: number) => layer.hitAt(x, cy, 0, "play")?.hit.index;
  assert.equal(neighbour(cx - 60), 1);
  assert.equal(neighbour(cx + 60), 1);
  tap("play", cx - 60, cy, (p) => hud.surface.point(p));
  tick();
  assert.equal(hud.inHand.index, 1);
  assert.equal(neighbour(cx - 60), 0);
  assert.equal(neighbour(cx + 60), 0);

  hud.hold(items, 1);
  hud.showWeather("weather-clear");
  hud.pointing(true);
  tick();
  assert.equal(hud.inHand.index, 1);
  assert.ok(name.wOpacity > 0.9);
  const nameInk = blankCanvas();
  name.image.paint(nameInk, name.w, name.h, new HitMap());
  assert.deepEqual(writtenOn(nameInk).map(({ text }) => text), ["Honey"]);
  assert.equal(hud.weather.icon, "weather-clear");
  assert.equal(layer.hitAt(layout.home.x + 26, layout.home.y + 26, 0, "play")?.hit.id, "home");

  const firstWidth = hud.badge.width;
  state.needs = ["need-hungry"];
  state.companions = ["#333333", "#335577"];
  hud.pointing(false);
  tick(120);
  assert.ok(name.wOpacity > 0.9);
  assert.ok(hud.home.root.culled);
  assert.ok(hud.badge.width > firstWidth);
  assert.ok(layer.quads.some((q) => q instanceof Sprite && q.image === kit.icon("need-hungry") && !q.culled));
  const follow: number[] = [];
  hud.badge.onFollow = (id) => follow.push(id);
  const hits = layer.quads.flatMap((q) => q instanceof Target && q.hits.get(0)?.id === "badge" && !q.culled ? [q] : []);
  for (const q of hits) tap("play", q.wx + q.w / 2, q.wy + q.h / 2, (p) => hud.surface.point(p));
  assert.deepEqual(follow.sort(), [0, 1, 2]);
  state.needs = state.companions = [];
  tick();
  assert.equal(hud.badge.width, firstWidth);
  assert.ok(layer.quads.every((q) => !(q instanceof Sprite) || q.image !== kit.icon("need-hungry") || q.culled));
});

test("Home tiles grow before opening their screen, shrink on return, and Watch acts immediately", () => {
  const targets = { fly: "fly-book", notebook: "notebook", album: "album", places: "places", lessons: "lessons", visit: "online", watch: "watch", settings: "settings" } as const;
  for (const [id, target] of [...Object.entries(targets), ["visit", "soon"]] as [HomeTileId, string][]) {
    const { kit, layer, step, tap } = kitRig();
    const calls: string[] = [];
    const shell = { openFlyBook() {}, canPlayOnline: id !== "visit" || target === "online", open: (id: string) => calls.push(id), watch: () => calls.push("watch"), back: () => calls.push("back") } as unknown as Shell;
    const home = homeRig(shell, kit);
    home.layout(TV_FRAME);
    const glass = layer.quads.find((q) => q instanceof Glass && q.parent === home.surface.root);
    assert.ok(glass instanceof Glass);
    home.show();
    const tick = (count?: number) => step((dt) => home.update(dt), count);
    tick();
    assert.deepEqual(home.surface.describe().map(({ id }) => id), [...Object.keys(targets), "play"]);
    const locked = home.tile("lessons").describe();
    assert.equal(locked?.name, "Lessons");
    const count = UNLOCKS.find(({ ids }) => ids.includes(LESSONS_UNLOCK))!.count;
    assert.equal(locked?.description, `Locked. Opens when: At the kitchen counter, or at ${count} sightings. 0 now.`);
    assert.equal(locked?.value, `0 of ${count} sightings`);
    home.surface.access({ id: "missing", action: "activate" });
    assert.deepEqual(calls, []);
    if (id === "settings") {
      const { x, y, w, h } = home.tile(id).bounds({ x: 0, y: 0, w: 0, h: 0 });
      assert.equal(tap("home", x + w / 2, y + h / 2, (p) => home.point(p))?.id, id);
    } else home.surface.access({ id: id, action: "activate" });
    if (id === "watch") {
      assert.deepEqual(calls, ["watch"]);
      continue;
    }
    tick(Math.floor(MOTION.grow * 60) - 1);
    assert.deepEqual(calls, []);
    assert.ok(glass.visible && glass.w > home.tile(id).root.w);
    assert.ok(home.tile(id).root.wOpacity < 0.5);
    const expanded = glass.w;
    tick(3);
    assert.deepEqual(calls, [target]);
    home.hide();
    home.show();
    home.enter();
    tick(2);
    assert.ok(glass.visible && glass.w >= expanded - 2);
    tick(14);
    assert.ok(glass.visible && glass.w < expanded);
    tick();
    assert.equal(glass.visible, false);
    home.press("back", false);
    assert.deepEqual(calls, [target, "back"]);
  }
});

test("Home keeps remote focus on a footer action and distinguishes world taps from the menu", () => {
  const { kit, step, tap } = kitRig();
  const calls: string[] = [];
  const home = homeRig({ play: () => calls.push("play") } as unknown as Shell, kit);
  home.layout(TV_FRAME);
  home.show();
  home.enter();
  home.surface.showFocus(true);
  step((dt) => home.update(dt));
  home.press("right", false);
  home.press("right", false);
  home.press("right", false);
  home.press("down", false);
  assert.equal(home.focusedId, "settings");
  home.press("down", false);
  assert.equal(home.focusedId, "play");
  home.press("select", false);
  assert.deepEqual(calls, ["play"]);
  const { x, y } = home.surface.widgets.get("home:desk")!.bounds({ x: 0, y: 0, w: 0, h: 0 });
  tap("home", x + 8, y + 8, (point) => home.point(point));
  assert.deepEqual(calls, ["play"]);
  tap("home", x / 2, y + 30, (point) => home.point(point));
  assert.deepEqual(calls, ["play", "play"]);
});

test("opening an older print or deleting the newest preserves Album's new state", () => {
  const { kit } = kitRig();
  const older = { id: "old", at: 100, place: "picnic", label: "Older", size: 12, w: 100, h: 100, key: "", kind: "photo" as const };
  const latest = { ...older, id: "latest", at: 200, label: "Latest" };
  const journal = { changes: 0, entries: [older, latest], picture: async () => null };
  const home = homeRig({} as Shell, kit, journal);
  home.layout(TV_FRAME);
  home.show();
  const ribbon = () => home.tile("album").describe()?.description;
  assert.equal(ribbon(), "New");
  home.markViewed("album", older.id);
  assert.equal(ribbon(), "New");
  home.markViewed("album");
  assert.equal(ribbon(), undefined);
  journal.entries.pop();
  journal.changes++;
  home.update(1 / 60);
  assert.equal(ribbon(), undefined);
});

test("every Home tile is reachable by a pointer on TV, phone and tablet frames", () => {
  for (const [name, frame] of [["TV", TV_FRAME] as const, ["a short and narrow window", frameFor(390, 300)] as const, ...frames()]) {
    const { kit, layer, step } = kitRig(frame);
    const shell = {} as Shell;
    const home = homeRig(shell, kit);
    home.layout(frame);
    home.show();
    step((dt) => home.update(dt));
    const safe = safeRect(frame);
    for (const widget of [...home.tiles, home.surface.widgets.get("play")!]) {
      const { x, y, w, h } = widget.bounds({ x: 0, y: 0, w: 0, h: 0 });
      assert.ok(x >= safe.x && y >= safe.y && x + w <= safe.x + safe.w && y + h <= safe.y + safe.h, name);
      assert.equal(layer.hitAt(x + w / 2, y + h / 2, 0, "home")?.hit.id, widget.id, name);
      if (frame.coarse) assert.ok(Math.min(w, h) * frame.unit >= 44, `${name}: ${widget.id}`);
    }
  }
});


test("Build leaves thumb-sized targets inside the phone's safe area", () => {
  for (const [width, height] of [[320, 568], [568, 320], [390, 844], [844, 390]]) {
    const portrait = height > width;
    const frame = frameFor(width, height, portrait
      ? { top: 20, left: 0, bottom: 12, right: 0 }
      : { top: 0, left: 24, bottom: 8, right: 24 }, true);
    const { kit } = kitRig(frame);
    const palette = new BuildPalette(kit);
    palette.layout(frame, true);
    const safe = safeRect(frame);
    const tray = palette.palette.root.parent!.parent!;
    assert.ok(palette.palette.root.w * 0.88 >= SIZE.target, "neighbouring pieces are targets too");
    for (const action of [palette.exit, palette.undo, palette.redo, palette.bin]) {
      const { x, y, w, h } = action.root;
      assert.ok(w >= SIZE.target && h >= SIZE.target);
      assert.ok(x >= safe.x && x + w <= safe.x + safe.w && y >= safe.y && y + h <= safe.y + safe.h);
    }
    if (portrait) {
      assert.ok(tray.w >= safe.w - 16, "the palette spans the safe width");
      assert.ok(palette.undo.root.y > tray.y + tray.h, "edit controls have their own row");
    } else assert.ok(palette.undo.root.x >= tray.x + tray.w, "edit controls sit beside the palette");
  }
});
