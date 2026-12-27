// The UI layer's one shader (GLSL ES 3.0), for every quad: a card or an icon
// from an atlas page, or a shape drawn from its signed distance alone (the
// focus outline, matte controls and scrims). Each quad is an instance. Its
// seven vec4s are written by UiLayer in this order.

/** The per-quad attributes, in the order of the instance block (layer.ts). */
export const QUAD_ATTRIBUTES = ["iM", "iT", "iRect", "iUv", "iColor", "iClip", "iFx"] as const;

export const UI_VERTEX = /* glsl */ `
precision highp float;
precision highp int;
uniform vec2 uView;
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
}
`;

export const UI_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
uniform sampler2D uPage0;
uniform sampler2D uPage1;
uniform sampler2D uPage2;
uniform sampler2D uPage3;
in vec2 vUv;
in vec2 vLocal;
in vec2 vWorld;
flat in vec4 vColor;
flat in vec4 vClip;
flat in vec4 vInner;
flat in vec4 vFx;
flat in ivec2 vKind;
out vec4 outColor;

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

// Match paintKeycap: 2 clear units, then 3 of ink, centred on the 3.5 contour.
vec4 ring(vec2 p, vec2 hb, float r, float aa) {
  return vColor * band(box(p, hb + 3.5, r + 3.5), 3.0, aa);
}

// A flat housing (style 2) or a slightly sloping cap with just its upper edge catching light.
vec4 surface(vec2 p, vec2 hb, float r, float aa) {
  float d = box(p, hb, r);
  float ds = box(p - vec2(0.0, 2.0), hb, r);
  vec4 shadow = pm(vec3(0.03), 0.18 * vFx.y * (1.0 - smoothstep(-3.0, 6.0, ds)));
  vec3 body = vColor.rgb / max(vColor.a, 1e-4);
  if (vFx.z < 1.5) {
    float y = p.y + hb.y;
    body *= 1.0 - 0.04 * clamp(y / max(1.0, 2.0 * hb.y), 0.0, 1.0);
    float edge = band(y - 0.5, 1.0, aa);
    body = mix(body, vec3(1.0), edge * (vFx.z > 0.5 ? 0.18 : 1.0));
  }
  return over(shadow, pm(body, inside(d, aa))) * vColor.a;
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
    else c = surface(p, hb, vFx.x, aa);
  }
  if (c.a < 0.002) discard;
  outColor = c;
}
`;
