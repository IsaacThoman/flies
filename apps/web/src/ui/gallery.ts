import {
  BookSpread, Button, Carousel, CHAPTER_COLOR, COLOR, CounterChip, Dialog, drawIcon, Gauge, Grid, Group, ICON_GROUPS,
  IconBubble, Kit, ListRow, Panel, PrintDrop, SIZE, SPACE, StampEmblem, StarRow, Stepper, Surface, Tabs, Tile,
  Toast, Toggle, Tooltip, Slider, slideIn,
} from "@fly/ui";
import type { AtlasImage, BookEntry, Box, ButtonOptions, IconId, KitPoint, TabItem, ToastOptions, UiLayer, Widget } from "@fly/ui";
import type { Display } from "../display.ts";
import type { Gesture, Press } from "../input.ts";
import { pageCanvas } from "./cards.ts";
import { PRINT_H, PRINT_W, RARE_SCALE, RewardPrint } from "./rewards/print.ts";
import { STRINGS } from "./strings.ts";

const WORDS = STRINGS.gallery;
const TABS: readonly TabItem[] = [
  { id: "buttons", icon: "remote-click", label: WORDS.buttons },
  { id: "rows", icon: "settings-controls", label: WORDS.rows },
  { id: "grid", icon: "slot-build", label: WORDS.grid },
  { id: "book", icon: "home-notebook", label: STRINGS.home.notebook },
  { id: "rewards", icon: "star", label: WORDS.rewards },
  { id: "icons", icon: "pencil", label: WORDS.icons },
];
const CHAPTERS: TabItem[] = (["meals", "feet", "air", "resting", "places"] as const).map((id) => ({
  id, icon: `chapter-${id}`, label: STRINGS.chapters[id], color: CHAPTER_COLOR[id],
}));
const FOODS = (Object.keys(STRINGS.food) as (keyof typeof STRINGS.food)[]).map((id) => ({
  id, icon: `food-${id}` as const, label: STRINGS.food[id],
}));
const PALETTE = [...FOODS.map(({ icon }) => icon), ...Object.values(ICON_GROUPS).flat().filter((id) => id.startsWith("piece-"))];
const ICONS = Object.values(ICON_GROUPS).flat();
const WELCOME: ToastOptions = { icon: "clock-away", icons: ["need-hungry", "need-sleepy"] };
const NEEDS = [
  ["need-hungry", COLOR.hunger, 0.72],
  ["need-thirsty", COLOR.thirst, 0.42],
  ["need-crop", COLOR.crop, 0.59],
  ["need-sleepy", COLOR.sleep, 0.83],
] as const;
const OWNER = "gallery";
const MODAL = "gallery-dialog";
const HEADER = SIZE.pill + SPACE.sm + SIZE.labelPill + SPACE.lg;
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
    this.#tabs = new Tabs(this.#surface, "page", { tabs: TABS, selected: 0, followFocus: true });
    for (const tab of this.#tabs.widgets) tab.ringInset = 5;
    this.#tabs.onChange = (index) => this.#show(index);
    this.#tooltip = new Tooltip(this.#surface, "gallery");
    this.#dialog = new Dialog(kit, MODAL);
    this.#pages[0] = this.#buttons(this.#newRoot());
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
    if (g.type === "pinch" || g.type === "pinchEnd") return;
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
      const build = [this.#buttons, this.#rows, this.#grid, this.#book, this.#rewards, this.#icons][index];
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
    const tabW = Math.min(w - 2 * SPACE.xxl, 528);
    this.#tabs.place((w - tabW) / 2, 0, tabW, SIZE.pill);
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
      new Tile(surface, "sample-home:fly", { icon: "home-fly", label: STRINGS.home.fly }, root),
      new Tile(surface, "sample-home:book", { icon: "home-notebook", label: STRINGS.home.notebook }, root),
      new Tile(surface, "sample-home:album", { icon: "home-album", label: STRINGS.home.album }, root),
    ];
    const chip = new CounterChip(surface, "sample-count", { icon: "check", text: STRINGS.notebook.count(2, 3) }, root);
    const stars = new StarRow(surface, "sample-stars", { score: 2 }, root);
    const showScore = (score: number) => {
      chip.text = STRINGS.notebook.count(score, 3);
      stars.show(score);
    };
    buttons[0].onActivate = () => showScore(2);
    buttons[1].onActivate = () => showScore(0);
    buttons[2].onActivate = () => tiles[1].glow();
    for (const tile of tiles) tile.onActivate = () => tile.glow();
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
        label: STRINGS.home.notebook, icon: "home-notebook", value: STRINGS.chapters.weather,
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

  #book(root: Group): Page {
    const surface = this.#surface;
    const entries: BookEntry[] = [
      { id: "sugar", icon: "food-sugar", label: STRINGS.food.sugar, state: "photographed", stars: 3 },
      { id: "honey", icon: "food-honey", label: STRINGS.food.honey, state: "seen" },
      { id: "tasting", icon: "act-tasting", label: STRINGS.notebook.unseen, state: "unseen" },
      { id: "berry", icon: "food-berry", label: STRINGS.food.berry, state: "seen" },
      { id: "coffee", icon: "food-coffee", label: STRINGS.food.coffee, state: "photographed", stars: 2 },
      { id: "banana", icon: "food-banana", label: STRINGS.food.banana, state: "seen" },
    ];
    const spread = entries.concat([
      { id: "jam", icon: "food-jam", label: STRINGS.food.jam, state: "seen" },
      { id: "water", icon: "food-water", label: STRINGS.food.water, state: "photographed", stars: 1 },
      { id: "laced", icon: "food-laced", label: STRINGS.food.laced, state: "seen" },
      { id: "feeding", icon: "act-feeding", label: STRINGS.notebook.unseen, state: "unseen" },
      { id: "scent", icon: "food-scent-drops", label: STRINGS.food["scent-drops"], state: "seen" },
      { id: "clear", icon: "food-clear", label: STRINGS.notebook.unseen, state: "unseen" },
    ]);
    const narrowCount = STRINGS.notebook.count(5, 6);
    const wideCount = STRINGS.notebook.count(9, 12);
    const book = new BookSpread(surface, "notebook", { chapters: CHAPTERS, count: narrowCount, entries }, root);
    for (const tab of book.tabs.widgets) tab.ringInset = 5;
    const stamps = [
      new StampEmblem(surface, "stamp-earned", { icon: "stamp-first", earned: true }, root),
      new StampEmblem(surface, "stamp-locked", { icon: "stamp-chapter" }, root),
    ];
    stamps[0].onActivate = () => stamps[0].land();
    let next = 2.5;
    return {
      root,
      layout(w, h) {
        const wide = w >= 628;
        const d = wide ? 56 : 60;
        if (wide) {
          const rail = d + SPACE.xxl;
          const bookW = Math.min(696, w - rail);
          const bookH = Math.min(328, h);
          const x = (w - bookW - rail) / 2;
          book.place(x, (h - bookH) / 2, bookW, bookH);
          if (book.count !== wideCount) book.setEntries(spread, wideCount);
          const sx = x + bookW + SPACE.xxl;
          stamps[0].place(sx, h / 2 - d - SPACE.md, d, d);
          stamps[1].place(sx, h / 2 + SPACE.md, d, d);
        } else {
          // The earned stamp approaches from above at 1.7 times its resting size.
          const landingRoom = 72;
          const bookH = Math.min(448, h - d - landingRoom);
          const bookW = Math.min(508, w);
          const y = (h - bookH - d - landingRoom) / 2;
          book.place((w - bookW) / 2, y, bookW, bookH);
          if (book.count !== narrowCount) book.setEntries(entries, narrowCount);
          placeRow(stamps, [d, d], (w - 2 * d - SPACE.xxl) / 2, y + bookH + landingRoom, d, SPACE.xxl);
        }
      },
      update(dt) {
        next -= dt;
        if (next <= 0) {
          next += 3.5;
          stamps[0].land();
        }
      },
    };
  }

  #rewards(root: Group): Page {
    const surface = this.#surface;
    const kit = surface.kit;
    const actions = [
      ["reward-dialog", { icon: "home-notebook", label: WORDS.dialog }],
      ["reward-toast", { icon: "clock-away", label: WORDS.toast }],
      ["reward-print", { icon: "home-album", label: WORDS.print }],
      ["reward-day", { icon: "stamp-today", label: WORDS.dayPrint }],
      ["reward-rare", { icon: "star", label: WORDS.rarePrint }],
    ] as const;
    const buttons = actions.map(([id, option]) => new Button(surface, id, option, root));
    const widths = actions.map(([, option]) => Button.widthFor(kit, option));
    const rowWidth = totalWidth(widths, SPACE.lg);
    const effects = kit.layer.add(new Group(), root);
    effects.clipChildren = true;
    const toast = new Toast(kit, OWNER, effects);
    // PrintDrop brings its own reusable Sparkle burst at the point of landing.
    const print = new PrintDrop(kit, OWNER, {}, effects);
    const sample = new RewardPrint(kit, effects, "gallery:reward");
    let effectW = 0;
    let effectH = 0;
    const playSample = (rare: boolean) => {
      const x = (effectW - PRINT_W) / 2;
      const y = (effectH - PRINT_H) / 2;
      const fit = Math.min(1, effectW / ((PRINT_W + 26) * RARE_SCALE), effectH / ((PRINT_H + 26) * RARE_SCALE));
      sample.size = fit * (rare ? RARE_SCALE : 1);
      if (rare) sample.play(WORDS.printCaption, "act-flying", null, null, null, 0,
        { x: effectW * 0.24, y: effectH * 0.65 }, x, y, { rare: true });
      else sample.play(STRINGS.food.honey, "food-honey", null, "stamp-today", null, 0,
        { x: effectW * 0.24, y: effectH * 0.65 }, x, y, { day: ["piece-leaf", "slot-feather", "food-honey"] });
      sample.aim({ x: effectW * 0.84, y: effectH * 0.28 }, 0);
    };
    buttons[3].onActivate = () => playSample(false);
    buttons[4].onActivate = () => playSample(true);
    buttons[0].onActivate = () => {
      this.#pointerTarget = "";
      this.#dialog.open({ text: WORDS.dialogText, icon: "home-notebook" });
    };
    buttons[1].onActivate = () => toast.show(WELCOME);
    buttons[2].onActivate = () => {
      sample.stop();
      print.drop({ icon: "act-flying", color: COLOR.aqua, caption: WORDS.printCaption });
    };
    return {
      root,
      layout(w, h) {
        const wide = w >= rowWidth;
        const top = wide ? 20 : SPACE.md;
        const height = SIZE.pill;
        const buttonW = Math.max(...widths);
        const columns = wide ? buttons.length : Math.max(1, Math.min(3, Math.floor((w + SPACE.sm) / (buttonW + SPACE.sm))));
        const bandH = Math.ceil(buttons.length / columns) * (height + SPACE.md) - SPACE.md;
        if (wide) placeRow(buttons, widths, (w - rowWidth) / 2, top, height, SPACE.lg);
        else for (let i = 0; i < buttons.length; i++) {
          const count = Math.min(columns, buttons.length - Math.floor(i / columns) * columns);
          const width = count * buttonW + (count - 1) * SPACE.sm;
          buttons[i].place((w - width) / 2 + i % columns * (buttonW + SPACE.sm), top + Math.floor(i / columns) * (height + SPACE.md), buttonW, height);
        }
        const ew = Math.min(w, 440);
        const y = top + bandH + SPACE.lg;
        const eh = Math.max(1, Math.min(260, h - y));
        effectW = ew;
        effectH = eh;
        sample.stop();
        effects.place((w - ew) / 2, y, ew, eh);
        const toastTop = eh - SPACE.xl - print.root.h / 2 - height / 2 - SPACE.lg;
        toast.layout(ew, eh, { left: 0, right: ew / 2, top: toastTop, bottom: 0 });
        print.layout(ew, eh, { left: 0, right: SPACE.sm, top: 0, bottom: 0 });
      },
      enter: () => toast.show(WELCOME),
      update(dt) {
        toast.update(dt);
        print.update(dt);
        sample.update(dt);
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
    this.onActivate = () => this.glow();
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
