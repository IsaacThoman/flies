import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { REGIONS } from "@fly/brain";
import { FLY_LENGTH } from "@fly/body";
import { RESTING_POSE } from "@fly/contracts";
import { createFly, NERVE_PARTS } from "@fly/fly";
import type { FlyModelWithRig } from "@fly/fly";
import { createPicnic } from "@fly/world";
import { CameraDirector } from "../src/camera.ts";
import { frameFor } from "../src/display.ts";
import { regionAt } from "../src/haptics.ts";
import { BRAIN } from "../src/instrument.ts";
import { partAt } from "../src/nerves/region-at.ts";
import { picnic } from "../src/places/picnic/index.ts";
import { fakeBody } from "./camera-probe.ts";
import { playRig } from "./shell-rig.ts";

const frame = frameFor(390, 844, undefined, true);
const gradient = { addColorStop() {} };
const context = new Proxy({}, { get: () => () => gradient });
(globalThis as { document?: unknown }).document = { createElement: () => ({ getContext: () => context }) };
(globalThis as { Path2D?: unknown }).Path2D = class { addPath() {} moveTo() {} bezierCurveTo() {} quadraticCurveTo() {} closePath() {} };

function projectCentre(model: FlyModelWithRig, camera: THREE.Camera, name: string) {
  const { aInfo, position, aJoint } = model.nerves.geometry.attributes;
  const part = NERVE_PARTS.findIndex((p) => p.id === name);
  const vertices = new THREE.Vector3();
  let joint = -1, count = 0;
  for (let i = 0; i < position.count; i++) if (aInfo.getX(i) === part) {
    vertices.add(new THREE.Vector3().fromBufferAttribute(position, i));
    joint = aJoint.getX(i);
    count++;
  }
  assert.ok(count > 0);
  const pose = new THREE.Matrix4().fromArray([...model.rig.joints.slice(joint * 12, joint * 12 + 12), 0, 0, 0, 1]).transpose();
  const ndc = model.object.localToWorld(vertices.divideScalar(count).applyMatrix4(pose)).project(camera);
  return [0.5 + ndc.x / 2, 0.5 - ndc.y / 2] as const;
}

test("zooming over the cord holds that segment through a turn, and tapping Focus returns to the head", (t) => {
  const world = createPicnic();
  const body = fakeBody(world, -8, -8, 0);
  const fly = createFly();
  t.after(() => fly.dispose());
  fly.object.scale.setScalar(FLY_LENGTH);
  fly.object.position.copy(body.position);
  fly.update(RESTING_POSE, 1);
  fly.nerves.xray = 1;
  const { tray } = playRig(frame);
  const director = new CameraDirector(world, frame.aspect, picnic.camera, fly);
  director.layoutDepth(frame, tray.bounds.y, false);
  const { camera } = director, { width, height } = frame.design;
  const draw = (depth: number) => {
    director.setDepth(depth);
    director.update(body, 1 / 60);
  };
  director.turnBy(0, 1.4);
  draw(3);
  const cord = () => projectCentre(fly, camera, "cord-t3-left");
  const head = () => {
    const p = fly.anchor("head", new THREE.Vector3()).project(camera);
    return [(1 + p.x) / 2, (1 - p.y) / 2] as const;
  };
  const dist = ([x, y]: readonly number[]) => Math.hypot(x * width - (width / 2 - 22), y * height - (tray.bounds.y - 2) / 2);
  const target = cord();
  assert.equal(REGIONS[regionAt(fly, camera, frame, ...target)].id, "cord-interneurons-left");
  for (let i = 1; i <= 10; i++) {
    director.zoomAt(frame, ...target);
    draw(3 + i / 10);
  }
  for (let i = 0; i < 90; i++) {
    body.yaw += 0.025;
    fly.object.rotation.y = body.yaw;
    director.turnBy(-0.015, 0);
    draw(BRAIN);
    assert.ok(dist(cord()) < 36 && dist(head()) > 150, "the cord stays in focus");
  }
  director.centreBrain();
  for (let i = 0; i < 45; i++) draw(BRAIN);
  assert.ok(dist(head()) < 1 && dist(cord()) > 150);
  draw(3);
  director.zoomAt(frame, 0.02, 0.02);
  draw(BRAIN);
  assert.ok(dist(head()) < 1, "a pinch on empty space finds the brain");
});

test("Inside uses the live nerve geometry, anatomical sides and the camera's offset on a phone", () => {
  const fly = createFly();
  const root = new THREE.Group().add(fly.object);
  root.position.set(10, 3, -7);
  fly.object.scale.setScalar(2.5);
  fly.nerves.xray = 1;
  const camera = new THREE.PerspectiveCamera(62, frame.aspect, 0.1, 100);
  camera.setViewOffset(390, 844, 18, 47, 390, 844);
  camera.position.copy(root.position).add(new THREE.Vector3(0, 5, 0));
  camera.up.set(0, 0, 1);
  camera.lookAt(root.position);
  camera.updateMatrixWorld();
  try {
    for (const yaw of [0, Math.PI]) {
      root.rotation.y = yaw;
      fly.update({ ...RESTING_POSE, crouch: yaw ? 0.8 : 0 }, 0.08);
      for (const side of ["left", "right"]) {
        for (const name of ["retina", "medulla", "cord-t2"]) {
          const xy = projectCentre(fly, camera, name + "-" + side);
          const region = regionAt(fly, camera, frame, ...xy);
          const expected = (name === "cord-t2" ? "cord-interneurons" : name) + "-" + side;
          assert.equal(REGIONS[region]?.id, expected, `${expected} at ${yaw} radians`);
        }
      }
    }
    assert.equal(regionAt(fly, camera, frame, 0.02, 0.02), -1);
    const xy = projectCentre(fly, camera, "medulla-right");
    fly.nerves.xray = 0;
    assert.equal(regionAt(fly, camera, frame, ...xy), -1);
  } finally {
    fly.dispose();
  }
});

test("a fingertip picks the nearest drawn tissue, skipping context, readout somata and clipped geometry", () => {
  const geometry = new THREE.BufferGeometry();
  const positions: number[] = [], info: number[] = [];
  const ids = ["medulla-left", "medulla-right", "brain-rind", "pharyngeal-nerves", "somata-dnp01", "lamina-left"];
  for (let i = 0; i < ids.length; i++) {
    const part = NERVE_PARTS.findIndex((p) => p.id === ids[i]);
    assert.ok(part >= 0);
    const z = i === 5 ? 11 : i;
    positions.push(-1, -1, z, 1, -1, z, 0, 1, z);
    info.push(part, part, part);
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aJoint", new THREE.Float32BufferAttribute(new Float32Array(info.length), 1));
  geometry.setAttribute("aInfo", new THREE.Float32BufferAttribute(info, 1));
  geometry.setIndex(info.map((_, i) => i));
  const joints = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  const fly = { object: new THREE.Group(), nerves: { geometry, xray: 1, parts: NERVE_PARTS }, rig: { joints } } as unknown as FlyModelWithRig;
  const camera = new THREE.PerspectiveCamera(45, frame.aspect, 0.1, 100);
  camera.position.z = 10;
  const hit = () => regionAt(fly, camera, frame, 0.5, 0.5);
  assert.equal(REGIONS[hit()].id, "medulla-right");
  const top = partAt(fly, camera, frame, 0.5, 0.5);
  assert.equal(NERVE_PARTS[top].id, "somata-dnp01");
  const behind = partAt(fly, camera, frame, 0.5, 0.5, top);
  assert.equal(NERVE_PARTS[behind].id, "pharyngeal-nerves", "a second press reaches behind the selection");
  joints[3] = 5;
  assert.equal(hit(), -1, "the same finger is now outside the posed tissue");
  joints[3] = 0;
  geometry.setIndex([9, 10, 11, 12, 13, 14]);
  assert.equal(hit(), -1);
  camera.position.z = -20;
  assert.equal(hit(), -1, "no tissue behind the camera");
  geometry.dispose();
});

test("a pinned structure stays under the lens while walking, turning and magnifying, then restores the free anchor", t => {
  const world = createPicnic(), body = fakeBody(world, -8, -8, 0);
  const fly = createFly();
  t.after(() => fly.dispose());
  fly.object.scale.setScalar(FLY_LENGTH);
  fly.object.position.copy(body.position);
  fly.update(RESTING_POSE, 1);
  fly.nerves.xray = 1;
  const { tray } = playRig(frame);
  const director = new CameraDirector(world, frame.aspect, picnic.camera, fly);
  director.layoutDepth(frame, tray.bounds.y, false);
  director.turnBy(0, 1.4);
  director.setDepth(3);
  director.update(body, 1 / 60);
  const { camera } = director, { width, height } = frame.design;
  const cord = () => projectCentre(fly, camera, "cord-t3-left");
  director.zoomAt(frame, ...cord());
  director.setDepth(BRAIN);
  director.update(body, 1 / 60);
  const step = () => director.update(body, 1 / 60);
  for (const name of ["medulla-left", "mushroom-body-right", "leg-motor-front-left"]) {
    director.focusPart(NERVE_PARTS.findIndex(p => p.id === name));
    for (let i = 0; i < 30; i++) step();
    for (let i = 0; i < 40; i++) {
      body.position.x += 0.01;
      fly.object.position.copy(body.position);
      fly.object.rotation.y = body.yaw += 0.035;
      fly.update({ ...RESTING_POSE, crouch: 0.3 + 0.3 * Math.cos(i / 7) }, 1 / 60);
      director.turnBy(-0.008, -0.004);
      step();
      const centre = director.structure!.centre(fly.rig.joints, new THREE.Vector3());
      const p = fly.object.localToWorld(centre).project(camera);
      assert.ok(Math.abs(p.x * width / 2 + 22) < 1 && Math.abs((1 - p.y) * height - (tray.bounds.y - 2)) < 1, name);
    }
    const scale = director.duPerMm;
    assert.equal(director.zoomPart(0.75), 1);
    step();
    assert.ok(Math.abs(director.duPerMm / scale - 4 / 3) < 0.01);
  }
  assert.ok(director.zoomPart(100) > 1, "unused outward motion leaves the macro lens");
  director.focusPart(-1);
  for (let i = 0; i < 50; i++) step();
  const [x, y] = cord();
  assert.ok(Math.hypot(x * width - (width / 2 - 22), y * height - (tray.bounds.y - 2) / 2) < 36);
});
