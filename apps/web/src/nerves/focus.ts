import * as THREE from "three";
import { FLY_LENGTH } from "@fly/body";
import type { FlyModelWithRig } from "@fly/fly";
import { uiPreferences } from "@fly/ui";
import { BRAIN_ZOOM } from "../depth.ts";
import type { Frame } from "../display.ts";
import { StructureBounds } from "./bounds.ts";
import { nerveAt, nervePoint } from "./region-at.ts";

const TRAVEL = 0.38;
const MAX_ZOOM = 96;

/** A pinch has a point of interest. A tap has a whole, named structure.
 * Keep the pinch anchor intact underneath so Back restores that exact view. */
export class NerveFocus {
  readonly #head = new Float64Array(3);
  readonly #point = new THREE.Vector4();
  readonly #local = new THREE.Vector3();
  readonly #eye = new THREE.Vector3();
  readonly #from = new THREE.Vector3();
  readonly #target = new THREE.Vector3();
  #vertex = -1;
  #started = false;
  #x = Infinity;
  #y = Infinity;
  #bounds: StructureBounds | null = null;
  #travel = 1;
  #fromZoom = BRAIN_ZOOM;
  #pinch = 1;
  #fit = BRAIN_ZOOM;
  zoom = BRAIN_ZOOM;
  depth = 0;

  get bounds() { return this.#bounds; }
  get part() { return this.#bounds?.part ?? -1; }

  reset() {
    this.centre();
    this.#started = false;
    this.#bounds = null;
    this.#travel = this.#pinch = 1;
    this.zoom = BRAIN_ZOOM;
  }

  centre() {
    this.#vertex = -1;
    this.#x = this.#y = Infinity;
  }

  select(model: FlyModelWithRig, part: number) {
    if (part === this.part || (part !== -1 && !model.nerves.parts[part])) return;
    this.#bounds = part < 0 ? null : new StructureBounds(model.nerves, part);
    this.#pinch = 1;
    this.#from.copy(this.#local);
    this.#fromZoom = this.zoom;
    this.#travel = this.#started ? 0 : 1;
  }

  /** Return just the unused outward motion for the ordinary zoom rail. */
  magnify(factor: number) {
    if (!this.#bounds) return factor;
    const lower = Math.min(BRAIN_ZOOM, this.#fit * 0.6);
    const requested = this.#fit * this.#pinch / factor;
    this.#pinch = Math.min(MAX_ZOOM, Math.max(lower, requested)) / this.#fit;
    return requested < lower ? lower / requested : 1;
  }

  pick(model: FlyModelWithRig, camera: THREE.Camera, frame: Frame, x: number, y: number) {
    // Repeated wheel events and the wobble of a pinch are one choice.
    // Re-picking through the moving image would jump from nerve to nerve.
    const px = x * frame.design.width, py = y * frame.design.height;
    if (Math.hypot(px - this.#x, py - this.#y) < 24) return;
    this.#x = px;
    this.#y = py;
    this.#vertex = nerveAt(model, camera, frame, x, y, frame.coarse ? 16 : 9);
  }

  inCamera(model: FlyModelWithRig, camera: THREE.Camera, dt: number, span: number, size: number, distance: number) {
    const target = this.#target;
    if (this.#bounds) this.#bounds.centre(model.rig.joints, target);
    else if (this.#vertex < 0) {
      model.rig.anchorLocal("head", this.#head);
      target.fromArray(this.#head);
    } else {
      const v = nervePoint(model, this.#vertex, this.#point);
      target.set(v.x, v.y, v.z);
    }
    model.object.updateWorldMatrix(true, false);
    this.depth = -this.#eye.copy(target).applyMatrix4(model.object.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
    // Fit the rest span, not a projected box that breathes with every turn.
    // Correct for perspective as the part swings toward or away from us.
    this.#fit = this.#bounds ? THREE.MathUtils.clamp(0.56 * span * this.depth /
      (FLY_LENGTH * Math.max(0.001, this.#bounds.span) * size * distance), 1.25, MAX_ZOOM / 2) : BRAIN_ZOOM;
    this.#travel = uiPreferences.reduceMotion ? 1 : Math.min(1, this.#travel + dt / TRAVEL);
    const t = THREE.MathUtils.smoothstep(this.#travel, 0, 1);
    const goal = Math.min(MAX_ZOOM, this.#fit * this.#pinch);
    if (t < 1) {
      // Pull out briefly on the way to a distant structure. This keeps the
      // intervening anatomy readable even when both endpoints are tiny.
      const arc = this.#from.distanceTo(target) * FLY_LENGTH * size * Math.min(goal, this.#fromZoom) / span;
      this.zoom = this.#fromZoom * (goal / this.#fromZoom) ** t / (1 + 4 * t * (1 - t) * Math.min(4, arc * 0.5));
      this.#local.lerpVectors(this.#from, target, t);
    } else {
      this.zoom = goal;
      const follow = !this.#bounds && this.#started && !uiPreferences.reduceMotion ? 1 - Math.exp(-dt / 0.07) : 1;
      this.#local.lerp(target, follow);
    }
    this.#started = true;
    return this.#eye.copy(this.#local).applyMatrix4(model.object.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
  }
}
