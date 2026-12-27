// The two pressed-glass profiles share a draw. Vary the wall's normal
// between the ribs, keeping its outside at the radius a fly bumps into.
import * as THREE from "three";
import { PATCHES, SOLIDS, topHeight, topPeak } from "@fly/world";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { freeze, paint, random } from "../../scene/build.ts";
import type { Batch } from "../../scene/build.ts";
import { LEMON, NOISE, SKIN, skin } from "./surfaces.ts";

const tumbler = SOLIDS.find(s => s.name === "lemonade")!;
const preserves = SOLIDS.find(s => s.name === "jam")!;
const saucer = SOLIDS.find(s => s.name === "saucer")!;
const f = tumbler.footprint;
const jar = preserves.footprint;
if (f.kind !== "circle" || jar.kind !== "circle") throw new Error("Garden glassware needs round footprints");

export const LIP = { x: f.x, z: f.z, r: f.r, y: topPeak(tumbler.top), inner: f.r - 2 };
const JAM = { x: jar.x, z: jar.z, r: jar.r, y: topPeak(preserves.top) };

function turned(profile: number[][], segments: number) {
  return new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), segments);
}

/** A solid heel, a fine rim just proud of the drink, and shallow vertical
 * flutes that die out an inch below the rim. */
export function glassWall() {
  const { r, y } = LIP;
  const foot = topHeight(saucer, LIP.x, LIP.z);
  const wall = turned([
    [r - 2.5, foot], [r - 0.6, foot], [r - 0.1, foot + 0.6], [r, 4], [r, 7], [r, 12], [r, y - 35],
    [r, y - 28], [r, y - 23], [r, y - 2], [r, y - 0.36], [r - 0.56, y + 0.19],
    [r - 1.43, y + 0.25], [r - 2, y], [r - 2, y - 1.8],
  ], 96);
  const pos = wall.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = pos.getY(i);
    const rib = (1 - Math.cos(Math.atan2(z, x) * 24)) * 0.19;
    const k = 1 - rib * THREE.MathUtils.smoothstep(h, 5, 11) * (1 - THREE.MathUtils.smoothstep(h, y - 36, y - 23)) / r;
    pos.setXYZ(i, x * k, h, z * k);
  }
  wall.computeVertexNormals();
  return wall.translate(LIP.x, 0, LIP.z);
}

/** The celadon glaze follows the walkable saucer, including its shallow moat. */
function glazedSaucer() {
  const f = saucer.footprint, top = saucer.top;
  if (f.kind !== "circle" || top.kind !== "dish") throw new Error("The glass needs a round saucer");
  const profile: THREE.Vector2[] = [];
  // No intermediate rings in the flat well. Put them in the two
  // curves where the lip catches the light and the painted lines run.
  for (const t of [LIP.inner / f.r, 0.57, top.inner, 0.749, 0.79, 0.831, 0.855, top.lip, 0.906, 0.935, 0.959, 0.984, 1]) {
    const r = t * f.r;
    profile.push(new THREE.Vector2(r, topHeight(saucer, f.x + Math.min(r, f.r * 0.9999), f.z)));
  }
  // Outside in, so its faces point up.
  profile.reverse();
  return paint(new THREE.LatheGeometry(profile, 56).translate(f.x, 0, f.z), (p) => {
    const s = Math.hypot(p.x - f.x, p.z - f.z) / f.r;
    if (Math.abs(s - top.lip) < 0.016) return "#d3d1ab";
    if (Math.abs(s - (top.lip + 0.055)) < 0.012) return "#426961";
    return s < top.inner + 0.02 ? (s < 0.55 ? "#415749" : "#8caf9c") : "#6b9282";
  });
}

/** How many rings can spread on the pool at once. */
const RIPPLES = 4;

function lemonadeSurface(group: THREE.Group) {
  const pool = PATCHES.find((p) => p.name === "lemonade")!;
  const ripples = new Float32Array(RIPPLES * 4).fill(-100);
  const poolUniforms = { uTime: { value: 0 }, uRipples: { value: ripples } };
  const well = topHeight(saucer, pool.x, pool.z);
  const poolMaterial = new THREE.MeshStandardMaterial({ color: "#f8cf61", roughness: 0.17, transparent: true, opacity: 0.8, envMapIntensity: 0.5, depthWrite: false });
  poolMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, poolUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vTable; varying vec2 vPool;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTable = (modelMatrix * vec4(transformed, 1.0)).xz; vPool = uv * 2.0 - 1.0;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vTable; varying vec2 vPool;\nuniform float uTime;\nuniform vec4 uRipples[${RIPPLES}];\n${NOISE}`)
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
{
  // The drink curves up against the glass and the spill down against
  // the glaze. The two circles of liquid share radial UVs.
  vec2 centre = vec2(${LIP.x.toFixed(1)}, ${LIP.z.toFixed(1)});
  bool cup = distance(vTable, centre) < ${LIP.r.toFixed(1)};
  float size = cup ? ${LIP.inner.toFixed(1)} : ${pool.r.toFixed(1)};
  float gap = (1.0 - length(vPool)) * size;
  float rim = 1.0 - smoothstep(0.0, cup ? 1.25 : 0.68, gap);
  vec2 slope = (cup ? 0.34 : -0.47) * rim * vPool;
  float arc = dot(vPool, vec2(0.48, -0.88));
  float shade = rim * (arc * 1.7 - 0.36);
  float glint = 1.0 - smoothstep(0.09, 0.28 + fwidth(gap), abs(gap - 0.35));
  shade += glint * (0.4 + 3.2 * max(0.0, -arc));
  // A little air clings to the edge. Filter it away in the wide view.
  float px = length(fwidth(vTable));
  if (px < 0.65) {
    vec2 cell = floor(vTable / 1.35);
    vec2 bubble = vTable - (cell + 0.5) * 1.35 + (vec2(hash21(cell), hash21(cell + 3.0)) - 0.5) * 0.62;
    float radius = 0.07 + 0.24 * hash21(cell + 7.0);
    float clearance = size - length(vPool * size - vec2(bubble.x, -bubble.y));
    float coverage = (0.015 + (1.0 - smoothstep(0.4, 2.6, clearance)) * 0.62) * step(radius, clearance);
    float air = step(hash21(cell + 8.0), coverage) * resolved(px, radius * 2.1);
    float edge = 1.0 - smoothstep(0.014, 0.05 + px, abs(length(bubble) - radius));
    shade += air * edge * clamp(5.0 * bubble.y / radius, -1.9, 4.0);
  }
  // Each disturbance spreads rings at 6 mm/s, a millimetre apart.
  for (int i = 0; i < ${RIPPLES}; i++) {
    vec4 r = uRipples[i];
    float age = uTime - r.z;
    if (age < 0.0 || age > 4.0) continue;
    if (cup != (distance(r.xy, centre) < ${LIP.r.toFixed(1)})) continue;
    vec2 d = vTable - r.xy;
    float dist = length(d) + 1e-4;
    float front = age * 6.0;
    float behind = front - dist;
    if (behind < 0.0) continue;
    float fade = exp(-behind * 0.5) * exp(-age * 0.8) * r.w * smoothstep(0.0, 0.5, behind);
    slope += d / dist * sin(behind * 6.0) * fade * 0.6;
    shade += cos(behind * 6.0) * fade;
  }
  // Let the reflected sky cool the far side at grazing angles.
  float fresnel = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.91, 0.96), 0.61 * fresnel);
  diffuseColor.rgb *= 1.0 + shade * 0.22 + (cup ? arc * 0.11 : -0.035);
  diffuseColor.a = min(1.0, diffuseColor.a + rim * 0.16 + 0.1 * fresnel);
  vec3 tilted = normalize(vec3(-slope.x, 1.0, -slope.y));
  normal = normalize((viewMatrix * vec4(tilted, 0.0)).xyz);
}`,
      );
  };
  poolMaterial.customProgramCacheKey = () => "pool";
  // Use one draw for both liquid surfaces. A ripple in the moat should
  // never cross the glass and appear on top of the drink.
  const spill = new THREE.CircleGeometry(pool.r, 40).rotateX(-Math.PI / 2).translate(pool.x, well + 0.05, pool.z);
  const surface = new THREE.CircleGeometry(LIP.inner, 72).rotateX(-Math.PI / 2).translate(LIP.x, LIP.y, LIP.z);
  const poolMesh = new THREE.Mesh(mergeGeometries([spill, surface]), poolMaterial);
  spill.dispose();
  surface.dispose();
  poolMesh.renderOrder = 2;
  freeze(poolMesh);
  group.add(poolMesh);
  let nextRipple = 0;
  let nextDrip = 2;
  const ripple = (x: number, z: number, strength: number) => {
    const offset = nextRipple * 4;
    ripples[offset] = x;
    ripples[offset + 1] = z;
    ripples[offset + 2] = poolUniforms.uTime.value;
    ripples[offset + 3] = strength;
    nextRipple = (nextRipple + 1) % RIPPLES;
  };
  const rnd = random(11);
  return {
    mesh: poolMesh,
    ripple,
    update(time: number) {
      poolUniforms.uTime.value = time;
      // Now and then a drop of dew runs down the glass into the pool.
      if (time > nextDrip) {
        const a = rnd.range(0, Math.PI * 2);
        const r = Math.sqrt(rnd.next()) * pool.r * 0.7;
        ripple(pool.x + Math.cos(a) * r, pool.z + Math.sin(a) * r, rnd.range(0.4, 1));
        nextDrip = time + rnd.range(3, 9);
      }
    },
  };
}

export function tableware(group: THREE.Group, batch: Batch, glossy: THREE.MeshStandardMaterial, juicy: THREE.MeshStandardMaterial) {
  const { x, z, r, inner, y } = LIP;
  const glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.11, transparent: true, opacity: 0.15, depthWrite: false, envMapIntensity: 0.92 });
  glass.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      /* glsl */ `float facing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
float fresnel = pow(1.0 - facing, 2.6);
// The narrow band just inside the silhouette refracts the darker garden.
float band = smoothstep(0.08, 0.23, facing) * (1.0 - smoothstep(0.23, 0.45, facing));
vec3 mirror = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
// A clear strip of sky between the trees, broken up by the fluting.
float sky = 1.0 - smoothstep(0.04, 0.19, abs(mirror.x - mirror.z * 0.41 - 0.77));
outgoingLight *= 1.0 - 0.72 * band + 0.66 * sky;
diffuseColor.a += sky * 0.16;
diffuseColor.a = min(1.0, diffuseColor.a + fresnel * 0.8 + band * 0.35 + max(outgoingLight.g - 0.6, 0.0) * 0.55);
#include <opaque_fragment>`,
    );
  };
  glass.customProgramCacheKey = () => "picnic-glass";
  const tumblerWall = paint(glassWall(), p => p.y < 6 || p.y > y - 2 ? "#c2e3e2" : "#9cbbb6");
  const potWall = paint(turned([[JAM.r - 1, 0], [JAM.r, 0.6], [JAM.r, 3], [JAM.r, JAM.y - 9],
    [JAM.r - 0.3, JAM.y - 7], [JAM.r - 1.5, JAM.y - 5]], 48).translate(JAM.x, 0, JAM.z), "#b1bdbc");
  const walls = new THREE.Mesh(mergeGeometries([tumblerWall, potWall]), glass);
  tumblerWall.dispose();
  potWall.dispose();
  walls.renderOrder = 3;
  freeze(walls);
  group.add(walls);

  // The glass gathers light at its polished foot and rolled lip.
  batch.add(glossy, paint(turned([[r - 1, 1.1], [r - 0.2, 1.9], [r - 0.2, 2.4], [r - 0.6, 3.2], [r - 1.3, 5.1],
    [r - 1.8, 6.4], [0, 6.4]], 48).translate(x, 0, z), p => p.y < 2 ? "#53685d" : p.y < 3 ? "#cedbd1" : p.y < 5.2 ? "#819c96" : "#d7bc66"));
  batch.add(glossy, paint(turned([[r - 0.4, y - 1.3], [r - 0.34, y - 0.64], [r - 0.75, y], [inner, y - 0.1]], 64).translate(x, 0, z),
    p => p.y < y - 1 ? "#527372" : p.y < y - 0.2 ? "#9eb3a5" : "#e3dfc9"));

  const liquid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.26, transparent: true, opacity: 0.54, depthWrite: false, envMapIntensity: 0.26 });
  liquid.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      /* glsl */ `float edge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
diffuseColor.a += 0.27 * edge;
outgoingLight *= 1.0 - edge * 0.25;
#include <opaque_fragment>`,
    );
  };
  liquid.customProgramCacheKey = () => "picnic-lemonade";
  const drink = new THREE.Mesh(paint(turned([[inner - 0.3, 5.5], [inner, 9], [inner, 24], [inner, y - 32], [inner, y - 3], [inner, y]], 72).translate(x, 0, z),
    p => p.y < 7 ? "#a56b22" : p.y < 12 ? "#cf8e17" : p.y < y - 40 ? "#f4bc29" : p.y < y - 4 ? "#f9d067" : "#f9e3a1"), liquid);
  drink.renderOrder = 2;
  freeze(drink);
  group.add(drink);
  const wheel = new THREE.CylinderGeometry(LEMON.r, LEMON.r, 3.6, 48).applyMatrix4(LEMON.at);
  batch.add(juicy, skin(paint(wheel, "#fff8bf"), SKIN.lemon));

  // A squat pot of preserves, with the rolled seam of a brass lid.
  const j = JAM;
  batch.add(juicy, skin(paint(turned([[0, 1], [j.r - 2, 1], [j.r - 1.3, 4], [j.r - 1.3, j.y - 11], [j.r - 2.6, j.y - 8], [0, j.y - 8]], 48)
    .translate(j.x, 0, j.z), "#761727"), SKIN.jam));
  const lid = turned([[0, -6], [j.r - 0.7, -6], [j.r, -5.4], [j.r, -4.8], [j.r - 0.35, -4.3], [j.r - 0.35, -1.1],
    [j.r - 1, -0.12], [j.r - 2.4, 0.07], [j.r - 3.3, -0.15], [j.r - 4.8, -0.23], [j.r - 5.6, 0], [0, 0]], 48);
  batch.add(glossy, paint(lid, p => p.y < -5 ? "#79532e" : p.y < -4.5 ? "#d9b77a" : p.y < -0.5 ? "#94703f" : p.y > 0.05 ? "#daba7e" : "#b38f58").translate(j.x, j.y, j.z));
  batch.add(juicy, skin(glazedSaucer(), SKIN.plain));
  return { glass, liquid, drink, lemonade: lemonadeSurface(group) };
}
