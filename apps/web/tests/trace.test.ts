import assert from "node:assert/strict";
import { test } from "node:test";
import { Behavior } from "@fly/body";
import { Kit, MAX_PAGES, Scrim, Sprite, Surface, UiLayer, uiPreferences } from "@fly/ui";
import { World, createLab } from "@fly/world";
import { MenuAccess } from "../src/accessibility/model.ts";
import type { Game } from "../src/game.ts";
import { Depth } from "../src/instrument.ts";
import { Hands, selectTrayTool } from "../src/tools/hands.ts";
import { Trace, traceTool, TRACE_POOL_SIZE } from "../src/ui/trace.ts";
import { AT, CAPACITY, Clip, Recorder, SAMPLE_HZ, isReflexFlight } from "../src/why/recorder.ts";
import { TOOL, SENSES } from "../src/why/signals.ts";
import { blankCanvas } from "./canvas.ts";
import { DT, fly, run } from "./recording.ts";
import { playRig } from "./shell-rig.ts";

function setup(width = 312) {
  const make = (w: number, h: number) => ({ width: w, height: h, getContext: blankCanvas });
  const layer = new UiLayer(make);
  const trace = new Trace(new Surface(new Kit(layer, make), "play"));
  trace.layout({ x: 3, y: 7, w: width, h: 34 });
  const recorder = new Recorder();
  const f = fly();
  trace.sync(recorder, false);
  layer.update(DT);
  return { f, trace, recorder, layer };
}

test("the line fills by the loader's actual fraction, then waits quietly for a real event", () => {
  for (const w of [224, 280, 312, 656]) {
    const { trace, layer, recorder, f } = setup(w);
    const lines = () => layer.quads.filter((q) => q instanceof Scrim && q.visible && q.h === 2);
    const rewind = layer.quads.find((q) => q instanceof Sprite && q.image.name === "trace:rewind")!;
    assert.equal(rewind.visible, false, "a cue needs recorded history");
    trace.sync(recorder, true, { fraction: 0, seconds: 0 });
    assert.equal(lines().length, 1);
    trace.sync(recorder, true, { fraction: 0.366, seconds: 1.49 });
    const [axis, loaded] = lines();
    assert.equal(loaded.w, 0.366 * axis.w);
    assert.equal(trace.accessItems().length, 1);
    assert.equal(trace.summary, "Loading brain, 37 percent");
    assert.equal(trace.currentLabel, "");
    f.intent.yawRate = 2.5;
    f.intent.singing = true;
    f.sensed.legsLeft = 0.8;
    f.sensed.odor = { left: [0.8], right: [0] };
    run(recorder, f, 1);
    trace.sync(recorder, true, { fraction: 0.8, seconds: 1.5 });
    assert.equal(trace.currentLabel, "Loading brain");
    assert.equal(loaded.w, 0.8 * axis.w);
    assert.equal(rewind.visible, false, "progress has the entire line");
    assert.equal(axis.x, 0);
    trace.sync(recorder, false);
    assert.equal(trace.currentLabel, "");
    assert.equal(rewind.visible, true);
    assert.ok(rewind.x + rewind.w < axis.x);
    assert.equal(axis.x + axis.w, w - 3);
    assert.equal(lines().length, 1);
    assert.equal(trace.visibleEvents, 0, "turning, song, self motion and a constant background smell stay quiet");
    assert.equal(trace.summary, "No recent events");
    assert.equal(trace.accessItems()[1].id, "open-rewind");
    f.intent.walking = true;
    run(recorder, f, 0.25);
    trace.sync(recorder, false);
    assert.equal(trace.visibleOut, 1);
    assert.equal(trace.currentLabel, "");
    assert.ok(layer.quads.some((q) => q instanceof Scrim && q.visible && q.h < 2 && q.y > axis.y));
  }
});

test("a slow download shares the Trace with the byte line until real readings take over", () => {
  const { f, trace, recorder, layer } = setup(224);
  const scale = uiPreferences.textScale;
  try {
    uiPreferences.textScale = 1.2;
    trace.layout({ x: 3, y: 7, w: 224, h: 34 });
    trace.sync(recorder, false, { fraction: 0.4, seconds: 2 });
    layer.update(DT);
    const draws = trace.atlasDraws;
    const tag = layer.quads.find((q) => q instanceof Sprite && q.image.name === "trace:loading")!;
    assert.ok(!tag.culled && tag.x >= 0 && tag.x + tag.w <= trace.root.w && tag.y >= 0);
    for (const line of layer.quads.filter((q) => !q.culled && q.h === 2)) {
      assert.ok(tag.y + tag.h < line.y && line.y + line.h <= trace.root.h);
    }
    trace.sync(recorder, true, { fraction: 0.95, seconds: 5 });
    layer.update(DT);
    assert.equal(trace.atlasDraws, draws);
    assert.equal(trace.currentLabel, "Loading brain");
    trace.sync(recorder, true, { fraction: null, seconds: 0 });
    assert.equal(trace.accessItems()[0].description, "Loading brain");
    assert.equal(trace.accessItems().length, 1, "building has no recording either");
    assert.equal(trace.currentLabel, "");
    f.intent.groom = 0.8;
    run(recorder, f, 0.1, TOOL.air);
    trace.sync(recorder, true);
    layer.update(DT);
    assert.equal(trace.currentLabel, "Grooming");
    assert.equal(trace.summary, "Air. Grooming.");
    assert.equal(trace.visibleEvents, 2);
    assert.equal(trace.atlasDraws, draws);
  } finally {
    uiPreferences.textScale = scale;
  }
});

test("a faded Trace follows the recorder across a wrap and a reset without drawing", () => {
  const { panel, tray, trace, fader, layer, recorder, draw } = playRig();
  const game = {
    screen: "play", here: "lab", hands: new Hands(createLab()), depth: new Depth(),
    panel, tray, trace, fader, recorder, traceDownload: null as Game["traceDownload"], xray: { amount: 0 }, eyesView: {},
  };
  const access = new MenuAccess(game as unknown as Game);
  const read = () => access.read().items.find((item) => item.id === "trace")!.description;
  const f = fly();
  f.intent.walking = true;
  run(recorder, f, 0.2);
  draw();
  assert.equal(read(), "Walking");
  panel.root.visible = false;
  layer.update(DT);
  assert.ok(trace.root.culled);
  const draws = layer.atlas.draws;
  f.intent.walking = false;
  f.intent.groom = 0.9;
  run(recorder, f, CAPACITY / SAMPLE_HZ + 1);
  assert.equal(read(), "Grooming");
  game.recorder = new Recorder();
  assert.equal(read(), "Loading brain");
  game.traceDownload = { fraction: null, seconds: 0 };
  run(game.recorder, fly(), 0.1, TOOL.air);
  assert.equal(read(), "Loading brain", "the new brain is not ready to replay yet");
  game.traceDownload = null;
  assert.equal(read(), "Air");
  assert.equal(trace.root.needsMasks, false);
  assert.equal(trace.visibleIn, 0);
  assert.equal(trace.visibleOut, 1);
  layer.update(DT);
  assert.equal(layer.atlas.draws, draws);
  panel.root.visible = true;
  trace.sync(game.recorder, false);
  assert.equal(trace.summary, "Air");
  assert.equal(trace.visibleIn, 1);
  assert.equal(trace.visibleOut, 0);
});

test("a hidden Trace reads fresh download progress and offers Rewind as soon as it is usable", () => {
  const { trace, recorder, f } = setup(224);
  trace.sync(recorder, false, { fraction: 0.4, seconds: 2 });
  trace.root.visible = false;
  const loading = trace.accessItems(recorder, { fraction: 0.73, seconds: 0 });
  assert.equal(loading[0].description, "Loading brain, 73 percent");
  assert.equal(loading.length, 1);
  run(recorder, f, 0.1, TOOL.sugar);
  const waiting = trace.accessItems(recorder, { fraction: null, seconds: 0 });
  assert.equal(waiting[0].description, "Loading brain");
  assert.equal(waiting.length, 1);
  const ready = trace.accessItems(recorder, null);
  assert.equal(ready[0].description, "Sugar");
  assert.equal(ready[1].id, "open-rewind");
  // The Rewind gutter shortens the history even before the next draw.
  run(recorder, f, 7);
  assert.equal(trace.accessItems(recorder, null)[0].description, "No recent events");
  assert.equal(trace.currentLabel, "Loading brain");
});

test("the rewind mark keeps a clear edge while bars, stripes and silhouettes scroll off", () => {
  const { f, layer, recorder, trace } = setup(224);
  run(recorder, f, 0.5);
  f.intent.wings = f.intent.reflex = 0.62;
  f.onFeet = false;
  run(recorder, f, 0.4, TOOL.ball);
  run(recorder, f, 5.5);
  const cue = layer.quads.find((q) => q instanceof Sprite && q.image.name === "trace:rewind")!;
  let sawHead = false, sawClippedBar = false;
  for (let i = 0; i < 210; i++) {
    recorder.record(DT, f);
    trace.sync(recorder, i > 90);
    layer.update(DT);
    assert.ok(!cue.culled);
    for (const q of layer.quads) {
      if (q.culled || q === cue || !(q instanceof Sprite || q instanceof Scrim)) continue;
      if (q instanceof Sprite && q.image.name === "tray:glyph:ball") sawHead = true;
      if (q instanceof Scrim && q.h === 9 && q.w < 12) sawClippedBar = true;
      assert.ok(Math.max(q.wx, q.cx0) >= cue.wx + cue.w + 2, "even the moving stripes stay out of the gutter");
    }
  }
  assert.ok(sawHead && sawClippedBar);
  assert.equal(trace.visibleIn, 0);
  assert.equal(trace.visibleHatched, 1);
  assert.equal(trace.summary, "Flying", "the scrolled-off ball is no longer read");
});

test("closely spaced tool heads yield to the newest silhouette even before its first sample", () => {
  const { f, layer, recorder, trace } = setup();
  const heads = () => {
    trace.sync(recorder, false);
    layer.update(DT);
    return layer.quads.filter((q): q is Sprite => q instanceof Sprite && !q.culled && q.image.name.startsWith("tray:glyph:"));
  };
  run(recorder, f, 1, TOOL.feather);
  run(recorder, f, 0.2, TOOL.air);
  assert.equal(heads().length, 2);
  recorder.record(DT, f, TOOL.ball);
  for (let i = 0; i < 2; i++) {
    const visible = heads().sort((a, b) => a.wx - b.wx);
    assert.deepEqual(visible.map((q) => q.image.name), ["tray:glyph:feather", "tray:glyph:ball"]);
    assert.ok(visible[1].wx - visible[0].wx - visible[0].w >= 6);
    if (!i) recorder.record(DT, f, TOOL.ball);
  }
  assert.deepEqual(trace.events.bars.filter((b) => b.input).map((b) => [b.start, b.end]), [[0, 30], [30, 36], [36, 37]]);
});

test("a tool clears every hollow head under its silhouette, preserving the recorded intervals", () => {
  const { f, layer, recorder, trace } = setup();
  run(recorder, f, 1);
  f.sensed.wind = 0.4;
  run(recorder, f, 0.2);
  f.sensed.touchFrontRight = 0.9;
  run(recorder, f, 0.2);
  const heads = () => {
    trace.sync(recorder, false);
    layer.update(DT);
    return layer.quads.filter((q) => q instanceof Sprite && !q.culled && q.image.name === "trace:ambient").length;
  };
  assert.equal(heads(), 1);
  for (let i = 0; i < 2; i++) {
    recorder.record(DT, f, TOOL.air);
    assert.equal(heads(), 0);
  }
  const ambient = trace.events.bars.filter((b) => b.input < 0);
  assert.deepEqual(ambient.map((b) => [b.start, b.end]), [[30, 36], [36, 42]]);
});

test("only tools actually in use get silhouettes, including a missed stroke or a one-frame tap", () => {
  const hands = new Hands(new World({ floor: { kind: "rect", hx: 500, hz: 500 }, solids: [], patches: [], start: { x: 0, z: 0, yaw: 0 }, ceiling: 300 }));
  for (let i = 0; i < 5; i++) {
    selectTrayTool(hands, i);
    assert.equal(traceTool(hands, false), 0);
  }
  selectTrayTool(hands, 2);
  assert.equal(traceTool(hands, true), TOOL.feather);
  hands.stroke = 0.4;
  assert.equal(traceTool(hands, false), TOOL.feather, "a resting feather makes a real light contact");
  hands.inactive = true;
  assert.equal(traceTool(hands, true), 0, "a hidden hand is never using the tool");
  hands.inactive = false;
  hands.stroke = 0;
  hands.events.dropped = "laced";
  assert.equal(traceTool(hands, false), TOOL.bitter);
  hands.events.dropped = "sugar";
  assert.equal(traceTool(hands, false), TOOL.sugar);
  hands.clearEvents();
  hands.puffSpeed = 450;
  assert.equal(traceTool(hands, false), TOOL.air);
  hands.puffSpeed = 0;
  hands.ball.active = true;
  assert.equal(traceTool(hands, false), TOOL.ball);

  const { f, layer, recorder, trace } = setup();
  recorder.record(DT, f, TOOL.feather);
  trace.sync(recorder, false);
  assert.ok(layer.quads.some((q) => q instanceof Sprite && q.image.name === "tray:glyph:feather" && q.visible), "next drawn frame");
  run(recorder, f, 0.6);
  run(recorder, f, 0.25, TOOL.ball);
  trace.sync(recorder, false);
  const bars = trace.events.bars.filter((b) => b.input);
  assert.deepEqual(bars.map((b) => b.input), [TOOL.feather, TOOL.ball], "a later tool cannot relabel an earlier one");
  assert.equal(bars[0].end - bars[0].start, 1);
  assert.equal(trace.visibleOut, 0);
  assert.equal(trace.summary, "Ball");
});

test("a tool is identifiable even when the fly was already sensing the world", () => {
  const { f, recorder, trace, layer } = setup();
  run(recorder, f, 0.2);
  f.sensed.wind = 0.7;
  run(recorder, f, 1);
  trace.sync(recorder, false);
  const draws = layer.atlas.draws;
  const heads = () => layer.quads.filter((q) => q instanceof Sprite && !q.culled && q.image.name === "tray:glyph:feather");
  for (let t = 0; t < 2; t++) {
    recorder.record(DT, f, TOOL.feather);
    trace.sync(recorder, false);
    layer.update(DT);
    assert.equal(heads().length, 1, "the same silhouette appears immediately and stays when committed");
  }
  run(recorder, f, 0.3);
  trace.sync(recorder, false);
  assert.ok(trace.events.input!.input < 0, "the gust is still present after the tool is released");
  assert.equal(trace.events.tool?.input, TOOL.feather);
  assert.equal(trace.events.tool?.start, 36, "making space for the icon never shifts the recorded onset");
  assert.equal(trace.events.tool?.end, 37);
  assert.equal(layer.atlas.draws, draws);
});

test("ambient rises use a hollow head, two thresholds and the 150 ms gap rule", () => {
  const { f, layer, recorder, trace } = setup();
  const wind = (v: number, samples: number) => {
    f.sensed.wind = v;
    run(recorder, f, samples / SAMPLE_HZ);
    trace.sync(recorder, false);
    layer.update(DT);
  };
  wind(0.08, 6);
  wind(0.17, 6);
  assert.equal(trace.visibleIn, 0, "a rise of only 0.09");
  wind(0.18, 6);
  wind(0.07, 6);
  assert.equal(trace.summary, "Wind");
  assert.ok(layer.quads.some((q) => q instanceof Sprite && !q.culled && q.image.name === "trace:ambient"));
  wind(0.03, 4);
  wind(0.25, 6);
  assert.equal(trace.visibleIn, 1, "joins four missing samples");
  wind(0, 5);
  wind(0.3, 6);
  assert.equal(trace.visibleIn, 2, "five missing samples leave a gap");
  const first = trace.events.bars[0];
  assert.deepEqual([first.start, first.end, first.open], [12, 34, false]);
  assert.equal(SENSES[-first.input - 1][0], "wind");
});

test("a real jump and its reflex share an onset, but every change of actual wing source splits the ink", () => {
  const { f, recorder, trace } = setup();
  const b = new Behavior();
  const tick = () => {
    f.intent = b.update(f.state.command, 0, f.onFeet, DT);
    f.jumped = f.intent.takeOff !== null;
    if (f.jumped) f.onFeet = false;
    recorder.record(DT, f);
    trace.sync(recorder, false);
  };
  for (let i = 0; i < 12; i++) tick();
  f.state.command.escape = 0.9;
  tick();
  assert.ok(f.jumped);
  f.state.command.escape = 0;
  for (let i = 0; i < 29; i++) tick();
  f.state.command.wings = 0.9;
  tick();
  tick();
  assert.ok(trace.events.output?.hatched, "raw command rose but the smoothed command is still below the reflex");
  for (let i = 0; i < 22; i++) tick();
  f.state.command.wings = 0;
  for (let i = 0; i < 20; i++) tick();
  f.onFeet = true;
  tick();
  tick();
  const bars = trace.events.bars.filter((v) => v.action);
  assert.deepEqual(bars.map((v) => v.hatched), [false, true, false, true]);
  assert.ok(bars.every((v) => v.action === "takeoff" && v.onset === 6 && !v.open));
  assert.equal(trace.visibleHatched, 2);
  assert.equal(isReflexFlight(0.62, 0.62), false, "a tie belongs to the brain");
  for (const bar of bars) for (let i = bar.start; i < bar.end; i++) {
    const reflex = recorder.sampleAt(i, AT.reflex), brain = recorder.sampleAt(i, AT.wingDrive);
    assert.equal(bar.hatched, i !== 6 && reflex > brain);
  }
});

test("a localized touch and a later action stay distinct, and only a fresh full bar earns a word", () => {
  const { f, recorder, trace } = setup();
  run(recorder, f, 0.5);
  f.sensed.touchFrontRight = 0.75;
  run(recorder, f, 0.3, TOOL.feather);
  f.intent.groom = 0.7;
  run(recorder, f, 0.1, TOOL.feather);
  trace.sync(recorder, false);
  assert.equal(trace.summary, "Feather on its face. Then grooming.");
  assert.equal(trace.currentLabel, "Grooming");
  assert.equal(trace.events.output!.start - trace.events.input!.start, 9);
  const clip = new Clip();
  recorder.copyTo(clip);
  assert.equal(clip.at(15, AT.senses + SENSES.findIndex(([k]) => k === "touch")), 0.75);
  run(recorder, f, 1.5, TOOL.feather);
  trace.sync(recorder, false);
  assert.equal(trace.currentLabel, "", "the tag doesn't stay for the duration of the event");
  f.intent.feeding = true;
  run(recorder, f, 0.1);
  trace.sync(recorder, false);
  assert.equal(trace.events.output!.action, "feed");
  assert.equal(trace.currentLabel, "", "an adjacent bar is never obscured");
  trace.sync(new Recorder(), false);
  assert.equal(trace.visibleEvents, 0);
});

test("a landing halfway through a sample keeps the last airborne pair of wing drives", () => {
  const { f, recorder, trace } = setup();
  run(recorder, f, 0.2);
  f.onFeet = false;
  f.intent.wings = f.intent.reflex = 0.62;
  f.intent.wingDrive = 0.25;
  recorder.record(DT, f);
  f.onFeet = true;
  f.intent.reflex = 0;
  f.intent.wings = f.intent.wingDrive = 0.35;
  recorder.record(DT, f);
  trace.sync(recorder, false);
  assert.equal(trace.visibleHatched, 1);
  assert.equal(recorder.sampleAt(6, AT.reflex), Math.fround(0.62));
  assert.equal(recorder.sampleAt(6, AT.wingDrive), 0.25);
  run(recorder, f, 0.1);
  assert.equal(recorder.sampleAt(7, AT.reflex), 0);
});

test("returning from another screen restores masks before the next live event", () => {
  const { f, trace, recorder, layer } = setup();
  const { pageWidth, pageHeight } = layer.atlas;
  trace.root.visible = false;
  const cards = Array.from({ length: MAX_PAGES }, (_, i) =>
    layer.card("other:" + i, pageWidth - 2, pageHeight - 2, () => {}));
  layer.update(DT);
  assert.ok(layer.atlas.stats.evicted > 0);
  for (const card of cards) card.visible = false;
  trace.root.visible = true;
  run(recorder, f, 1);
  trace.sync(recorder, false);
  layer.update(DT);
  for (const page of layer.atlas.pages) page.uploaded();
  const draws = layer.atlas.draws;
  f.sensed.wind = 0.7;
  f.intent.groom = 1;
  run(recorder, f, 0.3);
  trace.sync(recorder, false);
  layer.update(DT);
  assert.equal(trace.currentLabel, "Grooming");
  assert.equal(layer.atlas.draws, draws);
  for (const page of layer.atlas.pages) assert.ok(!page.full && !page.dirtyCount);
});

test("the fixed pool recycles under load without closing a held tool or dirtying an atlas page", () => {
  const { f, trace, recorder, layer } = setup();
  for (const page of layer.atlas.pages) page.uploaded();
  const draws = trace.atlasDraws, quads = layer.quads.length;
  assert.ok(draws > 0);
  const tick = (i: number, tool: 0 | 1 | 2 | 3 | 4 | 5) => {
    recorder.record(DT, f, tool);
    trace.sync(recorder, i % 60 < 30);
    layer.update(DT);
    assert.equal(layer.drawn, 0);
    for (const page of layer.atlas.pages) assert.ok(!page.full && !page.dirtyCount);
  };
  for (let i = 0; i < 960; i++) {
    f.intent.feeding = i % 8 < 4;
    f.intent.backing = !f.intent.feeding;
    tick(i, TOOL.air);
  }
  assert.ok(trace.totalEvents > TRACE_POOL_SIZE && trace.recycledEvents > 0);
  assert.equal(trace.events.bars.length, TRACE_POOL_SIZE);
  assert.ok(trace.events.input?.open && trace.events.input.start === 0, "even a hold longer than the ring stays open");
  assert.equal(recorder.length, CAPACITY);
  assert.ok(recorder.bytes < 512 * 1024);
  assert.equal(recorder.sampleAt(recorder.written - CAPACITY - 1, AT.input), 0);
  assert.equal(recorder.sampleAt(recorder.written - CAPACITY, AT.input), TOOL.air);
  const keys = [TOOL.sugar, TOOL.bitter, TOOL.feather, TOOL.air, TOOL.ball] as const;
  f.intent.feeding = f.intent.backing = false;
  for (let i = 0; i < 300; i++) tick(i, i % 60 < 12 ? keys[Math.floor(i / 60)] : 0);
  assert.equal(trace.atlasDraws, draws);
  assert.equal(layer.quads.length, quads);
});
