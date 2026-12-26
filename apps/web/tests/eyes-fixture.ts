import * as THREE from "three";
import type { EyeMap } from "@fly/brain";
import { standInEyes } from "@fly/body";
import { createFly } from "@fly/fly";
import { TV_FRAME } from "../src/display.ts";
import { EyesView } from "../src/eyes/inset.ts";
import { blankCanvas } from "./canvas.ts";

/** Pose a real fly in the rear shot, with the two light arrays easy to tell apart. */
export function eyesFixture(input?: EyeMap) {
  const canvas = blankCanvas();
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => ({ getContext: () => canvas }) } });
  const fly = createFly();
  const dispose = () => {
    fly.dispose();
    if (original) Object.defineProperty(globalThis, "document", original);
    else Reflect.deleteProperty(globalThis, "document");
  };
  const camera = new THREE.PerspectiveCamera(32, TV_FRAME.aspect, 0.1, 100);
  camera.position.set(0, 0.5, -2);
  camera.lookAt(0, 0.35, 0);
  camera.updateMatrixWorld();
  const map = input ?? standInEyes();
  const light = { left: new Float32Array(map.left.directions.length / 3).fill(0.25), right: new Float32Array(map.right.directions.length / 3).fill(0.75) };
  const eyes = { map, light: light as typeof light | null, inUse: !!input, updates: 1 };
  const view = new EyesView(eyes, fly);
  view.layout(TV_FRAME, 352, { width: 1280, height: 720 });
  const maps = view.mesh.children[0] as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  return { camera, eyes, light, fly, view, maps, canvas, dispose };
}
