// Only the player's close-up catches the dust in the light. The fly's eyes
// never see it and the air that carries it is read only.
import * as THREE from "three";
import { uiPreferences } from "@fly/ui";
import { FLY_DISTANCE } from "../depth.ts";
import { disposeAll, random } from "./build.ts";
import type { Daylight } from "./light.ts";

const COUNT = 28;
const HALF = 9;
const HEIGHT = 5;

const VERTEX = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
void main() {
  vec4 center = instanceMatrix[3];
  vec4 eye = modelViewMatrix * center;
  // Fade before wrapping, and before a speck too close to the lens could
  // cover the fly. Offsetting in view space keeps every speck face-on.
  vec3 edge = abs(center.xyz) / vec3(${HALF}.0, ${HEIGHT}.0, ${HALF}.0);
  vAlpha = (1.0 - smoothstep(0.72, 1.0, max(max(edge.x, edge.z), edge.y))) * smoothstep(1.8, 4.0, -eye.z);
  vUv = position.xy;
  eye.xy += vUv * instanceMatrix[0][0];
  gl_Position = projectionMatrix * eye;
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uLight;
varying vec2 vUv;
varying float vAlpha;
void main() {
  float soft = max(0.0, 1.0 - dot(vUv, vUv));
  gl_FragColor = vec4(uLight * vec3(1.0, 0.94, 0.83), vAlpha * soft * soft);
}`;

function wrap(p: number, half: number) {
  return p < -half ? p + 2 * half : p > half ? p - 2 * half : p;
}

export class DustMotes {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  enabled = true;
  readonly #light = new THREE.Color();
  readonly #axis = new THREE.Vector3();
  readonly #ray = new THREE.Vector3();
  readonly #velocity = new Float32Array(COUNT * 3);
  #time = 0;

  constructor(parent: THREE.Object3D) {
    const material = new THREE.ShaderMaterial({
      uniforms: { uLight: { value: this.#light } },
      vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), material, COUNT);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.clear();
    parent.add(this.mesh);
  }

  clear() {
    const rnd = random(73);
    const m = this.mesh.instanceMatrix.array;
    for (let i = 0; i < m.length; i += 16) {
      m[i] = m[i + 5] = m[i + 10] = rnd.range(0.04, 0.11);
      m[i + 12] = rnd.range(-HALF, HALF);
      m[i + 13] = rnd.range(-HEIGHT, HEIGHT);
      m[i + 14] = rnd.range(-HALF, HALF);
    }
    this.#time = 0;
    this.mesh.visible = false;
  }

  /** Across this small cloud the lamp's cone and falloff are much the same as at the fly. */
  #illuminate(fly: THREE.Vector3Like, distance: number, light: Daylight, lamp?: THREE.SpotLight) {
    const close = 1 - THREE.MathUtils.smoothstep(distance, FLY_DISTANCE, 3 * FLY_DISTANCE);
    if (!close) return false;
    const sun = light.sunIntensity * (1 - light.stars);
    let beam = 0;
    if (lamp?.visible && lamp.intensity > 0) {
      const axis = this.#axis.subVectors(lamp.target.position, lamp.position).normalize();
      const ray = this.#ray.subVectors(fly, lamp.position);
      const power = lamp.intensity / Math.max(1, ray.lengthSq());
      beam = power * THREE.MathUtils.smoothstep(ray.normalize().dot(axis), Math.cos(lamp.angle), Math.cos(lamp.angle * (1 - lamp.penumbra)));
    }
    const brightness = close * Math.min(1, (sun + beam) / 1.5);
    if (brightness < 0.01) return false;
    this.#light.copy(light.sunColor);
    if (lamp && beam > 0) this.#light.lerp(lamp.color, beam / (sun + beam));
    this.#light.multiplyScalar(0.24 * brightness);
    return true;
  }

  /** Positions are relative to the last fly middle, so a leap stirs the dust where it started. */
  update(dt: number, fly: THREE.Vector3Like, air: THREE.Vector3Like, takeoff: boolean, distance: number, light: Daylight, lamp?: THREE.SpotLight) {
    const mesh = this.mesh;
    if (!this.enabled || !this.#illuminate(fly, distance, light, lamp)) {
      mesh.visible = false;
      return;
    }
    const v = this.#velocity;
    if (!mesh.visible) {
      mesh.position.copy(fly);
      v.fill(0);
      mesh.visible = true;
    }
    const calm = uiPreferences.reduceMotion;
    const step = Math.min(dt, 0.1) * (calm ? 0.1 : 1);
    this.#time += step;
    // Leave the dust in place as the fly walks. Limit the sweep in flight,
    // when the fly could otherwise cross the entire cloud in a frame.
    const follow = Math.min(1, 16 * step / Math.max(0.0001, mesh.position.distanceTo(fly)));
    const dx = (mesh.position.x - fly.x) * follow;
    const dy = (mesh.position.y - fly.y) * follow;
    const dz = (mesh.position.z - fly.z) * follow;
    mesh.position.copy(fly);

    const ease = 1 - Math.exp(-8 * dt);
    const wind = calm ? 0 : 0.012;
    const ax = air.x * wind, ay = air.y * wind, az = air.z * wind;
    const m = mesh.instanceMatrix.array;
    for (let i = 0, j = 0; i < COUNT; i++, j += 3) {
      const k = i * 16 + 12;
      const x = m[k], y = m[k + 1], z = m[k + 2];
      const phase = this.#time * 0.7 + i * 2.4;
      const drift = Math.sin(phase);
      // A little rotation about the stream makes a puff visible even when
      // the player blows straight away from the lens.
      const curl = 0.1 + 0.04 * drift;
      v[j] += (ax + (ay * z - az * y) * curl + 0.26 * drift - v[j]) * ease;
      v[j + 1] += (ay + (az * x - ax * z) * curl + 0.18 * Math.cos(phase) - 0.07 - v[j + 1]) * ease;
      v[j + 2] += (az + (ax * y - ay * x) * curl + 0.22 * Math.sin(phase * 1.3) - v[j + 2]) * ease;
      if (takeoff && !calm) {
        const kick = Math.max(0, 1 - (x * x + y * y + z * z) / 36);
        v[j] += (2 * x - z) * kick;
        v[j + 1] -= 5 * kick;
        v[j + 2] += (2 * z + x) * kick;
      }
      m[k] = wrap(x + dx + v[j] * step, HALF);
      m[k + 1] = wrap(y + dy + v[j + 1] * step, HEIGHT);
      m[k + 2] = wrap(z + dz + v[j + 2] * step, HALF);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    disposeAll(this.mesh);
  }
}
