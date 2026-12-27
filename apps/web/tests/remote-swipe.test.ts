import assert from "node:assert/strict";
import { test } from "node:test";
import { REMOTE_SWIPE_CODE, REMOTE_TOUCH_EVENT } from "@fly/contracts";
import type { RemoteTouch } from "@fly/contracts";
import { Devices, Gamepads, Remote, SELECT_AIM_FREEZE, acceptsPress } from "../src/input.ts";
import { playAction } from "../src/instrument.ts";
import { screenRig } from "./shell-rig.ts";

const ARROW_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"] as const;
type ArrowKey = typeof ARROW_KEYS[number];

function remoteRig() {
  let now = 0;
  const target = new EventTarget();
  const remote = new Remote(target, () => now);
  const tick = (ms: number) => { now += ms; };
  const dispatchKey = (type: "keydown" | "keyup", key: string, code: string, repeat = false) => {
    target.dispatchEvent(Object.assign(new Event(type), { key, code, repeat }));
  };
  const touch = (x: number, y: number, touching: boolean) => {
    target.dispatchEvent(Object.assign(new Event(REMOTE_TOUCH_EVENT), { detail: { x, y, touching } satisfies RemoteTouch }));
  };
  const ringClick = (key: ArrowKey, code: string = key, holdMs = 30) => {
    dispatchKey("keydown", key, code, false);
    tick(holdMs);
    dispatchKey("keyup", key, code, false);
  };
  /** Simulates a continuous touch slide across the surface at a given speed (surface widths/s) plus UISwipeGestureRecognizer's Swipe-coded tap. */
  const swipeGesture = (key: ArrowKey, widthsPerSecond: number, distance = 0.45) => {
    const steps = 8;
    // Touch surface runs -1..1 (2 units = 1 surface width).
    const totalUnits = distance * 2;
    const totalMs = Math.max(16, (distance / widthsPerSecond) * 1000);
    const stepMs = totalMs / steps;
    const dirX = key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0;
    const dirY = key === "ArrowUp" ? 1 : key === "ArrowDown" ? -1 : 0;
    const startX = -dirX * (totalUnits / 2);
    const startY = -dirY * (totalUnits / 2);
    touch(startX, startY, true);
    for (let i = 1; i <= steps; i++) {
      tick(stepMs);
      const frac = i / steps;
      touch(startX + dirX * totalUnits * frac, startY + dirY * totalUnits * frac, true);
      // UISwipeGestureRecognizer typically recognises partway through or near the end of the stroke.
      if (i === steps - 1) {
        dispatchKey("keydown", key, REMOTE_SWIPE_CODE, false);
        dispatchKey("keyup", key, REMOTE_SWIPE_CODE, false);
      }
    }
    tick(8);
    touch(startX + dirX * totalUnits, startY + dirY * totalUnits, false);
  };
  return { remote, tick, dispatchKey, touch, ringClick, swipeGesture };
}

test("256 mixed swipe, ring click and hold sequences never issue a stray command in Play or Rewind", () => {
  const { remote, tick, ringClick, dispatchKey, swipeGesture } = remoteRig();
  const play = ["previousTool", "nextTool", "deeper", "farther"];
  const rewind = ["previousEvent", "nextEvent", null, null];
  const speeds = [0.25, 1.5, 4, 12];
  const deltas = [[-0.9, 0], [0.9, 0], [0, 0.9], [0, -0.9]];

  function frame(expectedPlay: (string | null)[], expectedRewind: (string | null)[], context: string) {
    assert.deepEqual(remote.presses.map((press) => playAction(press, false)), expectedPlay, context);
    assert.deepEqual(remote.presses.map((press) => playAction(press, true)), expectedRewind, context);
    remote.endFrame();
  }

  // Every direction × speed × subsequent arrow, holding either that arrow
  // or Select, with the swipe and click in the same frame or adjacent frames.
  for (let i = 0; i < 256; i++) {
    const dir = i % 4;
    const speed = speeds[Math.floor(i / 4) % 4];
    const next = Math.floor(i / 16) % 4;
    const select = Math.floor(i / 64) % 2 === 0;
    const together = i < 128;
    const key = ARROW_KEYS[next];
    const context = "trial " + i + ", " + ARROW_KEYS[dir] + " at " + speed + " widths/s";
    swipeGesture(ARROW_KEYS[dir], speed);
    assert.deepEqual([remote.dx, remote.dy], deltas[dir], context);
    assert.equal(remote.held.size + remote.released.size, 0, context);
    if (!together) frame([null], [null], context);
    tick(5 + i % 26);
    // Native key name, old empty code, and a first-generation edge tap.
    ringClick(key, i % 3 === 1 ? "" : key, i % 3 === 2 ? 4 : 30);
    assert.equal(remote.held.size, 0);
    assert.equal(remote.released.size, 1);
    frame(together ? [null, play[next]] : [play[next]], together ? [null, rewind[next]] : [rewind[next]], context);

    const held = select ? "Enter" : key;
    dispatchKey("keydown", held, held);
    const button = remote.presses[0].button;
    frame([select ? "use" : play[next]], [select ? "togglePlayback" : rewind[next]], context);
    tick(400);
    dispatchKey("keydown", held, held, true);
    swipeGesture(key, speed);
    assert.deepEqual([remote.dx, remote.dy], deltas[next], context);
    assert.deepEqual([...remote.held], [button], context);
    assert.equal(remote.released.size, 0, context);
    frame([select ? null : play[next], null], [select ? null : rewind[next], null], context);
    dispatchKey("keyup", held, held);
    assert.equal(remote.held.size, 0, context);
    assert.deepEqual([...remote.released], [button], context);
    frame([], [], context);
  }
});

test("Back and Play/Pause act once per press in Play and Rewind", () => {
  const { remote, dispatchKey } = remoteRig();
  for (const key of ["Escape", "MediaPlayPause", " "]) {
    dispatchKey("keydown", key, key);
    dispatchKey("keydown", key, key, true);
    dispatchKey("keyup", key, key);
    assert.deepEqual(remote.presses.map((p) => playAction(p, false)), [key === "Escape" ? "back" : "openRewind", null]);
    assert.deepEqual(remote.presses.map((p) => playAction(p, true)), [key === "Escape" ? "back" : "closeRewind", null]);
    remote.endFrame();
  }
});

test("80 ms centre-press aim freeze absorbs pre-click and post-click thumb jitter with zero snap on resume", () => {
  assert.equal(SELECT_AIM_FREEZE, 80);
  const { remote, tick, dispatchKey, touch } = remoteRig();

  // Aim onto a 2.5 mm fly at (0.30, -0.15).
  touch(0, 0, true);
  tick(16);
  touch(0.30, -0.15, true);
  assert.ok(Math.abs(remote.dx - 0.30) < 1e-9 && Math.abs(remote.dy + 0.15) < 1e-9);
  let aimX = remote.dx;
  let aimY = remote.dy;
  remote.endFrame();

  // Same-frame pre-click thumb roll as the dome starts compressing (4 ms before Enter keydown).
  tick(12);
  touch(0.33, -0.19, true);
  assert.ok(Math.abs(remote.dx - 0.03) < 1e-9, "pre-click roll accumulated before click");
  tick(4);
  dispatchKey("keydown", "Enter", "Enter", false);

  // Clicking Select discards the same-frame pre-click jolt so the tool hits exact aim.
  assert.equal(remote.dx, 0, "same-frame pre-click jitter cleared on Select");
  assert.equal(remote.dy, 0, "same-frame pre-click jitter cleared on Select");
  assert.deepEqual(remote.presses, [{ button: "select", repeat: false }]);
  remote.endFrame();

  // Heavy clickpad dome-press and release rock throughout [1, 79] ms after Select.
  const jitterSamples: readonly [number, number, number][] = [
    [1, 0.35, -0.22],
    [15, 0.39, -0.11],
    [16, 0.24, -0.27],
    [16, 0.36, -0.14],
    [16, 0.29, -0.18],
    [15, 0.32, -0.16], // t = +79 ms (still inside 80 ms freeze)
  ];
  for (const [dt, x, y] of jitterSamples) {
    tick(dt);
    touch(x, y, true);
    assert.equal(remote.dx, 0, `aim frozen at +${dt} ms step`);
    assert.equal(remote.dy, 0, `aim frozen at +${dt} ms step`);
    aimX += remote.dx;
    aimY += remote.dy;
    remote.endFrame();
  }
  dispatchKey("keyup", "Enter", "Enter", false);
  assert.ok(Math.abs(aimX - 0.30) < 1e-9 && Math.abs(aimY + 0.15) < 1e-9, "pointer stayed locked on the fly for the full 80 ms");

  // Exact 80 ms boundary: resume smoothly from the thumb's settled (0.32, -0.16), NOT jumping from (0.30, -0.15).
  tick(1); // t = +80 ms
  touch(0.37, -0.13, true);
  assert.ok(Math.abs(remote.dx - 0.05) < 1e-9, `clean post-freeze dx without snap: ${remote.dx}`);
  assert.ok(Math.abs(remote.dy - 0.03) < 1e-9, `clean post-freeze dy without snap: ${remote.dy}`);
  remote.endFrame();
});

test("centre-press freeze handles rapid double-click, mid-freeze lift, and never re-freezes on held Select key repeats", () => {
  const { remote, tick, dispatchKey, touch } = remoteRig();
  touch(0.1, 0.1, true);
  remote.endFrame();

  // Double-click at t = 0 and t = 50 extends freeze through t = 129, resuming at t = 130.
  dispatchKey("keydown", "Enter", "Enter", false);
  tick(20);
  dispatchKey("keyup", "Enter", "Enter", false);
  tick(30); // t = 50
  dispatchKey("keydown", "Enter", "Enter", false);
  tick(40); // t = 90 (past first 80 ms, inside second 80 ms)
  touch(0.25, 0.25, true);
  assert.deepEqual([remote.dx, remote.dy], [0, 0], "second click extended freeze");
  tick(39); // t = 129
  touch(0.30, 0.25, true);
  assert.deepEqual([remote.dx, remote.dy], [0, 0], "still frozen at +79 ms after second click");
  tick(1); // t = 130
  touch(0.34, 0.25, true);
  assert.ok(Math.abs(remote.dx - 0.04) < 1e-9, "resumed cleanly at +80 ms after second click");
  remote.endFrame();

  // Holding Select (Feather / Air) past 400 ms key repeat must NOT re-freeze stroking motion.
  tick(320); // t = 450 (400 ms after second click)
  dispatchKey("keydown", "Enter", "Enter", true);
  tick(16);
  touch(0.44, 0.25, true);
  assert.ok(Math.abs(remote.dx - 0.10) < 1e-9, "key repeat while holding Select must not stall feather strokes");
  dispatchKey("keyup", "Enter", "Enter", false);
  remote.endFrame();

  // Lifting and re-landing the thumb inside the 80 ms freeze stays frozen with no jump on resume.
  dispatchKey("keydown", "Enter", "Enter", false);
  tick(20);
  touch(0.44, 0.25, false);
  tick(20);
  touch(-0.20, 0.40, true);
  tick(20); // t = +60 ms
  touch(-0.10, 0.45, true);
  assert.deepEqual([remote.dx, remote.dy], [0, 0], "jitter after re-landing inside freeze stays frozen");
  tick(20); // t = +80 ms
  touch(-0.05, 0.45, true);
  assert.ok(Math.abs(remote.dx - 0.05) < 1e-9 && Math.abs(remote.dy) < 1e-9, "resumes cleanly from re-landed position");
});

test("Swipe arrows step Shelf focus once, even across the boundary between postcards and the plate", () => {
  const { remote, swipeGesture, dispatchKey } = remoteRig();
  const { shelf } = screenRig();
  const choices: string[] = [];
  const screen = shelf("tv", { choose: (id) => choices.push(id) });
  const swipe = (key: ArrowKey, speed: number, destination: string) => {
    swipeGesture(key, speed);
    dispatchKey("keydown", key, REMOTE_SWIPE_CODE, true);
    assert.equal(remote.presses.length, 1);
    const press = remote.presses[0];
    assert.equal(press.swipe, true);
    assert.equal(acceptsPress(press, false), true);
    assert.equal(playAction(press, false), null);
    screen.press(press.button, press.repeat);
    assert.equal(screen.focusId, destination);
    remote.endFrame();
  };
  assert.equal(screen.focusId, "place:lab");
  swipe("ArrowRight", 3.5, "place:picnic");
  swipe("ArrowDown", 0.25, "light");
  swipe("ArrowDown", 5, "pace");
  swipe("ArrowUp", 2, "light");
  swipe("ArrowUp", 4, "place:picnic");
  swipe("ArrowLeft", 0.5, "place:lab");
  assert.deepEqual(choices, []);
});

test("Swipe never enters held/released, cannot disrupt held physical buttons, and preserves keyboard/gamepad compatibility", () => {
  const { remote, dispatchKey } = remoteRig();

  // A physical Up is still held when the thumb finishes a swipe in the same direction.
  dispatchKey("keydown", "ArrowUp", "ArrowUp", false);
  assert.equal(remote.held.has("up"), true);
  dispatchKey("keydown", "ArrowUp", REMOTE_SWIPE_CODE, false);
  dispatchKey("keyup", "ArrowUp", REMOTE_SWIPE_CODE, false);
  assert.equal(remote.held.has("up"), true, "Swipe keyup must not release held physical ArrowUp");
  assert.equal(remote.released.has("up"), false, "Swipe keyup must not mark physical ArrowUp released");
  assert.deepEqual(remote.presses, [
    { button: "up", repeat: false },
    { button: "up", repeat: false, swipe: true },
  ]);
  remote.endFrame();

  // Standalone Swipe never leaves a button held.
  dispatchKey("keydown", "ArrowLeft", REMOTE_SWIPE_CODE, false);
  assert.equal(remote.held.has("left"), false);
  assert.equal(remote.released.has("left"), false);
  remote.endFrame();

  // Gamepad buttons and left stick remain completely unaffected by Swipe or touch aim freeze.
  const devices = new Devices("pad");
  const padRemote = new Remote(new EventTarget(), () => 10, devices);
  const buttons: { pressed: boolean; value: number }[] = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  const axes = [1, 0, 0, 0];
  const pad = { connected: true, mapping: "standard", buttons, axes };
  const pads = new Gamepads(padRemote, devices, () => [pad]);
  buttons[0].pressed = true; // Select (A) while pushing left stick
  buttons[15].pressed = true; // D-pad right
  pads.poll(0.5, 10, false);
  assert.ok(padRemote.dx > 0.4, "gamepad left stick is not frozen by A press");
  const actions = padRemote.presses.map((press) => playAction(press, false));
  assert.deepEqual(actions.sort(), ["nextTool", "use"]);
});
