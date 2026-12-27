// The star of sepals and each achene follow the same dome a fly walks on.
// Projecting their dimples onto the skin once keeps them in register without
// having to find a hundred nearest seeds for every pixel of every eye.
import * as THREE from "three";
import { PATCHES, SOLIDS, topHeight, topNormal } from "@fly/world";
import { canvas2d, canvasTexture, freeze, paint, random } from "../../scene/build.ts";

const berry = SOLIDS.find(s => s.name === "strawberry")!;
if (berry.footprint.kind !== "ellipse") throw new Error("The strawberry lies along its long axis");
const f = berry.footprint;
const c = Math.cos(f.angle), s = Math.sin(f.angle);
const cx = f.x + s * f.rz * 0.46, cz = f.z + c * f.rz * 0.46;
const bruise = PATCHES.find(p => p.name === "strawberry juice" && p.x === f.x && p.z === f.z)!;
export const BERRY = { x: f.x, z: f.z, span: f.rz * 2, bruise: bruise.r, cx, cz };

/** The green calyx drapes over one shoulder. Even its creased edges and
 * curled tips stay within a fraction of a millimetre of the walking surface. */
export function calyx(shade?: CanvasRenderingContext2D) {
  const positions: number[] = [], along: number[] = [], across: number[] = [], colors: number[] = [], indices: number[] = [];
  const base = new THREE.Color("#344324"), olive = new THREE.Color("#7e9136"), tip = new THREE.Color("#a8aa53"), colour = new THREE.Color();
  const rnd = random(71);
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * 2 * i / 9 + rnd.range(-0.11, 0.11);
    const length = rnd.range(10, 14.1) * (i % 2 ? 0.83 : 1);
    const width = rnd.range(1.55, 2.49);
    const bend = rnd.range(-0.24, 0.24);
    const dx = Math.cos(a), dz = Math.sin(a);
    const start = positions.length;
    for (let j = 0; j <= 12; j++) {
      const t = j / 12;
      const half = width * (0.18 * (1 - t) + Math.pow(Math.sin(Math.PI * t), 0.78) * (1.13 - 0.4 * t));
      for (let k = 0; k < 5; k++) {
        const v = (k - 2) / 2;
        const cross = v * half * (j % 2 ? 1 : 0.9) + length * t * t * bend;
        const x = cx + t * dx * length + dz * cross;
        const z = cz + t * dz * length - dx * cross;
        const lift = 0.085 + (1 - v * v) * 0.23 + 0.06 * (1 - t) + 0.14 * t ** 4;
        positions.push(x, topHeight(berry, x, z) + lift, z);
        colour.copy(base).lerp(olive, t * 0.67 + 0.23 * Math.abs(v)).lerp(tip, t ** 4 * 0.78);
        colors.push(colour.r, colour.g, colour.b);
        along.push(t);
        across.push(v);
        if (j && k) {
          const n = along.length - 1;
          indices.push(n - 6, n - 1, n, n - 6, n, n - 5);
        }
      }
    }
    if (shade) {
      // A soft contact along each edge, in the green channel of the
      // same little map that holds the seed pits.
      shade.beginPath();
      for (let j = 0; j < 26; j++) {
        const index = start + (j <= 12 ? j * 5 : (25 - j) * 5 + 4) * 3;
        shade.lineTo(positions[index] - f.x, positions[index + 2] - f.z);
      }
      shade.closePath();
      shade.strokeStyle = "rgba(0,255,0,0.34)";
      shade.lineWidth = 0.9;
      shade.stroke();
      shade.lineWidth = 0.43;
      shade.stroke();
      shade.fillStyle = "#00ff00";
      shade.fill();
    }
  }
  // The little torn end of the stem, lifted just clear of the sepals.
  const centre = along.length;
  for (let i = 0; i <= 12; i++) {
    const a = (i - 1) * Math.PI / 6;
    const radius = i === 0 ? 0 : rnd.range(0.89, 1.19);
    const x = cx + radius * Math.cos(a), z = cz - radius * Math.sin(a);
    positions.push(x, topHeight(berry, x, z) + (i === 0 ? 0.49 : 0.41), z);
    colour.set(i === 0 ? "#e6c472" : i % 3 ? "#878343" : "#a38441");
    colors.push(colour.r, colour.g, colour.b);
    along.push(-1);
    across.push(0);
    if (i) indices.push(centre, centre + i, centre + (i % 12) + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(indices);
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute("aAlong", new THREE.Float32BufferAttribute(along, 1));
  g.setAttribute("aAcross", new THREE.Float32BufferAttribute(across, 1));
  g.computeVertexNormals();
  const out = g.toNonIndexed();
  g.dispose();
  return out;
}

/** A golden-angle spiral spreads the seeds out. More fit down the steep
 * sides than on a flat disc. Turn each little teardrop away from the stem. */
export function achenes(material: THREE.MeshStandardMaterial) {
  const size = 384;
  const { canvas, g } = canvas2d(size, size);
  g.fillStyle = "#000";
  g.fillRect(0, 0, size, size);
  const pit = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  pit.addColorStop(0, "#f00");
  pit.addColorStop(0.32, "#df0000");
  pit.addColorStop(0.72, "#340000");
  pit.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = pit;
  g.translate(size / 2, size / 2);
  g.scale(size / BERRY.span, size / BERRY.span);
  const kernel = new THREE.SphereGeometry(1, 7, 2, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = kernel.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const taper = 1 - p.getZ(i) * 0.43;
    p.setXYZ(i, p.getX(i) * taper, p.getY(i) * taper, p.getZ(i));
  }
  kernel.computeVertexNormals();
  const count = 143;
  const seeds = new THREE.InstancedMesh(paint(kernel, v => v.y < 0.2 ? "#9a5222" : v.z > 0.1 ? "#dca348" : "#edc774"), material, count);
  const rnd = random(907);
  const n = new THREE.Vector3(), tangent = new THREE.Vector3(), cross = new THREE.Vector3();
  const m = new THREE.Matrix4(), scale = new THREE.Vector3();
  let used = 0;
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + rnd.range(-0.031, 0.031);
    const t = Math.sqrt((i + 0.5) / count);
    const r = t * (1.17 - 0.21 * t);
    const u = Math.cos(a) * f.rx * r, v = Math.sin(a) * f.rz * r;
    const x = f.x + c * u + s * v, z = f.z - s * u + c * v;
    if (Math.hypot(x - cx, z - cz) < 6.2 || Math.hypot(u, v) < bruise.r) continue;
    const y = topHeight(berry, x, z);
    topNormal(berry, x, z, n);
    tangent.set(x - cx, 0, z - cz);
    tangent.y = -tangent.dot(n) / n.y;
    tangent.normalize().applyAxisAngle(n, rnd.range(-0.21, 0.21));
    cross.crossVectors(n, tangent);
    const k = rnd.range(0.8, 1.17);
    m.makeBasis(cross, n, tangent).scale(scale.set(0.36 * k, 0.17, 0.68 * k)).setPosition(x, y - 0.03, z);
    seeds.setMatrixAt(used++, m);
    g.save();
    g.transform(cross.x, cross.z, tangent.x, tangent.z, x - f.x, z - f.z);
    g.scale(1.16 * k, 1.57 * k);
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
  seeds.count = used;
  seeds.computeBoundingSphere();
  freeze(seeds);
  return { seeds, leaves: calyx(g), dimples: canvasTexture(canvas, { srgb: false }) };
}
