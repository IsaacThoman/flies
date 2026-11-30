import assert from "node:assert/strict";
import { test } from "node:test";
import { KIT_HIT } from "@fly/ui";
import type { Hit } from "@fly/ui";
import { DRAG_ROUND, DRAG_UP, NOTCH_ZOOM, PlayControls } from "../src/controls.ts";
import type { PlayTarget, ToolUse } from "../src/controls.ts";
import type { Gesture } from "../src/input.ts";

/**
 * A stand-in for the game: the bottom fifth of the screen is the HUD, the
 * top third is the air, the rest the table. It writes down what it is asked.
 */
function rig(tool: ToolUse = "once", recentres = true) {
  const asked: string[] = [];
  const hand: Hit = { kind: KIT_HIT, id: "in-hand", index: 2, value: 0, x: 0, y: 0, w: 0, h: 0 };
  const target: PlayTarget = {
    tool: () => tool,
    hudAt: (_x, y) => (y > 0.8 ? hand : null),
    aim: (_x, y, follow) => {
      asked.push(`aim${follow ? "" : " (hover)"}`);
      return y > 1 / 3;
    },
    unaim: () => asked.push("unaim"),
    use: () => asked.push("use"),
    hud: (type, _x, _y, hit, tap) => asked.push(`${type} ${hit?.id ?? "-"}${tap ? " tap" : ""}`),
    swipes: (hit) => hit.id === "in-hand",
    stepKind: (dir) => asked.push(`kind ${dir}`),
    turn: (yaw, pitch) => asked.push(`turn ${yaw.toFixed(2)} ${pitch.toFixed(2)}`),
    zoom: (factor) => asked.push(`zoom ${factor.toFixed(3)}`),
    holdCamera: (held) => asked.push(held ? "hold" : "let go"),
    home: () => asked.push("home"),
    recentresOnWorld: () => recentres,
  };
  let now = 0;
  const controls = new PlayControls(() => ({ width: 800, height: 450 }), () => now);
  const send = (mouse: boolean, ...gestures: Gesture[]) => {
    for (const g of gestures) controls.gesture(g, target, mouse);
  };
  return { asked, target, controls, send, tick: (ms: number) => (now += ms) };
}
const down = (x: number, y: number, button = 0, touch = false): Gesture => ({ type: "down", x, y, button, touch });
const drag = (x: number, y: number, far = true): Gesture => ({ type: "drag", x, y, far });
const up = (x: number, y: number, tap = true, double = false): Gesture => ({ type: "up", x, y, tap, double });
const wheel = (dy: number, notch: boolean, zoom = false, dx = 0): Gesture => ({ type: "wheel", x: 0.5, y: 0.5, dx, dy, notch, zoom });

test("a click on the table uses the tool there when it lifts; a drag from the table turns the camera instead", () => {
  const { asked, send } = rig("once");
  send(true, down(0.5, 0.6), drag(0.501, 0.6, false), up(0.501, 0.6));
  assert.deepEqual(asked, ["aim", "aim", "use"], "a click that wobbled a little is still a click");
  asked.length = 0;
  send(true, down(0.5, 0.6), drag(0.6, 0.6), drag(0.7, 0.65), up(0.7, 0.65, false));
  assert.deepEqual(asked.slice(0, 3), ["aim", "unaim", "hold"]);
  assert.ok(!asked.includes("use"), "no food dropped by a drag");
  const turns = asked.filter((a) => a.startsWith("turn")).map((a) => Number(a.split(" ")[1]));
  assert.ok(Math.abs(turns.reduce((a, b) => a + b, 0) + 0.2 * DRAG_ROUND) < 1e-9, "round by the whole drag, from where it went down");
  assert.ok(asked.includes("let go"));
});

test("a held tool (the feather, the air) is carried by a drag over the table, and turns the camera from the air", () => {
  const { asked, send, controls } = rig("hold");
  send(true, down(0.5, 0.6));
  assert.equal(controls.holding, true);
  send(true, drag(0.6, 0.6), up(0.6, 0.6, false));
  assert.deepEqual(asked, ["aim", "aim"]);
  assert.equal(controls.holding, false);
  asked.length = 0;
  send(true, down(0.5, 0.2), drag(0.6, 0.2), up(0.6, 0.2, false));
  assert.deepEqual(asked.slice(0, 3), ["aim", "unaim", "hold"]);
  assert.equal(controls.turning, false);
});

test("a placed tool (the fingertip) goes where a press goes and is carried by a drag; a tap puts it down or lifts it, a drag doesn't", () => {
  const { asked, send } = rig("place");
  send(true, down(0.5, 0.6), up(0.5, 0.6));
  assert.deepEqual(asked, ["aim", "use"]);
  asked.length = 0;
  send(false, down(0.5, 0.6, 0, true), drag(0.6, 0.6), drag(0.7, 0.65), up(0.7, 0.65, false));
  assert.deepEqual(asked, ["aim", "aim", "aim", "unaim"], "a finger's drag carries it, and lifting the finger leaves it there");
  asked.length = 0;
  // From the air, a drag still turns the camera.
  send(true, down(0.5, 0.2), drag(0.6, 0.2), up(0.6, 0.2, false));
  assert.deepEqual(asked.slice(0, 3), ["aim", "unaim", "hold"]);
});

test("the right and middle buttons turn the camera wherever they go down, even over the table, and use nothing", () => {
  for (const button of [1, 2]) {
    const { asked, send, controls } = rig("once");
    send(true, down(0.5, 0.6, button));
    assert.equal(controls.turning, true);
    send(true, drag(0.55, 0.5), up(0.55, 0.5, false));
    assert.ok(!asked.includes("use") && asked.includes("hold") && asked.includes("let go"));
  }
});

test("a double click or tap in the air takes the camera back to Follow", () => {
  const { asked, send } = rig();
  send(true, down(0.5, 0.2), up(0.5, 0.2), down(0.5, 0.2), up(0.5, 0.2, true, true));
  assert.equal(asked.filter((a) => a === "home").length, 1);
  asked.length = 0;
  send(false, down(0.5, 0.2, 0, true), up(0.5, 0.2), down(0.5, 0.2, 0, true), up(0.5, 0.2, true, true));
  assert.ok(asked.includes("home"));
});

test("a double click or tap on the table uses the tool once and goes back to Follow", () => {
  for (const tool of ["once", "place", "hold"] as const) {
    for (const mouse of [true, false]) {
      const { asked, send } = rig(tool);
      send(mouse, down(0.5, 0.6, 0, !mouse), up(0.5, 0.6), down(0.5, 0.6, 0, !mouse), up(0.5, 0.6, true, true));
      assert.equal(asked.filter((a) => a === "use").length, tool === "hold" ? 0 : 1, `${tool}: used once`);
      assert.equal(asked.filter((a) => a === "home").length, 1, `${tool}: recentred`);
    }
  }
  // In the viewfinder each tap is a shot, quick or not.
  const { asked, send } = rig("once", false);
  send(true, down(0.5, 0.6), up(0.5, 0.6), down(0.5, 0.6), up(0.5, 0.6, true, true));
  assert.deepEqual(asked.filter((a) => a === "use" || a === "home"), ["use", "use"]);
});

test("a trackpad: a pinch brings the camera in or out, and a scroll turns it round and up as a drag would; over the carousel the wheel and the trackpad step kinds", () => {
  const { asked, send, tick } = rig();
  send(true, wheel(-6, false, true), wheel(0, false, false, 30), wheel(-30, false), wheel(20, false));
  assert.ok(asked[0].startsWith("zoom 0.9"), `a pinch out brings it in: ${asked}`);
  assert.deepEqual(asked.slice(1), ["turn 0.18 0.00", "turn 0.00 0.10", "turn 0.00 -0.06"], "across: round; fingers down (the content scrolled up): higher, as a drag down; and back");
  asked.length = 0;
  const overHand: Gesture = { type: "wheel", x: 0.5, y: 0.9, dx: 0, dy: 100, notch: true, zoom: false };
  send(true, overHand);
  assert.deepEqual(asked, ["kind 1"]);
  asked.length = 0;
  // A trackpad's small steps over the carousel add up to a kind; left alone, they start again.
  for (let i = 0; i < 5; i++) send(true, { ...overHand, dy: 20, notch: false });
  assert.deepEqual(asked, []);
  tick(400);
  for (let i = 0; i < 7; i++) send(true, { ...overHand, dy: 20, notch: false });
  assert.deepEqual(asked, ["kind 1"]);
});

test("each click of a mouse wheel is the same step in or out, and nothing else", () => {
  const { asked, send } = rig();
  send(true, wheel(100, true), wheel(-100, true), wheel(-100, true));
  assert.deepEqual(asked, [`zoom ${NOTCH_ZOOM.toFixed(3)}`, `zoom ${(1 / NOTCH_ZOOM).toFixed(3)}`, `zoom ${(1 / NOTCH_ZOOM).toFixed(3)}`]);
});

test("a finger's drag turns the camera just as far as a mouse's, round and up", () => {
  for (const mouse of [true, false]) {
    const { asked, send } = rig();
    send(mouse, down(0.5, 0.2, 0, !mouse), drag(0.6, 0.15), up(0.6, 0.15, false));
    assert.ok(asked.includes(`turn ${(-0.1 * DRAG_ROUND).toFixed(2)} ${(-0.05 * DRAG_UP).toFixed(2)}`), `${mouse ? "a mouse" : "a finger"}: ${asked}`);
  }
});

test("two fingers: spread brings the camera in, moved together they turn it; a finger already down lets go", () => {
  const { asked, send } = rig();
  send(false, down(0.5, 0.2, 0, true), { type: "cancel" }, { type: "pinch", scale: 2, dx: 0.1, dy: 0 }, { type: "pinchEnd" });
  assert.deepEqual(asked, ["aim", "unaim", "hold", "let go", "unaim", "zoom 0.500", `turn ${(-0.1 * DRAG_ROUND).toFixed(2)} 0.00`]);
});

test("a tap on the carousel presses it; a press the game spent does nothing more until it lifts", () => {
  const { asked, send, controls } = rig();
  send(false, down(0.5, 0.9, 0, true), up(0.5, 0.9));
  assert.deepEqual(asked, ["down in-hand", "up in-hand tap"]);
  asked.length = 0;
  send(false, down(0.5, 0.6, 0, true));
  controls.spend();
  send(false, drag(0.7, 0.6), up(0.7, 0.6));
  assert.deepEqual(asked, ["aim"]);
  assert.equal(controls.pressed, false);
});

test("a mouse hovering puts the hand under it, but not over the carousel", () => {
  const { asked, send } = rig();
  send(true, { type: "hover", x: 0.5, y: 0.5 }, { type: "hover", x: 0.5, y: 0.9 });
  assert.deepEqual(asked, ["hover -", "aim", "hover in-hand", "aim (hover)"]);
  asked.length = 0;
  send(false, { type: "hover", x: 0.5, y: 0.5 }, { type: "leave" });
  assert.deepEqual(asked, ["hover -", "leave -", "unaim"]);
});

test("a release over another HUD target cancels, including a boundary crossed within tap slop", () => {
  const { target, send, asked } = rig();
  target.hudAt = (x) => ({ kind: KIT_HIT, id: "in-hand", index: x < 0.5 ? 0 : 1, value: 0, x: 0, y: 0, w: 1, h: 1 });
  send(false, down(0.499, 0.9, 0, true), up(0.501, 0.9));
  assert.deepEqual(asked, ["down in-hand", "up in-hand"]);
  asked.length = 0;
  send(false, down(0.4, 0.9, 0, true), up(0.4, 0.9));
  assert.deepEqual(asked, ["down in-hand", "up in-hand tap"]);
});

test("a non-tap release cannot use a one-shot tool when its final move was lost", () => {
  const { send, asked } = rig();
  send(false, down(0.5, 0.6, 0, true), up(0.7, 0.6, false));
  assert.deepEqual(asked, ["aim", "unaim"]);
});

test("a predominantly vertical drag across the carousel cannot step its kind", () => {
  const { target, send, asked } = rig();
  target.hudAt = () => ({ kind: KIT_HIT, id: "in-hand", index: 0, value: 1, x: 0, y: 0, w: 1, h: 1 });
  send(false, down(0.4, 0.7, 0, true), drag(0.46, 0.9), up(0.46, 0.9, false));
  assert.deepEqual(asked, ["down in-hand", "up in-hand"]);
});

test("a world press released over the HUD cannot drop food underneath it", () => {
  const { send, asked } = rig();
  send(false, down(0.5, 0.79, 0, true), up(0.5, 0.801));
  assert.deepEqual(asked, ["aim", "unaim"]);
});

test("a drag along the carousel steps kinds and cancels activation", () => {
  const { send, asked } = rig();
  send(false, down(0.5, 0.9, 0, true), drag(0.4, 0.9), up(0.4, 0.9));
  assert.deepEqual(asked, ["down in-hand", "kind 1", "kind 1", "up in-hand"]);
});

test("HUD cancellation lets go without acting and other widgets ignore swipes", () => {
  const { target, send, asked } = rig();
  target.swipes = () => false;
  send(true, down(0.5, 0.9), drag(0.4, 0.9), { type: "cancel" }, up(0.4, 0.9));
  assert.deepEqual(asked, ["down in-hand", "cancel -", "unaim"]);
});
