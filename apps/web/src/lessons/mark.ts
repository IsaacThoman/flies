// Where a lesson's sugar goes or its ball will swoop: a ring of dashes on the
// table just ahead of the fly's mouth, in the lesson's colour, breathing slowly
// so the eye finds it; the hand's own ring sits inside it when it follows. A
// hint drawn in the world where the action is (docs/design.md, "Look",
// Teaching) rather than words. One mesh, shown only during a lesson.

import * as THREE from "three";
import type { Vec3 } from "@fly/world";
import { canvas2d, canvasTexture } from "../scene/build.ts";

/** Across, mm: a little wider than the hand's ring, so the two nest, and well inside the fly's reach. */
const SIZE = 3;
const DASHES = 14;

function texture() {
  const { canvas, g } = canvas2d(128, 128);
  g.lineCap = "round";
  // A soft halo under the dashes, so they read on a light table and a dark one.
  g.strokeStyle = "rgba(255,255,255,0.55)";
  g.lineWidth = 13;
  g.beginPath();
  g.arc(64, 64, 50, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = "#ffffff";
  g.lineWidth = 7;
  for (let i = 0; i < DASHES; i++) {
    const a = (i / DASHES) * Math.PI * 2;
    g.beginPath();
    g.arc(64, 64, 50, a, a + (Math.PI * 2) / DASHES * 0.55);
    g.stroke();
  }
  return canvasTexture(canvas);
}

export class LessonMark {
  readonly mesh: THREE.Mesh;
  readonly #material: THREE.MeshBasicMaterial;
  #t = 0;
  #shown = 0;
  #wanted = false;
  #colour = "";

  constructor(scene: THREE.Object3D) {
    this.#material = new THREE.MeshBasicMaterial({ map: texture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2), this.#material);
    // Over the table, under the hand's own ring.
    this.mesh.renderOrder = 7;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** At `at` in `colour`, or gone (null). */
  show(at: Vec3 | null, colour: string) {
    this.#wanted = at !== null;
    if (!at) return;
    this.mesh.position.set(at.x, at.y + 0.04, at.z);
    if (colour === this.#colour) return;
    this.#colour = colour;
    this.#material.color.set(colour);
  }

  update(dt: number) {
    this.#shown += ((this.#wanted ? 1 : 0) - this.#shown) * Math.min(1, dt * 6);
    this.mesh.visible = this.#shown > 0.01;
    if (!this.mesh.visible) return;
    this.#t += dt;
    const breath = 1 + 0.08 * Math.sin(this.#t * 2.4);
    this.mesh.scale.set(breath, 1, breath);
    this.mesh.rotation.y = this.#t * 0.35;
    this.#material.opacity = this.#shown * (0.75 + 0.2 * Math.sin(this.#t * 2.4));
  }
}
