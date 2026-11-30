import { Glass, Group, Scrim, Target } from "../../cards/quad.ts";
import type { Card, Quad, Sprite } from "../../cards/quad.ts";
import { slideIn } from "../../cards/transitions.ts";
import type { Hit } from "../../hits.ts";
import type { IconId } from "../../icons/index.ts";
import type { Direction } from "../focus.ts";
import { GLASS, MOTION, RADIUS, SIZE, SPACE, TYPE } from "../tokens.ts";
import { write } from "../type.ts";
import { KIT_HIT, Widget } from "../widget.ts";
import type { KitPoint, Surface } from "../widget.ts";

function horizontal(direction: Direction) {
  return direction === "left" ? -1 : direction === "right" ? 1 : 0;
}

abstract class Row extends Widget {
  readonly glass = new Glass();
  readonly #label: Card;
  readonly #icon: Sprite | null;
  readonly #target = new Target();
  #text: string;

  constructor(surface: Surface, id: string, label: string, parent: Quad | null, icon?: IconId) {
    super(surface, id, parent);
    this.#text = label;
    this.glass.radius = this.ringRadius = RADIUS.control;
    this.layer.add(this.glass, this.root);
    this.#target.owner = surface.owner;
    this.layer.add(this.#target, this.root).is(KIT_HIT, 0, 0, id);
    this.#icon = icon ? this.layer.sprite(this.kit.icon(icon), this.root) : null;
    this.#label = this.card("label", 1, 1, (g, w, h) => write(g, this.#text, 0, h / 2, { size: TYPE.body, width: w }));
    this.#label.hittable = false;
  }

  get label() {
    return this.#text;
  }
  set label(value: string) {
    if (value === this.#text) return;
    this.#text = value;
    this.#label.invalidate();
  }

  override place(x: number, y: number, w: number, h: number = SIZE.row) {
    return super.place(x, y, w, h);
  }

  protected layoutRow(w: number, h: number, controlWidth: number) {
    this.glass.place(0, 0, w, h);
    this.#target.place(0, 0, w, h);
    const icon = Math.min(28, h);
    this.#icon?.place(SPACE.lg, (h - icon) / 2, icon, icon);
    const x = SPACE.lg + (this.#icon ? icon + SPACE.sm : 0);
    const width = Math.max(1, w - SPACE.lg - x - controlWidth - (controlWidth ? SPACE.md : 0));
    this.resize(this.#label, width, h);
    this.#label.place(x, 0, width, h);
  }

  protected part(index: number) {
    const target = new Target();
    target.owner = this.surface.owner;
    return this.layer.add(target, this.root).is(KIT_HIT, index, 0, this.id);
  }
}

export type ListRowOptions = { label: string; icon?: IconId; value?: string; chevron?: boolean };

export class ListRow extends Row {
  readonly #secondary: Card;
  readonly #chevron: Sprite | null;
  #value: string;

  constructor(surface: Surface, id: string, options: ListRowOptions, parent: Quad | null = null) {
    super(surface, id, options.label, parent, options.icon);
    this.#value = options.value ?? "";
    this.#secondary = this.card("value", 1, 1, (g, w, h) => {
      if (this.#value) write(g, this.#value, w, h / 2, { size: TYPE.label, ink: "soft", align: "right", width: w });
    });
    this.#secondary.hittable = false;
    this.#chevron = options.chevron ? this.layer.sprite(this.kit.icon("chevron-right"), this.root) : null;
  }

  get value() {
    return this.#value;
  }
  set value(value: string) {
    if (value === this.#value) return;
    this.#value = value;
    this.#secondary.invalidate();
    if (this.root.w > 0) this.layout(this.root.w, this.root.h);
  }

  protected layout(w: number, h: number) {
    const width = this.#value ? Math.max(1, Math.round(w * 0.4)) : this.#chevron ? 24 : 0;
    this.layoutRow(w, h, width);
    const x = w - SPACE.lg - width;
    this.#secondary.visible = this.#value.length > 0;
    if (this.#value) {
      this.resize(this.#secondary, width, h);
      this.#secondary.place(x, 0, width, h);
    }
    if (this.#chevron) {
      this.#chevron.visible = !this.#value;
      this.#chevron.place(x, (h - 24) / 2, 24, 24);
    }
  }
}

export type ToggleOptions = { label: string; value: boolean };

export class Toggle extends Row {
  readonly #track = new Glass();
  readonly #knob = new Glass();
  #value: boolean;
  #travel = 0;
  onChange: ((value: boolean) => void) | null = null;

  constructor(surface: Surface, id: string, options: ToggleOptions, parent: Quad | null = null) {
    super(surface, id, options.label, parent);
    this.#value = options.value;
    this.#track.shadow = 0.35;
    this.layer.add(this.#track, this.root);
    this.#knob.tint(1, 1, 1);
    this.#knob.shadow = 0.45;
    this.layer.add(this.#knob, this.root);
    this.#knob.motion().dx.tune(MOTION.spring.response, MOTION.spring.damping);
    this.onActivate = () => { this.value = !this.value; };
  }

  get value() {
    return this.#value;
  }
  set value(value: boolean) {
    if (value === this.#value) return;
    this.#value = value;
    this.#style();
    this.onChange?.(value);
  }

  override arrow(direction: Direction, repeat: boolean) {
    const delta = horizontal(direction);
    if (!this.enabled || !delta || this.#value === (delta > 0)) return super.arrow(direction, repeat);
    this.value = delta > 0;
    return true;
  }

  protected layout(w: number, h: number) {
    const width = 60;
    const height = Math.min(32, h);
    const x = w - SPACE.lg - width;
    const y = (h - height) / 2;
    const diameter = Math.max(0, height - 2 * SPACE.xs);
    this.layoutRow(w, h, width);
    this.#track.place(x, y, width, height).radius = height / 2;
    this.#knob.place(x + SPACE.xs, y + SPACE.xs, diameter, diameter).radius = diameter / 2;
    this.#travel = width - height;
    this.#style();
    this.#knob.dx = this.#knob.motion().dx.snap(this.#value ? this.#travel : 0).value;
  }

  #style() {
    this.#track.jelly = this.#value;
    this.#track.tint(...(this.#value ? GLASS.jelly : GLASS.body));
    this.#knob.motion().dx.to(this.#value ? this.#travel : 0);
  }
}

export type StepperOptions = { label: string; choices: readonly string[]; index: number; wrap?: boolean };

export class Stepper extends Row {
  readonly #choices: readonly string[];
  readonly #wrap: boolean;
  readonly #choice: Card;
  readonly #choiceClip = new Group();
  readonly #buttons: readonly { glass: Glass; icon: Sprite; target: Target }[];
  #index: number;
  onChange: ((index: number) => void) | null = null;

  constructor(surface: Surface, id: string, options: StepperOptions, parent: Quad | null = null) {
    super(surface, id, options.label, parent);
    this.#choices = options.choices;
    this.#index = this.#choices.length ? Math.max(0, Math.min(this.#choices.length - 1, Math.trunc(options.index))) : -1;
    this.#wrap = options.wrap ?? false;
    this.#choiceClip.clipChildren = true;
    this.layer.add(this.#choiceClip, this.root);
    this.#choice = this.card("choice", 1, 1, (g, w, h) => {
      const text = this.#choices[this.#index];
      if (text) write(g, text, w / 2, h / 2, { size: TYPE.label, align: "center", width: w });
    }, this.#choiceClip);
    this.#choice.hittable = false;
    this.#buttons = ([-1, 1] as const).map((direction) => {
      const glass = this.layer.add(new Glass(), this.root);
      glass.shadow = 0.4;
      const icon = this.layer.sprite(this.kit.icon(direction < 0 ? "chevron-left" : "chevron-right"), this.root);
      return { glass, icon, target: this.part(direction) };
    });
    this.onActivate = (index) => this.#step(index < 0 ? -1 : 1, index === 0 || this.#wrap);
  }

  get index() {
    return this.#index;
  }

  override arrow(direction: Direction, repeat: boolean) {
    const delta = horizontal(direction);
    if (!this.enabled || !delta) return super.arrow(direction, repeat);
    this.#step(delta, this.#wrap);
    return true;
  }

  protected layout(w: number, h: number) {
    const diameter = Math.min(32, h);
    const width = Math.min(208, Math.max(2 * diameter + 2 * SPACE.xs + 1, Math.round(w * 0.52)));
    const x = w - SPACE.lg - width;
    this.layoutRow(w, h, width);
    const text = width - 2 * (diameter + SPACE.xs);
    this.#choiceClip.place(x + diameter + SPACE.xs, 0, text, h);
    this.resize(this.#choice, text, h);
    this.#choice.place(0, 0, text, h);
    const y = (h - diameter) / 2;
    for (let i = 0; i < this.#buttons.length; i++) {
      const { glass, icon, target } = this.#buttons[i];
      const bx = x + (i === 0 ? 0 : width - diameter);
      glass.place(bx, y, diameter, diameter).radius = diameter / 2;
      icon.place(bx + diameter * 0.2, y + diameter * 0.2, diameter * 0.6, diameter * 0.6);
      target.place(bx, 0, diameter, h);
    }
  }

  #step(delta: number, wrap: boolean) {
    const length = this.#choices.length;
    if (length < 2) return;
    const next = this.#index + delta;
    const index = wrap ? (next + length) % length : Math.max(0, Math.min(length - 1, next));
    if (index === this.#index) return;
    this.#index = index;
    this.#choice.invalidate();
    slideIn(this.#choice, delta * SPACE.sm, 0, MOTION.spring.response);
    this.onChange?.(index);
  }
}

export type SliderOptions = { label: string; min: number; max: number; step: number; value: number };

const TRACK = 1;

export class Slider extends Row {
  readonly #track = new Glass();
  readonly #fill = new Scrim(...GLASS.jelly, 0.9);
  readonly #thumb = new Glass();
  readonly #trackTarget: Target;
  readonly #min: number;
  readonly #max: number;
  readonly #step: number;
  #value: number;
  onChange: ((value: number) => void) | null = null;

  constructor(surface: Surface, id: string, options: SliderOptions, parent: Quad | null = null) {
    super(surface, id, options.label, parent);
    this.#min = options.min;
    this.#max = Math.max(options.min, options.max);
    this.#step = options.step > 0 ? options.step : this.#max - this.#min;
    this.#value = this.#snap(options.value);
    this.#track.shadow = 0.4;
    this.layer.add(this.#track, this.root);
    this.layer.add(this.#fill, this.root);
    this.#thumb.tint(...GLASS.chosen);
    this.#thumb.jelly = true;
    this.#thumb.shadow = 0.65;
    this.layer.add(this.#thumb, this.root);
    this.#trackTarget = this.part(TRACK);
  }

  get value() {
    return this.#value;
  }
  set value(value: number) {
    const next = this.#snap(value);
    if (next === this.#value) return;
    this.#value = next;
    this.#position();
    this.onChange?.(next);
  }

  override arrow(direction: Direction, repeat: boolean) {
    const delta = horizontal(direction);
    if (!this.enabled || !delta || this.#max === this.#min) return super.arrow(direction, repeat);
    const before = this.#value;
    if (delta < 0 && before === this.#max) {
      // A partial final step still has the last regular stop as its neighbour.
      const steps = (this.#max - this.#min) / this.#step;
      this.value = this.#min + Math.max(0, (Math.ceil(Number(steps.toPrecision(14))) - 1)) * this.#step;
    } else {
      this.value = before + delta * this.#step;
    }
    return this.#value !== before;
  }

  override pointDrag(hit: Hit, p: KitPoint) {
    if (this.enabled && hit.index === TRACK && hit.w > 0) {
      const fraction = Math.max(0, Math.min(1, (p.x - hit.x) / hit.w));
      this.value = this.#min + fraction * (this.#max - this.#min);
    }
  }

  override pointUp(hit: Hit, p: KitPoint, use: boolean) {
    super.pointUp(hit, p, false);
    if (use) this.pointDrag(hit, p);
  }

  protected layout(w: number, h: number) {
    const diameter = Math.min(24, h);
    const width = Math.max(1, Math.min(208, Math.round(w * 0.44)) - diameter);
    const x = w - SPACE.lg - width - diameter / 2;
    const height = Math.min(12, h);
    const y = (h - height) / 2;
    this.layoutRow(w, h, width + diameter);
    this.#track.place(x, y, width, height).radius = height / 2;
    this.#thumb.place(x - diameter / 2, (h - diameter) / 2, diameter, diameter).radius = diameter / 2;
    this.#trackTarget.place(x, 0, width, h);
    this.#position();
  }

  #position() {
    const range = this.#max - this.#min;
    const width = range > 0 ? this.#track.w * ((this.#value - this.#min) / range) : 0;
    const h = this.#track.h;
    this.#fill.place(this.#track.x, this.#track.y, width, h).radius = Math.min(width, h) / 2;
    this.#fill.visible = width > 0;
    this.#thumb.dx = width;
  }

  #snap(value: number) {
    if (value <= this.#min || this.#max === this.#min) return this.#min;
    if (value >= this.#max) return this.#max;
    const step = Math.round((value - this.#min) / this.#step);
    const snapped = Number((this.#min + step * this.#step).toPrecision(14));
    return Math.min(this.#max, snapped);
  }
}
