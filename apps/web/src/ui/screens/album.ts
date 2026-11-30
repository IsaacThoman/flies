import {
  Button, Dialog, Glass, Grid, Group, IconBubble, ListRow, MOTION, RADIUS,
  SHORT_FADE, SIZE, Scrim, StarRow, Surface, Tabs, Toast, TYPE, paragraph, popIn, slideIn, slideOut, uiPreferences, write,
} from "@fly/ui";
import type { Card, HitMap, IconId, Kit, KitPoint, Quad, Sprite } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import type { Frame } from "../../display.ts";
import { handOn, postcard } from "../../journal/hand-on.ts";
import type { Entry, Journal } from "../../journal/store.ts";
import type { NotebookEntry } from "../../notebook/catalog.ts";
import type { Notebook } from "../../notebook/notebook.ts";
import { isPlaceId, placeInfo } from "../../places/catalog.ts";
import { STRINGS } from "../strings.ts";
import { entryIcon, notebookDate } from "./notebook-model.ts";
import type { NotebookPicture } from "./notebook.ts";
import { ALBUM_TABS, adjacentPrint, albumEntries, albumLayout, attachChoices, printCriteria, printLinks, printTitle } from "./album-model.ts";
import { drawPrintCriteria } from "./photo-criteria.ts";
import { AlbumPrint } from "./album-print.ts";
import type { Point, Screen } from "./types.ts";

const WORDS = STRINGS.album;
const LEAVE: KitPoint = { type: "leave", x: 0, y: 0, dx: 0, dy: 0, tap: false, hit: null };
const CANCEL: KitPoint = { ...LEAVE, type: "cancel" };

export interface AlbumHost {
  readonly shape: Frame;
  readonly glyphs: unknown;
  readonly journal: Journal | null;
  readonly notebook: Notebook;
  readonly notebookAlbum: string;
  readonly canSavePictures: boolean;
  readonly canSharePictures: boolean;
  notebookFlyName(id: string): string;
  openNotebookEntry(id: string): void;
  attachPicture(entry: Entry, id: string): Promise<boolean>;
  back(): void;
  markAlbumViewed?(): void;
  openPhotoMode(): void;
}

export class AlbumScreen implements Screen {
  readonly id = "album" as const;
  readonly #surface: Surface;
  readonly #host: AlbumHost;
  #viewedJournal: Journal | null = null;
  #viewedChanges = -1;
  readonly #scrim: Scrim;
  readonly #sheet: Group;
  readonly #tray: Glass;
  readonly #back: IconBubble;
  readonly #title: Card;
  readonly #caption: Card;
  readonly #gallery: Group;
  readonly #well: Scrim;
  readonly #tabs: Tabs;
  readonly #empty: Group;
  readonly #emptyBadge: Sprite;
  readonly #emptyText: Card;
  readonly #camera: Button;
  readonly #gridCaption: Card;
  #captionEntry: Entry | undefined;
  #hoverEntry: Entry | undefined;
  readonly #viewer: Group;
  readonly #details: Group;
  readonly #picture: AlbumPrint;
  readonly #previous: IconBubble;
  readonly #next: IconBubble;
  readonly #position: Card;
  readonly #facts: Card;
  readonly #quality: Card;
  readonly #stars: StarRow;
  readonly #link: Grid;
  readonly #save: Button;
  readonly #attach: Button;
  readonly #remove: Button;
  readonly #picker: Group;
  readonly #pickerTitle: Card;
  readonly #dialog: Dialog;
  readonly #toast: Toast;
  #grid: Grid | null = null;
  #choiceGrid: Grid | null = null;
  #layout;
  #entries: Entry[] = [];
  #links: NotebookEntry[] = [];
  #journal: Journal | null = null;
  #notebook: Notebook | null = null;
  #changes = -2;
  #revision = -2;
  #reference: NotebookPicture | undefined;
  #pendingId: string | undefined;
  #focusId = "";
  #viewId = "";
  #heading = "";
  #date = "";
  #placeName = "";
  #flyName = "";
  #counter = "";
  #positionText = "";
  #emptyLabel = "";
  #printUrl: string | null = null;
  #urlRequest = 0;
  #busy = false;
  #swiped = false;
  #returning = 0;
  #viewerActions: Button[] = [];

  get modalPane() { return this.#dialog.pane; }

  get pane() { return this.#sheet; }

  constructor(kit: Kit, host: AlbumHost) {
    this.#host = host;
    this.#layout = albumLayout(host.shape);
    const surface = this.#surface = new Surface(kit, this.id);
    const layer = kit.layer;
    surface.root.visible = false;
    this.#scrim = layer.add(new Scrim(0.04, 0.12, 0.19, 0.32), surface.content);
    this.#sheet = layer.add(new Group(), surface.content);
    this.#sheet.originX = this.#sheet.originY = 0.5;
    this.#tray = layer.add(new Glass(), this.#sheet);
    this.#tray.solid = true;
    this.#tray.radius = RADIUS.sheet;
    this.#gallery = layer.add(new Group(), this.#sheet);
    this.#well = layer.add(new Scrim(0.44, 0.64, 0.71, 0.20), this.#gallery);
    this.#viewer = layer.add(new Group(), this.#sheet);
    this.#details = layer.add(new Group(), this.#viewer);
    this.#viewer.visible = false;
    this.#picker = layer.add(new Group(), this.#sheet);
    this.#picker.visible = false;

    this.#title = this.#card("title", this.#sheet, (g, w, h) =>
      write(g, STRINGS.home.album, 0, h / 2, { size: w < 105 ? TYPE.emphasis : TYPE.heading, width: w }));
    this.#caption = this.#card("capacity", this.#sheet, (g, w, h) =>
      write(g, this.#counter, w - 2, h / 2, { size: TYPE.min, ink: "soft", align: "right", width: w }));
    this.#back = new IconBubble(surface, "album:back", { icon: "back" }, this.#sheet);
    this.#back.semantic = { name: "Back" };
    this.#back.onActivate = () => this.back();

    this.#tabs = new Tabs(surface, "album:filter", {
      tabs: ALBUM_TABS, selected: 0, hideSelectedLabel: true, labelsAbove: true,
    }, this.#gallery);
    this.#tabs.onChange = () => {
      this.#focusId = "";
      this.#hoverEntry = undefined;
      this.#grid?.turn(-this.#grid.page);
      this.#refresh(true);
    };
    this.#empty = layer.add(new Group(), this.#gallery);
    this.#emptyBadge = layer.sprite(kit.icon("home-album"), this.#empty);
    this.#emptyText = this.#card("empty", this.#empty, (g, w, h) =>
      write(g, this.#emptyLabel, w / 2, h / 2, { size: TYPE.body, ink: "soft", align: "center", width: w }));

    this.#camera = new Button(surface, "album:camera", { icon: "slot-camera", label: STRINGS.photo.mode, primary: true, labelSize: TYPE.label }, this.#empty);
    this.#camera.onActivate = () => host.openPhotoMode();
    this.#gridCaption = this.#card("grid-caption", this.#gallery, (g, w) => {
      const entry = this.#captionEntry;
      if (!entry) return;
      paragraph(g, printTitle(entry), w / 2, 19, w, { size: TYPE.caption, align: "center", lines: 2, leading: 1.05 });
      write(g, notebookDate(entry.at), w / 2, 38, { size: TYPE.min, ink: "soft", align: "center", width: w });
    });

    this.#picture = new AlbumPrint(surface, "album:print", this.#viewer, "detail");
    this.#picture.semanticVisible = () => !!this.#picture.entry && !this.#picker.visible;
    this.#picture.arrow = (direction) => {
      if (direction !== "down") return false;
      const next = this.#link.cells.find((cell) => cell.focusable) ?? this.#viewerActions[0];
      if (!next) return false;
      surface.focusOn(next);
      return true;
    };
    this.#previous = this.#arrow("previous", "chevron-left", () => this.#step(-1));
    this.#next = this.#arrow("next", "chevron-right", () => this.#step(1));
    this.#previous.semantic = { name: WORDS.previousPrint };
    this.#next.semantic = { name: WORDS.nextPrint };
    this.#position = this.#card("position", this.#viewer, (g, w, h) =>
      write(g, this.#positionText, w / 2, h / 2, { size: TYPE.min, align: "center", ink: "soft", width: w }));
    this.#facts = this.#card("facts", this.#details, (g, w, h) => {
      const tight = h === 45;
      write(g, this.#heading, 0, tight ? 9 : 13, { size: TYPE.emphasis, width: w });
      const info = { size: TYPE.min, ink: "soft" as const, width: w };
      if (tight || h >= 60) {
        write(g, [this.#date, this.#flyName].filter(Boolean).join(" · "), 0, tight ? 24 : 34, info);
        write(g, this.#placeName, 0, tight ? 37 : 52, info);
      } else write(g, [this.#date, this.#placeName, this.#flyName].filter(Boolean).join(" · "), 0, 36, info);
    });
    this.#quality = this.#card("score", this.#details, (g, w, h) => {
      const score = this.#entry?.assessment?.score;
      if (score) drawPrintCriteria(g, w, h, score);
    });
    this.#stars = new StarRow(surface, "album:stars", {}, this.#details);
    this.#link = new Grid(surface, "album:links", {
      count: 0, columns: 1, rows: 1, gap: 0, peek: false, dotsBelow: 0, showDots: false, pagingTarget: SIZE.target,
      cell: (i, parent) => {
        const row = new Button(surface, `album:link:${i}`, { labelSize: TYPE.min }, parent);
        row.icon = "home-notebook";
        row.glass.shadow = 0.25;
        row.onActivate = () => {
          const item = this.#links[i];
          if (item) host.openNotebookEntry(item.id);
        };
        return row;
      },
    }, this.#details);
    this.#attach = new Button(surface, "album:attach", { label: WORDS.attach, icon: "home-notebook", primary: true, labelSize: TYPE.min, iconSize: 16 }, this.#viewer);
    this.#attach.semantic = { name: WORDS.attach };
    this.#attach.onActivate = () => this.#pick();
    this.#save = new Button(surface, "album:save", { icon: "save", labelSize: TYPE.min, iconSize: 16 }, this.#viewer);
    this.#save.semantic = { name: host.canSharePictures ? WORDS.share : WORDS.save };
    this.#save.onActivate = () => this.#handOn();
    this.#remove = new Button(surface, "album:remove", { label: WORDS.remove, icon: "bin", labelSize: TYPE.min, iconSize: 16 }, this.#viewer);
    this.#remove.semantic = { name: WORDS.remove };
    this.#remove.onActivate = () => this.#confirm();

    this.#pickerTitle = this.#card("pick", this.#picker, (g, w, h) =>
      write(g, WORDS.chooseEntry, 0, h / 2, { size: TYPE.emphasis, width: w }));
    this.#toast = new Toast(kit, this.id, surface.root);
    this.#dialog = new Dialog(kit, this.id, surface.root);
  }

  get active() { return this.#surface.root.visible; }

  get accessSurface() { return this.#dialog.isOpen ? this.#dialog.accessSurface : this.#surface; }

  get accessView() { return this.#picker.visible ? "picker" : this.#entry ? "print" : "grid"; }

  get accessBody() {
    if (this.#dialog.isOpen) return this.#dialog.accessBody;
    if (this.#picker.visible) return WORDS.chooseEntry;
    const entry = this.#entry;
    if (!entry) return [this.#counter, this.#empty.visible ? this.#emptyLabel : ""].filter(Boolean).join(". ");
    const score = entry.assessment?.score;
    return [
      this.#heading, this.#date, this.#placeName, this.#flyName,
      score ? WORDS.score(score.stars) : "",
      ...(score ? printCriteria(score).map((value, i) => `${WORDS.criteria[i]} ${Math.round(value * 100)} percent`) : []),
      this.#position.visible ? this.#positionText : "",
      entry.size ? "" : WORDS.noPicture,
    ].filter(Boolean).join(". ");
  }

  showing(id: string, album: string) {
    return this.#viewId === id && (this.#reference?.album ?? this.#host.notebookAlbum) === album;
  }

  get #entry() {
    return this.#viewId ? this.#reference?.entry ?? this.#entries.find((entry) => entry.id === this.#viewId) : undefined;
  }

  enter() {
    this.#surface.root.visible = true;
    this.layout(this.#host.shape);
    this.#refresh(true);
    this.#surface.showFocus(!!this.#host.glyphs);
    slideIn(this.#sheet, 0, 20);
  }

  start(photoId?: string, picture?: NotebookPicture) {
    this.#closePicker();
    this.#viewId = "";
    this.#reference = picture?.album === this.#host.notebookAlbum ? undefined : picture;
    this.#pendingId = photoId;
    this.#focusId = "";
    this.#tabs.selected = 0;
    this.#grid?.turn(-(this.#grid?.page ?? 0));
    this.#refresh(true);
    if (!this.#viewId) this.#restoreGridFocus();
  }

  leave() {
    if (!this.active) return;
    this.#surface.point(CANCEL);
    this.#surface.point(LEAVE);
    this.#returning = 0;
    this.#surface.root.visible = false;
    this.#closePicker();
    this.#dialog.close();
    this.#dialog.update(MOTION.rise);
    this.#toast.root.visible = false;
    this.#grid?.dispose();
    this.#grid = null;
    this.#picture.show(undefined);
    this.#clearUrl();
  }

  layout(frame: Frame) {
    if (!this.active) return;
    const previous = this.#layout;
    this.#layout = albumLayout(frame);
    const { x, y, w, h, rows, columns, side, portrait } = this.#layout;
    this.#scrim.place(0, 0, frame.design.width, frame.design.height);
    this.#scrim.opacity = side ? 0.14 : 0.34;
    this.#sheet.place(x, y, w, h);
    this.#tray.place(0, 0, w, h);
    this.#back.place(16, 12, SIZE.target, SIZE.target);
    this.#place(this.#title, 64, 10, Math.max(85, w - 167), 40);
    this.#place(this.#caption, w - 98, 10, 78, 40);
    if (!portrait && h < 320) {
      this.#empty.place(16, 138, w - 32, h - 152);
      this.#emptyBadge.visible = false;
      this.#place(this.#emptyText, 0, 0, w - 32, 26);
      this.#camera.place((w - 32 - 172) / 2, 30, 172, 44);
    } else {
      this.#empty.place(16, Math.max(136, h * 0.52 - 36), w - 32, 150);
      this.#emptyBadge.visible = true;
      this.#emptyBadge.place((w - 32 - 66) / 2, 0, 66, 66);
      this.#place(this.#emptyText, 0, 72, w - 32, 28);
      this.#camera.place((w - 32 - 172) / 2, 105, 172, 44);
    }
    this.#place(this.#gridCaption, 57, h - 47, w - 114, 46);
    const tw = Math.min(w - 16, 328);
    this.#tabs.place((w - tw) / 2, portrait ? 72 : 67, tw, 55);
    const wellY = portrait ? 137 : 131;
    this.#well.place(12, wellY, w - 24, Math.max(1, h - wellY - 55)).radius = RADIUS.tile;
    this.#dialog.layout(frame.design.width, frame.design.height, frame.safe);
    this.#toast.layout(frame.design.width, frame.design.height, frame.safe);
    if (!this.#grid || previous.rows !== rows || previous.columns !== columns) this.#makeGrid();
    this.#layoutGrid();
    this.#layoutViewer();
  }

  press(button: RemoteButton, repeat: boolean) {
    if (this.#returning > 0) return;
    if (this.#dialog.isOpen) {
      this.#dialog.press(button, repeat);
      return;
    }
    if (button === "back") {
      if (!repeat) this.back();
      return;
    }
    this.#surface.point(LEAVE);
    this.#hoverEntry = undefined;
    const focused = this.#surface.focus.current;
    if (this.#viewId && !this.#picker.visible && (button === "left" || button === "right")
      && (!this.#surface.showingFocus || focused === this.#picture || focused === this.#back)) {
      this.#surface.showFocus(true);
      this.#surface.focusOn(this.#picture);
      this.#step(button === "left" ? -1 : 1);
      return;
    }
    this.#surface.press(button, repeat);
  }

  point(p: Point) {
    if (this.#returning > 0) return;
    if (this.#dialog.isOpen) {
      this.#dialog.point(p);
      return;
    }
    if (p.type === "hover") {
      this.#surface.showFocus(false);
      const widget = p.hit?.id && this.#surface.widgets.get(p.hit.id);
      this.#hoverEntry = widget instanceof AlbumPrint ? widget.entry : undefined;
    } else if (!p.hit) this.#hoverEntry = undefined;
    if (p.type === "down") {
      this.#swiped = false;
      const widget = p.hit?.id && this.#surface.widgets.get(p.hit.id);
      if (widget && widget.focusable && this.#surface.focus.items.includes(widget)) this.#surface.focusOn(widget);
    }
    const swipingPrint = !p.hit || p.hit.id === this.#picture.id;
    if (this.#viewer.visible && !this.#picker.visible && p.type === "drag" && swipingPrint
      && !this.#swiped && Math.abs(p.dx) >= 42 && Math.abs(p.dx) > Math.abs(p.dy)) {
      this.#swiped = true;
      this.#step(p.dx < 0 ? 1 : -1);
    }
    const handled = this.#surface.point(p);
    if (p.type === "wheel" && !handled) {
      const grid = this.#picker.visible ? this.#choiceGrid : this.#gallery.visible ? this.#grid : null;
      grid?.wheel(p);
    }
    if (p.type === "up" && this.#host.shape.coarse) this.#surface.point(LEAVE);
  }

  swipe(dx: number) {
    const step = dx > 0 ? 1 : -1;
    if (this.#returning > 0 || this.#dialog.isOpen) return;
    if (this.#picker.visible) this.#choiceGrid?.turn(step);
    else if (this.#viewer.visible) this.#step(step);
    else this.#grid?.turn(step);
  }

  back() {
    if (this.#returning > 0) return;
    if (this.#dialog.isOpen) this.#dialog.close();
    else if (this.#picker.visible) this.#closePicker();
    else if (this.#viewId && !this.#reference) this.#returnPrint();
    else this.#host.back();
  }

  update(dt: number) {
    this.#refresh();
    if (this.#returning > 0) {
      this.#returning -= dt;
      if (this.#returning <= 0) {
        this.#viewId = "";
        this.#showGallery();
        this.#restoreGridFocus();
        this.#surface.showFocus(!!this.#host.glyphs);
      }
    }
    const journal = this.#journal;
    if (journal && !this.#pendingId && !this.#viewer.visible && this.#gallery.visible &&
      this.#tabs.selected === 0 && this.#grid?.page === 0 &&
      (journal !== this.#viewedJournal || journal.changes !== this.#viewedChanges)) {
      this.#viewedJournal = journal;
      this.#viewedChanges = journal.changes;
      this.#host.markAlbumViewed?.();
    }
    const widget = this.#surface.focus.current;
    const caption = this.#gallery.visible ? this.#hoverEntry ?? (widget instanceof AlbumPrint ? widget.entry : undefined) : undefined;
    if (caption !== this.#captionEntry) {
      this.#captionEntry = caption;
      this.#gridCaption.visible = !!caption;
      this.#gridCaption.invalidate();
      this.#grid?.showPageDots(!caption);
    }
    if (this.#save.root.visible && this.#host.canSharePictures) this.#save.enabled = this.#picture.ready && !!this.#printUrl;
    this.#surface.update(dt);
    this.#dialog.update(dt);
    this.#toast.update(dt);
    return false;
  }

  draw(_g: CanvasRenderingContext2D, _t: number, _hits: HitMap) {}

  publish(data: DOMStringMap) {
    const entry = this.#entry;
    const grid = this.#grid;
    let shown = 0;
    if (!entry && grid) {
      const start = grid.page * grid.perPage;
      for (let i = start; i < Math.min(start + grid.perPage, grid.cells.length); i++) {
        if ((grid.cells[i] as AlbumPrint).ready) shown++;
      }
    }
    const focus = this.#surface.focus.current?.id;
    data.journalShown = String(entry ? Number(this.#picture.ready) : shown);
    data.journalOpen = entry ? entry.key || "photo" : "";
    data.journalFocus = String(entry ? Math.max(0, this.#entries.indexOf(entry)) : focus?.startsWith("album:cell:") ? Number(focus.slice(11)) : 0);
    data.albumFilter = ALBUM_TABS[this.#tabs.selected].id;
    data.albumPage = String(grid?.page ?? 0);
    data.albumFocus = focus ?? "";
    data.albumPhoto = entry?.id ?? "";
    data.albumModal = this.#dialog.isOpen ? "remove" : this.#picker.visible ? "attach" : "";
  }

  #refresh(force = false) {
    const { journal, notebook } = this.#host;
    const changes = journal?.changes ?? -1;
    if (!force && journal === this.#journal && changes === this.#changes && notebook === this.#notebook && notebook.revision === this.#revision) return;
    if (journal !== this.#journal) {
      this.#picture.show(undefined);
      for (const cell of this.#grid?.cells ?? []) (cell as AlbumPrint).show(undefined);
    }
    const previous = this.#viewId;
    const focus = this.#surface.focus.current?.id;
    const focused = !force && !previous && journal === this.#journal && focus?.startsWith("album:cell:")
      ? this.#entries[Number(focus.slice(11))]?.id : undefined;
    if (focused) this.#focusId = focused;
    this.#journal = journal;
    this.#notebook = notebook;
    this.#changes = changes;
    this.#revision = notebook.revision;
    this.#entries = this.#reference ? [this.#reference.entry] : albumEntries(journal?.entries ?? [], ALBUM_TABS[this.#tabs.selected].id);
    this.#grid?.setCount(this.#entries.length);
    this.#counter = this.#layout.tv && journal
      ? WORDS.capacity(journal.entries.reduce((n, entry) => n + Number(!!entry.size), 0), journal.budget.pictures) : "";
    this.#caption.invalidate();
    this.#emptyLabel = !journal ? WORDS.loading : [WORDS.empty, WORDS.emptyPhotos, WORDS.emptyFirsts][this.#tabs.selected];
    this.#emptyText.invalidate();
    const target = this.#pendingId && this.#entries.find((entry) => entry.id === this.#pendingId);
    if (target || journal) this.#pendingId = undefined;
    if (target) {
      this.#open(target);
      return;
    }
    if (this.#entry) {
      if (this.#returning <= 0) this.#showViewer();
    }
    else {
      this.#viewId = "";
      if (previous) this.#closePicker();
      this.#showGallery();
      this.#loadPage();
      if (previous || focused || !this.#surface.focus.current?.focusable) this.#restoreGridFocus();
    }
  }

  #makeGrid() {
    this.#grid?.dispose();
    const { columns, rows } = this.#layout;
    this.#grid = new Grid(this.#surface, "album:grid", {
      count: this.#entries.length, columns, rows, gap: 12, peek: false, dotsBelow: 8, pagingAtFoot: true, pagingTarget: SIZE.target,
      cell: (index, parent) => {
        const cell = new AlbumPrint(this.#surface, `album:cell:${index}`, parent);
        cell.onActivate = () => this.#open(this.#entries[index]);
        return cell;
      },
    }, this.#gallery);
    this.#grid.showPageDots(!this.#captionEntry);
    this.#grid.onPage = () => {
      this.#hoverEntry = undefined;
      this.#loadPage();
    };
    this.#layoutGrid();
    this.#restoreGridFocus();
    this.#loadPage();
  }

  #layoutGrid() {
    const { w, h, portrait } = this.#layout;
    const y = portrait ? 138 : 132;
    this.#grid?.place(15, y, w - 30, Math.max(1, h - y - 49));
  }

  #loadPage() {
    const grid = this.#grid;
    if (!grid || !this.#gallery.visible) return;
    const picture = this.#journal ? this.#journal.picture.bind(this.#journal) : undefined;
    // Printed cards take atlas space. Only the visible page and the ones that can slide into it have one.
    const start = (grid.page - 1) * grid.perPage;
    const end = start + 3 * grid.perPage;
    for (let i = 0; i < grid.cells.length; i++) {
      (grid.cells[i] as AlbumPrint).show(i >= start && i < end ? this.#entries[i] : undefined, picture);
    }
  }

  #restoreGridFocus() {
    const grid = this.#grid;
    if (!grid || !this.#gallery.visible) return;
    const index = this.#entries.findIndex((entry) => entry.id === this.#focusId);
    if (grid.cells.length) grid.focusIndex(index >= 0 ? index : grid.page * grid.perPage);
    else this.#surface.focusOn(this.#tabs.widgets[this.#tabs.selected]);
  }

  #showGallery() {
    this.#clearUrl();
    this.#picture.show(undefined);
    this.#returning = 0;
    this.#viewer.visible = false;
    this.#viewer.opacity = this.#viewer.motion().opacity.snap(1).value;
    const print = this.#picture.root;
    const motion = print.motion();
    print.dx = motion.dx.snap(0).value;
    print.dy = motion.dy.snap(0).value;
    print.scale = motion.scale.snap(1).value;
    print.opacity = motion.opacity.snap(1).value;
    this.#gallery.visible = true;
    this.#caption.visible = !!this.#counter;
    this.#empty.visible = !this.#entries.length;
    if (this.#grid) this.#grid.root.visible = !this.#empty.visible;
    this.#camera.root.visible = !!this.#journal && ALBUM_TABS[this.#tabs.selected].id === "photos";
  }

  #open(entry: Entry | undefined) {
    if (!entry) return;
    const opening = !this.#viewId;
    const anchor = opening && this.#gallery.visible && this.#anchor(entry);
    this.#viewId = this.#focusId = entry.id;
    this.#showViewer();
    this.#surface.focusOn(this.#picture);
    if (anchor) {
      const print = this.#picture.root;
      const dx = anchor.x - print.x - print.w / 2;
      const dy = anchor.y - print.y - print.h / 2;
      slideIn(print, dx, dy, MOTION.grow);
      print.motion().scale.tune(MOTION.grow, 0.9).snap(Math.min(0.88, anchor.w / print.w)).to(1);
      slideIn(this.#details, 0, 12, MOTION.grow);
    } else if (opening) popIn(this.#viewer, 0.94, MOTION.grow);
  }

  #anchor(entry: Entry) {
    const grid = this.#grid;
    const index = this.#entries.indexOf(entry);
    if (!grid || index < 0 || Math.floor(index / grid.perPage) !== grid.page) return null;
    const cell = grid.cells[index]?.root;
    if (!cell) return null;
    let x = cell.w / 2;
    let y = cell.h / 2;
    // All the grid's groups translate, including the spring-driven page strip.
    for (let quad: Quad | null = cell; quad && quad !== this.#sheet; quad = quad.parent) {
      x += quad.x + quad.dx;
      y += quad.y + quad.dy;
    }
    return { x, y, w: cell.w };
  }

  #returnPrint() {
    const entry = this.#entry;
    if (!entry) return;
    this.#surface.point(LEAVE);
    this.#surface.showFocus(false);
    this.#gallery.visible = true;
    this.#loadPage();
    const anchor = this.#anchor(entry);
    this.#returning = uiPreferences.reduceMotion ? SHORT_FADE : MOTION.rise;
    const print = this.#picture.root;
    if (anchor) {
      const dx = anchor.x - print.x - print.w / 2;
      const dy = anchor.y - print.y - print.h / 2;
      slideOut(print, dx, dy, MOTION.rise);
      if (!uiPreferences.reduceMotion) print.motion().scale.tune(MOTION.rise, 0.9).to(Math.min(0.88, anchor.w / print.w));
    }
    this.#viewer.motion().opacity.tune(MOTION.fade).to(0);
  }

  #step(delta: number) {
    const next = adjacentPrint(this.#entries, this.#viewId, delta);
    if (!next) return;
    this.#open(next);
    slideIn(this.#picture.root, delta * 25, 0, MOTION.fade);
  }

  #showViewer() {
    const entry = this.#entry;
    if (!entry) return;
    this.#gallery.visible = false;
    this.#caption.visible = false;
    this.#viewer.visible = true;
    this.#details.visible = !this.#picker.visible;
    const album = this.#reference?.album ?? this.#host.notebookAlbum;
    const doc = this.#host.notebook.state;
    this.#links = printLinks(entry, album, doc);
    this.#link.setCount(this.#links.length);
    const own = entry.kind === "photo";
    this.#heading = printTitle(entry);
    const fly = this.#links[0];
    const flyId = !own && fly ? doc.grants[fly.id]?.[1] ?? album : album;
    this.#date = notebookDate(entry.at);
    this.#placeName = isPlaceId(entry.place) ? placeInfo(entry.place).name : entry.place;
    this.#flyName = this.#host.notebookFlyName(flyId);
    this.#facts.invalidate();
    this.#quality.visible = !!entry.assessment;
    this.#quality.invalidate();
    if (entry.assessment) {
      if (this.#picture.entry !== entry) this.#stars.show(entry.assessment.score.stars);
    }
    else this.#stars.hide();
    const index = this.#entries.indexOf(entry);
    this.#previous.root.visible = this.#next.root.visible = this.#position.visible = !this.#picker.visible && this.#entries.length > 1;
    this.#previous.enabled = index > 0;
    this.#next.enabled = index + 1 < this.#entries.length;
    this.#positionText = WORDS.position(index + 1, this.#entries.length);
    this.#position.invalidate();
    this.#links.forEach((link, i) => {
      const button = this.#link.cells[i] as Button;
      button.label = link.name;
    });
    const choices = this.#reference ? [] : attachChoices(entry, doc, true);
    this.#attach.root.visible = choices.length > 0;
    this.#save.root.visible = this.#host.canSavePictures && !!entry.size;
    this.#save.label = this.#host.canSharePictures ? WORDS.share : WORDS.save;
    this.#save.icon = this.#host.canSharePictures ? "share" : "save";
    this.#remove.root.visible = own && !this.#reference;
    this.#viewerActions = [this.#attach, this.#save, this.#remove].filter((action) => action.root.visible);
    if (this.#picker.visible) for (const action of this.#viewerActions) action.root.visible = false;
    if (this.#picture.entry !== entry) {
      const reference = this.#reference;
      const journal = this.#journal;
      // The browser's Share action needs the data URL during the original press.
      const request = ++this.#urlRequest;
      this.#printUrl = null;
      this.#save.enabled = false;
      this.#picture.show(entry, async (row) => {
        const url = reference?.url ?? await journal?.picture(row) ?? null;
        if (this.#urlRequest === request) {
          this.#printUrl = url;
          this.#save.enabled = !!url;
        }
        return url;
      });
    }
    this.#layoutViewer();
  }

  #layoutViewer() {
    const entry = this.#entry;
    if (!entry) return;
    const { w, h, portrait, tv } = this.#layout;
    const pad = w < 340 ? 16 : 24;
    const bodyW = w - 2 * pad;
    const compact = !portrait && w < 560;
    const gapBetween = compact ? 14 : 24;
    const split = portrait ? bodyW : Math.round(bodyW * (compact ? 0.48 : 0.54));
    const mx = portrait ? pad : pad + split + gapBetween;
    const mw = portrait ? bodyW : bodyW - split - gapBetween;
    const tight = !portrait && h < 266;
    const factsHeight = tight ? 45 : compact || mw < 260 ? 62 : 48;
    const bodyY = 58;
    const nav = SIZE.target;
    const footer = this.#viewerActions.length ? SIZE.target + 12 : 6;
    const pictureArea = portrait ? Math.max(72, h - bodyY - nav - footer - 182 - (factsHeight - 48)) : h - bodyY - nav - footer - 12;
    const aspect = entry.size && entry.h > 0 ? entry.w / entry.h : 16 / 10;
    const pW = Math.min(tv ? 348 : split, split, Math.max(1, pictureArea - 18) * aspect + 18);
    const pH = Math.min(pictureArea, (pW - 18) / aspect + 18);
    const align = portrait ? (pictureArea - pH) / 2 : tight ? 0 : Math.min(14, (pictureArea - pH) / 2);
    const pictureY = bodyY + align;
    this.#picture.place(pad + (split - pW) / 2, pictureY, pW, pH);
    const navY = (portrait ? bodyY + pictureArea : pictureY + pH) + 4;
    const mid = pad + split / 2;
    this.#previous.place(mid - 76, navY, nav, nav);
    this.#next.place(mid + 76 - nav, navY, nav, nav);
    this.#place(this.#position, mid - 38, navY, 76, nav);
    const factsY = portrait ? navY + nav + 6 : tight ? 47 : bodyY;
    const scored = this.#quality.visible;
    this.#place(this.#facts, mx, factsY, mw, factsHeight);
    this.#stars.place(tight ? w - 104 : mx, tight ? 17 : factsY + factsHeight, 86, 22);
    const scoreY = factsY + factsHeight + (tight ? 0 : 24);
    const scoreHeight = tight ? 30 : 40;
    this.#place(this.#quality, mx, scoreY, mw, scoreHeight);
    const multi = this.#links.length > 1 ? 39 : 0;
    const linkY = scored ? scoreY + scoreHeight + 3 : factsY + factsHeight + 3;
    this.#link.place(mx + multi, linkY, mw - 2 * multi, 42);
    if (this.#picker.visible) {
      const choices = this.#choiceGrid;
      const single = choices?.cells.length === 1;
      const pickY = single && !portrait ? pictureY + Math.max(0, (pH - 88) / 2) : factsY;
      this.#place(this.#pickerTitle, mx + 8, pickY, mw - 16, 33);
      choices?.place(mx, pickY + 36, mw, single ? 56 : Math.max(50, h - pickY - 74));
    }
    const gap = 8;
    const actions = this.#viewerActions;
    const aw = Math.min(128, (bodyW - Math.max(0, actions.length - 1) * gap) / Math.max(1, actions.length));
    const ax = (w - actions.length * aw - Math.max(0, actions.length - 1) * gap) / 2;
    actions.forEach((action, i) => {
      const narrow = aw < 74;
      action.label = narrow ? "" : action === this.#attach ? WORDS.attach : action === this.#remove ? WORDS.remove
        : this.#host.canSharePictures ? WORDS.share : WORDS.save;
      action.place(ax + i * (aw + gap), h - footer, aw, SIZE.target);
    });
  }

  #pick() {
    const entry = this.#entry;
    if (!entry) return;
    const choices = attachChoices(entry, this.#host.notebook.state, true);
    if (!choices.length) return;
    this.#picker.visible = true;
    this.#surface.focus.remove(this.#picture);
    const rows = Math.min(choices.length, Math.max(1, Math.min(this.#layout.portrait ? 3 : 4, Math.floor((this.#layout.h - 164) / 52))));
    this.#choiceGrid = new Grid(this.#surface, "album:choices", {
      count: choices.length, columns: 1, rows, gap: 4, peek: false, dotsBelow: 3, pagingAtFoot: true,
      cell: (i, parent) => {
        const choice = choices[i];
        const row = new ListRow(this.#surface, `album:choice:${i}`, { icon: entryIcon(choice), label: choice.name }, parent);
        row.onActivate = () => { void this.#keep(entry, choice.id); };
        return row;
      },
    }, this.#picker);
    this.#showViewer();
    this.#choiceGrid.focusIndex(0);
    slideIn(this.#picker, 0, 12);
  }

  #closePicker() {
    if (!this.#picker.visible) return;
    this.#choiceGrid?.dispose();
    this.#choiceGrid = null;
    this.#picker.visible = false;
    this.#surface.focus.add(this.#picture);
    if (this.active) this.#showViewer();
    this.#surface.focusOn(this.#attach.focusable ? this.#attach : this.#picture);
  }

  async #keep(entry: Entry, id: string) {
    if (this.#busy) return;
    this.#busy = true;
    const kept = await this.#host.attachPicture(entry, id).catch(() => false);
    this.#busy = false;
    if (!this.active || this.#entry !== entry) return;
    this.#closePicker();
    this.#refresh(true);
    if (!this.#attach.focusable) this.#surface.focusOn(this.#picture);
    this.#toast.show({ icon: kept ? "check" : "home-notebook", text: kept ? WORDS.attached : WORDS.attachFailed });
  }

  #confirm() {
    const entry = this.#entry;
    const journal = this.#journal;
    if (!entry || !journal || entry.kind !== "photo" || this.#reference) return;
    this.#dialog.open({
      text: this.#links.length ? WORDS.removeAttached : WORDS.removePrint,
      icon: "bin", actionLabel: WORDS.remove, cancel: WORDS.cancel,
    });
    this.#dialog.action.onActivate = () => {
      this.#dialog.close();
      void journal.remove(entry).catch(() => {}).then(() => {
        if (!this.active || this.#journal !== journal || this.#entry !== entry) return;
        if (journal.entries.includes(entry)) this.#toast.show({ icon: "bin", text: WORDS.removeFailed });
        else this.#refresh(true);
      });
    };
  }

  #handOn() {
    const entry = this.#entry;
    const url = this.#printUrl;
    if (!entry || !url) return;
    const share = this.#host.canSharePictures;
    const image = this.#picture.image;
    const print = share && image ? postcard(image, this.#heading, [this.#placeName, this.#date].filter(Boolean).join(" · ")) : null;
    void handOn(print ?? url, entry.at, share).catch(() => "failed" as const).then((result) => {
      if (this.active && this.#entry === entry) this.#toast.show({ icon: result === "failed" ? "save" : "check", text: WORDS[result] });
    });
  }

  #clearUrl() {
    this.#urlRequest++;
    this.#printUrl = null;
  }

  #arrow(id: string, icon: IconId, action: () => void) {
    const arrow = new IconBubble(this.#surface, `album:${id}`, { icon }, this.#viewer);
    this.#surface.focus.remove(arrow);
    arrow.onActivate = action;
    return arrow;
  }

  #card(id: string, parent: Quad, paint: Parameters<Kit["layer"]["card"]>[3]) {
    const card = this.#surface.kit.layer.card(`album:${id}`, 1, 1, paint, parent);
    card.hittable = false;
    return card;
  }

  #place(card: Card, x: number, y: number, w: number, h: number) {
    this.#surface.kit.layer.resizeCard(card, w, h);
    card.place(x, y, w, h);
  }
}
