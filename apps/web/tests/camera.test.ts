import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { BODY_LOW, FLY_LENGTH, HEAD_AHEAD } from "@fly/body";
import { RESTING_POSE } from "@fly/contracts";
import { createFly } from "@fly/fly";
import { uiPreferences } from "@fly/ui";
import { PICNIC, RESTAURANT, World, createLab, createPicnic } from "@fly/world";
import { lab } from "../src/places/lab/index.ts";
import { picnic } from "../src/places/picnic/index.ts";
import type { SceneCamera } from "../src/places/types.ts";
import { CameraDirector, WALLPAPER } from "../src/camera.ts";
import { TV_FRAME, fieldOfView, frameFor } from "../src/display.ts";
import { BRAIN, Depth, EYES } from "../src/instrument.ts";
import { ReplayView, cardLayout } from "../src/why/replay.ts";
import { fakeBody, lengthOnScreen, middleOf, project, settle } from "./camera-probe.ts";
import { playRig } from "./shell-rig.ts";

const world = createPicnic();

test("Focus magnifies the head in place across orbits, pitches, layouts and a moving pose", (t) => {
  const fly = createFly();
  t.after(() => fly.dispose());
  fly.object.scale.setScalar(FLY_LENGTH);
  fly.nerves.xray = 1;
  const body = fakeBody(world, -8, -8, 0);
  for (const frame of [
    TV_FRAME, frameFor(1920, 1080), frameFor(1024, 768, undefined, true),
    frameFor(393, 852, { top: 59, bottom: 34, left: 0, right: 0 }, true),
    frameFor(568, 320, undefined, true),
  ]) {
    const { tray, fader, bench } = playRig(frame);
    const director = new CameraDirector(world, frame.aspect, picnic.camera, fly);
    director.layoutDepth(frame, tray.bounds.y, bench);
    const { camera } = director;
    const { width, height } = frame.design;
    const head = new THREE.Vector3(), right = new THREE.Vector3();
    const draw = (depth: number) => {
      director.setDepth(depth);
      director.update(body, 1 / 60);
    };
    fly.object.position.copy(body.position);
    fly.update(RESTING_POSE, 1);
    draw(3);
    const position = camera.position.clone(), angle = camera.quaternion.clone();
    const zoom = camera.zoom;
    for (const level of [3.25, 3.5, 3.75, BRAIN]) {
      draw(level);
      assert.ok(position.distanceTo(camera.position) < 1e-8);
      assert.ok(angle.angleTo(camera.quaternion) < 1e-7);
      assert.equal(director.reach, 5);
      assert.ok(Math.abs(camera.zoom / zoom - 4 ** (level - 3)) < 1e-8);
    }
    for (let i = 0; i < 120; i++) {
      body.yaw += 0.1;
      body.position.x += 0.02;
      fly.object.position.copy(body.position);
      fly.object.rotation.y = body.yaw;
      fly.update({ ...RESTING_POSE, groom: Math.sin(i / 32) ** 2 }, 1 / 60);
      director.turnBy(0.05, i < 60 ? 0.03 : -0.03);
      draw(BRAIN);
      fly.anchor("head", head);
      const screen = project(camera, head);
      const x = (1 + screen.x) * width / 2, y = (1 - screen.y) * height / 2;
      assert.ok(x > frame.safe.left && x < fader.leftEdge && y > frame.safe.top && y < tray.bounds.y);
      assert.ok(Math.abs(x - (bench ? width * 0.3 : width / 2)) < 40, "head stays near centre");
      const across = project(camera, head.add(right.setFromMatrixColumn(camera.matrixWorld, 0)));
      const measured = (across.x - screen.x) * width / 2;
      assert.ok(Math.abs(director.duPerMm / measured - 1) < 1e-6, "the ruler follows the actual head");
    }
  }
});

test("Rewind fits the whole live fly before the card is opaque, straight from the player's framing", (t) => {
  const original = uiPreferences.reduceMotion;
  const fly = createFly();
  t.after(() => { uiPreferences.reduceMotion = original; fly.dispose(); });
  fly.object.scale.setScalar(FLY_LENGTH);
  const bounds = fly.photoPose().bounds;
  fly.update({ ...RESTING_POSE, airborne: true, wings: 1 }, 1);
  bounds.push(...fly.photoPose().bounds);
  fly.update({ ...RESTING_POSE, airborne: true, wings: 1, pitch: -0.6, roll: -0.6 }, 1);
  bounds.push(...fly.photoPose().bounds);
  for (const frame of [
    TV_FRAME, frameFor(1920, 1080),
    frameFor(1376, 1032, { top: 24, bottom: 20, left: 0, right: 0 }, true),
    frameFor(440, 956, { top: 62, bottom: 34, left: 0, right: 0 }, true),
    frameFor(320, 568, { top: 20, bottom: 0, left: 0, right: 0 }, true),
  ]) {
    const { width, height } = frame.design;
    const { layer, tray, bench, recorder } = playRig(frame);
    const replay = new ReplayView(fly.nerves, layer);
    replay.layout(frame);
    const body = fakeBody(world, -8, -8, -Math.PI / 2);
    const director = new CameraDirector(world, frame.aspect, picnic.camera);
    director.layoutDepth(frame, tray.bounds.y, bench);
    const { camera, framing } = director;
    const draw = (shown: boolean) => {
      framing.begin(width, height, frame.safe);
      if (shown) framing.cover(replay.bounds);
      director.frameFor(width, height);
      director.update(body, 1 / 60);
      replay.update(1 / 60, shown);
    };
    for (const reduce of [false, true]) for (const depth of [1, 2, 3, BRAIN, EYES]) {
      uiPreferences.reduceMotion = reduce;
      director.setDepth(depth);
      draw(false);
      const before = camera.projectionMatrix.clone();
      const centre = () => project(camera, middleOf(body));
      const start = centre();
      replay.open(recorder);
      draw(true);
      const first = centre();
      if (reduce) assert.equal(replay.card.opacity, 1);
      for (let i = 0; i < 15 && replay.card.opacity < 1; i++) draw(true);
      assert.equal(replay.card.opacity, 1);
      const end = centre();
      const info = `${width}×${height}, depth ${depth}, Reduce Motion ${reduce}`;
      assert.ok(first.distanceTo(end) <= start.distanceTo(end), `${info}: no jump away from the free space`);
      if (!reduce) assert.ok(first.distanceTo(end) > 0, `${info}: eases into place`);
      const free = framing.window;
      assert.ok(director.duPerMm * FLY_LENGTH > 0.35 * Math.min(free.w, free.h), `${info}: stays large enough to see`);
      for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        for (const point of bounds) {
          const at = point.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(body.position).project(camera);
          const x = (1 + at.x) * width / 2, y = (1 - at.y) * height / 2;
          assert.ok(x >= free.x && x <= free.x + free.w && y >= free.y && y <= free.y + free.h, `${info}: outside at ${x}, ${y}`);
        }
      }
      const zoom = camera.zoom;
      draw(true);
      assert.ok(Math.abs(camera.zoom - zoom) < 1e-6, `${info}: zoom settled`);
      assert.ok(centre().distanceTo(end) < 1e-6, `${info}: settled`);
      draw(false);
      assert.ok(camera.projectionMatrix.equals(before), `${info}: returns to the same orbit`);
    }
  }
});

test("opening Rewind on the way in from Place keeps the lab fly in the phone picture", () => {
  const frame = frameFor(440, 956, { top: 62, bottom: 34, left: 0, right: 0 }, true);
  const { width, height } = frame.design;
  const { bench, tray } = playRig(frame);
  const scene = createLab();
  const { x, z, yaw, y } = lab.place.start;
  const body = fakeBody(scene, x, z, yaw, y);
  const director = new CameraDirector(scene, frame.aspect, lab.camera);
  const { camera, framing } = director;
  director.layoutDepth(frame, tray.bounds.y, bench);
  director.turnBy(1.25, 0.3);
  const depth = new Depth();
  depth.set(1, true, false, bench);
  director.setDepth(depth.value);
  director.update(body, 1 / 60);
  depth.set(2, false, false, bench);
  framing.begin(width, height, frame.safe);
  framing.cover(cardLayout(frame).bounds);
  director.frameFor(width, height);
  const free = framing.window;
  const target = 1 - (2 * free.y + free.h) / height;
  let last = project(camera, middleOf(body)).y;
  for (let i = 0; i < 30; i++) {
    depth.update(1 / 60);
    director.setDepth(depth.value);
    director.update(body, 1 / 60);
    const at = project(camera, middleOf(body));
    assert.ok(at.y >= last - 1e-6 && at.y <= target + 1e-6);
    last = at.y;
  }
  assert.equal(depth.value, 2);
  assert.ok(Math.abs(last - target) < 1e-6);
});

test("Rewind follows a take-off and returns to the focus Eyes held for the maps", () => {
  const { width, height } = TV_FRAME.design;
  const body = fakeBody(world, -8, -8, Math.PI);
  const director = new CameraDirector(world, TV_FRAME.aspect, picnic.camera);
  director.layoutDepth(TV_FRAME, 353, false);
  director.setDepth(EYES);
  director.update(body, 1 / 60);
  const { framing, camera } = director;
  const eyes = camera.matrixWorld.clone();
  const projection = camera.projectionMatrix.clone();
  framing.begin(width, height, TV_FRAME.safe);
  framing.cover(cardLayout(TV_FRAME).bounds);
  director.frameFor(width, height);
  director.update(body, 0.2);
  const at = project(camera, middleOf(body));
  body.mode = "airborne";
  body.velocity.z = 120;
  for (let i = 0; i < 15; i++) {
    body.position.z += body.velocity.z / 60;
    director.update(body, 1 / 60);
    assert.ok(project(camera, middleOf(body)).distanceTo(at) < 1e-6);
    assert.ok(director.duPerMm > 0);
  }
  framing.begin(width, height, TV_FRAME.safe);
  director.frameFor(width, height);
  director.update(body, 1 / 60);
  assert.ok(camera.matrixWorld.equals(eyes));
  assert.ok(camera.projectionMatrix.equals(projection));
});

test("in the screensaver a jump stays mostly in the picture, the fly is framed again soon after it lands, and the camera never ends up on top of the fly after landing", () => {
  const director = new CameraDirector(world, 16 / 9, picnic.camera);
  director.startWallpaper();
  const body = fakeBody(world, -8, -8, 0.6);
  settle(director, body, 3);
  body.mode = "airborne";
  body.velocity.x = 250;
  body.velocity.y = 500;
  body.velocity.z = 120;
  let inPicture = 0;
  let frames = 0;
  let landedFor = 0;
  for (let i = 0; i < 60 * 4; i++) {
    const dt = 1 / 60;
    if (body.mode === "airborne") {
      body.velocity.y -= 9810 * dt * 0.4;
      body.position.x += body.velocity.x * dt;
      body.position.y += body.velocity.y * dt;
      body.position.z += body.velocity.z * dt;
      const floor = world.heightAt(body.position.x, body.position.z);
      if (body.position.y <= floor) {
        body.position.y = floor;
        body.velocity.x = body.velocity.y = body.velocity.z = 0;
        body.mode = "standing";
      }
      const at = project(director.camera, body.position);
      frames++;
      if (Math.abs(at.x) < 1 && Math.abs(at.y) < 1 && at.z < 1) inPicture++;
    }
    director.update(body, dt);
    if (body.mode === "standing") {
      landedFor += dt;
      const at = project(director.camera, { x: body.position.x, y: body.position.y + 0.75, z: body.position.z });
      if (landedFor > 1.5) assert.ok(Math.abs(at.x) < 0.5 && Math.abs(at.y) < 0.5, `framed again after landing: ${at.x.toFixed(2)}, ${at.y.toFixed(2)}`);
    }
    const gap = director.camera.position.distanceTo(new THREE.Vector3(body.position.x, body.position.y + 0.75, body.position.z));
    assert.ok(gap > 6, `${gap.toFixed(1)} mm from the fly at ${(i / 60).toFixed(2)} s`);
  }
  assert.equal(body.mode, "standing");
  // A hop is over in a quarter of a second; the camera whips round after it but can't be there at once.
  assert.ok(inPicture / frames > 0.6, `in the picture ${inPicture} of ${frames} frames in the air`);
});

test("in the screensaver a flight of a couple of seconds stays near the middle of the picture, and the fly stays big enough to see", () => {
  const director = new CameraDirector(world, 16 / 9, picnic.camera);
  director.startWallpaper();
  const body = fakeBody(world, -100, -60, 0.6);
  settle(director, body, 3);
  body.mode = "airborne";
  // The tarsal reflex's flight: about 0.28 m/s along its heading, a little up.
  body.velocity.x = Math.sin(body.yaw) * 270;
  body.velocity.z = Math.cos(body.yaw) * 270;
  body.velocity.y = 20;
  let worst = 0;
  let smallest = Infinity;
  for (let i = 0; i < 60 * 2; i++) {
    const dt = 1 / 60;
    body.position.x += body.velocity.x * dt;
    body.position.y += body.velocity.y * dt;
    body.position.z += body.velocity.z * dt;
    director.update(body, dt);
    // Once it has been up long enough to be a flight, not a hop.
    if (i < 45) continue;
    const at = project(director.camera, { x: body.position.x, y: body.position.y + 0.75, z: body.position.z });
    worst = Math.max(worst, Math.abs(at.x), Math.abs(at.y));
    smallest = Math.min(smallest, lengthOnScreen(director.camera, body));
  }
  assert.ok(worst < 0.5, `as far as ${worst.toFixed(2)} from the middle`);
  // Trailing behind it on springs alone, the camera lets it shrink to a speck of 2 px.
  assert.ok(smallest > 8, `${smallest.toFixed(0)} px long`);
});

test("the following wallpaper keeps the fly the same size for minutes on end", () => {
  const director = new CameraDirector(world, 16 / 9, picnic.camera);
  director.startWallpaper();
  const body = fakeBody(world, -8, -8, 0.6);
  settle(director, body, 8);
  const first = lengthOnScreen(director.camera, body);
  for (let minute = 0; minute < 3; minute++) {
    settle(director, body, 20);
    const length = lengthOnScreen(director.camera, body);
    assert.ok(Math.abs(length - first) < first * 0.05, `${first.toFixed(0)} px, then ${length.toFixed(0)} px`);
  }
});

test("the wallpaper's round of shots never leaves the fly for the whole table", () => {
  for (const style of ["calm", "lively"] as const) {
    const director = new CameraDirector(world, 16 / 9, picnic.camera);
    director.wallpaperStyle = style;
    director.startWallpaper();
    const body = fakeBody(world, -8, -8, 0.6);
    for (let t = 0; t < 240; t += 1 / 30) {
      director.update(body, 1 / 30);
      assert.equal(director.shot.around, "fly", `${style} at ${t.toFixed(0)} s`);
    }
    assert.ok(director.shotChanges >= WALLPAPER.length);
  }
});

test("the field of view is the TV's at 16:9 and wider, and opens up on a narrower screen; the whole table keeps its width", () => {
  assert.equal(fieldOfView(30, 16 / 9), 30);
  assert.equal(fieldOfView(30, 21 / 9), 30, "wider: the same height, more to the sides");
  let last = 30;
  for (const aspect of [1.6, 4 / 3, 1, 3 / 4, 9 / 19.5]) {
    const fov = fieldOfView(30, aspect);
    assert.ok(fov > last, `${aspect.toFixed(2)}: ${fov.toFixed(1)}°`);
    last = fov;
  }
  // Keeping the width: the horizontal field is the TV's.
  const across = (fov: number, aspect: number) => Math.atan(Math.tan((fov * Math.PI) / 360) * aspect);
  assert.ok(Math.abs(across(fieldOfView(40, 0.5, 1), 0.5) - across(40, 16 / 9)) < 1e-9);
});

test("the Shelf leaves the live orbit and its calibrated framing alone while the fly walks", () => {
  for (const frame of [
    frameFor(393, 659, undefined, true), frameFor(1280, 720), frameFor(1376, 1032, undefined, true),
  ]) {
    const { width, height } = frame.design;
    const { bench, tray } = playRig(frame);
    for (const depth of [1, 2, 3]) {
      const body = fakeBody(world, -8, -8, 0.6);
      const director = new CameraDirector(world, frame.aspect, picnic.camera);
      director.layoutDepth(frame, tray.bounds.y, bench);
      director.turnBy(0.85, 0.25);
      director.setDepth(depth);
      director.update(body, 1 / 60);
      const { camera, framing, yaw, pitch, reach, duPerMm } = director;
      const eye = camera.position.clone();
      const view = camera.quaternion.clone();
      const projection = camera.projectionMatrix.clone();
      // A menu has no live window. The player leaves the Fader alone.
      body.velocity.x = 4;
      for (let i = 0; i < 60; i++) {
        body.position.x += body.velocity.x / 60;
        body.yaw += 0.08;
        framing.begin(width, height, frame.safe);
        director.frameFor(width, height);
        director.update(body, 1 / 60);
        assert.ok(view.angleTo(camera.quaternion) < 1e-6);
        assert.ok(projection.equals(camera.projectionMatrix));
        assert.ok(director.duPerMm > 0);
        if (depth >= 2) assert.ok(Math.abs(director.duPerMm - duPerMm) < 1e-6);
      }
      assert.ok(camera.position.x > eye.x + 1);
      assert.deepEqual([director.yaw, director.pitch, director.reach], [yaw, pitch, reach]);
    }
  }
});

test("Watch eases out of the bench framing and back to Fly or Inside", () => {
  const frame = frameFor(1376, 1032, undefined, true);
  const { bench, tray } = playRig(frame);
  const body = fakeBody(world, -8, -8, 0.6);
  for (const depth of [2, 3]) {
    const director = new CameraDirector(world, frame.aspect, picnic.camera);
    director.layoutDepth(frame, tray.bounds.y, bench);
    director.setDepth(depth);
    director.update(body, 1 / 60);
    const { camera, reach } = director;
    const centre = () => project(camera, middleOf(body));
    const handoff = () => {
      for (let i = 0; i < 30; i++) {
        const at = centre(), size = director.duPerMm;
        director.update(body, 1 / 60);
        assert.ok(at.distanceTo(centre()) < 0.08, "the fly moves without a cut");
        assert.ok(Math.abs(director.duPerMm / size - 1) < 0.12, "the lens follows the handoff");
      }
    };
    director.startWallpaper();
    handoff();
    assert.ok(!camera.view?.enabled);
    assert.equal(camera.zoom, 1);
    settle(director, body, 10);
    director.stopWallpaper();
    handoff();
    settle(director, body, 5);
    assert.ok(Math.abs(centre().x + 0.4) < 1e-5);
    assert.ok(Math.abs(director.currentDistance - reach) < 1e-5);
  }
});

test("Reduce Motion keeps Watch still until the player wakes the camera", (t) => {
  const original = uiPreferences.reduceMotion;
  t.after(() => { uiPreferences.reduceMotion = original; });
  uiPreferences.reduceMotion = true;
  const body = fakeBody(world, -8, -8, 0.6);
  const director = new CameraDirector(world, TV_FRAME.aspect, picnic.camera);
  director.layoutDepth(TV_FRAME, 353, false);
  director.setDepth(3);
  director.turnBy(-0.7, 0.3);
  director.update(body, 1 / 60);
  const { camera, pitch, reach } = director;
  director.wallpaperStyle = "lively";
  director.startWallpaper();
  director.update(body, 1 / 60);
  assert.equal(director.shot, picnic.camera.whole);
  assert.equal(camera.zoom, 1);
  assert.ok(!camera.view?.enabled);
  const still = camera.matrixWorld.clone();
  body.position.x += 12;
  body.yaw += 1;
  settle(director, body, 16, 1 / 30);
  assert.ok(camera.matrixWorld.equals(still));
  assert.equal(director.shotChanges, 0);
  director.stopWallpaper();
  director.update(body, 1 / 60);
  assert.equal(director.currentDistance, reach);
  assert.equal(director.pitch, pitch);
  assert.ok(Math.abs(camera.position.distanceTo(middleOf(body)) - reach) < 1e-6);
  assert.ok(camera.view?.enabled);
});

/** The restaurant, filmed as a room: the whole of it from about a corner. */
const room = new World(RESTAURANT);
const ROOM_CAMERA: SceneCamera = { whole: { around: "table", distance: 3000, height: 1300, side: 0.6, low: 0, fov: 50, settle: 1.6 }, vista: { x: 0, z: 1 } };

test("in the restaurant every screensaver shot keeps the camera out of everything, with the fly in the picture", () => {
  const { x, z, yaw, y } = RESTAURANT.start;
  const body = fakeBody(room, x, z, yaw, y!);
  const director = new CameraDirector(room, 16 / 9, ROOM_CAMERA);
  const check = (what: string) => {
    settle(director, body, 6);
    const eye = director.camera.position;
    assert.ok(room.solidAt(eye.x, eye.y, eye.z) < 0 && eye.y >= room.heightAt(eye.x, eye.z, eye.y) + 0.5, `${what}: inside something`);
    const at = project(director.camera, { x, y: body.position.y + 0.75, z });
    assert.ok(Math.abs(at.x) < 1 && Math.abs(at.y) < 1 && at.z < 1, `${what}: the fly is out of the picture`);
  };
  director.wallpaperStyle = "calm";
  director.startWallpaper();
  for (let i = 0; i < 5; i++) {
    check(`wallpaper shot ${i}`);
    director.startWallpaper();
  }
});

test("Inside sees over the lab notebook to the fly's face and the bench beneath it", () => {
  const scene = createLab();
  const frame = frameFor(1920, 1080);
  const { tray, bench } = playRig(frame);
  const director = new CameraDirector(scene, frame.aspect, lab.camera);
  director.layoutDepth(frame, tray.bounds.y, bench);
  // A landing just off the right page. The line to the middle already
  // clears the paper, even when it hides the lower half of the fly.
  const body = fakeBody(scene, 338.43946, 206.26699, -2.137);
  director.setDepth(3);
  director.lookFrom(-1.693);
  director.update(body, 1 / 60);
  const eye = director.camera.position;
  const hit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), solid: -1, t: 0 };
  const face = new THREE.Vector3(Math.sin(body.yaw) * HEAD_AHEAD, BODY_LOW, Math.cos(body.yaw) * HEAD_AHEAD)
    .multiplyScalar(FLY_LENGTH).add(body.position);
  for (const target of [face, body.position]) {
    const ray = new THREE.Vector3().subVectors(target, eye);
    const distance = ray.length();
    assert.equal(scene.raycast(eye, ray.normalize(), hit, distance - 1e-6), null, "the page is in the way");
  }
  assert.ok(Math.abs(eye.distanceTo(middleOf(body)) - director.reach) < 1e-6);
  assert.ok(Math.abs(Math.atan2(eye.x - body.position.x, eye.z - body.position.z) - director.yaw) < 1e-6);

  // Cross the lip in small strides. The camera mustn't dive into the fly
  // or flip overhead just as it steps onto the paper.
  body.velocity.x = -5.4;
  const before = new THREE.Quaternion();
  for (let i = 0; i < 30; i++) {
    before.copy(director.camera.quaternion);
    body.position.x += body.velocity.x / 60;
    body.position.y = scene.heightAt(body.position.x, body.position.z);
    director.update(body, 1 / 60);
    assert.ok(eye.distanceTo(middleOf(body)) > FLY_LENGTH);
    assert.ok(before.angleTo(director.camera.quaternion) < 0.2);
  }
  assert.ok(body.position.y > 0);
  assert.ok(Math.abs(director.camera.matrixWorld.elements[9] - Math.sin(director.pitch)) < 1e-6);
});

test("Inside keeps a wall outside the macro camera's near plane", () => {
  const scene = new World({
    ...PICNIC,
    solids: [{ name: "wall", footprint: { kind: "box", x: 0, z: 5, hx: 10, hz: 1, angle: 0 }, top: { kind: "flat", y: 15 } }],
  });
  const body = fakeBody(scene, 0, 0, 0);
  const director = new CameraDirector(scene, 16 / 9, picnic.camera);
  director.setView("close");
  director.lookFrom(0);
  for (let i = 0; i < 60; i++) director.update(body, 1 / 60, true);
  const eye = director.camera.position;
  assert.ok(eye.z > director.camera.near && eye.z + director.camera.near < 4, `eye at z=${eye.z}`);
  assert.ok(Math.abs(project(director.camera, middleOf(body)).x) < 0.01);
});
