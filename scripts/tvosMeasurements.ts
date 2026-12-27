// A callback can skip drawing, and the canvas can trail the last presentation.
// Measure time, draws and JS at the same successful native presentation.
import assert from "node:assert/strict";
import { REGIONS } from "@fly/brain";
import { availablePlaces } from "../apps/web/src/instrument.ts";
import { COMMANDS } from "../apps/web/src/why/signals.ts";

export const PLACES = availablePlaces("full");
export const STATS_SECONDS = 2;

export type Sample = {
  atMs: number; frames: number; fps: number; thermalState: number; memMB: number; drawsPerFrame: number;
  nativeDrawn?: number; nativeDrawnAt?: number; nativeJsMs?: number;
  jsMs: { mean: number; p95: number; max: number }; execMs: { mean: number };
  completedIntervalMs: { p95: number }; state: Record<string, string>;
};

type NativeSample = Required<Sample>;
export type SimulatorFrame = Pick<Sample, "state" | "drawsPerFrame" | "memMB"> & { cues: [string, number][] };

function readRun(text: string) {
  const marks = new Map<string, { at: number; stats: number; frames: number; buffers: number }>();
  const starts = new Map<string, number>();
  const stats: Sample[] = [];
  const frames: SimulatorFrame[] = [];
  const buffers: { at: string; message: string }[] = [];
  let rootBacks = 0, heat = -1, heatAt = -Infinity;
  for (const line of text.split(/\r?\n/)) {
    const host = /\[js (\d+)\] (.*)/.exec(line);
    if (!host) continue;
    const [, at, message] = host;
    if (/^error:|drive: timed out|^soak interrupted:/.test(message)) throw Error(line);
    if (message.startsWith("default framebuffer ")) buffers.push({ at, message });
    if (message.startsWith("frame {")) frames.push(JSON.parse(message.slice(6)) as SimulatorFrame);
    if (message.startsWith("stats ")) {
      const sample = JSON.parse(message.slice(6)) as Sample;
      stats.push(sample);
      heat = sample.thermalState;
      heatAt = sample.atMs;
    }
    // Host.mm logs every transition between stats. Warming up after the start doesn't qualify.
    if (message.startsWith("thermal state: ")) {
      heat = ["nominal", "fair", "serious", "critical"].indexOf(message.slice(15));
      heatAt = Number(at);
    }
    if (message.startsWith("input: Back at the root goes to tvOS")) rootBacks++;
    if (message.startsWith("drive: ") && !message.startsWith("drive: {")) {
      const mark = message.slice(7);
      marks.set(mark, { at: Number(at), stats: stats.length, frames: frames.length, buffers: buffers.length });
      if (Number(at) - heatAt < STATS_SECONDS * 1500) starts.set(mark, heat);
    }
    if (message === "drive: done") break; // The app carries on while the log is copied.
  }
  const mark = (name: string) => {
    const position = marks.get(name);
    assert.ok(position, `missing "drive: ${name}" in the TV log`);
    return position;
  };
  const time = (name: string) => mark(name).at;
  time("done");
  // Stats and simulator frames can share a millisecond with a mark. Log order is exact.
  const between = (start: string, end: string) => {
    const span = stats.slice(mark(start).stats, mark(end).stats);
    assert.ok(span.length, `no stats for ${start}`);
    return span;
  };
  const observed = (start: string, end: string) => {
    const span = frames.slice(mark(start).frames, mark(end).frames);
    assert.ok(span.length, `no fresh frames for ${start}`);
    return span;
  };
  // Include the size in force at the start and any transient change between reports.
  const wrongFramebuffer = (start: string, end: string) => {
    const first = mark(start).buffers - 1;
    assert.ok(first >= 0, `${start}: missing default framebuffer size at phase start`);
    return buffers.slice(first, mark(end).buffers).find(({ message }) =>
      !/^default framebuffer 640x480(?: 4x MSAA)?, drawable 1280x720$/.test(message));
  };
  return { time, between, observed, wrongFramebuffer, rootBacks, starts, frames };
}

type Run = ReturnType<typeof readRun>;

export function showsBrain(s: Sample["state"]) {
  return s.view === "brain" && s.depth === "4.00" && s.xray === "1.00" && s.eyesView === "hidden";
}

function showsEyes(s: Sample["state"]) {
  return s.view === "eyes" && s.depth === "5.00" && s.eyes === "brain" && s.eyesView === "eyes";
}

function checkInstrument(run: Run, standIn: boolean) {
  const { time, rootBacks } = run;
  const between = standIn ? run.observed : run.between;
  time("instrument complete");
  assert.equal(rootBacks, 1, "only Back on the Shelf belongs to tvOS");
  const fadeMs = time("fade end") - time("fade start");
  // On hardware allow the click and the host's polling interval. A software draw alone
  // can exceed the idle delay, but the controls must still never fade early.
  assert.ok(fadeMs >= 8000 && (standIn || fadeMs < 9500), `controls faded after ${fadeMs} ms`);
  const stroke = between("inside stroke", "stroke end");
  assert.ok(stroke.some(({ state: s }) => s.view === "inside" && s.slot === "feather" && Number(s.xray) >= 0.9), "Inside reached glass with Feather held");
  assert.ok(stroke.some(({ state: s }) => Number(s.traceIn) > 0), "Feather registered on the live Trace");
  const air = between("air hold", "air release");
  assert.ok(air.some(({ state: s }) => s.slot === "air" && Number(s.puffSpeed) === 1300), "a held puff reached full speed");
  // The stand-in deliberately supplies no named region rates. It must not light up the fly.
  if (standIn) assert.ok(stroke.every(({ state: s }) => s.glow === ""), "no fabricated regional activity");
  const playing = between("replay playing", "replay stop");
  const paused = between("replay paused", "replay scrub");
  // A report during a gesture can still show the preceding publication.
  // Only the final observation before the next input proves where it landed.
  const forward = between("replay scrub", "replay reverse").at(-1)!.state;
  const reverse = between("replay reverse", "replay end").at(-1)!.state;
  const start = between("replay end", "previous event").at(-1)!.state;
  const previous = between("previous event", "next event").at(-1)!.state;
  const next = between("next event", "events end").at(-1)!.state;
  assert.ok(previous.whyCount === next.whyCount && Number(next.whyIndex) === Number(previous.whyIndex) + 1, "ring clicks stepped between recorded events");
  assert.equal(next.whyIndex, start.whyIndex, "Left then Right returned to the starting event");
  assert.ok(start.whyPlaying === "true" && between("previous event", "events end").every(({ state: s }) => s.whyPlaying === "true"),
    "Rewind kept playing while stepping between events");
  for (const { state: s } of between("replay playing", "events end")) {
    assert.ok(s.screen === "play" && s.atRoot === "false" && s.rewind === "true" && s.view === "why" && s.controls === "false" && s.whyAt && Number.isFinite(Number(s.whyAt)), "Rewind has a recorded clip and playhead");
    assert.ok(s.whyCount === previous.whyCount && Number.isInteger(Number(s.whyCount)) && Number(s.whyCount) >= 2 &&
      s.whyIndex && Number.isInteger(Number(s.whyIndex)) && Number(s.whyIndex) >= 0 && Number(s.whyIndex) < Number(s.whyCount), "Rewind selected a recorded event");
    const action = COMMANDS[s.why as keyof typeof COMMANDS];
    assert.ok(action || s.why === "nothing", "Rewind reports a known action or an unanswered stimulus");
    assert.equal(s.whyCommands, action?.commands.join(",") ?? "", "command labels match the recording");
    assert.equal(s.whyNeurons, action?.rates.join(",") ?? "", "neuron labels match the recording");
  }
  const heads = (rows: Pick<Sample, "state">[]) => new Set(rows.map((s) => Number(s.state.whyAt)));
  assert.ok(between("replay playing", "replay end").every(({ state: s }) => s.whyIndex === forward.whyIndex), "the playhead stayed on one event until the ring clicks");
  assert.ok(playing.every((s) => s.state.whyPlaying === "true") && heads(playing).size > 1, "Rewind played");
  assert.ok(paused.every((s) => s.state.whyPlaying === "false") && paused.length >= 2 && heads(paused).size === 1, "Select held the playhead still");
  // On a TV the five-second observation can pause at the very end of the clip.
  const pausedAt = Number(paused[0].state.whyAt), later = Number(forward.whyAt), earlier = Number(reverse.whyAt);
  if (standIn) assert.ok(later > pausedAt, "the thumb scrubbed forward from the paused playhead");
  assert.ok(between("replay scrub", "replay end").every(({ state: s }) => s.whyPlaying === "false") &&
    later >= pausedAt && earlier <= pausedAt && later > earlier, "the thumb scrubbed Rewind in both directions");
  const samples = between("inside stroke", "replay end");
  assert.ok(samples.some(({ state }) => showsBrain(state)), "Brain reached glass without opening Eyes");
  const calls = Math.max(...samples.map((s) => Number(s.state.calls)));
  const draws = Math.max(...samples.map((s) => s.drawsPerFrame));
  assert.ok(calls > 0 && calls < 150 && draws > 0 && draws < 150, `instrument draw calls: game ${calls}, host ${draws}`);
  assert.ok(samples.every((s) => s.memMB > 0 && s.state.brain === "running" && s.state.flies === "1" && s.state.gl === "ok"), "one running fly, GL and memory readings throughout");
  assert.ok(Number(samples.at(-1)!.state.eyesUpdates) > Number(samples[0].state.eyesUpdates), "eye pictures continued arriving");
  return { fadeMs, calls, draws, contact: stroke.some(({ state: s }) => s.stroking === "true"), peakMB: Math.max(...samples.map((s) => s.memMB)), replay: paused[0].state.why };
}

export function checkSimulatorInstrument(text: string) {
  const run = readRun(text);
  const result = checkInstrument(run, true);
  let drawn = 0;
  for (const { state: s } of run.frames) {
    assert.ok(Number.isSafeInteger(Number(s.drawn)) && Number(s.drawn) > drawn, `stale simulator frame ${s.drawn}`);
    drawn = Number(s.drawn);
    assert.ok(s.edition === "tv" && s.visit === "-1" && s.table === "" && s.everyone === "" && s.autoJoin === "", "the TV remained on a solo table");
    assert.ok(s.weather === "clear" && s.wet === "0.00", "dry stand-in weather");
  }
  assert.ok(run.frames.some(({ state }) => showsEyes(state)), "Eyes showed the brain's input");
  const stroke = run.observed("inside stroke", "stroke end");
  assert.ok(stroke.some(({ state: s, cues }) => s.stroking === "true" && Number(s.touch) > 0 &&
    cues.some(([name, value]) => name === "feather" && value > 0 && value <= 1)), "Feather contact Inside produced a haptic cue");
  const cues = run.frames.flatMap((f) => f.cues);
  for (const cue of ["tool", "stop", "end", "land"]) {
    assert.ok(cues.some(([event, value]) => event === cue && value > 0), `missing ${cue} haptic cue`);
  }
  assert.ok(!cues.some(([event]) => event === "tick" || event === "hum"), "no haptics for unmeasured regions");
  const air = run.observed("air hold", "air release").flatMap((f) => f.cues).filter(([event]) => event === "air");
  assert.ok(air.length >= 2 && air[0][1] >= 450 && air[0][1] < 1300 && air.at(-1)![1] === 1300 &&
    air.every(([, speed], i) => !i || speed >= air[i - 1][1]), "air haptics ramp up to full speed");
  const release = run.observed("air release", "replay playing")[0];
  assert.ok(release.state.puffSpeed === "0" && release.cues.some(([event, value]) => event === "quiet" && value === 0), "air haptics fell quiet on release");
  return result;
}

// Keep a miss visible even when it would round to the limit.
const rounded = (n: number, limit?: number) => {
  const value = Math.round(n * 1000) / 1000;
  return value === limit ? n : value;
};
const mean = (rows: Sample[], value: (s: Sample) => number) => rows.reduce((total, s) => total + value(s), 0) / rows.length;

// Simulator observations and startup reports need no presentation timings.
// Once measurement starts the three cumulative counters also survive phase changes.
function checkCounters(rows: Sample[], label: string, previous?: Sample): asserts rows is NativeSample[] {
  for (const s of rows) {
    const { nativeDrawn, nativeDrawnAt, nativeJsMs, atMs } = s;
    assert.ok(nativeDrawn !== undefined && Number.isSafeInteger(nativeDrawn) && nativeDrawn > (previous?.nativeDrawn ?? 0),
      `${label}: missing, invalid or stalled nativeDrawn at ${atMs} ms`);
    // atMs rounds the time of the query to the nearest millisecond.
    assert.ok(nativeDrawnAt !== undefined && Number.isFinite(nativeDrawnAt) && nativeDrawnAt > (previous?.nativeDrawnAt ?? 0) &&
      Number.isFinite(atMs) && nativeDrawnAt <= atMs + 0.5 && atMs - nativeDrawnAt < 1000,
      `${label}: missing, stale or stalled nativeDrawnAt at ${atMs} ms`);
    assert.ok(nativeJsMs !== undefined && Number.isFinite(nativeJsMs) && nativeJsMs > (previous?.nativeJsMs ?? 0),
      `${label}: missing, invalid or stalled nativeJsMs at ${atMs} ms`);
    previous = s;
  }
}

const spanMs = (a: NativeSample, b: NativeSample) => b.nativeDrawnAt - a.nativeDrawnAt;
// Subtracting two fractional timestamps can move an exact boundary by a floating-point step.
const atTimeLimit = (a: NativeSample, b: NativeSample, ms: number) =>
  Math.abs(spanMs(a, b) - ms) <= Number.EPSILON * b.nativeDrawnAt;
function fps(a: NativeSample, b: NativeSample) {
  const draws = b.nativeDrawn - a.nativeDrawn;
  return atTimeLimit(a, b, 1000 * draws / 30) ? 30 : 1000 * draws / spanMs(a, b);
}
const jsPerDraw = (a: NativeSample, b: NativeSample) => (b.nativeJsMs - a.nativeJsMs) / (b.nativeDrawn - a.nativeDrawn);

function measure(rows: NativeSample[], label: string) {
  // The first stats line straddles the phase boundary. Keep its frame counter as the origin only.
  assert.ok(rows.length >= 6, `${label}: too few complete windows`);
  const start = rows[0], last = rows.at(-1)!;
  const complete = rows.slice(1);
  let minimum2sFps = Infinity, worstJsMs = 0;
  for (const [i, s] of rows.entries()) {
    const drawn = Number(s.state.drawn), drawnAt = Number(s.state.drawnAt);
    assert.ok(Number.isSafeInteger(drawn) && drawn > 0 && drawnAt > 0 && Math.abs(s.atMs - drawnAt) < 1000, `${label}: stale frame counter at ${s.atMs}`);
    assert.ok(s.frames > 0 && s.memMB > 0 && s.jsMs.mean > 0 && s.jsMs.p95 > 0 && s.completedIntervalMs.p95 > 0, `${label}: missing host measurement at ${s.atMs}`);
    assert.ok(s.state.brain === "running" && s.state.brainEngine === "native" && s.state.flies === "1" && s.state.gl === "ok", `${label}: game stopped at ${s.atMs}`);
    assert.ok(Number.isInteger(s.thermalState) && s.thermalState >= 0 && s.thermalState <= 3, `${label}: missing host thermal state`);
    if (i) {
      const previous = rows[i - 1], gap = s.atMs - previous.atMs;
      assert.ok(gap > 0 && gap < STATS_SECONDS * 1500 && drawn > Number(previous.state.drawn) && drawnAt > Number(previous.state.drawnAt),
        `${label}: missing or stalled sample at ${s.atMs}`);
      minimum2sFps = Math.min(minimum2sFps, fps(previous, s));
      worstJsMs = Math.max(worstJsMs, jsPerDraw(previous, s));
    }
  }
  const rate = fps(start, last);
  const jsMs = jsPerDraw(start, last);
  const width = 10 / STATS_SECONDS;
  const windows = rows.slice(width).map((end, i) => fps(rows[i], end));
  const quarter = Math.max(2, Math.floor(rows.length / 4));
  const early = rows.slice(0, quarter), late = rows.slice(-quarter);
  return {
    seconds: spanMs(start, last) / 1000, firstSampleThermal: start.thermalState,
    thermalMax: Math.max(...rows.map((s) => s.thermalState)),
    fps: rounded(rate), minimum2sFps, minimum10sFps: Math.min(...windows),
    earlyFps: rounded(fps(start, early.at(-1)!)), lateFps: rounded(fps(late[0], last)),
    jsMs, worstJsMs, worstHostJsP95Ms: Math.max(...complete.map((s) => s.jsMs.p95)),
    worstCompletedIntervalP95Ms: Math.max(...complete.map((s) => s.completedIntervalMs.p95)),
    peakMB: Math.max(...rows.map((s) => s.memMB)), earlyMB: rounded(mean(early, (s) => s.memMB)), lateMB: rounded(mean(late, (s) => s.memMB)),
  };
}

const regionIds = new Set<string>(REGIONS.map((region) => region.id));

function hasGlow(glow: string) {
  assert.equal(typeof glow, "string", "missing data-glow");
  if (glow === "") return false;
  for (const item of glow.split(" ")) {
    const [id, value] = item.split(":");
    assert.ok(regionIds.has(id) && Number(value) >= 0.05 && Number(value) <= 1, `unknown or out-of-range regional glow: ${item}`);
  }
  return true;
}

function checkExercise(active: Sample[], place: string) {
  // A lap takes about half a minute. One burst followed by a stationary scene
  // must not count as sustained exercise. Overlap the final partial minute.
  const minute = 60 / STATS_SECONDS;
  for (let i = 0; i < active.length; i += minute) {
    const rows = active.slice(Math.max(0, Math.min(i, active.length - minute)), i + minute);
    const views = new Set(rows.map((s) => s.state.view));
    for (const view of ["table", "follow", "inside", "why"]) assert.ok(views.has(view), `${place}: missing ${view} during exercise at ${rows[0].atMs} ms`);
    assert.ok(rows.some(({ state }) => showsBrain(state)), `${place}: missing brain through glass during exercise at ${rows[0].atMs} ms`);
    assert.ok(rows.some(({ state }) => showsEyes(state)), `${place}: missing eyes during exercise at ${rows[0].atMs} ms`);
    assert.ok(rows.some(({ state: s }) => s.slot === "air" && Number(s.puffSpeed) === 1300), `${place}: stopped exercising Air`);
    assert.ok(rows.some(({ state: s }) => s.slot === "feather" && Number(s.traceIn) > 0), `${place}: stopped exercising Feather`);
  }
}

// A stalled bridge can still say "running". Track the last change of each
// counter separately so a quiet minute cannot straddle two exercise blocks.
function checkLiveness(active: Sample[], place: string, issues: string[]) {
  const end = active.at(-1)!;
  for (const [key, name] of [["brainAt", "brain"], ["eyesUpdates", "eyes"]]) {
    let previous = -1, since = active[0];
    for (const s of active) {
      const text = s.state[key], value = Number(text);
      assert.ok(typeof text === "string" && text.trim() && Number.isFinite(value) && value >= 0 && value >= previous &&
        (key !== "eyesUpdates" || Number.isSafeInteger(value)), `${place}: missing, invalid or decreasing ${key} at ${s.atMs} ms`);
      // An update on the deadline counts. A later recovery cannot prove the past minute.
      if (value > previous && s.atMs - since.atMs <= 60_000) since = s;
      if (s.atMs - since.atMs >= 60_000 || (s === end && since === active[0])) {
        issues.push(`${place}: ${name} stopped updating for ${s.atMs - since.atMs} ms after ${since.atMs} ms`);
        break;
      }
      previous = value;
    }
  }
}

// One unit of precision in the cumulative JS clock, expressed per drawn frame.
const jsResolution = (rows: NativeSample[]) => Math.max(...rows.slice(1).map((s, i) =>
  Number.EPSILON * s.nativeJsMs / (s.nativeDrawn - rows[i].nativeDrawn)));

/** An incomplete run cannot qualify. Return all measured failures together, including a cool start. */
export function measureSoak(text: string) {
  const run = readRun(text);
  const instrument = checkInstrument(run, false);
  run.time("soak complete");
  const issues: string[] = [];
  const glow = new Set<string>();
  let lastMeasured: Sample | undefined;
  const places = PLACES.map((place) => {
    const phase = (name: string) => {
      const start = `${name} ${place}`, end = `${name} end ${place}`;
      const rows = run.between(start, end);
      assert.ok(rows[0].atMs - run.time(start) < STATS_SECONDS * 1500 && run.time(end) - rows.at(-1)!.atMs < STATS_SECONDS * 1500, `${start}: missing stats at phase boundary`);
      checkCounters(rows, start, lastMeasured);
      lastMeasured = rows.at(-1);
      const wrong = run.wrongFramebuffer(start, end);
      if (wrong) issues.push(`${start}: ${wrong.message} at ${wrong.at} ms (need 640x480, drawable 1280x720)`);
      for (const { state: s } of rows) {
        assert.ok(s.screen === "play" && s.atRoot === "false" && s.place === place && s.moving === "" && s.wallpaper === "false", `${start}: wrong place, root or idle camera`);
        if (name !== "active") assert.ok(s.view === "follow" && s.depth === "2.00" && s.rewind === "false", `${name} ${place}: comparison camera moved`);
        // The Tray makes way for Rewind even though the screen stays in Play.
        assert.equal(s.rewind, String(s.view === "why"), `${start}: mismatched Rewind view`);
        assert.ok(s.controls === String((name === "active" && s.rewind === "false") || name === "tray"), `${name} ${place}: wrong controls visibility`);
        if ((s.view === "inside" || s.view === "brain") && Number(s.xray) >= 0.9 && hasGlow(s.glow)) glow.add(s.glow);
      }
      return rows;
    };
    const active = phase("active"), hidden = phase("hidden"), tray = phase("tray"), idle = phase("idle");
    checkExercise(active, place);
    assert.ok([...hidden, ...idle].every((s) => s.state.slot === "sugar"), `${place}: hidden comparison changed tools`);
    assert.deepEqual(new Set(tray.map((s) => s.state.slot)), new Set(["sugar", "bitter"]), `${place}: Tray comparison must alternate Sugar and Bitter`);
    const load = measure(active, place);
    const before = measure(hidden, `hidden ${place}`), after = measure(idle, `idle ${place}`);
    const moving = measure(tray, `tray ${place}`);
    const baseline = (before.jsMs + after.jsMs) / 2;
    const error = jsResolution(tray) + (jsResolution(hidden) + jsResolution(idle)) / 2;
    const extra = (cost: number) => Math.abs(cost - baseline - 0.5) <= error ? 0.5 : cost - baseline;
    const added = extra(moving.jsMs), worstAdded = extra(moving.worstJsMs);
    const requiredSeconds = place === "restaurant" ? 1800 : 60;
    const seconds = atTimeLimit(active[0], active.at(-1)!, requiredSeconds * 1000) ? requiredSeconds : load.seconds;
    const thermalStart = run.starts.get(`active ${place}`) ?? null;
    if (thermalStart === null || thermalStart < 2 || load.firstSampleThermal < 2) issues.push(`${place}: hot start unproven (at start ${thermalStart}, first sample ${load.firstSampleThermal}, need serious or critical)`);
    if (seconds < requiredSeconds) issues.push(`${place}: short run (${rounded(seconds, requiredSeconds)} s)`);
    for (const [phase, result] of Object.entries({ active: load, hidden: before, tray: moving, idle: after })) {
      if (result.minimum2sFps < 30) issues.push(`${place}: ${rounded(result.minimum2sFps, 30)} fps in the slowest 2 s of ${phase}`);
    }
    if (load.minimum10sFps < 30) issues.push(`${place}: ${rounded(load.minimum10sFps, 30)} fps in the slowest 10 s`);
    if (added > 0.5 || worstAdded > 0.5) {
      issues.push(`${place}: Tray added ${rounded(worstAdded, 0.5)} ms per frame in the worst 2 s, ${rounded(added, 0.5)} ms on average (limit 0.5)`);
    }
    const all = [...active, ...hidden, ...tray, ...idle];
    if (all.some(({ state: s }) => s.pixels !== "classic" || s.world !== "640x480" || s.ui !== "1280x720")) issues.push(`${place}: picture reduced or dimensions missing`);
    checkLiveness(active, place, issues);
    return {
      place, thermalStart, ...load, seconds: rounded(seconds, requiredSeconds),
      minimum2sFps: rounded(load.minimum2sFps, 30), minimum10sFps: rounded(load.minimum10sFps, 30),
      hiddenBeforeMinimum2sFps: rounded(before.minimum2sFps, 30), movingTrayMinimum2sFps: rounded(moving.minimum2sFps, 30),
      hiddenAfterMinimum2sFps: rounded(after.minimum2sFps, 30),
      jsMs: rounded(load.jsMs), worstJsMs: rounded(load.worstJsMs), hiddenBeforeMs: rounded(before.jsMs), hiddenAfterMs: rounded(after.jsMs),
      movingTrayMs: rounded(moving.jsMs), addedTrayMs: rounded(added, 0.5), activeMinusHiddenMs: rounded(load.jsMs - baseline),
      worstMovingTrayMs: rounded(moving.worstJsMs), worstAddedTrayMs: rounded(worstAdded, 0.5),
      contactSamples: active.filter(({ state: s }) => s.slot === "feather" && s.stroking === "true").length,
      rewindSamples: active.filter(({ state: s }) => s.rewind === "true").length,
    };
  });
  if (glow.size < 2) issues.push("No changing regional glow observed through the glass");
  if (!instrument.contact && !places.some((p) => p.contactSamples)) issues.push("No Feather contact observed during the run");
  return { instrument, places, issues };
}
