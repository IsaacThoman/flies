import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_FLIES } from "@fly/net";
import { createLab } from "@fly/world";
import { accessibilityEnabled } from "../src/accessibility/browser.ts";
import { MenuAccess } from "../src/accessibility/model.ts";
import type { Game } from "../src/game.ts";
import { Depth } from "../src/instrument.ts";
import { Hands, selectTrayTool } from "../src/tools/hands.ts";
import { playRig } from "./shell-rig.ts";

test("web mirrors controls by default, a native host follows VoiceOver, and explicit flags win", () => {
  const host = globalThis as typeof globalThis & { __flyVoiceOver?: boolean };
  const previous = host.__flyVoiceOver;
  try {
    for (const voiceOver of [undefined, false, true]) {
      if (voiceOver === undefined) delete host.__flyVoiceOver;
      else host.__flyVoiceOver = voiceOver;
      assert.equal(accessibilityEnabled(""), voiceOver ?? true);
      assert.equal(accessibilityEnabled("?accessibility=true"), voiceOver ?? true);
      assert.equal(accessibilityEnabled("?accessibility=0"), false);
      assert.equal(accessibilityEnabled("?accessibility=1"), true);
    }
  } finally {
    if (previous === undefined) delete host.__flyVoiceOver;
    else host.__flyVoiceOver = previous;
  }
});

test("only activating Try again while the brain has failed retries it", () => {
  let retries = 0;
  const brain = { status: "failed" };
  const access = new MenuAccess({ loading: true, brain, retryBrain() { retries++; } } as unknown as Game);
  const failed = access.read();
  assert.equal(failed.status, "The brain could not wake.");
  assert.deepEqual(failed.items, [{ id: "retry", kind: "action", name: "Try again" }]);
  access.send({ id: failed.focus, action: "focus" });
  assert.equal(retries, 0);
  access.send({ id: failed.focus, action: "activate" });
  assert.equal(retries, 1);
  brain.status = "loading";
  assert.equal(access.read().status, "Waking up");
  assert.deepEqual(access.read().items, []);
  access.send({ id: failed.focus, action: "activate" });
  assert.equal(retries, 1);
});

test("focus alone never leaves Watch or goes Back, even after the focused control disappears", () => {
  let backs = 0, wakes = 0;
  const game = {
    screen: "play", wallpaper: true, accessInput() { wakes++; }, menuChanged() {}, back() { backs++; },
  };
  const access = new MenuAccess(game as unknown as Game);
  const watch = access.read();
  assert.equal(watch.name, "Watch");
  assert.equal(watch.items[0].name, "Return to fly");
  access.send({ id: watch.focus, action: "focus" });
  assert.equal(wakes, 0);
  access.send({ id: watch.focus, action: "activate" });
  assert.equal(wakes, 1);
  game.wallpaper = false;
  access.send({ id: watch.focus, action: "focus" });
  access.send({ id: watch.focus, action: "activate" });
  assert.equal(wakes, 1);
  access.send({ id: "back", action: "focus" });
  assert.equal(backs, 0);
  access.send({ id: "back", action: "activate" });
  assert.equal(backs, 1);
});

function play() {
  const hands = new Hands(createLab());
  const depth = new Depth();
  const uses: string[] = [];
  let held: Game["accessTarget"] = null;
  const game = {
    screen: "play", here: "lab", hands, depth,
    panel: { widgets: new Map() }, tray: { keyRect() {} }, fader: {}, xray: { amount: 0 },
    eyesView: {}, trace: { accessItems: () => [] },
    accessInput() {}, menuChanged() {},
    chooseTool(index: number) { held = null; selectTrayTool(hands, index); },
    setDepth(value: number) { depth.set(value, false, false, false); },
    get accessTarget() { return held; },
    useAccessible(target: Parameters<Game["useAccessible"]>[0]) {
      uses.push(target);
      held = target === "use" || target === "stop" ? null : target;
    },
  };
  return { access: new MenuAccess(game as unknown as Game), hands, depth, uses };
}

test("tray focus, selection and use are separate, including the two foods", () => {
  const { access, hands, uses } = play();
  const keys = access.read().items.filter((item) => item.group === "Tools");
  assert.deepEqual(keys.map((item) => item.name), ["Sugar", "Bitter", "Feather", "Air", "Ball"]);
  assert.deepEqual(keys.map((item) => item.position), [1, 2, 3, 4, 5]);
  assert.ok(keys.every((item) => item.kind === "action" && item.size === 5));
  for (const key of keys) access.send({ id: key.id, action: "focus" });
  assert.equal(access.read().focus, "tool:sugar");
  const expected = ["feed:sugar", "feed:laced", "feather:feather", "blow:gentle", "swoop:ball"];
  for (const [i, key] of keys.entries()) {
    access.send({ id: key.id, action: "activate" });
    const state = access.read();
    assert.equal(state.focus, key.id);
    assert.deepEqual(state.items.filter((item) => item.selected).map((item) => item.id), [key.id]);
    assert.equal(hands.current.id + ":" + hands.variant.id, expected[i]);
    assert.equal(uses.length, 0);
  }
  const ball = access.read().items.find((item) => item.name === "Send the ball")!;
  access.send({ id: ball.id, action: "focus" });
  assert.deepEqual(uses, []);
  access.send({ id: ball.id, action: "activate" });
  assert.deepEqual(uses, ["use"]);
  assert.equal(access.read().focus, "tool:ball");
});

test("a queued action can only use the tool it named, even before the browser updates its buttons", () => {
  const { access, uses } = play();
  const activate = (id: string) => access.send({ id, action: "activate" });
  const action = (name: string) => access.read().items.find((item) => item.name === name)!.id;
  const sugar = action("Drop sugar");
  activate("tool:ball");
  activate(sugar);
  assert.deepEqual(uses, []);
  const ball = action("Send the ball");
  activate("tool:bitter");
  activate(sugar);
  activate(ball);
  activate("use");
  assert.deepEqual(uses, []);
  activate(action("Drop bitter"));
  activate("tool:sugar");
  assert.equal(action("Drop sugar"), sugar);
  activate(sugar);
  assert.deepEqual(uses, ["use", "use"]);
});

test("stale strokes, puffs and stops cannot replace or interrupt a different hold", () => {
  const { access, uses } = play();
  const activate = (id: string) => access.send({ id, action: "activate" });
  activate("tool:feather");
  activate("face");
  const faceStop = access.read().focus;
  activate("back-stroke");
  assert.deepEqual(uses, ["face"]);
  activate(faceStop);
  activate("back-stroke");
  const backStop = access.read().focus;
  activate(faceStop);
  assert.equal(access.read().focus, backStop);
  activate("tool:air");
  activate("face");
  activate("air");
  activate(backStop);
  activate("stop");
  assert.deepEqual(uses, ["face", "stop", "back", "air"]);
  activate(access.read().focus);
  activate("tool:ball");
  activate("air");
  assert.deepEqual(uses, ["face", "stop", "back", "air", "stop"]);
});

test("each named hold puts focus on Stop and returns it to the selected tool when released", () => {
  const { access, uses } = play();
  for (const [tool, id, stop] of [
    ["tool:feather", "face", "Stop stroking"],
    ["tool:feather", "back-stroke", "Stop stroking"],
    ["tool:air", "air", "Stop blowing"],
  ]) {
    access.send({ id: tool, action: "activate" });
    access.send({ id, action: "focus" });
    assert.equal(access.read().focus, tool);
    access.send({ id, action: "activate" });
    const state = access.read();
    assert.equal(state.items.find((item) => item.id === state.focus)?.name, stop);
    assert.ok(!state.items.some((item) => item.id === id));
    access.send({ id: state.focus, action: "activate" });
    assert.equal(access.read().focus, tool);
  }
  assert.deepEqual(uses, ["face", "stop", "back", "stop", "air", "stop"]);
});

test("the scale remains available when Play fades, until the lens leaves the measured view", () => {
  const { panel, tray, trace, fader } = playRig();
  let depth = 2, units = 60;
  const access = new MenuAccess({
    screen: "play", here: "lab", hands: new Hands(createLab()), depth: new Depth(),
    panel, tray, trace, fader, xray: { amount: 0 }, eyesView: {},
    get accessScale() { return fader.scaleReading(depth, units); },
  } as unknown as Game);
  const scale = () => access.read().items.find((item) => item.id === "scale");
  const shown = scale();
  assert.equal(shown?.value, "1 millimetre");
  panel.root.visible = false;
  assert.deepEqual(scale(), shown);
  units = 120;
  assert.equal(scale()?.value, "500 micrometres");
  depth = 4;
  units = 1250;
  assert.equal(scale()?.value, "50 micrometres");
  assert.equal(fader.scaleBarLabel, "1 mm", "sampling the live projection leaves the last drawing alone");
  for ([depth, units] of [[4.01, 1250], [5, 60], [0, 60], [2, 0]]) {
    assert.equal(scale(), undefined);
  }
});

test("Depth reports the intended stop immediately, including a reversal while the lens is moving", () => {
  const { access, depth } = play();
  const fader = () => access.read().items.find((item) => item.id === "fader")!;
  assert.equal(fader().valueText, "Fly");
  assert.deepEqual([fader().min, fader().max, fader().step], [0, 5, 1]);
  access.send({ id: "fader", action: "value", value: "3" });
  depth.update(0.1);
  assert.ok(depth.value > 2 && depth.value < 2.5);
  assert.deepEqual([fader().value, fader().valueText], [3, "Inside"]);
  access.send({ id: "fader", action: "value", value: 4 });
  assert.deepEqual([fader().value, fader().valueText], [4, "Focus"]);
  access.send({ id: "fader", action: "value", value: "5" });
  assert.deepEqual([fader().value, fader().valueText], [5, "Eyes"]);
  access.send({ id: "fader", action: "value", value: 1 });
  assert.deepEqual([fader().value, fader().valueText], [1, "Place"]);
  for (const value of [NaN, -1, 6, "Inside"]) access.send({ id: "fader", action: "value", value });
  assert.equal(depth.target, 1);
});

test("a joined room describes its place, occupancy and password requirement", () => {
  const room = { locked: false };
  const game = {
    screen: "online", screens: { online: { view: "room", heading: "Garden" } },
    table: { joined: true, name: "Garden", code: "abcdefghjk", place: "picnic", flies: 5 },
    online: { room },
  } as unknown as Game;
  const access = new MenuAccess(game);
  assert.equal(access.read().body, `Garden table. 5 of ${MAX_FLIES} flies. No password.`);
  room.locked = true;
  assert.equal(access.read().body, `Garden table. 5 of ${MAX_FLIES} flies. Password required.`);
});
