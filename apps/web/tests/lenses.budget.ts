import assert from "node:assert/strict";
import { test } from "node:test";
import type * as THREE from "three";
import { eyesFixture } from "./eyes-fixture.ts";
import { measureUi } from "./ui-budget.ts";

const FRAMES = 96_000;

test("unfolding and reversing the eyes at 720p leaves the mesh, facet positions and caption alone", async (t) => {
  const { camera, eyes, view, maps, dispose } = eyesFixture();
  t.after(dispose);
  view.update(1, false, camera);
  const geometry = maps.geometry;
  const texture = maps.material.uniforms.names.value as THREE.CanvasTexture;
  const offsets = geometry.getAttribute("offset") as THREE.InstancedBufferAttribute;
  const words = texture.version, positions = offsets.version;
  let frame = 0;
  const step = () => {
    if (frame % 3 === 0) eyes.updates++;
    view.update(1 - Math.abs(1 - (frame++ % 108) / 54), false, camera);
  };
  for (let i = 0; i < FRAMES; i++) step();
  const measured = await measureUi(t, step, FRAMES, "Eyes").finally(() => {
    assert.equal(view.mesh.children.length, 1);
    assert.equal(maps.geometry, geometry);
    assert.equal(geometry.groups.length, 0);
    assert.equal(offsets.version, positions);
    assert.equal(texture.version, words);
  });
  if (measured === undefined) return;
  assert.ok(measured < 0.0012, `${measured.toFixed(5)} M5 Pro CPU ms a frame, budget 0.0012`);
});
