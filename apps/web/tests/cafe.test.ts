import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { Contacts, FlyBody } from "@fly/body";
import { CAFE, CAFE_CUP, CAFE_DROPS, CAFE_GLASS, CAFE_PACKET, CAFE_SAUCER, CAFE_SUGAR, PATCH_RECOVERY, Pantry, World } from "@fly/world";
import { CameraDirector } from "../src/camera.ts";
import { cafe } from "../src/places/cafe/index.ts";
import type { Around, Felt } from "../src/places/types.ts";
import { disposeAll } from "../src/scene/build.ts";
import { Daylight } from "../src/scene/light.ts";
import { WeatherNow } from "../src/scene/weather.ts";

const felt = (): Felt => ({ air: { x: 0, y: 0, z: 0 }, contacts: new Contacts(), looming: [] });
function surroundings(): Around {
  const world = new World(CAFE);
  return {
    fly: new FlyBody(world, CAFE.start).position, airborne: false, world,
    pantry: new Pantry(world, CAFE.patches), weather: new WeatherNow(),
    quiet: false, felt: felt(), company: [], shared: null,
  };
}

test("the café's drink surfaces, saucer, packet, spills and handle meet the drawing", () => {
  const set = cafe.buildSet();
  const world = new World(cafe.place);
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  function drawn(x: number, z: number, from = 150) {
    ray.set(new THREE.Vector3(x, from, z), down);
    const hit = ray.intersectObject(set.group, true)[0];
    assert.ok(hit);
    return hit.point.y;
  }
  for (const solid of [CAFE_CUP, CAFE_GLASS, CAFE_SAUCER]) {
    const { x, z, r } = solid.footprint;
    for (const at of [0, solid.top.inner, solid.top.lip]) {
      const px = x + r * at;
      assert.ok(Math.abs(drawn(px, z) - world.heightAt(px, z)) < 0.12);
    }
  }
  for (const { x, z } of [CAFE_PACKET.footprint, CAFE.start]) {
    assert.ok(Math.abs(drawn(x, z) - world.heightAt(x, z)) < 0.18);
  }
  const cup = CAFE_CUP.footprint;
  for (const from of [33, 80]) {
    const x = cup.x - 40;
    assert.ok(Math.abs(drawn(x, cup.z, from) - world.heightAt(x, cup.z, from)) < 0.1);
  }
  for (const p of CAFE_DROPS) {
    const y = drawn(p.x + 0.02, p.z);
    assert.ok(y > 0 && y < 0.5);
  }
  const sugar = set.group.children.find((mesh) => mesh instanceof THREE.InstancedMesh);
  assert.ok(sugar instanceof THREE.InstancedMesh);
  const matrix = new THREE.Matrix4();
  const point = new THREE.Vector3();
  const counts = new Set<number>();
  for (let i = 0; i < sugar.count; i++) {
    sugar.getMatrixAt(i, matrix);
    point.setFromMatrixPosition(matrix);
    const site = CAFE_SUGAR.findIndex(({ x, z, r }) => Math.hypot(x - point.x, z - point.z) <= r);
    assert.ok(site >= 0 && point.y < 0.5);
    counts.add(site);
  }
  assert.equal(counts.size, CAFE_SUGAR.length);
  disposeAll(set.group);
});

test("the shopfront and the marble seen by the fly share one night crossing", () => {
  const light = new Daylight("night", cafe.palettes, cafe.open);
  const camera = new THREE.PerspectiveCamera();
  const weather = new WeatherNow();
  const backdrop = cafe.buildBackdrop(light);
  const set = cafe.buildSet();
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 1, CAFE.start.z), new THREE.Vector3(0, -1, 0));
  const hit = ray.intersectObjects(set.seen)[0];
  assert.ok(hit && hit.point.y === 0);
  const marble = (hit.object as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material;
  const pane = (backdrop.scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material;
  const step = (time: number) => {
    backdrop.update(time, camera, light, weather);
    set.update(time, light, weather, camera);
    const beam = marble.uniforms.uBeam.value as THREE.Vector3;
    assert.deepEqual(beam, pane.uniforms.uBeam.value);
    return beam;
  };
  assert.equal(step(0).y, 0);
  assert.ok(step(5).x < -100 && step(5).y > 0.9);
  assert.ok(step(6).x > 100 && step(6).y > 0.9);
  assert.equal(step(9).y, 0);
  weather.choose("heavyRain", true);
  light.set("noon");
  light.update(4, weather);
  assert.equal(step(5.5).y, 0);
  assert.equal(pane.uniforms.uRain.value, weather.rain);
  assert.ok(pane.uniforms.uRain.value > 0);
  disposeAll(backdrop.scene);
  disposeAll(set.group);
});

test("every spill follows its own bites and recovery, even with other food on the table", () => {
  const set = cafe.buildSet();
  const around = surroundings();
  const { pantry } = around;
  pantry.drop("berry", 0, 0);
  const grains = set.group.children.find((mesh) => mesh instanceof THREE.InstancedMesh);
  assert.ok(grains instanceof THREE.InstancedMesh && grains.material instanceof THREE.ShaderMaterial);
  const amounts = grains.material.uniforms.uFood.value as Float32Array;
  const sites = [...CAFE_SUGAR, ...CAFE_DROPS];
  for (let i = 0; i < sites.length; i++) {
    const { x, z } = sites[i];
    const food = pantry.touching(x, 0, z, 0);
    assert.ok(food);
    assert.equal(pantry.eat(food, 1, 4), 1);
    assert.equal(pantry.touching(x, 0, z, 0), null);
    set.live!(1 / 30, around);
    assert.deepEqual([...amounts], sites.map((_, j) => i === j ? 0 : 1));
    pantry.update(PATCH_RECOVERY / 2);
    set.live!(1 / 30, around);
    assert.equal(amounts[i], 0.5);
    pantry.update(PATCH_RECOVERY / 2);
  }
  disposeAll(set.group);
});

test("a solo draft starts only after a spell of quiet", () => {
  const set = cafe.buildSet();
  const base = surroundings();
  for (let i = 0; i < 120; i++) set.live!(1, base);
  assert.deepEqual(base.felt.air, { x: 0, y: 0, z: 0 });
  const quiet = { ...base, quiet: true };
  for (let i = 0; i < 90; i++) set.live!(1, quiet);
  assert.ok(quiet.felt.air.z < 0 && quiet.felt.air.y < 0);
  disposeAll(set.group);
});

test("shared ventilation waits for the room, reaches companions and dies away", () => {
  const set = cafe.buildSet();
  const base = surroundings();
  const around = { ...base, quiet: true, shared: { anchor: base.fly, ownSky: false, others: [] } };
  for (let i = 0; i < 120; i++) set.live!(1, around);
  assert.deepEqual(around.felt.air, { x: 0, y: 0, z: 0 });
  set.happen!("ventilation", () => 0);
  set.live!(1, around);
  const other = felt();
  set.feel!(1, around.fly, other);
  assert.deepEqual(other.air, around.felt.air);
  assert.ok(other.air.z < 0 && other.air.y < 0);
  for (let i = 0; i < 130; i++) set.live!(1, around);
  const after = felt();
  set.feel!(1, around.fly, after);
  assert.deepEqual(after.air, { x: 0, y: 0, z: 0 });
  disposeAll(set.group);
});

test("the café fits its full disc on a TV and a phone and keeps five frozen draws", () => {
  assert.equal(cafe.id, "restaurant");
  assert.equal(cafe.place, CAFE);
  const world = new World(cafe.place);
  const body = new FlyBody(world, CAFE.start);
  for (const aspect of [16 / 9, 9 / 16]) {
    for (const wallpaper of [false, true]) {
      const director = new CameraDirector(world, aspect, cafe.camera);
      if (wallpaper) {
        director.wallpaperStyle = "whole";
        director.startWallpaper();
      } else director.setDepth(1);
      for (let i = 0; i < 300; i++) director.update(body, 1 / 30);
      for (let i = 0; i < 64; i++) {
        const angle = Math.PI * 2 * i / 64;
        for (const y of [0, -29]) {
          const p = new THREE.Vector3(330 * Math.cos(angle), y, 330 * Math.sin(angle)).project(director.camera);
          assert.ok(Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && Math.abs(p.z) < 1);
        }
      }
    }
  }
  const set = cafe.buildSet();
  const backdrop = cafe.buildBackdrop(new Daylight("morning", cafe.palettes));
  let faces = 0;
  let seen = 0;
  let calls = 0;
  for (const node of [set.group, backdrop.scene]) {
    node.traverse((mesh) => {
      if (!(mesh instanceof THREE.Mesh)) return;
      assert.equal(mesh.matrixAutoUpdate, false);
      assert.equal(mesh.matrixWorldAutoUpdate, false);
      for (const attr of ["position", "normal"]) assert.ok(mesh.geometry.getAttribute(attr).array.every(Number.isFinite));
      const triangles = (mesh.geometry.index?.count ?? mesh.geometry.getAttribute("position").count) / 3 * (mesh instanceof THREE.InstancedMesh ? mesh.count : 1);
      faces += triangles;
      if (set.seen.includes(mesh)) seen += triangles;
      calls++;
    });
    disposeAll(node);
  }
  assert.ok(calls <= 5);
  assert.ok(faces < 18_000);
  assert.ok(set.seen.length <= 3 && seen < 12_000);
});
