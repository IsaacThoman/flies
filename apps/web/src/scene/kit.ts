// How the building kit's pieces look (packages/world/src/kit.ts says what
// they are to the fly): glazed dishes and tiles, a biscuit crumb, a twig, a
// fallen leaf, a wooden ramp and walls, each drawn over the shape the world
// gives it, so that what the fly stands on is what is drawn. Every piece set
// down is merged into one mesh of one material, what each is made of carried
// by its vertices, with their soft shadows on what they stand on in one more:
// two draws however many there are, built again only when they change. While
// the Build tool is in hand, a glassy ghost shows where the next piece would
// go, or which piece the hand is on: one draw more, and not in the fly's
// world. In the open air they get wet in the rain and take the snow, the
// gull's shadow passes over them, and their glazes show the sky.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { PIECE_KINDS, PIECE_SHAPES, pieceAngle, pieceSolid, topHeight } from "@fly/world";
import type { Piece, PieceKind } from "@fly/world";
import type { Aim, Builder } from "../tools/build.ts";
import { BLUEPRINTS } from "../tools/blueprints.ts";
import type { BlueprintId } from "../tools/blueprints.ts";
import type { BuildClearance } from "./build-clearance.ts";
import { freeze, paint } from "./build.ts";
import type { Daylight } from "./light.ts";
import { shaded } from "./shade.ts";
import { snowDust } from "./snow.ts";
import type { Weather } from "./weather.ts";

/** The colours the coloured pieces come in: bright, middling and dark to a fly's eyes (packages/body/src/vision.ts, FLY_RGB), as blue, yellow and red are to ours. */
export const KIT_COLOURS = { blue: "#438fe5", yellow: "#ffbd25", red: "#cc3c2c" } as const;

/** What a piece is made of, per vertex: how rough it is, and how much it darkens when wet (0 glaze, 1 bark or biscuit). */
type Surface = { rough: number; porous: number; pattern: number };
const GLAZE: Surface = { rough: 0.18, porous: 0, pattern: 1 };
const TILE_GLAZE: Surface = { rough: 0.23, porous: 0, pattern: 2 };
const WOOD: Surface = { rough: 0.66, porous: 0.8, pattern: 3 };
const BARK: Surface = { rough: 0.82, porous: 1, pattern: 4 };
const BISCUIT: Surface = { rough: 0.85, porous: 1, pattern: 0 };
const LEAF: Surface = { rough: 0.42, porous: 0.3, pattern: 5 };

const SURFACES = /* glsl */ `
float kitLine(float x, float width, float px) {
  return (1.0 - smoothstep(width, width + max(px, 0.01), abs(x))) * (1.0 - smoothstep(width, 2.0 * width, px));
}
void kitFinish(inout vec3 colour, inout float rough, vec3 p, float pattern) {
  if (pattern == 1.0) {
    float r = length(p.xz);
    // Cobalt or amber glaze gathered at the edges of two rings brushed on the wheel.
    float px = fwidth(r);
    float band = kitLine(r - 9.0, 0.37, px);
    float line = kitLine(r - 8.2, 0.18, px);
    colour = mix(colour, vec3(0.90, 0.79, 0.62), band * 0.52);
    colour *= 1.0 - line * 0.27;
    rough += band * 0.12;
  } else if (pattern == 2.0) {
    vec2 corner = abs(p.xz) - 6.15;
    float distance = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0);
    float rim = kitLine(distance, 0.22, fwidth(distance));
    float edge = 1.0 - smoothstep(0.02, 0.23, 7.0 - max(abs(p.x), abs(p.z)));
    float body = edge * (1.0 - smoothstep(0.16, 0.28, p.y));
    colour = mix(colour, vec3(0.92, 0.8, 0.63), rim * smoothstep(0.28, 0.5, p.y) * 0.45);
    colour = mix(colour, vec3(0.48, 0.31, 0.19), body);
    rough += body * 0.46;
  } else if (pattern == 3.0 || pattern == 4.0) {
    bool twig = pattern == 4.0;
    float w = twig ? atan(p.y - 1.1, p.z) * 3.0 : p.z + p.y;
    float grain = w * (twig ? 0.55 : 1.0) + 0.18 * sin(p.x * 0.55 + w);
    float line = kitLine(fract(grain) - 0.5, 0.19, fwidth(grain));
    colour *= 1.0 - line * (twig ? 0.46 : 0.30);
    rough += line * 0.12;
  } else if (pattern == 5.0) {
    float side = abs(p.z);
    float rib = kitLine(p.z, 0.18, fwidth(p.z));
    float pair = (p.x - side * (1.4 - side * 0.07)) * 0.37;
    float veins = kitLine(fract(pair) - 0.5, 0.09, fwidth(pair)) * smoothstep(0.0, 0.9, side);
    colour = mix(colour, vec3(0.46, 0.61, 0.19), max(rib * 0.82, veins * 0.54));
    rough += rib * 0.2 + veins * 0.08;
  }
}
`;

/** Each piece's soft shadow: its outline (round or square) and how dark. */
const SHADOWS: Readonly<Record<PieceKind, { square: boolean; strength: number }>> = {
  "dish-blue": { square: false, strength: 0.36 },
  "dish-yellow": { square: false, strength: 0.36 },
  "tile-blue": { square: true, strength: 0.22 },
  "tile-yellow": { square: true, strength: 0.22 },
  "tile-red": { square: true, strength: 0.22 },
  crumb: { square: false, strength: 0.45 },
  twig: { square: true, strength: 0.42 },
  leaf: { square: false, strength: 0.18 },
  ramp: { square: true, strength: 0.36 },
  wall: { square: true, strength: 0.48 },
};
/** How far a shadow spreads past what casts it, mm. */
const SPREAD = 1.6;

const mix = (a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), k);

/** A piece's own geometry, about its middle with its foot at y = 0: position, normal, color and surface, not indexed. */
function pieceGeometry(kind: PieceKind): THREE.BufferGeometry {
  const at: Piece = { kind, x: 0, z: 0, turns: 0, y: 0 };
  const solid = pieceSolid(at);
  const top = (x: number, z: number) => topHeight(solid, x, z);
  let geometry: THREE.BufferGeometry;
  let surface: Surface;
  switch (kind) {
    case "dish-blue":
    case "dish-yellow": {
      // Turned on a wheel: the world's own profile, from the middle of the well out to the foot.
      const glaze = kind === "dish-blue" ? KIT_COLOURS.blue : KIT_COLOURS.yellow;
      const well = mix(glaze, "#ffffff", 0.12);
      const r = (solid.footprint as { r: number }).r;
      const profile: THREE.Vector2[] = [];
      for (let i = 0; i <= 24; i++) {
        const s = i / 24;
        profile.push(new THREE.Vector2(s * r, top(s * r * 0.9999, 0)));
      }
      // Up the inside of the foot ring, under it.
      profile.push(new THREE.Vector2(r * 0.92, 0.02));
      geometry = paint(new THREE.LatheGeometry(profile.reverse(), 36), (p) => {
        const d = Math.hypot(p.x, p.z) / r;
        // The glaze runs thin over the rim's crest, and pools deeper in the well.
        const crest = Math.max(0, 1 - Math.abs(d - 0.78) / 0.09);
        return d < 0.6 ? well : mix(glaze, "#ffffff", crest * 0.35);
      });
      surface = GLAZE;
      break;
    }
    case "tile-blue":
    case "tile-yellow":
    case "tile-red": {
      const glaze = KIT_COLOURS[kind === "tile-blue" ? "blue" : kind === "tile-yellow" ? "yellow" : "red"];
      const f = solid.footprint as { hx: number; hz: number };
      const h = PIECE_SHAPES[kind].height;
      const edge = mix(glaze, "#000000", 0.18);
      geometry = paint(new RoundedBoxGeometry(f.hx * 2, h, f.hz * 2, 2, 0.16).translate(0, h / 2, 0), (_p, n) => mix(edge, glaze, Math.max(0, n.y)));
      surface = TILE_GLAZE;
      break;
    }
    case "crumb": {
      // The world's dome, a polar grid over its footprint, flecked as baked biscuit is.
      const f = solid.footprint as { rx: number; rz: number };
      const rings = 7;
      const segments = 20;
      const positions: number[] = [];
      const point = (ring: number, seg: number) => {
        const k = ring / rings;
        const a = (seg / segments) * Math.PI * 2;
        const x = Math.cos(a) * f.rx * k * 0.9999;
        const z = Math.sin(a) * f.rz * k * 0.9999;
        return [x, top(x, z), z];
      };
      for (let ring = 0; ring < rings; ring++) {
        for (let seg = 0; seg < segments; seg++) {
          const a = point(ring, seg);
          const b = point(ring + 1, seg);
          const c = point(ring + 1, seg + 1);
          const d = point(ring, seg + 1);
          positions.push(...a, ...b, ...c);
          if (ring > 0) positions.push(...a, ...c, ...d);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry = paint(g, (p) => {
        const speck = Math.sin(p.x * 13.1 + p.z * 7.7) * Math.sin(p.z * 11.3 - p.x * 5.1 + p.y * 9);
        return speck > 0.55 ? "#b5722e" : speck < -0.7 ? "#f6dca0" : p.y > 1.6 ? "#e9b464" : "#d39446";
      });
      // Its faces wind clockwise seen from above as built: turned over, they face up.
      flipFaces(geometry);
      surface = BISCUIT;
      break;
    }
    case "twig": {
      // A round stick on the world's rail, its bark ridged along it, its cut ends pale.
      const f = solid.footprint as { hx: number; hz: number };
      const r = f.hz;
      const stick = new THREE.CylinderGeometry(r * 0.82, r, f.hx * 2, 12, 6).rotateZ(Math.PI / 2).translate(0, r, 0);
      geometry = paint(stick, (p, n) => {
        if (Math.abs(n.x) > 0.9) return Math.hypot(p.y - r, p.z) < r * 0.55 ? "#e2c08e" : "#c49a62";
        const ridge = Math.sin(Math.atan2(p.y - r, p.z) * 9 + Math.sin(p.x * 0.6) * 1.3);
        const knot = Math.exp(-((p.x - 5) ** 2) * 1.5);
        return mix(ridge > 0.3 ? "#6b4a2c" : "#86613b", "#4a311c", knot * 0.8);
      });
      surface = BARK;
      break;
    }
    case "leaf": {
      // A leaf lying flat, inside the world's ellipse: pointed at its tip (+x), its midrib and veins paler.
      const f = solid.footprint as { rx: number; rz: number };
      const h = PIECE_SHAPES[kind].height;
      const shape = new THREE.Shape();
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const c = Math.cos(a);
        const narrow = 1 - 0.45 * Math.max(0, c) ** 3 - 0.2 * Math.max(0, -c) ** 4;
        const x = c * f.rx * 0.98;
        const serration = i % 2 === 0 ? 1 : 0.966;
        const y = Math.sin(a) * f.rz * 0.98 * narrow * serration;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      const bevel = 0.09;
      const blade = new THREE.ExtrudeGeometry(shape, { depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 1 })
        .rotateX(-Math.PI / 2).translate(0, bevel, 0);
      // Its stalk, lying on the table, lower than anything a fly would feel.
      const stalk = new THREE.CylinderGeometry(0.11, 0.17, 3.5, 6).rotateZ(Math.PI / 2).translate(-f.rx - 1.4, 0.16, 0);
      const green = (p: THREE.Vector3, n: THREE.Vector3) => {
        if (p.x < -f.rx) return "#6e8a3a";
        if (n.y < 0.5) return "#2f6a24";
        const along = (p.x + f.rx) / (2 * f.rx);
        const edge = Math.abs(p.z) / (f.rz * Math.max(0.1, 1 - Math.abs(along - 0.45)));
        return mix("#54923f", "#377631", Math.min(1, edge * 0.8));
      };
      const parts = [paint(blade, green), paint(stalk, green)];
      geometry = mergeTwo(parts[0], parts[1]);
      surface = LEAF;
      break;
    }
    case "ramp": {
      // Ease the edges while leaving the world's slope across the broad face.
      const f = solid.footprint as { hx: number; hz: number };
      const box = new RoundedBoxGeometry(f.hx * 2, 1, f.hz * 2, 2, 0.11);
      const pos = box.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        pos.setY(i, (pos.getY(i) + 0.5) * top(x * 0.9999, z * 0.9999));
      }
      box.deleteAttribute("normal");
      geometry = paint(box, (p, n) => wood(p, n, f.hz));
      surface = WOOD;
      break;
    }
    case "wall": {
      const f = solid.footprint as { hx: number; hz: number };
      const h = PIECE_SHAPES[kind].height;
      geometry = paint(new RoundedBoxGeometry(f.hx * 2, h, f.hz * 2, 2, 0.14).translate(0, h / 2, 0), (p, n) => wood(p, n, f.hz));
      surface = WOOD;
      break;
    }
  }
  const count = geometry.attributes.position.count;
  const surfaces = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    surfaces[i * 3] = surface.rough;
    surfaces[i * 3 + 1] = surface.porous;
    surfaces[i * 3 + 2] = surface.pattern;
  }
  geometry.setAttribute("surface", new THREE.BufferAttribute(surfaces, 3));
  return geometry;
}

/** Pale beech, its grain running along it (x), a little darker on its sides and ends. */
function wood(p: THREE.Vector3, n: THREE.Vector3, half: number) {
  const grain = Math.sin(p.z * 7.5 + Math.sin(p.x * 0.45) * 1.8 + p.y * 2) * 0.5 + 0.5;
  const base = mix("#e2c18e", "#c9a06a", grain * grain);
  // Planks a few millimetres wide across a ramp's top.
  const seam = n.y > 0.5 && half > 2 && Math.abs(((p.z / (half * 2)) * 3 + 1.5) % 1) < 0.04 ? 0.35 : 0;
  return base.lerp(new THREE.Color("#8a6640"), Math.max(seam, n.y > 0.5 ? 0 : 0.18));
}

function mergeTwo(a: THREE.BufferGeometry, b: THREE.BufferGeometry) {
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "color"]) {
    const x = a.attributes[name].array as Float32Array;
    const y = b.attributes[name].array as Float32Array;
    const both = new Float32Array(x.length + y.length);
    both.set(x);
    both.set(y, x.length);
    out.setAttribute(name, new THREE.BufferAttribute(both, 3));
  }
  a.dispose();
  b.dispose();
  return out;
}

/** Reverses each triangle's winding (and its normals), for geometry built facing down. */
function flipFaces(g: THREE.BufferGeometry) {
  for (const name of ["position", "normal", "color"]) {
    const a = g.attributes[name].array as Float32Array;
    for (let i = 0; i < a.length; i += 9) {
      for (let k = 0; k < 3; k++) {
        const t = a[i + 3 + k];
        a[i + 3 + k] = a[i + 6 + k];
        a[i + 6 + k] = t;
      }
    }
  }
  const n = g.attributes.normal.array as Float32Array;
  for (let i = 0; i < n.length; i++) n[i] = -n[i];
}

/** Each kind's geometry, made the first time one is wanted and kept: every merge and the ghost draw from them. */
let geometries: Map<PieceKind, THREE.BufferGeometry> | null = null;
export function kitGeometries(): ReadonlyMap<PieceKind, THREE.BufferGeometry> {
  return (geometries ??= new Map(PIECE_KINDS.map((kind) => [kind, pieceGeometry(kind)])));
}

const SHADOW_VS = /* glsl */ `
attribute vec2 local;
attribute vec4 shape;
varying vec2 vLocal;
varying vec4 vShape;
void main() {
  vLocal = local;
  vShape = shape;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// How far outside the outline (mm), round or square, and darker toward it.
const SHADOW_FS = /* glsl */ `
varying vec2 vLocal;
varying vec4 vShape;
void main() {
  vec2 size = vShape.xy;
  float beyond;
  if (vShape.z > 0.5) beyond = length(max(abs(vLocal) - size, 0.0)) + min(max(abs(vLocal.x) - size.x, abs(vLocal.y) - size.y), 0.0);
  else beyond = (length(vLocal / size) - 1.0) * min(size.x, size.y);
  float a = vShape.w * (1.0 - smoothstep(-0.8, ${SPREAD.toFixed(1)}, beyond));
  gl_FragColor = vec4(0.12, 0.2, 0.32, a);
}`;

const outlines = new Map<PieceKind, THREE.BufferGeometry>();

/** The footprint shares the ghost's draw, so the snapped cell reads even on patterned ground. */
function ghostGeometry(kind: PieceKind) {
  const kept = outlines.get(kind);
  if (kept) return kept;
  const source = kitGeometries().get(kind)!.attributes.position;
  const footprint = PIECE_SHAPES[kind].footprint(0, 0, 0);
  const box = footprint.kind === "box";
  const rx = footprint.kind === "circle" ? footprint.r : footprint.kind === "ellipse" ? footprint.rx : footprint.hx;
  const rz = footprint.kind === "circle" ? footprint.r : footprint.kind === "ellipse" ? footprint.rz : footprint.hz;
  const band = new THREE.RingGeometry(0.5, 1, box ? 4 : 32, 1, box ? Math.PI / 4 : 0);
  const ring = band.getAttribute("position");
  const indices = band.getIndex()!;
  const position = new Float32Array(3 * (source.count + indices.count));
  const edge = new Float32Array(source.count + indices.count);
  position.set(source.array as Float32Array);
  for (let i = 0; i < indices.count; i++) {
    const vertex = indices.getX(i);
    const x = ring.getX(vertex);
    const z = ring.getY(vertex);
    const r = Math.hypot(x, z);
    const trim = r > 0.75 ? 0.52 : 0.08;
    const scale = (box ? Math.SQRT2 : 1) / r;
    const dst = source.count + i;
    position[dst * 3] = x * scale * (rx + trim);
    position[dst * 3 + 1] = 0.075;
    position[dst * 3 + 2] = -z * scale * (rz + trim);
    edge[dst] = 1;
  }
  band.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("ghostEdge", new THREE.BufferAttribute(edge, 1));
  outlines.set(kind, geometry);
  return geometry;
}

const UP = new THREE.Vector3(0, 1, 0);
/** The ghost where a piece will go, or on the piece to turn; and where one won't, or on the piece to take away. */
const GHOST_TARGET = new THREE.Color("#bcb4f0");
const GHOST_OK = new THREE.Color("#9fe8ff");
const GHOST_NO = new THREE.Color("#ff8f8f");
const RIM_TARGET = new THREE.Color("#615491");
const RIM_OK = new THREE.Color("#187b96");
const RIM_NO = new THREE.Color("#c12645");
const SETTLE = 0.33;

export class KitView {
  readonly group = new THREE.Group();
  /** Every piece set down, one draw: what the fly's eyes see of them. */
  readonly built: THREE.Mesh;
  readonly #shadows: THREE.Mesh;
  readonly #ghost: THREE.Mesh;
  #blueprint: BlueprintId | null = null;
  readonly #blueprintGhost = new THREE.BufferGeometry();
  readonly #ghostHeights: number[] = [];
  readonly #material: THREE.MeshStandardMaterial;
  readonly #ghostMaterial: THREE.MeshBasicMaterial;
  readonly #rim = { value: RIM_OK };
  readonly #rimOpacity = { value: 0 };
  readonly #wet = { value: 0 };
  readonly #snow = { value: 0 };
  readonly #motion = { value: 1 };
  #editAt = -Infinity;
  #landed: readonly Piece[] = [];
  #popped: readonly Piece[] = [];
  #version = -1;
  #env = -1;
  #wetNow = -1;

  constructor(parent: THREE.Object3D, clearance?: BuildClearance) {
    parent.add(this.group);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 1 });
    const wet = this.#wet;
    const motion = this.#motion;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uKitWet = wet;
      shader.uniforms.uKitMotion = motion;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec3 surface;\nattribute vec3 kitLocal;\nattribute vec4 editOrigin;\nuniform float uKitMotion;\nvarying vec3 vSurface;\nvarying vec3 vKitLocal;")
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          vSurface = surface;
          vKitLocal = kitLocal;
          if (editOrigin.w != 0.0 && uKitMotion < 1.0) {
            float t = uKitMotion;
            if (editOrigin.w > 0.0) {
              float squash = cos(t * 11.0) * pow(1.0 - t, 2.0);
              transformed = editOrigin.xyz + (transformed - editOrigin.xyz)
                * vec3(1.0 + 0.13 * squash, 1.0 - 0.28 * squash, 1.0 + 0.13 * squash);
            } else {
              float pop = 1.0 + 0.21 * sin(11.0 * t);
              float vanish = 1.0 - smoothstep(0.15, 0.85, t);
              transformed = editOrigin.xyz + (transformed - editOrigin.xyz) * pop * vanish;
              transformed.y += 5.0 * sin(t * 1.57);
            }
          }`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          uniform float uKitWet;
          varying vec3 vSurface;
          varying vec3 vKitLocal;
          ${SURFACES}`)
        // Wet, everything shines more, and wood, bark and biscuit darken as they soak it up.
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - 0.3 * uKitWet * vSurface.y;")
        .replace("#include <roughnessmap_fragment>", `
          float roughnessFactor = vSurface.x;
          kitFinish(diffuseColor.rgb, roughnessFactor, vKitLocal, floor(vSurface.z + 0.5));
          roughnessFactor *= 1.0 - 0.45 * uKitWet;
        `);
    };
    material.customProgramCacheKey = () => "kit";
    shaded(material);
    snowDust(material, this.#snow);
    clearance?.apply(material);
    this.#material = material;
    this.built = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.built.visible = false;
    freeze(this.built);
    this.group.add(this.built);
    this.#shadows = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({ vertexShader: SHADOW_VS, fragmentShader: SHADOW_FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    this.#shadows.renderOrder = 1;
    this.#shadows.visible = false;
    freeze(this.#shadows);
    this.group.add(this.#shadows);
    this.#ghostMaterial = new THREE.MeshBasicMaterial({ color: "#9fe8ff", transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const rim = this.#rim;
    const rimOpacity = this.#rimOpacity;
    this.#ghostMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uGhostRim = rim;
      shader.uniforms.uGhostRimOpacity = rimOpacity;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float ghostEdge;\nvarying float vGhostEdge;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGhostEdge = ghostEdge;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uGhostRim;\nuniform float uGhostRimOpacity;\nvarying float vGhostEdge;")
        .replace("#include <color_fragment>", `#include <color_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, uGhostRim, vGhostEdge);
          diffuseColor.a = mix(diffuseColor.a, uGhostRimOpacity, vGhostEdge);`);
    };
    this.#ghostMaterial.customProgramCacheKey = () => "kit-ghost";
    this.#ghost = new THREE.Mesh(ghostGeometry("tile-blue"), this.#ghostMaterial);
    this.#ghost.renderOrder = 8;
    this.#ghost.visible = false;
    this.group.add(this.#ghost);
  }

  /** Both effects share the merged piece draw, including the last pose of pieces popping away. */
  animateEdit(removed: readonly Piece[], added: readonly Piece[], time: number) {
    this.#editAt = time;
    this.#landed = added;
    this.#popped = added.length === 0 ? removed : [];
  }

  /**
   * Keeps the pieces drawn as built, and the ghost where the tool points
   * (`aim`, while `ghost` is shown, `opacity` faded with the hand). `outdoors`:
   * the place is in the open air, where rain and snow reach them.
   */
  update(builder: Builder, aim: Aim | null, removing: boolean, opacity: number, time: number, light: Daylight, weather: Weather, outdoors: boolean) {
    this.#motion.value = Math.min(1, Math.max(0, (time - this.#editAt) / SETTLE));
    const finished = this.#motion.value === 1 && this.#popped.length > 0;
    if ((finished || this.#landed.length > 0) && (this.#motion.value === 1 || !builder.active)) {
      this.#popped = [];
      this.#landed = [];
    }
    if (builder.version !== this.#version || finished) {
      this.#version = builder.version;
      this.#rebuild(builder.active ? builder.pieces : []);
    }
    const wet = outdoors ? weather.wet : 0;
    if (Math.abs(wet - this.#wetNow) > 0.003) {
      this.#wetNow = wet;
      this.#wet.value = wet;
    }
    this.#snow.value = outdoors ? weather.snowCover : 0;
    if (light.env !== this.#env) {
      this.#env = light.env;
      this.#material.envMapIntensity = light.env;
    }
    const ghost = this.#ghost;
    ghost.visible = !!aim && aim.showing !== "none" && opacity > 0.01;
    if (!ghost.visible || !aim) return;
    const p = aim.piece;
    ghost.geometry = aim.blueprint ? this.#previewBlueprint(aim.blueprint, aim.pieces) : ghostGeometry(p.kind);
    const target = aim.showing === "target";
    ghost.position.set(p.x, p.y, p.z);
    ghost.quaternion.setFromAxisAngle(UP, aim.blueprint ? aim.turns * Math.PI / 4 : pieceAngle(p));
    // The piece the hand is on, a little larger than it, so it glows over it.
    ghost.scale.setScalar(target ? 1.05 : 1);
    const rejected = !aim.ok || (target && removing);
    this.#ghostMaterial.color.copy(rejected ? GHOST_NO : target ? GHOST_TARGET : GHOST_OK);
    this.#ghostMaterial.opacity = opacity * (0.44 + 0.06 * Math.sin(time * 4));
    this.#rim.value = rejected ? RIM_NO : target ? RIM_TARGET : RIM_OK;
    this.#rimOpacity.value = opacity * 0.86;
  }

  /** One draw for the layout, rebuilding only when its pieces change support heights. */
  #previewBlueprint(id: BlueprintId, pieces: readonly Piece[]) {
    const y = pieces[0].y;
    let changed = this.#blueprint !== id;
    for (let i = 0; i < pieces.length; i++) {
      const height = pieces[i].y - y;
      if (this.#ghostHeights[i] !== height) changed = true;
      this.#ghostHeights[i] = height;
    }
    const geometry = this.#blueprintGhost;
    if (!changed) return geometry;
    this.#blueprint = id;
    const layout = BLUEPRINTS[id];
    let count = 0;
    for (const [kind] of layout) count += ghostGeometry(kind).attributes.position.count;
    // A blueprint can have a different vertex count from the last one.
    const old = geometry.getAttribute("position");
    const reuse = old?.count === count;
    const position = reuse ? old.array as Float32Array : new Float32Array(count * 3);
    const oldEdge = geometry.getAttribute("ghostEdge");
    const edge = reuse ? oldEdge.array as Float32Array : new Float32Array(count);
    let dst = 0;
    for (let i = 0; i < layout.length; i++) {
      const [kind, x, z, turns = 0] = layout[i];
      const part = ghostGeometry(kind).attributes;
      const src = part.position.array as Float32Array;
      edge.set(part.ghostEdge.array as Float32Array, dst / 3);
      const c = Math.cos(turns * Math.PI / 4);
      const s = Math.sin(turns * Math.PI / 4);
      for (let j = 0; j < src.length; j += 3) {
        position[dst++] = src[j] * c + src[j + 2] * s + x - layout[0][1];
        position[dst++] = src[j + 1] + this.#ghostHeights[i];
        position[dst++] = -src[j] * s + src[j + 2] * c + z - layout[0][2];
      }
    }
    if (reuse) {
      old.needsUpdate = true;
      oldEdge.needsUpdate = true;
    } else {
      geometry.dispose();
      geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
      geometry.setAttribute("ghostEdge", new THREE.BufferAttribute(edge, 1));
    }
    geometry.computeBoundingSphere();
    return geometry;
  }

  /** Merges every piece into one mesh, and their shadows into another. */
  #rebuild(pieces: readonly Piece[]) {
    const kinds = kitGeometries();
    let count = 0;
    const drawn = this.#popped.length ? [...pieces, ...this.#popped] : pieces;
    for (const p of drawn) count += kinds.get(p.kind)!.attributes.position.count;
    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const color = new Float32Array(count * 3);
    const surface = new Float32Array(count * 3);
    const kitLocal = new Float32Array(count * 3);
    const editOrigin = new Float32Array(count * 4);
    let at = 0;
    for (const p of drawn) {
      const effect = this.#landed.includes(p) ? 1 : this.#popped.includes(p) ? -1 : 0;
      const g = kinds.get(p.kind)!;
      const a = pieceAngle(p);
      // Turned as the world turns its footprint: +x toward -z.
      const c = Math.cos(a);
      const s = Math.sin(a);
      const src = g.attributes.position.array as Float32Array;
      const nrm = g.attributes.normal.array as Float32Array;
      const n = g.attributes.position.count;
      for (let i = 0; i < n; i++) {
        const x = src[i * 3];
        const z = src[i * 3 + 2];
        position[(at + i) * 3] = p.x + x * c + z * s;
        position[(at + i) * 3 + 1] = p.y + src[i * 3 + 1];
        position[(at + i) * 3 + 2] = p.z - x * s + z * c;
        normal[(at + i) * 3] = nrm[i * 3] * c + nrm[i * 3 + 2] * s;
        normal[(at + i) * 3 + 1] = nrm[i * 3 + 1];
        normal[(at + i) * 3 + 2] = -nrm[i * 3] * s + nrm[i * 3 + 2] * c;
        if (effect) {
          const vertex = (at + i) * 4;
          editOrigin[vertex] = p.x;
          editOrigin[vertex + 1] = p.y;
          editOrigin[vertex + 2] = p.z;
          editOrigin[vertex + 3] = effect;
        }
      }
      color.set(g.attributes.color.array as Float32Array, at * 3);
      surface.set(g.attributes.surface.array as Float32Array, at * 3);
      kitLocal.set(src, at * 3);
      at += n;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
    geometry.setAttribute("surface", new THREE.BufferAttribute(surface, 3));
    geometry.setAttribute("kitLocal", new THREE.BufferAttribute(kitLocal, 3));
    geometry.setAttribute("editOrigin", new THREE.BufferAttribute(editOrigin, 4));
    geometry.computeBoundingSphere();
    if (this.#popped.length || this.#landed.length) geometry.boundingSphere!.radius += 7;
    this.built.geometry.dispose();
    this.built.geometry = geometry;
    this.built.visible = drawn.length > 0;

    // A quad under each, a little bigger than its footprint, on what it stands on.
    const quads = new Float32Array(pieces.length * 18);
    const local = new Float32Array(pieces.length * 12);
    const shape = new Float32Array(pieces.length * 24);
    pieces.forEach((p, k) => {
      const f = PIECE_SHAPES[p.kind].footprint(0, 0, 0);
      const hx = f.kind === "circle" ? f.r : f.kind === "ellipse" ? f.rx : f.hx;
      const hz = f.kind === "circle" ? f.r : f.kind === "ellipse" ? f.rz : f.hz;
      const a = pieceAngle(p);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const shadow = SHADOWS[p.kind];
      const corners = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
      for (let v = 0; v < 6; v++) {
        const u = corners[v * 2] * (hx + SPREAD);
        const w = corners[v * 2 + 1] * (hz + SPREAD);
        quads.set([p.x + u * c + w * s, p.y + 0.012, p.z - u * s + w * c], (k * 6 + v) * 3);
        local.set([u, w], (k * 6 + v) * 2);
        shape.set([hx, hz, shadow.square ? 1 : 0, shadow.strength], (k * 6 + v) * 4);
      }
    });
    const shadows = new THREE.BufferGeometry();
    shadows.setAttribute("position", new THREE.BufferAttribute(quads, 3));
    shadows.setAttribute("local", new THREE.BufferAttribute(local, 2));
    shadows.setAttribute("shape", new THREE.BufferAttribute(shape, 4));
    shadows.computeBoundingSphere();
    this.#shadows.geometry.dispose();
    this.#shadows.geometry = shadows;
    this.#shadows.visible = pieces.length > 0;
  }
}
