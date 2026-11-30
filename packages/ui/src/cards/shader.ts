// The UI layer's one shader (GLSL ES 3.0), for every quad: a card or an icon
// from an atlas page, or a shape drawn from its signed distance alone (the
// focus ring, glass, a scrim), so that motion and shimmer cost the GPU a few
// instructions a pixel and the CPU nothing. Each quad is an instance; its
// seven vec4s are written by UiLayer in this order.

/** The per-quad attributes, in the order of the instance block (layer.ts). */
export const QUAD_ATTRIBUTES = ["iM", "iT", "iRect", "iUv", "iColor", "iClip", "iFx"] as const;

export const UI_VERTEX = /* glsl */ `
precision highp float;
precision highp int;
uniform vec2 uView;
uniform float uTime;
in vec2 corner;
in vec4 iM;     // the 2×2 transform: a, b, c, d
in vec4 iT;     // translation, kind, page
in vec4 iRect;  // the rectangle drawn, in the quad's own units
in vec4 iUv;    // an image's texture rectangle, or a shape's own rectangle
in vec4 iColor; // tint × opacity, premultiplied
in vec4 iClip;  // the clip, screen units
in vec4 iFx;    // corner radius, a shape's parameter, its style
out vec2 vUv;
out vec2 vLocal;
out vec2 vWorld;
flat out vec4 vColor;
flat out vec4 vClip;
flat out vec4 vInner;
flat out vec4 vFx;
flat out ivec2 vKind;
flat out vec2 vGlint;

const float GAP = 5.0;

// A point a fraction of the way round a rounded rectangle centred on 0, clockwise from the top left's top.
vec2 perimeter(vec2 b, float r, float f) {
  float k = max(1e-3, min(r, min(b.x, b.y)));
  float sw = 2.0 * (b.x - k);
  float sh = 2.0 * (b.y - k);
  float arc = 1.5707963 * k;
  float d = fract(f) * (2.0 * sw + 2.0 * sh + 4.0 * arc);
  if (d < sw) return vec2(-b.x + k + d, -b.y);
  d -= sw;
  if (d < arc) { float a = -1.5707963 + d / k; return vec2(b.x - k, -b.y + k) + vec2(cos(a), sin(a)) * k; }
  d -= arc;
  if (d < sh) return vec2(b.x, -b.y + k + d);
  d -= sh;
  if (d < arc) { float a = d / k; return vec2(b.x - k, b.y - k) + vec2(cos(a), sin(a)) * k; }
  d -= arc;
  if (d < sw) return vec2(b.x - k - d, b.y);
  d -= sw;
  if (d < arc) { float a = 1.5707963 + d / k; return vec2(-b.x + k, b.y - k) + vec2(cos(a), sin(a)) * k; }
  d -= arc;
  if (d < sh) return vec2(-b.x, b.y - k - d);
  d -= sh;
  float a = 3.1415927 + d / k;
  return vec2(-b.x + k, -b.y + k) + vec2(cos(a), sin(a)) * k;
}

void main() {
  vec2 local = mix(iRect.xy, iRect.zw, corner);
  vec2 world = vec2(iM.x * local.x + iM.z * local.y, iM.y * local.x + iM.w * local.y) + iT.xy;
  gl_Position = vec4(world.x / uView.x * 2.0 - 1.0, 1.0 - world.y / uView.y * 2.0, 0.0, 1.0);
  vUv = mix(iUv.xy, iUv.zw, corner);
  vLocal = local;
  vWorld = world;
  vColor = iColor;
  vClip = iClip;
  vInner = iUv;
  vFx = iFx;
  vKind = ivec2(int(iT.z + 0.5), int(iT.w + 0.5));
  vGlint = vec2(0.0);
  if (vKind.x == 1) {
    vec2 hb = (iUv.zw - iUv.xy) * 0.5;
    vGlint = perimeter(hb + GAP, iFx.x + GAP, (uTime + iFx.y) * 0.18);
  }
}
`;

export const UI_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
uniform sampler2D uPage0;
uniform sampler2D uPage1;
uniform sampler2D uPage2;
uniform sampler2D uPage3;
uniform float uTime;
in vec2 vUv;
in vec2 vLocal;
in vec2 vWorld;
flat in vec4 vColor;
flat in vec4 vClip;
flat in vec4 vInner;
flat in vec4 vFx;
flat in ivec2 vKind;
flat in vec2 vGlint;
out vec4 outColor;

const float GAP = 5.0;

float box(vec2 p, vec2 b, float r) {
  r = clamp(r, 0.0, min(b.x, b.y));
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// Coverage of a line \`w\` wide along a distance's zero, antialiased over \`aa\`.
float band(float d, float w, float aa) { return clamp((w * 0.5 - abs(d)) / aa + 0.5, 0.0, 1.0); }
float inside(float d, float aa) { return clamp(0.5 - d / aa, 0.0, 1.0); }
vec4 pm(vec3 rgb, float a) { return vec4(rgb * a, a); }
vec4 over(vec4 under, vec4 top) { return top + under * (1.0 - top.a); }

// The film's colours, as the 2D ring's gradient has them.
vec3 film(float u) {
  float x = clamp(u, 0.0, 1.0) * 5.0;
  vec3 c0 = vec3(0.651, 1.0, 0.941);
  vec3 c1 = vec3(0.624, 0.847, 1.0);
  vec3 c2 = vec3(0.851, 0.776, 1.0);
  vec3 c3 = vec3(1.0);
  vec3 c4 = vec3(1.0, 0.824, 0.941);
  if (x < 1.0) return mix(c0, c1, x);
  if (x < 2.0) return mix(c1, c2, x - 1.0);
  if (x < 3.0) return mix(c2, c3, x - 2.0);
  if (x < 4.0) return mix(c3, c4, x - 3.0);
  return mix(c4, c0, x - 4.0);
}

vec4 ring(vec2 p, vec2 hb, float r, float aa) {
  vec2 b = hb + GAP;
  float rr = r + GAP;
  float d = box(p, b, rr);
  vec4 c = pm(vec3(0.0, 0.196, 0.431), 0.28 * band(box(p - vec2(0.0, 1.5), b, rr), 6.0, aa));
  c = over(c, pm(vec3(0.275, 0.843, 0.922), 0.75 * band(d, 6.0, aa)));
  float a = (uTime + vFx.y) * 0.9;
  vec2 dir = vec2(cos(a) * b.x, sin(a) * b.y);
  float u = 0.5 + 0.5 * dot(p, dir) / max(1e-3, dot(dir, dir));
  c = over(c, pm(film(u), band(d, 3.5, aa)));
  c = over(c, pm(vec3(1.0), 0.6 * clamp(1.0 - length(p - vGlint) / 6.0, 0.0, 1.0)));
  return c * vColor.a;
}

// Frosted white glass, calm so the world stays the colour (style 0), or the
// primary action's aqua jelly (style 1): a body lighter at the top, a soft
// gloss over its upper half, a thin rim and a bright inner edge; style 2 is the
// frosted glass nearly opaque, for a card read over the world.
vec4 glass(vec2 p, vec2 hb, float r, float aa) {
  vec3 tint = vColor.rgb / max(vColor.a, 1e-4);
  bool jelly = vFx.z > 0.5 && vFx.z < 1.5;
  bool solid = vFx.z > 1.5;
  float d = box(p, hb, r);
  float t = clamp((p.y + hb.y) / max(1.0, 2.0 * hb.y), 0.0, 1.0);
  // The shadow: soft, a little below, under the body.
  float ds = box(p - vec2(0.0, 4.0), hb, r + 1.0);
  vec4 c = pm(vec3(0.03, 0.13, 0.26), 0.16 * vFx.y * (1.0 - smoothstep(-4.0, 10.0, ds)));
  vec3 top = mix(tint, vec3(1.0), jelly ? 0.45 : 0.6);
  vec3 bottom = jelly ? tint * vec3(0.72, 0.86, 0.94) : tint * vec3(0.93, 0.97, 0.995);
  vec3 body = t < 0.5 ? mix(top, tint, t * 2.0) : mix(tint, bottom, t * 2.0 - 1.0);
  float fill = inside(d, aa);
  c = over(c, pm(body, (jelly || solid ? 0.97 : 0.86) * fill));
  float gh = hb.y * 0.44;
  float dg = box(p - vec2(0.0, -hb.y + 2.5 + gh), vec2(hb.x - 2.5, gh), max(0.0, r - 2.5));
  float gt = clamp((p.y + hb.y - 2.5) / max(1.0, 2.0 * gh), 0.0, 1.0);
  c = over(c, pm(vec3(1.0), mix(jelly ? 0.55 : 0.38, 0.0, gt) * inside(dg, aa) * fill));
  vec3 rim = jelly ? vec3(0.06, 0.5, 0.66) : vec3(0.22, 0.78, 0.88);
  c = over(c, pm(rim, (jelly ? 0.7 : 0.5) * band(d, 1.25, aa)));
  float edge = mix(0.85, 0.25, t);
  c = over(c, pm(vec3(1.0), edge * band(box(p, hb - 1.5, max(0.0, r - 1.5)), 1.0, aa)));
  return c * vColor.a;
}

void main() {
  if (vWorld.x < vClip.x || vWorld.y < vClip.y || vWorld.x >= vClip.z || vWorld.y >= vClip.w) discard;
  // About a pixel, in the quad's own units, however it is scaled.
  float aa = max(1e-3, length(fwidth(vLocal)) * 0.7071);
  vec4 c;
  if (vKind.x == 0) {
    vec4 t;
    if (vKind.y == 0) t = textureLod(uPage0, vUv, 0.0);
    else if (vKind.y == 1) t = textureLod(uPage1, vUv, 0.0);
    else if (vKind.y == 2) t = textureLod(uPage2, vUv, 0.0);
    else t = textureLod(uPage3, vUv, 0.0);
    c = vFx.z > 0.5 ? t.a * vColor : t * vColor;
  } else {
    vec2 hb = (vInner.zw - vInner.xy) * 0.5;
    vec2 p = vLocal - vInner.xy - hb;
    if (vKind.x == 1) c = ring(p, hb, vFx.x, aa);
    else if (vKind.x == 2) c = vColor * inside(box(p, hb, vFx.x), max(vFx.y, aa));
    else c = glass(p, hb, vFx.x, aa);
  }
  if (c.a < 0.002) discard;
  outColor = c;
}
`;
