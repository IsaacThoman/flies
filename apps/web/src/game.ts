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
import type { FlyBody } from "@fly/body";
import { REGIONS } from "@fly/brain";
import type { BrainDriver, OpenTableSocket, RemoteButton, TextEntry, WeatherAttribution } from "@fly/contracts";
import { AT_ROOT_PROPERTY, COMMAND_ORDER, INVITE_EVENT } from "@fly/contracts";
import { SOMA_GROUPS } from "@fly/fly";
import { KIT_HIT, Kit, Navigator, UiLayer, sameTarget, uiPreferences } from "@fly/ui";
import type { CarouselItem, GlyphSet, Hit, HitMap, IconId, KitButton } from "@fly/ui";
import { BALL_RADIUS, Pantry, World, forecastHours, hourOfDay, isDropped } from "@fly/world";
import type { RayHit, Vec3 } from "@fly/world";
import { Haptics } from "./haptics.ts";
import type { Brains } from "./brain/create.ts";
import { BrainMeter } from "./brain/meter.ts";
import { Company, companyFly, companionSpot, poseCompanyFly, followedFly } from "./company.ts";
import type { Companion } from "./company.ts";
import { Remembered, flyPayload, flySlotKey, liveAway } from "./fly-record.ts";
import { FlyHandoff } from "./fly-handoff.ts";
import { icloudOptedIn, saveStore, savedReplica } from "./save-store.ts";
import { SaveProgress } from "./save-progress.ts";
import { TRANSFER_CODE_LIMIT, decodeTransfer, encodeTransfer, readTransferFile } from "./transfer.ts";
import type { Transfer } from "./transfer.ts";
import type { SmellMemoryReading } from "./smell-memory.ts";
import { CameraDirector, VIEWS } from "./camera.ts";
import type { View } from "./camera.ts";
import { TV_FRAME, uiComposite, uiPageSize, worldSize } from "./display.ts";
import type { Display, Frame } from "./display.ts";
import { Eyes } from "./eyes/eyes.ts";
import { EyesInset, insetWanted } from "./eyes/inset.ts";
import { FlyView } from "./fly-view.ts";
import { DRAG_ROUND, DRAG_UP, PlayControls } from "./controls.ts";
import type { PlayTarget, ToolUse } from "./controls.ts";
import { COLOURS, MAX_OWN, PROTOCOL, everyoneSeries, seriesPlace } from "@fly/net";
import type { SeatedFly, TableStart } from "@fly/net";
import { TouchLoupe } from "./ui/touch-loupe.ts";
import { acceptsPress } from "./input.ts";
import type { Devices, Gamepads, Gesture, Keyboard, Pointers, Remote } from "./input.ts";
import { Life, NOTABLE_NEEDS } from "./life.ts";
import { inApp, inviteLink, invitedTo, newDeviceKey, newTableCode, roomsUrl, share, showInAddress, tableStart, tryProtocolReload } from "./online/invite.ts";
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
import { Tour } from "./places/tour.ts";
import type { PlaceId } from "./places/catalog.ts";
import { NerveGlow } from "./nerves/glow.ts";
import { NervesPanel, nervesSlot, nervesWanted } from "./nerves/panel.ts";
import { Xray, pixelsLong, xrayWanted } from "./nerves/xray.ts";
import { SCENES } from "./places/index.ts";
import type { Around, Felt } from "./places/types.ts";
import { Bubbles } from "./scene/bubbles.ts";
import { Fireflies } from "./scene/fireflies.ts";
import { clockHours, timeAt } from "./scene/light.ts";
import { Outside, nativeWeather } from "./scene/outside.ts";
import { Footprints } from "./scene/prints.ts";
import { cheaperEyes, cheaperPixels } from "./quality.ts";
import type { Quality, Warmth } from "./quality.ts";
import { KEPT, OVERLAY_OPACITIES, OVERLAY_SIZES, loadDay, loadLearned, loadShelf, loadTableSeat, practise, read, saveDay, saveShelf, saveTableSeat } from "./settings.ts";
import type { Lesson, Settings, ShelfChoices, TableSeat } from "./settings.ts";
import { Stage } from "./stage.ts";
import { aimAt } from "./tools/aim.ts";
import { DIALS, Hands, TOOLS } from "./tools/hands.ts";
import type { Dial, DialId, ToolId } from "./tools/hands.ts";
import { HandsView } from "./tools/view.ts";
import { Finger } from "./tools/finger.ts";
import { FingerView } from "./tools/finger-view.ts";
import { meanLight, SENSES, StatsPanel, statsSlot, statsWanted } from "./stats/panel.ts";
import type { StatsState } from "./stats/panel.ts";
import { Tally } from "./stats/tally.ts";
import { Recorder } from "./why/recorder.ts";
import type { Recorded } from "./why/recorder.ts";
import { ReplayView, replayUsesTop } from "./why/replay.ts";
import { CornerDeck, waitFor } from "./ui/corners.ts";
import type { CornerPicture } from "./ui/corners.ts";
import { hudLayout, loadingLayout, playRoom, touchSlop } from "./ui/layout.ts";
import type { HudLayout, LoadingLayout } from "./ui/layout.ts";
import { LOADING_HITS, arrival, drawBrainFailure } from "./ui/loading.ts";
import { Overlay } from "./ui/overlay.ts";
import { drawEyesLabels } from "./ui/eyes-labels.ts";
import { STRINGS } from "./ui/strings.ts";
import { UiRenderer, pageCanvas } from "./ui/cards.ts";
import { loadPostcard } from "./ui/postcards/images.ts";
import { placesLayout } from "./ui/screens/places-model.ts";
import { PlacesScreen } from "./ui/screens/places.ts";
import { AboutScreen } from "./ui/shell/about.ts";
import { HomeScreen } from "./ui/shell/home.ts";
import { PlayHud, WakingPill, WorldHint, selectGlyph } from "./ui/shell/hud.ts";
import type { BadgeState } from "./ui/shell/hud.ts";
import { Ring } from "./ui/shell/ring.ts";
import { KitScreen } from "./ui/shell/screen.ts";
import { SettingsScreen } from "./ui/shell/settings.ts";
import { FRAMINGS, SLOTS, kindsOf, slotOf, weatherIcon } from "./ui/shell/slots.ts";
import type { Kind } from "./ui/shell/slots.ts";
import { SyncScreen } from "./ui/screens/sync.ts";
import type { SyncAction, SyncView } from "./ui/screens/sync.ts";
import type { Knock, NewRoom, Point, ScreenId, Shell, TableNow } from "./ui/screens/types.ts";
import { drawStats } from "./ui/stats.ts";
import { VisitScreen } from "./ui/screens/visit.ts";
import { BrowserTextEntry, NativeTextEntry, nativeKeyboard } from "./ui/text-entry.ts";

/** Launch: the picture fades up from black over this long (s), and the cameraman's shot holds this long before Play's camera eases in from it. */
const LAUNCH_FADE = 0.7;
const LAUNCH_HOLD = 1.2;
/** A brain still on its way after this long (s) shows that it is: shorter waits (the apps' bundled brain) pass unremarked. */
const WAKING_AFTER = 1.5;
/** Hidden longer than this (ms), the page wakes with the sky and the weather where the clock has them now, not easing there. */
const AWAY_SETTLE_MS = 30_000;
/** How sensitive the touch surface is: screen widths per full swipe. */
const SWIPE_GAIN = 0.9;
/** With the View tool in hand, a swipe across the touch surface (2 units) turns the camera as far round as a drag across the screen, and one up it about as far up. */
const SWIPE_ROUND = DRAG_ROUND / 2;
const SWIPE_UP = DRAG_UP / 2;
/** Seconds after the veil lifts on a place just arrived at before the camera eases in to the fly. */
const ESTABLISH = 2.2;
const ESTABLISH_WIDE = 1.1;

const SWITCH_FLY_HOLD = 0.55;
/** How far above what's in hand the Ring opens for a pointer: its bubbles' reach, clear of the bubble under it (design units). */
const RING_ABOVE = 140;
/** The refresh cap for frame stats, Hz. */
const HUD_SHIMMER_FPS = 10;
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
export type Inputs = { devices: Devices; pointers?: Pointers; keyboard?: Keyboard; pads?: Gamepads };

/** What a pointer pressed on in a menu, until it lets go, or that a press may do nothing more (it woke the wallpaper, the screen changed under it). In play, controls.ts keeps it. */
type Grip = { kind: "screen"; hit: Hit | null; x: number; y: number } | { kind: "spent" };

/** How a tool is used on the table, by a pointer. */
function toolUse(id: string): ToolUse {
  return id === "feed" || id === "swoop" ? "once" : id === "feather" || id === "blow" ? "hold" : id === "finger" ? "place" : "none";
}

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
  readonly others: OtherFlies;
  /** How many flies this device can live: one where it can run only one brain. */
  readonly maxFlies: number;
  /** What its feet leave after it has stood in something sticky or wet: only drawn, never felt. */
  readonly prints: Footprints;
  meter = new BrainMeter();
  readonly overlay = new Overlay();
  /** The retained UI: cards, icons and effects over the world, the legacy overlay first among them (packages/ui/src/cards). */
  readonly ui = new UiLayer(pageCanvas);
  /** The interface's components (packages/ui/src/kit). */
  readonly uiKit = new Kit(this.ui, pageCanvas);
  readonly #flyOnScreen = { x: 0, y: 0, radius: 0 };
  readonly #flyEye = new THREE.Vector3();
  #placesScreen: PlacesScreen | null = null;
  #pageSwipe = 0;
  #pageSwipeY = 0;
  #pageSwiped = false;
  readonly #uiRenderer = new UiRenderer(this.ui, this.overlay.texture);
  readonly #composite = uiComposite() ?? null;
  /** Something that builds its own cards and moves them each frame, before the layer's update (the dev gallery). */
  cards: { update(dt: number, time: number): void } | null = null;
  readonly bubbles: Bubbles;
  readonly hands: Hands;
  readonly handsView: HandsView;
  /** The player's fingertip in the fly's world (the Finger tool), and how it looks. */
  readonly finger: Finger;
  readonly fingerView: FingerView;
  /** Every fly this device lives, for the finger to rest on or carry: refilled each frame. */
  readonly #bodies: FlyBody[] = [];
  readonly haptics: Haptics;
  readonly eyes: Eyes;
  readonly inset: EyesInset;
  /** Its nervous system in a corner, and the corner it shares with what it sees. */
  readonly nerves: NervesPanel;
  readonly corners = new CornerDeck();
  /** Its stats in a corner, and the day they count. */
  readonly statsPanel = new StatsPanel();
  get tally(): Tally { return this.#tallies.get(this.life)!; }
  readonly #tallies = new WeakMap<Life, Tally>();
  #switchFlyHold: number | null = null;
  /** Each of its flies from launch to launch: who it is, and the body it had. */
  readonly remembered = new Remembered(newDeviceKey, saveStore.legacy);
  #progress = new SaveProgress(saveStore);
  #handoff: FlyHandoff | null = null;
  #cloudWanted = saveStore.native && icloudOptedIn(saveStore.legacy);
  #appliedEpoch: number | null = null;
  #cloudView = "";
  #cloudWhere = "";
  #cloudIssue = "";
  readonly #restartBrain: Brains["restart"];
  #legacyImported = false;
  #legacyAllowed = true;
  #syncRequired = false;
  #transferPanel = false;
  #transferPending: Transfer | null = null;
  #transferStatus = "";
  #transferCode = "";
  #transferBusy = false;
  #transferTap = "";
  /** How brightly each part of its nervous system glows, from the brain's region rates. */
  readonly glow: NerveGlow;
  readonly xray = new Xray();
  /** The followed fly's last few seconds, kept for Why? (View), and Why? playing them back. */
  recorder = new Recorder();
  readonly why: ReplayView;
  #recorded: Recorded;
  readonly fireflies: Fireflies;
  /** The real weather outside, where the Apple TV can tell it; scripts feed it in a browser (`outside.feed`). */
  readonly outside = new Outside(nativeWeather());
  /** Home is the root: launch opens Play over it, and Back from Play comes to it. */
  readonly nav = new Navigator<ScreenId>("home");
  readonly screens: { home: HomeScreen; settings: SettingsScreen; about: AboutScreen; online: VisitScreen; sync: SyncScreen };
  /** Play's few things on screen, and the Ring. */
  readonly hud: PlayHud;
  readonly ring: Ring;
  /** The brain on its way, at the bottom, while it is. */
  readonly #waking: WakingPill;
  /** The button that uses what's in hand, shown where it would act. */
  readonly #hint: WorldHint;
  /** The Ring's slot in hand, the kind each slot last held (by its tool and variant), and its kinds as last offered. */
  #slot = 0;
  readonly #slotHeld: { tool: number; variant: number }[] = SLOTS.map(() => ({ tool: -1, variant: -1 }));
  #kinds: Kind[] = [];
  #kindItems: CarouselItem[] = [];
  #kindsSlot = -1;
  readonly #badge: BadgeState = { colour: "#ffffff", activity: "waiting", needs: [], companions: [] };
  readonly #needs: IconId[] = [];
  readonly #mates: string[] = [];
  /** Which fly each of the badge's companion dots is, by slot. */
  readonly #mateSlots: number[] = [];
  /** What the HUD last showed of the hand: the tool and kind, the weather (-1: show again). */
  #shown = -1;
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
  /** Before Play: the launch's opening shot, or a brain that failed to wake and can be tried again. */
  #loading = true;
  #ready = false;
  /** Seconds the brain has been on its way, for the waking pill. */
  #wakingFor = 0;
  /** The storage-full note has been shown (the brain couldn't be kept for next time). */
  #keptNoted = false;
  #datasetAt = 0;
  #publishedSmellMemory: readonly SmellMemoryReading[] | null | undefined;
  /** What the legacy overlay last drew in play (the frame stats, the eyes' labels), to tell when it needs drawing again. */
  #playKey = "";
  #playAt = 0;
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
  #lastScreen: ScreenId | "loading" = "loading";
  #lastNow = -1;
  #qualitySeen = 0;
  #warmthSeen = 0;
  /** The pixels and eyes last chosen in Settings, to tell when the player changes them. */
  #chosen: { pixels: string; eyes: string } = { pixels: "", eyes: "" };
  #touchWas = false;
  #eyesInfo = { facets: 0, standIn: false, off: false };
  /** The pictures that share the corners, and the size and stats they were last laid out for. */
  #pictures: CornerPicture[] = [];
  #laidOut = { size: "", kind: "" };
  #statsState: StatsState;
  /** Where the fly is now. */
  #here: PlaceId;
  /** A solo trip lasts until the player goes home or this session ends. */
  #soloDestination: PlaceId | null = null;
  /** Game time after which a place just arrived at has been seen, lit. */
  #establishedAt = 0;
  /** A place just arrived at is shown whole, until the camera goes back to the player's own orbit. */
  #establishing = false;

  get #travelBeat() {
    return !this.wallpaper && !this.online && (this.#moving !== null || this.time < this.#establishedAt);
  }
  /** Being carried to another place: where, and seconds since the veil began to fall. */
  #moving: { to: PlaceId; t: number; arrived: boolean } | null = null;
  /** Going round the places in the screensaver, if the player chose to. */
  readonly tour = new Tour();
  /** The shelf's choices a launch comes back to, as saved. */
  #shelf: ShelfChoices;
  /** What the player has done that a hint would show, as saved: a hint, once its lesson is learned, goes for good. */
  readonly #lessons = loadLearned(saveStore.legacy);
  readonly #learned = this.#lessons.learned;
  /** The weather outside's state when last logged. */
  #outsideState = "";
  readonly #inputs: Inputs;
  /** Where things go on this screen, laid out again when it changes shape. */
  #hudLayout: HudLayout;
  #loadingLayout: LoadingLayout;
  #frameVersion = -1;
  #typeScale = 1;
  #pointingLaid = false;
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
  #glyphsDrawn: GlyphSet | null | undefined = undefined;
  /** This device's key and table, as kept; and what the table hears of the player each send. */
  #seat: TableSeat;
  /** How this device opens a line to a room (null: it can't), and whether it is one of the apps (docs/online.md). */
  readonly #openSocket: OpenTableSocket | null;
  readonly #app: boolean;
  readonly #player: PlayerNow = { away: false, playing: false, handsOut: false, holding: false, eye: { x: 0, y: 0, z: 0 } };
  readonly #tableHost: TableHost;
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
    this.haptics = new Haptics(this.devices, () => navigator.getGamepads?.() ?? [], typeof navigator.vibrate === "function" ? navigator.vibrate.bind(navigator) : null);
    this.#controls = new PlayControls(() => this.shape.design);
    this.#target = this.#playTarget();
    this.#openHandoff();
    this.settings = this.#progress.settings();
    // Every launch is at home: a visit, or a room of its own, sits it down where that is once it can.
    this.#here = this.settings.place;
    const scene = SCENES[this.#here];
    const world = new World(scene.place);
    this.#shelf = loadShelf(Date.now(), saveStore.legacy);
    this.hands = new Hands(world, this.#shelf);
    // The light and the weather are already as chosen, or as the clock (and an answer kept from the
    // last run, if it is still fresh) has them, when the game appears.
    this.outside.enabled = this.settings.realWeather;
    this.outside.update(Date.now(), true);
    const time = this.hands.timeOfDay;
    this.stage = new Stage(canvas, time === "clock" ? timeAt(this.outside.lightHours(clockHours(new Date()))) : time, scene);
    this.#primary = this.#followed = companyFly(new Life(world, brains.first), 0);
    this.#roster.push(this.#primary);
    this.#followLight(true);
    this.fireflies = new Fireflies(this.stage.scene);
    // Its clock keeps the real time of day, whatever light is chosen; its body is as it was last time, the time since lived out (fly-record.ts).
    this.life.rhythm = this.#rhythm();
    const arrived = this.#handoff?.time() ?? Date.now();
    this.remembered.arrive(0, this.life, arrived, this.outside.sunTimes ?? SUMMER, this.#here, true);
    this.fly = new FlyView(this.stage.scene, world);
    this.maxFlies = brains.another ? Math.min(MAX_OWN, brains.most) : 1;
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
    this.others = new OtherFlies(this.stage.scene, world);
    this.others.company = this.#otherLocals;
    this.prints = new Footprints(this.stage.scene);
    this.director = new CameraDirector(world, display.frame.aspect, scene.camera);
    this.bubbles = new Bubbles(this.stage.scene, world);
    this.handsView = new HandsView(this.stage.scene, world);
    this.finger = new Finger(world);
    this.fingerView = new FingerView(this.stage.scene);
    this.eyes = new Eyes(this.stage, this.life);
    this.eyes.standIns = this.others;
    this.#around = { fly: this.life.body.position, airborne: false, world, pantry: this.life.pantry, weather: this.stage.weather, quiet: false, felt: this.#felt, company: this.#companyAt, shared: null };
    this.eyes.see(this.bubbles.mesh);
    for (const object of this.handsView.seen) this.eyes.see(object);
    for (const object of this.fingerView.seen) this.eyes.see(object);
    this.inset = new EyesInset(this.eyes);
    this.overlay.scene.add(this.inset.mesh);
    this.nerves = new NervesPanel(this.fly.model.nerves);
    this.overlay.scene.add(this.nerves.mesh);
    this.overlay.scene.add(this.statsPanel.mesh);
    this.why = new ReplayView(this.fly.model.nerves, this.ui);
    this.overlay.scene.add(this.why.mesh);
    this.#recorded = { regionRates: this.life.brain.regionRates, state: null, sensed: this.life.sensed, intent: this.life.intent, onFeet: true, jumped: false };
    this.touchLoupe = inputs.pointers ? new TouchLoupe() : null;
    if (this.touchLoupe) this.overlay.scene.add(this.touchLoupe.mesh);
    this.#pictures = [this.inset, this.nerves, this.statsPanel];
    this.#startTally(this.#primary);
    this.#progressChanges();
    if (saveStore.native) saveStore.subscribe((event) => {
      if (!this.#cloudWanted) return;
      if (this.#handoff && this.cloudStatus !== "account" && (!event.current.enabled || event.current.replica !== this.#handoff.replica)) {
        this.#handoff.accountChanged();
        this.#handoff = null;
        this.#appliedEpoch = null;
        this.#reopenProgress();
        this.#restoreFlyProfile();
      }
      if (!this.#handoff && !savedReplica(saveStore.legacy) && event.current.enabled && saveStore.bind(event.current.replica)) this.#reopenProgress();
      if (saveStore.active && !this.#progress.synced) this.#reopenProgress();
      this.#openHandoff();
      if (event.ownershipChanged || event.statusChanged) this.#handoff?.changed();
    });
    this.#statsState = { spikes: 0, active: 0, speed: 0, history: this.meter.history, head: 0, day: this.tally.day, sensed: this.life.sensed, brain: null };
    this.glow = new NerveGlow(this.fly.model.nerves.glow);
    this.#settle();
    this.hud = new PlayHud(this.uiKit);
    this.hud.inHand.onChange = (i) => this.#holdKind(i);
    this.hud.inHand.onActivate = () => this.#openRing(true);
    this.hud.weather.onActivate = () => this.#stepWeather();
    this.hud.home.onActivate = () => this.back();
    this.hud.visit.onActivate = () => this.open("online");
    this.hud.badge.onFollow = (i) => { if (i > 0) this.#follow(this.#mateSlots[i - 1]); };
    this.screens = {
      home: new HomeScreen(this, this.uiKit),
      settings: new SettingsScreen(this, this.uiKit),
      about: new AboutScreen(this, this.uiKit),
      online: new VisitScreen(this, this.uiKit, loadPostcard),
      sync: new SyncScreen(this, this.uiKit),
    };
    this.ring = new Ring(this.uiKit);
    // The Apple TV's host types with its own keyboard screen, not a page's <input>.
    const keyboard = nativeKeyboard();
    const native = !!(globalThis as { __native?: unknown }).__native;
    this.typing = keyboard ? new NativeTextEntry(keyboard) : typeof document !== "undefined" && !native ? new BrowserTextEntry() : null;
    this.screens.home.paneOf = (id) => {
      switch (id) {
        case "play": return null;
        case "places": return placesLayout(this.shape);
        default: return this.screens[id].pane;
      }
    };
    this.ring.onTake = (slot) => this.#takeSlot(slot);
    this.ring.onCamera = (kind) => {
      this.#slot = SLOTS.findIndex((slot) => slot.id === "camera");
      this.#offer();
      const i = this.#kinds.findIndex((k) => TOOLS[k.tool].variants[k.variant].id === kind);
      if (kind === "above") {
        this.hands.chooseTool(this.#kinds[0].tool);
        this.#chooseFraming("above");
        this.#shown = -2;
      } else this.#holdKind(i);
    };
    this.#waking = new WakingPill(this.uiKit);
    this.#hint = new WorldHint(this.uiKit);
    this.#hudLayout = hudLayout(display.frame);
    this.#loadingLayout = loadingLayout(display.frame);
    // Nothing points on the Apple TV: nothing to record.
    this.overlay.hits.enabled = !!inputs.pointers;
    this.ui.hitsEnabled = !!inputs.pointers;
    this.overlay.scene.add(this.#uiRenderer.mesh);
    this.#applyFrame();
    this.applySettings(false);
    this.director.startWallpaper();
    this.director.title = true;
    this.director.launch = "near";
    const roster = this.#roster;
    this.#tableHost = {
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
    };
    this.#seat = loadTableSeat(newDeviceKey, saveStore.legacy);
    [this.#openSocket, this.#app] = tableLines();
    // Invited to a room, or still at one of its own it was at when it last closed: it sits down there.
    // Otherwise at home, or, on a visit, once the brain is awake, in the room open to everyone it is visiting (AutoJoin), unless opened `?alone` (for checks and scripts).
    if (this.canPlayOnline) {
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
    if (this.canPlayOnline) window.addEventListener?.(INVITE_EVENT, (event) => {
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
    if (!this.#mayChoose()) return;
    const start = { ...tableStart(room.place, this.hands.timeOfDay, this.hands.weather), name: room.name, listed: room.listed };
    this.#sit(newTableCode(), start, room.password || null);
  }

  /** Sits at a room by its code, with its password if it is locked. A room open to everyone is a visit from now on, until the player goes home. */
  joinRoom(code: string, password?: string) {
    if (this.online?.code === code || !this.#mayChoose(code)) return;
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
    this.#soloDestination = null;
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

  /** The listed rooms, while Online is showing them. */
  get rooms() {
    return this.#lobby?.rooms ?? null;
  }

  get lobbyStatus() {
    return this.#lobby?.status ?? "connecting";
  }

  /** The list of rooms is open while Online is up and this device is at none (on its other faces too, so that coming back to the list finds it as it is). */
  #browse(dt: number) {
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
      if (hit?.kind === KIT_HIT && hit.id) this.screens.online.typeNow(hit.id);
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
    return this.online && typeof location !== "undefined" ? inviteLink(location.href, this.online.code, this.#app) : null;
  }

  /** A share sheet or a clipboard to hand the link on with: not on the Apple TV, where a phone scans the room's QR code instead. */
  get canShare() {
    return typeof navigator !== "undefined" && (typeof navigator.share === "function" || !!navigator.clipboard);
  }

  /** Hands the table's link on: the share sheet, or the clipboard. Called from a press. */
  shareTable(): Promise<Shared> {
    const link = this.tableLink;
    return link ? share(link) : Promise.resolve("failed");
  }

  #visitors: Other[] = [];
  #participants: Device[] = [];
  #tableSince = 0;
  #explicitVisit = false;
  #tableView: TableNow | null = null;

  /** The room as the screens show it: each other device there by its player, with its flies' colours. */
  get table(): TableNow | null {
    const online = this.online;
    if (!online || this.#pending) return null;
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
    this.#tallies.set(life, new Tally(life, Date.now(), (date) => loadDay(date, saveStore.legacy, slot, id), (day) => saveDay(day, saveStore.legacy, slot, id)));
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

  #companyChanged() {
    const roster = this.#roster;
    this.#liveMask = 0;
    roster.length = 0;
    if (this.#primaryActive || !this.company.list.length) roster.push(this.#primary);
    for (const c of this.company.list) roster.push(c);
    this.#roomCompany.length = 0;
    for (let i = 1; i < roster.length; i++) this.#roomCompany.push(roster[i]);
    const chosen = followedFly(roster, this.settings.followedFly ?? 0, this.#followed);
    if (chosen !== this.#followed) {
      this.#followed = chosen;
      this.meter = new BrainMeter();
      this.recorder = new Recorder();
      this.#statsState.history = this.meter.history;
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
    if (!this.#openSocket) return;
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
    if (!online) return;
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
    if (!online) return;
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
    this.#hudLayout = hudLayout(frame, this.devices.pointing);
    const play = playRoom(frame);
    this.director.room.across = 0;
    this.director.room.low = 0.05;
    this.director.room.lower = play.lower;
    this.director.room.wider = play.wider;
    this.#loadingLayout = loadingLayout(frame);
    this.eyes.layout(frame, this.#hudLayout);
    this.#layCorners(true);
    this.hud.layout(this.#hudLayout, frame.design.width, frame.design.height, frame.safe);
    this.ring.layout(frame);
    this.#waking.layout(this.#hudLayout);
    for (const screen of Object.values(this.screens)) if (!first || screen instanceof KitScreen) screen.layout(frame);
    this.#placesScreen?.layout(frame);
    this.overlay.dirty = true;
  }

  /** Lays out the pictures in the corners for the screen and the size and stats chosen, if any has changed (or `now`). */
  #layCorners(now = false) {
    const { overlaySize, statsKind } = this.settings;
    // A pointer brings the Home button, top right: the corner's picture moves down for it.
    const pointing = this.devices.pointing;
    if (this.nav.current === "home") this.screens.home.pointing(this.shape.coarse || this.devices.current === "touch");
    if (this.#pointingLaid !== pointing) {
      this.#pointingLaid = pointing;
      this.#hudLayout = hudLayout(this.display.frame, pointing);
      this.hud.layout(this.#hudLayout, this.display.frame.design.width, this.display.frame.design.height, this.display.frame.safe);
      this.eyes.layout(this.display.frame, this.#hudLayout);
      this.overlay.dirty = true;
      now = true;
    }
    const laid = this.#laidOut;
    if (!now && laid.size === overlaySize && laid.kind === statsKind) return;
    laid.size = overlaySize;
    laid.kind = statsKind;
    const frame = this.display.frame;
    const size = OVERLAY_SIZES[overlaySize];
    const pixels = this.display.pixels;
    this.inset.layout(frame, this.#hudLayout, size, pixels);
    this.nerves.layout(frame, this.#hudLayout, size, pixels);
    this.statsPanel.layout(frame, this.#hudLayout, size, statsKind, pixels);
    this.why.layout(frame, this.#hudLayout);
  }

  /** The drawn panels reserve space in the same coordinates as their hit targets. */
  #frameRoom(eyes: boolean, replaying: boolean) {
    const { director, shape } = this;
    const { width, height } = shape.design;
    const framing = director.framing;
    framing.begin(width, height, shape.safe);
    const current = this.nav.current;
    if (this.#loading && this.brain.status === "failed") framing.cover(this.#loadingLayout.failure);
    if (!this.#loading && !this.wallpaper) {
      switch (current) {
        case "play": break;
        case "home":
          framing.cover(this.screens.home.pane);
          framing.cover(this.screens.home.growerPane);
          break;
        case "places": framing.cover(this.#placesScreen?.pane); break;
        case "online":
          framing.cover(this.screens.online.pane);
          framing.cover(this.screens.online.modalPane);
          break;
        default: framing.cover(this.screens[current].pane); break;
      }
      if (eyes) framing.cover(this.#hudLayout.picture);
      if (replaying) {
        const rect = this.why.rect;
        framing.block(rect.x, rect.y, rect.width, rect.height);
      }
      if (eyes || replaying) {
        framing.cover(this.#hudLayout.badge);
        framing.cover(this.#hudLayout.handZone);
        if (this.devices.pointing && !(replaying && replayUsesTop(shape))) framing.cover(this.#hudLayout.home);
      }
    }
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
  get placesScreen() { return this.#placesScreen; }

  get accessStats() { return this.statsPanel.accessDescription(this.#statsState); }
  get accessEyes() {
    const full = this.#showEyes();
    if (!full && this.inset.state === "hidden") return undefined;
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

  accessOpenRing() { this.#openRing(true); }

  accessCompanions() {
    return this.#mateSlots.map((slot, index) => ({
      id: `follow:${slot}`,
      name: `Follow fly ${slot + 1}`,
      position: index + 1,
      size: this.#mateSlots.length,
    }));
  }

  accessFollow(slot: number) {
    const index = this.#mateSlots.indexOf(slot);
    if (index >= 0) this.hud.badge.onFollow?.(index + 1);
  }

  get loading() { return this.#loading; }
  menuChanged() { this.accessibilityChanged?.(); }

  /** Host commands consume their input before the next frame can wake Watch. */
  accessInput() {
    this.devices.at = performance.now();
    this.#seenInput = this.devices.at;
    if (this.wallpaper) this.#stopWallpaper();
  }

  get canTransfer() {
    return typeof CompressionStream !== "undefined" && (location.protocol !== "fly:" || saveStore.native);
  }

  get cloudStatus() {
    if (!this.#cloudWanted) return "local";
    return this.#handoff?.state ?? (saveStore.snapshot.enabled ? "account" : "offline");
  }

  get #cloudBlocked() { return this.#cloudWanted && this.#handoff?.epoch(0) == null; }

  #openHandoff() {
    if (!this.#cloudWanted || this.#handoff || !saveStore.active) return;
    const { replica, device } = saveStore.snapshot;
    const legacyOwner = read(saveStore.legacy, "flies.icloud.legacy-owner")?.replica;
    this.#legacyAllowed = !legacyOwner || legacyOwner === replica;
    if (!legacyOwner) {
      try { saveStore.legacy?.setItem("flies.icloud.legacy-owner", JSON.stringify({ replica })); }
      catch { this.#legacyAllowed = false; }
    }
    const continuous = (globalThis as { __fliesSaveNow?: () => number }).__fliesSaveNow;
    this.#handoff = new FlyHandoff(replica, device, (request) => saveStore.request(request),
      (slot) => this.#legacyAllowed ? read(saveStore.legacy, flySlotKey(slot)) : null, continuous ?? (() => performance.now()),
      Date.now, newDeviceKey, (id) => saveStore.snapshot.replica === replica ? saveStore.snapshot.recovery?.[`Fly:${id}`] : undefined);
    this.remembered.sync = this.#handoff;
    this.#handoff.onCheckpoint = (slot) => {
      const life = this.#roster.find((c) => c.slot === slot)?.life;
      if (life) this.remembered.save(slot, life, this.#here, Date.now());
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

  #restoreFlyProfile() {
    const previous = this.remembered.get(0)?.id;
    this.#primaryActive = true;
    this.company.resize(0, this.life.pantry);
    this.#companyChanged();
    if (this.#restartBrain) {
      this.#primary.life.restart(this.#restartBrain());
      this.#loading = !this.#cloudBlocked;
    }
    this.life.rhythm = this.#rhythm();
    const candidate = this.#handoff?.record(0)?.where?.place;
    if (candidate && candidate !== this.#here && !this.online) this.#arrive(candidate);
    this.remembered.arrive(0, this.life, this.#handoff?.time() ?? Date.now(), this.outside.sunTimes ?? SUMMER, this.#here, !this.online);
    const id = this.remembered.get(0)!.id;
    if (id !== previous) this.#startTally(this.#primary);
    this.#lastNow = -1;
  }

  #syncChanged() {
    if (this.nav.current !== "sync") return;
    this.screens.sync.refresh();
    this.overlay.dirty = true;
    this.menuChanged();
  }

  get syncLabel() {
    return saveStore.native ? "iCloud & Transfer" : this.canTransfer ? "Fly Transfer" : undefined;
  }

  syncView(): SyncView {
    const action = (id: string, label: string, icon: IconId): SyncAction => ({ id, label, icon });
    const blocked = this.#cloudBlocked;
    const transfer = action("transfer-open", "Transfer fly", "share");
    const local = action("icloud-local", "Play locally", "place-house");
    if (this.#transferPanel) {
      if (this.#transferPending) return {
        title: "Bring in transferred fly?",
        detail: this.#cloudWanted ? "Learned memory travels with the fly." : "Replacing the first fly overwrites its saved state.",
        icon: "home-fly",
        canGoBack: true,
        actions: [
          action("transfer-apply", this.#cloudWanted ? "Add to iCloud" : "Replace first fly", "check"),
          ...(!this.#cloudWanted ? [action("transfer-add", "Add to empty slot", "plus")] : []),
        ],
      };
      const ready = Boolean(this.#transferCode);
      return {
        title: ready ? "Transfer code ready" : "Fly Transfer",
        detail: this.#transferStatus || (ready ? "Open the code or file on the other screen." : "Move a fly and its learned memory between screens."),
        icon: "share",
        canGoBack: true,
        actions: [
          ...(ready ? [action("transfer-copy", "Copy code", "share"), action("transfer-file", "Export file", "save")]
            : !blocked ? [action("transfer-make", this.#transferBusy ? "Preparing code…" : "Export followed fly", "share")] : []),
          action("transfer-paste", "Paste code", "pencil"),
          action("transfer-read", "Import file", "save"),
        ],
      };
    }
    if (blocked) {
      const state = this.cloudStatus;
      const away = state === "away";
      const where = this.#handoff?.where;
      const title = away ? (where ? `Your fly is on the ${where}` : "Your fly is on another device")
        : state === "unsupported" ? "Update Flies" : state === "offline" ? "Waiting for iCloud" : "Open your iCloud flies";
      const detail = away ? "Your fly lives on one screen at a time."
        : state === "unsupported" ? "This save needs a newer version." : state === "choice" ? "Local flies stay on this device." : "";
      const label = state === "choice" ? "Use iCloud flies" : state === "account" ? "Use this iCloud account" : away ? "Bring back" : "Try iCloud again";
      return { title, detail, icon: away ? "home-fly" : "save", canGoBack: false, actions: [
        ...(state !== "unsupported" ? [action("icloud-open", label, away ? "back" : "save")] : []),
        local, ...(this.canTransfer ? [transfer] : []),
      ] };
    }
    const other = this.#handoff?.companionAway;
    const warning = this.#cloudIssue === "quota" ? "iCloud storage full"
      : this.#cloudIssue === "storage" ? "Save storage full"
      : this.#cloudIssue === "service" ? "iCloud unavailable" : "";
    return {
      title: saveStore.native ? "iCloud & Transfer" : "Fly Transfer",
      detail: this.#cloudWanted ? warning || (other ? `A companion is on the ${other}.` : "Your flies are saved in iCloud.")
        : "Your flies are saved on this device.",
      icon: saveStore.native ? "save" : "share",
      canGoBack: true,
      actions: [
        ...(other ? [action("icloud-companion", "Bring fly back", "home-fly")] : []),
        ...(this.#cloudWanted && warning ? [action("icloud-retry", "Retry sync", "save")] : []),
        ...(saveStore.native ? [this.#cloudWanted ? local : action("icloud-open", "Use iCloud", "save")] : []),
        ...(this.canTransfer ? [transfer] : []),
      ],
    };
  }

  syncAction(id: string) {
    if (id === this.#transferTap) return true;
    switch (id) {
      case "icloud-retry":
        void saveStore.request({ op: "retry" }).then(() => saveStore.refresh()).catch(() => {});
        return true;
      case "icloud-companion":
        this.#handoff?.bringCompanionBack();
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
        this.#transferPending = null;
        this.#transferStatus = "";
        this.#transferCode = "";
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
      case "transfer-add":
      case "transfer-apply":
        void this.#importFly(id === "transfer-add");
        break;
      default:
        return false;
    }
    this.#syncChanged();
    return true;
  }

  async #useICloud() {
    try { saveStore.legacy?.setItem("flies.icloud", "1"); } catch { return; }
    const fromLocal = !this.#cloudWanted;
    if (fromLocal) this.#keepFlies();
    this.#cloudWanted = true;
    const opened = await saveStore.refresh();
    const previous = savedReplica(saveStore.legacy);
    if (!this.#cloudWanted || !opened.enabled || !saveStore.bind(opened.replica)) return;
    if (previous && previous !== opened.replica) {
      this.#legacyAllowed = false;
      this.#legacyImported = false;
    }
    if (this.#handoff?.state === "account") {
      this.#handoff = null;
      this.#appliedEpoch = null;
    }
    this.#reopenProgress();
    this.#openHandoff();
  }

  #useLocal() {
    if (!this.#cloudWanted) return;
    this.#keepFlies();
    const releasing = this.#handoff?.sleep();
    this.#handoff = null;
    this.#cloudWanted = false;
    this.remembered.sync = undefined;
    this.#appliedEpoch = null;
    this.#legacyImported = false;
    try { saveStore.legacy?.setItem("flies.icloud", "0"); } catch { /* Local settings may be unavailable. */ }
    void saveStore.deactivateAfter(releasing).catch(() => {});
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
    this.#progress = new SaveProgress(saveStore);
    Object.assign(this.settings, this.#progress.settings());
    this.applySettings(false);
    this.#progressChanges();
  }

  #finishTransferTyping() {
    if (!this.#transferPanel || !this.typing) return;
    if (this.typing.active === "transfer-code") return;
    if (this.typing.take() === "done") void this.#readTransfer(decodeTransfer(this.typing.value));
  }

  async #readTransfer(candidate: Promise<Transfer>) {
    try {
      this.#transferPending = await candidate;
      this.#transferStatus = "";
    } catch {
      this.#transferStatus = "Cannot read this transfer";
    }
    this.#syncChanged();
  }

  #chooseTransferFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".flies,text/plain";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) void this.#readTransfer(readTransferFile(file));
    };
    input.click();
  }

  async #exportFly() {
    const fly = this.remembered.get(this.#followed.slot);
    if (!fly || this.#cloudBlocked || this.#transferBusy) return;
    this.#transferBusy = true;
    this.#keepFlies();
    try {
      this.#transferCode = await encodeTransfer({ fly: { ...flyPayload(fly), at: this.#handoff?.time() ?? fly.at } });
      this.#transferStatus = "";
    } catch {
      this.#transferStatus = "Cannot export this fly";
    } finally {
      this.#transferBusy = false;
      this.#syncChanged();
    }
  }

  async #copyTransfer() {
    try {
      await navigator.clipboard.writeText(this.#transferCode);
      this.#transferStatus = "Code copied";
    } catch {
      this.#transferStatus = "Use Export file";
    }
    this.#syncChanged();
  }

  #downloadTransfer() {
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

  async #importFly(add: boolean) {
    const transfer = this.#transferPending;
    if (!transfer || this.#transferBusy) return;
    this.#transferBusy = true;
    try {
      if (this.#cloudWanted) {
        if (!this.#handoff || !await this.#handoff.importFly(transfer.fly)) throw Error("No free iCloud slot");
      } else {
        const store = saveStore.legacy;
        if (!store) throw Error("No local storage");
        let slot = 0;
        if (add) {
          for (slot = 1; slot < this.maxFlies && store.getItem(flySlotKey(slot)); slot++) { /* Find a vacant slot. */ }
          if (slot >= this.maxFlies) throw Error("No free slot");
        }
        for (let i = 0; i < 4; i++) {
          if (i !== slot && read(store, flySlotKey(i))?.id === transfer.fly.id) throw Error("Fly already exists");
        }
        await saveStore.writeLocal([
          { key: flySlotKey(slot), value: JSON.stringify(transfer.fly) },
        ]);
        if (slot) {
          this.settings.flies = Math.max(this.settings.flies, slot + 1);
          this.#progress.saveSettings(this.settings);
        }
        this.#restoreFlyProfile();
      }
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

  #follow(slot: number) {
    if (!this.#roster.some((c) => c.slot === slot && c.life.brain.status === "running")) return;
    this.settings.followedFly = slot;
    if (slot !== 0) this.#learn("company");
    this.#progress.saveSettings(this.settings);
    this.#companyChanged();
  }

  get placesAvailable() {
    return !this.online && !this.visiting && !this.#cloudBlocked && !this.#moving;
  }

  travelTo(place: PlaceId) {
    if (!this.placesAvailable) return;
    this.#soloDestination = place === this.settings.place ? null : place;
    this.play();
    this.#settlePlace();
  }

  makeHome(place: PlaceId) {
    if (!this.placesAvailable || place === this.settings.place) return;
    this.#soloDestination = this.#here === place ? null : this.#here;
    this.settings.place = place;
    this.#progress.saveSettings(this.settings);
  }

  open(screen: ScreenId) {
    this.nav.push(screen);
    this.#entered();
  }

  /**
   * Back up a level: from Play to Home, from what Home opened back to Home,
   * and from Home to Play (on the Apple TV, Back at Home leaves for the
   * system before it gets here, as tvOS expects).
   */
  back() {
    if (this.#transferPanel) { this.syncAction("transfer-close"); return; }
    if (this.nav.current === "sync" && this.#cloudBlocked) return;
    if (this.ring.isOpen) this.ring.close();
    else if (this.nav.current === "play") this.#toHome();
    else {
      const left = this.nav.current;
      if (this.nav.pop()) this.#entered(left);
      else this.play();
    }
  }

  play() {
    if (this.#cloudBlocked || this.#transferPanel) return;
    this.nav.reset("home");
    this.nav.push("play");
    this.#entered();
  }

  watch() {
    if (this.#cloudBlocked) return;
    this.play();
    this.#startWallpaper();
  }

  /** iCloud and a transfer, over Home. */
  #toSync() {
    this.ring.close();
    this.nav.reset("home");
    this.nav.push("sync");
    this.#entered();
  }

  /** Home, from Play. */
  #toHome() {
    this.ring.close();
    this.nav.reset("home");
    this.#entered();
  }

  applySettings(save = true) {
    const s = this.settings;
    this.haptics.enabled = s.rumble;
    // The player chose a picture: take it at its word until the device shows it can't keep up.
    if (save && this.quality && (s.pixels !== this.#chosen.pixels || s.eyes !== this.#chosen.eyes)) this.quality.reset();
    this.#chosen.pixels = s.pixels;
    this.#chosen.eyes = s.eyes;
    this.#applyPicture();
    this.director.wallpaperStyle = s.wallpaperCamera;
    if (this.outside.enabled !== s.realWeather) {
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
    this.stage.setPixels(pixels, limit?.antialias ?? true);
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
    this.online?.away(this.#playerNow());
    for (const c of this.#roster) this.#tallies.get(c.life)?.save();
    this.#keepFlies();
    void this.#handoff?.sleep();
  }

  /** Saves each fly as it is now. */
  #keepFlies() {
    const now = Date.now();
    for (const c of this.#roster) this.remembered.save(c.slot, c.life, this.#here, now);
  }

  /** The page is back after `awayMs`: everything carries on from where it was, under the sky of the hour it is now. */
  wake(awayMs: number) {
    this.#lastNow = -1;
    // Its body lives the time out as it would have (fly-record.ts), from the hour its clock stopped at; the clock is put right on the next frame.
    const sun = this.outside.sunTimes ?? SUMMER;
    if (this.#cloudWanted) {
      this.#handoff?.wake();
      void saveStore.refresh();
    } else {
      for (const { life } of this.#roster) liveAway(life, awayMs / 1000, life.rhythm?.hours ?? 0, sun);
    }
    this.#clockAt = 0;
    this.online?.wake();
    if (this.online) this.#followLight(awayMs > AWAY_SETTLE_MS);
    else if (awayMs > AWAY_SETTLE_MS) {
      const now = new Date();
      if (this.hands.timeOfDay === "clock") this.stage.light.follow(clockHours(now), true);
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
    const place = this.#soloDestination ?? this.settings.place;
    if (!this.online && this.settings.visit < 0 && !this.wallpaper && place !== this.#here) this.moveTo(place);
  }

  /** Carries the fly to another place: the world fades out, the place is built behind the veil, and fades in. */
  moveTo(id: PlaceId, table = false) {
    // At a table, only the table moves the fly.
    if (id === this.#here || this.#moving?.to === id || (this.online && !table)) return;
    // From however dark the veil already is.
    this.#moving = { to: id, t: this.stage.veil * VEIL_OUT, arrived: false };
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
    }
  }

  #arrive(id: PlaceId) {
    const scene = SCENES[id];
    this.#here = id;
    this.tour.arrived();
    this.stage.load(scene);
    this.life.move(scene.place);
    for (const [i, c] of this.#otherLocals.entries()) {
      const [x, z, yaw, y] = companionSpot(this.life.world, i);
      c.life.setDown(x, z, yaw, y);
    }
    this.prints.clear();
    this.hands.clear();
    this.finger.clear();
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
    this.bubbles.enabled = scene.bubbles;
    this.fireflies.enabled = scene.fireflies;
    this.hands.surface = placeInfo(scene.id).surface;
    this.hands.choosePlace(scene.id);
    this.overlay.dirty = true;
  }

  #entered(from?: ScreenId) {
    const current = this.nav.current;
    if (current !== "online" && !this.#transferPanel) this.typing?.end();
    for (const screen of Object.values(this.screens)) if (screen instanceof KitScreen && screen.id !== current) screen.hide();
    if (current === "places") {
      this.#placesScreen ??= new PlacesScreen(this.uiKit, this, loadPostcard);
      this.#placesScreen.enter();
    } else if (this.#placesScreen) {
      this.#placesScreen.dispose();
      this.#placesScreen = null;
    }
    if (current !== "play" && current !== "places") {
      const screen = this.screens[current];
      if (screen instanceof KitScreen) {
        if (screen === this.screens.home) this.screens.home.pointing(this.shape.coarse || this.devices.current === "touch");
        screen.show();
        screen.surface.showFocus(!this.devices.pointing);
      }
      if (current === "home" && from && from !== "play" && from !== "home") this.screens.home.returnFrom(from);
      else screen.enter();
    }

    this.#syncCamera();
    this.#grip = this.#grip && { kind: "spent" };
    this.#controls.spend();
    this.director.held = false;
    this.overlay.dirty = true;
    this.menuChanged();
  }

  #syncCamera() {
    const current = this.nav.current;
    const framed = this.#loading || (current !== "play" && this.nav.stack.includes("home"));
    this.director.title = framed;
    if (framed || this.wallpaper) {
      if (!this.director.wallpaper) this.director.startWallpaper(!this.#loading);
    } else {
      this.director.stopWallpaper();
      const view = this.hands.view;
      // The eye view and Why? leave the player's orbit in place behind the card.
      if (view !== "eyes" && view !== "why") this.director.setView(view === "inside" ? "close" : view);
    }
  }

  #startWallpaper() {
    if (this.wallpaper) return;
    this.wallpaper = true;
    this.#hint.hide();
    this.hands.release();
    this.#controls.reset();
    this.director.startWallpaper();
    this.director.title = false;
  }

  #stopWallpaper() {
    this.wallpaper = false;
    this.#syncCamera();
    // Gone round the places while watched: home for play.
    this.#settlePlace();
  }

  frame(dt: number, now: number) {
    const started = performance.now();
    if (saveStore.native) saveStore.flushEvents();
    if (this.#cloudWanted) this.#cloudFrame();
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
      this.#syncCamera();
      this.menuChanged();
    }

    this.#input(dt);
    if (living) this.#launch(dt);
    else {
      this.#waking.show(false, -1);
      this.#waking.update(dt);
    }
    this.#transferTap = "";
    this.#move(dt);
    this.#table(dt);
    if (living) this.#flock();
    if (living) this.#autoJoin(dt);
    this.#browse(dt);
    this.#drawOthers(dt);
    // Going round the places in the screensaver, it moves on during a long one (at home: a room's place is the room's).
    if (!this.#moving) {
      const next = this.tour.next(dt, this.#here, this.wallpaper, !this.online && this.settings.visit < 0, this.settings.wallpaperPlaces === "turns");
      if (next) this.moveTo(next);
    }

    const { life } = this;
    const playing = this.nav.current === "play" && !this.wallpaper;
    this.#copyEye();
    const holding = remote.held.has("select") || (this.#controls.holding && this.#aim.onWorld);
    this.hands.update(dt, { use: false, holding: playing && holding, eye: this.#eye }, life.body, life.pantry);
    this.#moveFinger(dt, playing);
    if (living) {
      this.#live(dt);
      this.#feel();
      this.eyes.beforeStep();
      life.step(dt, now);
      this.#record(dt);
      this.#liveCompany(dt, now);
      const at = Date.now();
      for (const c of this.#roster) this.#tallies.get(c.life)?.update(c.life, at, dt);
      if (this.remembered.due(dt)) this.#keepFlies();
      this.#reactions();
      this.#paddle(dt);
    }
    const hands = this.hands;
    this.haptics.held(playing && hands.current.id === "feather" ? Math.max(hands.stroke, this.#companyStroke) : 0, hands.blowing ? (hands.variant.id === "strong" ? 1 : 0.55) : 0, dt);
    this.meter.update(life.brain, now);
    if (this.quality) {
      // Loading and the building of a place aren't this device's everyday pace.
      const steady = !this.#loading && !this.#moving && this.#lastNow >= 0;
      this.quality.frame(steady ? now - this.#lastNow : 0, steady && life.brain.status === "running" ? this.meter.speed : -1);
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
    this.glow.update(life.brain.regionRates, dt, rates);
    if (living) {
      this.fly.update(life.body, life.intent, life.eating, life.hunger.fullness, dt, life.songSide, life.activity === "sleeping");
      this.prints.update(this.fly.model, life.body.onFeet, this.fly.pose.groom > 0.02, life.world, life.pantry, this.time);
    }
    this.online?.send(this.#playerNow());
    const eyes = this.#showEyes();
    const replaying = this.#showWhy();
    const inside = playing && this.hands.current.id === "view" && this.hands.view === "inside";
    this.#frameRoom(eyes, replaying);
    if (this.#establishing && (this.wallpaper || (!this.#moving && this.time >= this.#establishedAt - ESTABLISH + ESTABLISH_WIDE))) {
      director.endWhole();
      this.#establishing = false;
    }
    director.update(life.body, dt, inside);
    this.#xray(dt, inside);
    if (this.time > this.#clockAt) this.#followLight();
    stage.update(this.time, dt, director.camera);
    this.#clouds();
    // Fireflies shelter from the rain.
    this.fireflies.update(this.time, stage.light.stars * (1 - stage.weather.rain), director.camera);
    this.#air.set(this.hands.air.x + this.#felt.air.x, this.hands.air.y + this.#felt.air.y, this.hands.air.z + this.#felt.air.z);
    this.bubbles.rain = stage.weather.rain;
    const middle = this.#middle.set(life.body.position.x, life.body.position.y + 0.75, life.body.position.z);
    this.bubbles.lightBy(stage.light);
    const company = this.#otherLocals;
    for (let i = 0; i < company.length; i++) {
      const p = company[i].life.body.position;
      this.#middles[i].set(p.x, p.y + 0.75, p.z);
    }
    this.bubbles.update(this.time, dt, director.camera, stage.light.sunDirection, this.#air, middle, this.#middles);
    if (this.hands.ball.active) this.bubbles.popNear(this.hands.ball.position, BALL_RADIUS);
    if (this.wallpaper || this.#travelBeat || eyes || replaying) this.handsView.opacity = 0;
    else this.handsView.opacity += ((playing ? 1 : 0) - this.handsView.opacity) * Math.min(1, dt * 5);
    this.handsView.update(this.hands, life.pantry, director.camera, this.time, dt, this.#floorAt);
    this.fingerView.update(this.finger, this.#floorAt);

    this.#overlay(dt);
    this.#interface(dt);
    this.#teach();
    this.#hint.update(dt);
    this.cards?.update(dt, this.time);

    // With the graphics context lost there is nothing to draw into: the fly lives on, unseen, until it is back.
    if (!this.glLost) {
      stage.beginFrame();
      const camera = director.camera;
      stage.render(camera, dt);
      this.touchLoupe?.update(stage.renderer, this.shape, this.#aim.x, this.#aim.y, this.devices.current === "touch" && this.#controls.holding && this.#aim.onWorld && playing);
      const full = eyes || replaying || inside || this.ring.isOpen;
      const screen = this.#loading || this.#travelBeat ? "loading" : this.nav.current;
      const settings = this.settings;
      const eyesWanted = insetWanted(settings.eyesInset, screen, this.wallpaper, full, this.eyes.detail === "off" || brain.status !== "running");
      const nervesNow = nervesWanted(settings.nerves, screen, this.wallpaper, full);
      const statsNow = statsWanted(settings.statsPanel, screen, this.wallpaper, full);
      this.#layCorners();
      const anyCorner = eyesWanted === "show" || nervesNow === "show" || statsNow === "show";
      this.corners.update(dt, anyCorner, this.wallpaper, director.shotChanges);
      const subject = anyCorner && this.wallpaper ? this.#flyOnScreen : undefined;
      if (subject) this.#projectFly(director.camera);
      // What it sees takes the corner itself; its nervous system is next to it, or there when it isn't; the stats across from them, or under them. None comes in where another still shows.
      const opacity = OVERLAY_OPACITIES[settings.overlayOpacity];
      const pictures = this.#pictures;
      const slot = nervesSlot(eyesWanted);
      const statsAt = statsSlot(this.statsPanel.layoutNow, eyesWanted, nervesNow);
      this.inset.update(dt, waitFor(eyesWanted, this.corners, 0, this.inset, pictures, subject), this.corners, opacity);
      this.nerves.update(dt, waitFor(nervesNow, this.corners, slot, this.nerves, pictures, subject), this.corners, slot, opacity);
      const stats = this.#statsState;

      stats.spikes = this.meter.spikesPerSecond;
      stats.active = this.meter.active;
      stats.speed = this.meter.speed;
      stats.head = this.meter.head;
      stats.day = this.tally.day;
      stats.brain = life.brain.state;
      this.statsPanel.update(dt, waitFor(statsNow, this.corners, statsAt, this.statsPanel, pictures, subject), this.corners, statsAt, opacity, stats);
      this.why.update(dt, replaying);
      if (living) this.eyes.render(dt, eyes, this.hands.ball.active || this.finger.urgent(life.body.position), this.inset.watching);
      this.ui.update(dt);
      this.#uiRenderer.prepare(stage.renderer, this.time);
      stage.beginUi();
      stage.renderer.render(this.overlay.scene, this.overlay.camera);
      if (!this.#ready) {
        // The TV's splash can give way once both the world and its loading panel are drawn.
        this.canvas.dataset.ready = "true";
        this.#ready = true;
      }
      stage.measure();
    }
    remote.endFrame();
    this.#inputs.pointers?.endFrame();
    this.#inputs.keyboard?.endFrame();
    this.hands.clearEvents();
    (window as unknown as Record<string, unknown>)[AT_ROOT_PROPERTY] = this.#loading || this.nav.atRoot;
    this.frameMs = performance.now() - started;
    this.frameMsAverage += (this.frameMs - this.frameMsAverage) * 0.05;
    if (now - this.#datasetAt > 200) {
      this.#datasetAt = now;
      this.#publish();
      this.menuChanged();
    }
  }

  /** How far the fly is drawn as glass with its nervous system showing, for the next frame. */
  #xray(dt: number, inside: boolean) {
    const screen = this.#loading ? "loading" : this.nav.current;
    const rows = worldSize(this.display.frame, this.stage.pixels).height;
    const pixels = pixelsLong(this.director.camera, this.fly.root.position, FLY_LENGTH, rows);
    this.xray.update(dt, xrayWanted(this.settings.xray, screen, this.wallpaper, inside), pixels);
    this.fly.model.nerves.xray = this.xray.amount;
  }

  /** What the followed fly's brain was told and answered this frame, kept for Why?. */
  #record(dt: number) {
    const { life } = this;
    const r = this.#recorded;
    r.regionRates = life.brain.regionRates;
    r.state = life.brain.state;
    r.sensed = life.sensed;
    r.intent = life.intent;
    r.onFeet = life.body.onFeet;
    r.jumped = life.body.events.jumped;
    this.recorder.record(dt, r);
  }

  /** The player is watching its last seconds played back. */
  #showWhy() {
    return this.hands.current.id === "view" && this.hands.view === "why" && this.nav.current === "play" && !this.wallpaper && !this.#loading && !this.#travelBeat;
  }

  /** The player is looking through the fly's eyes. */
  #showEyes() {
    return this.hands.current.id === "view" && this.hands.view === "eyes" && this.nav.current === "play" && !this.wallpaper && !this.#travelBeat;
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
    around.quiet = this.wallpaper || (performance.now() - this.remote.lastInputAt) / 1000 > QUIET_AFTER;
    around.pantry = this.life.pantry;
    around.shared = this.online?.joined ? this.online.shared : null;
    live.call(this.stage.set, dt, around);
  }

  /**
   * Every fly but the followed one drawn where it is now, and every fly this
   * device lives put in the others' way: before any of them lives its frame.
   */
  #drawOthers(dt: number) {
    const camera = this.director.camera;
    const pixels = this.shape.height * camera.zoom / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const body = this.life.body;
    this.others.update(this.online?.now ?? 0, dt, camera.position, pixels, body);
    this.others.crowd(this.life.crowd, body, body);
    const company = this.#otherLocals;
    for (let i = 0; i < company.length; i++) this.others.crowd(company[i].life.crowd, company[i].life.body, body);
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
      // Where each touches it: the feather (this player's, or another's at a table), the fingertip, a bubble that burst on it, the place's raindrops.
      const contacts = stimuli.contacts;
      contacts.clear();
      contacts.addAll(felt.contacts);
      hands.touch(life.body, contacts);
      this.finger.touch(life.body, contacts);
      this.bubbles.touch(i + 1, contacts);
      if (online) {
        online.reach(life.body, air);
        online.touch(life.body, contacts);
      }
      wind.x = air.x;
      wind.y = air.y;
      wind.z = air.z;
      stimuli.wind = wind;
      this.#carriedAir(life.body, air);
      stimuli.air = air;
      // What could loom is wherever it is: the same balls, bubbles and visitors as the followed fly's, and what the place says of this one.
      stimuli.looming.length = 0;
      stimuli.looming.push(hands.looming[0], this.finger.looming);
      if (this.bubbles.enabled) pushAll(stimuli.looming, this.bubbles.looming);
      pushAll(stimuli.looming, felt.looming);
      if (online) pushAll(stimuli.looming, online.looming);
      life.step(dt, now);
    }
    for (const c of this.#roster) poseCompanyFly(c);
  }

  /** What the hands and the world do to the fly this frame, for its senses. */
  #feel() {
    const { stimuli } = this.life;
    const hands = this.hands;
    const felt = this.#felt;
    const online = this.online;
    // Where each touches it: the feather (this player's, or another's at a table), the fingertip, a bubble that burst on it last frame, the place's raindrops.
    const contacts = stimuli.contacts;
    contacts.clear();
    contacts.addAll(felt.contacts);
    hands.touch(this.life.body, contacts);
    this.finger.touch(this.life.body, contacts);
    this.bubbles.touch(0, contacts);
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
    this.#carriedAir(this.life.body, air);
    stimuli.air = air;
    // Things that could loom: the balls, the fingertip, the bubbles, and whatever comes by.
    stimuli.looming.length = 0;
    stimuli.looming.push(hands.looming[0], this.finger.looming);
    if (this.bubbles.enabled) for (const b of this.bubbles.looming) stimuli.looming.push(b);
    for (const l of felt.looming) stimuli.looming.push(l);
    if (online) for (const l of online.looming) stimuli.looming.push(l);
  }

  /**
   * The fingertip's frame, before the flies live theirs: in hand while it is
   * the tool in play; it goes where the hand is, and carries whichever of
   * this device's flies stand on it.
   */
  #moveFinger(dt: number, playing: boolean) {
    const bodies = this.#bodies;
    bodies.length = 0;
    bodies.push(this.life.body);
    for (const c of this.#otherLocals) bodies.push(c.life.body);
    this.finger.update(dt, playing && this.hands.current.id === "finger" && !this.#moving, this.hands.pointer, this.life.body.position, bodies);
  }

  /** A fly the finger carries moves through the air at the finger's speed: the air moves past it the other way. */
  #carriedAir(body: FlyBody, air: Vec3) {
    const finger = this.finger;
    if (!finger.carries(body)) return;
    air.x -= finger.velocity.x;
    air.y -= finger.velocity.y;
    air.z -= finger.velocity.z;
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
    if (time === "clock") this.stage.light.follow(outside.lightHours(clockHours(now)), settle);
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

  #canWatch() {
    const current = this.nav.current;
    return (current === "play" || current === "home") &&
      !this.#cloudBlocked && !this.#transferPanel && !this.#loading &&
      !this.ring.isOpen && !this.life.eating;
  }

  #input(dt: number) {
    const { remote, devices } = this;
    const { pointers, keyboard, pads } = this.#inputs;
    const nowMs = performance.now();
    pads?.poll(dt, nowMs, this.nav.current !== "play" || this.#loading);
    // A press, a finger on the remote, a tap or a click, a key, a pad, a mouse moved as if meant: not a nudge of the desk.
    const pressed = remote.presses.length > 0 || remote.touch.touching || devices.at > this.#seenInput;
    this.#seenInput = devices.at;
    const idle = (nowMs - Math.max(remote.lastInputAt, devices.at)) / 1000;
    const after = this.settings.wallpaperAfter;
    const current = this.nav.current;

    // Once the veil lifts, let an explicit action take over the shot.
    if (current === "play" && !this.#moving && this.#travelBeat &&
      (remote.presses.length || keyboard?.actions.length || pointers?.gestures.some((g) => g.type === "down"))) {
      this.#establishedAt = this.time;
      if (this.#establishing) {
        this.director.endWhole();
        this.#establishing = false;
      }
    }

    if (this.wallpaper) {
      if (pressed) {
        // Any press brings the controls back, and does nothing else: a finger or a button already down is spent until it lifts.
        this.#stopWallpaper();
        remote.presses.length = 0;
        remote.dx = 0;
        remote.dy = 0;
        if (keyboard) keyboard.actions.length = 0;
        if (pointers) {
          // In order: a press and its lift can come in the same frame.
          for (const g of pointers.gestures) {
            if (g.type === "down") this.#grip = { kind: "spent" };
            else if (g.type === "up" || g.type === "cancel") this.#grip = null;
          }
          pointers.gestures.length = 0;
        }
      }
    } else if (after > 0 && idle > after && this.#canWatch() && !pressed &&
      !this.#grip && !this.#controls.pressed && !this.director.held && !keyboard?.holding) {
      if (current === "home") this.play();
      this.#startWallpaper();
    }
    this.uiAlpha += ((this.wallpaper ? 0 : 1) - this.uiAlpha) * Math.min(1, dt * (this.wallpaper ? 1.2 : 6));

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
      const screen = this.nav.current;
      if (screen === "play") {
        if (!acceptsPress(press, true)) continue;
        if (this.ring.isOpen) this.ring.press(press.button as KitButton, press.repeat);
        else this.#playPress(press.button, press.repeat);
      } else if (press.button === "playPause" && !press.repeat) {
        // Play/Pause plays, or carries on, from anywhere outside Play, as on any TV.
        this.play();
      } else if (screen === "places") this.#placesScreen?.press(press.button, press.repeat);
      else this.screens[screen].press(press.button, press.repeat);
    }
    this.#stepCompanionShortcut(dt);
    const paging = this.nav.current === "places" ? this.#placesScreen : null;
    if (paging && remote.touch.touching) {
      this.#pageSwipe += remote.dx;
      this.#pageSwipeY += remote.dy;
      if (!this.#pageSwiped && Math.abs(this.#pageSwipe) > 0.4 && Math.abs(this.#pageSwipe) > Math.abs(this.#pageSwipeY)) {
        this.#pageSwiped = true;
        paging.swipe(this.#pageSwipe);
      }
    } else {
      this.#pageSwipe = this.#pageSwipeY = 0;
      this.#pageSwiped = false;
    }
    const playing = this.nav.current === "play" && !this.wallpaper;
    if (keyboard && playing) {
      for (const action of keyboard.actions) {
        if (action.kind !== "slot") this.#home();
        else this.#takeSlot(action.index);
      }
    }
    if (playing && (remote.dx !== 0 || remote.dy !== 0)) {
      // The Ring open, a swipe or the stick points at a slot. A way of looking in hand, the hand has nothing to do, so a swipe turns the camera, as a drag does.
      if (this.ring.isOpen) this.ring.aim(remote.dx, remote.dy);
      else if (this.hands.current.id === "view") this.#turnCamera(-remote.dx * SWIPE_ROUND, -remote.dy * SWIPE_UP);
      else this.#movePointer(remote.dx, remote.dy);
    }
    if (playing) this.#steer(dt);
    if (pointers) {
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
    if (turning && this.#showWhy()) this.why.scrub((round * dt) / DRAG_ROUND);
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
    if (this.#showWhy()) this.why.scrub(-yaw / DRAG_ROUND);
    else if (!this.#showEyes()) this.director.turnBy(yaw, pitch);
  }

  /** The camera brought in or taken out by hand; the View tool shows the view it is nearest. */
  #zoomCamera(factor: number) {
    if (this.#showEyes()) return;
    this.director.zoomBy(factor);
    this.#viewFollows();
  }

  /** The View tool names the view the camera is at or nearest, as the hand moves it (not through the fly's eyes or inside it, which it stays on). */
  #viewFollows() {
    const view = this.director.view;
    const hands = this.hands;
    if (hands.view === view || hands.view === "eyes" || !(VIEWS as readonly string[]).includes(hands.view)) return;
    this.#keepFraming(view);
  }

  #keepFraming(view: View) {
    this.hands.chooseView(view);
    this.#shelf.view = { kind: view, at: Date.now() };
    saveShelf(this.#shelf, saveStore.legacy);
  }

  /** The camera back to Follow's distance and pitch, at the same yaw. */
  #home() {
    if (this.#showEyes()) return;
    this.director.home();
    this.#viewFollows();
  }

  /** The kinds the slot in hand offers: worked out again only when the slot changes. */
  #offer() {
    if (this.#slot === this.#kindsSlot) return;
    this.#kindsSlot = this.#slot;
    this.#kinds = kindsOf(SLOTS[this.#slot]);
    this.#kindItems = this.#kinds.map((k) => ({ id: `${k.tool}:${k.variant}`, icon: k.icon, label: k.label }));
  }

  /** Which of the slot's kinds is in hand, or -1. */
  get #heldKind(): number {
    const hands = this.hands;
    return this.#kinds.findIndex((k) => k.tool === hands.tool && k.variant === hands.variants[k.tool]);
  }

  get homeBadge() {
    this.#syncBadge();
    return this.#badge;
  }

  /** Takes a slot of the Ring into the hand (the Ring, or a number key), with the kind it last held. */
  #takeSlot(slot: number) {
    if (slot < 0 || slot >= SLOTS.length) return;
    this.#slot = slot;
    this.#offer();
    const held = this.#slotHeld[slot];
    let i = this.#kinds.findIndex((k) => k.tool === held.tool && k.variant === held.variant);
    // Never held yet: the kind its tool last had, as the hand kept it.
    if (i < 0) i = Math.max(0, this.#kinds.findIndex((k) => k.variant === this.hands.variants[k.tool]));
    this.#holdKind(i);
  }

  /** Holds the slot's `index`th kind: the In-hand strip, Left and Right, a key. */
  #holdKind(index: number) {
    const kind = this.#kinds[index];
    if (!kind) return;
    const hands = this.hands;
    const id = TOOLS[kind.tool].id;
    if (hands.variants[kind.tool] !== kind.variant && hands.fixed.has(id)) {
      this.#refuse();
      return;
    }
    const wasWhy = hands.current.id === "view" && hands.view === "why";
    hands.chooseTool(kind.tool);
    this.#slotHeld[this.#slot] = { tool: kind.tool, variant: kind.variant };
    if (hands.variants[kind.tool] !== kind.variant) {
      hands.variants[kind.tool] = kind.variant;
      hands.events.variantChanged = true;
      this.#variantChanged();
    } else if (id === "view") {
      if (!wasWhy && hands.view === "why") this.why.open(this.recorder);
      this.#syncCamera();
    }
    this.#shown = -2;
  }

  /** The kind before or after the one in hand, round and round. */
  #stepKind(dir: -1 | 1) {
    const n = this.#kinds.length;
    if (n <= 1) {
      this.#refuse();
      return;
    }
    this.#holdKind((Math.max(0, this.#heldKind) + dir + n) % n);
  }

  /** The Sky's weather, round and round. */
  #stepWeather() {
    if (this.hands.current.id === "sky" && this.hands.stepVariant(1, true, 1)) {
      this.#variantChanged(1);
      this.#shown = -2;
    } else this.#refuse();
  }

  /** Down cycles the framings, returning to Follow from a lens. */
  #nextFraming() {
    const hands = this.hands;
    const at = (FRAMINGS as readonly string[]).indexOf(hands.view);
    const view = at < 0 ? "follow" : FRAMINGS[(at + 1) % FRAMINGS.length];
    this.#chooseFraming(view);
  }

  #chooseFraming(view: View) {
    this.#keepFraming(view);
    this.#syncCamera();
  }

  /** Opens the Ring round the hand (or, for a pointer, over what's in hand), on the slot in hand. */
  #openRing(pointer: boolean) {
    let x: number, y: number;
    // For a pointer, above what's in hand, in reach of the thumb that opened it.
    if (pointer) {
      [x, y] = this.hud.inHandCentre;
      y -= RING_ABOVE;
    }
    else {
      const p = this.hands.pointer;
      const ndc = this.#ndc.set(p.x, p.y, p.z).project(this.director.camera);
      const { width, height } = this.shape.design;
      x = (ndc.x * 0.5 + 0.5) * width;
      y = (0.5 - ndc.y * 0.5) * height;
    }
    this.ring.open(x, y, this.#slot, !pointer && !this.devices.pointing);
    this.#controls.spend();
    this.#learn("ring");
  }

  /**
   * The launch, frame by frame: the picture up from black on the cameraman's
   * shot, then Play's camera easing in from it. The brain wakes behind it,
   * the world and the fly in view the whole time.
   */
  #launch(dt: number) {
    const brain = this.#primary.life.brain;
    const awake = brain.status === "running";
    this.#wake(dt, awake);
    if (!this.#moving && this.time < LAUNCH_FADE + 0.1) {
      const k = Math.min(1, this.time / LAUNCH_FADE);
      this.stage.veil = 1 - k * k * (3 - 2 * k);
    }
    if (this.#loading && brain.status !== "failed" && this.time >= LAUNCH_HOLD) this.#enterPlay();
  }

  /** The waking pill while the brain is on its way (longer than a moment), and a note if it couldn't be kept for next time. */
  #wake(dt: number, awake: boolean) {
    const brain = this.#primary.life.brain;
    const arriving = arrival(brain);
    this.#wakingFor = awake || brain.status === "failed" ? 0 : this.#wakingFor + dt;
    const show = this.#wakingFor > WAKING_AFTER && !this.wallpaper && (this.#loading || this.nav.current === "play");
    this.#waking.show(show, arriving?.phase === "download" && arriving.source.total > 0 ? arriving.source.received / arriving.source.total : -1);
    this.#waking.root.opacity = Math.min(this.#waking.root.opacity, this.uiAlpha);
    this.#waking.update(dt);
    if (awake && !this.#keptNoted && arriving?.source.storageFull && !this.#loading) {
      this.#keptNoted = true;
      this.hud.toast.show({ icon: "save", text: STRINGS.launch.notKept });
    }
  }

  /** Into Play from the launch: straight there, or (a locked room's door, from an invite) to what opened while it loaded. */
  #enterPlay() {
    this.#loading = false;
    this.director.launch = null;
    if (this.nav.atRoot) this.play();
    else this.#entered();
    // Asked once the game is up, not over the opening: the first time, the TV asks whether it may know where it is.
    this.outside.begin();
  }

  /**
   * The one hint at a time, a glyph where its action happens, until it has
   * been done, and never with Hints off: following a companion at its dot for a pointer.
   */
  #teach() {
    let icon: IconId | null = null;
    const at = this.#hintAt;
    if (this.settings.hints && !this.#loading && !this.wallpaper && !this.#travelBeat && this.nav.current === "play" && !this.ring.isOpen) {
      if (this.devices.pointing && this.#mates.length > 0 && !this.#learned.company && this.hud.badge.mateAt(0, at)) {
        icon = selectGlyph(this.devices.current);
      }
    }
    this.#hint.show(icon, at[0], at[1]);
  }

  readonly #hintAt: [number, number] = [0, 0];

  /** Uses the tool in hand where the pointer is, as Select does. */
  #useTool() {
    const hands = this.hands;
    if (hands.current.id === "finger") {
      this.finger.use();
      return;
    }
    this.#copyEye();
    hands.update(0, { use: true, holding: true, eye: this.#eye, mirrored: this.life.mirrored }, this.life.body, this.life.pantry);
    if (hands.events.blocked) this.#refuse();
  }

  get playHitOwner() {
    return this.ring.isOpen ? "ring" : "play";
  }

  /** What was drawn under a point on the screen (0 to 1 across and down), if the overlay shows what is current. */
  #hitAt(x: number, y: number): Hit | null {
    const owner = this.#loading ? "loading" : this.nav.current === "play" ? this.playHitOwner : this.nav.current;
    const { width, height } = this.shape.design;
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
    if (this.nav.current !== "play" || this.ring.isOpen) {
      this.#aim.active = false;
      const current = this.nav.current;
      this.#screenGesture(g, current === "play" ? this.ring : current === "places" ? this.#placesScreen : this.screens[current]);
      return;
    }
    if (g.type === "up" && g.tap && this.#showWhy() && !this.#hitAt(g.x, g.y)) {
      const { width, height } = this.shape.design;
      if (this.why.seek(g.x * width, g.y * height)) {
        this.#controls.gesture({ type: "cancel" }, this.#target, this.devices.current === "mouse");
        return;
      }
    }
    this.#controls.gesture(g, this.#target, this.devices.current === "mouse");
  }

  /** What the pointer's gestures act on in play. */
  #playTarget(): PlayTarget {
    return {
      tool: () => toolUse(this.hands.current.id),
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
        const p = this.#point;
        // Gone off it is hovering over nothing.
        p.type = type === "leave" ? "hover" : type;
        p.x = x * width;
        p.y = y * height;
        p.tap = tap;
        p.dx = p.dy = 0;
        p.hit = hit;
        this.hud.surface.point(p);
      },
      // What's in hand takes a swipe along it, through its kinds.
      swipes: (hit) => hit.kind === KIT_HIT && hit.id === this.hud.inHand.id,
      stepKind: (dir) => this.#stepKind(dir),
      turn: (yaw, pitch) => this.#turnCamera(yaw, pitch),
      zoom: (factor) => this.#zoomCamera(factor),
      holdCamera: (held) => {
        this.director.held = held;
      },
      home: () => this.#home(),
      recentresOnWorld: () => true,
    };
  }

  /** A press is over without doing what it was going to: nothing is held any more. */
  #letGo() {
    this.#grip = null;
    this.#controls.reset();
    this.#aim.active = false;
    this.director.held = false;
  }

  /** A pointer on a screen or the Ring: told in design units, with what was drawn under it. A right click is Back, anywhere. */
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
          if (current === "online") this.screens.online.backVisit();
          else if (!(current === "places" && this.#placesScreen?.closeDetail())) this.back();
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
    // The fingertip stays where it was put while the camera follows a fly it carries, or it would carry it on for ever.
    if (!aim.active || this.nav.current !== "play" || this.wallpaper || this.hands.current.id === "finger") return;
    if (aim.moved) {
      aim.moved = false;
      return;
    }
    const hit = this.#cast(aim.x, aim.y);
    if (hit) this.hands.slidePointer(hit.point, hit.normal);
    aim.onWorld = !!hit;
  }

  /** What is under a point on the screen: the fly, or the world, if anything is there. */
  #cast(x: number, y: number): RayHit | null {
    this.#ray.setFromCamera(this.#ndc2.set(x * 2 - 1, 1 - y * 2), this.director.camera);
    const world = this.life.world;
    // The hand is never on the fingertip it holds: under it, on the table.
    const present = world.movingPresent;
    world.movingPresent = false;
    // The fingertip goes where the hand points, not under the fly: under a fly it carries, it would follow the fly it moves.
    const finger = this.hands.current.id === "finger";
    const hit = finger ? world.raycast(this.#ray.ray.origin, this.#ray.ray.direction, this.#hit) : aimAt(world, this.#ray.ray.origin, this.#ray.ray.direction, this.life.body.position, this.#hit);
    world.movingPresent = present;
    return hit;
  }

  /** The system's cursor: none over the table (the hand is the cursor), a hand to grab the air with (it turns the camera), a pointing hand over things to press, else the arrow. */
  #setCursor() {
    let cursor = "default";
    if (this.devices.current === "mouse" && !this.#loading) {
      if (this.wallpaper) cursor = "none";
      else if (this.#controls.turning) cursor = "grabbing";
      else if (this.nav.current === "play") cursor = !this.#aim.active ? "pointer" : this.#aim.onWorld ? "none" : "grab";
    }
    if (cursor === this.#cursor || !this.canvas.style) return;
    this.#cursor = cursor;
    this.canvas.style.cursor = cursor;
  }

  /** The remote in Play. */
  #playPress(button: RemoteButton, repeat: boolean) {
    const hands = this.hands;
    switch (button) {
      case "left":
      case "right":
        this.#stepKind(button === "left" ? -1 : 1);
        break;
      case "up":
      case "down":
        if (repeat) break;
        else if (button === "up") {
          if (this.#hasReadyCompanion()) this.#switchFlyHold = 0;
          else this.#openRing(false);
        } else this.#nextFraming();
        break;
      case "playPause":
        if (!repeat) this.#openRing(false);
        break;
      case "select":
        if (repeat) break;
        // The Sky's click steps the weather. Why? shows its readings on a second page.
        if (hands.current.id === "sky") this.#stepWeather();
        else if (this.#showWhy()) this.why.toggleDetails();
        else if (hands.current.id !== "view") this.#useTool();
        break;
      case "back":
        if (!repeat) this.#toHome();
        break;
    }
  }

  #hasReadyCompanion() {
    for (const fly of this.#roster) {
      if (fly !== this.#followed && fly.life.brain.status === "running") return true;
    }
    return false;
  }

  #stepCompanionShortcut(dt: number) {
    const heldFor = this.#switchFlyHold;
    if (heldFor === null) return;
    if (this.nav.current !== "play" || this.ring.isOpen) {
      this.#switchFlyHold = null;
    } else if (!this.remote.held.has("up")) {
      this.#switchFlyHold = null;
      if (heldFor < SWITCH_FLY_HOLD && this.remote.released.has("up")) this.#openRing(false);
    } else if (heldFor < SWITCH_FLY_HOLD) {
      const elapsed = this.#switchFlyHold = heldFor + dt;
      if (elapsed < SWITCH_FLY_HOLD) return;
      const roster = this.#roster;
      const start = roster.indexOf(this.#followed);
      for (let i = 1; i < roster.length; i++) {
        const next = roster[(start + i) % roster.length];
        if (next.life.brain.status !== "running") continue;
        this.#follow(next.slot);
        return;
      }
    }
  }

  #variantChanged(dial: Dial = 0) {
    const id = this.hands.current.id;
    if (id === "sky") {
      this.#followLight();
      this.online?.chooseWorld(this.hands.timeOfDay, this.hands.weather);
    }
    if (id === "view") {
      this.#syncCamera();
      // Asked: what was kept until now, frozen while it plays.
      if (this.hands.view === "why") this.why.open(this.recorder);
    }
    // A table's light and weather aren't this player's own to come back to; in a room open to everyone they are.
    if (!this.online || this.online.everyone || id !== "sky") this.#remember(dial);
  }

  /** Keeps the kind just chosen on a dial, if it is one a launch comes back to. */
  #remember(dial: Dial) {
    const tool = this.hands.current.id;
    for (const id of Object.keys(KEPT) as DialId[]) {
      if (DIALS[id].tool !== tool || DIALS[id].dial !== dial) continue;
      this.#shelf[id] = { kind: this.hands.kindOf(id), at: Date.now() };
      saveShelf(this.#shelf, saveStore.legacy);
    }
  }

  /** The player has done what a hint shows: once it is learned (settings.ts `practise`) it goes, now and on later launches. */
  #learn(lesson: Lesson) {
    practise(lesson, this.#learned, this.#lessons.practised, saveStore.legacy);
  }

  /** The finger moved on the touch surface: the pointer moves the same way across the screen, staying on the world. */
  #movePointer(dx: number, dy: number) {
    const camera = this.director.camera;
    const p = this.hands.pointer;
    const ndc = this.#ndc.set(p.x, p.y, p.z).project(camera);
    ndc.x = Math.max(-0.97, Math.min(0.97, ndc.x + dx * SWIPE_GAIN));
    ndc.y = Math.max(-0.95, Math.min(0.9, ndc.y + dy * SWIPE_GAIN * 1.2));
    this.#ray.setFromCamera(this.#ndc2.set(ndc.x, ndc.y), camera);
    const world = this.life.world;
    const present = world.movingPresent;
    world.movingPresent = false;
    const hit = world.raycast(this.#ray.ray.origin, this.#ray.ray.direction, this.#hit);
    world.movingPresent = present;
    if (hit) this.hands.movePointer(hit.point, hit.normal);
  }

  #overlay(dt: number) {
    const overlay = this.overlay;
    this.ui.legacy.opacity = this.wallpaper || this.nav.current === "play" && this.#travelBeat ? 0 : this.uiAlpha;
    const current = this.#loading ? "loading" : this.nav.current;
    if (current !== this.#lastScreen) {
      this.#lastScreen = current;
      overlay.dirty = true;
    }
    // The hints and the buttons follow what the player picked up.
    const glyphs = this.glyphs;
    if (glyphs !== this.#glyphsDrawn) {
      this.#glyphsDrawn = glyphs;
      overlay.dirty = true;
    }
    if (current === "loading") {
      // Nothing but the world, unless the brain failed: then why, and Try again.
      const failed = this.brain.status === "failed";
      if (failed !== this.#failureShown) {
        this.#failureShown = failed;
        overlay.dirty = true;
      }
      overlay.redraw(dt, current, this.#drawFailure);
      return;
    }
    // Nothing of it shows: nothing is drawn or uploaded.
    if (this.wallpaper || this.uiAlpha < 0.01 || !this.ui.legacy.visible) return;
    const stats = this.settings.stats;
    if (current === "play") {
      // Play's own things are cards (#interface); the overlay keeps the frame stats and the words in the picture through its eyes.
      const eyes = this.#showEyes();
      if (eyes) {
        const e = this.#eyesInfo;
        e.facets = this.eyes.facets;
        e.standIn = this.eyes.standIn;
        e.off = this.eyes.detail === "off";
      }
      const key = eyes ? `eyes ${this.#eyesInfo.facets} ${this.#eyesInfo.standIn} ${this.#eyesInfo.off}` : "";
      if (key !== this.#playKey || (stats && this.time - this.#playAt > 1 / HUD_SHIMMER_FPS)) {
        this.#playKey = key;
        this.#playAt = this.time;
        overlay.dirty = true;
      }
      overlay.redraw(dt, current, this.#drawPlay);
      return;
    }
    const screen = current === "places" ? this.#placesScreen : this.screens[current];
    if (!screen) return;
    if (screen.update(dt)) overlay.dirty = true;
    overlay.redraw(dt, current, (g, hits) => {
      screen.draw(g, this.time, hits);
      if (stats) drawStats(g, this, this.#hudLayout.statsX, this.#hudLayout.statsY);
    });
  }

  #failureShown = false;
  readonly #drawFailure = (g: CanvasRenderingContext2D, hits: HitMap) => {
    if (this.#failureShown) drawBrainFailure(g, this.brain, this.#loadingLayout, hits);
  };

  // Kept once, rather than allocating a new redraw closure on every frame.
  #drawPlay = (g: CanvasRenderingContext2D) => {
    const L = this.#hudLayout;
    if (this.#playKey) drawEyesLabels(g, this.#eyesInfo, L);
    if (this.settings.stats) drawStats(g, this, L.statsX, L.statsY);
  };

  /**
   * The kit's cards, once a frame before the UI layer moves them: Play's HUD
   * and the Ring, shown only in Play and fading for the screensaver with the
   * rest; and the screens made of cards, which fade in and out themselves.
   */
  #interface(dt: number) {
    const playing = !this.wallpaper && !this.#loading && !this.#travelBeat && this.nav.current === "play";
    const hud = this.hud;
    hud.surface.root.visible = playing;
    hud.opacity = this.uiAlpha;
    hud.shortReplay(this.#showWhy() && replayUsesTop(this.shape));
    if (playing) this.#syncHud();
    hud.behindRing(this.ring.isOpen);
    hud.update(dt, this.#badge);
    if (!playing && this.ring.isOpen) this.ring.close();
    this.ring.update(dt);
    for (const screen of Object.values(this.screens)) if (screen instanceof KitScreen && screen.id !== this.nav.current) screen.update(dt);
  }

  #projectFly(camera: THREE.PerspectiveCamera) {
    const { position, onFeet } = this.life.body;
    const { width, height } = this.shape.design;
    const eye = this.#flyEye.set(position.x, position.y + FLY_LENGTH / 4, position.z).applyMatrix4(camera.matrixWorldInverse);
    const depth = -eye.z;
    const ndc = this.#ndc.copy(eye).applyMatrix4(camera.projectionMatrix);
    const fly = this.#flyOnScreen;
    fly.x = depth > 0 && ndc.z <= 1 ? (ndc.x + 1) * width / 2 : Infinity;
    fly.y = (1 - ndc.y) * height / 2;
    fly.radius = 0;
    if (!Number.isFinite(fly.x)) return;
    // Cover the wings and legs, including the nearer edge when perspective enlarges it.
    const extent = FLY_LENGTH * (onFeet ? 0.64 : 0.88);
    const projection = camera.projectionMatrix.elements;
    const span = Math.max((projection[0] + Math.abs(ndc.x)) * width, (projection[5] + Math.abs(ndc.y)) * height) / 2;
    fly.radius = Math.min(width + height, extent * span / Math.max(0.01, depth - extent));
  }

  /** What the HUD shows, from the fly and the hand as they are this frame: only what changed is told to it. */
  #syncHud() {
    const hud = this.hud;
    const hands = this.hands;
    // What's in hand may have changed without the Ring (a script, a table's sky).
    const slot = slotOf(hands.current.id);
    if (slot >= 0 && slot !== this.#slot) {
      this.#slot = slot;
      this.#shown = -1;
    }
    this.#offer();
    const held = this.#heldKind;
    const shown = held * 1000 + hands.seconds[hands.tool] + this.#kindItems.length * 1_000_000;
    if (shown !== this.#shown) {
      this.#shown = shown;
      hud.hold(this.#kindItems, Math.max(0, held));
      hud.showWeather(hands.current.id === "sky" ? weatherIcon(hands.weather) : null);
    }
    hud.pointing(this.devices.pointing);
    // Until the Ring has been opened once, the button that opens it, beside what's in hand.
    const glyphs = this.glyphs;
    hud.hint(this.#learned.ring || !this.settings.hints || !glyphs ? null : glyphs === "keys" ? "key-tab" : glyphs === "pad" ? "pad-y" : "remote-up");
    const online = this.online;
    hud.showVisit(online?.joined ? online.room?.name ?? "Table" : null, online ? online.mine.length + online.others.list.length : 0);
    this.#syncBadge();
  }

  /** The fly badge: the followed fly's colour, what it is doing, its notable needs, and the others. */
  #syncBadge() {
    const b = this.#badge;
    const followed = this.#followed;
    const life = followed.life;
    b.activity = life.brain.status === "running" ? life.activity : "waiting";
    b.colour = followed.colour;
    const needs = this.#needs;
    needs.length = 0;
    if (life.hunger.level >= NOTABLE_NEEDS.hunger) needs.push("need-hungry");
    if (life.thirst.level >= NOTABLE_NEEDS.thirst) needs.push("need-thirsty");
    const r = life.rhythm;
    if (r && life.activity !== "sleeping" && r.pressure >= NOTABLE_NEEDS.pressure) needs.push("need-sleepy");
    b.needs = needs;
    const mates = this.#mates;
    mates.length = 0;
    this.#mateSlots.length = 0;
    for (const c of this.#roster) {
      if (c === followed) continue;
      mates.push(c.colour);
      this.#mateSlots.push(c.slot);
    }
    b.companions = mates;
    b.switchCue = !!this.glyphs && !this.ring.isOpen && this.#hasReadyCompanion();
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
    d.hint = this.#hint.shown ?? "";
    d.waking = String(this.#wakingFor > WAKING_AFTER);
    const percent = this.#waking.downloadPercent;
    d.brainDownload = percent >= 0 ? String(percent) : "";
    d.stack = this.nav.stack.join(">");
    const shown = this.nav.current;
    const screen = shown === "play" || shown === "places" ? null : this.screens[shown];
    // What has the remote's focus, and whether it shows (it doesn't while a pointer is in use): in Play, only the Ring has focus.
    if (shown === "places") {
      d.focus = "";
      d.ring = "true";
    } else if (!screen) {
      const pointed = this.ring.isOpen ? this.ring.pointed : -1;
      d.focus = pointed >= 0 ? SLOTS[pointed].id : "";
      d.ring = String(this.ring.isOpen && this.ring.surface.showingFocus);
    } else if (screen instanceof KitScreen) {
      d.focus = screen.focusId;
      d.ring = String(screen.semanticFocus);
    } else {
      d.focus = "";
      d.ring = String(!this.devices.pointing);
    }
    d.tab = shown === "settings" ? this.screens.settings.tab : "";
    // The Ring, open or not; the slot in hand; and which of this device's flies the camera follows.
    d.ringOpen = String(this.ring.isOpen);
    d.slot = SLOTS[this.#slot].id;
    d.kinds = this.#kinds.map((k) => TOOLS[k.tool].variants[k.variant].id).join(" ");
    d.followedFly = String(this.#followed.slot);
    if (shown === "online") this.screens.online.publish(d);
    if (shown === "about") this.screens.about.publish(d);
    if (shown === "places") this.#placesScreen?.publish(d);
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
    // The fingertip: away, raised or down; how high its underside is over what is under it (mm), its speed (mm/s), and how many flies stand on it.
    const finger = this.finger;
    d.finger = finger.state;
    d.fingerHeight = finger.present ? (finger.tip.y - finger.floor).toFixed(2) : "";
    d.fingerSpeed = finger.speed.toFixed(0);
    d.fingerCarrying = String(finger.carried);
    d.onFinger = finger.carries(life.body) ? "yes" : "";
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
    d.eyesInset = this.inset.state;
    d.nerves = this.nerves.state;
    d.statsPanel = this.statsPanel.state;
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
    d.sunFrom = this.hands.timeOfDay !== "clock" ? "chosen" : outside.sunFollowing ? "outside" : "clock";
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
    d.view = this.hands.view;
    // Why?, as shown: what it plays back, the neurons and commands marked, the senses and input regions picked out, and where it is from when the body acted (s).
    const why = this.why.why;
    const replaying = this.why.mesh.visible;
    d.why = replaying ? (why.action ?? "nothing") : "";
    d.whyNeurons = replaying ? why.groups.map((g) => SOMA_GROUPS[g].rate).join(",") : "";
    d.whyCommands = replaying ? why.commands.map((c) => COMMAND_ORDER[c]).join(",") : "";
    d.whySenses = replaying ? why.senses.map((s) => SENSES[s][0]).join(",") : "";
    d.whyRegions = replaying ? why.regions.map((r) => REGIONS[r].id).join(",") : "";
    d.whyDetails = replaying ? String(this.why.details) : "";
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
