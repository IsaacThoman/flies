// The same instrument on a notched phone, an iPad on its side and a desktop.
// Use the actual drawn targets, real pointer events and the worker brain.
//
//   node apps/web/e2e/pointer.e2e.ts [--url http://localhost:5173/]

import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import type { JSHandle, Page } from "playwright";
import type { BufferGeometry, Mesh, ShaderMaterial } from "three";
import {
  Fingers, canvasPoint, doubleClick, openGame, readState, screenOf, startServer, stopServer, targetOf, waitFor, waitForGameTime, waitWithin,
} from "../../../scripts/play.ts";
import type { OpenOptions, Pt } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { FIRST_FACET } from "../src/eyes/map.ts";
import { BRAIN, EYES } from "../src/instrument.ts";
import { FLY_MIDDLE, FLY_REACH } from "../src/tools/aim.ts";
import { dropFood, feedSugar, offerings } from "./feeding.ts";
import { feedWeather } from "./settings.ts";
import { clickKit, pickTool } from "./shell.ts";

type Session = { page: Page; game: JSHandle<Game> };
const step = (what: string) => console.log(`· ${what}`);
const MAX_CALLS = 150;
const MAX_TRIANGLES = 500_000;

async function run(options: OpenOptions, exercise: (session: Session) => Promise<void>) {
  const { browser, page, errors } = await openGame({ ...options, steady: true });
  try {
    const game = await page.evaluateHandle(() => (globalThis as unknown as { __fly: Game }).__fly);
    const budget = await game.evaluateHandle((g) => {
      // Read every published cost even when a slow frame separates two pointer events.
      const seen = { calls: 0, triangles: 0 };
      const sample = () => {
        seen.calls = Math.max(seen.calls, Number(g.canvas.dataset.calls) || 0);
        seen.triangles = Math.max(seen.triangles, Number(g.canvas.dataset.triangles) || 0);
      };
      const observer = new MutationObserver(sample);
      observer.observe(g.canvas, { attributes: true, attributeFilter: ["data-calls", "data-triangles"] });
      sample();
      return () => { observer.disconnect(); return seen; };
    });
    await waitFor(page, "screen=play,brain=running,place=lab,depth=2.00,view=follow,slot=sugar", 120_000);
    await exercise({ page, game });
    const { calls, triangles } = await budget.evaluate((finish) => finish());
    assert.ok(calls > 0 && calls < MAX_CALLS, `${calls} draws`);
    assert.ok(triangles > 0 && triangles < MAX_TRIANGLES, `${triangles} triangles`);
    console.log(`  peak cost: ${calls} draws, ${triangles} triangles`);
    assert.deepEqual(errors, [], "page errors");
  } finally {
    await browser.close();
  }
}

/** Independently project a millimetre across the plane the ruler measures.
 * Selecting Focus on the Fader centres on the head instead of the body. */
async function checkScale(game: JSHandle<Game>, atHead = false) {
  const { label, width, perMm } = await game.evaluate((g, { middle, atHead }) => {
    const { camera } = g.director, p = g.life.body.position;
    const centre = atHead ? g.fly.model.anchor("head", camera.position.clone()) : camera.position.clone().set(p.x, p.y + middle, p.z);
    const one = centre.clone().add(camera.position.clone().setFromMatrixColumn(camera.matrixWorld, 0));
    const perMm = (one.project(camera).x - centre.project(camera).x) * g.shape.design.width / 2;
    return { label: g.fader.scaleBarLabel, width: g.fader.scaleBarWidthDu, perMm };
  }, { middle: FLY_MIDDLE, atHead });
  const mm = new Map([["10 mm", 10], ["5 mm", 5], ["1 mm", 1], ["500 µm", 0.5], ["100 µm", 0.1], ["50 µm", 0.05]]).get(label);
  assert.ok(mm && perMm > 0, `expected a visible scale, found "${label}"`);
  assert.ok(Math.abs(width - perMm * mm) < 0.05, `${label}: ${width} design units at ${perMm} per millimetre`);
}

/** The next GPU read can complete after EyesView updates in the same frame.
 * Compare the displayed samples at the instant of drawing, in eye order. */
async function checkFacets(game: JSHandle<Game>, bench: boolean) {
  const result = await game.evaluate((g, { first, bench }) => new Promise((resolve, reject) => {
    const view = g.eyesView, update = view.update;
    view.update = function (...args) {
      view.update = update;
      try {
        update.apply(this, args);
        const light = g.eyes.light!;
        const map = this.mesh.children.find((o) => (o as Mesh).geometry?.attributes.light) as Mesh<BufferGeometry, ShaderMaterial>;
        const displayed = map.geometry.attributes.light.array;
        const expected = [...light.left, ...light.right];
        const { x: left, y: right } = map.material.uniforms.maps.value;
        const { width } = g.shape.design;
        resolve({
          active: map.visible && g.eyes.inUse && light === g.life.sensed.light,
          positioned: left < right && right < width && (bench ? left > 0.6 * width : left < width / 2 && right > width / 2),
          facets: g.eyes.facets,
          drawn: displayed.length - first,
          correct: expected.every((v, i) => v === displayed[first + i]),
          lit: expected.some((v) => v > 0),
        });
      } catch (error) {
        reject(error);
      }
    };
  }), { first: FIRST_FACET, bench });
  assert.deepEqual(result, { active: true, positioned: true, facets: 1772, drawn: 1772, correct: true, lit: true });
}

/** Hold just the pose for actions that need a particular part of the fly
 * under a finger throughout a gesture. The live eyes and brain keep running. */
async function withStillFly({ page, game }: Session, action: () => Promise<void>) {
  const restore = await game.evaluateHandle(({ life }) => {
    const { x, z, y } = life.world.place.start;
    life.setDown(x, z, 0, y);
    const body = life.body, move = body.step;
    body.step = () => {};
    return () => { body.step = move; };
  });
  try {
    await waitForGameTime(page, 0.6);
    await action();
  } finally {
    await restore.evaluate((resume) => resume());
    await restore.dispose();
  }
}

/** Drag in the world, away from the Tray, Fader and a landscape iPad's bench. */
async function oneFingerOrbit(page: Page, game: JSHandle<Game>, touch: Fingers) {
  // The displayed depth rounds to the next stop before the Fader settles.
  await page.waitForFunction(({ depth, director, canvas }) =>
    depth.value === depth.target && canvas.dataset.reach === director.reach.toFixed(1), game);
  const before = await readState(page);
  await touch.drag([0.22, 0.35], [0.49, 0.39], 240, 6);
  await waitForGameTime(page, 0.35);
  const after = await readState(page);
  const dyaw = Number(after.yaw) - Number(before.yaw);
  assert.ok(Math.abs(Math.atan2(Math.sin(dyaw), Math.cos(dyaw)) + 0.81) < 0.025, `turned by ${dyaw} at ${before.view}`);
  assert.ok(Math.abs(Number(after.pitch) - Number(before.pitch) - 0.064) < 0.025);
  for (const key of ["depth", "reach", "focusPart", "eyesView", "slot"]) assert.equal(after[key], before[key], key);
  assert.equal(after.touchAim, "false");
  assert.equal(await game.evaluate((g) => g.director.held), false);
}

async function phone({ page, game }: Session) {
  const touch = await Fingers.on(page);
  const tap = async (name: string, index?: number) => touch.tap(await targetOf(page, name, index));
  const rotate = async (landscape: boolean) => {
    await page.setViewportSize(landscape ? { width: 852, height: 393 } : { width: 393, height: 852 });
    await page.evaluate((landscape) => {
      const insets = landscape ? { top: 0, right: 59, bottom: 21, left: 59 } : { top: 59, right: 0, bottom: 34, left: 0 };
      Object.assign(window, { __flySafeArea: insets });
      window.dispatchEvent(new Event("resize"));
    }, landscape);
    // Two TV buffers' worth of square pixels, precisely transposed on rotation.
    await waitFor(page, `frame=${landscape ? "1154x532" : "532x1154"},bench=false`);
    assert.ok(await game.evaluate(({ tray, fader, shape: { design, safe } }) =>
      tray.bounds.y + tray.bounds.h <= design.height - safe.bottom + 0.5 && tray.bounds.x >= safe.left - 0.5 &&
      fader.root.x + fader.root.w <= design.width - safe.right + 0.5 && fader.root.y >= safe.top - 0.5));
  };

  step("phone: the Fader opens the Shelf, its light wheel and pace controls change the fly's clock");
  await rotate(false);
  await waitFor(page, "device=touch,edition=web,eyesView=hidden");
  await feedWeather(page, "clear");
  await tap("depth", 0);
  await waitWithin(page, "screen=shelf,ring=false,atRoot=true", 5);
  const hub = await targetOf(page, "kit:light");
  const radius = await game.evaluate((g) => g.screens.shelf.surface.widgets.get("light")!.root.w / (2 * g.shape.design.height));
  await touch.drag(hub, [hub[0], hub[1] + radius * 0.9]);
  await waitWithin(page, "screen=shelf,hours=12.00,sunFrom=chosen", 4);
  await tap("kit:pace", 1);
  await waitWithin(page, "rhythm~pace natural", 4);
  await tap("kit:pace", -1);
  await waitWithin(page, "rhythm~pace lively", 4);
  await tap("kit:about");
  await waitWithin(page, "screen=about", 4);
  await tap("kit:acknowledgements");
  await waitWithin(page, "acknowledgement=0", 4);
  await tap("kit:next-notice");
  await waitWithin(page, "acknowledgement=1", 4);
  await tap("kit:back");
  await waitWithin(page, "screen=about,acknowledgement=", 4);
  await tap("kit:back");
  await waitWithin(page, "screen=shelf", 4);
  await tap("kit:place:lab");
  await waitWithin(page, "screen=play,view=follow,weather=clear,time=noon", 5);

  step("phone: a tap at the hand in front of the fly reaches taste and a feed command");
  await tap("tray", 0);
  await feedSugar(page, async () => {
    // The tap can otherwise be on the far side of the head from the camera.
    await game.evaluate(({ director, life }) => {
      const d = life.body.yaw + Math.PI / 2 - director.yaw;
      director.turnBy(Math.atan2(Math.sin(d), Math.cos(d)), 0);
    });
    await waitForGameTime(page, 0.5);
    await touch.tap(await screenOf(page, "hand"));
  });
  await game.evaluate((g) => g.life.pantry.clearDropped());

  const initial = await offerings(page);
  step("phone: one finger orbits at Place and Fly without moving the hand or dropping Sugar");
  await tap("depth", 1);
  await waitWithin(page, "depth=1.00", 5);
  await oneFingerOrbit(page, game, touch);
  await tap("depth", 2);
  await waitWithin(page, "depth=2.00", 5);
  await oneFingerOrbit(page, game, touch);
  assert.deepEqual(await offerings(page), initial);

  step("phone: two fingers travel together to orbit and stay put, then apart to zoom");
  const before = await readState(page);
  await touch.pan([0.32, 0.34], [0.57, 0.42]);
  await waitForGameTime(page, 1);
  const turned = await readState(page);
  const dyaw = Number(turned.yaw) - Number(before.yaw);
  assert.ok(Math.abs(Math.atan2(Math.sin(dyaw), Math.cos(dyaw)) + 0.75) < 0.025, `turned by ${dyaw}`);
  assert.ok(Math.abs(Number(turned.pitch) - Number(before.pitch) - 0.128) < 0.025);
  assert.equal(turned.reach, before.reach);
  await waitForGameTime(page, 6);
  assert.equal((await readState(page)).yaw, turned.yaw);
  await touch.pinch([0.5, 0.35], 0.15, 0.3);
  await waitWithin(page, "view=inside,reach>5.4,reach<5.7,xray>0.9", 4);
  await touch.pinch([0.5, 0.35], 0.3, 0.15);
  await waitWithin(page, "view=follow,reach>10.9,reach<11.3,xray<0.05", 4);
  assert.deepEqual(await offerings(page), initial);
  await checkScale(game);

  step("phone: stopping and reversing mid-zoom couples the lens, X-ray and scale");
  const fly = await targetOf(page, "depth", 2), inside = await targetOf(page, "depth", 3);
  const midway: Pt = [fly[0], fly[1] + (inside[1] - fly[1]) * 0.55];
  await touch.drag(fly, midway);
  await waitWithin(page, "depth>2.52,depth<2.58,xray>0.2,xray<0.8", 4);
  await checkScale(game);
  await touch.drag(midway, fly);
  await waitWithin(page, "view=follow,depth=2.00,xray=0.00", 4);
  await tap("depth", 3);
  await waitWithin(page, "view=inside,depth=3.00,xray>0.9", 4);
  await checkScale(game);
  step("phone: a pinch stops at Focus, two fingers still orbit and only tapping Eyes unfolds the maps");
  await withStillFly({ page, game }, async () => {
    await oneFingerOrbit(page, game, touch);
    await touch.pinch([0.42, 0.35], 0.15, 0.3);
    await waitWithin(page, "depth>3.47,depth<3.53,reach=5.0,eyesView=hidden,xray>0.9", 5);
    await touch.pinch([0.42, 0.35], 0.15, 0.4);
    await waitWithin(page, "view=brain,depth=4.00,reach=5.0,eyesView=hidden,scale~.", 5);
    await oneFingerOrbit(page, game, touch);
    const brain = await readState(page);
    await touch.pan([0.6, 0.36], [0.44, 0.4]);
    await waitForGameTime(page, 1);
    const { yaw, pitch, depth, eyesView } = await readState(page);
    const turn = Number(yaw) - Number(brain.yaw);
    assert.ok(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)) - 0.48) < 0.025, `turned by ${turn} at Focus`);
    assert.ok(Math.abs(Number(pitch) - Number(brain.pitch) - 0.064) < 0.025);
    assert.deepEqual([depth, eyesView], ["4.00", "hidden"]);
    assert.deepEqual(await offerings(page), initial);

    step("phone: the close-up keeps the chosen structure through a pinch, a turn and Rewind");
    const button = (id: "next" | "previous" | "back") => game.evaluate(({ inspectionStrip, shape }, id): Pt => {
      const { x, y, w, h } = inspectionStrip[id];
      return [(x + w / 2) / shape.design.width, (y + h / 2) / shape.design.height];
    }, id);
    await touch.tap(await button("next"));
    await waitWithin(page, "focusPart=medulla-left,focusHz~.,depth=4.00", 5);
    await waitForGameTime(page, 0.5);
    await oneFingerOrbit(page, game, touch);
    const scale = await game.evaluate(g => g.director.duPerMm);
    await touch.pinch([0.45, 0.35], 0.15, 0.3);
    await waitWithin(page, "focusPart=medulla-left,eyesView=hidden", 4);
    assert.ok(await game.evaluate(g => g.director.duPerMm) > scale * 1.7, "pinch magnifies past the overview");
    await touch.pan([0.56, 0.34], [0.45, 0.4]);
    await waitForGameTime(page, 0.5);
    assert.ok(Math.abs(Number((await readState(page)).yaw) - Number(yaw)) > 0.2);
    await touch.tap(await button("next"));
    await waitWithin(page, "focusPart=lobula-left", 4);
    await touch.tap(await targetOf(page, "trace"));
    await waitWithin(page, "rewind=true,focusPart=lobula-left", 4);
    assert.match(await game.evaluate(g => g.why.summary), /Lobula, left/);
    await page.keyboard.press("Escape");
    await waitWithin(page, "rewind=false,focusPart=lobula-left", 4);
    await touch.tap(await button("previous"));
    await waitWithin(page, "focusPart=medulla-left", 4);
    await touch.tap(await button("back"));
    await waitWithin(page, `focusPart=,yaw=${yaw},pitch=${pitch},depth=4.00`, 5);
    // Eyes captures the actual orbit, not its goal. Let the return from
    // the close-up finish before comparing the two framings exactly.
    await waitForGameTime(page, 1);
    assert.deepEqual(await offerings(page), initial);
    await Promise.all([page.waitForFunction((g) => g.eyesView.state === "unfold", game), tap("depth", EYES)]);
    await waitWithin(page, "view=eyes,depth=5.00,eyesView=eyes,eyes=brain,pictureOnly=false,scale=", 6);
    await checkFacets(game, false);
    await tap("depth", 2);
    await waitWithin(page, `depth=2.00,eyesView=hidden,yaw=${yaw},pitch=${pitch}`, 5);
  });
  assert.deepEqual(await offerings(page), initial);

  step("phone: tapping or dragging the Trace enters rewind without using the hand");
  const trace = await targetOf(page, "trace");
  await touch.tap(trace);
  await waitWithin(page, "screen=play,view=why,rewind=true", 4);
  await page.keyboard.press("Escape");
  await waitWithin(page, "view=follow,rewind=false", 4);
  await touch.drag(trace, [trace[0] - 0.2, trace[1]]);
  await waitWithin(page, "view=why,rewind=true,whyPlaying=false", 4);
  await page.keyboard.press("Space");
  await waitWithin(page, "screen=play,view=follow,slot=sugar,rewind=false", 4);
  assert.deepEqual(await offerings(page), initial);

  step("phone: rotation keeps the same world and cancels an obsolete release");
  const world = await game.evaluateHandle((g) => g.stage.set.group);
  await rotate(true);
  await tap("tray", 1);
  await waitWithin(page, "slot=bitter", 4);
  await tap("tray", 0);
  await waitWithin(page, "slot=sugar", 4);
  await touch.hold(await screenOf(page, "fly"), async () => {
    await waitForGameTime(page, 0.2);
    await rotate(false);
  });
  await waitForGameTime(page, 0.4);
  assert.ok(await game.evaluate((g, original) => g.stage.set.group === original, world));
  await world.dispose();
  assert.equal(await game.evaluate((g) => g.director.held), false);
  assert.deepEqual(await offerings(page), initial);

  step("phone: the tap that leaves the wallpaper only wakes the controls");
  await game.evaluate((g) => g.watch());
  await waitWithin(page, "wallpaper=true,controls=false", 4);
  await touch.tap([0.5, 0.6]);
  await waitWithin(page, "wallpaper=false,controls=true,slot=sugar", 4);
  await waitForGameTime(page, 0.4);
  assert.deepEqual(await offerings(page), initial);
}

async function tablet({ page, game }: Session) {
  const touch = await Fingers.on(page);
  const stop = async (depth: number) => touch.tap(await targetOf(page, "depth", depth));
  step("tablet: the Tray and Trace stay centred under the fly, clear of the bench");
  await waitWithin(page, "edition=full,device=touch,bench=true,view=follow,eyesView=bench,eyes=brain", 8);
  await waitForGameTime(page, 0.6);
  const [at] = await screenOf(page, "fly");
  assert.ok(Math.abs(at - 0.3) < 0.07, `fly at ${at} of the width`);
  const layout = await game.evaluate(({ shape, tray, fader, eyesView, fly }) => {
    const w = shape.design.width;
    return {
      centre: (tray.bounds.x + tray.bounds.w / 2) / w,
      edge: (tray.bounds.x + tray.bounds.w) / w,
      trace: tray.traceRect.w,
      fader: (fader.root.x + fader.root.w) / w,
      shared: eyesView.mesh.children.some((child) => child.visible && (child as Mesh).geometry === fly.model.nerves.geometry),
    };
  });
  assert.ok(layout.fader < 0.6 && layout.fader > 0.5);
  assert.ok(Math.abs(layout.centre - 0.3) < 0.001 && layout.edge < 0.6);
  assert.equal(layout.trace, 312);
  assert.ok(layout.shared, "the bench uses the followed fly's nerve geometry");
  await checkScale(game);
  const before = await offerings(page);
  await oneFingerOrbit(page, game, touch);
  await touch.tap([0.78, 0.34]);
  await touch.drag([0.75, 0.55], [0.32, 0.5]);
  await waitForGameTime(page, 0.4);
  assert.deepEqual(await offerings(page), before, "the bench took the press before it reached the world");

  step("tablet: a finger inspects a region at Inside and Focus without dropping Sugar");
  await withStillFly({ page, game }, async () => {
    for (const [depth, view] of [[3, "inside"], [BRAIN, "brain"]] as const) {
      await stop(depth);
      await waitWithin(page, `depth=${depth}.00,view=${view},eyesView=bench,xray>0.9`, 6);
      // The published depth rounds to a stop just before the lens gets there.
      await page.waitForFunction(({ game, depth }) => game.depth.value === depth, { game, depth });
      await checkScale(game, depth === BRAIN);
      const head = await game.evaluate(({ fly, director: { camera } }) => {
        const v = fly.model.anchor("head", camera.position.clone()).project(camera);
        return [(1 + v.x) / 2, (1 - v.y) / 2] as Pt;
      });
      await touch.hold(head, async () => {
        await waitWithin(page, "region~.,slot=sugar", 3);
        await waitForGameTime(page, 0.6);
      });
      await waitWithin(page, `region=,slot=sugar,focusPart=,depth=${depth}.00`, 3);
      assert.deepEqual(await offerings(page), before);
    }
  });

  step("tablet: a name on the bench opens its hidden structure in the live pane");
  const landmark = await game.evaluate(({ landmarks, shape }): Pt => {
    const { label } = landmarks.items.find(i => i.stem === "mushroom-body")!;
    return [(label.x + label.w / 2) / shape.design.width, (label.y + label.h / 2) / shape.design.height];
  });
  await touch.tap(landmark);
  await waitWithin(page, "focusPart=mushroom-body-right,eyesView=bench", 5);
  await page.keyboard.press("Escape");
  await waitWithin(page, "focusPart=,depth=4.00", 5);
  assert.deepEqual(await offerings(page), before);

  step("tablet: Focus keeps the bench, Eyes takes it by a dissolve, rotating back removes the bench only");
  await Promise.all([page.waitForFunction((g) => g.eyesView.state === "fade", game), stop(EYES)]);
  await waitWithin(page, "depth=5.00,view=eyes,eyesView=eyes,pictureOnly=false", 5);
  assert.ok(await game.evaluate((g) => g.director.eyesFallback));
  await checkFacets(game, true);
  await stop(2);
  await waitWithin(page, "view=follow,eyesView=bench,depth=2.00", 5);
  const size = page.viewportSize()!;
  const world = await game.evaluateHandle((g) => g.stage.set.group);
  await page.setViewportSize({ width: size.height, height: size.width });
  await waitWithin(page, "bench=false,eyesView=hidden,depth=2.00,slot=sugar", 5);
  assert.ok(await game.evaluate((g, old) => g.stage.set.group === old, world));
  await world.dispose();
  assert.ok((await targetOf(page, "depth", 2))[0] > 0.85);
  assert.deepEqual(await offerings(page), before);
}

/** Keep a ray in the air or on clear table even if the fly walks behind a prop. */
async function withCamera({ page, game }: Session, kind: "table" | "air", gesture: (at: Pt) => Promise<void>) {
  const at: Pt = kind === "air" ? [0.5, 0.4] : [0.19, 0.34];
  await game.evaluate(({ director, life }, kind) => {
    const { x, z, y = 0 } = life.world.place.start;
    const high = Math.max(life.body.position.y, director.camera.position.y) + director.camera.far;
    director.pinned = kind === "air"
      ? { eye: { x: 0, y: high, z: 0 }, target: { x: 0, y: high + 1, z: -1 } }
      : { eye: { x, y: y + 30, z }, target: { x, y, z: z - 0.1 }, fov: 50 };
  }, kind);
  try {
    await waitForGameTime(page, 0.15);
    const hit = await game.evaluate(({ director: { camera }, life }, { at: [x, y], clearance }) => {
      const ray = camera.position.clone().set(x * 2 - 1, 1 - y * 2, 0.5).unproject(camera).sub(camera.position).normalize();
      const out = { point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 }, solid: -1, t: 0 };
      if (life.world.raycast(camera.position, ray, out)) return "table";
      if (camera.position.y > life.body.position.y + clearance && ray.y > 0) return "air";
      return "uncertain";
    }, { at, clearance: FLY_MIDDLE + FLY_REACH });
    assert.equal(hit, kind);
    await gesture(at);
    await waitForGameTime(page, 0.3);
  } finally {
    await game.evaluate((g) => { g.director.pinned = null; });
  }
}

async function mouse(session: Session) {
  const { page, game } = session;
  const move = async (at: Pt, steps = 1) => {
    const p = await canvasPoint(page, at);
    await page.mouse.move(p.x, p.y, { steps });
    return p;
  };
  const cursor = (value: string) => page.waitForFunction((value) =>
    (document.getElementById("game") as HTMLCanvasElement).style.cursor === value, value);
  const changedYaw = async (yaw: string) => {
    await page.waitForFunction((yaw) => (document.getElementById("game") as HTMLCanvasElement).dataset.yaw !== yaw, yaw);
    await waitForGameTime(page, 0.5);
  };
  // Playwright's mouse.wheel always sends pixels. Request line units
  // explicitly for the separate discrete wheel path.
  const clickWheel = (lines: number) => page.locator("#game").evaluate((canvas, deltaY) => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new WheelEvent("wheel", {
      clientX: left + width / 2, clientY: top + height * 0.3, deltaY, deltaMode: WheelEvent.DOM_DELTA_LINE,
    }));
  }, lines);

  step("mouse: a hover leaves Shelf focus alone, an arrow shows it and a right click goes Back");
  await move([0.32, 0.33]);
  await waitFor(page, "device=mouse,controls=true");
  const shelf = await move(await targetOf(page, "depth", 0));
  await cursor("pointer");
  await page.mouse.click(shelf.x, shelf.y);
  await waitWithin(page, "screen=shelf", 5);
  for (const id of ["place:lab", "light", "pace", "about"]) await move(await targetOf(page, `kit:${id}`), 4);
  await waitWithin(page, "device=mouse,ring=false,focus=", 5);
  await page.keyboard.press("ArrowDown");
  await waitWithin(page, "ring=true,device=keys,focus~.", 5);
  await clickKit(page, "about");
  await waitWithin(page, "screen=about,ring=false", 5);
  const centre = await canvasPoint(page, [0.5, 0.5]);
  await page.mouse.click(centre.x, centre.y, { button: "right" });
  await waitWithin(page, "screen=shelf", 5);
  await clickKit(page, "place:lab");
  await waitWithin(page, "screen=play,view=follow,slot=sugar", 5);

  step("mouse: keys show a pointer, the table shows the hand and a click drops food there");
  await withCamera(session, "table", async (at) => {
    await move(await targetOf(page, "tray", 2));
    await cursor("pointer");
    await move(at);
    await cursor("none");
    await waitWithin(page, "pointer=free", 5);
    const hand = await screenOf(page, "hand");
    assert.ok(Math.hypot(hand[0] - at[0], hand[1] - at[1]) < 0.01, `hand at ${hand}, cursor at ${at}`);
    const target = await game.evaluate((g) => ({ ...g.hands.pointer }));
    const landed = await dropFood(page, async () => {
      await page.mouse.down();
      await page.mouse.up();
    });
    assert.equal(landed.kind, "sugar");
    assert.ok(Math.hypot(landed.x - target.x, landed.z - target.z) < 0.05);
  });
  await game.evaluate((g) => g.life.pantry.clearDropped());

  step("mouse: four wheel clicks go smoothly into Inside, stay there and come back out");
  const start = Number((await waitWithin(page, "view=follow,reach=11.1", 5)).reach);
  await move([0.5, 0.3]);
  let last = start;
  for (let i = 0; i < 4; i++) {
    await clickWheel(-3);
    const now = Number((await waitWithin(page, `reach<${last - 0.1}`, 4)).reach);
    assert.ok(Math.abs(now - last / 1.2) < 0.15, `wheel step: ${last} → ${now} mm`);
    last = now;
  }
  await waitWithin(page, "view=inside,xray>0.9", 4);
  await waitForGameTime(page, 1.5);
  assert.equal(Number((await readState(page)).reach), last);
  for (let i = 0; i < 4; i++) await clickWheel(3);
  await waitWithin(page, "view=follow,reach=11.1,depth=2.00", 5);

  step("mouse: click the previewed anatomy at Inside, then click the empty field to restore Inside");
  const beforeInspect = await offerings(page);
  await withStillFly(session, async () => {
    await page.keyboard.press("ArrowUp");
    await waitWithin(page, "view=inside,depth=3.00,xray>0.9", 5);
    await waitForGameTime(page, 0.5);
    const head = await game.evaluate(({ fly, director: { camera } }): Pt => {
      const v = fly.model.anchor("head", camera.position.clone()).project(camera);
      return [(1 + v.x) / 2, (1 - v.y) / 2];
    });
    await move(head);
    const { previewPart } = await waitWithin(page, "previewPart~.,focusPart=", 3);
    // The fly turns under the stationary cursor. Browsers can report
    // the same pointer position again immediately before the click.
    const pose = (yaw: number) => game.evaluate(({ life }, angle) => {
      const { x, z, y } = life.world.place.start;
      life.setDown(x, z, angle, y);
    }, yaw);
    await pose(Math.PI);
    await waitForGameTime(page, 0.5);
    await move(head);
    await page.mouse.down();
    await page.mouse.up();
    await waitWithin(page, `focusPart=${previewPart},depth=4.00,eyesView=hidden`, 5);
    await pose(0);
    await waitForGameTime(page, 0.5);
    await move([0.03, 0.65]);
    await page.mouse.down();
    await page.mouse.up();
    await waitWithin(page, "view=inside,depth=3.00,focusPart=", 5);
    await page.keyboard.press("Escape");
    await waitWithin(page, "view=follow,depth=2.00", 5);
  });
  assert.deepEqual(await offerings(page), beforeInspect);

  step("mouse: the wheel stops at Focus and the Fader opens Eyes only on release");
  const beforeZoom = await offerings(page);
  for (let i = 0; i < 15; i++) await clickWheel(-3);
  await waitWithin(page, "view=brain,depth=4.00,reach=5.0,eyesView=hidden,slot=sugar", 5);
  // At Focus a change in magnification wouldn't change the camera's distance.
  const closePitch = Number((await readState(page)).pitch);
  await page.mouse.wheel(0, -100);
  await waitWithin(page, `pitch>${closePitch + 0.2}`, 5);
  await page.mouse.wheel(0, 100);
  await waitWithin(page, `pitch<${closePitch + 0.05}`, 5);
  assert.equal(await game.evaluate(g => g.depth.target), BRAIN);
  await move(await targetOf(page, "depth", BRAIN));
  await page.mouse.down();
  try {
    await move(await targetOf(page, "depth", EYES), 6);
    await waitForGameTime(page, 0.4);
    assert.deepEqual(await game.evaluate(({ fader, depth, eyesView }) =>
      [fader.dragging, depth.target, depth.value, eyesView.state]), [true, BRAIN, BRAIN, "hidden"]);
  } finally {
    await page.mouse.up();
  }
  await waitWithin(page, "view=eyes,depth=5.00,eyesView=eyes", 5);
  await move([0.5, 0.3]);
  await clickWheel(-3);
  await page.mouse.wheel(0, 100);
  await waitForGameTime(page, 0.4);
  assert.deepEqual(await game.evaluate(({ depth, eyesView }) => [depth.target, depth.value, eyesView.state]), [EYES, EYES, "eyes"]);
  await clickWheel(3);
  await waitWithin(page, "depth<5,depth>4", 5);
  await clickWheel(3);
  await waitWithin(page, "view=brain,depth=4.00,eyesView=hidden", 5);
  assert.equal(await game.evaluate((g) => g.depth.target), BRAIN, "the first click out of Eyes lands exactly at Focus");
  assert.deepEqual(await offerings(page), beforeZoom);
  await page.keyboard.press("r");
  await waitWithin(page, "view=follow,reach=11.1,depth=2.00", 5);

  step("mouse: a trackpad pinch and holding + zoom, R keeps the side of the fly");
  await page.keyboard.down("Control");
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -8);
  await page.keyboard.up("Control");
  await waitWithin(page, `reach<${start - 2}`, 4);
  await page.keyboard.down("Equal");
  try {
    await waitWithin(page, "reach<5.8,view=inside", 5);
    await waitWithin(page, "view=brain,depth=4.00,eyesView=hidden", 5);
    await waitForGameTime(page, 0.4);
    assert.deepEqual(await game.evaluate(({ depth, eyesView }) => [depth.target, eyesView.state]), [BRAIN, "hidden"]);
    await checkScale(game, true);
  } finally {
    await page.keyboard.up("Equal");
  }
  const zoomedAt = (await readState(page)).yaw;
  await page.keyboard.press("r");
  await waitWithin(page, `view=follow,depth=2.00,reach=11.1,yaw=${zoomedAt}`, 8);

  step("trackpad: fast two-finger scrolling and its momentum only change pitch and yaw");
  await waitForGameTime(page, 0.6);
  const pitch = Number((await readState(page)).pitch);
  for (const dy of [-4, -18, -52, -98, -34, -5]) await page.mouse.wheel(0, dy);
  await waitWithin(page, `pitch>${pitch + 0.6}`, 5);
  assert.equal((await readState(page)).depth, "2.00");
  for (const [dx, dy] of [[-37, 5], [-40, 3], [-20, 0], [0, 74], [0, 9], [0, 1]]) await page.mouse.wheel(dx, dy);
  await changedYaw(zoomedAt);
  assert.equal((await readState(page)).reach, "11.1");

  step("mouse: all three drag buttons orbit and release without dropping Sugar");
  const initial = await offerings(page);
  for (const button of ["left", "right", "middle"] as const) {
    const yaw = (await readState(page)).yaw;
    const at = await move([0.42, 0.56]);
    await page.mouse.down({ button });
    try {
      await page.mouse.move(at.x + 200, at.y, { steps: 10 });
      await changedYaw(yaw);
      await cursor("grabbing");
    } finally {
      await page.mouse.up({ button });
    }
    await waitForGameTime(page, 0.5);
    assert.deepEqual(await offerings(page), initial, `${button} dropped food`);
    if (button === "left") {
      const turned = (await readState(page)).yaw;
      await waitForGameTime(page, 7);
      assert.equal((await readState(page)).yaw, turned);
    }
  }

  step("mouse: a double click resets distance, a double click on the table also drops exactly one sugar");
  for (const kind of ["air", "table"] as const) {
    await move([0.45, 0.4]);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, 20);
    await page.keyboard.up("Control");
    const { yaw } = await waitWithin(page, "reach>13", 5);
    await withCamera(session, kind, async (at) => {
      const p = await move(at);
      await cursor(kind === "air" ? "grab" : "none");
      await doubleClick(page, p.x, p.y);
    });
    await waitWithin(page, `view=follow,reach=11.1,yaw=${yaw}`, 8);
    const dropped = await offerings(page);
    assert.equal(dropped.ids.length + dropped.falling, kind === "table" ? 1 : 0);
  }

  step("keys: 1–5 select the five tools, no sixth key can select or use another tool");
  const before = await offerings(page);
  for (const slot of ["bitter", "feather", "air", "ball", "sugar"] as const) await pickTool(page, slot);
  await page.keyboard.press("Digit6");
  await waitForGameTime(page, 0.4);
  await waitWithin(page, "slot=sugar,device=keys,puffSpeed=0,ball=false", 3);
  assert.deepEqual(await offerings(page), before);

  step("mouse: a small desk nudge leaves the wallpaper alone, deliberate movement wakes it");
  const p = await move([0.5, 0.5], 4);
  await game.evaluate((g) => g.watch());
  await waitWithin(page, "wallpaper=true,controls=false", 4);
  await page.mouse.move(p.x + 3, p.y + 2, { steps: 2 });
  await waitForGameTime(page, 0.8);
  assert.equal((await readState(page)).wallpaper, "true");
  await page.mouse.move(p.x + 260, p.y + 80, { steps: 2 });
  await waitWithin(page, "wallpaper=false,controls=true", 4);
}

const { values } = parseArgs({ options: { url: { type: "string" } } });
const served = values.url ? null : await startServer();
const url = values.url ?? served!.url;
try {
  await run({ url, device: "iPhone 15" }, phone);
  await run({ url, device: "iPad Pro 11", landscape: true, edition: "full" }, tablet);
  await run({ url }, mouse);
  console.log("pointer: phone, tablet and mouse passed");
} finally {
  if (served) await stopServer(served.server);
}
