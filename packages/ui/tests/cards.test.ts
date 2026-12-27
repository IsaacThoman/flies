import assert from "node:assert/strict";
import { test } from "node:test";
import { blankCanvas } from "../../../apps/web/tests/canvas.ts";
import {
  Atlas, AtlasImage, Group, MAX_PAGES, Picture, QUAD_FLOATS, QuadKind, Scrim, ShelfPacker, Spring, Tween, UiLayer,
  SHORT_FADE, easeInOut, easeOut, easeOutBack, fadeTo, linear, popIn, popOut, press, sameTarget, slideIn, slideOut, uiPreferences,
} from "../src/index.ts";

const DT = 1 / 60;
const makeCanvas = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
const noPaint = () => {};

test("cards shown with no room repack fragmented rows before being drawn below density", () => {
  const layer = new UiLayer(makeCanvas, 64, 65);
  const labels = Array.from({ length: 3 }, (_, i) => layer.card(`label-${i}`, 13, 7, noPaint));
  const sheets = Array.from({ length: 3 }, (_, i) => layer.card(`sheet-${i}`, 45, 48, noPaint));
  assert.ok(sheets.some((card) => card.image.page < 0), "a label row blocks the third sheet");
  layer.update(0);
  assert.equal(layer.drawn, 6, "every card shown is drawn the same frame");
  assert.ok([...labels, ...sheets].every((card) => card.image.page >= 0 && card.image.scale === 1));
  assert.deepEqual(layer.atlas.stats, { evicted: 0, repacks: 1, reduced: 0, lowered: 0, failed: 0 });
  layer.update(0);
  assert.equal(layer.drawn, 0, "the atlas stays clean after the content settles");
});

/** Screens of cards, as the game builds them: all made at once, then one shown at a time. */
function screens(layer: UiLayer, sizes: [number, number][][]) {
  return sizes.map((cards, n) => {
    const root = layer.add(new Group());
    root.visible = false;
    const made = cards.map(([w, h], i) =>
      layer.card(`screen-${n}:${i}`, w, h, (_g, w, h, hits) => hits.add("kit", 0, 0, w, h, 0, 0, `screen-${n}:${i}`), root).place(i * 3, i * 3, w, h));
    return { root, cards: made };
  });
}

function showOnly(layer: UiLayer, all: { root: Group }[], shown: number) {
  all.forEach((screen, n) => (screen.root.visible = n === shown));
  layer.update(DT);
}

test("cards not on screen give their places to ones that are, least recently shown first", () => {
  // Pages of 64×64 hold two 30-tall cards on each of their two shelves: twelve in all, three screens of four.
  const layer = new UiLayer(makeCanvas, 64, 64);
  const all = screens(layer, Array.from({ length: 5 }, () => Array.from({ length: 4 }, (): [number, number] => [30, 30])));
  assert.equal(all.flatMap((s) => s.cards).filter((card) => card.image.page < 0).length, 8, "the first three screens took every place");
  for (const n of [0, 1, 2]) showOnly(layer, all, n);
  showOnly(layer, all, 3);
  assert.ok(all[3].cards.every((card) => card.image.page >= 0 && !card.image.dirty), "the screen shown is placed and drawn in the frame it shows");
  assert.ok(all[0].cards.every((card) => card.image.page < 0), "the screen shown longest ago gave its places back");
  assert.ok([1, 2].every((n) => all[n].cards.every((card) => card.image.page >= 0)), "more recent screens kept theirs");
  showOnly(layer, all, 4);
  assert.ok(all[1].cards.every((card) => card.image.page < 0));
  showOnly(layer, all, 0);
  assert.ok(all[0].cards.every((card) => card.image.page >= 0 && card.image.draws === 2), "a screen shown again is drawn again");
  assert.deepEqual(layer.atlas.stats, { evicted: 12, repacks: 0, reduced: 0, lowered: 0, failed: 0 });
});

test("a thousand screen changes of mixed cards never leave a card on screen unplaced or unpressable", () => {
  const rand = randomInt(7);
  const layer = new UiLayer(makeCanvas, 256, 128);
  // Twelve screens, each alone fitting the three pages, together several times what they hold.
  const sizes = Array.from({ length: 12 }, () => Array.from({ length: 3 + rand(8) }, (): [number, number] => [8 + rand(120), 6 + rand(50)]));
  const all = screens(layer, sizes);
  for (let turn = 0; turn < 1_000; turn++) {
    const n = rand(all.length);
    showOnly(layer, all, n);
    for (const card of all[n].cards) {
      assert.ok(card.image.page >= 0 && !card.image.dirty, `turn ${turn}: ${card.image.name} isn't drawn`);
      const hit = layer.hitAt(card.wx + card.w / 2, card.wy + card.h / 2);
      assert.ok(hit, `turn ${turn}: nothing to press on ${card.image.name}`);
      assert.equal(hit.hit.id?.startsWith(`screen-${n}:`), true);
    }
    // Something comes and goes as a screen does: a card made, used and taken away.
    if (rand(3) === 0) layer.remove(layer.card("passing", 10 + rand(60), 10 + rand(30), noPaint));
  }
  const { stats } = layer.atlas;
  assert.equal(stats.failed, 0);
  assert.equal(stats.reduced, 0, "every screen fits at full density once the others give way");
  assert.ok(stats.evicted > 100, "the tour needed the pages many times over");
});

test("a card on screen that doesn't fit beside the rest is drawn softer, then sharp again once there is room", () => {
  // Two 32-row shelves to a page, and eight rows spare.
  const layer = new UiLayer(makeCanvas, 64, 72);
  const root = layer.add(new Group());
  const filler = Array.from({ length: 6 }, (_, i) => layer.card(`filler-${i}`, 62, 30, noPaint, root));
  layer.update(DT);
  const late = layer.card("late", 40, 10, noPaint, root);
  layer.update(DT);
  assert.ok(late.image.page >= 0 && late.image.scale === 0.5, "every place is on screen, so the newcomer is drawn smaller");
  assert.equal(late.image.u1 - late.image.u0, (40 * late.image.scale) / 64, "its whole content is sampled, at its own density");
  assert.equal(layer.atlas.stats.reduced, 1);
  layer.remove(filler[0]);
  layer.update(DT);
  assert.equal(late.image.scale, 1);
  assert.equal(late.image.draws, 2);
  assert.equal(layer.atlas.stats.reduced, 0);
  assert.equal(layer.atlas.stats.failed, 0);
});

test("a card too large for any page at any density still records its targets and is pressed", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const layer = new UiLayer(makeCanvas, 16, 16);
  const huge = layer.card("huge", 200, 100, (_g, w, h, hits) => hits.add("kit", 0, 0, w, h, 0, 0, "huge"));
  layer.update(DT);
  layer.update(DT);
  assert.equal(huge.image.page, -1);
  assert.equal(layer.atlas.stats.failed, 1, "it is tried once, not every frame");
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(layer.hitAt(100, 50)?.hit.id, "huge");
});

test("room given back is tried once: a card still too big stays put, frame after frame, and one with no place is tried again", (t) => {
  t.mock.method(console, "warn", () => {});
  const layer = new UiLayer(makeCanvas, 64, 72);
  const root = layer.add(new Group());
  const filler = Array.from({ length: 6 }, (_, i) => layer.card(`filler-${i}`, 62, 30, noPaint, root));
  layer.update(DT);
  const late = layer.card("late", 40, 10, noPaint, root);
  const big = layer.card("big", 60, 30, noPaint, root);
  layer.update(DT);
  assert.equal(late.image.scale, 0.5);
  assert.equal(big.image.page, -1, "every place is on screen: nothing to take back");
  const small = layer.card("small", 4, 4, noPaint, root);
  layer.update(DT);
  layer.remove(small);
  // The room given back is tried: the card with no place once more, as it shows.
  layer.update(DT);
  layer.update(DT);
  const at = [late.image.page, late.image.px, late.image.py, late.image.draws];
  for (let i = 0; i < 30; i++) layer.update(DT);
  assert.deepEqual([late.image.page, late.image.px, late.image.py, late.image.draws], at, "no room for it yet, and it isn't moved again for that");
  assert.equal(layer.drawn, 0);
  layer.remove(filler[0]);
  layer.remove(filler[1]);
  layer.update(DT);
  layer.update(DT);
  assert.ok(big.image.page >= 0, "the card with no place is placed once there is room");
  assert.equal(layer.atlas.stats.reduced, layer.atlas.images.filter((image) => image.page >= 0 && image.scale < 1).length);
});

test("a card scrolled wholly out of its clip takes no place on the atlas", () => {
  const layer = new UiLayer(makeCanvas, 64, 64);
  const list = layer.add(new Group().place(0, 0, 50, 20));
  list.clipChildren = true;
  const near = layer.card("near", 40, 10, noPaint, list).place(0, 0, 40, 10);
  const far = layer.card("far", 40, 10, noPaint, list).place(0, 400, 40, 10);
  layer.atlas.remove(far.image);
  layer.atlas.add(far.image);
  layer.update(DT);
  assert.equal(near.image.shown, layer.atlas.frame);
  assert.notEqual(far.image.shown, layer.atlas.frame);
  far.y = 5;
  layer.update(DT);
  assert.equal(far.image.shown, layer.atlas.frame, "in view again, it is on screen");
});

test("empty shelves join their neighbours and split for whatever comes next", () => {
  const packer = new ShelfPacker(64, 64);
  const rows = [packer.alloc(64, 16), packer.alloc(64, 16), packer.alloc(64, 16), packer.alloc(64, 16)];
  assert.ok(rows.every(Boolean));
  packer.free(0, 16, 64);
  packer.free(0, 32, 64);
  assert.deepEqual(packer.alloc(30, 32), { x: 0, y: 16 }, "two freed rows hold a card twice as tall");
  packer.free(0, 16, 30);
  assert.deepEqual(packer.alloc(64, 8), { x: 0, y: 16 }, "a small card takes only its rows of the empty shelf");
  assert.deepEqual(packer.alloc(64, 24), { x: 0, y: 24 }, "and the rest is still one shelf");
});

function close(actual: number, expected: number, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${actual} within ${tolerance} of ${expected}`);
}

test("a critical spring approaches its target monotonically and settles exactly even after a long frame", () => {
  for (const dt of [DT, 1 / 20, 0.5, 3]) {
    const spring = new Spring(-2).to(7);
    let moving = true;
    for (let i = 0; i < 120 && moving; i++) {
      const previous = spring.value;
      moving = spring.step(dt);
      assert.ok(spring.value >= previous && spring.value <= spring.target, `step of ${dt}s crossed its target`);
    }
    assert.equal(moving, false);
    assert.equal(spring.value, 7);
    assert.equal(spring.velocity, 0);
    assert.equal(spring.step(dt), false);
  }
});

test("an underdamped spring overshoots and then settles exactly", () => {
  const spring = new Spring(0, 0.35, 0.5).to(1);
  let peak = 0;
  let moving = true;
  for (let i = 0; i < 120 && moving; i++) {
    moving = spring.step(DT);
    peak = Math.max(peak, spring.value);
  }
  assert.ok(peak > 1.1, `expected a bounce, peaked at ${peak}`);
  assert.equal(moving, false);
  assert.equal(spring.value, 1);
  assert.equal(spring.velocity, 0);
});

test("retargeting mid-flight preserves value and velocity until the spring steps", () => {
  const spring = new Spring(0).to(1);
  spring.step(0.05);
  const { value, velocity } = spring;
  assert.ok(velocity > 0);
  spring.to(-1);
  assert.equal(spring.value, value);
  assert.equal(spring.velocity, velocity);
  spring.step(0.001);
  assert.ok(spring.value > value, "it keeps moving before turning around");
});

test("reduced motion settles transforms in place and keeps a brief fade", () => {
  const q = new Group();
  uiPreferences.reduceMotion = true;
  try {
    popIn(q, 0.4);
    slideIn(q, 0, 80);
    q.step(SHORT_FADE / 2);
    assert.equal(q.opacity, 0.5);
    assert.equal(q.dy, 0);
    assert.equal(q.scale, 1);
    q.step(SHORT_FADE / 2);
    assert.equal(q.opacity, 1);
    slideOut(q, 0, -80);
    popOut(q, 0.4);
    q.step(SHORT_FADE / 2);
    assert.equal(q.opacity, 0.5);
    assert.equal(q.dy, 0);
    assert.equal(q.scale, 1);
    q.step(SHORT_FADE / 2);
    assert.equal(q.opacity, 0);
  } finally {
    uiPreferences.reduceMotion = false;
  }
});

test("the exact spring solution composes across frame boundaries", () => {
  const single = new Spring(3).to(-7);
  const split = new Spring(3).to(-7);
  single.step(0.1);
  split.step(0.05);
  split.step(0.05);
  close(single.value, split.value);
  close(single.velocity, split.velocity);
});

test("tweens ease over a fixed duration, start interruptions from the current value, and can snap", () => {
  for (const [ease, atQuarter] of [[linear, 0.25], [easeOut, 0.578125], [easeInOut, 0.0625]] as const) {
    const tween = new Tween(2).to(10, 1, ease);
    assert.equal(tween.step(0.25), true);
    close(tween.value, 2 + 8 * atQuarter);
    assert.equal(tween.step(1), false);
    assert.equal(tween.value, 10);
  }
  close(easeInOut(0.75), 0.9375);
  const tween = new Tween(0).to(8, 1, easeOutBack);
  assert.equal(tween.step(0.75), true);
  assert.ok(tween.value > 8);
  const interrupted = tween.value;
  tween.to(0, 2, linear);
  assert.equal(tween.value, interrupted);
  assert.equal(tween.step(1), true);
  close(tween.value, interrupted / 2);
  tween.to(3, 0);
  assert.equal(tween.value, 3);
  assert.equal(tween.settled, true);
  assert.equal(tween.step(1), false);
});

function randomInt(seed: number) {
  return (limit: number) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor(seed / 2 ** 32 * limit);
  };
}

type Rect = { x: number; y: number; w: number; h: number };

function overlaps(a: Rect, b: Rect) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

test("random shelf allocations never overlap a live rectangle or cross the page edge", () => {
  const packer = new ShelfPacker(129, 91);
  const rand = randomInt(42);
  const live: Rect[] = [];
  let placed = 0;
  let refused = 0;
  for (let i = 0; i < 4_000; i++) {
    if (live.length && rand(5) < 2) {
      const [rect] = live.splice(rand(live.length), 1);
      packer.free(rect.x, rect.y, rect.w);
      continue;
    }
    const w = 1 + rand(65);
    const h = 1 + rand(36);
    const at = packer.alloc(w, h);
    if (!at) {
      refused++;
      continue;
    }
    const rect = { ...at, w, h };
    assert.ok(rect.x >= 0 && rect.y >= 0 && rect.x + w <= packer.width && rect.y + h <= packer.height);
    assert.ok(live.every((other) => !overlaps(rect, other)), `overlap at operation ${i}`);
    live.push(rect);
    placed++;
  }
  assert.ok(placed > 1_000 && refused > 0, "the seed exercises both allocations and a full page");
});

test("a full shelf can reuse adjacent freed gaps", () => {
  const packer = new ShelfPacker(64, 32);
  const left = packer.alloc(16, 32);
  const middle = packer.alloc(16, 32);
  assert.ok(left && middle && packer.alloc(32, 32));
  assert.equal(packer.alloc(1, 1), null);
  packer.free(middle.x, middle.y, 16);
  packer.free(left.x, left.y, 16);
  assert.deepEqual(packer.alloc(32, 32), left);
});

test("the bottom shelf returns its rows, including any empty shelves above it", () => {
  const packer = new ShelfPacker(64, 64);
  const top = packer.alloc(64, 16);
  const bottom = packer.alloc(64, 24);
  assert.ok(top && bottom);
  assert.equal(packer.filled, 40 / 64);
  packer.free(top.x, top.y, 64);
  assert.equal(packer.filled, 40 / 64, "the live bottom shelf still occupies these rows");
  packer.free(bottom.x, bottom.y, 64);
  assert.equal(packer.filled, 0);
  assert.deepEqual(packer.alloc(64, 64), { x: 0, y: 0 });
});

test("ten thousand menu-sized shelf allocations and frees can keep sharing one page", () => {
  const packer = new ShelfPacker(512, 384);
  const rand = randomInt(72);
  const live: Rect[] = [];
  for (let i = 0; i < 10_000; i++) {
    if (live.length >= 10 || (live.length && rand(5) === 0)) {
      const [rect] = live.splice(rand(live.length), 1);
      packer.free(rect.x, rect.y, rect.w);
    }
    const w = 64 + rand(65);
    const h = 32 + rand(25);
    const at = packer.alloc(w, h);
    assert.ok(at, `ran out of room at allocation ${i}`);
    live.push({ ...at, w, h });
  }
});

function pixels(image: AtlasImage): Rect {
  return { x: image.px, y: image.py, w: image.pw, h: image.ph };
}

test("atlas images have a filtering gutter and spill to new pages only up to the texture limit", (t) => {
  const atlas = new Atlas(makeCanvas, 32, 32);
  const warn = t.mock.method(console, "warn", () => {});
  for (let i = 0; i < MAX_PAGES; i++) {
    const image = atlas.add(new AtlasImage(`card ${i}`, 30, 30, noPaint));
    assert.equal(image.page, i);
    assert.equal(atlas.pages.length, i + 1);
    assert.deepEqual(pixels(image), { x: 0, y: 0, w: 32, h: 32 });
    assert.deepEqual([image.u0, image.v0, image.u1, image.v1], [1 / 32, 1 / 32, 31 / 32, 31 / 32]);
  }
  assert.equal(atlas.add(new AtlasImage("overflow", 30, 30, noPaint)).page, -1, "it waits to be placed until it is shown");
  assert.equal(atlas.add(new AtlasImage("more overflow", 30, 30, noPaint)).page, -1);
  assert.equal(atlas.pages.length, MAX_PAGES);
  assert.equal(atlas.draw(), MAX_PAGES);
  assert.equal(warn.mock.callCount(), 0);
});

test("rescaling places every image at the new density and requests full uploads", () => {
  const atlas = new Atlas(makeCanvas, 32, 32);
  const cards = ["left", "right"].map((name) => atlas.add(new AtlasImage(name, 12, 10, noPaint)));
  atlas.draw();
  atlas.pages[0].uploaded();
  assert.deepEqual(cards.map((image) => image.page), [0, 0]);
  atlas.rescale(2);
  assert.deepEqual(cards.map((image) => image.page), [0, 1]);
  for (const image of cards) {
    assert.equal(image.dirty, true);
    assert.deepEqual(pixels(image), { x: 0, y: 0, w: 26, h: 22 });
    assert.deepEqual([image.u0, image.v0, image.u1, image.v1], [1 / 32, 1 / 32, 25 / 32, 21 / 32]);
  }
  assert.ok(atlas.pages.every((page) => page.full));
  assert.equal(atlas.draw(), 2);
});

function cleanAtlas(atlas: Atlas) {
  for (const page of atlas.pages) page.uploaded();
}

test("invalidating one card redraws and marks only that card's pixel rectangle", () => {
  const layer = new UiLayer(makeCanvas, 48, 48);
  const other = layer.card("other page", 46, 46, noPaint);
  const neighbor = layer.card("neighbor", 12, 10, noPaint);
  const changed = layer.card("changed", 20, 10, noPaint);
  layer.update(0);
  cleanAtlas(layer.atlas);
  changed.invalidate();
  layer.update(DT);
  assert.equal(layer.drawn, 1);
  assert.equal(other.image.draws, 1);
  assert.equal(neighbor.image.draws, 1);
  assert.equal(changed.image.draws, 2);
  assert.equal(changed.image.page, neighbor.image.page);
  assert.notEqual(changed.image.px, 0);
  const page = layer.atlas.pages[changed.image.page];
  assert.equal(page.dirtyCount, 1);
  assert.deepEqual(page.dirty[0], pixels(changed.image));
  assert.equal(layer.atlas.pages[other.image.page].dirtyCount, 0);
  page.uploaded();
  layer.update(DT);
  assert.equal(page.dirtyCount, 0);
  assert.equal(layer.drawn, 0);
});

test("a burst beyond eight dirty rectangles merges into one bounding rectangle until upload", () => {
  const atlas = new Atlas(makeCanvas, 64, 64);
  const images = Array.from({ length: 12 }, (_, i) => atlas.add(new AtlasImage(String(i), 12, 12, noPaint)));
  atlas.draw();
  cleanAtlas(atlas);
  for (const image of images) image.dirty = true;
  assert.equal(atlas.draw(), images.length);
  const page = atlas.pages[0];
  assert.equal(page.dirtyCount, 1);
  assert.deepEqual(page.dirty[0], { x: 0, y: 0, w: 56, h: 46 });
  page.uploaded();
  assert.equal(page.dirtyCount, 0);
  assert.equal(atlas.draw(), 0);
  images[1].dirty = true;
  assert.equal(atlas.draw(), 1);
  assert.equal(page.dirtyCount, 1);
  assert.deepEqual(page.dirty[0], pixels(images[1]));
});

test("two seconds of sliding, popping, and fading move cards without drawing or dirtying atlas pixels", () => {
  const layer = new UiLayer(makeCanvas);
  let paints = 0;
  const paint = () => { paints++; };
  const sliding = layer.card("slide", 40, 30, paint).place(40, 40, 40, 30);
  const popped = layer.card("pop", 40, 30, paint).place(90, 40, 40, 30);
  const faded = layer.card("fade", 40, 30, paint).place(140, 40, 40, 30);
  layer.update(0);
  const page = layer.atlas.pages[0];
  page.uploaded();
  slideIn(sliding, 40, -20);
  popIn(popped);
  fadeTo(faded, 0.4);
  for (let i = 0; i < 120; i++) {
    if (i === 60) {
      slideOut(sliding, 30, 20);
      popOut(popped);
      press(faded);
    }
    layer.update(DT);
    if (i === 0) {
      assert.equal(layer.moving, true);
      assert.ok(sliding.dx > 0 && sliding.dx < 40);
      assert.ok(popped.scale > 0.6 && popped.scale < 1);
      assert.ok(faded.opacity < 1 && faded.opacity > 0.4);
    }
    assert.equal(layer.drawn, 0);
    assert.equal(page.dirtyCount, 0);
    assert.equal(page.full, false);
  }
  assert.equal(layer.moving, false);
  assert.equal(sliding.opacity, 0);
  assert.equal(popped.scale, 0.8);
  assert.equal(faded.scale, 1);
  assert.equal(paints, 3);
  assert.equal(layer.atlas.draws, paints);
});

function instance(layer: UiLayer, i: number) {
  assert.ok(i < layer.count);
  // Either sign of zero has the same effect in the shader.
  return Array.from(layer.instances.subarray(i * QUAD_FLOATS, (i + 1) * QUAD_FLOATS), (value) => value + 0);
}

test("each instance holds its complete shader block, with the legacy picture in slot zero", () => {
  const layer = new UiLayer(makeCanvas, 64, 32);
  layer.resize(200, 100, 200, 100);
  layer.card("page filler", 62, 30, noPaint).visible = false;
  const card = layer.card("card", 20, 12, noPaint).place(30, 24, 20, 12).tint(0.25, 0.5, 0.75);
  card.dx = 3;
  card.dy = -2;
  card.opacity = 0.5;
  card.radius = 4;
  layer.update(0);

  assert.equal(QUAD_FLOATS, 28);
  assert.equal(layer.count, 2);
  assert.ok(layer.legacy instanceof Picture);
  assert.deepEqual(instance(layer, 0), [
    1, 0, 0, 1, 0, 0, QuadKind.image, 0, 0, 0, 200, 100, 0, 0, 1, 1,
    1, 1, 1, 1, -1e6, -1e6, 1e6, 1e6, 0, 0, 0, 0,
  ]);
  assert.equal(card.image.page, 1);
  assert.deepEqual(instance(layer, 1), [
    1, 0, 0, 1, 33, 22, QuadKind.image, card.image.page + 1, 0, 0, 20, 12, 1 / 64, 1 / 32, 21 / 64, 13 / 32,
    0.125, 0.25, 0.375, 0.5, -1e6, -1e6, 1e6, 1e6, 4, 0, 0, 0,
  ]);
});

test("group transforms and opacity compose and clip children against the parent's screen AABB", () => {
  const layer = new UiLayer(makeCanvas);
  const group = layer.add(new Group().place(100, 80, 40, 30));
  group.rotation = Math.PI / 2;
  group.scale = 2;
  group.opacity = 0.5;
  group.clipChildren = true;
  const child = layer.card("child", 20, 12, noPaint, group).place(7, 11, 20, 12);
  child.opacity = 0.5;
  layer.update(0);

  assert.equal(layer.count, 2, "the group has no instance of its own");
  const packed = instance(layer, 1);
  packed.slice(0, 6).forEach((v, i) => close(v, [0, 2, -2, 0, 78, 94][i]));
  assert.deepEqual(packed.slice(16, 24), [0.25, 0.25, 0.25, 0.25, 40, 80, 100, 160]);
});

test("hidden and transparent quads and their descendants are skipped; a card too big for a page is drawn smaller, with its contents", (t) => {
  const layer = new UiLayer(makeCanvas, 32, 32);
  const warn = t.mock.method(console, "warn", () => {});
  const hidden = layer.add(new Group());
  hidden.visible = false;
  const underHidden = layer.add(new Scrim().place(0, 0, 10, 10), hidden);
  const transparent = layer.add(new Scrim().place(0, 0, 10, 10));
  transparent.opacity = 0.001;
  const underTransparent = layer.add(new Scrim().place(0, 0, 10, 10), transparent);
  const wide = layer.card("wide", 34, 12, noPaint);
  const underWide = layer.add(new Scrim().place(0, 0, 10, 10), wide);
  layer.update(0);
  assert.equal(layer.count, 3);
  assert.ok([hidden, underHidden, transparent, underTransparent].every((quad) => quad.culled));
  assert.ok(!wide.culled && !underWide.culled);
  assert.equal(wide.image.scale, 0.75);
  assert.equal(layer.atlas.stats.reduced, 1);
  assert.equal(warn.mock.callCount(), 0, "drawn softer, not missing");
});

test("only unscaled axis-aligned transforms snap to physical pixels", () => {
  const layer = new UiLayer(makeCanvas);
  layer.resize(200, 100, 400, 200);
  const snapped = layer.card("snapped", 16, 16, noPaint).place(10.26, 5.24, 16, 16);
  const scaled = layer.card("scaled", 16, 16, noPaint).place(12.26, 5.24, 16, 16);
  scaled.originX = scaled.originY = 0;
  scaled.scale = 1.5;
  const rotated = layer.card("rotated", 16, 16, noPaint).place(14.26, 5.24, 16, 16);
  rotated.originX = rotated.originY = 0;
  rotated.rotation = Math.PI / 6;
  layer.update(0);
  assert.deepEqual([snapped.wx, snapped.wy], [10.5, 5]);
  assert.deepEqual([scaled.wx, scaled.wy], [12.26, 5.24]);
  assert.deepEqual([rotated.wx, rotated.wy], [14.26, 5.24]);
});

test("raise keeps a subtree in parent-first order and remove frees its card allocations", () => {
  const layer = new UiLayer(makeCanvas, 32, 32);
  const group = layer.add(new Group());
  const card = layer.card("card", 30, 14, noPaint, group);
  const other = layer.add(new Scrim().place(0, 0, 10, 10));
  const child = layer.card("child", 30, 14, noPaint, card);
  const later = layer.add(new Scrim().place(0, 0, 8, 8));
  const oldSlots = [pixels(card.image), pixels(child.image)];
  layer.raise(group);
  layer.raise(layer.legacy);
  assert.deepEqual(layer.quads, [layer.legacy, other, later, group, card, child]);
  layer.remove(group);
  layer.remove(layer.legacy);
  layer.update(0);
  assert.deepEqual(layer.quads, [layer.legacy, other, later]);
  assert.equal(layer.count, 3);
  assert.equal(layer.atlas.images.length, 0);
  assert.deepEqual([card.image.page, child.image.page], [-1, -1]);
  const replacements = ["first", "second"].map((name) => layer.card(name, 30, 14, noPaint).image);
  assert.deepEqual(replacements.map((image) => image.page), [0, 0]);
  assert.deepEqual(replacements.map(pixels), oldSlots);
});

test("the instance array grows past 64 quads and keeps both ends of the block", () => {
  const layer = new UiLayer(makeCanvas);
  for (let i = 1; i <= 80; i++) layer.add(new Scrim().place(i, 0, 10, 10));
  const initial = layer.instances;
  layer.update(0);
  assert.equal(layer.count, 81);
  assert.notEqual(layer.instances, initial);
  assert.deepEqual(instance(layer, 0).slice(4, 8), [0, 0, QuadKind.image, 0]);
  assert.deepEqual(instance(layer, 80).slice(4, 8), [80, 0, QuadKind.scrim, -1]);
  const grown = layer.instances;
  layer.update(DT);
  assert.equal(layer.instances, grown);
});

function button(layer: UiLayer, name: string, parent?: Group) {
  return layer.card(name, 40, 30, (_g, _w, _h, hits) => hits.add("button", 4, 5, 20, 10, 3, 1, name), parent);
}

test("a translated card returns a screen hit that matches the recorded action across press and release", () => {
  const layer = new UiLayer(makeCanvas);
  const card = button(layer, "launch").place(30, 40, 40, 30);
  layer.update(0);
  const press = layer.hitAt(45, 50);
  assert.ok(press);
  assert.equal(press.card, card);
  assert.deepEqual([press.x, press.y], [15, 10]);
  assert.deepEqual(press.screen, { kind: "button", id: "launch", index: 3, value: 1, x: 34, y: 45, w: 20, h: 10 });
  assert.equal(sameTarget(press.hit, press.screen), true);
  const saved = { ...press.screen };
  card.place(50, 30, 40, 30);
  layer.update(DT);
  const release = layer.hitAt(65, 40);
  assert.ok(release);
  assert.notDeepEqual(release.screen, saved);
  assert.equal(sameTarget(saved, release.screen), true);
  assert.equal(sameTarget(saved, { ...release.screen, value: -1 }), false);
  assert.equal(layer.hitAt(72, 54), null);
});

test("a pointer follows a hit through a pop transition about the card's center", () => {
  const layer = new UiLayer(makeCanvas);
  const card = button(layer, "popping").place(60, 80, 40, 30);
  popIn(card, 0.5);
  layer.update(DT);
  const scale = card.scale;
  assert.ok(scale > 0.5 && scale < 1);
  const found = layer.hitAt(80 - 10 * scale, 95 - 5 * scale);
  assert.ok(found);
  assert.equal(found.card, card);
  close(found.x, 10);
  close(found.y, 10);
  close(found.screen.x, 80 - 16 * scale);
  close(found.screen.y, 95 - 10 * scale);
  close(found.screen.w, 20 * scale);
  close(found.screen.h, 10 * scale);
});

test("hit mapping inverts child rotation and the parent transform and reports the rotated bounding box", () => {
  for (const angle of [Math.PI / 2, Math.PI / 6]) {
    const layer = new UiLayer(makeCanvas);
    const parent = layer.add(new Group().place(100, 80, 80, 80));
    parent.scale = 2;
    const card = button(layer, "rotated", parent).place(15, 20, 40, 30);
    card.rotation = angle;
    const toScreen = (x: number, y: number) => {
      const dx = x - 20;
      const dy = y - 15;
      const rx = 35 + dx * Math.cos(angle) - dy * Math.sin(angle);
      const ry = 35 + dx * Math.sin(angle) + dy * Math.cos(angle);
      return { x: 100 + 2 * rx, y: 80 + 2 * ry };
    };
    layer.update(0);
    const point = toScreen(14, 10);
    const found = layer.hitAt(point.x, point.y);
    assert.ok(found);
    assert.equal(found.card, card);
    close(found.x, 14);
    close(found.y, 10);
    const corners = [toScreen(4, 5), toScreen(24, 5), toScreen(4, 15), toScreen(24, 15)];
    const xs = corners.map(({ x }) => x);
    const ys = corners.map(({ y }) => y);
    close(found.screen.x, Math.min(...xs));
    close(found.screen.y, Math.min(...ys));
    close(found.screen.w, Math.max(...xs) - Math.min(...xs));
    close(found.screen.h, Math.max(...ys) - Math.min(...ys));
    const outside = toScreen(26, 10);
    assert.equal(layer.hitAt(outside.x, outside.y), null);
  }
});

test("overlapping targets prefer the top card subject to owner, visibility and hittability", () => {
  const layer = new UiLayer(makeCanvas);
  const back = button(layer, "back");
  back.owner = "menu";
  const front = button(layer, "front");
  front.owner = "dialog";
  layer.update(0);
  assert.equal(layer.hitAt(10, 10)?.card, front);
  assert.equal(layer.hitAt(10, 10, 0, "menu")?.card, back);
  assert.equal(layer.hitAt(10, 10, 0, "missing"), null);
  front.hittable = false;
  assert.equal(layer.hitAt(10, 10)?.card, back);
  front.hittable = true;
  front.opacity = 0.04;
  layer.update(0);
  assert.equal(front.culled, false);
  assert.equal(layer.hitAt(10, 10)?.card, back);
  back.visible = false;
  layer.update(0);
  assert.equal(layer.hitAt(10, 10), null);
});

test("slop picks the nearest target in screen units even across different card scales", () => {
  const layer = new UiLayer(makeCanvas);
  const enlarged = button(layer, "enlarged").place(0, 0, 40, 30);
  enlarged.scale = 2;
  enlarged.originX = enlarged.originY = 0;
  const small = button(layer, "small").place(52, 10, 40, 30);
  layer.update(0);
  assert.equal(layer.hitAt(51, 20, 2.9), null);
  assert.equal(layer.hitAt(51, 20, 6)?.card, enlarged, "3 screen units to the enlarged hit, 5 to the top hit");
  assert.equal(layer.hitAt(54, 20, 7)?.card, small);
});

test("disabling hits keeps existing and new cards from recording targets on draw", () => {
  const layer = new UiLayer(makeCanvas);
  const existing = button(layer, "existing");
  layer.update(0);
  assert.equal(existing.hits.count, 1);
  layer.hitsEnabled = false;
  existing.invalidate();
  const added = button(layer, "added");
  layer.update(DT);
  for (const card of [existing, added]) assert.equal(card.hits.count, 0);
  assert.equal(layer.hitAt(10, 10), null);
});

test("a card a pointer is on hides the targets of cards under it, even where it has none", () => {
  const layer = new UiLayer(makeCanvas);
  const menu = layer.card("menu", 100, 100, (_g, w, h, hits) => hits.add("row", 0, 0, w, h));
  const dialog = layer.card("dialog", 60, 60, (_g, _w, _h, hits) => hits.add("ok", 40, 40, 20, 20)).place(20, 20, 60, 60);
  layer.update(0);
  assert.equal(layer.hitAt(30, 30), null, "the dialog's blank glass is over the menu's row");
  assert.equal(layer.hitAt(70, 70)?.card, dialog);
  assert.equal(layer.hitAt(90, 90)?.card, menu, "past the dialog, the menu is reachable");
  dialog.hittable = false;
  assert.equal(layer.hitAt(30, 30)?.card, menu);
});

test("transition springs start where the quad already is", () => {
  const layer = new UiLayer(makeCanvas);
  const card = layer.card("card", 20, 20, noPaint);
  card.opacity = 0;
  card.scale = 1.08;
  fadeTo(card, 1);
  layer.update(DT);
  assert.ok(card.opacity > 0 && card.opacity < 0.5, `fades up from 0, not from 1: ${card.opacity}`);
  close(card.scale, 1.08);
});
