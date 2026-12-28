import * as THREE from "three";
import type { FlyNervesModel } from "@fly/fly";

// A nerve can pass through several joints. Keep a box for each piece so
// following a waving leg costs a handful of transforms, never a mesh scan.
type Piece = { joint: number; box: THREE.Box3 };
const matrix = new THREE.Matrix4();
const posed = new THREE.Box3();

export class StructureBounds {
  readonly part: number;
  readonly rest = new THREE.Box3();
  readonly span: number;
  readonly #pieces: Piece[] = [];
  readonly #box = new THREE.Box3();

  constructor(nerves: FlyNervesModel, part: number) {
    this.part = part;
    const { position, aJoint, aInfo } = nerves.geometry.attributes;
    const point = new THREE.Vector3();
    let piece: Piece | undefined;
    for (let i = 0; i < position.count; i++) {
      if (aInfo.getX(i) !== part) continue;
      const joint = aJoint.getX(i) * 12;
      if (piece?.joint !== joint) {
        piece = this.#pieces.find(p => p.joint === joint);
        if (!piece) this.#pieces.push(piece = { joint, box: new THREE.Box3() });
      }
      piece.box.expandByPoint(point.fromBufferAttribute(position, i));
    }
    this.rest.copy(this.#pose(nerves.rest));
    this.rest.getSize(point);
    this.span = Math.max(point.x, point.y, point.z);
  }

  #pose(joints: Float32Array) {
    this.#box.makeEmpty();
    for (let i = 0; i < this.#pieces.length; i++) {
      const { joint: j, box } = this.#pieces[i];
      matrix.set(
        joints[j], joints[j + 1], joints[j + 2], joints[j + 3],
        joints[j + 4], joints[j + 5], joints[j + 6], joints[j + 7],
        joints[j + 8], joints[j + 9], joints[j + 10], joints[j + 11],
        0, 0, 0, 1,
      );
      this.#box.union(posed.copy(box).applyMatrix4(matrix));
    }
    return this.#box;
  }

  centre(joints: Float32Array, out: THREE.Vector3) {
    return this.#pose(joints).getCenter(out);
  }
}
