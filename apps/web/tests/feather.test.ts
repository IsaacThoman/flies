import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { Contacts, FLY_LENGTH, FlyBody, TOUCH_POINTS } from "@fly/body";
import { Pantry, World } from "@fly/world";
import { CameraDirector } from "../src/camera.ts";
import { TV_FRAME, frameFor } from "../src/display.ts";
import { lab } from "../src/places/lab/index.ts";
import { Feather } from "../src/tools/feather.ts";
import { FEATHER_BRUSH, FEATHER_REACH, Hands, selectTrayTool } from "../src/tools/hands.ts";
import { playRig } from "./shell-rig.ts";

function setup() {
  const world = new World({ floor: { kind: "rect", hx: 500, hz: 500 }, solids: [], patches: [], start: { x: 0, z: 0, yaw: 0 }, ceiling: 500 });
  const body = new FlyBody(world, { x: 0, z: 0, yaw: Math.PI / 2 });
  const hands = new Hands(world);
  const pantry = new Pantry(world);
  const feather = new Feather(new THREE.Texture());
  const contacts = new Contacts();
  selectTrayTool(hands, 2);
  hands.catchUp(body);
  function draw(camera: THREE.Camera, holding: boolean, time = 0) {
    hands.update(1 / 60, { eye: camera.position, use: false, holding, liftOnRelease: true }, body, pantry);
    contacts.clear();
    hands.touch(body, contacts);
    return feather.update(hands, camera, time, 1 / 60, 1, body);
  }
  return { world, body, hands, contacts, draw, feather, mesh: feather.barbs.mesh };
}

function renderedTip(mesh: THREE.Mesh) {
  const { uv, position } = mesh.geometry.attributes;
  for (let i = 0; i < uv.count; i++) {
    if (uv.getX(i) === 0.5 && uv.getY(i) === 0) return mesh.localToWorld(new THREE.Vector3().fromBufferAttribute(position, i));
  }
  assert.fail("the painted point must have a vertex");
}

test("the plume lifts off the face and back on release and follows the touched bristles through a stroke", () => {
  const { body, hands, contacts, draw, feather, mesh } = setup();
  const { seen } = feather;
  const camera = new THREE.PerspectiveCamera(40, 2, 0.1, 4000);
  camera.position.set(0, 2, 11);
  camera.lookAt(0, 0.75, 0);
  camera.updateMatrixWorld();
  const point = new THREE.Vector3();
  const onBristles = (tip: THREE.Vector3) => TOUCH_POINTS.standing.some((q) => tip.distanceTo(body.point(q.ahead, q.up, q.left, point)) < 0.2);
  for (const face of [true, false]) {
    if (!face) hands.movePointer(body.point(-0.29, 0, 0, point), body.up);
    assert.ok(draw(camera, false), "no ground target over the fly");
    assert.equal(contacts.count, 0);
    const hovering = renderedTip(mesh);
    draw(camera, true);
    assert.equal(contacts.count, 1);
    const tip = renderedTip(mesh);
    assert.ok(face ? tip.x > 0.8 : tip.x < -0.5);
    assert.ok(tip.y < hovering.y - 0.1 && onBristles(tip));
    assert.ok(seen.position.distanceTo(tip) < 1e-8);
    for (const end of [-1, 1]) {
      draw(camera, true, end * Math.PI / 28);
      assert.ok(onBristles(renderedTip(mesh)), "the soft tip stays on the fly");
      assert.ok(Math.abs(seen.position.x - tip.x - end * FEATHER_BRUSH) < 1e-8, "the rigid plume makes the full sweep");
    }
    draw(camera, false);
    assert.equal(contacts.count, 0);
    assert.ok(renderedTip(mesh).distanceTo(hovering) < 1e-8);
  }
  hands.movePointer({ x: FEATHER_REACH - 0.05, y: 0, z: 0 }, body.up);
  assert.ok(draw(camera, true));
  body.position.x -= 0.1;
  assert.ok(feather.update(hands, camera, 0, 1 / 60, 1, body), "a step back cannot undo the touch that caused it");
  assert.ok(onBristles(renderedTip(mesh)));
  assert.equal(draw(camera, true), false, "the ground target returns out of reach");
  assert.equal(contacts.count, 0);
  assert.ok(mesh.position.x === hands.pointer.x && mesh.position.y > 0 && mesh.position.y < 0.5);
});

test("the quill fits Inside as the fly turns, without resizing the object the fly sees", () => {
  const { world, body, hands, draw, mesh, feather } = setup();
  const length = mesh.geometry.attributes.position.getY(0);
  assert.ok(feather.seen.geometry.parameters.height < FLY_LENGTH);
  for (const frame of [TV_FRAME, frameFor(1280, 720), frameFor(393, 659, undefined, true), frameFor(659, 393, undefined, true)]) {
    const { tray, bench } = playRig(frame);
    const director = new CameraDirector(world, frame.aspect, lab.camera);
    director.layoutDepth(frame, tray.bounds.y, bench);
    director.setDepth(3);
    for (const pitch of [0.1, 0.8]) {
      director.turnBy(-director.yaw, pitch - director.pitch);
      director.update(body, 1);
      for (let i = 0; i < 12; i++) {
        body.yaw = i * Math.PI / 6;
        hands.catchUp(body);
        for (const end of [-1, 0, 1]) {
          draw(director.camera, !!end, end * Math.PI / 28);
          const tip = renderedTip(mesh).project(director.camera);
          const quill = mesh.localToWorld(new THREE.Vector3(0.05 * length, length, 0)).project(director.camera);
          assert.ok(Math.abs(quill.x) < 1 && Math.abs(quill.y) < 1);
          const span = Math.hypot((quill.x - tip.x) * frame.design.width, (quill.y - tip.y) * frame.design.height) / 2;
          assert.ok(span > 15 && span < 0.26 * Math.min(frame.design.width, frame.design.height));
          assert.deepEqual(feather.seen.scale.toArray(), [1, 1, 1]);
        }
      }
    }
  }
});
