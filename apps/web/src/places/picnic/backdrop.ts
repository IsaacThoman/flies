// Beyond the table are a low meadow, a lake, groves of trees and long,
// overlapping hills under the clouds. Drawn in its own pass
// with its own depth range (the table is millimetres from the camera, the
// hills hundreds of metres), in six draws, and one more for each of a gull
// gliding over or a sailboat on the lake while they're there. Under the
// weather the sky closes over, the distance whitens in mist, rain speckles
// the lake and a rainbow stands opposite the sun as it clears; a gust sways
// the trees and runs across the grass and the water.

import * as THREE from "three";
import { TABLE_RADIUS } from "@fly/world";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Batch, canvas2d, canvasTexture, freeze, paint, random } from "../../scene/build.ts";
import { snowDust } from "../../scene/snow.ts";
import type { Daylight } from "../../scene/light.ts";
import type { Weather } from "../../scene/weather.ts";
import type { SceneBackdrop } from "../types.ts";
import { outside } from "./outside.ts";

/** The lawn is this far below the table top, mm (a café table is 75 cm tall). */
export const LAWN_Y = -760;
/** The lake's surface, mm. */
export const LAKE_Y = -3400;

const SKY_VS = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FS = /* glsl */ `
uniform vec3 zenith; uniform vec3 middle; uniform vec3 horizon;
uniform vec3 sunDir; uniform vec3 sunColor; uniform float glow; uniform float stars; uniform float time;
uniform vec3 ground;
uniform float flash; uniform float squall;
uniform float cover; uniform float mist; uniform float bow; uniform vec2 drift;
varying vec3 vDir;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + 1.0), f.x), f.y);
}
// Spectral colours, violet (0) to red (1).
vec3 spectrum(float t) { return clamp(abs(fract(0.8 - t * 0.8 + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 c = mix(horizon, middle, smoothstep(0.0, 0.22, h));
  c = mix(c, zenith, smoothstep(0.18, 0.85, h));
  // Air over the lake softens the blue, leaving the evening sky warm.
  float blue = smoothstep(0.0, 0.34, c.b - c.r);
  c = mix(c, vec3(dot(c, vec3(0.32, 0.56, 0.12))) * vec3(0.96, 1.08, 1.1), blue * 0.46);
  float s = max(dot(d, sunDir), 0.0);
  // The underside of an overcast: soft rolls of cloud drifting on the wind, lighter where the sun is behind them.
  float deck = 0.5;
  if (cover > 0.01 && h > -0.05) {
    vec2 p = d.xz / (max(h, 0.0) + 0.1) * 1.4 + drift;
    deck = noise(p) * 0.5 + noise(p * 2.3 + 7.0) * 0.3 + noise(p * 5.1 + 3.0) * 0.2;
    float underside = mix(0.82 + 0.3 * deck, 0.42 + 0.82 * deck, squall);
    float shade = mix(1.0, underside, cover);
    c *= mix(shade, 1.0, (1.0 - smoothstep(-0.02, 0.25, h)) * 0.6);
    c += sunColor * pow(s, 4.0) * 0.18 * cover * deck;
    c += vec3(0.10,0.13,0.20) * flash * cover * deck * deck;
  }
  // The glow round the sun, wide at sunset.
  c += sunColor * (pow(s, 6.0) * glow + pow(s, 48.0) * 0.35);
  // The disc: behind cloud it goes, in mist it is a pale disc you can look at.
  float disc = smoothstep(0.9994, 0.9997, s) * (1.0 - smoothstep(0.3, 0.75, cover) * (0.55 + 0.45 * deck));
  c = mix(c, mix(vec3(1.0, 0.99, 0.95), horizon * 1.1, mist * 0.45), disc);
  if (stars > 0.0 && h > 0.0) {
    vec3 cell = floor(d * 360.0);
    float star = step(0.9975, hash(cell)) * smoothstep(0.02, 0.3, h);
    float twinkle = 0.6 + 0.4 * sin(time * 3.0 + hash(cell + 1.0) * 40.0);
    c += vec3(star * twinkle * stars * (1.0 - cover) * (1.0 - cover) * (1.0 - mist));
  }
  // A rainbow opposite the sun, 40 to 42 degrees round, the sky a little brighter inside it.
  if (bow > 0.0 && h > 0.0) {
    float a = acos(clamp(dot(d, -sunDir), -1.0, 1.0));
    float t = (a - 0.698) / 0.046;
    float band = smoothstep(0.0, 0.18, t) * (1.0 - smoothstep(0.82, 1.0, t));
    float fade = smoothstep(0.0, 0.12, h);
    c += spectrum(clamp(t, 0.0, 1.0)) * band * bow * 0.3 * fade;
    c += vec3(0.04) * bow * fade * (1.0 - smoothstep(0.6, 0.72, a));
  }
  if (h < 0.0) c = mix(horizon, ground, smoothstep(0.0, 0.08, -h));
  float strike = floor(time / 19.0);
  float forkShown = step(0.45, hash2(vec2(strike, 17.0)));
  float bearing = (hash2(vec2(strike, 5.0)) - 0.5) * 0.5;
  if (flash > 0.02 && forkShown > 0.5 && h > 0.025 && h < 0.4) {
    float y = h;
    float fork = bearing + 0.13 + sin(floor(y * 85.0) * 5.3 + strike) * 0.012 + y * 0.3;
    float bolt = 1.0 - smoothstep(0.001, 0.003 + fwidth(d.x), abs(d.x - fork));
    float branch = 1.0 - smoothstep(0.001, 0.003 + fwidth(d.x), abs(d.x - (bearing + 0.15 - y * 0.5 + sin(floor(y * 100.0) + strike) * 0.008)));
    c += vec3(0.7, 0.8, 1.0) * (bolt + branch * step(y, 0.18)) * flash * 2.5;
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const WATER_VS = /* glsl */ `
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const WATER_FS = /* glsl */ `
uniform vec3 water; uniform vec3 zenith; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunColor; uniform float time;
uniform float rain; uniform float rough; uniform vec3 gust; uniform vec2 drift;
varying vec3 vWorld;
#include <fog_pars_fragment>
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + 1.0), f.x), f.y);
}
void main() {
  vec3 view = normalize(vWorld - cameraPosition);
  vec2 p = vWorld.xz;
  // Distant waves are longer than they are wide in the picture. Fade out
  // the ripples once a pixel covers a whole wave, keeping the broad swells.
  vec2 q = p * vec2(0.00026, 0.00073);
  float px = length(fwidth(q));
  float breeze = noise(q * 0.24 - drift * 0.15);
  float ripples = noise(q + breeze * 2.0 + vec2(time * 0.39, -time * 0.65));
  float wave = mix(ripples, 0.5, smoothstep(0.6, 2.4, px)) - 0.5;
  float tilt = (wave * 0.33 + (breeze - 0.5) * 0.11) * rough;
  vec3 n = normalize(vec3(tilt * 0.37, 1.0, tilt));
  float paws = smoothstep(0.45, 0.8, noise(p * 0.00006 - drift)) * gust.z;
  float matte = clamp(paws * 0.8 + rain * 0.6, 0.0, 1.0);
  vec3 r = reflect(view, n);
  float fres = pow(1.0 - max(dot(-view, n), 0.0), 3.0) * (1.0 - matte * 0.45);
  vec3 sky = mix(horizon, zenith, smoothstep(0.0, 0.42, r.y));
  vec3 slate = mix(water * vec3(0.82, 0.87, 0.52), horizon * vec3(0.15, 0.25, 0.3), 0.52);
  vec3 c = mix(slate, sky, 0.052 + 0.16 * fres + 0.23 * wave);
  float reflections = smoothstep(0.08, 0.48, length(p) * 0.000001);
  c *= 0.91 + 0.14 * breeze - 0.19 * paws - 0.4 * reflections;
  float glint = pow(max(dot(r, sunDir), 0.0), 180.0) * (1.0 - matte);
  c += sunColor * glint * (0.76 + 1.35 * ripples);
  float crest = sin(p.y * 0.0042 + breeze * 3.1 + time * 1.6);
  float lines = smoothstep(0.91, 1.0, crest) * smoothstep(0.48, 0.68, ripples) * (1.0 - smoothstep(0.4, 1.3, px));
  c += horizon * (smoothstep(0.24, 0.42, wave) * 0.21 + lines * 0.31) * (1.0 - matte * 0.8);
  // Drops landing: a speckle of tiny bright rings, each there for an instant.
  float drop = step(1.0 - 0.06 * rain, hash2(floor(p * 0.0025) + floor(time * 9.0) * 17.0));
  c = mix(c, mix(horizon, vec3(1.0), 0.4), drop * 0.5);
  gl_FragColor = vec4(c, 1.0);
  #include <fog_fragment>
}`;

const CLOUD_VS = /* glsl */ `
attribute vec4 cloud;
attribute float layer;
varying vec2 vUv;
varying float vLayer;
void main() {
  vUv = uv;
  vLayer = layer;
  vec4 mv = modelViewMatrix * vec4(cloud.xyz, 1.0);
  mv.xy += position.xy * vec2(cloud.w, cloud.w * 0.55);
  gl_Position = projectionMatrix * mv;
}`;

const CLOUD_FS = /* glsl */ `
uniform sampler2D map; uniform vec3 tint; uniform vec3 shade; uniform float clear;
varying vec2 vUv;
varying float vLayer;
void main() {
  vec2 uv = vec2((vUv.x + vLayer) * 0.25, vUv.y);
  vec4 t = texture2D(map, uv);
  vec3 c = mix(shade, tint * vec3(0.96, 0.945, 0.9), t.r);
  gl_FragColor = vec4(c, t.a * clear);
}`;

/** Four puffy cumulus pictures side by side: white where lit, the red channel darker toward the shaded base. */
function cloudTexture() {
  const W = 1024;
  const H = 256;
  const { canvas, g } = canvas2d(W, H);
  const rnd = random(77);
  for (let k = 0; k < 4; k++) {
    const ox = k * 256;
    for (let i = 0; i < 16; i++) {
      const x = ox + 128 + rnd.range(-82, 82) * (1 - i / 32);
      const y = 157 + rnd.range(-14, 10) - Math.max(0, 78 - Math.abs(x - ox - 128) * 0.94) * rnd.next();
      const r = rnd.range(23, 43);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, "rgba(255,255,255,1)");
      grad.addColorStop(0.78, "rgba(255,255,255,0.94)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  // Shade toward the base: darken red (the shader reads red as how lit it is).
  g.globalCompositeOperation = "source-atop";
  const shade = g.createLinearGradient(0, 90, 0, 210);
  shade.addColorStop(0, "rgba(255,255,255,0)");
  shade.addColorStop(1, "rgba(0,255,255,0.55)");
  g.fillStyle = shade;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "source-over";
  return canvasTexture(canvas, { srgb: false });
}

function grassTexture() {
  const { canvas, g } = canvas2d(256, 256);
  g.fillStyle = "#e8ecd9";
  g.fillRect(0, 0, 256, 256);
  const rnd = random(3);
  for (let i = 0; i < 1700; i++) {
    const x = rnd.range(0, 256);
    const y = rnd.range(0, 256);
    const shade = rnd.next();
    g.strokeStyle = shade > 0.66 ? "rgba(255,255,233,0.72)" : shade > 0.31 ? "rgba(136,157,129,0.57)" : "rgba(211,204,146,0.53)";
    g.lineWidth = 0.95;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + rnd.range(-2, 2), y - rnd.range(3, 8));
    g.stroke();
  }
  return canvasTexture(canvas, { repeat: true });
}

/** A small clump of meadow grass, with daisies growing through it. */
function meadowTexture() {
  const { canvas, g } = canvas2d(192, 128);
  const rnd = random(1118);
  for (let i = 0; i < 72; i++) {
    const x = rnd.range(15, 177);
    const h = rnd.range(10, 64);
    g.fillStyle = ["#829353", "#647c4a", "#adb46c", "#778755"][i % 4];
    g.beginPath();
    g.moveTo(x, 128);
    g.lineTo(x + rnd.range(-14, 14), 128 - h);
    g.lineTo(x + rnd.range(2, 5), 128);
    g.fill();
  }
  for (const [x, y, r] of [[48, 62, 9], [84, 28, 12], [138, 48, 8], [119, 82, 7]]) {
    g.strokeStyle = "#697d4d";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 5, 128);
    g.stroke();
    g.fillStyle = "#fffae6";
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.beginPath();
      g.ellipse(x + Math.cos(a) * r * 0.56, y + Math.sin(a) * r * 0.56, r * 0.55, r * 0.238, a, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#d7a440";
    g.beginPath();
    g.arc(x, y, r * 0.32, 0, Math.PI * 2);
    g.fill();
  }
  return canvasTexture(canvas);
}

/** A gull, 1.1 m across the wings as built (shown smaller), nose along +z: white body, pale grey wings with black tips, a yellow bill. */
function gullGeometry() {
  const pieces: THREE.BufferGeometry[] = [];
  pieces.push(paint(new THREE.SphereGeometry(1, 12, 8).scale(62, 56, 230), "#f4f6f8"));
  pieces.push(paint(new THREE.SphereGeometry(46, 10, 8).translate(0, 26, 205), "#f6f8fa"));
  pieces.push(paint(new THREE.ConeGeometry(12, 60, 6).rotateX(Math.PI / 2).translate(0, 20, 270), "#f2c230"));
  pieces.push(paint(new THREE.BoxGeometry(110, 12, 110).translate(0, 0, -260), "#e8ecf0"));
  for (const side of [1, -1]) {
    // Root, elbow and tip: the bent wing of a gull gliding.
    const v = [
      [40, 0, 70], [40, 0, -60], [300, 45, 60], [300, 45, -70], [540, -5, -10], [560, -10, -70],
    ].map(([x, y, z]) => new THREE.Vector3(x * side, y, z));
    const tris = [[0, 2, 1], [1, 2, 3], [2, 4, 3], [3, 4, 5]];
    const wing = new THREE.BufferGeometry().setFromPoints(tris.flat().map((i) => v[i]));
    wing.computeVertexNormals();
    pieces.push(paint(wing, (p) => (Math.abs(p.x) > 470 ? "#22252a" : "#c9d1d8")));
  }
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return geometry;
}

/** A sailing dinghy, 4.2 m long, bow along +z, its sails out to the left (+x): white hull with a navy stripe, a mast and two sails. */
function boatGeometry() {
  const hull = new THREE.BoxGeometry(1500, 520, 4200, 1, 2, 6);
  const pos = hull.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const y = pos.getY(i);
    // A pointed bow, a narrower bottom.
    const bow = Math.max(0, (z - 900) / 1200);
    pos.setX(i, pos.getX(i) * (1 - Math.min(0.95, bow * bow)) * (y < 0 ? 0.6 : 1));
    pos.setY(i, y + bow * 120);
  }
  const pieces = [paint(hull.translate(0, 120, 0), (p) => (p.y > 300 && p.y < 380 ? "#22407a" : "#fbfcfd")), paint(new THREE.CylinderGeometry(40, 55, 6600, 6).translate(0, 3500, 500), "#9aa3ad")];
  const sail = (points: number[][]) => {
    const g = new THREE.BufferGeometry().setFromPoints(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    g.computeVertexNormals();
    return paint(g, "#fbfaf4");
  };
  // The mainsail bellied out to the left of the boom, and the jib forward of the mast.
  pieces.push(sail([[0, 650, 500], [700, 750, -2000], [380, 2600, -900], [0, 650, 500], [380, 2600, -900], [0, 3600, 500], [0, 3600, 500], [380, 2600, -900], [0, 6600, 500]]));
  pieces.push(sail([[0, 700, 1900], [260, 800, 600], [0, 5200, 520]]));
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return geometry;
}

/** The lake: an ellipse toward -z, its centre and radii (mm). */
const LAKE = { z: -210_000, rx: 340_000, rz: 174_000 };

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The meadow slopes down to a broken shoreline. Beyond the water, each
 * ridge is paler than the one before it. Dimensions are still millimetres. */
export function hillHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const a = Math.atan2(x, -z);
  const edge = Math.hypot(x / LAKE.rx, (z - LAKE.z) / LAKE.rz) + 0.019 * Math.sin(x * 0.00014) + 0.008 * Math.cos((x + z) * 0.00027);
  const shore = (LAKE_Y - LAWN_Y - 480) * (1 - smooth(0.95, 1.18, edge));
  const folds = 0.5 + 0.23 * Math.sin(a * 4 + 1.1) + 0.12 * Math.sin(a * 11 + r * 0.000021) + 0.15 * Math.sin(x * 0.000086 + z * 0.000055);
  const near = smooth(5400, 35_000, r) * (350 + folds * 1800);
  const rolling = smooth(40_000, 190_000, r) * (folds * 10_000 + 2200);
  const ridge = Math.max(0, r - 530_000) * (0.086 + Math.sin(a * 6.0 + 2.1) * 0.031 + Math.cos(a * 15) * 0.012);
  return LAWN_Y + shore + (near + rolling) * smooth(1, 1.32, edge) + ridge;
}

export function buildBackdrop(light: Daylight): SceneBackdrop {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(light.haze.getHex(), 85_000, 890_000);
  scene.matrixWorldAutoUpdate = true;

  const skyUniforms = {
    flash: { value: 0 },
    squall: { value: 0 },
    zenith: { value: light.zenith },
    middle: { value: light.middle },
    horizon: { value: light.horizon },
    sunDir: { value: light.sunDirection },
    sunColor: { value: light.sunColor },
    glow: { value: light.glow },
    stars: { value: light.stars },
    time: { value: 0 },
    ground: { value: light.groundColor },
    cover: { value: 0 },
    mist: { value: 0 },
    bow: { value: 0 },
    drift: { value: new THREE.Vector2() },
  };
  const sky = new THREE.Mesh(
    new THREE.BoxGeometry(2_000_000, 2_000_000, 2_000_000),
    new THREE.ShaderMaterial({ uniforms: skyUniforms, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  // Lights for the hills and trees.
  const hemi = new THREE.HemisphereLight(light.skyColor, light.groundColor, light.hemiIntensity);
  const sun = new THREE.DirectionalLight(light.sunColor, light.sunIntensity);
  scene.add(hemi, sun);

  // One continuous slope, with most of the rings around the shore. Share
  // the vertices so the evening light can rake across it without seams.
  const groves = [[-6600, -26_500, 2130, 5], [17_600, -28_300, 2230, 6], [32_200, -22_800, 2710, 5]];
  const rings = 43;
  const segments = 96;
  const positions = [0, LAWN_Y, 0];
  const grass = new THREE.Color("#97ac87");
  const meadow = new THREE.Color("#c5be80");
  const dark = new THREE.Color("#42776b");
  const sand = new THREE.Color("#cdb77c");
  const far = new THREE.Color("#779eaa");
  const c = new THREE.Color();
  const colors = grass.toArray();
  const uv = [0, 0], indices: number[] = [];
  for (let i = 0; i < rings; i++) {
    const r = 1900 * Math.pow(1_500_000 / 1900, i / (rings - 1));
    for (let j = 0; j < segments; j++) {
      const a = (j / segments) * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y = hillHeight(x, z);
      positions.push(x, y, z);
      uv.push(x / 1250, z / 1250);
      const k = 0.5 + 0.5 * Math.sin(x * 0.00053 + z * 0.00021) * Math.cos(z * 0.0004);
      const patch = 0.5 + 0.5 * Math.sin(x * 0.00024 + Math.sin(z * 0.00029) * 2.3);
      c.copy(grass).lerp(meadow, k * k * 0.58).lerp(dark, 0.68 * patch * patch + 0.3 * smooth(5000, 25_000, y));
      if (r > 15_000 && r < 50_000) {
        for (const [gx, gz, size] of groves) {
          const d = Math.hypot((gx - x) * 0.71, gz - z) / size;
          c.multiplyScalar(0.52 + 0.48 * smooth(1.25, 2.64, d));
        }
      }
      c.lerp(sand, 1 - smooth(LAKE_Y + 80, LAKE_Y + 720, y));
      c.lerp(far, smooth(45_000, 380_000, r) * 0.8);
      colors.push(c.r, c.g, c.b);
      const first = 1 + i * segments, here = first + j, next = first + (j + 1) % segments;
      if (i === 0) indices.push(0, next, here);
      else indices.push(here - segments, next, here, here - segments, next - segments, next);
    }
  }
  const hillGeometry = new THREE.BufferGeometry();
  hillGeometry.setIndex(indices);
  hillGeometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  hillGeometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  hillGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  hillGeometry.computeVertexNormals();

  // A gust crosses the grass. Trace the table and pedestal towards the sun
  // so their shadow stays attached to the ground at any time of day.
  const lawnUniforms = { uWave: { value: new THREE.Vector3() }, uTime: { value: 0 }, uSunDir: { value: light.sunDirection } };
  const lawnMaterial = new THREE.MeshLambertMaterial({ map: grassTexture(), vertexColors: true });
  lawnMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lawnUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vLawn;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLawn = position.xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vLawn;\nuniform vec3 uWave;\nuniform float uTime;\nuniform vec3 uSunDir;")
      .replace(
        "#include <map_fragment>",
        /* glsl */ `#include <map_fragment>
float along = dot(vLawn, uWave.xy);
diffuseColor.rgb *= 1.0 + uWave.z * 0.16 * sin(along * 0.0021 - uTime * 3.2) * (0.6 + 0.4 * sin(dot(vLawn, vec2(-uWave.y, uWave.x)) * 0.0009));
float local = 1.0 - smoothstep(16000.0, 31000.0, length(vLawn));
diffuseColor.rgb *= 1.0 + local * 0.132 * sin(vLawn.x * 0.0031 + sin(vLawn.y * 0.0013) * 2.0) * sin(vLawn.y * 0.0029 + 1.7);`,
      )
      .replace(
        "#include <lights_fragment_end>",
        /* glsl */ `#include <lights_fragment_end>
{
  vec3 sd = normalize(uSunDir);
  float rise = ${(-(LAWN_Y + 4)).toFixed(1)};
  vec2 slant = sd.xz / max(sd.y, 0.04);
  float top = 1.0 - smoothstep(${(TABLE_RADIUS - 18).toFixed(1)}, ${(TABLE_RADIUS + 18).toFixed(1)}, length(vLawn + slant * rise));
  float t = clamp(-dot(vLawn, slant) / max(dot(slant, slant), 1e-4), 0.0, rise);
  float post = 1.0 - smoothstep(22.0, 40.0, length(vLawn + slant * t));
  reflectedLight.directDiffuse *= 1.0 - max(top, post) * 0.88;
  reflectedLight.indirectDiffuse *= 0.6 + 0.4 * smoothstep(${(TABLE_RADIUS * 0.4).toFixed(1)}, ${(TABLE_RADIUS * 1.5).toFixed(1)}, length(vLawn));
}`,
      );
  };
  lawnMaterial.customProgramCacheKey = () => "lawn";
  const lawn = new THREE.Mesh(hillGeometry, lawnMaterial);
  freeze(lawn);
  scene.add(lawn);

  // Low flowers grow in drifts. From anywhere on the table we see the
  // same side of each tuft, so a pair of triangles is enough for a clump.
  const daisyRnd = random(31);
  const daisies = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0),
    new THREE.MeshLambertMaterial({ map: meadowTexture(), alphaTest: 0.35 }), 206);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < daisies.count;) {
    const a = daisyRnd.range(0, Math.PI * 2);
    const r = daisyRnd.range(1900, 9100);
    const count = Math.min(daisies.count - i, Math.floor(daisyRnd.range(2, 8)));
    for (let j = 0; j < count; j++) {
      const x = Math.sin(a) * r + daisyRnd.range(-450, 450);
      const z = -Math.cos(a) * r + daisyRnd.range(-300, 300);
      const h = daisyRnd.range(72, 172);
      q.setFromEuler(new THREE.Euler(-0.64, Math.atan2(-x, -z), daisyRnd.range(-0.12, 0.12), "YXZ"));
      daisies.setMatrixAt(i++, m.compose(p.set(x, hillHeight(x, z) - 6, z), q, s.set(h * daisyRnd.range(1.1, 1.85), h, 1)));
    }
  }
  daisies.computeBoundingSphere();
  freeze(daisies);
  scene.add(daisies);

  // The lake.
  const waterUniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { time: { value: 0 }, rain: { value: 0 }, rough: { value: 1 }, gust: { value: new THREE.Vector3() }, drift: { value: new THREE.Vector2() } }]);
  Object.assign(waterUniforms, { water: { value: light.water }, zenith: { value: light.zenith }, horizon: { value: light.horizon }, sunDir: { value: light.sunDirection }, sunColor: { value: light.sunColor } });
  const lake = new THREE.Mesh(
    new THREE.PlaneGeometry(730_000, 440_000).rotateX(-Math.PI / 2).translate(0, LAKE_Y, -230_000),
    new THREE.ShaderMaterial({ uniforms: waterUniforms, vertexShader: WATER_VS, fragmentShader: WATER_FS, fog: true }),
  );
  freeze(lake);
  scene.add(lake);

  // Coppices and tall, slender trees use one instanced crown.
  const rnd = random(5);
  const tree = new Batch();
  const treeMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  // Trees sway in the breeze, each in its own time, and bend with a gust; the crown more than the trunk.
  const swayUniforms = { uSway: { value: new THREE.Vector4() }, uTime: { value: 0 } };
  treeMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, swayUniforms);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform vec4 uSway;\nuniform float uTime;").replace(
      "#include <project_vertex>",
      `vec4 mvPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
mvPosition = instanceMatrix * mvPosition;
float own = dot(instanceMatrix[3].xz, vec2(0.00031, 0.00017));
float bend = max(0.0, position.y - 0.2);
float sway = uSway.z * (0.5 + 0.5 * sin(uTime * 1.3 + own)) + uSway.w * (0.75 + 0.25 * sin(uTime * 3.1 + own));
mvPosition.xz += uSway.xy * sway * bend * bend * instanceMatrix[1][1];
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`,
    );
  };
  treeMaterial.customProgramCacheKey = () => "tree";
  tree.add(treeMaterial, paint(new THREE.CylinderGeometry(0.046, 0.071, 1, 5, 1, true).translate(0, 0.5, 0), "#6b4c36"));
  const under = new THREE.Color("#406458"), leaves = new THREE.Color("#79955c"), tips = new THREE.Color("#b8bf75");
  // Offset lobes catch the sun at different heights. Keep the undersides
  // cool where the outer leaves shelter the rest of the crown.
  for (const [x, y, z, w, h] of [[0, 1.38, 0, 0.49, 0.62], [-0.33, 1.08, 0.1, 0.4, 0.51],
    [0.23, 1.17, -0.24, 0.43, 0.52], [0.14, 1.03, 0.21, 0.42, 0.43]]) {
    const lobe = new THREE.IcosahedronGeometry(1, y > 1.3 ? 1 : 0).rotateZ(0.37 + z * 1.2).rotateX(0.11 + x);
    const vertices = lobe.attributes.position, normals = lobe.attributes.normal;
    // Each lobe keeps just enough of its facets to catch the changing sun.
    const n = new THREE.Vector3(), radial = new THREE.Vector3();
    for (let i = 0; i < vertices.count; i++) {
      n.fromBufferAttribute(normals, i).lerp(radial.fromBufferAttribute(vertices, i), 0.78).normalize();
      normals.setXYZ(i, n.x, n.y, n.z);
    }
    lobe.scale(w, h, w).translate(x, y, z);
    tree.add(treeMaterial, paint(lobe, v => c.copy(under).lerp(leaves, smooth(0.68, 1.42, v.y)).lerp(tips, smooth(1.16, 2.1, v.y))));
  }
  const [treeMesh] = tree.build(new THREE.Group());
  const trees = new THREE.InstancedMesh(treeMesh.geometry, treeMaterial, 113);
  let planted = 0;
  const grove = (x: number, z: number, height: number, count: number) => {
    const slender = rnd.next() < 0.36;
    for (let i = 0; i < count && planted < trees.count; i++) {
      const tx = x + rnd.range(-1.2, 1.2) * height;
      const tz = z + rnd.range(-0.81, 0.81) * height;
      const ty = hillHeight(tx, tz);
      if (ty < LAKE_Y + 230) continue;
      const size = height * rnd.range(0.54, 1.19);
      const width = size * (slender ? 0.47 : rnd.range(0.7, 1.12));
      q.setFromEuler(new THREE.Euler(0.044 * Math.sin(tx), rnd.range(0, 6.28), 0.055 * Math.sin(tz), "YXZ"));
      trees.setMatrixAt(planted, m.compose(p.set(tx, ty - size * 0.18, tz), q, s.set(width, size, width)));
      trees.setColorAt(planted++, c.setRGB(rnd.range(0.58, 1.08), rnd.range(0.73, 1), rnd.range(0.81, 1.28)));
    }
  };
  for (const [x, z, height, count] of groves) grove(x, z, height, count);
  // Far-bank copses break up the line where the hills meet the water.
  grove(42_000, -393_000, 5050, 9);
  grove(161_000, -377_000, 4800, 7);
  for (let i = 0; i < 48 && planted < trees.count; i++) {
    const a = rnd.range(0, Math.PI * 2);
    const r = rnd.range(42_000, 322_000);
    grove(Math.sin(a) * r, -Math.cos(a) * r, rnd.range(2300, 5400) + r * 0.012, Math.floor(rnd.range(3, 8)));
  }
  trees.count = planted;
  trees.computeBoundingSphere();
  freeze(trees);
  scene.add(trees);

  // Clouds: camera-facing puffs in one instanced draw, far off round the sky.
  const cloudCount = 26;
  const cloudGeometry = new THREE.InstancedBufferGeometry();
  cloudGeometry.setIndex([0, 1, 2, 0, 2, 3]);
  cloudGeometry.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  cloudGeometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  const cloudData = new Float32Array(cloudCount * 4);
  const layers = new Float32Array(cloudCount);
  const cloudRnd = random(19);
  for (let i = 0; i < cloudCount; i++) {
    const a = cloudRnd.range(-Math.PI, Math.PI);
    const r = cloudRnd.range(500_000, 1_100_000);
    cloudData.set([Math.sin(a) * r, cloudRnd.range(70_000, 285_000), -Math.cos(a) * r, cloudRnd.range(109_000, 247_000)], i * 4);
    layers[i] = Math.floor(cloudRnd.next() * 4);
  }
  // Farthest first, so they overlap properly from the table.
  const order = [...Array(cloudCount).keys()].sort((i, j) => Math.hypot(cloudData[j * 4], cloudData[j * 4 + 2]) - Math.hypot(cloudData[i * 4], cloudData[i * 4 + 2]));
  const sortedClouds = new Float32Array(cloudCount * 4);
  const sortedLayers = new Float32Array(cloudCount);
  order.forEach((from, to) => {
    sortedClouds.set(cloudData.subarray(from * 4, from * 4 + 4), to * 4);
    sortedLayers[to] = layers[from];
  });
  const cloudAttr = new THREE.InstancedBufferAttribute(sortedClouds, 4);
  cloudGeometry.setAttribute("cloud", cloudAttr);
  cloudGeometry.setAttribute("layer", new THREE.InstancedBufferAttribute(sortedLayers, 1));
  cloudGeometry.instanceCount = cloudCount;
  const cloudUniforms = { map: { value: cloudTexture() }, tint: { value: light.cloud }, shade: { value: new THREE.Color() }, clear: { value: 1 } };
  const clouds = new THREE.Mesh(cloudGeometry, new THREE.ShaderMaterial({ uniforms: cloudUniforms, vertexShader: CLOUD_VS, fragmentShader: CLOUD_FS, transparent: true, depthWrite: false }));
  clouds.frustumCulled = false;
  clouds.renderOrder = -5;
  scene.add(clouds);

  // A gull gliding over, and a sailboat on the lake: each drawn only while it is there (life.ts).
  const gullUniforms = { uBeat: { value: 0 }, uFlap: { value: 0 } };
  const gullMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  gullMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, gullUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uBeat;\nuniform float uFlap;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.y += sin(uBeat) * uFlap * smoothstep(70.0, 560.0, abs(position.x)) * abs(position.x) * 0.6;");
  };
  gullMaterial.customProgramCacheKey = () => "gull";
  const gull = new THREE.Mesh(gullGeometry(), gullMaterial);
  // As big as its shadow (life.ts): 80 cm across.
  gull.scale.setScalar(0.72);
  gull.rotation.order = "YXZ";
  gull.visible = false;
  const boat = new THREE.Mesh(boatGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  boat.rotation.order = "YXZ";
  boat.visible = false;
  scene.add(gull, boat);

  const snowCover = { value: 0 };
  const snowy = new Set<THREE.Material>();
  scene.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material;
    if ((m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshLambertMaterial) && !snowy.has(m)) {
      snowy.add(m); snowDust(m, snowCover);
    }
  });
  const drift = new Float32Array(sortedClouds);
  let last = -1;
  const deck = skyUniforms.drift.value;
  const paws = waterUniforms.drift.value as THREE.Vector2;
  return {
    scene,
    update(time, camera, daylight, weather: Weather) {
      snowCover.value = weather.snowCover;
      skyUniforms.flash.value = weather.lightning;
      skyUniforms.squall.value = weather.heavy;
      const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, time - last));
      last = time;
      sky.position.copy(camera.position);
      sky.updateMatrixWorld();
      skyUniforms.glow.value = daylight.glow;
      skyUniforms.stars.value = daylight.stars;
      skyUniforms.time.value = time;
      waterUniforms.time.value = time;
      hemi.color.copy(daylight.skyColor);
      hemi.groundColor.copy(daylight.groundColor);
      hemi.intensity = daylight.hemiIntensity * 0.95 + daylight.stars * 0.3;
      sun.color.copy(daylight.sunColor);
      sun.intensity = daylight.sunIntensity * 0.8;
      sun.position.copy(daylight.sunDirection);
      (scene.fog as THREE.Fog).color.copy(daylight.haze).lerp(daylight.horizon, 0.18).multiplyScalar(0.89);
      cloudUniforms.shade.value.copy(daylight.cloud).lerp(daylight.middle, 0.45);
      // The clouds drift slowly with the breeze.
      const arr = cloudAttr.array as Float32Array;
      for (let i = 0; i < cloudCount; i++) arr[i * 4] = drift[i * 4] + Math.sin(time * 0.004 + i) * 60_000;
      cloudAttr.needsUpdate = true;

      // The weather.
      const gust = outside.gust;
      const speed = Math.hypot(gust.x, gust.z);
      const wx = speed > 1 ? gust.x / speed : 0.97;
      const wz = speed > 1 ? gust.z / speed : -0.23;
      skyUniforms.cover.value = weather.cloud;
      skyUniforms.mist.value = weather.mist;
      deck.x += wx * dt * (0.004 + weather.wind * 0.01 + gust.strength * 0.02);
      deck.y += wz * dt * (0.004 + weather.wind * 0.01 + gust.strength * 0.02);
      // A rainbow, as the rain clears with the sun out and not too high.
      const day = 1 - Math.min(1, daylight.stars * 3);
      skyUniforms.bow.value = smooth(0.15, 0.55, weather.wet) * (1 - smooth(0.2, 0.55, weather.cloud)) * (1 - weather.mist) * day * smooth(0, 0.08, daylight.sunUp) * (1 - smooth(0.6, 0.75, daylight.sunUp));
      // Rain and mist close the distance in.
      const fog = scene.fog as THREE.Fog;
      fog.near = THREE.MathUtils.lerp(THREE.MathUtils.lerp(85_000, 35_000, weather.rain), 5_000, weather.mist);
      fog.far = THREE.MathUtils.lerp(THREE.MathUtils.lerp(890_000, 385_000, weather.rain), 80_000, weather.mist) * (1 - 0.3 * weather.cloud);
      cloudUniforms.clear.value = (0.87 - 0.56 * daylight.stars) * (1 - weather.mist * 0.9) * (1 - 0.68 * weather.cloud);
      waterUniforms.rain.value = weather.rain;
      waterUniforms.rough.value = 0.7 + weather.wind * 0.8;
      (waterUniforms.gust.value as THREE.Vector3).set(wx, wz, gust.strength);
      paws.x += wx * dt * 0.18;
      paws.y += wz * dt * 0.18;
      swayUniforms.uSway.value.set(wx, wz, weather.wind * 0.012, gust.strength * 0.05);
      swayUniforms.uTime.value = time;
      lawnUniforms.uWave.value.set(wx, wz, gust.strength + weather.wind * 0.15);
      lawnUniforms.uTime.value = time;

      const g = outside.gull;
      gull.visible = g.on;
      if (g.on) {
        gull.position.set(g.x, g.y, g.z);
        gull.rotation.set(0, Math.atan2(Math.cos(g.heading), Math.sin(g.heading)), Math.sin(time * 0.3) * 0.12);
        gullUniforms.uBeat.value = time * Math.PI * 2 * 2.6;
        gullUniforms.uFlap.value = g.flap;
      }
      const b = outside.boat;
      boat.visible = b.on;
      if (b.on) {
        // Its sails out on the side away from the wind, heeling that way.
        const side = Math.sin(b.heading) > 0 ? 1 : -1;
        boat.position.set(b.x, LAKE_Y + Math.sin(time * 1.2) * 30, b.z);
        boat.scale.set(side, 1, 1);
        boat.rotation.set(Math.sin(time * 0.9) * 0.03, b.heading, -b.heel * side);
      }
    },
  };
}
