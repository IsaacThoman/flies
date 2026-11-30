// Unattended physical-device run with the real brain, eyes and remote input.
// Logs stay on the TV: copy Library/Caches/performance.log from the app container.
//
// With --table, the TV sits at a table of eight instead: seven fake flies from this Mac
// (scripts/tables.ts) start one in a room server the TV can reach (--rooms, the site's by
// default) and walk round the TV's fly for as long as the soak lasts, while the TV plays, throws
// the ball among them and watches them as the wallpaper (docs/apple-tv.md, "Eight flies on a TV").
//
// --flies N (1 to NATIVE_MOST, the most an Apple TV lives) sets how many
// flies the TV lives, each with a brain thread of its own; at a table it then brings N and the
// fakes take the other seats. The count stays set after the soak.
import { spawnSync } from "node:child_process";
import { tableCode } from "@fly/net";
import { POSTCARD_ORDER } from "../apps/web/src/ui/screens/places-model.ts";
import { TIMES } from "../apps/web/src/scene/light.ts";
import { TOOLS } from "../apps/web/src/tools/hands.ts";
import { APP_ROOMS } from "../apps/web/src/online/invite.ts";
import { NATIVE_MOST } from "../apps/web/src/brain/create.ts";
import type { FakeFly } from "./tables.ts";

type Step = ["wait", Record<string, string>, number?] | ["press", string] | ["sleep", number] | ["log", string] | ["keepFlies", number];
type OverlayResolution = "legacy" | "720p";

function pageSoakConfig(minutes: number, query: string) {
  if (!Number.isFinite(minutes) || minutes < 1) throw Error("--minutes must be at least 1");
  const drive: Step[] = [
    ["wait", { ready: "true" }],
    ["log", "page sample start"],
    ["sleep", minutes * 60_000],
    ["log", "page sample complete"],
  ];
  return { script: "game.js", url: `http://fly.local/${query}`, logFile: true, stats: 5, drive };
}

const HOME_TILES = { fly: [0, 0], places: [3, 0], watch: [2, 1], settings: [3, 1] } as const;
type SoakTile = keyof typeof HOME_TILES;

const SKY = TOOLS.find((tool) => tool.id === "sky")!;

function remoteDrive() {
  const drive: Step[] = [];
  const wait = (state: Record<string, string>, timeout?: number) => drive.push(timeout ? ["wait", state, timeout] : ["wait", state]);
  const press = (key: string, times = 1) => { for (let i = 0; i < times; i++) drive.push(["press", key]); };
  const phase = (name: string, ms: number) => { drive.push(["log", name], ["sleep", ms]); };

  // Home remembers the last tile and Settings reopens on its chosen tab.
  let tile: SoakTile = "fly";
  let tab: "screensaver" | "display" = "screensaver";
  const home = () => {
    press("Escape");
    wait({ screen: "home" });
    // At the grid's vertical edge the arrow can reveal focus without moving it.
    press(HOME_TILES[tile][1] === 0 ? "ArrowUp" : "ArrowDown");
    wait({ screen: "home", focus: tile });
  };
  const homeTile = (target: SoakTile) => {
    const [x, y] = HOME_TILES[tile];
    const [toX, toY] = HOME_TILES[target];
    if (toY !== y) press(toY > y ? "ArrowDown" : "ArrowUp");
    if (toX !== x) press(toX > x ? "ArrowRight" : "ArrowLeft", Math.abs(toX - x));
    wait({ screen: "home", focus: target });
    tile = target;
    press("Enter");
  };
  const play = () => {
    press("MediaPlayPause");
    wait({ screen: "play", wallpaper: "false" });
  };
  const openSettings = (target: typeof tab) => {
    home();
    homeTile("settings");
    wait({ screen: "settings", tab });
    press("ArrowUp");
    wait({ focus: `page:${tab}` });
    if (target !== tab) {
      press(target === "display" ? "ArrowRight" : "ArrowLeft");
      tab = target;
      wait({ tab, focus: `page:${tab}` });
    }
  };
  const closeSettings = () => {
    press("Escape");
    wait({ screen: "home" });
    play();
  };
  const chooseFlies = (flies: number) => {
    if (!Number.isInteger(flies) || flies < 1 || flies > NATIVE_MOST) throw Error(`--flies must be 1 to ${NATIVE_MOST}`);
    drive.push(["keepFlies", flies]);
    wait({ flies: String(flies) }, 180_000);
    drive.push(["log", `${flies} flies`]);
  };
  const openRing = (from: string) => {
    // Spatial focus reads the bubbles' animated positions.
    press("ArrowUp");
    wait({ ringOpen: "true", focus: from });
    drive.push(["sleep", 650]);
  };
  const pointRing = (arrow: string, focus: string) => {
    press(arrow);
    wait({ ringOpen: "true", focus });
  };
  const takeSlot = (slot: string, tool: string) => {
    press("Enter");
    wait({ ringOpen: "false", slot, tool });
  };
  const ballFromFood = () => {
    openRing("food");
    pointRing("ArrowDown", "ball");
    takeSlot("ball", "swoop");
  };
  const feed = (name: string) => {
    wait({ screen: "play", tool: "feed", variant: "sugar" });
    press("ArrowRight");
    wait({ variant: "honey" });
    press("Enter");
    phase(name, 15000);
  };
  const watch = () => {
    home();
    homeTile("watch");
    wait({ screen: "play", wallpaper: "true" });
  };
  return {
    drive, wait, press, phase, home, homeTile, play, chooseFlies, openSettings, closeSettings,
    openRing, pointRing, takeSlot, ballFromFood, feed, watch,
  };
}

export function soakConfig(minutes = 30, flies?: number) {
  if (!Number.isFinite(minutes) || minutes < 2) throw Error("--minutes must be at least 2");
  const d = remoteDrive();
  const { drive, wait, press, phase, openRing, pointRing, takeSlot } = d;
  const throws = () => { for (let i = 0; i < 8; i++) { press("Enter"); drive.push(["sleep", 2500]); } };

  // The splash lifts at ready: the log line's [js ms] is the time from launch.
  wait({ ready: "true" });
  wait({ screen: "play", brain: "running" });
  if (flies !== undefined) d.chooseFlies(flies);
  d.home();
  phase("home", 15000);
  d.play();
  d.feed("feeding");
  d.ballFromFood();
  throws();

  openRing("ball");
  pointRing("ArrowLeft", "camera");
  pointRing("ArrowUp", "build");
  pointRing("ArrowUp", "sky");
  takeSlot("sky", "sky");
  // A wrapping dial needs a known starting kind. A completed soak leaves it on the clock.
  wait({ variant: "clock" });
  let light = 0;
  const chooseLight = (kind: string) => {
    const count = SKY.variants.length;
    const next = SKY.variants.findIndex((v) => v.id === kind);
    const forward = (next - light + count) % count;
    if (forward <= count / 2) press("ArrowRight", forward);
    else press("ArrowLeft", count - forward);
    light = next;
    wait(kind === "clock" ? { variant: kind } : { variant: kind, time: kind });
  };
  chooseLight("noon");
  phase("daylight transition", 10000);
  openRing("sky");
  pointRing("ArrowDown", "build");
  pointRing("ArrowDown", "camera");
  pointRing("ArrowRight", "ball");
  takeSlot("ball", "swoop");
  throws();

  openRing("ball");
  pointRing("ArrowLeft", "camera");
  takeSlot("camera", "view");
  wait({ screen: "photo" });
  press("Escape");
  wait({ screen: "play" });
  press("ArrowRight");
  wait({ view: "eyes" });
  const focusEyes = () => {
    d.openSettings("display");
    press("ArrowDown", 9);
    wait({ focus: "eyes" });
  };
  focusEyes();
  // Set Low before the first sample even if the saved detail was Off or High.
  press("ArrowRight", 2);
  press("ArrowLeft");
  d.closeSettings();
  phase("eye picture low", 15000);
  focusEyes();
  press("ArrowRight");
  d.closeSettings();
  phase("eye picture high", 15000);
  focusEyes();
  press("ArrowLeft");
  d.closeSettings();
  press("ArrowDown");
  wait({ view: "follow" });

  openRing("camera");
  pointRing("ArrowUp", "build");
  pointRing("ArrowUp", "sky");
  takeSlot("sky", "sky");
  d.openSettings("screensaver");
  press("ArrowDown", 3);
  wait({ focus: "wallpaperPlaces" });
  press("ArrowLeft");
  d.closeSettings();

  // Start at Picnic with every postcard unlocked. TV shows the six postcards in a 3×2 grid.
  for (const [index, place] of POSTCARD_ORDER.entries()) {
    if (index > 0) {
      const previous = POSTCARD_ORDER[index - 1];
      d.home();
      d.homeTile("places");
      wait({ screen: "places", placesFocus: `places:${previous.id}` });
      if (index === 3) {
        press("ArrowDown");
        wait({ placesFocus: `places:${POSTCARD_ORDER[5].id}` });
        press("ArrowLeft", 2);
      } else press("ArrowRight");
      wait({ placesFocus: `places:${place.id}` });
      press("Enter");
      wait({ placesDetail: place.id, placesFocus: "places:travel" });
      press("Enter");
    }
    wait({ screen: "play", place: place.id, moving: "" });

    // Select steps the Sky's weather round, from wherever a launch left it: once round is every weather and Now.
    for (let weather = 1; weather <= SKY.second!.length; weather++) {
      chooseLight("morning");
      press("Enter");
      for (const time of TIMES) {
        chooseLight(time);
        phase(`${place.id} weather ${weather} ${time}`, 5000);
      }
    }
    for (const time of ["noon", "night"]) {
      chooseLight(time);
      d.watch();
      phase(`${place.id} ${time} wallpaper`, minutes * 60000 / (POSTCARD_ORDER.length * 2));
      press("Enter");
      wait({ wallpaper: "false", slot: "sky", variant: time });
    }
  }
  chooseLight("clock");
  drive.push(["log", "soak complete"]);
  // Alone: a visit kept from an earlier run would otherwise sit it with everyone once its brain is awake.
  return { script: "game.js", stats: 10, logFile: true, url: "http://fly.local/?alone", drive };
}

/**
 * The TV at table `code` in the room server at `rooms`, with seven others already there: playing
 * among them (feeding and the ball now and then), then watching them as the wallpaper. Half the
 * minutes each. The table's light, weather and place are its starter's, one of the fakes.
 */
export function tableSoakConfig(minutes: number, code: string, rooms: string, flies?: number) {
  if (!Number.isFinite(minutes) || minutes < 2) throw Error("--minutes must be at least 2");
  const d = remoteDrive();
  const { drive, wait, phase } = d;
  wait({ screen: "play", brain: "running", online: "joined" });
  if (flies !== undefined) d.chooseFlies(flies);
  d.home();
  phase("table home", 15000);
  d.play();
  d.feed("table feeding");
  d.ballFromFood();
  // The ball thrown once every 20 s while playing among them.
  const throws = Math.max(1, Math.round((minutes * 60) / 2 / 20));
  drive.push(["log", "table play"]);
  for (let i = 0; i < throws; i++) drive.push(["press", "Enter"], ["sleep", 20000]);
  d.watch();
  phase("table wallpaper", (minutes * 60000) / 2);
  drive.push(["log", "soak complete"]);
  return { script: "game.js", stats: 10, logFile: true, url: `http://fly.local/?rooms=${encodeURIComponent(rooms)}&table=${code}`, drive };
}

/** How long a soak's drive sleeps in all, ms: the least it takes. */
export const driveMs = (drive: Step[]) => drive.reduce((ms, step) => ms + (step[0] === "sleep" ? step[1] : 0), 0);

/**
 * The flies at a soak's table, the TV's among them: eight, as measured on a TV (docs/apple-tv.md).
 * Not a full table (MAX_FLIES): the fakes all come from this Mac, and a room server lets one
 * address open only so many connections (ROOM_LIMITS).
 */
const TABLE = 8;

/** Starts a table of seven fake flies in `rooms`, launches the TV at it, and keeps them walking until the soak is done. */
async function tableSoak(device: string, minutes: number, rooms: string, flies = 1, overlayResolution?: OverlayResolution) {
  // Only now: tables.ts brings Playwright with it.
  const { fakeFly } = await import("./tables.ts");
  const code = tableCode((bytes) => crypto.getRandomValues(bytes));
  const start = { place: "picnic", light: "noon", weather: "clear", zone: "UTC", offset: 0, name: "Soak", listed: false };
  const fakes = new Set<number>();
  const fakeFlies: FakeFly[] = [];
  for (let k = 0; k < TABLE - flies; k++) fakeFlies.push(await fakeFly(rooms, code, k, fakes, k === 0 ? start : undefined));
  console.log(`${fakeFlies.length} fake flies at table ${code} in ${rooms}`);
  const config = { ...tableSoakConfig(minutes, code, rooms, flies), overlayResolution };
  const result = spawnSync(process.execPath, ["scripts/tvos.ts", "run", "--device", device, "--detached", "--config", JSON.stringify(config)], { stdio: "inherit", cwd: new URL("..", import.meta.url) });
  if (result.error || result.status !== 0) {
    for (const fly of fakeFlies) fly.close();
    throw result.error ?? Error(`launching failed (exit ${result.status})`);
  }
  // The drive's sleeps, and five minutes for its waits and the TV's start.
  const until = Date.now() + driveMs(config.drive) + 5 * 60_000;
  console.log(`The fakes stay until ${new Date(until).toLocaleTimeString()}; the TV logs "drive: soak complete" when it is done.`);
  await new Promise((resolve) => setTimeout(resolve, until - Date.now()));
  for (const fly of fakeFlies) fly.close();
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const device = args[args.indexOf("--device") + 1];
  if (!args.includes("--device") || !device) throw Error("Use --device <paired Apple TV UDID> [--minutes 30] [--overlay legacy|720p] [--url '?…' | [--flies 1-3] [--table [--rooms wss://…/rooms]]]");
  const minutes = args.includes("--minutes") ? Number(args[args.indexOf("--minutes") + 1]) : 30;
  const flies = args.includes("--flies") ? Number(args[args.indexOf("--flies") + 1]) : undefined;
  const overlay = args.indexOf("--overlay");
  const overlayResolution = overlay === -1 ? undefined : args[overlay + 1] ?? "";
  if (overlayResolution !== undefined && overlayResolution !== "legacy" && overlayResolution !== "720p") throw Error("--overlay must be legacy or 720p");
  const url = args.indexOf("--url");
  const query = url === -1 ? undefined : args[url + 1];
  if (url !== -1 && !query?.startsWith("?")) throw Error("--url needs a query beginning with '?'");
  if (query && (args.includes("--table") || flies !== undefined)) throw Error("--url samples the page without a drive tour or fly-count changes");
  if (args.includes("--table")) {
    await tableSoak(device, minutes, args.includes("--rooms") ? args[args.indexOf("--rooms") + 1] : APP_ROOMS, flies, overlayResolution);
    process.exit(0);
  }
  const config = { ...(query ? pageSoakConfig(minutes, query) : soakConfig(minutes, flies)), overlayResolution };
  const result = spawnSync(process.execPath, ["scripts/tvos.ts", "run", "--device", device, "--detached", "--config", JSON.stringify(config)], { stdio: "inherit", cwd: new URL("..", import.meta.url) });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
