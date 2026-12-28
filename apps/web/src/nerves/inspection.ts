import * as THREE from "three";
import { buildNerves, createNervesFocusMaterial } from "@fly/fly";
import type { FlyModelWithRig } from "@fly/fly";
import { uiPreferences } from "@fly/ui";

export class Inspection {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly #model: FlyModelWithRig;
  readonly #surface: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  #part = -1;
  #shade = 0;

  constructor(model: FlyModelWithRig) {
    this.#model = model;
    const material = createNervesFocusMaterial(model.nerves.glowUniform, model.rig.joints);
    this.mesh = new THREE.Mesh(model.nerves.geometry, material);
    this.mesh.visible = this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -4;
    const detail = createNervesFocusMaterial(model.nerves.glowUniform, model.rig.joints);
    detail.uniforms = material.uniforms;
    detail.defines.FOCUS_DETAIL = 1;
    detail.depthTest = detail.depthWrite = true;
    this.#surface = new THREE.Mesh(model.nerves.geometry, detail);
    this.#surface.visible = this.#surface.frustumCulled = false;
    this.#surface.renderOrder = -3;
    this.#surface.onBeforeRender = renderer => renderer.clearDepth();
    this.mesh.add(this.#surface);
  }

  update(camera: THREE.Camera, height: number, dt: number, lens: number, part: number, pinned: number) {
    // Build only the chosen part, once on a tap. Hover and ordinary play
    // continue to use the original single mesh.
    const model = this.#model;
    if (pinned !== this.#part) {
      if (this.#part >= 0) this.#surface.geometry.dispose();
      this.#part = pinned;
      this.#surface.visible = pinned >= 0;
      this.#surface.geometry = pinned >= 0 ? buildNerves(model.nerves.rest, pinned) : model.nerves.geometry;
    }
    const u = this.mesh.material.uniforms;
    // Ease the world away on approach. A preview at Inside only softens it.
    const shade = part >= 0 && pinned < 0 ? 0.46 : 0;
    this.#shade += (shade - this.#shade) * (uiPreferences.reduceMotion ? 1 : 1 - Math.exp(-dt / 0.075));
    const alpha = lens < 0 ? 0 : Math.max(this.#shade, THREE.MathUtils.smoothstep(lens, 0.12, 0.9));
    this.mesh.visible = alpha > 0.005;
    if (!this.mesh.visible) return false;
    u.uEye.value.multiplyMatrices(camera.matrixWorldInverse, this.#model.object.matrixWorld);
    u.uClip.value.copy(camera.projectionMatrix);
    u.uPart.value = part;
    u.uPinned.value = pinned;
    u.uPixels.value = height * 0.5;
    u.uAlpha.value = alpha;
    return alpha === 1;
  }
}
