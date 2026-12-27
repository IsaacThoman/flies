import assert from "node:assert/strict";
import { test } from "node:test";
import { PIXEL_BUDGET, TV_FRAME, TV_TITLE_SAFE, UI_MAX_PIXELS, WorldViewport, frameFor, keyboardInset, pixelsPerUnit, sameFrame, uiPageSize, uiPixelsFor, worldSize } from "../src/display.ts";
import { SHAPES } from "./shapes.ts";

test("the Apple TV's frame is what it always was: 640×480, shown at 16:9, laid out 854×480, kept to title safe", () => {
  assert.equal(TV_FRAME.width, 640);
  assert.equal(TV_FRAME.height, 480);
  assert.equal(TV_FRAME.aspect, 16 / 9);
  assert.deepEqual(TV_FRAME.design, { width: 854, height: 480 });
  assert.equal(TV_FRAME.safe, TV_TITLE_SAFE);
  // tvOS's own safe area: 60 of 1080 lines top and bottom, 80 of 1920 columns at the sides.
  const px = (units: number, of: number, across: number) => Math.round((units / of) * across);
  assert.deepEqual([px(TV_FRAME.safe.top, 480, 1080), px(TV_FRAME.safe.right, 854, 1920), px(TV_FRAME.safe.bottom, 480, 1080), px(TV_FRAME.safe.left, 854, 1920)], [60, 80, 60, 80]);
  assert.deepEqual(worldSize(TV_FRAME, "chunky"), { width: 320, height: 240 });
  assert.deepEqual(worldSize(TV_FRAME, "chunkier"), { width: 214, height: 160 });
  const world = new WorldViewport();
  world.set(TV_FRAME, "classic", 0.5);
  world.advance(TV_FRAME);
  assert.deepEqual([world.width, world.height], [640, 480], "the browser's scale never changes the TV");
  world.set(TV_FRAME, "chunkier");
  assert.deepEqual([world.width, world.height], [214, 160], "a thermal step takes effect immediately");
});

test("the browser, phone and tablet start with twice the TV's world pixels in their own shape", () => {
  assert.equal(PIXEL_BUDGET, 2 * TV_FRAME.width * TV_FRAME.height);
  for (const [name, { width: w, height: h }] of Object.entries(SHAPES)) {
    const frame = frameFor(w, h);
    const pixels = frame.width * frame.height;
    assert.ok(Math.abs(pixels / PIXEL_BUDGET - 1) < 0.01, `${name}: ${frame.width}×${frame.height}`);
    assert.ok(Math.abs(frame.width / frame.height / (w / h) - 1) < 0.01, `${name}: square pixels`);
    assert.equal(frame.aspect, w / h);
    const turned = frameFor(h, w);
    assert.deepEqual([turned.width, turned.height], [frame.height, frame.width], name);
  }
  assert.deepEqual(worldSize(frameFor(1024, 768), "classic"), { width: 905, height: 679 });
  assert.deepEqual(worldSize(frameFor(1920, 1080), "classic"), { width: 1045, height: 588 });
  assert.deepEqual(worldSize(frameFor(393, 852), "classic"), { width: 532, height: 1154 });
});

test("only the pixel grid stops at 4:1 and 1:4, the camera and layout keep the precise screen shape", () => {
  for (const [w, h] of [[1000, 100], [100, 1000]]) {
    const frame = frameFor(w, h);
    const limit = w > h ? frameFor(4, 1) : frameFor(1, 4);
    assert.deepEqual(worldSize(frame, "classic"), worldSize(limit, "classic"));
    assert.equal(frame.aspect, w / h);
    assert.equal(frame.design.width / frame.design.height, w / h);
  }
});

test("the chunkier pixel sizes are a half and a third of the frame each way, at any shape", () => {
  for (const { width: w, height: h } of Object.values(SHAPES)) {
    const frame = frameFor(w, h);
    const chunky = worldSize(frame, "chunky");
    const chunkier = worldSize(frame, "chunkier");
    assert.deepEqual(worldSize(frame, "classic"), { width: frame.width, height: frame.height });
    assert.equal(chunky.width, Math.ceil(frame.width / 2));
    assert.equal(chunkier.height, Math.ceil(frame.height / 3));
    assert.deepEqual(worldSize(frame, "chunky", Math.SQRT1_2), chunky, "the user's coarser pixels already cost less");
    assert.deepEqual(worldSize(frame, "chunky", 0.4), worldSize(frame, "classic", 0.4), "a tighter device cap applies once");
  }
});

test("a quality change can reverse in flight and a rotation takes effect on its first frame", () => {
  const portrait = frameFor(393, 852);
  const landscape = frameFor(852, 393);
  const world = new WorldViewport();
  world.set(portrait, "chunkier", 0.24);
  world.advance(portrait);
  const first = worldSize(portrait, "chunkier", 0.24);
  assert.deepEqual([world.width, world.height], [first.width, first.height], "start directly at a saved or pinned level");
  world.set(portrait, "classic");
  world.advance(portrait);
  const wider = world.width;
  assert.ok(wider > first.width && wider < portrait.width);
  const taller = world.height;
  world.set(landscape, "classic");
  assert.deepEqual([world.width, world.height], [taller, wider], "turning keeps the in-flight scale");
  world.set(portrait, "classic");
  world.set(portrait, "chunkier", 0.24);
  world.advance(portrait);
  assert.ok(world.width < wider && world.width >= first.width);
  world.set(landscape, "chunkier", 0.24);
  assert.deepEqual([world.width, world.height], [first.height, first.width]);
});

test("design units: 480 to the shorter side, never smaller than a CSS pixel, nor than a finger needs", () => {
  const desk = frameFor(1920, 1080);
  assert.ok(Math.abs(desk.design.width - 853.33) < 0.01 && desk.design.height === 480);
  const small = frameFor(600, 400);
  assert.deepEqual(small.design, { width: 600, height: 400 });
  const phone = frameFor(393, 852, undefined, true);
  assert.equal(phone.unit, 1.25);
  assert.ok(Math.abs(phone.design.width - 314.4) < 1e-9);
  const tablet = frameFor(834, 1194, undefined, true);
  assert.ok(Math.abs(tablet.design.width - 480) < 1e-9, "a tablet's shorter side is 480 units");
});

test("the safe area comes in design units", () => {
  const frame = frameFor(393, 852, { top: 59, right: 0, bottom: 34, left: 0 }, true);
  assert.ok(Math.abs(frame.safe.top - 59 / 1.25) < 1e-9);
  assert.ok(Math.abs(frame.safe.bottom - 34 / 1.25) < 1e-9);
  assert.equal(frameFor(393, 852, { top: Number.NaN, right: -4, bottom: 0, left: 0 }).safe.top, 0, "nonsense is nothing");
});

test("a phone's keyboard covers what the visual viewport no longer shows of the window's bottom", () => {
  // Measured in the iPhone app's web view, iPhone 18 Pro Max: the window stays 956 tall, the visual viewport 541.
  assert.equal(keyboardInset(956, { offsetTop: 0, height: 541, scale: 1 }), 415);
  assert.equal(keyboardInset(956, { offsetTop: 0, height: 956, scale: 1 }), 0, "no keyboard");
  assert.equal(keyboardInset(956, { offsetTop: 0, height: 955.6, scale: 1 }), 0, "rounding is no keyboard");
  assert.equal(keyboardInset(956, { offsetTop: 200, height: 478, scale: 2 }), 0, "zoomed in by a pinch, no keyboard");
  assert.equal(keyboardInset(956, null), 0, "no visual viewport");
});

test("a screen of the same shape is the same frame; any change is a new one", () => {
  assert.ok(sameFrame(frameFor(1280, 720), frameFor(1280, 720)));
  assert.ok(!sameFrame(frameFor(1280, 720), frameFor(1280, 721)));
  assert.ok(!sameFrame(frameFor(393, 852), frameFor(393, 852, { top: 59, right: 0, bottom: 0, left: 0 })));
  assert.deepEqual(pixelsPerUnit(TV_FRAME), { x: 640 / 854, y: 1 });
});

test("the UI is composited at the screen's own pixels, within limits, and never below the frame's", () => {
  const window = frameFor(1280, 720);
  assert.deepEqual(uiPixelsFor(window, 1280, 720, 1), { width: 1280, height: 720 });
  assert.deepEqual(uiPixelsFor(window, 1280, 720, 2), { width: 2560, height: 1440 });
  const phone = frameFor(390, 844, undefined, true);
  assert.deepEqual(uiPixelsFor(phone, 390, 844, 3), { width: 780, height: 1688 }, "at most 2 to a CSS pixel");
  const big = uiPixelsFor(frameFor(3840, 2160), 3840, 2160, 2);
  assert.ok(big.width * big.height <= UI_MAX_PIXELS * 1.001, "a 4K window is held to the pixel cap");
  const tiny = frameFor(500, 300);
  assert.deepEqual(uiPixelsFor(tiny, 500, 300, 1), { width: tiny.width, height: tiny.height }, "a small window is the frame's own");
  assert.deepEqual(uiPixelsFor(window, 1280, 720, Number.NaN), { width: 1280, height: 720 });
});

test("atlas pages hold a card the screen's size, from the TV's 2048×1024 up to 4096", () => {
  assert.deepEqual(uiPageSize({ width: 1280, height: 720 }), { width: 2048, height: 1024 });
  assert.deepEqual(uiPageSize({ width: 780, height: 1688 }), { width: 2048, height: 2048 });
  assert.deepEqual(uiPageSize({ width: 2560, height: 1440 }), { width: 4096, height: 2048 });
  assert.deepEqual(uiPageSize({ width: 9000, height: 9000 }), { width: 4096, height: 4096 });
});
