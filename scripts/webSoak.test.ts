import assert from "node:assert/strict";
import { test } from "node:test";
import { availablePlaces } from "../apps/web/src/instrument.ts";
import { checkReleases, checkResources } from "./webSoak.ts";

function checkpoints(edition: "full" | "rooms", baseline: number) {
  return availablePlaces(edition).flatMap((place) => [0, 1, 2].map((seconds) => ({
    edition, place, seconds, checkpoint: true,
    phase: edition === "rooms" ? seconds === 2 ? "rooms:tables" : "rooms:places" : "interaction:places",
    geometries: baseline + (seconds === 2 ? 1 : 0), textures: baseline, programs: baseline + seconds,
  })));
}

test("quick soak compares each edition to its own baseline, including the two restaurant scenes", () => {
  const samples = [...checkpoints("full", 12), ...checkpoints("rooms", 80)];
  checkResources(samples, "full");
  checkResources(samples, "rooms");
  const cleanup = samples.find((s) => s.phase === "rooms:tables" && s.place === "restaurant")!;
  for (const metric of ["geometries", "textures", "programs"] as const) {
    cleanup[metric]++;
    assert.throws(() => checkResources(samples, "rooms"), new RegExp(`rooms/restaurant: ${metric}`));
    cleanup[metric]--;
  }
});

test("in-flight samples cannot replace matched checkpoints or the post-room cleanup", () => {
  const samples = checkpoints("rooms", 20);
  samples[0].checkpoint = false;
  assert.throws(() => checkResources(samples, "rooms"), /need three matched checkpoints/);
  samples[0].checkpoint = true;
  samples[2].phase = "rooms:places";
  assert.throws(() => checkResources(samples, "rooms"), /missing table cleanup/);
});

function releases() {
  const baseline = {
    edition: "rooms", place: "restaurant", seconds: 0, checkpoint: true, phase: "rooms:baseline",
    table: "", online: "", screen: "play", view: "follow", depth: "2.00", slot: "sugar", variant: "sugar",
    hours: "12.00", weather: "clear", weatherFrom: "outside", quality: "0", world: "1045x588",
    geometries: 82, textures: 25, programs: 36,
  };
  return [baseline, ...[1, 3, 5, 7].flatMap((seconds) => [
    { ...baseline, seconds, checkpoint: false, phase: "rooms:tables", table: "yes", online: "joined", hours: "05.00", geometries: 84 },
    { ...baseline, seconds: seconds + 1, phase: "rooms:release" },
  ])];
}

test("every release is bounded by the warmed solo sample, including the first and intermediate releases", () => {
  const rows = releases();
  checkReleases(rows);
  for (const metric of ["geometries", "textures", "programs"] as const) {
    for (const row of rows.filter((r) => r.phase === "rooms:release")) {
      row[metric]++;
      assert.throws(() => checkReleases(rows), new RegExp(`released ${metric}`));
      row[metric]--;
    }
  }
});

test("a release needs the same place, midday light, weather and render target after leaving", () => {
  for (const mismatch of [{ place: "picnic" }, { hours: "05.00" }, { weather: "snow" }, { world: "640x480" }, { table: "yes" }]) {
    const rows = releases();
    Object.assign(rows[2], mismatch);
    assert.throws(() => checkReleases(rows), /after release/);
  }
});

test("place sweeps, live tables and other editions cannot replace the baseline or repeated releases", () => {
  const rows = releases();
  assert.throws(() => checkReleases(rows.slice(1)), /missing solo baseline/);
  assert.throws(() => checkReleases(rows.filter((r) => r.seconds !== 3)), /missing join/);
  assert.throws(() => checkReleases([...rows, { ...rows[1], seconds: 9 }]), /missing release/);
  const last = rows.pop()!;
  assert.throws(() => checkReleases([
    ...rows, { ...last, checkpoint: false }, { ...last, edition: "full" }, ...checkpoints("rooms", 80),
  ]), /need at least 4 table releases/);
});
