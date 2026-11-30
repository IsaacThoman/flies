import * as THREE from "three";
import { REGIONS } from "@fly/brain";
import { COMMAND_ORDER } from "@fly/contracts";
import { NERVE_PARTS, SOMA_GROUPS, createNervesPanelMaterial, somaPlaces } from "@fly/fly";
import type { FlyNervesModel, NervesPanelUniforms } from "@fly/fly";
import { COLOR, Group, RADIUS, Scrim, SlideTrack, TYPE, drawIcon, frostedPane, measure, roundedRect, uiPreferences, write } from "@fly/ui";
import type { Card, IconId, SemanticCommand, Sprite, UiLayer, WidgetSemantics } from "@fly/ui";
import { TV_FRAME } from "../display.ts";
import type { Frame } from "../display.ts";
import { NerveGlow, glowTarget } from "../nerves/glow.ts";
import { NERVES_VIEW } from "../nerves/panel.ts";
import { partRegions } from "../nerves/regions.ts";
import { COMMANDS as ALL_COMMANDS, SENSES } from "../stats/panel.ts";
import { hudLayout, safeRect } from "../ui/layout.ts";
import type { HudLayout, Rect } from "../ui/layout.ts";
import { AFTER, explain, rise } from "./pick.ts";
import type { Why } from "./pick.ts";
import { AT, CAPACITY, Clip, SAMPLE_HZ } from "./recorder.ts";
import type { Action, Recorder } from "./recorder.ts";

export const SLOW = 0.25;
const END_HOLD = 1.2;
const SCRUB_HOLD = 1.5;
const FADE_IN = 0.2;
/** What the unmarked parts glow at, as a share of their recorded glow, while something is marked. */
export const DIM = 0.35;

const PAD = 12;
const GAP = 8;
const HEAD = 20;
export const REPLAY_ROW = 17;
const NAME = 76;
const BAR = 36;
const SENSE_WIDTH = NAME + BAR + 4;
const RATE_WIDTH = 56;
const COMMAND_WIDTH = NAME + BAR + RATE_WIDTH + 6;
const GRAPH_H = 35;
const TRACK_H = 18;
const LINE_H = HEAD + GRAPH_H + TRACK_H;
const TRACK_PAD = TRACK_H / 2;
const LARGEST = 1.35;

const INPUT_COLOR = "#206c89";
const OUTPUT_COLOR = "#9a5021";
const INPUT_RGB = [0.125, 0.424, 0.537] as const;
const OUTPUT_RGB = [0.604, 0.314, 0.129] as const;
const LABEL = { size: TYPE.min } as const;
const RATE = { size: TYPE.min, align: "right" } as const;
const COMMANDS = ALL_COMMANDS.filter((c) => c.key !== "sing");
const ACTION_ICONS: Record<Action, IconId> = {
  takeoff: "act-flying", feed: "act-feeding", back: "act-backing", groom: "act-grooming", sing: "act-singing",
  turnLeft: "act-turning", turnRight: "act-turning", walk: "act-walking",
};
const SENSE_ICONS: Partial<Record<typeof SENSES[number][0], IconId>> = {
  loomLeft: "view-eyes", loomRight: "view-eyes", touch: "slot-finger",
  bumpLeft: "slot-feather", bumpRight: "slot-feather", wind: "slot-breeze",
  sweet: "food-sugar", bitter: "food-laced", water: "food-water", smell: "food-scent-drops",
  grounded: "act-walking", legs: "act-walking", maleTaste: "act-tasting", wingbeat: "act-flying",
};

function regionIcon(id: string): IconId {
  if (id === "antenna-smell") return "food-scent-drops";
  if (id.startsWith("johnston")) return "slot-feather";
  if (id === "mouthparts") return "act-tasting";
  if (id === "leg-sensory" || id === "proprioceptors") return "act-walking";
  if (id.endsWith("bristles") || id.endsWith("sensory")) return "slot-finger";
  return "view-eyes";
}

const ORDER = COMMANDS.map((c) => COMMAND_ORDER.indexOf(c.key));
const ACTION_LABEL: Record<Action, string> = {
  takeoff: "Take-off", feed: "Feeding", back: "Backing up", groom: "Grooming", sing: "Singing",
  turnLeft: "Turning left", turnRight: "Turning right", walk: "Walking",
};
const RATE_GROUPS = COMMANDS.map((c) => c.rates.map((rate) => SOMA_GROUPS.findIndex((g) => g.rate === rate)));

type Column = { x: number; y: number; from: number; count: number };
export type CardShape = { width: number; height: number; picture: Rect; scale: number; inputs: Column[]; out: Rect; line: Rect };
export type CardKind = "wide" | "tall" | "low";
export const CARD_KINDS: readonly CardKind[] = ["wide", "tall", "low"];

function pictureOf(h: number): Rect {
  return { x: PAD, y: PAD, w: h * (2 * NERVES_VIEW.halfWidth) / (NERVES_VIEW.top - NERVES_VIEW.bottom), h };
}

function columns(x: number, y: number, count: number, step: number): Column[] {
  const rows = Math.ceil(SENSES.length / count);
  return Array.from({ length: count }, (_, i) => ({ x: x + i * step, y, from: i * rows, count: Math.min(rows, SENSES.length - i * rows) }));
}

/** Wide gives the anatomy the full height. Tall puts it next to the commands and gives the senses their own two columns. Low splits the senses in three. */
export function cardShape(kind: CardKind): CardShape {
  const outH = HEAD + COMMANDS.length * REPLAY_ROW;
  const inH = HEAD + Math.ceil(SENSES.length / (kind === "low" ? 3 : 2)) * REPLAY_ROW;
  let picture: Rect, inputs: Column[], out: Rect, line: Rect, width: number;
  if (kind === "tall") {
    picture = pictureOf(outH);
    out = { x: picture.x + picture.w + GAP, y: PAD, w: COMMAND_WIDTH, h: outH };
    width = out.x + out.w + PAD;
    const inY = PAD + outH + GAP;
    // Spread the two wells across the space under the anatomy and commands.
    inputs = columns(PAD, inY, 2, (width - 2 * PAD) / 2);
    line = { x: PAD, y: inY + inH + GAP, w: width - 2 * PAD, h: LINE_H };
  } else if (kind === "low") {
    picture = pictureOf(Math.max(outH, inH + GAP + LINE_H));
    const x = picture.x + picture.w + GAP;
    const inputW = 3 * SENSE_WIDTH + 2 * GAP;
    inputs = columns(x, PAD, 3, SENSE_WIDTH + GAP);
    out = { x: x + inputW + GAP, y: PAD, w: COMMAND_WIDTH, h: outH };
    width = out.x + out.w + PAD;
    line = { x, y: PAD + inH + GAP, w: inputW, h: LINE_H };
  } else {
    picture = pictureOf(inH + GAP + LINE_H);
    const x = picture.x + picture.w + GAP;
    inputs = columns(x, PAD, 2, SENSE_WIDTH + GAP);
    out = { x: x + 2 * (SENSE_WIDTH + GAP), y: PAD, w: COMMAND_WIDTH, h: outH };
    width = out.x + out.w + PAD;
    line = { x, y: PAD + inH + GAP, w: width - PAD - x, h: LINE_H };
  }
  const height = Math.max(line.y + line.h, picture.y + picture.h, out.y + out.h) + PAD + (kind === "tall" ? PAGE_BUTTON : 0);
  return { width, height, picture, scale: picture.h / (NERVES_VIEW.top - NERVES_VIEW.bottom), inputs, out, line };
}

const PAGE_BUTTON = 44;
const SHAPES = CARD_KINDS.map(cardShape);

function pageButton(shape: CardShape) {
  const beside = shape === SHAPES[0] || shape === SHAPES[2];
  return {
    x: beside ? shape.out.x + shape.out.w / 2 : shape.width / 2,
    y: beside ? shape.out.y + shape.out.h + PAGE_BUTTON / 2 : shape.height - PAGE_BUTTON / 2,
  };
}

const STORY: CardShape = {
  width: 340, height: 244,
  picture: { ...pictureOf(93), x: (340 - pictureOf(93).w) / 2, y: 48 },
  scale: 93 / (NERVES_VIEW.top - NERVES_VIEW.bottom),
  inputs: [], out: { x: 0, y: 0, w: 1, h: 1 },
  line: { x: 20, y: 152, w: 300, h: 43 },
};

/** Small touch screens give the replay the top edge, and put Home by the carousel. */
export function replayUsesTop(frame: Frame) {
  return frame.coarse && frame.design.height * frame.unit < 630;
}

export function cardLayout(frame: Frame, hud: HudLayout = hudLayout(frame), details = false) {
  if (!details) {
    const a = safeRect(frame);
    const side = a.w >= a.h * 1.25;
    const top = replayUsesTop(frame) ? a.y + GAP : hud.topClear;
    const bottom = Math.min(hud.handZone.y - GAP, side ? a.y + a.h - GAP : top + Math.max(175, a.h * 0.38));
    const scale = Math.max(0.01, Math.min(LARGEST, (a.w * (side ? 0.46 : 0.92)) / STORY.width, (bottom - top) / STORY.height));
    const width = STORY.width * scale, height = STORY.height * scale;
    const x = side ? a.x + a.w - Math.max(16, a.w * 0.045) - width : a.x + (a.w - width) / 2;
    const y = side ? top + (bottom - top - height) / 2 : top;
    return { shape: STORY, scale, rect: { x, y, width, height }, pointTop: STORY.line.y + 2 };
  }
  const a = safeRect(frame);
  const topEdge = replayUsesTop(frame);
  const side = SHAPES[1];
  const sideRight = a.x + a.w - 16;
  const sideScale = frame === TV_FRAME || topEdge ? 0 : Math.min(
    LARGEST,
    (sideRight - hud.hand.x - hud.hand.w - GAP) / side.width,
    (a.y + a.h - 16 - hud.topRight) / side.height,
  );
  const dock = sideScale >= 0.65 && sideScale * frame.unit * TYPE.min >= TYPE.min;
  const top = topEdge ? a.y + GAP : Math.max(a.y + a.h * 0.11, hud.topClear);
  const bottom = topEdge ? hud.handZone.y - GAP : Math.min(a.y + a.h * 0.76, hud.handZone.y - GAP);
  // The TV's safe area is its title-safe area, already in from the edge: there the card takes as much of the screen as elsewhere.
  const across = frame === TV_FRAME ? Math.min(a.w, frame.design.width * 0.84) : a.w * (frame.coarse ? 0.91 : 0.84);
  const room = { w: across, h: Math.max(1, bottom - top) };
  let shape = dock ? side : SHAPES[0], scale = dock ? sideScale : 0;
  if (!dock) {
    for (const candidate of SHAPES) {
      const fit = Math.min(LARGEST, room.w / candidate.width, room.h / candidate.height);
      if (fit > scale) {
        shape = candidate;
        scale = fit;
      }
    }
  }
  scale = Math.max(0, scale);
  const width = shape.width * scale, height = shape.height * scale;
  const x = dock ? sideRight - width : a.x + (a.w - width) / 2;
  const y = dock ? hud.topRight : top + (room.h - height) / 2;
  const rect = { x, y, width, height };
  // The chart and track are one touch target. Use its heading too when the
  // graph needs a little more height to give a finger 44 CSS pixels.
  const pointTop = shape.line.y + Math.max(0, Math.min(HEAD, shape.line.h - (frame.coarse && scale > 0 ? 44 / (scale * frame.unit) : 0)));
  return { shape, scale, rect, pointTop };
}

/** Each part's recorded rate goes through the same glow envelope as the live panel. */
export function glowSeries(clip: Clip, out: Float32Array, parts: number) {
  const scratch = new Float32Array(parts);
  const glow = new NerveGlow(scratch);
  const rates = new Float32Array(REGIONS.length);
  const readouts: Record<string, number> = {};
  for (let i = 0; i < clip.length; i++) {
    for (let r = 0; r < REGIONS.length; r++) rates[r] = clip.at(i, AT.regions + r);
    for (let g = 0; g < SOMA_GROUPS.length; g++) readouts[SOMA_GROUPS[g].rate] = clip.at(i, AT.rates + g);
    glow.update(rates, i === 0 ? 60 : 1 / SAMPLE_HZ, readouts);
    out.set(scratch, i * parts);
  }
}

export const fromOnset = (seconds: number) => `${seconds < -0.005 ? "−" : seconds > 0.005 ? "+" : ""}${Math.abs(seconds).toFixed(2)} s`;

/** The chart reserves the rest of the second after an onset that has only just happened. */
function timelineSpan(why: Why) {
  const end = why.onset >= 0 ? Math.max(why.to - 1, why.onset + AFTER * SAMPLE_HZ) : why.to - 1;
  return Math.max(1, end - why.from);
}

function timeX(line: Rect, why: Why, sample: number) {
  return line.x + TRACK_PAD + (line.w - 2 * TRACK_PAD) * (sample - why.from) / timelineSpan(why);
}

/** A pointer on the chart or thumb seeks only among samples actually recorded. */
export function replaySeek(layout: ReturnType<typeof cardLayout>, why: Why, x: number, y: number) {
  const { line } = layout.shape, scale = layout.scale;
  if (scale <= 0) return null;
  const localX = (x - layout.rect.x) / scale, localY = (y - layout.rect.y) / scale;
  if (localX < line.x || localX > line.x + line.w || localY < layout.pointTop || localY > line.y + line.h) return null;
  const fraction = (localX - line.x - TRACK_PAD) / (line.w - 2 * TRACK_PAD);
  return Math.min(Math.max(why.from, why.to - 1), Math.max(why.from, why.from + fraction * timelineSpan(why)));
}

/** Changes in the playhead move quads. Only the small text cards can need a new atlas upload. */
export class ReplayView {
  readonly mesh: THREE.Mesh;
  readonly card: Group;
  readonly #ui: UiLayer;
  readonly #uniforms: NervesPanelUniforms;
  readonly #glass = document.createElement("canvas");
  #glassTexture: THREE.CanvasTexture | null = null;
  readonly #glow: { value: Float32Array };
  readonly #clip = new Clip();
  readonly #series: Float32Array;
  readonly #shown: Float32Array;
  readonly #partRegion = partRegions();
  readonly #somaPart = SOMA_GROUPS.map((g) => NERVE_PARTS.findIndex((p) => p.id === g.id));
  #layout = cardLayout(TV_FRAME);
  #frame = TV_FRAME;
  #hud = hudLayout(TV_FRAME);
  #details = false;
  #inputIcons: IconId[] = [];
  #backdropDirty = true;
  #why = explain(this.#clip);
  #at = 0;
  #hold = 0;
  #playback: boolean | undefined;
  #sample = -1;
  #clock = "";
  readonly #rates = Array.from(COMMANDS, () => "");
  readonly #senses: Scrim[] = [];
  readonly #commands: Scrim[] = [];
  readonly #somata = somaPlaces();
  readonly #rings: Sprite[][] = [];
  #still: Card | null = null;
  #ratesCard: Card | null = null;
  #clockCard: Card | null = null;
  #slider: SlideTrack | null = null;
  #playhead: Scrim | null = null;

  constructor(nerves: FlyNervesModel, ui: UiLayer) {
    this.#ui = ui;
    this.card = ui.add(new Group());
    this.card.visible = false;
    this.card.opacity = 0;
    this.#glow = { value: new Float32Array(nerves.glow.length) };
    this.#series = new Float32Array(CAPACITY * nerves.glow.length);
    this.#shown = new Float32Array(nerves.glow.length).fill(1);
    this.#uniforms = {
      // Design coordinates match both the retained cards and the anatomy's soma markers.
      uFrame: { value: new THREE.Vector2() },
      uPanel: { value: new THREE.Vector4() },
      uView: { value: new THREE.Vector4() },
      uPicture: { value: new THREE.Vector4() },
      uBackdrop: { value: null },
      uAlpha: { value: 0 },
    };
    this.mesh = new THREE.Mesh(nerves.geometry, createNervesPanelMaterial(this.#glow, nerves.rest, this.#uniforms));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = -1;
    this.layout(TV_FRAME, hudLayout(TV_FRAME));
  }

  get rect() { return this.#layout.rect; }
  get details() { return this.#details; }

  get why(): Readonly<Why> {
    return this.#why;
  }

  /** Seconds since the body acted, or since the start of a clip without an onset. */
  get at(): number {
    const why = this.#why;
    return (this.#at - (why.onset >= 0 ? why.onset : why.from)) / SAMPLE_HZ;
  }

  get #playing() { return this.#playback ?? !uiPreferences.reduceMotion; }

  accessItems(): WidgetSemantics[] {
    if (!this.card.visible) return [];
    const why = this.#why;
    const items: WidgetSemantics[] = [{
      id: "why-summary", kind: "text", name: "Why? Recorded replay",
      description: why.action ? [
        ACTION_LABEL[why.action],
        why.senses.length ? `Highlighted senses: ${why.senses.map((i) => SENSES[i][1]).join(", ")}` : "",
        why.groups.length ? `Highlighted neurons: ${why.groups.map((i) => SOMA_GROUPS[i].rate).join(", ")}` : "",
        why.regions.length ? `Highlighted input regions: ${why.regions.map((i) => REGIONS[i].id.replace(/-/g, " ")).join(", ")}` : "",
      ].filter(Boolean).join(". ") : "No action in this recording",
    }];
    items.push({ id: "why-details", kind: "action", name: this.#details ? "Show replay summary" : "More replay details", expanded: this.#details });
    if (why.to <= why.from + 1) return items;
    const offset = why.onset >= 0 ? why.onset : why.from;
    items.push(
      { id: "why-playback", kind: "action", name: this.#playing ? "Pause replay" : "Play replay" },
      { id: "why-timeline", kind: "slider", name: "Replay timeline",
        min: why.from - offset, max: why.to - 1 - offset, step: 1, value: Math.round(this.#at) - offset,
        valueText: `${fromOnset(this.at)} ${why.onset >= 0 ? "from the action" : "from the start"}` },
    );
    if (!this.#details) return items;
    const sample = Math.round(this.#at);
    const bar = (field: number) => `${Math.round(Math.max(-1, Math.min(1, this.#clip.at(sample, field))) * 100)} percent`;
    items.push({ id: "why-senses", kind: "text", name: "Recorded senses",
      description: SENSES.map(([, label], i) => `${label} ${bar(AT.senses + i)}`).join(", ") });
    items.push({ id: "why-commands", kind: "text", name: "Recorded commands and neuron rates",
      description: COMMANDS.map(({ label, rates }, i) => `${label} ${bar(AT.commands + ORDER[i])}. ${rates.map((rate, j) =>
        `${rate} ${Math.round(this.#clip.at(sample, AT.rates + RATE_GROUPS[i][j]))} hertz`).join(", ")}`).join(". ") });
    return items;
  }

  access(command: SemanticCommand) {
    if (!this.card.visible) return;
    if (command.id === "why-details" && command.action === "activate") {
      this.toggleDetails();
      return;
    }
    if (this.#why.to <= this.#why.from + 1) return;
    if (command.id === "why-playback" && command.action === "activate") this.#playback = !this.#playing;
    else if (command.id === "why-timeline" && command.action === "value" && Number.isFinite(Number(command.value))) {
      const why = this.#why;
      this.#seekSample((why.onset >= 0 ? why.onset : why.from) + Number(command.value));
      this.#playback = false;
    }
  }

  open(recorder: Recorder) {
    recorder.copyTo(this.#clip);
    const why = (this.#why = explain(this.#clip));
    const inputs: { icon: IconId; rose: number }[] = [];
    for (const i of why.senses) {
      const icon = SENSE_ICONS[SENSES[i][0]];
      if (icon) inputs.push({ icon, rose: rise(this.#clip, AT.senses + i, why.onset) });
    }
    for (const i of why.regions) {
      const region = REGIONS[i];
      inputs.push({ icon: regionIcon(region.id), rose: rise(this.#clip, AT.regions + i, why.onset, region.fullHz) });
    }
    inputs.sort((a, b) => b.rose - a.rose);
    this.#inputIcons = [...new Set(inputs.map(({ icon }) => icon))].slice(0, 3);
    if (this.#details) {
      this.#details = false;
      this.layout(this.#frame, this.#hud);
    }
    glowSeries(this.#clip, this.#series, this.#glow.value.length);
    this.#shown.fill(why.action === null ? 1 : DIM);
    for (let p = 0; p < this.#partRegion.length; p++) if (why.regions.includes(this.#partRegion[p])) this.#shown[p] = 1;
    for (const g of why.groups) this.#shown[this.#somaPart[g]] = 1;
    this.#at = why.from;
    this.#hold = 0;
    this.#playback = undefined;
    if (!this.#still) this.#makeCard();
    for (let gi = 0; gi < this.#rings.length; gi++) for (const ring of this.#rings[gi]) ring.visible = why.groups.includes(gi);
    this.#still?.invalidate();
    this.#sample = -1;
  }

  toggleDetails() {
    this.#details = !this.#details;
    this.layout(this.#frame, this.#hud);
  }

  layout(frame: Frame, hud: HudLayout) {
    this.#frame = frame;
    this.#hud = hud;
    const layout = (this.#layout = cardLayout(frame, hud, this.#details));
    const { rect, shape, scale: k } = layout, p = shape.picture, S = shape.scale;
    this.#uniforms.uFrame.value.set(frame.design.width, frame.design.height);
    this.#uniforms.uPanel.value.set(rect.x, rect.y, rect.width, rect.height);
    this.#uniforms.uView.value.set((p.x + p.w / 2) * k, (p.y + NERVES_VIEW.top * S) * k, S * k, S * k);
    this.#uniforms.uPicture.value.set(p.x * k, p.y * k, (p.x + p.w) * k, (p.y + p.h) * k);
    this.#backdropDirty = true;
    this.#layoutCards();
  }

  /** Relative scrubbing preserves the camera gesture for remote, keys and drags. */
  scrub(share: number) {
    const why = this.#why;
    const span = Math.max(0, why.to - 1 - why.from);
    this.#seekSample(this.#at + share * span);
  }

  seek(x: number, y: number) {
    const { shape, scale, rect } = this.#layout;
    const localX = (x - rect.x) / scale, localY = (y - rect.y) / scale;
    const button = pageButton(shape);
    if (Math.abs(localX - button.x) <= 54 && Math.abs(localY - button.y) <= PAGE_BUTTON / 2) {
      this.toggleDetails();
      return true;
    }
    const sample = replaySeek(this.#layout, this.#why, x, y);
    if (sample === null) return false;
    this.#seekSample(sample);
    return true;
  }

  #seekSample(sample: number) {
    const { from, to } = this.#why;
    this.#at = Math.max(from, Math.min(to - 1, sample));
    this.#hold = SCRUB_HOLD;
  }

  update(dt: number, shown: boolean) {
    const alpha = shown ? Math.min(1, this.card.opacity + dt / FADE_IN) : 0;
    this.card.visible = this.mesh.visible = shown && this.#still !== null;
    if (!this.card.visible) {
      this.card.opacity = 0;
      return;
    }
    this.card.opacity = this.#uniforms.uAlpha.value = alpha;
    if (this.#backdropDirty) this.#drawGlass();
    const why = this.#why;
    const last = Math.max(why.from, why.to - 1);
    if (this.#hold > 0) this.#hold -= dt;
    else if (this.#playing && this.#at >= last) this.#at = why.from;
    else if (this.#playing) {
      this.#at = Math.min(last, this.#at + dt * SAMPLE_HZ * SLOW);
      if (this.#at >= last) this.#hold = END_HOLD;
    }
    this.#glowAt(this.#at);
    this.#slider?.move((this.#at - why.from) / timelineSpan(why));
    if (this.#playhead) this.#playhead.x = timeX(this.#layout.shape.line, why, this.#at) - 0.6;
    const sample = Math.round(this.#at);
    if (sample !== this.#sample) {
      this.#sample = sample;
      this.#readSample(sample);
    }
  }

  #glowAt(at: number) {
    const out = this.#glow.value, parts = out.length, series = this.#series, shown = this.#shown;
    const n = this.#clip.length;
    if (n === 0) {
      out.fill(0);
      return;
    }
    const i = Math.min(n - 1, Math.floor(at)), j = Math.min(n - 1, i + 1), f = at - i;
    const a = i * parts, b = j * parts;
    for (let p = 0; p < parts; p++) out[p] = (series[a + p] + (series[b + p] - series[a + p]) * f) * shown[p];
  }

  #makeCard() {
    const ui = this.#ui, parent = this.card;
    this.#still = ui.card("why:readings", 1, 1, (g) => {
      g.scale(this.#layout.scale, this.#layout.scale);
      this.#drawStill(g);
    }, parent);
    for (let s = 0; s < SENSES.length; s++) this.#senses.push(ui.add(new Scrim(...INPUT_RGB, 1), parent));
    for (let c = 0; c < COMMANDS.length; c++) this.#commands.push(ui.add(new Scrim(...OUTPUT_RGB, 1), parent));
    this.#ratesCard = ui.card("why:rates", 1, 1, (g) => {
      g.scale(this.#layout.scale, this.#layout.scale);
      for (let c = 0; c < this.#rates.length; c++) write(g, this.#rates[c], RATE_WIDTH, (c + 0.5) * REPLAY_ROW, RATE);
    }, parent);
    this.#clockCard = ui.card("why:time", 1, 1, (g) => {
      g.scale(this.#layout.scale, this.#layout.scale);
      write(g, this.#clock, 104, HEAD / 2, RATE);
    }, parent);
    this.#playhead = ui.add(new Scrim(...INPUT_RGB, 0.58), parent);
    this.#slider = new SlideTrack(ui, parent, true);
    const ring = ui.icon("why:soma-ring", 24, 24, (g) => {
      g.beginPath();
      g.arc(12, 12, 8, 0, 2 * Math.PI);
      g.strokeStyle = "#482c29";
      g.lineWidth = 4;
      g.stroke();
      g.strokeStyle = "#ffdd82";
      g.lineWidth = 2.3;
      g.stroke();
    });
    for (const group of this.#somata) this.#rings.push(group.points.map(() => ui.sprite(ring, parent)));
    this.#layoutCards();
  }

  #layoutCards() {
    const { shape, scale: k, rect } = this.#layout;
    const { out, line } = shape;
    const { w: ow, x: ox, y: oy, h: oh } = out;
    this.card.place(rect.x, rect.y, shape.width, shape.height);
    this.card.scale = k;
    if (!this.#still || !this.#ratesCard || !this.#clockCard || !this.#slider) return;
    const ui = this.#ui;
    ui.resizeCard(this.#still, shape.width * k, shape.height * k);
    this.#still.place(0, 0, shape.width, shape.height);
    this.#still.invalidate();
    this.#ratesCard.visible = this.#clockCard.visible = this.#details;
    if (this.#details) {
      ui.resizeCard(this.#ratesCard, RATE_WIDTH * k, (oh - HEAD) * k);
      this.#ratesCard.place(ox + ow - RATE_WIDTH, oy + HEAD, RATE_WIDTH, oh - HEAD);
      ui.resizeCard(this.#clockCard, 104 * k, HEAD * k);
      this.#clockCard.place(line.x + line.w - 104, line.y, 104, HEAD);
    }
    for (const bar of this.#senses) bar.visible = this.#details;
    for (const bar of this.#commands) bar.visible = this.#details;
    this.#playhead?.place(line.x, line.y + (this.#details ? HEAD + 1 : 4), 1.2, line.h - (this.#details ? HEAD + 1 : 4) - TRACK_PAD);
    if (this.#playhead) this.#playhead.visible = this.#details;
    this.#slider.place(line.x, line.y + line.h - TRACK_PAD, line.w, 5, TRACK_H);
    this.#sample = -1;
  }

  #drawGlass() {
    const { shape, rect } = this.#layout;
    const w = Math.max(1, Math.ceil(rect.width * this.#ui.pixelWidth / this.#ui.width));
    const h = Math.max(1, Math.ceil(rect.height * this.#ui.pixelHeight / this.#ui.height));
    const canvas = this.#glass;
    if (!this.#glassTexture || w !== canvas.width || h !== canvas.height) {
      canvas.width = w;
      canvas.height = h;
      this.#glassTexture?.dispose();
      const texture = (this.#glassTexture = new THREE.CanvasTexture(canvas));
      texture.minFilter = texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      this.#uniforms.uBackdrop.value = texture;
    }
    const g = canvas.getContext("2d")!;
    g.setTransform(w / shape.width, 0, 0, h / shape.height, 0, 0);
    g.clearRect(0, 0, shape.width, shape.height);
    frostedPane(g, 1, 1, shape.width - 2, shape.height - 2, RADIUS.control);
    const p = shape.picture;
    roundedRect(g, p.x, p.y, p.w, p.h, RADIUS.chip);
    g.fillStyle = "#cbd9e4";
    g.fill();
    this.#glassTexture.needsUpdate = true;
    this.#backdropDirty = false;
  }

  #drawStill(g: CanvasRenderingContext2D) {
    const { shape } = this.#layout, why = this.#why;
    const button = pageButton(shape);
    const bw = 86;
    frostedPane(g, button.x - bw / 2, button.y - 14, bw, 29, 12);
    const pageSize = this.#details ? TYPE.label : Math.max(TYPE.label, TYPE.min / this.#layout.scale);
    write(g, this.#details ? "Summary" : "More", button.x, button.y, { size: pageSize, align: "center" });
    if (!this.#details) {
      this.#drawStory(g);
      return;
    }
    const first = shape.inputs[0], { out, line } = shape;
    write(g, "In", first.x, first.y + HEAD / 2, { size: TYPE.caption, color: INPUT_COLOR });
    write(g, "Out", out.x, out.y + HEAD / 2, { size: TYPE.caption, color: OUTPUT_COLOR });
    write(g, "Hz", out.x + out.w, out.y + HEAD / 2, { ...RATE, ink: "soft" });
    for (const col of shape.inputs) {
      for (let j = 0; j < col.count; j++) {
        const s = col.from + j;
        this.#row(g, col.x, col.y + HEAD + j * REPLAY_ROW, SENSE_WIDTH, SENSES[s][1], why.senses.includes(s), false);
      }
    }
    for (let c = 0; c < COMMANDS.length; c++) {
      this.#row(g, out.x, out.y + HEAD + c * REPLAY_ROW, out.w, COMMANDS[c].label, why.commands.includes(ORDER[c]), true);
    }

    const graphH = line.h - HEAD - TRACK_H;
    const gy = line.y + HEAD, ty = gy + graphH + TRACK_H / 2;
    roundedRect(g, line.x, gy, line.w, graphH + TRACK_H, RADIUS.chip);
    g.fillStyle = COLOR.paperShade;
    g.fill();

    const trace = (field: number, scale: number, color: string, width: number, dash: number[]) => {
      g.beginPath();
      for (let i = why.from; i < why.to; i++) {
        const v = Math.min(1, Math.max(0, this.#clip.at(i, field) / scale));
        const x = timeX(line, why, i), y = gy + graphH - 3 - (graphH - 7) * v;
        if (i === why.from) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokeStyle = color;
      g.lineWidth = width;
      g.lineJoin = "round";
      g.setLineDash(dash);
      g.stroke();
      g.setLineDash([]);
    };
    for (const r of why.regions) trace(AT.regions + r, REGIONS[r].fullHz, INPUT_COLOR, 1.2, [1, 2]);
    for (const s of why.senses) trace(AT.senses + s, 1, INPUT_COLOR, 1.6, []);
    let legend = line.x;
    why.groups.forEach((gi, n) => {
      const dash = n === 0 ? [] : [3, 2];
      const name = SOMA_GROUPS[gi].rate;
      trace(AT.rates + gi, SOMA_GROUPS[gi].fullHz, OUTPUT_COLOR, 2, dash);
      g.beginPath();
      g.moveTo(legend, line.y + HEAD / 2);
      g.lineTo(legend + 12, line.y + HEAD / 2);
      g.strokeStyle = OUTPUT_COLOR;
      g.lineWidth = 2;
      g.setLineDash(dash);
      g.stroke();
      g.setLineDash([]);
      write(g, name, legend + 16, line.y + HEAD / 2, { size: TYPE.min, color: OUTPUT_COLOR });
      legend += 16 + measure(g, name, TYPE.min) + GAP;
    });
    if (why.onset >= 0) {
      const x = timeX(line, why, why.onset);
      g.setLineDash([2, 2]);
      g.beginPath();
      g.moveTo(x, gy + 2);
      g.lineTo(x, ty + 4);
      g.strokeStyle = COLOR.inkSoft;
      g.lineWidth = 1.4;
      g.stroke();
      g.setLineDash([]);
    }
  }

  #drawStory(g: CanvasRenderingContext2D) {
    const { width, picture, line } = STORY;
    const why = this.#why;
    // The story still scales with the chart, so hold its labels at the kit
    // floor in screen space as the narrower card makes everything else smaller.
    const minimum = TYPE.min / this.#layout.scale;
    const align = { size: Math.max(TYPE.caption, minimum), align: "center" } as const;
    write(g, "Recorded replay", width / 2, 23, { size: Math.max(TYPE.label, minimum), align: "center" });
    write(g, "Senses", 66, 135, align);
    write(g, "Brain", width / 2, 154, align);
    write(g, why.action ? ACTION_LABEL[why.action] : "No action", width - 66, 135, align);
    this.#inputIcons.forEach((icon, i, all) => {
      g.save();
      g.translate(66 + (i - (all.length - 1) / 2) * 28 - 14, 83);
      drawIcon(g, icon, 28);
      g.restore();
    });
    if (!this.#inputIcons.length) write(g, "—", 66, 101, align);
    g.save();
    g.translate(width - 89, 76);
    if (why.action === "turnLeft") {
      g.translate(46, 0);
      g.scale(-1, 1);
    }
    drawIcon(g, why.action ? ACTION_ICONS[why.action] : "act-resting", 46);
    g.restore();
    for (const x of [picture.x - 12, picture.x + picture.w + 12]) {
      g.save();
      g.translate(x - 8, 92);
      drawIcon(g, "chevron-right", 16);
      g.restore();
    }
    if (why.onset >= 0) {
      const x = timeX(line, why, why.onset);
      g.fillStyle = OUTPUT_COLOR;
      g.fillRect(x - 1, line.y + line.h - TRACK_PAD - 11, 2, 6);
    }
  }

  #row(g: CanvasRenderingContext2D, x: number, y: number, width: number, label: string, marked: boolean, out: boolean) {
    if (marked) {
      roundedRect(g, x - 3, y, width + 6, REPLAY_ROW, 4);
      g.fillStyle = out ? "#f8e4d0" : "#d6eef4";
      g.fill();
    }
    write(g, label, x, y + REPLAY_ROW / 2, marked ? LABEL : { size: TYPE.min, ink: "soft" });
    roundedRect(g, x + NAME, y + (REPLAY_ROW - 5) / 2, BAR, 5, 2.5);
    g.fillStyle = marked ? "#bbcbd0" : COLOR.hairline;
    g.fill();
    if (out && label === "Steer") {
      g.fillStyle = COLOR.muted;
      g.fillRect(x + NAME + BAR / 2 - 0.5, y + (REPLAY_ROW - 9) / 2, 1, 9);
    }
  }

  #readSample(sample: number) {
    const { shape } = this.#layout, clip = this.#clip, why = this.#why;
    const at = clip.length > 0 ? sample : -1;
    for (const col of shape.inputs) {
      for (let j = 0; j < col.count; j++) {
        const i = col.from + j;
        const v = at < 0 ? 0 : clip.at(at, AT.senses + i);
        this.#bar(this.#senses[i], col.x, col.y + HEAD + j * REPLAY_ROW, v, false, why.senses.includes(i));
      }
    }
    let changed = false;
    const { x, y } = shape.out;
    for (let c = 0; this.#details && c < COMMANDS.length; c++) {
      const order = ORDER[c];
      const v = at < 0 ? 0 : clip.at(at, AT.commands + order);
      this.#bar(this.#commands[c], x, y + HEAD + c * REPLAY_ROW, v, COMMANDS[c].key === "turn", why.commands.includes(order));
      const rateGroups = RATE_GROUPS[c];
      const a = rateGroups[0], b = rateGroups[1];
      const hz = at < 0 ? 0 : Math.round(clip.at(at, AT.rates + a));
      const rate = b === undefined ? String(hz) : `${hz}·${at < 0 ? 0 : Math.round(clip.at(at, AT.rates + b))}`;
      if (this.#rates[c] !== rate) {
        this.#rates[c] = rate;
        changed = true;
      }
    }
    if (changed) this.#ratesCard?.invalidate();

    const { picture: p, scale } = shape;
    for (const gi of why.groups) {
      const glow = at < 0 ? 0 : glowTarget(clip.at(at, AT.rates + gi), SOMA_GROUPS[gi].fullHz);
      const size = 16 + 6 * glow;
      const points = this.#somata[gi].points, rings = this.#rings[gi];
      for (let i = 0; i < points.length; i++) {
        const [sx, sz] = points[i];
        rings[i].place(p.x + p.w / 2 - sx * scale - size / 2, p.y + (NERVES_VIEW.top - sz) * scale - size / 2, size, size);
        rings[i].opacity = 0.57 + 0.43 * glow;
      }
    }
    const seconds = (sample - (why.onset >= 0 ? why.onset : why.from)) / SAMPLE_HZ;
    const clock = `${fromOnset(seconds)}  ¼×`;
    if (this.#details && clock !== this.#clock) {
      this.#clock = clock;
      this.#clockCard?.invalidate();
    }
  }

  #bar(bar: Scrim, x: number, y: number, v: number, signed: boolean, marked: boolean) {
    const len = Math.min(1, Math.abs(v)) * (signed ? BAR / 2 : BAR);
    const from = x + NAME + (signed ? BAR / 2 - (v < 0 ? len : 0) : 0);
    bar.visible = len > 0.1;
    bar.place(from, y + (REPLAY_ROW - 5) / 2, len, 5);
    bar.radius = 2.5;
    bar.opacity = marked || this.#why.action === null ? 1 : 0.62;
  }
}
