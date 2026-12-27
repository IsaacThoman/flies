import { REGIONS } from "@fly/brain";
import { NERVE_PARTS, SOMA_GROUPS } from "@fly/fly";
import { GLOW_FALL, GLOW_RISE, glowTarget } from "../nerves/glow.ts";
import { partRegions } from "../nerves/regions.ts";
import { AT, SAMPLE_HZ, STRIDE } from "./recorder.ts";
import type { Clip } from "./recorder.ts";

// Bind the same recorded fields as NerveGlow once, outside playback. The
// anatomy has extra parts without a measured region, which stay dark.
const fields = partRegions();
const fullHz = Float64Array.from(fields, (r) => r < 0 ? 0 : Math.fround(REGIONS[r].fullHz));
for (let s = 0; s < SOMA_GROUPS.length; s++) {
  const group = SOMA_GROUPS[s], p = NERVE_PARTS.findIndex((part) => part.id === group.id);
  fields[p] = AT.rates + s;
  fullHz[p] = group.fullHz;
}
const up = 1 - Math.exp(-1 / SAMPLE_HZ / GLOW_RISE);
const down = 1 - Math.exp(-1 / SAMPLE_HZ / GLOW_FALL);

/** Run the live glow envelope once on the frozen data. Each channel runs
 * in sample order without unpacking every frame into a rates dictionary.
 * Playback and scrubbing read the same sample as the chart and digits. */
export function glowSeries(clip: Clip, out: Float32Array, parts: number) {
  const end = clip.length * STRIDE;
  out.fill(0, 0, clip.length * parts);
  for (let p = 0; p < fields.length; p++) {
    const field = fields[p];
    if (field < 0) continue;
    const full = fullHz[p];
    let g = glowTarget(clip.data[field], full);
    for (let i = field, at = p; i < end; i += STRIDE, at += parts) {
      const target = glowTarget(clip.data[i], full);
      g = Math.fround(g + (target - g) * (target > g ? up : down));
      out[at] = g;
    }
  }
}
