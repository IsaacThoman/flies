// Run by model.test.ts in a child process with V8's compilers turned off:
// times the update in the interpreter and samples what it allocates. Prints
// JSON: microseconds per update, the size of a boxed number, and every
// allocation size seen with the functions that made it.

import { Session } from "node:inspector/promises";
import { RESTING_POSE } from "@fly/contracts";
import type { FlyPose } from "@fly/contracts";
import { createFly } from "../src/index.ts";

const poses: FlyPose[] = [
  { speed: 3, turn: 1, footHeight: [0.1, -0.1, 0, 0, 0, 0] }, { groom: 1 }, { feed: 1, wings: 0.5 }, { bitter: 1 },
  { airborne: true, wings: 1, pitch: 0.4, roll: 0.3, flightSpeed: 300 }, { crouch: 1, speed: -1 },
  { sleep: 1 }, { probing: 1, footHeight: new Float32Array([0.12, -0.12, 0, 0.04, -0.03, 0]) },
  { windLeft: -1, windAhead: 0.5, touchHeadPitch: 0.5, touchHeadYaw: -1, touchBack: 1, touchRear: 1, odorLeft: 1 },
].map((p) => ({ ...RESTING_POSE, ...p }));
const fly = createFly();
// The X-ray on, off and on again on the way: turning it changes the body's material, which mustn't allocate either.
const xrays = [0, 0.4, 1, 1, 0];
const run = (n: number) => {
  for (let i = 0; i < n; i++) {
    fly.nerves.xray = xrays[Math.floor(i / 70) % xrays.length];
    fly.update(poses[Math.floor(i / 40) % poses.length], 1 / 60);
  }
};

run(1500);
const start = performance.now();
run(1500);
const micros = ((performance.now() - start) / 1500) * 1000;

type Node = { id: number; callFrame: { functionName: string; url: string }; children: Node[] };
/** What HeapProfiler.stopSampling returns (Node's types leave out the samples). */
type Profile = { head: Node; samples: { size: number; nodeId: number }[] };
const session = new Session();
session.connect();
const SOURCE = new URL("../src/", import.meta.url).href;
/** Samples allocations while `fn` runs, keeping those made inside the model's source (or by builtins it called). */
const sample = async (fn: () => void, inside: boolean) => {
  await session.post("HeapProfiler.startSampling", { samplingInterval: 16, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  fn();
  const { profile } = (await session.post("HeapProfiler.stopSampling")) as unknown as { profile: Profile };
  const names = new Map<number, string>(), ours = new Set<number>();
  const walk = (n: Node, under: boolean) => {
    const here = under || n.callFrame.url.startsWith(SOURCE);
    names.set(n.id, n.callFrame.functionName || "(anonymous)");
    if (here) ours.add(n.id);
    for (const child of n.children) walk(child, here);
  };
  walk(profile.head, false);
  return profile.samples.filter((s) => !inside || ours.has(s.nodeId)).map((s) => ({ size: s.size, where: names.get(s.nodeId)! }));
};

// What a boxed number costs here: a loop that allocates nothing else.
const boxes = new Float64Array(1);
const numbers = await sample(() => {
  let x = 0.5;
  for (let i = 0; i < 20000; i++) x = boxes[0] = x * 1.0001 + 0.1;
}, false);
const counts = new Map<number, number>();
for (const { size } of numbers) counts.set(size, (counts.get(size) ?? 0) + 1);
const numberSize = [...counts].sort((a, b) => b[1] - a[1])[0][0];

const sizes: Record<string, string[]> = {};
for (const { size, where } of await sample(() => {
  run(600);
  // Include enough uninterrupted rest for a scissor even at its longest interval.
  for (let i = 0; i < 240; i++) fly.update(RESTING_POSE, 1 / 15);
}, true)) {
  const seen = (sizes[size] ??= []);
  if (!seen.includes(where)) seen.push(where);
}
session.disconnect();
console.log(JSON.stringify({ micros, numberSize, sizes }));
