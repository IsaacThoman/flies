import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { J, LEG_SEGMENTS, WING_COPIES } from "@fly/fly";
import { uiPreferences } from "@fly/ui";
import { PICNIC, Pantry, World } from "@fly/world";
import type { Food, FoodKind } from "@fly/world";
import { EYE_LAYER } from "../src/eyes/eyes.ts";
import { Footprints } from "../src/scene/prints.ts";
import { ClingingSpecks } from "../src/scene/specks.ts";
import { Hands } from "../src/tools/hands.ts";
import { walker } from "./walker.ts";

const DT = 1 / 60;

function table(x = 0, z = 0) {
  const world = new World(PICNIC);
  const pantry = new Pantry(world);
  const hands = new Hands(world);
  const fly = walker(world, x, z, 0);
  const { model, pose } = fly;
  const specks = new ClingingSpecks(new THREE.Group());
  const { mesh } = specks;
  const prints = new Footprints(new THREE.Group(), specks);
  function run(frames: number, mouth: Food | null = null, takeoff = false) {
    for (let i = 0; i < frames; i++) {
      fly.step(DT);
      prints.update(model, !pose.airborne, DT, world, pantry, model.rig.time);
      specks.update(DT, model, world, hands, mouth, takeoff && i === 0);
      hands.clearEvents();
    }
  }
  function drop(kind: FoodKind, dx = 0, dy = 0) {
    hands.events.landed = kind;
    hands.landedAt.x = fly.at.x + dx;
    hands.landedAt.y = world.heightAt(fly.at.x, fly.at.z) + dy;
    hands.landedAt.z = fly.at.z;
    run(1);
  }
  const position = (i: number) => new THREE.Vector3().fromArray(mesh.instanceMatrix.array, i * 16 + 12);
  // Undo both transforms. A point fixed on the cuticle stays put in its own joint.
  function local(i: number, joint: number, wing = false) {
    const m = wing ? model.rig.wings : model.rig.joints;
    const j = joint * 12;
    const frame = new THREE.Matrix4().set(
      m[j], m[j + 1], m[j + 2], m[j + 3],
      m[j + 4], m[j + 5], m[j + 6], m[j + 7],
      m[j + 8], m[j + 9], m[j + 10], m[j + 11], 0, 0, 0, 1);
    model.object.updateWorldMatrix(true, false);
    return position(i).applyMatrix4(frame.premultiply(model.object.matrixWorld).invert());
  }
  return { fly, pantry, hands, specks, mesh, run, drop, position, local };
}

test("walking through loose sugar or Bitter picks up crumbs at the planted tarsi without consuming grains", () => {
  for (const kind of ["sugar", "laced"] as const) {
    const { fly, pantry, mesh, run, local } = table(0, -3);
    const pile = pantry.drop(kind, 0.3, 0);
    const before = structuredClone(pile);
    fly.pose.speed = 1;
    run(130);
    assert.equal(mesh.count, 2);
    assert.deepEqual(pile, before);
    const color = new THREE.Color();
    mesh.getColorAt(0, color);
    assert.ok(kind === "sugar" ? color.b > 0.7 : color.r > 2 * color.g && color.g > color.b);
    const front = J.leg + 4, rear = J.leg + 4 * LEG_SEGMENTS + 4;
    const a = local(0, front), b = local(1, rear);
    for (const p of [a, b]) assert.ok(p.x > 0 && p.x < 0.09 && Math.hypot(p.y, p.z) < 0.015);
    fly.pose.turn = 2;
    run(18);
    assert.ok(local(0, front).distanceTo(a) < 1e-6);
    assert.ok(local(1, rear).distanceTo(b) < 1e-6);
    fly.pose.turn = fly.pose.speed = 0;
    fly.pose.groom = 1;
    run(120);
    assert.equal(mesh.count, 1);
    assert.ok(local(0, rear).distanceTo(b) < 1e-6, "the hind foot waits its turn");
    run(300);
    assert.equal(mesh.count, 0);
  }
});

test("a long taste leaves one crumb on the moving mouthparts and grooming clears it", () => {
  const { fly, pantry, mesh, run, local } = table();
  const food = pantry.drop("sugar", 0, 1.2);
  fly.pose.feed = 1;
  run(120, food);
  assert.equal(mesh.count, 1);
  const pad = local(0, J.labellum);
  assert.ok(pad.x > 0 && pad.x < 0.04 && Math.abs(pad.z) < 0.04);
  fly.pose.feed = 0;
  run(30);
  assert.ok(local(0, J.labellum).distanceTo(pad) < 1e-6);
  fly.pose.groom = 1;
  run(60);
  assert.equal(mesh.count, 0);
});

test("nearby drops dust the head, back and wings in one bounded player-only draw", () => {
  const { fly, specks, mesh, drop, run, local, position, pantry } = table();
  assert.equal(mesh.visible, false);
  assert.equal(mesh.count, 0);
  drop("sugar", 2.6);
  drop("laced", 0, 3);
  drop("honey");
  assert.equal(mesh.count, 0);
  drop("sugar", 2.4);
  assert.ok(mesh.visible && mesh.isInstancedMesh);
  assert.equal(mesh.instanceMatrix.count, 16);
  assert.equal(mesh.parent!.children.length, 1);
  assert.equal(mesh.layers.isEnabled(EYE_LAYER), false);
  assert.equal(mesh.count, 3);
  const wing = position(2).x > 0 ? 0 : WING_COPIES;
  const head = local(0, J.head), back = local(1, J.thorax), blade = local(2, wing, true);
  assert.ok(head.y > 0.09 && head.z > 0.08 && back.y > 0.17);
  assert.ok(blade.x > 0.25 && blade.x < 0.6 && Math.abs(blade.z) < 0.01);
  fly.pose.turn = 1;
  fly.pose.wings = 0.7;
  run(45);
  assert.ok(local(0, J.head).distanceTo(head) < 1e-6);
  assert.ok(local(1, J.thorax).distanceTo(back) < 1e-6);
  assert.ok(local(2, wing, true).distanceTo(blade) < 1e-6);
  for (let i = 0; i < 15; i++) drop("laced");
  const food = pantry.drop("laced", 0, 0);
  for (let leg = 0; leg < 6; leg++) {
    run(30);
    specks.step(leg, food);
    run(1);
  }
  assert.equal(mesh.count, 5);
  assert.equal(mesh.layers.isEnabled(EYE_LAYER), false);
});

test("the head clears first, then the folded wing and back one at a time, without arcs under Reduce Motion", t => {
  const previous = uiPreferences.reduceMotion;
  t.after(() => { uiPreferences.reduceMotion = previous; });
  uiPreferences.reduceMotion = true;
  const { fly, mesh, run, drop, position } = table();
  drop("laced");
  const tint = new THREE.Color();
  mesh.getColorAt(0, tint);
  assert.ok(tint.r > 2 * tint.g && tint.g > tint.b);
  fly.pose.groom = 1;
  run(20);
  assert.equal(mesh.count, 3);
  run(20);
  assert.equal(mesh.count, 2);
  assert.ok(position(0).z < 0 && position(1).z < 0.5, "only the wing and thorax remain");
  run(230);
  assert.equal(mesh.count, 2);
  run(30);
  assert.equal(mesh.count, 1);
  run(45);
  assert.equal(mesh.count, 0);
  assert.equal(mesh.visible, false);
});

test("takeoff and strong air flick specks away from the fly and gravity brings them down onto the support", () => {
  for (const takeoff of [true, false]) {
    // The jar is 42 mm above the table. Waiting to reach y = 0 would leave the specks aloft too long.
    const { fly, hands, mesh, run, drop, position } = table(181, -83);
    drop("sugar");
    hands.air.x = 900;
    run(30);
    assert.equal(mesh.count, 3);
    const start = position(0);
    if (!takeoff) hands.air.z = 200;
    run(1, null, takeoff);
    assert.equal(mesh.count, 3);
    assert.ok(position(0).y > start.y + 0.1);
    fly.at.x += 10;
    run(3);
    assert.ok(position(0).distanceTo(start) < 3, "no longer follows the fly");
    run(10);
    assert.equal(mesh.count, 0);
    assert.equal(mesh.visible, false);
  }
});

test("clear drops attached and airborne specks, and dispose frees all three GPU resources", () => {
  const { specks, mesh, run, drop } = table();
  drop("sugar");
  run(1, null, true);
  drop("laced");
  assert.ok(mesh.count > 3);
  specks.clear();
  run(2);
  assert.equal(mesh.count, 0);
  assert.equal(mesh.visible, false);
  drop("sugar");
  assert.ok(mesh.visible);
  let disposed = 0;
  mesh.addEventListener("dispose", () => disposed++);
  mesh.geometry.addEventListener("dispose", () => disposed++);
  mesh.material.addEventListener("dispose", () => disposed++);
  specks.dispose();
  assert.equal(mesh.parent, null);
  assert.equal(disposed, 3);
});
