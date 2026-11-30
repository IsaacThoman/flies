import { Target } from "../../cards/quad.ts";
import type { Quad } from "../../cards/quad.ts";
import { press } from "../../cards/transitions.ts";
import type { Hit } from "../../hits.ts";
import type { IconId } from "../../icons/index.ts";
import type { Direction } from "../focus.ts";
import { GLASS, LIFT, MOTION, SIZE, SPACE } from "../tokens.ts";
import type { Rgb } from "../tokens.ts";
import { KIT_HIT, Widget } from "../widget.ts";
import type { KitPoint, Surface } from "../widget.ts";
import { IconBubble } from "./bubble.ts";
import { LabelPill } from "./pill.ts";

export type CarouselItem = { id: string; icon: IconId; label: string; tint?: Rgb };
export type CarouselOptions = { items: readonly CarouselItem[]; index: number; visible?: number; strip?: boolean; peek?: boolean; wrap?: boolean; labels?: boolean };

type Slot = { bubble: IconBubble; hit: Target; label: LabelPill | null };

export class Carousel extends Widget {
  readonly #slots: Slot[] = [];
  readonly #neighbours: number;
  readonly #strip: boolean;
  readonly #peek: boolean;
  readonly #wrap: boolean;
  readonly #labels: boolean;
  #repeat: Slot | null = null;
  #items: readonly CarouselItem[] = [];
  #index = -1;
  #pitch = 0;
  #width = 0;
  onChange: ((index: number) => void) | null = null;

  protected override describeContents() { return this.#items.length ? { kind: "choice" as const, value: this.index, options: this.#items.map((item) => item.label) } : { disabled: true }; }

  constructor(surface: Surface, id: string, options: CarouselOptions, parent: Quad | null = null) {
    super(surface, id, parent);
    this.#strip = options.strip ?? false;
    this.#wrap = !this.#strip && (options.wrap ?? false);
    this.#labels = options.labels ?? !this.#strip;
    this.#peek = this.#strip && (options.peek ?? false);
    if (this.#strip) this.root.motion().dx.tune(MOTION.spring.response, MOTION.spring.damping);
    this.#neighbours = Math.max(0, Math.trunc(options.visible ?? 1));
    this.setItems(options.items, options.index);
  }

  get items() {
    return this.#items;
  }

  get index() {
    return this.#index;
  }

  override get focusable() {
    return this.#index >= 0 && super.focusable;
  }

  setItems(items: readonly CarouselItem[], index: number) {
    this.#items = items;
    this.#index = items.length ? Math.max(0, Math.min(items.length - 1, Math.trunc(index))) : -1;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const slot = this.#slots[i] ?? this.#makeSlot(i, i, item);
      this.#slots[i] = slot;
      slot.bubble.root.visible = true;
      slot.bubble.icon = item.icon;
      if (slot.label) slot.label.text = item.label;
    }
    for (let i = items.length; i < this.#slots.length; i++) {
      this.#slots[i].bubble.root.visible = false;
      this.#slots[i].label?.show(false);
    }
    if (this.#wrap && items.length === 2) {
      this.#repeat ??= this.#makeSlot("repeat", 0, items[0]);
      this.#repeat.bubble.root.visible = true;
    } else if (this.#repeat) this.#repeat.bubble.root.visible = false;
    this.layout(this.root.w, this.root.h);
  }

  override place(x: number, y: number, w: number, h: number) {
    this.#width = w;
    const d = Math.min(this.#strip ? w / 3 : w / (1 + 1.72 * this.#neighbours), h, SIZE.bubble);
    return super.place(x + (w - d) / 2, y + (h - d) / 2, d, d);
  }

  override arrow(direction: Direction, repeat: boolean) {
    if (!this.enabled || (direction !== "left" && direction !== "right")) return super.arrow(direction, repeat);
    const next = this.#index + (direction === "left" ? -1 : 1);
    const n = this.#items.length;
    this.choose(this.#wrap && n > 0 ? (next + n) % n : next);
    return true;
  }

  override select() {
    if (!this.enabled || this.#index < 0) return;
    press(this.root, LIFT.press);
    this.onActivate?.(this.#index);
  }

  override pointUp(hit: Hit, p: KitPoint, use: boolean) {
    super.pointUp(hit, p, false);
    if (!use || !this.enabled) return;
    if (hit.index === this.#index) this.select();
    else this.choose(hit.index);
  }

  protected layout(w: number, h: number) {
    this.ringRadius = h / 2;
    this.#pitch = this.#strip ? w + SPACE.xs : Math.min(w + SPACE.xs, Math.max(0, (this.#width - w) / Math.max(1, 2 * this.#neighbours)));
    for (let i = 0; i < this.#items.length; i++) {
      const slot = this.#slots[i];
      slot.bubble.place(0, 0, w, h);
      slot.hit.place(0, 0, w, h);
      if (w > 0) slot.label?.placeAt(w / 2, h + SPACE.sm);
    }
    this.#repeat?.bubble.place(0, 0, w, h);
    this.#repeat?.hit.place(0, 0, w, h);
    this.#position(true);
    this.restyle();
  }

  protected override restyle() {
    for (let i = 0; i < this.#items.length; i++) {
      this.#slots[i].label?.show(i === this.#index && this.enabled && (this.focused || this.hovered));
    }
  }

  #makeSlot(key: number | "repeat", index: number, item: CarouselItem) {
    const id = `${this.id}:item:${key}`;
    const bubble = new IconBubble(this.surface, id, { icon: item.icon }, this.root);
    this.surface.focus.remove(bubble);
    const hit = new Target();
    hit.owner = this.surface.owner;
    this.layer.add(hit, bubble.root).is(KIT_HIT, index, 0, this.id);
    const label = key === "repeat" || !this.#labels ? null : new LabelPill(this.kit, this.surface.owner, `${id}:label`, this.root, item.label);
    const m = bubble.root.motion();
    m.dx.tune(MOTION.spring.response, MOTION.spring.damping);
    m.scale.tune(MOTION.spring.response, MOTION.spring.damping);
    m.opacity.tune(MOTION.fade);
    return { bubble, hit, label };
  }

  override accessValue(index: number) {
    if (Number.isInteger(index)) this.choose(index);
  }

  /** Slides to `index`, as if the player chose it; `quiet` doesn't call onChange (the game chose it). */
  choose(index: number, quiet = false) {
    if (index < 0 || index >= this.#items.length || index === this.#index) return;
    this.#index = index;
    this.#position(false);
    this.restyle();
    if (!quiet) this.onChange?.(index);
  }

  #position(snap: boolean) {
    const fits = Math.min(this.#items.length, 1 + 2 * this.#neighbours, Math.max(1, Math.floor((this.#width + SPACE.xs) / (this.#pitch || 1))));
    // Reserve a little space for the next pieces beyond the visible window.
    const capacity = this.#peek && this.#items.length > fits && fits >= 3 ? fits - 1 : fits;
    const free = (this.#width - (capacity - 1) * this.#pitch - this.root.w) / 2;
    const peekScale = Math.min(0.56, (free - 2 * SPACE.xs) / Math.max(1, this.root.w));
    const start = this.#strip ? Math.max(0, Math.min(this.#index - Math.floor(capacity / 2), this.#items.length - capacity)) : 0;
    if (this.#strip) {
      // Keep the first and last pages filled as the focus moves away from the centre.
      const shift = (this.#index - start - (capacity - 1) / 2) * this.#pitch;
      const dx = this.root.motion().dx;
      if (snap) this.root.dx = dx.snap(shift).value;
      else dx.to(shift);
    }
    const n = this.#items.length;
    const half = Math.floor(n / 2);
    const repeat = this.#wrap && n === 2 ? this.#repeat : null;
    for (let i = 0; i < n + (repeat ? 1 : 0); i++) {
      const index = i < n ? i : 1 - this.#index;
      const { bubble, hit } = i < n ? this.#slots[i] : repeat!;
      const item = this.#items[index];
      const root = bubble.root;
      const delta = index - this.#index;
      const offset = i === n ? 1 : this.#wrap ? (delta + half + n) % n - half : delta;
      if (i === n) {
        bubble.icon = item.icon;
        hit.is(KIT_HIT, index, 0, this.id);
      }
      const distance = Math.abs(offset);
      const peek = this.#peek && peekScale >= 0.32 && (i === start - 1 || i === start + capacity);
      const inset = this.#pitch - (this.root.w * (1 + peekScale) / 2 + SPACE.xs);
      const x = offset * this.#pitch - (peek ? Math.sign(offset) * inset : 0);
      const scale = distance === 0 ? 1 : peek ? peekScale : this.#strip ? 0.88 : distance === 1 ? 0.72 : 0.6;
      const visible = this.#strip ? i >= start && i < start + capacity : distance <= this.#neighbours && this.#pitch > 0;
      const opacity = distance === 0 ? 1 : peek ? 0.65 : !visible ? 0 : this.#strip ? 0.94 : 0.55 / distance;
      bubble.glass.tint(...(item.tint ?? (offset === 0 ? GLASS.chosen : GLASS.body)));
      const m = root.motion();
      // A wrap past the edge of the strip must never slide across the held kind.
      if (snap || (this.#wrap && (n === 2 || Math.abs(m.dx.target - x) > this.#pitch * 1.5))) {
        root.dx = m.dx.snap(x).value;
        root.scale = m.scale.snap(scale).value;
        root.opacity = m.opacity.snap(opacity).value;
      } else {
        m.dx.to(x);
        m.scale.to(scale);
        m.opacity.to(opacity);
      }
    }
  }
}
