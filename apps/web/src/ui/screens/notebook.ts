import { BookSpread, Button, Glass, Grid, Group, IconBubble, RADIUS, Scrim, SIZE, SPACE, StampEmblem, Surface, Target, TYPE, Widget, KIT_HIT, measure, paragraph, slideIn, write } from "@fly/ui";
import type { BookEntry, Card, HitMap, Kit, KitPoint, Sprite } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import type { Frame } from "../../display.ts";
import type { Entry } from "../../journal/store.ts";
import type { NotebookEntry } from "../../notebook/catalog.ts";
import { observationSlots, sealOf, SIGHTINGS } from "../../notebook/notebook.ts";
import type { Notebook, PictureRef } from "../../notebook/notebook.ts";
import { placeInfo } from "../../places/catalog.ts";
import { STRINGS } from "../strings.ts";
import { NotebookDetail } from "./notebook-detail.ts";
import { CHAPTER_ENTRIES, NOTEBOOK_TABS, bookEntry, dailyRows, entryIcon, entryPictures, notebookDate, notebookLayout, notebookStamps, roadRows } from "./notebook-model.ts";
import type { Stamp } from "./notebook-model.ts";
import { notebookWeek } from "./notebook-week-model.ts";
import { WeekPage, WeekStrip } from "./notebook-week.ts";
import { ROAD_STEP, RoadRow } from "./notebook-road.ts";
import type { RoadItem } from "./notebook-road.ts";
import type { Point, Screen, ScreenId } from "./types.ts";

const WORDS = STRINGS.notebook;
const STAMP_GAP = 6;
const STAMP_PAIR = 2 * (SIZE.target + SPACE.sm) + STAMP_GAP;
const STAMP_SINGLE = SIZE.target + SPACE.md;
const LEAVE: KitPoint = { type: "leave", x: 0, y: 0, dx: 0, dy: 0, tap: false, hit: null };

export function openNotebook(shell: { open(screen: ScreenId): void }) {
  shell.open("notebook");
}

export type NotebookPicture = { album: string; entry: Entry; url: string };

export interface NotebookHost {
  readonly shape: Frame;
  readonly notebook: Notebook;
  readonly notebookAlbum: string;
  readonly notebookAlbumChanges: number;
  readonly glyphs: unknown;
  notebookFlyName(id: string): string;
  notebookPicture(ref: PictureRef, findAlbum: boolean): Promise<NotebookPicture | null>;
  notebookTry?(entry: NotebookEntry): { label: string; run: () => void } | undefined;
  openAlbum(photoId?: string, reference?: NotebookPicture): void;
  back(): void;
}

class StampRow extends Widget {
  readonly #glass: Glass;
  readonly #rule: Scrim;
  readonly #stamp: StampEmblem;
  readonly #label: Card;
  readonly #target: Target;
  #model: Stamp;

  constructor(surface: Surface, parent: Group, stamp: Stamp) {
    super(surface, `stamp:${stamp.id}`, parent);
    this.#model = stamp;
    this.#glass = this.layer.add(new Glass(), this.root);
    this.#glass.radius = RADIUS.control;
    this.#glass.shadow = 0.32;
    this.#rule = this.layer.add(new Scrim(0.23, 0.33, 0.44, 0.16), this.root);
    this.restyle();
    this.#stamp = new StampEmblem(surface, `${this.id}:emblem`, { icon: stamp.icon, earned: stamp.earned, focusable: false }, this.root);
    this.#stamp.semanticVisible = () => false;
    this.#label = this.card("name", 1, 1, (g, w, h) => {
      paragraph(g, this.#model.name, 0, h / 2, w, { size: w < 130 ? TYPE.min : TYPE.label, lines: 2, leading: 1.08, ink: this.#model.earned ? "ink" : "soft" });
    });
    this.#label.hittable = false;
    this.#target = this.layer.add(new Target(), this.root).is(KIT_HIT, 0, 0, this.id);
    this.#target.owner = surface.owner;
  }

  set stamp(stamp: Stamp) {
    if (this.#model.earned !== stamp.earned) {
      this.#stamp.earned = stamp.earned;
      this.#label.invalidate();
    }
    this.#model = stamp;
  }

  get stamp() { return this.#model; }

  protected override describeContents() {
    return {
      name: this.#model.name,
      value: this.#model.earned ? WORDS.earned : WORDS.unearned,
      description: this.#model.rule,
    };
  }

  protected override restyle() {
    this.#glass.visible = this.hovered || this.focused;
  }

  protected layout(w: number, h: number) {
    const d = Math.max(1, Math.min(h - 6, 48));
    const inset = w < 150 ? 6 : 10;
    this.#glass.place(0, 0, w, h);
    this.#rule.place(10, h + 2, w - 20, 1);
    this.#target.place(0, 0, w, h);
    this.#stamp.place(inset, (h - d) / 2, d, d);
    const x = d + 2 * inset + 2;
    const width = Math.max(1, w - x - inset);
    this.resize(this.#label, width, h);
    this.#label.place(x, 0, width, h);
  }
}

class SightingLine extends Widget {
  readonly #glass: Glass;
  readonly #face: Card;
  readonly #icon: Sprite;
  readonly #rule: Scrim;
  readonly #target: Target;
  #row?: ReturnType<typeof dailyRows>[number];

  constructor(surface: Surface, id: string, parent: Group) {
    super(surface, id, parent);
    this.#glass = this.layer.add(new Glass(), this.root);
    this.#glass.radius = this.ringRadius = RADIUS.control;
    this.#rule = this.layer.add(new Scrim(0.40, 0.46, 0.48, 0.22), this.root);
    this.#icon = this.layer.sprite(this.kit.icon("entry-unseen"), this.root);
    this.#face = this.card("label", 1, 1, (g, w, h) => {
      if (!this.#row) return;
      const compact = w < 170;
      const inset = compact ? 7 : 14;
      const x = compact ? 31 : 53;
      const width = w - x - inset - 19;
      // A name too long for one line at reading size takes two smaller ones, never an ellipsis.
      const size = !compact && measure(g, this.#row.entry.name, TYPE.body) <= width ? TYPE.body : TYPE.min;
      paragraph(g, this.#row.entry.name, x, h / 2, width, { size, lines: size === TYPE.min && h >= 29 ? 2 : 1, leading: 1.05 });
      if (this.#row.checked) write(g, "✓", w - inset, h / 2, { size, align: "right", ink: "soft" });
    });
    this.#face.hittable = false;
    this.#target = this.layer.add(new Target(), this.root).is(KIT_HIT, 0, 0, id);
    this.#target.owner = surface.owner;
    this.restyle();
  }

  show(row?: ReturnType<typeof dailyRows>[number]) {
    this.root.visible = !!row;
    if (this.#row?.entry === row?.entry && this.#row?.checked === row?.checked) return;
    this.#row = row;
    if (row) this.#icon.image = this.kit.icon(entryIcon(row.entry));
    this.semantic = row && {
      name: row.entry.name,
      value: row.checked ? WORDS.seen : WORDS.unseenSighting,
      description: row.checked ? undefined : row.entry.hint,
    };
    this.#face.invalidate();
  }

  protected override restyle() {
    this.#glass.visible = this.hovered || this.focused;
  }

  protected override layout(w: number, h: number) {
    const compact = w < 170;
    const inset = compact ? 7 : 14;
    const d = Math.max(1, Math.min(h - 4, compact ? 18 : 28));
    this.#glass.place(0, 0, w, h);
    this.#target.place(0, 0, w, h);
    this.#icon.place(inset, (h - d) / 2, d, d);
    this.resize(this.#face, w, h);
    this.#face.place(0, 0, w, h);
    this.#rule.place(inset, h + 1, Math.max(1, w - 2 * inset), 1);
  }
}

type Loaded = { picture: NotebookPicture; card: Card };
type ChapterFocus = { page: number; cell: number };

export class NotebookScreen implements Screen {
  readonly id = "notebook" as const;
  readonly surface: Surface;
  readonly #host: NotebookHost;
  readonly #detail: NotebookDetail;
  readonly #weekPage: WeekPage;
  readonly #weekStrip: WeekStrip;
  readonly #scrim: Scrim;
  readonly #sheet: Group;
  readonly #header: Glass;
  readonly #title: Card;
  readonly #total: Card;
  readonly #book: BookSpread;
  readonly #today: Group;
  readonly #stampsTitle: Card;
  readonly #emptyToday: Card;
  readonly #nextTitle: Card;
  readonly #road: RoadRow[];
  #stamps: Grid;
  #stampRows = 0;
  readonly #back: IconBubble;
  readonly #album: Button;
  readonly #daily: SightingLine[] = [];
  readonly #dailyCompact: Button[] = [];
  readonly #memory = new Map<number, ChapterFocus>();
  readonly #pictures = new Map<string, Loaded | null>();
  #notebook: Notebook | null = null;
  #revision = -1;
  #albumChanges = -1;
  #epoch = 0;
  #tab = 0;
  #detailId = "";
  #detailKey = "";
  #rows: ReturnType<typeof dailyRows> = [];
  #entries: readonly NotebookEntry[] = [];
  #entriesLabel = "";
  #totalLabel = "";
  #layout;
  #dirty = true;

  get modalPane() { return this.#weekPage.pane ?? this.#detail.pane; }

  get pane() { return this.#sheet; }

  constructor(kit: Kit, host: NotebookHost) {
    this.#host = host;
    this.#layout = notebookLayout(host.shape);
    this.surface = new Surface(kit, this.id);
    this.surface.root.visible = false;
    this.#scrim = kit.layer.add(new Scrim(0.04, 0.12, 0.19, 0.28), this.surface.content);
    this.#sheet = kit.layer.add(new Group(), this.surface.content);
    this.#sheet.originX = 0.5;
    this.#header = kit.layer.add(new Glass(), this.#sheet);
    this.#header.radius = RADIUS.control;
    this.#title = kit.layer.card("notebook:title", 142, 36, (g, w, h) => {
      const heading = { size: w < 96 ? TYPE.label : w < 132 ? TYPE.emphasis : TYPE.heading, width: w - 4 };
      write(g, STRINGS.home.notebook, 0, h / 2, heading);
    }, this.#sheet);
    this.#title.hittable = false;
    this.#total = kit.layer.card("notebook:total", 96, 36, (g, w, h) => {
      const summary = { size: TYPE.min, align: "right" as const, width: w };
      write(g, w < 72 ? this.#totalLabel.replace(/ seen$/, "") : this.#totalLabel, w - 1, h / 2, { ...summary, ink: "soft" });
    }, this.#sheet);
    this.#total.hittable = false;
    this.#back = new IconBubble(this.surface, "notebook:back", { icon: "back" }, this.#sheet);
    this.#back.semantic = { name: "Back" };
    this.#back.onActivate = () => this.#host.back();
    this.#book = new BookSpread(this.surface, "book", { chapters: NOTEBOOK_TABS, entries: [], count: "", paperHeading: true, firstHeading: WORDS.sightings, unseenLabel: WORDS.unseen, columns: 4 }, this.#sheet);
    this.#book.onChapter = (tab) => this.#chapter(tab);
    this.#book.onPage = () => this.#loadPage();
    this.#book.onEntry = (index) => this.#showEntry(this.#entries[index]);
    this.#today = kit.layer.add(new Group(), this.#book.paper);
    this.#stampsTitle = this.#heading("stamps", WORDS.stamps);
    this.#emptyToday = this.#heading("empty", WORDS.emptyToday, TYPE.min);
    this.#weekStrip = new WeekStrip(this.surface, "notebook:week", this.#today);
    this.#weekStrip.onActivate = () => this.#showWeek();
    this.#album = new Button(this.surface, "notebook:album", { icon: "home-album", label: STRINGS.home.album, labelSize: TYPE.caption }, this.#sheet);
    this.#album.semantic = { name: STRINGS.home.album };
    this.#album.onActivate = () => host.openAlbum();
    for (let i = 0; i < 3; i++) {
      const row = new SightingLine(this.surface, `today:${i}`, this.#today);
      row.group = "daily";
      row.onActivate = () => this.#showEntry(this.#rows[i]?.entry);
      this.#daily.push(row);
      const compact = new Button(this.surface, `today:compact:${i}`, { icon: "entry-unseen", iconSize: 24, labelSize: TYPE.min }, this.#today);
      compact.group = "daily";
      compact.onActivate = row.onActivate;
      this.#dailyCompact.push(compact);
    }
    this.#nextTitle = this.#heading("next", STRINGS.seals.next);
    this.#road = Array.from({ length: 3 }, (_, i) => {
      const row = new RoadRow(this.surface, this.#today, i);
      row.group = "next";
      row.onActivate = () => { if (row.item) this.#showSeal(row.item); };
      return row;
    });
    this.#stamps = this.#makeStamps(2);
    this.#detail = new NotebookDetail(kit, host.shape, () => this.closeDetail());
    this.#weekPage = new WeekPage(kit, () => this.closeDetail());
  }

  get accessSurface() { return this.#weekPage.open ? this.#weekPage.surface : this.#detail.open ? this.#detail.surface : this.surface; }

  get accessBody() {
    if (this.#weekPage.open) return this.#weekPage.accessBody;
    if (this.#detail.open) return this.#detail.accessBody;
    const sections = this.#tab === 0
      ? [WORDS.sightings, this.#rows.length ? "" : WORDS.emptyToday, this.#nextTitle.visible ? STRINGS.seals.next : "", WORDS.stamps]
      : [NOTEBOOK_TABS[this.#tab].label];
    return [this.#totalLabel, ...sections].filter(Boolean).join(". ");
  }

  enter() {
    this.surface.root.visible = true;
    this.#dirty = true;
    this.#refresh();
    this.layout(this.#host.shape);
    if (!this.surface.focus.current?.focusable) {
      const saved = this.#memory.get(this.#tab);
      if (saved) {
        this.#book.grid.turn(saved.page - this.#book.grid.page);
        this.#book.grid.focusIndex(saved.cell);
      }
      if (!this.surface.focus.current?.focusable) this.surface.focusOn(this.#book.tabs.widgets[this.#tab]);
    }
    this.surface.showFocus(!!this.#host.glyphs);
    slideIn(this.#sheet, 0, 24);
  }

  leave() {
    if (!this.surface.root.visible) return;
    this.#remember();
    this.closeDetail();
    this.surface.root.visible = false;
    this.#epoch++;
    this.#book.setEntries([]);
    const layer = this.surface.kit.layer;
    for (const loaded of this.#pictures.values()) if (loaded) layer.remove(loaded.card);
    this.#pictures.clear();
    this.#revision = -1;
  }

  dispose() {
    this.leave();
    this.surface.dispose();
    this.#detail.surface.dispose();
    this.#weekPage.surface.dispose();
  }

  closeDetail() {
    if (!this.#detail.open && !this.#weekPage.open) return false;
    this.#detailId = this.#detailKey = "";
    this.#detail.hide();
    this.#weekPage.hide();
    this.#sheet.motion().opacity.to(1);
    this.surface.showFocus(!!this.#host.glyphs);
    return true;
  }

  layout(frame: Frame) {
    this.#layout = notebookLayout(frame);
    this.#detail.layout(frame);
    this.#weekPage.layout(frame);
    if (!this.surface.root.visible) return;
    const { x, y, w, h, header, phone, side } = this.#layout;
    this.#scrim.place(0, 0, frame.design.width, frame.design.height);
    this.#scrim.opacity = side ? 0.18 : 0.34;
    this.#sheet.place(x, y, w, h + header);
    const headerY = phone ? h : 0;
    this.#header.place(0, headerY, w, header);
    const edge = 5;
    const backX = w - SIZE.target - edge;
    this.#back.place(backX, headerY, SIZE.target, SIZE.target);
    const end = backX - 6;
    const albumWidth = w < 380 ? 38 : 118;
    this.#album.icon = "home-album";
    this.#album.label = w < 380 ? "" : STRINGS.home.album;
    this.#album.place(end - albumWidth, headerY, albumWidth, SIZE.target);
    const totalWidth = w < 320 ? 52 : 96;
    const totalX = end - albumWidth - totalWidth - 4;
    const titleWidth = Math.max(1, Math.min(142, totalX - edge - 6));
    this.surface.kit.layer.resizeCard(this.#title, titleWidth, 36);
    this.#title.place(edge, headerY, titleWidth, 36);
    this.surface.kit.layer.resizeCard(this.#total, totalWidth, 36);
    this.#total.place(totalX, headerY, totalWidth, 36);
    this.#book.place(0, phone ? 0 : header, w, h);
    this.#layoutToday();
    this.#loadPage();
  }

  press(button: RemoteButton, repeat: boolean) {
    if (this.#weekPage.open) {
      this.#weekPage.point(LEAVE);
      this.#weekPage.press(button, repeat);
      return;
    }
    if (this.#detail.open) {
      this.#detail.point(LEAVE);
      this.#detail.press(button, repeat);
      return;
    }
    this.surface.point(LEAVE);
    if (this.surface.press(button, repeat) === "back") this.#host.back();
    this.#remember();
  }

  point(point: Point) {
    if (this.#weekPage.open) {
      this.#weekPage.point(point);
      return;
    }
    if (this.#detail.open) {
      this.#detail.point(point);
      return;
    }
    if (point.type === "hover") this.surface.showFocus(false);
    if (point.type === "down" && point.hit?.id) {
      this.surface.showFocus(false);
      const widget = this.surface.widgets.get(point.hit.id);
      if (widget?.focusable && this.surface.focus.items.includes(widget)) this.surface.focusOn(widget);
    }
    this.surface.point(point);
    if (point.type === "up" && this.#host.shape.coarse) this.surface.point(LEAVE);
    this.#remember();
  }

  swipe(dx: number) {
    if (this.#weekPage.open || this.#detail.open) return;
    const grid = this.#tab === 0 ? this.#stamps : this.#book.grid;
    if (grid.turn(dx > 0 ? 1 : -1)) this.#remember();
  }

  update(dt: number) {
    if (!this.surface.root.visible) return false;
    this.#refresh();
    this.surface.update(dt);
    if (this.#detail.open) this.#detail.surface.update(dt);
    if (this.#weekPage.open) this.#weekPage.surface.update(dt);
    const dirty = this.#dirty;
    this.#dirty = false;
    return dirty;
  }

  draw(_g: CanvasRenderingContext2D, _t: number, _hits: HitMap) {}

  publish(data: DOMStringMap) {
    data.notebookChapter = NOTEBOOK_TABS[this.#tab].id;
    data.notebookPage = String((this.#tab === 0 ? this.#stamps : this.#book.grid).page);
    data.notebookFocus = this.accessSurface.focus.current?.id ?? "";
    data.notebookDetail = this.#detailId;
    data.notebookDetailState = this.#detailKey;
    data.notebookWeek = this.#weekPage.date;
    if (data.notebookEntries !== this.#entriesLabel) data.notebookEntries = this.#entriesLabel;
  }

  #heading(id: string, text: string, size: number = TYPE.label) {
    const card = this.surface.kit.layer.card(`notebook:${id}`, 1, 1, (g, w, h) =>
      write(g, text, 0, h / 2, { size, width: w }), this.#today);
    card.hittable = false;
    return card;
  }

  #makeStamps(rows: number) {
    const stamps = notebookStamps(this.#host.notebook.state);
    this.#stampRows = rows;
    return new Grid(this.surface, "stamps", {
      count: stamps.length, columns: 1, rows: this.#stampRows, gap: STAMP_GAP, peek: false, dotsBelow: rows === 1 ? SPACE.sm : 0,
      rememberFocus: true, showDots: false, pagingAtFoot: true, pagingTarget: SIZE.target,
      cell: (index, parent) => {
        const row = new StampRow(this.surface, parent, stamps[index]);
        row.onActivate = () => this.#showStamp(row.stamp);
        return row;
      },
    }, this.#today);
  }

  #layoutToday() {
    const layer = this.surface.kit.layer;
    const { w, h } = this.#book.paper;
    const wide = this.#layout.wide || this.#layout.side && w >= 300 && w >= h * 1.45;
    const half = wide ? w / 2 : w;
    const rowH = h < 310 || !wide ? 36 : 44;
    const step = rowH + (h < 260 ? 2 : 6);
    const titleH = h < 270 ? 20 : 29;
    const roadCount = this.#road.filter((row) => row.item).length;
    const fullStrip = !wide || h < 250 ? 46 : 57;
    // A page too short for the week's strip as well keeps the next bend of the road, or its stamps: the week stays a press away on the day's stamp.
    const stripH = (wide ? h < 170 : roadCount > 0 && h < rowH + 2 + 2 * titleH + ROAD_STEP + fullStrip + 2 * STAMP_GAP + STAMP_SINGLE + 38) ? 0 : fullStrip;
    const stripRoom = stripH && stripH + STAMP_GAP;
    // With browser chrome taking some of a phone's height, the stamp list can page one stamp at a time.
    const oneStamp = !wide && roadCount > 0 &&
      h < rowH + 2 + 2 * titleH + ROAD_STEP + stripRoom + STAMP_GAP + STAMP_PAIR + 38;
    const stampFoot = wide ? 26 : 38;
    const stampRoom = wide ? 0 : titleH + stripRoom + STAMP_GAP + stampFoot + (oneStamp ? STAMP_SINGLE : STAMP_PAIR);
    // Tightest of all, the road's rows go without their heading: each is a sealed envelope, plain enough on its own.
    const nextTitleH = oneStamp && !stripH ? 0 : titleH;
    const dailyFull = this.#rows.length ? rowH + (this.#rows.length - 1) * step : rowH + 8;
    const compact = this.#rows.length > 0 && (wide
      ? this.#layout.side && h < 182
      : roadCount > 0 && h < dailyFull + 2 + nextTitleH + ROAD_STEP + stampRoom);
    const dailyEnd = compact ? rowH : dailyFull;
    const nextY = dailyEnd + 2;
    const rowLimit = Math.floor((h - nextY - nextTitleH - stampRoom) / ROAD_STEP);
    const shown = Math.max(0, Math.min(rowLimit, roadCount));
    this.#nextTitle.visible = shown > 0 && nextTitleH > 0;
    const nextEnd = shown ? nextY + nextTitleH + shown * ROAD_STEP : dailyEnd;
    const stampY = wide ? 0 : nextEnd + STAMP_GAP;
    const stampX = wide ? half + 10 : 0;
    const stripY = stampY + (wide ? 0 : titleH);
    const stampTop = stripY + stripRoom;
    const available = h - stampTop - stampFoot;
    const rows = available >= 206 ? 4 : available >= 151 ? 3 : available < STAMP_PAIR ? 1 : 2;
    if (rows !== this.#stampRows) {
      const current = this.surface.focus.current;
      const index = current ? this.#stamps.cells.indexOf(current) : -1;
      this.#stamps.dispose();
      this.#stamps = this.#makeStamps(rows);
      this.#stamps.focusIndex(index);
    }
    const place = (card: Card, x: number, y: number, width: number, height: number) => {
      layer.resizeCard(card, width, height);
      card.place(x, y, width, height);
    };
    place(this.#stampsTitle, stampX + 16, stampY - (wide ? titleH : 0), half - 40, titleH);
    this.#weekStrip.root.visible = stripH > 0;
    if (stripH) this.#weekStrip.place(stampX + 16, stripY, Math.max(1, half - 44), stripH);
    place(this.#emptyToday, 16, 8, half - 32, rowH);
    for (let i = 0; i < this.#daily.length; i++) {
      const row = this.#daily[i];
      const button = this.#dailyCompact[i];
      row.root.visible = !!this.#rows[i] && !compact;
      button.root.visible = !!this.#rows[i] && compact;
      if (row.root.visible) row.place(16, i * step, half - 32, rowH);
      if (button.root.visible) {
        const width = (half - 44) / 3;
        button.place(16 + i * (width + 6), 0, width, rowH);
      }
      const current = this.surface.focus.current;
      if (compact && current === row && button.focusable) this.surface.focusOn(button);
      if (!compact && current === button && row.focusable) this.surface.focusOn(row);
    }
    place(this.#nextTitle, 16, nextY, half - 32, titleH);
    for (let i = 0; i < this.#road.length; i++) {
      const row = this.#road[i];
      row.root.visible = i < shown;
      if (row.root.visible) row.place(16, nextY + nextTitleH + i * ROAD_STEP, half - 32, ROAD_STEP);
    }
    const focus = this.surface.focus.current;
    if (focus instanceof RoadRow && !focus.focusable) {
      this.surface.focusOn(this.#road[Math.min(this.#road.indexOf(focus), shown - 1)] ?? this.#book.tabs.widgets[0]);
    }
    const stampH = Math.min(rows * step + 20, Math.max(oneStamp ? STAMP_SINGLE : 52, available));
    this.#stamps.place(stampX + 16, stampTop, Math.max(1, half - 44), stampH);
  }

  #remember() {
    if (this.#tab === 0) return;
    const grid = this.#book.grid;
    const focus = this.surface.focus.current;
    const last = this.#memory.get(this.#tab);
    const cell = focus ? grid.cells.indexOf(focus) : -1;
    if (cell >= 0 || !last || last.page !== grid.page) this.#memory.set(this.#tab, { page: grid.page, cell });
  }

  #chapter(tab: number) {
    this.#tab = tab;
    this.#entries = CHAPTER_ENTRIES[tab];
    this.#today.visible = tab === 0;
    this.#setEntries();
    this.#book.grid.root.visible = tab !== 0;
    const saved = this.#memory.get(tab);
    if (saved) this.#book.grid.turn(saved.page - this.#book.grid.page);
    if (saved && saved.cell >= 0) {
      const focus = this.surface.focus.current;
      this.#book.grid.focusIndex(saved.cell);
      if (focus?.focusable) this.surface.focusOn(focus);
    }
    if (!tab) this.#layoutToday();
    this.#loadPage();
  }

  #refresh() {
    const notebook = this.#host.notebook;
    const album = this.#host.notebookAlbumChanges;
    if (notebook === this.#notebook && notebook.revision === this.#revision && album === this.#albumChanges) return;
    if (this.#notebook && this.#notebook !== notebook) {
      this.leave();
      this.surface.root.visible = true;
      this.#memory.clear();
      this.#book.tabs.selected = 0;
    }
    if (album !== this.#albumChanges) {
      for (const [key, value] of this.#pictures) if (!value) this.#pictures.delete(key);
    }
    this.#notebook = notebook;
    this.#revision = notebook.revision;
    this.#albumChanges = album;
    this.#rows = dailyRows(notebook.state);
    this.#weekStrip.show(notebookWeek(notebook.state));
    if (this.#weekPage.open) this.#weekPage.refresh(notebook.state);
    this.#emptyToday.visible = this.#rows.length === 0;
    for (let i = 0; i < this.#daily.length; i++) {
      const today = this.#rows[i];
      this.#daily[i].show(today);
      if (!today) continue;
      const button = this.#dailyCompact[i];
      button.label = today.checked ? "✓" : "";
      button.icon = entryIcon(today.entry);
      button.semantic = this.#daily[i].semantic;
    }
    const stamps = notebookStamps(notebook.state);
    for (let i = 0; i < stamps.length; i++) (this.#stamps.cells[i] as StampRow).stamp = stamps[i];
    const focus = this.surface.focus.current;
    const focusedSeal = focus instanceof RoadRow ? focus.item?.seal.id : undefined;
    const road = roadRows(notebook.state);
    for (let i = 0; i < this.#road.length; i++) this.#road[i].item = road[i];
    if (this.#tab === 0 && this.#book.paper.w > 0) {
      this.#layoutToday();
      if (focusedSeal) {
        const kept = this.#road.find((row) => row.item?.seal.id === focusedSeal);
        if (kept?.focusable && kept !== focus) this.surface.focusOn(kept);
      }
    }
    if (this.#detailKey === "locked") {
      const seal = sealOf(notebook.state, this.#detailId);
      if (!seal) this.closeDetail();
      else this.#detail.updateSeal(seal);
    }
    this.#setEntries();
    this.#loadPage();
  }

  #setEntries() {
    const notebook = this.#host.notebook;
    this.#entriesLabel = this.#entries.map(({ id }) => `${id}=${bookEntryState(notebook, id)}`).join(" ");
    const total = WORDS.total(notebook.count, SIGHTINGS);
    if (total !== this.#totalLabel) {
      this.#totalLabel = total;
      this.#total.invalidate();
    }
    this.#book.setEntries(this.#entries.map((entry): BookEntry => {
      const grant = notebook.state.grants[entry.id];
      const row = bookEntry(entry, grant, (id) => this.#host.notebookFlyName(id));
      const picture = grant && this.#kept(entry.id);
      if (picture) row.photo = picture.card.image;
      return row;
    }));
    this.#book.grid.root.visible = this.#tab > 0;
  }

  #key(ref: PictureRef, search: boolean) { return `${search ? "*" : ref[0]}/${ref[1]}`; }

  #kept(entry: string) {
    const grant = this.#host.notebook.state.grants[entry];
    if (!grant) return null;
    const refs = entryPictures(grant, this.#host.notebookAlbum);
    for (const ref of refs) {
      const loaded = this.#pictures.get(this.#key(ref, grant[4]?.[0] === ref[1]));
      if (loaded) return loaded;
    }
    return null;
  }

  #loadPage() {
    const { grid } = this.#book;
    for (let i = grid.page * grid.perPage; i < Math.min(this.#entries.length, (grid.page + 1) * grid.perPage); i++) {
      const id = this.#entries[i].id;
      const grant = this.#host.notebook.state.grants[id];
      if (!grant) continue;
      for (const ref of entryPictures(grant, this.#host.notebookAlbum)) this.#request(ref, grant[4]?.[0] === ref[1]);
    }
  }

  #request(ref: PictureRef, search: boolean) {
    const key = this.#key(ref, search);
    if (this.#pictures.has(key)) return;
    this.#pictures.set(key, null);
    const epoch = this.#epoch;
    void this.#host.notebookPicture(ref, search).then((picture) => {
      if (!picture || epoch !== this.#epoch) return;
      const image = new Image();
      image.onload = () => {
        if (epoch !== this.#epoch || this.#pictures.get(key)) return;
        const scale = Math.min(1, 176 / Math.max(picture.entry.w, picture.entry.h));
        const card = this.surface.kit.layer.card(`notebook:picture:${key}`, picture.entry.w * scale, picture.entry.h * scale,
          (g, w, h) => g.drawImage(image, 0, 0, w, h), this.surface.root);
        card.visible = false;
        this.#pictures.delete(key);
        this.#pictures.set(key, { picture, card });
        this.#trimPictures();
        this.#setEntries();
        if (this.#detailKey === "seen" || this.#detailKey === "photographed") this.#detailPicture(this.#detailId);
      };
      image.src = picture.url;
    }).catch(() => {});
  }

  #trimPictures() {
    let count = 0;
    for (const loaded of this.#pictures.values()) if (loaded) count++;
    if (count <= 12) return;
    for (const [key, loaded] of this.#pictures) {
      if (!loaded || loaded === this.#kept(this.#detailId)) continue;
      this.surface.kit.layer.remove(loaded.card);
      this.#pictures.delete(key);
      break;
    }
  }

  showEntry(id: string) {
    const chapter = CHAPTER_ENTRIES.findIndex((entries) => entries.some((entry) => entry.id === id));
    if (chapter < 0) return;
    this.#book.tabs.selected = chapter;
    const index = CHAPTER_ENTRIES[chapter].findIndex((entry) => entry.id === id);
    this.#book.grid.focusIndex(index);
    this.#showEntry(CHAPTER_ENTRIES[chapter][index]);
  }

  #showEntry(entry?: NotebookEntry) {
    if (!entry) return;
    this.#detailId = entry.id;
    const grant = this.#host.notebook.state.grants[entry.id];
    this.#detailKey = bookEntryState(this.#host.notebook, entry.id);
    if (this.#layout.side) this.#sheet.motion().opacity.to(0.24);
    this.#detail.show(grant ? {
      title: entry.name, icon: entryIcon(entry), stars: grant[4]?.[1],
      slots: observationSlots(this.#host.notebook.state, entry.id),
      facts: [notebookDate(grant[0]), placeInfo(grant[2]).name, this.#host.notebookFlyName(grant[1])],
    } : {
      title: WORDS.unseen, icon: entryIcon(entry), silhouette: true, note: entry.hint,
      action: this.#host.notebookTry?.(entry),
    }, this.surface.showingFocus);
    this.surface.showFocus(false);
    if (!grant) return;
    this.#detailPicture(entry.id);
    for (const ref of entryPictures(grant, this.#host.notebookAlbum)) this.#request(ref, grant[4]?.[0] === ref[1]);
  }

  #detailPicture(id: string) {
    const loaded = this.#kept(id);
    if (loaded) this.#detail.picture(loaded.card.image, () => this.#host.openAlbum(loaded.picture.entry.id, loaded.picture));
  }

  #showWeek() {
    this.#detailId = "week";
    this.#detailKey = "";
    if (this.#layout.side) this.#sheet.motion().opacity.to(0.24);
    this.#weekPage.show(this.#host.notebook.state, this.surface.showingFocus);
    this.surface.showFocus(false);
  }

  #showSeal({ name, icon, seal }: RoadItem) {
    this.#detailId = seal.id;
    this.#detailKey = "locked";
    if (this.#layout.side) this.#sheet.motion().opacity.to(0.24);
    this.#detail.show({
      title: name, icon, seal, tryMoment: (entry) => this.#host.notebookTry?.(entry),
    }, this.surface.showingFocus);
    this.surface.showFocus(false);
  }

  #showStamp(stamp: Stamp) {
    if (stamp.id === "day") {
      this.#showWeek();
      return;
    }
    this.#detailId = stamp.id;
    this.#detailKey = stamp.earned ? "earned" : "unearned";
    if (this.#layout.side) this.#sheet.motion().opacity.to(0.24);
    this.#detail.show({
      title: stamp.name, icon: stamp.icon, stamp: stamp.earned,
      note: stamp.rule,
    }, this.surface.showingFocus);
    this.surface.showFocus(false);
  }
}

function bookEntryState(notebook: Notebook, id: string) {
  const grant = notebook.state.grants[id];
  return grant?.[4] ? "photographed" : grant ? "seen" : "unseen";
}
