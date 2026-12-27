import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { uiPreferences } from "@fly/ui";
import { BALL_RADIUS, EAT_RATE, GRAIN_COUNT, Pantry, World, scatterGrains } from "@fly/world";
import { EYE_LAYER, Eyes } from "../src/eyes/eyes.ts";
import type { Life } from "../src/life.ts";
import type { Stage } from "../src/stage.ts";
import { Hands, selectTrayTool } from "../src/tools/hands.ts";
import { HandsView } from "../src/tools/view.ts";

const gradient = { addColorStop() {} };
const context = new Proxy({}, { get: () => () => gradient });
(globalThis as { document?: unknown }).document = { createElement: () => ({ getContext: () => context }) };

function setup({ aimed = true, useAtLaunch = false } = {}) {
  const world = new World({ floor: { kind: "rect", hx: 500, hz: 500 }, solids: [], patches: [], start: { x: 0, z: 0, yaw: 0 }, ceiling: 500 });
  const pantry = new Pantry(world);
  const hands = new Hands(world);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 2, 0.1, 4000);
  camera.position.set(0, 5, -10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const body = { position: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, yaw: 0, onFeet: true };
  if (aimed) hands.movePointer(body.position, body.up);
  const view = new HandsView(scene, world);
  const marks = view.group.getObjectByName("contact-marks") as THREE.Mesh;
  const player = () => view.group.children.filter((m) => m.visible && m.layers.test(camera.layers)) as THREE.Mesh[];
  const faces: THREE.Object3D[][] = [];
  const queued: THREE.Mesh[] = [];
  let target: THREE.WebGLRenderTarget | null = null;
  const renderer = {
    extensions: { has: (name: string) => name === "KHR_parallel_shader_compile" },
    compile(mesh: THREE.Mesh, camera: THREE.Camera, world: THREE.Scene) {
      assert.ok(target);
      assert.equal(camera.layers.mask, 1 << EYE_LAYER);
      assert.equal(world, scene);
      queued.push(mesh);
    },
    info: { render: { calls: 0 } },
    clear() {}, setRenderTarget(next: THREE.WebGLRenderTarget | null) { target = next; },
    render(rendered: THREE.Scene, face: THREE.Camera) {
      assert.equal(rendered, scene);
      assert.equal(face.layers.mask, 1 << EYE_LAYER);
      const visible: THREE.Object3D[] = [];
      view.group.traverseVisible((o) => {
        if (o instanceof THREE.Mesh && o.layers.test(face.layers)) visible.push(o);
      });
      faces.push(visible);
    },
    async readRenderTargetPixelsAsync() {},
  };
  const stage = {
    renderer, scene, renderScene: scene, hemi: new THREE.HemisphereLight(), sun: new THREE.DirectionalLight(), light: {}, current: { camera: {} },
  } as unknown as Stage;
  const eye = { directions: new Float32Array([0, 1, 0]) };
  const eyes = new Eyes(stage, { body, brain: { status: "running", eyes: { left: eye, right: eye, acceptance: 0.1 } } } as unknown as Life);
  eyes.firstAction = view.firstDropForEyes;
  for (const o of view.seen) eyes.see(o);
  const sample = async () => {
    faces.length = 0;
    eyes.render(1 / 20, false, true);
    assert.equal(faces.length, 6, "the six real eye cameras all rendered");
    for (const face of faces) assert.deepEqual(face, faces[0]);
    await new Promise<void>((resolve) => setImmediate(resolve));
    return faces[0] as THREE.Mesh[];
  };
  let time = 0;
  const frame = (dt: number, use = false, holding = use, inactive = false) => {
    hands.update(dt, { use, holding, inactive, eye: camera.position }, body, pantry);
    view.update(hands, pantry, camera, time += dt, dt, () => 0);
    hands.clearEvents();
  };
  frame(0, useAtLaunch);
  return { view, hands, pantry, marks, player, sample, frame, eyes, queued };
}

function radius(mesh: THREE.Mesh, start = 0) {
  const p = mesh.geometry.attributes.position;
  return Math.abs(p.getX(start + 1) - p.getX(start)) / 2;
}

test("the very first frame shows no unused tools or food to the player or the fly", async () => {
  const { view, player, sample, marks } = setup({ aimed: false });
  const drop = view.firstDrop;
  assert.equal(drop.length, 2);
  assert.ok(drop.every((mesh) => !mesh.visible && !mesh.layers.isEnabled(EYE_LAYER)));
  assert.equal(player().length, 0);
  assert.equal((await sample()).length, 0);
  assert.equal(marks.geometry.drawRange.count, 0);
  view.dispose();
});

test("the first eye picture queues the rigid crystals once per context without a drop", async () => {
  const { eyes, queued, view, sample } = setup({ aimed: false });
  eyes.detail = "off";
  eyes.render(1, false);
  assert.equal(queued.length, 0);
  eyes.detail = "low";
  assert.deepEqual(await sample(), []);
  assert.deepEqual(await sample(), []);
  assert.deepEqual(queued, [view.firstDropForEyes]);
  eyes.contextRestored();
  assert.deepEqual(await sample(), []);
  assert.equal(queued.length, 2);
  view.dispose();
});

test("a drop on the first frame shows just that food and its shadow", async () => {
  const { view, player, sample, marks } = setup({ aimed: false, useAtLaunch: true });
  const seen = await sample();
  assert.equal(seen.length, 1);
  assert.ok(seen[0] instanceof THREE.InstancedMesh && seen[0].count === GRAIN_COUNT);
  assert.deepEqual(new Set(player()), new Set(view.firstDrop));
  assert.equal(marks.geometry.drawRange.count, 6);
  view.dispose();
});

test("the ground target only marks a deliberate aim and stays out of the fly’s view", async () => {
  const { view, hands, sample, player, frame } = setup();
  const aim = view.group.getObjectByName("aim") as THREE.Mesh;
  assert.ok(player().includes(aim));
  assert.ok(!(await sample()).includes(aim));
  hands.release();
  for (const key of [0, 1, 3, 4]) {
    selectTrayTool(hands, key);
    frame(1 / 60);
    assert.equal(aim.visible, false);
  }
  hands.movePointer({ x: 2, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  frame(1 / 60);
  assert.ok(aim.visible);
  assert.equal(aim.position.x, 2);
  view.dispose();
});

for (const key of [0, 1]) test(`${key === 0 ? "Sugar" : "Bitter"} tightens its shadow, hops once and leaves a ring outside the fly's eyes`, async () => {
  const { view, hands, marks, player, sample, frame, pantry } = setup();
  selectTrayTool(hands, key);
  frame(0, true);
  const size = radius(marks);
  const strength = marks.geometry.attributes.color.getW(0);
  const [falling] = await sample() as THREE.InstancedMesh[];
  assert.ok(falling.isInstancedMesh && falling.instanceMatrix.array[13] > 0);
  frame(0.09);
  assert.ok(radius(marks) < size && marks.geometry.attributes.color.getW(0) > strength);
  frame(0.05);
  assert.equal(pantry.foods.length, 1);
  const ring = radius(marks, 4);
  const shown = player().find((o) => o.name === "bouncing-crystals") as THREE.InstancedMesh;
  const phase = shown.geometry.attributes.aBounce;
  assert.ok(phase.getX(0) > 0 && phase.getX(0) < 1);
  assert.equal(marks.geometry.drawRange.count, 12, "one batched shadow and ring");
  assert.deepEqual(await sample(), [falling], "the original patch is the only stimulus");
  assert.ok(!falling.layers.isEnabled(0) && !shown.layers.isEnabled(EYE_LAYER));
  assert.notEqual(falling.material, shown.material);
  assert.equal(falling.material, view.firstDropForEyes.material);
  assert.equal(falling.instanceMatrix.array[13], 0);
  const matrix = falling.instanceMatrix.array.slice();
  frame(0.06);
  frame(0.1);
  assert.ok(radius(marks, 4) > ring);
  assert.equal(phase.getX(0), 0, "settled exactly on the tasted patch");
  assert.deepEqual(falling.instanceMatrix.array, matrix);
  frame(0.4);
  frame(0.02);
  assert.ok(!marks.visible);
  assert.deepEqual(await sample(), [falling]);
  view.dispose();
});

test("overlapping drops have their own phases and share a single draw for the marks", async () => {
  const { view, frame, player, marks, sample } = setup();
  frame(0, true);
  for (let i = 0; i < 8; i++) frame(1 / 60);
  frame(1 / 60, true);
  for (let i = 0; i < 8; i++) frame(1 / 60);
  const [patch] = await sample() as THREE.InstancedMesh[];
  const shown = player().find((o) => o.name === "bouncing-crystals") as THREE.InstancedMesh;
  const phase = shown.geometry.attributes.aBounce;
  assert.equal(patch.count, 2 * GRAIN_COUNT);
  assert.equal(shown.count, 2 * GRAIN_COUNT);
  assert.ok(phase.getX(0) > phase.getX(GRAIN_COUNT) && phase.getX(GRAIN_COUNT) > 0);
  assert.equal(phase.getX(0), phase.getX(GRAIN_COUNT - 1));
  assert.equal(marks.geometry.drawRange.count, 24);
  assert.equal(player().length, 3, "pointer, both patches, all four ground marks");
  view.dispose();
});

test("one draw per kind shares shrinking, sliding and disappearing crystals with the eyes", async () => {
  const { view, frame, player, sample, pantry } = setup({ aimed: false });
  const sugar = pantry.drop("sugar", 0, 0);
  const other = pantry.drop("sugar", 10, 0);
  pantry.drop("laced", 20, 0);
  frame(0);
  assert.equal((await sample()).length, 2);
  assert.equal(player().length, 2);
  const eye = view.firstDropForEyes;
  const playerSugar = view.firstDrop[0] as THREE.InstancedMesh;
  assert.equal(eye.count, 2 * GRAIN_COUNT);
  assert.equal(eye.instanceMatrix, playerSugar.instanceMatrix);
  assert.equal(eye.instanceColor, playerSugar.instanceColor);
  const before = new THREE.Matrix4();
  const after = new THREE.Matrix4();
  eye.getMatrixAt(0, before);
  const dry = eye.instanceColor!.getZ(0);
  const version = eye.instanceMatrix.version;
  frame(1 / 60);
  assert.equal(eye.instanceMatrix.version, version, "a stationary pile needs no new upload");

  const half = 0.5 / GRAIN_COUNT / EAT_RATE;
  pantry.eat(sugar, 1, half, 0, 0);
  frame(1 / 60);
  eye.getMatrixAt(0, after);
  const size = new THREE.Vector3().setFromMatrixScale(before);
  const wet = new THREE.Vector3().setFromMatrixScale(after);
  assert.ok(wet.x < size.x && wet.z < size.z && wet.y / size.y < wet.x / size.x);
  assert.ok(eye.instanceColor!.getZ(0) > dry);
  pantry.eat(sugar, 1, half, 0, 0);
  frame(1 / 60);
  assert.equal(eye.count, 2 * GRAIN_COUNT - 1);
  assert.equal(playerSugar.count, eye.count);
  eye.getMatrixAt(GRAIN_COUNT - 1, after);
  assert.equal(after.elements[12], other.x, "the second pile followed the gap");

  scatterGrains(pantry.foods, pantry.world, other, 1, 0, 1, 5);
  pantry.update(0.1);
  frame(1 / 60);
  eye.getMatrixAt(GRAIN_COUNT - 1, after);
  assert.ok(after.elements[12] > other.x);
  assert.equal(after.elements[12], Math.fround(other.x + other.pile!.grains[0].dx));
  view.dispose();
});

test("the barbs bend at the tip and spring back, preserving the fly's original feather and brush", async () => {
  const { view, hands, player, sample, frame } = setup();
  selectTrayTool(hands, 2);
  hands.movePointer({ x: 15, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  frame(0);
  const plume = player().find((o) => o.name === "feather-barbs")!;
  const rest = plume.geometry.attributes.position.array.slice();
  hands.movePointer({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  frame(0.04, true);
  const seen = await sample();
  assert.equal(seen.length, 1);
  const feather = seen[0];
  assert.ok(!plume.layers.isEnabled(EYE_LAYER) && !feather.layers.isEnabled(0));
  assert.equal(feather.geometry.attributes.position.count, 4, "a rigid quad for the eye");
  assert.equal(feather.material, plume.material);
  assert.ok(feather.position.distanceTo(plume.position) < 1e-6 && feather.position.x !== 0);
  const p = plume.geometry.attributes.position;
  assert.notDeepEqual(p.array, rest);
  for (let i = 0; i < p.count; i++) if (rest[3 * i + 1] > 2) assert.equal(p.getX(i), rest[3 * i]);
  hands.movePointer({ x: 15, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  for (let i = 0; i < 40; i++) frame(1 / 60);
  assert.deepEqual([...p.array].map((v) => v || 0), [...rest].map((v) => v || 0));
  view.dispose();
});

test("Air travels in proportion to the live ramp in one draw and never reaches an eye camera", async () => {
  const { view, hands, sample, player, frame } = setup();
  selectTrayTool(hands, 3);
  const drift = () => {
    frame(0, false, true);
    const gust = player().find((o) => o instanceof THREE.InstancedMesh) as THREE.InstancedMesh;
    const z = gust.instanceMatrix.array[14];
    frame(0.01, false, true);
    return gust.instanceMatrix.array[14] - z;
  };
  const gentle = drift();
  assert.ok(gentle > 0);
  assert.deepEqual(await sample(), []);
  frame(0.02, false, false, true);
  hands.puffSpeed = 1300;
  const strong = drift();
  assert.ok(Math.abs(strong / gentle - 1300 / 450) < 0.0001);
  for (let i = 0; i < 45; i++) frame(1 / 60, false, true);
  assert.equal(player().length, 2);
  assert.deepEqual(await sample(), []);
  frame(0.02, false, false, true);
  assert.equal(player().length, 0, "no air or pointer lingers as the hand is put away");
  view.dispose();
});

test("the player sees the shadow first, the fly sees the real ball and its original vertical shadow", async () => {
  const { view, hands, sample, marks, player, frame } = setup();
  selectTrayTool(hands, 4);
  frame(0.12, true);
  const seen = await sample();
  assert.equal(seen.length, 2);
  const [ball, shadow] = seen;
  const p = marks.geometry.attributes.position;
  const x = (p.getX(0) + p.getX(3)) / 2;
  assert.ok(marks.visible && Math.abs(x) < Math.abs(ball.position.x));
  assert.deepEqual(ball.position.toArray(), [hands.ball.position.x, hands.ball.position.y, hands.ball.position.z]);
  assert.equal(shadow.position.x, ball.position.x);
  assert.equal(shadow.position.z, ball.position.z);
  assert.equal(shadow.scale.x, BALL_RADIUS * 2 * (1.1 + Math.max(0, ball.position.y - BALL_RADIUS) / 120));
  assert.ok(!player().includes(shadow));
  view.opacity = 0.4;
  frame(0.02, false, false, true);
  assert.equal(marks.visible, false);
  assert.deepEqual(await sample(), [ball, shadow]);
  assert.ok(player().includes(ball) && player().includes(shadow));
  view.dispose();
});

test("putting away the hand leaves food in flight and at rest, with no deferred effects on return", async () => {
  const { view, frame, sample, player, marks, pantry } = setup();
  frame(0.01, true);
  view.opacity = 0.5;
  frame(0.02, false, false, true);
  assert.equal((await sample()).length, 1);
  assert.equal(player().length, 1);
  assert.equal(marks.visible, false);
  frame(0.2, false, false, true);
  assert.equal(pantry.foods.length, 1);
  assert.equal((await sample()).length, 1);
  frame(0.02);
  assert.equal(marks.visible, false);
  assert.equal(player().find((o) => o.name === "bouncing-crystals")!.geometry.attributes.aBounce.getX(0), 0);
  view.dispose();
});

test("Reduce Motion keeps contact visible but still, including when changed under a held tool", async () => {
  const { hands, view, player, frame, marks, sample } = setup();
  const was = uiPreferences.reduceMotion;
  try {
    frame(0.01, true);
    uiPreferences.reduceMotion = true;
    frame(0.12);
    const crystal = player().find((o) => o.name === "bouncing-crystals")!;
    assert.equal(crystal.geometry.attributes.aBounce.getX(0), 0);
    const ring = radius(marks, 4);
    frame(0.01);
    assert.equal(radius(marks, 4), ring);
    selectTrayTool(hands, 2);
    frame(0.02, true);
    const plume = player().find((o) => o.name === "feather-barbs")!;
    const tip = plume.position.clone();
    const [real] = (await sample()).filter((m) => !(m instanceof THREE.InstancedMesh));
    const seen = real.position.clone();
    frame(0.08, false, true);
    assert.ok(plume.position.equals(tip));
    assert.ok(!real.position.equals(seen), "reducing the player's motion cannot change the visual stimulus");
    selectTrayTool(hands, 3);
    frame(0.05, true);
    const air = player().find((o) => o instanceof THREE.InstancedMesh && !o.name) as THREE.InstancedMesh;
    const first = air.instanceMatrix.array.slice();
    const soft = (air.material as THREE.MeshBasicMaterial).opacity;
    frame(0.2, false, true);
    assert.equal(air.count, 1);
    assert.deepEqual(air.instanceMatrix.array, first);
    assert.ok((air.material as THREE.MeshBasicMaterial).opacity > soft);
  } finally {
    uiPreferences.reduceMotion = was;
    view.dispose();
  }
});
