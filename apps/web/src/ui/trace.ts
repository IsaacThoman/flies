// The two lanes live in the tray's casting. Nothing is painted while it runs:
// even the one brief word and the stripes are masks on the shared atlas.

import { Group, Scrim, instrumentFont, instrumentTheme, uiPreferences } from "@fly/ui";
import type { AtlasImage, Sprite, Surface, UiLayer, WidgetSemantics } from "@fly/ui";
import { TRAY_TOOLS } from "../tools/hands.ts";
import type { Hands } from "../tools/hands.ts";
import { PITCH, hatch, rgb, tint } from "../why/ink.ts";
import { ACTION_NAME, JOIN, LiveEvents, POOL_SIZE, inputName } from "../why/marks.ts";
import { CAPACITY, SAMPLE_HZ } from "../why/recorder.ts";
import type { Action, Recorder } from "../why/recorder.ts";
import { TOOL } from "../why/signals.ts";
import type { TraceTool } from "../why/signals.ts";
import type { Rect } from "./layout.ts";
import { chevron } from "./shell/plate.ts";
import { trayGlyph } from "./shell/tray.ts";

export { POOL_SIZE as TRACE_POOL_SIZE };
export const TRACE_SPEED = 30;
const BAR = 9;
const HEAD = 14;
const GAP = 3;
const GUTTER = 18;
const WORDS = { takeoff: "Flight", feed: "Feeding", back: "Backing", groom: "Grooming", loading: "Loading brain" } as const;
const WORD_KEYS = Object.keys(WORDS) as (keyof typeof WORDS)[];
const WORD_TIME = 1.3;
const WORD_SIZE = 14;
const LOADING_DELAY = 1.5;

function palette(night: boolean) {
  const theme = instrumentTheme(night);
  return { ink: rgb(theme.ink), soft: rgb(theme.soft), input: rgb(theme.input), output: rgb(theme.output), housing: rgb(theme.housing) };
}
const DAY = palette(false);
const NIGHT = palette(true);

/** A tool in use, including a miss. Picking a key or aiming alone makes no mark. */
export function traceTool(hands: Hands, holding: boolean): TraceTool {
  const events = hands.events;
  if (events.dropped === "sugar") return TOOL.sugar;
  if (events.dropped === "laced") return TOOL.bitter;
  if (events.swooped) return TOOL.ball;
  if (hands.blowing) return TOOL.air;
  // A feather resting on the fly already supplies a light touch.
  if ((holding || hands.stroke > 0) && !hands.inactive && hands.current.id === "feather") return TOOL.feather;
  if (hands.ball.active) return TOOL.ball;
  const falling = hands.falling;
  const kind = falling.length ? falling[falling.length - 1].kind : null;
  return kind === "sugar" ? TOOL.sugar : kind === "laced" ? TOOL.bitter : 0;
}

type Slot = { bar: Scrim; clip: Group; mask: Scrim; stamp: Sprite };
type Word = { text: string; image: AtlasImage };
type Download = { fraction: number | null; seconds: number };

export function playbackIcon(ui: UiLayer, pause: boolean) {
  return ui.icon(pause ? "rewind:pause" : "rewind:play", 18, 18, (g) => {
    g.fillStyle = "#fff";
    g.beginPath();
    if (pause) {
      g.roundRect(3, 2, 4, 14, 1);
      g.roundRect(11, 2, 4, 14, 1);
    } else {
      g.moveTo(4, 1);
      g.lineTo(16, 9);
      g.lineTo(4, 17);
      g.closePath();
    }
    g.fill();
  });
}

function hollow(g: CanvasRenderingContext2D, w: number, h: number) {
  g.beginPath();
  g.arc(w / 2, h / 2, w / 2 - 1, 0, Math.PI * 2);
  g.strokeStyle = "#fff";
  g.lineWidth = 2;
  g.stroke();
}

/** On a small atlas the other view can evict unseen labels and digits.
 * Bring the set back on entry, before the layer packs visible sprites,
 * so a new event or a changing rate never asks for another upload. */
export class TraceGroup extends Group {
  readonly masks: AtlasImage[] = [];
  readonly #ui: UiLayer;
  needsMasks = false;

  constructor(ui: UiLayer) {
    super();
    this.#ui = ui;
  }

  override step(dt: number) {
    if (this.needsMasks && this.visible && this.opacity > 0) {
      for (const image of this.masks) this.#ui.atlas.show(image);
      this.needsMasks = false;
    }
    return super.step(dt);
  }
}

export class Trace {
  readonly root: TraceGroup;
  readonly events = new LiveEvents();
  readonly #surface: Surface;
  readonly #axis: Scrim;
  readonly #rewind: Sprite;
  readonly #now: Scrim;
  readonly #fill: Scrim;
  readonly #tools: AtlasImage[] = [];
  readonly #stripe: AtlasImage;
  readonly #slots: Slot[] = [];
  readonly #pending: Sprite;
  readonly #pendingMask: Scrim;
  readonly #words: Partial<Record<Action | "loading", Word>> = {};
  readonly #label: Sprite;
  #textScale = uiPreferences.textScale;
  #palette: ReturnType<typeof palette> | null = null;
  #progress: number | null = null;
  #canRewind = false;
  #unit = TRACE_SPEED / SAMPLE_HZ;
  #visibleSamples = 0;
  #time = 0;
  visibleIn = 0;
  visibleOut = 0;
  visibleHatched = 0;
  currentLabel = "";

  constructor(surface: Surface) {
    this.#surface = surface;
    const { kit } = surface, { layer } = kit;
    const root = this.root = layer.add(new TraceGroup(layer), surface.content);
    root.clipChildren = true;
    this.#axis = layer.add(new Scrim(), root);
    this.#axis.radius = 1;
    this.#axis.opacity = 0.42;
    this.#rewind = layer.sprite(layer.icon("trace:rewind", 14, 12, (g) => {
      chevron(g, 4, 6, -1, "#fff", 4);
      chevron(g, 10, 6, -1, "#fff", 4);
    }), root);
    this.#rewind.silhouette = true;
    this.#rewind.visible = false;
    this.#fill = layer.add(new Scrim(), root);
    this.#fill.radius = this.#fill.opacity = 1;
    this.#fill.visible = false;
    this.#now = layer.add(new Scrim(), root);
    this.#now.radius = 3;
    this.#now.opacity = 1;
    this.#tools[0] = layer.icon("trace:ambient", 9, 9, hollow);
    for (let i = 0; i < TRAY_TOOLS.length; i++) this.#tools[TOOL[TRAY_TOOLS[i].id]] = trayGlyph(kit, i);
    this.#stripe = layer.icon("trace:body", 328, BAR, (g, w, h) => hatch(g, 0, 0, w, h, "#fff"));
    root.masks.push(this.#rewind.image, this.#stripe, ...this.#tools);

    // An input can have a head and a solid bar. An output can have stripes
    // instead. A slot never needs two sprites.
    // All labels sit above all the bars, including after the pool wraps.
    const bars = Array.from({ length: POOL_SIZE }, () => {
      const bar = layer.add(new Scrim(), root);
      bar.opacity = 1;
      bar.visible = false;
      return bar;
    });
    for (const bar of bars) {
      const clip = layer.add(new Group(), root);
      clip.visible = false;
      const mask = layer.add(new Scrim(), clip);
      mask.opacity = 1;
      mask.place(-2, 1, HEAD + 4, HEAD - 2);
      const stamp = layer.sprite(this.#tools[0], clip);
      stamp.silhouette = true;
      this.#slots.push({ bar, clip, mask, stamp });
    }
    this.#pendingMask = layer.add(new Scrim(), root);
    this.#pendingMask.opacity = 1;
    this.#pendingMask.visible = false;
    this.#pending = layer.sprite(this.#tools[0], root);
    this.#pending.silhouette = true;
    this.#pending.visible = false;

    for (const key of WORD_KEYS) {
      const text = WORDS[key];
      const image = layer.icon("trace:" + key, this.#measure(text), Math.ceil(18 * this.#textScale), (g, w, h) => {
        g.font = instrumentFont(WORD_SIZE, 600);
        g.textBaseline = "middle";
        g.textAlign = "center";
        g.fillStyle = "#fff";
        g.fillText(text, w / 2, h / 2);
      });
      this.#words[key] = { text, image };
      root.masks.push(image);
    }
    this.#label = layer.sprite(this.#tools[0], root);
    this.#label.silhouette = true;
    this.#label.visible = false;
  }

  #measure(text: string) {
    const g = this.#surface.kit.g;
    g.font = instrumentFont(WORD_SIZE, 600);
    return Math.ceil(g.measureText(text).width) + 2;
  }

  layout(rect: Rect) {
    const { w, h } = rect;
    this.root.place(rect.x, rect.y, w, h);
    this.root.needsMasks = true;
    this.#rewind.place(0, h / 2 - 6, 14, 12);
    this.#axis.place(this.#axis.x, h / 2 - 1, w - 3 - this.#axis.x, 2);
    this.#now.place(w - 6, h / 2 - 3, 6, 6);
    this.#pending.place(w - 3 - HEAD - GAP, h / 2 - 14 + (BAR - HEAD) / 2, HEAD, HEAD);
    this.#pendingMask.place(this.#pending.x - 2, this.#pending.y + 1, HEAD + 4, HEAD - 2);
    // A full-width tablet strip uses the whole recording without reaching
    // further back than it. Shorter strips share a fixed scrolling speed.
    const span = w - 3 - GUTTER;
    this.#unit = Math.max(TRACE_SPEED / SAMPLE_HZ, span / CAPACITY);
    this.#visibleSamples = span / this.#unit;
    const atlas = this.#surface.kit.layer.atlas;
    atlas.resize(this.#stripe, Math.max(328, Math.ceil(w + PITCH)), BAR);
    if (this.#textScale !== uiPreferences.textScale) {
      this.#textScale = uiPreferences.textScale;
      for (const word of Object.values(this.#words)) {
        atlas.resize(word.image, this.#measure(word.text), Math.ceil(18 * this.#textScale));
        word.image.dirty = true;
      }
    }
  }

  get visibleEvents() { return this.visibleIn + this.visibleOut; }
  get totalEvents() { return this.events.total; }
  get recycledEvents() { return this.events.recycled; }
  get atlasDraws() {
    const masks = this.root.masks;
    let draws = 0;
    for (let i = 0; i < masks.length; i++) draws += masks[i].draws;
    return draws;
  }

  // The recording continues while the Tray is hidden. A reader can catch up
  // without touching the quads or bringing the masks back onto the atlas.
  #read(source: Recorder, download: Download | null) {
    this.#progress = download?.fraction ?? null;
    this.#canRewind = download === null && source.length > 0;
    this.#time = source.time * SAMPLE_HZ;
    this.events.sync(source);
  }

  /** The line follows bytes immediately. Only the caption waits for time in view. */
  sync(source: Recorder, night: boolean, download: Download | null = null) {
    this.#read(source, download);
    if (this.root.culled) this.root.needsMasks = true;
    const colors = night ? NIGHT : DAY;
    if (this.#palette !== colors) {
      this.#palette = colors;
      tint(this.#axis, colors.soft);
      tint(this.#rewind, colors.soft);
      tint(this.#now, colors.ink);
      tint(this.#fill, colors.input);
      tint(this.#pending, colors.input);
      tint(this.#pendingMask, colors.housing);
      for (let i = 0; i < this.#slots.length; i++) tint(this.#slots[i].mask, colors.housing);
    }
    const progress = this.#progress;
    const caption = download !== null && download.seconds >= LOADING_DELAY;
    this.#now.visible = download === null;
    this.#rewind.visible = this.#canRewind;
    const left = this.#rewind.visible ? GUTTER : 0, right = this.root.w - 3;
    this.#axis.x = left;
    this.#axis.y = this.root.h / 2 + (caption ? 8 : -1);
    this.#axis.w = right - left;
    this.#fill.visible = progress !== null && progress > 0;
    if (this.#fill.visible) this.#fill.place(0, this.#axis.y, this.#axis.w * progress!, 2);
    const unit = this.#unit, mid = this.root.h / 2;
    const now = this.#time;
    const press = source.pendingTool, last = this.events.input;
    this.#pending.visible = progress === null && !!press && (!last || press !== last.input || now - last.end >= JOIN);
    this.#pendingMask.visible = this.#pending.visible && !!last && (now - last.end) * unit < HEAD + 2 * GAP;
    if (this.#pending.visible) this.#pending.image = this.#tools[press];
    this.visibleIn = this.visibleOut = this.visibleHatched = 0;
    const bars = this.events.bars;
    for (let i = 0; i < POOL_SIZE; i++) {
      const { bar, clip, mask, stamp } = this.#slots[i];
      const b = bars[i];
      const x1 = b.open ? right : right - (now - b.end) * unit;
      if (b.start < 0 || x1 <= left || download !== null) {
        bar.visible = clip.visible = false;
        continue;
      }
      const x0 = right - (now - b.start) * unit;
      const x = Math.max(left, x0), w = x1 - x;
      const y = mid + (b.input ? -14 : 5);
      const thin = b.action === "walk";
      if (b.input) this.visibleIn++;
      else this.visibleOut++;
      bar.visible = !b.hatched;
      if (bar.visible) {
        tint(bar, b.input ? colors.input : colors.output);
        bar.radius = Math.min(w / 2, thin ? 0.8 : 1.8);
        bar.place(x, y + (thin ? 3.7 : 0), w, thin ? 1.6 : BAR);
      }

      clip.visible = false;
      if (b.hatched) {
        this.visibleHatched++;
        mask.visible = false;
        clip.clipChildren = clip.visible = true;
        clip.place(x, y, w, BAR);
        stamp.image = this.#stripe;
        tint(stamp, colors.output);
        // Anchor the phase to the event even after its left edge scrolls out.
        stamp.place(-((x - x0) % PITCH), 0, this.#stripe.w, BAR);
      } else if (b.input) {
        const size = b.input > 0 ? HEAD : 9;
        const crowded = b.gap * unit < size + 2 * GAP;
        const next = b.nextTool >= 0 ? b.nextTool : this.#pending.visible ? now : Infinity;
        if (x0 - size - GAP < left || (crowded && b.input < 0) || (next - b.start) * unit < HEAD + 2 * GAP) continue;
        clip.clipChildren = false;
        clip.visible = true;
        mask.visible = crowded;
        clip.place(x0 - size - GAP, y + (BAR - size) / 2, size, size);
        stamp.image = this.#tools[Math.max(0, b.input)];
        tint(stamp, colors.input);
        stamp.place(0, 0, size, size);
      }
    }
    if (caption) {
      const tag = this.#label, word = this.#words.loading!;
      this.currentLabel = word.text;
      tag.visible = true;
      tag.image = word.image;
      tag.opacity = 1;
      tint(tag, colors.soft);
      tag.place((this.root.w - tag.image.w) / 2, (this.#axis.y - tag.image.h) / 2, tag.image.w, tag.image.h);
    } else this.#word();
  }

  #word() {
    const tag = this.#label;
    this.currentLabel = "";
    tag.visible = false;
    const b = this.events.latest;
    if (!b?.action || !this.#rewind.visible) return;
    const age = (this.#time - b.onset) / SAMPLE_HZ;
    if (age >= WORD_TIME) return;
    const word = this.#words[b.action];
    if (!word || b.gap * this.#unit < word.image.w + 8) return;
    const x = this.root.w - 3 - (this.#time - b.onset) * this.#unit - word.image.w - 4;
    if (x < this.#axis.x) return;
    this.currentLabel = word.text;
    tag.visible = true;
    tag.image = word.image;
    tint(tag, this.#palette!.output);
    tag.opacity = Math.min(1, (WORD_TIME - age) / 0.16);
    tag.place(x, this.root.h / 2 + 9 - word.image.h / 2, word.image.w, word.image.h);
  }

  /** Strings are built only when the host requests the accessible surface. */
  get summary() {
    if (this.#progress !== null) return WORDS.loading + ", " + Math.round(this.#progress * 100) + " percent";
    if (!this.#canRewind) return WORDS.loading;
    const { input, output, tool } = this.events;
    const cutoff = this.#time - this.#visibleSamples;
    let a = input && input.end > cutoff ? input : null;
    const b = output && output.end > cutoff ? output : null;
    if (a && a.input < 0 && b && a.start <= b.onset && tool && tool.end > cutoff &&
        tool.start <= b.onset && b.onset - tool.end <= SAMPLE_HZ) a = tool;
    const name = a ? inputName(a.input, a.face, a.back) : "";
    if (!b?.action || (a && a.start > b.onset)) return name || "No recent events";
    const action = ACTION_NAME[b.action];
    if (a && a.start === b.onset) return name + ". " + action + ".";
    if (a && a.start < b.onset && b.onset - a.end <= SAMPLE_HZ) return name + ". Then " + action.toLowerCase() + ".";
    return action;
  }

  accessItems(source?: Recorder, download: Download | null = null): WidgetSemantics[] {
    if (source) this.#read(source, download);
    const items: WidgetSemantics[] = [{ id: "trace", kind: "text", name: "Trace", description: this.summary }];
    if (this.#canRewind) {
      const { x, y, w, h } = this.root;
      items.push({ id: "open-rewind", kind: "action", name: "Rewind", bounds: { x, y, w, h } });
    }
    return items;
  }
}
