import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { FLY_LENGTH, MOUTH_AHEAD } from "@fly/body";
import type { BrainDriver } from "@fly/contracts";
import { uiPreferences } from "@fly/ui";
import { PICNIC, World, setFoodAmount } from "@fly/world";
import type { Food } from "@fly/world";
import { EYE_LAYER } from "../src/eyes/eyes.ts";
import { FlyView } from "../src/fly-view.ts";
import { Life } from "../src/life.ts";
import { FeedingFx } from "../src/scene/feeding-fx.ts";
import { INKS, Prints, WATER } from "../src/scene/prints.ts";

function setup() {
  const scene = new THREE.Scene();
  const life = new Life(new World(PICNIC), {} as BrainDriver);
  const fly = new FlyView(scene, life.world, false);
  const prints = new Prints(scene);
  const fx = new FeedingFx(scene, prints);
  const pose = fly.pose;
  function eat(food: Food | null) {
    if (food) life.setDown(food.x, food.z - MOUTH_AHEAD * FLY_LENGTH, 0);
    life.senses.tasting.food = food;
    life.eating = !!food;
    life.activity = food ? "feeding" : "resting";
    pose.feed = food ? 1 : 0;
  }
  function frame(time: number, dt = 1 / 60) {
    const body = life.body;
    fly.model.update(pose, dt);
    fly.place(body.position, body.yaw, body.up);
    fx.update(fly, life, time);
    prints.update(time);
  }
  eat(null);
  return { life, fly, fx, scene, prints, pose, eat, frame };
}

test("a bite wets the nearest surviving crystal in the existing print draw, at most once per 0.4 s", () => {
  for (const kind of ["sugar", "laced"] as const) {
    const { life, fx, prints, eat, frame } = setup();
    const food = life.pantry.drop(kind, 0, 0);
    const g = food.pile!.grains[12];
    eat(food);
    life.body.place(g.dx, g.dz - MOUTH_AHEAD * FLY_LENGTH, 0);
    life.pantry.eat(food, 0.5, 0.05, g.dx, g.dz);
    const before = structuredClone(food);
    const a = prints.mesh.geometry.attributes;
    frame(0);
    assert.equal(prints.count(0), 1);
    assert.equal(prints.mesh.layers.isEnabled(EYE_LAYER), false);
    assert.deepEqual([...a.aAt.array.slice(0, 3)], [g.dx, g.y, g.dz].map(Math.fround));
    assert.deepEqual([...a.aLie.array.slice(0, 4)], [0, 0, g.radius * 1.45, -0.24].map(Math.fround));
    const tint = kind === "sugar" ? WATER.tint : INKS.espresso.tint;
    assert.equal(a.aInk.getX(0), Math.fround((tint >> 16) / 255));
    assert.equal(a.aInk.getW(0), -8);
    for (let i = 1; i < 24; i++) frame(i / 60);
    assert.equal(prints.count(0.39), 1);
    frame(0.41);
    assert.equal(prints.count(0.41), 2);
    assert.deepEqual(food, before);
    life.eating = false;
    frame(1);
    assert.equal(prints.count(1), 2, "taste alone leaves no spot");
    frame(9);
    assert.ok(!prints.mesh.visible && !fx.ripples.visible && !fx.droplet.visible);
  }
});

test("no saliva floats over a rejected surface or follows a vanished grain", () => {
  const { life, prints, eat, frame } = setup();
  const dew = PICNIC.solids.find(s => s.name === "dew")!.footprint;
  eat(life.pantry.drop("sugar", dew.x, dew.z));
  frame(0);
  const food = life.pantry.drop("laced", 0, 0);
  eat(food);
  setFoodAmount(food, 0);
  frame(1);
  assert.equal(prints.count(1), 0);
});

test("a full resting fly brings up a tinted drop, carries it with the posed mouth and draws it back", () => {
  const { life, fx, fly, eat, frame } = setup();
  const drop = fx.droplet;
  assert.ok(!drop.visible && !drop.layers.isEnabled(EYE_LAYER));
  eat(life.pantry.drop("honey", 0, 0));
  frame(0);
  eat(null);
  life.hunger.fullness = 0.449;
  for (let i = 1; i <= 180; i++) {
    frame(i / 10, 0.1);
    assert.equal(drop.visible, false);
  }
  life.hunger.fullness = 0.45;
  let time = 18;
  const next = () => {
    const start = time;
    for (let i = 0; i <= 161; i++) {
      time = start + i / 10;
      frame(time, 0.1);
      if (drop.visible) return time;
    }
    assert.fail("no bubble in 16 s");
  };
  const birth = next();
  assert.ok(birth - 18 >= 8);
  frame(birth + 0.17);
  assert.ok(drop.scale.x > 0.06 && drop.scale.x < 0.12);
  frame(birth + 0.36);
  assert.equal(drop.scale.x, 0.18);
  const c = drop.material.color;
  assert.ok(c.r > c.g && c.g > c.b && drop.material.transparent);
  for (const yaw of [0, Math.PI / 2, Math.PI]) {
    life.body.place(4, -2, yaw);
    frame(birth + 0.8);
    const offset = drop.position.clone().sub(fly.model.anchor("mouth", new THREE.Vector3()));
    assert.ok(offset.y < 0 && offset.length() < 0.19);
    assert.ok(offset.x * Math.sin(yaw) + offset.z * Math.cos(yaw) > 0.08);
  }
  frame(birth + 1.5);
  assert.equal(drop.scale.x, 0.18);
  frame(birth + 1.7);
  assert.ok(drop.scale.x > 0.06 && drop.scale.x < 0.12);
  frame(time = birth + 1.9);
  assert.equal(drop.visible, false);
  assert.ok(next() - birth >= 8 && time - birth <= 16.1);
  assert.equal(life.hunger.fullness, 0.45);
});

test("moving, feeding, grooming, singing, sleep, crouching and takeoff interrupt bubbling at once", () => {
  const { life, fx, pose, frame } = setup();
  life.hunger.fullness = 0.9;
  let time = 0;
  frame(time);
  for (const interrupt of [
    () => { life.activity = "walking"; },
    () => { life.body.mode = "walking"; },
    () => { life.eating = true; },
    () => { pose.feed = 0.05; },
    () => { pose.groom = 0.2; },
    () => { pose.sing = -0.4; },
    () => { life.activity = "sleeping"; },
    () => { pose.crouch = 0.05; },
    () => { life.body.mode = "airborne"; },
  ]) {
    frame(time += 16);
    frame(time += 0.5);
    assert.ok(fx.droplet.visible);
    interrupt();
    frame(time += 0.01);
    assert.equal(fx.droplet.visible, false);
    life.activity = "resting";
    life.eating = false;
    life.body.mode = "standing";
    pose.feed = pose.groom = pose.crouch = pose.sing = 0;
    frame(time += 0.01);
    assert.equal(fx.droplet.visible, false, "a cancelled drop cannot reappear mid-pulse");
  }
});

test("one instanced draw follows the labellar clock at 5.3 Hz, shrinking with the food and expiring after the last sip", () => {
  const { life, fx, eat, fly, frame } = setup();
  const mesh = fx.ripples;
  const pulse = mesh.geometry.getAttribute("aPulse") as THREE.InstancedBufferAttribute;
  assert.ok(!mesh.visible && !mesh.layers.isEnabled(EYE_LAYER));
  const food = life.pantry.drop("jam", 0, 0);
  eat(food);
  // The rig's clock can be behind game time after a long frame.
  const births: number[] = [];
  for (let i = 0; i < 300; i++) {
    const version = pulse.version;
    frame(90 + i / 30, 1 / 30);
    if (pulse.version !== version) births.push(fly.model.rig.time);
  }
  assert.ok(mesh.visible && mesh.geometry.isInstancedBufferGeometry);
  assert.equal(mesh.geometry.instanceCount, 6);
  assert.equal(births.length, 53);
  for (let i = 1; i < births.length; i++) assert.ok(Math.abs(births[i] - i / 5.3) < 1 / 30 + 1e-6);
  const at = new THREE.Vector3().fromBufferAttribute(pulse, (births.length - 1) % 6);
  mesh.localToWorld(at);
  const mouth = fly.model.anchor("mouth", new THREE.Vector3());
  assert.ok(Math.hypot(at.x - mouth.x, at.z - mouth.z) < 1e-5);
  assert.equal(mesh.material.uniforms.uRadius.value, food.r);
  food.amount = 0.125;
  frame(100);
  assert.ok(mesh.material.uniforms.uRadius.value < food.r);
  const version = pulse.version;
  eat(null);
  frame(100.25);
  assert.ok(mesh.visible);
  frame(101);
  assert.equal(mesh.visible, false);
  assert.equal(pulse.version, version);
});

test("liquid drops, juicy patches and pools ripple, dry patches and crystals stay still", () => {
  const { life, fx, eat, frame } = setup();
  const pantry = life.pantry;
  let time = 0;
  for (const food of [
    ...(["water", "coffee", "honey", "jam", "banana", "berry"] as const).map(kind => pantry.drop(kind, 0, 0)),
    pantry.foods.find(f => f.name === "strawberry juice")!,
    pantry.foods.find(f => f.pool)!,
    pantry.add("strawberry juice", 0, 0, 1.1, 1),
  ]) {
    eat(food);
    frame(time += 1);
    assert.ok(fx.ripples.visible, food.name);
    assert.equal(fx.ripples.geometry.instanceCount, 1);
    fx.clear();
  }
  for (const food of [pantry.drop("sugar", 0, 0), pantry.drop("laced", 0, 0), pantry.foods.find(f => f.name === "spilt sugar")!]) {
    eat(food);
    frame(time += 1);
    assert.equal(fx.ripples.visible, false);
  }
});

test("Reduce Motion cancels both animations, and clear and dispose leave the shared prints intact", (t) => {
  const previous = uiPreferences.reduceMotion;
  t.after(() => { uiPreferences.reduceMotion = previous; });
  const { fx, scene, life, prints, frame, eat } = setup();
  life.hunger.fullness = 1;
  const water = life.pantry.drop("water", 0, 0);
  eat(water);
  frame(0);
  assert.ok(fx.ripples.visible);
  uiPreferences.reduceMotion = true;
  frame(0.1);
  assert.ok(!fx.ripples.visible);
  eat(life.pantry.drop("sugar", 0, 0));
  frame(1);
  assert.equal(prints.count(1), 1);
  eat(null);
  for (let i = 2; i < 20; i++) {
    frame(i);
    assert.ok(!fx.droplet.visible);
  }
  uiPreferences.reduceMotion = false;
  frame(20);
  frame(36);
  frame(36.5);
  assert.ok(fx.droplet.visible);
  uiPreferences.reduceMotion = true;
  frame(36.6);
  assert.ok(!fx.droplet.visible);
  uiPreferences.reduceMotion = false;
  eat(water);
  frame(37);
  fx.clear();
  assert.ok(!fx.ripples.visible && !fx.droplet.visible);
  assert.equal(fx.ripples.geometry.instanceCount, 0);
  assert.equal(prints.count(1), 1);
  const disposed = new Set();
  for (const mesh of [fx.ripples, fx.droplet]) {
    mesh.geometry.addEventListener("dispose", () => disposed.add(mesh.geometry));
    mesh.material.addEventListener("dispose", () => disposed.add(mesh.material));
  }
  fx.dispose();
  assert.equal(disposed.size, 4);
  assert.ok(!fx.droplet.parent && !fx.ripples.parent);
  assert.equal(prints.mesh.parent, scene);
});
