import assert from "node:assert/strict";
import { test } from "node:test";
import { IDLE_SECONDS } from "../src/instrument.ts";
import { TRAY_TOOLS } from "../src/tools/hands.ts";
import { PLACES, STATS_SECONDS } from "../../../scripts/tvosMeasurements.ts";
import { driveMs, instrumentDrive, soakConfig } from "../../../scripts/tvosSoak.ts";
import type { InstrumentStep } from "../../../scripts/tvosSoak.ts";

const marker = (drive: InstrumentStep[], message: string) => {
  const index = drive.findIndex(([kind, label]) => kind === "log" && label === message);
  assert.notEqual(index, -1, message);
  return index;
};
const segment = <T extends InstrumentStep>(drive: T[], from: string, to: string) => drive.slice(marker(drive, from) + 1, marker(drive, to));
const waits = (drive: InstrumentStep[]) => drive.flatMap((step) => step[0] === "wait" ? [step[1]] : []);

test("the TV runs the instrument in a fresh profile with Restaurant explicitly enabled and real hardware readings", () => {
  const config = soakConfig();
  const url = new URL(config.url);
  assert.equal(url.searchParams.get("soak"), "1");
  assert.ok(url.searchParams.has("alone"));
  assert.deepEqual(PLACES, ["lab", "picnic", "windowsill", "restaurant"]);
  assert.equal(config.logFile, true);
  assert.equal(config.instrumentSoak, true);
  assert.equal(config.stats, STATS_SECONDS);
  assert.ok(config.storage && config.storage !== soakConfig().storage);
  for (const key of ["thermal", "profile", "gpuTiming", "glDebug"]) assert.ok(!(key in config));
  const check = instrumentDrive();
  assert.deepEqual(config.drive.slice(0, check.length), check);
  assert.ok(config.drive.every(([kind]) => ["log", "wait", "press", "swipe", "touch", "sleep"].includes(kind)));
  assert.deepEqual(segment(check, "inside stroke", "stroke end"), [["press", "Enter", 6000]]);
  assert.deepEqual(segment(check, "air hold", "air release"), [["press", "Enter", 6000]]);
  assert.deepEqual(waits(check)[0], { ready: "true" });
  const first = waits(check)[1];
  assert.deepEqual([first.screen, first.focus, first.brain, first.brainEngine, first.flies, first.slot, first.view, first.depth],
    ["play", "", "running", "native", "1", "sugar", "follow", "2.00"]);
  assert.deepEqual(config.drive.at(-1), ["log", "soak complete"]);
  assert.ok(JSON.stringify(config).length < 128 * 1024, "the whole default drive travels in one launch argument");
  for (const minutes of [1, Number.NaN, Infinity, -1]) assert.throws(() => soakConfig(minutes), /--minutes/);
  assert.throws(() => soakConfig(30, -1), /--warmup/);
  assert.ok(!soakConfig(2, 0).drive.some(([kind, name]) => kind === "log" && name === "warmup"));
});

test("Reduce Motion gets an explicit Select only after the clip opens paused", () => {
  const drive = instrumentDrive();
  const start = drive.findIndex(step => step[0] === "press" && step[3] === "reducedMotion");
  assert.ok(start > 0);
  const opening = drive.slice(start - 2, start + 2);
  assert.deepEqual(opening[0], ["press", "MediaPlayPause"]);
  const state = { screen: "play", atRoot: "false", rewind: "true", view: "why" };
  assert.deepEqual(opening[1], ["wait", state]);
  assert.deepEqual(opening[2], ["press", "Enter", 100, "reducedMotion"]);
  assert.deepEqual(opening[3], ["wait", { ...state, whyPlaying: "true" }]);
  assert.equal(driveMs(opening), 150, "the shortest drive omits the conditional Select");
  assert.ok(!instrumentDrive("simulator").some(step => step[0] === "press" && step[3]));
});

test("each Rewind observation closes before the next gesture can change the published event", () => {
  for (const drive of [instrumentDrive(), instrumentDrive("simulator")]) {
    const observe = drive.some(([kind]) => kind === "frames") ? ["frames", 3] : ["sleep", 3000];
    assert.deepEqual(segment(drive, "replay end", "previous event").slice(-2), [["press", "ArrowRight"], observe]);
    assert.deepEqual(segment(drive, "previous event", "next event"), [["press", "ArrowLeft"], observe]);
    assert.deepEqual(segment(drive, "next event", "events end"), [["press", "ArrowRight"], observe]);
    for (const [from, to] of [["replay scrub", "replay reverse"], ["replay reverse", "replay end"]]) {
      const scrub = segment(drive, from, to);
      assert.deepEqual(scrub.map(([kind]) => kind), ["touch", "touch", "touch", observe[0]]);
      assert.deepEqual(scrub.at(-1), observe);
    }
  }
});

test("the simulator holds through real contact and full air, and samples distinct frames in each replay phase", () => {
  const drive = instrumentDrive("simulator");
  assert.ok(!drive.some(([kind]) => kind === "sleep"));
  const mixed = segment(drive, "mixed input", "mixed input end");
  assert.deepEqual(mixed, segment(instrumentDrive(), "mixed input", "mixed input end").slice(0, 12));
  for (const [start, end, key, value] of [["inside stroke", "stroke end", "stroking", "true"], ["air hold", "air release", "puffSpeed", "1300"]]) {
    const hold = segment(drive, start, end);
    assert.deepEqual(hold[0], ["select", true]);
    assert.deepEqual(hold.at(-1), ["select", false]);
    assert.equal(waits(hold)[0][key], value);
    assert.equal(hold.at(-2)?.[0], "frames");
  }
  for (const name of ["replay playing", "replay paused", "replay scrub", "replay reverse", "previous event", "next event"]) {
    const observe = drive.slice(marker(drive, name) + 1).find(([kind]) => kind === "frames" || kind === "log")!;
    assert.equal(observe[0], "frames");
    assert.ok(observe[1] >= 2);
  }
  const states = waits(drive);
  assert.ok(states.some((s) => s.wallpaper === "true" && s.controls === "false"));
  assert.ok(states.some((s) => s.focus === "about"));
  assert.ok(states.some((s) => s.pointer === "free"));
  assert.deepEqual(states.filter((s) => s.place).map((s) => s.place), ["lab", "lab", "picnic", "lab"]);
});

test("holding Up stops at Brain through glass before a separate Up opens Eyes", () => {
  for (const drive of [instrumentDrive(), instrumentDrive("simulator")]) {
    const i = drive.findIndex(step => step[0] === "wait" && step[1].view === "brain");
    assert.ok(i > 1);
    const [inside, brain, eyes] = waits(drive.slice(i - 2, i + 4));
    assert.deepEqual([inside.view, inside.depth], ["inside", "3.00"]);
    assert.deepEqual([brain.view, brain.depth, brain.xray, brain.eyesView], ["brain", "4.00", "1.00", "hidden"]);
    assert.deepEqual([eyes.view, eyes.depth, eyes.eyesView], ["eyes", "5.00", "eyes"]);
    assert.deepEqual(drive[i - 1], ["press", "ArrowUp", 650]);
    assert.deepEqual(drive[i + 1], drive.some(([kind]) => kind === "frames") ? ["frames", 3] : ["sleep", 3000]);
    assert.deepEqual(drive[i + 2], ["press", "ArrowUp"]);
  }
});

test("the simulator lifts before idle and checks each wake before the thumb can wake the game itself", () => {
  const drive = instrumentDrive("simulator").filter(([kind]) => kind !== "log");
  const keys: string[] = [];
  for (const [i, step] of drive.entries()) {
    if (step[0] !== "wake") continue;
    keys.push(step[1]);
    assert.deepEqual(drive[i - 2], ["touch", 0.2, 0.1, false]);
    const hidden = waits([drive[i - 1]])[0];
    assert.equal(hidden.controls, "false");
    assert.equal(hidden.wallpaper, String(step[1] === "Enter"));
    assert.deepEqual(drive[i + 1], ["touch", 0.2, 0.1, true]);
    const visible = waits([drive[i + 2]])[0];
    assert.equal(visible.controls, "true");
    assert.equal(visible.slot, "sugar");
    if (step[1] === "Enter") assert.equal(visible.food, "0");
    if (step[1] === "ArrowRight") assert.equal(step[2], 650);
  }
  assert.deepEqual(keys, ["ArrowRight", "MediaPlayPause", "Escape", "Enter"]);
});

test("each of 100 swipes is paired with one checked click, never a stale canvas state", () => {
  const mixed = segment(instrumentDrive(), "mixed input", "mixed input end");
  assert.equal(mixed.length, 300);
  const directions = new Set<string>();
  let slot = 0;
  for (let i = 0; i < mixed.length; i += 3) {
    const [swipe, click, check] = mixed.slice(i, i + 3);
    assert.equal(swipe[0], "swipe");
    assert.equal(click[0], "press");
    assert.notEqual(swipe[1], click[1]);
    directions.add(swipe[1]);
    assert.ok(click[1] === "ArrowLeft" || click[1] === "ArrowRight");
    slot = (slot + (click[1] === "ArrowLeft" ? 4 : 1)) % TRAY_TOOLS.length;
    assert.deepEqual(check, ["wait", { slot: TRAY_TOOLS[slot].id, depth: "2.00" }]);
  }
  assert.equal(slot, 0);
  assert.deepEqual([...directions].sort(), ["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp"]);
});

test("the drive distinguishes the eight-second fade from the idle camera, and verifies both first presses", () => {
  const drive = instrumentDrive();
  const end = marker(drive, "fade end");
  assert.deepEqual(drive[end - 1], ["wait", { controls: "false", wallpaper: "false" }, 15_000]);
  assert.deepEqual([drive[end + 1], drive[end + 3]], [["press", "ArrowRight", 650], ["press", "ArrowRight"]]);
  assert.deepEqual(waits(drive.slice(end, end + 5)).map((s) => [s.slot, s.controls]), [["sugar", "true"], ["bitter", "true"]]);
  const watching = drive.findIndex((s) => s[0] === "wait" && s[1].wallpaper === "true");
  assert.ok(watching > end);
  assert.deepEqual(drive[watching + 1], ["press", "Enter"]);
  const after = waits(drive.slice(watching + 1));
  assert.deepEqual(after.filter((s) => s.food).map((s) => s.food), ["0", "0", "1", "2"]);
  assert.deepEqual(after.filter((s) => s.food).map((s) => s.slot), ["sugar", "bitter", "sugar", "bitter"]);
});

test("Rewind stays in Play, Back belongs to tvOS only on the Shelf, and swipes there move focus", () => {
  const drive = instrumentDrive();
  const states = waits(drive);
  for (const s of states.filter((s) => s.screen)) assert.equal(s.atRoot, s.screen === "shelf" ? "true" : "false");
  assert.ok(states.some((s) => s.screen === "about"));
  const replay = states.filter((s) => s.rewind === "true");
  assert.ok(replay.every((s) => s.screen === "play" && s.view === "why"));
  assert.deepEqual(replay.map((s) => s.whyPlaying), [undefined, "true", "false", "true", undefined]);
  for (const [i, s] of drive.entries()) {
    if (s[0] !== "swipe" || i < marker(drive, "mixed input end")) continue;
    const next = drive[i + 1];
    assert.equal(next[0], "wait");
    assert.equal(next[1].focus, s[1] === "ArrowRight" ? "place:picnic" : "place:lab");
  }
  assert.ok(states.some((s) => s.place === "picnic" && s.moving === ""));
  assert.deepEqual(states.filter((s) => s.place).map((s) => s.place), ["lab", "lab", "picnic", "lab"]);
  assert.ok(states.some((s) => s.pointer === "free"));
  assert.ok(states.some((s) => s.xray === "0.00"));
});

test("each world gets the full controls in motion and a fixed-view JS comparison, with half an hour in Restaurant alone", () => {
  const { drive } = soakConfig();
  assert.ok(driveMs(segment(drive, "warmup", "active lab")) >= 5 * 60_000);
  for (const place of PLACES) {
    const start = marker(drive, `active ${place}`);
    const arrival = waits(drive.slice(0, start)).at(-1)!;
    assert.deepEqual([arrival.screen, arrival.place, arrival.moving, arrival.slot], ["play", place, "", "sugar"]);
    const active = segment(drive, `active ${place}`, `active end ${place}`);
    const seconds = place === "restaurant" ? 1800 : 60;
    assert.ok(driveMs(active) >= (seconds + 2 * STATS_SECONDS) * 1000, place);
    let idle = 0, slot = "sugar";
    const uses = new Set<string>();
    for (const step of active) {
      if (step[0] === "sleep") idle += step[1];
      if (step[0] === "wait" && step[1].slot) slot = step[1].slot;
      if (step[0] === "press" && step[1] === "Enter") {
        uses.add(slot);
        if (slot === "air" || slot === "feather") assert.ok((step[2] ?? 0) > 1200);
      }
      if (["press", "touch", "swipe"].includes(step[0])) idle = 0;
      assert.ok(idle < 1000 * IDLE_SECONDS);
    }
    assert.deepEqual([...uses], TRAY_TOOLS.map((tool) => tool.id));
    const stops = new Set(waits(active).map((s) => s.view).filter(Boolean));
    assert.deepEqual([...stops].sort(), ["brain", "eyes", "follow", "inside", "table"]);
    assert.ok(waits(active).some((s) => s.rewind === "true"));
    assert.ok(waits(active).some((s) => s.rewind === "false"));
    for (const name of ["hidden", "idle", "tray"]) {
      const phase = segment(drive, `${name} ${place}`, `${name} end ${place}`);
      assert.ok(driveMs(phase) >= 24_000);
      const inputs = phase.filter((s) => s[0] === "press");
      if (name === "tray") {
        assert.ok(inputs.length >= 20);
        assert.ok(inputs.every((s) => s[1] === "ArrowRight" || s[1] === "ArrowLeft"));
      } else assert.ok(phase.every((s) => s[0] === "sleep"));
    }
  }
});
