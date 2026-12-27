import type { AtlasImage } from "../../cards/atlas.ts";
import { Spring } from "../../cards/motion.ts";
import { FocusRing, Glass, Group, Scrim, Target } from "../../cards/quad.ts";
import type { Card, Quad, Sprite } from "../../cards/quad.ts";
import type { IconId } from "../../icons/index.ts";
import { uiPreferences } from "../../preferences.ts";
import { COLOR, GLASS, MOTION, RADIUS, SIZE, SPACE, TYPE } from "../tokens.ts";
import type { Rgb } from "../tokens.ts";
import { write } from "../type.ts";
import { KIT_HIT, Widget } from "../widget.ts";
import type { Surface } from "../widget.ts";
import { Grid } from "./grid.ts";
import { LabelPill } from "./pill.ts";
import { Tabs } from "./tabs.ts";
import type { TabItem } from "./tabs.ts";

export type BookEntry = {
  id: string;
  icon: IconId;
  state: "unseen" | "seen" | "photographed";
  stars?: number;
  label: string;
  metadata?: string;
  accessName?: string;
  description?: string;
  /** An atlas picture from the notebook. Entries can show their icon while it loads. */
  photo?: AtlasImage;
};

export class EntryCell extends Widget {
  readonly #frame = new Glass();
  readonly #mat = new Scrim(1, 1, 1, 0.2);
  readonly #badge = new Scrim(0.21, 0.38, 0.54, 0.8);
  readonly #mark: Sprite;
  readonly #picture: Sprite;
  readonly #stars: readonly Sprite[];
  readonly #caption: Card;
  readonly #unseenWord: Sprite | null;
  readonly #paperShadow: Scrim | null;
  readonly #paperMount: Scrim | null;
  readonly #mounted: boolean;
  readonly #ring: FocusRing | null;

  override get drawsFocus() { return this.#mounted; }
  readonly #target = new Target();
  #entry: BookEntry;
  #starCount = 0;

  constructor(surface: Surface, id: string, entry: BookEntry, parent: Quad | null = null, index = 0, color = GLASS.chosen, mountOnPaper = false, unseenWord?: AtlasImage) {
    super(surface, id, parent);
    this.#entry = entry;
    this.#mounted = mountOnPaper;
    this.#paperShadow = mountOnPaper ? this.layer.add(new Scrim(0.19, 0.16, 0.12, 0.18), this.root) : null;
    this.#paperMount = mountOnPaper ? this.layer.add(new Scrim(1, 0.998, 0.97), this.root) : null;
    if (this.#paperShadow) this.#paperShadow.feather = 5;
    this.#frame.visible = !mountOnPaper;
    this.#frame.shadow = 0.42;
    this.layer.add(this.#frame, this.root);
    this.layer.add(this.#mat, this.root);
    this.#picture = this.layer.sprite(this.kit.icon(entry.icon), this.root);
    this.layer.add(this.#badge, this.root);
    this.#mark = this.layer.sprite(this.kit.icon("check"), this.root);
    this.#stars = Array.from({ length: 3 }, () => this.layer.sprite(this.kit.icon("star"), this.root));
    this.#caption = this.card("caption", 1, 1, (g, w, h) => {
      const { label, metadata } = this.#entry;
      write(g, label, w / 2, metadata ? 9 : h / 2, { size: TYPE.min, align: "center", width: w });
      if (metadata) write(g, metadata, w / 2, 26, { size: TYPE.min, align: "center", width: w, ink: "soft", weight: 400 });
    });
    this.#unseenWord = unseenWord ? this.layer.sprite(unseenWord, this.root) : null;
    this.#caption.hittable = false;
    this.#caption.opacity = 0;
    this.#caption.motion().opacity.tune(MOTION.fade);
    this.#ring = mountOnPaper ? this.layer.add(new FocusRing(), this.root) : null;
    this.#target.owner = surface.owner;
    this.layer.add(this.#target, this.root).is(KIT_HIT, index, 0, id);
    this.setEntry(entry, color);
  }

  setEntry(entry: BookEntry, color: Rgb = GLASS.chosen) {
    if (entry.label !== this.#entry.label || entry.metadata !== this.#entry.metadata) this.#caption.invalidate();
    this.#entry = entry;
    const unseen = entry.state === "unseen";
    const photo = entry.state === "photographed";
    if (this.#paperShadow) this.#paperShadow.visible = !unseen;
    if (this.#paperMount) this.#paperMount.visible = !unseen;
    this.#mat.visible = this.#mounted ? !unseen : photo;
    this.#mat.tint(...color);
    this.#badge.visible = this.#mark.visible = photo && !this.#mounted;
    this.#picture.image = (!unseen && entry.photo) || this.kit.icon(entry.icon);
    this.#picture.silhouette = unseen && this.#mounted;
    this.#picture.rotation = entry.photo && this.#mounted ? -0.028 : 0;
    if (this.#picture.silhouette) {
      this.#picture.tint(0.32 + color[0] * 0.12, 0.30 + color[1] * 0.12, 0.29 + color[2] * 0.12);
      this.#picture.opacity = 0.66;
    } else {
      this.#picture.tint(unseen ? 0.035 : 1, unseen ? 0.07 : 1, unseen ? 0.13 : 1);
      this.#picture.opacity = unseen ? 0.36 : 1;
    }
    this.#starCount = photo ? Math.max(1, Math.min(3, Math.trunc(entry.stars ?? 1))) : 0;
    for (let i = 0; i < this.#stars.length; i++) this.#stars[i].visible = i < this.#starCount;
    if (this.#unseenWord) this.#unseenWord.visible = unseen;
    this.#caption.visible = (!photo || !!entry.metadata) && !(this.#unseenWord && unseen);
    this.restyle();
    if (this.root.w > 0) this.layout(this.root.w, this.root.h);
  }

  protected override describeContents() {
    const entry = this.#entry;
    const unseen = entry.state === "unseen";
    return {
      name: entry.accessName ?? entry.label,
      description: entry.description ?? (unseen ? undefined : [
        entry.state === "seen" ? "Seen" : `Photographed, ${this.#starCount} of 3 stars`,
        entry.metadata,
      ].filter(Boolean).join(". ")),
    };
  }

  protected layout(w: number, h: number) {
    const labelHeight = this.#mounted || this.#entry.metadata ? 35 : Math.min(22, h / 3);
    const tileH = Math.max(1, h - labelHeight);
    const tileW = this.#mounted ? Math.min(w - 6, 1.7 * tileH) : Math.min(w, 1.4 * tileH);
    const x = (w - tileW) / 2;
    this.ringRadius = Math.min(RADIUS.control, tileW / 4, tileH / 4);
    this.#frame.place(x, 0, tileW, tileH).radius = this.ringRadius;
    if (this.#paperShadow) this.#paperShadow.place(x + 1, 3, tileW, tileH).radius = 4;
    if (this.#paperMount) this.#paperMount.place(x, 0, tileW, tileH).radius = 4;
    const inset = Math.min(SPACE.xs, tileW / 8, tileH / 8);
    this.#mat.place(x + inset, inset, tileW - 2 * inset, tileH - 2 * inset).radius = this.ringRadius / 2;
    const photo = this.#entry.state !== "unseen" && this.#entry.photo;
    const image = this.#picture.image;
    const scale = (photo ? 0.91 : this.#picture.silhouette ? 0.82 : this.#mounted ? 0.86 : 0.8) * Math.min(tileW / image.w, tileH / image.h);
    const pw = image.w * scale;
    const ph = image.h * scale;
    const settle = this.#picture.silhouette ? Math.min(8, (tileH - ph) / 3) : 0;
    this.#picture.place(x + (tileW - pw) / 2, (tileH - ph) / 2 + settle, pw, ph);
    const badge = Math.min(18, tileW / 4, tileH / 4);
    const badgeX = x + tileW - inset - badge;
    this.#badge.place(badgeX, inset, badge, badge).radius = badge / 2;
    this.#mark.place(badgeX, inset, badge, badge);
    if (this.#caption.visible) {
      const width = Math.max(1, this.#mounted ? Math.min(w, 124) : w);
      this.resize(this.#caption, width, labelHeight);
      this.#caption.place((w - width) / 2, tileH, width, labelHeight);
    }
    if (this.#unseenWord) {
      const { w: width, h: height } = this.#unseenWord.image;
      this.#unseenWord.place((w - width) / 2, tileH + (labelHeight - height) / 2 - 6, width, height);
    }
    const star = Math.min(this.#mounted ? TYPE.min : TYPE.body, labelHeight, w / 4);
    for (let i = 0; i < this.#starCount; i++) {
      const y = this.#entry.metadata ? tileH - star - 3 : tileH + (labelHeight - star) / 2;
      this.#stars[i].place((w - this.#starCount * star) / 2 + i * star, y, star, star);
    }
    this.#target.place(0, 0, w, h);
    this.#ring?.focus(0, 0, w, h, this.ringRadius, true);
  }

  protected override restyle() {
    if (this.#ring) this.#ring.visible = this.focused;
    const show = !!this.#entry.metadata || this.#entry.state === "unseen" || this.focused || this.hovered;
    this.#caption.motion().opacity.to(show ? 1 : 0);
  }
}

export type BookSpreadOptions = {
  chapters: readonly TabItem[];
  /** Print the chapter name on the paper, leaving the full rail for tabs. */
  paperHeading?: boolean;
  firstHeading?: string;
  unseenLabel?: string;
  columns?: number;
  count: string;
  entries: readonly BookEntry[];
};

function paintPage(g: CanvasRenderingContext2D, w: number, h: number, edge: -1 | 0 | 1, firstRule: number, rowStride: number, rows: number, bound: boolean) {
  const r = Math.min(RADIUS.control, w / 4, h / 4);
  g.beginPath();
  if (!bound || edge === 0) g.roundRect(0, 0, w, h, [edge > 0 ? 2 : r, edge < 0 ? 2 : r, edge < 0 ? 2 : r, edge > 0 ? 2 : r]);
  else {
    // Each sheet bows a little into the seam where the binding holds it.
    const x = (u: number) => edge < 0 ? u : w - u;
    const bend = Math.min(7, h / 20);
    g.moveTo(x(0), r);
    g.quadraticCurveTo(x(0), 0, x(r), 0.5);
    g.bezierCurveTo(x(w * 0.48), -1, x(w * 0.78), 0, x(w), bend);
    g.lineTo(x(w), h - bend);
    g.bezierCurveTo(x(w * 0.77), h, x(w * 0.45), h, x(r), h - 0.5);
    g.quadraticCurveTo(x(0), h, x(0), h - r);
    g.closePath();
  }
  g.clip();
  const paper = g.createLinearGradient(0, 0, 0, h);
  paper.addColorStop(0, "#fffdf6");
  paper.addColorStop(1, "#fbf5e7");
  g.fillStyle = paper;
  g.fillRect(0, 0, w, h);
  if (edge !== 0) {
    const outer = edge < 0 ? 0 : w - 5;
    g.fillStyle = "rgba(149, 123, 91, 0.15)";
    g.fillRect(outer + 1, 1, 1, h - 2);
    g.fillRect(outer + 4, 1, 1, h - 2);
    g.fillStyle = "rgba(255, 255, 255, 0.82)";
    g.fillRect(outer + 2, 1, 1, h - 2);
  }
  g.strokeStyle = COLOR.hairline;
  g.lineWidth = 0.75;
  g.beginPath();
  for (let row = 0; row < rows - 1; row++) {
    const y = firstRule + row * rowStride;
    g.moveTo(SPACE.md, y + 0.5);
    g.lineTo(w - SPACE.md, y + 0.5);
  }
  g.stroke();
  if (edge !== 0) {
    const x = edge < 0 ? w : 0;
    const shadow = g.createLinearGradient(x, 0, x + edge * SPACE.xl, 0);
    shadow.addColorStop(0, "rgba(66, 50, 39, 0.22)");
    shadow.addColorStop(0.36, "rgba(66, 50, 39, 0.07)");
    shadow.addColorStop(1, "rgba(66, 50, 39, 0)");
    g.fillStyle = shadow;
    g.fillRect(edge < 0 ? w - SPACE.xl : 0, 0, SPACE.xl, h);
  }
}

export class BookSpread extends Widget {
  readonly tabs: Tabs;
  readonly #backing = new Glass();
  readonly #binding: Scrim | null;
  readonly #turningPaper: Group | null;
  readonly #fold: Sprite | null;
  readonly #foldShadow: Scrim | null;
  readonly #turn = new Spring(1, MOTION.settle.response, MOTION.settle.damping);
  #turnDirection = 1;
  #page = 0;
  readonly #left: Card;
  readonly #right: Card;
  readonly #entriesLayer = new Group();
  readonly #count: LabelPill;
  readonly #heading: Card | null;
  readonly #unseen: Card | null;
  readonly #wideColumns: number;
  readonly #chapters: readonly TabItem[];
  /** Contents of a spread whose pages are supplied by the screen. */
  readonly paper = new Group();
  #entries: readonly BookEntry[];
  #grid: Grid;
  #wide: boolean;
  #rows = 2;
  #columns = 2;
  #tabsAtFoot = false;
  onEntry: ((index: number) => void) | null = null;
  onChapter: ((index: number) => void) | null = null;
  onPage: ((page: number) => void) | null = null;

  constructor(surface: Surface, id: string, options: BookSpreadOptions, parent: Quad | null = null) {
    super(surface, id, parent, false);
    this.#entries = options.entries;
    this.#chapters = options.chapters;
    this.#wideColumns = options.columns ?? 6;
    this.#wide = this.layer.width >= 540;
    this.#rows = this.#wide ? 2 : 3;
    this.#columns = this.#wide ? this.#wideColumns : 2;
    this.#backing.radius = RADIUS.panel;
    if (options.paperHeading) this.#backing.shadow = 0.5;
    this.layer.add(this.#backing, this.root);
    this.#binding = options.paperHeading ? this.layer.add(new Scrim(0.53, 0.65, 0.69, 0.42), this.root) : null;
    if (this.#binding) {
      this.#binding.radius = RADIUS.control;
      this.#binding.feather = 2;
    }
    this.#left = this.card("left", 1, 1, (g, w, h) => this.#paintPaper(g, w, h, this.#wide ? -1 : 0));
    this.#right = this.card("right", 1, 1, (g, w, h) => this.#paintPaper(g, w, h, 1));
    this.#left.hittable = this.#right.hittable = false;
    this.layer.add(this.#entriesLayer, this.root);
    this.#turningPaper = options.paperHeading ? this.layer.add(new Group(), this.root) : null;
    this.#fold = this.#turningPaper ? this.layer.sprite(this.#left.image, this.#turningPaper) : null;
    this.#foldShadow = this.#turningPaper ? this.layer.add(new Scrim(0.24, 0.18, 0.14, 0.18), this.#turningPaper) : null;
    if (this.#turningPaper) {
      this.#turningPaper.clipChildren = true;
      this.#turningPaper.visible = false;
    }
    if (this.#foldShadow) this.#foldShadow.feather = 9;
    this.layer.add(this.paper, this.root);
    this.tabs = new Tabs(surface, `${id}:chapters`, { tabs: options.chapters, gap: options.paperHeading ? SPACE.xs / 4 : SPACE.sm, selected: 0, labelsAbove: options.paperHeading, hideSelectedLabel: options.paperHeading, quiet: options.paperHeading, followFocus: options.paperHeading }, this.root);
    this.#heading = options.paperHeading ? this.card("heading", 1, 1, (g, w, h) => {
      const chapter = this.#chapters[this.tabs.selected];
      write(g, (this.tabs.selected === 0 && options.firstHeading) || chapter.label, SPACE.lg, h / 2,
        { size: w < 310 ? TYPE.label : TYPE.emphasis, width: w - 2 * SPACE.lg });
    }) : null;
    if (this.#heading) this.#heading.hittable = false;
    this.#unseen = options.unseenLabel ? this.card("unseen-word", 74, 20, (g, w, h) => {
      g.strokeStyle = "rgba(138, 120, 91, 0.30)";
      g.beginPath();
      g.moveTo(1, h / 2);
      g.lineTo(13, h / 2);
      g.moveTo(w - 13, h / 2);
      g.lineTo(w - 1, h / 2);
      g.stroke();
      write(g, options.unseenLabel!, w / 2, h / 2, { size: TYPE.min, align: "center", ink: "soft", width: 46 });
    }) : null;
    if (this.#unseen) this.#unseen.visible = false;
    this.#count = new LabelPill(this.kit, surface.owner, `${id}:count`, this.root, options.count);
    this.#count.maxWidth = 104;
    this.#count.show(!this.#heading);
    if (this.#heading) this.#count.root.visible = false;
    this.#grid = this.#makeGrid();
    this.tabs.onChange = (index) => {
      this.#grid.turn(-this.#grid.page);
      this.#heading?.invalidate();
      if (this.onChapter) this.onChapter(index);
      else this.#updateEntries();
    };
  }

  get grid() {
    return this.#grid;
  }

  get count() {
    return this.#count.text;
  }
  set count(text: string) {
    if (text === this.#count.text) return;
    this.#count.text = text;
    if (!this.#heading && this.root.w > 0) this.#placeCount(this.root.w);
  }

  setEntries(entries: readonly BookEntry[], count?: string) {
    const wasPaged = this.#grid.pages > 1;
    const wasEmpty = this.#entries.length === 0;
    this.#entries = entries;
    this.#grid.setCount(entries.length);
    this.#page = this.#grid.page;
    this.#updateEntries();
    if (count !== undefined) this.count = count;
    if (this.root.w > 0 && (wasPaged !== (this.#grid.pages > 1) || wasEmpty !== (entries.length === 0))) {
      this.layout(this.root.w, this.root.h);
    }
  }

  protected layout(w: number, h: number) {
    const wide = w >= (this.#heading ? 490 : 540);
    const columnsOnPaper = wide && (!this.#heading || w >= 585 || h < 320) ? this.#wideColumns : 2;
    const rows = this.#heading && h < 320 ? 1 : wide ? 2 : 3;
    const foot = !!this.#heading && !wide && h >= 360;
    let focused = -1;
    if (wide !== this.#wide || rows !== this.#rows || columnsOnPaper !== this.#columns || foot !== this.#tabsAtFoot) {
      const current = this.surface.focus.current;
      if (current) focused = this.#grid.cells.indexOf(current);
      this.#grid.dispose();
      this.#wide = wide;
      this.#rows = rows;
      this.#columns = columnsOnPaper;
      this.#tabsAtFoot = foot;
      this.#left.invalidate();
      this.#grid = this.#makeGrid();
    }
    const compact = !!this.#heading && h < 245;
    const inset = compact ? SPACE.sm : SPACE.md;
    const tabsWidth = Math.max(1, w - 2 * inset - (this.#heading ? 0 : this.#count.maxWidth + SPACE.sm));
    const gap = this.#heading ? SPACE.xs / 4 : SPACE.sm;
    const fittingTabs = Math.max(1, Math.floor((tabsWidth + gap) / (SIZE.target + gap)));
    const tabCount = this.tabs.widgets.length;
    const columns = foot || (this.#heading && fittingTabs < tabCount && fittingTabs >= 5) ? 5 : fittingTabs;
    const tabRows = Math.max(1, Math.ceil(this.tabs.widgets.length / columns));
    const tabHeight = (wide ? SIZE.pill : SIZE.target) * tabRows + (tabRows - 1) * gap;
    const paged = this.#grid.pages > 1;
    const bookH = Math.max(1, h - (paged && !this.#heading ? SPACE.xl : 0));
    const paperY = foot ? inset : inset + tabHeight + (this.#heading ? SPACE.xs : -SPACE.xs);
    const paperW = Math.max(1, w - 2 * inset);
    const tabY = foot ? bookH - tabHeight - inset : inset;
    const paperBottom = foot ? tabY - SPACE.md : bookH - inset - (this.#heading && paged ? SPACE.lg : 0);
    const paperH = Math.max(1, paperBottom - paperY);
    const gridY = paperY + (compact ? 25 : SIZE.labelPill + (this.#heading ? SPACE.xs : SPACE.sm));
    const gridH = Math.max(1, paperBottom - gridY - inset - (paged && foot ? SIZE.target : 0));
    const rail = paged && !foot ? SIZE.target + SPACE.xs : 0;
    this.#backing.place(0, 0, w, bookH);
    this.#binding?.place(inset - 3, paperY + 1, paperW + 6, paperH + 3);
    this.#right.visible = wide;
    const pageW = wide ? paperW / 2 : paperW;
    this.#placePaper(this.#left, inset, paperY, pageW, paperH);
    if (wide) this.#placePaper(this.#right, inset + pageW, paperY, pageW, paperH);
    this.#grid.place(inset + rail, gridY, Math.max(1, paperW - 2 * rail), gridH);
    this.#turningPaper?.place(inset, paperY, paperW, paperH);
    this.paper.place(inset, gridY, paperW, gridH);
    if (this.#heading) {
      this.resize(this.#heading, paperW, SIZE.labelPill);
      this.#heading.place(inset, paperY + SPACE.xs, paperW, SIZE.labelPill);
    }
    this.tabs.placeRows(inset, tabY, tabsWidth, tabHeight, columns);
    if (!this.#heading) this.#placeCount(w);
    if (focused >= 0) this.#grid.focusIndex(focused);
  }

  #makeGrid() {
    this.#page = 0;
    const grid = new Grid(this.surface, `${this.id}:entries`, {
      count: this.#entries.length,
      columns: this.#columns,
      rows: this.#rows,
      gap: SPACE.md,
      gutter: this.#wide ? SPACE.xl : 0,
      peek: false,
      rememberFocus: !!this.#heading,
      dotsBelow: this.#tabsAtFoot ? SPACE.xs : this.#heading ? SPACE.sm : 2 * SPACE.md,
      pagingAtFoot: this.#tabsAtFoot,
      pagingTarget: this.#heading ? SIZE.target : undefined,
      cell: (index, parent) => {
        const cell = new EntryCell(this.surface, `${this.id}:entry:${index}`, this.#entries[index], parent, index,
        this.tabs.selectedColor, !!this.#heading, this.#unseen?.image);
        cell.onActivate = () => this.onEntry?.(index);
        return cell;
      },
    }, this.#entriesLayer);
    grid.onPage = (page) => {
      const direction = Math.sign(page - this.#page);
      this.#page = page;
      if (direction && this.#turningPaper && !uiPreferences.reduceMotion) {
        this.#turnDirection = direction;
        this.#turn.snap(0).to(1);
        this.#turningPaper.visible = true;
        this.#placeFold(0);
      }
      this.onPage?.(page);
    };
    return grid;
  }

  override update(dt: number) {
    if (!this.#turningPaper?.visible) return;
    this.#turn.step(dt);
    if (this.#turn.settled) this.#turningPaper.visible = false;
    else this.#placeFold(this.#turn.value);
  }

  #placeFold(value: number) {
    const page = this.#turningPaper!;
    const fold = this.#fold!;
    const shadow = this.#foldShadow!;
    const progress = Math.min(1, Math.max(0, value));
    const angle = progress * Math.PI;
    const opening = Math.cos(angle);
    const lift = Math.sin(angle);
    const width = page.w * Math.abs(opening) * (this.#wide ? 0.5 : 0.65);
    const towardsRight = opening * this.#turnDirection > 0;
    const seam = this.#wide ? page.w / 2 : page.w * (0.22 + 0.56 * progress);
    const edge = towardsRight ? seam + width : seam - width;
    const height = page.h - Math.min(15, page.h * 0.04) * lift;
    fold.image = towardsRight && this.#wide ? this.#right.image : this.#left.image;
    fold.place(towardsRight ? seam : edge, (page.h - height) / 2, width, height);
    fold.opacity = Math.min(0.94, 1.45 * lift);
    const shade = 1 - 0.14 * lift;
    fold.tint(shade, shade, shade);
    shadow.place(edge - 3, 6, 6, Math.max(1, page.h - 12));
    shadow.opacity = 0.22 * lift;
  }

  #updateEntries() {
    for (let i = 0; i < this.#entries.length; i++) {
      (this.#grid.cells[i] as EntryCell).setEntry(this.#entries[i], this.tabs.selectedColor);
    }
  }

  #placePaper(card: Card, x: number, y: number, w: number, h: number) {
    this.resize(card, w, h);
    card.place(x, y, w, h);
    card.invalidate();
  }

  #paintPaper(g: CanvasRenderingContext2D, w: number, h: number, edge: -1 | 0 | 1) {
    const cell = this.#grid.cells[0]?.root;
    const rowStride = (cell?.h ?? 0) + SPACE.md;
    const firstRule = this.#grid.root.y - this.#left.y + (cell?.y ?? 0) + rowStride - SPACE.md / 2;
    paintPage(g, w, h, edge, firstRule, rowStride, cell ? this.#rows : 1, !!this.#binding);
  }

  #placeCount(w: number) {
    this.#count.placeAt(w - SPACE.md - this.#count.width / 2, SPACE.md);
  }
}
