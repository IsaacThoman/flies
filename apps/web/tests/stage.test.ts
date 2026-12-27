import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { compileVisible, worldSamples } from "../src/stage.ts";

test("the opening compiles only visible meshes in their own lighting, without moving them", () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 100);
  const group = new THREE.Group();
  group.position.z = -10;
  scene.add(group, new THREE.HemisphereLight());
  const mesh = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  const inView = mesh(), behind = mesh(), uncullable = mesh(), eyes = mesh(), hidden = mesh();
  behind.position.z = uncullable.position.z = 20;
  uncullable.frustumCulled = false;
  eyes.layers.set(1);
  hidden.material.visible = false;
  const idle = new THREE.Group().add(mesh());
  idle.visible = false;
  group.add(inView, behind, uncullable, eyes, hidden, idle);
  const queued: THREE.Object3D[] = [];
  compileVisible({
    compile(object, view, target) {
      assert.equal(view, camera);
      assert.equal(target, scene);
      assert.equal(object.parent, group);
      queued.push(object);
      return new Set();
    },
  }, scene, camera);
  assert.deepEqual(queued, [inView, uncullable]);
});

test("software rasterizers stay single-sampled even when they advertise 4× coverage", () => {
  for (const name of ["ANGLE (Google, Vulkan SwiftShader Device)", "llvmpipe (LLVM)", "softpipe"]) {
    for (const debug of [true, false]) {
      const gl = {
        RENDERER: 1,
        getExtension: () => debug ? { UNMASKED_RENDERER_WEBGL: 2 } : null,
        getParameter: (key: number) => key === (debug ? 2 : 1) ? name : "WebGL",
        getInternalformatParameter: () => new Int32Array([4, 2]),
      } as unknown as WebGL2RenderingContext;
      assert.equal(worldSamples(gl), 0, name);
    }
  }
});

test("multisampling needs a shared color and depth count, up to four samples", () => {
  const samples = (depth: number[]) => worldSamples({
    SRGB8_ALPHA8: 1,
    DEPTH_COMPONENT24: 2,
    getExtension: () => null,
    getParameter: () => "GPU",
    getInternalformatParameter: (_target: number, format: number) => new Int32Array(format === 1 ? [8, 4, 2] : depth),
  } as unknown as WebGL2RenderingContext);
  assert.equal(samples([8, 4, 2]), 4);
  assert.equal(samples([8, 2]), 2);
  assert.equal(samples([8, 1]), 0);
});
