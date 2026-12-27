// Indexed, static geometry. All three dishes follow the exact two slopes the
// world gives the feet. Sampling either side of the lip separately keeps
// even the thin rolled glass rim at its full height.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  CAFE_CUP, CAFE_DROPS, CAFE_FOOT, CAFE_GLASS, CAFE_HANDLE, CAFE_PACKET, CAFE_RADIUS, CAFE_SAUCER, CAFE_SAUCER_FOOT, CAFE_SUGAR,
  topHeight, topNormal,
} from "@fly/world";
import { random } from "../../scene/build.ts";

type Dish = typeof CAFE_CUP | typeof CAFE_SAUCER | typeof CAFE_GLASS;

function lathe(profile: readonly (readonly number[])[], segments: number) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
}

export function table() {
  const r = CAFE_RADIUS;
  // A rolled brass retaining strip below the eased edge, and the cast iron
  // pedestal under it. Keep an unbroken flat surface to the edge of the disc.
  return lathe([
    [172, -745], [172, -733], [167, -728], [118, -719], [66, -690], [46, -649],
    [46, -94], [79, -54], [160, -39], [r - 8, -33], [r, -29],
    [r + 0.6, -23], [r + 0.6, -20], [r, -19], [r, -1], [r - 0.37, 0], [r - 1, 0], [0, 0],
  ], 80);
}

export function dish(solid: Dish, sides: number) {
  const { x, z, r } = solid.footprint;
  const { lip, inner } = solid.top;
  // Away from the rolled edges the glass is nearly cylindrical.
  const knots = solid === CAFE_CUP ? [0, 0.035, 0.11, 0.28, 0.5, 0.72, 0.89, 0.965, 1]
    : solid === CAFE_GLASS ? [0, 0.045, 0.17, 0.5, 0.83, 0.955, 1]
    : [0, 0.12, 0.28, 0.5, 0.72, 0.88, 1];
  const radii = knots.map((t) => r * (1 - t * (1 - lip)));
  for (const t of knots.slice(1)) radii.push(r * (lip - t * (lip - inner)));
  radii.push(0);
  const foot = CAFE_SAUCER_FOOT.footprint.r;
  const under = solid === CAFE_CUP ? CAFE_FOOT.slice(0, -1)
    : solid === CAFE_SAUCER ? [[foot, 0], [foot, solid.bottom], [foot + 1, solid.bottom], [r - 0.25, solid.bottom]] : [];
  const profile = [...under, ...radii.map((d) => [d, topHeight(solid, x + d, z)])];
  const g = lathe(profile, sides);
  const normals = g.attributes.normal;
  const n = { x: 0, y: 0, z: 0 };
  for (let j = 0; j < radii.length; j++) {
    topNormal(solid, x + radii[j], z, n);
    const k = j + under.length;
    // The glaze rolls into a horizontal highlight right at the crest.
    const rounded = 1 - THREE.MathUtils.smoothstep(solid.top.rim - profile[k][1], 0, 1.4);
    n.y = Math.max(n.y, rounded * 0.84);
    // At the lower tangent the next surface is underneath the cup, so
    // carry the glaze smoothly around the vertical instead of facing up.
    if (j === 0 && solid === CAFE_CUP) {
      n.x = 1;
      n.y = 0;
    }
    const scale = 1 / Math.hypot(n.x, n.y);
    for (let i = 0; i <= sides; i++) {
      const a = 2 * Math.PI * i / sides;
      normals.setXYZ(i * profile.length + k, n.x * Math.sin(a) * scale, n.y * scale, n.x * Math.cos(a) * scale);
    }
  }
  return g.translate(x, 0, z);
}

function handle() {
  const { x, z } = CAFE_CUP.footprint;
  const { root, bend, low, high, inner, outer, halfWidth } = CAFE_HANDLE;
  const edge = 0.46;
  const contour = new THREE.Shape();
  contour.moveTo(-root, high + outer - edge);
  contour.lineTo(-bend, high + outer - edge);
  contour.absarc(-bend, high, outer - edge, Math.PI / 2, Math.PI, false);
  contour.absarc(-bend, low, outer - edge, Math.PI, Math.PI * 1.5, false);
  contour.lineTo(-root, low - outer + edge);
  contour.lineTo(-root, low - inner - edge);
  contour.absarc(-bend, low, inner + edge, Math.PI * 1.5, Math.PI, true);
  contour.absarc(-bend, high, inner + edge, Math.PI, Math.PI / 2, true);
  contour.lineTo(-root, high + inner + edge);
  contour.closePath();
  const g = new THREE.ExtrudeGeometry(contour, {
    curveSegments: 5, depth: 2 * (halfWidth - edge), bevelThickness: edge, bevelSize: edge, bevelSegments: 2,
  }).translate(x, 0, z - halfWidth + edge);
  // Extrusion splits normals at the edges. Keep those facets when joining it
  // to the indexed china.
  g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
  return g;
}

/** A compressed paper seam at the sealed end, two uneven, exposed edges at
 * the other. The torn strip lies beside it, still bearing the same ink. */
function paper(strip: boolean) {
  const { x, z, hx, hz, angle } = CAFE_PACKET.footprint;
  const rnd = random(414);
  const width = strip ? 7 : hx * 2;
  const columns = strip ? 3 : 10;
  const rows = 28;
  const g = new THREE.PlaneGeometry(width, hz * 2, columns, rows).rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let j = 0; j <= rows; j++) {
    const tear = rnd.range(-0.44, 0.44);
    const v = (2 * j / rows - 1) * hz;
    for (let i = 0; i <= columns; i++) {
      const k = j * (columns + 1) + i;
      const selvage = i === 0 || i === columns;
      const along = (Math.max(1, Math.min(columns - 1, i)) - 1) / (columns - 2);
      const torn = strip ? along === 1 : along === 0;
      const u = (along - 0.5) * width + (torn ? tear : 0);
      const height = 1 - (v / hz) ** 2;
      const fold = 0.06 * Math.sin(v * 0.81 + u * 0.3) + rnd.range(-0.045, 0.045);
      const y = strip ? 0.21 + fold : CAFE_PACKET.top.base + CAFE_PACKET.top.height * height + fold * (torn ? 2.2 : 1);
      pos.setXYZ(k, u, selvage ? 0.005 : y, v);
    }
  }
  g.computeVertexNormals();
  return strip ? g.rotateY(1.03).translate(x - 38, 0, z + 15) : g.rotateY(angle).translate(x, 0, z);
}

export function crockery() {
  const drops = CAFE_DROPS.map(({ x, z, r }) => {
    const h = Math.min(0.38, r * 0.45);
    const skin = lathe([[1, 0.025], [0.972, 0.38], [0.83, 0.72], [0.61, 0.89], [0.32, 0.98], [0, 1]], r > 1 ? 40 : 16);
    const p = skin.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const scale = 1 + 0.033 * Math.sin(3 * a + x) + 0.017 * Math.sin(5 * a);
      p.setXYZ(i, p.getX(i) * scale, p.getY(i), p.getZ(i) * scale);
    }
    return skin.scale(r, h, r).translate(x, 0, z);
  });
  const pieces = [dish(CAFE_CUP, 64), dish(CAFE_SAUCER, 64), handle(), paper(false), paper(true), ...drops];
  pieces.forEach((g, i) => {
    g.deleteAttribute("uv");
    g.setAttribute("finish", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(i), 1));
  });
  const merged = mergeGeometries(pieces);
  for (const g of pieces) g.dispose();
  return merged;
}

/** At fly scale the sugar breaks into small, tilted crystals. One set of
 * instances, including the contact shade at the foot of each crystal. */
export function sugar(material: THREE.ShaderMaterial) {
  const rnd = random(661);
  const counts = CAFE_SUGAR.map(({ r }) => Math.round(15 * r * r));
  const count = counts.reduce((a, b) => a + b, 0);
  const crystal = lathe([[0.58, -0.5], [0.6, 0.25], [0.42, 0.46], [0, 0.46]], 5).toNonIndexed();
  const p = crystal.attributes.position;
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, p.getX(i) + 0.12 * p.getZ(i), p.getY(i) + 0.15 * p.getX(i), p.getZ(i));
  }
  crystal.computeVertexNormals();
  const shade = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).toNonIndexed();
  const g = mergeGeometries([shade, crystal]);
  const base = new Uint8Array(g.attributes.position.count);
  base.fill(1, 0, shade.attributes.position.count);
  g.setAttribute("base", new THREE.BufferAttribute(base, 1));
  crystal.dispose();
  shade.dispose();
  const data = new Float32Array(count * 2);
  g.setAttribute("grain", new THREE.InstancedBufferAttribute(data, 2));
  const mesh = new THREE.InstancedMesh(g, material, count);
  const grain = new THREE.Object3D();
  let id = 0;
  for (let i = 0; i < CAFE_SUGAR.length; i++) {
    const { x, z, r } = CAFE_SUGAR[i];
    for (let j = 0; j < counts[i]; j++) {
      const a = rnd.range(0, 2 * Math.PI);
      const d = (r - 0.14) * Math.sqrt(rnd.next());
      const h = rnd.range(0.16, 0.32);
      grain.scale.set(rnd.range(0.18, 0.36), h, rnd.range(0.16, 0.3));
      grain.rotation.set(rnd.range(-0.38, 0.38), a * 5, rnd.range(-0.37, 0.37));
      grain.position.set(x + Math.cos(a) * d, h * 0.42, z + Math.sin(a) * d);
      grain.updateMatrix();
      mesh.setMatrixAt(id, grain.matrix);
      data[id * 2] = i;
      data[id * 2 + 1] = rnd.next();
      id++;
    }
  }
  mesh.computeBoundingSphere();
  return mesh;
}
