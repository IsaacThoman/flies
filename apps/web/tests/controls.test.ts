import assert from "node:assert/strict";
import { test } from "node:test";
import { KIT_HIT } from "@fly/ui";
import type { Hit } from "@fly/ui";
import { DRAG_ROUND, NOTCH_ZOOM, PlayControls } from "../src/controls.ts";
import type { PlayTarget, ToolUse } from "../src/controls.ts";
import type { Gesture } from "../src/input.ts";

/**
 * A stand-in for the game: the bottom fifth of the screen is the HUD, the
 * top third is the air, the rest the table. It writes down what it is asked.
 */
function rig(tool: ToolUse = "once") {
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
    turn: (yaw, pitch) => asked.push(`turn ${yaw.toFixed(2)} ${pitch.toFixed(2)}`),
    zoom: (factor, x, y) => asked.push(`zoom ${factor.toFixed(3)} at ${x},${y}`),
    holdCamera: (held) => asked.push(held ? "hold" : "let go"),
    home: () => asked.push("home"),
  };
  const controls = new PlayControls();
  const send = (mouse: boolean, ...gestures: Gesture[]) => {
    for (const g of gestures) controls.gesture(g, target, mouse);
  };
  return { asked, target, controls, send };
}
const down = (x: number, y: number, button = 0, touch = false): Gesture => ({ type: "down", x, y, button, touch });
const hold = (x: number, y: number): Gesture => ({ type: "hold", x, y });
const drag = (x: number, y: number, far = true): Gesture => ({ type: "drag", x, y, far });
const up = (x: number, y: number, tap = true, double = false): Gesture => ({ type: "up", x, y, tap, double });
const wheel = (dy: number, notch: boolean, zoom = false, dx = 0): Gesture => ({ type: "wheel", x: 0.25, y: 0.6, dx, dy, notch, zoom });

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

test("one finger orbits from the first contact without disturbing a tool, even if it pauses or doubles back", () => {
  for (const tool of ["once", "hold"] as const) {
    for (const y of [0.2, 0.6]) {
      const { asked, send, controls } = rig(tool);
      send(false, down(0.5, y, 0, true), drag(0.501, y, false));
      assert.deepEqual(asked, []);
      send(false, drag(0.6, y + 0.1), hold(0.6, y + 0.1), drag(0.5, y));
      assert.equal(controls.turning, true);
      assert.equal(controls.touchAiming, false);
      send(false, up(0.5, y, false));
      assert.deepEqual(asked, ["unaim", "hold", "turn -0.30 0.16", "turn 0.30 -0.16", "let go"]);
      assert.equal(controls.pressed, false);
    }
  }
});

test("a finger can pick up a held tool in the sky and move it to the table until lifted", () => {
  const { asked, send, controls } = rig("hold");
  send(false, down(0.5, 0.2, 0, true), hold(0.5, 0.2), drag(0.6, 0.6));
  assert.equal(controls.holding, true);
  send(false, up(0.6, 0.6, false));
  assert.equal(controls.holding, false);
  assert.deepEqual(asked, ["aim", "aim", "unaim"]);
});

test("right and middle buttons turn from the table without using a tool", () => {
  for (const button of [1, 2]) {
    const { asked, send, controls } = rig("once");
    send(true, down(0.5, 0.6, button));
    assert.equal(controls.turning, true);
    send(true, drag(0.55, 0.5), up(0.55, 0.5, false));
    assert.ok(!asked.includes("use") && asked.includes("hold") && asked.includes("let go"));
  }
});

test("a double click resets the camera while two taps are two independent actions", () => {
  for (const y of [0.2, 0.6]) {
    for (const tool of ["once", "hold"] as const) {
      for (const mouse of [true, false]) {
        const { asked, send } = rig(tool);
        send(mouse, down(0.5, y, 0, !mouse), up(0.5, y), down(0.5, y, 0, !mouse), up(0.5, y, true, true));
        const uses = tool === "once" && y > 1 / 3 ? (mouse ? 1 : 2) : 0;
        assert.equal(asked.filter((a) => a === "use").length, uses);
        assert.equal(asked.filter((a) => a === "home").length, mouse ? 1 : 0);
      }
    }
  }
});

test("a trackpad pinch zooms, scrolling orbits, and both leave the Tray alone", () => {
  const { asked, send } = rig();
  send(true, wheel(-6, false, true), wheel(0, false, false, 30), wheel(-30, false), wheel(20, false));
  assert.deepEqual(asked, ["zoom 0.942 at 0.25,0.6", "turn 0.18 0.00", "turn 0.00 0.10", "turn 0.00 -0.06"]);
  asked.length = 0;
  const overHand: Gesture = { type: "wheel", x: 0.5, y: 0.9, dx: 0, dy: 100, notch: true, zoom: false };
  send(true, overHand, { ...overHand, zoom: true }, { ...overHand, notch: false });
  assert.deepEqual(asked, []);
});

test("each click of a mouse wheel is the same step in or out", () => {
  const { asked, send } = rig();
  send(true, wheel(100, true), wheel(-100, true), wheel(-100, true));
  assert.deepEqual(asked, [NOTCH_ZOOM, 1 / NOTCH_ZOOM, 1 / NOTCH_ZOOM].map((factor) => `zoom ${factor.toFixed(3)} at 0.25,0.6`));
});

test("holding before dragging aims a drop, and lifting over sky or a key cancels it", () => {
  for (const y of [0.2, 0.5, 0.9]) {
    const { asked, send, controls } = rig();
    send(false, down(0.5, 0.2, 0, true), hold(0.5, 0.2), drag(0.6, 0.5));
    assert.equal(controls.touchAiming, true);
    assert.equal(controls.holding, false);
    send(false, up(0.61, y, false));
    assert.equal(controls.touchAiming, false);
    assert.equal(asked.filter((a) => a === "use").length, y === 0.5 ? 1 : 0);
    assert.equal(asked.some((a) => a.startsWith("turn")), false);
    assert.equal(asked.at(-1), "unaim");
  }
});

test("a second finger cancels a pending drop or stroke before moving the camera", () => {
  for (const tool of ["once", "hold"] as const) {
    const { asked, send, controls } = rig(tool);
    send(false, down(0.5, 0.6, 0, true), hold(0.5, 0.6), drag(0.6, 0.6), { type: "cancel" },
      { type: "pinch", x: 0.7, y: 0.6, scale: 2, dx: 0.1, dy: 0 }, { type: "pinchEnd" }, up(0.6, 0.6));
    assert.equal(controls.pressed, false);
    assert.deepEqual(asked, ["aim", "aim", "unaim", "unaim", "zoom 0.500 at 0.7,0.6", "turn -0.30 0.00"]);
  }
});

test("a steady spread only orbits and a stationary midpoint only zooms, even with subpixel rounding", () => {
  const { asked, send } = rig();
  send(false, { type: "pinch", x: 0.35, y: 0.45, scale: 1.0000004, dx: -0.2, dy: 0.1 },
    { type: "pinch", x: 0.35, y: 0.45, scale: 0.8, dx: 2e-8, dy: 0 });
  assert.deepEqual(asked, ["unaim", "turn 0.60 0.16", "unaim", "zoom 1.250 at 0.35,0.45"]);
});

test("a tap on the Tray presses it; a press the game spent does nothing more until it lifts", () => {
  const { asked, send, controls } = rig();
  send(false, down(0.5, 0.9, 0, true), hold(0.5, 0.9), up(0.5, 0.9));
  assert.deepEqual(asked, ["down in-hand", "up in-hand tap"]);
  asked.length = 0;
  send(false, down(0.5, 0.6, 0, true));
  controls.spend();
  send(false, hold(0.5, 0.6), drag(0.7, 0.6), up(0.7, 0.6));
  assert.deepEqual(asked, []);
  assert.equal(controls.pressed, false);
});

test("a mouse hovering puts the hand under it, but not over the Tray", () => {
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
  assert.deepEqual(asked, ["unaim"]);
});

test("dragging up and down over the Tray cannot press a key", () => {
  const { target, send, asked } = rig();
  target.hudAt = () => ({ kind: KIT_HIT, id: "in-hand", index: 0, value: 1, x: 0, y: 0, w: 1, h: 1 });
  send(false, down(0.4, 0.7, 0, true), drag(0.46, 0.9), up(0.46, 0.9, false));
  assert.deepEqual(asked, ["down in-hand", "up in-hand"]);
});

test("a world press released over the HUD cannot drop food underneath it", () => {
  const { send, asked } = rig();
  send(false, down(0.5, 0.79, 0, true), up(0.5, 0.801));
  assert.deepEqual(asked, ["unaim"]);
});

test("a drag across the Tray leaves the selected key alone", () => {
  const { send, asked } = rig();
  send(false, down(0.5, 0.9, 0, true), drag(0.4, 0.9), up(0.4, 0.9));
  assert.deepEqual(asked, ["down in-hand", "up in-hand"]);
});

test("drag controls track motion and release cleanly on cancellation", () => {
  const { target, send, asked } = rig();
  target.hudDrag = () => asked.push("track");
  send(true, down(0.5, 0.9), drag(0.4, 0.9), { type: "cancel" }, up(0.4, 0.9));
  assert.deepEqual(asked, ["down in-hand", "track", "cancel -", "unaim"]);
});
