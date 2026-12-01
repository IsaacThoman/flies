import type { TextEntry } from "@fly/contracts";
import { COLOURS } from "@fly/net";
import {
  Button, CHAPTER_COLOR, COLOR, CounterChip, Dialog, DIM, Gauge, Glass, Group, MOTION, Panel,
  RADIUS, Scrim, SHORT_FADE, SIZE, SPACE, Surface, Tabs, Target, TYPE, Widget, KIT_HIT, measure, paragraph, setType, uiPreferences, write,
} from "@fly/ui";
import type { AtlasImage, Card, IconId, Kit, KitButton, KitPoint, Paint, Quad, Sprite, TabItem } from "@fly/ui";
import { sameFrame } from "../display.ts";
import type { Frame } from "../display.ts";
import { NOTABLE_NEEDS } from "../life.ts";
import type { flyNeeds } from "../life.ts";
import type { Day } from "../settings.ts";
import type { SmellMemoryReading } from "../smell-memory.ts";
import { flyPortraits } from "./fly-portrait.ts";
import { phoneLayout, safeRect, sheetHeight, sheetWidth } from "./layout.ts";
import { STRINGS } from "./strings.ts";

const WORDS = STRINGS.flyBook;
const TABS = [
  { id: "profile", label: WORDS.profile, icon: "home-fly", color: CHAPTER_COLOR.places },
  { id: "needs", label: WORDS.needs, icon: "need-crop", color: CHAPTER_COLOR.resting },
  { id: "today", label: WORDS.today, icon: "clock-away", color: CHAPTER_COLOR.feet },
  { id: "memories", label: WORDS.memories, icon: "chapter-memories", color: CHAPTER_COLOR.memories },
  { id: "companions", label: WORDS.companions, icon: "entry-flies", color: CHAPTER_COLOR.together },
] as const satisfies readonly TabItem[];
const NEED = [
  { key: "hunger", icon: "need-hungry", high: NOTABLE_NEEDS.hunger, states: ["Fed", "Peckish", "Hungry"], action: "sugar", label: WORDS.offerFood },
  { key: "thirst", icon: "need-thirsty", high: NOTABLE_NEEDS.thirst, states: ["Hydrated", "Mild thirst", "Thirsty"] },
  { key: "fullness", icon: "need-crop", high: 0.75, states: ["Nearly empty", "Partly full", "Nearly full"] },
  { key: "pressure", icon: "need-sleepy", high: NOTABLE_NEEDS.pressure, states: ["Alert", "Drowsy", "Sleepy"] },
] as const;
const COUNTS = [
  ["walked", "entry-steps"],
  ["meals", "chapter-meals"],
  ["takeOffs", "entry-takeoff"],
  ["flown", "entry-wings"],
  ["groomed", "entry-groom"],
] as const;
const SCENTS = [
  ["fruit", "food-berry"],
  ["banana", "food-banana"],
  ["ketchup", "food-vinegar"],
  ["soda", "food-soda"],
  ["fly food", "food-scent-drops"],
] as const;
const NO_SCENTS: readonly string[] = [];
const MEMORY_H = 44;
const MEMORY_GAP = 5;
const ROSTER_H = 106;
const ROSTER_SIZE = 4;

export type FlyBookFly = {
  slot: number;
  name: string;
  born: number;
  mirrored: boolean;
  colour: string;
  followed: boolean;
  ready?: boolean;
  removable?: boolean;
};

export type FlyBookSnapshot = {
  flies: readonly FlyBookFly[];
  home: string;
  maxFlies: number;
  adding?: boolean;
  needs: ReturnType<typeof flyNeeds> | null;
  today: Day | null;
  met: readonly string[];
  mealSmells?: readonly string[];
  readings: readonly SmellMemoryReading[] | null;
  links: readonly { from: string; to: string }[];
};

type BookActions = {
  close(): void;
  rename(slot: number, name: string): void;
  follow(slot: number): void;
  rest(slot: number): void;
  add(): void;
  offer?(slot: number, food: "sugar"): void;
};

export function flyBookBounds(frame: Frame) {
  const safe = safeRect(frame);
  const margin = frame.coarse ? 9 : Math.min(44, safe.w * 0.055);
  const short = safe.h < 370;
  const upright = safe.w < safe.h * 0.9;
  const phone = phoneLayout(frame);
  const w = upright ? Math.max(1, Math.min(494, safe.w - 2 * margin)) : phone
    ? Math.min(safe.w - 2 * margin, Math.max(368, sheetWidth(safe.w, margin, 494)))
    : sheetWidth(safe.w, margin, short ? 522 : 494);
  const narrow = upright && w < 445;
  const h = upright && !(phone && safe.w < 270) ? sheetHeight(safe.h, margin, 548) : Math.max(1, Math.min(upright ? 438 : 408, safe.h - 2 * margin));
  const x = upright ? safe.x + (safe.w - w) / 2 : safe.x + safe.w - w - margin;
  const y = upright ? safe.y + safe.h - h - margin : safe.y + (safe.h - h) / 2;
  return { safe, margin, x, y, w, h, narrow, short, phone };
}

function put(kit: Kit, card: Card, x: number, y: number, w: number, h: number) {
  w = Math.max(1, Math.round(w));
  h = Math.max(1, Math.round(h));
  kit.layer.resizeCard(card, w, h);
  card.place(Math.round(x), Math.round(y), w, h);
}

function tintDot(g: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = colour;
  g.fill();
  g.strokeStyle = "rgba(20,58,79,0.36)";
  g.lineWidth = 1;
  g.stroke();
  g.beginPath();
  g.ellipse(x - r * 0.24, y - r * 0.36, r * 0.45, r * 0.23, -0.36, 0, Math.PI * 2);
  g.fillStyle = "rgba(255,255,255,0.78)";
  g.fill();
}

function dateLabel(date: number) {
  // The device's local calendar works on hosts without Intl.
  const born = new Date(date);
  return WORDS.date(born.getMonth(), born.getDate(), born.getFullYear());
}

function ageLabel(seconds: number) {
  const days = Math.floor(seconds / 86400);
  if (days) return WORDS.days(days);
  if (seconds >= 3600) return WORDS.hours(Math.floor(seconds / 3600));
  return seconds >= 60 ? WORDS.minutes(Math.floor(seconds / 60)) : WORDS.underMinute;
}

function duration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  if (hours) return `${WORDS.hours(hours)} ${WORDS.minutes(minutes)}`;
  if (minutes) return `${WORDS.minutes(minutes)} ${WORDS.seconds(Math.floor(seconds) % 60)}`;
  return WORDS.seconds(Math.floor(seconds));
}

function walked(mm: number) {
  return mm >= 1000 ? WORDS.metres((mm / 1000).toFixed(1)) : WORDS.centimetres((mm / 10).toFixed(mm > 0 && mm < 100 ? 1 : 0));
}

function scentName(key: string) {
  return WORDS.smells[key as keyof typeof WORDS.smells] ?? key;
}

function readGauge(gauge: Gauge, value: number | null | undefined) {
  gauge.value = value ?? 0;
  // A blank reading has its own state apart from a measured zero.
  const semantics = gauge.semantic!;
  const kind = value == null ? "text" : "meter";
  if (semantics.kind === kind) return;
  semantics.kind = kind;
  if (value == null) semantics.value = "Unavailable";
  else delete semantics.value;
}

function sameScents(a: FlyBookSnapshot["met"], b: FlyBookSnapshot["met"]) {
  return a === b || (a.length === b.length && a.every((key, i) => key === b[i]));
}

function sameWires(a: FlyBookSnapshot["links"], b: FlyBookSnapshot["links"]) {
  return a === b || (a.length === b.length && a.every((wire, i) => wire.from === b[i].from && wire.to === b[i].to));
}

type Portraits = readonly [AtlasImage, AtlasImage];

function tintEnamel(circle: Scrim, colour: string) {
  const n = parseInt(colour.slice(1), 16);
  circle.tint((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function mountEnamel(circle: Scrim, x: number, y: number, size: number) {
  circle.place(x + size * 0.025, y + size * 0.025, size * 0.95, size * 0.95);
  circle.radius = size * 0.475;
}

class RosterTile extends Widget {
  readonly #selected = new Scrim(0.17, 0.30, 0.44, 0.76);
  readonly #glass = new Glass();
  readonly #art: readonly [Sprite, Sprite];
  readonly #enamel = new Scrim(1, 1, 1, 0.6);
  readonly #following: Sprite;
  readonly #card: Card;
  readonly #hit = new Target();
  #name = "";
  #colour = COLOURS[0] as string;
  #fly?: FlyBookFly;
  #chosen = false;

  constructor(surface: Surface, id: string, parent: Quad, art: Portraits) {
    super(surface, id, parent);
    this.group = "fly-book-roster";
    this.layer.add(this.#selected, this.root);
    this.#selected.radius = RADIUS.tile + 1.5;
    this.layer.add(this.#glass, this.root);
    this.#glass.radius = RADIUS.tile;
    this.layer.add(this.#enamel, this.root);
    this.#art = [this.layer.sprite(art[0], this.root), this.layer.sprite(art[1], this.root)];
    this.#following = this.layer.sprite(this.kit.icon("frame-follow"), this.root);
    this.#card = this.card("name", 1, 1, (g, w, h) => {
      g.save();
      g.globalAlpha = 0.28;
      g.fillStyle = this.#colour;
      g.beginPath();
      g.roundRect(0, 0, w, h, [6, 6, 11, 11]);
      g.fill();
      g.restore();
      write(g, this.#name, w / 2, h / 2, { size: TYPE.caption, width: w - 8, align: "center" });
    });
    this.#card.hittable = false;
    this.#hit.owner = surface.owner;
    this.layer.add(this.#hit, this.root).is(KIT_HIT, 0, 0, id);
  }

  show(fly: FlyBookFly | undefined, selected: boolean) {
    this.#fly = fly;
    this.#chosen = selected;
    this.root.visible = fly !== undefined;
    if (!fly) return;
    if (this.#name !== fly.name || this.#colour !== fly.colour) {
      this.#name = fly.name;
      this.#colour = fly.colour;
      tintEnamel(this.#enamel, fly.colour);
      this.#card.invalidate();
    }
    this.#art[0].visible = !fly.mirrored;
    this.#art[1].visible = fly.mirrored;
    this.#following.visible = fly.followed;
    this.#selected.visible = selected;
    this.#glass.shadow = selected ? 1.22 : 0.52;
  }

  protected override describeContents() {
    return {
      name: this.#name,
      selected: this.#chosen,
      value: this.#fly?.followed ? WORDS.following : this.#fly?.ready === false ? WORDS.adding : undefined,
    };
  }

  protected layout(w: number, h: number) {
    this.#glass.place(0, 0, w, h);
    this.#selected.place(-1.5, -1.5, w + 3, h + 3);
    this.#hit.place(0, 0, w, h);
    const size = Math.min(w - 8, h - 26);
    const x = (w - size) / 2, y = (h - 23 - size) / 2;
    mountEnamel(this.#enamel, x, y, size);
    for (const art of this.#art) art.place(x, y, size, size);
    this.#following.place(w - 29, 3, 27, 27);
    put(this.kit, this.#card, 5, h - 26, w - 10, 20);
  }
}

export class FlyBook {
  readonly #kit: Kit;
  readonly #typing: TextEntry | null;
  readonly #actions: BookActions;
  readonly #surface: Surface;
  readonly #dialog: Dialog;
  readonly #scrim = new Scrim(...DIM.color, 0.22);
  readonly #pane = new Group();
  readonly #tabs: Tabs;
  readonly #panel: Panel;
  readonly #pages: readonly Group[];
  readonly #heading: Card;
  readonly #back: Button;
  readonly #portrait: readonly [Sprite, Sprite];
  readonly #enamel = new Scrim(1, 1, 1, 0.65);
  readonly #profileName: Card;
  readonly #profileDetails: Card;
  readonly #rename: Button;
  readonly #needs: { panel: Panel; icon: Sprite; text: Card }[];
  readonly #needActions: (Button | null)[];
  readonly #needStates = ["", "", "", ""];
  readonly #awake: CounterChip;
  readonly #asleep: CounterChip;
  readonly #counts: Card[];
  readonly #countTrays: Panel[] = [];
  readonly #countIcons: Sprite[];
  readonly #countValues = ["", "", "", "", ""];
  readonly #countLabels: string[] = COUNTS.map(([key]) => WORDS[key]);
  readonly #memoryNote: Card;
  readonly #memoryUnmetLabel: Card;
  readonly #memoryUnmet: Sprite[];
  readonly #memoryLegend: Card;
  readonly #memoryWires: Card;
  readonly #memories: { root: Group; glass: Glass; icon: Sprite; title: Card; sugar: Gauge; fright: Gauge; sugarUnknown: Card; frightUnknown: Card }[] = [];
  readonly #memoryY = new Float32Array(SCENTS.length).fill(-1);
  readonly #roster: RosterTile[];
  readonly #rosterName: Button;
  readonly #rosterFollow: Button;
  readonly #rosterRest: Button;
  readonly #rosterAdd: Button;
  readonly #rosterStatus: Card;
  readonly #namePad: Group;
  readonly #nameEntry: Card;
  readonly #nameScrim = new Scrim(...DIM.color, DIM.opacity);
  readonly #entryGlass = new Glass();
  #frame: Frame | null = null;
  #typeScale = 1;
  #snapshot: FlyBookSnapshot | null = null;
  #slot = 0;
  #closing = 0;
  #entrySlot: number | null = null;
  #entryValue = "";
  #entryCaret = 0;
  #profile: FlyBookFly | undefined;
  #headingFly: FlyBookFly | undefined;
  #born = "";
  #age = "";
  #home = "";
  #awaitingCompanion = false;
  #previousSlots = 0;
  #wires: FlyBookSnapshot["links"] = [];
  #confirming: (() => void) | null = null;
  #narrow = false;
  #w = 0;
  #h = 0;
  #body = 0;
  #pad = 0;
  #met: FlyBookSnapshot["met"] = [];
  #mealSmells = NO_SCENTS;
  #markedMeal = false;
  #rosterCount = -1;
  #adding = false;
  #rosterFooter = false;

  get modalPane() { return this.#namePad.visible ? this.#entryGlass : this.#dialog.pane; }

  get pane() { return this.#pane; }

  constructor(kit: Kit, typing: TextEntry | null, actions: BookActions) {
    this.#kit = kit;
    this.#typing = typing;
    this.#actions = actions;
    const surface = this.#surface = new Surface(kit, "fly-book");
    const layer = kit.layer;
    layer.add(this.#scrim, surface.content);
    layer.add(this.#pane, surface.content);
    this.#pane.motion();
    this.#panel = new Panel(surface, "fly-book-panel", { radius: RADIUS.sheet }, this.#pane);
    const pages = this.#pages = TABS.map(() => layer.add(new Group(), this.#pane));
    const [profile, needs, today, memories, roster] = pages;
    this.#heading = this.#card("heading", this.#pane, (g, w, h) => {
      const section = this.#tabs.selected;
      const size = w < 275 ? TYPE.emphasis : TYPE.heading;
      const title = section === 0 ? WORDS.title : TABS[section].label;
      // The title is never cut for the name: the name gets what is left, and is left out when that is too little to read.
      const left = w - measure(g, title, size) - 18;
      const fly = section > 0 && section < 4 && left >= 48 ? this.#headingFly : undefined;
      write(g, title, 0, h / 2, { size, width: w });
      if (fly) {
        const nameWidth = Math.min(left - 10, measure(g, fly.name, TYPE.caption));
        tintDot(g, w - nameWidth - 10, h / 2, 4, fly.colour);
        write(g, fly.name, w, h / 2, { size: TYPE.caption, ink: "soft", align: "right", width: nameWidth });
      }
    });
    this.#back = new Button(surface, "fly-book-back", { icon: "back" }, this.#pane);
    this.#back.semantic = { name: "Back" };
    this.#back.onActivate = () => this.#actions.close();
    this.#tabs = new Tabs(surface, "fly-book-tab", { tabs: TABS, selected: 0, followFocus: true, labelsAbove: true, hideSelectedLabel: true }, this.#pane);
    this.#tabs.onChange = () => this.#showPage(true);
    const art = flyPortraits(kit);
    layer.add(this.#enamel, profile);
    this.#portrait = [layer.sprite(art[0], profile), layer.sprite(art[1], profile)];
    this.#profileName = this.#card("profile-name", profile, (g, w, h) => {
      const name = this.#profile?.name ?? "";
      write(g, name, w / 2, h / 2, { size: TYPE.title, width: w, align: "center" });
    });
    this.#profileDetails = this.#card("profile-details", profile, (g, w, h) => this.#paintDetails(g, w, h));
    this.#rename = new Button(surface, "fly-book-rename", { label: WORDS.editName, icon: "pencil" }, profile);
    this.#rename.onActivate = () => this.#name();
    this.#rename.enabled = typing !== null;
    this.#needs = NEED.map(({ key, icon }, i) => {
      const panel = new Panel(surface, `fly-book-${key}`, { radius: RADIUS.control, shadow: 0.33 }, needs);
      panel.semantic = { kind: "text", name: WORDS[key], group: WORDS.needs };
      const picture = layer.sprite(kit.icon(icon), panel.root);
      const text = this.#card(`need-${key}`, panel.root, (g, w, h) => {
        write(g, WORDS[key], 0, h * 0.29, { size: TYPE.min, ink: "soft", width: w });
        write(g, this.#needStates[i], 0, h * 0.72, { size: TYPE.label, width: w });
      });
      return { panel, icon: picture, text };
    });
    this.#needActions = NEED.map((need) => {
      if (!("action" in need)) return null;
      const offer = new Button(surface, `fly-book-offer-${need.action}`, { label: need.label, labelSize: TYPE.min }, needs);
      offer.onActivate = () => this.#actions.offer?.(this.#slot, need.action);
      return offer;
    });
    this.#awake = new CounterChip(surface, "fly-book-awake", { icon: "need-awake", text: "" }, needs);
    this.#asleep = new CounterChip(surface, "fly-book-asleep", { icon: "act-sleeping", text: "" }, needs);
    this.#counts = COUNTS.map(([key], i) => {
      this.#countTrays.push(new Panel(surface, `fly-book-count-tray-${i}`, { radius: RADIUS.tile, shadow: 0.44 }, today));
      return this.#card(`count-${key}`, today, (g, w, h) => {
        write(g, this.#countValues[i], w / 2, h < 51 ? 10 : h * 0.40, { size: h < 51 ? TYPE.emphasis : TYPE.heading, width: w - 12, align: "center" });
        write(g, this.#countLabels[i], w / 2, h - 8, { size: h < 51 ? TYPE.min : TYPE.caption, ink: "soft", width: w - 12, align: "center" });
      });
    });
    this.#countIcons = COUNTS.map(([, icon]) => layer.sprite(kit.icon(icon), today));
    this.#memoryNote = this.#card("memory-note", memories, (g, w, h) => {
      const note = this.#met.length ? STRINGS.memoryWiring : WORDS.memoryExplanation;
      const style = { size: TYPE.caption, ink: "soft", width: w - 6, align: "center" } as const;
      write(g, note === WORDS.memoryExplanation && measure(g, note, TYPE.caption) > w - 6 ? WORDS.memoryExplanationShort : note,
        w / 2, this.#markedMeal ? h / 4 : h / 2, style);
      if (this.#markedMeal) write(g, WORDS.mealMarker, w / 2, h * 0.75, style);
    });
    this.#memoryUnmetLabel = this.#card("memory-unmet", memories, (g, w, h) => {
      write(g, WORDS.memoryUnmet, w, h / 2, { size: TYPE.min, ink: "soft", width: w, align: "right" });
    });
    this.#memoryUnmet = SCENTS.map(([, icon]) => {
      const sprite = layer.sprite(kit.icon(icon), memories);
      sprite.silhouette = true;
      sprite.tint(0.34, 0.49, 0.54);
      sprite.opacity = 0.45;
      return sprite;
    });
    this.#memoryLegend = this.#card("memory-legend", memories, (g, w, h) => {
      write(g, WORDS.sweet, w / 4, h / 2, { size: TYPE.min, ink: "soft", width: w / 2, align: "center" });
      write(g, STRINGS.lessons.ball, 3 * w / 4, h / 2, { size: TYPE.min, ink: "soft", width: w / 2, align: "center" });
    });
    this.#memoryWires = this.#card("memory-wires", memories, (g, w) => this.#paintWires(g, w));
    for (const [key, icon] of SCENTS) {
      const root = layer.add(new Group(), memories);
      const glass = layer.add(new Glass(), root);
      glass.radius = RADIUS.control;
      glass.shadow = 0.4;
      const picture = layer.sprite(kit.icon(icon), root);
      const title = this.#card(`memory-${key}`, root, (g, w, h) => {
        const atMeal = this.#mealSmells.includes(key);
        const name = WORDS.smells[key] + (atMeal && h < 34 ? " †" : "");
        write(g, name, 0, h * (h >= 34 ? 0.33 : 0.5), { size: h >= 34 ? TYPE.caption : TYPE.min, width: w });
        if (h >= 34) write(g, atMeal ? WORDS.scentAtMeal : WORDS.scentEncountered,
          0, h * 0.73, { size: TYPE.min, ink: "soft", width: w, weight: 400 });
      });
      const sugar = new Gauge(surface, `fly-book-sugar-${key}`, { color: COLOR.hunger, value: 0, minFill: 2 }, root);
      const fright = new Gauge(surface, `fly-book-fright-${key}`, { color: COLOR.sleep, value: 0, minFill: 2 }, root);
      const name = WORDS.smells[key];
      sugar.semantic = { name: `${name}, ${WORDS.sweet}`, group: name };
      fright.semantic = { name: `${name}, ${STRINGS.lessons.ball}`, group: name };
      const unknown = (g: CanvasRenderingContext2D, w: number, h: number) => {
        write(g, WORDS.unavailable, w / 2, h / 2, { size: TYPE.caption, ink: "soft", align: "center" });
      };
      const sugarUnknown = this.#card(`sugar-unknown-${key}`, root, unknown);
      const frightUnknown = this.#card(`fright-unknown-${key}`, root, unknown);
      this.#memories.push({ root, glass, icon: picture, title, sugar, fright, sugarUnknown, frightUnknown });
    }
    this.#roster = Array.from({ length: ROSTER_SIZE }, (_, i) => {
      const tile = new RosterTile(surface, `fly-book-fly-${i}`, roster, art);
      tile.onActivate = () => {
        const fly = this.#snapshot?.flies[i];
        if (fly) this.#selectCompanion(fly);
      };
      return tile;
    });
    this.#rosterAdd = new Button(surface, "fly-book-add", { icon: "plus", label: WORDS.add, primary: true }, roster);
    this.#rosterAdd.onActivate = () => this.#confirm(WORDS.confirmAdd, "entry-flies", "plus", () => {
      this.#awaitingCompanion = true;
      this.#previousSlots = this.#snapshot?.flies.reduce((slots, fly) => slots | (1 << fly.slot), 0) ?? 0;
      this.#actions.add();
    });
    this.#rosterName = new Button(surface, "fly-book-companion-name", { label: WORDS.editName, labelSize: TYPE.min }, roster);
    this.#rosterName.enabled = typing !== null;
    this.#rosterName.onActivate = () => this.#name();
    this.#rosterFollow = new Button(surface, "fly-book-follow", { label: WORDS.follow, labelSize: TYPE.min }, roster);
    this.#rosterFollow.onActivate = () => {
      const fly = this.#selectedFly();
      if (fly && !fly.followed && fly.ready !== false) this.#confirm(WORDS.confirmFollow(fly.name), "frame-follow", "check", () => this.#actions.follow(fly.slot));
    };
    this.#rosterRest = new Button(surface, "fly-book-rest", { label: WORDS.rest, labelSize: TYPE.min }, roster);
    this.#rosterRest.onActivate = () => {
      const fly = this.#selectedFly();
      if (fly && this.#canRest(fly)) this.#confirm(WORDS.confirmRest(fly.name), "act-sleeping", "check", () => this.#actions.rest(fly.slot));
    };
    this.#rosterStatus = this.#card("roster-status", roster, (g, w, h) => {
      if (this.#snapshot?.adding) write(g, WORDS.adding, w / 2, h / 2, { size: TYPE.body, ink: "soft", width: w, align: "center" });
    });
    this.#rosterStatus.visible = false;
    this.#namePad = layer.add(new Group(), surface.content);
    this.#namePad.visible = false;
    layer.add(this.#nameScrim, this.#namePad);
    layer.add(this.#entryGlass, this.#namePad);
    this.#entryGlass.radius = RADIUS.panel;
    this.#entryGlass.solid = true;
    this.#nameEntry = this.#card("name-entry", this.#namePad, (g, w, h) => this.#paintEntry(g, w, h));
    this.#dialog = new Dialog(kit, "fly-book-dialog", surface.content);
    this.#dialog.action.onActivate = () => {
      const action = this.#confirming;
      this.#confirming = null;
      this.#dialog.close();
      action?.();
    };
    this.#dialog.onClose = () => { this.#confirming = null; };
    surface.root.visible = false;
    this.#showPage(false);
  }

  get active() { return this.#surface.root.visible && this.#closing === 0; }
  get slot() { return this.#slot; }
  get page() { return TABS[this.#tabs.selected].id; }
  get focusId() {
    const surface = this.#dialog.isOpen ? this.#dialog.action.surface : this.#surface;
    return surface.focus.current?.id ?? "";
  }
  get hitOwner() { return this.#dialog.isOpen ? "fly-book-dialog" : this.#surface.owner; }
  get modal() { return this.#entrySlot !== null ? "name" : this.#dialog.isOpen ? "confirm" : ""; }

  get accessSurface() {
    if (this.#entrySlot !== null) return null;
    return this.#dialog.isOpen ? this.#dialog.accessSurface : this.#surface;
  }

  get accessBody() {
    if (this.#entrySlot !== null) return "";
    if (this.#dialog.isOpen) return this.#dialog.accessBody;
    const fly = this.#profile;
    switch (this.page) {
      case "profile": return fly ? [
        fly.name,
        ...this.#profileFacts(fly).map(([label, value]) => `${label} ${value}`),
      ].join(". ") : "";
      case "needs": return fly?.name;
      case "today": return [fly?.name, ...COUNTS.map((_, i) =>
        `${this.#countLabels[i]} ${this.#countValues[i] === WORDS.unavailable ? "unavailable" : this.#countValues[i]}`),
      ].filter(Boolean).join(". ");
      case "memories": return [
        fly?.name,
        this.#met.length ? STRINGS.memoryWiring : WORDS.memoryEmpty,
        ...(this.#mealSmells.length ? [WORDS.scentsAtMeal(this.#mealSmells.map(scentName).join(", "))] : []),
        ...this.#wires.map(({ from, to }) => `${scentName(from)} and ${scentName(to)} linked`),
      ].filter(Boolean).join(". ");
      case "companions": return this.#adding ? WORDS.adding : undefined;
    }
  }

  open(slot: number, showFocus = false) {
    this.#slot = slot;
    this.#closing = 0;
    this.#surface.root.visible = true;
    this.#kit.layer.raise(this.#surface.root);
    this.#tabs.selected = 0;
    this.#surface.focusOn(this.#tabs.widgets[0]);
    this.#surface.showFocus(showFocus);
    const m = this.#pane.motion();
    m.dy.snap(30).tune(MOTION.rise, 0.92).to(0);
    m.opacity.snap(0).tune(MOTION.fade).to(1);
    m.scale.snap(0.97).tune(MOTION.grow, 0.9).to(1);
    this.#scrim.motion().opacity.snap(0).tune(MOTION.fade).to(0.22);
  }

  close() {
    if (!this.active) return;
    if (this.#entrySlot !== null) this.#typing?.end();
    this.#entrySlot = null;
    this.#namePad.visible = false;
    this.#dialog.close();
    this.#awaitingCompanion = false;
    this.#surface.showFocus(false);
    this.#closing = uiPreferences.reduceMotion ? SHORT_FADE : MOTION.rise;
    this.#pane.motion().dy.to(uiPreferences.reduceMotion ? 0 : 20);
    this.#pane.motion().opacity.to(0);
    this.#scrim.motion().opacity.to(0);
  }

  press(button: KitButton, repeat = false) {
    if (!this.active) return false;
    if (this.#entrySlot !== null) {
      if (button === "back" && !repeat) {
        this.#typing?.end();
        this.#entrySlot = null;
        this.#namePad.visible = false;
      }
    } else if (this.#dialog.isOpen) {
      this.#dialog.press(button, repeat);
    } else if (this.page === "companions" && this.#surface.showingFocus &&
      (button === "up" || button === "down") && this.#rosterArrow(button)) {
      return true;
    } else if (this.#surface.press(button, repeat) === "back") {
      this.#actions.close();
    } else if (this.page === "companions" && this.#surface.showingFocus) {
      this.#selectFocusedCompanion();
    }
    return true;
  }

  /** A browser keyboard is opened directly from the platform's tap event. */
  typeNow(id: string) {
    if (!this.active || this.modal || !this.#typing || !this.#selectedFly()) return false;
    if (id !== "fly-book-rename" && id !== "fly-book-companion-name") return false;
    this.#surface.point({ type: "cancel", x: 0, y: 0, dx: 0, dy: 0, tap: false, hit: null });
    this.#name();
    return true;
  }

  point(p: KitPoint) {
    if (!this.active) return false;
    if (this.#entrySlot === null) {
      if (this.#dialog.isOpen) this.#dialog.point(p);
      else this.#surface.point(p);
    }
    return true;
  }

  update(dt: number, frame: Frame, snapshot: FlyBookSnapshot) {
    if (!this.#surface.root.visible) return;
    this.#dialog.update(dt);
    if (this.#closing > 0) {
      this.#closing = Math.max(0, this.#closing - dt);
      if (this.#closing === 0) this.#surface.root.visible = false;
      return;
    }
    this.#snapshot = snapshot;
    if (!this.#frame || this.#typeScale !== uiPreferences.textScale || !sameFrame(this.#frame, frame)) {
      this.#frame = frame;
      this.#typeScale = uiPreferences.textScale;
      this.#layout(frame);
    }
    const previousSlot = this.#slot;
    const fly = snapshot.flies.find((f) => f.slot === this.#slot) ?? snapshot.flies.find((f) => f.followed);
    this.#slot = fly?.slot ?? this.#slot;
    if (previousSlot !== this.#slot && this.page === "companions") {
      this.#surface.focusOn((fly && this.#roster[snapshot.flies.indexOf(fly)]) ?? this.#tabs.widgets[4]);
    }
    if (this.#headingFly?.name !== fly?.name || this.#headingFly?.colour !== fly?.colour) {
      this.#headingFly = fly;
      this.#heading.invalidate();
    }
    this.#updateName();
    switch (this.page) {
      case "profile":
        this.#updateProfile(fly, snapshot.home);
        break;
      case "needs":
        this.#updateNeeds(snapshot.needs, fly?.ready !== false);
        break;
      case "today":
        this.#updateToday(snapshot.today);
        break;
      case "memories":
        this.#updateMemories(snapshot);
        break;
      case "companions":
        this.#updateRoster(snapshot);
        break;
    }
    // A roster action also needs the current record, even when its Profile is hidden.
    if (this.page !== "profile") this.#profile = fly;
    this.#surface.update(dt);
  }

  #card(id: string, parent: Group, paint: Paint) {
    const card = this.#kit.layer.card(`fly-book:${id}`, 1, 1, paint, parent);
    card.hittable = false;
    return card;
  }

  #showPage(animate: boolean) {
    const selected = this.#tabs.selected;
    for (let i = 0; i < this.#pages.length; i++) this.#pages[i].visible = i === selected;
    const m = this.#pages[selected].motion();
    if (animate) {
      m.opacity.snap(0).tune(MOTION.fade).to(1);
      m.dy.snap(7).tune(MOTION.rise, 0.85).to(0);
    }
    this.#heading.invalidate();
  }

  #confirm(text: string, icon: IconId, action: IconId, onConfirm: () => void) {
    this.#confirming = onConfirm;
    this.#dialog.open({ text, icon, action, cancel: true });
  }

  #name() {
    const fly = this.#selectedFly();
    if (!this.#typing || !fly) return;
    this.#entrySlot = fly.slot;
    this.#entryValue = fly.name;
    this.#entryCaret = this.#entryValue.length;
    this.#nameEntry.invalidate();
    this.#namePad.visible = true;
    this.#typing.begin({ id: "fly-book-name", value: this.#entryValue, kind: "name", label: WORDS.name, max: 24 });
  }

  #updateName() {
    const typing = this.#typing;
    const slot = this.#entrySlot;
    if (!typing || slot === null) return;
    if (this.#entryValue !== typing.value || this.#entryCaret !== typing.caret) {
      this.#entryValue = typing.value;
      this.#entryCaret = typing.caret;
      this.#nameEntry.invalidate();
    }
    const ended = typing.take();
    if (!ended) return;
    const name = typing.value.trim();
    this.#entrySlot = null;
    this.#namePad.visible = false;
    if (ended === "done" && name && name !== this.#selectedFly()?.name) {
      this.#confirm(WORDS.confirmName(name), "pencil", "check", () => this.#actions.rename(slot, name));
    }
  }

  #paintEntry(g: CanvasRenderingContext2D, w: number, h: number) {
    write(g, WORDS.name, 0, 17, { size: TYPE.label, ink: "soft", width: w });
    const size = TYPE.heading;
    const shift = Math.max(0, measure(g, this.#entryValue.slice(0, this.#entryCaret), size) - w + 8);
    g.save();
    g.beginPath();
    g.rect(0, 26, w, h - 26);
    g.clip();
    write(g, this.#entryValue, -shift, h - 23, { size });
    setType(g, size);
    g.fillStyle = COLOR.aquaDeep;
    g.fillRect(g.measureText(this.#entryValue.slice(0, this.#entryCaret)).width - shift, h - 36, 2, 26);
    g.restore();
  }

  #paintDetails(g: CanvasRenderingContext2D, w: number, h: number) {
    const rows = 5;
    const extra = 15;
    const row = (h - extra) / rows;
    const valueSize = w < 235 ? TYPE.min : TYPE.label;
    const fly = this.#profile;
    if (!fly) return;
    const values = this.#profileFacts(fly);
    for (let i = 0; i < rows; i++) {
      const y = row * (i + 0.5) + (i === 3 ? extra / 2 : i > 3 ? extra : 0);
      write(g, values[i][0], 1, y, { size: TYPE.min, ink: "soft" });
      const value = values[i][1];
      const valueWidth = w - measure(g, values[i][0], TYPE.min) - (i === 4 ? 25 : 9);
      paragraph(g, value, w - 1, y, valueWidth, { size: i === 3 && h < 130 ? TYPE.min : valueSize, lines: i === 3 ? 2 : 1, leading: 1, align: "right" });
      if (i === 4) tintDot(g, w - Math.min(valueWidth, measure(g, value, valueSize)) - 10, y, 5.5, fly.colour);
      if (i < rows - 1) {
        g.fillStyle = COLOR.hairline;
        g.fillRect(0, Math.round(row * (i + 1) + (i >= 3 ? extra : 0)), w, 1);
      }
    }
  }

  #profileFacts(fly: FlyBookFly) {
    const colour = WORDS.colourNames[COLOURS.indexOf(fly.colour as (typeof COLOURS)[number])] ?? "";
    return [
      [WORDS.born, this.#born],
      [WORDS.age, this.#age],
      [WORDS.lean, fly.mirrored ? WORDS.right : WORDS.left],
      [WORDS.home, this.#home],
      [WORDS.enamel, colour],
    ];
  }

  #updateProfile(fly: FlyBookFly | undefined, home: string) {
    if (!fly) return;
    if (this.#profileNameText !== fly.name) {
      this.#profileNameText = fly.name;
      this.#profileName.invalidate();
    }
    const now = Date.now();
    const age = Math.floor(Math.max(0, now - fly.born) / 60000);
    if (this.#bornAt !== fly.born || this.#ageMinutes !== age || this.#home !== home || this.#profileMirror !== fly.mirrored || this.#profileColour !== fly.colour) {
      this.#bornAt = fly.born;
      this.#born = dateLabel(fly.born);
      this.#ageMinutes = age;
      this.#age = ageLabel(age * 60);
      this.#home = home;
      this.#profileMirror = fly.mirrored;
      this.#profileColour = fly.colour;
      tintEnamel(this.#enamel, fly.colour);
      this.#profileDetails.invalidate();
    }
    this.#profile = fly;
    this.#portrait[0].visible = !fly.mirrored;
    this.#portrait[1].visible = fly.mirrored;
  }

  #profileNameText = "";
  #bornAt = -1;
  #ageMinutes = -1;
  #profileMirror = false;
  #profileColour = "";

  #updateNeeds(needs: FlyBookSnapshot["needs"], ready: boolean) {
    for (let i = 0; i < NEED.length; i++) {
      const { key, high, states } = NEED[i];
      const value = needs?.[key];
      const state = value == null ? WORDS.unavailable : states[value < 0.25 ? 0 : value < high ? 1 : 2];
      if (this.#needStates[i] !== state) {
        this.#needStates[i] = state;
        const { panel, text } = this.#needs[i];
        panel.semantic!.value = value == null ? "Unavailable" : state;
        text.invalidate();
      }
      const action = this.#needActions[i];
      if (action) action.enabled = value != null && ready && !!this.#actions.offer;
    }
    const asleep = needs?.asleep ?? null;
    this.#awake.root.visible = asleep === false;
    this.#asleep.root.visible = asleep === true;
    if (needs && asleep !== null) {
      const chip = asleep ? this.#asleep : this.#awake;
      chip.text = WORDS.elapsed(asleep ? STRINGS.needs.asleep : STRINGS.needs.awake, duration(needs.sleepStateSeconds));
    }
  }

  #updateToday(day: Day | null) {
    for (let i = 0; i < COUNTS.length; i++) {
      const [key] = COUNTS[i];
      const value = !day ? WORDS.unavailable : key === "walked" ? walked(day[key])
        : key === "groomed" && day.groomed > 0 && day.groomed < 1 ? "< 1 s"
        : key === "flown" || key === "groomed" ? duration(day[key]) : String(day[key]);
      if (value === this.#countValues[i]) continue;
      this.#countValues[i] = value;
      this.#countLabels[i] = key === "takeOffs" && day?.takeOffs === 1 ? WORDS.takeOff
        : key === "meals" && day?.meals === 1 ? WORDS.meal : WORDS[key];
      this.#counts[i].invalidate();
    }
  }

  #paintWires(g: CanvasRenderingContext2D, w: number) {
    let rail = 0;
    g.strokeStyle = "#a092c7";
    g.lineWidth = 1.15;
    g.lineCap = "round";
    g.lineJoin = "round";
    const offsets = SCENTS.map(([key]) => -this.#wires.filter((wire) => wire.from === key || wire.to === key).length);
    for (const { from, to } of this.#wires) {
      const left = SCENTS.findIndex(([key]) => key === from);
      const right = SCENTS.findIndex(([key]) => key === to);
      if (!(this.#memoryY[left] >= 0 && this.#memoryY[right] >= 0)) continue;
      // Separate sockets make two paths to the same scent distinguishable.
      const a = this.#memoryY[left] + (offsets[left] += 2.4);
      const b = this.#memoryY[right] + (offsets[right] += 2.4);
      const x = w - 4 - 2.6 * rail++;
      g.beginPath();
      g.moveTo(w, a);
      g.lineTo(x + 3, a);
      g.quadraticCurveTo(x, a, x, a + Math.sign(b - a) * 3);
      g.lineTo(x, b - Math.sign(b - a) * 3);
      g.quadraticCurveTo(x, b, x + 3, b);
      g.lineTo(w, b);
      g.stroke();
    }
  }

  #updateMemories(snapshot: FlyBookSnapshot) {
    const newMeal = !sameScents(this.#mealSmells, snapshot.mealSmells ?? NO_SCENTS);
    if (newMeal) {
      this.#mealSmells = snapshot.mealSmells ?? NO_SCENTS;
      for (const memory of this.#memories) memory.title.invalidate();
    }
    if (newMeal || !sameScents(this.#met, snapshot.met) || !sameWires(this.#wires, snapshot.links)) {
      this.#met = snapshot.met;
      this.#wires = snapshot.links;
      this.#layoutMemories();
    }
    for (let i = 0; i < SCENTS.length; i++) {
      const memory = this.#memories[i];
      if (!memory.root.visible) continue;
      const key = SCENTS[i][0];
      const reading = snapshot.readings?.find((r) => r.smell === key);
      readGauge(memory.sugar, reading?.sweet);
      readGauge(memory.fright, reading?.fright);
      memory.sugarUnknown.visible = reading?.sweet == null;
      memory.frightUnknown.visible = reading?.fright == null;
    }
  }

  #updateRoster(snapshot: FlyBookSnapshot) {
    if (this.#awaitingCompanion) {
      const index = snapshot.flies.findIndex((fly) => !(this.#previousSlots & (1 << fly.slot)));
      if (index >= 0) {
        this.#awaitingCompanion = false;
        this.#slot = snapshot.flies[index].slot;
        this.#surface.focusOn(this.#roster[index]);
      } else if (!snapshot.adding) this.#awaitingCompanion = false;
    }
    let selected: FlyBookFly | undefined;
    for (let i = 0; i < this.#roster.length; i++) {
      const fly = snapshot.flies[i];
      const isSelected = fly?.slot === this.#slot;
      if (isSelected) selected = fly;
      this.#roster[i].show(fly, isSelected);
    }
    const canAdd = snapshot.flies.length < snapshot.maxFlies && !snapshot.adding;
    this.#rosterAdd.root.visible = canAdd;
    if (this.#surface.focus.current === this.#rosterAdd && !canAdd) {
      const index = selected ? snapshot.flies.indexOf(selected) : 0;
      this.#surface.focusOn(this.#roster[index]);
    }
    if (this.#adding !== !!snapshot.adding) {
      this.#adding = !!snapshot.adding;
      this.#rosterStatus.visible = this.#adding;
      this.#rosterStatus.invalidate();
    }
    this.#syncRosterActions(selected);
    if (!this.#surface.focus.current?.focusable && !this.#dialog.isOpen) {
      const index = selected ? snapshot.flies.indexOf(selected) : -1;
      this.#surface.focusOn(this.#roster[index] ?? this.#tabs.widgets[4]);
    }
    const footer = canAdd || this.#adding;
    if (this.#rosterCount !== snapshot.flies.length || this.#rosterFooter !== footer) {
      this.#rosterCount = snapshot.flies.length;
      this.#rosterFooter = footer;
      this.#layoutRoster();
    }
  }

  #layout(frame: Frame) {
    const { safe, margin, x, y, w, h, narrow, short, phone } = flyBookBounds(frame);
    this.#w = w;
    this.#h = h;
    this.#narrow = narrow;
    this.#pad = narrow ? 12 : 20;
    const { width, height } = frame.design;
    this.#scrim.place(0, 0, width, height);
    this.#pane.place(Math.round(x), Math.round(y), this.#w, this.#h);
    this.#panel.glass.solid = !this.#narrow && !short;
    this.#panel.place(0, 0, this.#w, this.#h);
    const start = short ? 44 : 58;
    const tabH = short ? 38 : 44;
    const separateBack = phone && narrow;
    const tabY = this.#h - tabH - (separateBack ? SIZE.target + 16 : short ? 8 : 14);
    this.#body = Math.max(1, tabY - start - (short ? 5 : 12));
    for (const page of this.#pages) page.place(this.#pad, start, this.#w - 2 * this.#pad, this.#body);
    this.#back.place(this.#w - this.#pad - SIZE.target, phone ? this.#h - SIZE.target - 8 : short ? 6 : 12, SIZE.target, SIZE.target);
    const inner = this.#w - 2 * this.#pad;
    put(this.#kit, this.#heading, this.#pad, short ? 6 : 12, inner - (phone ? 0 : SIZE.target + 8), SIZE.target);
    this.#tabs.place(this.#pad, tabY, inner - (phone && !separateBack ? SIZE.target + 8 : 0), tabH);
    this.#layoutProfile();
    this.#layoutNeeds();
    this.#layoutToday();
    this.#layoutMemories();
    this.#layoutRoster();
    this.#dialog.layout(width, height, frame.safe);
    const editWidth = Math.min(420, safe.w - 2 * margin);
    const editX = safe.x + (safe.w - editWidth) / 2;
    const editY = safe.y + (this.#narrow ? Math.min(100, this.#body * 0.16) : Math.max(18, (safe.h - 130) / 3));
    this.#nameScrim.place(0, 0, width, height);
    this.#entryGlass.place(editX, editY, editWidth, 100);
    put(this.#kit, this.#nameEntry, editX + 16, editY + 8, editWidth - 32, 86);
  }

  #layoutProfile() {
    const w = this.#w - 2 * this.#pad;
    const h = this.#body;
    if (this.#narrow) {
      const art = Math.max(25, Math.min(w * 0.67, h - 223));
      mountEnamel(this.#enamel, (w - art) / 2, 0, art);
      for (const image of this.#portrait) image.place((w - art) / 2, 0, art, art);
      put(this.#kit, this.#profileName, 0, art + 1, w, 32);
      put(this.#kit, this.#profileDetails, 0, art + 35, w, Math.min(h - art - 75, 155));
      this.#rename.place((w - 154) / 2, h - SIZE.target, 154, SIZE.target);
      return;
    }
    const split = Math.round(w * (h < 180 ? 0.36 : 0.44));
    const gap = 12;
    const art = Math.min(204, split - 10, h - 41);
    const y = (h - art - 38) / 2;
    mountEnamel(this.#enamel, (split - art) / 2, y, art);
    for (const image of this.#portrait) image.place((split - art) / 2, y, art, art);
    put(this.#kit, this.#profileName, 0, y + art, split, 38);
    const buttonH = h < 180 ? SIZE.target : SIZE.pill;
    const rows = Math.min(h - buttonH - 6, 165);
    const open = (h - rows - buttonH - 6) / 2;
    put(this.#kit, this.#profileDetails, split + gap, open, w - split - gap, rows);
    const buttonWidth = Math.min(w - split - gap, 167);
    this.#rename.place(w - buttonWidth, open + rows + 6, buttonWidth, buttonH);
  }

  #rosterArrow(direction: "up" | "down") {
    const current = this.#surface.focus.current;
    const index = this.#roster.findIndex((tile) => tile === current);
    const selected = Math.max(0, this.#snapshot?.flies.findIndex((fly) => fly.slot === this.#slot) ?? 0);
    const rowWidth = this.#narrow ? 2 : ROSTER_SIZE;
    const tab = this.#tabs.widgets[4];
    const action = this.#rosterFollow.focusable ? this.#rosterFollow
      : this.#rosterName.focusable ? this.#rosterName : this.#rosterRest;
    let next: Widget | null = null;
    if (current === tab && direction === "up") next = this.#rosterAdd.focusable ? this.#rosterAdd : action;
    else if (current === this.#rosterAdd) next = direction === "up" ? action : tab;
    else if (current === this.#rosterName || current === this.#rosterFollow || current === this.#rosterRest) {
      next = direction === "up" ? this.#roster[selected] : this.#rosterAdd.focusable ? this.#rosterAdd : tab;
    } else if (index >= 0) {
      const portrait = this.#roster[index + (direction === "up" ? -rowWidth : rowWidth)];
      next = portrait?.focusable ? portrait : direction === "up" ? this.#back : action;
      if (!next.focusable && direction === "down") next = this.#rosterAdd.focusable ? this.#rosterAdd : tab;
    } else if (current === this.#back && direction === "down") next = this.#roster[selected];
    if (!next?.focusable) return false;
    this.#surface.focusOn(next);
    this.#selectFocusedCompanion();
    return true;
  }

  #selectFocusedCompanion() {
    const index = this.#roster.findIndex((tile) => tile === this.#surface.focus.current);
    const fly = this.#snapshot?.flies[index];
    if (fly) this.#selectCompanion(fly);
  }

  #selectedFly() {
    return this.#snapshot?.flies.find((fly) => fly.slot === this.#slot);
  }

  #selectCompanion(fly: FlyBookFly) {
    this.#slot = fly.slot;
    this.#syncRosterActions(fly);
  }

  #canRest(fly: FlyBookFly) {
    return fly.removable ?? (this.#snapshot?.flies.length ?? 0) > 1;
  }

  #syncRosterActions(selected?: FlyBookFly) {
    this.#rosterFollow.label = selected?.followed ? (this.#narrow ? WORDS.current : WORDS.following) : WORDS.follow;
    this.#rosterFollow.enabled = selected !== undefined && !selected.followed && selected.ready !== false;
    this.#rosterRest.enabled = selected !== undefined && this.#canRest(selected);
  }

  #layoutNeeds() {
    const w = this.#w - 2 * this.#pad;
    const cols = this.#narrow ? 1 : 2;
    const gap = 6;
    const width = (w - gap * (cols - 1)) / cols;
    const rows = NEED.length / cols;
    const foot = 24;
    const offerH = SIZE.target;
    const offerRows = cols === 1 ? 2 : 1;
    const statusH = Math.max(34, Math.min(54, Math.floor(
      (this.#body - foot - offerRows * (offerH + 3) - rows * gap) / rows,
    )));
    const used = rows * (statusH + gap) + offerRows * (offerH + 3) + foot;
    let y = Math.max(0, (this.#body - used) / 2);
    for (let i = 0; i < NEED.length; i += cols) {
      const offered = this.#needActions[i] !== null;
      for (let c = 0; c < cols; c++) {
        const x = c * (width + gap);
        const { panel, icon, text } = this.#needs[i + c];
        const size = Math.min(28, statusH * 0.62);
        const textX = size + 12;
        panel.place(x, y, width, statusH);
        icon.place(6, (statusH - size) / 2, size, size);
        put(this.#kit, text, textX, 0, width - textX - 5, statusH);
        const buttonW = Math.min(136, width);
        this.#needActions[i + c]?.place(x + (width - buttonW) / 2, y + statusH + 3, buttonW, offerH);
      }
      y += statusH + gap + (offered ? offerH + 3 : 0);
    }
    const chipW = Math.min(252, w);
    this.#awake.place((w - chipW) / 2, y, chipW, foot);
    this.#asleep.place((w - chipW) / 2, y, chipW, foot);
  }

  #layoutToday() {
    const w = this.#w - 2 * this.#pad;
    const cols = this.#narrow ? 2 : 3;
    const gap = 10;
    const rows = Math.ceil(COUNTS.length / cols);
    const height = Math.min(this.#narrow ? 104 : 112, (this.#body - gap * (rows - 1)) / rows);
    const width = (w - gap * (cols - 1)) / cols;
    const start = (this.#body - rows * height - (rows - 1) * gap) / 2;
    for (let i = 0; i < COUNTS.length; i++) {
      const row = Math.floor(i / cols);
      const rowCount = Math.min(cols, COUNTS.length - row * cols);
      const x = (w - width * rowCount - (rowCount - 1) * gap) / 2 + i % cols * (width + gap);
      const y = start + row * (height + gap);
      const portraitHeight = Math.min(44, Math.max(14, height - 45), height * 0.35);
      this.#countTrays[i].place(x, y, width, height);
      this.#countIcons[i].place(x + (width - portraitHeight) / 2, y + 4, portraitHeight, portraitHeight);
      put(this.#kit, this.#counts[i], x, y + portraitHeight - 1, width, height - portraitHeight - 2);
    }
  }

  #layoutMemories() {
    const w = this.#w - 2 * this.#pad;
    const met = this.#snapshot?.met ?? [];
    const count = SCENTS.reduce((n, [key]) => n + Number(met.includes(key)), 0);
    const compact = this.#body < 185;
    const legend = count > 0 ? (compact ? 16 : 17) : 0;
    const noteLine = compact ? 18 : 23;
    const gap = compact ? 3 : MEMORY_GAP;
    const rails = this.#wires.length ? Math.min(35, this.#wires.length * 3 + 7) : 0;
    const unseen = SCENTS.length - count;
    const strip = unseen ? (compact ? 25 : 39) : 0;
    const space = this.#body - legend - noteLine - strip - Math.max(0, count - 1) * gap;
    this.#markedMeal = count > 0 && space < 34 * count && this.#mealSmells.length > 0;
    const note = this.#markedMeal ? noteLine * 2 : noteLine;
    const height = Math.min(MEMORY_H, Math.max(14, (space - (note - noteLine)) / Math.max(1, count)));
    const rows = count * height + Math.max(0, count - 1) * gap;
    const start = Math.max(0, (this.#body - rows - note - legend - strip) / 2);
    const panelW = w - rails;
    const titleW = panelW < 260 ? 107 : 125;
    const gaugeW = Math.max(21, (panelW - titleW - 10) / 2);
    const bubble = Math.min(height - 6, 24);
    const track = Math.min(height - 6, 14);
    const marginY = (height - bubble) / 2;
    this.#memoryLegend.visible = count !== 0;
    put(this.#kit, this.#memoryLegend, rails + titleW, start, 2 * gaugeW, legend);
    const foot = start + legend + rows;
    put(this.#kit, this.#memoryNote, 0, foot, w, note);
    const labelW = Math.min(100, w * 0.47);
    const iconSize = unseen ? Math.max(0, Math.min(strip - 4, (w - labelW - SPACE.sm) / unseen)) : 0;
    const stripW = labelW + SPACE.sm + unseen * iconSize;
    const stripX = (w - stripW) / 2;
    this.#memoryUnmetLabel.visible = unseen > 0;
    if (unseen) put(this.#kit, this.#memoryUnmetLabel, stripX, foot + note, labelW, strip);
    let silhouette = 0;
    for (let i = 0; i < SCENTS.length; i++) {
      const sprite = this.#memoryUnmet[i];
      sprite.visible = !met.includes(SCENTS[i][0]);
      if (sprite.visible) sprite.place(stripX + labelW + SPACE.sm + silhouette++ * iconSize, foot + note + (strip - iconSize) / 2, iconSize, iconSize);
    }
    put(this.#kit, this.#memoryWires, 0, 0, rails + 1, this.#body);
    this.#memoryWires.visible = rails > 0;
    this.#memoryY.fill(-1);
    let row = 0;
    for (let i = 0; i < SCENTS.length; i++) {
      const memory = this.#memories[i];
      memory.root.visible = met.includes(SCENTS[i][0]);
      if (!memory.root.visible) continue;
      const y = start + legend + row++ * (height + gap);
      this.#memoryY[i] = y + height / 2;
      memory.root.place(rails, y, panelW, height);
      memory.glass.place(0, 0, panelW, height);
      memory.icon.place(6, marginY, bubble, bubble);
      put(this.#kit, memory.title, bubble + 9, 0, titleW - bubble - 10, height);
      memory.sugar.place(titleW + 3, (height - track) / 2, gaugeW - 8, track);
      memory.fright.place(titleW + gaugeW + 3, (height - track) / 2, gaugeW - 8, track);
      put(this.#kit, memory.sugarUnknown, titleW, 0, gaugeW, height);
      put(this.#kit, memory.frightUnknown, titleW + gaugeW, 0, gaugeW, height);
    }
    this.#memoryWires.invalidate();
    this.#memoryNote.invalidate();
  }

  #layoutRoster() {
    const w = this.#w - 2 * this.#pad;
    const count = Math.max(1, this.#rosterCount);
    const cols = this.#narrow ? 2 : 4;
    const gap = 10;
    const rows = Math.ceil(count / cols);
    const width = (w - gap * (cols - 1)) / cols;
    const buttonH = this.#body < 260 ? SIZE.target : SIZE.pill;
    const toolbar = (this.#rosterFooter ? 2 : 1) * (buttonH + gap);
    const height = Math.min(ROSTER_H, (this.#body - toolbar - (rows - 1) * gap) / rows);
    const artHeight = rows * height + (rows - 1) * gap;
    const y = Math.max(0, (this.#body - artHeight - toolbar) / 2);
    for (let i = 0; i < this.#roster.length; i++) {
      const row = Math.floor(i / cols);
      const rowCount = Math.max(1, Math.min(cols, count - row * cols));
      const left = (w - rowCount * width - (rowCount - 1) * gap) / 2;
      this.#roster[i].place(left + i % cols * (width + gap), y + row * (height + gap), width, height);
    }
    const barY = y + artHeight + gap;
    const buttonGap = 6;
    const buttonWidth = (w - buttonGap * 2) / 3;
    this.#rosterName.place(0, barY, buttonWidth, buttonH);
    this.#rosterFollow.place(buttonWidth + buttonGap, barY, buttonWidth, buttonH);
    this.#rosterRest.place(2 * (buttonWidth + buttonGap), barY, buttonWidth, buttonH);
    const addWidth = Math.min(186, w);
    const addY = barY + buttonH + gap;
    this.#rosterAdd.place((w - addWidth) / 2, addY, addWidth, buttonH);
    put(this.#kit, this.#rosterStatus, 0, addY, w, buttonH);
  }
}
