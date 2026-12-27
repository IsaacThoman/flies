import { CAFE_CUP, CAFE_GLASS, CAFE_SUGAR } from "@fly/world";
import { FOOD, LIGHT, LIQUID, f } from "./light.ts";

export const WARE_VERTEX = /* glsl */ `
attribute float finish;
varying vec3 vPoint, vNormal;
varying float vFinish;
${FOOD}
void main() {
  vPoint = position;
  vNormal = normal;
  vFinish = finish;
  if (finish > 4.5) {
    float left = uFood[${CAFE_SUGAR.length} + int(finish - 4.5)];
    vPoint.y = mix(-0.02, position.y, min(1., left * 2.));
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vPoint, 1.);
}
`;

const REFLECTION = /* glsl */ `
// The long panes behind the photographer break into streaks on curved
// surfaces. A little of the warm interior comes back in the opposite side.
vec3 reflection(vec3 r) {
  float x = r.x / (abs(r.z) + 0.12);
  float wide = band(x + 0.26, 0.41, 0.22) * 0.54 + band(x - 0.37, 0.14, 0.11);
  float line = band(x + 0.94, 0.059, 0.068) + band(x - 1.68, 0.126, 0.18);
  float up = smoothstep(-0.28, -0.16, r.y) * (1. - smoothstep(0.63, 0.74, r.y));
  vec3 windows = (wide + line) * (uSky * 1.8 + uKey * 0.42);
  vec3 wall = (line * 0.66 + wide * 0.29) * vec3(0.87, 0.68, 0.44);
  return mix(windows, wall, smoothstep(-0.15, 0.12, r.z)) * up;
}
`;

export const WARE = /* glsl */ `
varying vec3 vPoint, vNormal;
varying float vFinish;
${LIGHT}
${LIQUID}
${REFLECTION}

vec3 wrapper(vec2 q, float px, bool strip) {
  // Printed in two inks on warm unbleached paper. The roundel survives the
  // distant shot, the broken lines of the grain only show beside the fly.
  vec3 stock = vec3(0.96, 0.84, 0.63);
  vec3 red = vec3(0.74, 0.085, 0.043);
  vec3 blue = vec3(0.023, 0.14, 0.145);
  float edge = abs(q.y);
  float border = band(edge - 10.9, 0.42, px) + band(edge - 12.6, 0.82, px);
  float closed = smoothstep(PAPER.x - 6. - px, PAPER.x - 6. + px, q.x);
  float crest = length(q);
  float ink = smoothstep(8.9 - px, 8.9 + px, crest) - band(crest - 10., 0.32, px);
  vec3 c = mix(stock, red, clamp(ink - border - closed, 0., 1.));
  vec2 b = mat2(0.86, -0.51, 0.51, 0.86) * q;
  float bean = length(b / vec2(5.8, 3.55));
  float split = band(b.y - 0.8 * sin(b.x * 0.52), 0.42, px);
  c = mix(c, blue, (1. - smoothstep(1. - px * 0.2, 1. + px * 0.2, bean)) * (1. - split));
  if (strip) c = mix(stock, red, 0.09 + 0.21 * band(q.x + 26., 1., px));
  float crimp = max(closed, smoothstep(13.1, 13.6, edge));
  float ridge = sin((closed > 0.5 ? q.y : q.x) * 5.7);
  c *= 1. - crimp * (0.12 + 0.13 * ridge * (1. - smoothstep(0.18, 0.55, px)));
  c *= 0.92 + 0.16 * noiseAt(q * vec2(0.09, 0.6));
  if (px < 0.19) c *= 1. + (noiseAt(q * vec2(6.1, 13.7)) - 0.5) * 0.21;
  return c;
}

void main() {
  vec3 p = vPoint;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - p);
  vec3 r = reflect(-v, n);
  float px = max(0.003, 0.55 * length(fwidth(p)));
  float d = length(p.xz - CUP);
  float ao = 1.;
  float sun = opening(p);
  float gloss = 0.29;
  float spec = 1.;
  float wave = 0.;
  vec3 ivory = vec3(0.98, 0.914, 0.755);
  vec3 jade = vec3(0.021, 0.205, 0.197);
  vec3 bronze = vec3(0.95, 0.53, 0.14);
  vec3 c = jade;
  if (vFinish < 0.5) {
    bool inner = p.y >= COFFEE - 0.015 && d < RC * ${f(CAFE_CUP.top.lip)};
    if (inner) {
      c = ivory;
      float depth = CUP_TOP - p.y;
      ao = mix(0.34, 1., smoothstep(0., 46., 46. - depth));
      vec2 atRim = p.xz - CUP + uSun.xz * (depth / uSun.y);
      sun *= 1. - smoothstep(RC - 6., RC - 1., length(atRim));
      // Crema breaks back into islands around the meniscus. A trace of
      // the last sip clings above the coffee line.
      float froth = noiseAt(p.xz * 0.36) * 0.64 + noiseAt(p.xz * 1.63) * 0.36;
      if (px < 0.28) froth += (noiseAt(p.xz * 6.3) - 0.5) * 0.27 * (1. - smoothstep(0.06, 0.28, px));
      float edge = RC * ${f(CAFE_CUP.top.inner)} - d;
      if (p.y < COFFEE + 0.045) {
        float foam = smoothstep(0.38, 0.63, froth + 0.27 - edge * 0.076);
        c = mix(vec3(0.087, 0.018, 0.006), vec3(0.96, 0.42, 0.12), foam * (0.14 + froth));
        // The pale lip seen in the surface, broken by the last islands of foam.
        vec2 reflected = p.xz - CUP + r.xz * ((CUP_TOP - COFFEE) / max(r.y, 0.09));
        float lightSide = smoothstep(-0.54 * RC, RC, dot(reflected, uSun.xz));
        c += vec3(0.19, 0.15, 0.11) * (1. - foam) * lightSide * band(length(reflected) - RC, 1.26, 2.9);
        c += vec3(0.25, 0.13, 0.026) * band(edge - 0.17, 0.08, 0.16 + px);
        ao = 0.85;
        gloss = 0.21;
        wave = ring(p.xz);
      } else {
        float tide = 1. - smoothstep(0., 2.6, p.y - COFFEE - 1.1 * froth);
        c = mix(c, vec3(0.37, 0.1, 0.018), tide * (0.19 + 0.56 * froth));
      }
    } else {
      float rim = smoothstep(CUP_TOP - 4.4 - px, CUP_TOP - 4.4 + px, p.y);
      c = mix(jade, ivory, rim);
      c = mix(c, bronze, band(p.y - (CUP_TOP - 8.), 0.42, px));
      c = mix(c, ivory, band(p.y - 10.5, 0.59, px));
      ao = 0.45 + 0.55 * smoothstep(4., 17., p.y);
    }
  } else if (vFinish < 1.5) {
    c = mix(ivory, jade, band(d - (RS - 5.2), 1.55, px));
    c = mix(c, bronze, band(d - (RS - 10.3), 0.41, px));
    ao = (0.4 + 0.6 * smoothstep(RC - 4., RC + 6., d)) * (0.36 + 0.64 * smoothstep(2.6, 5.2, p.y));
    float along;
    sun *= 1. - projected(p.xz - CUP, CUP_TOP - p.y, RC, along) * 0.95;
  } else if (vFinish < 2.5) {
    ao = 0.68 + 0.32 * smoothstep(RC, RC + 8., d);
  } else if (vFinish < 4.5) {
    c = wrapper(localPaper(p.xz), px, vFinish > 3.5);
    gloss = 0.;
    spec = 0.;
    ao = 0.33 + 0.67 * smoothstep(0.015, 0.28, p.y);
    if (vFinish < 3.5 && localPaper(p.xz).x < -PAPER.x + 0.65) ao *= 0.36 + 0.64 * smoothstep(0.8, 1., n.y);
  } else {
    c = mix(vec3(0.38, 0.086, 0.009), vec3(0.061, 0.013, 0.003), smoothstep(0.04, 0.33, p.y));
    c *= 0.83 + noiseAt(p.xz * 7.4) * 0.34;
    gloss = 0.27;
    spec = 1.25;
  }
  if (vFinish < 2.5 && px < 0.52) {
    vec2 glaze = p.xz + vec2(p.y * 0.4, p.y);
    float freckle = smoothstep(0.88, 0.96, noiseAt(glaze * 5.24));
    c *= 1. + (0.07 * (noiseAt(glaze * 0.81) - 0.5) - 0.23 * freckle) * (1. - smoothstep(0.1, 0.52, px));
  }
  float edge = sq(1. - max(0., dot(n, v)));
  vec3 bounce = vec3(0.22, 0.15, 0.078) * (0.7 + 0.3 * n.z);
  float curve = dot(n, uSun);
  vec3 soft = uSky * (0.61 + 0.57 * curve) + vec3(0.06, 0.048, 0.031) * n.z;
  vec3 lit = c * (fill(n.y) + (bounce + soft) * (1.0 - 0.77 * max(0., n.y)) + uKey * (sun * max(0., curve)) + headlights(p)) * ao;
  lit += gloss * (0.45 + edge) * reflection(r) * ao;
  if (vFinish < 2.5 && (vFinish > 0.5 || p.y > COFFEE + 0.045)) {
    lit += uSky * ao * (0.1 * edge + 0.18 * pow(max(0., r.y), 6.));
  }
  lit += uKey * sun * spec * (pow(max(0., dot(r, uSun)), 86.) * 0.58);
  if (vFinish < 0.5) {
    float crest = smoothstep(CUP_TOP - 1.2 - px, CUP_TOP + 0.05, p.y);
    lit += (0.34 * uKey + uSky) * crest;
  }
  lit += wave * (uSky + uKey) * 0.27;
  gl_FragColor = vec4(lit, 1.);
  #include <colorspace_fragment>
}
`;

export const TUMBLER = /* glsl */ `
varying vec3 vPoint, vNormal;
${LIGHT}
${LIQUID}
${REFLECTION}
void main() {
  vec3 p = vPoint;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - p);
  vec2 d = p.xz - GLASS;
  float px = max(0.002, 0.52 * length(fwidth(p)));
  float water = 1. - smoothstep(WATER - px, WATER + px, p.y);
  float foot = 1. - smoothstep(5.4 - px, 6.3 + px, p.y);
  float lip = smoothstep(${f(CAFE_GLASS.top.rim - 2.2)} - px, ${f(CAFE_GLASS.top.rim)} + px, p.y);
  float line = (1. - max(0., n.y)) * band(p.y - WATER, 0.49, px) + band(p.y - 5.8, 0.53, px);
  if (n.y > 0.96 && p.y <= WATER + 0.001) line += 0.72 * band(length(d) - RG * ${f(CAFE_GLASS.top.inner)}, 0.48, 0.12 + px);
  float wave = n.y > 0.96 && p.y <= WATER + 0.001 ? ring(p.xz) : 0.;
  // Pressed, with shallow flutes fading into clear glass above the water.
  float fluting = n.y > 0.96 ? 0. : sin(atan(d.y, d.x) * 24.);
  n.xz += n.zx * vec2(-1., 1.) * (fluting * 0.158 * (1. - smoothstep(26., 65., p.y)));
  n = normalize(n);
  vec3 r = reflect(-v, n);
  float edge = pow(1. - min(1., abs(dot(n, v))), 2.4);
  vec3 room = reflection(r) * (1. - 0.52 * max(0., n.y));
  vec3 light = uKey * opening(p);
  vec3 c = mix(uSky, vec3(0.024, 0.17, 0.18), 0.69) * (0.74 + water * 0.12);
  float reflected = max(room.r, room.b);
  c += room * (0.83 + edge) + headlights(p) * (0.56 + edge) + wave * (light + uSky);
  c += (uSky + light) * (0.48 * lip + 0.24 * line + 0.15 * foot + 0.06 * fluting * water);
  c += light * pow(max(0., dot(r, uSun)), 47.);
  float alpha = 0.085 + edge * 0.62 + reflected * 0.49 + 0.14 * water + 0.17 * foot + 0.31 * line + 0.64 * lip + wave;
  gl_FragColor = vec4(c, min(0.94, alpha));
  #include <colorspace_fragment>
}
`;

export const GRAIN_VERTEX = /* glsl */ `
attribute vec2 grain;
attribute float base;
uniform vec3 uSun;
varying vec3 vNormal, vPoint;
varying float vTint;
varying vec2 vShade;
${FOOD}
void main() {
  float portion = uFood[int(grain.x)];
  float remain = smoothstep(0., 0.05, portion - grain.y * 0.95);
  vPoint = (instanceMatrix * vec4(position * remain, 1.)).xyz;
  vPoint.y *= remain;
  vShade = vec2(-2.);
  if (base > 0.5) {
    vec2 center = instanceMatrix[3].xz;
    float size = remain * length(instanceMatrix[0].xyz);
    float close = 1. - smoothstep(40., 98., distance(cameraPosition, instanceMatrix[3].xyz));
    vPoint.xz = center + (position.xz * 2.45 - uSun.xz * 0.38) * size * close;
    vPoint.y = 0.005;
    vShade = position.xz * 2.;
  }
  vNormal = normalize(mat3(instanceMatrix) * normal);
  vTint = grain.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vPoint, 1.);
}
`;

export const GRAIN = /* glsl */ `
varying vec3 vNormal, vPoint;
varying float vTint;
varying vec2 vShade;
${LIGHT}
void main() {
  if (vShade.x > -1.5) {
    float strength = 1. - smoothstep(0.12, 1., dot(vShade, vShade));
    if (strength < 0.01) discard;
    gl_FragColor = vec4(0.013, 0.023, 0.034, strength * 0.37);
    #include <colorspace_fragment>
    return;
  }
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vPoint);
  float sparkle = pow(max(0., dot(reflect(-v, n), uSun)), 23.);
  float base = smoothstep(0., 0.16, vPoint.y);
  vec3 c = fill(n.y) * (1.12 + vTint * 0.55) + vec3(0.068, 0.076, 0.083);
  c += uKey * opening(vPoint) * (0.14 + 0.87 * max(0., dot(n, uSun)) + sparkle * 1.5);
  c += headlights(vPoint);
  gl_FragColor = vec4(c * (0.42 + 0.73 * base), 1.);
  #include <colorspace_fragment>
}
`;
