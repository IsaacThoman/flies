// One GPU copy and a quad. The feather reads the world pass. Focus reads
// the sharper anatomy pass, after the nerves but before the labels.
import * as THREE from "three";
import type { Frame } from "../display.ts";
import { BENCH_SPLIT } from "../nerves/panel.ts";

const SAMPLE = 32;
const SIZE = 92;
const FOCUS_SIZE = 108;
const FOCUS_SAMPLE = 160;
const MAGNIFICATION = 2.6;
const MARGIN = 8;
export type LensPosition = { x: number; y: number; size: number };
export type LensSample = { x: number; y: number; u: number; v: number };
type Field = { top: number; right: number; bottom: number };

/** Keep the actual contact at the lens's center even where the copied patch meets a screen edge. */
export function sampleLens(width: number, height: number, x: number, y: number, out: LensSample, sample = SAMPLE) {
  const px = x * width;
  const py = (1 - y) * height;
  out.x = Math.max(0, Math.min(width - sample, Math.floor(px - sample / 2)));
  out.y = Math.max(0, Math.min(height - sample, Math.floor(py - sample / 2)));
  out.u = (px - out.x) / sample;
  out.v = (py - out.y) / sample;
}

/** CSS pixels, clear of the finger and the host's covered edges. Reuses the caller's result. */
export function positionLens(frame: Frame, x: number, y: number, out: LensPosition, size = SIZE, field?: Field) {
  const w = frame.design.width * frame.unit;
  const h = frame.design.height * frame.unit;
  const r = size / 2, offset = r + 34;
  const left = frame.safe.left * frame.unit + MARGIN + r;
  const right = (field?.right ?? frame.design.width - frame.safe.right) * frame.unit - MARGIN - r;
  const bottom = (field?.bottom ?? frame.design.height - frame.safe.bottom) * frame.unit - MARGIN - r;
  // On a short landscape screen a lens beside the finger can fit below
  // Back even when there's no room directly above or below the contact.
  const top = Math.max(frame.safe.top * frame.unit + MARGIN + r, Math.min(bottom, (field?.top ?? 0) * frame.unit + MARGIN + r));
  out.size = left <= right && top <= bottom ? size : 0;
  let px = x * w;
  let py = y * h - offset;
  if (py < top) py = y * h + offset;
  if (py > bottom) {
    py = y * h;
    px += px < (left + right) / 2 ? offset : -offset;
  }
  out.x = Math.max(left, Math.min(right, px));
  out.y = Math.max(top, Math.min(bottom, py));
}

export class TouchLoupe {
  readonly texture = new THREE.FramebufferTexture(SAMPLE, SAMPLE);
  readonly #anatomy = new THREE.FramebufferTexture(FOCUS_SAMPLE, FOCUS_SAMPLE);
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly #source = new THREE.Vector2();
  readonly #crop = new THREE.Vector2(1, 1);
  readonly #contact = new THREE.Vector2(0.5, 0.5);
  readonly #sample: LensSample = { x: 0, y: 0, u: 0.5, v: 0.5 };
  readonly #at: LensPosition = { x: 0, y: 0, size: 0 };
  readonly #field: Field = { top: 0, right: 0, bottom: 0 };
  #split = 0;

  constructor() {
    // The framebuffer already contains display-encoded pixels: copy them without a second conversion.
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.#anatomy.colorSpace = THREE.NoColorSpace;
    this.#anatomy.minFilter = this.#anatomy.magFilter = THREE.LinearFilter;
    const material = new THREE.ShaderMaterial({
      uniforms: { picture: { value: this.texture }, contact: { value: this.#contact }, crop: { value: this.#crop } },
      vertexShader: `varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D picture; uniform vec2 contact; uniform vec2 crop; varying vec2 vUv;
        void main() {
          float r = length(vUv - 0.5);
          if (r > 0.5) discard;
          vec2 uv = (vUv - 0.5) * crop + contact;
          vec3 color = texture2D(picture, clamp(uv, 0.0, 1.0)).rgb;
          vec3 ink = vec3(0.075, 0.09, 0.105), paper = vec3(0.94, 0.92, 0.87);
          if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) color = ink;
          color = mix(color, ink, smoothstep(0.461, 0.47, r));
          color = mix(color, paper, smoothstep(0.469, 0.478, r) * (1.0 - smoothstep(0.486, 0.494, r)));
          vec2 d = abs(vUv - 0.5);
          float tick = max(min(d.x, d.y), abs(max(d.x, d.y) - 0.07) - 0.025);
          color = mix(ink, color, smoothstep(0.01, 0.018, tick));
          color = mix(paper, color, smoothstep(0.004, 0.008, tick));
          gl_FragColor = vec4(color, 1.0 - smoothstep(0.492, 0.5, r));
        }`,
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -0.5;
    this.mesh.onBeforeRender = renderer => {
      if (material.uniforms.picture.value === this.#anatomy) renderer.copyFramebufferToTexture(this.#anatomy, this.#source);
    };
    this.mesh.visible = false;
  }

  layout(backBottom: number, faderLeft: number, trayTop: number, bench: boolean) {
    this.#field.top = backBottom;
    this.#field.right = faderLeft;
    this.#field.bottom = trayTop;
    this.#split = bench ? BENCH_SPLIT : Infinity;
  }

  update(renderer: THREE.WebGLRenderer, frame: Frame, x: number, y: number, held: boolean, focus?: { width: number; height: number }) {
    const { width, height } = focus ?? frame;
    const sample = focus ? FOCUS_SAMPLE : SAMPLE;
    this.mesh.visible = held && x >= 0 && x <= 1 && y >= 0 && y <= 1 && width >= sample && height >= sample;
    if (!this.mesh.visible) return;
    const at = this.#at;
    positionLens(frame, x, y, at, focus ? FOCUS_SIZE : SIZE, focus && x < this.#split ? this.#field : undefined);
    if (!at.size) { this.mesh.visible = false; return; }
    const w = frame.design.width * frame.unit;
    const h = frame.design.height * frame.unit;
    sampleLens(width, height, x, y, this.#sample, sample);
    this.#source.set(this.#sample.x, this.#sample.y);
    this.#contact.set(this.#sample.u, this.#sample.v);
    this.mesh.material.uniforms.picture.value = focus ? this.#anatomy : this.texture;
    if (focus) {
      const span = at.size / (sample * MAGNIFICATION);
      this.#crop.set(Math.min(1, span * width / w), Math.min(1, span * height / h));
    } else {
      this.#crop.set(1, 1);
      renderer.copyFramebufferToTexture(this.texture, this.#source);
    }
    this.mesh.position.set(at.x / w * 2 - 1, 1 - at.y / h * 2, 0);
    this.mesh.scale.set(at.size / w, at.size / h, 1);
    this.mesh.updateMatrixWorld();
  }
}
