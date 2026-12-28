// Run in V8's interpreter by grains.test.ts. Sample the moving grains and
// bites together so a quiet pile cannot make the test pass trivially.
import { Session } from "node:inspector/promises";
import { Pantry, World, createGrainPoint, grainHeightAt, nearestGrain, scatterGrains } from "../src/index.ts";

const world = new World({ floor: { kind: "circle", r: 10 }, solids: [], patches: [], start: { x: 0, z: 0, yaw: 0 }, ceiling: 50 });
const pantry = new Pantry(world);
const food = pantry.drop("sugar", 0, 0);
const point = createGrainPoint();
function run(n: number) {
  for (let i = 0; i < n; i++) {
    scatterGrains(pantry.foods, world, food, i % 2 ? 1 : -1, 0, 2, 0.5);
    pantry.update(1 / 60);
    nearestGrain(food, 0, 0, point);
    grainHeightAt(pantry, point.x, point.z, 0);
    pantry.touching(point.x, 0, point.z, 0.3);
    pantry.eat(food, 0.25, 1 / 60, point.x, point.z);
  }
}
run(100);

type Node = { id: number; callFrame: { functionName: string; url: string }; children: Node[] };
/** What HeapProfiler.stopSampling returns (Node's types leave out the samples). */
type Profile = { head: Node; samples: { size: number; nodeId: number }[] };
const session = new Session();
session.connect();
const SOURCE = new URL("../src/", import.meta.url).href;
/** Samples allocations while `fn` runs, keeping those made inside the world's source (or by builtins it called). */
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
for (const { size, where } of await sample(() => run(80), true)) {
  const seen = (sizes[size] ??= []);
  if (!seen.includes(where)) seen.push(where);
}
session.disconnect();
console.log(JSON.stringify({ numberSize, sizes }));
