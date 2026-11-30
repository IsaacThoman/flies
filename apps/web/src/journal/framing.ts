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

class Sight {
  readonly projection = new THREE.Matrix4();
  readonly ndc = new THREE.Vector4();
  readonly eye = new THREE.Vector3();
  readonly ray = new THREE.Vector3();
  readonly hit: RayHit = { point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 }, solid: -1, t: 0 };

  view(camera: THREE.Camera) {
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
  }

  visible(p: Vec3, world: Pick<World, "raycast">, occluded?: PhotoOcclusion) {
    const { ndc, eye, ray } = this;
    ndc.set(p.x, p.y, p.z, 1).applyMatrix4(this.projection);
    if (ndc.w <= 0 || Math.max(Math.abs(ndc.x), Math.abs(ndc.y), Math.abs(ndc.z)) > ndc.w) return false;
    const distance = ray.set(p.x - eye.x, p.y - eye.y, p.z - eye.z).length();
    if (distance <= 0) return false;
    ray.multiplyScalar(1 / distance);
    return !world.raycast(eye, ray, this.hit, distance) && !occluded?.(eye, ray, distance);
  }
}

/** Checks another subject's position in the same view as the followed fly. */
export function photoSight(camera: THREE.Camera, world: Pick<World, "raycast">, occluded?: PhotoOcclusion) {
  const sight = new Sight();
  sight.view(camera);
  return (p: Vec3) => sight.visible(p, world, occluded);
}

type Score = { -readonly [K in keyof FramingScore]: FramingScore[K] };
const emptyScore = (): Score => ({ stars: 1, inFrame: false, fill: 0, size: 0, facing: 0, visibility: 0, sharpness: 0 });

export function framingQuality({ size, facing, visibility, sharpness }: FramingScore) {
  return 0.37 * size + 0.18 * facing + 0.28 * visibility + 0.17 * sharpness;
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
  return measureFraming(camera, fly, world, speed, turn, veil, occluded, new Sight(), emptyScore())!;
}

function measureFraming(
  camera: THREE.Camera,
  fly: ReturnType<FlyModelWithRig["photoPose"]>,
  world: Pick<World, "raycast">,
  speed: number,
  turn: number,
  veil: number,
  occluded: PhotoOcclusion | undefined,
  sight: Sight,
  out: Score,
  ranked = false,
): FramingScore | null {
  sight.view(camera);
  const { projection, ndc, eye, ray } = sight;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let inFrame = fly.bounds.length > 0;
  for (let i = 0; i < fly.bounds.length; i++) {
    const p = fly.bounds[i];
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
  if (ranked && (!inFrame || size <= 0)) return null;
  ray.subVectors(eye, fly.head).normalize();
  const facing = unit(0.5 + 0.5 * ray.dot(fly.forward));
  let clear = 0;
  for (let i = 0; i < fly.samples.length; i++) {
    if (sight.visible(fly.samples[i], world, occluded)) clear++;
    // For an automatic print the face needs to read, even if the body is clear.
    else if (ranked && i === 0) return null;
  }
  const visibility = clear / Math.max(1, fly.samples.length) * (1 - unit(veil));
  // Translation is in body lengths per second and rotation in radians per second.
  const sharpness = unit((26 - Math.hypot(speed, turn)) / 22);
  out.inFrame = inFrame;
  out.fill = fill;
  out.size = size;
  out.facing = facing;
  out.visibility = visibility;
  out.sharpness = sharpness;
  const quality = framingQuality(out);
  out.stars = inFrame && visibility >= 0.99 && size >= 0.65 && quality >= 0.84 ? 3
    : visibility >= 0.6 && size >= 0.15 && quality >= 0.52 ? 2 : 1;
  return out;
}

/** Live framing only needs a silhouette estimate. The shutter still uses
 * every articulated joint, including moving wings and limbs. */
export class FramingPreview {
  readonly #sight = new Sight();
  readonly #score = emptyScore();
  readonly #bounds = Array.from({ length: 8 }, () => new THREE.Vector3());
  readonly #head = new THREE.Vector3();
  readonly #back = new THREE.Vector3();
  readonly #abdomen = new THREE.Vector3();
  readonly #forward = new THREE.Vector3();
  readonly #pose = { bounds: this.#bounds, head: this.#head, forward: this.#forward, samples: [this.#head, this.#back, this.#abdomen] };

  /** Read before the next preview reuses the score's storage. */
  score(camera: THREE.Camera, fly: Pick<FlyModelWithRig, "object" | "anchor">, world: Pick<World, "raycast">, airborne: boolean, veil: number, occluded?: PhotoOcclusion, speed = 0, turn = 0, ranked = false) {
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
    return measureFraming(camera, this.#pose, world, speed, turn, veil, occluded, this.#sight, this.#score, ranked);
  }
}
