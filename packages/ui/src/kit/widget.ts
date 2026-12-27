// The kit's frame: a Kit (the layer, a canvas to measure text with, and the
// icons, drawn the first time they are asked for), a Surface (one screen's
// widgets, its focus and its outline) and the Widget every
// component is. A widget is a group of quads: matte surfaces, cards drawn once
// and icon sprites. Hover, focus and press move them; nothing is drawn again
// for them. Its cards record their targets as "kit" hits with the widget's
// id, so a pointer finds the same widget the remote focuses.

import type { Hit, HitMap } from "../hits.ts";
import { uiPreferences } from "../preferences.ts";
import type { AtlasImage, MakeCanvas, Paint } from "../cards/atlas.ts";
import type { UiLayer } from "../cards/layer.ts";
import { FocusRing, Group } from "../cards/quad.ts";
import type { Card, Quad } from "../cards/quad.ts";
import { press } from "../cards/transitions.ts";
import { drawIcon } from "../icons/index.ts";
import type { IconId } from "../icons/index.ts";
import { FocusMap } from "./focus.ts";
import type { Box, Direction, Focusable, Wrap } from "./focus.ts";
import { controlName } from "./semantics.ts";
import type { SemanticCommand, WidgetSemantics } from "./semantics.ts";
import { LIFT, MOTION } from "./tokens.ts";

/** What a kit widget's targets are called in a hit map. */
export const KIT_HIT = "kit";

/** The buttons a surface takes: the remote's, which a keyboard and a pad also press. */
export type KitButton = "up" | "down" | "left" | "right" | "select" | "back" | "playPause";

/** What a press did. */
export type KitOutcome = "none" | "revealed" | "moved" | "blocked" | "changed" | "activated" | "back";

/** A pointer on a surface, design units (the shape of the game's own pointer events). */
export type KitPoint = {
  type: "hover" | "down" | "drag" | "up" | "cancel" | "wheel" | "leave";
  x: number;
  y: number;
  tap: boolean;
  dx: number;
  dy: number;
  hit: Hit | null;
};

/** Icons are drawn this many design units square: the largest they're shown without softening. */
export const ICON_DRAWN = 64;

export class Kit {
  readonly layer: UiLayer;
  /** A canvas of its own for measuring text, never drawn on. */
  readonly g: CanvasRenderingContext2D;
  readonly #icons = new Map<IconId, AtlasImage>();

  constructor(layer: UiLayer, make: MakeCanvas) {
    this.layer = layer;
    const g = make(1, 1).getContext("2d");
    if (!g) throw new Error("No 2D canvas to measure text with");
    this.g = g;
  }

  /** An icon's picture on the atlas, drawn the first time it is wanted and shared by every sprite after. */
  icon(id: IconId): AtlasImage {
    let image = this.#icons.get(id);
    if (!image) {
      image = this.layer.icon(`icon:${id}`, ICON_DRAWN, ICON_DRAWN, (g, w) => drawIcon(g, id, w));
      this.#icons.set(id, image);
    }
    return image;
  }
}

/** One screen's widgets: they are focused together, pointed at together, and come and go together. */
export class Surface {
  readonly kit: Kit;
  /** Whose targets these are (a screen id): the game routes a pointer only to the screen showing. */
  readonly owner: string;
  readonly root = new Group();
  /** Where widgets go: under the ring. */
  readonly content = new Group();
  readonly ring = new FocusRing();
  readonly focus: FocusMap<Widget>;
  readonly widgets = new Map<string, Widget>();
  semanticEnabled = true;
  semanticModal = false;
  #semanticFocus: Widget | null = null;
  #styledFocus: Widget | null = null;
  /** The ring and the focus lift show: after an arrow, not while pointing. */
  #showing = false;
  #hover: Widget | null = null;
  #down: Widget | null = null;
  #downHit: Hit = { kind: "", index: 0, value: 0, x: 0, y: 0, w: 0, h: 0 };
  readonly #box: Box = { x: 0, y: 0, w: 0, h: 0 };
  readonly #p0 = { x: 0, y: 0 };
  readonly #p1 = { x: 0, y: 0 };
  #jump = true;

  constructor(kit: Kit, owner: string, wrap: Wrap = "none", parent: Quad | null = null) {
    this.kit = kit;
    this.owner = owner;
    this.focus = new FocusMap<Widget>(wrap);
    const layer = kit.layer;
    layer.add(this.root, parent);
    layer.add(this.content, this.root);
    layer.add(this.ring, this.root);
    this.ring.opacity = 0;
    this.ring.motion().opacity.tune(MOTION.fade);
  }

  /** Whether focus is showing. */
  get showingFocus() {
    return this.#showing;
  }

  /** Shows focus (after an arrow), or hides it (pointing). */
  showFocus(on: boolean) {
    if (on === this.#showing) return;
    this.#showing = on;
    if (on) {
      this.focus.settle();
      this.#jump = true;
    }
    this.ring.motion().opacity.to(on ? 1 : 0);
    this.#refocus();
  }

  get semanticFocusId() {
    return (this.#semanticFocus ?? this.focus.current)?.id;
  }

  /** Focuses a widget (or the one with that id), showing it if focus shows. */
  focusOn(widget: Widget | string | null) {
    this.#semanticFocus = null;
    this.focus.focus(widget);
    this.#refocus();
  }

  /** Called by Widget's constructor: a widget that can take focus joins the focus map. */
  adopt(widget: Widget, focusable: boolean) {
    if (this.widgets.has(widget.id)) throw new Error(`Two widgets called "${widget.id}" on "${this.owner}"`);
    this.widgets.set(widget.id, widget);
    if (focusable) this.focus.add(widget);
  }

  /** Takes a widget and its quads away. */
  drop(widget: Widget) {
    this.widgets.delete(widget.id);
    this.focus.remove(widget);
    if (this.#semanticFocus === widget) this.#semanticFocus = null;
    if (this.#hover === widget) this.#hover = null;
    if (this.#down === widget) this.#down = null;
    this.kit.layer.remove(widget.root);
    this.#refocus();
  }

  /** Project only visible widgets, including disabled actions and read-only values. */
  describe(): WidgetSemantics[] {
    const items: WidgetSemantics[] = [];
    const groups = new Map<string, WidgetSemantics[]>();
    for (const widget of this.widgets.values()) {
      const item = widget.describe();
      if (!item) continue;
      if (!this.semanticEnabled && item.kind !== "text" && item.kind !== "meter") item.disabled = true;
      items.push(item);
      if (!item.group) continue;
      const group = groups.get(item.group);
      if (group) group.push(item);
      else groups.set(item.group, [item]);
    }
    for (const group of groups.values()) {
      group.forEach((item, index) => { item.position ??= index + 1; item.size ??= group.length; });
    }
    return items;
  }

  access(command: SemanticCommand): boolean {
    if (!this.semanticEnabled) return false;
    const widget = this.widgets.get(command.id);
    const item = widget?.describe();
    if (!widget || !item || item.disabled || item.kind === "text" || item.kind === "meter") return false;
    if (this.focus.items.includes(widget)) this.focusOn(widget);
    else this.#semanticFocus = widget;
    this.showFocus(true);
    this.#refocus();
    if (command.action === "activate") widget.select();
    if (command.action === "value") widget.accessValue(Number(command.value));
    return true;
  }

  /** A button: arrows move focus (or a widget takes them), Select uses what has focus. */
  press(button: KitButton, repeat = false): KitOutcome {
    if (button === "back") return repeat ? "none" : "back";
    if (button === "playPause") return "none";
    if (this.#semanticFocus) {
      this.#semanticFocus = null;
      this.#refocus();
    }
    if (button === "select") {
      if (repeat) return "none";
      if (!this.#showing) this.showFocus(true);
      const w = this.focus.settle();
      if (!w) return "none";
      w.select();
      return "activated";
    }
    // The first arrow after pointing only brings focus back where it was.
    if (!this.#showing) {
      this.showFocus(true);
      return "revealed";
    }
    const current = this.focus.settle();
    if (current?.arrow(button, repeat)) return "changed";
    let moved = this.focus.move(button);
    // Nothing that way on screen: the widget may know what is (a grid's next page).
    if (!moved && current) {
      const beyond = current.beyond(button);
      if (beyond) moved = this.focus.focus(beyond);
    }
    this.#refocus();
    return moved ? "moved" : "blocked";
  }

  /** A pointer. True if it was on one of this surface's widgets. */
  point(p: KitPoint): boolean {
    const hit = p.hit;
    const w = hit && hit.kind === KIT_HIT ? (this.widgets.get(hit.id ?? "") ?? null) : null;
    switch (p.type) {
      case "hover":
      case "leave":
        this.#hovered(p.type === "leave" ? null : w);
        return w !== null;
      case "down":
        this.#semanticFocus = null;
        this.showFocus(false);
        this.#hovered(w);
        this.#down = w;
        if (w && hit) {
          Object.assign(this.#downHit, hit);
          w.pointDown(hit);
        }
        return w !== null;
      case "drag":
        this.#down?.pointDrag(this.#downHit, p);
        return this.#down !== null;
      case "up": {
        const down = this.#down;
        this.#down = null;
        if (!down) return false;
        down.pointUp(this.#downHit, p, p.tap && w === down);
        return true;
      }
      case "cancel":
        this.#down?.pointUp(this.#downHit, p, false);
        this.#down = null;
        return false;
      case "wheel":
        return w ? w.wheel(p) : false;
    }
  }

  /** Once a frame, before the layer's update: the ring follows what has focus as it moves and grows. */
  update(dt: number) {
    for (const w of this.widgets.values()) w.update(dt);
    const f = this.#semanticFocus ?? this.focus.current;
    this.ring.visible = !f?.drawsFocus;
    if (!this.#showing || !f || !f.focusable || f.drawsFocus) return;
    // The ring is drawn in the surface's space, which may itself be moved or scaled (a dialog rising).
    const b = f.drawnBounds(this.#box);
    const layer = this.kit.layer;
    const a = layer.toLocal(this.root, b.x, b.y, this.#p0);
    const c = layer.toLocal(this.root, b.x + b.w, b.y + b.h, this.#p1);
    const w = c.x - a.x;
    const k = f.ringInset * (w / Math.max(1, f.root.w));
    this.ring.focus(a.x + k, a.y + k, w - 2 * k, c.y - a.y - 2 * k, f.ringRadius * (w / Math.max(1, f.root.w)), this.#jump);
    this.#jump = false;
  }

  /** Away for good. */
  dispose() {
    this.kit.layer.remove(this.root);
    this.widgets.clear();
    this.focus.clear();
  }

  #hovered(w: Widget | null) {
    if (w === this.#hover) return;
    if (this.#hover) this.#hover.hovered = false;
    this.#hover = w && w.enabled ? w : null;
    if (this.#hover) this.#hover.hovered = true;
  }

  #refocus() {
    const current = this.#showing ? this.#semanticFocus ?? this.focus.current : null;
    const previous = this.#styledFocus;
    if (previous === current) return;
    this.#styledFocus = current;
    if (previous) previous.focused = false;
    if (current) current.focused = true;
  }
}

/**
 * A component: a group of quads in its surface, laid out by `place` and
 * shown with springs. Subclasses build their quads in their constructor and
 * lay them out in `layout`.
 */
export abstract class Widget implements Focusable {
  readonly surface: Surface;
  readonly id: string;
  /** Laid out where `place` says; scales about its middle. */
  readonly root = new Group();
  group = "";
  semantic?: Partial<WidgetSemantics>;
  semanticVisible?: () => boolean;
  /** The focus ring's corner radius, at the widget's laid-out size, and how far inside its edge the ring sits. */
  ringRadius = 14;
  /** A moving book page can draw its focus ring inside its own clip. */
  get drawsFocus() { return false; }
  ringInset = 0;
  /** Used: by Select, a tap, or a click (the index says which part, for widgets with several). */
  onActivate: ((index: number) => void) | null = null;
  #enabled = true;
  #focused = false;
  #hovered = false;
  #held = false;

  /** `focusable`: the remote can land on it (a panel or a gauge can't). */
  constructor(surface: Surface, id: string, parent: Quad | null = null, focusable = true) {
    this.surface = surface;
    this.id = id;
    this.root.originX = this.root.originY = 0.5;
    surface.kit.layer.add(this.root, parent ?? surface.content);
    this.root.motion().scale.tune(MOTION.lift, 1);
    surface.adopt(this, focusable);
  }

  get kit() {
    return this.surface.kit;
  }

  get layer() {
    return this.surface.kit.layer;
  }

  get focusable() {
    return this.#enabled && this.root.visible && this.#shown();
  }

  describe(): WidgetSemantics | null {
    if (!this.#shown() || this.semanticVisible?.() === false) return null;
    const details = { ...this.describeContents(), ...this.semantic };
    if (!details.kind && !this.onActivate) return null;
    return {
      ...details,
      id: this.id,
      name: details.name || controlName(this.id),
      kind: details.kind ?? "action",
      group: details.group ?? (this.group || undefined),
      disabled: !this.enabled || details.disabled || undefined,
    };
  }

  protected describeContents(): Partial<WidgetSemantics> { return {}; }

  accessValue(_value: number) {}

  get enabled() {
    return this.#enabled;
  }
  set enabled(on: boolean) {
    if (on === this.#enabled) return;
    this.#enabled = on;
    this.root.motion().opacity.tune(MOTION.fade).to(on ? 1 : 0.45);
    this.restyle();
  }

  get focused() {
    return this.#focused;
  }
  set focused(on: boolean) {
    if (on === this.#focused) return;
    this.#focused = on;
    this.lift();
    this.restyle();
  }

  get hovered() {
    return this.#hovered;
  }
  set hovered(on: boolean) {
    if (on === this.#hovered) return;
    this.#hovered = on;
    this.lift();
    this.restyle();
  }

  /** Lays it out at x, y, w × h in its parent. */
  place(x: number, y: number, w: number, h: number) {
    this.root.place(x, y, w, h);
    this.layout(w, h);
    return this;
  }

  /**
   * Where it is laid out on the screen, once whatever moves it and the
   * groups it is in has settled (design units). Focus moves by this: a press
   * while a screen is still opening goes where the layout puts things, not to
   * wherever they are mid-flight.
   */
  bounds(out: Box, navigation = false): Box {
    let a = 1, b = 0, c = 0, d = 1, e = 0, f = 0;
    for (let q: Quad | null = this.root; q; q = q.parent) {
      const m = q.springs;
      const s = m ? m.scale.target : q.scale;
      const r = m ? m.rotation.target : q.rotation;
      const ox = q.originX * q.w;
      const oy = q.originY * q.h;
      const cos = Math.cos(r) * s;
      const sin = Math.sin(r) * s;
      const tx = q.x + (m ? m.dx.target : q.dx) + ox - (cos * ox - sin * oy);
      // The visual lift mustn't make siblings in this row count as the next row down.
      const dy = navigation && q === this.root && this.#focused ? 0 : m ? m.dy.target : q.dy;
      const ty = q.y + dy + oy - (sin * ox + cos * oy);
      // This quad's transform applied after what is inside it, as the layer composes them.
      const na = cos * a - sin * b, nb = sin * a + cos * b, nc = cos * c - sin * d, nd = sin * c + cos * d;
      const ne = cos * e - sin * f + tx, nf = sin * e + cos * f + ty;
      a = na; b = nb; c = nc; d = nd; e = ne; f = nf;
    }
    const q = this.root;
    const ax = a * q.w;
    const ay = b * q.w;
    const bx = c * q.h;
    const by = d * q.h;
    out.x = e + Math.min(0, ax) + Math.min(0, bx);
    out.y = f + Math.min(0, ay) + Math.min(0, by);
    out.w = Math.abs(ax) + Math.abs(bx);
    out.h = Math.abs(ay) + Math.abs(by);
    return out;
  }

  /** Where it is on the screen now, as drawn last frame: what the focus ring follows. */
  drawnBounds(out: Box): Box {
    const q = this.root;
    const ax = q.wa * q.w;
    const ay = q.wb * q.w;
    const bx = q.wc * q.h;
    const by = q.wd * q.h;
    out.x = q.wx + Math.min(0, ax) + Math.min(0, bx);
    out.y = q.wy + Math.min(0, ay) + Math.min(0, by);
    out.w = Math.abs(ax) + Math.abs(bx);
    out.h = Math.abs(ay) + Math.abs(by);
    return out;
  }

  /** Select with focus on it. */
  select() {
    if (!this.#enabled) return;
    press(this.root, LIFT.press);
    this.onActivate?.(0);
  }

  /** An arrow while it has focus: true if it used it (a slider's Left and Right), so focus stays. */
  arrow(_direction: Direction, _repeat: boolean): boolean {
    return false;
  }

  /** Nothing on screen lies `direction` of it: what should have focus instead (a grid turns its page), or null. */
  beyond(_direction: Direction): Widget | null {
    return null;
  }

  pointDown(_hit: Hit) {
    if (!this.#enabled) return;
    this.#held = true;
    this.lift();
  }

  pointDrag(_hit: Hit, _p: KitPoint) {}

  /** The pointer lifted; `use` when it was a tap that ended on this widget. */
  pointUp(hit: Hit, _p: KitPoint, use: boolean) {
    this.#held = false;
    this.lift(true);
    if (use && this.#enabled) this.onActivate?.(hit.index);
  }

  /** The wheel over it: true if it used it. */
  wheel(_p: KitPoint): boolean {
    return false;
  }

  /** Each frame, for a widget that animates by itself. */
  update(_dt: number) {}

  /** Lays out its quads for its new size. */
  protected abstract layout(w: number, h: number): void;

  /** Its look for focus, hover or being disabled changed, beyond the lift every widget gets. */
  protected restyle() {}

  /** A card of its own, drawn by `paint`, inside it (or `parent`), its targets this widget's. */
  protected card(name: string, w: number, h: number, paint: Paint, parent: Quad | null = null): Card {
    const card = this.layer.card(`${this.surface.owner}:${this.id}:${name}`, w, h, paint, parent ?? this.root);
    card.owner = this.surface.owner;
    return card;
  }

  /** Records a target over the whole of `w` × `h`: call from a card's paint. */
  protected target(hits: HitMap, x: number, y: number, w: number, h: number, index = 0, value = 0) {
    hits.add(KIT_HIT, x, y, w, h, index, value, this.id);
  }

  /** Its card resized to `w` × `h` and drawn again. */
  protected resize(card: Card, w: number, h: number) {
    this.layer.resizeCard(card, w, h);
  }

  protected lift(released = false) {
    const m = this.root.motion();
    const still = uiPreferences.reduceMotion;
    if (this.#held && !still) {
      // A press lands on the next frame. Only the release needs a spring.
      m.scale.snap(0.97);
      m.dy.snap(2);
      return;
    }
    const response = released ? 0.18 : MOTION.lift;
    const damping = released ? 0.7 : 1;
    m.scale.tune(response, damping).to(still ? 1 : this.#focused ? LIFT.focus : this.#hovered ? LIFT.hover : 1);
    m.dy.tune(response, damping).to(!still && this.#focused ? -LIFT.up : 0);
  }

  #shown() {
    for (let q: Quad | null = this.root; q; q = q.parent) if (!q.visible) return false;
    return true;
  }
}
