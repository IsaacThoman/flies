import * as THREE from "three";
import type { FlyModelWithRig } from "@fly/fly";
import type { RayHit, Vec3, World } from "@fly/world";

export type Stars = 1 | 2 | 3;

/** Criterion values are in [0, 1]. Fill is the larger of the frame's
 * horizontal and vertical fractions covered by the fly's bounds. */
export type FramingScore = Readonly<{
  stars: Stars;
  inFrame: boolean;
  fill: number;
  size: number;
  facing: number;
  visibility: number;
  sharpness: number;
}>;

export type PhotoAssessment = Readonly<{ score: FramingScore; matches: readonly string[] }>;

export type PhotoOcclusion = (eye: THREE.Vector3, ray: THREE.Vector3, distance: number) => boolean;

const unit = (n: number) => Math.max(0, Math.min(1, n));

/** Checks another subject's position in the same view as the followed fly. */
export function photoSight(camera: THREE.Camera, world: Pick<World, "raycast">, occluded?: PhotoOcclusion) {
  const projection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const ndc = new THREE.Vector4();
  const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  const ray = new THREE.Vector3();
  const hit: RayHit = { point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 }, solid: -1, t: 0 };
  return (p: Vec3) => {
    ndc.set(p.x, p.y, p.z, 1).applyMatrix4(projection);
    if (ndc.w <= 0 || Math.max(Math.abs(ndc.x), Math.abs(ndc.y), Math.abs(ndc.z)) > ndc.w) return false;
    const distance = ray.set(p.x - eye.x, p.y - eye.y, p.z - eye.z).length();
    if (distance <= 0) return false;
    ray.multiplyScalar(1 / distance);
    return !world.raycast(eye, ray, hit, distance) && !occluded?.(eye, ray, distance);
  };
}

/** The visible pose at the shutter. World collision geometry approximates
 * occlusion, and motion is a proxy for steadiness in the captured frame. */
export function scoreFraming(
  camera: THREE.Camera,
  fly: ReturnType<FlyModelWithRig["photoPose"]>,
  world: Pick<World, "raycast">,
  speed: number,
  turn: number,
  veil = 0,
  occluded?: PhotoOcclusion,
): FramingScore {
  const projection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const ndc = new THREE.Vector4();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let inFrame = fly.bounds.length > 0;
  for (const p of fly.bounds) {
    ndc.set(p.x, p.y, p.z, 1).applyMatrix4(projection);
    if (ndc.w <= 0 || Math.abs(ndc.z) > ndc.w) {
      inFrame = false;
      continue;
    }
    const x = ndc.x / ndc.w, y = ndc.y / ndc.w;
    minX = Math.min(x, minX);
    maxX = Math.max(x, maxX);
    minY = Math.min(y, minY);
    maxY = Math.max(y, maxY);
    if (Math.abs(x) > 1 || Math.abs(y) > 1) inFrame = false;
  }
  const fill = unit(Math.max(maxX - minX, maxY - minY) / 2);
  // Wide shots can read well. Leave some breathing room at the large end.
  const size = Math.min(unit((fill - 0.035) / 0.215), unit((0.98 - fill) / 0.28));
  const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  const ray = new THREE.Vector3().subVectors(eye, fly.head).normalize();
  const facing = unit(0.5 + 0.5 * ray.dot(fly.forward));
  const visible = photoSight(camera, world, occluded);
  let clear = 0;
  for (const p of fly.samples) if (visible(p)) clear++;
  const visibility = clear / Math.max(1, fly.samples.length) * (1 - unit(veil));
  // Translation is in body lengths per second and rotation in radians per second.
  const sharpness = unit((26 - Math.hypot(speed, turn)) / 22);
  const quality = 0.37 * size + 0.18 * facing + 0.28 * visibility + 0.17 * sharpness;
  const stars = inFrame && visibility >= 0.99 && size >= 0.65 && quality >= 0.84 ? 3
    : visibility >= 0.6 && size >= 0.15 && quality >= 0.52 ? 2 : 1;
  return { stars, inFrame, fill, size, facing, visibility, sharpness };
}

/** Live framing only needs a silhouette estimate. The shutter still uses
 * every articulated joint, including moving wings and limbs. */
export class FramingPreview {
  readonly #bounds = Array.from({ length: 8 }, () => new THREE.Vector3());
  readonly #head = new THREE.Vector3();
  readonly #back = new THREE.Vector3();
  readonly #abdomen = new THREE.Vector3();
  readonly #forward = new THREE.Vector3();
  readonly #pose = { bounds: this.#bounds, head: this.#head, forward: this.#forward, samples: [this.#head, this.#back, this.#abdomen] };

  score(camera: THREE.Camera, fly: FlyModelWithRig, world: Pick<World, "raycast">, airborne: boolean, veil: number, occluded?: PhotoOcclusion) {
    fly.anchor("head", this.#head);
    fly.anchor("back", this.#back);
    const matrix = fly.object.matrixWorld;
    this.#abdomen.set(0, 0.26, -0.38).applyMatrix4(matrix);
    this.#forward.set(0, 0, 1).transformDirection(matrix);
    // In body lengths, with room for the feet and wings when spread.
    const halfWidth = airborne ? 0.85 : 0.42;
    for (let i = 0; i < this.#bounds.length; i++) {
      this.#bounds[i].set(i & 1 ? halfWidth : -halfWidth, i & 2 ? 0.58 : 0.03, i & 4 ? 0.55 : -0.63).applyMatrix4(matrix);
    }
    return scoreFraming(camera, this.#pose, world, 0, 0, veil, occluded);
  }
}
