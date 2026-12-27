import { CAFE_GLASS, CAFE_RADIUS } from "@fly/world";
import { LIGHT, f } from "./light.ts";

export const MARBLE = /* glsl */ `
varying vec3 vPoint, vNormal;
${LIGHT}

// A fault cuts through beds of different grain. The branches share its
// displacement, while a thin warm seam follows just one side of the fault.
// At insect scales the calcite breaks up into individual pale crystals.
vec3 stone(vec2 p, float px) {
  vec2 q = vec2(p.x - p.y * 0.38, p.y + p.x * 0.76);
  float bed = noiseAt(q * vec2(0.006, 0.014) + 7.31);
  float mid = noiseAt(q * vec2(0.026, 0.042) + bed * 2.2);
  float grit = noiseAt(q * vec2(0.12, 0.18));
  float warp = (bed - 0.5) * 72. + (mid - 0.5) * 24. + (grit - 0.5) * 5.1;
  float dust = noiseAt(p * 0.65);
  warp += (dust - 0.5) * 0.8 * (1. - smoothstep(0.5, 2., px));
  float d = q.y + warp + 54.;
  float fault = abs(mod(d + 88., 176.) - 88.);
  float branch = abs(mod(d + (mid - 0.45) * 46. + 76., 176.) - 88.);
  float cloud = noiseAt(q * vec2(0.009, 0.02) + vec2(d * 0.008, 4.));
  float thick = 0.3 + 2.1 * grit * mid;
  float fade = min(1., 1.4 / max(px, 0.001));
  float dark = (1. - smoothstep(0., 18., fault)) * (0.11 + mid * 0.22);
  dark += band(fault, thick, 0.28 + px) * 0.34 * fade;
  dark += band(branch, 0.32, 0.15 + px) * (0.1 + 0.3 * bed) * fade;
  dark += (1. - smoothstep(0., 0.054, abs(cloud + 0.092 * mid + 0.019 * grit - 0.41))) * 0.135;
  float gold = band(fault - 3.2, 0.39, 0.4 + px) * smoothstep(0.40, 0.8, mid) * fade;
  vec3 c = vec3(0.76, 0.79, 0.80) * (0.94 + 0.16 * bed + 0.09 * (mid - 0.5));
  c *= 1. + 0.044 * (grit - 0.5) + 0.05 * (dust - 0.5) * fade;
  if (px < 0.33) {
    float fleck = noiseAt(p * 5.2);
    float tooth = noiseAt(p * 21.);
    float pin = smoothstep(0.84, 0.96, fleck);
    c *= 1. + (0.1 * (fleck - 0.5) - 0.16 * pin) * (1. - smoothstep(0.06, 0.33, px));
    c *= 1. + 0.095 * (tooth - 0.5) * (1. - smoothstep(0.018, 0.08, px));
  }
  return c * (1. - vec3(1., 0.86, 0.72) * dark - vec3(0.06, 0.18, 0.32) * gold);
}

void main() {
  vec3 p = vPoint;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - p);
  vec3 r = reflect(-v, n);
  float glint = max(0., dot(uSun, r));
  float px = max(0.0005, 0.55 * length(fwidth(p)));
  vec3 c;
  if (p.y < -19.) {
    float brass = max(smoothstep(-32., -29., p.y), 0.72 * band(p.y + 730., 1.8, 0.4 + px));
    float trim = band(p.y + 22.4, 0.54, 0.35 + px);
    vec3 metal = mix(vec3(0.064, 0.087, 0.104), vec3(0.64, 0.38, 0.14), brass);
    float reflected = 0.028 + 0.27 * sq(0.5 + 0.5 * n.x) + 0.32 * band(n.x + 0.43, 0.05, 0.09);
    c = metal * (0.72 * fill(n.y) + uKey * (reflected + pow(glint, 19.) + 0.31 * trim));
    c += uSky * (1. - brass) * (0.16 + 0.28 * max(0., n.y) + 0.17 * band(n.x - 0.26, 0.24, 0.33));
  } else {
    vec2 q = p.xz;
    float a;
    float cup = projected(q - CUP, CUP_TOP, RC, a);
    float dish = projected(q - CUP, 9., RS * 0.956, a);
    float glass = projected(q - GLASS, ${f(CAFE_GLASS.top.rim)}, RG, a);
    float cupDist = length(q - CUP);
    float glassDist = length(q - GLASS);
    vec2 paper = abs(localPaper(q)) - PAPER;
    float seam = max(paper.x, paper.y);
    float contact = (0.58 + 0.42 * smoothstep(RS - 1., RS + 6., cupDist))
                  * (0.84 + 0.16 * smoothstep(RS, RS + 32., cupDist))
                  * (0.38 + 0.62 * smoothstep(RG - 1., RG + 8., glassDist))
                  * (0.55 + 0.45 * smoothstep(-0.25, 2.5, seam));
    float shade = max(dish, cup);
    float key = opening(p) * (1. - 0.91 * shade);
    // The glass throws a dim blue pencil of light with a folded bright
    // edge. The old water mark next to it is just a change in the polish.
    vec2 across = normalize(vec2(uSun.z, -uSun.x));
    float x = dot(q - GLASS, across);
    float fold = band(abs(x) - (RG * (0.86 - 0.75 * a)), 0.8 + a * 2., 2.2 + px);
    float caustic = glass * (fold * 0.88 + 0.19 * sq(sin(x * 0.39))) * smoothstep(RG, RG + 15., glassDist) * (1. - smoothstep(0.78, 1.08, a));
    float ring = length(q - GLASS - vec2(44., 29.));
    float stain = band(ring - RG, 0.6, 0.4 + px) * noiseAt(q * 0.096);
    vec3 base = stone(q + p.y * 0.41, px) * (1. - 0.22 * stain);
    vec3 sky = fill(n.y) * (1. - 0.28 * sq(length(q) / ${f(CAFE_RADIUS)}));
    sky *= 1. - key * uDark * vec3(0.17, 0.32, 0.66);
    vec3 shine = uKey * key * (vec3(1.) - glass * vec3(0.58, 0.42, 0.31) + caustic);
    vec3 beam = headlights(p) * (1. - 0.72 * shade);
    c = base * (sky + shine * max(0., dot(n, uSun)) + beam) * contact;
    // Honed, with only a broad sheen, strongest at a grazing angle.
    c += contact * (shine * pow(glint, 20.) * 0.08 + sky * (0.12 + 0.3 * stain) * sq(1. - abs(dot(n, v))));
  }
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}
`;
