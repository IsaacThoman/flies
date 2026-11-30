import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { MushroomBody } from "../../../packages/brain/src/learning.ts";
import { DEFAULT_CONNECTOME_PATH, readConnectomeFile } from "../../../packages/brain/src/node.ts";
import { smellLinks, smellMemoryMap } from "../src/smell-memory-map.ts";
import { readMemory } from "../src/smell-memory.ts";
import type { SmellMemoryMap } from "../src/smell-memory.ts";

const map: SmellMemoryMap = {
  layoutHash: 0x96f9a21f,
  edgeCount: 6,
  smells: [
    { smell: "banana", kcs: 3, sweet: Uint16Array.of(0, 3), fright: Uint16Array.of(1, 4) },
    { smell: "soda", kcs: 1, sweet: Uint16Array.of(5), fright: new Uint16Array(0) },
  ],
};

function payload(kind: 0, entries: readonly (readonly [number, number])[]): Uint8Array;
function payload(kind: 1, entries: readonly number[]): Uint8Array;
function payload(kind: 0 | 1, entries: readonly (number | readonly [number, number])[]) {
  const bytes = new Uint8Array(24 + entries.length * (kind ? 1 : 5));
  bytes.set([0x46, 0x4c, 0x59, 0x4d]);
  const view = new DataView(bytes.buffer);
  view.setUint32(4, 1, true);
  view.setUint32(8, map.layoutHash, true);
  view.setUint32(12, map.edgeCount, true);
  view.setUint32(16, kind, true);
  view.setUint32(20, entries.length, true);
  for (const [i, entry] of entries.entries()) {
    if (typeof entry === "number") bytes[24 + i] = entry;
    else {
      view.setUint32(24 + 5 * i, entry[0], true);
      bytes[28 + 5 * i] = entry[1];
    }
  }
  return bytes;
}

test("sparse and dense FLYM give the same mean weakening per smell and group", () => {
  const expected = [
    { smell: "banana", kcs: 3, sweet: 0.5, fright: 171 / 510, edges: { sweet: 2, fright: 2 } },
    { smell: "soda", kcs: 1, sweet: 1, fright: null, edges: { sweet: 1, fright: 0 } },
  ];
  const sparse = payload(0, [[1, 84], [2, 3], [3, 0], [5, 0]]);
  const dense = payload(1, [255, 84, 3, 0, 255, 0]);
  const padded = new Uint8Array(dense.length + 13);
  padded.set(dense, 5);
  assert.deepEqual(readMemory(sparse, map), expected);
  assert.deepEqual(readMemory(padded.subarray(5, 5 + dense.length), map), expected);
});

test("a naive export gives zero for mapped groups and no value for an empty group", () => {
  assert.deepEqual(readMemory(payload(0, []), map), [
    { smell: "banana", kcs: 3, sweet: 0, fright: 0, edges: { sweet: 2, fright: 2 } },
    { smell: "soda", kcs: 1, sweet: 0, fright: null, edges: { sweet: 1, fright: 0 } },
  ]);
});

test("memory cards link only encountered smells that share most of a measured group's edges", () => {
  const linked: SmellMemoryMap = {
    ...map,
    smells: [
      ...map.smells,
      { smell: "fruit", kcs: 4, sweet: Uint16Array.of(3, 5), fright: Uint16Array.of(2) },
      { smell: "ketchup", kcs: 2, sweet: Uint16Array.of(2), fright: Uint16Array.of(4, 5) },
    ],
  };
  assert.deepEqual(smellLinks(["banana", "soda"], linked), []);
  assert.deepEqual(smellLinks(["banana", "soda", "fruit", "ketchup"], linked), [
    { from: "banana", to: "fruit" },
    { from: "banana", to: "ketchup" },
    { from: "soda", to: "fruit" },
  ]);
});

test("on the real map, soda stands alone and the fruity, vinegary and fermenting smells move together", () => {
  assert.deepEqual(smellLinks(["fruit", "banana", "ketchup", "soda", "fly food"]), [
    { from: "fruit", to: "fly food" },
    { from: "banana", to: "ketchup" },
    { from: "banana", to: "fly food" },
    { from: "ketchup", to: "fly food" },
  ]);
});

test("foreign, truncated and damaged memories give no reading", () => {
  for (const [offset, value] of [[0, 0], [4, 2], [8, 0], [12, 7], [16, 2], [20, 1]]) {
    const bytes = payload(0, []);
    new DataView(bytes.buffer).setUint32(offset, value, true);
    assert.equal(readMemory(bytes, map), null, `bad header at ${offset}`);
  }
  const sparse = payload(0, [[0, 0]]);
  for (const bytes of [
    sparse.subarray(0, 20),
    sparse.subarray(0, sparse.length - 1),
    payload(0, [[6, 0]]),
    payload(0, [[3, 0], [2, 0]]),
    payload(0, [[0, 54], [0, 0]]),
    payload(1, [0, 1, 2]),
  ]) assert.equal(readMemory(bytes, map), null);
});

test("the smell map addresses the current real FLYM layout and its taught compartments", {
  skip: !existsSync(DEFAULT_CONNECTOME_PATH) && "run npm run brain:fetch for the real brain",
}, () => {
  const brain = new MushroomBody(readConnectomeFile());
  const map = smellMemoryMap();
  assert.equal(map.layoutHash, brain.layoutHash);
  assert.equal(map.edgeCount, brain.edges.length);
  const naive = readMemory(brain.memory(), map);
  assert.ok(naive);
  assert.ok(naive.some((row) => row.smell === "banana"));
  assert.ok(naive.some((row) => row.smell === "soda"));
  assert.equal(new Set(naive.map((row) => row.smell)).size, map.smells.length);

  const groups = { sweet: new Set(["g4", "bp2a"]), fright: new Set(["g1", "g2", "ap1", "a3"]) } as const;
  const factors = brain.factors;
  for (let edge = 0; edge < factors.length; edge++) factors[edge] = (edge % 256) / 255;
  const learned = readMemory(brain.memory(), map);
  assert.ok(learned);
  for (const [s, smell] of map.smells.entries()) {
    const kcs = new Set<number>();
    for (const name of ["sweet", "fright"] as const) {
      const edges = smell[name];
      assert.equal(naive[s].edges[name], edges.length);
      assert.equal(naive[s][name], edges.length ? 0 : null);
      let loss = 0;
      let previous = -1;
      for (const edge of edges) {
        assert.ok(edge > previous && edge < map.edgeCount, `${smell.smell} ${name} edge ${edge}`);
        previous = edge;
        kcs.add(brain.edgeKC[edge]);
        const gate = brain.edgeGate[edge];
        const compartments = brain.gateCompartments.subarray(brain.gatePtr[gate], brain.gatePtr[gate + 1]);
        assert.ok(compartments.some((c) => groups[name].has(brain.compartments[c].split(" ")[0])));
        loss += 1 - factors[edge];
      }
      if (edges.length) assert.ok(Math.abs(learned[s][name]! - loss / edges.length) < 1e-12);
      else assert.equal(learned[s][name], null);
    }
    assert.ok(kcs.size > 0 && kcs.size <= smell.kcs);
  }
});
