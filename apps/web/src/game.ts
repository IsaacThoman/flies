// The game: the world and the fly's life in it, the camera, the tools in the
// player's hands and the menus, put together frame by frame, on a screen of
// whatever shape.
//
// What the player holds is read each frame: the remote's buttons and touch
// surface (and a keyboard's keys and a pad's buttons, which are the same
// buttons); and a pointer, which points at the screen itself. A pointer's
// press goes to whatever was drawn under it (the hit map the overlay keeps),
// else, in play, to the world and the camera (controls.ts).

import * as THREE from "three";
import { Contacts, FLY_LENGTH, Rhythm, SUMMER, TOUCH_PARTS } from "@fly/body";
import { REGIONS } from "@fly/brain";
import type { BrainDriver, OpenTableSocket, RemoteButton, TextEntry, WeatherAttribution } from "@fly/contracts";
import { AT_ROOT_PROPERTY, COMMAND_ORDER, INVITE_EVENT } from "@fly/contracts";
import { SOMA_GROUPS } from "@fly/fly";
import { KIT_HIT, Kit, Navigator, Surface, UiLayer, sameTarget, uiPreferences } from "@fly/ui";
import type { GlyphSet, Hit, HitMap, IconId } from "@fly/ui";
import { BALL_RADIUS, Pantry, World, forecastHours, hourOfDay, isDropped, scatterGrains } from "@fly/world";
import type { RayHit, Vec3 } from "@fly/world";
import { Haptics } from "./haptics.ts";
import { Inspection } from "./nerves/inspection.ts";
import { FocusTime } from "./nerves/focus-time.ts";
import { partAt } from "./nerves/region-at.ts";
import { STRUCTURES, adjacentPart, structureRate } from "./nerves/structures.ts";
import { FOCUS_KEYS, InspectionStrip } from "./ui/inspection-strip.ts";
import { Landmarks } from "./ui/landmarks.ts";
import type { Brains } from "./brain/create.ts";
import { BrainMeter } from "./brain/meter.ts";
import { Company, companyFly, companionSpot, poseCompanyFly, followedFly } from "./company.ts";
import type { Companion } from "./company.ts";
import { Remembered, flyPayload, flySlotKey, liveAway, newDeviceKey, parseFly } from "./fly-record.ts";
import { FlyHandoff } from "./fly-handoff.ts";
import { icloudOptedIn, saveStore, savedReplica } from "./save-store.ts";
import { SaveProgress } from "./save-progress.ts";
import { TRANSFER_CODE_LIMIT, decodeTransfer, encodeTransfer, readTransferFile } from "./transfer.ts";
import type { Transfer } from "./transfer.ts";
import type { SmellMemoryReading } from "./smell-memory.ts";
import { CameraDirector } from "./camera.ts";
import { TV_FRAME, uiComposite, uiPageSize } from "./display.ts";
import { BRAIN, Depth, EYES, IDLE_SECONDS, availablePlaces, playAction } from "./instrument.ts";
import type { Edition } from "./instrument.ts";
import type { Display, Frame } from "./display.ts";
import { Eyes } from "./eyes/eyes.ts";
import { EyesView, benchMode } from "./eyes/inset.ts";
import { FlyView } from "./fly-view.ts";
import { DRAG_ROUND, DRAG_UP, PlayControls } from "./controls.ts";
import type { PlayTarget } from "./controls.ts";
import { COLOURS, MAX_OWN, PROTOCOL, everyoneSeries, seriesPlace } from "@fly/net";
import type { SeatedFly, TableStart } from "@fly/net";
import { TouchLoupe } from "./ui/touch-loupe.ts";
import type { Devices, Gamepads, Gesture, Keyboard, Pointers, Press, Remote } from "./input.ts";
import { Life } from "./life.ts";
import { inApp, inviteLink, invitedTo, newTableCode, roomsUrl, share, showInAddress, tableStart, tryProtocolReload } from "./online/invite.ts";
import type { Shared } from "./online/invite.ts";
import { AutoJoin, launchSeat } from "./online/auto-join.ts";
import type { AutoJoinNow } from "./online/auto-join.ts";
import { Lobby } from "./online/lobby.ts";
import { Online } from "./online/online.ts";
import type { Ended, PlayerNow, TableHost } from "./online/online.ts";
import { nativeSocketBridge, nativeSockets } from "./online/native-socket.ts";
import { NEWER_KEY, reloadForNewer } from "./online/newer.ts";
import { OtherFlies, devicesOf } from "./online/others.ts";
import type { Device, Other } from "./online/others.ts";
import { BrowserSocket } from "./online/socket.ts";
import { isPlaceId, placeInfo } from "./places/catalog.ts";
import type { PlaceId } from "./places/catalog.ts";
import { NerveGlow } from "./nerves/glow.ts";
import { Xray, pixelsLong } from "./nerves/xray.ts";
import { sceneFor } from "./places/edition.ts";
import type { Around, Felt } from "./places/types.ts";
import { Bubbles } from "./scene/bubbles.ts";
import { FeedingFx } from "./scene/feeding-fx.ts";
import { Fireflies } from "./scene/fireflies.ts";
import { clockHours, timeAt } from "./scene/light.ts";
import { DustMotes } from "./scene/motes.ts";
import { Outside, nativeWeather } from "./scene/outside.ts";
import { Footprints, WATER } from "./scene/prints.ts";
import { ClingingSpecks } from "./scene/specks.ts";
import { cheaperEyes, cheaperPixels } from "./quality.ts";
import type { Quality, Warmth } from "./quality.ts";
import { loadDay, loadShelf, loadTableSeat, read, saveDay, saveShelf, saveTableSeat } from "./settings.ts";
import type { Settings, ShelfChoices, TableSeat } from "./settings.ts";
import { Stage } from "./stage.ts";
import { aimAt, FLY_MIDDLE } from "./tools/aim.ts";
import { Hands, PUFF_RADIUS, TRAY_TOOLS, selectTrayTool, trayIndex } from "./tools/hands.ts";
import type { ToolId } from "./tools/hands.ts";
import { HandsView } from "./tools/view.ts";
import { meanLight, SENSES } from "./why/signals.ts";
import { Tally } from "./stats/tally.ts";
import { Recorder, SAMPLE_HZ } from "./why/recorder.ts";
import type { Recorded } from "./why/recorder.ts";
import { ReplayView } from "./why/replay.ts";
import { loadingLayout, touchSlop } from "./ui/layout.ts";
import type { LoadingLayout } from "./ui/layout.ts";
import { Trace, traceTool } from "./ui/trace.ts";
import { RegionReadout } from "./ui/region.ts";
import { ACTION_NAME } from "./why/marks.ts";
import { LOADING_HITS, arrival, drawBrainFailure } from "./ui/loading.ts";
import { Overlay } from "./ui/overlay.ts";
import { STRINGS } from "./ui/strings.ts";
import { UiRenderer, pageCanvas } from "./ui/cards.ts";
import { loadPostcard } from "./ui/postcards/images.ts";
import { AboutScreen } from "./ui/shell/about.ts";
import { Tray } from "./ui/shell/tray.ts";
import { Fader } from "./ui/shell/fader.ts";
import { ShelfScreen } from "./ui/shell/shelf.ts";
import type { KitScreen } from "./ui/shell/screen.ts";
import { SyncScreen } from "./ui/screens/sync.ts";
import type { SyncAction, SyncView } from "./ui/screens/sync.ts";
import type { Knock, NewRoom, Point, ScreenId, Shell, TableNow } from "./ui/screens/types.ts";
import { VisitScreen } from "./ui/screens/visit.ts";
import { BrowserTextEntry, NativeTextEntry, nativeKeyboard } from "./ui/text-entry.ts";

// Node and the private harness can exercise every edition.
const BUNDLE: Edition = import.meta.env?.FLY_BUNDLE ?? "rooms";
const ROOM_BUILD = BUNDLE === "rooms";

/** Hidden longer than this (ms), the page wakes with the sky and the weather where the clock has them now, not easing there. */
const AWAY_SETTLE_MS = 30_000;
/** How sensitive the touch surface is: screen widths per full swipe. */
const SWIPE_GAIN = 0.9;
/** Seconds after the veil lifts on a place just arrived at before the camera eases in to the fly. */
const ESTABLISH = 2.2;
const ESTABLISH_WIDE = 1.1;

/** Seconds the world takes to fade out before the fly is carried somewhere else, and to fade in after. */
const VEIL_OUT = 0.45;
const VEIL_IN = 0.9;
/** Seconds without a press before the place's comings and goings start, when the wallpaper hasn't already. */
const QUIET_AFTER = 60;
/** How often the clock, the forecast and the weather outside are looked at again, s: the light moves on that slowly. */
const CLOCK_EVERY = 2;
/** A pad's right stick at full tilt: radians a second round the fly, and up; and Q or E held, round, W or S, up. */
const PAD_ROUND = 2.4;
const PAD_UP = 1.2;
const KEY_ROUND = 1.6;
const KEY_UP = 0.8;
/** How fast + and − held, or a trigger pressed all the way, bring the camera in or take it out (as a power of e, a second). */
const KEY_ZOOM = 1.4;
const PAD_ZOOM = 1.6;

const FIXED_AT_TABLE: ReadonlySet<ToolId> = new Set(["sky", "place"]);
const NOTHING_FIXED: ReadonlySet<ToolId> = new Set();

/** Adds each of `from` to `to`, without the iterator a for…of would make: it runs every frame for every fly. */
function pushAll<T>(to: T[], from: readonly T[]) {
  for (let i = 0; i < from.length; i++) to.push(from[i]);
}

/** Reloads the page into the build that speaks the room's newer protocol, when it may (online/newer.ts): whether it did. */
function reloadForNewerProtocol(): boolean {
  try {
    const next = reloadForNewer(sessionStorage.getItem(NEWER_KEY), PROTOCOL, Date.now());
    if (!next) return false;
    sessionStorage.setItem(NEWER_KEY, next);
  } catch {
    // Without the session's memory a reload that brought this page back would reload again every frame.
    return false;
  }
  location.reload();
  return true;
}

/** What the browser's own inputs are, beside the remote: none on the Apple TV. */
export type Inputs = {
  devices: Devices;
  edition?: Edition;
  transfer?: boolean;
  pointers?: Pointers;
  keyboard?: Keyboard;
  pads?: Gamepads;
};

/** What a pointer pressed on in a menu, until it lets go, or that a press may do nothing more (it woke the wallpaper, the screen changed under it). In play, controls.ts keeps it. */
type Grip = { kind: "screen"; hit: Hit | null; x: number; y: number } | { kind: "spent" };

export class Game implements Shell {
  readonly canvas: HTMLCanvasElement;
  readonly remote: Remote;
  readonly display: Display;
  readonly devices: Devices;
  readonly settings: Settings;
  readonly stage: Stage;
  readonly director: CameraDirector;
  /** The fly the player follows: the camera, the pointer, the pictures in the corners and the stats are its. */
  get life(): Life { return this.#followed.life; }
  readonly #primary: Companion;
  #primaryActive = true;
  #liveMask = 1;
  #followed: Companion;
  readonly #roster: Companion[] = [];
  readonly #roomCompany: Companion[] = [];
  readonly #otherLocals: Companion[] = [];
  readonly fly: FlyView;
  /** The other flies this device lives, each with a brain of its own (Settings → Flies). */
  readonly company: Company;
  /** Every fly but the followed one, as drawn: this device's others, and the other players' at a table. */
  readonly others: OtherFlies | null;
  /** How many flies this device can live: one where it can run only one brain. */
  readonly maxFlies: number;
  /** What its feet leave after it has stood in something sticky or wet: only drawn, never felt. */
  readonly prints: Footprints;
  readonly specks: ClingingSpecks;
  readonly feedingFx: FeedingFx;
  readonly motes: DustMotes;
  meter = new BrainMeter();
  readonly overlay = new Overlay();
  /** The retained UI: cards, icons and effects over the world, the legacy overlay first among them (packages/ui/src/cards). */
  readonly ui = new UiLayer(pageCanvas);
  /** The interface's components (packages/ui/src/kit). */
  readonly uiKit = new Kit(this.ui, pageCanvas);
  readonly #uiRenderer = new UiRenderer(this.ui, this.overlay.texture);
  readonly #composite = uiComposite() ?? null;
  /** Something that builds its own cards and moves them each frame, before the layer's update (the dev gallery). */
  cards: { update(dt: number, time: number): void } | null = null;
  readonly bubbles: Bubbles | null;
  readonly hands: Hands;
  readonly handsView: HandsView;
  readonly haptics: Haptics;
  readonly eyes: Eyes;
  readonly eyesView: EyesView;
  get tally(): Tally { return this.#tallies.get(this.life)!; }
  readonly #tallies = new WeakMap<Life, Tally>();
  /** Each of its flies from launch to launch: who it is, and the body it had. */
  readonly remembered: Remembered;
  #progress: SaveProgress;
  #handoff: FlyHandoff | null = null;
  #cloudWanted = saveStore.native && icloudOptedIn(saveStore.legacy);
  #appliedEpoch: number | null = null;
  #cloudView = "";
  #cloudWhere = "";
  #cloudIssue = "";
  #choiceError = "";
  readonly #restartBrain: Brains["restart"];
  #legacyImported = false;
  #legacyAllowed = false;
  #switchingSave = false;
  #syncRequired = false;
  #transferPanel = false;
  #transferPending: Transfer | null = null;
  #transferStatus = "";
  #transferCode = "";
  #transferBusy = false;
  #transferVersion = 0;
  #incomingName = "";
  #transferTap = "";
  /** How brightly each part of its nervous system glows, from the brain's region rates. */
  readonly glow: NerveGlow;
  readonly xray = new Xray();
  /** The followed fly's last few seconds, kept for Why? (View), and Why? playing them back. */
  recorder = new Recorder();
  readonly why: ReplayView;
  #recorded: Recorded;
  readonly fireflies: Fireflies | null;
  /** The real weather outside, where the Apple TV can tell it; scripts feed it in a browser (`outside.feed`). */
  readonly outside = new Outside(nativeWeather());
  readonly nav = new Navigator<ScreenId>("shelf");
  readonly screens: { shelf: ShelfScreen; about: AboutScreen; online: VisitScreen | null; sync: SyncScreen };
  readonly #panes: KitScreen[];
  readonly edition: Edition;
  readonly places: readonly PlaceId[];
  readonly panel = new Surface(this.uiKit, "play");
  readonly landmarks = new Landmarks(this.panel);
  readonly tray = new Tray(this.panel);
  readonly inspectionStrip = new InspectionStrip(this.panel);
  readonly focusTime = new FocusTime();
  readonly trace = new Trace(this.panel);
  readonly inspection: Inspection;
  readonly fader = new Fader(this.panel);
  readonly depth = new Depth();
  readonly regionReadout = new RegionReadout(this.panel);
  replaying = false;
  controlsVisible = true;
  #press = -1;
  #traceDrag: number | null = null;
  #inspect = false;
  #inspectAt = 0;
  #orbiting = false;
  #magnifying = false;
  #slid = false;
  readonly #lensStart = new THREE.Vector2();
  #preview = -1;
  #overview = { depth: 3, yaw: 0, pitch: 0 };
  #touchOffset = 0;
  readonly #playHit: Hit = { kind: "", index: -1, value: 0, x: 0, y: 0, w: 0, h: 0 };
  #suppressSelect = false;
  readonly #wakeButtons = new Set<RemoteButton>();
  #region = -1;
  #light: number | null = null;
  #bench = false;
  #drawn = 0;
  readonly #download = { fraction: null as number | null, seconds: 0 };
  #wakeTime = 0;
  #accessTarget: "face" | "back" | "air" | null = null;
  #stimulusAt = -Infinity;
  #lastAnnouncement = -Infinity;
  #announcementId = 0;
  #lastAction = -1;
  announcement: { id: number; text: string; selection?: boolean } | undefined;
  /** At a room with others (docs/online.md), its line to the room and the others there; null alone. */
  online: Online | null = null;
  /** How the room this device was last at, or tried to sit at, ended: it left, or was turned away (removed, the room gone, locked). */
  tableEnded: Ended | "offline" | null = null;
  /** A locked room's door, waiting for its password; and how many doors have been come to, each its own (a refusal at the same door is news). */
  knock: Knock | null = null;
  #knocks = 0;
  /** Typing into the fields the game draws (a room's name, its password), where there is a way to. */
  readonly typing: TextEntry | null;
  #typingHit: Hit | null = null;
  readonly touchLoupe: TouchLoupe | null;
  /** The line that lists the rooms, while Online shows them. */
  #lobby: Lobby | null = null;
  /** The fly's own food, kept while it tries a room, to have back if the room never lets it in. */
  #alone: Pantry | null = null;
  /** Seconds since the game started. */
  time = 0;
  /** JavaScript time of the last frame (ms), smoothed. */
  frameMs = 0;
  frameMsAverage = 0;
  /** The wallpaper: nobody has touched the remote for a while. */
  wallpaper = false;
  /** 0 to 1: how much of the menus and hints show (they fade for the wallpaper). */
  uiAlpha = 1;
  /** In a browser, what this device can afford to draw (quality.ts); null on the Apple TV, which is drawn as it is. */
  quality: Quality | null = null;
  /** On a host that says how hot the device is (the Apple TV), the frame rate and pixels it can sustain (quality.ts). */
  warmth: Warmth | null = null;
  /** The graphics context was lost, and nothing can be drawn until it is restored. */
  glLost = false;
  /** The middles of the other flies this device lives, for the bubbles: one each, kept. */
  readonly #middles: THREE.Vector3[] = [];
  /** Where each of the company is, for the place's visitors to keep clear of. */
  readonly #companyAt: Vec3[] = [];
  /** The Flies setting as last seen: when the player changes it, flies taken off for brains that wouldn't run may be tried again. */
  #fliesChosen = 0;
  /** How hard this player's feather is on any of the other flies this device lives, this frame. */
  #companyStroke = 0;
  /** The enamel the followed fly wears now (none alone with no others to tell it from). */
  #mark: string | null = null;
  /** Recent peaks of the giant fibre's escape command, the hand-wired loom, and the eyes' looming detectors (Hz). */
  readonly peaks = { escape: 0, loom: 0, looming: 0 };
  /** A new profile still needs its first frame, or its brain needs a retry. */
  #loading = true;
  #ready = false;
  #brainReady = false;
  #datasetAt = 0;
  #publishedSmellMemory: readonly SmellMemoryReading[] | null | undefined;
  #paddleIn = 0;
  #clockAt = 0;
  #air = new THREE.Vector3();
  /** What the place's own goings-on did to the fly this frame, and what they are given. */
  #felt: Felt = { air: { x: 0, y: 0, z: 0 }, contacts: new Contacts(), looming: [] };
  #around: { -readonly [K in keyof Around]: Around[K] };
  #puff = { x: 0, y: 0, z: 0 };
  /** The air as it blows at the followed fly, which carries smells: the puff before its own carrying. */
  #wind = { x: 0, y: 0, z: 0 };
  #middle = new THREE.Vector3();
  #floorAt = (x: number, z: number, below: number) => this.life.world.heightAt(x, z, below);
  #ndc = new THREE.Vector3();
  #ndc2 = new THREE.Vector2();
  #ray = new THREE.Raycaster();
  #hit: RayHit = { point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 }, solid: -1, t: 0 };
  #eye = { x: 0, y: 0, z: 0 };
  readonly #handInput = { use: false, holding: false, inactive: false, liftOnRelease: true, eye: this.#eye, mirrored: false };
  #lastNow = -1;
  #qualitySeen = 0;
  #warmthSeen = 0;
  /** The pixels and eyes last chosen in Settings, to tell when the player changes them. */
  #chosen: { pixels: string; eyes: string } = { pixels: "", eyes: "" };
  #touchWas = false;
  /** Where the fly is now. */
  #here: PlaceId;
  /** Game time after which a place just arrived at has been seen, lit. */
  #establishedAt = 0;
  /** A place just arrived at is shown whole, until the camera goes back to the player's own orbit. */
  #establishing = false;

  get #travelBeat() {
    return !this.wallpaper && !this.online && (this.#moving !== null || this.time < this.#establishedAt);
  }
  /** Being carried to another place: where, and seconds since the veil began to fall. */
  #moving: { to: PlaceId; t: number; arrived: boolean } | null = null;
  /** The shelf's choices a launch comes back to, as saved. */
  #shelf: ShelfChoices;
  /** The weather outside's state when last logged. */
  #outsideState = "";
  readonly #inputs: Inputs;
  /** Where things go on this screen, laid out again when it changes shape. */
  #loadingLayout: LoadingLayout;
  #frameVersion = -1;
  #typeScale = 1;
  /** The pointer: what it pressed on; where it points in the world, if it is pointing at it (a hovering mouse, a finger on the table); the gesture as the screens see it. */
  #grip: Grip | null = null;
  readonly #aim = { x: 0, y: 0, active: false, moved: false, onWorld: false };
  readonly #point: Point = { type: "hover", x: 0, y: 0, tap: false, dx: 0, dy: 0, hit: null };
  /** A pointer in play, and what it acts on. */
  readonly #controls: PlayControls;
  readonly #target: PlayTarget;
  /** Keys or a pad's stick are turning the camera. */
  #turning = false;
  #cursor = "";
  #seenInput = 0;
  /** This device's key and table, as kept; and what the table hears of the player each send. */
  #seat: TableSeat;
  /** How this device opens a line to a room (null: it can't), and whether it is one of the apps (docs/online.md). */
  readonly #openSocket: OpenTableSocket | null;
  readonly #app: boolean;
  readonly #player: PlayerNow = { away: false, playing: false, handsOut: false, holding: false, eye: { x: 0, y: 0, z: 0 } };
  readonly #tableHost: TableHost | null;
  /** The other devices at the table as the screens have them, by the first of their flies heard of. */
  readonly #devices = new WeakMap<Other, Device>();
  /** Keeping this device in the room open to everyone it is visiting, once the brain is awake (null where it can't play online); and whether the room this device is at, or trying, is a visit's (it ends quietly). */
  #auto: AutoJoin | null = null;
  #autoOnline = false;
  /** What the visit is told each frame, kept: nothing is made per frame. */
  readonly #autoNow: AutoJoinNow = { enabled: true, awake: false, network: true, atRoom: false, series: 0, atSeries: -1 };

  constructor(canvas: HTMLCanvasElement, remote: Remote, brains: Brains, display: Display, inputs: Inputs) {
    this.canvas = canvas;
    this.#restartBrain = brains.restart;
    this.remote = remote;
    this.display = display;
    this.devices = inputs.devices;
    this.#inputs = inputs;
    this.edition = inputs.edition ?? "web";
    const rooms = ROOM_BUILD && this.edition === "rooms";
    this.places = availablePlaces(this.edition);
    this.remembered = new Remembered(newDeviceKey, saveStore.legacy, this.places);
    this.#progress = new SaveProgress(saveStore, this.edition);
    this.haptics = new Haptics(this.devices, () => navigator.getGamepads?.() ?? [], typeof navigator.vibrate === "function" ? navigator.vibrate.bind(navigator) : null);
    this.#controls = new PlayControls();
    this.#target = this.#playTarget();
    this.#openHandoff();
    this.settings = this.#progress.settings();
    this.#here = this.settings.place;
    const scene = sceneFor(this.#here, this.edition);
    const world = new World(scene.place);
    this.#shelf = loadShelf(Date.now(), saveStore.legacy);
    this.hands = new Hands(world, this.#shelf);
    selectTrayTool(this.hands, 0);
    this.hands.setKind("weather", "now");
    this.hands.setKind("light", "clock");
    this.#light = this.#shelf.light?.hours ?? null;
    // The light and the weather are already as chosen, or as the clock (and an answer kept from the
    // last run, if it is still fresh) has them, when the game appears.
    if (this.weatherOutside) this.outside.enabled = this.settings.realWeather;
    this.outside.update(Date.now(), true);
    const time = this.hands.timeOfDay;
    this.stage = new Stage(canvas, time === "clock" ? timeAt(this.outside.lightHours(clockHours(new Date()))) : time, scene);
    this.#primary = this.#followed = companyFly(new Life(world, brains.first), 0);
    this.#roster.push(this.#primary);
    this.#followLight(true);
    const outdoors = BUNDLE !== "web" && this.places.includes("picnic");
    this.fireflies = outdoors ? new Fireflies(this.stage.scene) : null;
    // Its clock keeps the real time of day, whatever light is chosen; its body is as it was last time, the time since lived out (fly-record.ts).
    this.life.rhythm = this.#rhythm();
    const arrived = this.#handoff?.time() ?? Date.now();
    this.remembered.arrive(0, this.life, arrived, this.outside.sunTimes ?? SUMMER, this.#here, true);
    this.fly = new FlyView(this.stage.scene, world);
    this.maxFlies = rooms && brains.another ? Math.min(MAX_OWN, brains.most) : 1;
    // A count chosen where more could live (or by an older build) shows as what lives here.
    this.settings.flies = Math.min(this.settings.flies, this.maxFlies);
    this.#fliesChosen = this.settings.flies;
    this.company = new Company(
      world,
      brains.another ?? (() => brains.first),
      (c) => {
        c.life.rhythm = this.#rhythm();
        this.remembered.arrive(c.slot, c.life, this.#handoff?.time() ?? Date.now(), this.outside.sunTimes ?? SUMMER, this.#here, !this.online);
        this.#startTally(c);
      },
      (c) => {
        this.#tallies.get(c.life)?.save();
        this.remembered.leave(c.slot, c.life, this.#here, Date.now());
      },
    );
    this.others = rooms ? new OtherFlies(this.stage.scene, world) : null;
    if (this.others) this.others.company = this.#otherLocals;
    this.specks = new ClingingSpecks(this.stage.scene);
    this.prints = new Footprints(this.stage.scene, this.specks);
    this.feedingFx = new FeedingFx(this.stage.scene, this.prints.prints);
    this.motes = new DustMotes(this.stage.scene);
    this.director = new CameraDirector(world, display.frame.aspect, scene.camera, this.fly.model);
    // Open from the same three-quarter view as the launch picture. Once the
    // fly moves, the camera holds its bearing until the observer turns it.
    this.director.lookFrom(this.life.body.yaw - 1.21);
    this.bubbles = outdoors ? new Bubbles(this.stage.scene, world) : null;
    this.handsView = new HandsView(this.stage.scene, world);
    this.stage.firstAction = [...this.handsView.firstDrop, this.specks.mesh];
    this.eyes = new Eyes(this.stage, this.life);
    this.eyes.firstAction = this.handsView.firstDropForEyes;
    this.eyes.standIns = this.others;
    this.#around = {
      fly: this.life.body.position, airborne: false, world, pantry: this.life.pantry, weather: this.stage.weather,
      quiet: false, felt: this.#felt, company: this.#companyAt, shared: null,
      dampen: (x, y, z, radius) => this.prints.prints.addSpot(x, y, z, 0, 0, radius, 0.28, WATER, this.time, 16),
    };
    if (this.bubbles) this.eyes.see(this.bubbles.mesh);
    for (const object of this.handsView.seen) this.eyes.see(object);
    this.inspection = new Inspection(this.fly.model);
    this.overlay.scene.add(this.inspection.mesh);
    this.eyesView = new EyesView(this.eyes, this.fly.model);
    this.overlay.scene.add(this.eyesView.mesh);
    this.why = new ReplayView(this.fly.model.nerves, this.ui);
    this.overlay.scene.add(this.why.mesh);
    this.#recorded = { regionRates: this.life.brain.regionRates, state: null, sensed: this.life.sensed, intent: this.life.intent, onFeet: true, jumped: false };
    this.touchLoupe = inputs.pointers ? new TouchLoupe() : null;
    if (this.touchLoupe) this.overlay.scene.add(this.touchLoupe.mesh);
    this.#startTally(this.#primary);
    this.#progressChanges();
    if (saveStore.native) saveStore.subscribe((event) => {
      if (!this.#cloudWanted || this.#switchingSave) return;
      if (this.#handoff && this.cloudStatus !== "account" && (!event.current.enabled || event.current.replica !== this.#handoff.replica)) {
        this.#handoff.accountChanged();
        this.#handoff = null;
        this.remembered.sync = undefined;
        if (this.#transferPanel) this.syncAction("transfer-close");
        this.#appliedEpoch = null;
        this.#reopenProgress();
        this.#restoreFlyProfile();
      }
      if (saveStore.active && !this.#progress.synced) this.#reopenProgress();
      this.#openHandoff();
      if (event.ownershipChanged || event.statusChanged) this.#handoff?.changed();
    });
    this.glow = new NerveGlow(this.fly.model.nerves.glow);
    this.#settle();
    this.fader.onDepth = (depth, immediate) => this.setDepth(depth, immediate);
    this.why.onExit = () => this.closeRewind();
    const getNight = () => this.night;
    const shelf = new ShelfScreen(this, this.uiKit, {
      places: this.places, getNight, loadPostcard,
      metSmells: () => this.remembered.metSmells(this.#followed.slot),
      getLight: () => this.#light,
      setLight: (hours) => this.setLight(hours),
      choose: (place) => this.choosePlace(place),
    });
    const about = new AboutScreen(this, this.uiKit, getNight);
    const sync = new SyncScreen(this, this.uiKit, getNight);
    this.#panes = [shelf, about, sync];
    // The rooms harness exercises the protocol without constructing a directory
    // or opening a socket in the shipped app.
    const visit = rooms ? new VisitScreen(this, this.uiKit, loadPostcard) : null;
    if (visit) this.#panes.push(visit);
    this.screens = { shelf, about, sync, online: visit };
    // The Apple TV's host types with its own keyboard screen, not a page's <input>.
    const keyboard = nativeKeyboard();
    const native = !!(globalThis as { __native?: unknown }).__native;
    this.typing = keyboard ? new NativeTextEntry(keyboard) : typeof document !== "undefined" && !native ? new BrowserTextEntry() : null;
    this.#loadingLayout = loadingLayout(display.frame);
    // Nothing points on the Apple TV: nothing to record.
    this.overlay.hits.enabled = !!inputs.pointers;
    this.ui.hitsEnabled = !!inputs.pointers;
    this.overlay.scene.add(this.#uiRenderer.mesh);
    // The controls can link while the opening light and table are prepared.
    if (this.stage.renderer.extensions.has("KHR_parallel_shader_compile")) {
      this.stage.renderer.compile(this.#uiRenderer.mesh, this.overlay.camera, this.overlay.scene);
    }
    this.#applyFrame();
    this.applySettings(false);
    const roster = this.#roster;
    this.#tableHost = rooms && this.others && this.bubbles ? {
      scene: this.stage.scene,
      stage: this.stage,
      get life() { return roster[0].life; },
      company: { list: this.#roomCompany },
      others: this.others,
      hands: this.hands,
      fly: { get pose() { return roster[0].pose; } },
      eyes: this.eyes,
      bubbles: this.bubbles,
      flies: () => this.#fliesWanted(),
      seat: (flies) => this.#seated(flies),
      share: (pantry) => this.#share(pantry),
      felt: this.#felt,
      here: () => this.#here,
      moving: () => !!this.#moving && !this.#moving.arrived,
      moveTo: (place) => this.moveTo(place, true),
      onWorld: (settle) => this.#followLight(settle),
    } : null;
    this.#seat = rooms ? loadTableSeat(newDeviceKey, saveStore.legacy) : { key: "", table: null };
    [this.#openSocket, this.#app] = rooms ? tableLines() : [null, false];
    // Invited to a room, or still at one of its own it was at when it last closed: it sits down there.
    // Otherwise at home, or, on a visit, once the brain is awake, in the room open to everyone it is visiting (AutoJoin), unless opened `?alone` (for checks and scripts).
    if (rooms && this.canPlayOnline) {
      const kept = this.#seat.table;
      const launch = launchSeat(invitedTo(location.href), kept);
      this.#auto = new AutoJoin(kept);
      if (new URL(location.href).searchParams.has("alone")) this.#auto.stop();
      // A link to a room open to everyone is a visit there, as soon as the brain is awake.
      if (launch.visit) this.#belongIn(launch.visit);
      if (launch.sit && !this.#cloudWanted) this.#sit(launch.sit, null);
    }
    // A phone's keyboard comes up only for a field focused during the tap itself.
    if (inputs.pointers && this.typing) {
      inputs.pointers.onDown = (x, y) => {
        const hit = this.#hitAt(x, y);
        this.#typingHit = hit && { ...hit };
      };
      inputs.pointers.onTap = (x, y) => this.#typeOnTap(x, y);
    }
    // A link opened while the app runs (a universal link on a phone): this room, leaving any other.
    if (rooms && this.canPlayOnline) window.addEventListener?.(INVITE_EVENT, (event) => {
      const code = invitedTo(String((event as CustomEvent<unknown>).detail));
      if (!code || this.online?.code === code) return;
      this.leaveTable();
      this.joinRoom(code);
    });
  }

  /** Rooms with others need a line to the room server: a WebSocket, or the Apple TV host's. */
  get canPlayOnline() {
    return this.#openSocket !== null;
  }

  /** Makes a room and sits at it, under this light and weather: its link can be shared at once. */
  startRoom(room: NewRoom) {
    if (!ROOM_BUILD || !this.#mayChoose()) return;
    const start = { ...tableStart(room.place, this.hands.timeOfDay, this.hands.weather), name: room.name, listed: room.listed };
    this.#sit(newTableCode(), start, room.password || null);
  }

  /** Sits at a room by its code, with its password if it is locked. A room open to everyone is a visit from now on, until the player goes home. */
  joinRoom(code: string, password?: string) {
    if (!ROOM_BUILD || this.online?.code === code || !this.#mayChoose(code)) return;
    if (everyoneSeries(code) < 0) {
      this.#sit(code, null, password || null);
      return;
    }
    this.#belongIn(code);
    this.#auto?.begin();
    this.#sit(code, null, null, true);
    this.#explicitVisit = true;
  }

  /** A room open to everyone, chosen by the player (from the list, by its code or its link): the fly visits its series now, and comes back to that room, this launch and later ones, until it goes home. */
  #belongIn(code: string) {
    this.settings.visit = everyoneSeries(code);
    this.#progress.saveSettings(this.settings);
    this.#auto?.at(code);
    this.#auto?.resume();
  }

  /** Online → Go home: out of whatever room it is in, alone, and carried to the place it lives. */
  goHome() {
    this.settings.visit = -1;
    this.#progress.saveSettings(this.settings);
    if (this.online) {
      const quiet = this.#autoOnline;
      this.online.leave();
      this.#stand("left", quiet);
    }
    this.#settlePlace();
  }

  /** Visiting a room open to everyone, taken there by the player (in it, or trying to be). */
  get visiting() {
    return this.settings.visit >= 0;
  }

  /** Whether the player may go to a room of their choosing now (`code`, if it is one already made): alone, or in a room open to everyone (or on the way to one), which is left for it. */
  #mayChoose(code?: string) {
    if (!this.canPlayOnline || this.#cloudBlocked) return false;
    const online = this.online;
    if (online && !online.everyone && !this.#pending) return false;
    // Left for this room's door: still at it, on the way in.
    const knock = this.knock;
    this.leaveTable();
    if (knock?.code === code) this.knock = knock;
    return true;
  }

  /** On the way to the room open to everyone it is visiting, not yet let in: to the player, still alone. */
  get #pending() {
    return !!this.online && this.#autoOnline && !this.online.welcomed;
  }

  /** The network is back: the brain's download, and sitting with others, are tried again now. */
  networkBack() {
    this.retryBrain(true);
    this.#auto?.hurry();
  }

  /** Comes to a locked room's door from the list (or goes away from it). */
  door(room: { code: string; name: string } | null) {
    this.knock = room && { code: room.code, name: room.name, wrong: false, seq: ++this.#knocks };
  }

  /** Where the fly is now. */
  get here(): PlaceId {
    return this.#here;
  }

  get movingTo() { return this.#moving?.to; }

  /** The listed rooms, while Online is showing them. */
  get rooms() {
    return this.#lobby?.rooms ?? null;
  }

  get lobbyStatus() {
    return this.#lobby?.status ?? "connecting";
  }

  /** The list of rooms is open while Online is up and this device is at none (on its other faces too, so that coming back to the list finds it as it is). */
  #browse(dt: number) {
    if (!ROOM_BUILD) return;
    // In a room open to everyone the list is there too, to go to another from.
    const wanted = this.nav.current === "online" && this.canPlayOnline && (!this.online || this.online.everyone || this.#pending);
    if (wanted && !this.#lobby && this.#openSocket) this.#lobby = new Lobby(this.#openSocket, roomsUrl(location.href, this.#app));
    else if (!wanted && this.#lobby) {
      this.#lobby.close();
      this.#lobby = null;
    }
    this.#lobby?.update(dt);
    // A room server newer than this page: the newer page speaks its protocol.
    if (this.#lobby?.status === "version") tryProtocolReload(this.#app, reloadForNewerProtocol);
  }

  /** Starts typing into a field as a tap on it lifts, while the browser still counts it as the player's doing. */
  #typeOnTap(x: number, y: number) {
    const hit = this.#hitAt(x, y);
    const current = this.nav.current;
    if (!sameTarget(this.#typingHit, hit)) return;
    if (current === "online") {
      if (hit?.kind === KIT_HIT && hit.id) this.screens.online?.typeNow(hit.id);
      return;
    }
    if (hit?.kind !== KIT_HIT || current !== "sync") return;
    const id = hit.id ?? "";
    if (id === "transfer-paste" || id === "transfer-read" || id === "transfer-file" || id === "transfer-copy") {
      this.syncAction(id);
      this.#transferTap = id;
    }
  }

  /** The link to the table this device is at. */
  get tableLink(): string | null {
    return ROOM_BUILD && this.online && typeof location !== "undefined" ? inviteLink(location.href, this.online.code, this.#app) : null;
  }

  /** A share sheet or a clipboard to hand the link on with: not on the Apple TV, where a phone scans the room's QR code instead. */
  get canShare() {
    return typeof navigator !== "undefined" && (typeof navigator.share === "function" || !!navigator.clipboard);
  }

  /** Hands the table's link on: the share sheet, or the clipboard. Called from a press. */
  shareTable(): Promise<Shared> {
    const link = this.tableLink;
    return ROOM_BUILD && link ? share(link) : Promise.resolve("failed");
  }

  #visitors: Other[] = [];
  #participants: Device[] = [];
  #tableSince = 0;
  #explicitVisit = false;
  #tableView: TableNow | null = null;

  /** The room as the screens show it: each other device there by its player, with its flies' colours. */
  get table(): TableNow | null {
    const online = this.online;
    if (!ROOM_BUILD || !online || this.#pending) return null;
    const others = online.others.list;
    const flies = others.length + online.mine.length;
    const place = online.place ?? this.#here;
    const name = online.room?.name ?? null;
    const disconnect = !online.joined && online.welcomed && this.time - this.#tableSince >= 10 ? "offline" : "";
    if (this.#visitors.length !== others.length || others.some((other, index) => this.#visitors[index] !== other)) {
      this.#visitors = others.slice();
      this.#participants = devicesOf(others, this.#devices);
    }
    const before = this.#tableView;
    if (before?.code === online.code && before.name === name && before.joined === online.joined &&
      before.starting === online.starting && before.place === place && before.flies === flies &&
      before.disconnect === disconnect && before.others === this.#participants) return before;
    const link = this.tableLink;
    if (!link) return null;
    return this.#tableView = {
      name, code: online.code, link, starting: online.starting, joined: online.joined, everyone: online.everyone,
      place, flies, disconnect, others: this.#participants,
    };
  }

  /** A fly's clock, as every fly's here keeps it: the real time of day, and the sun's times where the TV can tell them. */
  #rhythm() {
    return new Rhythm(clockHours(new Date()), this.outside.sunTimes ?? SUMMER, undefined, this.settings.pace);
  }

  /** How many flies live here now, including the one the player follows. */
  get flies() { return this.#roster.length; }

  #startTally({ life, slot }: Companion) {
    const id = this.remembered.get(slot)?.id;
    this.#tallies.set(life, new Tally(life, Date.now(), (date) => loadDay(date, saveStore.legacy, slot, id), (day) => {
      if (this.#cloudBlocked || (!this.#cloudWanted && id && read(saveStore.legacy, flySlotKey(slot))?.id !== id)) return;
      saveDay(day, saveStore.legacy, slot, id);
    }));
  }

  #wantedSlots() {
    const resting = (this.settings.restingFlies ?? 0) & ((1 << this.maxFlies) - 1);
    let slots = 0;
    let remaining = this.settings.flies;
    for (let slot = 0; slot < this.maxFlies && remaining > 0; slot++) {
      if (resting & (1 << slot)) continue;
      slots |= 1 << slot;
      remaining--;
    }
    return slots || 1;
  }

  #availableSlots() {
    let slots = this.#wantedSlots() & ~this.company.failedSlots;
    const sync = this.#handoff;
    if (sync) {
      for (let slot = 1; slot < this.maxFlies; slot++) {
        if (sync.epoch(slot) === null) slots &= ~(1 << slot);
      }
    }
    return slots || 1;
  }

  #fliesWanted() {
    let count = 0;
    for (let slots = this.#availableSlots(); slots; slots &= slots - 1) count++;
    return count;
  }

  #flock() {
    if (this.settings.flies !== this.#fliesChosen) {
      this.#fliesChosen = this.settings.flies;
      this.settings.restingFlies = 0;
      this.company.lost = this.company.failedSlots = 0;
    }
    const lost = this.company.tend(this.time);
    const online = this.online;
    if (online) {
      if (online.joined) {
        online.recount(this.#fliesWanted());
        // Returning to an already granted seat need not wait for another reply.
        this.#seated(online.mine);
      } else if (lost) this.#liveSlots(this.#availableSlots(), this.flies);
    } else if (lost || this.#primary.life.brain.status === "running" || this.company.list.length) {
      if (this.#liveSlots(this.#availableSlots(), this.maxFlies)) this.#colourAlone();
    }
  }

  #liveSlots(slots: number, limit: number) {
    let selected = 0;
    for (let slot = 0; slots >> slot && limit > 0; slot++) {
      if (!(slots & (1 << slot))) continue;
      selected |= 1 << slot;
      limit--;
    }
    if (!selected || selected === this.#liveMask) return false;
    const pantry = this.life.pantry;
    this.company.select(selected, pantry);
    const primaryActive = !!(selected & 1);
    if (primaryActive !== this.#primaryActive) {
      const life = this.#primary.life;
      const now = Date.now();
      if (primaryActive) {
        life.rhythm = this.#rhythm();
        const { x, z, yaw, y } = life.world.place.start;
        life.setDown(x, z, yaw, y);
        this.remembered.arrive(0, life, this.#handoff?.time() ?? now, this.outside.sunTimes ?? SUMMER, this.#here, !this.online);
      } else {
        this.#tallies.get(life)?.save();
        this.remembered.leave(0, life, this.#here, now);
      }
      this.#primaryActive = primaryActive;
    }
    this.#companyChanged();
    return true;
  }

  #colourAlone() {
    for (const c of this.#roster) {
      c.id = 0;
      c.colour = COLOURS[c.slot % COLOURS.length];
    }
    this.#markFollowed(this.#followed.colour);
  }

  #seated(flies: readonly SeatedFly[]) {
    if (!flies.length) return;
    this.#liveSlots(this.#availableSlots(), flies.length);
    for (let i = 0; i < this.#roster.length; i++) {
      this.#roster[i].id = flies[i].id;
      this.#roster[i].colour = flies[i].colour;
    }
    this.#markFollowed(this.#followed.colour);
  }

  #markFollowed(colour: string | null) {
    if (colour === this.#mark) return;
    this.#mark = colour;
    this.fly.model.mark(colour);
  }

  #companyChanged(restarted = false) {
    const roster = this.#roster;
    this.#liveMask = 0;
    roster.length = 0;
    if (this.#primaryActive || !this.company.list.length) roster.push(this.#primary);
    for (const c of this.company.list) roster.push(c);
    this.#roomCompany.length = 0;
    for (let i = 1; i < roster.length; i++) this.#roomCompany.push(roster[i]);
    const chosen = followedFly(roster, this.settings.followedFly ?? 0, this.#followed);
    if (restarted || chosen !== this.#followed) {
      this.#followed = chosen;
      this.specks.clear();
      this.prints.feet.clear();
      this.feedingFx.clear();
      this.meter = new BrainMeter();
      this.recorder = new Recorder();
      this.glow.clear();
      this.peaks.escape = this.peaks.loom = this.peaks.looming = 0;
      this.#lastAction = -1;
      this.#stimulusAt = this.#lastAnnouncement = -Infinity;
      this.announcement = undefined;
    }
    const list = this.#otherLocals;
    list.length = 0;
    for (const c of roster) {
      this.#liveMask |= 1 << c.slot;
      c.life.tendsPantry = c === this.#followed;
      if (c !== this.#followed) list.push(c);
    }
    this.eyes.company(list.map((c) => c.life), this.life);
    while (this.#middles.length < list.length) this.#middles.push(new THREE.Vector3());
    this.#middles.length = list.length;
    this.#companyAt.length = 0;
    for (const c of list) this.#companyAt.push(c.life.body.position);
    this.#around.fly = this.life.body.position;
    this.#markFollowed(this.#followed.colour);
    this.overlay.dirty = true;
  }

  #share(pantry: Pantry) {
    this.#primary.life.share(pantry);
    this.company.share(pantry);
  }

  /** The starter takes another device's flies off the table. */
  removeFly(id: number) {
    this.online?.remove(id);
  }

  /** Leaves the table: the fly is alone again where it is, until a visit sits it in its room again (at once, on one). */
  leaveTable() {
    if (!this.online) return;
    const quiet = this.#pending;
    this.online.leave();
    this.#stand("left", quiet);
    this.#auto?.hurry();
  }

  /** `auto`: a visit's room (AutoJoin): how it ends is not news. */
  #sit(code: string, start: TableStart | null, password: string | null = null, auto = false) {
    this.tableEnded = null;
    this.#tableSince = this.time;
    this.#explicitVisit = false;
    this.#tableView = null;
    if (!ROOM_BUILD || !this.#openSocket || !this.#tableHost) return;
    this.#alone = this.life.pantry;
    this.online = new Online(this.#tableHost, this.#openSocket, roomsUrl(location.href, this.#app), code, this.#seat.key, start, password);
    this.#autoOnline = auto;
    this.#seat.table = code;
    saveTableSeat(this.#seat, saveStore.legacy);
    // A room of the player's own goes in the address, for a reload to come back to; everyone's are anyone's anyway.
    if (everyoneSeries(code) < 0) showInAddress(code);
    this.#lockTools();
  }

  /** Takes the table out of the world: it ended (`why`), or the player left. `quiet`: a visit's try, which nobody needs to hear about. */
  #stand(why: Ended | "offline", quiet = false) {
    const online = this.online;
    if (!ROOM_BUILD || !online) return;
    online.dispose();
    this.online = null;
    this.#tableView = null;
    this.#visitors = [];
    this.#participants = [];
    this.#autoOnline = false;
    this.#explicitVisit = false;
    this.tableEnded = quiet ? null : why;
    if (this.canvas.dataset) Online.unpublish(this.canvas.dataset);
    // A locked room: its door, to try its password (again). Quietly, there is no door to come to.
    if (!quiet && why === "locked") {
      this.knock = { code: online.code, name: online.line.lockedName ?? this.knock?.name ?? "", wrong: online.triedPassword, seq: ++this.#knocks };
      if (this.nav.current !== "online") this.open("online");
    } else if (!quiet && why !== "busy") this.knock = null;
    // Its own food again (as it was, if the room never let it in), and its own light and weather, as its shelf had them.
    this.#share(!online.welcomed && this.#alone ? this.#alone : new Pantry(this.life.world, this.life.world.place.patches));
    this.#alone = null;
    // Its flies are its own again, in their colours alone.
    this.#markFollowed(null);
    this.#colourAlone();
    this.#companyChanged();
    for (const id of ["light", "weather"] as const) this.hands.setKind(id, this.#shelf[id]?.kind ?? (id === "light" ? "clock" : "now"));
    this.#lockTools();
    this.#followLight(true);
    this.#seat.table = null;
    saveTableSeat(this.#seat, saveStore.legacy);
    showInAddress(null);
    this.overlay.dirty = true;
  }

  /** At a table, the light, the weather and the place are the starter's to choose; in a room open to everyone, they are each player's own (the place is chosen by going to its room). */
  #fixedTools(): ReadonlySet<ToolId> {
    const online = this.online;
    if (!online?.welcomed || !online.joined || online.starting || online.everyone) return NOTHING_FIXED;
    return FIXED_AT_TABLE;
  }

  #lockTools() {
    this.hands.fixed = this.#fixedTools();
  }

  /** The table, each frame: its line, the others, and how it ends. */
  #table(dt: number) {
    const online = this.online;
    if (!ROOM_BUILD || !online) return;
    online.update(dt, this.director.camera, this.time, this.#floorAt);
    if (this.hands.fixed !== this.#fixedTools()) this.#lockTools();
    // A room open to everyone may not be the one asked for: a reload comes back to the one it is.
    if (online.welcomed && this.#seat.table !== online.code) {
      this.#seat.table = online.code;
      saveTableSeat(this.#seat, saveStore.legacy);
      this.#auto?.at(online.code);
    }
    if (online.joined) {
      this.#tableSince = this.time;
      this.#explicitVisit = false;
    }
    const ended = online.ended ?? (!this.#autoOnline && !online.welcomed && this.time - this.#tableSince >= 10 ? "offline" : null);
    if (!ended) return;
    // A page from before the server's last deploy: the newer page speaks its protocol.
    if (ended === "version" && tryProtocolReload(this.#app, reloadForNewerProtocol)) return;
    // On a visit: alone again, quietly, and perhaps another try later.
    const quiet = this.#autoOnline;
    const explicit = this.#explicitVisit;
    if (quiet && ended !== "offline") this.#auto?.ended(ended);
    this.#stand(ended, quiet);
    if (quiet && explicit) this.tableEnded = ended;
    // A room of someone's own gone: home again (a visit, unless it can't be, waits there to try again).
    if (!quiet) this.#settlePlace();
    if (!quiet && this.nav.current !== "online" &&
      (ended === "version" || ended === "removed" || ended === "unknown" || ended === "full" || ended === "offline")) this.open("online");
  }

  /** On a visit, sitting in the room open to everyone it is visiting once the brain is awake, and going to another place's room when the visit moves there: or giving up a try that comes to nothing, quietly. */
  #autoJoin(dt: number) {
    const auto = this.#auto;
    if (!auto) return;
    const online = this.online;
    const mine = online && this.#autoOnline ? online : null;
    const now = this.#autoNow;
    now.enabled = this.settings.visit >= 0;
    now.awake = !this.#loading && this.brain.status === "running";
    now.network = typeof navigator === "undefined" || navigator.onLine !== false;
    // At a locked room's door in Online, on the way in: sat in the visit's room now, the door would give way to that room's face.
    now.atRoom = !!online || (!!this.knock && this.nav.current === "online");
    now.series = Math.max(0, this.settings.visit);
    now.atSeries = mine?.welcomed ? everyoneSeries(mine.code) : -1;
    const act = auto.update(dt, now, !!mine?.welcomed, (mine?.line.reconnects ?? 0) > 0);
    if (act === "join") this.#sit(auto.code, null, null, true);
    else if (act === "switch" && mine) {
      mine.leave();
      this.#stand("left", true);
      // Carried there at once, as alone, while its room lets it in; Everyone's say where they are once they have.
      const place = seriesPlace(now.series);
      if (place !== null && isPlaceId(place)) this.moveTo(place);
      this.#sit(auto.code, null, null, true);
    } else if (act === "abandon" && mine) {
      const explicit = this.#explicitVisit;
      mine.leave();
      this.#stand("left", true);
      if (explicit) this.tableEnded = "offline";
    }
  }

  /** What the table hears of the player with its fly: whether it is living, at the remote, and where the hand is. */
  #playerNow(): PlayerNow {
    const p = this.#player;
    const playing = this.nav.current === "play" && !this.wallpaper;
    p.away = typeof document !== "undefined" && document.hidden;
    p.handsOut = playing;
    p.playing = playing && (performance.now() - Math.max(this.remote.lastInputAt, this.devices.at)) / 1000 < QUIET_AFTER;
    p.holding = playing && (this.remote.held.has("select") || (this.#controls.holding && this.#aim.onWorld));
    this.#copyEye();
    p.eye = this.#eye;
    return p;
  }

  /** The screen's shape. */
  get shape(): Frame {
    return this.display.frame;
  }

  /** Whose buttons the hints show: the remote's, a keyboard's or a pad's; none for a pointer, where the screen is the affordance. */
  get glyphs(): GlyphSet | null {
    const d = this.devices.current;
    return d === "remote" ? "remote" : d === "keys" ? "keys" : d === "pad" ? "pad" : null;
  }

  /** Lays everything out for the screen's shape, if it has changed: nothing in the world is built again. */
  #applyFrame() {
    if (this.display.version === this.#frameVersion) return;
    const first = this.#frameVersion < 0;
    this.#frameVersion = this.display.version;
    const frame = this.display.frame;
    if (this.#typeScale !== uiPreferences.textScale) {
      this.#typeScale = uiPreferences.textScale;
      for (const image of this.ui.atlas.images) image.dirty = true;
    }
    if (!first) {
      this.#inputs.pointers?.cancel();
      this.#letGo();
    }
    // The Apple TV's frame is the one everything starts in: nothing to resize there.
    if (frame !== TV_FRAME) {
      this.stage.resize(frame);
      this.overlay.resize(frame);
      this.director.setAspect(frame.aspect);
    }
    const pixels = this.display.pixels;
    this.stage.setUi(pixels, this.#composite);
    const page = uiPageSize(pixels);
    this.ui.resize(frame.design.width, frame.design.height, pixels.width, pixels.height, page.width, page.height);
    this.#loadingLayout = loadingLayout(frame);
    this.#bench = benchMode(frame);
    this.tray.layout(frame, this.#bench);
    const trayTop = this.tray.bounds.y;
    this.inspectionStrip.layout(frame, this.tray.bounds, this.tray.keyRect(0).y, this.tray.traceRect, this.hasFocusTime);
    this.trace.layout(this.traceRect);
    this.fader.layout(frame, trayTop, this.#bench);
    const back = this.inspectionStrip.back;
    this.touchLoupe?.layout(back.y + back.h, this.fader.leftEdge, trayTop, this.#bench);
    this.landmarks.layout(frame, trayTop, this.fader.leftEdge);
    this.director.layoutDepth(frame, trayTop, this.#bench);
    this.eyesView.layout(frame, trayTop, pixels, this.fader.leftEdge, this.fader.topEdge);
    this.regionReadout.layout(frame, this.fader.leftEdge, this.#bench);
    this.why.layout(frame);
    for (const screen of this.#panes) screen.layout(frame);
    this.overlay.dirty = true;
  }

  #frameRoom() {
    const { director, shape } = this;
    const { width, height } = shape.design;
    // Only Rewind shares the screen with the fly. Keep the user's view
    // behind the Shelf, even when only a sliver is visible at its edges.
    director.framing.begin(width, height, shape.safe);
    if (this.replaying && !this.#loading) director.framing.cover(this.why.bounds);
    director.frameFor(width, height);
  }

  get brain(): BrainDriver {
    return this.life.brain;
  }

  /** What the last saved memory says for the local fly in this place in line. */
  smellMemory(slot = this.#followed.slot) {
    return this.remembered.smellMemory(slot);
  }

  get weatherOutside() {
    return this.outside.available;
  }

  weatherAttribution(): WeatherAttribution | null {
    return this.outside.attribution();
  }

  /** The host can mirror changing canvas state at the diagnostic publish cadence. */
  accessibilityChanged: (() => void) | null = null;

  get accessScale() {
    return this.#travelBeat ? null : this.fader.scaleReading(this.depth.value, this.director.duPerMm);
  }

  get accessEyes() {
    if (!this.#showEyes()) return undefined;
    const { eyes } = this;
    const facets = eyes.facets.toLocaleString("en-US");
    const description = eyes.standIn ? STRINGS.eyes.standIn(facets)
      : eyes.detail === "off" ? STRINGS.eyes.off(facets)
        : `Light sampled by ${facets} facets of its left and right eyes.`;
    return eyes.light ? `${description} Mean light ${Math.round(meanLight(eyes.light) * 100)} percent.` : description;
  }

  get accessNerves() {
    const regions = this.#glowSummary().split(" ").filter(Boolean).slice(0, 3)
      .map((reading) => reading.split(":")[0].replace(/-/g, " "));
    const description = "Brain and nerve cord. Brightness represents current neural activity.";
    return regions.length ? `${description} Brightest regions: ${regions.join(", ")}.` : description;
  }

  get loading() { return this.#loading; }
  menuChanged() { this.accessibilityChanged?.(); }

  /** Host commands consume their input before the next frame can wake Watch. */
  accessInput(interact = true) {
    this.devices.at = performance.now();
    this.#seenInput = this.devices.at;
    this.controlsVisible = true;
    if (this.wallpaper) this.#stopWallpaper();
    else if (interact && this.screen === "play" && !this.#moving && this.#travelBeat) this.#finishArrival();
  }

  get canTransfer() {
    return this.#inputs.transfer === true;
  }

  get cloudStatus() {
    if (!this.#cloudWanted) return "local";
    return this.#handoff?.state ?? (saveStore.snapshot.enabled ? "account" : "offline");
  }

  // Ownership can arrive between frames. The granted record has to reach Life
  // before even a background save is allowed to write under the new lease.
  get #cloudBlocked() {
    return this.#cloudWanted && (this.#appliedEpoch === null || this.#handoff?.epoch(0) !== this.#appliedEpoch);
  }

  #openHandoff() {
    if (!this.#cloudWanted || this.#handoff || !saveStore.active) return;
    const { replica, device } = saveStore.snapshot;
    const local = this.#legacyAllowed = saveStore.ownsLegacy;
    const continuous = (globalThis as { __fliesSaveNow?: () => number }).__fliesSaveNow;
    this.#handoff = new FlyHandoff(replica, device, (request) => saveStore.request(request),
      (slot) => local ? read(saveStore.legacy, flySlotKey(slot)) : null, continuous ?? (() => performance.now()),
      Date.now, newDeviceKey, (id) => saveStore.snapshot.replica === replica ? saveStore.snapshot.recovery?.[`Fly:${id}`] : undefined);
    this.remembered.sync = this.#handoff;
    const owner = this.#handoff;
    owner.onCheckpoint = (slot) => {
      if (owner !== this.#handoff || this.#cloudBlocked) return;
      const life = this.#roster.find((c) => c.slot === slot)?.life;
      if (life) return this.remembered.checkpoint(slot, life, this.#here, Date.now());
    };
  }

  #cloudFrame() {
    const sync = this.#handoff;
    if (sync) {
      sync.setSlots(this.#cloudBlocked ? 1 : this.#wantedSlots() & ~this.company.failedSlots);
      void sync.update();
    }
    const epoch = sync?.epoch(0) ?? null;
    if (epoch !== this.#appliedEpoch) {
      this.#appliedEpoch = epoch;
      if (this.#transferPanel) this.syncAction("transfer-close");
      if (epoch !== null) {
        this.#restoreFlyProfile();
        this.#keepFlies();
        if (this.#legacyAllowed && !this.#legacyImported) {
          this.#legacyImported = true;
          void this.#progress.importLegacy();
        }
      }
    }
    const blocked = this.#cloudBlocked;
    this.fly.root.visible = !blocked;
    if (blocked) {
      this.#loading = false;
      if (this.fly.shadow) this.fly.shadow.visible = false;
      if (this.online) {
        this.online.leave();
        this.#stand("left", true);
      }
      if (this.company.list.length || !this.#primaryActive) {
        this.#primaryActive = true;
        this.company.resize(0, this.life.pantry);
        this.#companyChanged();
      }
      if (this.wallpaper) this.#stopWallpaper();
      // The fly is elsewhere (or iCloud not yet chosen): only iCloud and a transfer are on offer.
      if (this.nav.current !== "sync" && !this.#transferPanel) this.#toSync();
      this.#syncRequired = true;
    } else if (this.#syncRequired && !this.#transferPanel) {
      this.#syncRequired = false;
      if (this.nav.current === "sync") this.play();
    }
    if (sync && !blocked && this.#roster.some((c) => sync.epoch(c.slot) === null)) {
      if (this.online?.mine.length) this.#seated(this.online.mine);
      else this.#liveSlots(this.#availableSlots(), this.maxFlies);
    }
    const view = this.cloudStatus;
    const where = (blocked ? sync?.where : sync?.companionAway) ?? "";
    const issue = saveStore.snapshot.status ?? "";
    if (view !== this.#cloudView || where !== this.#cloudWhere || issue !== this.#cloudIssue) {
      this.#cloudView = view;
      this.#cloudWhere = where;
      this.#cloudIssue = issue;
      this.#syncChanged();
    }
  }

  #progressChanges() {
    this.#progress.onChanged(({ settings }) => {
      if (settings) {
        Object.assign(this.settings, settings);
        this.applySettings(false);
      }
    });
  }

  #restoreFlyProfile(importedPlace?: PlaceId) {
    this.#resetTransfer();
    this.#tallies.get(this.#primary.life)?.save();
    this.#primaryActive = true;
    this.company.resize(0, this.life.pantry);
    this.#companyChanged(true);
    if (this.replaying) this.closeRewind();
    if (this.#restartBrain) {
      this.#primary.life.restart(this.#restartBrain());
      this.#loading = !this.#cloudBlocked;
    }
    this.life.rhythm = this.#rhythm();
    const candidate = importedPlace ?? this.#handoff?.record(0)?.where?.place ?? this.settings.place;
    if (this.places.includes(candidate) && !this.online) {
      if (candidate !== this.settings.place) {
        this.settings.place = candidate;
        this.#progress.saveSettings(this.settings, candidate);
      }
      if (candidate !== this.#here) this.#arrive(candidate);
    }
    this.remembered.arrive(0, this.life, this.#handoff?.time() ?? Date.now(), this.outside.sunTimes ?? SUMMER, this.#here, !this.online);
    this.#startTally(this.#primary);
    this.#lastNow = -1;
  }

  #syncChanged() {
    if (this.nav.current !== "sync") return;
    this.screens.sync.refresh();
    this.overlay.dirty = true;
    this.menuChanged();
  }

  get syncLabel() {
    if (!this.#cloudWanted && !this.remembered.localSaved) return "Not saved";
    if (saveStore.native) return this.canTransfer ? "iCloud & transfer" : "iCloud";
    return this.canTransfer ? "Transfer fly" : undefined;
  }

  get #saveWarning() {
    return this.canTransfer ? "Can’t save on this device. Export your fly before closing."
      : "Can’t save on this device. Changes will be lost when you close the app.";
  }

  syncView(): SyncView {
    const action = (id: string, label: string, icon: IconId): SyncAction => ({ id, label, icon });
    const blocked = this.#cloudBlocked;
    const transfer = action("transfer-open", "Transfer fly", "share");
    const local = action("icloud-local", "Play locally", "place-house");
    if (this.#transferPanel && !blocked) {
      if (this.#transferPending) return {
        title: "Bring in transferred fly?",
        detail: `${this.#incomingName} will replace ${this.remembered.get(0)?.name ?? "your fly"} and its saved memory on this device.`,
        icon: "home-fly",
        canGoBack: true,
        actions: [action("transfer-apply", "Replace fly", "check")],
      };
      const ready = Boolean(this.#transferCode);
      return {
        title: ready ? "Transfer code ready" : "Transfer fly",
        detail: this.#transferStatus || (ready ? "Open the code or file on the other screen."
          : !this.#cloudWanted && !this.remembered.localSaved ? this.#saveWarning : "Move your fly and its learned memory to another device."),
        icon: "share",
        canGoBack: true,
        actions: [
          ...(ready ? [action("transfer-copy", "Copy code", "share"), action("transfer-file", "Export file", "save")]
            : [action("transfer-make", this.#transferBusy ? "Preparing code…" : "Export fly", "share")]),
          ...(!this.#cloudWanted ? [action("transfer-paste", "Paste code", "pencil"), action("transfer-read", "Import file", "save")] : []),
        ],
      };
    }
    if (blocked) {
      const state = this.cloudStatus;
      const away = state === "away";
      const where = this.#handoff?.where;
      const title = away ? (where ? `Your fly is on the ${where}` : "Your fly is on another device")
        : state === "unsupported" ? "Update Flies" : state === "offline" ? "Waiting for iCloud" : "Open your iCloud fly";
      const detail = away ? "Your fly lives on one screen at a time."
        : state === "unsupported" ? "This save needs a newer version." : state === "choice" ? "iCloud may also save this device’s fly and its learned memory." : "";
      const label = state === "choice" ? "Use iCloud fly" : state === "account" ? "Use this iCloud account" : away ? "Bring back" : "Try iCloud again";
      return { title, detail: this.#choiceError || detail, icon: away ? "home-fly" : "save", canGoBack: false, actions: [
        ...(state !== "unsupported" ? [action("icloud-open", label, away ? "back" : "save")] : []),
        local,
      ] };
    }
    const warning = this.#cloudIssue === "quota" ? "iCloud storage full"
      : this.#cloudIssue === "storage" ? "Save storage full"
      : this.#cloudIssue === "service" ? "iCloud unavailable" : "";
    return {
      title: this.syncLabel ?? "Saved on device",
      detail: this.#choiceError || (this.#cloudWanted ? warning || "Your fly is saved in iCloud."
        : this.remembered.localSaved ? "Your fly is saved on this device." : this.#saveWarning),
      icon: saveStore.native ? "save" : "share",
      canGoBack: true,
      actions: [
        ...(this.#cloudWanted && warning ? [action("icloud-retry", "Retry sync", "save")] : []),
        ...(saveStore.native ? [this.#cloudWanted ? local : action("icloud-open", "Use iCloud", "save")] : []),
        ...(this.canTransfer ? [transfer] : []),
      ],
    };
  }

  syncAction(id: string) {
    if (id === this.#transferTap || this.#switchingSave) return true;
    if (id.startsWith("transfer-") && id !== "transfer-close" && (this.#cloudBlocked || !this.canTransfer)) return true;
    if (id.startsWith("transfer-") && id !== "transfer-open" && (!this.#transferPanel || (this.#transferBusy && id !== "transfer-close"))) return true;
    switch (id) {
      case "icloud-retry":
        void saveStore.request({ op: "retry" }).then(() => saveStore.refresh()).catch(() => {});
        return true;
      case "icloud-open":
        if (this.#handoff && this.cloudStatus === "choice") this.#handoff.useCloud();
        else if (this.#handoff && this.cloudStatus !== "account") this.#handoff.bringBack();
        else void this.#useICloud();
        return true;
      case "icloud-local":
        this.#useLocal();
        return true;
      case "transfer-open":
        this.#transferPanel = true;
        break;
      case "transfer-close":
        this.#transferPanel = false;
        this.#resetTransfer();
        this.typing?.end();
        break;
      case "transfer-make":
        void this.#exportFly();
        break;
      case "transfer-copy":
        void this.#copyTransfer();
        break;
      case "transfer-file":
        this.#downloadTransfer();
        break;
      case "transfer-paste":
        this.typing?.begin({ id: "transfer-code", kind: "code", label: "Paste fly code", value: "", max: TRANSFER_CODE_LIMIT });
        break;
      case "transfer-read":
        this.#chooseTransferFile();
        break;
      case "transfer-apply":
        this.#importFly();
        break;
      default:
        return false;
    }
    this.#syncChanged();
    return true;
  }

  async #useICloud() {
    this.#choiceError = "";
    if (!this.#cloudWanted) {
      // A local profile is imported from storage. Never switch away from
      // its live brain if we could only read back an older checkpoint.
      this.#switchingSave = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const latest = this.remembered.checkpoint(0, this.#primary.life, this.#here, Date.now());
        const fly = await Promise.race([latest, new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 1_000); })]);
        if (!fly || !this.remembered.localSaved || !this.remembered.localMatches(0)) {
          this.#choiceError = this.canTransfer ? "Couldn’t save this fly before switching. Try again or export it first."
            : "Couldn’t save this fly before switching. Try again.";
          this.#syncChanged();
          return;
        }
      } finally {
        clearTimeout(timer);
        this.#switchingSave = false;
      }
    }
    if (!saveStore.setCloudPreference(true)) {
      this.#choiceError = "Can’t save your iCloud choice on this device.";
      this.#syncChanged();
      return;
    }
    this.#cloudWanted = true;
    const previous = savedReplica(saveStore.legacy);
    const choice = await saveStore.chooseAccount();
    if (!this.#cloudWanted || !choice) return;
    if (choice !== "bound") {
      this.#choiceError = choice === "changed" ? "Your iCloud account changed. Choose again."
        : "Can’t save this account on this device.";
      this.#syncChanged();
      return;
    }
    if (previous !== saveStore.snapshot.replica) this.#legacyImported = false;
    if (this.#handoff?.state === "account") {
      this.#handoff = null;
      this.#appliedEpoch = null;
    }
    this.#reopenProgress();
    this.#openHandoff();
  }

  #useLocal() {
    if (!this.#cloudWanted) return;
    if (!saveStore.setCloudPreference(false)) {
      this.#choiceError = "Can’t switch to local saves. iCloud is still on.";
      this.#syncChanged();
      return;
    }
    this.#choiceError = "";
    const owner = this.#handoff;
    this.#switchingSave = true;
    const ready = () => {
      this.#switchingSave = false;
      if (owner === this.#handoff && !icloudOptedIn(saveStore.legacy)) this.#resumeLocal();
    };
    const releasing = owner?.sleep({ onStaged: ready });
    if (!owner) ready();
    void saveStore.deactivateAfter(releasing).catch(() => {});
  }

  #resumeLocal() {
    this.#handoff = null;
    this.#cloudWanted = false;
    this.remembered.sync = undefined;
    this.#appliedEpoch = null;
    this.#legacyImported = false;
    this.#reopenProgress();
    this.#restoreFlyProfile();
    this.fly.root.visible = true;
    if (this.#syncRequired) {
      this.#syncRequired = false;
      this.play();
    } else this.#syncChanged();
  }

  #reopenProgress() {
    this.#progress.dispose();
    this.#progress = new SaveProgress(saveStore, this.edition);
    Object.assign(this.settings, this.#progress.settings());
    this.applySettings(false);
    this.#progressChanges();
  }

  #finishTransferTyping() {
    if (!this.#transferPanel || !this.typing) return;
    if (this.typing.active === "transfer-code") return;
    if (this.typing.take() === "done") void this.#readTransfer(decodeTransfer(this.typing.value));
  }

  // A file picker, memory export or decompression can finish after Back,
  // a second import or a change of account. Only the current panel may act.
  #resetTransfer() {
    this.#transferVersion++;
    this.#transferPending = null;
    this.#transferCode = "";
    this.#transferStatus = "";
    this.#incomingName = "";
    this.#transferBusy = false;
  }

  async #readTransfer(candidate: Promise<Transfer>) {
    const version = ++this.#transferVersion;
    try {
      const transfer = await candidate;
      if (this.#transferVersion !== version || !this.#transferPanel) return;
      this.#transferPending = transfer;
      this.#incomingName = parseFly(transfer.fly, Date.now())!.name;
      this.#transferStatus = "";
    } catch {
      if (this.#transferVersion !== version) return;
      this.#transferStatus = "Cannot read this transfer";
    }
    this.#syncChanged();
  }

  #chooseTransferFile() {
    const version = ++this.#transferVersion;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".flies,text/plain";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file && version === this.#transferVersion) void this.#readTransfer(readTransferFile(file));
    };
    input.click();
  }

  async #exportFly() {
    const { slot, life } = this.#followed;
    const fly = this.remembered.get(slot);
    if (!fly || this.#cloudBlocked || this.#transferBusy) return;
    const version = ++this.#transferVersion;
    this.#transferBusy = true;
    try {
      const saved = await this.remembered.checkpoint(slot, life, this.#here, Date.now());
      if (version !== this.#transferVersion || saved !== fly || this.#cloudBlocked) return;
      const code = await encodeTransfer({ fly: { ...flyPayload(fly), at: this.#handoff?.time() ?? fly.at } });
      if (version !== this.#transferVersion || this.remembered.get(slot) !== fly || this.#cloudBlocked) return;
      this.#transferCode = code;
      this.#transferStatus = "";
    } catch {
      if (version === this.#transferVersion) this.#transferStatus = "Cannot export this fly";
    } finally {
      if (version === this.#transferVersion) {
        this.#transferBusy = false;
        this.#syncChanged();
      }
    }
  }

  async #copyTransfer() {
    if (!this.#transferCode || this.#cloudBlocked) return;
    const version = this.#transferVersion;
    try {
      await navigator.clipboard.writeText(this.#transferCode);
      if (version === this.#transferVersion) this.#transferStatus = "Code copied";
    } catch {
      if (version === this.#transferVersion) this.#transferStatus = "Use Export file";
    }
    this.#syncChanged();
  }

  #downloadTransfer() {
    if (!this.#transferCode || this.#cloudBlocked) return;
    const file = new File([this.#transferCode], "fly.flies", { type: "text/plain" });
    if (navigator.canShare?.({ files: [file] })) {
      void navigator.share({ files: [file] }).catch(() => {});
      return;
    }
    const link = document.createElement("a");
    const url = URL.createObjectURL(file);
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  #importFly() {
    const transfer = this.#transferPending;
    if (this.#cloudWanted || !transfer || this.#transferBusy) return;
    this.#transferBusy = true;
    try {
      const store = saveStore.legacy;
      if (!store) throw Error("No local storage");
      for (let i = 1; i < MAX_OWN; i++) {
        if (read(store, flySlotKey(i))?.id === transfer.fly.id) throw Error("Fly already exists");
      }
      const place = parseFly(transfer.fly, Date.now())?.where?.place;
      if (!this.remembered.localMatches(0)) {
        this.#transferPending = null;
        this.#transferStatus = "The saved fly has changed. Reopen Flies before importing.";
        return;
      }
      // No frame, autosave or lifecycle event may run between replacing
      // the local record and adopting it as the current fly.
      saveStore.writeLocal([{ key: flySlotKey(0), value: JSON.stringify(transfer.fly) }]);
      this.#restoreFlyProfile(place);
      this.#transferStatus = "Fly imported";
      this.#transferPending = null;
    } catch {
      this.#transferPending = null;
      this.#transferStatus = "Could not import this fly";
    } finally {
      this.#transferBusy = false;
      this.#syncChanged();
    }
  }

  get screen(): ScreenId {
    return this.nav.current;
  }

  get night() {
    return this.stage.light.stars >= 0.35;
  }

  setLight(hours: number | null) {
    if (hours !== null && (!Number.isFinite(hours) || hours < 0 || hours >= 24)) return;
    this.#light = hours;
    this.hands.setKind("light", "clock");
    this.#shelf.light = { kind: "clock", at: Date.now(), hours };
    saveShelf(this.#shelf, saveStore.legacy);
    this.#followLight(true);
  }

  choosePlace(place: PlaceId) {
    if (!this.places.includes(place) || !this.placesAvailable) return;
    this.remembered.choosePlace(0);
    this.settings.place = place;
    this.#progress.saveSettings(this.settings, place);
    this.play();
    this.#settlePlace();
  }

  get placesAvailable() {
    return !this.online && !this.visiting && !this.#cloudBlocked && !this.#moving;
  }

  open(screen: ScreenId) {
    if (screen === "online" && !this.canPlayOnline) return;
    if (screen === "play") { this.play(); return; }
    // Without iCloud the only destination is the transfer itself.
    if (screen === "sync" && !saveStore.native && this.canTransfer) this.#transferPanel = true;
    if (screen === "shelf") this.nav.reset("shelf");
    else this.nav.push(screen);
    this.#entered();
  }

  back() {
    if (this.#transferPanel) {
      if (this.#transferPending) {
        this.#resetTransfer();
        this.#syncChanged();
        return;
      }
      this.syncAction("transfer-close");
      if (saveStore.native) return;
    }
    if (this.nav.current === "sync" && this.#cloudBlocked) return;
    if (this.replaying) this.closeRewind();
    else if (this.screen === "play") {
      if (this.focusPart >= 0) this.leaveStructure();
      else if (this.depth.target > 2) this.setDepth(2);
      else this.open("shelf");
    } else if (this.nav.pop()) this.#entered();
    else this.play();
  }

  play() {
    if (this.#cloudBlocked || this.#transferPanel) return;
    this.nav.reset("shelf");
    this.nav.push("play");
    this.director.focusPart(-1);
    this.depth.set(2, true, false, false);
    this.#entered();
  }

  watch() {
    if (this.#cloudBlocked) return;
    this.play();
    this.#startWallpaper();
  }

  #toSync() {
    this.nav.reset("shelf");
    this.open("sync");
  }

  applySettings(save = true) {
    const s = this.#progress.forDisplay(this.settings);
    this.haptics.enabled = s.rumble;
    // The player chose a picture: take it at its word until the device shows it can't keep up.
    if (save && this.quality && (s.pixels !== this.#chosen.pixels || s.eyes !== this.#chosen.eyes)) this.quality.reset();
    this.#chosen.pixels = s.pixels;
    this.#chosen.eyes = s.eyes;
    this.#applyPicture();
    this.director.wallpaperStyle = s.wallpaperCamera;
    if (this.weatherOutside && this.outside.enabled !== s.realWeather) {
      this.outside.enabled = s.realWeather;
      this.#clockAt = 0;
    }
    // The flies' clocks take a new pace when they are next put right: on the next frame.
    if (this.life?.rhythm && this.life.rhythm.pace !== s.pace) this.#clockAt = 0;
    if (save) this.#progress.saveSettings(s);
  }

  /** The pixels and eyes the player chose, or cheaper ones if this device can't afford them or sustain them. */
  #applyPicture() {
    const s = this.settings;
    const limit = this.quality?.current;
    const warm = this.warmth?.current;
    let pixels = limit ? cheaperPixels(s.pixels, limit.pixels) : s.pixels;
    if (warm) pixels = cheaperPixels(pixels, warm.pixels);
    this.stage.setPixels(pixels, limit?.antialias ?? true, limit?.scale);
    this.eyes.detail = limit ? cheaperEyes(s.eyes, limit.eyes) : s.eyes;
    this.eyes.rate = limit?.eyesRate ?? 1;
    this.#qualitySeen = this.quality?.changes ?? 0;
    this.#warmthSeen = this.warmth?.changes ?? 0;
  }

  /** Frames a second the game draws at most: what this device can afford, and sustain. */
  get fps() {
    return Math.min(this.quality?.current.fps ?? 60, this.warmth?.current.fps ?? 60);
  }

  /** Tries the brain again after it failed: on the player's say-so, or (`network`) when the network comes back. */
  retryBrain(network = false) {
    const brain = arrival(this.#primary.life.brain);
    if (!brain || brain.status !== "failed") return;
    if (network && brain.failure !== "offline" && brain.failure !== "download") return;
    brain.retry();
    this.overlay.dirty = true;
  }

  /** The page is hidden: the fly's life stops with the frames; at a table, its fly rests there. */
  sleep() {
    this.#letGo();
    this.#accessTarget = null;
    this.#stimulusAt = -Infinity;
    this.haptics.contact(0, false, this.hands, this.life, -1);
    this.online?.away(this.#playerNow());
    for (const c of this.#roster) this.#tallies.get(c.life)?.save();
    // A mode change already owns the final checkpoint and release.
    if (this.#switchingSave) return;
    if (this.#handoff) void this.#handoff.sleep({ suspended: this.shape === TV_FRAME });
    else this.#keepFlies();
  }

  /** Saves each fly as it is now. */
  #keepFlies() {
    if (this.#cloudBlocked) return;
    const now = Date.now();
    for (const c of this.#roster) this.remembered.save(c.slot, c.life, this.#here, now);
  }

  /** The page is back after `awayMs`: everything carries on from where it was, under the sky of the hour it is now. */
  wake(awayMs: number) {
    this.#wakeTime = performance.now();
    this.#lastNow = -1;
    // Its body lives the time out as it would have (fly-record.ts), from the hour its clock stopped at; the clock is put right on the next frame.
    const sun = this.outside.sunTimes ?? SUMMER;
    if (this.#cloudWanted) {
      if (!this.#switchingSave) {
        this.#handoff?.wake();
        void saveStore.refresh();
      }
    } else {
      for (const { life } of this.#roster) liveAway(life, awayMs / 1000, life.rhythm?.hours ?? 0, sun);
    }
    this.#clockAt = 0;
    this.online?.wake();
    if (this.online) this.#followLight(awayMs > AWAY_SETTLE_MS);
    else if (awayMs > AWAY_SETTLE_MS) {
      const now = new Date();
      if (this.hands.timeOfDay === "clock") this.stage.light.follow(this.#light ?? this.outside.lightHours(clockHours(now)), true);
      if (this.hands.weather === "now") this.stage.weather.follow(forecastHours(now), true);
    }
    this.overlay.dirty = true;
  }

  contextLost() {
    this.glLost = true;
  }

  /** three.js rebuilds its own state; what was drawn into textures (the reflections) has to be drawn again. */
  contextRestored() {
    this.glLost = false;
    this.stage.contextRestored();
    this.eyes.contextRestored();
    this.overlay.dirty = true;
  }

  /** Returns the fly to its solo destination after Watch. While online, the room chooses the place. */
  #settlePlace() {
    const place = this.settings.place;
    if (!this.online && this.settings.visit < 0 && !this.wallpaper && place !== this.#here) this.moveTo(place);
  }

  /** Carries the fly to another place: the world fades out, the place is built behind the veil, and fades in. */
  moveTo(id: PlaceId, table = false) {
    // At a table, only the table moves the fly.
    if (!this.places.includes(id) || id === this.#here || this.#moving?.to === id || (this.online && !table)) return;
    // From however dark the veil already is.
    this.#moving = { to: id, t: this.stage.veil * VEIL_OUT, arrived: false };
    this.menuChanged();
  }

  /** The veil over the world while the fly is carried somewhere else, and the moment it arrives. */
  #move(dt: number) {
    const moving = this.#moving;
    if (!moving) return;
    moving.t += dt;
    if (!moving.arrived && moving.t >= VEIL_OUT) {
      // Black now: build the place. This frame is long (it is all JavaScript), and nobody sees it.
      this.stage.veil = 1;
      this.#arrive(moving.to);
      moving.arrived = true;
      moving.t = VEIL_OUT;
      return;
    }
    // A place built in steps is finished a step a frame before the veil lifts.
    if (moving.arrived && this.stage.buildMore()) {
      moving.t = VEIL_OUT;
      return;
    }
    const k = moving.arrived ? 1 - (moving.t - VEIL_OUT) / VEIL_IN : moving.t / VEIL_OUT;
    this.stage.veil = Math.max(0, Math.min(1, k * k * (3 - 2 * k)));
    if (moving.arrived && moving.t >= VEIL_OUT + VEIL_IN) {
      this.stage.veil = 0;
      this.#moving = null;
      this.#establishedAt = this.time + ESTABLISH;
      this.menuChanged();
    }
  }

  #finishArrival() {
    this.#establishedAt = this.time;
    if (this.#establishing) {
      this.director.endWhole();
      this.#establishing = false;
    }
  }

  #arrive(id: PlaceId) {
    const scene = sceneFor(id, this.edition);
    this.#here = id;
    this.stage.load(scene);
    this.life.move(scene.place);
    for (const [i, c] of this.#otherLocals.entries()) {
      const [x, z, yaw, y] = companionSpot(this.life.world, i);
      c.life.setDown(x, z, yaw, y);
    }
    this.prints.clear();
    this.specks.clear();
    this.feedingFx.clear();
    this.motes.clear();
    this.hands.clear();
    this.director.useScene(scene.camera);
    // Behind the veil: the new place opens on the whole of it.
    if (!this.wallpaper && !this.online) {
      this.#establishing = true;
      this.director.showWhole();
    }
    this.#settle();
    this.online?.arrived();
  }

  /** Everything that follows the place the fly is in, besides the world and the stage. */
  #settle() {
    const scene = this.stage.current;
    for (const object of this.stage.set.seen) this.eyes.see(object);
    if (this.bubbles) this.bubbles.enabled = scene.bubbles;
    if (this.fireflies) this.fireflies.enabled = scene.fireflies;
    this.hands.surface = placeInfo(scene.id).surface;
    this.hands.choosePlace(scene.id);
    this.overlay.dirty = true;
  }

  #publishRoot() {
    (window as unknown as Record<string, unknown>)[AT_ROOT_PROPERTY] = !this.#loading && this.screen === "shelf" && !this.wallpaper;
  }

  #entered() {
    // A VoiceOver activation can replace the screen and receive Back between frames.
    this.#publishRoot();
    const current = this.screen;
    this.replaying = false;
    this.#stimulusAt = -Infinity;
    this.#accessTarget = null;
    this.#wakeTime = performance.now();
    this.controlsVisible = true;
    if (current !== "online" && !this.#transferPanel) this.typing?.end();
    for (const screen of this.#panes) if (screen.id !== current) screen.hide();
    if (current !== "play") {
      const screen = this.screens[current];
      if (!screen) return;
      screen.show();
      screen.surface.showFocus(!this.devices.pointing);
      screen.enter();
    }
    this.#letGo();
    this.#suppressSelect = this.remote.held.has("select");
    this.hands.release();
    this.overlay.dirty = true;
    this.menuChanged();
  }

  #startWallpaper() {
    if (this.wallpaper) return;
    this.wallpaper = true;
    this.controlsVisible = false;
    this.hands.release();
    this.#letGo();
    this.director.startWallpaper();
  }

  #stopWallpaper() {
    this.wallpaper = false;
    this.controlsVisible = true;
    this.#wakeTime = performance.now();
    this.director.stopWallpaper();
    this.#settlePlace();
  }

  frame(dt: number, now: number) {
    const started = performance.now();
    if (saveStore.native) saveStore.flushEvents();
    if (this.#cloudWanted && !this.#switchingSave) this.#cloudFrame();
    if (this.#transferPanel) this.#finishTransferTyping();
    const living = !this.#cloudBlocked;
    this.time += dt;
    const { stage, director, remote } = this;
    if (this.display.update()) this.#applyFrame();

    // A brain that can be tried again (in a browser) keeps its failure on screen until it is.
    const brain = this.#primary.life.brain;
    const arriving = arrival(brain);
    if (living && !this.#loading && brain.status === "failed" && arriving) {
      this.#loading = true;
      // A finger already down isn't "Try again".
      this.#touchWas = remote.touch.touching;
      if (this.wallpaper) this.#stopWallpaper();
      this.menuChanged();
    }

    // Physics and tools are ready before a remote brain file necessarily is.
    // The first frame we show is already playable, including any queued tap.
    this.#download.fraction = arriving?.phase === "download" && arriving.source.total > 0 ? arriving.progress : null;
    if (living && this.#loading && brain.status !== "failed") this.#enterPlay();
    if (!this.#ready && this.#inputs.pointers?.gestures.length) {
      // A queued tap must cast through the opening view, before the camera's first draw.
      director.setDepth(this.depth.value, this.depth.lens);
      this.#frameRoom();
      director.update(this.life.body, 0);
    }
    this.#input(dt);
    this.#transferTap = "";
    this.#move(dt);
    if (ROOM_BUILD && this.others) {
      this.#table(dt);
      if (living) {
        this.#flock();
        this.#autoJoin(dt);
      }
      this.#browse(dt);
      this.#drawOthers(dt, this.others);
    }

    const { life, hands } = this;
    const inWorld = this.screen === "play" && !this.wallpaper && !this.#loading && !this.#travelBeat && !this.replaying;
    const playing = inWorld && this.controlsVisible;
    const timing = this.hasFocusTime && this.inspecting && (inWorld || this.replaying);
    const rate = this.focusTime.step(timing, this.#inspect);
    const flyDt = dt * rate;
    this.#copyEye();
    this.#aimAccess();
    const hand = this.#handInput;
    hand.inactive = !playing || this.#inspect || this.inspecting;
    hand.holding = !hand.inactive && ((!this.#suppressSelect && remote.held.has("select")) ||
      (this.#controls.holding && this.#aim.onWorld) || this.#accessTarget !== null);
    hand.mirrored = life.mirrored;
    hands.update(dt, hand, life.body, life.pantry);
    if (living) {
      this.#live(dt);
      this.#feel();
      this.eyes.beforeStep();
      if (rate) {
        this.#stepLife(life, flyDt, now);
        this.#record(flyDt);
      }
      if (ROOM_BUILD && this.others) this.#liveCompany(dt, now);
      const at = Date.now();
      for (const c of this.#roster) this.#tallies.get(c.life)?.update(c.life, at, dt);
      if (this.remembered.due(dt)) this.#keepFlies();
      if (this.edition === "web") this.remembered.saveMeal(life, this.#here, at);
      if (playing && rate) this.#reactions();
      this.#paddle(dt);
    }
    this.haptics.contact(dt, playing, hands, life, this.#region);
    this.haptics.held(playing && hands.current.id === "feather" ? Math.max(hands.stroke, this.#companyStroke) : 0, hands.puffSpeed / 1300, dt);
    this.meter.update(life.brain, now, rate !== 1);
    if (this.quality) {
      // Loading and the building of a place aren't this device's everyday pace.
      const steady = !this.#loading && !this.#moving && this.#lastNow >= 0;
      this.quality.frame(steady ? now - this.#lastNow : 0, steady && life.brain.status === "running" ? this.meter.qualitySpeed : -1);
      if (this.quality.changes !== this.#qualitySeen) this.#applyPicture();
    }
    const warmth = this.warmth;
    if (warmth) {
      // The device's warmth goes on whatever is shown; where it is held starts from the place's own.
      if (warmth.place !== this.#here) warmth.enter(this.#here);
      warmth.update(dt);
      if (warmth.changes !== this.#warmthSeen) this.#applyPicture();
    }
    this.#lastNow = now;
    // Peaks of the brief things scripts wait for, held for a few seconds.
    const command = life.brain.state?.command;
    const rates = life.brain.state?.stats.rates;
    const fade = Math.exp(-dt / 3);
    this.peaks.escape = Math.max(this.peaks.escape * fade, command?.escape ?? 0);
    this.peaks.loom = Math.max(this.peaks.loom * fade, life.sensed.loomLeft, life.sensed.loomRight);
    this.peaks.looming = Math.max(this.peaks.looming * fade, rates?.["vision.looming left"] ?? 0, rates?.["vision.looming right"] ?? 0);
    if (timing) this.focusTime.sample(life.brain.regionRates, rates);
    if (rate) this.glow.update(life.brain.regionRates, flyDt, rates);
    this.depth.update(dt);
    if (this.screen === "play" && !this.wallpaper) director.setDepth(this.depth.value, this.depth.lens);
    if (!this.#moving) stage.veil = 1 - this.depth.opacity;
    this.#frameRoom();
    if (this.#establishing && (this.wallpaper || (!this.#moving && this.time >= this.#establishedAt - ESTABLISH + ESTABLISH_WIDE))) {
      director.endWhole();
      this.#establishing = false;
    }
    // The close-up follows this frame's posed head, even in a bank or a turn.
    if (living && rate) this.fly.update(life.body, life.intent, life.eating, life.hunger.fullness, flyDt, life.songSide, life.activity === "sleeping",
      life.sensed, life.stimuli.air, life.pantry);
    director.update(life.body, dt, false, flyDt);
    this.#xray(dt, inWorld || this.replaying);
    if (living && rate) {
      this.feedingFx.update(this.fly, life, this.time, stage.set.patchLift);
      this.prints.update(this.fly.model, life.body.onFeet, flyDt, life.world, life.pantry, this.time);
    } else this.feedingFx.clear();
    this.online?.send(this.#playerNow());
    if (this.time > this.#clockAt) this.#followLight();
    stage.update(this.time, dt, director.camera);
    this.#clouds();
    // Fireflies shelter from the rain.
    this.fireflies?.update(this.time, stage.light.stars * (1 - stage.weather.rain), director.camera);
    this.#air.addVectors(hands.air, this.#felt.air);
    const middle = this.#middle.copy(life.body.position);
    middle.y += FLY_MIDDLE;
    const events = life.body.events;
    const takeoff = living && flyDt > 0 && (events.jumped || events.tookOff);
    if (living && rate) {
      const taste = life.senses.tasting;
      this.specks.update(flyDt, this.fly.model, life.world, hands, life.body.onFeet && taste.byMouth ? taste.food : null, takeoff);
    }
    this.motes.update(dt, middle, this.#air, takeoff, director.camera.position.distanceTo(middle), stage.light, stage.set.lamp);
    if (this.bubbles) {
      this.bubbles.rain = stage.weather.rain;
      this.bubbles.lightBy(stage.light);
      const company = this.#otherLocals;
      for (let i = 0; i < company.length; i++) {
        const p = company[i].life.body.position;
        this.#middles[i].set(p.x, p.y + 0.75, p.z);
      }
      this.bubbles.update(this.time, dt, director.camera, stage.light.sunDirection, this.#air, middle, this.#middles);
      if (this.hands.ball.active) this.bubbles.popNear(this.hands.ball.position, BALL_RADIUS);
    }
    const showHand = inWorld && !this.inspecting && !this.#inspect && this.#preview < 0;
    this.handsView.opacity = showHand ? this.uiAlpha : 0;
    this.handsView.update(hands, life.pantry, director.camera, this.time, dt, this.#floorAt, life.body);

    this.#interface(dt);
    this.cards?.update(dt, this.time);

    // With the graphics context lost there is nothing to draw into: the fly lives on, unseen, until it is back.
    if (!this.glLost) {
      stage.beginFrame();
      const camera = director.camera;
      const loupe = this.devices.current === "touch" && hands.current.id === "feather" &&
        this.#controls.holding && this.#aim.onWorld && playing && showHand;
      const lens = this.depth.lens * Math.max(0, EYES - this.depth.value);
      const covered = this.inspection.update(camera, stage.uiPixels.height, dt, inWorld ? lens : -1, this.#displayPart, this.focusPart);
      stage.render(camera, dt, loupe, covered);
      const magnify = this.#magnifying && this.inspecting && inWorld && !this.#hitAt(this.#aim.x, this.#aim.y);
      this.touchLoupe?.update(stage.renderer, this.shape, this.#aim.x, this.#aim.y, loupe || magnify, magnify ? stage.uiPixels : undefined);
      this.eyesView.update(Math.max(0, this.depth.value - BRAIN), director.eyesFallback, camera, inWorld ? 1 : 0, this.#displayPart);
      this.why.update(dt, this.replaying);
      if (living && rate) this.eyes.render(flyDt, this.eyesView.watching, hands.ball.active);
      this.ui.update(dt);
      this.#uiRenderer.prepare(stage.renderer, this.time);
      stage.beginUi();
      stage.renderer.render(this.overlay.scene, this.overlay.camera);
      if (!this.#ready) {
        // Native launch art can give way once the world and its controls are drawn.
        this.canvas.dataset.ready = "true";
        this.#ready = true;
      }
      stage.measure();
      this.#drawn++;
    }
    remote.endFrame();
    this.#inputs.pointers?.endFrame();
    this.#inputs.keyboard?.endFrame();
    this.hands.clearEvents();
    this.#publishRoot();
    this.frameMs = performance.now() - started;
    this.frameMsAverage += (this.frameMs - this.frameMsAverage) * 0.05;
    if (now - this.#datasetAt > 200) {
      this.#datasetAt = now;
      this.#publish();
      this.menuChanged();
    }
  }

  /** How far the fly is drawn as glass with its nervous system showing, for the next frame. */
  #xray(dt: number, inWorld: boolean) {
    const { director } = this;
    const p = this.life.body.position;
    const pixels = pixelsLong(director.camera, this.#middle.set(p.x, p.y + FLY_MIDDLE, p.z), FLY_LENGTH, this.stage.worldRows);
    const glimpse = this.wallpaper && director.shotChanges % 6 === 4;
    this.xray.update(dt, glimpse, pixels, inWorld ? director.currentDistance : undefined);
    this.fly.model.nerves.xray = this.xray.amount;
  }

  /** What the followed fly's brain was told and answered this frame, kept for Why?. */
  #record(dt: number) {
    const { life } = this;
    // A failed worker can still hold its last answer.
    if (life.brain.status !== "running") return;
    const r = this.#recorded;
    r.regionRates = life.brain.regionRates;
    r.state = life.brain.state;
    r.sensed = life.sensed;
    r.intent = life.intent;
    r.onFeet = life.body.onFeet;
    r.jumped = life.body.events.jumped;
    this.recorder.record(dt, r, traceTool(this.hands, this.#handInput.holding));
  }

  #showEyes() {
    return this.screen === "play" && !this.wallpaper && !this.#loading && !this.#travelBeat && !this.replaying && this.depth.value > BRAIN + 0.35;
  }

  #copyEye() {
    const c = this.director.camera.position;
    this.#eye.x = c.x;
    this.#eye.y = c.y;
    this.#eye.z = c.z;
  }

  /** The place's own goings-on this frame (wind, rain, visitors): what they do to the fly is left in #felt. */
  #live(dt: number) {
    const felt = this.#felt;
    felt.air.x = 0;
    felt.air.y = 0;
    felt.air.z = 0;
    felt.contacts.clear();
    felt.looming.length = 0;
    felt.rain = felt.leaf = felt.shadow = false;
    const live = this.stage.set.live;
    if (!live || this.#moving) return;
    const around = this.#around;
    around.airborne = this.life.body.mode === "airborne";
    around.quiet = this.wallpaper || (performance.now() - Math.max(this.remote.lastInputAt, this.devices.at, this.#wakeTime)) / 1000 > QUIET_AFTER;
    around.pantry = this.life.pantry;
    around.shared = this.online?.joined ? this.online.shared : null;
    live.call(this.stage.set, dt, around);
    // Local weather supplies air at the followed fly. Only a gust lifts dry grains.
    const wind = felt.air;
    const speed = Math.sqrt(wind.x * wind.x + wind.z * wind.z);
    if (speed > 300) scatterGrains(around.pantry.foods, around.world, around.fly, wind.x, wind.z, PUFF_RADIUS, (speed - 300) * 0.008 * dt);
  }

  /**
   * Every fly but the followed one drawn where it is now, and every fly this
   * device lives put in the others' way: before any of them lives its frame.
   */
  #drawOthers(dt: number, others: OtherFlies) {
    const camera = this.director.camera;
    const pixels = this.shape.height * camera.zoom / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const body = this.life.body;
    others.update(this.online?.now ?? 0, dt, camera.position, pixels, body);
    others.crowd(this.life.crowd, body, body);
    const company = this.#otherLocals;
    for (let i = 0; i < company.length; i++) others.crowd(company[i].life.crowd, company[i].life.body, body);
  }

  #stepLife(life: Life, dt: number, now: number) {
    life.step(dt, now);
    // A frame with no step still holds the previous bite.
    if (dt > 0 && life.eating) this.prints.afterBite(life.senses.tasting.food, life.world, life.pantry, this.time);
  }

  /**
   * The other flies this device lives, each its frame: what the hands (this
   * player's and, at a table, the others'), the bubbles and the place do to
   * it, as they reach the followed fly, and what it does about it. The
   * followed fly has lived its frame already.
   */
  #liveCompany(dt: number, now: number) {
    const list = this.#otherLocals;
    this.#companyStroke = 0;
    const hands = this.hands;
    const online = this.online;
    const set = this.#moving ? null : this.stage.set;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const { life, felt, air, wind } = c;
      felt.air.x = felt.air.y = felt.air.z = 0;
      felt.contacts.clear();
      felt.looming.length = 0;
      felt.rain = felt.leaf = felt.shadow = false;
      set?.feel?.(dt, life.body.position, felt);
      air.x = felt.air.x;
      air.y = felt.air.y;
      air.z = felt.air.z;
      const stroked = hands.reach(life.body, air);
      if (stroked >= 1) hands.stroking = true;
      this.#companyStroke = Math.max(this.#companyStroke, stroked);
      const stimuli = life.stimuli;
      // Where each touches it: the feather (this player's, or another's at a table), a bubble that burst on it, the place's raindrops.
      const contacts = stimuli.contacts;
      contacts.clear();
      contacts.addAll(felt.contacts);
      hands.touch(life.body, contacts);
      this.bubbles?.touch(i + 1, contacts);
      if (online) {
        online.reach(life.body, air);
        online.touch(life.body, contacts);
      }
      wind.x = air.x;
      wind.y = air.y;
      wind.z = air.z;
      stimuli.wind = wind;
      stimuli.air = air;
      // What could loom is wherever it is: the same balls, bubbles and visitors as the followed fly's, and what the place says of this one.
      stimuli.looming.length = 0;
      stimuli.looming.push(hands.looming[0]);
      if (this.bubbles?.enabled) pushAll(stimuli.looming, this.bubbles.looming);
      pushAll(stimuli.looming, felt.looming);
      if (online) pushAll(stimuli.looming, online.looming);
      this.#stepLife(life, dt, now);
    }
    for (const c of this.#roster) poseCompanyFly(c);
  }

  /** What the hands and the world do to the fly this frame, for its senses. */
  #feel() {
    const { stimuli } = this.life;
    const hands = this.hands;
    const felt = this.#felt;
    const online = this.online;
    // Where each touches it: the feather (this player's, or another's at a table), a bubble that burst on it last frame, the place's raindrops.
    const contacts = stimuli.contacts;
    contacts.clear();
    contacts.addAll(felt.contacts);
    hands.touch(this.life.body, contacts);
    this.bubbles?.touch(0, contacts);
    online?.touch(this.life.body, contacts);
    // A puff from the player (and the others at a table) and the place's own air (a gust) together.
    const air = this.#puff;
    air.x = hands.air.x + felt.air.x + (online?.air.x ?? 0);
    air.y = hands.air.y + felt.air.y + (online?.air.y ?? 0);
    air.z = hands.air.z + felt.air.z + (online?.air.z ?? 0);
    const wind = this.#wind;
    wind.x = air.x;
    wind.y = air.y;
    wind.z = air.z;
    stimuli.wind = wind;
    stimuli.air = air;
    // Things that could loom: the balls, the bubbles, and whatever comes by.
    stimuli.looming.length = 0;
    stimuli.looming.push(hands.looming[0]);
    if (this.bubbles?.enabled) for (const b of this.bubbles.looming) stimuli.looming.push(b);
    for (const l of felt.looming) stimuli.looming.push(l);
    if (online) for (const l of online.looming) stimuli.looming.push(l);
  }

  #reactions() {
    const { life } = this;
    const ev = life.body.events;
    if (ev.jumped && this.nav.current === "play" && !this.wallpaper) this.haptics.feel("takeoff");
    const tools = this.hands.events;
    if (tools.dropped) this.haptics.feel("drop");
    if (tools.landed && !this.wallpaper) this.haptics.feel("land");
    if (tools.swooped) this.haptics.feel("swoop");
  }

  /** A press that can't do anything: felt in a pad or a phone. */
  #refuse() {
    this.haptics.feel("blocked");
  }

  /** Sets the light and the weather to the tools' choices; on "Now", to the clock's and the weather outside's (or the forecast's), looked at again every few seconds. With `settle`, there at once. */
  #followLight(settle = false) {
    const now = new Date();
    // Each fly's own clock is set right from the real hour and today's sun, at a table too: they live here.
    const hours = clockHours(now);
    const sun = this.outside.sunTimes ?? SUMMER;
    const pace = this.settings.pace;
    this.life?.rhythm?.setTime(hours, sun, pace);
    // Before the company is made, the first time.
    for (const c of this.#otherLocals) c.life.rhythm?.setTime(hours, sun, pace);
    // At a table its clock is the starter's, and its weather the forecast's from that clock: the same for everyone there.
    const tableHours = this.online?.hours() ?? null;
    if (tableHours !== null) {
      this.hands.outside = false;
      const time = this.hands.timeOfDay;
      if (time === "clock") this.stage.light.follow(hourOfDay(tableHours), settle);
      else this.stage.setTime(time);
      const weather = this.hands.weather;
      if (weather === "now") this.stage.weather.follow(tableHours, settle);
      else this.stage.weather.choose(weather, settle);
      this.#clockAt = this.time + CLOCK_EVERY;
      return;
    }
    const outside = this.outside;
    outside.update(now.getTime(), settle);
    this.hands.outside = outside.following;
    const time = this.hands.timeOfDay;
    if (time === "clock") this.stage.light.follow(this.#light ?? outside.lightHours(hours), settle);
    else this.stage.setTime(time);
    const weather = this.hands.weather;
    if (weather === "now") this.stage.weather.follow(forecastHours(now), settle, outside);
    else this.stage.weather.choose(weather, settle);
    this.#clockAt = this.time + CLOCK_EVERY;
  }

  /**
   * Now and then by day a cloud passes over the sun: the sunlight dims by a
   * fifth over a few seconds and comes back. The fly's eyes see it as they see
   * everything else.
   */
  #clouds() {
    const t = this.time;
    // Two slow waves beating together: a cloud only where both are high, a minute or two apart.
    const cover = Math.max(0, Math.sin(t * 0.071) * Math.sin(t * 0.0237 + 1.3) - 0.55) / 0.45;
    const day = 1 - Math.min(1, this.stage.light.stars * 2);
    this.stage.sun.intensity = this.stage.light.sunIntensity * (1 - cover * cover * 0.2 * day);
  }

  /** A fly walking, landing or drinking in a pool (the picnic's lemonade) sets rings spreading on it. */
  #paddle(dt: number) {
    this.#paddleIn -= dt;
    const food = this.life.senses.tasting.food;
    if (!food?.pool || this.#paddleIn > 0) return;
    const body = this.life.body;
    const moving = Math.abs(body.groundSpeed) > 0.5 || Math.abs(body.turnRate) > 0.3;
    if (!moving && !this.life.eating && !body.events.landed) return;
    this.stage.set.ripple(body.position.x, body.position.z, body.events.landed ? 1 : moving ? 0.45 : 0.2);
    this.#paddleIn = moving ? 0.45 : 1.4;
  }

  #input(dt: number) {
    const { remote, devices } = this;
    const { pointers, keyboard, pads } = this.#inputs;
    const now = performance.now();
    const current = this.screen;
    pads?.poll(dt, now, current !== "play" || this.#loading);
    const pressed = remote.presses.length > 0 || remote.touch.touching || devices.at > this.#seenInput;
    this.#seenInput = devices.at;
    if (!remote.held.has("select")) this.#suppressSelect = false;
    // A slow first GPU draw or brain download isn't time spent watching.
    // Give the live Trace its full interval once both are on screen.
    if (!this.#brainReady) this.#wakeTime = now;
    this.#brainReady = this.#ready && this.brain.status === "running";
    const idle = (now - Math.max(remote.lastInputAt, devices.at, this.#wakeTime)) / 1000;
    const resting = !pressed && !remote.held.size && !this.#grip && !this.#controls.pressed &&
      !this.#accessTarget && !this.#inspect && !this.director.held && !keyboard?.holding;
    const mayHide = current === "play" && !this.replaying && !this.#cloudBlocked && !this.#transferPanel &&
      !this.#loading && !this.#travelBeat && this.#brainReady;
    const after = this.settings.wallpaperAfter;

    // Once the veil lifts, let an explicit action take over the shot.
    if (current === "play" && !this.#moving && this.#travelBeat &&
      (remote.presses.length || keyboard?.actions.length || pointers?.gestures.some((g) => g.type === "down"))) {
      this.#finishArrival();
    }

    // On TV a first click wakes the controls. Consume a held click until its
    // release, including the case where two input events arrived in one frame.
    const wake = pressed && (this.wallpaper || (!this.controlsVisible && !pointers));
    if (wake) {
      if (this.wallpaper) this.#stopWallpaper();
      this.#wakeTime = now;
      this.controlsVisible = true;
      this.#suppressSelect = remote.held.has("select");
      for (const button of remote.held) this.#wakeButtons.add(button);
      remote.presses.length = 0;
      remote.dx = remote.dy = 0;
      if (keyboard) keyboard.actions.length = 0;
      if (pointers) {
        for (const g of pointers.gestures) {
          if (g.type === "down") this.#grip = { kind: "spent" };
          else if (g.type === "up" || g.type === "cancel") this.#grip = null;
        }
        pointers.gestures.length = 0;
      }
    } else if (!this.wallpaper) {
      this.controlsVisible = !mayHide || !resting || this.inspecting || idle < IDLE_SECONDS;
      if (mayHide && resting && after > 0 && idle >= after && !this.life.eating && this.focusTime.rate === 1) this.#startWallpaper();
    }
    const goal = this.controlsVisible ? 1 : 0;
    this.uiAlpha += (goal - this.uiAlpha) * (1 - Math.exp(-dt * (goal ? 16 : 21)));
    if (Math.abs(this.uiAlpha - goal) < 0.005 || uiPreferences.reduceMotion) this.uiAlpha = goal;
    if (wake || this.wallpaper) return;

    if (this.#loading) {
      // A press or a tap retries a brain that failed.
      const failed = this.brain.status === "failed";
      const touched = remote.touch.touching && !this.#touchWas;
      this.#touchWas = remote.touch.touching;
      let select = touched && failed;
      for (const press of remote.presses) if (press.button === "select" && !press.repeat) select = true;
      if (pointers) for (const g of pointers.gestures) {
        if (g.type === "up" && g.tap && failed && this.#hitAt(g.x, g.y)?.kind === LOADING_HITS.retry) select = true;
      }
      if (select && failed) this.retryBrain();
      remote.presses.length = 0;
      return;
    }
    for (const press of remote.presses) {
      if (this.#wakeButtons.has(press.button)) {
        if (press.repeat) continue;
        this.#wakeButtons.delete(press.button);
      }
      const screen = this.screen;
      if (screen === "play") {
        if (!this.#moving) this.#playPress(press);
      } else if (press.button === "playPause" && !press.repeat) this.play();
      else if (screen === "shelf" && press.button === "back" && pointers && !press.repeat) this.play();
      else this.screens[screen]?.press(press.button, press.repeat);
    }
    if (this.screen === "play" && !this.#moving) {
      if (keyboard && !this.replaying) {
        for (const action of keyboard.actions) {
          if (action.kind === "slot") this.chooseTool(action.index);
          else if (action.kind === "home") this.#home();
          else this.toggleFocusTime(action.kind);
        }
      }
      if (remote.dx || remote.dy) {
        if (this.replaying) this.why.scrub(remote.dx);
        else if (this.inspecting) this.#turnCamera(-remote.dx * DRAG_ROUND, -remote.dy * DRAG_UP);
        else this.#movePointer(remote.dx, remote.dy);
      }
      this.#steer(dt);
    }
    if (pointers) {
      pointers.pollHold(now, this.#inspect && this.inspecting);
      for (const g of pointers.gestures) this.#gesture(g);
      this.#followAim();
      this.#setCursor();
    }
  }

  /** The camera, by keys held (Q and E round, W and S up, + and − in and out) and a pad's right stick and triggers. */
  #steer(dt: number) {
    const { keyboard, pads } = this.#inputs;
    let round = 0;
    let up = 0;
    let zoom = 0;
    if (keyboard) {
      round += keyboard.turn * KEY_ROUND;
      up += keyboard.tilt * KEY_UP;
      zoom += keyboard.zoom * KEY_ZOOM;
    }
    if (pads) {
      round += pads.look.x * PAD_ROUND;
      up += pads.look.y * PAD_UP;
      zoom += pads.zoom * PAD_ZOOM;
    }
    const turning = round !== 0 || up !== 0;
    // Watching Why?, round goes through what was recorded instead, later the way the keys and the stick point (E, right).
    if (turning && this.replaying) this.why.scrub((round * dt) / DRAG_ROUND);
    // Let go only when they are let go themselves: a finger or the mouse may be holding the camera too.
    else if (turning) {
      this.director.held = true;
      this.#turnCamera(round * dt, up * dt);
    } else if (this.#turning) this.director.held = false;
    this.#turning = turning;
    if (zoom !== 0) this.#zoomCamera(Math.exp(zoom * dt));
  }

  /**
   * The camera turned by hand, unless the player is looking through the fly's
   * eyes, where there is no camera to turn. Watching Why?, a drag or a swipe
   * moves through what was recorded instead, later to the right: a drag the
   * screen's width, the whole of it.
   */
  #turnCamera(yaw: number, pitch: number) {
    if (this.replaying) this.why.scrub(-yaw / DRAG_ROUND);
    else if (!this.#showEyes()) {
      this.#preview = -1;
      this.director.turnBy(yaw, pitch);
    }
  }

  #zoomCamera(factor: number, x?: number, y?: number) {
    if (this.replaying) return;
    if (this.focusPart >= 0) {
      factor = this.director.zoomPart(factor);
      if (factor === 1) return;
    }
    const from = this.depth.target;
    // A stream of pinch events mustn't cut the turn back from Eyes short.
    if (from === BRAIN && this.depth.value > BRAIN) return;
    const depth = this.director.depthAfterZoom(from, factor);
    if (depth === from) return;
    if (depth > 3 && depth > from && x !== undefined && y !== undefined) {
      this.director.zoomAt(this.shape, x, y);
    }
    // The first notch back out folds the maps and restores the orbit.
    this.setDepth(depth, from <= BRAIN);
  }

  #home() {
    this.setDepth(2);
    this.director.home();
    this.hands.release();
  }

  chooseTool(index: number) {
    if (this.inspecting || this.replaying || this.screen !== "play" || !TRAY_TOOLS[index]) return;
    this.#accessTarget = null;
    if (selectTrayTool(this.hands, index)) this.haptics.cue("tool");
    else this.tray.identifyInitial();
    this.hands.release();
    this.hands.catchUp(this.life.body);
    this.#aim.active = false;
    this.menuChanged();
  }

  get inspecting() {
    return this.depth.target >= BRAIN - 0.5 && this.depth.target <= BRAIN;
  }

  get focusPart() { return this.director.structure?.part ?? -1; }

  get hasFocusTime() { return !!this.#inputs.pointers; }

  get traceRect() { return this.inspecting ? this.inspectionStrip.trace : this.tray.traceRect; }

  toggleFocusTime(key: "playback" | "speed") {
    if (!this.hasFocusTime || !this.inspecting || this.replaying || this.screen !== "play") return;
    if (key === "playback") this.focusTime.paused = !this.focusTime.paused;
    else this.focusTime.quarter = !this.focusTime.quarter;
    this.menuChanged();
  }

  get #displayPart() { return this.#preview >= 0 ? this.#preview : this.focusPart; }

  partHz(part: number) {
    if (part < 0) return -1;
    if (!this.focusTime.rate) return this.focusTime.hz(part);
    return structureRate(part, this.brain.regionRates, this.brain.state?.stats.rates);
  }

  stepStructure(direction: -1 | 1) {
    if (this.inspecting) this.#selectStructure(adjacentPart(this.focusPart, direction));
  }

  selectLandmark(id: string) {
    if (!this.inspecting || this.focusPart >= 0) return;
    const item = this.landmarks.items.find(item => item.stem === id);
    if (item?.label.visible) this.#selectStructure(item.parts[item.side]);
  }

  #selectStructure(part: number) {
    if (this.replaying || this.screen !== "play" || !STRUCTURES[part]) return;
    if (this.focusPart < 0) {
      this.#overview.depth = this.depth.target;
      this.#overview.yaw = this.director.yaw;
      this.#overview.pitch = this.director.pitch;
    }
    this.#preview = -1;
    this.#accessTarget = null;
    this.#stimulusAt = -Infinity;
    this.hands.release();
    this.director.focusPart(part);
    this.depth.set(BRAIN, false, uiPreferences.reduceMotion, false);
    this.announcement = { id: ++this.#announcementId, text: STRUCTURES[part].label, selection: true };
    this.haptics.cue("stop");
    this.menuChanged();
  }

  leaveStructure() {
    if (!this.inspecting || this.replaying) return;
    if (this.focusPart < 0) return this.setDepth(3);
    const { depth, yaw, pitch } = this.#overview;
    const angle = yaw - this.director.yaw;
    this.director.turnBy(Math.atan2(Math.sin(angle), Math.cos(angle)), pitch - this.director.pitch);
    // A free pinch may have been aimed at a leg or the cord. Leave that
    // point in place instead of re-centring on the head via the Fader.
    this.director.focusPart(-1);
    this.#preview = -1;
    this.depth.set(depth, false, uiPreferences.reduceMotion, false);
    this.menuChanged();
  }

  setDepth(depth: number, immediate = false) {
    if (!Number.isFinite(depth) || this.replaying || this.screen !== "play") return;
    if (depth <= 0) {
      this.haptics.cue("stop");
      this.open("shelf");
      return;
    }
    if (depth > EYES) {
      this.fader.bump(1);
      this.haptics.cue("end");
      return;
    }
    const previous = this.depth.target;
    this.#preview = -1;
    this.director.focusPart(-1);
    if (depth >= BRAIN - 0.5 && depth <= BRAIN) {
      this.#accessTarget = null;
      this.hands.release();
    }
    if (depth === BRAIN && !immediate) this.director.centreBrain();
    this.depth.set(depth, immediate, uiPreferences.reduceMotion, this.#bench || !this.life.body.onFeet);
    if (previous !== this.depth.target && Number.isInteger(depth)) this.haptics.cue("stop");
    if (!immediate) this.menuChanged();
  }

  get #canRewind() {
    return this.recorder.length > 0 && this.brain.status === "running" && this.brain.state !== null;
  }

  get traceDownload() { return this.#canRewind ? null : this.#download; }

  openRewind() {
    if (this.replaying || this.screen !== "play" || this.#loading || this.#moving || !this.#canRewind) return;
    this.replaying = true;
    this.#stimulusAt = -Infinity;
    this.#accessTarget = null;
    this.#letGo();
    this.hands.release();
    this.why.open(this.recorder, this.night, this.director.structure);
    this.menuChanged();
  }

  closeRewind() {
    if (!this.replaying) return;
    this.replaying = false;
    this.#letGo();
    this.#suppressSelect = this.remote.held.has("select");
    this.#wakeTime = performance.now();
    this.menuChanged();
  }

  #enterPlay() {
    this.#loading = false;
    if (this.nav.atRoot) {
      this.play();
      // A press already in the queue belongs to this first frame. A hold
      // carried over from a retry or a previous profile still needs release.
      if (!this.#ready && this.remote.presses.some(press => press.button === "select" && !press.repeat)) this.#suppressSelect = false;
    } else this.#entered();
    // A fresh install waits for the owner to turn on Real weather on the Shelf.
    this.outside.begin();
  }

  #useTool() {
    if (this.#inspect || this.inspecting || this.replaying || this.#travelBeat || this.screen !== "play") return;
    this.#copyEye();
    this.hands.catchUp(this.life.body);
    const hand = this.#handInput;
    hand.inactive = false;
    hand.use = hand.holding = true;
    hand.mirrored = this.life.mirrored;
    this.hands.update(0, hand, this.life.body, this.life.pantry);
    hand.use = false;
    if (this.hands.events.blocked) this.#refuse();
    else this.#stimulusAt = this.recorder.written;
  }

  get accessTarget() { return this.#accessTarget; }

  /** Named targets use the same world contacts as a hand. */
  useAccessible(target: "face" | "back" | "air" | "stop" | "use") {
    if (this.screen !== "play" || this.replaying || this.inspecting || this.#travelBeat) return;
    this.#accessTarget = null;
    this.hands.release();
    this.#aim.active = false;
    if (target !== "use" && target !== "stop") {
      this.chooseTool(target === "air" ? 3 : 2);
      this.#accessTarget = target;
      this.#aimAccess();
    }
    if (target !== "stop") this.#useTool();
    this.menuChanged();
  }

  readonly #up = { x: 0, y: 1, z: 0 };
  readonly #namedPoint = { x: 0, y: 0, z: 0 };
  #aimAccess() {
    if (!this.#accessTarget || this.#accessTarget === "air") return;
    const { position, yaw } = this.life.body;
    const reach = FLY_LENGTH * (this.#accessTarget === "back" ? -0.29 : 0.36);
    const p = this.#namedPoint;
    p.x = position.x + Math.sin(yaw) * reach;
    p.y = position.y;
    p.z = position.z + Math.cos(yaw) * reach;
    this.hands.movePointer(p, this.#up);
  }

  get playHitOwner() { return "play"; }

  /** What was drawn under a point on the screen (0 to 1 across and down), if the overlay shows what is current. */
  #hitAt(x: number, y: number): Hit | null {
    const owner = this.#loading ? "loading" : this.nav.current === "play" ? this.playHitOwner : this.nav.current;
    const { width, height } = this.shape.design;
    if (owner === "play") {
      const px = x * width, py = y * height;
      const hit = this.#playHit;
      hit.index = -1;
      if (this.replaying || this.#travelBeat) hit.kind = "panel";
      else if (this.fader.hit(px, py)) hit.kind = "depth";
      else if (this.inspecting && (hit.index = this.inspectionStrip.hit(px, py)) >= 0) hit.kind = "structure";
      else if (!this.inspecting && (hit.index = this.tray.hit(px, py)) >= 0) hit.kind = "tray";
      else {
        const box = this.tray.bounds;
        if (px >= box.x && px <= box.x + box.w && py >= box.y && py <= box.y + box.h) {
          const strip = this.traceRect;
          hit.kind = py <= strip.y + strip.h + 1 && this.#canRewind ? "trace" : "panel";
        } else if (this.#bench && x >= 0.6 && !this.#canInspect) hit.kind = "panel";
        else return null;
      }
      return hit;
    }
    // Play targets already take a finger; padding them steals taps on the nearby world.
    const slop = this.nav.current === "play" ? 0 : touchSlop(this.shape);
    // Cards are over the legacy overlay: a screen's own cards first, mapped through where they are now.
    const card = this.ui.hitAt(x * width, y * height, slop, owner);
    if (card) return card.screen;
    const hits = this.overlay.hits;
    if (hits.owner !== owner) return null;
    const hit = hits.at(x * width, y * height, slop);
    return hit?.kind === "panel" && this.nav.current === "play" ? null : hit;
  }

  /** One gesture of a pointer, sent where it belongs: a menu, or play (controls.ts). */
  #gesture(g: Gesture) {
    const grip = this.#grip;
    if (grip?.kind === "spent") {
      if (g.type === "up" || g.type === "cancel") this.#grip = null;
      return;
    }
    if (this.wallpaper) {
      // Nothing acts on the wallpaper; only what was already held is let go.
      if (g.type === "up" || g.type === "cancel") this.#letGo();
      return;
    }
    if (this.screen !== "play") {
      this.#aim.active = false;
      this.#screenGesture(g, this.screens[this.screen]);
      return;
    }
    const { width, height } = this.shape.design;
    if (this.replaying) {
      if (g.type === "down") this.#traceDrag = g.x;
      else if (g.type === "drag" && this.#traceDrag !== null) {
        if (!this.why.seek(g.x * width, g.y * height)) this.why.scrub(g.x - this.#traceDrag);
        this.#traceDrag = g.x;
      } else if (g.type === "up") {
        if (this.#traceDrag !== null && g.tap) this.why.tap(g.x * width, g.y * height);
        this.#traceDrag = null;
      } else if (g.type === "cancel" || g.type === "pinch") this.#traceDrag = null;
      else if (g.type === "wheel") this.why.scrub((g.dx - g.dy) / width);
      return;
    }
    if (this.#moving) return;
    if (this.#anatomyGesture(g)) return;
    if (g.type === "down") this.#accessTarget = null;
    // A tap lands under the finger. Only a deliberate hold raises the tip
    // into view, where it stays through the release.
    if (g.type === "hold") this.#touchOffset = 28 / height;
    else if (g.type === "down" || g.type === "hover" || g.type === "cancel" || g.type === "pinch") this.#touchOffset = 0;
    this.#controls.gesture(g, this.#target, this.devices.current === "mouse");
    if ((g.type === "down" || g.type === "hold") && this.#controls.holding) this.#stimulusAt = this.recorder.written;
    if (g.type === "up") this.#touchOffset = 0;
  }

  get #canInspect() {
    return this.depth.value >= 2.9 && this.depth.value <= BRAIN && this.depth.target >= 2.9 && this.depth.target <= BRAIN;
  }

  #scan(x: number, y: number) {
    this.#aim.x = x;
    this.#aim.y = y;
    const { design, unit } = this.shape;
    const dx = (x - this.#lensStart.x) * design.width, dy = (y - this.#lensStart.y) * design.height;
    if (Math.hypot(dx, dy) * unit > 3) this.#slid = true;
    this.#preview = this.#hitAt(x, y) ? -1 : partAt(this.fly.model, this.director.camera, this.shape, x, y, this.focusPart, true);
    this.#region = STRUCTURES[this.#preview]?.region ?? -1;
  }

  #anatomyGesture(g: Gesture) {
    if (this.#inspect) {
      if (g.type === "hold" && this.inspecting && !this.#orbiting) {
        this.#magnifying = true;
        this.#lensStart.set(g.x, g.y);
        this.#scan(g.x, g.y);
      } else if (g.type === "drag") {
        if (this.#magnifying) this.#scan(g.x, g.y);
        else if (g.far) {
          this.#orbiting = true;
          this.#region = -1;
          this.#turnCamera(-(g.x - this.#aim.x) * DRAG_ROUND, (g.y - this.#aim.y) * DRAG_UP);
          this.#aim.x = g.x;
          this.#aim.y = g.y;
        }
      } else if (g.type === "up") {
        // A lift can round the contact by a fraction of a pixel. On a seam
        // that is enough to pick the neighbour of the part in the lens.
        const part = this.#preview;
        // A stationary hold is a temporary reading. Slide to pick, and
        // slide clear to dismiss the lens without losing the current view.
        const tap = !this.#magnifying && g.tap && !this.#orbiting && this.time - this.#inspectAt < 0.45 && !this.#hitAt(g.x, g.y);
        const pick = this.#magnifying && this.#slid && this.inspecting &&
          g.x >= 0 && g.x <= 1 && g.y >= 0 && g.y <= 1 && !this.#hitAt(g.x, g.y);
        this.#letGo();
        if ((tap || pick) && part >= 0) this.#selectStructure(part);
        else if (tap && this.inspecting) this.leaveStructure();
      } else if (g.type === "cancel" || g.type === "pinch") this.#letGo();
      return g.type !== "pinch";
    }
    if (g.type === "leave" || g.type === "cancel" || g.type === "pinch" || g.type === "wheel") this.#preview = -1;
    if (g.type !== "hover" && g.type !== "down") return false;
    const previous = this.#preview;
    this.#preview = -1;
    if (!this.#canInspect || this.#hitAt(g.x, g.y) || (g.type === "down" && g.button !== 0)) return false;
    // Passing the pointer across a pinned structure must not change the
    // instrument reading. Pressing can still reveal a layer beneath it.
    if (g.type === "hover" && this.focusPart >= 0) return true;
    const { width, height } = this.shape.design;
    // The fly can walk away between hover and click. A duplicate move
    // just before the press must retain the name under the stationary mouse.
    const stationary = (g.type === "hover" || !g.touch) && g.x === this.#aim.x && g.y === this.#aim.y;
    let part = stationary ? previous : -1;
    if (part < 0 && this.inspecting && this.focusPart < 0) part = this.landmarks.hit(g.x * width, g.y * height);
    if (part < 0) part = partAt(this.fly.model, this.director.camera, this.shape, g.x, g.y, this.focusPart);
    if (part < 0 && !this.inspecting && !(this.#bench && g.x >= 0.6)) return false;
    this.#preview = part;
    this.#aim.active = false;
    this.#aim.x = g.x;
    this.#aim.y = g.y;
    if (g.type === "down") {
      this.#accessTarget = null;
      this.#inspect = true;
      this.#inspectAt = this.time;
      this.#region = g.touch ? STRUCTURES[part]?.region ?? -1 : -1;
    }
    return true;
  }

  /** What the pointer's gestures act on in play. */
  #playTarget(): PlayTarget {
    return {
      tool: () => this.hands.current.hold ? "hold" : "once",
      hudAt: (x, y) => this.#hitAt(x, y),
      aim: (x, y, follow) => this.#aimAt(x, y, follow),
      unaim: () => {
        this.#aim.active = false;
      },
      use: () => {
        this.#useTool();
      },
      hud: (type, x, y, hit, tap) => {
        const { width, height } = this.shape.design;
        if (type === "down") {
          this.#aim.active = false;
          if (hit?.kind === "depth") this.fader.press(x * width, y * height);
          if (hit?.kind === "tray" || hit?.kind === "structure") this.#press = hit.index;
          if (hit?.kind === "trace") this.#traceDrag = x;
        } else if (type === "up") {
          if (this.fader.dragging) this.fader.release(y * height);
          else if (tap && hit?.kind === "structure") {
            if (hit.index === FOCUS_KEYS.playback) this.toggleFocusTime("playback");
            else if (hit.index === FOCUS_KEYS.speed) this.toggleFocusTime("speed");
            else if (hit.index === FOCUS_KEYS.back) this.leaveStructure();
            else this.stepStructure(hit.index === FOCUS_KEYS.previous ? -1 : 1);
          } else if (tap && this.#press >= 0) this.chooseTool(this.#press);
          else if (tap && this.#traceDrag !== null) this.openRewind();
          this.#traceDrag = null;
          this.#press = -1;
        } else if (type === "cancel") {
          this.fader.cancel();
          this.#traceDrag = null;
          this.#press = -1;
        }
      },
      hudDrag: (x, y) => {
        if (this.fader.dragging) this.fader.drag(y * this.shape.design.height);
        const start = this.#traceDrag;
        if (start !== null && Math.abs(x - start) * this.shape.design.width > 4) {
          this.openRewind();
          if (!this.replaying) return;
          this.why.scrub((x - start) * this.shape.design.width / this.traceRect.w);
          this.#traceDrag = x;
        }
      },
      turn: (yaw, pitch) => this.#turnCamera(yaw, pitch),
      zoom: (factor, x, y) => this.#zoomCamera(factor, x, y),
      holdCamera: (held) => {
        this.director.held = held;
      },
      home: () => this.#home(),
    };
  }

  /** A press is over without doing what it was going to: nothing is held any more. */
  #letGo() {
    this.#grip = null;
    this.#controls.reset();
    this.#traceDrag = null;
    this.#press = -1;
    this.#region = -1;
    this.#inspect = this.#orbiting = this.#magnifying = this.#slid = false;
    this.#preview = -1;
    this.#touchOffset = 0;
    this.fader.cancel();
    this.#aim.active = false;
    this.director.held = false;
  }

  /** A pointer on a screen, told in design units, with what was drawn under it. A right click is Back, anywhere. */
  #screenGesture(g: Gesture, screen: { point(p: Point): unknown } | null) {
    const current = this.nav.current;
    const { width, height } = this.shape.design;
    const p = this.#point;
    p.tap = false;
    p.dx = 0;
    p.dy = 0;
    switch (g.type) {
      case "hover":
        if (this.devices.current !== "mouse") return;
        p.hit = this.#hitAt(g.x, g.y);
        break;
      case "leave":
        // Over nothing now.
        p.hit = null;
        p.type = "hover";
        screen?.point(p);
        return;
      case "down":
        if (g.button === 2) {
          this.#grip = { kind: "spent" };
          if (current === "online") this.screens.online?.backVisit();
          else this.back();
          return;
        }
        p.hit = this.#hitAt(g.x, g.y);
        this.#grip = { kind: "screen", hit: p.hit && { ...p.hit }, x: g.x, y: g.y };
        break;
      case "drag":
      case "up": {
        const grip = this.#grip;
        if (grip?.kind !== "screen") return;
        p.hit = grip.hit;
        p.dx = (g.x - grip.x) * width;
        p.dy = (g.y - grip.y) * height;
        if (g.type === "up") {
          p.hit = this.#hitAt(g.x, g.y);
          p.tap = g.tap && sameTarget(grip.hit, p.hit);
          this.#grip = null;
        }
        break;
      }
      case "cancel":
        this.#grip = null;
        p.hit = null;
        break;
      case "wheel":
        p.hit = this.#hitAt(g.x, g.y);
        p.dy = g.dy / this.shape.unit;
        break;
      default:
        return;
    }
    p.type = g.type;
    p.x = ("x" in g ? g.x : 0) * width;
    p.y = ("y" in g ? g.y : 0) * height;
    screen?.point(p);
  }

  /**
   * Puts the hand under a point on the screen (0 to 1 across and down), on
   * whatever is there; keeps it there while the camera moves, if `follow`.
   * False if the point is off the table (the air, the view beyond).
   */
  #aimAt(x: number, y: number, follow: boolean): boolean {
    const aim = this.#aim;
    y = Math.max(0, y - this.#touchOffset);
    aim.x = x;
    aim.y = y;
    aim.active = follow;
    aim.moved = true;
    aim.onWorld = false;
    if (!follow) return false;
    const hit = this.#cast(x, y);
    if (hit) {
      this.hands.movePointer(hit.point, hit.normal);
    }
    aim.onWorld = !!hit;
    return !!hit;
  }

  /** Keeps the hand under a pointer that is still while the camera moves. */
  #followAim() {
    const aim = this.#aim;
    if (!aim.active || this.screen !== "play" || this.wallpaper || this.replaying) return;
    if (aim.moved) {
      aim.moved = false;
      return;
    }
    const hit = this.#cast(aim.x, aim.y);
    // A resting finger still owns the tip. Only an idle cursor can drift
    // back to following the fly while the camera moves.
    if (hit && this.#controls.touchAiming) this.hands.movePointer(hit.point, hit.normal);
    else if (hit) this.hands.slidePointer(hit.point, hit.normal);
    aim.onWorld = !!hit;
  }

  /** What is under a point on the screen: the fly, or the world, if anything is there. */
  #cast(x: number, y: number): RayHit | null {
    this.#ray.setFromCamera(this.#ndc2.set(x * 2 - 1, 1 - y * 2), this.director.camera);
    return aimAt(this.life.world, this.#ray.ray.origin, this.#ray.ray.direction, this.life.body.position, this.#hit);
  }

  /** The system's cursor: none over the table (the hand is the cursor), a hand to grab the air with (it turns the camera), a pointing hand over things to press, else the arrow. */
  #setCursor() {
    let cursor = "default";
    if (this.devices.current === "mouse" && !this.#loading) {
      if (this.wallpaper || !this.controlsVisible) cursor = "none";
      else if (this.#controls.turning || this.#orbiting) cursor = "grabbing";
      else if (this.#preview >= 0) cursor = "pointer";
      else if (this.nav.current === "play") cursor = !this.#aim.active ? "pointer" : this.#aim.onWorld ? "none" : "grab";
    }
    if (cursor === this.#cursor || !this.canvas.style) return;
    this.#cursor = cursor;
    this.canvas.style.cursor = cursor;
  }

  #stepTool(direction: -1 | 1) {
    const count = TRAY_TOOLS.length;
    this.chooseTool((trayIndex(this.hands) + direction + count) % count);
  }

  #playPress(press: Press) {
    switch (playAction(press, this.replaying)) {
      case "back": return this.back();
      case "openRewind": return this.openRewind();
      case "closeRewind": return this.closeRewind();
      case "togglePlayback": return this.why.togglePlayback();
      case "previousEvent": return this.why.stepEvent(-1);
      case "nextEvent": return this.why.stepEvent(1);
      case "use":
        if (!this.#suppressSelect && this.inspecting) {
          if (this.focusPart >= 0) this.leaveStructure();
          else this.stepStructure(1);
        } else if (!this.#suppressSelect) this.#useTool();
        return;
      case "previousTool": return this.inspecting ? this.stepStructure(-1) : this.#stepTool(-1);
      case "nextTool": return this.inspecting ? this.stepStructure(1) : this.#stepTool(1);
      case "deeper":
        if (press.repeat && this.depth.target >= BRAIN) return;
        return this.setDepth(this.depth.step(1));
      case "farther": return this.setDepth(this.depth.step(-1));
    }
  }

  #movePointer(dx: number, dy: number) {
    const camera = this.director.camera;
    const p = this.hands.pointer;
    const ndc = this.#ndc.set(p.x, p.y, p.z).project(camera);
    ndc.x = Math.max(-0.97, Math.min(0.97, ndc.x + dx * SWIPE_GAIN));
    ndc.y = Math.max(-0.95, Math.min(0.9, ndc.y + dy * SWIPE_GAIN * 1.2));
    this.#ray.setFromCamera(this.#ndc2.set(ndc.x, ndc.y), camera);
    const hit = aimAt(this.life.world, this.#ray.ray.origin, this.#ray.ray.direction, this.life.body.position, this.#hit);
    if (hit) this.hands.movePointer(hit.point, hit.normal);
  }

  #failureShown = false;
  readonly #drawFailure = (g: CanvasRenderingContext2D, hits: HitMap) => {
    if (this.#failureShown) drawBrainFailure(g, this.brain, this.#loadingLayout, hits);
  };

  #interface(dt: number) {
    const { panel, hands, night } = this;
    const failure = this.#loading && this.brain.status === "failed";
    if (failure !== this.#failureShown) {
      this.#failureShown = failure;
      this.overlay.dirty = true;
    }
    this.ui.legacy.visible = failure;
    if (failure) this.overlay.redraw(dt, "loading", this.#drawFailure);
    for (let i = 0; i < this.#panes.length; i++) {
      const screen = this.#panes[i];
      if (screen.surface.root.visible) screen.update(dt);
    }
    const play = this.screen === "play" && !this.#loading && !this.#travelBeat && !this.wallpaper && !this.replaying;
    panel.root.visible = play && this.uiAlpha > 0;
    panel.root.opacity = this.uiAlpha;
    const download = this.#download;
    download.seconds = panel.root.visible && !this.glLost && download.fraction !== null ? download.seconds + dt : 0;
    if (!panel.root.visible) return;
    const selected = trayIndex(hands);
    const down = this.#handInput.holding || hands.events.dropped || hands.events.swooped;
    const focused = this.inspecting, part = this.#displayPart;
    this.landmarks.update(focused && !this.#magnifying && this.focusPart < 0 && this.depth.lens >= 0.98, this.fly.model, this.director.camera, part);
    this.tray.root.visible = !focused;
    if (!focused) this.tray.update(dt, night, selected, down ? selected : this.#press);
    this.inspectionStrip.update(focused, part, this.focusPart >= 0, this.#press, this.focusTime);
    if (this.trace.root.w !== this.traceRect.w) this.trace.layout(this.traceRect);
    this.fader.update(dt, this.depth.value, this.director.duPerMm, night || focused, this.depth.target);
    this.trace.sync(this.recorder, night || focused, this.traceDownload);
    this.regionReadout.update(dt, part, this.partHz(part), night || focused, focused ? this.inspectionStrip.label : undefined);
    if (this.accessibilityChanged) this.#announce();
  }

  #announce() {
    // Only report an action that actually followed a measured tool input.
    const { tool: input, latest } = this.trace.events;
    if (!latest?.action || latest.onset === this.#lastAction) return;
    this.#lastAction = latest.onset;
    if (this.#stimulusAt < 0 || !input || input.input <= 0 || input.end <= this.#stimulusAt || input.start > latest.onset ||
        latest.onset < this.#stimulusAt || latest.onset - input.end > SAMPLE_HZ ||
        this.time - this.#lastAnnouncement < 3) return;
    this.#lastAnnouncement = this.time;
    this.#stimulusAt = -Infinity;
    this.announcement = { id: ++this.#announcementId, text: ACTION_NAME[latest.action] };
  }

  /** The regions glowing now, brightest first, as id:glow, for scripts to read the nervous system's state. */
  #glowSummary() {
    const g = this.glow.regions;
    const lit: string[] = [];
    for (let r = 0; r < g.length; r++) if (g[r] >= 0.05) lit.push(`${REGIONS[r].id}:${g[r].toFixed(2)}`);
    return lit.sort((a, b) => Number(b.split(":")[1]) - Number(a.split(":")[1])).join(" ");
  }

  /** The game's state on the canvas, for scripts and tests to wait on. */
  #publish() {
    const d = this.canvas.dataset;
    if (!d) return;
    const smellMemory = this.smellMemory();
    if (smellMemory !== this.#publishedSmellMemory) {
      this.#publishedSmellMemory = smellMemory;
      d.smellMemory = JSON.stringify(smellMemory);
    }
    const { life } = this;
    const s = life.sensed;
    if (saveStore.native) d.icloud = this.cloudStatus;
    d.screen = this.#loading ? "loading" : this.nav.current;
    d.drawn = String(this.#drawn);
    d.drawnAt = this.#datasetAt.toFixed(2);
    d.world = this.stage.worldColumns + "x" + this.stage.worldRows;
    d.edition = this.edition;
    d.brainDownload = this.#download.fraction === null ? "" : String(Math.round(this.#download.fraction * 100));
    d.stack = this.nav.stack.join(">");
    const shown = this.screen;
    const screen = shown === "play" ? null : this.screens[shown];
    d.focus = screen?.focusId ?? "";
    d.ring = String(screen?.semanticFocus ?? false);
    d.slot = TRAY_TOOLS[trayIndex(this.hands)].id;
    d.controls = String(this.controlsVisible && this.panel.root.visible);
    d.depth = this.depth.value.toFixed(2);
    d.scale = this.fader.scaleBarLabel;
    d.rewind = String(this.replaying);
    d.focusPaused = String(this.focusTime.paused);
    d.focusSpeed = this.focusTime.quarter ? "0.25" : "1";
    d.magnifying = String(this.#magnifying && this.touchLoupe?.mesh.visible);
    d.trace = this.trace.summary;
    d.traceLabel = this.trace.currentLabel;
    d.traceIn = String(this.trace.visibleIn);
    d.traceOut = String(this.trace.visibleOut);
    d.traceHatched = String(this.trace.visibleHatched);
    d.traceEvents = String(this.trace.totalEvents);
    d.traceDraws = String(this.trace.atlasDraws);
    d.region = this.#region < 0 ? "" : REGIONS[this.#region].id;
    d.focusPart = STRUCTURES[this.focusPart]?.id ?? "";
    d.previewPart = STRUCTURES[this.#preview]?.id ?? "";
    d.focusHz = this.focusPart < 0 ? "" : this.partHz(this.focusPart).toFixed(2);
    d.puffSpeed = this.hands.puffSpeed.toFixed(0);
    d.stroking = String(this.hands.stroking);
    d.ball = String(this.hands.ball.active);
    d.followedFly = String(this.#followed.slot);
    if (shown === "online") this.screens.online?.publish(d);
    if (shown === "about") this.screens.about.publish(d);
    d.atRoot = String((window as unknown as Record<string, unknown>)[AT_ROOT_PROPERTY]);
    d.wallpaper = String(this.wallpaper);
    d.brain = life.brain.status;
    d.brainEngine = life.brain.engine ?? "";
    d.neurons = String(life.brain.neurons);
    d.activity = life.activity;
    const r = life.rhythm;
    // The fly's clock and sleep as the brain is told them, and how long it has been still (s).
    d.rhythm = r ? `hours ${r.hours.toFixed(2)} morning ${r.clock.morning.toFixed(2)} evening ${r.clock.evening.toFixed(2)} sleep ${r.clock.sleep.toFixed(2)} pressure ${r.pressure.toFixed(3)} felt ${r.felt.toFixed(3)} pace ${r.pace} depth ${r.depth.toFixed(2)} still ${r.still.toFixed(0)}` : "";
    d.mode = life.body.mode;
    d.tool = this.hands.current.id;
    d.variant = this.hands.variant.id;
    // The Sky's two dials, chosen: the time of day and the weather.
    d.sky = `${this.hands.timeOfDay}/${this.hands.weather}`;
    d.pointer = this.hands.following ? "following" : "free";
    d.touchAim = String(this.#controls.touchAiming);
    d.senses = `loom ${s.loomLeft.toFixed(2)}/${s.loomRight.toFixed(2)} touch ${life.senses.touched.toFixed(2)} bump ${s.bumpLeft.toFixed(2)}/${s.bumpRight.toFixed(2)} wind ${s.wind.toFixed(2)} sweet ${s.sweet.toFixed(2)} grounded ${s.grounded ? 1 : 0} male ${s.maleTaste.toFixed(2)} bitter ${s.bitter.toFixed(2)} water ${s.water.toFixed(2)}`;
    d.loom = Math.max(s.loomLeft, s.loomRight).toFixed(3);
    // How hard it is touched, wherever, and the parts it is touched on, as the brain is told them.
    d.touch = life.senses.touched.toFixed(3);
    let parts = "";
    for (const part of TOUCH_PARTS) if ((s[part] ?? 0) > 0) parts += `${parts ? " " : ""}${part.slice(5)} ${(s[part] ?? 0).toFixed(2)}`;
    d.touched = parts;
    d.wind = s.wind.toFixed(3);
    d.sweet = s.sweet.toFixed(3);
    d.eaten = life.eaten.toFixed(3);
    d.hunger = life.hunger.level.toFixed(3);
    d.fullness = life.hunger.fullness.toFixed(3);
    d.thirst = life.thirst.level.toFixed(3);
    d.meals = String(life.meals);
    d.food = String(life.pantry.foods.filter(isDropped).length);
    const under = life.body.surface.solid;
    d.standsOn = !life.body.onFeet ? "" : under >= 0 ? life.world.solids[under].name : "floor";
    d.prints = String(this.prints.prints.count(this.time));
    d.takeoffs = String(life.takeOffs);
    d.escape = (life.brain.state?.command.escape ?? 0).toFixed(3);
    d.escapePeak = this.peaks.escape.toFixed(3);
    d.loomPeak = this.peaks.loom.toFixed(3);
    d.loomingHz = this.peaks.looming.toFixed(1);
    d.feed = (life.brain.state?.command.feed ?? 0).toFixed(3);
    d.sing = (life.brain.state?.command.sing ?? 0).toFixed(3);
    d.maleTaste = s.maleTaste.toFixed(3);
    d.eyes = this.eyes.inUse ? "brain" : this.eyes.active ? "picture" : "off";
    d.eyesView = this.eyesView.state;
    d.bench = String(this.#bench);
    d.pictureOnly = String(this.eyesView.pictureOnly);
    const day = this.tally.day;
    d.day = `walked ${day.walked.toFixed(1)} meals ${day.meals} takeoffs ${day.takeOffs} flown ${day.flown.toFixed(1)} groomed ${day.groomed.toFixed(1)}`;
    d.xray = this.xray.amount.toFixed(2);
    d.glow = this.#glowSummary();
    d.calls = String(this.stage.cost.calls);
    d.triangles = String(this.stage.cost.triangles);
    d.textures = String(this.stage.cost.textures);
    d.geometries = String(this.stage.cost.geometries);
    d.programs = String(this.stage.cost.programs);
    d.brainSpeed = this.meter.speed.toFixed(3);
    d.frameMs = this.frameMsAverage.toFixed(2);
    d.eyesMs = this.eyes.costMs.toFixed(2);
    d.eyesUpdates = String(this.eyes.updates);
    d.eyesGain = this.eyes.gain.toFixed(2);
    d.spikesPerSecond = String(Math.round(this.meter.spikesPerSecond));
    d.time = this.stage.light.time;
    d.hours = this.stage.light.hours === null ? "" : this.stage.light.hours.toFixed(2);
    d.weather = this.stage.weather.kind;
    d.wet = this.stage.weather.wet.toFixed(2);
    // Where the weather and the daylight come from, and how old the weather outside is (s).
    const outside = this.outside;
    d.weatherFrom = this.hands.weather !== "now" ? "chosen" : outside.following ? "outside" : "forecast";
    d.sunFrom = this.#light !== null || this.hands.timeOfDay !== "clock" ? "chosen" : outside.sunFollowing ? "outside" : "clock";
    d.outside = outside.state;
    const age = outside.age(Date.now());
    d.outsideAge = age === null ? "" : age.toFixed(0);
    // On the TV's console, why it has nothing (no permission, WeatherKit refusing the app), once each time it changes.
    if (outside.state !== this.#outsideState) {
      this.#outsideState = outside.state;
      const why = outside.error;
      console.log(`weather outside: ${outside.state}${why ? ` (${why})` : ""}`);
    }
    // This device's flies: how many, the followed one's neighbours as its body meets them, and each other one as it lives (its table id, its brain,
    // what it is doing, where, its eyes' pictures so far, and how many flies its body meets).
    d.flies = String(this.flies);
    // Where the followed fly stands; and who each is, by its place in line (the followed fly first), and when it first arrived (ms since 1970).
    d.at = `${life.body.position.x.toFixed(2)},${life.body.position.z.toFixed(2)}`;
    d.kept = this.#roster.map((c) => c.slot)
      .map((slot) => {
        const fly = this.remembered.get(slot);
        return `${slot}:${fly?.id ?? ""}:${fly?.born ?? ""}`;
      })
      .join(";");
    d.crowd = String(life.crowd.count);
    d.company = this.#otherLocals
      .map((c, i) => `${c.id}:${c.life.brain.status}:${c.life.activity}:${c.life.body.position.x.toFixed(2)},${c.life.body.position.z.toFixed(2)}:${this.eyes.companyUpdates(i)}:${c.life.crowd.count}:${c.colour}`)
      .join(";");
    d.view = this.replaying ? "why" : this.depth.value > BRAIN + 0.5 ? "eyes" : this.depth.value >= BRAIN - 0.5 ? "brain" :
      this.depth.value >= 2.5 ? "inside" : this.depth.value < 1.5 ? "table" : "follow";
    // Why?, as shown: what it plays back, the neurons and commands marked, the senses and input regions picked out, and where it is from when the body acted (s).
    const why = this.why.why;
    const replaying = this.replaying;
    d.why = replaying ? (why.action ?? "nothing") : "";
    d.whyNeurons = replaying ? why.groups.map((g) => SOMA_GROUPS[g].rate).join(",") : "";
    d.whyCommands = replaying ? why.commands.map((c) => COMMAND_ORDER[c]).join(",") : "";
    d.whySenses = replaying ? why.senses.map((s) => SENSES[s][0]).join(",") : "";
    d.whyRegions = replaying ? why.regions.map((r) => REGIONS[r].id).join(",") : "";
    d.whyHatched = String(replaying && this.why.hatched);
    d.whyPlaying = String(replaying && this.why.playing);
    d.whyIndex = replaying ? String(this.why.eventIndex) : "";
    d.whyCount = replaying ? String(this.why.eventCount) : "";
    d.whyAt = replaying ? this.why.at.toFixed(2) : "";
    d.place = this.#here;
    // Where it lives, and the series of rooms open to everyone it is visiting (-1 at home).
    d.home = this.settings.place;
    d.visit = String(this.settings.visit);
    d.placeMs = this.stage.buildMs.toFixed(0);
    d.placeStepMs = this.stage.buildStepMs.toFixed(0);
    d.moving = this.#moving ? this.#moving.to : "";
    d.table = this.online ? "yes" : "";
    d.roomName = this.online?.room?.name ?? "";
    d.everyone = this.online?.everyone && this.online.welcomed ? "yes" : "";
    d.autoJoin = !this.#auto ? "" : this.#auto.stopped ? "stopped" : this.#auto.trying ? "trying" : "waiting";
    this.online?.publish(d);
    d.speed = this.meter.speed.toFixed(2);
    d.gl = this.glLost ? "lost" : "ok";
    d.pixels = this.stage.pixels;
    d.eyesDetail = this.eyes.detail;
    d.eyesRate = String(this.eyes.rate);
    const brain = arrival(life.brain);
    if (brain) {
      d.phase = brain.phase;
      d.received = String(brain.source.received);
      d.total = String(brain.source.total);
      d.from = brain.source.from ?? "";
      d.failure = brain.failure ?? "";
    }
    if (this.quality) {
      d.quality = String(this.quality.level);
      d.windowMs = this.quality.frameMs.toFixed(1);
    }
    if (this.warmth) {
      d.warmth = String(this.warmth.level);
      d.thermal = String(this.warmth.state);
    }
    d.fps = String(this.fps);
    d.device = this.devices.current;
    d.frame = `${this.shape.width}x${this.shape.height}`;
    const ui = this.stage.uiPixels;
    d.ui = `${ui.width}x${ui.height}`;
    d.uiQuads = String(this.ui.count);
    const atlas = this.ui.atlas;
    d.uiDraws = String(atlas.draws);
    // A long session's atlas health: whatever is on screen always has its place at full density (failed and lowered stay 0).
    d.atlasImages = String(atlas.images.length);
    d.atlasPages = String(atlas.pages.length);
    d.atlasBytes = String(atlas.bytes);
    d.atlasEvicted = String(atlas.stats.evicted);
    d.atlasRepacks = String(atlas.stats.repacks);
    d.atlasReduced = String(atlas.stats.reduced);
    d.atlasLowered = String(atlas.stats.lowered);
    d.atlasFailed = String(atlas.stats.failed);
    d.uiUploads = String(this.#uiRenderer.uploads);
    d.uiUploadedPixels = String(this.#uiRenderer.uploadedPixels);
    d.uiPages = String(this.#uiRenderer.fullUploads);
    d.yaw = this.director.yaw.toFixed(4);
    d.pitch = this.director.pitch.toFixed(4);
    d.reach = this.director.reach.toFixed(1);
  }
}

/**
 * How this device reaches a room, and whether it is one of the apps: the Apple TV's host bridges
 * a native WebSocket; a browser, and the iPhone and iPad app's web view (fly://), have their own.
 * A page opened from a file has no site to find a room at.
 */
function tableLines(): [OpenTableSocket | null, boolean] {
  if (typeof location === "undefined") return [null, false];
  const bridge = nativeSocketBridge();
  const native = !!(globalThis as { __native?: unknown }).__native;
  const app = inApp(native, location.href);
  if (bridge) return [nativeSockets(bridge), true];
  if (typeof WebSocket === "undefined" || (!app && !/^https?:$/.test(location.protocol))) return [null, app];
  return [(url) => new BrowserSocket(url), app];
}
