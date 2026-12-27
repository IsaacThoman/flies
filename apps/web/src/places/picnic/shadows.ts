// A soft shadow on the tabletop, traced towards the sun through each
// fruit or vessel. The shapes and their rotation come from the same
// solids the fly touches, without a shadow-map pass.

import type * as THREE from "three";
import { PICNIC_OBJECTS, topPeak } from "@fly/world";

const num = (n: number) => n.toFixed(4);
const casters = PICNIC_OBJECTS.filter(s => ["lemonade", "jam", "apple", "strawberry", "strawberry half", "cherry", "sugar", "orange slice"].includes(s.name));

export const TABLE_SHADOWS = /* glsl */ `
uniform vec3 uPicnicSun;
float picnicShadow(vec2 p) {
  vec2 ray = uPicnicSun.xz / max(uPicnicSun.y, 0.06);
  float shade = 0.0;
  ${casters.map(s => {
    const f = s.footprint;
    const rx = f.kind === "circle" ? f.r : f.kind === "ellipse" ? f.rx : f.hx;
    const rz = f.kind === "circle" ? f.r : f.kind === "ellipse" ? f.rz : f.hz;
    const a = f.kind === "circle" ? 0 : f.angle;
    const c = Math.cos(a), t = Math.sin(a);
    const top = s.top;
    const high = num(topPeak(top));
    const low = num(s.bottom ?? 0);
    let silhouette: string;
    if (top.kind === "dome" && top.base === 0) {
      // Paraboloid: the projected radius shrinks with the square root
      // of the distance below the top. Minimise r² + y / height.
      silhouette = `float h = clamp((-dot(d, v) - 0.5 / ${high}) / vv, 0.0, ${high});
    vec2 q = d + v * h;
    float r = sqrt(dot(q, q) + h / ${high});`;
    } else if (top.kind === "dome") {
      // The ray's closest approach to the centre of the apple or cherry.
      silhouette = `vec3 o = vec3(d, -${num(top.base / top.height)});
    vec3 w = vec3(v, ${num(1 / top.height)});
    float h = max(0.0, -dot(o, w) / dot(w, w));
    float r = length(o + w * h);`;
    } else {
      silhouette = `float h = clamp(-dot(d, v) / vv, ${low}, ${high});
    vec2 q = abs(d + v * h);
    float r = ${f.kind === "box" ? "max(q.x, q.y)" : "length(q)"};`;
    }
    return `{
    mat2 local = mat2(${num(c / rx)}, ${num(t / rz)}, ${num(-t / rx)}, ${num(c / rz)});
    vec2 d = local * (p - vec2(${num(f.x)}, ${num(f.z)}));
    vec2 v = local * ray;
    float vv = max(dot(v, v), 0.000001);
    ${silhouette}
    float blur = 0.043 + 0.002 * h;
    shade = max(shade, (1.0 - smoothstep(1.0 - blur, 1.0 + blur, r)) * ${s.name === "lemonade" ? "0.42" : "0.87"});
  }`;
  }).join("\n  ")}
  return shade;
}
`;

/**
 * Under the boughs less of the blue sky reaches the table. At night the
 * moonlit enamel scatters a little of that light back up into the fruit.
 * Only these materials take this tint, as the daylight palettes are shared
 * with the greenhouse.
 */
export function gardenLight(material: THREE.MeshStandardMaterial, sky: { value: THREE.Vector3 }) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.uGardenSky = sky;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uGardenSky;")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
reflectedLight.indirectDiffuse *= uGardenSky;
reflectedLight.indirectSpecular *= 0.73;`);
  };
  material.customProgramCacheKey = () => key + "-garden";
}
