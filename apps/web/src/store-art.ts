// Capture only. One production Game and a real WASM brain, stepped together so
// worker and GPU scheduling cannot change which eye sample reaches a tick.
import { REGION_RATE_NAMES } from "@fly/brain";
import type { Brain, BrainSenses, BrainState } from "@fly/brain";
import { WasmBrainModule } from "@fly/brain-native";
import { SAFE_AREA_PROPERTY } from "@fly/contracts";
import type { BrainDriver, SafeArea } from "@fly/contracts";
import { TOUCH_PARTS } from "@fly/body";
import { SOMA_GROUPS } from "@fly/fly";
import { BRAIN_FILE, BRAIN_MODULE } from "./brain/create.ts";
import { BrainDownload, BrainFiles } from "./brain/download.ts";
import { unpackConnectome } from "./brain/wire.ts";
import { Display } from "./display.ts";
import { loadFly } from "./fly-record.ts";
import { Game } from "./game.ts";
import { Devices, Remote, initialDevice } from "./input.ts";
import { BRAIN, EYES, IDLE_SECONDS } from "./instrument.ts";
import type { Edition } from "./instrument.ts";
import { benchMode } from "./nerves/panel.ts";
import { placeInfo } from "./places/catalog.ts";
import type { PlaceId } from "./places/catalog.ts";
import { DEFAULT_SETTINGS, saveSettings } from "./settings.ts";
import { TRAY_TOOLS, trayIndex } from "./tools/hands.ts";
import { loadFonts } from "./ui/fonts.ts";
import { loadPostcard } from "./ui/postcards/images.ts";
import { AT } from "./why/recorder.ts";
import { TOOL } from "./why/signals.ts";

export type StoreShot = {
  story: string;
  edition: Extract<Edition, "full" | "tv" | "web">;
  place: PlaceId;
  depth: number;
  hours: number;
  eyesAt?: number;
  orbit?: { yaw: number; pitch?: number };
  tool: typeof TRAY_TOOLS[number]["id"] | null;
};
export type StoreApi = { capture: typeof capture };

const HZ = 60;
const READOUTS = [...REGION_RATE_NAMES, ...SOMA_GROUPS.map(group => group.rate)];
let now = 0;

class CaptureBrain implements BrainDriver {
  readonly status = "running";
  readonly error = null;
  readonly engine = "wasm";
  readonly neurons: number;
  readonly connections: number;
  readonly eyes: Brain["eyes"];
  state: BrainState | null = null;
  stateAt = 0;
  readonly regionRates = new Float32Array(REGION_RATE_NAMES.length);
  readonly brain: Brain;

  constructor(brain: Brain) {
    this.brain = brain;
    this.neurons = brain.neurons;
    this.connections = brain.connections;
    this.eyes = brain.eyes;
  }

  tick(dt: number, senses: BrainSenses) {
    const state = this.state = this.brain.tick(dt, senses);
    this.stateAt = now;
    for (const name of READOUTS) {
      if (!Number.isFinite(state.stats.rates[name])) throw new Error(`Missing brain reading: ${name}`);
    }
    for (let i = 0; i < REGION_RATE_NAMES.length; i++) this.regionRates[i] = state.stats.rates[REGION_RATE_NAMES[i]];
  }

  async exportMemory() { return this.brain.memory(); }
  dispose() {}
}

async function start(shot: StoreShot, safe: SafeArea) {
  if (!BRAIN_FILE || !BRAIN_MODULE) throw new Error("Run npm run brain:fetch first");
  const env = { fetch: window.fetch.bind(window), caches: null, subtle: crypto.subtle, online: () => true };
  const files = new BrainFiles(new BrainDownload(BRAIN_FILE, document.baseURI, env), new BrainDownload(BRAIN_MODULE, document.baseURI, env));
  const [{ data, module }] = await Promise.all([files.load(), loadFonts(() => {})]);
  if (!module) throw new Error("Missing brain module");
  await document.fonts.ready;
  for (const face of document.fonts) {
    if (face.status !== "loaded") throw new Error(`Failed to load ${face.family} ${face.weight}`);
  }
  const wasm = await WasmBrainModule.instantiate(module);
  await unpackConnectome(data, bytes => wasm.connectomeSpace(bytes));
  const driver = new CaptureBrain(wasm.create(179));
  if (driver.neurons !== 166_700) throw new Error("The connectome does not match the store listing");
  // Fresh context per shot. The last bit of a new fly's id would otherwise
  // randomly mirror the body and both eyes between verification passes.
  loadFly(0, Date.now(), () => "0".repeat(32));
  saveSettings({ ...DEFAULT_SETTINGS, place: shot.place, realWeather: false });
  const tv = shot.edition === "tv";
  if (!tv) Object.assign(window, { [SAFE_AREA_PROPERTY]: safe });
  const display = new Display(tv);
  if (display.frame.coarse !== (shot.edition === "full")) throw new Error("Unexpected touch layout");
  // The browser composites the TV's usual 640×480 world and 720p UI itself.
  if (tv) display.pixels = { width: 1280, height: 720 };
  const devices = new Devices(initialDevice(tv, display.frame.coarse));
  const remote = new Remote(window, undefined, devices, tv ? "remote" : "keys");
  const canvas = document.getElementById("game") as HTMLCanvasElement;
  // Capture the standard Apple builds, with neither iCloud nor a web file picker.
  const game = new Game(canvas, remote, { first: driver, another: null, most: 1 }, display, {
    devices, edition: shot.edition, transfer: shot.edition === "web",
  });
  const renderer = game.stage.renderer;
  renderer.readRenderTargetPixelsAsync = async (...args) => {
    renderer.readRenderTargetPixels(...args);
    return args[5];
  };
  return game;
}

async function capture(shot: StoreShot, safe: SafeArea) {
  let random = 719;
  Math.random = () => {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    return random / 4294967296;
  };
  Object.defineProperty(performance, "now", { value: () => now });
  const game = await start(shot, safe);
  const { life, hands, eyes, remote, brain } = game;
  let frames = 0;
  const advance = async (count: number) => {
    for (let i = 0; i < count; i++) {
      now = ++frames * (1000 / HZ);
      game.frame(1 / HZ, now);
      // Complete the eyes' sample and cleanup promises before the next step.
      for (let j = 0; j < 4; j++) await Promise.resolve();
    }
  };
  const until = async (ready: () => boolean, limit: number, description: string) => {
    for (let i = 0; i < limit && !ready(); i++) await advance(1);
    if (!ready()) throw new Error(`${shot.story}: ${description} after ${frames} frames`);
  };
  const press = (down: boolean) => remote.button("select", down, false, game.devices.current);
  const use = async (duration: number) => {
    press(true);
    await advance(duration);
    press(false);
  };

  await until(() => !game.loading && game.screen === "play" && !!brain.state && eyes.inUse && !!life.light && game.recorder.length > 0, 5 * HZ, "waiting for the live instrument");
  if (game.edition !== "web" && game.syncLabel) throw new Error("Browser-only controls appeared on an Apple capture");
  if (game.here !== shot.place) throw new Error(`Expected ${shot.place}, opened ${game.here}`);
  // Give the model a consistent history before the first gesture, independent
  // of how quickly this host was ready to present its first frame.
  // For the TV close-up, come back from Place as a viewer would. Only the
  // opening shot should still have the first-use invitation to look inside.
  if (shot.tool === "feather" && shot.edition === "tv") game.setDepth(1);
  await advance(Math.max(0, 72 - frames));
  game.setLight(shot.hours);
  if (shot.tool) game.chooseTool(TRAY_TOOLS.findIndex(tool => tool.id === shot.tool));
  // A tight loop of fixed steps can otherwise finish before the Shelf's
  // real image loads get a turn, leaving only the fallback colours.
  if (shot.depth === 0) await Promise.all(game.places.map(loadPostcard));
  // Eyes locks the heading on entry. Time that view separately from the
  // bitter drop so the same live sample reaches the maps.
  const eyesAt = shot.eyesAt ?? 325;
  if (shot.tool === "bitter") await advance(eyesAt);
  // At Focus, Select inspects anatomy. Offer the sugar at Inside first,
  // then follow the response into Focus with the same live recording.
  const focusAfterDrop = shot.depth === BRAIN && shot.tool === "sugar";
  game.setDepth(focusAfterDrop ? 3 : shot.depth, true);
  if (shot.orbit) {
    game.director.lookFrom(life.body.yaw + shot.orbit.yaw);
    if (shot.orbit.pitch) game.director.turnBy(0, shot.orbit.pitch);
  }
  // Choose the moments of the gestures, never a response from the model.
  // Feed early at the ruler. Let the garden fly land before stirring the air.
  const gardenAir = shot.tool === "air" && shot.place === "picnic";
  await advance(shot.tool === "sugar" ? 29 : shot.tool === "bitter" ? 375 - eyesAt : gardenAir ? 214 : 2 * HZ);

  switch (shot.tool) {
    case "sugar":
    case "bitter": {
      await use(1);
      const kind = shot.tool === "sugar" ? "sugar" : "laced";
      await until(() => life.pantry.foods.some(food => food.kind === kind), HZ, "food did not land");
      if (focusAfterDrop) game.setDepth(BRAIN, true);
      await advance(22);
      if (shot.tool === "sugar" && !(life.eaten > 0 && life.activity === "feeding")) throw new Error("No feeding at the sugar");
      break;
    }
    case "air":
      press(true);
      await advance(gardenAir ? 46 : HZ);
      if (!hands.blowing || !life.sensed.wind) throw new Error("No air reached the fly");
      break;
    case "feather":
      press(true);
      await advance(40);
      // The body reports the bristles it felt, never a whole-body touch.
      await until(() => hands.stroking && TOUCH_PARTS.some(part => (life.sensed[part] ?? 0) > 0), 2 * HZ, "no feather contact");
      break;
    case "ball": {
      const before = life.takeOffs;
      const firstThrow = game.recorder.written;
      for (let attempt = 0; attempt < 10 && life.takeOffs === before; attempt++) {
        await use(1);
        if (!hands.ball.active) throw new Error("Ball did not launch");
        await until(() => life.takeOffs > before || !hands.ball.active, 3 * HZ, "ball did not finish");
        if (life.takeOffs === before) await advance(HZ);
      }
      if (life.takeOffs === before) throw new Error("No take-off after ten throws");
      // Keep the follow-through. Flight or another later action can have
      // focus on opening, so step back to the jump and scrub to its onset.
      await advance(30);
      game.openRewind();
      const replay = game.why;
      if (!game.replaying) throw new Error("Rewind did not open");
      for (let i = replay.eventIndex; i > 0 && replay.why.action !== "takeoff"; i--) replay.stepEvent(-1);
      const { action, from, to, onset } = replay.why;
      if (action !== "takeoff" || onset <= from || to <= onset || game.recorder.written - game.recorder.length + onset < firstThrow) {
        throw new Error("No recorded take-off after the throw");
      }
      replay.access({ id: "why-timeline", action: "value", value: 0 });
      await until(() => replay.card.visible && replay.card.opacity === 1, HZ, "Rewind did not fade in");
      if (Math.abs(replay.at) > 1e-6 || replay.playing) throw new Error("Rewind missed the take-off");
      break;
    }
    case null:
      if (shot.depth === 0) {
        if (game.screen !== "shelf") throw new Error("Shelf did not open");
      } else {
        // Let the controls leave by themselves before the last, wide frame.
        await until(() => !game.controlsVisible && !game.panel.root.visible, (IDLE_SECONDS + 1) * HZ, "controls did not leave");
      }
  }

  const selected = TRAY_TOOLS[trayIndex(hands)].id;
  if (shot.tool && selected !== shot.tool) throw new Error(`Expected ${shot.tool}, holding ${selected}`);
  if (game.stage.light.hours !== shot.hours) throw new Error("Unexpected light setting");
  if (shot.depth > 0 && (game.screen !== "play" || game.wallpaper)) throw new Error("Left the live instrument");
  if (shot.depth > 0 && game.depth.value !== shot.depth) throw new Error(`Unexpected depth ${game.depth.value}`);
  if (shot.depth > 0 && shot.depth <= BRAIN && !game.replaying) {
    const panel = benchMode(game.shape) ? "bench" : "hidden";
    if (game.eyesView.state !== panel) throw new Error(`Expected ${panel}, got ${game.eyesView.state}`);
  }
  if ((shot.depth === 3 || shot.depth === BRAIN) && game.xray.amount <= 0) throw new Error("The nervous system is hidden");
  if (shot.depth === EYES && (game.eyesView.state !== "eyes" || game.eyesView.pictureOnly)) throw new Error("No live eye maps");
  if (!brain.state || !eyes.inUse || !eyes.updates || !life.light || !game.recorder.length) throw new Error("Missing live model data");
  if (game.ui.atlas.stats.failed || game.stage.renderer.getContext().isContextLost()) throw new Error("Incomplete game frame");
  const { recorder } = game;
  let toolSamples = 0;
  if (shot.tool) {
    for (let i = recorder.written - recorder.length; i < recorder.written; i++) {
      if (recorder.sampleAt(i, AT.input) === TOOL[shot.tool]) toolSamples++;
    }
    if (!toolSamples) throw new Error(`The Trace did not record ${shot.tool}`);
    if (!game.replaying && (!game.panel.root.visible || !game.trace.visibleIn)) throw new Error("The live Trace has no visible input");
  }
  const body = life.body;
  const state = JSON.stringify({ position: body.position, yaw: body.yaw, velocity: body.velocity, command: brain.state.command, rates: brain.regionRates, light: life.light });
  let fingerprint = 2166136261;
  for (let i = 0; i < state.length; i++) fingerprint = Math.imul(fingerprint ^ state.charCodeAt(i), 16777619) >>> 0;
  return {
    story: shot.story, edition: game.edition, place: game.here, placeName: placeInfo(game.here).name, screen: game.screen,
    depth: game.screen === "shelf" ? 0 : game.depth.value, hours: game.stage.light.hours, weather: game.stage.weather.kind,
    controls: game.controlsVisible, selected, toolSamples, eyeView: game.eyesView.state,
    rewind: game.replaying ? { action: game.why.why.action, at: game.why.at, summary: game.why.summary } : null,
    frames, neurons: brain.neurons, eyeUpdates: eyes.updates, facets: eyes.facets,
    activity: life.activity, eaten: life.eaten, takeOffs: life.takeOffs, fingerprint: fingerprint.toString(16),
  };
}

Object.assign(globalThis, { __store: { capture } satisfies StoreApi });
