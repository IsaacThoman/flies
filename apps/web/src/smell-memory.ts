import { MEMORY } from "../../../packages/brain/src/learning.ts";

export type SmellMemoryMap = {
  layoutHash: number;
  edgeCount: number;
  smells: readonly {
    smell: string;
    kcs: number;
    sweet: Uint16Array;
    fright: Uint16Array;
  }[];
};

export type SmellMemoryReading = {
  readonly smell: string;
  readonly kcs: number;
  readonly edges: { readonly sweet: number; readonly fright: number };
  /** Fraction of naive strength lost, or null when the probe has no edges in this group. */
  readonly sweet: number | null;
  readonly fright: number | null;
};

function loss(edges: Uint16Array, factors: Uint8Array | null, offset: number) {
  if (!edges.length) return null;
  if (!factors) return 0;
  let sum = 0;
  for (let i = 0; i < edges.length; i++) sum += MEMORY.steps - factors[offset + edges[i]];
  return sum / (edges.length * MEMORY.steps);
}

/** Reads stored strength for trusted probe indices. Null means no compatible memory, so it can't be scored as naive. */
export function readMemory(bytes: Uint8Array, map: SmellMemoryMap): readonly SmellMemoryReading[] | null {
  if (bytes.length < MEMORY.header) return null;
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    header.getUint32(0, true) !== MEMORY.magic || header.getUint32(4, true) !== MEMORY.version ||
    header.getUint32(8, true) !== map.layoutHash || header.getUint32(12, true) !== map.edgeCount
  ) return null;
  const kind = header.getUint32(16, true), entries = header.getUint32(20, true);
  let factors: Uint8Array | null = null, offset = 0;
  if (kind === 1) {
    if (entries !== map.edgeCount || bytes.length !== MEMORY.header + entries) return null;
    factors = bytes;
    offset = MEMORY.header;
  } else if (kind === 0) {
    if (entries > map.edgeCount || bytes.length !== MEMORY.header + MEMORY.entry * entries) return null;
    if (entries) {
      // Expand into one byte per edge because a probe edge can belong to several smells.
      factors = new Uint8Array(map.edgeCount).fill(MEMORY.steps);
      let previous = -1;
      for (let at = MEMORY.header; at < bytes.length; at += MEMORY.entry) {
        const index = header.getUint32(at, true);
        if (index <= previous || index >= map.edgeCount) return null;
        factors[index] = bytes[at + 4];
        previous = index;
      }
    }
  } else return null;
  return map.smells.map(({ smell, kcs, sweet, fright }) => ({
    smell,
    kcs,
    edges: { sweet: sweet.length, fright: fright.length },
    sweet: loss(sweet, factors, offset),
    fright: loss(fright, factors, offset),
  }));
}
