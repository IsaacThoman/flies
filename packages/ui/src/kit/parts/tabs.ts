import { Glass, Scrim, Target } from "../../cards/quad.ts";
import type { Card, Quad, Sprite } from "../../cards/quad.ts";
import type { IconId } from "../../icons/index.ts";
import { COLOR, GLASS, RADIUS, SIZE, SPACE, TYPE } from "../tokens.ts";
import type { Rgb } from "../tokens.ts";
import { KIT_HIT, Widget } from "../widget.ts";
import type { Surface } from "../widget.ts";
import { LabelPill } from "./pill.ts";
import { measure, write } from "../type.ts";

export type TabItem = { id: string; icon?: IconId; label: string; shortLabel?: string; compactLabel?: string; color?: Rgb | `#${string}` };
export type TabsOptions = { tabs: readonly TabItem[]; selected: number; followFocus?: boolean; labelsAbove?: boolean; hideSelectedLabel?: boolean; quiet?: boolean; gap?: number };

function colorOf(color: TabItem["color"]): Rgb {
  if (typeof color !== "string") return color ?? GLASS.chosen;
  if (!/^#[\da-f]{6}$/i.test(color)) return GLASS.chosen;
  const rgb = Number.parseInt(color.slice(1), 16);
  return [(rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255];
}

class Tab extends Widget {
  readonly #glass = new Glass();
  readonly #rim: Scrim;
  readonly #underline: Scrim;
  readonly #icon: Sprite | null;
  readonly #label: LabelPill;
  readonly #shortLabel: Card | null;
  readonly #shortLabelText?: string;
  readonly #target = new Target();
  readonly color: Rgb;
  readonly #labelsAbove: boolean;
  readonly #quiet: boolean;
  readonly #hideSelectedLabel: boolean;
  #chosen = false;
  onFocusStyle: (() => void) | null = null;

  protected override describeContents() { return { name: this.#label.text, kind: "tab" as const, selected: this.#chosen }; }

  constructor(surface: Surface, id: string, group: string, item: TabItem, index: number, parent: Quad, options: TabsOptions) {
    super(surface, id, parent);
    this.group = group;
    this.#labelsAbove = options.labelsAbove ?? false;
    this.#quiet = options.quiet ?? false;
    this.#hideSelectedLabel = options.hideSelectedLabel ?? false;
    this.color = colorOf(item.color);
    const accent = item.color ? this.color : colorOf(COLOR.inkSoft);
    this.#rim = this.layer.add(new Scrim(...accent, 0.5), this.root);
    this.#rim.visible = false;
    this.layer.add(this.#glass, this.root);
    this.#icon = item.icon ? this.layer.sprite(this.kit.icon(item.icon), this.root) : null;
    this.#underline = this.layer.add(new Scrim(...accent), this.root);
    this.#underline.visible = false;
    this.#glass.shadow = this.#quiet ? 0.32 : 0.55;
    this.#glass.visible = !this.#quiet;
    this.#target.owner = surface.owner;
    this.layer.add(this.#target, this.root).is(KIT_HIT, index, 0, id);
    this.#label = new LabelPill(this.kit, surface.owner, `${id}:label`, this.root, item.label);
    const short = this.#shortLabelText = item.icon ? item.shortLabel : item.label;
    this.#shortLabel = short ? this.card("short", 1, 1, (g, w, h) => {
      const size = !item.icon && measure(g, short, TYPE.label) <= w - SPACE.sm ? TYPE.label : TYPE.min;
      const label = item.compactLabel && measure(g, short, size) > w ? item.compactLabel : short;
      write(g, label, w / 2, h / 2, { size, width: w, align: "center", color: "#FFFFFF" });
    }) : null;
    if (this.#shortLabel) {
      this.#shortLabel.hittable = false;
      this.#shortLabel.tint(...GLASS.jelly);
      this.#shortLabel.visible = !this.#quiet;
    }
  }

  choose(on: boolean) {
    this.#chosen = on;
    this.#showLabel();
    const inverted = on && !this.#quiet && !this.#icon;
    this.#rim.visible = on && !this.#quiet && !inverted;
    this.#underline.visible = on && !inverted;
    this.#glass.jelly = inverted;
    this.#glass.tint(...(inverted ? GLASS.chosen : GLASS.body));
    this.#shortLabel?.tint(...(inverted ? GLASS.body : GLASS.jelly));
    this.#glass.shadow = this.#quiet || inverted ? 0.32 : 0.55;
  }

  protected layout(w: number, h: number) {
    const r = Math.min(RADIUS.control, w / 3, h / 3);
    this.ringRadius = r;
    const rim = 1.5;
    this.#rim.place(-rim, -rim, w + 2 * rim, h + 2 * rim).radius = r + rim;
    this.#glass.place(0, 0, w, h).radius = r;
    const iconRoom = this.#shortLabel ? h - 14 : h;
    const icon = Math.min(44, w * 0.8, iconRoom * (this.#shortLabel ? 0.84 : 0.8));
    this.#icon?.place((w - icon) / 2, (iconRoom - icon) / 2 - (this.#shortLabel ? 0 : SPACE.xs / 2), icon, icon);
    if (this.#shortLabel) {
      const height = this.#icon ? 15 : h;
      this.resize(this.#shortLabel, w, height);
      this.#shortLabel.place(0, this.#icon ? h - 17 : 0, w, height);
    }
    const mark = Math.min(this.#quiet ? 34 : 2 * SPACE.sm, w * (this.#quiet ? 0.58 : 1 / 3));
    const thickness = this.#quiet ? 4 : 2;
    this.#underline.place((w - mark) / 2, h - (this.#shortLabel ? 1 : SPACE.xs) - thickness, mark, thickness).radius = thickness / 2;
    this.#target.place(0, 0, w, h);
    if (this.#labelsAbove && this.root.parent) {
      const rowWidth = this.root.parent.w;
      const edge = Math.min(rowWidth / 2, this.#label.width / 2 + SPACE.xs);
      const middle = Math.max(edge, Math.min(rowWidth - edge, this.root.x + w / 2));
      this.#label.placeAt(middle - this.root.x, -SIZE.labelPill - SPACE.sm);
    } else this.#label.placeAt(w / 2, h + SPACE.sm);
  }

  protected override lift(released = false) {
    if (!this.#quiet) super.lift(released);
  }

  protected override restyle() {
    this.#showLabel();
    this.onFocusStyle?.();
  }
  #showLabel() {
    const pointed = this.focused || this.hovered;
    if (this.#quiet) {
      this.#glass.visible = pointed;
      if (this.#shortLabel) this.#shortLabel.visible = pointed || this.#chosen;
    }
    this.#label.show(this.enabled && pointed && (!this.#hideSelectedLabel || !this.#chosen)
      && (!this.#shortLabel?.visible || this.#shortLabelText !== this.#label.text));
  }
}

export class Tabs extends Widget {
  readonly widgets: readonly Widget[];
  readonly #tabs: readonly Tab[];
  #selected: number;
  #columns = Infinity;
  readonly #gap: number;
  onChange: ((index: number) => void) | null = null;

  constructor(surface: Surface, id: string, options: TabsOptions, parent: Quad | null = null) {
    super(surface, id, parent, false);
    this.#gap = options.gap ?? SPACE.sm;
    this.#tabs = options.tabs.map((item, index) => new Tab(surface, `${id}:${item.id}`, id, item, index, this.root, options));
    this.widgets = this.#tabs;
    this.#selected = this.#index(options.selected);
    for (let index = 0; index < this.#tabs.length; index++) {
      const tab = this.#tabs[index];
      tab.onActivate = () => { this.selected = index; };
      tab.onFocusStyle = () => {
        const current = this.surface.focus.current;
        if (current === tab && options.followFocus && tab.focused) this.selected = index;
        else if (current?.group !== this.id) this.#rememberSelection();
      };
    }
    this.#tabs[this.#selected]?.choose(true);
    this.#rememberSelection();
  }

  get selected() {
    return this.#selected;
  }
  set selected(value: number) {
    const index = this.#index(value);
    if (index === this.#selected) return;
    this.#tabs[this.#selected]?.choose(false);
    this.#selected = index;
    this.#tabs[index]?.choose(true);
    this.#rememberSelection();
    this.onChange?.(index);
  }

  get selectedColor(): Rgb {
    return this.#tabs[this.#selected]?.color ?? GLASS.chosen;
  }

  override place(x: number, y: number, w: number, h: number) {
    return this.placeRows(x, y, w, h, Infinity);
  }

  /** Keeps chapters within reach on a narrow notebook. */
  placeRows(x: number, y: number, w: number, h: number, columns: number) {
    this.#columns = Math.max(1, columns);
    return super.place(x, y, w, h);
  }

  protected layout(w: number, h: number) {
    const count = this.#tabs.length;
    if (!count) return;
    const columns = Math.min(this.#columns, count);
    const rows = Math.ceil(count / columns);
    const gap = Math.min(this.#gap, w / (columns * 5));
    const width = (w - (columns - 1) * gap) / columns;
    const height = (h - (rows - 1) * gap) / rows;
    for (let i = 0; i < count; i++) {
      this.#tabs[i].place((i % columns) * (width + gap), Math.floor(i / columns) * (height + gap), width, height);
    }
  }

  #index(index: number) {
    return this.#tabs.length ? Math.max(0, Math.min(this.#tabs.length - 1, Math.trunc(index))) : -1;
  }

  #rememberSelection() {
    const tab = this.#tabs[this.#selected];
    const focus = this.surface.focus;
    const current = focus.current;
    if (!tab || current?.group === this.id) return;
    // Entering the group should return to the chosen tab, even after browsing another tab.
    focus.focus(tab);
    focus.focus(current);
  }
}
