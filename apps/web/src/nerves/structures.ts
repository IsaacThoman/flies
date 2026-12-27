import { REGIONS } from "@fly/brain";
import { NERVE_PARTS, SOMA_GROUPS } from "@fly/fly";
import { REGION_PARTS, partRegions } from "./regions.ts";

// Names fit on the instrument. Keep the much longer anatomical descriptions
// on the model, where they are also available to a screen reader.
const names: Record<string, string> = {
  "optic-chiasm": "Optic chiasm",
  "optic-tract": "Optic tracts",
  "optic-centrifugal": "Centrifugal fibres",
  "antenna-olfactory": "Smell sensilla",
  "antenna-mechanosensory": "Johnston’s organ",
  "head-bristle-sockets": "Head bristles",
  "labellum-taste": "Labial sensory nerve",
  "pharyngeal-nerves": "Pharyngeal nerves",
  "labial-motor-nerve": "Labial motor nerve",
  "ventrolateral-protocerebrum": "Ventrolateral brain",
  "inferior-ventromedial": "Lower central brain",
  "pars-intercerebralis": "Pars intercerebralis",
  "brain-rind": "Brain rind",
  "descending-tract": "Descending tract",
  "ascending-tract": "Ascending tract",
  "connective-midline": "Neck connective",
  "cord-t1": "Nerve cord T1",
  "cord-t2": "Nerve cord T2",
  "cord-t3": "Nerve cord T3",
  "cord-abdominal": "Abdominal neuromeres",
  "cord-neck-tectulum": "Neck tectulum",
  "cord-wing-tectulum": "Wing tectulum",
  "cord-haltere-tectulum": "Haltere tectulum",
  "cord-midline": "Cord midline",
  "cord-efferent": "Median nerves",
  "leg-motor-front": "Foreleg motor nerve",
  "leg-motor-middle": "Midleg motor nerve",
  "leg-motor-hind": "Hindleg motor nerve",
  "leg-sensory-front": "Foreleg sensory nerve",
  "leg-sensory-middle": "Midleg sensory nerve",
  "leg-sensory-hind": "Hindleg sensory nerve",
  "proprioceptors-front": "Foreleg receptors",
  "proprioceptors-middle": "Midleg receptors",
  "proprioceptors-hind": "Hindleg receptors",
  "flight-proprioceptors": "Flight receptors",
  "flight-motor": "Flight motor nerves",
  "neck-motor": "Neck motor nerve",
  "abdominal-motor": "Abdominal motor nerve",
  "abdominal-sensory": "Abdominal sensory nerve",
  "body-bristle-sockets": "Body bristles",
  "wing-nerve": "Wing nerve",
  "haltere-nerve": "Haltere nerve",
};

const shared: Record<string, string> = {
  "antenna-smell": "Both antennae",
  "cord-interneurons-left": "Left cord",
  "cord-interneurons-right": "Right cord",
  "flight-motor": "Both sides",
  "neck-motor": "Both sides",
  "leg-sensory": "All legs",
  "thorax-sensory": "Whole thorax",
  proprioceptors: "Legs & flight",
};
const regions = partRegions();

export const STRUCTURES = NERVE_PARTS.map(({ id, side }, index) => {
  const region = regions[index];
  const group = SOMA_GROUPS.findIndex(s => s.id === id);
  const rate = SOMA_GROUPS[group]?.rate;
  const name = rate ? (rate === "flight" ? "Flight neurons" : rate.replace(/ (left|right)$/, ""))
    : names[id.replace(/-(left|right)$/, "")] ?? REGIONS[region].name;
  const which = side === "left" || side === "right" ? side : rate?.match(/ (left|right)$/)?.[1] ?? "";
  const label = which ? name + ", " + which : name;
  const source = REGIONS[region]?.id;
  // A T2 neuropil, for example, lights with *all* interneurons on its
  // side of the cord. Never attribute the pooled rate to just T2.
  const pool = source && REGION_PARTS[source].length > 1 ? shared[source] : "";
  return { id, name, side: which, label, region, group, rate, pool };
});

export function structureRate(part: number, rates: Float32Array, readouts?: Readonly<Record<string, number>>) {
  const s = STRUCTURES[part];
  if (!s) return -1;
  return (s.rate ? readouts?.[s.rate] : rates[s.region]) ?? -1;
}

// Move through adjacent layers on the same side before crossing the
// midline. Start with large landmarks, then include every finer structure.
const layers = ["lamina", "medulla", "lobula", "lobula-plate", "lateral-horn", "mushroom-body", "antennal-lobe"];
const cord = ["cord-t1", "cord-t2", "cord-t3", "cord-abdominal"];
const landmarks = [
  ...layers.map(id => id + "-left"), "central-complex", ...layers.slice().reverse().map(id => id + "-right"),
  ...cord.map(id => id + "-right"), ...cord.slice().reverse().map(id => id + "-left"),
];
const order = landmarks.map(id => STRUCTURES.findIndex(s => s.id === id));
for (let i = 0; i < STRUCTURES.length; i++) if (!order.includes(i)) order.push(i);

export function adjacentPart(part: number, direction: -1 | 1) {
  const i = part < 0 ? order.indexOf(STRUCTURES.findIndex(s => s.id === "medulla-left")) - (direction === 1 ? 1 : 0)
    : order.indexOf(part);
  return order[(i + direction + order.length) % order.length];
}
