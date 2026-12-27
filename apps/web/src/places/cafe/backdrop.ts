// Everything outside the tabletop in one draw. Project onto the street,
// shop glass and panelling in world space so they move at different rates as
// the camera passes. Even a close orbit cannot cut through a backdrop mesh.
import * as THREE from "three";
import { freeze } from "../../scene/build.ts";
import { noiseTexture, noiseGlsl } from "../../scene/noise.ts";
import type { SceneBackdrop } from "../types.ts";
import { PANE, f, passing } from "./light.ts";

const vertexShader = /* glsl */ `
varying vec3 vRay;
void main() {
  vec2 p = (position.xy + projectionMatrix[2].xy) / vec2(projectionMatrix[0].x, projectionMatrix[1].y);
  vRay = vec3(p, -1.) * mat3(viewMatrix);
  gl_Position = vec4(position.xy, 1., 1.);
}
`;

const fragmentShader = /* glsl */ `
varying vec3 vRay;
uniform vec3 uHorizon, uSky, uHaze, uBeam, uTint;
uniform float uDark, uWet, uRain, uMist, uTime, uSnow, uFlash;
${noiseGlsl("noiseAt", "uNoise")}
const float PANE = ${f(PANE.z)};
const float SILL = ${f(PANE.sill)};
const vec3 AMBER = vec3(1., 0.46, 0.13);
float halo(vec2 p) { return 1. / (1. + dot(p, p)); }
float stroke(float x, float w, float blur) { return 1. - smoothstep(w - blur, w + blur, abs(x)); }
vec2 atZ(vec3 ray, float z) { return cameraPosition.xy + ray.xy * ((z - cameraPosition.z) / ray.z); }

// Across the gap between two shop fronts the road runs down to a few
// rooftops. The far row dissolves into the sky before the near one.
vec3 roofs(vec2 p, vec3 blue) {
  float bay = floor(p.x / 3670.);
  float seed = fract(bay * 0.413 + 0.05);
  float x = mod(p.x, 3670.);
  float roof = 710. + 3570. * seed;
  float top = roof + 500. * stroke(x - 708., 219., 91.);
  float far = 3200. + 2830. * fract(floor((p.x - 720.) / 2940.) * 0.706);
  vec3 sky = mix(uHorizon, uSky, smoothstep(700., 13400., p.y));
  vec3 c = mix(uHaze * 0.76, sky, smoothstep(far - 145., far + 145., p.y));
  vec3 block = blue * (0.53 + 0.26 * seed) + uHaze * 0.16;
  float sash = stroke(mod(x + 300., 990.) - 500., 165., 77.) * stroke(mod(p.y + 460., 1180.) - 610., 242., 93.);
  float lit = step(0.78, fract(floor(x / 990.) * 0.72 + floor((p.y + 460.) / 1180.) * 0.4 + 13. * seed));
  block += sash * (uDark * AMBER * 0.52 * lit - 0.27 * block);
  return mix(block, c, smoothstep(top - 92., top + 92., p.y));
}

vec3 street(vec3 ray) {
  vec2 q = atZ(ray, -15700.);
  float road = max(0., -q.y - 840.);
  float wet = uWet * 0.6 + 0.4 * uRain;
  // Fold the façades under the kerb in the wet. The pavement breaks up the
  // reflection in horizontal streaks.
  vec2 wall = q + vec2(0., 2. * road);
  if (road > 0.) wall.x += (90. + 360. * wet) * (noiseAt(wall * vec2(0.001, 0.034)) - 0.5);
  vec3 blue = mix(vec3(0.16, 0.31, 0.42) * uTint, vec3(0.009, 0.031, 0.067), uDark);
  float bay = floor((wall.x + 6100.) / 4300.);
  float seed = fract(bay * 0.618 + 0.317);
  float x = mod(wall.x + 6100., 4300.) - 2150.;
  float top = 4740. + floor(seed * 4.) * 2390.;
  vec3 c;
  if ((wall.x > -6100. && wall.x < 2500.) || wall.y > top) {
    vec2 horizon = atZ(ray, -40200.);
    if (road > 0.) horizon.y += 5.1 * road;
    c = roofs(horizon, blue);
  } else {
    // Stone piers between the plate-glass windows, a low hemmed awning
    // and dark flats above. Just two of the shop lights are still on.
    float head = 1160. + 680. * seed;
    float light = smoothstep(0.57, 0.74, seed);
    vec3 stone = mix(vec3(0.39, 0.34, 0.28) * uTint, blue * 1.24, uDark);
    c = mix(blue, stone, seed) * (0.6 + 0.5 * smoothstep(-820., head + 300., wall.y));
    float pane = stroke(x, 1720., 73.) * stroke(wall.y - (head - 440.) * 0.5, (head + 440.) * 0.5, 80.);
    float divider = stroke(x + 727., 66., 47.) + stroke(x - 1080., 79., 48.);
    float blind = smoothstep(head - seed * 850., head - seed * 850. + 50., wall.y);
    vec3 room = blue * 0.32 + (1. - uDark) * uHaze * (0.055 + 0.27 * smoothstep(-330., head, wall.y));
    room += AMBER * uDark * light * (0.22 + 0.7 * smoothstep(-540., head, wall.y));
    room *= 1. - 0.66 * blind;
    room *= 1. - 0.68 * stroke(wall.y - head + 446., 48., 42.);
    room += 0.51 * AMBER * uDark * light * halo(vec2(x * 0.0017, (wall.y - 93.) * 0.0023));
    c = mix(c, room, pane * (1. - divider));
    c *= 1. - 0.58 * stroke(wall.y - head + 45., 168., 45.);
    c *= 1. - 0.44 * stroke(x + 2080., 86., 54.);
    c += vec3(0.39, 0.18, 0.073) * (0.94 - 0.79 * uDark) * stroke(wall.y - head - 139., 37., 42.);
    c += uHorizon * (0.18 - 0.13 * uDark) * stroke(x - 1840., 77., 41.);
    if (wall.y > 2200.) {
      float floorY = mod(wall.y - 2200., 2390.);
      float sash = stroke(abs(x) - 883., 437., 56.) * stroke(floorY - 1160., 686., 65.);
      float lit = step(0.72, fract(seed * 7. + floor((wall.y - 2200.) / 2390.) * 0.414 + sign(x) * 0.33));
      c = mix(c, blue * 0.25 + AMBER * lit * uDark * 0.74, sash);
      c *= 1. - 0.28 * stroke(floorY - 478., 72., 42.);
    }
  }
  if (road > 0.) {
    vec3 asphalt = blue * (0.7 + 0.8 * smoothstep(0., 1740., road));
    c = mix(asphalt, c, (0.12 + wet * 0.49) * (1. - smoothstep(1200., 4400., road)));
    c += (0.12 + 0.32 * uSnow) * stroke(road - 208., 62., 48.) * uHaze;
    c *= 1. - 0.57 * stroke(road - 299., 44., 35.);
  }
  // Slender iron standards across the street with opal globes.
  vec2 lamp = atZ(ray, -7900.);
  lamp.x = mod(lamp.x + 670., 5860.) - 2930.;
  float y = lamp.y - 715.;
  float pole = stroke(lamp.x, 29., 24.) * (1. - smoothstep(-107., -69., y)) * smoothstep(-870., -809., lamp.y);
  pole += stroke(lamp.x, 79., 25.) * stroke(y + 115., 39., 18.);
  pole += stroke(lamp.x, 66., 23.) * stroke(lamp.y + 708., 127., 30.);
  pole += stroke(lamp.x, 108., 24.) * stroke(lamp.y + 834., 24., 15.);
  c = mix(c, blue * 0.12, min(1., pole));
  vec2 delta = vec2(lamp.x, y);
  float globe = stroke(length(delta), 112., 36.);
  c = mix(c, mix(vec3(0.56, 0.6, 0.61), vec3(1., 0.91, 0.56), uDark), globe);
  c += AMBER * uDark * (halo(delta / 215.) * 0.86 + halo(delta / 865.) * 0.084);
  if (lamp.y < -850. && uDark > 0.) {
    float ripple = noiseAt(lamp * vec2(0.0014, 0.069));
    vec2 streak = vec2((lamp.x + (ripple - 0.5) * 236.) / 106., (lamp.y + 2210.) / 623.);
    c += AMBER * (0.15 + wet * 0.78) * uDark * halo(streak) * (0.34 + ripple);
  }
  if (uBeam.y > 0.) {
    vec2 headlights = atZ(ray, -4600.) - vec2(uBeam.z, -70.);
    headlights.x = abs(headlights.x) - 360.;
    float light = halo(headlights / vec2(86., 63.)) * 1.65 + halo(headlights / 423.) * 0.22;
    if (headlights.y < -728.) {
      vec2 r = vec2(headlights.x / 170., (headlights.y + 1590.) / 565.);
      light += halo(r) * (0.17 + 0.55 * wet) * (0.35 + noiseAt(r * vec2(0.52, 42.)));
    }
    c += vec3(1., 0.94, 0.8) * uBeam.y * light;
  }
  return mix(c, uHaze, 0.042 + 0.54 * uMist + 0.064 * uRain) + uFlash * 0.35;
}

// A lattice of small lenses on the pane. A second, much taller set leaves
// fine trails behind the drops that have collected enough water to run.
vec3 rain(vec3 c, vec2 p, float px) {
  vec2 q = p / vec2(17., 23.);
  vec2 h = vec2(noiseAt(floor(q)), noiseAt(floor(q) + 17.));
  vec2 d = (fract(q) - 0.2 - 0.6 * h) * vec2(17., 19.);
  float r = 0.52 + 1.7 * h.x;
  float amount = step(h.y, 0.74 * uRain + 0.26 * uWet);
  float col = floor(p.x / 39.);
  float speed = noiseAt(vec2(col, 2.));
  float y = p.y + uTime * (45. + 158. * speed);
  float dx = mod(p.x, 39.) - 7. - 23. * speed - 1.6 * sin(p.y * 0.035 + col);
  vec2 drop = vec2(dx, (mod(y + 873. * speed, 326.) - 60.) * 0.46);
  float trail = stroke(dx, 0.68, px) * (1. - smoothstep(0., 71., drop.y)) * step(0., drop.y) * uRain;
  if (dot(drop, drop) < 22. && uRain > 0.) {
    d = drop;
    r = 2.3;
    amount = uRain;
  }
  float lens = stroke(length(d), r, px) * amount;
  float glint = stroke(length(d - vec2(-0.28, -0.4) * r), r * 0.35, px) * amount;
  return c * (1. - lens * 0.43) + (0.22 * glint + 0.038 * trail + 0.019 * lens) * mix(vec3(1.), vec3(1., 0.87, 0.67), uDark);
}

void main() {
  vec3 ray = normalize(vRay);
  vec3 paint = mix(vec3(0.081, 0.155, 0.149) * uTint, vec3(0.015, 0.044, 0.057), uDark);
  float dist = max(1., cameraPosition.z - PANE) / max(0.001, -ray.z);
  vec2 q = cameraPosition.xy + ray.xy * dist;
  float px = clamp(length(fwidth(q)) * 0.53, 0.24, 8.);
  vec3 c;
  if (ray.z < -0.001 && abs(q.x) < 2180. && q.y > SILL && q.y < 2230.) {
    float post = abs(mod(q.x - ${f(PANE.post)} + ${f(PANE.bay / 2)}, ${f(PANE.bay)}) - ${f(PANE.bay / 2)});
    float edge = min(min(post - 39., abs(q.y - ${f(PANE.rail)}) - 22.), q.y - SILL - 26.);
    if (edge < 0.) {
      c = paint * (0.32 + 0.23 * stroke(edge + 16., 6., 2.));
      c += vec3(0.31, 0.19, 0.074) * stroke(edge + 5., 1.1, px);
    } else {
      c = street(ray);
      c *= 0.82 + 0.18 * smoothstep(0., 34., edge);
      c += vec3(0.005, 0.009, 0.011) * (1. + 0.45 * (1. - smoothstep(-80., 100., q.y)));
      if (uWet + uRain > 0.001) c = rain(c, q, px);
    }
  } else {
    // The room side of the orbit sees only the lower panels and their brass
    // bead, darkening toward the terrazzo below the table.
    float wall = min(dist, 2550. / max(0.01, max(abs(ray.x), ray.z)));
    vec3 p = cameraPosition + ray * wall;
    float u = abs(ray.x) > max(0., ray.z) && wall < dist ? p.z : p.x;
    float panels = abs(mod(u + 125., 445.) - 222.5);
    c = paint * (0.65 + 0.49 * smoothstep(-750., 0., p.y));
    c *= 0.72 + 0.28 * smoothstep(12., 27., panels);
    c += vec3(0.24, 0.125, 0.053) * (stroke(p.y + 144., 3.5, px) + stroke(p.y - 283., 4.5, px));
    c *= 0.56 + 0.44 * smoothstep(0., 17., abs(p.y + 161.));
    if (p.y < -745.) {
      vec2 tile = cameraPosition.xz + ray.xz * ((-745. - cameraPosition.y) / ray.y);
      float k = mod(floor((tile.x - tile.y) / 263.) + floor((tile.x + tile.y) / 263.), 2.);
      c = mix(paint * 0.54, paint + vec3(0.079, 0.045, 0.012), k * 0.64);
      c *= 0.24 + 0.24 * smoothstep(166., 211., length(tile)) + 0.45 * smoothstep(170., 560., length(tile));
    }
  }
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}
`;

export function buildBackdrop(): SceneBackdrop {
  const scene = new THREE.Scene();
  const u = {
    uHorizon: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() },
    uTint: { value: new THREE.Color() }, uBeam: { value: new THREE.Vector3() }, uNoise: { value: noiseTexture() },
    uDark: { value: 0 }, uTime: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 },
    uMist: { value: 0 }, uSnow: { value: 0 }, uFlash: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, depthWrite: false, depthTest: false });
  const view = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  view.frustumCulled = false;
  freeze(view);
  scene.add(view);
  return {
    scene,
    update(time, _camera, light, weather) {
      u.uHorizon.value.copy(light.horizon);
      u.uSky.value.copy(light.middle);
      u.uHaze.value.copy(light.haze);
      u.uTint.value.copy(light.skyColor).lerp(light.sunColor, 0.39);
      u.uDark.value = light.stars;
      u.uTime.value = time;
      u.uRain.value = weather.rain;
      u.uWet.value = weather.wet;
      u.uMist.value = weather.mist;
      u.uSnow.value = weather.snowCover;
      u.uFlash.value = weather.lightning;
      passing(time, light.stars, u.uBeam.value);
    },
  };
}
