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
import { Contacts, FLY_LENGTH, Rhythm, SUMMER, TOUCH_PARTS, press } from "@fly/body";
import type { FlyBody } from "@fly/body";
import { REGIONS } from "@fly/brain";
import type { BrainDriver, OpenTableSocket, RemoteButton, TextEntry, WeatherAttribution } from "@fly/contracts";
import { AT_ROOT_PROPERTY, COMMAND_ORDER, INVITE_EVENT } from "@fly/contracts";
import { SOMA_GROUPS } from "@fly/fly";
import { Button, KIT_HIT, Kit, MOTION, Navigator, SIZE, Surface, UiLayer, popIn, sameTarget, uiPreferences } from "@fly/ui";
import type { CarouselItem, GlyphSet, Hit, HitMap, IconId, KitButton, KitPoint } from "@fly/ui";
import { BALL_RADIUS, PIECE_KINDS, Pantry, PlacementReason, SWOOP_DIVE, SWOOP_HOLD, TOUCH, World, forecastHours, hourOfDay, inside, isDropped, pieceSolid, topHeight } from "@fly/world";
import type { Piece, PieceKind, RayHit, Vec3 } from "@fly/world";
import { Haptics } from "./haptics.ts";
import { Arrival, OFFER_AFTER } from "./arrival.ts";
import type { Brains } from "./brain/create.ts";
import { BrainMeter } from "./brain/meter.ts";
import { Company, companyFly, companionSpot, poseCompanyFly, followedFly } from "./company.ts";
import type { Companion } from "./company.ts";
import { Remembered, flyPayload, flySlotKey, liveAway, newRecap, suggestedName } from "./fly-record.ts";
import { FlyHandoff } from "./fly-handoff.ts";
import { icloudOptedIn, saveStore, savedReplica } from "./save-store.ts";
import { SaveProgress } from "./save-progress.ts";
import { TRANSFER_CODE_LIMIT, decodeTransfer, encodeTransfer, readTransferFile } from "./transfer.ts";
import type { Transfer } from "./transfer.ts";
import { smellLinks } from "./smell-memory-map.ts";
import type { SmellMemoryReading } from "./smell-memory.ts";
import { CameraDirector, VIEWS } from "./camera.ts";
import type { View } from "./camera.ts";
import { TV_FRAME, uiComposite, uiPageSize, worldSize } from "./display.ts";
import type { Display, Frame } from "./display.ts";
import { Eyes } from "./eyes/eyes.ts";
import { EyesInset, insetWanted } from "./eyes/inset.ts";
import { FlyView } from "./fly-view.ts";
import { DRAG_ROUND, DRAG_UP, NOTCH_ZOOM, PlayControls } from "./controls.ts";
import type { PlayTarget, ToolUse } from "./controls.ts";
import { COLOURS, MAX_OWN, PROTOCOL, everyoneSeries, seriesPlace } from "@fly/net";
import type { SeatedFly, TableStart } from "@fly/net";
import { TouchLoupe } from "./ui/touch-loupe.ts";
import type { Devices, Gamepads, Gesture, Keyboard, Pointers, Remote } from "./input.ts";
import { Life, NOTABLE_NEEDS, flyNeeds } from "./life.ts";
import { canHandOn, canSharePhoto } from "./journal/hand-on.ts";
import { FramingPreview, photoSight, scoreFraming } from "./journal/framing.ts";
import type { FramingScore, PhotoOcclusion } from "./journal/framing.ts";
import type { Moment } from "./journal/moments.ts";
import { Photos } from "./journal/photos.ts";
import { pictureSize } from "./journal/capture.ts";
import { Cameraman } from "./cameraman.ts";
import type { Entry, Journal } from "./journal/store.ts";
import { entryForMemory } from "./notebook/catalog.ts";
import type { NotebookEntry } from "./notebook/catalog.ts";
import { migrateNotebook } from "./notebook/migration.ts";
import type { NotebookContext } from "./notebook/observer.ts";
import { NOTEBOOK_KEY, merge, readNotebook } from "./notebook/notebook.ts";
import type { Notebook } from "./notebook/notebook.ts";
import type { PictureRef, SightingContext } from "./notebook/notebook.ts";
import { Witness } from "./notebook/witness.ts";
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
import { BuildClearance } from "./scene/build-clearance.ts";
import { KitView } from "./scene/kit.ts";
import { Footprints } from "./scene/prints.ts";
import { cheaperEyes, cheaperPixels } from "./quality.ts";
import type { Quality, Warmth } from "./quality.ts";
import { KEPT, OVERLAY_OPACITIES, OVERLAY_SIZES, loadDay, loadLearned, loadShelf, loadTableSeat, practise, read, saveDay, saveShelf, saveTableSeat } from "./settings.ts";
import type { BuildLesson, Lesson, Settings, ShelfChoices, TableSeat } from "./settings.ts";
import { Stage } from "./stage.ts";
import { aimAt } from "./tools/aim.ts";
import { Builder } from "./tools/build.ts";
import type { Aim, BuildAction } from "./tools/build.ts";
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
import { FlyBook, flyBookBounds } from "./ui/fly-book.ts";
import type { FlyBookSnapshot } from "./ui/fly-book.ts";
import { NotebookRewards } from "./ui/notebook-rewards.ts";
import type { RewardStage } from "./ui/notebook-rewards.ts";
import type { RewardLane } from "./ui/shell/reward-lane.ts";
import { entryIcon, notebookLayout } from "./ui/screens/notebook-model.ts";
import { loadPostcard } from "./ui/postcards/images.ts";
import { placesLayout } from "./ui/screens/places-model.ts";
import { PlacesScreen } from "./ui/screens/places.ts";
import { LessonsScreen } from "./ui/screens/lessons.ts";
import { LESSONS_UNLOCK } from "./lessons/catalog.ts";
import type { LessonKind } from "./lessons/catalog.ts";
import { Lessons } from "./lessons/lessons.ts";
import { LessonMark } from "./lessons/mark.ts";
import { BrainLens } from "./nerves/lens.ts";
import { LessonResultScreen } from "./ui/screens/lesson-result.ts";
import { LensBars, LessonStrip } from "./ui/shell/lesson-strip.ts";
import { NotebookScreen } from "./ui/screens/notebook.ts";
import type { NotebookPicture } from "./ui/screens/notebook.ts";
import { albumLayout } from "./ui/screens/album-model.ts";
import { AlbumScreen } from "./ui/screens/album.ts";
import { PhotoMode } from "./ui/screens/photo.ts";
import { FRAMING_INTERVAL, framingHint } from "./ui/screens/photo-model.ts";
import { AboutScreen } from "./ui/shell/about.ts";
import { HomeScreen } from "./ui/shell/home.ts";
import { PlayHud, WakingPill, WorldHint, backGlyph, selectGlyph } from "./ui/shell/hud.ts";
import { NameCard } from "./ui/shell/name-card.ts";
import type { BadgeState } from "./ui/shell/hud.ts";
import { BuildPalette } from "./ui/shell/build.ts";
import { Ring } from "./ui/shell/ring.ts";
import { KitScreen } from "./ui/shell/screen.ts";
import { SettingsScreen } from "./ui/shell/settings.ts";
import { FRAMINGS, SLOTS, kindsOf, slotOf, weatherIcon } from "./ui/shell/slots.ts";
import type { Kind } from "./ui/shell/slots.ts";
import { returnStory } from "./ui/shell/return-card.ts";
import { SoonScreen } from "./ui/shell/soon.ts";
import { SyncScreen } from "./ui/screens/sync.ts";
import type { SyncAction, SyncView } from "./ui/screens/sync.ts";
import type { Knock, NewRoom, Point, ScreenId, Shell, TableNow } from "./ui/screens/types.ts";
import { drawStats } from "./ui/stats.ts";
import { VisitScreen } from "./ui/screens/visit.ts";
import { BrowserTextEntry, NativeTextEntry, nativeKeyboard } from "./ui/text-entry.ts";

/** A launch after the first: the picture fades up from black over this long (s), and the cameraman's shot holds this long before Play's camera eases in from it. */
const LAUNCH_FADE = 0.7;
const LAUNCH_HOLD = 1.2;
/** A brain still on its way after this long (s) shows that it is: shorter waits (the apps' bundled brain) pass unremarked. */
const WAKING_AFTER = 1.5;
/** How young (ms) a fly may be for its first launch to be an arrival: an older one has been met before, on this device or another. */
const ARRIVAL_YOUNGER = 24 * 3_600_000;
/** Hidden longer than this (ms), the page wakes with the sky and the weather where the clock has them now, not easing there. */
const AWAY_SETTLE_MS = 30_000;
/** How sensitive the touch surface is: screen widths per full swipe. */
const SWIPE_GAIN = 0.9;
/** With the View tool in hand, a swipe across the touch surface (2 units) turns the camera as far round as a drag across the screen, and one up it about as far up. */
const SWIPE_ROUND = DRAG_ROUND / 2;
const SWIPE_UP = DRAG_UP / 2;
/** The arrival films the first meal from this far round from the fly's face (rad): nearly side on, so its head and the sugar at its mouth are both in sight, neither behind the other. */
const MEAL_SIDE = 1.35;
/** Seconds the fly has to have been eating before the arrival's print: the player sees it eat first. */
const EATEN_BEFORE_PRINT = 1.4;
/** Seconds after the arrival ends before the corner pictures come back (the way Home is shown first). */
const CORNERS_AFTER_ARRIVAL = 6;
/** Seconds after the arrival ends before any other print, or the Ring's own button, is shown: the first meal's entry has the moment to itself. */
const QUIET_AFTER_ARRIVAL = 8;
/** Seconds after the veil lifts on a place just arrived at before any print: the place is seen first, lit, the whole of it, then the camera eases in to the fly. */
const ESTABLISH = 2.2;
const ESTABLISH_WIDE = 1.1;
/** Seconds since the player last used what's in hand before an unlocked food may take its place: never mid-experiment. */
const HAND_OVER_IDLE = 6;
const NOTEBOOK_TRY: Readonly<Record<string, readonly [ToolId, string]>> = {
  "meal:sugar": ["feed", "sugar"],
  "meal:honey": ["feed", "honey"],
  "meal:raspberry": ["feed", "berry"],
  "meal:jam": ["feed", "jam"],
  "meal:banana": ["feed", "banana"],
  backing: ["feather", "feather"],
  groom: ["blow", "gentle"],
  escape: ["swoop", "ball"],
  "takeoff:forward": ["swoop", "ball"],
  "takeoff:backward": ["swoop", "ball"],
  swoop: ["swoop", "ball"],
  "feather:face": ["feather", "feather"],
  "finger:board": ["finger", "fingertip"],
  "finger:ride": ["finger", "fingertip"],
};

const SWITCH_FLY_HOLD = 0.55;
/** The slot the arrival leaves in hand. */
const FOOD_SLOT = slotOf("feed");
const BUILD_TOOL = TOOLS.findIndex((t) => t.id === "build");
const BUILD_SLOT = SLOTS.findIndex((s) => s.id === "build");
const BUILD_BROWSE_STEP = 26;
/** How far above what's in hand the Ring opens for a pointer: its bubbles' reach, clear of the bubble under it (design units). */
const RING_ABOVE = 140;
/** Away at least this long (ms), the fly is welcomed back. */
const WELCOME_AFTER_MS = 20 * 60_000;
const LESSON_MARK_UP = { x: 0, y: 1, z: 0 };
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


const FIXED_AT_TABLE: ReadonlySet<ToolId> = new Set(["sky", "place", "build"]);
/** Away from home building is off: every fly at a table meets the place as it is made (docs/online.md). */
const BUILD_FIXED: ReadonlySet<ToolId> = new Set(["build"]);
const EMPTY_KIT = [] as const;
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
  readonly #notebookRewards = new NotebookRewards(this.uiKit, saveStore.legacy);
  readonly #rewardFly = { x: 0, y: 0, radius: 0 };
  readonly #rewardStage: RewardStage;
  readonly #reserveCompany = (lane: Pick<RewardLane, "block">) => {
    const camera = this.director.camera;
    const { width, height } = this.shape.design;
    const { count, neighbours } = this.life.crowd;
    for (let i = 0; i < count; i++) {
      const p = neighbours[i];
      const middle = this.#photoAt.set(p.x, p.y + FLY_LENGTH / 4, p.z);
      const r = pixelsLong(camera, middle, FLY_LENGTH, height) * 0.7;
      const ndc = middle.project(camera);
      if (Math.abs(ndc.z) >= 1 || !Number.isFinite(r)) continue;
      lane.block((ndc.x + 1) * width / 2 - r, (1 - ndc.y) * height / 2 - r, 2 * r, 2 * r);
    }
  };
  /** A sighting's snapshot, for its print. */
  readonly #rewardPicture = (entryId: string) => this.#notebookRewards.pictureFor(entryId);
  #notebookScreen: NotebookScreen | null = null;
  #placesScreen: PlacesScreen | null = null;
  #photoMode: PhotoMode | null = null;
  get photoMode() { return this.#photoMode; }
  #photoHintAt = -Infinity;
  readonly #photoPreview = new FramingPreview();
  readonly #foodOcclusion: PhotoOcclusion;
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
  /** What the player has built where the fly lives (the Build tool), and how it looks. */
  readonly builder: Builder;
  readonly kit: KitView;
  /** What the Build tool in hand points at this frame, if it is in hand. */
  readonly #buildClearance = new BuildClearance();
  #buildAim: Aim | null = null;
  readonly buildPalette: BuildPalette;
  #beforeBuild = -1;
  #buildAfterGoingHome = false;
  #removing = false;
  #overBuildBin = false;
  #buildEdge = false;
  #turnRefused: { piece: Readonly<Piece>; reason: PlacementReason } | null = null;
  #buildHover = true;
  #buildUnlocks = -1;
  #buildUndoHeld = false;
  #nextBuildGroupAt = 0;
  #buildGesture: {
    kind: "palette" | "browse" | "piece" | "camera" | "ui";
    index: number;
    piece: Readonly<Piece> | null;
    dragging: boolean;
    x: number;
    y: number;
  } | null = null;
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
  #flyBook: FlyBook | null = null;
  #bookTyped = false;
  #bookRefresh = 0;
  #switchFlyHold: number | null = null;
  #bookSlot = -1;
  readonly #bookSnapshot: FlyBookSnapshot = {
    flies: [], home: "", maxFlies: 1, adding: false, needs: null, today: null, met: [], readings: null, links: [],
  };
  readonly #bookPoint: KitPoint = { type: "leave", x: 0, y: 0, tap: false, dx: 0, dy: 0, hit: null };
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
  readonly screens: { home: HomeScreen; settings: SettingsScreen; about: AboutScreen; online: VisitScreen; album: AlbumScreen; lessons: LessonsScreen; lesson: LessonResultScreen; sync: SyncScreen; soon: SoonScreen };
  /** The lesson under way, and what shows it in Play (docs/design.md, "Lessons"). */
  readonly lessons: Lessons;
  /** Play's few things on screen, and the Ring. */
  readonly hud: PlayHud;
  readonly ring: Ring;
  readonly #sugarButton: Button;
  #sugarGlyphId: IconId | null = null;
  /** The fly's name, asked at its arrival (or once, for a fly met before names were asked). */
  readonly nameCard: NameCard;
  /** The brain on its way, at the bottom, while it is. */
  readonly #waking: WakingPill;
  /** The button that uses what's in hand, shown where it would act (the arrival's sugar, the first Build, the first photo). */
  readonly #hint: WorldHint;
  /** The Ring's slot in hand, the kind each slot last held (by its tool and variant), and its kinds as last offered. */
  #slot = 0;
  readonly #slotHeld: { tool: number; variant: number }[] = SLOTS.map(() => ({ tool: -1, variant: -1 }));
  #kinds: Kind[] = [];
  #kindItems: CarouselItem[] = [];
  #kindsKey = "";
  readonly #badge: BadgeState = { colour: "#ffffff", name: "", activity: "waiting", needs: [], companions: [] };
  readonly #needs: IconId[] = [];
  readonly #mates: string[] = [];
  /** Which fly each of the badge's companion dots is, by slot. */
  readonly #mateSlots: number[] = [];
  #awayRecap = newRecap();
  #returnSlot = 0;
  #returnHoldsCorners = false;
  #returnVisit = false;
  readonly #returnedPieces = new Set<PieceKind>();
  /** What the HUD last showed of the hand: the tool and kind, the weather (-1: show again). */
  #shown = -1;
  /** The fly's journal of firsts and the player's photos, and the pictures taken for it. */
  photos: Photos;
  notebook: Notebook;
  readonly #witnesses = new Map<Life, Witness>();
  readonly #notebookPeers: Life[] = [];
  readonly #visits: { place: PlaceId; at: number; time: number }[] = [];
  readonly #notebookFrame: NotebookContext = {
    place: "picnic", dayKey: "", kit: [], peers: this.#notebookPeers,
    rain: false, leaf: false, bubble: false, gust: false, shadow: false, snow: false,
    featherFace: false, swoop: false, onFinger: false, carried: false,
  };
  readonly #sightingContext: { -readonly [K in keyof SightingContext]: SightingContext[K] } = { place: "picnic", period: "day" };
  readonly #featherParts = new Float64Array(TOUCH_PARTS.length);
  readonly #photoAt = new THREE.Vector3();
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
  #watchAfterReward = 0;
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
  /** Where every fly this device lives is: a piece built keeps clear of them all. */
  readonly #fliesAt: Vec3[] = [];
  /** The Flies setting as last seen: when the player changes it, flies taken off for brains that wouldn't run may be tried again. */
  #fliesChosen = 0;
  /** How hard this player's feather is on any of the other flies this device lives, this frame. */
  #companyStroke = 0;
  /** The enamel the followed fly wears now (none alone with no others to tell it from). */
  #mark: string | null = null;
  /** Recent peaks of the giant fibre's escape command, the hand-wired loom, and the eyes' looming detectors (Hz). */
  readonly peaks = { escape: 0, loom: 0, looming: 0 };
  /** Before Play: the launch's opening shot (and, the first time, the arrival's name card), or a brain that failed to wake and can be tried again. */
  #loading = true;
  #ready = false;
  /** The first launch, while it lasts (arrival.ts); null for every other. */
  #arrival: Arrival | null = null;
  /** The notebook's latest entry as the arrival began: a meal after it is its first. */
  #latestBefore: string | null = null;
  /** The arrival's first meal's entry, once granted (the fly may find spilt food before it is offered any). */
  #firstMeal = "";
  /** Cumulative time the fly has spent eating during the arrival’s offer or meal. */
  #eatingFor = 0;
  /** Until then (game time, s), other prints and the Ring's own button wait: the arrival's last moment is the first meal's. */
  #quietUntil = 0;
  /** The place's own entry waits for the first meal's, so the first entry a new player sees is the fly eating. */
  #placeEntryWaits = false;
  /** The way Home has glowed after the first entry: the Notebook's tile glows once, the next time Home opens. */
  #notebookGlow = false;
  /** New pages the Notebook's tile has glowed for. */
  #newsGlowed = 0;
  /** Home's tiles an unlock left something in: they glow the next time Home opens. */
  readonly #homeGlows = new Set<"places" | "lessons">();
  /** Game time the player last used what's in hand. */
  #usedAt = -Infinity;
  /** A Build piece an unlock handed over, chosen when Build next opens. */
  #handedPiece: string | null = null;
  /** Seconds the brain has been on its way, for the waking pill. */
  #wakingFor = 0;
  /** The storage-full note has been shown (the brain couldn't be kept for next time). */
  #keptNoted = false;
  /** A fly met before this build asked names: its name is offered once, a little after Play starts (seconds to go; -1, not offered). */
  #nameOfferIn = -1;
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
  /** The journal's changes last published. */
  #journalSeen = -1;
  readonly #finishingPhotos: Photos[] = [];
  #photoLift = 0;
  readonly #photoRotation = new THREE.Quaternion();
  readonly #momentEye = new THREE.Vector3();
  readonly #momentRay = new THREE.Vector3();
  #momentCamera: THREE.PerspectiveCamera | null = null;
  #momentCameraman: Cameraman | null = null;
  #momentWorld: Life["world"] | null = null;
  #momentTarget: THREE.WebGLRenderTarget | null = null;
  readonly #framed = (target: Life | null, ranked: boolean, moment: Moment | undefined, fresh: boolean): FramingScore | boolean => {
    if (this.stage.veil > 0 || this.#moving || (typeof document !== "undefined" && document.hidden)) return false;
    const life = target ?? this.life;
    const witness = this.#witnesses.get(life);
    if (!witness) return false;
    const camera = this.#building ? this.#frameBuildMoment(life) : this.director.camera;
    const index = target ? this.#otherLocals.findIndex((c) => c.life === target) : -1;
    const model = target ? this.others.companyModel(index) : this.fly.model;
    if (!model) return false;
    const score = this.#photoPreview.score(camera, model, life.world, !life.body.onFeet, 0,
      this.#foodOcclusion, target ? 0 : this.#photoSpeed(), life.body.turnRate, true);
    if (!score || score.visibility < 0.99 || score.fill < 0.075) return false;
    if (moment && !witness.photoSubject(moment, this.#notebookFrame, this.#photoCompany(camera, life), fresh)) return false;
    return ranked && !this.#building ? score : true;
  };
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
  /** Game time after which a place just arrived at has been seen, lit, and prints may come. */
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
  /** The legacy screens' focus ring was showing last frame: the first arrow after a pointer only brings it back. */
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
    this.builder = new Builder(world, this.#progress.builds(), (builds) => this.#progress.saveBuilds(builds));
    this.builder.enter(this.#here, scene.place);
    this.#shelf = loadShelf(Date.now(), saveStore.legacy);
    this.hands = new Hands(world, this.#shelf, (id) => this.notebook.isUnlocked(id));
    // The light and the weather are already as chosen, or as the clock (and an answer kept from the
    // last run, if it is still fresh) has them, when the game appears.
    this.outside.enabled = this.settings.realWeather;
    this.outside.update(Date.now(), true);
    const time = this.hands.timeOfDay;
    this.stage = new Stage(canvas, time === "clock" ? timeAt(this.outside.lightHours(clockHours(new Date()))) : time, scene, this.#buildClearance);
    this.#primary = this.#followed = companyFly(new Life(world, brains.first), 0);
    this.#roster.push(this.#primary);
    this.#followLight(true);
    this.fireflies = new Fireflies(this.stage.scene);
    // Its clock keeps the real time of day, whatever light is chosen; its body is as it was last time, the time since lived out (fly-record.ts).
    this.life.rhythm = this.#rhythm();
    const arrived = this.#handoff?.time() ?? Date.now();
    this.remembered.arrive(0, this.life, arrived, this.outside.sunTimes ?? SUMMER, this.#here, true, this.#awayRecap);
    this.fly = new FlyView(this.stage.scene, world);
    this.maxFlies = brains.another ? Math.min(MAX_OWN, brains.most) : 1;
    // A count chosen where more could live (or by an older build) shows as what lives here.
    this.settings.flies = Math.min(this.settings.flies, this.maxFlies);
    this.company = new Company(
      world,
      brains.another ?? (() => brains.first),
      (c) => {
        c.life.rhythm = this.#rhythm();
        this.remembered.arrive(c.slot, c.life, this.#handoff?.time() ?? Date.now(), this.outside.sunTimes ?? SUMMER, this.#here, !this.online);
        this.#startTally(c);
        if (this.#witnesses.has(this.life)) this.#watchCompanion(c.life, c.slot, Date.now());
      },
      (c) => {
        this.#tallies.get(c.life)?.save();
        this.#witnesses.delete(c.life);
        this.remembered.leave(c.slot, c.life, this.#here, Date.now());
      },
    );
    this.others = new OtherFlies(this.stage.scene, world);
    this.others.company = this.#otherLocals;
    this.prints = new Footprints(this.stage.scene);
    this.director = new CameraDirector(world, display.frame.aspect, scene.camera);
    this.bubbles = new Bubbles(this.stage.scene, world);
    this.handsView = new HandsView(this.stage.scene, world, this.#buildClearance);
    this.#foodOcclusion = this.handsView.photoOcclusion();
    this.kit = new KitView(this.stage.scene, this.#buildClearance);
    this.finger = new Finger(world);
    // A piece of the kit is never built into the fingertip, nor onto it.
    this.builder.keepOut = (piece) => this.finger.blocks(piece);
    this.builder.onChange = (restored) => this.#rebuilt(restored);
    this.builder.onEdit = (removed, added) => this.kit.animateEdit(removed, added, this.time);
    this.fingerView = new FingerView(this.stage.scene);
    this.eyes = new Eyes(this.stage, this.life);
    this.eyes.standIns = this.others;
    this.#around = { fly: this.life.body.position, airborne: false, world, pantry: this.life.pantry, weather: this.stage.weather, quiet: false, felt: this.#felt, company: this.#companyAt, shared: null };
    this.eyes.see(this.bubbles.mesh);
    this.eyes.see(this.kit.built);
    this.#fliesAt.push(this.life.body.position);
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
    // The followed fly's journal: its firsts are its own, by its record's id.
    const fly = this.remembered.get(0)!;
    this.notebook = this.#progress.notebook(fly.id);
    this.#notebookRewards.watch(this.notebook);
    this.#notebookRewards.onHandOver = (id) => this.#handOver(id);
    this.builder.isUnlocked = (id) => this.notebook.isUnlocked(id);
    this.photos = this.#photosFor(fly.id);
    this.#progressChanges();
    if (saveStore.native) saveStore.subscribe((event) => {
      if (!this.#cloudWanted) return;
      if (this.#handoff && this.cloudStatus !== "account" && (!event.current.enabled || event.current.replica !== this.#handoff.replica)) {
        this.#handoff.accountChanged();
        this.#handoff = null;
        this.#appliedEpoch = null;
        this.#reopenProgress();
        this.#restoreFlyProfile(true);
      }
      if (!this.#handoff && !savedReplica(saveStore.legacy) && event.current.enabled && saveStore.bind(event.current.replica)) this.#reopenProgress();
      if (saveStore.active && !this.#progress.synced) this.#reopenProgress();
      this.#openHandoff();
      if (event.ownershipChanged || event.statusChanged) this.#handoff?.changed();
    });
    // A new fly arrives (arrival.ts); a fly met before has its place's entry at once, as on any launch.
    if (!this.#learned.arrival && this.#freshFly()) {
      this.#arrival = new Arrival();
      this.#latestBefore = this.notebook.latest;
      this.#placeEntryWaits = true;
      this.stage.veil = 1;
    } else {
      this.#notebookArrival(this.#here);
      this.#offerName();
    }
    this.remembered.onMemory = (life, place, at, bytes) => {
      const entry = entryForMemory(bytes);
      if (entry) this.#witnesses.get(life)?.note(entry, at, this.time, place);
    };
    this.#statsState = { spikes: 0, active: 0, speed: 0, history: this.meter.history, head: 0, day: this.tally.day, sensed: this.life.sensed, brain: null };
    this.glow = new NerveGlow(this.fly.model.nerves.glow);
    this.#settle();
    this.hud = new PlayHud(this.uiKit);
    this.hud.inHand.onChange = (i) => this.#holdKind(i);
    this.hud.inHand.onActivate = () => this.#openRing(true);
    this.hud.weather.onActivate = () => this.#stepWeather();
    this.hud.home.onActivate = () => this.back();
    this.hud.visit.onActivate = () => this.open("online");
    // The badge opens the followed fly's book; a companion's dot follows that fly.
    this.hud.badge.onFollow = (i) => (i === 0 ? this.openFlyBook() : this.#follow(this.#mateSlots[i - 1]));
    const soon = new SoonScreen(this, this.uiKit);
    const notebook = () => this.notebook;
    const lessons = () => this.lessons;
    const strip = new LessonStrip(this.hud.surface, null);
    strip.close.onActivate = () => this.lessons.stop();
    const lens = new BrainLens(this.fly.model.nerves);
    this.overlay.scene.add(lens.mesh);
    this.lessons = new Lessons({
      fly: () => this.life,
      rates: () => this.life.brain.state?.stats.rates ?? null,
      ballActive: () => this.hands.ball.active,
      eye: () => this.#eye,
      readMemory: () => this.remembered.save(this.#followed.slot, this.life, this.#here, Date.now()),
      holdFor: (kind) => this.#holdFor(kind),
      play: () => this.play(),
      showResult: () => this.open("lesson"),
    }, strip, new LessonMark(this.stage.scene), lens, new LensBars(this.uiKit));
    this.screens = {
      home: new HomeScreen(this, this.uiKit, soon, saveStore.legacy, loadPostcard),
      settings: new SettingsScreen(this, this.uiKit),
      about: new AboutScreen(this, this.uiKit),
      online: new VisitScreen(this, this.uiKit, loadPostcard),
      album: new AlbumScreen(this.uiKit, this),
      lessons: new LessonsScreen(this, this.uiKit, {
        get notebook() { return notebook(); },
        smellMemory: () => this.smellMemory(),
        metSmells: () => this.remembered.metSmells(this.#followed.slot),
        lessonReady: () => this.online ? "table" : this.brain.status === "running" ? "ready" : "brain",
        startLesson: (smell, kind) => this.lessons.start(smell, kind),
        showToday: () => {
          this.nav.reset("home");
          this.#entered();
          this.screens.home.focusToday();
          this.menuChanged();
        },
      }),
      lesson: new LessonResultScreen(this, this.uiKit, {
        get lesson() { return lessons().run; },
        again: () => this.lessons.again(),
      }),
      sync: new SyncScreen(this, this.uiKit),
      soon,
    };
    this.ring = new Ring(this.uiKit);
    // The Apple TV's host types with its own keyboard screen, not a page's <input>.
    const keyboard = nativeKeyboard();
    const native = !!(globalThis as { __native?: unknown }).__native;
    this.typing = keyboard ? new NativeTextEntry(keyboard) : typeof document !== "undefined" && !native ? new BrowserTextEntry() : null;
    this.nameCard = new NameCard(this.uiKit, this.typing);
    this.nameCard.onKeep = (name) => this.#named(name);
    const build = this.buildPalette = new BuildPalette(this.uiKit);
    build.exit.onActivate = () => this.#leaveBuild();
    build.recentre.onActivate = () => this.#home();
    build.turn.onActivate = () => {
      // A dock press keeps the last world point under the ghost while the camera moves.
      if (this.#aim.active && this.#aim.onWorld) {
        this.#aim.active = false;
        this.hands.movePointer(this.hands.pointer, this.hands.normal);
      }
      this.#rotateBuild(this.#buildHover && this.#buildAim?.showing === "target");
    };
    build.bin.onActivate = () => {
      if (this.builder.moving) this.#buildResult(this.builder.removeHeld());
      else this.#removing = !this.#removing;
    };
    build.onChoose = () => this.#browseBuild(true);
    build.undo.onActivate = () => this.#buildHistory(true);
    build.redo.onActivate = () => this.#buildHistory(false);
    build.away.action.onActivate = () => {
      build.away.close();
      this.goHome();
      this.#buildAfterGoingHome = true;
    };
    this.screens.home.paneOf = (id) => {
      switch (id) {
        case "play":
        case "photo": return null;
        case "notebook": {
          const { x, y, w, h, header } = notebookLayout(this.shape);
          return { x, y, w, h: h + header };
        }
        case "fly-book": return flyBookBounds(this.shape);
        case "places": return placesLayout(this.shape);
        case "album": return albumLayout(this.shape);
        default: return this.screens[id].pane;
      }
    };
    this.ring.onTake = (slot) => this.#takeSlot(slot);
    const offer = new Surface(this.uiKit, "sugar-offer");
    offer.root.visible = false;
    this.#sugarButton = new Button(offer, "drop-sugar", { icon: "food-sugar", label: "Drop sugar", primary: true });
    this.#sugarButton.onActivate = () => this.#offerTaken();
    offer.focusOn(this.#sugarButton);
    this.ring.onCamera = (kind) => {
      this.#slot = SLOTS.findIndex((slot) => slot.id === "camera");
      this.#offer();
      const i = this.#kinds.findIndex((k) => kind === "photo" ? k.photo : TOOLS[k.tool].variants[k.variant].id === kind);
      if (kind === "above") {
        this.hands.chooseTool(this.#kinds[0].tool);
        this.#chooseFraming("above");
        this.#shown = -2;
      } else this.#holdKind(i);
    };
    this.#waking = new WakingPill(this.uiKit);
    this.#hint = new WorldHint(this.uiKit);
    this.#hudLayout = hudLayout(display.frame);
    this.#rewardStage = { show: false, now: 0, frame: this.shape, fly: this.#rewardFly, hud: this.#hudLayout, pictures: this.#pictures, controls: this.hud, pointing: false, holdingFood: false, reserveCompany: this.#reserveCompany };
    this.#loadingLayout = loadingLayout(display.frame);
    // Nothing points on the Apple TV: nothing to record.
    this.overlay.hits.enabled = !!inputs.pointers;
    this.ui.hitsEnabled = !!inputs.pointers;
    this.overlay.scene.add(this.#uiRenderer.mesh);
    this.#applyFrame();
    this.applySettings(false);
    this.director.startWallpaper();
    this.director.title = true;
    this.director.launch = this.#arrival ? "wide" : "near";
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
    if (this.nameCard.isOpen) {
      if (hit?.id) this.nameCard.typeNow(hit.id);
      return;
    }
    if (current === "fly-book") {
      if (hit?.id && this.#flyBook?.typeNow(hit.id)) this.#bookTyped = true;
      return;
    }
    if (current === "online") {
      if (hit?.kind === KIT_HIT && hit.id) this.screens.online.typeNow(hit.id);
      return;
    }
    if (hit?.kind !== KIT_HIT || current !== "sync") return;
    const id = hit.id ?? "";
    if (current === "sync" && (id === "transfer-paste" || id === "transfer-read" || id === "transfer-file" || id === "transfer-copy")) {
      this.syncAction(id);
      this.#transferTap = id;
    }
  }

  /** The link to the table this device is at. */
  get tableLink(): string | null {
    return this.online && typeof location !== "undefined" ? inviteLink(location.href, this.online.code, this.#app) : null;
  }

  get notebookAlbum() { return this.photos.album; }
  get notebookAlbumChanges() { return this.photos.journal?.changes ?? -1; }

  notebookFlyName(id: string) {
    for (let i = 0; i < MAX_OWN; i++) {
      const fly = this.remembered.get(i);
      if (fly?.id !== id) continue;
      return fly.name;
    }
    return STRINGS.notebook.otherFly(id);
  }

  async notebookPicture(ref: PictureRef, findAlbum: boolean): Promise<NotebookPicture | null> {
    const [album, id] = ref;
    const progress = this.#progress;
    if (album === this.notebookAlbum) {
      const journal = this.journal;
      const entry = journal?.entries.find((item) => item.id === id);
      if (entry?.size) {
        const url = await journal!.picture(entry);
        if (url && progress === this.#progress) return { album, entry, url };
      }
    }
    const candidates: string[] = [];
    if (findAlbum) {
      candidates.push(this.notebookAlbum);
      for (let i = 0; i < MAX_OWN; i++) {
        const fly = this.remembered.get(i);
        if (fly) candidates.push(fly.id);
      }
    }
    const picture = await progress.notebookPicture(album, id, candidates);
    return progress === this.#progress ? picture : null;
  }

  openAlbum(photoId?: string, reference?: NotebookPicture) {
    const album = this.screens.album;
    if (this.nav.stack.at(-2) === "album") {
      this.back();
      if (photoId && album.showing(photoId, reference?.album ?? this.notebookAlbum)) return;
    } else if (this.nav.current !== "album") this.open("album");
    album.start(photoId, reference);
    if (photoId && (!reference || reference.album === this.notebookAlbum)) this.screens.home.markViewed("album", photoId);
  }

  markAlbumViewed() { this.screens.home.markViewed("album"); }

  notebookTry(entry: NotebookEntry) {
    const kind = NOTEBOOK_TRY[entry.id];
    if (kind && this.#availableKind(...kind) >= 0) {
      return { label: STRINGS.notebook.try, run: () => this.#tryKind(...kind) };
    }
    if (this.#canBuild && entry.detector.kind === "piece") {
      const pieces = entry.detector.pieces;
      if (pieces.some((piece) => this.notebook.isUnlocked(piece))) {
        return { label: STRINGS.notebook.try, run: () => {
          const index = this.builder.availablePieces().findIndex((piece) => pieces.includes(piece));
          if (index < 0 || !this.#canBuild) return;
          this.play();
          this.#enterBuild();
          this.buildPalette.choose(index);
        } };
      }
    }
    const places = entry.places;
    if (!places || places.includes(this.#here) || !this.placesAvailable) return;
    const place = places.find((candidate) => this.#mayTravelTo(candidate)) ?? places[0];
    return { label: STRINGS.home.places, run: () => {
      this.open("places");
      this.#placesScreen?.showPlace(place);
    } };
  }

  #availableKind(tool: ToolId, variant: string) {
    if (this.hands.fixed.has(tool)) return -1;
    const slot = SLOTS[slotOf(tool)];
    if (!slot) return -1;
    return kindsOf(slot, (id) => this.notebook.isUnlocked(id)).findIndex((kind) =>
      TOOLS[kind.tool].id === tool && TOOLS[kind.tool].variants[kind.variant].id === variant);
  }

  #tryKind(tool: ToolId, variant: string) {
    const index = this.#availableKind(tool, variant);
    if (index < 0) return;
    this.play();
    this.#slot = slotOf(tool);
    this.#offer();
    this.#holdKind(index);
  }

  openNotebookEntry(id: string) {
    // When the Notebook brought us here, return to its existing chapter.
    if (this.nav.stack.at(-2) === "notebook") this.back();
    else this.open("notebook");
    this.#notebookScreen?.showEntry(id);
  }

  openPhotoMode() {
    this.open("photo");
  }

  attachPicture(entry: Entry, id: string) {
    return this.photos.attach(id, entry.id, true);
  }

  get journal(): Journal | null {
    return this.photos.journal;
  }

  get canSavePictures(): boolean {
    return canHandOn();
  }

  get canSharePictures(): boolean {
    return this.shape.coarse && canSharePhoto();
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
        if (this.#witnesses.has(this.life)) this.#watchCompanion(life, 0, now);
      } else {
        this.#witnesses.delete(life);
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
      this.#visits.length = 0;
      this.#witnesses.clear();
      const id = this.remembered.get(chosen.slot)?.id;
      if (id) {
        this.#switchJournal(id);
        this.#notebookArrival(this.#here);
      }
    }
    this.#bookRefresh = 0;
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
    this.#fliesAt.length = 0;
    for (const c of roster) this.#fliesAt.push(c.life.body.position);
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

  /** At a table, the light, the weather and the place are the starter's to choose; in a room open to everyone, they are each player's own (the place is chosen by going to its room). Building is for home alone. */
  #fixedTools(): ReadonlySet<ToolId> {
    const online = this.online;
    if (!online?.welcomed) return this.#atHome ? NOTHING_FIXED : BUILD_FIXED;
    if (!online.joined || online.starting || online.everyone) return BUILD_FIXED;
    return FIXED_AT_TABLE;
  }

  /** At home: not visiting a room open to everyone (from the moment the player chooses to), and not at a table once it has let this device in. */
  get #atHome() {
    return !this.visiting && !this.online?.welcomed;
  }

  /** The pieces built here are in the world at home, and put away on a visit or at a table (docs/online.md). */
  #buildHere() {
    if (this.#building && !this.#canBuild) this.#leaveBuild();
    this.builder.setActive(this.#atHome);
    if (this.#buildAfterGoingHome) {
      if (this.#canBuild) {
        this.#buildAfterGoingHome = false;
        this.#enterBuild();
      } else if (this.#atHome && !this.#moving) this.#settlePlace();
    }
    if (this.hands.fixed !== this.#fixedTools()) this.#lockTools();
  }

  /** What is built has changed: each fly stands on what is under it now, and food lies on it, or falls to it. */
  #rebuilt(restored?: Readonly<Piece>) {
    const world = this.life.world;
    const bodies = this.#otherLocals;
    const solid = restored && pieceSolid(restored);
    const bottom = restored?.y ?? 0;
    for (let i = -1; i < bodies.length; i++) {
      const body = i < 0 ? this.life.body : bodies[i].life.body;
      const p = body.position;
      if (solid && p.y + TOUCH >= bottom && inside(solid.footprint, p.x, p.z)) {
        p.y = Math.max(p.y, topHeight(solid, p.x, p.z));
      }
      world.surface(p.x, p.z, body.surface, p.y + TOUCH);
    }
    for (const food of this.life.pantry.foods) {
      // Returning a piece also returns the support for any food that fell while it was held.
      const below = solid && food.y + TOUCH >= bottom && inside(solid.footprint, food.x, food.z)
        ? Math.max(food.y, topHeight(solid, food.x, food.z)) : food.y;
      food.y = world.heightAt(food.x, food.z, below + TOUCH);
    }
    for (const f of this.hands.falling) f.floor = world.heightAt(f.x, f.z, f.y);
  }

  get #building() { return this.#beforeBuild >= 0; }

  get #canBuild() {
    return this.#atHome && this.#here === this.settings.place && !this.#moving;
  }

  #enterBuild() {
    if (!this.#atHome || this.#here !== this.settings.place) {
      this.buildPalette.away.open({ text: STRINGS.build.away, icon: "place-house", actionLabel: STRINGS.places.goHome, cancel: true });
      return;
    }
    if (!this.#canBuild || this.#building || this.buildPalette.away.isOpen) return;
    this.#letGo();
    this.#beforeBuild = this.hands.tool;
    this.hands.chooseTool(BUILD_TOOL);
    this.director.enterBuild(this.hands.pointer);
    this.#buildHover = true;
    this.#buildUnlocks = -1;
    this.#offerBuild();
    this.buildPalette.show();
  }

  #leaveBuild() {
    if (!this.#building) return;
    this.#cancelBuildDrag();
    this.builder.cancelMove();
    this.hands.chooseTool(this.#beforeBuild);
    this.#beforeBuild = -1;
    this.#removing = false;
    this.#buildAim = this.#turnRefused = null;
    this.#aim.active = false;
    this.#buildUndoHeld = false;
    this.director.leaveBuild();
    this.buildPalette.hide();
  }

  #pointBuildAction(action: BuildAction): Aim {
    const hands = this.hands;
    return this.builder.point(action, hands.pointer, hands.following, this.life.body.position, this.#fliesAt, this.life.pantry.foods);
  }

  #buildAction(placing = false): BuildAction | undefined {
    if (this.builder.moving) return "move";
    if (this.#removing && !placing) return "remove";
    if (!placing && this.#buildGesture?.kind !== "palette" && !this.hands.following && this.builder.target(this.hands.pointer) >= 0) return "pick-up";
    return this.buildPalette.selected;
  }

  #pointBuild(): Aim | null {
    const action = this.#building && this.#buildHover ? this.#buildAction() : undefined;
    if (!action) return null;
    const aim = this.#pointBuildAction(action);
    if (this.#turnRefused) {
      if (action === "pick-up" && this.builder.pieces[aim.target] === this.#turnRefused.piece) aim.reason = this.#turnRefused.reason;
      else this.#turnRefused = null;
    }
    return aim;
  }

  #useBuild(placing = false) {
    if (!this.#canBuild) return;
    const action = this.#buildAction(placing);
    if (!action) return;
    this.#pointBuildAction(action);
    const done = this.builder.use(action, this.#fliesAt, this.life.pantry.foods);
    this.#buildResult(done);
    if (done && action === "pick-up") this.#learn("build-pick-up");
    else if (done && action !== "remove") this.#learn("build-place");
  }

  #buildResult(ok: boolean) {
    if (ok) {
      this.hands.events.built = true;
      this.haptics.feel("drop");
    } else {
      this.hands.events.blocked = true;
      this.#refuse();
    }
  }

  #rotateBuild(useTarget = true) {
    const action = this.#buildAction(!useTarget);
    this.#turnRefused = null;
    if (action === "pick-up") {
      const index = this.builder.target(this.hands.pointer);
      const reason = this.builder.rotatePiece(index, this.#fliesAt, this.life.pantry.foods);
      this.#buildResult(reason === PlacementReason.Ok);
      if (reason === PlacementReason.Ok) this.#learn("build-turn");
      else this.#turnRefused = { piece: this.builder.pieces[index], reason };
    } else if (!this.#removing && this.builder.rotateGhost()) this.#learn("build-turn");
  }

  #buildHistory(undo: boolean) {
    const done = undo ? this.builder.undo(this.#fliesAt, this.life.pantry.foods) : this.builder.redo(this.#fliesAt, this.life.pantry.foods);
    this.#buildResult(done);
    if (undo && done) this.#learn("build-undo");
  }

  /** `learn`: this is a new choice (not a held key's repeat, nor a drag going on), so it counts towards the hint's second use. */
  #prepareBuildChoice(learn = true) {
    this.builder.cancelMove();
    this.#removing = false;
    if (learn) this.#learn("build-choose");
  }

  #browseBuild(learn: boolean) {
    this.#prepareBuildChoice(learn);
    this.#aim.active = this.#buildHover = false;
  }

  #buildPress(button: RemoteButton, repeat: boolean) {
    if (button === "left" || button === "right") {
      const direction = button === "left" ? -1 : 1;
      if (repeat && this.time < this.#nextBuildGroupAt) return;
      this.#prepareBuildChoice(!repeat);
      this.#buildHover = true;
      this.#nextBuildGroupAt = this.time + 0.32;
      if (repeat) this.buildPalette.stepGroup(direction);
      else this.buildPalette.step(direction);
    } else if (button === "playPause" && repeat && this.#buildUndoHeld) {
      this.#buildUndoHeld = false;
      this.#home();
    } else if (!repeat) {
      this.#buildHover = true;
      switch (button) {
        case "up": this.#rotateBuild(); break;
        case "down":
          this.builder.cancelMove();
          this.#removing = !this.#removing;
          if (this.#removing) this.#learn("build-remove");
          break;
        case "select": this.#useBuild(); break;
        case "playPause":
          // Let a hold centre the camera without also undoing the last edit.
          if (this.remote.held.has(button)) this.#buildUndoHeld = true;
          else if (!this.builder.cancelMove()) this.#buildHistory(true);
          break;
        case "back":
          this.#learn("build-exit");
          this.#leaveBuild();
          break;
      }
    }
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
    this.lessons.layout(frame, this.#hudLayout, pixels);
    this.ring.layout(frame);
    this.#placeOffer();
    this.nameCard.layout(frame.design.width, frame.design.height, frame.safe);
    this.#waking.layout(this.#hudLayout);
    this.buildPalette.layout(frame, this.devices.pointing);
    for (const screen of Object.values(this.screens)) if (!first || screen instanceof KitScreen) screen.layout(frame);
    this.#notebookScreen?.layout(frame);
    this.#placesScreen?.layout(frame);
    this.#photoMode?.layout(frame);

    this.overlay.dirty = true;
  }

  /** Lays out the pictures in the corners for the screen and the size and stats chosen, if any has changed (or `now`). */
  #layCorners(now = false) {
    const { overlaySize, statsKind } = this.settings;
    // A pointer brings the Home button, top right: the corner's picture moves down for it.
    const pointing = this.devices.pointing;
    if (this.nav.current === "home") this.screens.home.labelAll(this.shape.coarse || this.devices.current === "touch");
    if (this.#pointingLaid !== pointing) {
      this.#pointingLaid = pointing;
      this.#hudLayout = hudLayout(this.display.frame, pointing);
      this.hud.layout(this.#hudLayout, this.display.frame.design.width, this.display.frame.design.height, this.display.frame.safe);
      this.lessons.layout(this.display.frame, this.#hudLayout, this.display.pixels);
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
    if (this.nameCard.isOpen || (director.launch === "near" && this.#arrival?.step === "dawn")) framing.cover(this.nameCard.pane);
    else if (this.#loading && this.brain.status === "failed") framing.cover(this.#loadingLayout.failure);
    if (!this.#loading && !this.wallpaper) {
      switch (current) {
        case "play":
          if (this.#building) framing.cover(this.buildPalette.pane);
          else if (this.hud.returning.root.visible) framing.cover(this.hud.returning.root);
          framing.cover(this.buildPalette.away.pane);
          break;
        case "photo": break;
        case "home":
          framing.cover(this.screens.home.pane);
          framing.cover(this.screens.home.growerPane);
          break;
        case "fly-book":
          framing.cover(this.#flyBook?.pane);
          framing.cover(this.#flyBook?.modalPane);
          break;
        case "notebook":
          framing.cover(this.#notebookScreen?.pane);
          framing.cover(this.#notebookScreen?.modalPane);
          break;
        case "places": framing.cover(this.#placesScreen?.pane); break;
        case "album":
        case "online":
          framing.cover(this.screens[current].pane);
          framing.cover(this.screens[current].modalPane);
          break;
        default: framing.cover(this.screens[current].pane); break;
      }
      const lens = this.lessons.lens;
      if (lens.alpha > 0.04) {
        framing.cover(lens.layoutNow);
        if (current === "play" && !this.#building) {
          const hud = this.#hudLayout;
          const end = lens.layoutNow.y + lens.layoutNow.h;
          if (!lens.layoutNow.side && hud.handZone.y - end >= 64) {
            framing.block(0, 0, width, end);
            framing.block(0, hud.handZone.y, width, height - hud.handZone.y);
          } else {
            // On a short screen the gap can be narrower than the fly, but the lens still has space alongside it.
            const strip = this.lessons.stripPane, hint = this.lessons.hintPane;
            framing.cover(strip);
            if (hint && strip) framing.block(strip.x + hint.x, strip.y + hint.y, hint.w, hint.h);
            framing.cover(hud.badge);
            if (this.devices.pointing) framing.cover(hud.home);
            this.hud.reserveRewardSpace(framing);
          }
        }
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
    const run = current === "play" && !this.#building && this.lessons.running ? this.lessons.run : null;
    const ball = this.hands.ball;
    director.frameLesson(run && this.life.body.onFeet ? run.mark : null,
      run?.kind === "fright" && ball.active && ball.t <= SWOOP_DIVE + SWOOP_HOLD ? ball : null);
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
  get flyBook() { return this.#flyBook; }
  get notebookScreen() { return this.#notebookScreen; }
  get placesScreen() { return this.#placesScreen; }
  get building() { return this.#building; }
  get notebookAnnouncement() { return this.#notebookRewards.announcement; }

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

  get #waitingForOffer() {
    return this.#arrival?.step === "offer" && !this.sugarOffer;
  }

  get sugarOffer(): Surface | null {
    const surface = this.#sugarButton.surface;
    return surface.root.visible ? surface : null;
  }

  accessUseLessonMark() {
    const run = this.lessons.run;
    if (!run?.canUseMark || this.nav.current !== "play" || this.nameCard.isOpen || this.wallpaper
      || this.#building || this.buildPalette.away.isOpen || this.ring.isOpen || this.#moving || this.online) return;
    this.#holdFor(run.kind);
    this.#aim.active = false;
    const at = run.mark;
    this.hands.movePointer(at, LESSON_MARK_UP);
    this.#useTool();
    this.hands.release();
  }

  accessOpenRing() { this.#openRing(true); }

  accessCompanions() {
    return this.#mateSlots.map((slot, index) => ({
      id: `follow:${slot}`,
      name: `Follow ${this.remembered.get(slot)?.name ?? `companion ${index + 1}`}`,
      position: index + 1,
      size: this.#mateSlots.length,
    }));
  }

  accessFollow(slot: number) {
    const index = this.#mateSlots.indexOf(slot);
    if (index >= 0) this.hud.badge.onFollow?.(index + 1);
  }

  get accessBuildAim() {
    const action = this.#buildAction();
    const aim = this.#buildAim;
    const verb = action === "pick-up" ? "Pick up piece" : action === "remove" ? "Remove piece" : action === "move" ? "Move piece" : "Place piece";
    return {
      name: `${verb} at the current aim`,
      description: this.buildPalette.palette.semantic?.description,
      disabled: !aim?.ok,
    };
  }

  accessBuild(action: string, value?: number) {
    if (!this.#building) return;
    switch (action) {
      case "palette":
        if (value === undefined || !Number.isInteger(value) || !this.buildPalette.palette.items[value]) break;
        this.#prepareBuildChoice();
        this.#buildHover = true;
        this.buildPalette.choose(value);
        break;
      case "place": if (this.#buildAim?.ok) this.#buildPress("select", false); break;
      case "turn": this.#buildPress("up", false); break;
      case "bin": this.#buildPress("down", false); break;
      case "undo": this.#buildHistory(true); break;
      case "redo": this.#buildHistory(false); break;
      case "recentre": this.#home(); break;
    }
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
        this.#restoreFlyProfile(true);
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

  #switchJournal(id: string) {
    if (this.photos.finish()) this.#finishingPhotos.push(this.photos);
    this.notebook = this.#progress.notebook(id);
    this.#notebookRewards.watch(this.notebook);
    this.photos = this.#photosFor(id);
    if (this.nav.stack.includes("photo")) this.#photoMode?.watch(this.photos, this.notebook);
    this.#journalSeen = -1;
  }

  #photosFor(id: string) {
    const photos = new Photos(this.#progress.journal(id), id, { notebook: this.notebook, onOpen: (journal) => {
      if (this.photos === photos && !this.#cloudBlocked) this.#openNotebook(journal, id);
    } });
    return photos;
  }

  #progressChanges() {
    this.#progress.onChanged(({ settings, builds }) => {
      if (settings) {
        Object.assign(this.settings, settings);
        this.applySettings(false);
      }
      if (builds && this.builder.restore(builds)) this.#rebuilt();
    });
  }

  #restoreFlyProfile(resetProgress = false) {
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
    this.#awayRecap = newRecap();
    this.#returnSlot = 0;
    this.#returnVisit = false;
    this.hud.returning.dismiss();
    this.remembered.arrive(0, this.life, this.#handoff?.time() ?? Date.now(), this.outside.sunTimes ?? SUMMER, this.#here, !this.online, this.#awayRecap);
    const id = this.remembered.get(0)!.id;
    if (id !== previous) this.#startTally(this.#primary);
    if (resetProgress || id !== previous || !this.#witnesses.size) {
      this.#witnesses.clear();
      this.#visits.length = 0;
      this.#switchJournal(id);
      this.#notebookArrival(this.#here);
    }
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
        title: `Bring in ${this.#transferPending.fly.name}?`,
        detail: this.#cloudWanted ? "Notebook entries travel with the fly." : "Replacing the first fly keeps its notebook entries.",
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
        detail: this.#transferStatus || (ready ? "Open the code or file on the other screen." : "Move a fly and its notebook between screens."),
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
      const name = away ? this.#handoff?.record(0)?.name || "Your fly" : "";
      const title = away ? `${name} is on ${where ? `the ${where}` : "another device"}`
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
    this.#restoreFlyProfile(true);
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
    if (this.builder.restore(this.#progress.builds())) this.#rebuilt();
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
      this.#transferCode = await encodeTransfer({ fly: { ...flyPayload(fly), at: this.#handoff?.time() ?? fly.at }, notebook: this.notebook.state });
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
        await this.#progress.importNotebook(transfer.notebook);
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
        const before = read(store, NOTEBOOK_KEY);
        const current = readNotebook(before);
        if (before && !current) throw Error("Unsupported saved notebook");
        await saveStore.writeLocal([
          { key: flySlotKey(slot), value: JSON.stringify(transfer.fly) },
          { key: NOTEBOOK_KEY, value: JSON.stringify(current ? merge(current, transfer.notebook) : transfer.notebook) },
        ]);
        if (slot) {
          this.settings.flies = Math.max(this.settings.flies, slot + 1);
          this.#progress.saveSettings(this.settings);
        }
        this.#restoreFlyProfile(true);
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

  // The Shell, for the screens.

  /** Opens a fly’s profile from its badge or the shell’s Fly tile. */
  openFlyBook(slot = this.#followed.slot) {
    if (this.#cloudBlocked || this.#loading) return;
    const book = this.#flyBook ??= new FlyBook(this.uiKit, this.typing, {
      close: () => this.back(),
      offer: (slot, food) => {
        this.#follow(slot);
        this.#tryKind("feed", food);
      },
      rename: (slot, name) => {
        const fly = this.#roster.find((c) => c.slot === slot);
        if (fly) this.remembered.rename(slot, name, fly.life, this.#here, Date.now());
        if (slot === 0) this.#learn("name");
        this.#bookRefresh = 0;
      },
      follow: (slot) => this.#follow(slot),
      add: () => this.#addBookFly(),
      rest: (slot) => this.#restBookFly(slot),
    });
    this.#bookRefresh = 0;
    book.open(this.#roster.some((c) => c.slot === slot) ? slot : this.#followed.slot, !!this.glyphs);
    if (this.nav.current !== "fly-book") {
      this.nav.push("fly-book");
      this.#entered();
    }
  }

  #follow(slot: number) {
    if (!this.#roster.some((c) => c.slot === slot && c.life.brain.status === "running")) return;
    this.settings.followedFly = slot;
    if (slot !== 0) this.#learn("company");
    this.#progress.saveSettings(this.settings);
    this.#companyChanged();

  }

  #addBookFly() {
    if (this.settings.flies >= this.maxFlies) {
      // Give a failed brain another chance when the player asks for an empty seat.
      this.company.lost = this.company.failedSlots = 0;
      return;
    }
    const wanted = this.#wantedSlots();
    for (let slot = 0; slot < this.maxFlies; slot++) {
      if (wanted & (1 << slot)) continue;
      this.settings.restingFlies = (this.settings.restingFlies ?? 0) & ~(1 << slot);
      break;
    }
    this.settings.flies++;
    this.#progress.saveSettings(this.settings);
    this.#bookRefresh = 0;
  }

  #restBookFly(slot: number) {
    if (this.flies <= 1 || !this.#roster.some((c) => c.slot === slot)) return;
    this.settings.restingFlies = (this.settings.restingFlies ?? 0) | (1 << slot);
    this.settings.flies = Math.max(1, this.settings.flies - 1);
    if (this.#followed.slot === slot) this.settings.followedFly = this.#roster.find((c) => c.slot !== slot)!.slot;
    this.#progress.saveSettings(this.settings);
  }

  get placesAvailable() {
    return !this.online && !this.visiting && !this.#cloudBlocked && !this.#moving;
  }

  travelTo(place: PlaceId) {
    if (!this.placesAvailable || !this.#mayTravelTo(place)) return;
    this.#soloDestination = place === this.settings.place ? null : place;
    this.play();
    this.#settlePlace();
  }

  makeHome(place: PlaceId) {
    if (!this.placesAvailable || !this.#mayTravelTo(place) || place === this.settings.place) return;
    this.#soloDestination = this.#here === place ? null : this.#here;
    this.settings.place = place;
    this.#progress.saveSettings(this.settings);
  }

  #mayTravelTo(place: PlaceId) {
    return place === this.settings.place || this.notebook.isUnlocked(place);
  }

  takePlaceReveal(place: PlaceId) {
    return this.#notebookRewards.takePlaceReveal(place);
  }

  open(screen: ScreenId) {
    if (screen === "fly-book") {
      this.openFlyBook();
      return;
    }
    this.nav.push(screen);
    this.#entered();
  }

  /**
   * Back up a level: from Play to Home, from what Home opened back to Home,
   * and from Home to Play (on the Apple TV, Back at Home leaves for the
   * system before it gets here, as tvOS expects).
   */
  back() {
    if (this.nameCard.isOpen) { this.nameCard.press("back"); return; }
    if (this.#transferPanel) { this.syncAction("transfer-close"); return; }
    if (this.nav.current === "sync" && this.#cloudBlocked) return;
    // A lesson's card stays until the brain has answered: what it waits for is the lesson's point.
    if (this.nav.current === "lesson" && this.lessons.run?.after === undefined) return;
    if (this.sugarOffer) this.#endArrival();
    else if (this.ring.isOpen) this.ring.close();
    else if (this.buildPalette.away.isOpen) this.buildPalette.away.close();
    else if (this.#building) this.#leaveBuild();
    else if (this.nav.current === "play") this.#toHome();
    else if (this.nav.pop()) this.#entered();
    else this.play();
  }

  play() {
    if (this.#cloudBlocked || this.#transferPanel) return;
    // Any launch but the first has arrived: the arrival says so itself when it is over.
    if (!this.#arrival) this.#learn("arrival");
    this.screens.home.forget();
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
    // Back during a lesson ends it, and its card shows what it taught so far.
    if (this.lessons.running && !this.ring.isOpen) {
      this.lessons.stop();
      return;
    }
    this.ring.close();
    this.nav.reset("home");
    this.#entered();
    // New pages since Home was last open, and what an unlock left there (a place, a first lesson): their tiles glow once.
    const news = this.#notebookRewards.news;
    if (this.#notebookGlow || news > this.#newsGlowed) this.screens.home.tile("notebook").glow();
    this.#notebookGlow = false;
    this.#newsGlowed = news;
    for (const tile of this.#homeGlows) this.screens.home.tile(tile).glow();
    this.#homeGlows.clear();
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
      const recap = awayMs >= WELCOME_AFTER_MS ? (this.#awayRecap = newRecap()) : undefined;
      if (recap) {
        this.#returnSlot = this.#followed.slot;
        this.#returnVisit = false;
        this.hud.returning.dismiss();
      }
      for (const { life, slot } of this.#roster) liveAway(life, awayMs / 1000, life.rhythm?.hours ?? 0, sun, slot === this.#returnSlot ? recap : undefined);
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
    this.photos.contextLost();
    for (const photos of this.#finishingPhotos) photos.contextLost();
    this.#momentTarget?.dispose();
    this.#momentTarget = null;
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
    this.builder.enter(id, scene.place);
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
    // The place's postcard comes first; what was seen where the fly was is news in the notebook.
    this.#notebookRewards.travelled(id);
    this.#notebookArrival(id);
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

  #entered() {
    const current = this.nav.current;
    if (current !== "play") {
      if (this.sugarOffer) this.#endArrival();
      this.#buildAfterGoingHome = false;
      this.#leaveBuild();
      this.buildPalette.away.close();
    }
    if (current !== "fly-book") {
      this.#flyBook?.close();
      this.#bookTyped = false;
    }
    this.ui.legacy.visible = current !== "fly-book" && current !== "photo";
    if (current !== "online" && current !== "fly-book" && !this.#transferPanel) this.typing?.end();
    if (current !== "album") this.screens.home.markViewed(current);
    if (current !== "album") this.screens.album.leave();
    if (current === "photo") {
      this.#photoMode ??= new PhotoMode(this.uiKit, {
        back: () => this.back(),
        snap: () => this.#snap(),
        zoom: (direction) => this.#zoomCamera(direction < 0 ? 1 / NOTCH_ZOOM : NOTCH_ZOOM),
        album: (id) => this.openAlbum(id),
        refused: () => this.#refuse(),
        changed: () => this.menuChanged(),
      });
      this.#photoMode.watch(this.photos, this.notebook);
      this.#photoMode.layout(this.shape);
      this.#photoMode.enter(this.devices.pointing);
      this.#photoHintAt = -Infinity;
      this.#photoLift = 0;
      this.#aim.active = false;
    } else if (this.#photoMode?.surface.root.visible) {
      this.photos.cancelSnap();
      this.#photoMode.leave();
    }
    if (!this.nav.stack.includes("photo")) this.#photoMode?.watch(null, null);
    for (const screen of Object.values(this.screens)) if (screen instanceof KitScreen && screen.id !== current) screen.hide();
    if (current === "places") {
      this.#placesScreen ??= new PlacesScreen(this.uiKit, this, loadPostcard);
      this.#placesScreen.enter();
    } else if (this.#placesScreen) {
      this.#placesScreen.dispose();
      this.#placesScreen = null;
    }
    if (current === "notebook") {
      this.#notebookScreen ??= new NotebookScreen(this.uiKit, this);
      this.#notebookScreen.enter();
      this.#notebookRewards.seen();
    } else {
      if (this.nav.stack.includes("notebook")) this.#notebookScreen?.leave();
      else if (this.#notebookScreen) {
        this.#notebookScreen.dispose();
        this.#notebookScreen = null;
      }
      if (current !== "play" && current !== "photo" && current !== "fly-book" && current !== "places") {
        const screen = this.screens[current];
        if (screen instanceof KitScreen) {
          if (screen === this.screens.home) this.screens.home.labelAll(this.shape.coarse || this.devices.current === "touch");
          screen.show();
          // As on the legacy screens: focus shows unless a pointer was last in hand.
          screen.surface.showFocus(!this.devices.pointing);
        }
        screen.enter();
      }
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
    const framed = this.#loading || (current !== "play" && current !== "photo" && this.nav.stack.includes("home"));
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
    this.#leaveBuild();
    this.buildPalette.away.close();
    this.#buildAfterGoingHome = false;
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
      this.#leaveBuild();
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
    this.#buildHere();
    if (living) this.#flock();
    if (living) this.#autoJoin(dt);
    this.#browse(dt);
    const roomTime = this.online?.now ?? 0;
    this.others.sample(roomTime);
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
      this.others.crowd(life.crowd, life.body, life.body);
      life.step(dt, now);
      this.#record(dt);
      this.#liveCompany(dt, now);
    }
    this.#drawOthers(roomTime, dt);
    if (living) {
      const at = Date.now();
      for (const c of this.#roster) this.#tallies.get(c.life)?.update(c.life, at, dt);
      if (this.remembered.due(dt)) this.#keepFlies();
      this.#watchNotebook(dt, at);
      this.photos.update();
      for (let i = this.#finishingPhotos.length - 1; i >= 0; i--) {
        if (!this.#finishingPhotos[i].finish()) this.#finishingPhotos.splice(i, 1);
      }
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
    this.lessons.update(dt, playing && !this.#moving && !this.#loading, this.glyphs, life, this.#here, !!this.online, this.#projectLessonMark());
    if (living) {
      this.fly.update(life.body, life.intent, life.eating, life.hunger.fullness, dt, life.songSide, life.activity === "sleeping");
      this.prints.update(this.fly.model, life.body.onFeet, this.fly.pose.groom > 0.02, life.world, life.pantry, this.time);
    }
    this.online?.send(this.#playerNow());
    const eyes = this.#showEyes();
    const replaying = this.#showWhy();
    const inside = playing && !this.#building && this.hands.current.id === "view" && this.hands.view === "inside";
    this.#frameRoom(eyes, replaying);
    if (this.#building && !this.#buildGesture && !this.builder.moving) director.keepBuildNear(life.body.position);
    if (this.#establishing && (this.wallpaper || (!this.#moving && this.time >= this.#establishedAt - ESTABLISH + ESTABLISH_WIDE))) {
      director.endWhole();
      this.#establishing = false;
    }
    director.update(life.body, dt, inside);
    if (this.nav.current === "photo") this.#clearPhotoView(dt);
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
    this.#buildAim = playing ? this.#pointBuild() : null;
    this.kit.update(this.builder, this.#buildAim, this.#removing, this.handsView.opacity, this.time, stage.light, stage.weather, (stage.current.open ?? 1) >= 1);
    this.fingerView.update(this.finger, this.#floorAt);

    this.#overlay(dt);
    this.#interface(dt);
    this.nameCard.update(dt);
    this.#teach();
    this.#hint.update(dt);
    this.#drawBook(dt);
    this.cards?.update(dt, this.time);

    // With the graphics context lost there is nothing to draw into: the fly lives on, unseen, until it is back.
    if (!this.glLost) {
      stage.beginFrame();
      // A picture is of the world alone: the hand's ring is left out of the frame it is taken from.
      const shot = living && this.photos.wants(this.time, this.#here, this.#framed);
      if (shot) this.handsView.hidePointer();
      const camera = director.camera;
      if (this.#building) {
        this.#buildClearance.show(camera, middle.x, middle.y, middle.z);
        stage.render(camera, dt);
        // The fly's own eyes sample the world later in the frame.
        this.#buildClearance.hide();
      } else stage.render(camera, dt);
      if (shot) {
        // Score the world pass's projection before the eyes or UI draw.
        if (shot === "moment" && this.#building) this.#shootBuildMoment();
        else {
          const assessment = shot === "own" ? this.#assessPhoto(camera) : undefined;
          this.photos.shoot(stage.renderer, stage.frame.width, stage.frame.height, stage.frame.aspect, this.#here, assessment);
        }
        if (shot === "own" && this.nav.current === "photo") {
          this.#photoMode?.flash();
          this.haptics.feel("shutter");
        }
      }
      this.touchLoupe?.update(stage.renderer, this.shape, this.#aim.x, this.#aim.y, this.devices.current === "touch" && this.#controls.holding && this.#aim.onWorld && playing);
      const full = eyes || replaying || inside || this.#building || this.ring.isOpen || this.nav.current === "photo" || this.lessons.lens.alpha > 0;
      // The corner pictures wait for the arrival to be over, as they do for the launch: the first minute is the fly's.
      const screen = this.#loading || this.#arrival || this.#travelBeat || this.time < this.#quietUntil - QUIET_AFTER_ARRIVAL + CORNERS_AFTER_ARRIVAL ? "loading" : this.nav.current;
      const settings = this.settings;
      let eyesWanted = insetWanted(settings.eyesInset, screen, this.wallpaper, full, this.eyes.detail === "off" || brain.status !== "running");
      let nervesNow = nervesWanted(settings.nerves, screen, this.wallpaper, full);
      let statsNow = statsWanted(settings.statsPanel, screen, this.wallpaper, full);
      if (this.#returnHoldsCorners) {
        if (eyesWanted === "show") eyesWanted = "fade";
        if (nervesNow === "show") nervesNow = "fade";
        if (statsNow === "show") statsNow = "fade";
      }
      this.#layCorners();
      const anyCorner = eyesWanted === "show" || nervesNow === "show" || statsNow === "show";
      this.corners.update(dt, anyCorner, this.wallpaper, director.shotChanges);
      const subject = anyCorner && this.wallpaper ? this.#rewardFly : undefined;
      if (subject) this.#projectRewardFly(director.camera, true);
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
      {
        // The arrival holds every print but its first meal's, which goes first, and the rest wait a while after it.
        // Arriving somewhere, the place is seen first, lit; a lesson keeps the screen to itself.
        const held = this.#arrival ? this.#arrival.step !== "fed" || !this.#notebookRewards.awaits(this.#firstMeal) : this.time < this.#quietUntil;
        // The return recap gets a quiet moment before the notebook's prints resume.
        const over = full || this.#building || this.ring.isOpen || this.buildPalette.away.isOpen || this.nameCard.isOpen || this.lessons.running || this.#returnHoldsCorners;
        const show = playing && !held && !this.#loading && !over && !this.#moving && this.time >= this.#establishedAt;
        if (show && this.#notebookRewards.pending) this.#projectRewardFly(director.camera, true);
        const stage = this.#rewardStage;
        stage.show = show;
        stage.now = this.time;
        stage.frame = this.shape;
        stage.hud = this.#hudLayout;
        stage.pointing = this.devices.pointing;
        stage.holdingFood = this.#slot === FOOD_SLOT;
        this.#notebookRewards.update(dt, stage);
        if (this.#notebookRewards.showing) this.#watchAfterReward = this.time + 6;
      }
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
    // The TV's Menu leaves for the system at the root, but not from the name card, which it answers.
    (window as unknown as Record<string, unknown>)[AT_ROOT_PROPERTY] = !this.nameCard.isOpen && (this.#loading || this.nav.atRoot);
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
    return !this.#building && this.hands.current.id === "view" && this.hands.view === "why" && this.nav.current === "play" && !this.wallpaper && !this.#loading && !this.#travelBeat;
  }

  /** The player is looking through the fly's eyes. */
  #showEyes() {
    return !this.#building && this.hands.current.id === "view" && this.hands.view === "eyes" && this.nav.current === "play" && !this.wallpaper && !this.#travelBeat;
  }

  #copyEye() {
    const c = this.director.camera.position;
    this.#eye.x = c.x;
    this.#eye.y = c.y;
    this.#eye.z = c.z;
  }

  #openNotebook(journal: Journal, fly: string) {
    if (this.#cloudBlocked) return;
    const notebook = this.notebook;
    const now = Date.now();
    if (!this.#progress.synced) migrateNotebook(notebook, journal.entries, fly, saveStore.legacy, now);
    const witness = new Witness(notebook, this.photos, this.life, fly, true, journal.entries.map((row) => row.key), this.#rewardPicture);
    this.#witnesses.set(this.life, witness);
    for (const visit of this.#visits) witness.arrived(visit.place, visit.at, visit.time);
    this.#visits.length = 0;
    for (const c of this.#otherLocals) this.#watchCompanion(c.life, c.slot, now);
  }

  #watchCompanion(life: Life, slot: number, at: number) {
    const witness = new Witness(this.notebook, this.photos, life, this.remembered.get(slot)!.id, false, [], this.#rewardPicture);
    this.#witnesses.set(life, witness);
    witness.arrived(this.#here, at, this.time, this.#nightFor(life));
  }

  #notebookArrival(place: PlaceId) {
    if (this.#cloudBlocked) return;
    const at = Date.now();
    if (!this.#witnesses.size) this.#visits.push({ place, at, time: this.time });
    else for (const [life, witness] of this.#witnesses) witness.arrived(place, at, this.time, this.#nightFor(life));
  }

  #watchNotebook(dt: number, at: number) {
    const main = this.#witnesses.get(this.life);
    if (!main || !(dt > 0)) return;
    const frame = this.#notebookFrame;
    const place = frame.place = this.#here;
    frame.dayKey = this.tally.day.date;
    if (this.builder.active) frame.kit = this.builder.pieces;
    else frame.kit = EMPTY_KIT;
    const open = place === "picnic";
    frame.snow = open && this.stage.weather.snow > 0.3;
    const list = this.#otherLocals;
    const peers = this.#notebookPeers;
    peers[0] = this.life;
    for (let i = 0; i < list.length; i++) peers[i + 1] = list[i].life;
    peers.length = list.length + 1;
    if (this.notebook.state.today?.date !== frame.dayKey) {
      this.notebook.watchDay(frame.dayKey, this.#currentSightings(), at);
    }
    this.#watchFly(main, this.life, this.#felt, this.bubbles.brushed > 0, dt, at);
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const witness = this.#witnesses.get(c.life);
      if (witness) this.#watchFly(witness, c.life, c.felt, this.bubbles.brushedBy[i] > 0, dt, at);
    }
  }

  #currentSightings() {
    const daily = this.#sightingContext;
    daily.place = this.#here;
    daily.period = this.#nightFor(this.life) ? "night" : "day";
    daily.company = this.#otherLocals.length > 0 || this.life.crowd.count > 0;
    daily.building = this.builder.active;
    const table = this.online?.pantry;
    daily.meals = table !== this.life.pantry || !table.confirmed;
    return daily;
  }

  readonly #returnedOnto = (piece: PieceKind, entry: NotebookEntry | undefined) => {
    if (this.#returnedPieces.has(piece)) return;
    this.#returnedPieces.add(piece);
    if (entry && !this.notebook.state.grants[entry.id]) return;
    this.photos.preview(this.time, this.#here, this.life, this.#notebookRewards.onPiece(piece, this.time));
  };

  #nightFor(life: Life) {
    const hours = life.rhythm?.hours ?? 12;
    const sun = this.outside.sunTimes ?? SUMMER;
    return hours < sun.sunrise || hours >= sun.sunset;
  }

  #watchFly(witness: Witness, life: Life, felt: Felt, bubble: boolean, dt: number, at: number) {
    const frame = this.#notebookFrame;
    const { body } = life;
    frame.night = this.#nightFor(life);
    frame.rain = !!felt.rain;
    frame.leaf = !!felt.leaf;
    frame.shadow = !!felt.shadow;
    frame.bubble = bubble;
    frame.gust = frame.place === "picnic" && felt.air.x ** 2 + felt.air.z ** 2 >= 50 ** 2;
    frame.featherFace = !!felt.featherFace;
    frame.onFinger = body.onFeet && this.finger.isFinger(body.surface.solid);
    frame.carried = this.finger.speed > 1 && this.finger.carries(body);
    const ball = this.hands.ball;
    const p = body.position;
    frame.swoop = body.events.jumped && ball.active && ball.t <= SWOOP_DIVE + SWOOP_HOLD &&
      Math.hypot(ball.position.x - p.x, ball.position.y - p.y, ball.position.z - p.z) < 140;
    const watching = this.#returnVisit && life === this.life && this.#followed.slot === this.#returnSlot && this.#returnInPlay();
    witness.watch(frame, dt, at, this.time, watching ? this.#returnedOnto : undefined);
  }

  /** Reads the feather's contribution before it is mixed with other contacts. */
  #featherFace(body: FlyBody, contacts: Contacts, index: number) {
    if (contacts.count === index) return false;
    const parts = this.#featherParts;
    parts.fill(0);
    press(body, contacts.x[index], contacts.y[index], contacts.z[index], contacts.reach[index], contacts.strength[index], parts);
    // The eyes and the front of the head are first in TOUCH_PARTS.
    return parts[0] > 0 || parts[1] > 0 || parts[2] > 0 || parts[3] > 0;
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

  /** Draws every fly after its body has moved, using the same remote poses as the crowds. */
  #drawOthers(roomTime: number, dt: number) {
    const camera = this.director.camera;
    const pixels = this.shape.height * camera.zoom / (2 * Math.tan((camera.fov * Math.PI) / 360));
    this.others.draw(roomTime, dt, camera.position, pixels, this.life.body);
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
      const feather = contacts.count;
      hands.touch(life.body, contacts);
      felt.featherFace = this.#featherFace(life.body, contacts, feather);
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
      this.others.crowd(life.crowd, life.body, this.life.body);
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
    const feather = contacts.count;
    hands.touch(this.life.body, contacts);
    felt.featherFace = this.#featherFace(this.life.body, contacts, feather);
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
    return (current === "play" || current === "home" || current === "photo") &&
      !this.#cloudBlocked && !this.#transferPanel && !this.#loading && !this.#arrival && !this.nameCard.isOpen &&
      !this.lessons.running && !this.ring.isOpen && !this.#building && !this.life.eating &&
      this.time >= this.#watchAfterReward;
  }

  #input(dt: number) {
    const { remote, devices } = this;
    const { pointers, keyboard, pads } = this.#inputs;
    const nowMs = performance.now();
    pads?.poll(dt, nowMs, (this.nav.current !== "play" && this.nav.current !== "photo") || this.#loading || this.buildPalette.away.isOpen);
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
      !this.#grip && !this.#buildGesture && !this.#controls.pressed && !this.director.held && !keyboard?.holding) {
      if (current === "photo") this.back();
      if (current === "home") this.play();
      this.#startWallpaper();
    }
    this.uiAlpha += ((this.wallpaper ? 0 : 1) - this.uiAlpha) * Math.min(1, dt * (this.wallpaper ? 1.2 : 6));

    if (this.#loading) {
      // The name card takes the buttons and the pointer while it asks.
      if (this.nameCard.isOpen) {
        for (const press of remote.presses) this.nameCard.press(press.button as KitButton, press.repeat);
        if (pointers) for (const g of pointers.gestures) this.#gesture(g);
        remote.presses.length = 0;
        return;
      }
      // Otherwise a press or a tap retries a brain that failed, cuts the arrival's opening short, or, waiting for the brain, goes into Play to look round.
      const failed = this.brain.status === "failed";
      const touched = remote.touch.touching && !this.#touchWas;
      this.#touchWas = remote.touch.touching;
      // A thumb coming to rest on the remote's surface is only Try again: it doesn't cut the arrival short.
      let select = touched && failed;
      for (const press of remote.presses) if (press.button === "select" && !press.repeat) select = true;
      if (pointers) for (const g of pointers.gestures) {
        if (g.type === "up" && g.tap && (!failed || this.#hitAt(g.x, g.y)?.kind === LOADING_HITS.retry)) select = true;
      }
      if (select) {
        if (failed) this.retryBrain();
        else if (this.#arrival?.step === "wake") this.#arrival.explore();
        else this.#arrival?.hurry();
      }
      remote.presses.length = 0;
      return;
    }
    for (const press of remote.presses) {
      const screen = this.nav.current;
      if (screen === "play") {
        if (this.nameCard.isOpen) this.nameCard.press(press.button as KitButton, press.repeat);
        else if (this.sugarOffer) {
          if (press.repeat) continue;
          if (press.button === "select") this.#offerTaken();
          else if (press.button === "back") this.back();
          else if (press.button === "up" || press.button === "playPause") this.#openRing(false);
        } else if (this.ring.isOpen) this.ring.press(press.button as KitButton, press.repeat);
        else if (this.buildPalette.away.isOpen) this.buildPalette.away.press(press.button, press.repeat);
        else if (this.#building) this.#buildPress(press.button, press.repeat);
        else this.#playPress(press.button, press.repeat);
      } else if (screen === "photo") {
        this.#photoMode?.press(press.button, press.repeat);
      } else if (press.button === "playPause" && !press.repeat) {
        // Play/Pause plays, or carries on, from anywhere outside Play, as on any TV.
        this.play();
      } else if (screen === "fly-book") this.#flyBook?.press(press.button, press.repeat);
      else if (screen === "notebook") this.#notebookScreen?.press(press.button, press.repeat);
      else if (screen === "places") this.#placesScreen?.press(press.button, press.repeat);
      else if (screen === "album") this.screens.album.press(press.button, press.repeat);
      else this.screens[screen].press(press.button, press.repeat);
    }
    if (this.#buildUndoHeld && !remote.held.has("playPause")) {
      this.#buildUndoHeld = false;
      if (!this.builder.cancelMove()) this.#buildHistory(true);
    }
    this.#stepCompanionShortcut(dt);
    const paging = this.nav.current === "notebook" ? this.#notebookScreen : this.nav.current === "places" ? this.#placesScreen : this.nav.current === "album" ? this.screens.album : null;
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
    const playing = this.nav.current === "play" && !this.wallpaper && !this.nameCard.isOpen && !this.sugarOffer;
    if (keyboard && playing && !this.buildPalette.away.isOpen) {
      for (const action of keyboard.actions) {
        if (action.kind !== "slot") this.#home();
        else if (!this.#building) this.#takeSlot(action.index);
      }
    }
    const photo = this.nav.current === "photo";
    if ((playing || photo) && (remote.dx !== 0 || remote.dy !== 0)) {
      // The Ring open, a swipe or the stick points at a slot. A way of looking in hand, the hand has nothing to do, so a swipe turns the camera, as a drag does.
      if (this.ring.isOpen) this.ring.aim(remote.dx, remote.dy);
      else if (!this.buildPalette.away.isOpen) {
        if (photo || this.hands.current.id === "view") this.#turnCamera(-remote.dx * SWIPE_ROUND, -remote.dy * SWIPE_UP);
        else {
          if (this.#building) {
            this.#buildHover = true;
            this.#aim.active = false;
          }
          this.#movePointer(remote.dx, remote.dy);
        }
      }
    }
    if ((playing || photo) && !this.buildPalette.away.isOpen) this.#steer(dt);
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
    if (this.#building) this.director.turnBy(yaw, pitch);
    else if (this.#showWhy()) this.why.scrub(-yaw / DRAG_ROUND);
    else if (!this.#showEyes()) this.director.turnBy(yaw, pitch);
  }

  /** The camera brought in or taken out by hand; the View tool shows the view it is nearest. */
  #zoomCamera(factor: number) {
    if (this.#showEyes()) return;
    const director = this.director;
    director.zoomBy(factor);
    if (!this.#building) this.#viewFollows();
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
    if (this.#building) {
      this.director.recentreBuild(this.life.body.position);
      return;
    }
    if (this.#showEyes()) return;
    this.director.home();
    this.#viewFollows();
  }

  /** The kinds the slot in hand offers, as the notebook has unlocked them: worked out again only when that may have changed. */
  #offer() {
    const key = `${this.#slot}:${this.notebook.state.unlocks.length}`;
    if (key === this.#kindsKey) return;
    this.#kindsKey = key;
    this.#kinds = kindsOf(SLOTS[this.#slot], (id) => this.notebook.isUnlocked(id));
    this.#kindItems = this.#kinds.map((k) => ({ id: `${k.tool}:${k.variant}`, icon: k.icon, label: k.label }));
  }

  /** Which of the slot's kinds is in hand, or -1. */
  get #heldKind(): number {
    const hands = this.hands;
    return this.#kinds.findIndex((k) => k.tool === hands.tool && (k.photo ? this.#cameraFraming() : k.variant === hands.variants[k.tool]));
  }

  #projectLessonMark() {
    const run = this.lessons.run;
    if (run?.phase !== "running" || !this.life.body.onFeet) return false;
    const p = this.#ndc.set(run.mark.x, run.mark.y, run.mark.z).project(this.director.camera);
    return Math.abs(p.x) < 0.98 && Math.abs(p.y) < 0.98 && Math.abs(p.z) <= 1;
  }

  /** Where a running lesson's mark is on the canvas, as shares across and down, for scripts to tap it. */
  #lessonMark() {
    if (!this.#projectLessonMark()) return "";
    return `${((this.#ndc.x + 1) / 2).toFixed(4)},${((1 - this.#ndc.y) / 2).toFixed(4)}`;
  }

  get homeJournal() { return this.photos.journal; }

  get homeBadge() {
    this.#syncBadge();
    return this.#badge;
  }

  /** Set out the tool, offer a destination, or follow the fly so the player can watch. */
  trySighting(entry: NotebookEntry) {
    if (this.nav.current !== "home" || this.#loading) return;
    const setup = this.notebookTry(entry);
    if (setup) setup.run();
    else {
      this.play();
      if (entry.detector.kind === "piece") this.#takeSlot(BUILD_SLOT);
      else if (entry.id === "climb" && this.#canBuild) {
        const piece = this.notebook.isUnlocked("ramp") ? "ramp" : "crumb";
        this.#takeSlot(BUILD_SLOT);
        const index = this.builder.availablePieces().indexOf(piece);
        if (this.#building && index >= 0) this.buildPalette.choose(index);
      } else {
        this.#slot = slotOf("view");
        this.hands.chooseTool(TOOLS.findIndex((tool) => tool.id === "view"));
      }
    }
    if (this.screen !== "play") return;
    if (!this.#building) {
      this.director.setView("follow");
      this.hands.chooseView("follow");
      this.#home();
    }
    this.hud.toast.show({ icon: entryIcon(entry), text: entry.hint });
  }

  /** A lesson's sugar or ball in hand. */
  #holdFor(kind: LessonKind) {
    this.#takeSlot(SLOTS.findIndex((s) => s.id === (kind === "sweet" ? "food" : "ball")));
    const sugar = this.#kinds.findIndex((k) => TOOLS[k.tool].id === "feed" && TOOLS[k.tool].variants[k.variant].id === "sugar");
    if (kind === "sweet" && sugar >= 0) this.#holdKind(sugar);
  }

  /** Takes a slot of the Ring into the hand (the Ring, or a number key), with the kind it last held. */
  #takeSlot(slot: number) {
    if (slot < 0 || slot >= SLOTS.length) return;
    if (slot === BUILD_SLOT) {
      this.#enterBuild();
      return;
    }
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
    if (!kind.photo && hands.variants[kind.tool] !== kind.variant && hands.fixed.has(id)) {
      this.#refuse();
      return;
    }
    const wasWhy = hands.current.id === "view" && hands.view === "why";
    hands.chooseTool(kind.tool);
    this.#slotHeld[this.#slot] = { tool: kind.tool, variant: kind.variant };
    // Choosing what to hold is using the hand too: an unlocked food doesn't take it from under a player stepping through the kinds.
    this.#usedAt = this.time;
    if (kind.photo) {
      if (!this.#cameraFraming()) hands.chooseView("follow");
      this.ring.close();
      this.open("photo");
    } else if (hands.variants[kind.tool] !== kind.variant) {
      hands.variants[kind.tool] = kind.variant;
      hands.events.variantChanged = true;
      this.#variantChanged();
    } else if (id === "view") {
      if (!wasWhy && hands.view === "why") this.why.open(this.recorder);
      this.#syncCamera();
    }
    this.#shown = -2;
  }

  #cameraFraming() {
    return (VIEWS as readonly string[]).includes(this.hands.view);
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
    if (this.#arrival?.step === "wake" || this.#arrival?.step === "offer") this.#endArrival();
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
    this.ring.open(x, y, this.#slot, !this.#atHome || this.#here !== this.settings.place, !pointer && !this.devices.pointing);
    this.#controls.spend();
    this.#learn("ring");
  }

  /**
   * The launch, frame by frame: the picture up from black on the cameraman's
   * shot, then Play's camera easing in from it. The first time, the arrival
   * (arrival.ts) instead: the whole place, the camera finding the fly, its
   * name, the Ring on sugar, the first meal. The brain wakes behind either,
   * the world and the fly in view the whole time.
   */
  #launch(dt: number) {
    const brain = this.#primary.life.brain;
    const awake = brain.status === "running";
    this.#wake(dt, awake);
    const a = this.#arrival;
    if (!a) {
      if (!this.#moving && this.time < LAUNCH_FADE + 0.1) {
        const k = Math.min(1, this.time / LAUNCH_FADE);
        this.stage.veil = 1 - k * k * (3 - 2 * k);
      }
      if (this.#loading && brain.status !== "failed" && this.time >= LAUNCH_HOLD) this.#enterPlay();
      if (this.#nameOfferIn > 0 && !this.#loading && this.nav.current === "play" && !this.wallpaper && !this.ring.isOpen) {
        this.#nameOfferIn -= dt;
        if (this.#nameOfferIn <= 0) this.#askName();
      }
      return;
    }
    if (a.update(dt, awake)) {
      // A fly iCloud brought from another screen has been met before: its arrival was there.
      if (!this.#freshFly()) {
        this.#endArrival();
        this.#enterPlay();
        return;
      }
      this.#askName();
    }
    if (!this.#moving && a.step === "dawn") this.stage.veil = a.veil;
    this.director.launch = a.wide ? "wide" : this.#loading ? "near" : null;
    if (this.#loading && !a.filming && brain.status !== "failed") this.#enterPlay();
    if (this.hands.events.dropped) {
      a.dropped();
      this.#closeOffer();
      // The drop is answered at once, where it landed: the meal is the fly's, whenever it comes.
      const p = this.hands.pointer;
      const ndc = this.#ndc.set(p.x, p.y, p.z).project(this.director.camera);
      const { width, height } = this.shape.design;
      if (ndc.z < 1) this.#notebookRewards.sparkleAt((ndc.x * 0.5 + 0.5) * width, (0.5 - ndc.y * 0.5) * height);
    }
    if (a.spent) {
      this.#endArrival();
      return;
    }
    const latest = this.notebook.latest;
    if (!this.#firstMeal && latest !== this.#latestBefore && latest?.startsWith("meal:")) this.#firstMeal = latest;
    if (a.step === "offer" || a.step === "meal") {
      if (a.step === "offer" && a.inStep > OFFER_AFTER && !this.#loading && this.nav.current === "play"
        && !this.sugarOffer && !this.ring.surface.root.visible && !this.#building && !this.buildPalette.away.isOpen && !this.wallpaper) this.#offerSugar();
      // Its first meal, as the notebook saw it: a real bite, whenever the brain takes one (and, if it found food before it was offered any, the next).
      this.#eatingFor = this.#primary.life.eating ? this.#eatingFor + dt : this.#eatingFor;
      if (this.#firstMeal && this.#eatingFor > EATEN_BEFORE_PRINT) {
        a.ate();
        this.#closeOffer();
        this.#notebookRewards.lead(this.#firstMeal);
      }
    } else if (a.step === "fed" && a.inStep > 0.6 && !this.#notebookRewards.awaits(this.#firstMeal)) {
      // The entry has been shown: the way to it glows once, and the arrival is over.
      this.hud.beckonHome(this.devices.pointing ? null : backGlyph(this.devices.current));
      this.#notebookGlow = true;
      this.#endArrival();
    }
  }

  /** The waking pill while the brain is on its way (longer than a moment), and a note if it couldn't be kept for next time. */
  #wake(dt: number, awake: boolean) {
    const brain = this.#primary.life.brain;
    const arriving = arrival(brain);
    this.#wakingFor = awake || brain.status === "failed" ? 0 : this.#wakingFor + dt;
    const step = this.#arrival?.step;
    const show = this.#wakingFor > WAKING_AFTER && !this.wallpaper && !this.nameCard.isOpen && step !== "dawn" && (this.#loading || this.nav.current === "play");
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
    // The arrival's name lands on the badge as Play comes in.
    if (this.#arrival) this.hud.greet();
    // Asked once the game is up, not over the opening: the first time, the TV asks whether it may know where it is. The arrival asks after the first meal.
    if (!this.#arrival) this.outside.begin();
  }

  /** A fly new enough to arrive: a few hours old at most, and never yet fed in the notebook. */
  #freshFly() {
    const fly = this.remembered.get(0);
    if (!fly || Date.now() - fly.born > ARRIVAL_YOUNGER) return false;
    for (const id in this.notebook.state.grants) if (id.startsWith("meal:")) return false;
    return true;
  }

  /** A fly met before names were asked, still with the name it was given: asked once, a moment into Play. */
  #offerName() {
    if (this.#learned.name) return;
    const fly = this.remembered.get(0);
    // Named in its book already.
    if (!fly || fly.name !== suggestedName(fly.id)) this.#learn("name");
    else this.#nameOfferIn = 2.5;
  }

  #askName() {
    const fly = this.remembered.get(0);
    if (!fly) return;
    this.#nameOfferIn = -1;
    this.nameCard.open(fly.name, this.#primary.life.mirrored);

    this.menuChanged();
  }

  /** The name card's check: the name shown is the fly's. */
  #named(name: string) {
    const fly = this.remembered.get(0);
    if (fly && name !== fly.name) this.remembered.rename(0, name, this.#primary.life, this.#here, Date.now());
    this.#learn("name");
    this.#arrival?.named(this.#primary.life.brain.status === "running");

    this.menuChanged();
  }

  #offerSugar() {
    this.#takeSlot(FOOD_SLOT);
    const sugar = this.#kinds.findIndex((k) => TOOLS[k.tool].variants[k.variant]?.id === "sugar");
    this.#holdKind(Math.max(0, sugar));
    this.hands.release();
    this.#letGo();
    const bubble = this.#sugarButton;
    bubble.surface.root.visible = true;
    this.hud.home.icon = "back";
    popIn(bubble.root, 0.6, MOTION.spring.response, MOTION.spring.damping);
  }

  #placeOffer() {
    const { cx, hand, width } = this.#hudLayout;
    const w = Math.min(192, width - 24);
    this.#sugarButton.place(cx - w / 2, hand.y + (hand.h - SIZE.pill) / 2, w, SIZE.pill);
  }

  /**
   * An unlock's new thing has reached where it is used: a food is in hand
   * (at once if food is held), a piece is chosen the next time Build opens, a
   * place or a first lesson waits behind its tile on Home, which glows.
   */
  #handOver(id: string) {
    if (isPlaceId(id)) this.#homeGlows.add("places");
    else if (id === LESSONS_UNLOCK) this.#homeGlows.add("lessons");
    else if ((PIECE_KINDS as readonly string[]).includes(id) || id.startsWith("blueprint-")) {
      this.#handedPiece = id;
      this.#buildUnlocks = -1;
    } else {
      const kind = kindsOf(SLOTS[FOOD_SLOT], (unlock) => this.notebook.isUnlocked(unlock)).find((k) => TOOLS[k.tool].variants[k.variant]?.id === id);
      if (!kind) return;
      // Holding food and between uses, it is in hand at once; otherwise it is what the Food slot gives next, and what the player is doing is left alone.
      if (this.#slot === FOOD_SLOT && this.time - this.#usedAt > HAND_OVER_IDLE && this.nav.current === "play" && !this.#building && !this.ring.isOpen) {
        this.#holdKind(this.#kinds.findIndex((k) => k.tool === kind.tool && k.variant === kind.variant));
      } else if (this.#slot !== FOOD_SLOT) this.#slotHeld[FOOD_SLOT] = { tool: kind.tool, variant: kind.variant };
    }
  }

  #offerTaken() {
    const a = this.#arrival;
    if (!this.sugarOffer || !a) return;
    this.#closeOffer();
    a.accepted();
    this.#useTool();
    // Round to the side already in view so the fly's head and the sugar are both visible during the meal.
    const body = this.life.body;
    const side = Math.sin(this.director.yaw - body.yaw) >= 0 ? MEAL_SIDE : -MEAL_SIDE;
    if (this.hands.events.dropped) this.director.lookFrom(body.yaw + side);
  }

  #closeOffer() {
    const offer = this.sugarOffer;
    if (!offer) return;
    offer.root.visible = false;
    this.hud.home.icon = "home";
    // A button can dismiss the offer while a pointer is still down on it.
    this.#letGo();
  }

  #endArrival() {
    this.#closeOffer();
    this.#arrival?.finish();
    this.#arrival = null;
    this.#quietUntil = this.time + QUIET_AFTER_ARRIVAL;
    this.director.launch = null;
    this.#learn("arrival");
    if (this.#placeEntryWaits) {
      this.#placeEntryWaits = false;
      this.#notebookArrival(this.#here);
    }
    this.outside.begin();
    this.menuChanged();
  }

  /**
   * The one hint at a time, a glyph where its action happens, until it has
   * been done (docs/design.md, "Look", teaching), and never with Hints off:
   * The arrival's sugar at the hand and, when first met, following a
   * companion (at its dot, for a pointer).
   * Build mode teaches its own steps (ui/shell/build.ts),
   * and Photo mode shows its framing; both with the same glyphs.
   */
  #teach() {
    let icon: IconId | null = null;
    const at = this.#hintAt;
    if (this.settings.hints && !this.#loading && !this.wallpaper && !this.#travelBeat && this.nav.current === "play" && !this.nameCard.isOpen) {
      const a = this.#arrival;
      const hands = this.hands;
      const glyph = selectGlyph(this.devices.current);
      if (this.sugarOffer || this.ring.isOpen) {
        // The offer has its own glyph, and the Ring needs room for its slots.
      } else if (a?.remind && hands.current.id === "feed") {
        icon = glyph;
        this.#onScreen(hands.pointer.x, hands.pointer.y, hands.pointer.z, at);
      } else if (!a && this.devices.pointing && this.#mates.length > 0 && !this.#learned.company && this.hud.badge.mateAt(0, at)) {
        icon = glyph;
      }
    }
    this.#hint.show(icon, at[0], at[1]);
  }

  readonly #hintAt: [number, number] = [0, 0];

  /** Where a point in the world is on the screen, design units, into `out`. */
  #onScreen(x: number, y: number, z: number, out: [number, number]) {
    const ndc = this.#ndc.set(x, y, z).project(this.director.camera);
    const { width, height } = this.shape.design;
    out[0] = (ndc.x * 0.5 + 0.5) * width;
    out[1] = (0.5 - ndc.y * 0.5) * height;
  }

  /** Uses the tool in hand where the pointer is, as Select does. */
  #useTool() {
    if (this.#waitingForOffer) return;
    const hands = this.hands;
    if (hands.current.id === "finger") {
      this.finger.use();
        return;
    }
    this.#copyEye();
    // The arrival's food lands at the fly's mouth, wherever it has walked since the hand last caught up.
    if (this.#arrival && hands.current.id === "feed") hands.catchUp(this.life.body);
    hands.update(0, { use: true, holding: true, eye: this.#eye, mirrored: this.life.mirrored }, this.life.body, this.life.pantry);
    if (hands.events.blocked) this.#refuse();
    this.#usedAt = this.time;
  }

  /** Takes a photo of the world as the camera shows it now, for the journal. */
  #snap() {
    if (!this.photos.snap()) {
      this.#refuse();
      return;
    }
  }

  #photoSpeed() {
    const { life } = this;
    const v = life.body.velocity;
    const carrySpeed = this.finger.carries(life.body) ? this.finger.speed : 0;
    return Math.max(Math.hypot(v.x, v.y, v.z), carrySpeed) / FLY_LENGTH;
  }

  #clearPhotoView(dt: number) {
    const { director, life } = this;
    if (director.pinned || this.#moving) return;
    const camera = director.camera;
    const model = this.fly.model;
    const airborne = !life.body.onFeet;
    const current = this.#photoPreview.score(camera, model, life.world, airborne, 0, this.#foodOcclusion)!;
    const clear = current.visibility >= 0.99;
    if (!current.inFrame || clear && this.#photoLift < 0.01) {
      this.#photoLift = 0;
      return;
    }
    const at = life.body.position;
    const focus = this.#momentEye.set(at.x, at.y + FLY_LENGTH * 0.3, at.z);
    const original = this.#momentRay.copy(camera.position);
    const dx = original.x - focus.x, dz = original.z - focus.z;
    const run = Math.hypot(dx, dz);
    if (run < 0.01) return;
    const rise = original.y - focus.y;
    const reach = Math.hypot(run, rise);
    const pitch = Math.atan2(rise, run);
    const rotation = this.#photoRotation.copy(camera.quaternion);
    // Keep the correction while the original view is blocked, then return
    // gradually to the player's angle once the path clears.
    const first = clear ? pitch + this.#photoLift * Math.exp(-dt / 0.25)
      : Math.min(1.5, Math.max(0.65, pitch + Math.max(this.#photoLift, 0.18)));
    for (let tilt = first; tilt < 1.51; tilt += 0.18) {
      const k = reach * Math.cos(tilt) / run;
      camera.position.set(focus.x + k * dx, focus.y + reach * Math.sin(tilt), focus.z + k * dz);
      camera.lookAt(focus);
      camera.updateMatrixWorld();
      const candidate = this.#photoPreview.score(camera, model, life.world, airborne, 0, this.#foodOcclusion)!;
      if (candidate.inFrame && candidate.visibility >= 0.99) {
        this.#photoLift = tilt - pitch;
        return;
      }
      if (clear) break;
    }
    this.#photoLift = 0;
    camera.position.copy(original);
    camera.quaternion.copy(rotation);
    camera.updateMatrixWorld();
  }

  #scorePhoto(camera: THREE.Camera) {
    const { life, stage } = this;
    return scoreFraming(camera, this.fly.model.photoPose(), life.world, this.#photoSpeed(), life.body.turnRate, stage.veil, this.#foodOcclusion);
  }

  #assessPhoto(camera: THREE.PerspectiveCamera) {
    const { life } = this;
    const score = this.#scorePhoto(camera);
    const witness = this.#witnesses.get(life);
    let matches: string[] = [];
    if (witness && !this.#moving && score.visibility >= 0.6 && score.fill >= 0.05) {
      matches = witness.photoMatches(this.#notebookFrame, this.#photoCompany(camera, life));
    }
    return { score, matches };
  }

  #photoCompany(camera: THREE.PerspectiveCamera, life: Life) {
    let sight: ReturnType<typeof photoSight> | undefined;
    const at = life.body.position;
    const origin = this.#momentEye.set(at.x, at.y + FLY_LENGTH * 0.3, at.z).project(camera);
    const rows = this.stage.worldRows;
    const sample = this.#photoAt;
    return (position: Vec3, peer?: Life) => {
      let rendered: Vec3 | undefined;
      let yaw = peer?.body.yaw ?? 0;
      if (peer) {
        rendered = peer === this.life ? this.fly.root.position
          : this.others.companyPosition(this.#otherLocals.findIndex((c) => c.life === peer));
      } else {
        // The crowd is sampled before the step. Check where the matching
        // neighbour is actually drawn in this frame, including online interpolation.
        let best = (FLY_LENGTH * 0.5) ** 2;
        for (let i = 0; i < this.#otherLocals.length; i++) {
          const c = this.#otherLocals[i];
          if (c.life === life) continue;
          const p = this.others.companyPosition(i);
          if (!p) continue;
          const d = (p.x - position.x) ** 2 + (p.y - position.y) ** 2 + (p.z - position.z) ** 2;
          if (d >= best) continue;
          best = d;
          rendered = p;
          yaw = c.life.body.yaw;
        }
        if (life !== this.life) {
          const p = this.fly.root.position;
          const d = p.distanceToSquared(position);
          if (d < best) {
            best = d;
            rendered = p;
            yaw = this.life.body.yaw;
          }
        }
        for (const other of this.others.list) {
          if (!other.present) continue;
          const p = other.position;
          const d = (p.x - position.x) ** 2 + (p.y - position.y) ** 2 + (p.z - position.z) ** 2;
          if (d >= best) continue;
          best = d;
          rendered = p;
          yaw = other.state.yaw;
        }
      }
      if (!rendered) return false;
      sample.set(rendered.x, rendered.y + FLY_LENGTH * 0.3, rendered.z);
      const ndc = this.#momentRay.copy(sample).project(camera);
      if (Math.abs(ndc.x) > 0.84 || Math.abs(ndc.y) > 0.84 || Math.abs(ndc.z) >= 1) return false;
      const long = pixelsLong(camera, sample, FLY_LENGTH, rows);
      const separation = Math.hypot((ndc.x - origin.x) * this.stage.frame.aspect, ndc.y - origin.y) * rows / 2;
      if (long < 18 || separation < long * 0.9) return false;
      const visible = sight ??= photoSight(camera, life.world, this.#foodOcclusion);
      if (!visible(sample)) return false;
      // Both ends of the other fly need to read as a distinct silhouette.
      const dx = Math.sin(yaw) * FLY_LENGTH * 0.34;
      const dz = Math.cos(yaw) * FLY_LENGTH * 0.34;
      return visible(sample.set(rendered.x + dx, rendered.y + FLY_LENGTH * 0.3, rendered.z + dz))
        && visible(sample.set(rendered.x - dx, rendered.y + FLY_LENGTH * 0.3, rendered.z - dz));
    };
  }

  #frameBuildMoment(life: Life) {
    const camera = this.#momentCamera ??= new THREE.PerspectiveCamera();
    const scene = this.stage.current.camera;
    if (life.world !== this.#momentWorld) {
      this.#momentCameraman = new Cameraman(life.world, camera, scene, { across: 0, low: 0 });
      this.#momentWorld = life.world;
    }
    camera.aspect = this.stage.frame.aspect;
    camera.near = 0.5;
    camera.far = scene.reach ?? 4000;
    camera.updateProjectionMatrix();
    this.#momentCameraman!.still(life.body, scene);
    return camera;
  }

  #shootBuildMoment() {
    const stage = this.stage;
    const { renderer, frame } = stage;
    const { w, h } = pictureSize(frame.aspect, this.photos.keeping.auto);
    if (this.#momentTarget?.samples !== stage.worldSamples) {
      this.#momentTarget?.dispose();
      this.#momentTarget = stage.createWorldTarget(w, h);
    }
    const target = this.#momentTarget!;
    target.setSize(w, h);
    renderer.setRenderTarget(target);
    renderer.clear(true, true, false);
    stage.renderPasses(this.#momentCamera!);
    this.photos.shoot(renderer, w, h, frame.aspect, this.#here);
    renderer.setRenderTarget(null);
  }

  get playHitOwner() {
    const offer = this.sugarOffer;
    if (offer) return offer.owner;
    if (this.ring.isOpen) return "ring";
    if (this.buildPalette.away.isOpen) return "build-away";
    return this.#building ? "build-mode" : "play";
  }

  /** What was drawn under a point on the screen (0 to 1 across and down), if the overlay shows what is current. */
  #hitAt(x: number, y: number): Hit | null {
    const owner = this.nameCard.isOpen ? "name" : this.#loading ? "loading" : this.nav.current === "play" ? this.playHitOwner : this.nav.current;
    const { width, height } = this.shape.design;
    // Play targets already take a finger; padding them steals taps on the nearby world.
    const slop = this.nav.current === "play" || this.nav.current === "photo" ? 0 : touchSlop(this.shape);
    // Cards are over the legacy overlay: a screen's own cards first, mapped through where they are now.
    const hitOwner = owner === "fly-book" ? this.#flyBook?.hitOwner ?? owner : owner;
    const card = this.ui.hitAt(x * width, y * height, slop, hitOwner);
    if (card) return card.screen;
    if (owner === "sugar-offer") {
      const back = this.ui.hitAt(x * width, y * height, 0, "play")?.screen;
      return back?.kind === KIT_HIT && back.id === "home" ? back : null;
    }
    const hits = this.overlay.hits;
    if (hits.owner !== owner) return null;
    const hit = hits.at(x * width, y * height, slop);
    return hit?.kind === "panel" && this.nav.current === "play" ? null : hit;
  }

  // A touchscreen has no Back key, so the offer borrows the HUD's navigation button.
  readonly #offerPointer = {
    point: (point: Point) => {
      this.#sugarButton.surface.point(point);
      this.hud.surface.point(point);
    },
  };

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
    if (this.nameCard.isOpen) {
      this.#aim.active = false;
      this.#screenGesture(g, this.nameCard);
      return;
    }
    if (this.nav.current === "play" && this.sugarOffer) {
      this.#screenGesture(g, this.#offerPointer);
      return;
    }
    if (this.nav.current === "photo") {
      if (g.type === "down" && g.button === 2) {
        this.back();
        this.#grip = { kind: "spent" };
      } else this.#controls.gesture(g, this.#target, this.devices.current === "mouse");
      return;
    }
    if (this.nav.current === "play" && !this.ring.isOpen) {
      if (this.buildPalette.away.isOpen) {
        this.#screenGesture(g, this.buildPalette.away);
        return;
      }
      if (this.#building) {
        this.#buildPoint(g);
        return;
      }
    }
    if (this.nav.current !== "play" || this.ring.isOpen) {
      this.#aim.active = false;
      const current = this.nav.current;
      this.#screenGesture(g, current === "play" ? this.ring : current === "notebook" ? this.#notebookScreen : current === "places" ? this.#placesScreen : current === "fly-book" ? null : this.screens[current]);
      return;
    }
    if (this.#waitingForOffer) {
      // Home and the fly book remain available while world gestures wait for the offer.
      this.#screenGesture(g, this.hud.surface);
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

  #cancelBuildDrag() {
    if (this.#buildGesture?.dragging && this.#buildGesture.kind === "piece") this.builder.cancelMove();
    this.#buildGesture = null;
    this.#overBuildBin = this.#buildEdge = false;
    this.director.held = false;
    const p = this.#point;
    p.type = "cancel";
    p.hit = null;
    this.buildPalette.surface.point(p);
  }

  #buildPoint(g: Gesture) {
    const palette = this.buildPalette;
    const shape = this.shape;
    if (g.type === "cancel" || g.type === "pinchEnd") {
      this.#cancelBuildDrag();
      return;
    }
    if (g.type === "pinch") {
      this.#aim.active = false;
      this.#zoomCamera(1 / g.scale);
      this.#turnCamera(-g.dx * DRAG_ROUND, -g.dy * DRAG_UP);
      return;
    }
    const p = this.#point;
    const hit = "x" in g ? this.#hitAt(g.x, g.y) : null;
    p.type = g.type === "leave" ? "hover" : g.type;
    p.x = "x" in g ? g.x * shape.design.width : 0;
    p.y = "y" in g ? g.y * shape.design.height : 0;
    p.dx = p.dy = 0;
    p.hit = hit;
    p.tap = g.type === "up" && g.tap;
    const id = hit?.kind === KIT_HIT ? hit.id : "";
    if (g.type === "hover" || g.type === "leave") {
      palette.surface.point(p);
      if (id === "turn") return;
      this.#buildHover = g.type === "hover" && !hit && this.#aimAt(g.x, g.y, true);
      if (!this.#buildHover) this.#aim.active = false;
      return;
    }
    if (g.type === "wheel") {
      if (hit?.kind === "build-tray" || id === "palette") {
        // A wheel or a trackpad sends a stream of these for one scroll: they don't count as choosing.
        this.#browseBuild(false);
        palette.step(g.dx + g.dy >= 0 ? 1 : -1);
      } else this.#zoomCamera(Math.exp(g.dy * NOTCH_ZOOM / 1000));
      return;
    }
    if (g.type === "down") {
      if (g.button === 2) {
        this.#grip = { kind: "spent" };
        this.#leaveBuild();
        return;
      }
      if (g.button !== 0) return;
      palette.surface.point(p);
      const onWorld = !hit && this.#aimAt(g.x, g.y, true);
      const piece = onWorld && !this.#removing && !this.builder.moving
        ? this.builder.pieces[this.builder.target(this.hands.pointer)] ?? null : null;
      this.#buildGesture = {
        kind: id === "palette" ? "palette" : hit?.kind === "build-tray" ? "browse" : hit ? "ui" : piece ? "piece" : "camera",
        index: hit?.index ?? -1, piece, dragging: false, x: g.x, y: g.y,
      };
      if (onWorld) this.#buildHover = true;
      return;
    }
    const grip = this.#buildGesture;
    if (!grip) return;
    if (g.type === "drag") {
      if (grip.kind === "ui" || (!g.far && !grip.dragging)) return;
      if (!grip.dragging) {
        const across = Math.abs(g.x - grip.x) * shape.design.width;
        const up = Math.abs(g.y - grip.y) * shape.design.height;
        // The work area can be diagonal from the selected piece after reframing.
        const browsing = grip.kind === "palette" && across > 2 * up && up < 24;
        if (browsing && across < BUILD_BROWSE_STEP) return;
        const started = !grip.dragging;
        grip.dragging = true;
        if (browsing) grip.kind = "browse";
        if (grip.kind === "browse") {
          this.#browseBuild(started);
        } else if (grip.kind === "palette") {
          this.#prepareBuildChoice(started);
          palette.choose(grip.index);
        } else if (grip.piece && !this.builder.pickUp(this.builder.pieces.indexOf(grip.piece))) {
          this.#cancelBuildDrag();
          return;
        }
      }
      if (grip.kind === "browse") {
        const dx = (g.x - grip.x) * shape.design.width;
        if (Math.abs(dx) >= BUILD_BROWSE_STEP) {
          palette.step(dx < 0 ? 1 : -1, false);
          grip.x = g.x;
        }
        return;
      }
      this.#overBuildBin = this.builder.moving && id === "bin";
      if (grip.kind === "camera" && !this.builder.moving) {
        this.#aim.active = this.#buildHover = false;
        this.director.held = true;
        this.#turnCamera(-(g.x - grip.x) * DRAG_ROUND, -(g.y - grip.y) * DRAG_UP);
      } else {
        this.#buildHover = !hit && this.#aimAt(g.x, g.y, true);
        this.#buildEdge = !hit && !this.#buildHover;
        if (!this.#buildHover) this.#aim.active = false;
      }
      grip.x = g.x;
      grip.y = g.y;
      return;
    }
    if (g.type === "up") {
      this.#overBuildBin = this.#buildEdge = false;
      this.director.held = false;
      p.tap &&= !grip.dragging;
      palette.surface.point(p);
      this.#buildGesture = null;
      if (p.tap && grip.kind === "palette" && id === "palette") {
        this.#browseBuild(true);
      } else if (grip.kind === "browse") {
        return;
      } else if (grip.dragging && this.builder.moving && id === "bin") {
        this.#buildResult(this.builder.removeHeld());
      } else if ((grip.dragging ? grip.kind !== "camera" || this.builder.moving : p.tap && !hit && (grip.kind === "piece" || grip.kind === "camera"))) {
        this.#buildHover = !hit && this.#aimAt(g.x, g.y, true);
        if (this.#buildHover) this.#useBuild(grip.kind === "palette");
        if (grip.dragging) this.builder.cancelMove();
      }
    }
  }

  /** What the pointer's gestures act on in play. */
  #playTarget(): PlayTarget {
    return {
      tool: () => this.nav.current === "photo" ? "once" : toolUse(this.hands.current.id),
      hudAt: (x, y) => this.#hitAt(x, y),
      aim: (x, y, follow) => this.nav.current === "photo" || this.#aimAt(x, y, follow),
      unaim: () => {
        this.#aim.active = false;
      },
      use: () => {
        if (this.nav.current === "photo") {
          this.#photoMode?.snap();
          return;
        }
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
        if (this.nav.current === "photo") this.#photoMode?.point(p);
        else {
          this.hud.surface.point(p);
          this.lessons.point(p);
        }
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
      recentresOnWorld: () => this.nav.current !== "photo",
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
    // The fly's book takes its pointer its own way (#bookGesture).
    const showingBook = current === "fly-book";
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
        if (showingBook) this.#bookGesture(p);
        else screen?.point(p);
        return;
      case "down":
        if (g.button === 2) {
          this.#grip = { kind: "spent" };
          if (showingBook) this.#flyBook?.press("back");
          else if (current === "album") this.screens.album.back();
          else if (current === "online") this.screens.online.backVisit();
          else if (!(current === "notebook" && this.#notebookScreen?.closeDetail()) && !(current === "places" && this.#placesScreen?.closeDetail())) this.back();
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
    if (showingBook) this.#bookGesture(p);
    else screen?.point(p);
  }

  #bookGesture(p: Point) {
    const point = this.#bookPoint;
    point.type = p.type;
    point.x = p.x;
    point.y = p.y;
    point.dx = p.dx;
    point.dy = p.dy;
    point.hit = p.hit;
    point.tap = p.tap && !this.#bookTyped;
    if (p.type === "up" || p.type === "cancel") this.#bookTyped = false;
    this.#flyBook?.point(point);
  }

  #drawBook(dt: number) {
    const book = this.#flyBook;
    if (!book) return;
    const snapshot = this.#bookSnapshot;
    this.#bookRefresh -= dt;
    if (book.active && (this.#bookRefresh <= 0 || this.#bookSlot !== book.slot)) {
      this.#bookRefresh = 0.25;
      this.#bookSlot = book.slot;
      const selected = this.#roster.find((c) => c.slot === book.slot) ?? this.#followed;
      snapshot.home = placeInfo(this.settings.place).name;
      snapshot.maxFlies = this.maxFlies;
      snapshot.adding = this.settings.flies - this.company.lost > this.flies;
      snapshot.flies = this.#roster.flatMap((fly) => {
        const record = this.remembered.get(fly.slot);
        return record ? [{
          slot: fly.slot, name: record.name, born: record.born, mirrored: fly.life.mirrored,
          colour: fly.colour, followed: fly === this.#followed, ready: fly.life.brain.status === "running",
        }] : [];
      });
      snapshot.needs = flyNeeds(selected.life);
      snapshot.today = this.#tallies.get(selected.life)?.day ?? null;
      const met = this.remembered.metSmells(selected.slot);
      if (snapshot.met !== met) {
        snapshot.met = met;
        snapshot.links = smellLinks(met);
      }
      snapshot.mealSmells = this.remembered.get(selected.slot)?.mealSmells;
      snapshot.readings = this.smellMemory(selected.slot);
    }
    book.update(dt, this.shape, snapshot);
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
    const hit = finger || this.#building ? world.raycast(this.#ray.ray.origin, this.#ray.ray.direction, this.#hit) : aimAt(world, this.#ray.ray.origin, this.#ray.ray.direction, this.life.body.position, this.#hit);
    world.movingPresent = present;
    return hit;
  }

  /** The system's cursor: none over the table (the hand is the cursor), a hand to grab the air with (it turns the camera), a pointing hand over things to press, else the arrow. */
  #setCursor() {
    let cursor = "default";
    if (this.devices.current === "mouse" && !this.#loading) {
      if (this.wallpaper) cursor = "none";
      else if (this.#controls.turning || this.#buildGesture?.dragging) cursor = "grabbing";
      else if (this.nav.current === "photo") cursor = "pointer";
      else if (this.nav.current === "play") cursor = !this.#aim.active ? "pointer" : this.#aim.onWorld ? "none" : "grab";
    }
    if (cursor === this.#cursor || !this.canvas.style) return;
    this.#cursor = cursor;
    this.canvas.style.cursor = cursor;
  }

  /** The remote in Play (docs/design.md, "Controls in Play"). */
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
        }
        else if (this.lessons.running) this.lessons.toggleDetails();
        else this.#nextFraming();
        break;
      case "playPause":
        if (!repeat) this.#openRing(false);
        break;
      case "select":
        if (repeat) break;
        // The Sky’s click steps the weather. Why? shows its readings on a second page.
        if (hands.current.id === "sky") this.#stepWeather();
        else if (this.#showWhy()) this.why.toggleDetails();
        else if (hands.current.id === "view" && this.#cameraFraming()) this.open("photo");
        else if (this.lessons.running && !this.devices.pointing &&
          (this.lessons.run?.kind === "fright" ? hands.current.id === "swoop" : hands.variant.id === "sugar")) {
          this.accessUseLessonMark();
        } else if (hands.current.id !== "view") {
          this.#useTool();
        }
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
    if (this.nav.current !== "play" || this.ring.isOpen || this.#building || this.nameCard.isOpen) {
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
        if (this.glyphs === "remote") this.#learn("company-remote");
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
      // Nothing but the world, unless the brain failed: then why, and Try again (not under the name card).
      const failed = this.brain.status === "failed" && !this.nameCard.isOpen;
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
    if (current === "fly-book" || current === "photo") return;
    const screen = current === "notebook" ? this.#notebookScreen : current === "places" ? this.#placesScreen : this.screens[current];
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

  #returnInPlay() {
    return this.nav.current === "play" && !this.wallpaper && !this.#loading && !this.#building &&
      !this.#moving && !this.glLost && !this.ring.isOpen && !this.nameCard.isOpen && !this.buildPalette.away.isOpen &&
      !this.lessons.running && (this.hands.current.id !== "view" || this.hands.view === "follow");
  }

  /**
   * The kit's cards, once a frame before the UI layer moves them: Play's HUD
   * and the Ring, shown only in Play and fading for the screensaver with the
   * rest; and the screens made of cards, which fade in and out themselves.
   */
  #interface(dt: number) {
    const playing = !this.wallpaper && !this.#loading && !this.#travelBeat && this.nav.current === "play" && !this.#building;
    const hud = this.hud;
    hud.surface.root.visible = playing;
    hud.opacity = this.uiAlpha;
    hud.shortReplay(this.#showWhy() && replayUsesTop(this.shape));
    if (playing) this.#syncHud();
    const pendingReturn = this.#awayRecap.seconds * 1000 >= WELCOME_AFTER_MS &&
      this.brain.status === "running" && this.#witnesses.has(this.life);
    this.#returnHoldsCorners = (pendingReturn || hud.returning.active) && this.#followed.slot === this.#returnSlot && this.#returnInPlay();
    const cornersClear = this.#returnHoldsCorners && !this.#pictures.some((picture) => picture.placement.alpha > 0);
    if (pendingReturn && cornersClear) {
      this.#notebookRewards.clearPiecePrints();
      hud.returning.show(returnStory(this.#awayRecap, this.notebook.state, this.tally.day.date, this.#currentSightings()));
      this.#awayRecap = newRecap();
      this.#returnVisit = true;
      this.#returnedPieces.clear();
      this.menuChanged();
    }
    if (hud.returning.update(dt, cornersClear)) this.menuChanged();
    if (this.nav.current === "photo" && this.#photoMode) this.#updatePhoto(dt);
    const offer = this.#sugarButton.surface;
    if (!playing) this.#closeOffer();
    if (offer.root.visible) {
      const glyph = this.settings.hints ? selectGlyph(this.devices.current) : null;
      if (glyph !== this.#sugarGlyphId) {
        this.#sugarGlyphId = glyph;
        this.#sugarButton.icon = glyph ?? "food-sugar";
      }
      offer.update(dt);
    }
    hud.behindRing(this.ring.isOpen || offer.root.visible || this.#waitingForOffer);
    hud.update(dt, this.#badge);
    if (!playing && this.ring.isOpen) this.ring.close();
    this.ring.update(dt);
    this.#buildInterface(dt);
    for (const screen of Object.values(this.screens)) if (screen instanceof KitScreen && screen.id !== this.nav.current) screen.update(dt);
  }

  #offerBuild() {
    this.buildPalette.updateBlueprintSeal(this.notebook);
    const unlocks = this.notebook.state.unlocks.length;
    if (unlocks === this.#buildUnlocks) return;
    this.#buildUnlocks = unlocks;
    this.buildPalette.offer(this.builder);
    // A piece an unlock handed over is in hand the next time Build opens.
    const handed = this.#handedPiece ? this.buildPalette.indexOf(this.#handedPiece) : -1;
    this.#handedPiece = null;
    if (handed >= 0) this.buildPalette.choose(handed);
  }

  #nextBuildHint(aim: Aim | null, visible: boolean): BuildLesson | null {
    const learned = this.#learned;
    if (aim?.showing === "target") return visible && !this.#removing && !learned["build-pick-up"] ? "build-pick-up" : null;
    if (visible && aim?.showing === "piece" && aim.ok && !learned["build-place"]) return "build-place";
    if (!learned["build-choose"] && !this.builder.moving && !this.#removing) return "build-choose";
    if (visible && aim?.showing === "piece" && !this.#removing && !learned["build-turn"]) return "build-turn";
    if (this.builder.count > 0 && !this.#removing && !learned["build-remove"]) return "build-remove";
    if (this.builder.canUndo && !learned["build-undo"]) return "build-undo";
    return learned["build-exit"] ? null : "build-exit";
  }

  #buildInterface(dt: number) {
    const palette = this.buildPalette;
    if (this.#building) this.#offerBuild();
    palette.update(dt, this.devices.pointing, this.builder, this.#removing, this.#overBuildBin);
    const glyphs = this.#building && this.settings.hints && !this.devices.pointing ? this.glyphs : null;
    const aim = this.#buildAim;
    const { width, height } = this.shape.design;
    if (!aim || aim.showing === "none") {
      palette.aimLabel(null, false);
      palette.marker(this.#buildEdge, PlacementReason.Edge, this.#aim.x * width, this.#aim.y * height);
      palette.hint(glyphs ? this.#nextBuildHint(null, false) : null, glyphs);
      return;
    }
    const piece = aim.piece;
    const ndc = this.#ndc.set(piece.x, piece.y, piece.z).project(this.director.camera);
    const visible = ndc.z < 1 && Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1;
    const x = (ndc.x + 1) * width / 2;
    const y = (1 - ndc.y) * height / 2;
    const hint = glyphs ? this.#nextBuildHint(aim, visible) : null;
    palette.aimLabel(aim, this.#removing, this.builder.moving, hint === "build-pick-up");
    palette.marker(visible, aim.reason, x, y);
    palette.hint(hint, glyphs, x, y, visible);
  }

  #updatePhoto(dt: number) {
    const photo = this.#photoMode!;
    const camera = this.director.camera;
    camera.updateMatrixWorld();
    if (this.time >= this.#photoHintAt) {
      this.#photoHintAt = this.time + FRAMING_INTERVAL;
      const { life } = this;
      photo.hint(framingHint(this.#photoPreview.score(camera, this.fly.model, life.world, !life.body.onFeet, this.stage.veil, this.#foodOcclusion)!));
    }
    this.#projectRewardFly(camera, false);
    const { x, y } = this.#rewardFly;
    const { width, height } = this.shape.design;
    photo.update(dt, this.director.zoomFraction, 2 * x / width - 1, 1 - 2 * y / height);
  }

  #projectRewardFly(camera: THREE.PerspectiveCamera, reserve: boolean) {
    const { position, onFeet } = this.life.body;
    const { width, height } = this.shape.design;
    const eye = this.#photoAt.set(position.x, position.y + FLY_LENGTH / 4, position.z).applyMatrix4(camera.matrixWorldInverse);
    const depth = -eye.z;
    const ndc = this.#ndc.copy(eye).applyMatrix4(camera.projectionMatrix);
    const fly = this.#rewardFly;
    fly.x = depth > 0 && ndc.z <= 1 ? (ndc.x + 1) * width / 2 : Infinity;
    fly.y = (1 - ndc.y) * height / 2;
    fly.radius = 0;
    if (!reserve || !Number.isFinite(fly.x)) return;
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
    hud.hint(this.#learned.ring || this.#arrival || this.time < this.#quietUntil || !this.settings.hints || !glyphs ? null : glyphs === "keys" ? "key-tab" : glyphs === "pad" ? "pad-y" : "remote-up");
    const online = this.online;
    hud.showVisit(online?.joined ? online.room?.name ?? "Table" : null, online ? online.mine.length + online.others.list.length : 0);
    this.#syncBadge();
  }

  /** The fly badge: the followed fly's enamel and name, what it is doing, its notable needs, and the others. */
  #syncBadge() {
    const b = this.#badge;
    const followed = this.#followed;
    const life = followed.life;
    b.activity = life.brain.status === "running" ? life.activity : "waiting";
    b.colour = followed.colour;
    b.name = this.remembered.get(followed.slot)?.name ?? "";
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
    b.switchCue = this.glyphs === "remote" && this.settings.hints && !this.#learned["company-remote"] &&
      !this.ring.isOpen && !this.nameCard.isOpen && this.#hasReadyCompanion();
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
    d.screen = this.#loading ? (this.#arrival && this.brain.status !== "failed" ? "arrival" : "loading") : this.nav.current;
    d.arrival = this.#arrival?.step ?? "";
    d.nameCard = this.nameCard.isOpen ? (this.nameCard.typing ? "typing" : "open") : "";
    d.flyName = this.remembered.get(0)?.name ?? "";
    d.offer = this.sugarOffer ? "sugar" : "";
    d.hint = (this.sugarOffer ? this.#sugarGlyphId : this.#hint.shown) ?? "";
    d.waking = String(this.#wakingFor > WAKING_AFTER);
    const percent = this.#waking.downloadPercent;
    d.brainDownload = percent >= 0 ? String(percent) : "";
    d.stack = this.nav.stack.join(">");
    const shown = this.nav.current;
    const screen = shown === "play" || shown === "photo" || shown === "notebook" || shown === "fly-book" || shown === "places" ? null : this.screens[shown];
    // What has the remote's focus, and whether it shows (it doesn't while a pointer is in use): in Play, only the Ring has focus.
    if (shown === "notebook" || shown === "fly-book" || shown === "places") {
      // Each publishes its own focus (below).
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
    d.slot = this.#building ? "build" : SLOTS[this.#slot].id;
    d.buildMode = this.#building ? "on" : this.buildPalette.away.isOpen ? "away" : "off";
    d.buildHint = this.buildPalette.visibleHint ?? "";
    d.buildKind = this.#building ? this.buildPalette.selected ?? "" : "";
    d.buildItems = this.#building ? this.buildPalette.items : "";
    d.buildRemoving = String(this.#removing);
    d.buildReason = this.#buildAim?.reason ?? "";
    d.kinds = this.#kinds.map((k) => TOOLS[k.tool].variants[k.variant].id).join(" ");
    if (shown === "fly-book") d.focus = this.#flyBook?.focusId ?? "";
    d.flyBookPage = shown === "fly-book" ? this.#flyBook?.page ?? "" : "";
    d.flyBookSlot = shown === "fly-book" ? String(this.#flyBook?.slot ?? "") : "";
    d.flyBookDialog = shown === "fly-book" ? this.#flyBook?.modal ?? "" : "";
    d.followedFly = String(this.#followed.slot);
    d.flyName = this.remembered.get(this.#followed.slot)?.name ?? "";
    if (shown === "online") this.screens.online.publish(d);
    if (shown === "about") this.screens.about.publish(d);
    if (shown === "album") this.screens.album.publish(d);
    this.#photoMode?.publish(d);
    if (shown === "notebook") this.#notebookScreen?.publish(d);
    if (shown === "places") this.#placesScreen?.publish(d);
    if (shown === "lessons") this.screens.lessons.publish(d);
    this.screens.lesson.publish(d);
    this.lessons.publish(d);
    d.lessonMark = this.#lessonMark();
    const reward = this.#notebookRewards.showing;
    if (d.notebookReward !== reward) d.notebookReward = reward;
    const dayStamp = this.#notebookRewards.dayStamp;
    if (d.notebookDayStamp !== dayStamp) d.notebookDayStamp = dayStamp;
    // The journal: whether it is open and taking a picture, and its entries, oldest first, each a first's key (or "photo"), "+" with a picture.
    d.photos = this.photos.state;
    d.photosMs = this.photos.costMs.toFixed(1);
    d.photosShots = String(this.photos.shots);
    d.notebookCount = String(this.notebook.count);
    d.notebookNew = String(this.#notebookRewards.news);
    d.notebookLatest = this.notebook.latest;
    d.notebookToday = this.notebook.todayText;
    const journal = this.photos.journal;
    if (!journal) {
      d.journal = "";
      d.pictures = "0";
    } else if (journal.changes !== this.#journalSeen) {
      this.#journalSeen = journal.changes;
      d.journal = journal.entries.map((e) => `${e.key || "photo"}${e.size ? "+" : ""}`).join(" ");
      d.pictures = String(journal.entries.filter((e) => e.size).length);
    }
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
    // What is built here, whether it is in the world, where the Build tool points, and what the fly stands on.
    d.built = String(this.builder.pieces.length);
    d.building = this.builder.active ? "on" : "off";
    const aim = this.#buildAim;
    d.buildAim = !aim || aim.showing === "none" ? "" : `${aim.showing === "piece" ? aim.blueprint ?? aim.piece.kind : `piece ${aim.target}`} ${aim.ok ? "ok" : "blocked"} ${aim.piece.x.toFixed(1)},${aim.piece.z.toFixed(1)}`;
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
