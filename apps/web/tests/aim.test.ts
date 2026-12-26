import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createPicnic } from "@fly/world";
import type { RayHit } from "@fly/world";
import { CameraDirector } from "../src/camera.ts";
import { TV_FRAME, frameFor } from "../src/display.ts";
import { picnic } from "../src/places/picnic/index.ts";
import { FLY_REACH, aimAt } from "../src/tools/aim.ts";
import { fakeBody, middleOf, project } from "./camera-probe.ts";
import { playRig } from "./shell-rig.ts";

const world = createPicnic();
const hit = (): RayHit => ({ point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 }, solid: -1, t: 0 });

/** A camera low beside a fly, as Follow has it, and the ray through a point on its picture (-1 to 1, y up). */
function look(fly: { x: number; y: number; z: number }) {
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.5, 4000);
  camera.position.set(fly.x + 11, fly.y + 1.6, fly.z);
  camera.lookAt(fly.x, fly.y + 0.75, fly.z);
  camera.updateMatrixWorld();
  const ray = new THREE.Raycaster();
  return (x: number, y: number) => {
    ray.setFromCamera(new THREE.Vector2(x, y), camera);
    return { origin: ray.ray.origin, dir: ray.ray.direction, at: (p: THREE.Vector3Like) => new THREE.Vector3(p.x, p.y, p.z).project(camera) };
  };
}

test("a pointer on the fly points at the fly, not at the table the ray would reach behind it", () => {
  const fly = { x: -8, y: world.heightAt(-8, -8), z: -8 };
  const through = look(fly);
  const middle = through(0, 0).at({ x: fly.x, y: fly.y + 0.75, z: fly.z });
  const r = through(middle.x, middle.y);
  const plain = world.raycast(r.origin, r.dir, hit());
  assert.ok(plain && Math.hypot(plain.point.x - fly.x, plain.point.z - fly.z) > 3, "the bare ray lands well behind it");
  const aimed = aimAt(world, r.origin, r.dir, fly, hit())!;
  assert.ok(Math.hypot(aimed.point.x - fly.x, aimed.point.z - fly.z) < 1e-9, "on the fly");
  assert.equal(aimed.point.y, fly.y, "on what it stands on");
});

test("a pointer beside the fly, or anywhere else, is on whatever is there", () => {
  const fly = { x: -8, y: world.heightAt(-8, -8), z: -8 };
  const through = look(fly);
  const r = through(0.5, -0.6);
  const plain = world.raycast(r.origin, r.dir, hit())!;
  const aimed = aimAt(world, r.origin, r.dir, fly, hit())!;
  assert.deepEqual(aimed.point, plain.point);
  assert.ok(Math.hypot(aimed.point.x - fly.x, aimed.point.z - fly.z) > FLY_REACH);
  const sky = through(0, 0.95);
  assert.equal(aimAt(world, sky.origin, sky.dir, fly, hit()), null, "the air over the table's edge is nothing");
});

test("aim still lands on the fly above the Tray after resizing and turning a phone", () => {
  const body = fakeBody(world, -8, -8, 0);
  const director = new CameraDirector(world, TV_FRAME.aspect, picnic.camera);
  const ray = new THREE.Raycaster();
  const safe = { top: 0, right: 59, bottom: 21, left: 59 };
  const portrait = frameFor(393, 852, { top: 59, right: 0, bottom: 34, left: 0 }, true);
  for (const frame of [TV_FRAME, frameFor(852, 393, safe), portrait, frameFor(852, 393, safe, true), portrait]) {
    const { tray, fader, bench } = playRig(frame);
    director.setAspect(frame.aspect);
    director.layoutDepth(frame, tray.bounds.y, bench);
    for (const depth of [2, 2.5, 3]) {
      director.setDepth(depth);
      director.update(body, 1 / 60);
      const centre = project(director.camera, middleOf(body));
      const x = (1 + centre.x) * frame.design.width / 2;
      const y = (1 - centre.y) * frame.design.height / 2;
      assert.ok(x > frame.safe.left && x < fader.leftEdge);
      assert.ok(y > frame.safe.top && y < tray.bounds.y);
      assert.ok(!fader.hit(x, y));
      ray.setFromCamera(new THREE.Vector2(centre.x, centre.y), director.camera);
      const aimed = aimAt(world, ray.ray.origin, ray.ray.direction, body.position, hit());
      assert.ok(aimed && new THREE.Vector3().copy(aimed.point).distanceTo(body.position) < 1e-8);
    }
  }
});
