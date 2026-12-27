import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { REGIONS } from "@fly/brain";
import { RESTING_POSE } from "@fly/contracts";
import { createFly, NERVE_PARTS } from "@fly/fly";
import type { FlyModelWithRig } from "@fly/fly";
import { frameFor } from "../src/display.ts";
import { regionAt } from "../src/haptics.ts";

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
  joints[3] = 5;
  assert.equal(hit(), -1, "the same finger is now outside the posed tissue");
  joints[3] = 0;
  geometry.setIndex([9, 10, 11, 12, 13, 14]);
  assert.equal(hit(), -1);
  camera.position.z = -20;
  assert.equal(hit(), -1, "no tissue behind the camera");
  geometry.dispose();
});
