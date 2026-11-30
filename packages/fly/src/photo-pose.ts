import * as THREE from "three";
import { ABDOMEN, J, PIVOT } from "./anatomy.ts";
import type { FlyRig } from "./rig.ts";

type JointBox = { joint: number; box: THREE.Box3 };

/** The shaders pose each vertex with a single joint. Bounding each joint in
 * its own space gives a tight envelope without skinning the mesh on the CPU. */
export function jointBoxes(geometry: THREE.BufferGeometry): JointBox[] {
  const positions = geometry.getAttribute("position");
  const joints = geometry.getAttribute("aJoint");
  const boxes = new Map<number, THREE.Box3>();
  const vertex = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    const joint = joints.getX(i);
    let box = boxes.get(joint);
    if (!box) boxes.set(joint, box = new THREE.Box3());
    box.expandByPoint(vertex.fromBufferAttribute(positions, i));
  }
  return Array.from(boxes, ([joint, box]) => ({ joint, box }));
}

export function photoPose(object: THREE.Object3D, rig: FlyRig, body: JointBox[], wings: JointBox[]) {
  object.updateWorldMatrix(true, false);
  const matrix = object.matrixWorld;
  const bounds: THREE.Vector3[] = [];
  const pose = (p: THREE.Vector3, frames: Float32Array, joint: number, direction = false) => {
    const { x, y, z } = p;
    const i = joint * 12;
    p.set(
      x * frames[i] + y * frames[i + 1] + z * frames[i + 2] + (direction ? 0 : frames[i + 3]),
      x * frames[i + 4] + y * frames[i + 5] + z * frames[i + 6] + (direction ? 0 : frames[i + 7]),
      x * frames[i + 8] + y * frames[i + 9] + z * frames[i + 10] + (direction ? 0 : frames[i + 11]),
    );
    return direction ? p.transformDirection(matrix) : p.applyMatrix4(matrix);
  };
  const corners = ({ joint, box: { min, max } }: JointBox, frames: Float32Array) => {
    for (let i = 0; i < 8; i++) {
      bounds.push(pose(new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z), frames, joint));
    }
  };
  for (const box of body) corners(box, rig.joints);
  for (const box of wings) {
    if (rig.wingAlpha[box.joint] >= 0.004 || rig.wingHaze >= 0.004) corners(box, rig.wings);
  }
  const point = new Float64Array(3);
  rig.anchorLocal("head", point);
  const head = new THREE.Vector3(point[0], point[1], point[2]).applyMatrix4(matrix);
  rig.anchorLocal("back", point);
  const back = new THREE.Vector3(point[0], point[1], point[2]).applyMatrix4(matrix);
  const abdomen = pose(new THREE.Vector3(...ABDOMEN.centre).sub(new THREE.Vector3(...PIVOT.abdomen)), rig.joints, J.abdomen);
  return { bounds, head, forward: pose(new THREE.Vector3(0, 0, 1), rig.joints, J.head, true), samples: [head, back, abdomen] };
}
