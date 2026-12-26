import assert from "node:assert/strict";
import { test } from "node:test";
import { REMOTE_SWIPE_CODE, REMOTE_TOUCH_EVENT } from "@fly/contracts";
import type { RemoteButton, RemoteTouch } from "@fly/contracts";
import { Devices, Gamepads, Remote, SELECT_AIM_FREEZE, acceptsPress } from "../src/input.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { TV_FRAME } from "../src/display.ts";
import { Ring } from "../src/ui/shell/ring.ts";
import { SettingsScreen } from "../src/ui/shell/settings.ts";
import { FRAMINGS, SLOTS, kindsOf } from "../src/ui/shell/slots.ts";
import type { ScreenId, Shell } from "../src/ui/screens/types.ts";
import { homeRig, kitRig } from "./shell-rig.ts";

/** Mulberry32 deterministic PRNG for reproducible mixed-input trials. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ARROW_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"] as const;
type ArrowKey = typeof ARROW_KEYS[number];

function remoteRig(keys: "remote" | "keys" = "remote") {
  let now = 0;
  const target = new EventTarget();
  const devices = new Devices(keys);
  const remote = new Remote(target as unknown as Window, () => now, devices, keys);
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
  return { remote, devices, target, tick, now: () => now, dispatchKey, touch, ringClick, swipeGesture };
}

test("240+ mixed slow/medium/fast swipes and physical ring clicks in Play produce 0 wrong tool or depth changes and 0 dropped ring clicks", () => {
  const { remote, tick, ringClick, swipeGesture } = remoteRig("remote");
  const next = rng(0xa2_2026);
  const foodKinds = kindsOf(SLOTS[0]);
  let kindIndex = 0;
  let framingIndex = 0;
  let ringOpens = 0;
  let handX = 0;
  let handY = 0;

  let expectedKindChanges = 0;
  let expectedFramingChanges = 0;
  let expectedRingOpens = 0;
  let actualKindChanges = 0;
  let actualFramingChanges = 0;
  let actualRingOpens = 0;
  let swipeCount = 0;
  let ringClickCount = 0;
  let postFastSwipeRingClicks = 0;

  const consumePlayFrame = () => {
    for (const press of remote.presses) {
      if (!acceptsPress(press, true)) continue;
      if (press.button === "left" || press.button === "right") {
        const dir = press.button === "left" ? -1 : 1;
        kindIndex = (kindIndex + dir + foodKinds.length) % foodKinds.length;
        actualKindChanges++;
      } else if (press.button === "down") {
        framingIndex = (framingIndex + 1) % FRAMINGS.length;
        actualFramingChanges++;
      } else if (press.button === "up") {
        ringOpens++;
        actualRingOpens++;
      }
    }
    handX += remote.dx;
    handY += remote.dy;
    remote.endFrame();
  };

  // Run 260 mixed interactions covering slow, medium, fast, ultra-fast swipes,
  // 2nd/3rd-gen physical ring clicks, legacy empty-code arrow keys, 1st-gen edge taps,
  // and ring clicks immediately following fast swipes (within 5-30 ms).
  const TOTAL = 260;
  for (let i = 0; i < TOTAL; i++) {
    const key = ARROW_KEYS[Math.floor(next() * ARROW_KEYS.length)];
    const kindBefore = kindIndex;
    const framingBefore = framingIndex;
    const ringBefore = ringOpens;
    const roll = next();

    if (roll < 0.56) {
      // Swipe: cover slow (0.25-0.9), medium (1.0-2.4), fast (3.0-6.5), ultra-fast (7.0-12.0).
      const band = i % 4;
      const speed = band === 0
        ? 0.25 + next() * 0.65
        : band === 1
          ? 1.0 + next() * 1.4
          : band === 2
            ? 3.0 + next() * 3.5
            : 7.0 + next() * 5.0;
      const beforeX = handX;
      const beforeY = handY;
      swipeGesture(key, speed);
      swipeCount++;
      consumePlayFrame();
      assert.equal(kindIndex, kindBefore, `swipe #${i} (${key} at ${speed.toFixed(2)} w/s) must not change tool/kind`);
      assert.equal(framingIndex, framingBefore, `swipe #${i} (${key} at ${speed.toFixed(2)} w/s) must not change depth/framing`);
      assert.equal(ringOpens, ringBefore, `swipe #${i} (${key} at ${speed.toFixed(2)} w/s) must not open Ring`);
      assert.ok(Math.hypot(handX - beforeX, handY - beforeY) > 0.2, `swipe #${i} must still move hand continuously`);

      // Frequently follow a fast swipe with an immediate physical ring click (5-30 ms later),
      // verifying the old velocity-grace heuristic no longer drops intentional ring presses.
      if (band >= 2 && next() < 0.5) {
        tick(5 + Math.floor(next() * 25));
        const ringKey = ARROW_KEYS[Math.floor(next() * ARROW_KEYS.length)];
        ringClick(ringKey, ringKey, 20);
        ringClickCount++;
        postFastSwipeRingClicks++;
        if (ringKey === "ArrowLeft" || ringKey === "ArrowRight") expectedKindChanges++;
        else if (ringKey === "ArrowDown") expectedFramingChanges++;
        else expectedRingOpens++;
        consumePlayFrame();
      }
    } else {
      // Physical ring click (2nd/3rd-gen code=key, legacy code="", or 1st-gen edge tap holdMs=4).
      const mode = i % 3;
      const code = mode === 0 ? key : mode === 1 ? "" : key;
      const holdMs = mode === 2 ? 4 : 30;
      ringClick(key, code, holdMs);
      ringClickCount++;
      if (key === "ArrowLeft" || key === "ArrowRight") expectedKindChanges++;
      else if (key === "ArrowDown") expectedFramingChanges++;
      else expectedRingOpens++;
      consumePlayFrame();
    }
    tick(16);
  }

  assert.ok(swipeCount >= 120, `exercised ${swipeCount} synthetic swipes`);
  assert.ok(ringClickCount >= 100, `exercised ${ringClickCount} physical ring clicks`);
  assert.ok(swipeCount + ringClickCount >= 260, `exercised ${swipeCount + ringClickCount} total events`);
  assert.ok(postFastSwipeRingClicks >= 20, `exercised ${postFastSwipeRingClicks} immediate post-fast-swipe ring clicks`);
  assert.equal(actualKindChanges, expectedKindChanges, "0 wrong and 0 missed tool/kind changes");
  assert.equal(actualFramingChanges, expectedFramingChanges, "0 wrong and 0 missed depth/framing changes");
  assert.equal(actualRingOpens, expectedRingOpens, "0 wrong and 0 missed Ring opens");
});

test("80 ms centre-press aim freeze absorbs pre-click and post-click thumb jitter with zero snap on resume", () => {
  assert.equal(SELECT_AIM_FREEZE, 80);
  const { remote, tick, dispatchKey, touch } = remoteRig("remote");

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
  const { remote, tick, dispatchKey, touch } = remoteRig("remote");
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

test("menus (Home, Settings) still accept Swipe arrows as discrete focus steps, while Ring in Play ignores Swipe and uses continuous aim", () => {
  const { remote, swipeGesture, ringClick } = remoteRig("remote");
  const { kit, step } = kitRig(TV_FRAME);
  const shell = {
    shape: TV_FRAME,
    glyphs: {},
    maxFlies: 1,
    weatherOutside: false,
    settings: { ...DEFAULT_SETTINGS },
    weatherAttribution: () => null,
    applySettings: () => {},
    open: (_id: ScreenId) => {},
    back: () => {},
    play: () => {},
    watch: () => {},
    canPlayOnline: false,
    table: null,
    tableLink: null,
    canShare: false,
    rooms: null,
    lobbyStatus: "connecting",
    knock: null,
    tableEnded: null,
    visiting: false,
    placesAvailable: true,
    syncAvailable: false,
  } as unknown as Shell;

  // Home screen: Swipe right/left steps tile focus discretely.
  const home = homeRig(shell, kit);
  home.layout(TV_FRAME);
  home.show();
  home.enter();
  step((dt) => home.update(dt));
  const initialFocus = home.surface.focus.current?.id;
  assert.ok(initialFocus, "Home has initial focus");

  swipeGesture("ArrowRight", 2.0);
  for (const press of remote.presses) {
    assert.equal(press.swipe, true);
    assert.equal(acceptsPress(press, false), true, "menus accept Swipe");
    home.press(press.button, press.repeat);
  }
  remote.endFrame();
  const afterRight = home.surface.focus.current?.id;
  assert.notEqual(afterRight, initialFocus, "Swipe right stepped Home focus");

  swipeGesture("ArrowLeft", 0.5);
  for (const press of remote.presses) {
    assert.equal(acceptsPress(press, false), true);
    home.press(press.button, press.repeat);
  }
  remote.endFrame();
  assert.equal(home.surface.focus.current?.id, initialFocus, "slow Swipe left stepped Home focus back");
  home.hide();

  // Settings screen: Swipe right/down steps tabs and rows.
  const settings = new SettingsScreen(shell, kit);
  settings.layout(TV_FRAME);
  settings.show();
  settings.enter();
  settings.surface.showFocus(true);
  step((dt) => settings.update(dt));
  const startTab = settings.tab;
  swipeGesture("ArrowRight", 3.5);
  for (const press of remote.presses) {
    assert.equal(acceptsPress(press, false), true);
    settings.press(press.button, press.repeat);
  }
  remote.endFrame();
  assert.notEqual(settings.tab, startTab, "fast Swipe right stepped Settings tab");
  settings.hide();

  // Ring open in Play: Swipe arrow is ignored (continuous aim steers), physical ring click steps.
  const ring = new Ring(kit);
  ring.layout(TV_FRAME);
  ring.open(400, 240, 0, true);
  step((dt) => ring.update(dt));
  const slotBefore = ring.pointed;
  swipeGesture("ArrowRight", 0.6, 0.1); // tiny swipe below Ring AIMED threshold
  for (const press of remote.presses) {
    if (!acceptsPress(press, true)) continue;
    ring.press(press.button as "left" | "right" | "up" | "down" | "select" | "back" | "playPause", press.repeat);
  }
  remote.endFrame();
  assert.equal(ring.pointed, slotBefore, "Swipe arrow ignored when Ring is open in Play");

  ringClick("ArrowRight");
  for (const press of remote.presses) {
    if (!acceptsPress(press, true)) continue;
    ring.press(press.button as "left" | "right" | "up" | "down" | "select" | "back" | "playPause", press.repeat);
  }
  remote.endFrame();
  assert.equal(ring.pointed, (slotBefore + 1) % SLOTS.length, "physical ring click steps Ring slot");
});

test("Swipe never enters held/released, cannot disrupt held physical buttons, and preserves keyboard/gamepad compatibility", () => {
  const { remote, dispatchKey } = remoteRig("remote");

  // Physical ArrowUp held (e.g. companion fly switch hold) while an interleaved Swipe ArrowUp fires.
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
  const padRemote = new Remote(new EventTarget() as unknown as Window, () => 10, devices);
  const buttons: { pressed: boolean; value: number }[] = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  const axes = [1, 0, 0, 0];
  const pad = { connected: true, mapping: "standard", buttons, axes };
  const pads = new Gamepads(padRemote, devices, () => [pad]);
  buttons[0].pressed = true; // Select (A) while pushing left stick
  buttons[15].pressed = true; // D-pad right
  pads.poll(0.5, 10, false);
  assert.ok(padRemote.dx > 0.4, "gamepad left stick is not frozen by A press");
  const rightPress = padRemote.presses.find((p: { button: RemoteButton }) => p.button === "right");
  assert.ok(rightPress && acceptsPress(rightPress, true), "gamepad D-pad right accepted in Play");
});
