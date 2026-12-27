import * as THREE from "three";
import { CAFE_CUP, CAFE_DROPS, CAFE_GLASS, CAFE_PACKET, CAFE_SAUCER, CAFE_SUGAR } from "@fly/world";
import type { Daylight } from "../../scene/light.ts";
import type { Weather } from "../../scene/weather.ts";
import { noiseGlsl, noiseTexture } from "../../scene/noise.ts";

// A lamp just beyond the shopfront. Its direction also lights the fly, the
// player's tools and the little environment map the game makes for them.
export const LANTERN = { x: -2190, y: 1550, z: -2700 };
export const PANE = { z: -565, bay: 685, post: -214, rail: 438, sill: -128 };
export const LAMP_UP = Math.atan2(LANTERN.y, Math.hypot(LANTERN.x, LANTERN.z));
export const LAMP_AROUND = Math.atan2(LANTERN.x, -LANTERN.z);

// The approaching pair of lamps turns the corner. From the lane to the
// marble the beams sweep through a much smaller arc than the car travels.
// Both passes use the same clock, including when play has been paused.
export function passing(time: number, dark: number, out: THREE.Vector3) {
  const block = Math.floor(time / 26);
  const seconds = time - block * 26 - 5.5 - 6 * (1 - Math.cos(block * 4.7));
  const strength = THREE.MathUtils.smoothstep(dark, 0.08, 0.55) * (1 - THREE.MathUtils.smoothstep(Math.abs(seconds), 1.15, 2.25));
  out.set(seconds * 385, strength, seconds * 4850);
}

export function lighting() {
  return {
    uKey: { value: new THREE.Color() },
    uSky: { value: new THREE.Color() },
    uFloor: { value: new THREE.Color() },
    uSun: { value: new THREE.Vector3() },
    uSoft: { value: 0 },
    uDark: { value: 0 },
    uBeam: { value: new THREE.Vector3() },
    uNoise: { value: noiseTexture() },
    uTime: { value: 0 },
    uRipples: { value: [new THREE.Vector4(0, 0, -10, 0), new THREE.Vector4(0, 0, -10, 0)] },
    uFood: { value: new Float32Array(CAFE_SUGAR.length + CAFE_DROPS.length).fill(1) },
  };
}

export function illuminate(u: ReturnType<typeof lighting>, time: number, light: Daylight, weather: Weather) {
  u.uTime.value = time;
  u.uDark.value = light.stars;
  u.uSun.value.copy(light.sunDirection);
  u.uKey.value.copy(light.sunColor).multiplyScalar(light.sunIntensity * 0.38);
  u.uSky.value.copy(light.skyColor).multiplyScalar(light.hemiIntensity * 0.68);
  u.uFloor.value.copy(light.groundColor).multiplyScalar(light.hemiIntensity * 0.58);
  u.uSoft.value = 0.85 + weather.cloud * (1.7 - light.stars) + weather.mist + 0.24 * light.stars;
  passing(time, light.stars, u.uBeam.value);
}

export const f = (n: number) => n.toFixed(4);
const center = (p: { x: number; z: number }) => `vec2(${f(p.x)}, ${f(p.z)})`;
const packet = CAFE_PACKET.footprint;
export const FOOD = /* glsl */ `uniform float uFood[${CAFE_SUGAR.length + CAFE_DROPS.length}];`;
export const LIGHT = /* glsl */ `
uniform vec3 uKey, uSky, uFloor, uSun, uBeam;
uniform float uDark, uSoft;
const vec2 CUP = ${center(CAFE_CUP.footprint)};
const vec2 GLASS = ${center(CAFE_GLASS.footprint)};
const float RC = ${f(CAFE_CUP.footprint.r)};
const float RG = ${f(CAFE_GLASS.footprint.r)};
const float RS = ${f(CAFE_SAUCER.footprint.r)};
const float CUP_TOP = ${f(CAFE_CUP.top.rim)};
const float WATER = ${f(CAFE_GLASS.top.well)};
const float COFFEE = ${f(CAFE_CUP.top.well)};
const vec2 PACKET = ${center(packet)};
const vec2 PAPER = vec2(${f(packet.hx)}, ${f(packet.hz)});
const vec2 TILT = vec2(${f(Math.cos(packet.angle))}, ${f(Math.sin(packet.angle))});
vec2 localPaper(vec2 p) {
  vec2 q = p - PACKET;
  return vec2(dot(q, vec2(TILT.x, -TILT.y)), dot(q, TILT.yx));
}
float sq(float x) { return x * x; }
float band(float d, float w, float px) {
  return 1.0 - smoothstep(w - px, w + px, abs(d));
}
float post(float x) {
  return abs(mod(x - ${f(PANE.post)} + ${f(PANE.bay / 2)}, ${f(PANE.bay)}) - ${f(PANE.bay / 2)});
}
float opening(vec3 p) {
  float t = (${f(PANE.z)} - p.z) / uSun.z;
  vec2 q = p.xy + uSun.xy * t;
  float w = (1.75 + 0.015 * t) * uSoft;
  float edge = min(post(q.x) - 39.0, abs(q.y - ${f(PANE.rail)}) - 22.0);
  float lit = smoothstep(-w, w, edge);
  // The street lamp reaches only part of the shopfront. The far side
  // of the table and the edge nearest the room stay in the blue fill.
  float pool = (1. - smoothstep(176., 512., abs(q.x + 435.))) * (1. - smoothstep(337., 477., q.y));
  return lit * mix(1., pool, uDark);
}
vec3 headlights(vec3 p) {
  if (uBeam.y < 0.001) return vec3(0.);
  float x = p.x - p.z * 0.52 + p.y * 0.23 - uBeam.x;
  float hot = band(x, 48., 46.) + 0.53 * band(x - 120., 33., 50.);
  float wash = 1.0 / (1.0 + sq(x * 0.008));
  return vec3(0.91, 0.96, 1.0) * (uBeam.y * (0.44 * hot + 0.17 * wash));
}
// Rounded silhouettes thrown along the marble, with a narrow penumbra at
// the foot opening out toward the top.
float projected(vec2 delta, float height, float radius, out float along) {
  vec2 to = -uSun.xz * height / uSun.y;
  along = clamp(dot(delta, to) / dot(to, to), 0.0, 1.0);
  float w = (0.9 + height * 0.098 * along) * uSoft;
  return 1.0 - smoothstep(radius - w, radius + w, length(delta - to * along));
}
vec3 fill(float up) {
  return mix(uFloor, uSky, up * 0.5 + 0.5);
}
${noiseGlsl("noiseAt", "uNoise")}
`;

// Two small rings are enough for a footfall and the one before it. They
// disturb the sky reflected in the pool without moving the landing surface.
export const LIQUID = /* glsl */ `
uniform vec4 uRipples[2];
uniform float uTime;
float ring(vec2 p) {
  float k = 0.;
  for (int i = 0; i < 2; i++) {
    vec4 wave = uRipples[i];
    float age = uTime - wave.z;
    if (age >= 0. && age < 1.4) {
      float d = length(p - wave.xy) - 13. * age;
      k += wave.w * (1. - smoothstep(0.0, 1.4, age)) * band(d, 0.14, 0.28);
    }
  }
  return k;
}
`;

export const VERTEX = /* glsl */ `
varying vec3 vPoint, vNormal;
void main() {
  vPoint = position;
  vNormal = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`;
