import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { FEET_REACH, FLY_LENGTH } from "@fly/body";
import { uiPreferences } from "@fly/ui";
import { PICNIC, World, createPicnic } from "@fly/world";
import type { RayHit } from "@fly/world";
import { CameraDirector, PITCH } from "../src/camera.ts";
import { FLY_DISTANCE, INSIDE_DISTANCE, depthDistance } from "../src/depth.ts";
import { TV_FRAME, frameFor } from "../src/display.ts";
import type { Frame } from "../src/display.ts";
import { BRAIN, EYES, STOPS } from "../src/instrument.ts";
import { Xray, pixelsLong, xrayForDistance } from "../src/nerves/xray.ts";
import { SCENES } from "../src/places/index.ts";
import { picnic } from "../src/places/picnic/index.ts";
import { aimAt } from "../src/tools/aim.ts";
import { fakeBody, middleOf, project } from "./camera-probe.ts";
import { playRig } from "./shell-rig.ts";

const frames = [
  TV_FRAME,
  frameFor(320, 568, { left: 0, right: 0, top: 20, bottom: 0 }, true),
  frameFor(568, 320, undefined, true),
  frameFor(390, 844, { left: 0, right: 0, top: 59, bottom: 34 }, true),
  frameFor(844, 390, { left: 59, right: 59, top: 0, bottom: 21 }, true),
  frameFor(1024, 768, { left: 0, right: 0, top: 24, bottom: 20 }, true),
  frameFor(768, 1024, undefined, true),
  frameFor(320, 640), frameFor(1920, 1080),
];

function rig(frame: Frame = TV_FRAME) {
  const { layer, panel: surface, fader, tray, bench } = playRig(frame);
  const trayTop = tray.bounds.y;
  const world = createPicnic();
  const body = fakeBody(world, -8, -8, 0.6);
  const director = new CameraDirector(world, frame.aspect, picnic.camera);
  director.layoutDepth(frame, trayTop, bench);
  const draw = (depth: number, night = false, lens?: number) => {
    director.setDepth(depth, lens);
    director.update(body, 1 / 60);
    fader.update(1 / 60, depth, director.duPerMm, night);
    layer.update(1 / 60);
  };
  draw(2);
  return { layer, surface, fader, world, body, director, draw, trayTop, bench };
}

test("the full range of a pinch is reversible, with each place's own outer stop and a fixed distance beyond Inside", () => {
  const world = createPicnic();
  for (const scene of Object.values(SCENES)) {
    const director = new CameraDirector(world, 16 / 9, scene.camera);
    const far = Math.hypot(scene.camera.whole.distance, scene.camera.whole.height);
    assert.equal(depthDistance(1, far), far);
    assert.equal(depthDistance(2, far), FLY_DISTANCE);
    assert.equal(depthDistance(3, far), INSIDE_DISTANCE);
    assert.equal(depthDistance(BRAIN, far), INSIDE_DISTANCE);
    assert.equal(depthDistance(EYES, far), INSIDE_DISTANCE);
    assert.equal(director.depthAfterZoom(3, 0.25), BRAIN);
    assert.equal(director.depthAfterZoom(BRAIN, 4), 3);
    assert.equal(director.depthAfterZoom(3, 0.5), 3.5);
    assert.equal(director.depthAfterZoom(EYES, 0.5), EYES);
    assert.equal(director.depthAfterZoom(EYES, 1.1), BRAIN);
    assert.equal(director.depthAfterZoom(1, 2), 1);
    assert.equal(director.depthAfterZoom(BRAIN, 0.5), BRAIN);
    for (let i = 0; i <= 30; i++) {
      const depth = 1 + i / 10;
      director.setDepth(depth);
      const d = depthDistance(depth, far);
      assert.ok(Math.abs(director.reach - d) < 1e-6);
      const closer = director.depthAfterZoom(depth, 1 / 1.2);
      if (depth < BRAIN) assert.ok(closer > depth);
      if (closer < BRAIN) assert.ok(Math.abs(director.depthAfterZoom(closer, 1.2) - depth) < 1e-10);
      if (closer <= 3) assert.ok(Math.abs(depthDistance(closer, far) * 1.2 - d) < 1e-6);
    }
  }
});

test("zooming the camera itself past Inside changes its projection and caps at Focus", () => {
  const { director, body, draw } = rig();
  draw(3);
  const zoom = director.camera.zoom;
  for (const [factor, magnification] of [[0.5, 2], [0.25, 4], [0.25, 4], [4, 1]]) {
    director.zoomBy(factor);
    director.update(body, 1 / 60);
    assert.equal(director.reach, INSIDE_DISTANCE);
    assert.equal(director.camera.zoom, zoom * magnification);
    assert.equal(director.eyesFallback, false);
  }
});

test("all six stops share their coordinates with taps and the accessible slider, including on a 320 pt phone", () => {
  assert.deepEqual(STOPS, ["Shelf", "Place", "Fly", "Inside", "Focus", "Eyes"]);
  for (const frame of frames) {
    const { fader, surface, layer, draw, bench, trayTop } = rig(frame);
    const root = fader.root, end = bench ? frame.design.width * 0.6 : frame.design.width - frame.safe.right;
    const x = root.x + root.w / 2;
    assert.ok(root.x >= frame.safe.left && root.x + root.w <= end);
    assert.ok(root.y >= frame.safe.top && root.y + root.h <= frame.design.height - frame.safe.bottom);
    if (bench || frame.aspect < 1) assert.ok(root.y + root.h < trayTop);
    const interval = (fader.stopY(0) - fader.stopY(EYES)) / EYES;
    assert.ok(interval >= (frame.coarse ? 36 : 34));
    assert.ok(fader.stopY(EYES) - interval / 2 >= frame.safe.top - 1e-6);
    assert.ok(fader.stopY(0) + interval / 2 <= frame.design.height - frame.safe.bottom + 1e-6);
    const changes: number[] = [];
    fader.onDepth = (value) => changes.push(value);
    for (let i = EYES; i >= 0; i--) {
      const y = fader.stopY(i);
      for (const dx of [-21, 0, 21]) for (const dy of [1 - interval / 2, 0, interval / 2 - 1]) {
        assert.equal(layer.hitAt(x + dx, y + dy, 0, "play")?.screen.index, i);
        assert.ok(fader.hit(x + dx, y + dy));
      }
      assert.ok(fader.press(x, y));
      assert.equal(changes.length, 0, "a press alone takes us nowhere");
      fader.release(y);
      assert.deepEqual(changes.splice(0), [i]);
      draw(i);
      const items = surface.describe();
      const slider = items.find((item) => item.id === "fader")!;
      assert.equal(slider.valueText, STOPS[i]);
      assert.equal(slider.value, i);
      assert.equal(slider.kind, "slider");
      assert.deepEqual([slider.min, slider.max, slider.step], [0, 5, 1]);
      assert.equal(items.some((item) => item.id === "scale"), i > 0 && i <= BRAIN);
      surface.access({ id: "fader", action: "activate" });
      assert.equal(changes.length, 0, "generic activation cannot inadvertently leave the world");
      assert.ok(surface.access({ id: "fader", action: "value", value: i }));
      assert.deepEqual(changes.splice(0), [i]);
    }
    for (const value of [-1, 6, NaN]) surface.access({ id: "fader", action: "value", value });
    assert.equal(changes.length, 0, "invalid adjustments cannot select an end stop");
  }
});

test("a drag stops zooming at Focus and can preview Eyes until release", () => {
  for (const frame of [TV_FRAME, frames[1], frames[2]]) {
    const { fader, panel, draw } = playRig(frame);
    const x = fader.leftEdge + 18;
    const changes: [number, boolean][] = [];
    fader.onDepth = (depth, immediate) => changes.push([depth, immediate]);
    for (const [preview, released] of [[3.7, 3.7], [4.25, BRAIN], [4.49, BRAIN], [4.51, EYES], [5, EYES], [5.8, EYES]]) {
      draw({ depth: 3 });
      assert.ok(fader.press(x, fader.stopY(3)));
      const y = fader.stopY(preview);
      fader.drag(y);
      const lens = Math.min(preview, BRAIN);
      const [depth, immediate] = changes.shift()!;
      assert.ok(immediate && Math.abs(depth - lens) < 1e-9);
      draw({ depth });
      assert.equal(fader.scaleBarLabel, "1 mm");
      assert.equal(fader.scaleReading(depth, 60)?.value, "1 millimetre");
      assert.equal(panel.describe().find(item => item.id === "fader")?.valueText, "Focus");
      fader.release(y);
      const [target, instant] = changes.shift()!;
      assert.ok(!instant && Math.abs(target - released) < 1e-9);
      assert.equal(changes.length, 0);
    }
    draw({ depth: BRAIN });
    assert.ok(fader.press(x, fader.stopY(BRAIN)));
    fader.drag(fader.stopY(EYES));
    fader.cancel();
    fader.release(fader.stopY(EYES));
    assert.deepEqual(changes.splice(0), [[BRAIN, true]]);
    assert.ok(fader.press(x, fader.stopY(BRAIN)));
    fader.release(fader.stopY(BRAIN));
    assert.deepEqual(changes.splice(0), [[BRAIN, false]], "tapping Focus again can recenter the lens");
    draw({ depth: 4.1, target: EYES });
    assert.ok(fader.press(x, fader.stopY(4.1)));
    fader.drag(fader.stopY(EYES));
    fader.cancel();
    assert.deepEqual(changes.splice(0), [[BRAIN, true]], "taking the moving thumb interrupts entry into Eyes");
    draw({ depth: EYES });
    assert.ok(fader.press(x, fader.stopY(EYES)));
    fader.drag(fader.stopY(4.8));
    fader.release(fader.stopY(4.8));
    assert.deepEqual(changes, [[EYES, false]], "a slip on the eye leaves the maps open");
  }
});

test("the Inside invitation takes a tap, a drag rests between stops and only a release can enter Shelf", () => {
  const { fader, draw } = rig();
  const x = fader.root.x + 18;
  const changes: [number, boolean][] = [];
  fader.onDepth = (depth, immediate) => changes.push([depth, immediate]);
  assert.ok(fader.press(fader.root.x - 30, fader.stopY(3)));
  fader.release(fader.stopY(3));
  assert.deepEqual(changes.pop(), [3, false]);
  draw(3);
  assert.ok(fader.press(x, fader.stopY(3)));
  const mid = fader.stopY(2.6);
  fader.drag(mid);
  fader.release(mid);
  assert.deepEqual(changes.map(([, immediate]) => immediate), [true, false]);
  assert.ok(changes.splice(0).every(([depth]) => Math.abs(depth - 2.6) < 1e-10));
  assert.ok(fader.press(x, fader.stopY(2.6)));
  fader.drag(fader.stopY(2) - 3);
  fader.release(fader.stopY(2) - 3);
  assert.deepEqual(changes.pop(), [2, false]);
  assert.ok(fader.press(x, fader.stopY(1)));
  const past = fader.stopY(0) + 50;
  fader.drag(past);
  fader.cancel();
  fader.release(past);
  assert.ok(changes.every(([depth]) => depth >= 1));
  assert.ok(fader.press(x, fader.stopY(1)));
  fader.drag(past);
  fader.release(past);
  assert.deepEqual(changes.pop(), [0, false]);
  assert.ok(!fader.dragging);
});

test("the introduction stops catching touches when it fades and drag previews match the release", () => {
  const { fader, draw } = rig(frames[1]);
  const x = fader.root.x + 18, y = fader.stopY(3);
  assert.ok(fader.hit(x - 48, y));
  for (let i = 0; i < 365; i++) draw(2);
  assert.ok(!fader.hit(x - 48, y));
  const changes: number[] = [];
  fader.onDepth = (depth) => changes.push(depth);
  for (const depth of [0.25, 0.75]) {
    fader.press(x, fader.stopY(1));
    fader.drag(fader.stopY(depth));
    assert.deepEqual(changes.splice(0), [1]);
    fader.release(fader.stopY(depth));
    assert.deepEqual(changes.splice(0), [Math.round(depth)]);
  }
});

test("arrival keeps the opening shot and eases back to the requested depth", () => {
  const { director, body, draw } = rig();
  director.useScene(picnic.camera);
  director.showWhole();
  for (let i = 0; i < 60; i++) draw(2);
  const wide = director.currentDistance;
  assert.ok(wide > 100);
  director.endWhole();
  draw(2);
  assert.ok(director.currentDistance < wide && director.currentDistance > 100);
  director.update(body, 8);
  assert.ok(Math.abs(director.currentDistance - FLY_DISTANCE) < 1e-6);
});

test("a wall behind the camera cannot cut into a peel or stop the optical zoom", () => {
  const world = new World({
    ...PICNIC,
    solids: [{ name: "wall", footprint: { kind: "box", x: 0, z: 5, hx: 10, hz: 1, angle: 0 }, top: { kind: "flat", y: 15 } }],
  });
  const body = fakeBody(world, 0, 0, 0);
  const director = new CameraDirector(world, TV_FRAME.aspect, picnic.camera);
  director.layoutDepth(TV_FRAME, 353, false);
  let last = 0;
  for (let i = 0; i <= 200; i++) {
    director.setDepth(2 + i / 100);
    director.update(body, 1 / 60);
    assert.ok(director.camera.position.z < 4 - director.camera.near);
    assert.ok(director.duPerMm > last && (!last || director.duPerMm < last * 1.02));
    last = director.duPerMm;
  }
});

test("the calibrated scale matches a projected ruler through the fly, without atlas work even across dusk", () => {
  const steps: Record<string, number> = { "10 mm": 10, "5 mm": 5, "1 mm": 1, "500 µm": 0.5, "100 µm": 0.1, "50 µm": 0.05 };
  const seen = new Set<string>();
  for (const frame of frames) {
    const { fader, layer, director, body, draw } = rig(frame);
    const { camera } = director;
    const warm = layer.atlas.draws;
    for (const page of layer.atlas.pages) page.uploaded();
    for (let i = 0; i <= 240; i++) {
      const depth = 1 + i / 60;
      draw(depth, (i & 8) !== 0);
      if (depth > BRAIN) {
        assert.equal(fader.scaleBarLabel, "");
        continue;
      }
      const unit = steps[fader.scaleBarLabel];
      const middle = new THREE.Vector3().copy(middleOf(body));
      const offset = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(unit / 2);
      const left = middle.clone().sub(offset).project(camera);
      const right = middle.add(offset).project(camera);
      const actual = (right.x - left.x) * frame.design.width / 2;
      assert.ok(Math.abs(fader.scaleBarWidthDu / actual - 1) < 0.02, "calibrated in the final projection");
      seen.add(fader.scaleBarLabel);
    }
    for (const units of [200, 840, 841, 1250]) {
      fader.update(1 / 60, BRAIN, units, false);
      layer.update(1 / 60);
      assert.equal(fader.scaleBarLabel, units <= 840 ? "100 µm" : "50 µm");
      assert.equal(fader.scaleBarWidthDu, units * steps[fader.scaleBarLabel]);
      seen.add(fader.scaleBarLabel);
    }
    assert.equal(layer.atlas.draws, warm);
    for (const page of layer.atlas.pages) {
      assert.equal(page.dirtyCount, 0);
      assert.ok(!page.full);
    }
  }
  assert.deepEqual(seen, new Set(Object.keys(steps)));
});

test("all six feet clear the Tray at Fly, through the peel and overhead, with the bench centred at 30%", () => {
  for (const frame of frames) {
    const { director, body, draw, trayTop, bench, fader } = rig(frame);
    const { width, height } = frame.design;
    for (const pitch of [PITCH[0], 0.14, 0.38, 0.75, 1.1, PITCH[1]]) {
      director.turnBy(0, pitch - director.pitch);
      director.update(body, 1);
      let last = 0;
      for (const depth of [2, 2.25, 2.5, 2.75, 3, 4.35, EYES]) {
        // Going straight from Inside to Eyes leaves the lens at 1×.
        draw(depth, false, 0);
        const { camera, duPerMm } = director;
        if (depth <= 3) assert.ok(duPerMm > last, "the peel always brings the picture nearer");
        last = duPerMm;
        const centre = project(camera, middleOf(body));
        if (bench) assert.ok(Math.abs((1 + centre.x) / 2 - 0.3) < 0.01);
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
          for (let i = 0; i < FEET_REACH.length; i += 2) {
            const ahead = FEET_REACH[i] * FLY_LENGTH, left = FEET_REACH[i + 1] * FLY_LENGTH;
            const foot = project(camera, {
              x: body.position.x + ahead * Math.sin(a) + left * Math.cos(a), y: body.position.y,
              z: body.position.z + ahead * Math.cos(a) - left * Math.sin(a),
            });
            const x = (1 + foot.x) * width / 2, y = (1 - foot.y) * height / 2;
            assert.ok(y < trayTop && y > frame.safe.top, `${width}×${height} depth ${depth}, pitch ${pitch}: foot at ${y}, tray ${trayTop}`);
            assert.ok(x > frame.safe.left && x < fader.leftEdge, `foot x=${x}, fader ${fader.leftEdge}`);
          }
        }
      }
      draw(2);
    }
  }
});

test("Eyes goes the shorter way round once, settles before the facets, reverses and restores the player's orbit", () => {
  const { director, body, draw, trayTop } = rig();
  director.turnBy(1.4, 0.25);
  director.update(body, 1);
  draw(3);
  const cam = director.camera;
  const from = cam.position.clone();
  body.yaw = 1.4 - Math.PI + 0.6;
  draw(4.175);
  const halfway = cam.position.clone();
  const angle = () => Math.atan2(cam.position.x - body.position.x, cam.position.z - body.position.z);
  assert.ok(Math.abs(angle() - 1.7) < 1e-5);
  body.yaw = -2.1;
  draw(4.35);
  assert.ok(Math.abs(angle() - 2) < 1e-5);
  const rear = cam.matrixWorld.clone();
  const projection = cam.projectionMatrix.clone();
  const y = (1 - project(cam, middleOf(body)).y) * TV_FRAME.design.height / 2;
  assert.ok(y > trayTop * 0.64 && y < trayTop * 0.75);
  for (const depth of [4.4, 4.65, 4.9, EYES, 4.65, 4.4]) {
    body.yaw += 0.5;
    draw(depth);
    assert.ok(cam.matrixWorld.equals(rear));
    assert.ok(cam.projectionMatrix.equals(projection));
  }
  draw(4.175);
  assert.ok(cam.position.distanceTo(halfway) < 1e-6);
  draw(3);
  assert.ok(cam.position.distanceTo(from) < 1e-6);
});

test("the bench and airborne fallback fold the lens smoothly without changing the angle", (t) => {
  const original = uiPreferences.reduceMotion;
  t.after(() => { uiPreferences.reduceMotion = original; });
  for (const mode of ["reduce", "air", "bench"]) {
    uiPreferences.reduceMotion = mode === "reduce";
    const { director, body, draw } = rig(mode === "bench" ? frames[5] : TV_FRAME);
    if (mode === "air") body.mode = "airborne";
    draw(BRAIN);
    const original = director.camera.matrixWorld.clone();
    const zoom = director.camera.zoom;
    let last = zoom;
    for (const depth of [4.01, 4.18, 4.5, EYES]) {
      draw(depth);
      body.mode = "standing";
      assert.ok(director.eyesFallback);
      assert.ok(director.camera.matrixWorld.equals(original));
      assert.ok(director.camera.zoom < last);
      if (depth === 4.01) assert.ok(director.camera.zoom > zoom * 0.99);
      last = director.camera.zoom;
    }
    draw(BRAIN);
    assert.equal(director.camera.zoom, zoom);
    assert.ok(!director.eyesFallback);
  }
});

test("turning a bench upright during Eyes moves the fly below the maps without restarting the orbit", () => {
  const { director, body, draw } = rig(frames[5]);
  const { camera } = director;
  for (const pitch of [0.14, 0.9, PITCH[1]]) {
    draw(3);
    director.turnBy(0, pitch - director.pitch);
    director.update(body, 1);
    draw(EYES);
    const orbit = camera.matrixWorld.clone();
    for (const frame of [frames[6], frames[5]]) {
      const { tray, bench } = playRig(frame);
      director.setAspect(frame.aspect);
      director.layoutDepth(frame, tray.bounds.y, bench);
      draw(EYES);
      assert.ok(director.eyesFallback);
      assert.ok(camera.matrixWorld.equals(orbit));
      const { width, height } = frame.design;
      const centre = project(camera, middleOf(body));
      if (bench) {
        assert.ok(Math.abs((1 + centre.x) * width / 2 - width * 0.3) < 1);
        continue;
      }
      assert.ok((1 - centre.y) * height / 2 > tray.bounds.y * 0.64);
      for (let i = 0; i < FEET_REACH.length; i += 2) {
        const foot = project(camera, {
          x: body.position.x + FEET_REACH[i + 1] * FLY_LENGTH,
          y: body.position.y,
          z: body.position.z + FEET_REACH[i] * FLY_LENGTH,
        });
        const y = (1 - foot.y) * height / 2;
        assert.ok(y > tray.bounds.y / 2 && y < tray.bounds.y, `pitch ${pitch}, foot at ${y}, tray ${tray.bounds.y}`);
      }
    }
  }
});

test("Eyes holds still during the unfold, carries a walk at one heading, and lets a take-off leave", () => {
  const { director, body, draw } = rig();
  const cam = director.camera;
  draw(4.35);
  const rear = cam.matrixWorld.clone(), angle = cam.quaternion.clone();
  for (let i = 0; i < 30; i++) {
    body.position.x += 0.02;
    body.yaw += 0.05;
    draw(4.36 + i / 50);
    assert.ok(cam.matrixWorld.equals(rear));
  }
  body.velocity.x = 4;
  for (let i = 0; i < 120; i++) {
    body.position.x += body.velocity.x / 60;
    body.yaw += 0.05;
    draw(EYES);
  }
  assert.ok(Math.abs(project(cam, middleOf(body)).x) < 0.1);
  assert.ok(cam.quaternion.angleTo(angle) < 1e-6);
  const before = cam.matrixWorld.clone();
  body.mode = "airborne";
  body.position.y += 10;
  draw(EYES);
  assert.ok(cam.matrixWorld.equals(before));
});

test("Eyes returns to a distant landing without racing over the ground at macro scale", () => {
  for (const frame of [TV_FRAME, frames[3]]) {
    const { director, body, draw, world } = rig(frame);
    const cam = director.camera;
    draw(EYES);
    const still = cam.matrixWorld.clone();
    const middle = project(cam, middleOf(body));
    body.mode = "airborne";
    body.velocity.x = 180;
    for (let i = 1; i <= 60; i++) {
      body.position.x += 3;
      body.position.y = 40 * Math.sin(Math.PI * i / 60);
      draw(EYES);
      assert.ok(cam.matrixWorld.equals(still));
    }
    body.mode = "standing";
    body.velocity.x = 0;
    body.position.y = world.heightAt(body.position.x, body.position.z);
    for (let i = 0; i < 30; i++) {
      draw(EYES);
      const landed = project(cam, middleOf(body));
      assert.ok(landed.z < 1 && landed.z > -1);
      assert.ok(Math.abs(landed.x - middle.x) < 0.01 && Math.abs(landed.y - middle.y) < 0.01,
        `landing frame ${i}: ${landed.toArray()} vs ${middle.toArray()}`);
    }
  }
});

test("a flight leaving Eyes stays still through the fold and rejoins the fly as the lens turns back", () => {
  const { director, body, draw } = rig();
  const cam = director.camera;
  draw(EYES);
  const still = cam.matrixWorld.clone();
  body.mode = "airborne";
  body.velocity.x = 240;
  body.position.y = 40;
  for (let i = 0; i < 60; i++) {
    body.position.x += 4;
    draw(EYES - 0.65 * i / 60);
    assert.ok(cam.matrixWorld.equals(still));
  }
  for (let i = 1; i <= 16; i++) {
    body.position.x += 4;
    draw(4.35 - 0.35 * i / 16);
    const at = project(cam, middleOf(body));
    assert.ok(Math.abs(at.x) < 0.01, `off axis on return frame ${i}: ${at.x}`);
  }
});

test("glass follows the lens in both directions without a second ease, gated only by pixel size", () => {
  const xray = new Xray();
  for (const [distance, amount] of [[11.1, 0], [8.5, 0], [7, 0.5], [5.5, 1], [5, 1], [7, 0.5], [9, 0]]) {
    xray.update(1 / 60, false, 170, distance);
    assert.equal(xray.amount, amount);
  }
  assert.equal(xrayForDistance(5, 60), 0);
  assert.equal(xrayForDistance(5, 85), 0.5);
  assert.equal(xrayForDistance(5, 110), 1);
});

test("the lower pixel gate measures a ruler in the fly's plane, even off axis", () => {
  const { director, body, draw } = rig(frames[5]);
  draw(3);
  const { camera } = director;
  const at = new THREE.Vector3().copy(middleOf(body));
  at.x += 3;
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const above = at.clone().addScaledVector(up, FLY_LENGTH);
  const length = (above.project(camera).y - project(camera, at).y) * 240;
  assert.ok(Math.abs(pixelsLong(camera, at, FLY_LENGTH, 480) - length) < 1e-6);
  assert.equal(pixelsLong(camera, camera.position, FLY_LENGTH, 480), 0);
});

test("the shifted bench projection lets a feather travel from face to back", () => {
  const { director, world, body, draw } = rig(frames[5]);
  director.turnBy(Math.PI / 2, 0);
  director.update(body, 1);
  draw(3);
  const ray = new THREE.Raycaster();
  const cast = (ahead: number) => {
    const target = new THREE.Vector3().copy(middleOf(body));
    target.z += ahead;
    target.project(director.camera);
    ray.setFromCamera(new THREE.Vector2(target.x, target.y), director.camera);
    const out: RayHit = { point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 }, solid: -1, t: 0 };
    return aimAt(world, ray.ray.origin, ray.ray.direction, body.position, out)!;
  };
  assert.ok(cast(1).point.z - body.position.z > 0.8);
  assert.ok(cast(-0.6).point.z - body.position.z < -0.5);
});

test("a stroke across a ledge stays on the fly's support", () => {
  const world = new World({
    ...PICNIC,
    solids: [{ name: "ledge", footprint: { kind: "box", x: 0, z: 0, hx: 10, hz: 2, angle: 0 }, top: { kind: "flat", y: 8 } }],
  });
  const fly = { x: 0, y: 8, z: 1.5 };
  const out: RayHit = { point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 }, solid: -1, t: 0 };
  const hit = aimAt(world, { x: 0, y: 15, z: 2.5 }, { x: 0, y: -1, z: 0 }, fly, out);
  assert.deepEqual(hit?.point, fly);
  assert.equal(hit?.solid, 0);
});
