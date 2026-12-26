import assert from "node:assert/strict";
import { test } from "node:test";
import type { TestContext } from "node:test";
import * as THREE from "three";
import { EYE_COLUMNS, EYE_GEOMETRY, facetDirection } from "@fly/brain";
import type { EyeMap } from "@fly/brain";
import { standInEyes } from "@fly/body";
import { uiPreferences } from "@fly/ui";
import { depthLayout } from "../src/depth.ts";
import { TV_FRAME, frameFor } from "../src/display.ts";
import { benchMode, eyesProgress } from "../src/eyes/inset.ts";
import { FIRST_FACET, eyesLayout, facetGrid } from "../src/eyes/map.ts";
import { benchLayout } from "../src/nerves/panel.ts";
import { drawEyesLabels } from "../src/ui/eyes-labels.ts";
import { blankCanvas, writtenOn } from "./canvas.ts";
import { eyesFixture } from "./eyes-fixture.ts";
import { frames } from "./shapes.ts";

const eye = (side: "left" | "right") => ({ directions: Float32Array.from(EYE_COLUMNS[side].flatMap(([a, b]) => facetDirection(side, a, b))) });
const map: EyeMap = { left: eye("left"), right: eye("right"), acceptance: 0.05 };
const grid = facetGrid(map);
const standIn = facetGrid(standInEyes());
const close = (a: number, b: number, m = "") => assert.ok(Math.abs(a - b) < 1e-5, m + " " + a + " vs " + b);

test("every facet retains its brightness index and the original optic lattice, forward edges facing each other and dorsal up", () => {
  const offsets = grid.offsets;
  let first = FIRST_FACET;
  for (const side of ["left", "right"] as const) {
    const columns = EYE_COLUMNS[side];
    const centre = columns.findIndex(([a, b]) => a === EYE_GEOMETRY.centre[0] && b === EYE_GEOMETRY.centre[1]);
    assert.ok(centre >= 0);
    const c = 3 * (first + centre);
    for (let i = 0; i < columns.length; i++) {
      const [a, b] = columns[i];
      const q = a - EYE_GEOMETRY.centre[0], p = b - EYE_GEOMETRY.centre[1];
      const k = 3 * (first + i);
      assert.equal(offsets[k + 2], side === "left" ? 0 : 1);
      close(offsets[k] - offsets[c], (side === "left" ? 1 : -1) * (q - p) * Math.sqrt(3) / 2);
      close(offsets[k + 1] - offsets[c + 1], -(q + p) / 2);
    }
    first += columns.length;
  }
  assert.equal(offsets.length, 3 * first);
  for (const g of [grid, standIn]) for (let i = FIRST_FACET * 3; i < g.offsets.length; i += 3) {
    assert.ok(Math.abs(g.offsets[i]) + 1 / Math.sqrt(3) <= g.width / 2 + 1e-5);
    assert.ok(Math.abs(g.offsets[i + 1]) + 0.5 <= g.height / 2 + 1e-5);
  }
});

test("the camera finishes before dimming, the dim finishes before unfolding, and the same Fader value always restores the same frame", () => {
  const out = new THREE.Vector4();
  const at = (e: number, fade = false) => eyesProgress(e, fade, 1, out).toArray();
  assert.deepEqual(at(0.35), [0, 0, 0, 0]);
  assert.deepEqual(at(0.45), [0, 1, 0, 0]);
  const halfway = at(0.675);
  close(halfway[0], 0.5);
  assert.deepEqual(halfway.slice(1), [1, 1, 0]);
  assert.deepEqual(at(0.9), [1, 1, 1, 0]);
  assert.deepEqual(at(1), [1, 1, 1, 1]);
  assert.deepEqual(at(0.675), halfway);
  assert.deepEqual(at(0), [0, 0, 0, 0]);
  for (let i = 0; i <= 10; i++) {
    const [travel, field, facets, names] = at(i / 10, true);
    assert.equal(travel, 1);
    assert.equal(field, facets);
    assert.equal(field, names);
    close(field + at(1 - i / 10, true)[1], 1);
  }
});

test("both maps and only the necessary words fit clear of the Tray, Fader and safe area at both type sizes", (t) => {
  const original = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = original; });
  for (const textScale of [1, 1.2]) {
    uiPreferences.textScale = textScale;
    for (const [name, frame] of [["TV", TV_FRAME] as const, ...frames()]) {
      const { design, safe } = frame;
      const bench = benchMode(frame);
      const trayTop = design.height - safe.bottom - (frame === TV_FRAME ? 100 : frame.coarse ? 112 : 108);
      const fader = depthLayout(frame, trayTop, bench);
      for (const pictureOnly of [false, true]) {
        const g = pictureOnly ? standIn : grid;
        const l = eyesLayout(frame, trayTop, fader.x, g, pictureOnly, fader.y);
        const above = l.cy + g.height * l.pitch / 2 < fader.y;
        const left = Math.max(safe.left, l.split), right = bench || above ? design.width - safe.right : fader.x;
        if (bench) assert.ok(fader.x + fader.w <= l.split);
        assert.ok(l.pitch > 0 && l.apart > l.pitch * g.width, name);
        assert.ok(l.cx - (l.apart + g.width * l.pitch) / 2 >= left, name);
        assert.ok(l.cx + (l.apart + g.width * l.pitch) / 2 <= right, name);
        assert.ok(l.cy - g.height * l.pitch / 2 >= safe.top, name);
        assert.ok(l.labelY >= safe.top && l.labelY + l.caption < l.cy - g.height * l.pitch / 2, name);
        const bottom = l.cy + g.height * l.pitch / 2;
        if (bench) {
          close(l.labelY - safe.top, design.height - safe.bottom - bottom, name);
          close(l.cx, (l.split + design.width - safe.right) / 2, name);
        } else assert.ok(bottom < trayTop, name);
        const canvas = blankCanvas();
        drawEyesLabels(canvas, l, pictureOnly);
        const words = writtenOn(canvas);
        assert.deepEqual(words.map((w) => w.text), pictureOnly ? ["Left", "Right", "Picture only"] : ["Left", "Right"]);
        close(words[0].x, (l.span - l.apart) / 2);
        close(words[1].x, (l.span + l.apart) / 2);
        for (const w of words) {
          const x = l.cx - l.span / 2 + w.x;
          assert.equal(w.align, "center");
          assert.ok(w.size >= 14 && w.x >= w.width / 2 && w.x + w.width / 2 <= l.span, name);
          assert.ok(x - w.width / 2 >= left && x + w.width / 2 <= right, name);
          assert.ok(w.y >= w.size / 2 && w.y + w.size / 2 <= l.caption, name);
        }
      }
    }
  }
});

test("upright maps can centre over the fly only when the entire picture clears the Fader", () => {
  const phone = frameFor(390, 844, { top: 47, bottom: 34, left: 0, right: 0 }, true);
  const left = phone.design.width - 44;
  const trayTop = phone.design.height - phone.safe.bottom - 112;
  const above = eyesLayout(phone, trayTop, left, grid, false, trayTop - 180);
  const beside = eyesLayout(phone, trayTop, left, grid, false, 150);
  close(above.cx, phone.design.width / 2);
  assert.ok(above.cy + grid.height * above.pitch / 2 < trayTop - 180);
  assert.ok(beside.cx + beside.span / 2 < left);
  assert.ok(above.pitch > beside.pitch);
});

test("landscape phones flank the fly with legible maps clear of the tool name, even with Picture only", (t) => {
  const original = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = original; });
  for (const textScale of [1, 1.2]) {
    uiPreferences.textScale = textScale;
    for (const [width, height, inset, bottom, minWidth] of [
      [758, 320, 47, 17, 90], [667, 375, 0, 0, 125], [852, 393, 59, 21, 125], [568, 320, 0, 0, 75],
    ]) {
      const frame = frameFor(width, height, { left: inset, right: inset, top: 0, bottom }, true);
      const { design, safe, unit } = frame;
      const trayTop = design.height - safe.bottom - 112;
      const rail = depthLayout(frame, trayTop, false);
      for (const g of [grid, standIn]) {
        const l = eyesLayout(frame, trayTop, rail.x, g, true, rail.y);
        const name = `${width}×${height} at ${textScale}×`;
        assert.deepEqual(l, eyesLayout(frame, trayTop, rail.x, g, false, rail.y), name);
        const w = g.width * l.pitch, h = g.height * l.pitch;
        assert.ok(w * unit >= minWidth && l.pitch * unit >= 2.5, name);
        close(l.cx, design.width / 2, name);
        assert.ok(l.apart - w >= trayTop - 1e-5, name);
        assert.ok(l.cy - h / 2 >= safe.top && l.cy + h / 2 < trayTop - 38, name);
        assert.ok(l.cx - l.span / 2 >= safe.left && l.cx + l.span / 2 <= rail.x, name);
        assert.ok(l.clearAt > l.labelY + l.caption && l.clearAt < trayTop * 0.6, name);

        const canvas = blankCanvas();
        drawEyesLabels(canvas, l, true);
        const [left, right, picture] = writtenOn(canvas);
        const map = (l.span - l.apart) / 2;
        assert.ok(left.x >= left.width / 2 && right.x + right.width / 2 <= l.span, name);
        assert.ok(left.x + left.width / 2 < picture.x - picture.width / 2, name);
        assert.ok(picture.x + picture.width / 2 < right.x - right.width / 2, name);
        close(picture.y, left.y, name);
        if (l.labelY + l.caption < l.cy - h / 2) {
          close(left.x, map, name);
          close(right.x, l.span - map, name);
        } else {
          assert.ok(left.x + left.width / 2 < map - w / 2, name);
          assert.ok(right.x - right.width / 2 > l.span - map + w / 2, name);
          assert.ok(picture.width < l.apart - w, name);
        }
      }
    }
  }
});

test("a nearly square touch window keeps the larger pair above the fly", () => {
  const frame = frameFor(640, 499, undefined, true);
  const trayTop = frame.design.height - 112;
  const rail = depthLayout(frame, trayTop, false);
  const l = eyesLayout(frame, trayTop, rail.x, grid, false, rail.y);
  close(l.cy + grid.height * l.pitch / 2, trayTop / 2 - 4);
  assert.equal(l.clearAt, 0);
});

test("the bench is only for landscape touch layouts with a short side of at least 400 design units", () => {
  assert.equal(benchMode(TV_FRAME), false);
  assert.equal(benchMode(frameFor(1024, 768)), false);
  assert.equal(benchMode(frameFor(768, 1024, undefined, true)), false);
  assert.equal(benchMode(frameFor(850, 499, undefined, true)), false);
  assert.equal(benchMode(frameFor(850, 500, undefined, true)), true);
  assert.equal(benchMode(frameFor(900, 900, undefined, true)), false);
});

test("the bench centres the entire rest pose in the safe right pane, independent of the Tray", (t) => {
  const { view, fly } = fixture(t);
  const { rest, geometry } = fly.nerves;
  const { position, aJoint, aInfo } = geometry.attributes;
  for (const [width, height] of [[512, 500], [1024, 768], [1194, 834], [1376, 1032], [1280, 540]]) {
    const frame = frameFor(width, height, { left: 0, right: 8, top: 24, bottom: 20 }, true);
    const field = benchLayout(frame);
    const right = frame.design.width - frame.safe.right, bottom = frame.design.height - frame.safe.bottom;
    close(field.split, 0.6 * frame.design.width);
    close(field.x - field.split, right - field.x - field.w);
    close(field.y - frame.safe.top, bottom - field.y - field.h);
    assert.ok(field.x > field.split && field.y > frame.safe.top);
    assert.ok(field.w > 0.8 * (right - field.split) || field.h > 0.8 * (bottom - frame.safe.top));

    view.layout(frame, bottom - 112, { width, height });
    const bench = view.mesh.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const { uView, uPicture } = bench.material.uniforms;
    const viewPx = uView.value as THREE.Vector4, clip = uPicture.value as THREE.Vector4;
    close(viewPx.z, viewPx.w);
    // Project the model's actual vertices. The first two triangles are the matte.
    for (let i = 0; i < position.count; i++) {
      if (aInfo.getX(i) < 0) continue;
      const j = aJoint.getX(i) * 12;
      const at = (k: number) => rest[k] * position.getX(i) + rest[k + 1] * position.getY(i) + rest[k + 2] * position.getZ(i) + rest[k + 3];
      const x = viewPx.x - at(j) * viewPx.z, y = viewPx.y - at(j + 8) * viewPx.w;
      assert.ok(x > clip.x + 1 && y > clip.y + 1 && x < clip.z - 1 && y < clip.w - 1, fly.nerves.parts[aInfo.getX(i)].id);
    }
  }
});

function fixture(t: TestContext) {
  const f = eyesFixture(map);
  t.after(f.dispose);
  return f;
}

test("one draw lifts from the posed eyes and updates light only on a completed sample, including a change of followed fly", (t) => {
  const { camera, eyes, light, fly, view, maps } = fixture(t);
  const u = maps.material.uniforms;
  view.update(0.2, false, camera);
  assert.equal(view.watching, true);
  assert.equal(view.mesh.visible, false);
  view.update(0.65, false, camera);
  assert.equal(view.state, "unfold");
  const origins = u.origins.value as THREE.Vector4;
  assert.ok(origins.x < origins.z);
  for (const side of ["leftEye", "rightEye"] as const) {
    const p = fly.anchor(side, new THREE.Vector3()).project(camera);
    close(side === "leftEye" ? origins.x : origins.z, (1 + p.x) * TV_FRAME.design.width / 2);
    close(side === "leftEye" ? origins.y : origins.w, (1 - p.y) * TV_FRAME.design.height / 2);
  }
  const geometry = maps.geometry;
  const samples = geometry.getAttribute("light") as THREE.InstancedBufferAttribute;
  assert.equal(geometry.instanceCount, FIRST_FACET + light.left.length + light.right.length);
  assert.equal(geometry.groups.length, 0);
  assert.equal(samples.getX(FIRST_FACET), 0.25);
  assert.equal(samples.getX(FIRST_FACET + light.left.length), 0.75);
  const version = samples.version;
  const words = u.names.value.version;
  light.right[0] = 0.5;
  view.update(1, false, camera);
  assert.equal(samples.version, version);
  eyes.updates++;
  view.update(0.7, false, camera);
  assert.equal(samples.version, version + 1);
  assert.equal(samples.getX(FIRST_FACET + light.left.length), 0.5);
  eyes.light = { left: light.left.slice().fill(0.125), right: light.right };
  view.update(1, false, camera);
  assert.equal(samples.getX(FIRST_FACET), 0.125);
  assert.equal(u.names.value.version, words);
  assert.equal(maps.geometry, geometry);
  assert.equal(view.state, "eyes");
  view.update(0, false, camera);
  assert.equal(view.state, "hidden");
  assert.equal(view.watching, false);
});

test("airborne or reduced motion uses a fixed fade, with no data drawn before readback or across an eye map change", (t) => {
  const { view, eyes, fly, light, camera, maps, canvas } = fixture(t);
  const anchors = t.mock.method(fly, "anchor");
  eyes.light = null;
  view.update(1, true, camera);
  assert.equal(view.mesh.visible, false);
  assert.equal(view.watching, true);
  eyes.light = light;
  eyes.inUse = false;
  view.update(0.5, true, camera);
  assert.equal(view.state, "fade");
  assert.equal(view.pictureOnly, true);
  assert.deepEqual(writtenOn(canvas).map((w) => w.text), ["Left", "Right", "Picture only"]);
  const old = maps.geometry;
  const next = standInEyes(32);
  eyes.map = next;
  eyes.light = null;
  view.update(0.7, true, camera);
  assert.equal(view.mesh.visible, false);
  eyes.light = { left: new Float32Array(next.left.directions.length / 3), right: new Float32Array(next.right.directions.length / 3) };
  eyes.inUse = true;
  view.update(1, true, camera);
  assert.notEqual(maps.geometry, old);
  assert.equal(view.pictureOnly, false);
  assert.equal(anchors.mock.callCount(), 0);
  view.update(1, true, camera, 0);
  assert.equal(view.mesh.visible || view.watching, false);
});

test("folding back after a turn or take-off fades in place instead of crossing or chasing the fly", (t) => {
  const { view, fly, camera, maps } = fixture(t);
  view.update(1, false, camera);
  fly.object.position.copy(camera.position).addScalar(4);
  view.update(0.7, false, camera);
  const u = maps.material.uniforms;
  assert.equal(view.state, "fade");
  assert.equal(u.progress.value.x, 1);
  assert.ok(u.progress.value.z > 0 && u.progress.value.z < 1);
  assert.ok((u.origins.value as THREE.Vector4).toArray().every(Number.isFinite));
  fly.object.position.set(0, 0, 0);
  fly.object.rotation.y = Math.PI;
  view.update(0.7, false, camera);
  assert.equal(view.state, "fade");
  assert.equal(u.progress.value.x, 1);
  fly.object.rotation.y = 0;
  view.update(0.7, false, camera);
  assert.equal(view.state, "unfold");
});

test("the iPad field draws the live anatomy up to Inside and replaces it with stationary maps, including after rotation", (t) => {
  const { view, fly, camera, maps } = fixture(t);
  const anchors = t.mock.method(fly, "anchor");
  const tablet = frameFor(1024, 768, undefined, true);
  view.layout(tablet, 368, { width: 2048, height: 1536 }, 340);
  view.update(0, false, camera);
  assert.equal(view.state, "bench");
  assert.equal(view.watching, false);
  const bench = view.mesh.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  assert.equal(bench.geometry, fly.nerves.geometry);
  const u = bench.material.uniforms;
  assert.equal(u.uGlow, fly.nerves.glowUniform);
  assert.equal(u.uJoints.value, fly.nerves.rest);
  close(u.uPanel.value.x, 2048 * 0.6);
  close(u.uPanel.value.z, 2048 * 0.4);
  close(u.uPicture.value.y + u.uPicture.value.w, 1536);
  view.update(0.3, false, camera);
  assert.equal(view.state, "fade");
  assert.equal(bench.visible && maps.visible, true);
  view.update(0.5, false, camera);
  assert.equal(bench.visible, false);
  assert.deepEqual(maps.material.uniforms.progress.value.toArray(), [1, 1, 0.5, 0], "the midpoint has visible maps on an opaque field");
  view.update(1, false, camera);
  assert.equal(bench.visible, false);
  assert.equal(maps.visible, true);
  assert.equal(anchors.mock.callCount(), 0);
  view.layout(frameFor(768, 1024, undefined, true), 500);
  view.update(0, false, camera);
  assert.equal(view.mesh.visible || bench.visible, false);
});
