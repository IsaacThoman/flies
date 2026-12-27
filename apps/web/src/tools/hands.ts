// The player's hands in the fly's world: a pointer on the table and a tray
// of tools to use there. This is the logic only (where things are, what they
// do to the fly's world); tools/view.ts draws it. Everything a tool does
// reaches the fly through its senses: food it can taste, a ball it can see
// coming, a feather it can feel, air it can feel moving.

import type { Contacts, Looming } from "@fly/body";
import { FLY_HEIGHT, FLY_LENGTH, MOUTH_AHEAD, STEP_UP } from "@fly/body";
import { BALL_RADIUS, FOODS, SWOOP_SECONDS, createSurface, scatterGrains, swoopAt } from "@fly/world";
import type { FoodKind, Pantry, Vec3, World } from "@fly/world";
import type { View } from "../camera.ts";
import { FINGER_HALF_WIDTH } from "./finger.ts";
import { PLACES } from "../places/catalog.ts";
import type { PlaceId } from "../places/catalog.ts";
import type { TimeOfDay } from "../scene/light.ts";
import type { WeatherKind } from "../scene/weather.ts";

export type ToolId = "feed" | "finger" | "feather" | "blow" | "swoop" | "sky" | "view" | "place";

export type Variant = { id: string; label: string };

/** All kinds the pantry and saved tables understand, in wire order. */
export const FEED_KINDS: readonly { id: FoodKind; label: string }[] =
  (Object.keys(FOODS) as FoodKind[]).map((id) => ({
    id,
    label: FOODS[id].name,
  }));

export type Tool = {
  id: ToolId;
  name: string;
  verb: string;
  hold: boolean;
  variants: readonly Variant[];
  /** The kind chosen at the start, if not the first. */
  initial?: number;
  /** A second dial of kinds beside the first, chosen on its own: the Sky's weather, beside its time of day. Select steps it. */
  second?: readonly Variant[];
  /** Controls the world or camera. */
  world?: true;
};
/** Which of a tool's dials: its kinds, or its second dial's. */
export type Dial = 0 | 1;

const LIGHTS: readonly Variant[] = [{ id: "clock", label: "Now" }, { id: "morning", label: "Morning" }, { id: "noon", label: "Midday" }, { id: "golden", label: "Golden hour" }, { id: "dusk", label: "Dusk" }, { id: "night", label: "Night" }];
const WEATHERS: readonly Variant[] = [{ id: "now", label: "Now" }, { id: "clear", label: "Clear" }, { id: "overcast", label: "Overcast" }, { id: "mist", label: "Mist" }, { id: "rain", label: "Rain" }, { id: "heavyRain", label: "Heavy rain" }, { id: "storm", label: "Thunderstorm" }, { id: "snow", label: "Snow" }, { id: "sleet", label: "Sleet" }];

/** Internal tools and dials, including those used by old tables and saves. */
export const TOOLS: readonly Tool[] = [
  { id: "feed", name: "Feed", verb: "Drop", hold: false, variants: [...FEED_KINDS, { id: "clear", label: "Clear dropped" }] },
  // A fingertip in the fly's world (tools/finger.ts): Select puts it down on the table or lifts it.
  { id: "finger", name: "Finger", verb: "Put down or lift", hold: false, variants: [{ id: "fingertip", label: "Fingertip" }] },
  { id: "feather", name: "Tickle", verb: "Tickle", hold: true, variants: [{ id: "feather", label: "Feather" }] },
  { id: "blow", name: "Blow", verb: "Blow", hold: true, variants: [{ id: "gentle", label: "Gently" }, { id: "strong", label: "Hard" }] },
  { id: "swoop", name: "Swoop", verb: "Throw the ball", hold: false, variants: [{ id: "ball", label: "Beach ball" }] },
  // The time of day, and the weather. "Now" follows the clock, so the wallpaper's light changes with the day outside; the weather's
  // "Now" is the weather outside where the Apple TV can tell it ("Outside"), else wanders as a forecast worked out from the clock would; the others hold.
  { id: "sky", name: "Sky", verb: "", hold: false, world: true, variants: LIGHTS, second: WEATHERS },
  // A table can choose where it lives only when there is somewhere else to go.
  ...(PLACES.length > 1 ? [{ id: "place", name: "Place", verb: "Go", hold: false, world: true, variants: PLACES.map((p) => ({ id: p.id, label: p.name })) } satisfies Tool] : []),
  // The original camera dial, nearest first, followed by the fly's eyes, inside and playback.
  { id: "view", name: "View", verb: "", hold: false, world: true, initial: 1, variants: [{ id: "close", label: "Close up" }, { id: "follow", label: "Follow" }, { id: "wide", label: "Wide" }, { id: "table", label: "Whole table" }, { id: "above", label: "From above" }, { id: "eyes", label: "Fly's eyes" }, { id: "inside", label: "Inside it" }, { id: "why", label: "Why?" }] },
];

function trayTool<Id extends string>(id: Id, name: string, toolId: ToolId, kind: string) {
  const tool = TOOLS.findIndex((t) => t.id === toolId);
  const variant = TOOLS[tool].variants.findIndex((v) => v.id === kind);
  return { id, name, tool, variant, hold: TOOLS[tool].hold } as const;
}

/** In key order. Sugar and Bitter are separate keys on the same food dial. */
export const TRAY_TOOLS = [
  trayTool("sugar", "Sugar", "feed", "sugar"),
  trayTool("bitter", "Bitter", "feed", "laced"),
  trayTool("feather", "Feather", "feather", "feather"),
  trayTool("air", "Air", "blow", "gentle"),
  trayTool("ball", "Ball", "swoop", "ball"),
] as const;

/** The visible key in hand. A table's old strong puff is still Air. */
export function trayIndex(hands: Hands): number {
  for (let i = 0; i < TRAY_TOOLS.length; i++) {
    const key = TRAY_TOOLS[i];
    if (hands.tool === key.tool && (hands.variants[key.tool] === key.variant || key.id === "air")) return i;
  }
  return 0;
}

/** Takes a key without using it. Returns whether the hand changed. */
export function selectTrayTool(hands: Hands, index: number): boolean {
  const key = TRAY_TOOLS[index];
  if (!key) return false;
  const changed = hands.chooseTool(key.tool);
  if (hands.variants[key.tool] === key.variant) return changed;
  hands.variants[key.tool] = key.variant;
  hands.events.variantChanged = true;
  return true;
}

/**
 * Each tool as it travels to a table (packages/net: a byte), whatever its
 * index in TOOLS: the codes released builds send (Feed, Swoop, Tickle,
 * Blow, Light, Weather, View, Place), the Sky taking Light's and Weather's
 * (its time of day is Light's kinds), and new tools after. A device that
 * doesn't know a newer tool reads its code as past its own last tool, which
 * acts on no fly.
 */
const WIRE: readonly ToolId[] = ["feed", "swoop", "feather", "blow", "sky", "sky", "view", "place", "finger"];

/** A tool's code on the wire, from its index in TOOLS. */
export const toolToWire = (index: number) => WIRE.indexOf(TOOLS[index].id);

/** A tool's index in TOOLS from its wire code, or -1 for an unknown tool. */
export const toolFromWire = (code: number) => (code < WIRE.length ? TOOLS.findIndex((t) => t.id === WIRE[code]) : -1);

/** The tools before this one act on the fly; from it on, they are about its world and the camera. */
export const WORLD_TOOLS = Math.max(0, TOOLS.findIndex((t) => t.world));
/** Index of the Place tool in TOOLS, or -1 without one. */
export const PLACE_TOOL = TOOLS.findIndex((t) => t.id === "place");
const SKY_TOOL = TOOLS.findIndex((t) => t.id === "sky");
const VIEW_TOOL = TOOLS.findIndex((t) => t.id === "view");

/** A tool's kinds on one of its dials. */
export const kindsOf = (tool: Tool, dial: Dial): readonly Variant[] => (dial === 1 ? tool.second ?? [] : tool.variants);

/** The dials kept between launches. */
export const DIALS = {
  view: { tool: "view", dial: 0 },
  light: { tool: "sky", dial: 0 },
  weather: { tool: "sky", dial: 1 },
} as const satisfies Record<string, { tool: ToolId; dial: Dial }>;
export type DialId = keyof typeof DIALS;

/** Where the ball comes from, radians round from straight ahead toward the fly's stronger eye. */
export const SWOOP_BEARING = 0.9;
/**
 * When the ball can't come in over what stands in its way, or get away past
 * it (a window, a wall), it comes from further round that side instead,
 * as far as behind it, then from the other side: these turns (radians) from
 * SWOOP_BEARING, in order, until both are clear.
 */
export const SWOOP_TURNS = [0, 0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8, -0.4, -0.8, -1.2, -1.6, -2, -2.4];
/** The dive stops with the ball's surface this far (mm) from the spot. */
export const SWOOP_CLEARANCE = 2;
/** The feather touches the fly within this distance of its middle (mm). Resting there is a light touch, stroking a full one. */
export const FEATHER_REACH = 3.2;
export const FEATHER_REST = 0.4;
/**
 * The feather touches with its tip, from above, where the pointer is: the
 * part of the fly nearest that and whatever lies within this of it (mm), its
 * chosen contact radius. A stroke adds the motion of the barbs.
 */
export const FEATHER_TIP = 0.5;
export const FEATHER_BRUSH = 0.5;
/** Air speed of a puff at the pointer (mm/s), and how far round it the puff is felt (mm). */
export const PUFF_SPEED = { gentle: 450, strong: 1300 } as const;
const PUFF_RAMP = 1.2;
export const PUFF_RADIUS = 30;
/** Food falls from this high (mm), and falls this fast (mm/s²). */
export const DROP_HEIGHT = 30;
export const FALL = 2400;
/** How far (mm) ahead of the fly's mouth the fingertip's edge comes, taken up while the hand waits by the fly. */
export const FINGER_CLEAR = 5;
/** Seconds after the last touch before the pointer drifts back to the fly. */
export const POINTER_RETURN = 15;

export type Ball = {
  active: boolean;
  /** 0 to 1 along its path. */
  t: number;
  position: Vec3;
  from: Vec3;
  via: Vec3;
  to: Vec3;
  spin: number;
};

export type Falling = { kind: FoodKind; x: number; z: number; y: number; floor: number; vy: number };

export type HandsEvents = { dropped: FoodKind | null; landed: FoodKind | null; swooped: boolean; toolChanged: boolean; variantChanged: boolean; blocked: boolean };

/** What the hands do this frame, from the remote. */
export type HandsInput = {
  /** Select went down this frame, and whether it is held. */
  use: boolean;
  holding: boolean;
  /** A hidden hand can't act, even the light touch of a resting feather. */
  inactive?: boolean;
  /** The Tray lifts a released feather clear. A resting feather can still be modelled on its own. */
  liftOnRelease?: boolean;
  /** Where the camera is, for the direction a puff blows. */
  eye: Vec3;
  /** A mirrored fly sees a stronger loom on its left. */
  mirrored?: boolean;
};

const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });

export class Hands {
  tool = 0;
  inactive = false;
  readonly variants: number[] = TOOLS.map((t) => t.initial ?? 0);
  /** The kind on each tool's second dial, where it has one (the Sky's weather). */
  readonly seconds: number[] = TOOLS.map(() => 0);
  /** The pointer's place in the world and the way the surface there faces. */
  readonly pointer = v3();
  readonly normal = v3(0, 1, 0);
  /** Following the fly (just in front of its head) until the player moves the pointer. */
  following = true;
  readonly ball: Ball = { active: false, t: 0, position: v3(0, -1e4, 0), from: v3(), via: v3(), to: v3(), spin: 0 };
  readonly falling: Falling[] = [];
  /** What the fly feels from the hands: a stroke (0 to 1) and the air's velocity at it. */
  stroke = 0;
  readonly air = v3();
  /** Air speed at the pointer, mm/s. The fly feels less away from its centre. */
  puffSpeed = 0;
  readonly puffDirection = v3(1, 0, 0);
  get blowing() { return this.puffSpeed > 0; }
  /** The feather is stroking now. */
  stroking = false;
  readonly looming: Looming[] = [{ id: 1, position: this.ball.position, r: BALL_RADIUS }];
  readonly events: HandsEvents = { dropped: null, landed: null, swooped: false, toolChanged: false, variantChanged: false, blocked: false };
  /** Where the last food landed, and the way the surface there faces. */
  readonly landedAt = v3();
  readonly landedNormal = v3(0, 1, 0);
  /** What the fly stands on where it is now ("table", "sill"), for the name of the whole-place view. */
  surface = "table";
  /** The Sky's weather "Now" is the real weather outside: it is called "Outside". */
  outside = false;
  /** Tools whose kind can't be changed now: at a table with others, the sky and the place are the starter's to choose. */
  fixed: ReadonlySet<ToolId> = new Set();
  #idle = 0;
  /** Select was held at the last update. */
  #holding = false;
  #lifted = false;
  #brushX = NaN;
  #brushZ = NaN;
  #world: World;

  /** Restore the saved dials by id, skipping any unknown kinds. */
  constructor(world: World, start: { readonly [D in DialId]?: { readonly kind: string } } = {}) {
    this.#world = world;
    for (const id of Object.keys(DIALS) as DialId[]) {
      const kind = start[id]?.kind;
      if (kind !== undefined) this.setKind(id, kind);
    }
  }

  /** The kind on a kept dial, by its id. */
  kindOf(id: DialId): string {
    const { tool, dial } = DIALS[id];
    const i = TOOLS.findIndex((t) => t.id === tool);
    return i < 0 ? "" : kindsOf(TOOLS[i], dial)[(dial === 1 ? this.seconds : this.variants)[i]].id;
  }

  /** Set a kept dial by id. Returns false for an unknown kind. */
  setKind(id: DialId, kind: string): boolean {
    const { tool, dial } = DIALS[id];
    const i = TOOLS.findIndex((t) => t.id === tool);
    const k = i < 0 ? -1 : kindsOf(TOOLS[i], dial).findIndex((v) => v.id === kind);
    if (k < 0) return false;
    (dial === 1 ? this.seconds : this.variants)[i] = k;
    return true;
  }

  get current(): Tool {
    return TOOLS[this.tool];
  }

  get variant(): Variant {
    return this.current.variants[this.variants[this.tool]];
  }

  /** Steps through the internal tools, including those outside the tray. */
  stepTool(dir: -1 | 1) {
    this.tool = (this.tool + dir + TOOLS.length) % TOOLS.length;
    this.events.toolChanged = true;
  }

  /** Picks by index in TOOLS. Tray keys use selectTrayTool, which also sets the variant. */
  chooseTool(index: number): boolean {
    if (index < 0 || index >= TOOLS.length || index === this.tool) return false;
    this.tool = index;
    this.events.toolChanged = true;
    return true;
  }

  /** Steps through the current tool's kinds on a dial (up and down, or round and round with `wrap`); false when it has only one or is at the end. */
  stepVariant(dir: -1 | 1, wrap = false, dial: Dial = 0): boolean {
    const choices = kindsOf(this.current, dial);
    const n = choices.length;
    if (this.fixed.has(this.current.id)) {
      this.events.blocked = true;
      return false;
    }
    const kinds = dial === 1 ? this.seconds : this.variants;
    const start = kinds[this.tool];
    let next = start;
    for (let i = 1; i < n; i++) {
      next += dir;
      if (wrap) next = (next + n) % n;
      if (next < 0 || next >= n) break;
      kinds[this.tool] = next;
      this.events.variantChanged = true;
      return true;
    }
    this.events.blocked = true;
    return false;
  }

  /** The time of day chosen on the Sky: one of the five, or the time outside by the clock. */
  get timeOfDay(): TimeOfDay | "clock" {
    return TOOLS[SKY_TOOL].variants[this.variants[SKY_TOOL]].id as TimeOfDay | "clock";
  }

  /** The weather chosen on the Sky: a kind, or the forecast's ("now"). */
  get weather(): WeatherKind | "now" {
    return TOOLS[SKY_TOOL].second![this.seconds[SKY_TOOL]].id as WeatherKind | "now";
  }

  /** The current tool's kind on a dial. */
  variantOf(dial: Dial): Variant {
    return dial === 1 ? kindsOf(this.current, 1)[this.seconds[this.tool]] : this.variant;
  }

  /** The kind's name as shown: the whole-place view is named for what the fly stands on there. */
  get label(): string {
    return this.labelOf(0);
  }

  /** The name of the current tool's kind on a dial: the weather's "Now" is "Outside" when it is the weather outside. */
  labelOf(dial: Dial): string {
    const v = this.variantOf(dial);
    if (this.current.id === "view" && v.id === "table") return `Whole ${this.surface}`;
    return dial === 1 && this.current.id === "sky" && v.id === "now" && this.outside ? "Outside" : v.label;
  }

  /** The place chosen on the Place tool. */
  get place(): PlaceId {
    return (PLACE_TOOL < 0 ? PLACES[0].id : TOOLS[PLACE_TOOL].variants[this.variants[PLACE_TOOL]].id) as PlaceId;
  }

  /** Shows a place as chosen on the Place tool (where the fly is now). */
  choosePlace(id: PlaceId) {
    if (PLACE_TOOL >= 0) this.variants[PLACE_TOOL] = Math.max(0, PLACES.findIndex((p) => p.id === id));
  }

  /** The view chosen on the View tool ("eyes" is the fly's-eye picture; "inside", close up with its body as glass; "why", its last seconds played back). */
  get view(): View | "eyes" | "inside" | "why" {
    return TOOLS[VIEW_TOOL].variants[this.variants[VIEW_TOOL]].id as View | "eyes" | "inside" | "why";
  }

  /** Chooses a view on the View tool (the camera brought in or taken out by hand). */
  chooseView(view: View | "eyes") {
    const i = TOOLS[VIEW_TOOL].variants.findIndex((v) => v.id === view);
    if (i >= 0) this.variants[VIEW_TOOL] = i;
  }

  /** The player moved the pointer to a new place in the world. */
  movePointer(point: Vec3, normal: Vec3) {
    this.following = false;
    this.#idle = 0;
    copy(this.pointer, point);
    copy(this.normal, normal);
  }

  /** The pointer kept under a cursor that hasn't moved while the camera has: not the player's doing, so it doesn't stop it drifting back. */
  slidePointer(point: Vec3, normal: Vec3) {
    if (this.following) return;
    copy(this.pointer, point);
    copy(this.normal, normal);
  }

  /** Back to following the fly. */
  release() {
    this.following = true;
  }

  /** Lets go of everything: the fly has been carried somewhere else, and what was falling or flying there is gone. */
  clear() {
    this.release();
    this.falling.length = 0;
    this.ball.active = false;
    this.ball.position.y = -1e4;
    this.stroke = 0;
    this.puffSpeed = 0;
    this.air.x = this.air.y = this.air.z = 0;
    this.stroking = false;
    this.#brushX = this.#brushZ = NaN;
    this.#holding = false;
  }

  /** Following the fly, the hand goes at once where it is easing to: food dropped now lands at its mouth, not where the hand trailed a walking fly. */
  catchUp(fly: { readonly position: Vec3; readonly yaw: number }) {
    if (this.following) this.#follow(fly, 1);
  }

  /** The hand `k` of the way to just ahead of the fly's head. */
  #follow(fly: { readonly position: Vec3; readonly yaw: number }, k: number) {
    // Feed stays close enough for even a small lump of sugar to reach a resting mouth.
    // The other tools still aim ahead, at the surface within a step or below.
    const reach = (MOUTH_AHEAD + (this.current.id === "feed" ? 0.3 : 0.55)) * FLY_LENGTH;
    const x = fly.position.x + Math.sin(fly.yaw) * reach;
    const z = fly.position.z + Math.cos(fly.yaw) * reach;
    this.pointer.x += (x - this.pointer.x) * k;
    this.pointer.z += (z - this.pointer.z) * k;
    const s = this.#world.surface(this.pointer.x, this.pointer.z, surface, fly.position.y + STEP_UP);
    this.pointer.y = s.y;
    copy(this.normal, s.normal);
  }

  update(dt: number, input: HandsInput, fly: { readonly position: Vec3; readonly yaw: number; readonly onFeet: boolean }, pantry: Pantry) {
    const ev = this.events;
    const world = this.#world;
    const tool = this.current.id;
    this.inactive = !!input.inactive;
    // A stationary finger still owns its target during a long press.
    if (input.holding) this.#idle = 0;
    else this.#idle += dt;
    if (tool === "finger") {
      // Taken up while the hand waits by the fly, the fingertip comes to a spot just ahead of it, clear of its head.
      if (this.following) {
        const reach = MOUTH_AHEAD * FLY_LENGTH + FINGER_HALF_WIDTH + FINGER_CLEAR;
        this.pointer.x = fly.position.x + Math.sin(fly.yaw) * reach;
        this.pointer.z = fly.position.z + Math.cos(fly.yaw) * reach;
        const s = world.surface(this.pointer.x, this.pointer.z, surface, fly.position.y + STEP_UP);
        this.pointer.y = s.y;
        copy(this.normal, s.normal);
      }
      // It stays where it was put, and goes where the hand goes: a hand drifting after the fly would carry it along, or press on it.
      this.following = false;
    } else if (!this.following && this.#idle > POINTER_RETURN) this.following = true;
    if (this.following) this.#follow(fly, Math.min(1, dt * 4));

    if (input.use && !this.inactive) {
      if (tool === "feed") {
        const { id } = this.variant;
        if (id === "clear") {
          if (pantry.clearDropped()) this.falling.length = 0;
        } else this.#drop(id as FoodKind);
      }
      else if (tool === "swoop") this.#swoop(fly.yaw, !!input.mirrored);
    }

    // Falling food lands and becomes food.
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.vy -= FALL * dt;
      f.y += f.vy * dt;
      if (f.y <= f.floor) {
        this.falling.splice(i, 1);
        pantry.drop(f.kind, f.x, f.z, f.floor);
        ev.landed = f.kind;
        const s = world.surface(f.x, f.z, surface, f.floor);
        this.landedAt.x = f.x;
        this.landedAt.y = s.y;
        this.landedAt.z = f.z;
        copy(this.landedNormal, s.normal);
      }
    }

    // The ball: diving at the spot, faster and faster, then veering away.
    const ball = this.ball;
    if (ball.active) {
      ball.t += dt / SWOOP_SECONDS;
      ball.spin += dt * 8;
      if (ball.t >= 1) {
        ball.active = false;
        ball.position.y = -1e4;
      } else swoopAt(ball.from, ball.via, ball.to, ball.t, ball.position);
    }

    // The feather and a puff, on the fly the pointer follows.
    this.#holding = input.holding && !this.inactive;
    this.#lifted = !!input.liftOnRelease && !this.#holding;
    if (tool === "blow" && this.#holding) {
      // A release and a new press can both arrive between frames.
      const start = input.use || !this.puffSpeed ? PUFF_SPEED.gentle : this.puffSpeed;
      this.puffSpeed = this.variant.id === "strong" ? PUFF_SPEED.strong
        : Math.min(PUFF_SPEED.strong, start + dt * (PUFF_SPEED.strong - PUFF_SPEED.gentle) / PUFF_RAMP);
      // Keep the shallow downward angle without adding speed. Directly overhead, blow straight down.
      const dx = this.pointer.x - input.eye.x;
      const dz = this.pointer.z - input.eye.z;
      const dy = -0.15 * Math.hypot(dx, dz) || -1;
      const d = Math.hypot(dx, dy, dz);
      this.puffDirection.x = dx / d;
      this.puffDirection.y = dy / d;
      this.puffDirection.z = dz / d;
      scatterGrains(pantry.foods, world, this.pointer, dx, dz, PUFF_RADIUS, this.puffSpeed * 0.024 * dt);
    } else this.puffSpeed = 0;
    // The tip can sweep sugar even when it touches no fly. On first contact
    // its pressure parts the grains. Then they follow the stroke.
    if (tool === "feather" && this.#holding) {
      const dx = this.pointer.x - this.#brushX || 0;
      const dz = this.pointer.z - this.#brushZ || 0;
      scatterGrains(pantry.foods, world, this.pointer, dx, dz, FEATHER_TIP + FEATHER_BRUSH, 24 * dt);
      this.#brushX = this.pointer.x;
      this.#brushZ = this.pointer.z;
    } else this.#brushX = this.#brushZ = NaN;
    this.air.x = 0;
    this.air.y = 0;
    this.air.z = 0;
    this.stroke = this.reach(fly, this.air);
    this.stroking = this.stroke > 0 && this.#holding;
  }

  /**
   * What the hands do to a fly this frame (the one the pointer follows, or
   * any other where it is), after `update`: the feather resting on it or
   * stroking it while Select is held, as a stroke (0 to 1, returned), and a
   * puff's air at it, added to `air`.
   */
  reach(fly: { readonly position: Vec3; readonly onFeet: boolean }, air: Vec3): number {
    if (this.inactive) return 0;
    const p = fly.position;
    if (this.blowing) {
      const away = Math.hypot(p.x - this.pointer.x, (p.y - this.pointer.y) * 1.5, p.z - this.pointer.z);
      const felt = Math.max(0, 1 - away / PUFF_RADIUS) * this.puffSpeed;
      air.x += this.puffDirection.x * felt;
      air.y += this.puffDirection.y * felt;
      air.z += this.puffDirection.z * felt;
    }
    if (this.#lifted || this.current.id !== "feather" || !fly.onFeet) return 0;
    const d = Math.hypot(this.pointer.x - p.x, this.pointer.y - p.y, this.pointer.z - p.z);
    return d < FEATHER_REACH ? (this.#holding ? 1 : FEATHER_REST) : 0;
  }

  /** The feather on a fly, after `update`, where it touches it: added to `contacts` as `reach` says how hard. */
  touch(fly: { readonly position: Vec3; readonly onFeet: boolean }, contacts: Contacts) {
    if (this.inactive || this.#lifted || this.current.id !== "feather" || !fly.onFeet) return;
    const p = fly.position;
    if (Math.hypot(this.pointer.x - p.x, this.pointer.y - p.y, this.pointer.z - p.z) >= FEATHER_REACH) return;
    contacts.add(this.pointer.x, p.y + FLY_HEIGHT, this.pointer.z, FEATHER_TIP + (this.#holding ? FEATHER_BRUSH : 0), this.#holding ? 1 : FEATHER_REST);
  }

  /** Clears the per-frame events the screen has read. */
  clearEvents() {
    this.events.dropped = null;
    this.events.landed = null;
    this.events.swooped = false;
    this.events.toolChanged = false;
    this.events.variantChanged = false;
    this.events.blocked = false;
  }

  #drop(kind: FoodKind) {
    // Onto the surface the pointer is on (under a table, the floor there, not the table top), from under whatever is over it.
    const s = this.#world.surface(this.pointer.x, this.pointer.z, surface, this.pointer.y);
    const floor = s.y;
    this.falling.push({ kind, x: this.pointer.x, z: this.pointer.z, y: Math.max(floor, Math.min(floor + DROP_HEIGHT, s.underside - 1)), floor, vy: 0 });
    this.events.dropped = kind;
  }

  #swoop(yaw: number, mirrored: boolean) {
    const ball = this.ball;
    if (ball.active) {
      this.events.blocked = true;
      return;
    }
    // In low from ahead of the fly and to its stronger eye, diving at the spot until just short
    // of it, then away up past it. Low, it is seen against the bright table and horizon
    // (a fly's eyes answer darkening); the traced fly's looming pathway is strongest on its
    // right (packages/brain/README.md, Seeing), and mirroring exchanges the eyes.
    const side = mirrored ? -1 : 1;
    const bearing = yaw - side * SWOOP_BEARING;
    const clear = SWOOP_TURNS.some((turn) => {
      const a = bearing - side * turn;
      return this.#dive(a) && this.#away(a, side);
    });
    // Nowhere clear all the way (the fly among fruit by a window): the first way whose far reaches are clear, grazing only what is right by the fly; failing that, the usual way.
    if (!clear) {
      const open = SWOOP_TURNS.some((turn) => {
        const a = bearing - side * turn;
        this.#dive(a);
        this.#away(a, side);
        return this.#farClear(ball.from, ball.via) && this.#farClear(ball.to, ball.via);
      });
      if (!open) {
        this.#dive(bearing);
        this.#away(bearing, side);
      }
    }
    ball.t = 0;
    ball.active = true;
    copy(ball.position, ball.from);
    this.events.swooped = true;
  }

  /** Sets the ball's dive in along this heading (radians, as the fly's yaw), coming in higher over anything standing in its way, rather than through it. Whether it found a way in. */
  #dive(a: number): boolean {
    const ball = this.ball;
    const p = this.pointer;
    ball.from.x = p.x + Math.sin(a) * 330;
    ball.from.y = p.y + 70;
    ball.from.z = p.z + Math.cos(a) * 330;
    for (let tries = 0; ; tries++) {
      // Where the dive ends: its surface SWOOP_CLEARANCE short of the spot, along the way it came.
      const fx = ball.from.x - p.x;
      const fy = ball.from.y - (p.y + 2);
      const fz = ball.from.z - p.z;
      const fl = Math.hypot(fx, fy, fz);
      const stop = BALL_RADIUS + SWOOP_CLEARANCE;
      ball.via.x = p.x + (fx / fl) * stop;
      ball.via.y = p.y + 2 + (fy / fl) * stop;
      ball.via.z = p.z + (fz / fl) * stop;
      if (!this.#through(ball.from, ball.via)) return true;
      if (tries === 8) return false;
      ball.from.y += 40;
    }
  }

  /** Sets the ball's getaway from the end of a dive that came in along this heading: away up and over to the side it came from; or the other side, or back the way it came, if that is clear. Whether one was. */
  #away(a: number, preferredSide: number): boolean {
    const ball = this.ball;
    const p = this.pointer;
    const ux = Math.sin(a);
    const uz = Math.cos(a);
    for (const side of [preferredSide, -preferredSide, 0]) {
      ball.to.x = p.x + ux * 200 + uz * 160 * side;
      ball.to.y = p.y + 400;
      ball.to.z = p.z + uz * 200 - ux * 160 * side;
      if (!this.#through(ball.via, ball.to)) return true;
    }
    return false;
  }

  /** Whether the ball's path between `far` and the end of its dive is clear but for its last fifth, by the fly. */
  #farClear(far: Vec3, near: Vec3): boolean {
    lerp(partway, far, near, 0.8);
    return !this.#through(far, partway);
  }

  /** Whether the ball, going straight from `a` to `b`, would pass through anything at the height of its middle, there or most of its radius round it. */
  #through(a: Vec3, b: Vec3) {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 8);
    const r = BALL_RADIUS * 0.8;
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const x = a.x + (b.x - a.x) * k;
      const y = a.y + (b.y - a.y) * k;
      const z = a.z + (b.z - a.z) * k;
      for (let j = 0; j < RING.length; j += 2) if (this.#world.solidAt(x + RING[j] * r, y, z + RING[j + 1] * r) >= 0) return true;
    }
    return false;
  }
}

const surface = createSurface();
const partway = v3();
/** The ball's middle and eight points round it, as x, z pairs of unit length or less. */
const RING = [0, 0, ...Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]).flat()];

function lerp(out: Vec3, a: Vec3, b: Vec3, k: number) {
  out.x = a.x + (b.x - a.x) * k;
  out.y = a.y + (b.y - a.y) * k;
  out.z = a.z + (b.z - a.z) * k;
}

function copy(to: Vec3, from: Vec3) {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
}
