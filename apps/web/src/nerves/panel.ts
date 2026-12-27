// The iPad bench shares the body's actual nerve geometry, firing-rate
// envelopes and material. A fixed pose keeps regions in the same place as the
// fly turns. The view from above puts its left eye on the viewer's left.

import * as THREE from "three";
import { createNervesPanelMaterial } from "@fly/fly";
import type { FlyNervesModel, NervesPanelUniforms } from "@fly/fly";
import { instrumentTheme } from "@fly/ui";
import { pixelsPerUnit } from "../display.ts";
import type { Frame, Pixels } from "../display.ts";

export const BENCH_SPLIT = 0.6;
export const BENCH_INSET = 12;

export function benchMode({ coarse, design }: Frame) {
  return coarse && design.width > design.height && design.height >= 400;
}

// Rewind's thumbnail isolates the brain and ventral cord. The bench fits
// the entire rest pose, including the sensory nerves out to the feet.
export const NERVES_VIEW = { halfWidth: 0.156, top: 0.54, bottom: 0.02 };
const BENCH_VIEW = { halfWidth: 0.48, top: 0.60, bottom: -0.50 };

export function benchLayout(frame: Frame) {
  const { design, safe } = frame;
  const split = design.width * BENCH_SPLIT;
  const left = split + BENCH_INSET, right = design.width - safe.right - BENCH_INSET;
  const top = safe.top + BENCH_INSET, bottom = design.height - safe.bottom - BENCH_INSET;
  const width = 2 * BENCH_VIEW.halfWidth, height = BENCH_VIEW.top - BENCH_VIEW.bottom;
  const scale = Math.max(0, Math.min((right - left) / width, (bottom - top) / height));
  const cx = (left + right) / 2, cy = (top + bottom) / 2;
  const w = scale * width, h = scale * height;
  return { split, x: cx - w / 2, y: cy - h / 2, w, h, scale };
}

export class NervesBench {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly #uniforms: NervesPanelUniforms;

  constructor(nerves: FlyNervesModel) {
    // The panel shader's first two triangles can fill the whole field with a
    // single texel. No backing canvas or redraw as activity changes.
    const rgb = new THREE.Color(instrumentTheme(true).housing).getHex();
    const matte = new THREE.DataTexture(new Uint8Array([rgb >> 16, rgb >> 8, rgb, 255]), 1, 1);
    matte.needsUpdate = true;
    this.#uniforms = {
      uFrame: { value: new THREE.Vector2() },
      uPanel: { value: new THREE.Vector4() },
      uView: { value: new THREE.Vector4() },
      uPicture: { value: new THREE.Vector4() },
      uBackdrop: { value: matte },
      uAlpha: { value: 0 },
    };
    const material = createNervesPanelMaterial(nerves.glowUniform, nerves.rest, this.#uniforms);
    this.mesh = new THREE.Mesh(nerves.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -2;
    this.mesh.visible = false;
  }

  layout(frame: Frame, pixels: Pixels) {
    const { split, x, y, w, h, scale } = benchLayout(frame);
    const { x: sx, y: sy } = pixelsPerUnit(frame, pixels);
    const left = (x - split) * sx;
    const u = this.#uniforms;
    u.uFrame.value.set(pixels.width, pixels.height);
    u.uPanel.value.set(split * sx, 0, pixels.width - split * sx, pixels.height);
    u.uView.value.set(left + w * sx / 2, (y + BENCH_VIEW.top * scale) * sy, scale * sx, scale * sy);
    u.uPicture.value.set(left, y * sy, left + w * sx, (y + h) * sy);
  }

  show(alpha: number, part = -1) {
    this.mesh.material.uniforms.uPart.value = part;
    this.mesh.visible = alpha > 0;
    this.#uniforms.uAlpha.value = alpha;
  }
}
