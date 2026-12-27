import assert from "node:assert/strict";
import { test } from "node:test";
import { REGIONS } from "@fly/brain";
import { buildNerves, NERVE_PARTS, SOMA_GROUPS } from "@fly/fly";
import { REGION_PARTS, UNLIT_PARTS } from "../src/nerves/regions.ts";
import { adjacentPart, STRUCTURES, structureRate } from "../src/nerves/structures.ts";
import { explain } from "../src/why/pick.ts";
import { readings } from "../src/why/readings.ts";
import { Clip, Recorder } from "../src/why/recorder.ts";
import { fly, run } from "./recording.ts";

test("both directions can reach every layer, including those behind the rind", () => {
  assert.equal(STRUCTURES[adjacentPart(-1, 1)].id, "medulla-left");
  assert.equal(new Set(STRUCTURES.map(s => s.label)).size, NERVE_PARTS.length);
  const seen = new Set<number>();
  let part = adjacentPart(-1, 1);
  for (let i = 0; i < NERVE_PARTS.length; i++) {
    assert.ok(STRUCTURES[part].label && !seen.has(part));
    seen.add(part);
    const next = adjacentPart(part, 1);
    assert.equal(adjacentPart(next, -1), part);
    part = next;
  }
  assert.equal(part, adjacentPart(-1, 1));
});

test("the live meter and Rewind agree on every separate, pooled and unmeasured structure", () => {
  const f = fly(), recorder = new Recorder(), clip = new Clip();
  for (let i = 0; i < REGIONS.length; i++) f.regionRates[i] = i + 0.25;
  SOMA_GROUPS.forEach((s, i) => { f.state.stats.rates[s.rate] = 100 + i; });
  run(recorder, f, 0.5);
  recorder.copyTo(clip);
  const event = explain(clip);
  for (const [part, s] of STRUCTURES.entries()) {
    const live = structureRate(part, f.regionRates, f.state.stats.rates);
    const replay = readings(clip, event, part);
    const rate = replay.rows.find(row => row.kind === "rate");
    assert.equal(replay.title, s.label);
    if (UNLIT_PARTS.some(id => id === s.id)) {
      assert.equal(live, -1);
      assert.equal(rate, undefined);
      assert.match(replay.summary, /anatomy only/);
    } else {
      assert.ok(rate && live > 0, s.id);
      assert.equal(clip.at(0, rate.field), live, s.id);
      const measured = REGIONS.findIndex(r => REGION_PARTS[r.id].includes(s.id));
      if (measured < 0) {
        assert.equal(live, 100 + SOMA_GROUPS.findIndex(group => group.id === s.id));
        assert.equal(structureRate(part, f.regionRates), -1);
      } else {
        assert.equal(live, f.regionRates[measured]);
        const shared = REGION_PARTS[REGIONS[measured].id].length > 1;
        assert.equal(!!s.pool, shared, s.id);
        if (shared) assert.ok(replay.summary.includes(s.pool.toLowerCase()));
      }
    }
  }
});

test("each close-up draws just the chosen structure without the backdrop or other layers", () => {
  for (const [index, part] of STRUCTURES.entries()) {
    const geometry = buildNerves(undefined, index);
    const { aInfo, position, normal } = geometry.attributes;
    const triangles = geometry.index!.count / 3;
    assert.ok(triangles > 0 && triangles < 10_000, part.id + " " + triangles);
    assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite), part.id);
    for (let i = 0; i < position.count; i++) assert.equal(aInfo.getX(i), index, part.id);
    geometry.dispose();
  }
});
