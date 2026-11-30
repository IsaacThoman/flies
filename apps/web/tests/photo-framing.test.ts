import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import type { FlyModelWithRig } from "@fly/fly";
import { WORLDS, World, withPieces } from "@fly/world";
import { FramingPreview, photoSight, scoreFraming } from "../src/journal/framing.ts";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const open = { raycast: () => null };
const blocked = { raycast: (...args: Parameters<World["raycast"]>) => args[2] };

function camera(distance = 5) {
  const view = new THREE.PerspectiveCamera(45, 1.5, 0.1, 100);
  view.position.set(0, 1, distance);
  view.lookAt(0, 1, 0);
  view.updateMatrixWorld();
  return view;
}

function subject(x = 0, direction = 1, z = 0) {
  const head = v(x, 1, z + 0.5);
  return {
    head,
    forward: v(0, 0, direction),
    bounds: Array.from({ length: 8 }, (_, i) => v(x + (i & 1 ? 0.6 : -0.6), i & 2 ? 1.6 : 0.4, z + (i & 4 ? 0.5 : -0.5))),
    samples: [head, v(x, 1, z), v(x, 1, z - 0.5)],
  };
}

test("a whole fly with a little room around it beats a distant, clipped or oversized image", () => {
  const view = camera();
  const good = scoreFraming(view, subject(), open, 0, 0);
  assert.equal(good.inFrame, true);
  assert.equal(good.stars, 3);
  assert.equal(good.size, 1);

  const clipped = scoreFraming(view, subject(2.55), open, 0, 0);
  assert.equal(clipped.inFrame, false, "one edge outside the frame");
  assert.ok(clipped.stars < 3);
  const behind = scoreFraming(view, subject(0, 1, 6), open, 0, 0);
  assert.equal(behind.inFrame, false);
  assert.equal(behind.visibility, 0);
  assert.equal(behind.stars, 1);
  const distant = scoreFraming(camera(35), subject(), open, 0, 0);
  assert.ok(distant.fill < 0.08);
  assert.equal(distant.stars, 1);
  const oversized = scoreFraming(camera(2.05), subject(), open, 0, 0);
  assert.equal(oversized.inFrame, true);
  assert.ok(oversized.size < 0.25);
  assert.ok(oversized.stars < 3);
});

test("facing, occlusion and motion affect their own parts of the same framing", () => {
  const view = camera();
  const good = scoreFraming(view, subject(), open, 0, 0);
  const away = scoreFraming(view, subject(0, -1), open, 0, 0);
  assert.equal(away.facing, 0);
  assert.equal(away.stars, 2);
  const hidden = scoreFraming(view, subject(), blocked, 0, 0);
  assert.equal(hidden.inFrame, true);
  assert.equal(hidden.visibility, 0);
  assert.equal(hidden.stars, 1);
  const veiled = scoreFraming(view, subject(), open, 0, 0, 1);
  assert.equal(veiled.visibility, 0);
  const oneBlocked = scoreFraming(view, subject(), { raycast: (_eye, _dir, hit, distance) => distance === 4.5 ? hit : null }, 0, 0);
  assert.equal(oneBlocked.visibility, 2 / 3);
  assert.equal(oneBlocked.stars, 2);
  const fast = scoreFraming(view, subject(), open, 30, 0);
  assert.equal(fast.sharpness, 0);
  assert.equal(fast.stars, 2);
  assert.equal(fast.facing, good.facing);
  assert.equal(fast.fill, good.fill);
  assert.equal(scoreFraming(view, subject(), open, 0, 30).sharpness, 0);
});

test("subject sight lines stop at the subject and meet the installed kit", () => {
  const view = camera();
  const piece = { kind: "wall", x: 0, z: 2.5, turns: 0, y: 0 } as const;
  const bare = new World(WORLDS.picnic);
  const built = new World(withPieces(WORLDS.picnic, [piece]));
  assert.equal(photoSight(view, bare)(v(0, 1, 0)), true);
  assert.equal(photoSight(view, built)(v(0, 1, 0)), false);
  assert.equal(photoSight(view, built)(v(0, 1, 4)), true);
  assert.equal(photoSight(view, bare)(v(20, 1, 0)), false);
});

test("opaque rendered geometry can block a sight line even when the collision world is clear", () => {
  const view = camera();
  const cube = new THREE.Box3(v(-0.15, 0.8, 2), v(0.15, 1.2, 3));
  const ray = new THREE.Ray();
  const hit = v(0, 0, 0);
  const occluded: Parameters<typeof photoSight>[2] = (eye, direction, distance) =>
    !!ray.set(eye, direction).intersectBox(cube, hit) && hit.distanceTo(eye) < distance;
  assert.equal(photoSight(view, open, occluded)(v(0, 1, 0)), false);
  assert.equal(photoSight(view, open, occluded)(v(0, 1, 4)), true);
  assert.equal(photoSight(view, open, occluded)(v(1, 1, 0)), true);
});

test("an automatic preview rejects a hidden face even with the rest of the fly visible", () => {
  const fly = {
    object: new THREE.Group(),
    anchor: (name, out) => out.set(0, 0.4, name === "head" ? 0.5 : 0),
  } satisfies Pick<FlyModelWithRig, "object" | "anchor">;
  const view = camera();
  const preview = new FramingPreview();
  const cube = (_eye: THREE.Vector3, _ray: THREE.Vector3, distance: number) => distance < 4.6;
  assert.equal(preview.score(view, fly, open, false, 0, cube, 0, 0, true), null);
  assert.equal(preview.score(view, fly, open, false, 0, cube)?.visibility, 2 / 3);
});
