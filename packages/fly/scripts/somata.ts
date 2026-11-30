// The command and dopamine readouts' true somata, joined to the pinned anatomy by
// neuron index. No fibre fallbacks, mirroring, sampling or invented axons.
import { readFileSync, writeFileSync } from "node:fs";
import { KENYON_CELLS_RATE, TEACHING_READOUTS, loadAnatomy, loadConnectome } from "@fly/brain";
import type { NeuronQuery } from "@fly/brain";
import { READOUTS } from "../../brain/src/io.ts";
import { BRAIN_FRAME, CORD_FRAME, registeredPoint } from "../src/nerves/registration.ts";
import { SOMA_RATE_REFERENCE } from "../src/nerves/soma-rates.ts";
import type { NerveRole } from "../src/nerves/parts.ts";

const read = (name: string) => Uint8Array.from(readFileSync(new URL(`../../brain/data/${name}`, import.meta.url))).buffer;
const wiring = read("connectome.bin");
const c = loadConnectome(wiring);
const a = await loadAnatomy(read("anatomy.bin"), wiring);
if (a.header.connectomeSha256 !== SOMA_RATE_REFERENCE.connectomeSha256) throw new Error("Soma rate reference belongs to another connectome");
const omitted: string[] = [];
function group(r: { name: string; select: NeuronQuery }, fullHz: number, role: NerveRole) {
  const neurons = [];
  let missing = 0;
  for (const i of c.find(r.select)) {
    if (a.positionKind[i] !== 1) {
      if (role !== "dopamine") throw new Error(`${r.name}: ${c.rootId[i]} has no measured soma`);
      missing++;
      continue;
    }
    const cord = c.columns.superClass.value(i) === "vnc_motor";
    const p = registeredPoint(cord ? CORD_FRAME : BRAIN_FRAME, a.position(i)!);
    neurons.push({ root: c.rootId[i], cord, p: p.map((v) => Math.round(v * 10) / 10) });
  }
  if (missing) omitted.push(`// ${r.name}: skipped ${missing} without a measured soma.\n`);
  return { id: `somata-${r.name.toLowerCase().replaceAll(" ", "-")}`, rate: r.name, fullHz, role, neurons };
}
const groups = READOUTS.map((r, k) => {
  const reference = SOMA_RATE_REFERENCE.rows[k];
  if (reference.name !== r.name) throw new Error("Soma rate reference readouts have changed");
  return group(r, reference.fullHz, r.name === "flight" || r.name === "MN9" ? "motor" : "central");
});
for (const r of TEACHING_READOUTS) {
  if (r.name !== KENYON_CELLS_RATE) groups.push(group(r, 20, "dopamine"));
}
writeFileSync(new URL("../src/nerves/somata.ts", import.meta.url), `// Measured by scripts/somata.ts from FlyEM male CNS v1.0 (CC-BY 4.0).\n// True soma locations only, micrometres in the shared neuropil frames.\n// Connectome SHA-256: ${a.header.connectomeSha256}\n// Annotation SHA-256: ${a.header.source.sha256}\n// Each group shares its measured mean firing rate, not individual spikes.\n// Dopamine fullHz is 20: sugar drives PAM02/07/08 at up to 20 Hz, and a full\n// loom on one eye fires PPL1 at 18–19 Hz (packages/brain/README.md, Learning).\n${omitted.join("")}export const SOMA_GROUPS = [\n${groups.map((g) => "  " + JSON.stringify(g)).join(",\n")}\n] as const;\n`);
