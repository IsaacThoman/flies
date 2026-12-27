import {
  Button, Carousel, COLOR, CounterChip, Dialog, drawIcon, Gauge, Grid, Group, ICON_GROUPS,
  GLASS, IconBubble, Kit, ListRow, Panel, RADIUS, SIZE, SPACE, Scrim, StarRow, Stepper, Surface, Tabs, Tile,
  Toggle, Tooltip, Slider, instrumentFont, instrumentTheme, paintKeycap, roundedRect, slideIn,
} from "@fly/ui";
import type { AtlasImage, Box, ButtonOptions, IconId, KitPoint, TabItem, UiLayer, Widget } from "@fly/ui";
import type { Display } from "../display.ts";
import type { Gesture, Press } from "../input.ts";
import { TRAY_TOOLS } from "../tools/hands.ts";
import { rgb, tint } from "../why/ink.ts";
import { pageCanvas } from "./cards.ts";
import { trayGlyph } from "./shell/tray.ts";
import { STRINGS } from "./strings.ts";

const WORDS = STRINGS.gallery;
const TABS: readonly TabItem[] = [
  { id: "keys", label: WORDS.keys },
  { id: "buttons", label: WORDS.buttons },
  { id: "rows", label: WORDS.rows },
  { id: "grid", label: WORDS.grid },
  { id: "icons", label: WORDS.icons },
];
const FOODS = (Object.keys(STRINGS.food) as (keyof typeof STRINGS.food)[]).map((id) => ({
  id, icon: `food-${id}` as const, label: STRINGS.food[id],
}));
const PALETTE = [...FOODS.map(({ icon }) => icon), ...Object.values(ICON_GROUPS).flat().filter((id) => id.startsWith("piece-"))];
const ICONS = Object.values(ICON_GROUPS).flat();
const NEEDS = [
  ["need-hungry", COLOR.hunger, 0.72],
  ["need-thirsty", COLOR.thirst, 0.42],
  ["need-crop", COLOR.crop, 0.59],
  ["need-sleepy", COLOR.sleep, 0.83],
] as const;
const OWNER = "gallery";
const MODAL = "gallery-dialog";
const HEADER = SIZE.pill + SPACE.xl;
const SAMPLE_W = 360;
const SAMPLE_H = 258;
const GRID_RAIL = SIZE.target + 2 * SPACE.xs;

type Page = {
  root: Group;
  layout(w: number, h: number): void;
  enter?(): void;
  update?(dt: number): void;
};

export class Gallery {
  readonly #display: Display;
  readonly #canvas: HTMLCanvasElement;
  readonly #surface: Surface;
  readonly #rail: Scrim;
  readonly #tabs: Tabs;
  readonly #dialog: Dialog;
  readonly #tooltip: Tooltip;
  readonly #pages: (Page | undefined)[] = [];
  readonly #point: KitPoint = { type: "leave", x: 0, y: 0, dx: 0, dy: 0, tap: false, hit: null };
  readonly #box: Box = { x: 0, y: 0, w: 0, h: 0 };
  #pointerTarget = "";
  #tipTarget: Widget | null = null;
  #downX = 0;
  #downY = 0;
  #version = -1;
  #width = 0;
  #bodyHeight = 0;
  #iconCaptionY = 0;
  #page = 0;

  constructor(ui: UiLayer, display: Display, canvas: HTMLCanvasElement, pointing: boolean) {
    this.#display = display;
    this.#canvas = canvas;
    ui.legacy.visible = false;
    ui.hitsEnabled = pointing;
    const kit = new GalleryKit(ui, pageCanvas);
    this.#surface = new Surface(kit, OWNER);
    // The world can be as dark as the outline. Give focus a stable ground.
    this.#rail = ui.add(new Scrim(...GLASS.housing, 1), this.#surface.content);
    this.#rail.radius = RADIUS.panel;
    this.#tabs = new Tabs(this.#surface, "page", { tabs: TABS, selected: 0, followFocus: true, gap: SPACE.md });
    this.#tabs.onChange = (index) => this.#show(index);
    this.#tooltip = new Tooltip(this.#surface, "gallery");
    this.#dialog = new Dialog(kit, MODAL);
    this.#pages[0] = this.#keys(this.#newRoot());
    this.#surface.focusOn(this.#tabs.widgets[0]);
    this.#surface.showFocus(true);
  }

  get modalOpen() { return this.#dialog.isOpen; }

  input(presses: readonly Press[], gestures: readonly Gesture[] | undefined) {
    if (this.#version < 0) return;
    if (presses.length && this.#pointerTarget) {
      this.#pointerTarget = "";
      this.#point.type = "leave";
      this.#point.hit = null;
      this.#surface.point(this.#point);
    }
    for (const { button, repeat } of presses) {
      if (this.#dialog.isOpen) this.#dialog.press(button, repeat);
      else this.#surface.press(button, repeat);
    }
    if (gestures) for (const gesture of gestures) this.#gesture(gesture);
  }

  update(dt: number) {
    if (this.#display.version !== this.#version) this.#layout();
    this.#pages[this.#page]?.update?.(dt);
    this.#surface.update(dt);
    this.#dialog.update(dt);
    this.#updateTooltip();
    const focused = this.#dialog.isOpen ? this.#dialog.action : this.#surface.focus.current;
    const id = focused?.id ?? "";
    const data = this.#canvas.dataset;
    if (data.galleryFocus !== id) data.galleryFocus = id;
  }

  #gesture(g: Gesture) {
    if (g.type === "pinch" || g.type === "pinchEnd" || g.type === "hold") return;
    if (g.type === "down" && g.button !== 0) {
      if (g.button === 2) this.#dialog.close();
      return;
    }
    const p = this.#point;
    const { design, unit } = this.#display.frame;
    const modal = this.#dialog.isOpen;
    p.type = g.type;
    p.x = "x" in g ? g.x * design.width : 0;
    p.y = "y" in g ? g.y * design.height : 0;
    p.hit = "x" in g ? this.#surface.kit.layer.hitAt(p.x, p.y, 0, modal ? MODAL : OWNER)?.screen ?? null : null;
    p.tap = g.type === "up" && g.tap;
    p.dx = p.dy = 0;
    if (g.type === "down") {
      this.#downX = p.x;
      this.#downY = p.y;
    } else if (g.type === "drag" || g.type === "up") {
      p.dx = p.x - this.#downX;
      p.dy = p.y - this.#downY;
    } else if (g.type === "wheel") {
      p.dx = g.dx / unit;
      p.dy = g.dy / unit;
    }
    if (modal) {
      this.#dialog.point(p);
      return;
    }
    if (g.type === "hover" || g.type === "down" || g.type === "up" || g.type === "leave" || g.type === "cancel") {
      this.#pointerTarget = p.hit?.id ?? "";
    }
    this.#surface.point(p);
    if (g.type === "down") {
      const target = this.#surface.widgets.get(this.#pointerTarget);
      if (target?.focusable && this.#surface.focus.items.includes(target)) this.#surface.focusOn(target);
    }
  }

  #newRoot() {
    return this.#surface.kit.layer.add(new Group(), this.#surface.content);
  }

  #show(index: number) {
    this.#pages[this.#page]!.root.visible = false;
    this.#page = index;
    this.#pointerTarget = "";
    let page = this.#pages[index];
    if (!page) {
      const root = this.#newRoot().place(0, HEADER, this.#width, this.#bodyHeight);
      const build = [this.#keys, this.#buttons, this.#rows, this.#grid, this.#icons][index];
      this.#pages[index] = page = build.call(this, root);
    }
    page.root.visible = true;
    page.layout(this.#width, this.#bodyHeight);
    slideIn(page.root, 0, SPACE.md);
    page.enter?.();
    this.#canvas.dataset.galleryPage = TABS[index].id;
  }

  #layout() {
    const { design: { width, height }, safe } = this.#display.frame;
    const landscape = width >= height;
    const top = Math.max(safe.top, landscape ? height * 0.05 : 0);
    const bottom = Math.max(safe.bottom, landscape ? height * 0.05 : 0);
    const left = Math.max(safe.left, landscape ? width * 0.05 : 0);
    const right = Math.max(safe.right, landscape ? width * 0.05 : 0);
    const availableW = Math.max(1, width - left - right);
    const availableH = Math.max(1, height - top - bottom);
    // The stacked layout needs room for the controls above their examples.
    const minHeight = availableW < availableH * 1.65 ? 540 : 432;
    const scale = Math.min(1, availableW / 380, availableH / minHeight);
    const w = this.#width = Math.min(920, availableW / scale - 2 * SPACE.sm);
    const h = availableH / scale - 2 * SPACE.md;
    this.#bodyHeight = h - HEADER;
    const x = left + (availableW - w * scale) / 2;
    const y = top + SPACE.md * scale;
    this.#surface.root.place(x, y, w, h).scale = scale;
    // Leave the lifted tab's outline clear of the screen edge, even in portrait.
    const tabW = Math.min(w - SPACE.sm, 528);
    this.#rail.place((w - tabW) / 2 - 10, -SPACE.sm, tabW + 20, HEADER);
    this.#tabs.place((w - tabW) / 2, SPACE.xs, tabW, SIZE.pill);
    for (const page of this.#pages) {
      if (!page) continue;
      page.root.place(0, HEADER, w, this.#bodyHeight);
      page.layout(w, this.#bodyHeight);
    }
    this.#dialog.layout(width, height, safe);
    this.#tipTarget = null;
    this.#tooltip.hide();
    this.#version = this.#display.version;
    this.#canvas.dataset.galleryPage = TABS[this.#page].id;
    this.#canvas.dataset.gallery = "ready";
  }

  #updateTooltip() {
    const focus = this.#surface.showingFocus ? this.#surface.focus.current : null;
    const pointed = this.#surface.widgets.get(this.#pointerTarget);
    const target = this.#dialog.isOpen ? null : (pointed ?? focus);
    if (this.#tipTarget === target) return;
    const id = target?.id ?? "";
    const value = id === "sample-help" ? WORDS.tooltip : id.startsWith("icon:") ? id.slice(5) : "";
    if (!target || !value) {
      if (this.#tipTarget) this.#tooltip.hide();
      this.#tipTarget = null;
      return;
    }
    this.#tipTarget = target;
    if (id.startsWith("icon:")) {
      // A shared caption below the icon grid stays readable while the pages slide.
      const label = this.#tooltip.label;
      label.text = value;
      label.maxWidth = this.#width - 2 * SPACE.lg;
      label.placeAt(this.#width / 2, this.#iconCaptionY).show(true);
    } else this.#tooltip.showFor(target.drawnBounds(this.#box), value);
  }

  #keys(root: Group): Page {
    const kit = this.#surface.kit;
    const samples = [false, true].map((night) => {
      const theme = instrumentTheme(night);
      const name = night ? "night" : "day";
      const group = kit.layer.add(new Group(), root);
      const card = kit.layer.card(`gallery:keys:${name}`, SAMPLE_W, SAMPLE_H, (g) => paintSamples(g, night), group);
      card.hittable = false;
      for (const [i, state] of KEY_STATES.entries()) {
        const icon = kit.layer.sprite(trayGlyph(kit, i), group);
        icon.silhouette = true;
        tint(icon, rgb(state.selected ? theme.cap : theme.ink));
        const size = 28 * state.scale;
        icon.place(state.cx - size / 2, state.cy - size / 2, size, size);
      }
      return group;
    });
    return {
      root,
      layout(w, h) {
        const across = Math.min(w / (2 * SAMPLE_W + SPACE.lg), h / SAMPLE_H);
        const stacked = Math.min(w / SAMPLE_W, h / (2 * SAMPLE_H + SPACE.lg));
        const scale = Math.min(1, Math.max(across, stacked));
        const dx = across >= stacked ? SAMPLE_W + SPACE.lg : 0;
        const dy = across >= stacked ? 0 : SAMPLE_H + SPACE.lg;
        const x = (w - (SAMPLE_W + dx) * scale) / 2;
        const y = (h - (SAMPLE_H + dy) * scale) / 2;
        samples[0].place(x, y, SAMPLE_W, SAMPLE_H).scale = scale;
        samples[1].place(x + dx * scale, y + dy * scale, SAMPLE_W, SAMPLE_H).scale = scale;
      },
    };
  }

  #buttons(root: Group): Page {
    const surface = this.#surface;
    const options: readonly ButtonOptions[] = [
      { label: WORDS.show, icon: "check", primary: true }, { label: WORDS.clear }, { icon: "chevron-right" },
    ];
    const buttons = options.map((option, i) => new Button(surface, `sample-button:${i}`, option, root));
    const widths = options.map((option) => option.label ? Button.widthFor(surface.kit, option) - SPACE.sm : SIZE.pill);
    const bubbles = [
      new IconBubble(surface, "sample-bubble:water", { icon: "food-water" }, root),
      new IconBubble(surface, "sample-bubble:sparkle", { icon: "sparkle" }, root),
      new IconBubble(surface, "sample-help", { icon: "settings-about" }, root),
    ];
    const tiles = [
      new Tile(surface, "sample-home:places", { icon: "home-places", label: STRINGS.home.places }, root),
      new Tile(surface, "sample-home:visit", { icon: "home-visit", label: STRINGS.home.visit }, root),
      new Tile(surface, "sample-home:watch", { icon: "home-watch", label: STRINGS.home.watch }, root),
    ];
    const chip = new CounterChip(surface, "sample-count", { icon: "check", text: "2/3" }, root);
    const stars = new StarRow(surface, "sample-stars", { score: 2 }, root);
    const showScore = (score: number) => {
      chip.text = `${score}/3`;
      stars.show(score);
    };
    buttons[0].onActivate = () => showScore(2);
    buttons[1].onActivate = () => showScore(0);
    buttons[2].onActivate = () => this.#dialog.open({ text: WORDS.dialogText });
    for (const tile of tiles) tile.onActivate = () => this.#dialog.open({ icon: tile.icon, text: tile.label.text });
    stars.show();
    return {
      root,
      layout(w, h) {
        const wide = w >= 570;
        const buttonW = totalWidth(widths, SPACE.md);
        const bubbleW = 3 * SIZE.bubble + 2 * SPACE.lg;
        const top = Math.max(0, (h - (wide ? 284 : 378)) / 2);
        const start = wide ? (w - buttonW - bubbleW - 2 * SPACE.xxl) / 2 : (w - buttonW) / 2;
        placeRow(buttons, widths, start, top + 10, SIZE.pill, SPACE.md);
        const bx = wide ? start + buttonW + 2 * SPACE.xxl : (w - bubbleW) / 2;
        placeRow(bubbles, [SIZE.bubble, SIZE.bubble, SIZE.bubble], bx, top + (wide ? 0 : 74), SIZE.bubble, SPACE.lg);
        const side = Math.min(100, (w - 2 * SPACE.lg) / 3);
        const ty = top + (wide ? 100 : 184);
        placeRow(tiles, [side, side, side], (w - 3 * side - 2 * SPACE.lg) / 2, ty, side, SPACE.lg);
        const scoreY = ty + side + SPACE.sm + SIZE.labelPill + SPACE.xl;
        chip.place(w / 2 - 102, scoreY, 86, SIZE.labelPill);
        stars.place(w / 2, scoreY, 102, SIZE.labelPill);
      },
    };
  }

  #rows(root: Group): Page {
    const panel = new Panel(this.#surface, "rows-panel", { title: WORDS.controls }, root);
    const rows = [
      new ListRow(this.#surface, "row-value", {
        label: STRINGS.home.places, icon: "home-places", value: STRINGS.places.home,
      }, panel.root),
      new ListRow(this.#surface, "row-chevron", { label: STRINGS.home.settings, icon: "home-settings", chevron: true }, panel.root),
      new Toggle(this.#surface, "row-toggle", { label: WORDS.hints, value: true }, panel.root),
      new Stepper(this.#surface, "row-stepper", {
        label: STRINGS.settings.screensaver, choices: [STRINGS.framing.close, STRINGS.framing.whole], index: 1,
      }, panel.root),
      new Slider(this.#surface, "row-slider", { label: STRINGS.settings.display, min: 0, max: 1, step: 0.05, value: 0.65 }, panel.root),
    ];
    for (const row of rows) row.ringInset = 5;
    const gauges = NEEDS.map(([icon, color, value]) => new Gauge(this.#surface, icon, { icon, color, value }, root));
    let next = 3;
    let high = true;
    return {
      root,
      layout(w, h) {
        const wide = w >= 590;
        const split = Math.min(wide ? 404 : 340, wide ? w * 0.59 : w);
        const rowWidth = split - 2 * SPACE.lg;
        const gap = wide ? 7 : SPACE.sm;
        const gaugeH = 38;
        const gaugeGap = SPACE.sm;
        const gaugeRows = wide ? 4 : 2;
        const bandH = gaugeRows * gaugeH + (gaugeRows - 1) * gaugeGap;
        const rowsArea = wide ? h : h - bandH - SPACE.xl;
        const heights = rows.map((row) => row.heightFor(rowWidth));
        const total = heights.reduce((sum, height) => sum + height, 0);
        const padding = panel.top + SPACE.lg + (rows.length - 1) * gap;
        const fit = Math.min(1, (rowsArea - padding) / total);
        const panelH = padding + total * fit;
        const px = wide ? Math.max(0, (w - 754) / 2) : (w - split) / 2;
        const py = wide ? (h - panelH) / 2 : Math.max(0, (h - panelH - bandH - SPACE.xl) / 2);
        panel.place(px, py, split, panelH);
        let y = panel.top;
        for (let i = 0; i < rows.length; i++) {
          const rowH = heights[i] * fit;
          rows[i].place(SPACE.lg, y, rowWidth, rowH);
          y += rowH + gap;
        }
        const gw = wide ? Math.min(280, w - split - px - SPACE.xxl) : (split - SPACE.lg) / 2;
        const gx = wide ? px + split + SPACE.xxl : (w - split) / 2;
        const gy = wide ? (h - bandH) / 2 : py + panelH + SPACE.xl;
        for (let i = 0; i < gauges.length; i++) {
          const col = wide ? 0 : i % 2;
          const row = wide ? i : Math.floor(i / 2);
          gauges[i].place(gx + col * (gw + SPACE.lg), gy + row * (gaugeH + gaugeGap), gw, gaugeH);
        }
      },
      update(dt) {
        next -= dt;
        if (next > 0) return;
        next += 3;
        high = !high;
        for (let i = 0; i < gauges.length; i++) gauges[i].value = high ? NEEDS[i][2] : 1 - NEEDS[i][2];
      },
    };
  }

  #makeGrid(root: Group, id: string, icons: readonly IconId[], rows: number) {
    return new Grid(this.#surface, id, {
      count: icons.length, columns: 5, rows, gap: SPACE.md, peek: false,
      cell: (index, parent) => {
        const icon = icons[index];
        return id === "icons"
          ? new CatalogCell(this.#surface, icon, parent)
          : new PaletteCell(this.#surface, `palette:${index}`, icon, parent);
      },
    }, root);
  }

  #grid(root: Group): Page {
    const grid = this.#makeGrid(root, "palette", PALETTE, 2);
    const carousel = new Carousel(this.#surface, "food-carousel", { items: FOODS, index: 3, visible: 2 }, root);
    return {
      root,
      layout(w, h) {
        const width = Math.min(624, w - 2 * GRID_RAIL);
        const gridH = Math.min(234, h - 118);
        const y = Math.max(0, (h - gridH - 118) / 2);
        grid.place((w - width) / 2, y, width, gridH);
        carousel.place((w - Math.min(360, w)) / 2, y + gridH + SPACE.lg, Math.min(360, w), SIZE.bubble);
      },
    };
  }

  #icons(root: Group): Page {
    const grid = this.#makeGrid(root, "icons", ICONS, 3);
    return {
      root,
      layout: (w, h) => {
        const width = Math.min(w - 2 * GRID_RAIL, 624);
        const caption = SIZE.labelPill + SPACE.md;
        const height = Math.min(310, h - caption);
        const y = (h - height - caption) / 2;
        grid.place((w - width) / 2, y, width, height);
        this.#iconCaptionY = HEADER + y + height + SPACE.md;
      },
    };
  }
}

/** This screen keeps the entire icon catalogue on the atlas at once. */
class GalleryKit extends Kit {
  readonly #icons = new Map<IconId, AtlasImage>();

  override icon(id: IconId) {
    let image = this.#icons.get(id);
    if (!image) {
      // Catalogue icons are shown at 41 units or less, even in the largest grid.
      image = this.layer.icon(`gallery:icon:${id}`, 44, 44, (g, w) => drawIcon(g, id, w));
      this.#icons.set(id, image);
    }
    return image;
  }
}

function gridCell(w: number, h: number) {
  const d = Math.min(72, w, h - SPACE.sm);
  return { dx: (w - d) / 2, dy: (h - d) / 2, d };
}

class PaletteCell extends Tile {
  constructor(surface: Surface, id: string, icon: IconId, parent: Group) {
    super(surface, id, { icon, label: "" }, parent);
    this.label.root.visible = false;
    this.ringInset = 4;
  }

  override place(x: number, y: number, w: number, h: number) {
    const { dx, dy, d } = gridCell(w, h);
    return super.place(x + dx, y + dy, d, d);
  }
}

class CatalogCell extends IconBubble {
  constructor(surface: Surface, icon: IconId, parent: Group) {
    super(surface, `icon:${icon}`, { icon }, parent);
    this.ringInset = 4;
  }

  override place(x: number, y: number, w: number, h: number) {
    const { dx, dy, d } = gridCell(w, h);
    return super.place(x + dx, y + dy, d, d);
  }
}

function totalWidth(widths: readonly number[], gap: number) {
  return widths.reduce((sum, w) => sum + w, gap * (widths.length - 1));
}

function placeRow(widgets: readonly Widget[], widths: readonly number[], x: number, y: number, h: number, gap: number) {
  for (let i = 0; i < widgets.length; i++) {
    widgets[i].place(x, y, widths[i], h);
    x += widths[i] + gap;
  }
}

// Two adjacent outlines need a little more room than the keys on the Tray.
const KEY_STATES = [
  { cx: 40,  cy: 88,   scale: 1,    shadow: 6,   selected: false, focused: false },
  { cx: 108, cy: 90,   scale: 0.97, shadow: 1.5, selected: false, focused: false },
  { cx: 176, cy: 89.5, scale: 1,    shadow: 3.5, selected: true,  focused: false },
  { cx: 244, cy: 84,   scale: 1.06, shadow: 6,   selected: false, focused: true },
  { cx: 318, cy: 84,   scale: 1.06, shadow: 6,   selected: true,  focused: true },
] as const;

function paintSamples(g: CanvasRenderingContext2D, night: boolean) {
  const t = instrumentTheme(night);
  const left = 20, right = SAMPLE_W - left;
  roundedRect(g, 0, 0, SAMPLE_W, SAMPLE_H, 16);
  g.fillStyle = t.housing;
  g.fill();
  g.textBaseline = "middle";
  g.textAlign = "left";
  g.fillStyle = t.ink;
  g.font = instrumentFont(28, 600);
  g.fillText(night ? WORDS.night : WORDS.day, left, 31);
  g.textAlign = "right";
  g.font = instrumentFont(14, 500, true);
  g.fillText(WORDS.scale, right, 24);
  g.fillRect(right - 64, 39, 64, 2);
  g.fillRect(right - 64, 35, 2, 6);
  g.fillRect(right - 2, 35, 2, 6);

  g.textAlign = "center";
  g.font = instrumentFont(14);
  for (const [i, { cx, cy, scale, shadow, focused, selected }] of KEY_STATES.entries()) {
    const w = 56 * scale, h = 44 * scale;
    const x = cx - w / 2, y = cy - h / 2;
    roundedRect(g, cx - 29, 65, 58, 48, 9);
    g.fillStyle = night ? "rgba(0,0,0,0.42)" : "rgba(0,0,0,0.12)";
    g.fill();
    g.fillRect(cx - 20, 65, 40, 1);
    roundedRect(g, x, y + shadow, w, h, 8);
    g.fillStyle = "rgba(0,0,0,0.18)";
    g.fill();
    paintKeycap(g, x, y, w, h, night, selected, focused);
    g.fillStyle = t.soft;
    g.fillText(WORDS.states[i], cx, 132);
  }
  g.fillStyle = t.soft;
  g.fillRect(left, 151, right - left, 1);

  const samples = [TRAY_TOOLS[2].name, WORDS.rate, WORDS.grooming];
  const colors = [t.input, t.between, t.output];
  for (let i = 0; i < samples.length; i++) {
    const y = 174 + 30 * i;
    g.textAlign = "left";
    g.fillStyle = colors[i];
    g.fillRect(left, y - 4.5, 32, 9);
    g.font = instrumentFont(18);
    g.fillText(WORDS.signals[i], left + 44, y);
    g.textAlign = "right";
    g.fillStyle = t.ink;
    g.font = i === 0 ? instrumentFont(22, 600) : i === 1 ? instrumentFont(20, 500, true) : instrumentFont(18);
    g.fillText(samples[i], right, y);
  }
}
