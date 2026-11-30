import { fromBase64 } from "./base64.ts";
import { SMELL_MEMORY_DATA } from "./smell-memory-data.ts";
import type { SmellMemoryMap } from "./smell-memory.ts";

function unpackEdges(data: string) {
  const bytes = fromBase64(data)!;
  const edges = new Uint16Array(bytes.length);
  let count = 0, index = 0, delta = 0, shift = 0;
  for (const byte of bytes) {
    delta |= (byte & 127) << shift;
    if (byte & 128) {
      shift += 7;
    } else {
      index += delta;
      edges[count++] = index;
      delta = shift = 0;
    }
  }
  return edges.subarray(0, count);
}

let map: SmellMemoryMap | undefined;

export function smellMemoryMap(): SmellMemoryMap {
  return map ??= {
    ...SMELL_MEMORY_DATA,
    smells: SMELL_MEMORY_DATA.smells.map(({ smell, kcs, sweet, fright }) => ({
      smell, kcs, sweet: unpackEdges(sweet), fright: unpackEdges(fright),
    })),
  };
}

