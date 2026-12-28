// A finger on the glass. Use real contacts to see the hand before and after
// lift, and to interrupt a use while it is in progress. Keep the same pose
// for comparing two eye pictures and aiming at particular bristles. The
// senses, eyes, recorder and worker brain all run until we pause in Focus.
//
//   node apps/web/e2e/finger.e2e.ts [--url http://localhost:5173/]

import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import type { Page } from "playwright";
import { RHYTHM } from "@fly/body";
import { MAX_DROPPED } from "@fly/world";
import {
  canvasPoint, Fingers, openGame, screenOf, startServer, stopServer, targetOf, waitFor, waitForGameTime, waitWithin,
} from "../../../scripts/play.ts";
import type { Pt } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { BRAIN } from "../src/instrument.ts";
import { EYE_LAYER } from "../src/eyes/eyes.ts";
import { POINTER_RETURN } from "../src/tools/hands.ts";
import { AT } from "../src/why/recorder.ts";
import { TOOL } from "../src/why/signals.ts";
import { dropFood, offerings } from "./feeding.ts";
import { feedWeather } from "./settings.ts";

const step = (name: string) => console.log(`· ${name}`);

/** Fingers.drag goes all the way to lift. Here we also need to see the aim
 * mid-drag, or put down a second finger while the first is still there. */
async function contacts(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const box = await canvasPoint(page, [0, 0]);
  const send = async (type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel", ...points: Pt[]) => {
    const touchPoints = points.map(([x, y], id) => ({
      x: box.x + x * box.width, y: box.y + y * box.height, id, force: 1, radiusX: 8, radiusY: 8,
    }));
    await cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  };
  return {
    down: (...p: Pt[]) => send("touchStart", ...p),
    move: (...p: Pt[]) => send("touchMove", ...p),
    cancel: () => send("touchCancel"),
    lift: () => send("touchEnd"),
    close: () => cdp.detach(),
  };
}

async function exercise(page: Page) {
  const game = await page.evaluateHandle(() => (globalThis as unknown as { __fly: Game }).__fly);
  await waitFor(page, "screen=play,place=lab,slot=sugar,brain=running,depth=2.00,eyesUpdates>1", 120_000);
  await feedWeather(page, "clear");
  const pose = await game.evaluateHandle((g) => {
    g.setLight(12);
    const { x, z, y = 0 } = g.life.world.place.start;
    g.life.setDown(x, z, 0, y);
    const overhead = { eye: { x, y: y + 30, z }, target: { x, y, z: z - 0.1 }, fov: 50 };
    g.director.pinned = overhead;
    const body = g.life.body, move = body.step;
    body.step = () => {};
    return {
      overhead: () => { g.director.pinned = overhead; },
      release: () => { body.step = move; g.director.pinned = null; },
    };
  });
  await waitForGameTime(page, 0.4);
  const fingers = await Fingers.on(page), contact = await contacts(page);
  const holdToAim = async (at: Pt) => {
    await waitWithin(page, "touchAim=false", 3);
    await contact.down(at);
    await waitWithin(page, "touchAim=true", 3);
  };
  const left: Pt = [0.18, 0.34], right: Pt = [0.69, 0.66];
  const offset = await game.evaluate((g) => 28 / g.shape.design.height);
  const aim = async ([x, y]: Pt, raised: boolean) => {
    const hand = await screenOf(page, "hand");
    const error = Math.hypot(hand[0] - x, hand[1] - y + (raised ? offset : 0));
    assert.ok(error < 0.005, `hand at ${hand} for contact ${x},${y} (offset ${raised ? offset : 0})`);
    return game.evaluate((g) => ({ ...g.hands.pointer }));
  };
  const camera = () => game.evaluate(({ director: d, depth }) => [d.yaw, d.pitch, depth.value]);
  const patches = () => game.evaluate(({ life }) => life.pantry.foods.filter((f) => f.kind === "patch").map((f) => f.id));
  const mark = () => game.evaluate((g) => g.recorder.written);
  const toolsSince = (first: number) => game.evaluate(({ recorder }, { first, field }) => {
    const tools = new Set<number>();
    for (let i = first; i < recorder.written; i++) {
      const input = recorder.sampleAt(i, field);
      if (input > 0) tools.add(input);
    }
    return [...tools];
  }, { first, field: AT.input });
  const pick = async (index: number, slot: keyof typeof TOOL) => {
    await fingers.tap(await targetOf(page, "tray", index));
    await waitWithin(page, `slot=${slot}`, 3);
  };
  // All points are projected independently, so a change of phone size or
  // camera won't silently turn a stroke of the face into one of the thorax.
  const above = (ahead: number) => game.evaluate(({ director: { camera }, life, shape }, ahead) => {
    const p = life.body.position;
    const v = camera.position.clone().set(p.x, p.y + 0.75, p.z + ahead).project(camera);
    return [(v.x + 1) / 2, (1 - v.y) / 2 + 28 / shape.design.height] as Pt;
  }, ahead);

  try {
    step("Sugar aims above a moving contact and lands once on lift, a tap lands at its own point");
    const initial = await offerings(page), local = await patches(), view = await camera();
    assert.ok(local.length > 0, "the lab has its own food");
    await holdToAim(left);
    await waitWithin(page, "pointer=free", 3);
    await aim(left, true);
    await waitForGameTime(page, POINTER_RETURN + 0.5);
    await aim(left, true);
    const first = await mark();
    await contact.move(right);
    await waitForGameTime(page, 0.3);
    const destination = await aim(right, true);
    assert.deepEqual(await camera(), view);
    assert.deepEqual(await offerings(page), initial);
    assert.deepEqual(await toolsSince(first), []);
    const sugar = await dropFood(page, contact.lift);
    assert.equal(sugar.kind, "sugar");
    assert.ok(Math.hypot(sugar.x - destination.x, sugar.z - destination.z) < 0.05);
    assert.deepEqual(await offerings(page), { ids: [sugar.id], falling: 0 });
    assert.deepEqual(await toolsSince(first), [TOOL.sugar]);
    const tapped = await dropFood(page, () => fingers.tap(left));
    const point = await aim(left, false);
    assert.ok(Math.hypot(tapped.x - point.x, tapped.z - point.z) < 0.05);
    // The last frame of falling Sugar can still be pending in the recorder when the drop lands.
    await page.waitForFunction((g) => g.recorder.pendingTool === 0, game);

    step("system cancellation, release over a key and a second finger all abandon an aim");
    const before = await offerings(page), start = await mark();
    await holdToAim(left);
    await contact.move(right);
    await waitForGameTime(page, 0.15);
    await aim(right, true);
    await contact.cancel();
    await holdToAim(left);
    await contact.move(await targetOf(page, "tray", 4));
    await contact.lift();
    await holdToAim(left);
    await contact.move([0.35, 0.4]);
    await contact.down([0.35, 0.4], [0.55, 0.4]);
    await contact.move([0.45, 0.45], [0.65, 0.45]);
    await contact.lift();
    await waitForGameTime(page, 0.4);
    assert.deepEqual(await offerings(page), before);
    assert.deepEqual(await toolsSince(start), []);
    await waitWithin(page, "slot=sugar,ball=false", 2);
    await fingers.hold(await targetOf(page, "depth", 0), async () => {
      await waitForGameTime(page, 0.15);
      assert.ok(await game.evaluate((g) => g.fader.dragging));
      await fingers.cancel();
    });
    await waitForGameTime(page, 0.3);
    assert.deepEqual(await game.evaluate((g) => [g.screen, g.depth.target, g.fader.dragging]), ["play", 2, false]);

    step("selecting Bitter costs no drop, the seventh offering replaces only the oldest");
    await pick(1, "bitter");
    assert.deepEqual(await offerings(page), before);
    const bitterStart = await mark();
    const bitter = await dropFood(page, () => fingers.tap(right));
    assert.equal(bitter.kind, "laced");
    assert.deepEqual(await toolsSince(bitterStart), [TOOL.bitter]);
    const ids = [...before.ids, bitter.id];
    assert.equal(MAX_DROPPED, 6);
    while (ids.length <= MAX_DROPPED) {
      const next = await dropFood(page, () => fingers.tap(ids.length % 2 ? left : right));
      ids.push(next.id);
      assert.deepEqual(await offerings(page), { ids: ids.slice(-MAX_DROPPED), falling: 0 });
    }
    assert.deepEqual(await patches(), local, "replacing an offering leaves the place's own food untouched");
    await game.evaluate((g) => g.life.pantry.clearDropped());
    assert.deepEqual(await patches(), local);

    step("a Ball can be aimed and cancelled, or thrown at the final target");
    await pick(4, "ball");
    const throwing = await mark();
    await holdToAim(left);
    await contact.move(right);
    await waitForGameTime(page, 0.25);
    await aim(right, true);
    await contact.cancel();
    await waitForGameTime(page, 0.25);
    assert.deepEqual(await toolsSince(throwing), []);
    assert.equal(await game.evaluate((g) => g.hands.ball.active), false);
    await holdToAim(right);
    await contact.move(left);
    await waitForGameTime(page, 0.25);
    const target = await aim(left, true);
    assert.equal(await game.evaluate((g) => g.hands.ball.active), false);
    await contact.lift();
    await waitWithin(page, "ball=true", 3);
    const from = await game.evaluate((g) => ({ ...g.hands.ball.from }));
    assert.ok(Math.abs(Math.hypot(from.x - target.x, from.z - target.z) - 330) < 0.05);
    await waitWithin(page, "ball=false", 5);
    assert.deepEqual(await toolsSince(throwing), [TOOL.ball]);

    step("Feather travels from empty table to back and face, the loupe and full pressure end on lift");
    await pick(2, "feather");
    const feather = await mark();
    await holdToAim(left);
    await waitWithin(page, "touch=0.000,stroking=false,pointer=free", 4);
    await contact.move(await above(-0.45));
    const back = await waitWithin(page, "stroking=true,touch>0.9,touched~Notum 1.00", 4);
    assert.doesNotMatch(back.touched, /Front/);
    assert.equal(await game.evaluate((g) => g.touchLoupe?.mesh.visible), true);
    await contact.move(await above(1.2));
    await waitWithin(page, "touched~FrontLeft 1.00.*FrontRight 1.00", 4);
    await contact.lift();
    await waitWithin(page, "stroking=false,touch<0.5", 4);
    assert.equal(await game.evaluate((g) => g.touchLoupe?.mesh.visible), false);
    assert.deepEqual(await toolsSince(feather), [TOOL.feather]);

    step("the actual feather changes the fly's facets, the player's marks and extra barbs stay out");
    const picture = async () => {
      // The first completed read could have been pending when the layer changed.
      const after = await game.evaluate((g) => g.eyes.updates + 1);
      await waitFor(page, `eyesUpdates>${after}`);
      return game.evaluate(({ eyes }) => [...eyes.light!.left, ...eyes.light!.right]);
    };
    // The plume tilts with the camera. Seen from overhead its far end would
    // lie below the table. Face it toward the fly for both pictures.
    await game.evaluate(({ director, life }) => {
      const { x, y, z } = life.body.position;
      director.pinned = { eye: { x, y: y + 5, z: z + 16 }, target: { x, y, z: z + 4 }, fov: 50 };
    });
    await waitForGameTime(page, 0.25);
    await fingers.hold([0.5, 0.5 + offset], async () => {
      await waitWithin(page, "touchAim=true,touch=0.000,pointer=free", 4);
      const layers = await game.evaluate(({ handsView }, layer) => {
        const effects = handsView.group.children.filter((o) => ["contact-marks", "bouncing-crystals", "feather-barbs"].includes(o.name));
        return {
          physical: handsView.seen.every((o) => o.layers.isEnabled(layer)),
          effects: [...new Set(effects.map((o) => o.name))].sort(),
          seen: effects.filter((o) => o.layers.isEnabled(layer)).map((o) => o.name),
        };
      }, EYE_LAYER);
      assert.deepEqual(layers, { physical: true, effects: ["bouncing-crystals", "contact-marks", "feather-barbs"], seen: [] });
      const visible = await picture();
      // The only visible non-instanced world tool here is the feather.
      const object = await game.evaluateHandle(({ handsView }) => {
        const visible = handsView.seen.filter((o) => o.visible && !("isInstancedMesh" in o));
        if (visible.length !== 1) throw new Error(`expected just the feather, found ${visible.length} visible tools`);
        return visible[0];
      });
      try {
        await object.evaluate((o, layer) => o.layers.disable(layer), EYE_LAYER);
        const hidden = await picture();
        const changed = visible.filter((v, i) => Math.abs(v - hidden[i]) > 0.05).length;
        assert.ok(changed > 0, "hiding the feather changed no facets");
        console.log(`  ${changed} of ${visible.length} facets changed by more than 0.05`);
      } finally {
        await object.evaluate((o, layer) => o.layers.enable(layer), EYE_LAYER);
        await object.dispose();
      }
    });

    await pose.evaluate((p) => p.overhead());
    await waitForGameTime(page, 0.25);
    step("Air ramps with game time, reaches the wind sense and stops on cancellation or release");
    await pick(3, "air");
    const air = await mark(), near = await above(1);
    const probe = await game.evaluateHandle((g) => {
      // Sample once per update, including the first and last partial frame.
      const samples: { elapsed: number; speed: number }[] = [];
      const hands = g.hands, update = hands.update;
      let elapsed = 0;
      hands.update = function (dt, ...args) {
        update.call(this, dt, ...args);
        if (this.puffSpeed && elapsed < 1.3) {
          elapsed += dt;
          samples.push({ elapsed, speed: this.puffSpeed });
        }
      };
      return () => { hands.update = update; return samples; };
    });
    await fingers.hold(near, async () => {
      await waitWithin(page, "puffSpeed=1300,wind>0.05", 5);
      await fingers.cancel();
    });
    const samples = await probe.evaluate((finish) => finish());
    await probe.dispose();
    assert.ok(samples.length > 2 && samples[0].speed < 600);
    for (const { elapsed, speed } of samples) {
      assert.ok(Math.abs(speed - Math.min(1300, 450 + 850 * elapsed / 1.2)) < 0.01, `${speed} mm/s after ${elapsed} s`);
    }
    await waitWithin(page, "puffSpeed=0", 2);
    assert.deepEqual(await game.evaluate((g) => ({ ...g.hands.air })), { x: 0, y: 0, z: 0 });
    await contact.down(near);
    await waitWithin(page, "puffSpeed>450,puffSpeed<1100", 3);
    await contact.down(near, [0.7, near[1]]);
    // The puff must already be gone with both fingers still on the glass.
    await waitWithin(page, "puffSpeed=0", 2);
    await contact.lift();
    await fingers.hold(near, () => waitWithin(page, "puffSpeed>450", 3));
    await waitWithin(page, "puffSpeed=0", 2);
    assert.deepEqual(await toolsSince(air), [TOOL.air]);

    step("a feather on a sleeping fly reaches its back, whether or not its brain wakes it");
    await pick(2, "feather");
    await fingers.tap(left);
    await waitWithin(page, "touch=0.000", 4);
    const daylight = await game.evaluateHandle((g) => {
      const rhythm = g.life.rhythm!, setTime = rhythm.setTime;
      rhythm.setTime(1, undefined, "natural");
      rhythm.setTime = () => {};
      rhythm.pressure = 1;
      return () => { rhythm.setTime = setTime; };
    });
    try {
      // Count stillness only after genuine rest. The brain can keep walking.
      const result = await page.waitForFunction(([until, still]) => {
        const g = (globalThis as unknown as { __fly: Game }).__fly;
        const { activity, rhythm } = g.life;
        if (activity === "sleeping" || g.time >= until) return activity;
        if (activity === "resting" && rhythm!.still < still) rhythm!.still = still;
        return false;
      }, [await game.evaluate((g) => g.time + 60), RHYTHM.still] as const, { timeout: 120_000 });
      assert.equal(await result.jsonValue(), "sleeping");
      await result.dispose();
      const at = await above(-0.45);
      await fingers.hold(at, async () => {
        await waitWithin(page, "stroking=true,touched~Notum 1.00", 4);
        await pose.evaluate((p) => p.release());
        await waitForGameTime(page, 2);
        console.log(`  after two seconds: ${await game.evaluate((g) => g.life.activity)}`);
      });
    } finally {
      await daylight.evaluate((reset) => reset());
      await daylight.dispose();
    }
  } finally {
    await pose.evaluate((p) => p.release());
    await pose.dispose();
    await contact.close();
    await game.dispose();
  }
}

/** No stand-in body here. The fly, its clock and every joint are real. */
async function inspect(page: Page) {
  const game = await page.evaluateHandle(() => (globalThis as unknown as { __fly: Game }).__fly);
  const fingers = await Fingers.on(page), contact = await contacts(page);
  const key = async (id: "playback" | "speed") => fingers.tap(await game.evaluate(({ inspectionStrip, shape }, id): Pt => {
    const { x, y, w, h } = inspectionStrip[id];
    return [(x + w / 2) / shape.design.width, (y + h / 2) / shape.design.height];
  }, id));
  const state = () => game.evaluate(g => ({
    time: g.life.time, trace: g.recorder.time, pose: Array.from(g.fly.model.rig.joints),
    glow: Array.from(g.fly.model.nerves.glow), rates: g.fly.model.nerves.parts.map((_, i) => g.partHz(i)),
  }));
  try {
    step("Focus pauses the fly, its pose and the Trace while the camera keeps moving");
    await fingers.tap(await targetOf(page, "depth", BRAIN));
    await waitWithin(page, "depth=4.00,view=brain", 5);
    await key("playback");
    await waitWithin(page, "focusPaused=true", 3);
    const paused = await state();
    const yaw = await game.evaluate(g => g.director.yaw);
    await fingers.drag([0.24, 0.42], [0.44, 0.46], 230, 6);
    await waitForGameTime(page, 0.5);
    assert.notEqual(await game.evaluate(g => g.director.yaw), yaw);
    assert.deepEqual(await state(), paused);

    step("hold to read, slide and release to pin, cancel or add a finger to abandon the lens");
    const head = await game.evaluate(({ fly, director: { camera } }): Pt => {
      const v = fly.model.anchor("head", camera.position.clone()).project(camera);
      return [(1 + v.x) / 2, (1 - v.y) / 2];
    });
    const near: Pt = [head[0] - 0.08, head[1]];
    const direction = await game.evaluate(g => g.director.yaw);
    for (const end of ["cancel", "pinch", "pin"]) {
      await contact.down(near);
      await waitWithin(page, "magnifying=true,touchAim=false", 4);
      await contact.move(head);
      await page.waitForFunction(({ g, head }) =>
        Math.abs(g.touchLoupe!.mesh.position.x - (2 * head[0] - 1)) < 0.01, { g: game, head });
      // The lens moves every frame, but the canvas publishes only five times a second.
      const drawn = await game.evaluate(g => g.canvas.dataset.drawn);
      const { previewPart: picked } = await waitWithin(page, `drawn>${drawn},magnifying=true,previewPart~.`, 3);
      if (end === "cancel") await contact.cancel();
      else {
        if (end === "pinch") {
          await contact.down(head, [0.72, 0.42]);
          await waitWithin(page, "magnifying=false", 3);
        }
        await contact.lift();
      }
      await waitWithin(page, `magnifying=false,focusPaused=true,focusPart=${end === "pin" ? picked : ""}`, 4);
      assert.equal(await game.evaluate(g => g.director.yaw), direction);
    }
    await waitForGameTime(page, 0.5);
    const zoom = await game.evaluate(g => g.director.duPerMm);
    await fingers.pinch([0.45, 0.35], 0.15, 0.3);
    await waitForGameTime(page, 0.4);
    assert.ok(await game.evaluate(g => g.director.duPerMm) > zoom * 1.6);
    assert.deepEqual(await state(), paused);

    step("quarter speed advances one fly second per four seconds and clears on leaving Focus");
    await key("speed");
    await waitWithin(page, "focusPaused=true,focusSpeed=0.25", 3);
    assert.deepEqual(await state(), paused);
    await key("playback");
    await waitWithin(page, "focusPaused=false,focusSpeed=0.25", 3);
    const clock = () => game.evaluate(g => [g.time, g.life.time, g.recorder.time]);
    const before = await clock();
    await waitForGameTime(page, 1);
    const after = await clock();
    for (const i of [1, 2]) assert.ok(Math.abs((after[i] - before[i]) / (after[0] - before[0]) - 0.25) < 1e-5);
    await contact.down(near);
    await waitWithin(page, "magnifying=true", 4);
    const held = await state();
    await waitForGameTime(page, 0.25);
    assert.deepEqual(await state(), held);
    await contact.lift();
    await waitWithin(page, "magnifying=false,focusPaused=false,focusSpeed=0.25", 3);
    await page.waitForFunction(({ g, was }) => g.life.time > was, { g: game, was: held.time });
    await key("playback");
    await waitWithin(page, "focusPaused=true", 3);
    await fingers.tap(await targetOf(page, "depth", 2));
    await waitWithin(page, "depth=2.00,focusPaused=false,focusSpeed=1", 5);
  } finally {
    await contact.close();
    await game.dispose();
  }
}

const { values } = parseArgs({ options: { url: { type: "string" } } });
const served = values.url ? null : await startServer();
let opened: Awaited<ReturnType<typeof openGame>> | undefined;
try {
  opened = await openGame({ url: values.url ?? served!.url, device: "iPhone 15", steady: true });
  await exercise(opened.page);
  await inspect(opened.page);
  assert.deepEqual(opened.errors, []);
  console.log("finger: aim, lift, cancellation, feather, air and anatomy inspection passed");
} finally {
  await opened?.browser.close();
  if (served) await stopServer(served.server);
}
