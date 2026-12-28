// Detached tvOS run. The launch config goes through Remote.mm just as the remote does.
// --minutes measures uninterrupted activity at Café after the other places. --warmup
// plays there first. Only observed heat counts. Build with FLIES_ICLOUD=0 and the real brain.
// Copy Library/Caches/performance.log from the app container before launching again.
// npm run tvos:soak -- --analyze /tmp/fly-performance.log
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { PLACES, STATS_SECONDS, measureSoak } from "./tvosMeasurements.ts";

type Arrow = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";
type Key = Arrow | "Enter" | "Escape" | "MediaPlayPause";
type State = Record<string, string>;
type Step =
  | ["wait", State, number?] | ["press", Key, number?, "reducedMotion"?] | ["swipe", Arrow]
  | ["touch", number, number, boolean] | ["sleep", number] | ["log", string];

/** Only the simulator fixture can follow an input across individual game frames. */
export type InstrumentStep = Step | ["select", boolean] | ["frames", number] | ["wake", Key, number];

const wait = (state: State, timeout?: number): Step => timeout ? ["wait", state, timeout] : ["wait", state];
const press = (key: Key, hold?: number): Step => hold ? ["press", key, hold] : ["press", key];
const swipe = (key: Arrow): Step => ["swipe", key];
const log = (message: string): Step => ["log", message];
const sample = (ms: number): Step => ["sleep", ms];
const slide = (from: number, to: number): Step[] => [
  ["touch", from, 0.1, true], ["touch", to, 0.1, true], ["touch", to, 0.1, false],
];
const play = { screen: "play", atRoot: "false", rewind: "false", controls: "true", wallpaper: "false" };
const fly = { ...play, depth: "2.00", view: "follow" };
const brain = { depth: "4.00", view: "brain" };
const eyes = { depth: "5.00", view: "eyes" };
const sugar = { ...fly, slot: "sugar", tool: "feed", variant: "sugar" };
const rewind = { screen: "play", atRoot: "false", rewind: "true", view: "why" };
const shelf = (place: string) => wait({ screen: "shelf", atRoot: "true", focus: `place:${place}` });
const arrival = (place: string) => wait({ ...sugar, place, moving: "" }, 180_000);
const row = (focus: string) => wait({ screen: "shelf", focus, atRoot: "true" });
const clicks = (key: Key, count: number) => Array.from({ length: count }, () => press(key));

export const soakUrl = "http://fly.local/?soak=1&alone";

/** The device measures wall time. In software GL a single frame can outlast the whole hold. */
export function instrumentDrive(): Step[];
export function instrumentDrive(target: "simulator"): InstrumentStep[];
export function instrumentDrive(target?: "simulator"): InstrumentStep[] {
  const sim = target === "simulator";
  const observe = (ms: number): InstrumentStep => sim ? ["frames", 3] : sample(ms);
  // Both hosts can publish the new state before the press returns. Close the
  // previous observation first, then give the next one time to settle.
  const replayInput = (name: string, ...steps: Step[]): InstrumentStep[] => [log(name), ...steps, observe(3000)];
  const hold = (until: State): InstrumentStep[] => sim
    ? [["select", true], wait(until), ["frames", 2], ["select", false]]
    : [press("Enter", 6000)];
  // A single software frame can outlast the idle delay. Keep a thumb still on the
  // surface between checks. It must lift before idle, and only return after a real wake.
  const thumb = (down: boolean): Step[] => sim ? [["touch", 0.2, 0.1, down]] : [];
  const wake = (key: Key, ms?: number): InstrumentStep[] => sim
    ? [["wake", key, ms ?? 100], ...thumb(true)] : [press(key, ms)];
  const hidden = wait({ controls: "false", wallpaper: "false" }, 15_000);
  // Measure from the last input, the click on hardware or the thumb lifting on the simulator.
  const fade = sim
    ? [press("ArrowRight"), wait(sugar), log("fade start"), ...thumb(false)]
    : [log("fade start"), press("ArrowRight"), wait(sugar)];
  const drive: InstrumentStep[] = [
    wait({ ready: "true" }, 180_000), ...thumb(true),
    wait({ ...sugar, brain: "running", brainEngine: "native", flies: "1", place: "lab", moving: "", food: "0", focus: "" }, 180_000),
    press("ArrowLeft"), wait({ ...fly, slot: "ball", tool: "swoop" }),
    ...fade, hidden, log("fade end"),
    // The waking press stays spent through repeats and until the ring is released.
    ...wake("ArrowRight", 650), wait(sugar),
    press("ArrowRight"), wait({ ...fly, slot: "bitter", tool: "feed", variant: "laced" }),
    press("ArrowLeft"), wait(sugar),
    ...thumb(false), hidden, ...wake("MediaPlayPause"), wait(sugar),
    ...thumb(false), hidden, ...wake("Escape"), wait(sugar),
    // Set Idle camera to 15 s on the plate. The later idle camera has its own wake path.
    press("Escape"), shelf("lab"),
    press("ArrowDown"), row("light"), press("ArrowRight"), wait({ hours: "0.00" }),
    press("Enter"), ...clicks("ArrowRight", 13), wait({ hours: "12.00" }),
    press("ArrowDown"), row("pace"), press("ArrowDown"), row("delay"),
    ...clicks("ArrowLeft", 3), press("MediaPlayPause"), wait(sugar), ...thumb(false),
    wait({ screen: "play", atRoot: "false", controls: "false", wallpaper: "true" }, 30_000),
    // A waking Select must not drop anything, even on release.
    ...wake("Enter"), wait({ ...sugar, food: "0" }),
    press("ArrowRight"), wait({ slot: "bitter", food: "0" }),
    press("ArrowLeft"), wait(sugar),
    press("Escape"), shelf("lab"),
    press("ArrowDown"), row("light"), press("ArrowDown"), row("pace"), press("ArrowDown"), row("delay"),
    ...clicks("ArrowRight", 3),
    // Weather and Sync are optional. Down clamps to the last link, Left goes to About.
    ...clicks("ArrowDown", 3), press("ArrowLeft"), row("about"),
    press("Enter"), wait({ screen: "about", atRoot: "false" }), press("Escape"), row("about"),
    press("MediaPlayPause"), wait(sugar),
    press("Enter"), wait({ slot: "sugar", food: "1" }),
    press("ArrowRight"), wait({ slot: "bitter", variant: "laced" }),
    press("Enter"), wait({ slot: "bitter", food: "2" }),
    press("ArrowRight"), wait({ slot: "feather", tool: "feather" }),
    press("ArrowUp"), wait({ ...play, view: "inside", depth: "3.00", slot: "feather" }),
    log("inside stroke"), ...hold({ stroking: "true", xray: "1.00" }), log("stroke end"),
    press("Escape"), wait({ ...fly, slot: "feather", xray: "0.00" }),
    press("ArrowRight"), wait({ slot: "air", tool: "blow" }),
    log("air hold"), ...hold({ puffSpeed: "1300" }), log("air release"), wait({ puffSpeed: "0" }),
    press("ArrowRight"), wait({ slot: "ball", tool: "swoop" }), press("Enter"),
    wait({ ball: "true" }, 5000), wait({ ball: "false" }, 10_000),
    press("ArrowRight"), wait(sugar),
    ...thumb(false), ...slide(-0.15, 0.15), ...thumb(true), wait({ ...sugar, pointer: "free" }),
    log("mixed input"),
  ];

  // 200 gestures on device, one of each pair on the simulator. Pair each swipe with an
  // opposite or perpendicular click and wait for a change, so stale canvas state cannot pass.
  const slots = ["sugar", "bitter", "feather", "air", "ball"];
  const swipes: Arrow[] = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
  let slot = 0;
  for (let i = 0; i < (sim ? swipes.length : 100); i++) {
    const direction = swipes[i % swipes.length];
    const right = direction === "ArrowLeft" || direction === "ArrowUp";
    slot = (slot + (right ? 1 : slots.length - 1)) % slots.length;
    drive.push(swipe(direction), press(right ? "ArrowRight" : "ArrowLeft"), wait({ slot: slots[slot], depth: "2.00" }));
  }
  drive.push(
    log("mixed input end"), wait(sugar),
    press("ArrowUp"), wait({ ...play, depth: "3.00", view: "inside" }),
    // Repeats must stop at Focus. Eyes needs a fresh press, then one more tests the end cue.
    press("ArrowUp", 650), wait({ ...play, ...brain, xray: "1.00", eyesView: "hidden" }), observe(3000),
    press("ArrowUp"), wait({ ...play, ...eyes, eyes: "brain", eyesView: "eyes" }),
    ...(sim ? [press("ArrowUp"), wait(eyes)] : []),
    press("Escape"), wait(sugar),
    // Supply two distinct onsets inside the recording without requiring a response.
    press("ArrowLeft"), wait({ slot: "ball" }), press("Enter"),
    wait({ ball: "true" }, 5000), wait({ ball: "false" }, 10_000),
    press("ArrowRight"), wait(sugar), press("Enter"),
    // Wait for the game to record the drop before it freezes the clip, even at low simulator FPS.
    press("ArrowRight"), wait({ slot: "bitter" }), press("ArrowLeft"), wait(sugar),
    press("MediaPlayPause"),
    // With Reduce Motion, opening a clip deliberately leaves it paused.
    ...(sim ? [] : [wait(rewind), ["press", "Enter", 100, "reducedMotion"] as Step]),
    wait({ ...rewind, whyPlaying: "true" }),
    ...thumb(false), log("replay playing"), observe(5000), log("replay stop"),
    press("Enter"), wait({ ...rewind, whyPlaying: "false" }),
    log("replay paused"), observe(5000),
    ...replayInput("replay scrub", ...slide(-0.9, 0.9)),
    ...replayInput("replay reverse", ...slide(0.9, -0.9)),
    log("replay end"), press("Enter"), wait({ ...rewind, whyPlaying: "true" }),
    // Rewind can open at the first event. Leave room to step left and back.
    press("ArrowRight"), observe(3000),
    ...replayInput("previous event", press("ArrowLeft")),
    ...replayInput("next event", press("ArrowRight")), log("events end"),
    ...thumb(true),
    press("Escape"), wait({ ...sugar, why: "", whyAt: "" }),
    press("MediaPlayPause"), wait(rewind),
    press("MediaPlayPause"), wait(sugar),
    press("ArrowDown"), wait({ ...play, depth: "1.00", view: "table" }),
    press("ArrowDown"), shelf("lab"), press("MediaPlayPause"), wait(sugar),
    press("ArrowDown"), wait({ ...play, depth: "1.00", view: "table" }),
    press("Escape"), shelf("lab"),
    // The scripted host logs that this Back belongs to tvOS and keeps the test running.
    press("Escape"), shelf("lab"),
    swipe("ArrowRight"), shelf("picnic"),
    press("MediaPlayPause"), wait({ ...sugar, place: "lab" }),
    press("Escape"), shelf("lab"),
    press("ArrowRight"), shelf("picnic"), press("Enter"), arrival("picnic"),
    press("Escape"), shelf("picnic"),
    swipe("ArrowLeft"), shelf("lab"), press("Enter"), arrival("lab"),
    ...thumb(false), log("instrument complete"),
  );
  return drive;
}

// Host press steps include the hold and 50 ms for the release (runtime/report.ts).
// A poll for the next published state can only lengthen the run.
export const driveMs = (drive: Step[]) => drive.reduce((ms, step) =>
  ms + (step[0] === "sleep" ? step[1] : step[0] === "press" && !step[3] ? (step[2] ?? 100) + 50 : 0), 0);

/** Start and finish in Fly with Sugar. Keep using the controls even during the hot half hour. */
function exercise(ms: number): Step[] {
  const lap: Step[] = [
    press("Enter"), sample(1200),
    press("ArrowRight"), wait({ slot: "bitter" }), press("Enter"), sample(1200),
    press("ArrowRight"), wait({ slot: "feather" }),
    press("ArrowUp"), wait({ view: "inside" }), press("Enter", 5000),
    press("ArrowUp"), wait(brain), sample(3000),
    press("ArrowUp"), wait(eyes), sample(3000),
    press("ArrowDown"), wait(brain),
    press("ArrowDown"), wait({ view: "inside" }),
    press("ArrowRight"), wait({ slot: "air" }), press("Enter", 4300),
    press("ArrowDown"), wait({ view: "follow" }),
    press("ArrowRight"), wait({ slot: "ball" }), press("Enter"), wait({ ball: "true" }), sample(2400), wait({ ball: "false" }),
    press("MediaPlayPause"), wait({ rewind: "true" }), sample(2400),
    ...slide(0.7, -0.7), press("ArrowRight"), sample(1800),
    press("MediaPlayPause"), wait({ rewind: "false" }),
    press("ArrowDown"), wait({ view: "table" }), sample(2900),
    press("ArrowUp"), press("ArrowRight"), wait({ slot: "sugar", depth: "2.00" }),
  ];
  return Array<Step[]>(Math.ceil(ms / driveMs(lap))).fill(lap).flat();
}

/** Same place, same Fly camera. Move the Tray without dropping food or changing the world. */
function comparison(place: string): Step[] {
  const hidden = wait({ ...sugar, controls: "false" }, 15_000);
  const wake = [press("ArrowRight"), wait(sugar)];
  const drive: Step[] = [hidden, log(`hidden ${place}`), sample(24_000), log(`hidden end ${place}`), ...wake, log(`tray ${place}`)];
  // A cycle longer than a stats interval avoids sampling the same slot on every report.
  for (let i = 0; i < 10; i++) {
    drive.push(press("ArrowRight"), wait({ slot: "bitter" }), sample(1050), press("ArrowLeft"), wait({ slot: "sugar" }), sample(1050));
  }
  drive.push(log(`tray end ${place}`), hidden, log(`idle ${place}`), sample(24_000), log(`idle end ${place}`), ...wake);
  return drive;
}

export function soakConfig(minutes = 30, warmup = 5) {
  if (!Number.isFinite(minutes) || minutes < 2) throw Error("--minutes must be at least 2");
  if (!Number.isFinite(warmup) || warmup < 0) throw Error("--warmup must be a nonnegative number of minutes");
  const drive = instrumentDrive();
  const visit = (from: number, to: number) => {
    drive.push(press("Escape"), shelf(PLACES[from]));
    const step = Math.sign(to - from);
    for (let i = from; i !== to; i += step) {
      drive.push(press(step > 0 ? "ArrowRight" : "ArrowLeft"), shelf(PLACES[i + step]));
    }
    drive.push(press("Enter"), arrival(PLACES[to]));
  };
  if (warmup) {
    visit(0, PLACES.length - 1);
    drive.push(log("warmup"), ...exercise(warmup * 60_000));
    visit(PLACES.length - 1, 0);
  }
  for (const [i, place] of PLACES.entries()) {
    if (i) visit(i - 1, i);
    // Discard partial stats windows at both ends and still cover the entire requested interval.
    const duration = place === "restaurant" ? minutes * 60_000 : 60_000;
    drive.push(log(`active ${place}`), ...exercise(duration + 2 * STATS_SECONDS * 1000), log(`active end ${place}`), ...comparison(place));
  }
  drive.push(["log", "soak complete"]);
  return { script: "game.js", url: soakUrl, instrumentSoak: true, storage: `soak-${randomUUID()}`, stats: STATS_SECONDS, logFile: true, drive };
}

function pageSoakConfig(minutes: number, query: string) {
  if (!Number.isFinite(minutes) || minutes < 1) throw Error("--minutes must be at least 1");
  if (!query.startsWith("?")) throw Error("--url needs a query beginning with '?'");
  const drive = [wait({ ready: "true" }), log("page sample start"), sample(minutes * 60_000), log("page sample complete")];
  return { script: "game.js", url: `http://fly.local/${query}`, storage: `page-${randomUUID()}`, logFile: true, stats: 5, drive };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    device: { type: "string" }, minutes: { type: "string" }, warmup: { type: "string" },
    overlay: { type: "string" }, url: { type: "string" }, analyze: { type: "string" },
  } });
  if (values.analyze) {
    let result;
    try {
      result = measureSoak(readFileSync(values.analyze, "utf8"));
    } catch (error) {
      result = { issues: [error instanceof Error ? error.message : String(error)] };
    }
    console.log(JSON.stringify(result, null, 2));
    if (result.issues.length) process.exitCode = 1;
  } else {
    if (!values.device) throw Error("Use --device <paired Apple TV UDID> [--minutes 30] [--warmup 5 | --url '?…'] [--overlay legacy|720p] or --analyze <performance.log>");
    if (values.overlay && values.overlay !== "legacy" && values.overlay !== "720p") throw Error("--overlay must be legacy or 720p");
    if (values.url !== undefined && values.warmup !== undefined) throw Error("--warmup is for the instrument drive");
    const minutes = Number(values.minutes ?? 30);
    const run = values.url !== undefined ? pageSoakConfig(minutes, values.url) : soakConfig(minutes, Number(values.warmup ?? 5));
    const config = JSON.stringify({ ...run, overlayResolution: values.overlay });
    console.log(`Isolated profile ${run.storage}. Allow at least ${Math.ceil(driveMs(run.drive) / 60_000)} min plus state waits. Look for "drive: done" in Library/Caches/performance.log.`);
    const result = spawnSync(process.execPath, ["scripts/tvos.ts", "run", "--device", values.device, "--detached", "--config", config], { stdio: "inherit", cwd: new URL("..", import.meta.url) });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  }
}
