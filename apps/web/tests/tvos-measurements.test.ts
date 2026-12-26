import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkSimulatorInstrument, measureSoak, PLACES, STATS_SECONDS } from "../../../scripts/tvosMeasurements.ts";
import type { Sample, SimulatorFrame } from "../../../scripts/tvosMeasurements.ts";

// The device reports two-second windows. The simulator logs each fresh canvas publication.
type Change = (s: Sample, phase: string, index: number) => void;
const simulator = (change?: Change) => fixture(change, { simulator: true });
function fixture(change?: Change, options: { simulator?: boolean; cafeSamples?: number } = {}) {
  const { simulator: sim, cafeSamples = 901 } = options;
  let at = 1000;
  const lines: string[] = [];
  const log = (text: string) => lines.push(`[js ${at}] ${text}`);
  const mark = (name: string) => log(`drive: ${name}`);
  const readings = (phase: string, count: number, place = "lab") => {
    for (let i = 0; i < count; i++) {
      at += STATS_SECONDS * 1000;
      const stepping = phase === "replay selected" || phase.endsWith("event");
      const replay = phase.startsWith("replay") || stepping;
      const view = replay ? "why" : phase === "inside stroke" ? "inside" :
        phase === "active" ? ["inside", "eyes", "follow", "why", "table"][i % 5] : "follow";
      const air = phase === "air hold" || (phase === "active" && view === "inside" && i % 2);
      const s: Sample = {
        atMs: at, frames: 120, fps: 60, thermalState: 2, memMB: 180 + i * 0.01, drawsPerFrame: 36,
        jsMs: { mean: phase === "tray" ? 2.25 : 2, p95: 5.2, max: 8 },
        execMs: { mean: 8 }, completedIntervalMs: { p95: 33.3 },
        state: {
          drawn: String(Math.floor(at * 0.03)), drawnAt: String(at), eyesUpdates: String(at / 200),
          brain: "running", brainEngine: "native", gl: "ok", flies: "1", calls: "70",
          place, screen: "play", atRoot: "false", moving: "", wallpaper: "false", world: "640x480", ui: "1280x720", pixels: "classic",
          controls: String(view !== "why" && phase !== "idle" && phase !== "hidden"),
          slot: air ? "air" : view === "inside" ? "feather" : phase === "tray" && i % 2 ? "bitter" : "sugar",
          traceIn: "2", puffSpeed: air ? "1300" : "0", stroking: String(view === "inside" && !air),
          whyIndex: phase === "previous event" ? "0" : "1", whyCount: "2", whyNeurons: "", whyCommands: "",
          view, depth: "2.00", xray: view === "inside" ? "1.00" : "0.00",
          glow: phase === "active" ? (i % 2 ? "bristles:0.51" : "bristles:0.43") : "",
          rewind: String(view === "why"), why: view === "why" ? "nothing" : "", whyPlaying: String(phase === "replay playing" || stepping),
          whyAt: phase === "replay playing" ? String(i * 0.5) : phase === "replay scrub" ? "2.90" : "0.20",
        },
      };
      if (sim) {
        Object.assign(s.state, { edition: "tv", visit: "-1", table: "", everyone: "", autoJoin: "", weather: "clear", wet: "0.00" });
        if (phase === "inside stroke") s.state.touch = "1.000";
        if (phase === "eyes") Object.assign(s.state, { view: "eyes", depth: "4.00", eyes: "brain", eyesView: "eyes" });
        change?.(s, phase, i);
        const cues: SimulatorFrame["cues"] = phase === "inside stroke" ? [["tool", 1], ["land", 1], ["stop", 1], ["feather", 1]]
          : air ? [["air", i ? 1300 : 550]] : phase === "release" ? [["quiet", 0]] : phase === "eyes" ? [["end", 1]] : [];
        log(`frame ${JSON.stringify({ state: s.state, memMB: s.memMB, drawsPerFrame: s.drawsPerFrame, cues })}`);
      } else {
        change?.(s, phase, i);
        log(`stats ${JSON.stringify(s)}`);
      }
    }
    at += 100;
  };
  mark("fade start");
  at += 8250;
  mark("fade end");
  log("input: Back at the root goes to tvOS, which leaves the app");
  mark("inside stroke"); readings("inside stroke", 2); mark("stroke end");
  mark("air hold"); readings("air hold", 2); mark("air release");
  if (sim) { readings("release", 1); readings("eyes", 1); }
  mark("replay playing"); readings("replay playing", 2); mark("replay stop");
  mark("replay paused"); readings("replay paused", 2);
  mark("replay scrub"); readings("replay scrub", 1);
  mark("replay reverse"); readings("replay reverse", 1);
  mark("replay end"); readings("replay selected", sim ? 1 : 2);
  mark("previous event"); readings("previous event", sim ? 1 : 2);
  mark("next event"); readings("next event", sim ? 1 : 2); mark("events end");
  mark("instrument complete");
  if (sim) {
    mark("done");
    return lines.join("\r\n");
  }
  for (const place of PLACES) {
    for (const phase of ["active", "hidden", "tray", "idle"]) {
      mark(`${phase} ${place}`);
      readings(phase, phase === "active" ? (place === "restaurant" ? cafeSamples : 31) : 12, place);
      mark(`${phase} end ${place}`);
    }
  }
  mark("soak complete"); mark("done");
  return lines.join("\r\n");
}

test("C1 measures rendered frames, isolates the moving Tray and reports early/late memory", () => {
  const r = measureSoak(fixture((s, phase, i) => {
    if (phase === "hidden") { s.frames = 60; s.jsMs.mean = 3.8; }
    if (phase === "idle") s.jsMs.mean = 2.1;
    if (!i) s.jsMs.mean = 100; // The first window overlaps the previous phase.
  }));
  assert.deepEqual(r.issues, []);
  assert.equal(r.places.length, 4);
  for (const p of r.places) {
    assert.equal(p.thermalStart, 2);
    assert.equal(p.fps, 30);
    assert.equal(p.minimum2sFps, 30);
    assert.equal(p.minimum10sFps, 30);
    assert.equal(p.hiddenBeforeMinimum2sFps, 30);
    assert.equal(p.movingTrayMinimum2sFps, 30);
    assert.equal(p.hiddenAfterMinimum2sFps, 30);
    assert.equal(p.seconds, p.place === "restaurant" ? 1800 : 60);
    assert.equal(p.jsMs, 4);
    assert.equal(p.hiddenBeforeMs, 3.8);
    assert.equal(p.hiddenAfterMs, 4.2);
    assert.equal(p.movingTrayMs, 4.5);
    assert.equal(p.addedTrayMs, 0.5);
    assert.equal(p.worstMovingTrayMs, 4.5);
    assert.equal(p.worstAddedTrayMs, 0.5);
    assert.ok(p.contactSamples > 0 && p.rewindSamples > 0);
    assert.ok(p.earlyMB < p.lateMB && p.lateMB <= p.peakMB);
  }
});

test("a two-second drop to 15 fps fails even among 40 fps draws in every phase", () => {
  const phases = ["active", "hidden", "tray", "idle"];
  const r = measureSoak(fixture((s, phase, i) => {
    if (!phases.includes(phase)) return;
    const slow = PLACES[phases.indexOf(phase)] === s.state.place && i >= 5;
    s.state.drawn = String(Math.floor(s.atMs * 0.04) - (slow ? 50 : 0));
    if (slow && i === 5) s.jsMs.mean = 0.75;
  }));
  const [active, before, moving, after] = r.places;
  assert.equal(active.minimum2sFps, 15);
  assert.equal(active.minimum10sFps, 35);
  assert.equal(before.hiddenBeforeMinimum2sFps, 15);
  assert.equal(moving.movingTrayMinimum2sFps, 15);
  assert.equal(after.hiddenAfterMinimum2sFps, 15);
  assert.equal(r.issues.length, 4);
  for (const [i, place] of PLACES.entries()) {
    assert.match(r.issues[i], new RegExp(`${place}: 15 fps .*2 s.*${phases[i]}`));
  }
});

test("one costly Tray window cannot hide in the mean or use another place's baseline", () => {
  const r = measureSoak(fixture((s, phase, i) => {
    if (s.state.place !== "restaurant") return;
    if (phase === "hidden") s.jsMs.mean = 2.4;
    if (phase === "idle") s.jsMs.mean = 2.6;
    if (phase === "tray") s.jsMs.mean = i === 11 ? 3.5 : 2.6;
  }));
  const cafe = r.places.at(-1)!;
  assert.equal(cafe.addedTrayMs, 0.364);
  assert.equal(cafe.worstMovingTrayMs, 7);
  assert.equal(cafe.worstAddedTrayMs, 2);
  assert.equal(r.issues.length, 1);
  assert.match(r.issues[0], /restaurant: Tray added 2 ms .*worst 2 s/);
});

test("Tray windows charge their own callback count at their own draw rate", () => {
  const r = measureSoak(fixture((s, phase, i) => {
    if (phase !== "tray") return;
    // 30 draws/s in the first complete window, then 40. Only Lab still
    // receives 60 callbacks/s during the slowdown.
    s.state.drawn = String(Math.floor(s.atMs * 0.04) - (i ? 20 : 0));
    s.jsMs.mean = 2.8;
    if (i === 1 && s.state.place !== "lab") {
      s.frames = 60;
      s.jsMs.mean = 4.2;
    }
  }));
  assert.equal(r.issues.length, 1);
  assert.match(r.issues[0], /lab: Tray added 1.6 ms/);
  assert.equal(r.places[0].movingTrayMinimum2sFps, 30);
  assert.equal(r.places[0].addedTrayMs, 0.298);
  assert.equal(r.places[0].worstAddedTrayMs, 1.6);
  assert.equal(r.places[1].worstAddedTrayMs, 0.2);
});

test("two seconds of host callbacks are charged at the actual draw rate despite uneven canvas publications", () => {
  const r = measureSoak(fixture((s, phase, i) => {
    if (phase !== "tray") return;
    // The game publishes at most five times a second. Here it drew 54 then 66 frames
    // in 1.8 then 2.2 s, while each host report still covers 120 callbacks over 2 s.
    if (i === 1) {
      s.state.drawnAt = String(s.atMs - 200);
      s.state.drawn = String(Number(s.state.drawn) - 6);
    }
  }));
  assert.deepEqual(r.issues, []);
  for (const p of r.places) {
    assert.equal(p.movingTrayMinimum2sFps, 30);
    assert.equal(p.worstAddedTrayMs, 0.5);
  }
});

test("rounding for display cannot qualify a slow interval, short run or excessive Tray cost", () => {
  const r = measureSoak(fixture((s, phase, i) => {
    if (s.state.place !== "lab") return;
    if (phase === "active" && (i === 0 || i === 5 || i === 30)) {
      s.state.drawnAt = String(s.atMs - (i === 30 ? 0.02 : 0.01));
    }
    if (phase === "tray") {
      s.jsMs.mean = 3;
      s.state.drawn = String(Math.floor(s.atMs * 0.04));
      if (i === 1) s.state.drawnAt = String(s.atMs - 0.1);
    }
  }));
  const issues = r.issues.join("\n");
  assert.match(issues, /lab: short run/);
  assert.match(issues, /slowest 2 s/);
  assert.match(issues, /slowest 10 s/);
  assert.match(issues, /lab: Tray added/);
  const lab = r.places[0];
  assert.ok(lab.seconds < 60 && lab.minimum2sFps < 30 && lab.minimum10sFps < 30);
  assert.equal(lab.addedTrayMs, 0.5);
  assert.ok(lab.worstAddedTrayMs > 0.5);
});

test("exactly 30 fps and +0.5 ms still qualify with decimal host and canvas timestamps", () => {
  const r = measureSoak(fixture((s, phase) => {
    s.state.drawnAt = (s.atMs - 0.99).toFixed(2);
    s.jsMs.mean = phase === "tray" ? 1.29 : 1.04;
  }));
  assert.deepEqual(r.issues, []);
  for (const p of r.places) {
    assert.equal(p.minimum2sFps, 30);
    assert.equal(p.worstAddedTrayMs, 0.5);
  }
});

test("a cool start, JS overrun, brief slowdown and smaller world cannot vanish into overall means", () => {
  const r = measureSoak(fixture((s, phase, i) => {
    if (s.state.place !== "restaurant") return;
    if (phase === "tray") s.jsMs.mean = 2.26;
    if (phase !== "active") return;
    if (!i) s.thermalState = 0;
    if (i === 420) s.state.world = "320x240";
    if (i > 450) s.state.drawn = String(Number(s.state.drawn) - 30);
  }));
  const issues = r.issues.join("\n");
  assert.match(issues, /restaurant: hot start unproven/);
  assert.match(issues, /restaurant: picture reduced/);
  assert.match(issues, /restaurant: 27 fps/);
  assert.match(issues, /restaurant: Tray added 0.52 ms/);
});

test("a missing log tail, driver timeout or stale frame counter cannot produce a measurement", () => {
  const good = fixture();
  assert.throws(() => measureSoak(good.replace("drive: done", "")), /missing "drive: done"/);
  assert.throws(() => measureSoak(good.replace("drive: done", "warn: drive: timed out waiting for controls")), /timed out/);
  assert.throws(() => measureSoak(good.replace("drive: done", "error: Uncaught Error")), /Uncaught/);
  assert.throws(() => measureSoak(fixture((s, phase) => {
    if (phase === "active") s.state.drawnAt = "1000";
  })), /stale frame counter/);
});

test("Café must start hot and stay under load for the entire half hour", () => {
  const log = fixture(undefined, { cafeSamples: 900 }).replace(/(\[js \d+\] )drive: active restaurant/, "$1thermal state: fair\n$1drive: active restaurant");
  const r = measureSoak(log);
  const cafe = r.places.at(-1)!;
  assert.equal(cafe.thermalStart, 1);
  assert.equal(cafe.firstSampleThermal, 2);
  assert.equal(cafe.seconds, 1798);
  assert.match(r.issues.join("\n"), /restaurant: hot start unproven/);
  assert.match(r.issues.join("\n"), /restaurant: short run/);
  assert.throws(() => measureSoak(fixture((s, phase, i) => {
    if (phase === "active" && i > 420 && s.state.view === "eyes") s.state.view = "follow";
  })), /missing eyes/);
  assert.throws(() => measureSoak(fixture((s, phase) => {
    if (phase === "tray") s.state.controls = "false";
  })), /wrong controls visibility/);
  assert.throws(() => measureSoak(fixture((s, phase) => {
    if (phase === "tray") s.state.slot = "sugar";
  })), /must alternate/);
  assert.throws(() => measureSoak(fixture((s, phase) => {
    if (phase === "active") s.state.puffSpeed = "0";
  })), /exercising Air/);
});

test("TV stats during a Rewind press can show either side of the transition", () => {
  const log = fixture((s, phase, i) => {
    if (i) return;
    if (phase === "replay selected") s.state.whyPlaying = "false";
    if (phase === "previous event") s.state.whyIndex = "1";
    if (phase === "next event") s.state.whyIndex = "0";
  });
  // The last old selection and the mark before Right can share the same timestamp.
  const tied = log.replace(/(\[js (\d+)\] stats .+\r\n)\[js \d+\] drive: next event/, "$1[js $2] drive: next event");
  assert.notEqual(tied, log);
  assert.deepEqual(measureSoak(tied).issues, []);
  // Or the first report, 75 ms into the Right press, can already show the next event.
  const good = fixture();
  const early = good.replace(/\[js \d+\] drive: next event\r\n\[js (\d+)\] stats/, (_, at) =>
    `[js ${Number(at) - 75}] drive: next event\r\n[js ${at}] stats`);
  assert.notEqual(early, good);
  assert.deepEqual(measureSoak(early).issues, []);
  assert.throws(() => measureSoak(fixture((s, phase, i) => {
    if (phase === "next event" && !i) s.state.whyPlaying = "false";
  })), /kept playing/);
  assert.throws(() => measureSoak(fixture((s, phase, i) => {
    if (phase === "previous event" && !i) s.state.whyCommands = "feed";
  })), /command labels/);
});

test("TV playback needs real movement on the same event, even if Select then pauses at the clip end", () => {
  assert.throws(() => measureSoak(fixture((s, phase, i) => {
    if (phase === "replay playing" && !i) s.state.whyIndex = "0";
  })), /one event/);
  assert.throws(() => measureSoak(fixture((s, phase, i) => {
    if (phase === "replay playing") s.state.whyAt = i ? "0.00" : "-0.00";
  })), /Rewind played/);
  assert.throws(() => measureSoak(fixture((s, phase) => {
    if (phase === "replay reverse") s.state.whyAt = "0.50";
  })), /thumb scrubbed/);
  assert.deepEqual(measureSoak(fixture((s, phase) => {
    if (phase === "replay paused") s.state.whyAt = "2.90";
  })).issues, []);
});

test("TV event observations must show both clicks and continued playback after the inputs settle", () => {
  for (const step of ["replay selected", "previous event", "next event"]) {
    assert.throws(() => measureSoak(fixture((s, phase, i) => {
      if (phase === step && i === 1) s.state.whyPlaying = "false";
    })), /kept playing/);
    assert.throws(() => measureSoak(fixture((s, phase, i) => {
      if (phase === step && i === 1) s.state.whyIndex = phase === "previous event" ? "1" : "0";
    })), /stepped between recorded events|starting event/);
  }
});

test("Rewind checks the selected event and matches recorded actions to their own labels", () => {
  const action = simulator((s, phase) => {
    if (phase === "previous event") Object.assign(s.state, { why: "feed", whyCommands: "feed", whyNeurons: "MN9" });
  });
  assert.equal(checkSimulatorInstrument(action).replay, "nothing");
  assert.throws(() => checkSimulatorInstrument(action.replace('"whyNeurons":"MN9"', '"whyNeurons":"MDN"')), /neuron labels/);
  assert.throws(() => checkSimulatorInstrument(action.replace('"whyCommands":"feed"', '"whyCommands":"walk"')), /command labels/);
  assert.throws(() => checkSimulatorInstrument(action.replace('"whyIndex":"0"', '"whyIndex":"1"')), /stepped between recorded events/);
  assert.throws(() => checkSimulatorInstrument(simulator((s, phase) => {
    if (phase === "replay selected") s.state.whyIndex = "0";
  })), /starting event/);
});

test("the offline CLI emits the report even when a short run fails qualification", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tvos-measurement-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "performance.log");
  const analyze = (log: string) => {
    writeFileSync(file, log);
    const result = spawnSync(process.execPath, [join(import.meta.dirname, "../../../scripts/tvosSoak.ts"), "--analyze", file], { encoding: "utf8" });
    assert.equal(result.status, 1, result.stderr);
    return JSON.parse(result.stdout);
  };
  const report = analyze(fixture(undefined, { cafeSamples: 31 }));
  assert.deepEqual(report.issues, ["restaurant: short run (60 s)"]);
  assert.equal(report.places.at(-1).seconds, 60);
  assert.match(analyze("[js 50] drive: fade start").issues[0], /missing "drive: done"/);
});

test("only a hardware run can qualify and must meet the original fade deadline", () => {
  const slow = (text: string) => text.replace("[js 9250] drive: fade end", "[js 11500] drive: fade end");
  assert.equal(checkSimulatorInstrument(slow(simulator())).fadeMs, 10500);
  assert.throws(() => measureSoak(slow(fixture())), /controls faded/);
  assert.throws(() => measureSoak(simulator()), /no stats/);
  assert.throws(() => checkSimulatorInstrument(fixture()), /no fresh frames/);
});

test("simulator observations require advancing frames, a solo TV, dry weather, visible Eyes and haptic signals", () => {
  const good = simulator();
  assert.throws(() => checkSimulatorInstrument(simulator((s) => { s.state.drawn = "1"; })), /stale simulator frame/);
  for (const bad of [{ visit: "0" }, { table: "yes" }, { everyone: "yes" }, { autoJoin: "waiting" }, { edition: "rooms" }]) {
    assert.throws(() => checkSimulatorInstrument(simulator((s) => Object.assign(s.state, bad))), /solo table/);
  }
  assert.throws(() => checkSimulatorInstrument(simulator((s) => { s.state.wet = "1.00"; })), /dry stand-in/);
  assert.throws(() => checkSimulatorInstrument(simulator((s) => { s.state.eyesView = "hidden"; })), /Eyes showed/);
  assert.throws(() => checkSimulatorInstrument(simulator((s) => { s.state.stroking = "false"; })), /contact Inside/);
  assert.throws(() => checkSimulatorInstrument(simulator((s) => { s.state.touch = "0.000"; })), /contact Inside/);
  assert.throws(() => checkSimulatorInstrument(good.replace('["air",550]', '["air",1300]')), /ramp up/);
  assert.throws(() => checkSimulatorInstrument(good.replace('["end",1]', '["end",1],["hum",42]')), /unmeasured regions/);
  for (const event of ["tool", "stop", "end", "land", "feather", "quiet", "air"]) {
    assert.throws(() => checkSimulatorInstrument(good.replaceAll(`["${event}",`, '["absent",')), /haptic|quiet/);
  }
});

test("real-brain runs need visible region activity", () => {
  const good = fixture();
  const dark = fixture((s) => { s.state.glow = ""; });
  assert.ok(measureSoak(dark).issues.some((s) => s.includes("glow")));
  assert.ok(measureSoak(good.replaceAll("bristles:0.43", "bristles:0.51")).issues.some((s) => s.includes("glow")));
  assert.throws(() => measureSoak(good.replace("bristles:0.43", "bristles:1.01")), /regional glow/);
  assert.throws(() => measureSoak(good.replace("bristles:0.43", "nonexistent:0.43")), /regional glow/);
  assert.ok(measureSoak(fixture((s) => { s.state.stroking = "false"; })).issues.some((s) => s.includes("contact")));
});

test("the stand-in stays dark and the playhead must move, pause and scrub", () => {
  const good = simulator();
  assert.equal(checkSimulatorInstrument(good).fadeMs, 8250);
  // A draw and the next input can be logged in the same millisecond.
  const simultaneous = good.replace(/\[js (\d+)\]/g, (stamp, at) => Number(at) > 9250 ? "[js 9250]" : stamp);
  assert.equal(checkSimulatorInstrument(simultaneous).fadeMs, 8250);
  assert.throws(() => checkSimulatorInstrument(good.replace("[js 9250] drive: fade end", "[js 2000] drive: fade end")), /faded/);
  assert.throws(() => checkSimulatorInstrument(good.replace("Back at the root", "unhandled")), /Back on the Shelf/);
  assert.throws(() => checkSimulatorInstrument(simulator((s) => { s.state.glow = "bristles:0.30"; })), /fabricated/);
  assert.throws(() => checkSimulatorInstrument(simulator((s, phase) => {
    if (phase === "replay scrub") s.state.whyAt = "0.20";
    if (phase === "replay reverse") s.state.whyAt = "0.00";
  })), /scrubbed forward/);
  for (const [bad, reason] of [["replay playing", "Rewind played"], ["replay paused", "held the playhead"], ["replay scrub", "thumb scrubbed"]]) {
    assert.throws(() => checkSimulatorInstrument(simulator((s, phase, i) => {
      if (phase === bad) s.state.whyAt = bad === "replay paused" ? String(i) : "0.20";
    })), new RegExp(reason));
  }
});
