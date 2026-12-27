import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { uiPreferences } from "@fly/ui";
import { FLY_DISTANCE, INSIDE_DISTANCE } from "../src/depth.ts";
import { EYE_LAYER } from "../src/eyes/eyes.ts";
import { lab } from "../src/places/lab/index.ts";
import { Daylight } from "../src/scene/light.ts";
import { DustMotes } from "../src/scene/motes.ts";

const day = new Daylight("noon", lab.palettes);
const night = new Daylight("night", lab.palettes);
const fly = new THREE.Vector3(12, 0.75, 28);
const still = Object.freeze({ x: 0, y: 0, z: 0 });
const puff = Object.freeze({ x: 500, y: 0, z: 0 });

function cloud() {
  const dust = new DustMotes(new THREE.Group());
  dust.update(0, fly, still, false, FLY_DISTANCE, day);
  return dust;
}

function position(dust: DustMotes, i: number) {
  return new THREE.Vector3().fromArray(dust.mesh.instanceMatrix.array, i * 16 + 12);
}

test("one player-only dust draw at Fly and Inside fades on the way to Place and stops when disabled", () => {
  const dust = cloud();
  const { mesh } = dust;
  assert.equal(mesh.parent!.children.length, 1);
  assert.ok(mesh.isInstancedMesh && mesh.visible);
  assert.equal(mesh.count, 28);
  assert.equal(mesh.layers.isEnabled(EYE_LAYER), false);
  const light = mesh.material.uniforms.uLight.value as THREE.Color;
  const close = light.r;
  assert.ok(close > 0);
  dust.update(0, fly, still, false, INSIDE_DISTANCE, day);
  assert.equal(light.r, close);
  dust.update(0, fly, still, false, 2 * FLY_DISTANCE, day);
  assert.ok(light.r > 0 && light.r < close);
  const version = mesh.instanceMatrix.version;
  dust.update(0.1, fly, puff, true, lab.camera.whole.distance, day);
  assert.equal(mesh.visible, false);
  dust.enabled = false;
  dust.update(0.1, fly, puff, true, FLY_DISTANCE, day);
  assert.equal(mesh.visible, false);
  assert.equal(mesh.instanceMatrix.version, version);
});

test("the desk lamp catches dust in its beam after dark", () => {
  const dust = cloud();
  const lamp = new THREE.SpotLight("#ffdaab", 0, 0, 0.72, 0.84);
  lamp.position.set(12, 250, 28);
  lamp.target.position.copy(fly);
  dust.update(0, fly, still, false, FLY_DISTANCE, night, lamp);
  assert.equal(dust.mesh.visible, false);
  lamp.intensity = 196_000;
  dust.update(0, fly, still, false, FLY_DISTANCE, night, lamp);
  assert.equal(dust.mesh.visible, true);
  const tint = dust.mesh.material.uniforms.uLight.value as THREE.Color;
  assert.ok(tint.r > tint.g && tint.g > tint.b);
  dust.update(0, { x: 400, y: 1, z: 28 }, still, false, FLY_DISTANCE, night, lamp);
  assert.equal(dust.mesh.visible, false);
});

test("a puff carries motes downwind, curling opposite sides of the stream in opposite directions", () => {
  const calm = cloud(), blown = cloud();
  for (const dust of [calm, blown]) {
    const m = dust.mesh.instanceMatrix.array;
    m.set([0, 2, 0], 12);
    m.set([0, -2, 0], 28);
    for (let i = 0; i < 12; i++) dust.update(1 / 60, fly, dust === blown ? puff : still, false, FLY_DISTANCE, day);
  }
  const upper = position(blown, 0).sub(position(calm, 0));
  const lower = position(blown, 1).sub(position(calm, 1));
  assert.ok(upper.x > 0.5 && lower.x > 0.5);
  assert.ok(upper.z > 0.05 && lower.z < -0.05);
});

test("a leap pushes only nearby dust outward and down, then the disturbance dies away", () => {
  const calm = cloud(), jumped = cloud();
  for (const dust of [calm, jumped]) {
    const m = dust.mesh.instanceMatrix.array;
    m.set([2, 1, 0], 12);
    m.set([7, 1, 0], 28);
    dust.update(1 / 60, fly, still, dust === jumped, FLY_DISTANCE, day);
  }
  const delta = position(jumped, 0).sub(position(calm, 0));
  assert.ok(delta.x > 0 && delta.y < 0 && delta.z > 0);
  assert.deepEqual(position(jumped, 1), position(calm, 1));
  for (const dust of [calm, jumped]) for (let i = 0; i < 60; i++) dust.update(1 / 60, fly, still, false, FLY_DISTANCE, day);
  const later = position(jumped, 0).sub(position(calm, 0));
  for (const dust of [calm, jumped]) dust.update(1 / 60, fly, still, false, FLY_DISTANCE, day);
  assert.ok(position(jumped, 0).sub(position(calm, 0)).distanceTo(later) < 0.001);
});

test("Reduce Motion keeps only a slow drift, even through a puff and a leap", (t) => {
  const previous = uiPreferences.reduceMotion;
  t.after(() => { uiPreferences.reduceMotion = previous; });
  uiPreferences.reduceMotion = true;
  const calm = cloud(), blown = cloud();
  const before = position(calm, 0);
  for (let i = 0; i < 60; i++) {
    calm.update(1 / 60, fly, still, false, FLY_DISTANCE, day);
    blown.update(1 / 60, fly, puff, i === 0, FLY_DISTANCE, day);
  }
  assert.deepEqual(blown.mesh.instanceMatrix.array, calm.mesh.instanceMatrix.array);
  assert.ok(position(calm, 0).distanceTo(before) < 0.04);
});

test("the cloud stays bounded, recentres on arrival and releases all three GPU resources", () => {
  const dust = cloud();
  const { mesh } = dust;
  const start = mesh.instanceMatrix.array.slice();
  const at = new THREE.Vector3();
  const wind = { x: 1200, y: -200, z: 500 };
  for (let frame = 0; frame < 300; frame++) {
    at.set(frame * 3, frame * 4, -frame);
    dust.update(1 / 30, at, wind, frame === 0, FLY_DISTANCE, day);
    for (let i = 0; i < mesh.count; i++) {
      const p = position(dust, i);
      assert.ok(Math.max(Math.abs(p.x), Math.abs(p.z)) <= 9 && Math.abs(p.y) <= 5);
      const radius = mesh.instanceMatrix.array[i * 16];
      assert.ok(radius >= 0.04 && radius <= 0.11);
    }
  }
  dust.clear();
  assert.equal(mesh.visible, false);
  dust.update(0, at, still, false, FLY_DISTANCE, day);
  assert.deepEqual(mesh.position, at);
  assert.deepEqual(mesh.instanceMatrix.array, start);
  let disposed = 0;
  mesh.addEventListener("dispose", () => disposed++);
  mesh.geometry.addEventListener("dispose", () => disposed++);
  mesh.material.addEventListener("dispose", () => disposed++);
  dust.dispose();
  assert.equal(mesh.parent, null);
  assert.equal(disposed, 3);
});
