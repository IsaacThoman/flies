import { PLUME, TASTES } from "@fly/world";
import type { Odor } from "@fly/world";
import { fromBase64 } from "./base64.ts";
import { SMELL_MEMORY_DATA } from "./smell-memory-data.ts";
import type { SmellMemoryMap } from "./smell-memory.ts";

/** The source blends used by the map's probe. Several foods can give off the same blend. */
export const SMELL_PROFILES: Readonly<Record<string, Odor>> = {
  fruit: TASTES.strawberry.odor,
  banana: TASTES.banana.odor,
  ketchup: TASTES.ketchup.odor,
  soda: TASTES.cola.odor,
  "fly food": TASTES.flyFood.odor,
};
export const SMELL_NAMES: readonly string[] = Object.keys(SMELL_PROFILES);

const sources = new Map(Object.entries(SMELL_PROFILES).map(([smell, odor]) => [odor, { smell, peak: Math.max(...odor) }]));

/** A source counts only if it contributes at least one detectable odorant at this antenna. */
export function metSmell(odor: Odor, concentration: number): string | undefined {
  const source = sources.get(odor);
  if (source && concentration * source.peak >= PLUME.floor) return source.smell;
}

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

export type SmellLink = { readonly from: string; readonly to: string };
const linksByMap = new WeakMap<SmellMemoryMap, readonly SmellLink[]>();

/** A link marks smells whose measured edges are largely the same, so that training one changes the other's reading too. */
export function smellLinks(met: readonly string[], map = smellMemoryMap()): readonly SmellLink[] {
  let links = linksByMap.get(map);
  if (!links) {
    const found: SmellLink[] = [];
    for (const [i, from] of map.smells.entries()) {
      for (let j = i + 1; j < map.smells.length; j++) {
        const to = map.smells[j];
        if (shares(from.sweet, to.sweet) || shares(from.fright, to.fright)) found.push({ from: from.smell, to: to.smell });
      }
    }
    linksByMap.set(map, links = found);
  }
  return links.filter(({ from, to }) => met.includes(from) && met.includes(to));
}

/**
 * Two smells are linked when at least half the edges of the smaller one are
 * also the other's: then training either visibly moves both readings. Almost
 * every pair shares a few edges, which moves neither reading much.
 */
function shares(a: Uint16Array, b: Uint16Array) {
  const least = Math.min(a.length, b.length);
  if (!least) return false;
  let i = 0, j = 0, shared = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      shared++;
      i++;
      j++;
    } else if (a[i] < b[j]) i++;
    else j++;
  }
  return shared * 2 >= least;
}
