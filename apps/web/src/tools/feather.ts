// The rigid plume belongs to the world. Only the player sees its barbs
// spring apart and the quill tuck into the frame at close range.

import * as THREE from "three";
import { FLY_HEIGHT, FLY_LENGTH, MOUTH_AHEAD, TOUCH_POINTS } from "@fly/body";
import type { Placed } from "@fly/body";
import { uiPreferences } from "@fly/ui";
import { canvas2d, canvasTexture, random } from "../scene/build.ts";
import { Barbs } from "./contact.ts";
import { FEATHER_BRUSH, FEATHER_REACH } from "./hands.ts";
import type { Hands } from "./hands.ts";

const LENGTH = 1.65;
// Keep the bend on just the last quarter of the vane in Barbs' local units.
const GRID_LENGTH = 7.5;

/** A pair of uneven, split vanes. The solid underpainting carries the
 * silhouette when the individual fibres are smaller than a world pixel. */
export function featherTexture() {
  const { canvas, g } = canvas2d(192, 512);
  const rnd = random(5);
  const vane = g.createLinearGradient(0, 105, 0, 508);
  vane.addColorStop(0, "#d2bca5");
  vane.addColorStop(0.28, "#8da3a6");
  vane.addColorStop(0.64, "#5c8193");
  vane.addColorStop(1, "#26465b");
  g.fillStyle = vane;
  g.beginPath();
  g.moveTo(99, 105);
  g.bezierCurveTo(75, 136, 37, 143, 19, 210);
  g.quadraticCurveTo(31, 194, 48, 188);
  g.bezierCurveTo(16, 222, 10, 257, 15, 298);
  g.quadraticCurveTo(23, 272, 50, 250);
  g.quadraticCurveTo(28, 281, 18, 318);
  g.quadraticCurveTo(26, 367, 47, 406);
  g.quadraticCurveTo(46, 390, 57, 375);
  g.quadraticCurveTo(52, 396, 57, 425);
  g.quadraticCurveTo(68, 465, 96, 509);
  g.bezierCurveTo(135, 465, 158, 407, 164, 349);
  g.quadraticCurveTo(149, 326, 119, 309);
  g.quadraticCurveTo(145, 317, 167, 335);
  g.bezierCurveTo(178, 280, 164, 230, 150, 207);
  g.quadraticCurveTo(145, 197, 120, 179);
  g.quadraticCurveTo(138, 185, 149, 188);
  g.quadraticCurveTo(133, 143, 99, 105);
  g.fill();

  // The far vane turns away from the light along the curved shaft.
  g.globalCompositeOperation = "source-atop";
  g.fillStyle = "rgba(29, 49, 61, 0.34)";
  g.beginPath();
  g.moveTo(122, 8);
  g.quadraticCurveTo(59, 258, 96, 508);
  g.lineTo(0, 508);
  g.lineTo(0, 8);
  g.fill();
  g.lineCap = "round";
  for (const side of [-1, 1]) {
    for (let y = 97; y < 495; y += rnd.range(3, 10)) {
      const t = (y - 8) / 500;
      const x = 122 - 126 * t + 100 * t * t;
      const reach = side * rnd.range(90, 120);
      g.strokeStyle = rnd.next() < 0.4 ? "rgba(28, 40, 60, 0.19)" : "rgba(255, 249, 220, 0.24)";
      g.lineWidth = rnd.range(0.9, 3.4);
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + reach * 0.75, y + rnd.range(24, 45), x + reach, y + 130);
      g.stroke();
    }
  }

  // A few free wisps at the downy end, swept towards the tip.
  g.globalCompositeOperation = "source-over";
  for (const side of [-1, 1]) {
    for (let i = 0; i < 14; i++) {
      const y = rnd.range(82, 151);
      const end = 95 + side * rnd.range(45, 82);
      g.strokeStyle = i % 3 ? "rgba(110, 113, 111, 0.8)" : "rgba(248, 227, 193, 0.86)";
      g.lineWidth = rnd.range(1.5, 4.4);
      g.beginPath();
      g.moveTo(100, y);
      g.bezierCurveTo(100 + 24 * side, y + 43, end, y + 16, end + side * 7, y + rnd.range(53, 111));
      g.stroke();
    }
  }

  // Both edges taper almost to nothing at the point that touches.
  for (const inset of [0, 4]) {
    g.fillStyle = inset ? "#fff0cf" : "#544d48";
    g.beginPath();
    g.moveTo(111 + inset, 8);
    g.quadraticCurveTo(122, 1, 133 - inset, 8);
    g.quadraticCurveTo(68 - inset, 258 - 2 * inset, 96 - inset, 508 - 6 * inset);
    g.quadraticCurveTo(50 + inset, 258 - 2 * inset, 111 + inset, 8);
    g.fill();
  }
  return canvasTexture(canvas);
}

/** Hands.touch aims from above. Its pointer can be well past the face
 * when following, so put the plume on the nearest bristles, like press(). */
function onBristles(out: THREE.Vector3, body: Placed, x: number, z: number) {
  const o = body.position, s = Math.sin(body.yaw), c = Math.cos(body.yaw);
  const dx = (x - o.x) / FLY_LENGTH, dz = (z - o.z) / FLY_LENGTH;
  const ahead = dx * s + dz * c, left = dx * c - dz * s;
  const points = TOUCH_POINTS.standing;
  let nearest = points[0], best = Infinity;
  for (let i = 0; i < points.length; i++) {
    const q = points[i];
    const a = q.ahead - ahead, l = q.left - left, h = q.up - FLY_HEIGHT / FLY_LENGTH;
    const d = a * a + l * l + h * h;
    if (d < best) {
      best = d;
      nearest = q;
    }
  }
  // Between a mirrored pair, don't flick from one side to the other.
  const side = Math.sign(left) * Math.min(Math.abs(left), Math.abs(nearest.left));
  out.set(
    o.x + (s * nearest.ahead + c * side) * FLY_LENGTH,
    o.y + nearest.up * FLY_LENGTH,
    o.z + (c * nearest.ahead - s * side) * FLY_LENGTH,
  );
}

/** Whether the plume points at the fly, in which case it replaces the ground target. */
function tipAt(out: THREE.Vector3, hands: Hands, body?: Placed) {
  const p = hands.pointer;
  // The body can already have stepped past the reach boundary in response
  // to this frame's touch. Honour the actual pressure until it lets go.
  const near = body && (hands.stroke > 0 || hands.following ||
    (body.onFeet && out.copy(body.position).distanceToSquared(p) < FEATHER_REACH ** 2));
  if (!near) {
    out.set(p.x, p.y + (hands.stroke ? FLY_HEIGHT : 0.32), p.z);
    return false;
  }
  // A press catches up to the mouth immediately, even if the fly has
  // outrun the trailing pointer. Preview that aim while the hand is up.
  if (hands.following && !hands.stroke) {
    const o = body.position;
    out.set(o.x + Math.sin(body.yaw) * MOUTH_AHEAD * FLY_LENGTH, o.y + FLY_HEIGHT + 0.06, o.z + Math.cos(body.yaw) * MOUTH_AHEAD * FLY_LENGTH);
  } else {
    onBristles(out, body, p.x, p.z);
    if (!hands.stroke) out.y += 0.17;
  }
  return true;
}

export class Feather {
  readonly seen: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  readonly barbs: Barbs;
  readonly #point = new THREE.Vector3();
  readonly #right = new THREE.Vector3();
  readonly #view = new THREE.Vector3();
  readonly #tipVertex: number;

  constructor(map: THREE.Texture) {
    const geometry = new THREE.PlaneGeometry(LENGTH * 0.38, LENGTH).translate(0, LENGTH / 2, 0);
    const material = new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.05, roughness: 0.94, envMapIntensity: 0.3, side: THREE.DoubleSide, depthWrite: false });
    material.forceSinglePass = true;
    this.seen = new THREE.Mesh(geometry, material);
    this.seen.renderOrder = 6;
    this.seen.visible = false;
    this.barbs = new Barbs(GRID_LENGTH, this.seen);
    const grid = this.barbs.mesh.geometry as THREE.PlaneGeometry;
    this.#tipVertex = grid.attributes.position.count - 1 - grid.parameters.widthSegments / 2;
  }

  update(hands: Hands, camera: THREE.Camera, time: number, dt: number, opacity: number, body?: Placed) {
    const feather = this.seen, barbs = this.barbs.mesh;
    barbs.visible = feather.visible = opacity > 0 && hands.current.id === "feather";
    if (!feather.visible) return false;
    const tip = this.#point;
    const onFly = tipAt(tip, hands, body);
    const right = this.#right.setFromMatrixColumn(camera.matrixWorld, 0);
    const sweep = hands.stroking ? Math.sin(time * 14) : 0;
    // Grip it on the same side even as the fly turns beneath the hand.
    const angle = -0.88;
    feather.position.copy(tip).addScaledVector(right, sweep * FEATHER_BRUSH);
    feather.quaternion.copy(camera.quaternion);
    feather.rotateX(-0.3);
    feather.rotateZ(angle + sweep * 0.2);
    feather.material.opacity = opacity;

    const reduced = uiPreferences.reduceMotion;
    if (hands.stroking && hands.stroke && body && !reduced) {
      // At the edge of an eye or wing, the tool sweeps past the bristles
      // but its pliable tip stays against the last ones it can reach.
      const end = Math.sign(sweep) * FEATHER_BRUSH;
      onBristles(barbs.position, body, tip.x + right.x * end, tip.z + right.z * end);
      barbs.position.lerp(tip, 1 - Math.abs(sweep));
    } else barbs.position.copy(reduced ? tip : feather.position);

    // Tuck the quill upright near a side and lower it near the top. Work
    // in the tip's plane, including the off-centre projection on phones.
    // The eye camera keeps the full plume and brush even in Reduce Motion.
    const view = this.#view.copy(barbs.position).applyMatrix4(camera.matrixWorldInverse);
    const m = camera.projectionMatrix.elements;
    const w = -view.z / m[0], h = -view.z / m[5];
    const span = Math.max(0, Math.min(LENGTH, 0.47 * Math.min(w, h)));
    const top = h * (1 + m[9]) - view.y;
    const side = w * (1 + m[8]) - view.x;
    const room = THREE.MathUtils.smoothstep(side, span * 0.12, span * 1.1);
    const lean = angle - 0.42 * (1 - THREE.MathUtils.smoothstep(top, 0, span));
    const tilt = Math.max(-1.3, lean + (reduced ? 0 : sweep * 0.2)) * room;
    const length = Math.min(span, Math.max(0, top / (Math.cos(tilt) + 0.12)));
    barbs.quaternion.copy(camera.quaternion);
    barbs.rotateX(-0.3);
    barbs.rotateZ(tilt);
    barbs.scale.setScalar(length / GRID_LENGTH);
    this.barbs.flex(hands.stroke, !reduced && hands.stroking ? Math.cos(time * 14) : 0, dt);
    if (onFly) {
      // Pin the bent point to the bristles. Otherwise the spring itself
      // can lift the tip or push it through an eye by a tenth of a mm.
      const bend = this.#view.fromBufferAttribute(barbs.geometry.attributes.position, this.#tipVertex);
      barbs.position.addScaledVector(bend.applyQuaternion(barbs.quaternion), -barbs.scale.x);
    }
    return onFly;
  }
}
