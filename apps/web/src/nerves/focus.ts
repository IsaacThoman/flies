import * as THREE from "three";
import type { FlyModelWithRig } from "@fly/fly";
import { uiPreferences } from "@fly/ui";
import type { Frame } from "../display.ts";
import { nerveAt, nervePoint } from "./region-at.ts";

/** The close-up travels with the fly. Smooth the pose in body coordinates
 * so a twitch doesn't shake the lens and a take-off doesn't leave it behind. */
export class NerveFocus {
  readonly #head = new Float64Array(3);
  readonly #point = new THREE.Vector4();
  readonly #local = new THREE.Vector3();
  readonly #eye = new THREE.Vector3();
  #vertex = -1;
  #started = false;
  #x = Infinity;
  #y = Infinity;
  depth = 0;

  reset() {
    this.centre();
    this.#started = false;
  }

  centre() {
    this.#vertex = -1;
    this.#x = this.#y = Infinity;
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

  inCamera(model: FlyModelWithRig, camera: THREE.Camera, dt: number) {
    const target = this.#point;
    if (this.#vertex < 0) {
      model.rig.anchorLocal("head", this.#head);
      target.set(this.#head[0], this.#head[1], this.#head[2], 1);
    } else nervePoint(model, this.#vertex, target);
    const follow = this.#started && !uiPreferences.reduceMotion ? 1 - Math.exp(-dt / 0.07) : 1;
    this.#started = true;
    this.#local.lerp(target, follow);
    model.object.updateWorldMatrix(true, false);
    // Smooth the framing, but measure the tissue where it is this frame.
    this.depth = -target.applyMatrix4(model.object.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
    return this.#eye.copy(this.#local).applyMatrix4(model.object.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
  }
}
