import { Glass, Group, Scrim, Target } from "../../cards/quad.ts";
import type { Card, Quad, Sprite } from "../../cards/quad.ts";
import { slideIn } from "../../cards/transitions.ts";
import type { Hit } from "../../hits.ts";
import type { IconId } from "../../icons/index.ts";
import { uiPreferences } from "../../preferences.ts";
import type { Direction } from "../focus.ts";
import { GLASS, MOTION, RADIUS, SIZE, SPACE, TYPE } from "../tokens.ts";
import { measure, write } from "../type.ts";
import { KIT_HIT, Widget } from "../widget.ts";
import type { Kit, KitPoint, Surface } from "../widget.ts";

const ROW_ICON = 28;
const ROW_CHEVRON = 24;
const STEPPER_BUTTON = 32;
const SLIDER_WIDTH = 208;
const STACKED_HEIGHT = SIZE.row + 34;

function labelInset(hasIcon: boolean) {
  return SPACE.lg + (hasIcon ? ROW_ICON + SPACE.sm : 0);
}

function rowHeight(kit: Kit, width: number, label: string, hasIcon: boolean, control: number) {
  const available = width - labelInset(hasIcon) - SPACE.lg;
  return control > 0 && Math.ceil(measure(kit.g, label, TYPE.body)) + SPACE.md + control > available
    ? STACKED_HEIGHT : SIZE.row;
}

function horizontal(direction: Direction) {
  return direction === "left" ? -1 : direction === "right" ? 1 : 0;
}

abstract class Row extends Widget {
  readonly glass = new Glass();
  readonly #label: Card;
  readonly #icon: Sprite | null;
  #iconId?: IconId;
  readonly #target = new Target();
  #text: string;
  #placedHeight?: number;
  #controlWidth = 0;
  protected stacked = false;
  protected get canStack() { return true; }

  protected override describeContents() { return { name: this.label }; }

  constructor(surface: Surface, id: string, label: string, parent: Quad | null, icon?: IconId) {
    super(surface, id, parent);
    this.#text = label;
    this.glass.radius = this.ringRadius = RADIUS.control;
    this.layer.add(this.glass, this.root);
    this.#target.owner = surface.owner;
    this.layer.add(this.#target, this.root).is(KIT_HIT, 0, 0, id);
    this.#iconId = icon;
    this.#icon = icon ? this.layer.sprite(this.kit.icon(icon), this.root) : null;
    this.#label = this.card("label", 1, 1, (g, w, h) => write(g, this.#text, 0, h / 2, { size: TYPE.body, width: w }));
    this.#label.hittable = false;
  }

  set icon(id: IconId) {
    if (!this.#icon || this.#iconId === id) return;
    this.#iconId = id;
    this.#icon.image = this.kit.icon(id);
  }

  get label() {
    return this.#text;
  }
  set label(value: string) {
    if (value === this.#text) return;
    this.#text = value;
    this.#label.invalidate();
    this.relayout();
  }

  /** Preferred height for the current content. Call place again when reflowing a list. */
  heightFor(width: number) {
    return this.#preferredHeight(width, this.controlWidth(width));
  }

  override place(x: number, y: number, w: number, h?: number) {
    this.#placedHeight = h;
    this.#controlWidth = this.controlWidth(w);
    const preferred = this.#preferredHeight(w, this.#controlWidth);
    this.stacked = preferred === STACKED_HEIGHT;
    return super.place(x, y, w, h ?? preferred);
  }

  protected relayout() {
    if (this.root.w > 0) this.place(this.root.x, this.root.y, this.root.w, this.#placedHeight);
  }

  #preferredHeight(w: number, control: number) {
    return this.canStack ? rowHeight(this.kit, w, this.label, this.#icon !== null, control) : SIZE.row;
  }

  protected get labelX() { return labelInset(this.#icon !== null); }

  protected abstract controlWidth(w: number): number;
  protected abstract layoutControl(x: number, y: number, w: number, h: number): void;

  protected layout(w: number, h: number) {
    this.glass.place(0, 0, w, h);
    this.#target.place(0, 0, w, h);
    const lane = this.stacked ? h / 2 : h;
    // Leave extra room below the second line for the focus ring.
    const first = this.stacked ? Math.max(0, lane - SPACE.xs) : lane;
    const icon = Math.min(ROW_ICON, first);
    this.#icon?.place(SPACE.lg, (first - icon) / 2, icon, icon);
    const x = this.labelX;
    const control = Math.min(this.#controlWidth, Math.max(0, w - 2 * SPACE.lg));
    const reserved = !this.stacked && control > 0 ? control + SPACE.md : 0;
    const width = Math.max(1, w - SPACE.lg - x - reserved);
    this.resize(this.#label, width, first);
    this.#label.place(x, 0, width, first);
    if (this.stacked) this.layoutControl(SPACE.lg, first, Math.max(1, w - 2 * SPACE.lg), lane);
    else this.layoutControl(w - SPACE.lg - control, 0, control, h);
  }

  protected part(index: number) {
    const target = new Target();
    target.owner = this.surface.owner;
    return this.layer.add(target, this.root).is(KIT_HIT, index, 0, this.id);
  }
}

export type ListRowOptions = { label: string; icon?: IconId; value?: string; chevron?: boolean };

function listValueWidth(kit: Kit, value: string) {
  return Math.ceil(measure(kit.g, value, TYPE.label));
}

export class ListRow extends Row {
  readonly #secondary: Card;
  readonly #chevron: Sprite | null;
  #valueAlign: CanvasTextAlign = "right";
  #value: string;

  static heightFor(kit: Kit, width: number, options: ListRowOptions) {
    return options.value ? rowHeight(kit, width, options.label, !!options.icon, listValueWidth(kit, options.value)) : SIZE.row;
  }

  protected override describeContents() { return { ...super.describeContents(), description: this.value || undefined }; }

  constructor(surface: Surface, id: string, options: ListRowOptions, parent: Quad | null = null) {
    super(surface, id, options.label, parent, options.icon);
    this.#value = options.value ?? "";
    this.#secondary = this.card("value", 1, 1, (g, w, h) => {
      if (this.#value) write(g, this.#value, this.#valueAlign === "left" ? 0 : w, h / 2,
        { size: TYPE.label, ink: "soft", align: this.#valueAlign, width: w });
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
    this.relayout();
  }

  protected override get canStack() { return !!this.#value; }

  protected controlWidth() {
    return this.#value ? listValueWidth(this.kit, this.#value) : this.#chevron ? ROW_CHEVRON : 0;
  }

  protected layoutControl(x: number, y: number, w: number, h: number) {
    this.#secondary.visible = this.#value.length > 0;
    if (this.#value) {
      const align = this.stacked ? "left" : "right";
      if (align !== this.#valueAlign) {
        this.#valueAlign = align;
        this.#secondary.invalidate();
      }
      const inset = this.stacked ? this.labelX - SPACE.lg : 0;
      const width = Math.max(1, w - inset);
      this.resize(this.#secondary, width, h);
      this.#secondary.place(x + inset, y, width, h);
    }
    if (this.#chevron) {
      this.#chevron.visible = !this.#value;
      this.#chevron.place(x, (h - ROW_CHEVRON) / 2, ROW_CHEVRON, ROW_CHEVRON);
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

  static heightFor(_kit: Kit, _width: number, _options: ToggleOptions) {
    return SIZE.row;
  }

  protected override describeContents() { return { ...super.describeContents(), kind: "switch" as const, checked: this.value }; }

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

  protected override get canStack() { return false; }

  protected controlWidth() { return 60; }

  protected layoutControl(x: number, y: number, width: number, h: number) {
    const height = Math.min(32, h, width);
    y += (h - height) / 2;
    const diameter = Math.max(0, height - 2 * SPACE.xs);
    this.#track.place(x, y, width, height).radius = height / 2;
    this.#knob.place(x + SPACE.xs, y + SPACE.xs, diameter, diameter).radius = diameter / 2;
    this.#travel = width - height;
    this.#style();
    this.#knob.dx = this.#knob.motion().dx.snap(this.#value ? this.#travel : 0).value;
  }

  #style() {
    this.#track.tint(...(this.#value ? GLASS.chosen : GLASS.body));
    this.#knob.motion().dx.to(this.#value ? this.#travel : 0);
  }
}

export type StepperOptions = { label: string; choices: readonly string[]; index: number; wrap?: boolean };

function stepperValueWidth(kit: Kit, choices: readonly string[]) {
  // Stepping through choices should never reflow the surrounding rows.
  let longest = 1;
  for (const choice of choices) longest = Math.max(longest, Math.ceil(measure(kit.g, choice, TYPE.label)));
  return longest;
}

function stepperWidth(width: number, valueWidth: number) {
  return Math.max(2 * (STEPPER_BUTTON + SPACE.xs) + valueWidth, Math.min(208, Math.round(width * 0.52)));
}

export class Stepper extends Row {
  readonly #choices: readonly string[];
  readonly #wrap: boolean;
  readonly #choice: Card;
  readonly #choiceClip = new Group();
  readonly #buttons: readonly { glass: Glass; icon: Sprite; target: Target }[];
  #typeScale = 0;
  #valueWidth = 0;
  #index: number;
  onChange: ((index: number) => void) | null = null;

  static heightFor(kit: Kit, width: number, options: StepperOptions) {
    return rowHeight(kit, width, options.label, false, stepperWidth(width, stepperValueWidth(kit, options.choices)));
  }

  protected override describeContents() { return { ...super.describeContents(), kind: "choice" as const, value: this.index, options: this.#choices }; }

  constructor(surface: Surface, id: string, options: StepperOptions, parent: Quad | null = null) {
    super(surface, id, options.label, parent);
    this.#choices = options.choices;
    this.#index = this.#choices.length ? Math.max(0, Math.min(this.#choices.length - 1, Math.trunc(options.index))) : -1;
    this.#wrap = options.wrap ?? false;
    this.#choiceClip.clipChildren = true;
    this.layer.add(this.#choiceClip, this.root);
    this.#choice = this.card("choice", 1, 1, (g, w, h) => {
      const text = this.#choices[this.#index];
      // The value is what a stepper changes: in the primary ink, not the secondary.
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

  protected controlWidth(w: number) {
    if (this.#typeScale !== uiPreferences.textScale) {
      this.#typeScale = uiPreferences.textScale;
      this.#valueWidth = stepperValueWidth(this.kit, this.#choices);
    }
    return stepperWidth(w, this.#valueWidth);
  }

  protected layoutControl(x: number, y: number, width: number, h: number) {
    const diameter = Math.min(STEPPER_BUTTON, h, width / 3);
    const face = this.stacked ? diameter : Math.min(diameter, Math.max(0, h - 2 * (this.ringInset + SPACE.xs)));
    const text = Math.max(1, width - 2 * (diameter + SPACE.xs));
    this.#choiceClip.place(x + (width - text) / 2, y, text, h);
    this.resize(this.#choice, text, h);
    this.#choice.place(0, 0, text, h);
    const by = y + (h - face) / 2;
    for (let i = 0; i < this.#buttons.length; i++) {
      const { glass, icon, target } = this.#buttons[i];
      const bx = x + (i === 0 ? 0 : width - diameter);
      const fx = bx + (diameter - face) / 2;
      glass.place(fx, by, face, face).radius = face / 2;
      icon.place(fx + face * 0.2, by + face * 0.2, face * 0.6, face * 0.6);
      target.place(bx, y, diameter, h);
    }
  }

  override accessValue(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= this.#choices.length || index === this.#index) return;
    const delta = index - this.#index;
    this.#index = index;
    this.#choice.invalidate();
    slideIn(this.#choice, Math.sign(delta) * SPACE.sm, 0, MOTION.spring.response);
    this.onChange?.(index);
  }

  #step(delta: number, wrap: boolean) {
    const length = this.#choices.length;
    if (length < 2) return;
    const next = this.#index + delta;
    const index = wrap ? (next + length) % length : Math.max(0, Math.min(length - 1, next));
    this.accessValue(index);
  }
}

export type SliderOptions = { label: string; min: number; max: number; step: number; value: number };

const TRACK = 1;

export class Slider extends Row {
  readonly #track = new Glass();
  readonly #fill = new Scrim(...GLASS.chosen, 0.9);
  readonly #thumb = new Glass();
  readonly #trackTarget: Target;
  readonly #min: number;
  readonly #max: number;
  readonly #step: number;
  #value: number;
  onChange: ((value: number) => void) | null = null;

  static heightFor(kit: Kit, width: number, options: SliderOptions) {
    return rowHeight(kit, width, options.label, false, SLIDER_WIDTH);
  }

  protected override describeContents() { return { ...super.describeContents(), kind: "slider" as const, value: this.value, min: this.#min, max: this.#max, step: this.#step || 1 }; }

  constructor(surface: Surface, id: string, options: SliderOptions, parent: Quad | null = null) {
    super(surface, id, options.label, parent);
    this.#min = options.min;
    this.#max = Math.max(options.min, options.max);
    this.#step = options.step > 0 ? options.step : this.#max - this.#min;
    this.#value = this.#snap(options.value);
    this.#track.shadow = 0.4;
    this.layer.add(this.#track, this.root);
    this.layer.add(this.#fill, this.root);
    this.#thumb.tint(...GLASS.body);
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

  override accessValue(value: number) {
    if (Number.isFinite(value)) this.value = value;
  }

  override pointDrag(hit: Hit, p: KitPoint) {
    if (this.enabled && hit.index === TRACK && hit.w > 0 && this.#track.w > this.#thumb.w) {
      const inset = hit.w * this.#thumb.w / (2 * this.#track.w);
      const fraction = Math.max(0, Math.min(1, (p.x - hit.x - inset) / (hit.w - 2 * inset)));
      this.value = this.#min + fraction * (this.#max - this.#min);
    }
  }

  override pointUp(hit: Hit, p: KitPoint, use: boolean) {
    super.pointUp(hit, p, false);
    if (use) this.pointDrag(hit, p);
  }

  protected controlWidth() { return SLIDER_WIDTH; }

  protected layoutControl(x: number, y: number, width: number, h: number) {
    const diameter = Math.min(24, h, width);
    const height = Math.min(12, h);
    this.#track.place(x, y + (h - height) / 2, width, height).radius = height / 2;
    this.#thumb.place(x, y + (h - diameter) / 2, diameter, diameter).radius = diameter / 2;
    this.#trackTarget.place(x, y, width, h);
    this.#position();
  }

  #position() {
    const range = this.#max - this.#min;
    const width = range > 0 ? (this.#track.w - this.#thumb.w) * ((this.#value - this.#min) / range) : 0;
    const h = this.#track.h;
    this.#fill.place(this.#track.x, this.#track.y, width + this.#thumb.w / 2, h).radius = h / 2;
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
