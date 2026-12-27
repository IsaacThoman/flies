// The windowsill and everything on it, the window, and the kitchen round it,
// built from the world's description (packages/world/src/windowsill.ts) so
// that what the fly stands on is exactly what is drawn. Merged by material
// into a few meshes; the small things are instanced.

import * as THREE from "three";
import {
  ALARM_CLOCK, PEACH_PLATE, ROSETTE, SILL, SILL_DECOR, SILL_PATCHES, SILL_PEACH,
  SILL_PEACH_BANDS, SILL_SOLIDS, SUCCULENT_POT, WINDOW, domeScale, topHeight, topNormal, topPeak,
} from "@fly/world";
import type { Solid } from "@fly/world";
import { Batch, freeze, mat4, paint, random } from "../../scene/build.ts";
import type { ColorFn } from "../../scene/build.ts";
import { WallClock } from "../../scene/clock.ts";
import type { Daylight } from "../../scene/light.ts";
import type { Weather } from "../../scene/weather.ts";
import type { SceneSet } from "../types.ts";
import { ALARM_DIAL, CLOCK_FACES } from "./clocks.ts";
import { waterMaterial, windowGlass } from "./glass.ts";
import { FRAME_HEAD, createSunlight, sunlit } from "./light.ts";
import { TILE_TOP, buildRoom } from "./room.ts";
import { buildSeen } from "./seen.ts";
import { blend, clayMaterial, fruitMaterial, glazeMaterial, leafMaterial, paintMaterial, plasterMaterial, tag, tileMaterial, tone, towelMaterial } from "./surfaces.ts";
import type { Contact, Lump } from "./surfaces.ts";

/** The room's warm walls and floor tint the sunlight they throw back at the window. */
const BOUNCE = new THREE.Color("#ffe2bc");

/** The room under its lamp, as glossy things on the sill reflect it at night. */
const LAMPLIT = new THREE.Color("#6a4a2c");

/** How many rings can spread on the pools at once. */
const RIPPLES = 4;

const byName = (name: string) => SILL_SOLIDS.filter((s) => s.name === name);
const one = (name: string) => byName(name)[0];
const patch = (name: string) => SILL_PATCHES.find((p) => p.name === name)!;

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

const UP = new THREE.Vector3(0, 1, 0);
/** A round thing's surface turned from a profile of [radius, height] points, at (x, z). */
const lathe = (profile: readonly (readonly [number, number])[], segments: number, x: number, z: number) =>
  new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments).translate(x, 0, z);

/** A circular solid's top as a profile from radius r0 out to r1, at exactly its height. */
function topProfile(solid: Solid, r0: number, r1: number, steps: number): [number, number][] {
  const f = solid.footprint as { x: number; z: number; r: number };
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const r = r0 + ((r1 - r0) * i) / steps;
    out.push([r, topHeight(solid, f.x + r, f.z)]);
  }
  return out;
}

/** The top of a round or oval solid as a mesh: a polar grid over its footprint at exactly its height. */
function topGeometry(solid: Solid, rings: number, segments: number) {
  const f = solid.footprint;
  if (f.kind === "box") throw new Error("Boxes are flat");
  const rx = f.kind === "circle" ? f.r : f.rx;
  const rz = f.kind === "circle" ? f.r : f.rz;
  const angle = f.kind === "circle" ? 0 : f.angle;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  // Each point of the grid worked out once, then laid into its triangles.
  const grid = new Float32Array((rings + 1) * (segments + 1) * 6);
  const n = { x: 0, y: 1, z: 0 };
  for (let si = 0; si <= rings; si++) {
    const sv = si / rings;
    for (let ti = 0; ti <= segments; ti++) {
      const th = (ti / segments) * Math.PI * 2;
      const u = Math.cos(th) * rx * sv;
      const v = Math.sin(th) * rz * sv;
      const x = f.x + u * c + v * s;
      const z = f.z - u * s + v * c;
      topNormal(solid, x, z, n);
      grid.set([x, topHeight(solid, x, z), z, n.x, n.y, n.z], (si * (segments + 1) + ti) * 6);
    }
  }
  const positions: number[] = [];
  const normals: number[] = [];
  const point = (si: number, ti: number) => {
    const k = (si * (segments + 1) + ti) * 6;
    positions.push(grid[k], grid[k + 1], grid[k + 2]);
    normals.push(grid[k + 3], grid[k + 4], grid[k + 5]);
  };
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segments; j++) {
      point(i, j);
      point(i + 1, j + 1);
      point(i + 1, j);
      if (i > 0) {
        point(i, j);
        point(i, j + 1);
        point(i + 1, j + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

/** Sample each part of a turned dish separately, so its lip lands exactly on the crest. */
function dish(solid: Solid, start: number, steps: number, segments: number) {
  const { footprint: f, top } = solid;
  if (f.kind !== "circle" || top.kind !== "dish") throw new Error("Expected a round dish");
  const inner = f.r * top.inner, lip = f.r * top.lip;
  const profile = [
    [start, top.well] as [number, number],
    ...topProfile(solid, inner, lip, steps),
    ...topProfile(solid, lip, f.r, steps).slice(1),
  ];
  return lathe(profile.reverse(), segments, f.x, f.z);
}

const pot = SUCCULENT_POT;
const peach = SILL_PEACH;

/** Close to the paint we can see the shadows of even the smallest solids. */
function paintShadows() {
  const { x, z, r } = ALARM_CLOCK;
  const contacts: Contact[] = [
    { x: pot.x, z: pot.z, r: pot.saucer, dark: 0.55 },
    { x: PEACH_PLATE.x, z: PEACH_PLATE.z, r: PEACH_PLATE.r, dark: 0.48 },
    { x, z, r: r * 0.62, dark: 0.35 },
  ];
  const lumps: Lump[] = [];
  const small = ["clock foot", "crumb", "drop", "pebble", "shell", "sea glass"];
  for (const { name, footprint: f, top } of SILL_SOLIDS) {
    if (f.kind === "box" || !small.includes(name)) continue;
    const { x, z } = f;
    const r = f.kind === "circle" ? f.r : f.rx;
    if (name !== "drop") lumps.push({ x, z, r, height: topPeak(top) });
    if (name === "clock foot") contacts.push({ x, z, r, dark: 0.66 });
    else contacts.push({ x, z, r: r * 0.9, dark: name === "drop" ? 0.2 : 0.5 });
  }
  return { contacts, lumps };
}

/** Keep the circular UVs as the edge moves, so the meniscus follows the spill. */
function blob(x: number, z: number, r: number, y: number, wobble: number) {
  const g = new THREE.CircleGeometry(1, 48);
  const p = g.attributes.position;
  for (let i = 1; i < p.count; i++) {
    const a = Math.atan2(-p.getY(i), p.getX(i));
    const rr = r * (0.94 + Math.sin(a * 3 + wobble) * 0.08 + Math.sin(a * 5 + wobble * 2) * 0.04);
    p.setXY(i, p.getX(i) * rr, p.getY(i) * rr);
  }
  return g.rotateX(-Math.PI / 2).translate(x, y, z);
}

/**
 * Turn the leaf around its rising centre line. Shade across the small
 * ledges underneath as a single curve while keeping each one in the mesh.
 */
function succulentLeaf({ layers, angle, young, lift }: typeof ROSETTE[number]) {
  const tip = layers[layers.length - 1];
  if (tip.top.kind !== "dome") throw new Error("Expected a domed leaf tip");
  const { base, height } = tip.top;
  const profile: [number, number][] = [[0, layers[0].bottom]];
  const centres = [0];
  const start = layers[0].footprint;
  for (const { footprint: f, bottom, top } of layers) {
    const distance = Math.hypot(f.x - start.x, f.z - start.z);
    profile.push([f.rx, bottom], [f.rx, top.kind === "dome" ? base : top.y]);
    centres.push(distance, distance);
  }
  const tipX = centres[centres.length - 1];
  for (let i = 1; i <= 9; i++) {
    const y = base + height * Math.sin((Math.PI / 2) * i / 9);
    profile.push([domeScale(tip.top, y) * tip.footprint.rx, y]);
    centres.push(tipX);
  }

  const g = lathe(profile, 16, 0, 0);
  const { position, normal } = g.attributes;
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const j = i % profile.length;
    const a = Math.max(0, j - 2), b = Math.min(profile.length - 1, j + 2);
    const r = profile[j][0];
    const u = r > 0 ? position.getX(i) / r : 0;
    const v = r > 0 ? position.getZ(i) / r : 0;
    const dy = profile[b][1] - profile[a][1];
    const dr = profile[b][0] - profile[a][0];
    n.set(u * dy, -dr - u * (centres[b] - centres[a]), v * dy).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
    position.setX(i, position.getX(i) + centres[j]);
  }
  const tint = blend("#50a190", "#add685", young).clone().multiplyScalar(0.93 + 0.168 * Math.sin(17 * angle));
  const painted = paint(g, (p, n) => {
    const t = (p.y - layers[0].bottom) / lift;
    const u = (p.x - tipX) / tip.footprint.rx;
    const ridge = 1 - THREE.MathUtils.smoothstep(Math.abs(p.z) / tip.footprint.rx, 0, 0.24);
    const sun = THREE.MathUtils.smoothstep(t + u * (0.45 - 0.25 * young), 0.925, 1.14);
    return blend("#254e49", "#74ac9b", 0.22 + n.y * 0.26)
      .lerp(tint, THREE.MathUtils.smoothstep(t, 0.16, 0.95))
      .lerp(tone("#efa079"), sun ** 2 * 0.32)
      .multiplyScalar((0.5 + t * 0.59) * (0.9 + n.y * (0.11 + ridge * 0.15)));
  });
  return painted.scale(1, 1, start.rz / start.rx).rotateY(angle).translate(start.x, 0, start.z);
}

export function buildSill(): SceneSet {
  const group = new THREE.Group();
  const rnd = random(23);
  const sunlight = createSunlight();
  const { contacts, lumps } = paintShadows();
  const paintM = paintMaterial(sunlight, contacts, SILL_DECOR.ring, lumps);
  const plaster = plasterMaterial(sunlight);
  const tiles = tileMaterial(sunlight);
  const clay = clayMaterial(sunlight);
  const fruit = fruitMaterial(sunlight);
  const clock = new WallClock();
  const glaze = glazeMaterial(sunlight, { hands: clock.hands, ...CLOCK_FACES });
  const leaf = leafMaterial(sunlight);
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.23, metalness: 0.92, envMapIntensity: 0.88 });
  sunlit(metal, sunlight, "metal");
  const towel = towelMaterial(sunlight, SILL_DECOR.towel.width);
  const water = waterMaterial();
  const batch = new Batch();
  const add = (m: THREE.Material, g: THREE.BufferGeometry, matrix?: THREE.Matrix4) => batch.add(m, g, matrix);
  const painted = (g: THREE.BufferGeometry, color: THREE.ColorRepresentation, grain: 0 | 1) => add(paintM, tag(paint(g, color), "grain", grain));
  const clayed = (g: THREE.BufferGeometry, color: THREE.ColorRepresentation | ColorFn, salt = 0) => add(clay, tag(paint(g, color), "salt", salt));
  const fruity = (g: THREE.BufferGeometry, color: THREE.ColorRepresentation | ColorFn, skin: number) => add(fruit, tag(paint(g, color), "skin", skin));
  const glazed = (g: THREE.BufferGeometry, color: THREE.ColorRepresentation | ColorFn, speckle = 1) => add(glaze, tag(paint(g, color), "speckle", speckle));

  // The sill: a thick painted board with a rounded front edge, and a moulding under it.
  const PAINT = "#f6f0e4";
  const sillTop = new THREE.PlaneGeometry(SILL.hx * 2, SILL.hz * 2, 1, 1).rotateX(-Math.PI / 2);
  painted(sillTop, PAINT, 0);
  {
    const r = 9;
    const depth = 34;
    const shape: [number, number][] = [];
    // The front edge's profile (z, y), from the top round to the bottom, and in under the board to the wall.
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * (Math.PI / 2);
      shape.push([SILL.hz - r + Math.sin(a) * r, -r + Math.cos(a) * r]);
    }
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * (Math.PI / 2);
      shape.push([SILL.hz - r + Math.cos(a) * r, -depth + r - Math.sin(a) * r]);
    }
    shape.push([WINDOW.wall, -depth]);
    const nose = new THREE.Shape(shape.map(([z, y]) => new THREE.Vector2(z, y)));
    nose.lineTo(WINDOW.wall, 0);
    // The profile is drawn in (z, y); turned a quarter the other way round y, its x becomes the world's z and it runs along -x.
    const nosing = new THREE.ExtrudeGeometry(nose, { depth: SILL.hx * 2, bevelEnabled: false, curveSegments: 1 }).rotateY(-Math.PI / 2).translate(SILL.hx, 0, 0);
    painted(nosing, PAINT, 0);
    // A cove moulding where the board meets the wall below it, ending in a fillet that stands just proud of the tiles rather than meeting them on the slant.
    const cove: [number, number][] = [[WINDOW.wall, -depth]];
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * (Math.PI / 2) * 0.9;
      cove.push([WINDOW.wall + 15.5 - Math.sin(a) * 14, -depth - 14 + Math.cos(a) * 14]);
    }
    cove.push([WINDOW.wall + 1.5, -depth - 19], [WINDOW.wall, -depth - 19]);
    const coveShape = new THREE.Shape(cove.map(([z, y]) => new THREE.Vector2(z, y)));
    painted(new THREE.ExtrudeGeometry(coveShape, { depth: SILL.hx * 2 - 10, bevelEnabled: false, curveSegments: 1 }).rotateY(-Math.PI / 2).translate(SILL.hx - 5, 0, 0), PAINT, 0);
  }

  // The window: its frame, the rail at the foot of the glass, the mullion where the sashes meet, the glazing bars, and putty along the glass.
  const FRAME = "#eee8da";
  const back = WINDOW.glass - 40;
  const { rail, jamb, mullion, bar, transom } = WINDOW;
  painted(box(-SILL.hx, SILL.hx, 0, rail.top, back, WINDOW.glass + rail.depth), FRAME, 0);
  for (const side of [-1, 1]) {
    painted(box(side < 0 ? -SILL.hx : SILL.hx - jamb.width, side < 0 ? -SILL.hx + jamb.width : SILL.hx, rail.top, WINDOW.head, back, WINDOW.glass + jamb.depth), FRAME, 1);
  }
  painted(box(-SILL.hx, SILL.hx, FRAME_HEAD, WINDOW.head, back, WINDOW.glass + jamb.depth), FRAME, 0);
  painted(box(-mullion.half, mullion.half, rail.top, FRAME_HEAD, back, WINDOW.glass + mullion.depth), FRAME, 1);
  for (const x of bar.at) painted(box(x - bar.half, x + bar.half, rail.top, FRAME_HEAD, WINDOW.glass - 12, WINDOW.glass + bar.depth), FRAME, 1);
  // Each column of panes, between the jambs, the glazing bars and the mullion: the transom across it, and putty where its panes meet the wood below.
  const panes = [[-SILL.hx + jamb.width, bar.at[0] - bar.half], [bar.at[0] + bar.half, -mullion.half], [mullion.half, bar.at[1] - bar.half], [bar.at[1] + bar.half, SILL.hx - jamb.width]];
  // Putty beds into the rail: its bevel must not add an unfelt step on top.
  const bevel = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(5, 0), new THREE.Vector2(0, 5)]);
  for (const [x0, x1] of panes) {
    painted(box(x0, x1, transom.y - transom.half, transom.y + transom.half, WINDOW.glass - 12, WINDOW.glass + bar.depth), FRAME, 0);
    for (const y of [rail.top, transom.y + transom.half]) painted(new THREE.ExtrudeGeometry(bevel, { depth: x1 - x0, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(x1, y - 5, WINDOW.glass), "#e6e0cf", 0);
  }
  // A brass catch on the mullion.
  {
    const y = 330;
    add(metal, paint(box(-9, 9, y - 22, y + 22, WINDOW.glass + mullion.depth, WINDOW.glass + mullion.depth + 3), "#c9a14a"));
    add(metal, paint(new THREE.CylinderGeometry(3.2, 3.2, 14, 12).rotateX(Math.PI / 2).translate(0, y, WINDOW.glass + mullion.depth + 9), "#c9a14a"));
    add(metal, paint(new THREE.CapsuleGeometry(3, 34, 4, 10).rotateZ(Math.PI / 2 - 0.35).translate(-12, y - 5, WINDOW.glass + mullion.depth + 15), "#d4ad55"));
  }

  // The wall the window is set in: its reveals either side, tiled as the wall round the window is up to the tiles' rounded edge, the soffit over the sill, and the reveals outside the glass.
  const WALL = "#f4ead8";
  for (const side of [-1, 1]) {
    const x = side * SILL.hx;
    const reveal = (y0: number, y1: number) => new THREE.PlaneGeometry(WINDOW.wall - back, y1 - y0).rotateY((-side * Math.PI) / 2).translate(x, (y0 + y1) / 2, (WINDOW.wall + back) / 2);
    add(tiles, paint(reveal(-40, TILE_TOP), "#f7f5ef"));
    add(plaster, paint(reveal(TILE_TOP, WINDOW.head), WALL));
    glazed(new THREE.CylinderGeometry(4, 4, WINDOW.wall - back, 8).rotateX(Math.PI / 2).translate(x, TILE_TOP, (WINDOW.wall + back) / 2), "#f2efe6", 0);
    glazed(new THREE.CylinderGeometry(4, 4, TILE_TOP + 48, 8).translate(x, (TILE_TOP - 48) / 2, WINDOW.wall), "#f2efe6", 0);
    add(plaster, paint(new THREE.PlaneGeometry(back + 420, WINDOW.head + 80).rotateY((-side * Math.PI) / 2).translate(x, WINDOW.head / 2 - 40, (back - 420) / 2), "#e9dcc6"));
  }
  add(plaster, paint(new THREE.PlaneGeometry(SILL.hx * 2, WINDOW.wall + 420).rotateX(Math.PI / 2).translate(0, WINDOW.head, (WINDOW.wall - 420) / 2), "#efe4d0"));
  // Outside, the stone sill under the window.
  add(plaster, paint(box(-SILL.hx - 20, SILL.hx + 20, -70, -40, -440, back), "#cfc7b8"));

  const room = buildRoom({ plaster, tiles, glaze, paint: paintM, metal, leaf });
  for (const [m, g] of room.pieces) add(m, g);
  for (const object of room.objects) {
    freeze(object);
    group.add(object);
  }

  const saucer = one("saucer");
  {
    const { x, z, r, lip, shoulder, soil, rim, well } = pot;
    clayed(dish(saucer, r - 0.2, 10, 72), (p) => blend("#7c3828", "#d68258", THREE.MathUtils.smoothstep(p.y, well - 0.2, 7)), 0.35);
    // Darker at the damp foot and beneath the thick rolled rim.
    const body = lathe([[r, well], [r, 4], [r, 11], [r, shoulder - 10], [r, shoulder - 2], [r, shoulder]], 72, x, z);
    clayed(body, (p) => {
      const light = Math.min(THREE.MathUtils.smoothstep(p.y, well - 2, 12), THREE.MathUtils.smoothstep(shoulder - p.y, -1, 9));
      return blend("#853c2b", "#cc714c", light).multiplyScalar(0.81 + 0.19 * (p.y / shoulder));
    }, 0.45);
    clayed(new THREE.RingGeometry(r, lip, 72).rotateX(Math.PI / 2).translate(x, shoulder, z), "#894328");
    clayed(dish(one("pot rim"), 0, 11, 72), (p) => {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < lip * 0.82) return tone("#493329");
      return blend("#a84e35", "#e69164", THREE.MathUtils.smoothstep(p.y, soil - 6, rim));
    }, 0.28);
    const stem = one("stem");
    if (stem.top.kind === "dome" && stem.footprint.kind === "circle") {
      const h = stem.top.base - soil;
      add(leaf, paint(topGeometry(stem, 7, 24), "#415e4b"));
      add(leaf, paint(new THREE.CylinderGeometry(stem.footprint.r, stem.footprint.r, h, 24, 1, true).translate(x, soil + h / 2, z), "#475442"));
    }
    for (const blade of ROSETTE) add(leaf, succulentLeaf(blade));
  }

  // The two turned bells and the case share the same red enamel. Its
  // rolled brass bead and a dark inner reveal set the dial into the case.
  {
    const { x, y, z, r, depth, bezel, segments, bells, hammer, feet } = ALARM_CLOCK;
    const RED = "#bf3028", BRASS = "#e6bd7a";
    const front = z + depth / 2 + bezel;
    const back = z - depth / 2;
    const turned = (profile: [number, number][]) => lathe(profile, segments, 0, 0).rotateX(Math.PI / 2).translate(x, y, front);
    const metalPart = (g: THREE.BufferGeometry, color = BRASS) => add(metal, paint(g, color));
    // Two narrow rows either side of the case edge soften the enamel's
    // highlights while keeping the full diameter right up to the bezel.
    glazed(turned([[r, back - front], [r, -1.3], [r, 0], [r - 1.3, 0], [r - 4, 0], [r - 5, -0.6]]), (p) => {
      const edge = Math.hypot(p.x - x, p.y - y);
      return blend("#952621", "#d84335", THREE.MathUtils.smoothstep(edge, r - 5, r)).multiplyScalar(0.78 + 0.22 * THREE.MathUtils.smoothstep(p.z, back, front));
    }, 0);
    glazed(new THREE.CircleGeometry(r, segments).rotateY(Math.PI).translate(x, y, back), "#a52e28", 0);
    metalPart(turned([[r - 5, -0.6], [r - 5.4, -0.1], [r - 6.1, 0], [r - 7, -0.1], [r - 7.5, -0.9]]));
    metalPart(turned([[r - 7.5, -0.9], [r - 8.1, -2.5]]), "#674635");
    glazed(new THREE.CircleGeometry(ALARM_DIAL.radius + 0.25, segments).translate(x, y, ALARM_DIAL.centre.z), "#fff4dc", 0);
    for (const support of [...byName("clock foot"), ...byName("bell post"), ...byName("hammer post")]) {
      const { footprint: f, top, bottom = 0 } = support;
      if (f.kind !== "circle" || top.kind !== "flat") continue;
      const h = top.y - bottom;
      const trim = f.r === feet.r ? 3 : 0;
      const rod = new THREE.CylinderGeometry(f.r, f.r, h - trim, 16).translate(f.x, bottom + (h + trim) / 2, f.z);
      if (f.r === feet.r) {
        glazed(rod, "#942b26", 0);
        metalPart(new THREE.CylinderGeometry(f.r, f.r, 3, 16).translate(f.x, 1.5, f.z));
      } else metalPart(rod);
    }
    for (const bell of byName("bell")) {
      const bx = bell.footprint.x;
      const shell = new THREE.SphereGeometry(bells.r, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(bx, bells.base, z);
      glazed(shell, (p) => blend("#96291f", RED, THREE.MathUtils.smoothstep(p.y, bells.base, bells.base + 6)), 0);
      metalPart(new THREE.TorusGeometry(bells.r - 0.45, 0.5, 5, 32).rotateX(Math.PI / 2).translate(bx, bells.base + 0.48, z));
      metalPart(new THREE.CircleGeometry(bells.r, 32).rotateX(Math.PI / 2).translate(bx, bells.base, z), "#745042");
    }
    add(metal, paint(topGeometry(one("hammer"), 6, 16), BRASS));
    metalPart(new THREE.CylinderGeometry(hammer.r, hammer.r, 2, 16).translate(x, hammer.base - 1, z));
  }

  // The peach is cut across its middle. Keep the underside's actual steps,
  // as in the kitchen, shading them with the normals of the fruit.
  {
    const { x, z, cut, rx, rz, angle } = peach;
    const plate = one("plate");
    glazed(dish(plate, 0, 10, 80), "#f6f4ec", 2);
    const profile: [number, number][] = [[0, PEACH_PLATE.well]];
    for (let i = 0; i < SILL_PEACH_BANDS.length; i++) {
      const b = SILL_PEACH_BANDS[i];
      profile.push([b.scale, b.bottom], [b.scale, SILL_PEACH_BANDS[i + 1]?.bottom ?? cut]);
    }
    const skin = lathe(profile, 48, 0, 0);
    const { position, normal } = skin.attributes;
    const height = cut - PEACH_PLATE.well;
    for (let i = 0; i < position.count; i++) {
      const u = position.getX(i), v = position.getZ(i), y = peach.curvature * (position.getY(i) - cut) / (height * height);
      const length = Math.hypot(u, y, v);
      normal.setXYZ(i, u / length, y / length, v / length);
    }
    skin.scale(rx, 1, rz).rotateY(angle).translate(x, 0, z);
    fruity(skin, (p, n) => {
      const blush = THREE.MathUtils.smoothstep(n.z * 0.6 - n.x * 0.85 + Math.sin(p.z * 0.32) * 0.14, -0.6, 0.82);
      return blend("#ffaf47", "#cf3831", blush).multiplyScalar(0.24 + 0.76 * THREE.MathUtils.smoothstep(p.y, PEACH_PLATE.well, 24));
    }, 2);
    fruity(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2).scale(rx, 1, rz).rotateY(angle).translate(x, cut, z), "#ffc35f", 3);
    fruity(topGeometry(one("stone"), 10, 32), "#a26033", 4);
    fruity(topGeometry(one("banana"), 10, 28), "#f6d482", 1);
    for (const name of ["honey", "plum juice"]) {
      const spill = patch(name);
      fruity(blob(spill.x, spill.z, spill.r, 0.04, 1.3), name === "honey" ? "#dc9233" : "#934d65", 0);
    }
  }

  // Crumbs of toast at the fly's scale, and specks of it too small to feel underfoot (SILL_DECOR.crumbs), each a little different, resting on the sill: golden, toasted darker in patches, paler where the crumb is open.
  {
    const toastColor = (p: THREE.Vector3) => {
      const speck = Math.sin(p.x * 13.1 + p.z * 7.7) * Math.sin(p.z * 11.3 - p.x * 5.1 + p.y * 9);
      return speck > 0.5 ? tone("#9a5520") : speck < -0.65 ? tone("#f0d293") : p.y > 0.7 ? tone("#dcaa62") : tone("#c08440");
    };
    for (const crumb of byName("crumb")) fruity(topGeometry(crumb, 6, 18), toastColor, 6);
    // The specks are written straight into one geometry, each a lumpy twenty-faced chip flat underneath.
    const ico = new THREE.IcosahedronGeometry(1, 0).attributes.position;
    const points: number[] = [];
    const v = new THREE.Vector3();
    const m = new THREE.Matrix4();
    for (const cluster of SILL_DECOR.crumbs) {
      for (let i = 0; i < cluster.count; i++) {
        const a = rnd.range(0, Math.PI * 2);
        const r = Math.sqrt(rnd.next()) * cluster.r;
        const size = rnd.range(0.12, 0.42) * (r < cluster.r * 0.4 ? 1.25 : 1);
        m.compose(v.set(cluster.x + Math.cos(a) * r, 0, cluster.z + Math.sin(a) * r), new THREE.Quaternion().setFromAxisAngle(UP, rnd.range(0, 6.3)), new THREE.Vector3(size, size, size * rnd.range(0.7, 1.3)));
        for (let k = 0; k < ico.count; k++) {
          const j = 0.75 + 0.5 * Math.abs(Math.sin(ico.getX(k) * 5.3 + ico.getZ(k) * 3.1 + i));
          v.set(ico.getX(k) * j, Math.max(-0.1, ico.getY(k)) * j * 0.7, ico.getZ(k) * j).applyMatrix4(m).toArray(points, points.length);
        }
      }
    }
    const specks = new THREE.BufferGeometry();
    specks.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    specks.computeVertexNormals();
    fruity(specks, toastColor, 6);
  }

  // Just one small group of beach finds in the corner.
  for (const pebble of byName("pebble")) {
    const f = pebble.footprint;
    clayed(topGeometry(pebble, 6, 20), (p) => Math.abs(p.x - f.x - (p.z - f.z) * 0.6) < 1.4 ? tone("#ece6d8") : tone("#98928c"));
  }
  for (const shell of byName("shell")) {
    const f = shell.footprint;
    glazed(topGeometry(shell, 5, 36), (p) => {
      const a = Math.atan2(p.z - f.z, p.x - f.x);
      return Math.cos(a * 18) > 0.2 ? tone("#f2e4c9") : tone("#bf8d72");
    }, 0);
  }
  for (const glass of byName("sea glass")) clayed(topGeometry(glass, 5, 20), "#8cbaa7");

  // Folded linen, with the crease and the layers only opening out where
  // they hang free of the sill. The flat part is thinner than a fly's step.
  {
    const { towel: t } = SILL_DECOR;
    // Start the turn just past the flat walking plane, so the stripes run
    // uninterrupted over the edge even from a shallow viewing angle.
    const flat = SILL.hz - t.z;
    const bend = 2.5;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const across = 22;
    for (let layer = 0; layer < 2; layer++) {
      const first = positions.length / 3;
      const width = t.width - layer * 3;
      const end = t.hang - layer * 12;
      for (let i = 0; i <= 19; i++) {
        const a = Math.max(0, Math.min(1, (i - 3) / 6)) * Math.PI / 2;
        const hang = Math.max(0, (i - 9) / 10);
        for (let j = 0; j <= across; j++) {
          const u = (j / across) * width;
          const offset = Math.min(0, i / 3 - 1) * (flat - layer * 6 + (u - width / 2) * 0.12);
          const fold = Math.sin(u * 0.12 + 0.5) * 4 + Math.sin(u * 0.25) * 0.9;
          const r = bend + 0.09 + layer * 0.22;
          const y = r * Math.cos(a) - bend - hang * (end - (u - width / 2) * 0.1);
          const z = SILL.hz + offset + Math.sin(a) * r + hang * (4 + layer * 1.9 + fold);
          positions.push(t.x - width / 2 + u + offset * 0.12 + layer * 2 + hang * 4, y, z);
          uvs.push(u, flat + offset + bend * a + hang * end);
          if (i && j) {
            const k = first + i * (across + 1) + j;
            indices.push(k - across - 2, k - 1, k, k - across - 2, k, k - across - 1);
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, towel);
    towel.polygonOffset = true;
    towel.polygonOffsetFactor = -1;
    towel.polygonOffsetUnits = -1;
    freeze(mesh);
    group.add(mesh);
  }

  // The drops and the fly's feet both start rings on the two pools.
  const juice = patch("orange juice");
  const waterPatch = patch("water");
  const ripples = new Float32Array(RIPPLES * 4).fill(-100);
  const poolMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.03, transparent: true, opacity: 0.86, envMapIntensity: 2, depthWrite: false });
  {
    sunlit(poolMaterial, sunlight, "pool", {
      extra: (shader) => {
        shader.uniforms.uRipples = { value: ripples };
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec2 vPool;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPool = (uv - 0.5) * vec2(2.0, -2.0);");
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec2 vPool;\nuniform vec4 uRipples[${RIPPLES}];`).replace(
          "#include <normal_fragment_maps>",
          /* glsl */ `#include <normal_fragment_maps>
{
  // Surface tension rounds the edge of the pool. From above, most of
  // the colour underneath shows through the water at the pot's foot.
  float radius = length(vPool);
  float close = 1.0 - smoothstep(0.2, 0.6, length(fwidth(vWorld)));
  float rim = smoothstep(0.84, 1.0, radius) * close;
  float facing = abs(dot(normal, normalize(vViewPosition)));
  float water = step(${(pot.well / 2).toFixed(2)}, vWorld.y);
  diffuseColor.a *= 1.0 - close * (0.2 + water * (0.26 + 0.33 * facing));
  diffuseColor.rgb *= 1.0 - 0.6 * rim;
  vec2 slope = -vPool * rim * 0.72;
  // Rings spreading from each disturbance at 6 mm/s, a millimetre apart, dying away.
  float shade = 0.0;
  for (int i = 0; i < ${RIPPLES}; i++) {
    vec4 r = uRipples[i];
    float age = uTime - r.z;
    if (age < 0.0 || age > 4.0) continue;
    vec2 d = vWorld.xz - r.xy;
    float dist = length(d) + 1e-4;
    float behind = age * 6.0 - dist;
    if (behind < 0.0) continue;
    float fade = exp(-behind * 0.5) * exp(-age * 0.8) * r.w * smoothstep(0.0, 0.5, behind);
    slope += d / dist * sin(behind * 6.0) * fade * 0.6;
    shade += cos(behind * 6.0) * fade;
  }
  float glint = pow(max(dot(vPool, vec2(-0.6, -0.8)), 0.0), 6.0);
  diffuseColor.rgb += (0.065 + 1.2 * glint) * rim * (1.0 - rim);
  diffuseColor.rgb *= 1.0 + shade * 0.22;
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  normal = (viewMatrix * vec4(n, 0.0)).xyz;
  // A shallow pool catches the window, broken up as each ripple passes.
  vec3 ray = reflect(normalize(vWorld - cameraPosition), n);
  if (close > 0.0 && ray.z < -0.01) {
    float pane = throughWindow(vWorld, ray) * (1.0 - uLamp);
    float fresnel = pow(max(0.0, 1.0 - abs(dot(n, ray))), 3.0);
    totalEmissiveRadiance += vec3(0.82, 0.9, 1.0) * pane * (0.07 + 0.63 * fresnel) * close;
  }
}`,
        );
      },
    });
    const merged = new Batch();
    const pool = (g: THREE.BufferGeometry, color: string) => {
      const c = tone(color);
      const count = g.attributes.position.count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) c.toArray(colors, 3 * i);
      g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      merged.add(poolMaterial, g);
    };
    pool(blob(juice.x, juice.z, juice.r, 0.04, 4), "#f5a649");
    pool(blob(waterPatch.x, waterPatch.z, waterPatch.r, pot.well + 0.06, 1), "#9fb8b0");
    const [poolMesh] = merged.build(group);
    poolMesh.renderOrder = 2;
  }
  let nextRipple = 0;
  let nextDrip = 3;
  const ripple = (x: number, z: number, strength: number) => {
    const i = nextRipple * 4;
    ripples[i] = x;
    ripples[i + 1] = z;
    ripples[i + 2] = sunlight.uTime.value;
    ripples[i + 3] = strength;
    nextRipple = (nextRipple + 1) % RIPPLES;
  };

  // Drops of water on the sill, and beads of condensation on the glass.
  {
    const drops: THREE.Matrix4[] = [];
    for (const drop of byName("drop")) {
      const f = drop.footprint as { x: number; z: number; r: number };
      drops.push(mat4({ x: f.x, y: 0, z: f.z }, new THREE.Euler(), { x: f.r, y: (drop.top as { height: number }).height, z: f.r }));
    }
    const face = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1));
    for (const [x0, x1] of panes) {
      for (let i = 0; i < 19; i++) {
        const y = rail.top + 4 + Math.pow(rnd.next(), 2.6) * 110;
        const r = rnd.range(0.35, 1.3) * (1 - (y - rail.top) / 180);
        drops.push(new THREE.Matrix4().compose(new THREE.Vector3(rnd.range(x0 + 3, x1 - 3), y, WINDOW.glass + 0.05), face, new THREE.Vector3(r, r * 0.55, r * 1.15)));
      }
    }
    const dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 9, 3, 0, Math.PI * 2, 0, Math.PI / 2), water, drops.length);
    drops.forEach((m, i) => dropMesh.setMatrixAt(i, m));
    dropMesh.computeBoundingSphere();
    dropMesh.renderOrder = 5;
    freeze(dropMesh);
    group.add(dropMesh);
  }

  // Grains of spilt sugar, too small to feel.
  {
    const sugar = patch("spilt sugar");
    for (let i = 0; i < 28; i++) {
      const a = rnd.range(0, Math.PI * 2);
      const r = Math.sqrt(rnd.next()) * sugar.r;
      const size = rnd.range(0.12, 0.24);
      const grain = new THREE.OctahedronGeometry(size).rotateX(rnd.range(0, 3)).rotateZ(rnd.range(0, 3));
      glazed(grain.translate(sugar.x + Math.cos(a) * r, size * 0.7, sugar.z + Math.sin(a) * r), "#fffdf4", 0);
    }
  }

  // The window's glass.
  const glazing = windowGlass();
  {
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(SILL.hx * 2 - jamb.width * 2, FRAME_HEAD - rail.top).translate(0, (FRAME_HEAD + rail.top) / 2, WINDOW.glass), glazing.material);
    glass.renderOrder = 3;
    freeze(glass);
    group.add(glass);
  }

  batch.build(group);
  const eyes = buildSeen(sunlight, { sill: PAINT, frame: FRAME, wall: WALL });
  freeze(eyes.mesh);
  group.add(eyes.mesh);
  const materials = [paintM, plaster, tiles, clay, fruit, glaze, leaf, metal, towel, water, poolMaterial, eyes.material];
  let mist = 0;
  let lastTime = 0;
  return {
    group,
    materials,
    seen: [eyes.mesh],
    update(time: number, light: Daylight, weather: Weather) {
      sunlight.uSun.value = light.sunDirection;
      sunlight.uTime.value = time;
      // The "sun" is the lamp once it comes from the room rather than through the window.
      const inRoom = Math.min(1, Math.max(0, light.sunDirection.z * 4 + 0.2));
      // The lamp goes on as it gets dark.
      const lamp = Math.max(inRoom, Math.min(1, Math.max(0, (light.stars - 0.15) / 0.5)));
      sunlight.uLamp.value = lamp;
      // Under cloud the window's light is the sky's, not the sun's: its shadows go soft.
      sunlight.uSoft.value = weather.cloud * (1 - inRoom);
      sunlight.uRoom.value.copy(light.skyColor).multiplyScalar(light.hemiIntensity * 0.45).lerp(LAMPLIT, lamp * 0.5);
      sunlight.uBounce.value.copy(light.sunColor).multiplyScalar(light.sunIntensity * 0.16 * (1 - inRoom)).multiply(BOUNCE);
      const u = glazing.uniforms;
      u.uSun.value = light.sunDirection;
      u.uSunColor.value.copy(light.sunColor);
      // The glass becomes a mirror of the lit room as it gets dark outside.
      u.uNight.value = lamp * Math.min(1, light.stars * 1.2);
      u.uRain.value = weather.rain;
      u.uFrost.value = weather.snowCover;
      u.uWet.value = weather.wet;
      u.uTime.value = time;
      u.uOutside.value.copy(light.horizon).lerp(light.middle, 0.4).multiplyScalar(1 - 0.85 * light.stars);
      u.uGlint.value.setScalar(0.8).lerp(u.uLampColor.value, lamp).multiplyScalar(1 - 0.4 * light.stars);
      // Cold glass mists in the morning and at night, and on a damp day.
      const goal = Math.max(light.time === "morning" ? 1 : light.time === "night" ? 0.4 : 0, weather.mist * 0.7, weather.wet * 0.35);
      mist += (goal - mist) * Math.min(1, Math.max(0, time - lastTime) * 0.5);
      lastTime = time;
      u.uMist.value = mist;
      room.update(lamp);
      clock.update();
      // Now and then the pot drips into its saucer.
      if (time > nextDrip) {
        const a = rnd.range(0, Math.PI * 2);
        const r = Math.sqrt(rnd.next()) * waterPatch.r * 0.6;
        ripple(waterPatch.x + Math.cos(a) * r, waterPatch.z + Math.sin(a) * r, rnd.range(0.3, 0.8));
        nextDrip = time + rnd.range(6, 16);
      }
    },
    ripple,
    patchLift(food) {
      if (food.name === "water") return 0.06;
      return food.name === "honey" || food.name === "orange juice" || food.name === "plum juice" ? 0.04 : 0;
    },
  };
}
