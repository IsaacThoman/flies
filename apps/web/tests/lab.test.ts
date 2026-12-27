import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { LAB_DECOR, LAB_PATCHES } from "@fly/world";
import { buildBench } from "../src/places/lab/bench.ts";
import { paperTexture, scaleRegion } from "../src/places/lab/paper.ts";
import { disposeAll } from "../src/scene/build.ts";
import { blankCanvas, writtenOn } from "./canvas.ts";

test("the lab's printed scale measures real millimetres on the bench", () => {
  const g = blankCanvas();
  (globalThis as { document?: unknown }).document = { createElement: () => ({ getContext: () => g }) };
  const map = paperTexture();
  // Measure in the cropped region actually wrapped onto the strip. A
  // repacked atlas or a wider piece of tape must not stretch its markings.
  const pixels = (scaleRegion.u1 - scaleRegion.u0) * map.image.width;
  const label = (text: string) => {
    const mark = writtenOn(g).find((word) => word.text === text);
    assert.ok(mark, `missing ${text} on the ruler`);
    return mark.x * LAB_DECOR.scale.width / pixels;
  };
  for (const mm of [5, 10]) assert.ok(Math.abs(label(String(mm)) - label("0") - mm) < 0.01);
  assert.ok(label("mm") > label("10"));
  map.dispose();
});

test("the fly sees the same smooth rim around each spill as the player", (t) => {
  (globalThis as { document?: unknown }).document = { createElement: () => ({ getContext: blankCanvas }) };
  const set = buildBench();
  t.after(() => disposeAll(set.group));
  const ray = new THREE.Raycaster();
  const spills = LAB_PATCHES.filter(p => p.name === "fly food");
  assert.ok(spills.length > 0);
  for (const { x, z, r } of spills) {
    ray.set(new THREE.Vector3(x, 0.5, z), new THREE.Vector3(0, -1, 0));
    const [hit] = ray.intersectObjects(set.seen);
    assert.ok(hit?.point.y > 0 && hit.object instanceof THREE.Mesh && hit.object.layers.isEnabled(0));
    // The batch splits triangles again. Adjacent faces must still agree
    // on the direction of the reflection at every point they share.
    const { position, normal } = hit.object.geometry.attributes;
    const normals = new Map<string, THREE.Vector3>();
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      if (y < 1e-4 || y > 0.5 || Math.hypot(position.getX(i) - x, position.getZ(i) - z) > 2 * r) continue;
      const key = `${position.getX(i)},${y},${position.getZ(i)}`;
      const n = new THREE.Vector3().fromBufferAttribute(normal, i);
      const other = normals.get(key);
      if (other) assert.ok(other.dot(n) > 0.9999, `split highlight at ${key}`);
      else normals.set(key, n);
    }
    assert.ok(Array.from(normals.values()).some(n => n.y > 0 && n.y < 0.9), "a rounded edge above the bench");
  }
});
