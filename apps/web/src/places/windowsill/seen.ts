// What the fly's eyes see of the kitchen: the big shapes only, in one plain
// mesh on the eyes' layer. The eyes render the world six times at 16 or 32
// pixels, so the kitchen's detail (and the draws and triangles it costs) is
// left out, but its walls, the window's frame against the bright sky outside,
// and the things on the sill are all there, lit as the scene is.

import * as THREE from "three";
import { ALARM_CLOCK, BANANA_SLICE, PEACH_PLATE, ROSETTE, SILL, SILL_PEACH, SUCCULENT_POT, WINDOW } from "@fly/world";
import { EYE_LAYER } from "../../eyes/eyes.ts";
import { Batch, paint } from "../../scene/build.ts";
import { FRAME_HEAD, sunlit } from "./light.ts";
import type { Sunlight } from "./light.ts";
import { ROOM } from "./room.ts";

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

export function buildSeen(sunlight: Sunlight, colors: { sill: string; frame: string; wall: string }) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, envMapIntensity: 0.3, side: THREE.DoubleSide });
  sunlit(material, sunlight, "seen", { lamp: true });
  const batch = new Batch();
  const add = (g: THREE.BufferGeometry, c: THREE.ColorRepresentation) => batch.add(material, paint(g, c));
  const { rail, jamb, mullion, bar, transom, glass, wall, head } = WINDOW;
  const back = glass - 40;

  // The sill, the window's frame and the wall it is set in.
  add(box(-SILL.hx, SILL.hx, -34, 0, glass, SILL.hz), colors.sill);
  add(box(-SILL.hx, SILL.hx, 0, rail.top, back, glass + rail.depth), colors.frame);
  add(box(-SILL.hx, -SILL.hx + jamb.width, rail.top, head, back, glass + jamb.depth), colors.frame);
  add(box(SILL.hx - jamb.width, SILL.hx, rail.top, head, back, glass + jamb.depth), colors.frame);
  add(box(-SILL.hx, SILL.hx, FRAME_HEAD, head, back, glass + jamb.depth), colors.frame);
  add(box(-mullion.half, mullion.half, rail.top, FRAME_HEAD, back, glass + mullion.depth), colors.frame);
  for (const x of bar.at) add(box(x - bar.half, x + bar.half, rail.top, FRAME_HEAD, glass - 12, glass + bar.depth), colors.frame);
  add(box(-SILL.hx, SILL.hx, transom.y - transom.half, transom.y + transom.half, glass - 12, glass + bar.depth), colors.frame);
  for (const side of [-1, 1]) {
    add(box(side < 0 ? -SILL.hx - 400 : SILL.hx, side < 0 ? -SILL.hx : SILL.hx + 400, -40, head + 400, -420, wall), colors.wall);
    add(box(side < 0 ? -ROOM.side : SILL.hx + 400, side < 0 ? -SILL.hx - 400 : ROOM.side, ROOM.floor, ROOM.ceiling, wall - 20, wall), colors.wall);
  }
  add(box(-SILL.hx, SILL.hx, head, ROOM.ceiling, -420, wall), colors.wall);
  add(box(-SILL.hx, SILL.hx, ROOM.floor, -34, wall - 20, wall), "#ece8de");

  // The kitchen behind: worktop and cupboards, floor, ceiling, walls.
  add(box(-ROOM.side, ROOM.side, ROOM.floor, ROOM.worktop, wall, wall + 620), "#9cb4a6");
  add(box(-ROOM.side, ROOM.side, ROOM.floor - 10, ROOM.floor, wall, ROOM.far), "#b0583a");
  add(box(-ROOM.side, ROOM.side, ROOM.ceiling, ROOM.ceiling + 10, wall, ROOM.far), "#f6efe2");
  add(box(-ROOM.side - 10, -ROOM.side, ROOM.floor, ROOM.ceiling, wall, ROOM.far), "#f1e2c4");
  add(box(ROOM.side, ROOM.side + 10, ROOM.floor, ROOM.ceiling, wall, ROOM.far), "#f1e2c4");
  add(box(-ROOM.side, ROOM.side, ROOM.floor, ROOM.ceiling, ROOM.far, ROOM.far + 10), "#e8d9bc");

  const pot = SUCCULENT_POT;
  const clay = "#c97754";
  add(new THREE.CylinderGeometry(pot.r, pot.r, pot.shoulder, 14).translate(pot.x, pot.shoulder / 2, pot.z), clay);
  add(new THREE.CylinderGeometry(pot.lip, pot.lip, pot.rim - pot.shoulder, 14).translate(pot.x, (pot.shoulder + pot.rim) / 2, pot.z), clay);
  add(new THREE.CylinderGeometry(pot.saucer, pot.saucer - 2, 6, 14).translate(pot.x, 3, pot.z), clay);
  for (const { layers, angle, lift, width, length } of ROSETTE) {
    const { footprint: f, bottom } = layers[Math.floor(layers.length / 2)];
    add(new THREE.IcosahedronGeometry(1, 0).scale(0.5 * Math.hypot(length, lift), width * 0.65, width).rotateZ(Math.atan2(lift, length)).rotateY(angle).translate(f.x, bottom, f.z), "#649784");
  }
  const { x, y, z, r, depth, bezel, bells, feet } = ALARM_CLOCK;
  add(new THREE.CylinderGeometry(r, r, depth + bezel, 18).rotateX(Math.PI / 2).translate(x, y, z + bezel / 2), "#bd392d");
  add(new THREE.CircleGeometry(r - 8, 18).translate(x, y, z + depth / 2 + bezel + 0.1), "#f5eedb");
  for (const side of [-1, 1]) {
    add(new THREE.SphereGeometry(bells.r, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2).translate(x + side * bells.x, bells.base, z), "#bd392d");
    add(new THREE.CylinderGeometry(feet.r, feet.r, y * 0.5, 6).translate(x + side * feet.x, y * 0.25, z), "#ae8853");
  }
  const p = SILL_PEACH;
  add(new THREE.CylinderGeometry(PEACH_PLATE.r, PEACH_PLATE.r - 4, PEACH_PLATE.rim, 18).translate(PEACH_PLATE.x, PEACH_PLATE.rim / 2, PEACH_PLATE.z), "#f4f0e8");
  add(new THREE.SphereGeometry(1, 14, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(p.rx, p.cut - PEACH_PLATE.well, p.rz).rotateY(p.angle).translate(p.x, p.cut, p.z), "#ed7740");
  add(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2).scale(p.rx, 1, p.rz).rotateY(p.angle).translate(p.x, p.cut, p.z), "#ffbb53");
  add(new THREE.IcosahedronGeometry(1, 0).scale(8, 6, 12).rotateY(p.angle).translate(p.x, p.cut, p.z), "#9d4c26");
  add(new THREE.IcosahedronGeometry(1, 0).scale(BANANA_SLICE.rx, 4, BANANA_SLICE.rz).translate(BANANA_SLICE.x, PEACH_PLATE.well, BANANA_SLICE.z), "#f4d48a");

  const holder = new THREE.Group();
  const [mesh] = batch.build(holder);
  mesh.removeFromParent();
  mesh.layers.set(EYE_LAYER);
  return { mesh, material };
}
