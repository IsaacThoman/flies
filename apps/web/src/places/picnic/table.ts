// The picnic's table and everything on it, built from the world's description
// (packages/world/src/picnic.ts) so that what the fly stands on is exactly
// what is drawn. Merged by material into a few meshes. Everything on it gets
// wet in the rain, and takes the shadow of a gull passing over; its comings
// and goings are in life.ts.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { DECOR, HAPPENINGS, PATCHES, PICNIC_OBJECTS, TABLE_RADIUS, picnicFruitCurve, topHeight, topNormal, topPeak } from "@fly/world";
import type { Happening, Solid } from "@fly/world";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Batch, canvas2d, canvasTexture, freeze, mat4, paint, random } from "../../scene/build.ts";
import { Snow, snowDust } from "../../scene/snow.ts";
import { shaded } from "../../scene/shade.ts";
import type { SceneSet } from "../types.ts";
import { LAWN_Y } from "./backdrop.ts";
import { achenes } from "./strawberry.ts";
import { LIP, tableware } from "./tableware.ts";
import { Goings } from "./life.ts";
import { BEAD_FRAGMENT } from "./rain.ts";
import { outside } from "./outside.ts";
import { TABLE_SHADOWS, gardenLight } from "./shadows.ts";
import { LEAF_FRAGMENT, leafGeometry } from "./visitors.ts";
import { BUMP, ENAMEL, LINEN, NOISE, SKIN, fruitSkins, skin } from "./surfaces.ts";

const byName = (name: string) => PICNIC_OBJECTS.filter((s) => s.name === name);
const one = (name: string) => byName(name)[0];

/** Where a wet jar of lemonade once stood, out toward the lake, and left a ring. */
export const JAR_RING = { x: -40, z: -150, r: 34 };

// Ambient contact belongs to the footprint, even under overcast skies. The
// shadows cast across the table by the moving sun are separate (shadows.ts).
function tableTexture() {
  const S = 1024;
  const { canvas, g } = canvas2d(S, S);
  const base = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  base.addColorStop(0, "#e2d6be");
  base.addColorStop(0.78, "#d9ccb2");
  base.addColorStop(1, "#c8bba1");
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2);
  g.scale(S / (TABLE_RADIUS * 2), S / (TABLE_RADIUS * 2));
  for (const solid of PICNIC_OBJECTS) {
    if ((solid.bottom && solid.top.kind === "flat") || ["lemonade", "dew", "crumb", "pip"].includes(solid.name)) continue;
    const f = solid.footprint;
    const rx = f.kind === "circle" ? f.r : f.kind === "ellipse" ? f.rx : f.hx * 1.23;
    const rz = f.kind === "circle" ? f.r : f.kind === "ellipse" ? f.rz : f.hz * 1.23;
    g.save();
    g.translate(f.x, f.z);
    if (f.kind !== "circle") g.rotate(-f.angle);
    g.scale(rx, rz);
    const shade = g.createRadialGradient(0, 0, 0, 0, 0, 1.5);
    shade.addColorStop(0, "rgba(36,29,29,0.81)");
    shade.addColorStop(0.61, "rgba(46,31,25,0.56)");
    shade.addColorStop(0.691, "rgba(69,52,42,0.32)");
    shade.addColorStop(0.82, "rgba(69,52,42,0.06)");
    shade.addColorStop(1, "rgba(69,52,42,0)");
    g.fillStyle = shade;
    g.fillRect(-1.5, -1.5, 3, 3);
    g.restore();
  }
  return canvasTexture(canvas);
}

/** Blurred leaves in the tree above the table. Only their shadow falls in
 * the frame. Store its coverage once, so a breeze can move the whole bough. */
function canopy() {
  const { canvas, g } = canvas2d(256, 256);
  const rnd = random(303);
  g.fillStyle = "#000";
  g.fillRect(0, 0, 256, 256);
  const leaf = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  leaf.addColorStop(0, "rgba(255,255,255,0.98)");
  leaf.addColorStop(0.66, "rgba(255,255,255,0.91)");
  leaf.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = leaf;
  for (const [x, z, size] of [[38, 60, 56], [40, 145, 36], [72, 214, 38], [192, 41, 42], [229, 123, 34], [212, 199, 24]]) {
    for (let i = 0; i < 67; i++) {
      const a = rnd.range(0, Math.PI * 2);
      const r = Math.sqrt(rnd.next()) * size;
      g.save();
      g.translate(x + r * Math.cos(a), z + r * Math.sin(a));
      g.rotate(a + rnd.range(-0.8, 0.8));
      g.scale(rnd.range(6, 14), rnd.range(2, 5.6));
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }
  }
  return canvasTexture(canvas, { srgb: false });
}

/**
 * In the rain the napkin darkens as the cloth soaks it up, and the enamel
 * takes a film of water, pooling here and there, that mirrors the sky, and
 * is beaded with drops: each a lens in the shading (its slope bends the
 * light, its rim darkens), as many as there are pixels for, so they cover
 * the table without a vertex between them. In a gust ripples run across the
 * cloth.
 */
type TableUniforms = { uWet: { value: number }; uGust: { value: THREE.Vector3 }; uTime: { value: number }; uPicnicSun: { value: THREE.Vector3 }; uOpenness: { value: number } };

function clothShader(material: THREE.MeshStandardMaterial, uniforms: TableUniforms) {
  const { napkin } = DECOR;
  material.userData.uniforms = { uCanopy: { value: canopy() } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, material.userData.uniforms);
    shader.uniforms.uNapkin = { value: new THREE.Vector4(napkin.x, napkin.z, napkin.size / 2, napkin.angle) };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vTable;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTable = (modelMatrix * vec4(transformed, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
uniform vec4 uNapkin;
uniform sampler2D uCanopy;
uniform float uOpenness;
uniform float uWet;
uniform vec3 uGust;
uniform float uTime;
varying vec2 vTable;
${NOISE}
${ENAMEL(TABLE_RADIUS, JAR_RING)}
${TABLE_SHADOWS}
float enamelRough;
vec2 enamelPeel;
${LINEN}
${BUMP}

// Where the water lies thickest on the enamel: soft blobs a few centimetres across, spreading as it gets wetter.
float puddles(vec2 p) {
  float n = sin(p.x * 0.043 + sin(p.y * 0.031) * 2.1) + sin(p.y * 0.052 + sin(p.x * 0.027) * 2.4) + 0.5 * sin((p.x + p.y) * 0.091);
  return smoothstep(1.9 - 2.4 * uWet, 2.15 - 2.4 * uWet, n);
}
// A bead of water in this cell of a grid (cells \`size\` mm across), if the table is wet enough for one: its slope, and how far in from its rim (0 to 1), or -1.
vec3 bead(vec2 p, float size, float salt) {
  vec2 cell = floor(p / size);
  vec2 f = p / size - cell;
  float h1 = fract(sin(dot(cell, vec2(127.1, 311.7)) + salt) * 43758.5453);
  float h2 = fract(sin(dot(cell, vec2(269.5, 183.3)) + salt) * 43758.5453);
  float h3 = fract(sin(dot(cell, vec2(419.2, 371.9)) + salt) * 43758.5453);
  float r = mix(0.16, 0.4, h3 * h3);
  vec2 d = (f - (vec2(h1, h2) * (1.0 - 2.0 * r) + r)) / r;
  float dd = dot(d, d);
  if (dd >= 1.0 || h1 * 0.6 + h3 * 0.4 > uWet * 0.95) return vec3(0.0, 0.0, -1.0);
  // A cap of water: level in the middle, steep at its rim.
  return vec3(d * 0.7 / sqrt(max(0.12, 1.0 - dd * 0.9)), 1.0 - dd);
}
vec3 napkinUV() {
  vec2 d = vTable - uNapkin.xy;
  float c = cos(uNapkin.w), s = sin(uNapkin.w);
  vec2 uv = vec2(d.x * c - d.y * s, d.x * s + d.y * c);
  vec2 hem = abs(uv) - uNapkin.z;
  hem += 0.38 * sin(uv.yx * 0.18) + 0.47 * sin(uv.yx * 0.047 + 1.3);
  return vec3(uv, length(max(hem + 2.0, 0.0)) + min(max(hem.x, hem.y) + 2.0, 0.0) - 2.0);
}`,
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `#include <map_fragment>
vec3 nap = napkinUV();
vec2 uv = nap.xy;
float edge = nap.z;
float aa = fwidth(edge) + 0.02;
float inside = 1.0 - smoothstep(-aa, aa, edge);
float threadHeight;
vec3 cloth = linen(uv, uNapkin.z, threadHeight);
// The hem: folded under (a touch darker) and stitched in blue.
float hem = smoothstep(-3.4 - aa, -3.4 + aa, edge);
cloth *= 1.0 - hem * 0.06;
float fold = exp(-uv.x * uv.x / 5.0) + exp(-uv.y * uv.y / 5.0);
cloth *= 1.0 - fold * 0.06;
cloth *= 1.0 + 0.032 * sin(uv.x * 0.22 + 0.75 * sin(uv.y * 0.07)) + 0.02 * sin(uv.y * 0.38 - uv.x * 0.08);
float stitchLine = 1.0 - smoothstep(0.07, 0.07 + fwidth(edge) + 0.03, abs(edge + 1.7));
float along = (abs(uv.x) > abs(uv.y) ? uv.y : uv.x) / 1.7;
float stepWidth = fwidth(along);
float dash = mix(smoothstep(0.35 - stepWidth, 0.35 + stepWidth, fract(along)), 0.65, smoothstep(0.15, 0.5, stepWidth));
cloth = mix(cloth, vec3(0.34, 0.45, 0.46), stitchLine * dash * 0.74 * resolved(aa, 1.2));
// Wet linen goes darker and greyer, the table showing through it.
cloth = mix(cloth, cloth * vec3(0.64, 0.68, 0.76), uWet * 0.85);
diffuseColor.rgb *= mix(vec3(1.0), cloth, inside);
// A hairline of shadow where the cloth's edge stands off the table.
diffuseColor.rgb *= 1.0 - (1.0 - inside) * (1.0 - smoothstep(0.0, 1.5, edge)) * 0.42;
// The enamel round it, worn by use.
float tablePx = length(fwidth(vTable));
vec4 worn = enamel(vTable, tablePx);
diffuseColor.rgb *= mix(worn.rgb, vec3(1.0), inside);
enamelRough = worn.a * (1.0 - inside);
enamelPeel = peel(vTable, tablePx) * (1.0 - inside);
float puddle = puddles(vTable) * uWet;
diffuseColor.rgb *= 1.0 - (1.0 - inside) * puddle * 0.05;
// Beads, two sizes, faded out where they would be smaller than the pixels.
vec3 drop = vec3(0.0, 0.0, -1.0);
float beading = 0.0;
if (uWet > 0.02 && inside < 0.5) {
  drop = bead(vTable, 2.6, 0.0);
  vec3 small = bead(vTable + 1.3, 1.15, 7.0);
  if (small.z > drop.z) drop = small;
  beading = (1.0 - smoothstep(0.12, 0.45, fwidth(vTable.x) / 1.15)) * step(0.0, drop.z);
  diffuseColor.rgb *= 1.0 - beading * pow(1.0 - drop.z, 3.0) * 0.35;
}`,
      )
      .replace(
        "#include <lights_fragment_end>",
        /* glsl */ `#include <lights_fragment_end>
vec2 sway = uGust.xy * (sin(uTime * 0.82) * 2.0 + 7.0 * uGust.z);
vec2 leaves = (vTable + sway + vec2(0.0, 32.0) * uPicnicSun.x) / 720.0;
float bough = texture2D(uCanopy, vec2(0.5) + vec2(leaves.x, -leaves.y)).r;
float tableShade = max(picnicShadow(vTable), bough * uOpenness * 0.72);
reflectedLight.directDiffuse *= 1.0 - tableShade;
reflectedLight.directSpecular *= 1.0 - tableShade;
reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(0.79, 0.87, 0.96), tableShade);`,
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor + enamelRough, 0.92, inside);\nroughnessFactor = mix(roughnessFactor, mix(mix(0.13, 0.025, puddle), 0.6, inside), uWet);\nroughnessFactor = mix(roughnessFactor, 0.02, beading);")
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
{
  // Where it was folded in four: two soft ridges across the middle.
  vec2 slope = vec2(-uv.x * exp(-uv.x * uv.x / 3.0), -uv.y * exp(-uv.y * uv.y / 3.0)) * 0.10 * inside;
  slope += 0.065 * inside * vec2(cos(uv.x * 0.22 + sin(uv.y * 0.07)), 0.68 * cos(uv.y * 0.38 - uv.x * 0.08));
  vec3 tilted = normalize(vec3(-slope.x, 1.0, -slope.y));
  float c = cos(uNapkin.w), s = sin(uNapkin.w);
  tilted = vec3(tilted.x * c + tilted.z * s, tilted.y, -tilted.x * s + tilted.z * c);
  tilted = normalize(tilted - vec3(enamelPeel.x, 0.0, enamelPeel.y));
  // A gust sends ripples running across the cloth.
  tilted = normalize(tilted - vec3(uGust.x, 0.0, uGust.y) * cos(dot(vTable, uGust.xy) * 0.35 - uTime * 7.0) * 0.06 * uGust.z * inside);
  tilted = normalize(mix(tilted, normalize(vec3(-drop.x, 1.0, -drop.y)), beading));
  normal = normalize((viewMatrix * vec4(tilted, 0.0)).xyz);
  normal = bumped(normal, threadHeight * inside);
}`,
      );
  };
  material.customProgramCacheKey = () => "picnic-linen";
}

/** A soft ellipse on the table: a shadow, or with `light` the bright spot a drop of water focuses the sun into. */
type Spot = { x: number; z: number; rx: number; rz: number; angle: number; strength: number; light?: boolean };

/** Soft shadows under the small things on the table, where things touch it, and the light focused under drops: one merged mesh of blurred ellipses. */
function contactShadows(spots: readonly Spot[], sun: { value: number }) {
  const { canvas, g } = canvas2d(64, 64);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.6)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const pieces = spots.map((spot) => {
    const quad = new THREE.PlaneGeometry(spot.rx * 2, spot.rz * 2).rotateX(-Math.PI / 2).rotateY(spot.angle).translate(spot.x + spot.rx * 0.12, 0.015, spot.z + spot.rz * 0.15);
    const tone = new Float32Array(quad.attributes.position.count * 4);
    const [r, g, b] = spot.light ? [1, 0.96, 0.77] : [0.04, 0.03, 0.026];
    for (let i = 0; i < tone.length; i += 4) tone.set([r, g, b, spot.strength], i);
    quad.setAttribute("tone", new THREE.BufferAttribute(tone, 4));
    return quad;
  });
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: canvasTexture(canvas, { srgb: false }) }, sun },
    vertexShader: "attribute vec4 tone; varying vec2 vUv; varying vec4 vTone; void main() { vUv = uv; vTone = tone; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform sampler2D map; uniform float sun;
      varying vec2 vUv; varying vec4 vTone;
      void main() { gl_FragColor = vec4(vTone.rgb * sun, texture2D(map, vUv).a * vTone.a); }`,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 1;
  freeze(mesh);
  return mesh;
}

/** The top of a domed solid as a mesh: a polar grid over its footprint, at exactly its height. */
function domeGeometry(solid: Solid, rings: number, segments: number) {
  const f = solid.footprint;
  if (f.kind === "box") throw new Error("Boxes are flat");
  const rx = f.kind === "circle" ? f.r : f.rx;
  const rz = f.kind === "circle" ? f.r : f.rz;
  const angle = f.kind === "circle" ? 0 : f.angle;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  // Adjacent triangles share these samples; querying the world once per point keeps the veil short.
  const count = (rings + 1) * (segments + 1);
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const indices: number[] = [];
  const n = { x: 0, y: 1, z: 0 };
  for (let i = 0; i <= rings; i++) {
    const sv = i / rings;
    for (let j = 0; j <= segments; j++) {
      const th = (j / segments) * Math.PI * 2;
      const u = Math.cos(th) * rx * sv;
      const v = Math.sin(th) * rz * sv;
      const x = f.x + u * c + v * s;
      const z = f.z - u * s + v * c;
      const y = i === rings && solid.top.kind === "dome" ? solid.top.base : topHeight(solid, x, z);
      topNormal(solid, x, z, n);
      const k = (i * (segments + 1) + j) * 3;
      positions[k] = x;
      positions[k + 1] = y;
      positions[k + 2] = z;
      normals[k] = n.x;
      normals[k + 1] = n.y;
      normals[k + 2] = n.z;
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * (segments + 1) + j;
      const b = a + segments + 1;
      indices.push(a, b + 1, b);
      if (i > 0) indices.push(a, a + 1, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Draw the underside from the contact curve. Between the foot and
 * the steep turn at the equator, one ring spans several shallow steps. */
export function roundFruit(solid: Solid) {
  const segments = solid.name === "apple" ? 40 : 26;
  const f = solid.footprint, top = solid.top;
  if (f.kind !== "circle" || top.kind !== "dome") throw new Error("Round fruit needs a round dome");
  const profile: THREE.Vector2[] = [];
  const curve = picnicFruitCurve(solid);
  for (let i = 0; i < curve.length - 1; i++) {
    if (i <= 2 || i % 3 === 0 || i >= curve.length - 3) profile.push(new THREE.Vector2(curve[i].r, curve[i].y));
  }
  const rings = Math.ceil(segments / 4);
  for (let i = 0; i <= rings; i++) {
    const a = i * Math.PI / (2 * rings);
    profile.push(new THREE.Vector2(f.r * Math.cos(a), top.base + top.height * Math.sin(a)));
  }
  return new THREE.LatheGeometry(profile, segments).translate(f.x, 0, f.z);
}

/** A stalk along a curve, round and tapering from one radius to the other. */
function stalk(curve: THREE.Curve<THREE.Vector3>, segments: number, from: number, to: number) {
  const radial = 8;
  const geometry = new THREE.TubeGeometry(curve, segments, 1, radial);
  const pos = geometry.attributes.position;
  const centre = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    curve.getPointAt(i / segments, centre);
    const r = from + (to - from) * (i / segments);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      v.fromBufferAttribute(pos, k).sub(centre).multiplyScalar(r).add(centre);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
  }
  return geometry;
}

/**
 * The matte things: the leaves among them have their veins drawn in, as the
 * fallen ones' are (visitors.ts); the sugar cubes are pressed from crystals,
 * each catching the light its own way, a few glinting. Anything not a leaf
 * has `aAlong` -1, and sugar has `aAcross` 1 (notLeaf).
 */
function veined(material: THREE.MeshStandardMaterial) {
  const cube = byName("sugar").find(s => s.bottom)!;
  const f = cube.footprint;
  if (f.kind !== "box") throw new Error("Sugar is pressed into cubes");
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uVein = { value: new THREE.Color("#a6ae69") };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aAlong;\nattribute float aAcross;\nvarying vec2 vLeaf;\nvarying vec3 vWorld;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLeaf = vec2(aAlong, aAcross);\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform vec3 uVein;\nvarying vec2 vLeaf;\nvarying vec3 vWorld;\nfloat grainRough;\nfloat grainHeight;\n${NOISE}\n${BUMP}`)
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
grainRough = 0.0;
grainHeight = 0.0;
if (vLeaf.x >= 0.0) {${LEAF_FRAGMENT}
} else if (vLeaf.y > 0.5) {
  // The upper cube occludes the light on the two it rests on.
  vec2 offset = vWorld.xz - vec2(${f.x.toFixed(2)}, ${f.z.toFixed(2)});
  float ca = cos(${f.angle.toFixed(3)}), sa = sin(${f.angle.toFixed(3)});
  vec2 box = abs(mat2(ca, sa, -sa, ca) * offset) - vec2(${f.hx.toFixed(2)}, ${f.hz.toFixed(2)});
  float distanceBelow = ${cube.bottom!.toFixed(2)} - vWorld.y;
  float near = 1.0 - smoothstep(0.0, 4.8, max(box.x, box.y) + max(0.0, distanceBelow));
  float surface = 1.0 - smoothstep(0.0, 3.0, vWorld.y);
  diffuseColor.rgb *= 1.0 - 0.46 * surface - 0.44 * near * step(-0.02, distanceBelow);
  float sharp = resolved(length(fwidth(vWorld)), 0.38);
  // Crystals packed every which way: a turned grid, warped, so no two faces line up.
  vec3 q = mat3(0.8, 0.36, -0.48, -0.6, 0.48, -0.64, 0.0, 0.8, 0.6) * vWorld / 0.3;
  q += vec3(vnoise3(vWorld * 3.0), vnoise3(vWorld * 3.0 + 7.0), vnoise3(vWorld * 3.0 + 13.0)) * 0.8;
  float grain = hash31(floor(q));
  float glint = step(0.93, grain);
  diffuseColor.rgb *= 1.0 + (grain * 0.2 - 0.12 + glint * 0.12) * sharp;
  grainRough = (glint * -0.55 + grain * 0.15 - 0.1) * sharp;
  grainHeight = grain * 0.03 * sharp;
}`,
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + grainRough, 0.04, 1.0);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = bumped(normal, grainHeight);");
  };
  material.customProgramCacheKey = () => "veined";
  return material;
}

function notLeaf(geometry: THREE.BufferGeometry, sugar = false) {
  const count = geometry.attributes.position.count;
  geometry.setAttribute("aAlong", new THREE.BufferAttribute(new Float32Array(count).fill(-1), 1));
  geometry.setAttribute("aAcross", new THREE.BufferAttribute(new Float32Array(count).fill(sugar ? 1 : 0), 1));
  return geometry;
}

/** A leaf still on its fruit, along z: cupped, its tip drooping, seen from either side. */
function growingLeaf(length: number, dark: string, edge: string) {
  const top = leafGeometry(length, dark, edge).translate(length * 0.5, 0, 0).rotateY(Math.PI / 2);
  const pos = top.attributes.position;
  const along = top.attributes.aAlong;
  const across = top.attributes.aAcross;
  for (let i = 0; i < pos.count; i++) {
    const t = along.getX(i);
    const width = Math.sin(t * Math.PI);
    pos.setY(i, (width * (0.124 + across.getX(i) ** 2 * 0.068) - t * t * 0.17) * length);
  }
  top.computeVertexNormals();
  const upper = top.toNonIndexed();
  top.dispose();
  // The underside: the same faces turned over.
  const under = upper.clone();
  for (const name of Object.keys(under.attributes)) {
    const attr = under.attributes[name];
    for (let t = 0; t < attr.count; t += 3) {
      for (let k = 0; k < attr.itemSize; k++) {
        const a = attr.array[(t + 1) * attr.itemSize + k];
        attr.array[(t + 1) * attr.itemSize + k] = attr.array[(t + 2) * attr.itemSize + k];
        attr.array[(t + 2) * attr.itemSize + k] = a;
      }
    }
  }
  const normals = under.attributes.normal;
  for (let i = 0; i < normals.count; i++) normals.setXYZ(i, -normals.getX(i), -normals.getY(i), -normals.getZ(i));
  const leaf = mergeGeometries([upper, under]);
  upper.dispose();
  under.dispose();
  return leaf;
}

export function buildTable(): SceneSet {
  const group = new THREE.Group();
  const rnd = random(11);
  const glossy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0, envMapIntensity: 0.32 });
  const { seeds, leaves, dimples } = achenes(glossy);
  const juicy = fruitSkins(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.19, metalness: 0, envMapIntensity: 0.3 }), dimples);
  const matte = veined(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, envMapIntensity: 0.28 }));
  const tableMaterial = new THREE.MeshStandardMaterial({ map: tableTexture(), roughness: 0.42, envMapIntensity: 0.27 });
  const tableUniforms: TableUniforms = { uWet: { value: 0 }, uGust: { value: new THREE.Vector3() }, uTime: { value: 0 }, uPicnicSun: { value: new THREE.Vector3(0, 1, 0) }, uOpenness: { value: 1 } };
  clothShader(tableMaterial, tableUniforms);
  const batch = new Batch();
  const dry = (geometry: THREE.BufferGeometry, matrix?: THREE.Matrix4) => batch.add(matte, notLeaf(geometry), matrix);
  const fruit = (kind: number, geometry: THREE.BufferGeometry, matrix?: THREE.Matrix4) => batch.add(juicy, skin(geometry, kind), matrix);
  const seen: THREE.Object3D[] = [];

  // Roll the rim down from the walkable edge so it never covers a fly's feet.
  const top = new THREE.Mesh(new THREE.CircleGeometry(TABLE_RADIUS, 128).rotateX(-Math.PI / 2), tableMaterial);
  freeze(top);
  group.add(top);
  seen.push(top);
  const rim = new THREE.LatheGeometry(
    [[-TABLE_RADIUS, -13], [-2, -13], [1.5, -10.4], [1.6, -5.1], [2.8, -3.8], [2.8, -2.4], [0, 0]]
      .map(([r, y]) => new THREE.Vector2(TABLE_RADIUS + r, y)), 128);
  batch.add(glossy, paint(rim, p => p.y < -11 ? "#364b46" : p.y < -4.9 ? "#4c6560" : p.y < -2 ? "#829184" : "#c9bca2"));
  const pedestal = new THREE.LatheGeometry(
    [[0, LAWN_Y], [150, LAWN_Y], [150, LAWN_Y + 14], [40, LAWN_Y + 50], [28, LAWN_Y + 200], [24, -60], [60, -18], [0, -12]].map(([r, y]) => new THREE.Vector2(r, y)),
    32,
  );
  batch.add(glossy, paint(pedestal, "#506460"));

  const { glass, liquid, drink, lemonade } = tableware(group, batch, glossy, juicy);
  seen.push(drink, lemonade.mesh);

  // Keep the juice, the calyx and the seeds on the same walkable fruit.
  fruit(SKIN.strawberry, paint(domeGeometry(one("strawberry"), 20, 56), "#c5262a"));
  fruit(SKIN.cutBerry, paint(domeGeometry(one("strawberry half"), 12, 44), "#d64037"));
  batch.add(matte, leaves);
  group.add(seeds);

  // Cherries on their stems.
  const cherries = byName("cherry");
  const cherryDark = new THREE.Color("#280d16");
  const cherryRed = new THREE.Color("#631224");
  const cherryLit = new THREE.Color("#ac2632");
  const cherryColor = new THREE.Color();
  for (const cherry of cherries) {
    const f = cherry.footprint as { x: number; z: number; r: number };
    fruit(SKIN.cherry, paint(roundFruit(cherry), (p, n) => cherryColor.copy(cherryDark).lerp(cherryRed, Math.min(1, p.y / f.r)).lerp(cherryLit, Math.max(0, n.y) ** 3)));
  }
  {
    const [a, b] = cherries.map((c) => c.footprint as { x: number; z: number; r: number });
    const join = new THREE.Vector3((a.x + b.x) / 2 + 8, 42, (a.z + b.z) / 2 - 10);
    for (const c of [a, b]) {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(c.x, c.r * 2 - 1, c.z), new THREE.Vector3(c.x + 2, c.r * 2 + 18, c.z - 4), join);
      dry(paint(stalk(curve, 10, 0.9, 0.7), (p) => (p.y > 38 ? "#73623a" : "#67713a")));
    }
    batch.add(matte, growingLeaf(23, "#4e6132", "#829452"), mat4(join, new THREE.Euler(-0.23, 1.18, -0.51)));
  }

  // A slice of orange: its segments, pith and peel are drawn in its skin (surfaces.ts).
  {
    const orange = one("orange slice");
    const f = orange.footprint as { x: number; z: number; r: number };
    const h = (orange.top as { y: number }).y;
    fruit(SKIN.orange, paint(new THREE.CylinderGeometry(f.r, f.r, h, 64, 1, false).translate(f.x, h / 2, f.z), "#ff9a1a"));
  }

  // A green apple.
  {
    const apple = one("apple");
    const f = apple.footprint as { x: number; z: number; r: number };
    const peak = topPeak(apple.top);
    const green = new THREE.Color("#889147");
    const yellow = new THREE.Color("#e8b84a");
    const red = new THREE.Color("#c84821");
    const skinColor = new THREE.Color();
    fruit(SKIN.apple, paint(roundFruit(apple), (p) => {
      const up = p.y / peak;
      const blush = Math.max(0, Math.sin((p.x - f.x) * 0.05 + 1) * Math.cos((p.z - f.z) * 0.04)) * up;
      return skinColor.copy(green).lerp(yellow, up * 0.38).lerp(red, blush * 0.8).multiplyScalar(0.46 + up * 0.74);
    }));
    // The stalk, thinning to a cut end paler than the rest.
    const stem = new THREE.QuadraticBezierCurve3(new THREE.Vector3(f.x, peak - 2, f.z), new THREE.Vector3(f.x + 1, peak + 6, f.z), new THREE.Vector3(f.x + 4, peak + 10, f.z + 1));
    const tip = stem.getPoint(1);
    dry(paint(stalk(stem, 8, 1.3, 0.85), (p) => (p.distanceTo(tip) < 0.3 ? "#b98e5a" : p.y < peak + 1 ? "#5c4a1c" : "#6e4421")));
    dry(paint(new THREE.CircleGeometry(0.85, 8), "#c9a46c"), new THREE.Matrix4().lookAt(tip.clone().add(stem.getTangent(1)), tip, new THREE.Vector3(0, 1, 0)).setPosition(tip));
    batch.add(matte, growingLeaf(29, "#40572c", "#819053"), mat4(stem.getPoint(0.75), new THREE.Euler(0.12, -1.18, -0.38)));
  }

  // Sugar cubes, and grains of sugar spilt beside them.
  for (const cube of byName("sugar")) {
    const f = cube.footprint as { x: number; z: number; hx: number; hz: number; angle: number };
    const y = (cube.top as { y: number }).y;
    const bottom = cube.bottom ?? 0;
    const geometry = new RoundedBoxGeometry(f.hx * 2, y - bottom, f.hz * 2, 1, 0.66);
    batch.add(matte, notLeaf(paint(geometry, (p) => (Math.sin(p.x * 3.1) * Math.cos(p.z * 2.7 + p.y) > 0.92 ? "#c8b297" : "#eee4e1")), true), mat4({ x: f.x, y: (y + bottom) / 2, z: f.z }, new THREE.Euler(0, f.angle, 0)));
  }
  const grains: THREE.Matrix4[] = [];
  for (const p of PATCHES.filter((p) => p.name === "spilt sugar")) {
    for (let i = 0; i < 70; i++) {
      const a = rnd.range(0, Math.PI * 2);
      const r = Math.sqrt(rnd.next()) * p.r * 1.3;
      grains.push(mat4({ x: p.x + Math.cos(a) * r, y: 0.175, z: p.z + Math.sin(a) * r }, new THREE.Euler(rnd.range(0, 3), rnd.range(0, 3), rnd.range(0, 3)), { x: 1, y: 1, z: 1 }));
    }
  }
  const grainMesh = new THREE.InstancedMesh(paint(new THREE.BoxGeometry(0.35, 0.35, 0.35), "#f3e6cd"), glossy, grains.length);
  grains.forEach((m, i) => grainMesh.setMatrixAt(i, m));
  grainMesh.computeBoundingSphere();
  freeze(grainMesh);
  group.add(grainMesh);

  // Crumbs and pips at the fly's own scale, with soft shadows under them (one merged draw, see contactShadows).
  const shadows: Spot[] = [];
  const crumbColor = (p: THREE.Vector3) => {
    const speck = Math.sin(p.x * 13.1 + p.z * 7.7) * Math.sin(p.z * 11.3 - p.x * 5.1 + p.y * 9);
    return speck > 0.55 ? "#b5722e" : speck < -0.7 ? "#f6dca0" : p.y > 0.6 ? "#e9b464" : "#d39446";
  };
  for (const crumb of byName("crumb")) {
    const f = crumb.footprint as { x: number; z: number; rx: number; rz: number; angle: number };
    dry(paint(domeGeometry(crumb, 6, 18), crumbColor));
    shadows.push({ x: f.x, z: f.z, rx: f.rx * 1.25, rz: f.rz * 1.25, angle: f.angle, strength: 0.5 });
  }
  for (const pip of byName("pip")) {
    const f = pip.footprint as { x: number; z: number; rx: number; rz: number; angle: number };
    fruit(SKIN.plain, paint(domeGeometry(pip, 5, 16), (p) => (p.y > 0.7 ? "#fff8dc" : "#f1e2a8")));
    shadows.push({ x: f.x, z: f.z, rx: f.rx * 1.3, rz: f.rz * 1.25, angle: f.angle, strength: 0.4 });
  }
  // Specks of biscuit, too small to feel underfoot (picnic.ts, DECOR.crumbs).
  for (const cluster of DECOR.crumbs) {
    for (let i = 0; i < cluster.count; i++) {
      const a = rnd.range(0, Math.PI * 2);
      const r = Math.sqrt(rnd.next()) * cluster.r;
      const size = rnd.range(0.12, 0.42) * (r < cluster.r * 0.4 ? 1.3 : 1);
      const speck = new THREE.IcosahedronGeometry(1, 0);
      const pos = speck.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const j = 0.75 + 0.5 * Math.abs(Math.sin(pos.getX(k) * 5.3 + pos.getZ(k) * 3.1 + i));
        pos.setXYZ(k, pos.getX(k) * j, Math.max(-0.1, pos.getY(k)) * j * 0.7, pos.getZ(k) * j);
      }
      const x = cluster.x + Math.cos(a) * r;
      const z = cluster.z + Math.sin(a) * r;
      dry(paint(speck, crumbColor), mat4({ x, y: 0, z }, new THREE.Euler(0, rnd.range(0, 6.3), 0), { x: size, y: size, z: size * rnd.range(0.7, 1.3) }));
      if (size > 0.3) shadows.push({ x, z, rx: size * 1.6, rz: size * 1.6, angle: 0, strength: 0.3 });
    }
  }

  // A drip of honey and a smear of jam: flat, glossy puddles.
  // Smooth-edged even at the fly's scale, deep in the middle and lighter at the rim where it thins.
  const puddle = (x: number, z: number, r: number, color: string, wobble: number, rim: string) => {
    // Low rounded shoulders over a broad, level centre. Nothing under
    // the tabletop is visible, including from the six eye cameras.
    const profile = [[0, 0.32], [0.84, 0.32], [0.957, 0.27], [1.014, 0]];
    const mesh = new THREE.LatheGeometry(profile.map(([u, h]) => new THREE.Vector2(u * r, h)).reverse(), 40);
    const pos = mesh.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i), v = pos.getZ(i);
      const a = Math.atan2(v, u);
      const k = 1 + Math.sin(a * 3 + wobble) * 0.09 + Math.sin(a * 5 + wobble * 2) * 0.04;
      pos.setXYZ(i, u * k, pos.getY(i), v * k);
    }
    const deep = new THREE.Color(color), thin = new THREE.Color(rim);
    const tone = new THREE.Color();
    fruit(SKIN.plain, paint(mesh, p => tone.copy(thin).lerp(deep, p.y / 0.32)).translate(x, 0, z));
  };
  const honey = PATCHES.find((p) => p.name === "honey")!;
  const jamPatch = PATCHES.find((p) => p.name === "jam")!;
  puddle(honey.x, honey.z, honey.r, "#f29200", 1, "#ffd25e");
  puddle(jamPatch.x, jamPatch.z, jamPatch.r, "#a3002a", 3, "#ff4a6a");

  // Dew on the table and condensation on the tumbler.
  const dew: THREE.Matrix4[] = [];
  for (const drop of byName("dew")) {
    const f = drop.footprint as { x: number; z: number; r: number };
    const h = (drop.top as { height: number }).height;
    dew.push(mat4({ x: f.x, y: 0, z: f.z }, new THREE.Euler(), { x: f.r, y: h, z: f.r }));
    // The drop's shadow, with the sun it gathers focused bright in the middle.
    shadows.push({ x: f.x, z: f.z, rx: f.r * 1.5, rz: f.r * 1.5, angle: 0, strength: 0.28 });
    shadows.push({ x: f.x - f.r * 0.25, z: f.z - f.r * 0.3, rx: f.r * 0.7, rz: f.r * 0.7, angle: 0, strength: 0.75, light: true });
  }
  for (let i = 0; i < 26; i++) {
    const a = rnd.range(-0.4, 2.2) + Math.PI * 0.4;
    const y = rnd.range(8, LIP.y - 13);
    const r = rnd.range(0.8, 2.2);
    const m = new THREE.Matrix4();
    const n = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    m.compose(new THREE.Vector3(LIP.x + n.x * (LIP.r + 0.1), y, LIP.z + n.z * (LIP.r + 0.1)), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n), new THREE.Vector3(r, r * 0.6, r * 1.2));
    dew.push(m);
  }
  const dewMaterial = new THREE.MeshStandardMaterial({ color: "#cfe6f5", roughness: 0.04, transparent: true, envMapIntensity: 2.4, depthWrite: false });
  dewMaterial.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", BEAD_FRAGMENT);
  };
  dewMaterial.customProgramCacheKey = () => "dew";
  const dewMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), dewMaterial, dew.length);
  dew.forEach((m, i) => dewMesh.setMatrixAt(i, m));
  dewMesh.computeBoundingSphere();
  dewMesh.renderOrder = 4;
  freeze(dewMesh);
  group.add(dewMesh);

  const sun = { value: 1 };
  group.add(contactShadows(shadows, sun));

  seen.push(...batch.build(group));
  // A fallen leaf (thin enough to walk over), visitors, rain: life.ts.
  const goings = new Goings(lemonade.ripple);
  group.add(goings.group);
  seen.push(...goings.seen);
  const all = [glossy, juicy, matte, tableMaterial, glass, liquid, dewMaterial, lemonade.mesh.material];
  const sky = { value: new THREE.Vector3() };
  const bounce = new THREE.AmbientLight("#fff1de", 0);
  group.add(bounce);
  seen.push(bounce);
  for (const material of all) {
    gardenLight(material, sky);
    shaded(material);
  }
  const snow = new Snow(2200, 0);
  group.add(snow.mesh);
  const snowCover = { value: 0 };
  const shelters = [one("lemonade"), one("jam")].map(s => {
    const f = s.footprint as { x:number; z:number; r:number };
    return new THREE.Vector4(f.x, f.z, f.r, (s.top as { y:number }).y);
  });
  for (const material of all) if (!material.transparent) snowDust(material, snowCover, shelters);
  let wetNow = -1;
  return {
    group,
    materials: all,
    seen,
    update(time, light, weather) {
      goings.update(time, light, weather);
      snow.update(time, light, weather);
      snowCover.value = weather.snowCover;
      const moon = light.stars;
      sun.value = Math.min(1, light.sunIntensity * 0.7) * (1 - moon * 0.72);
      sky.value.set(0.91 + moon * 0.32, 0.71 + moon * 0.45, 0.494 + moon * 0.61);
      bounce.intensity = 0.047 + moon * 0.26;
      tableUniforms.uPicnicSun.value.copy(light.sunDirection);
      tableUniforms.uOpenness.value = (1 - weather.cloud) * (1 - weather.mist) * (1 - light.stars * 0.65);
      // Wet, glazes and fruit shine more, crumbs and cloth darken.
      const wet = weather.wet;
      if (Math.abs(wet - wetNow) > 0.003) {
        wetNow = wet;
        glossy.roughness = 0.28 - 0.15 * wet;
        juicy.roughness = 0.19 - 0.095 * wet;
        matte.roughness = 0.7 - 0.32 * wet;
        matte.color.setScalar(1 - 0.22 * wet);
        tableUniforms.uWet.value = wet;
      }
      const g = outside.gust;
      const speed = Math.hypot(g.x, g.z) || 1;
      tableUniforms.uGust.value.set(g.x / speed, g.z / speed, g.strength);
      tableUniforms.uTime.value = time;
      lemonade.update(time);
    },
    ripple: lemonade.ripple,
    patchLift(food) {
      if (food.name === "honey" || food.name === "jam") return 0.32;
      return food.pool && food.y < LIP.y ? 0.05 : 0;
    },
    happen(kind, random) {
      if ((HAPPENINGS as readonly string[]).includes(kind)) goings.happen(kind as Happening, random);
    },
    live(dt, around) {
      goings.live(dt, around);
    },
    feel(dt, at, felt) {
      goings.feel(dt, at, felt);
    },
  };
}
