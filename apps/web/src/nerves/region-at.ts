import * as THREE from "three";
import type { FlyModelWithRig } from "@fly/fly";
import type { Frame } from "../display.ts";
import { BENCH_SPLIT, benchLayout, benchMode } from "./panel.ts";
import { partRegions } from "./regions.ts";

const clip = new THREE.Matrix4();
const point = new THREE.Vector4();
const regions = partRegions();
let projected = new Float32Array(0);

/** Match the nerve shader, including joint motion at the neck and legs. */
export function nervePoint(model: FlyModelWithRig, i: number, out: THREE.Vector4, joints: Float32Array = model.rig.joints) {
  const { position, aJoint } = model.nerves.geometry.attributes;
  const j = aJoint.getX(i) * 12;
  const u = position.getX(i), v = position.getY(i), w = position.getZ(i);
  return out.set(
    joints[j] * u + joints[j + 1] * v + joints[j + 2] * w + joints[j + 3],
    joints[j + 4] * u + joints[j + 5] * v + joints[j + 6] * w + joints[j + 7],
    joints[j + 8] * u + joints[j + 9] * v + joints[j + 10] * w + joints[j + 11], 1,
  );
}

/**
 * A resting finger, 0…1 across and down the canvas, before any tool offset.
 * The X-ray is posed in its vertex shader, so raycasting the unposed mesh
 * would leave the nerves behind as the fly moves. Project that same pose only
 * while inspecting it. Return a REGIONS index, or -1 off the nervous system.
 */
export function regionAt(model: FlyModelWithRig, camera: THREE.Camera, frame: Frame, x: number, y: number): number {
  if (!(model.nerves.xray > 0)) return -1;
  const vertex = nerveAt(model, camera, frame, x, y, 7);
  return vertex < 0 ? -1 : regions[model.nerves.geometry.attributes.aInfo.getX(vertex)];
}

/** The right pane is the same anatomy in its resting pose. A second
 * selection can reach through the highlighted surface to a deeper layer. */
export function partAt(model: FlyModelWithRig, camera: THREE.Camera, frame: Frame, x: number, y: number, selected = -1, precise = false) {
  const vertex = nerveAt(model, camera, frame, x, y, precise ? 2 : frame.coarse ? 10 : 5, true, selected);
  return vertex < 0 ? -1 : model.nerves.geometry.attributes.aInfo.getX(vertex);
}

/** Keep a vertex so a lens can follow the same tissue after the fly turns. */
export function nerveAt(model: FlyModelWithRig, camera: THREE.Camera, frame: Frame, x: number, y: number, slop: number,
  all = false, selected = -1) {
  if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return -1;
  const geometry = model.nerves.geometry;
  const { position, aInfo } = geometry.attributes;
  const index = geometry.index!;
  const { width, height } = frame.design;
  const bench = all && x >= BENCH_SPLIT && benchMode(frame) ? benchLayout(frame) : null;
  if (bench && (x * width < bench.x || x * width > bench.x + bench.w || y * height < bench.y || y * height > bench.y + bench.h)) return -1;
  model.object.updateWorldMatrix(true, false);
  camera.updateWorldMatrix(true, false);
  clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(model.object.matrixWorld);
  if (projected.length < position.count * 3) projected = new Float32Array(position.count * 3);
  const p = projected;
  // A little slop beside a hairline nerve, never ahead of an actual hit.
  let nearest = slop * slop, picked = -1;
  for (let i = 0; i < position.count; i++) {
    const part = aInfo.getX(i);
    if (part < 0 || (!all && regions[part] < 0)) continue;
    const k = i * 3;
    if (bench) {
      nervePoint(model, i, point, model.nerves.rest);
      p[k] = bench.x + bench.w / 2 - point.x * bench.scale - x * width;
      p[k + 1] = y * height - bench.y - (0.60 - point.z) * bench.scale;
      p[k + 2] = -point.y;
    } else {
      nervePoint(model, i, point).applyMatrix4(clip);
      if (point.w <= 0 || Math.abs(point.z) > point.w) {
        p[k + 2] = Infinity;
        continue;
      }
      p[k] = width * (0.5 - x + 0.5 * point.x / point.w);
      p[k + 1] = height * (y - 0.5 + 0.5 * point.y / point.w);
      p[k + 2] = point.z / point.w;
    }
    const dx = p[k], dy = p[k + 1];
    const d = dx * dx + dy * dy;
    if (d < nearest) {
      nearest = d;
      picked = i;
    }
  }
  let front = Infinity;
  for (let i = 0; i < index.count; i += 3) {
    const vertex = index.getX(i);
    const part = aInfo.getX(vertex);
    if (part < 0 || (!all && regions[part] < 0)) continue;
    const a = vertex * 3, b = index.getX(i + 1) * 3, c = index.getX(i + 2) * 3;
    // Signed areas around the finger (the origin) reject back faces too.
    const ab = p[a] * p[b + 1] - p[b] * p[a + 1];
    if (ab < 0) continue;
    const bc = p[b] * p[c + 1] - p[c] * p[b + 1];
    if (bc < 0) continue;
    const ca = p[c] * p[a + 1] - p[a] * p[c + 1];
    if (ca < 0 || ab + bc + ca <= 0) continue;
    // The transparent rind only draws the outline around the central brain.
    const depth = (bc * p[a + 2] + ca * p[b + 2] + ab * p[c + 2]) / (ab + bc + ca)
      + (part === selected ? 6 : model.nerves.parts[part].kind === "rind" ? 3 : 0);
    if (depth < front) {
      front = depth;
      // Choose the corner with the largest barycentric weight.
      picked = bc >= ca && bc >= ab ? vertex : ca >= ab ? b / 3 : c / 3;
    }
  }
  return picked;
}
