// Home (docs/design.md, "Structure"): the tiles over the dimmed world, which
// keeps living behind them. A tile opens by growing into its screen while the
// rest dims, and that screen closes back into it. Back returns to Play (on
// the Apple TV, Back here leaves for the system, as tvOS expects: the host
// takes it before the game sees it).

import { Button, DIM, Glass, Group, KIT_HIT, LabelPill, MOTION, Panel, Scrim, StampEmblem, Target, Tile, Tween, TYPE, easeInOut, lines, measure, paragraph, uiPreferences, write } from "@fly/ui";
import type { ButtonOptions, Card, IconId, Kit, Quad, Sprite, Surface } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import { TV_FRAME } from "../../display.ts";
import type { Frame } from "../../display.ts";
import type { Entry, Journal } from "../../journal/store.ts";
import { LESSONS_UNLOCK } from "../../lessons/catalog.ts";
import { ENTRY_BY_ID } from "../../notebook/catalog.ts";
import type { NotebookEntry } from "../../notebook/catalog.ts";
import { nextSeals, sealOf } from "../../notebook/notebook.ts";
import type { Notebook, Seal } from "../../notebook/notebook.ts";
import { PLACES, placeInfo } from "../../places/catalog.ts";
import type { PlaceId } from "../../places/catalog.ts";
import { read, write as save } from "../../settings.ts";
import type { Storage } from "../../settings.ts";
import { sealDescription, sealProgress } from "../seals.ts";
import { dailyRows, entryIcon, momentLabel } from "../screens/notebook-model.ts";
import { chapterTint, homeIcon, homeNext, homePrint, homeRibbon, homeSeal } from "./home-previews.ts";
import type { BadgeState } from "./hud.ts";
import type { Point, ScreenId, Shell } from "../screens/types.ts";
import { KitScreen } from "./screen.ts";
import type { SoonScreen } from "./soon.ts";
import { STRINGS } from "../strings.ts";

export type HomeTileId = keyof typeof STRINGS.home;

const WORDS = STRINGS.homeDaily;

const TILES: readonly { id: HomeTileId; icon: IconId }[] = [
  { id: "fly", icon: "home-fly" },
  { id: "notebook", icon: "home-notebook" },
  { id: "album", icon: "home-album" },
  { id: "places", icon: "home-places" },
  { id: "lessons", icon: "home-lessons" },
  { id: "visit", icon: "home-visit" },
  { id: "watch", icon: "home-watch" },
  { id: "settings", icon: "home-settings" },
];

type HomeHost = Shell & {
  readonly notebook: Notebook;
  readonly notebookAlbum: string;
  readonly homeJournal: Pick<Journal, "changes" | "entries" | "picture"> | null;
  readonly homeBadge: BadgeState;
  trySighting(entry: NotebookEntry): void;
};

type ViewKey = "notebook" | "album" | "places" | "lessons";

const FLAG_ROOM = 13;
const namesItsAction = (id: HomeTileId) => id === "visit" || id === "watch";
const VIEW_KEYS: readonly ViewKey[] = ["notebook", "album", "places", "lessons"];
const VIEWED: Partial<Record<ScreenId, ViewKey>> = {
  notebook: "notebook", album: "album", places: "places", lessons: "lessons",
};
class HomeButton extends Button {
  readonly #hit: Target;
  constructor(surface: Surface, id: string, options: ButtonOptions, parent: Quad) {
    super(surface, id, options, parent);
    this.#hit = this.layer.add(new Target(), this.root).is(KIT_HIT, 0, 0, id);
    this.#hit.owner = surface.owner;
  }

  protected override layout(w: number, h: number) {
    super.layout(w, h);
    this.#hit.place(0, 0, w, h);
  }
}

const LEAVE = { type: "leave", x: 0, y: 0, dx: 0, dy: 0, tap: false, hit: null } as const;

export class HomeScreen extends KitScreen {
  readonly id = "home";
  readonly tiles: Tile[] = [];
  readonly #scrim = new Scrim(...DIM.color, 0);
  /** The glass a tile grows into its screen as, and shrinks back from. */
  readonly #grower = new Glass();
  readonly #growingArt: Sprite;
  readonly #growingLabel: LabelPill;
  readonly #grow = new Tween(0);
  readonly #soon: SoonScreen;
  /** Where a screen's pane is, to grow into: null for the whole screen (the game knows its screens). */
  paneOf: (screen: ScreenId) => { x: number; y: number; w: number; h: number } | null = () => null;
  /** The tile the open screen grew from, to close back into. */
  #from = -1;
  #opening: ScreenId | null = null;
  #destination: ScreenId | null = null;
  #growTile = -1;
  #growArtW = 0;
  #growArtH = 0;
  #x0 = 0;
  #y0 = 0;
  #w0 = 0;
  #h0 = 0;
  #x1 = 0;
  #y1 = 0;
  #w1 = 0;
  #h1 = 0;
  readonly #whole = { x: 0, y: 0, w: 0, h: 0 };
  readonly #fallbackPane = { x: 0, y: 0, w: 0, h: 0 };

  readonly #host: HomeHost;
  readonly #store: Storage | null;
  readonly #loadPostcard: (place: PlaceId) => Promise<HTMLImageElement>;
  readonly #chrome: Group;
  readonly #desk: Panel;
  readonly #dailyGlass = new Glass();
  readonly #footerGlass = new Glass();
  readonly #play: HomeButton;
  readonly #footer: Card;
  readonly #dailyHeading: Card;
  readonly #daily: { card: Card; button: HomeButton; silhouette: Sprite }[] = [];
  readonly #dayStamp: StampEmblem;
  #upcoming: Notebook["upcoming"];
  /** With the day's three done, the next envelope on the road, under tomorrow's silhouettes: something to work towards now. */
  #next?: Seal;
  #dailyBox = { x: 0, y: 0, inset: 0, row: 0 };
  #day = "";
  readonly #previews = new Map<HomeTileId, Card>();
  readonly #ribbons = new Set<ViewKey>();
  #rows: ReturnType<typeof dailyRows> = [];
  #notebook: Notebook | null = null;
  #revision = -1;
  #count = 0;
  #lessonSeal?: Seal;
  /** The sightings that count towards the lessons opening (not the quiet ones every fly gives by itself). */
  #locked = true;
  #placesValue = "";
  #journal: HomeHost["homeJournal"] = null;
  #journalChanges = -1;
  #print: HTMLImageElement | null = null;
  #printEntry: Entry | undefined;
  #printRequest = 0;
  #postcard: HTMLImageElement | null = null;
  #place: PlaceId | null = null;
  #owner = "";
  #seen: Record<string, unknown> = {};
  #name = "";
  #activity = "";
  #colour = "";
  #needs: readonly IconId[] = [];
  #minute = -1;
  #clock = "";
  #date = "";
  #backgroundDown = false;
  #touch = false;

  constructor(shell: HomeHost, kit: Kit, soon: SoonScreen, store: Storage | null, postcard: (place: PlaceId) => Promise<HTMLImageElement>) {
    super(shell, kit, "home", "row");
    this.#host = shell;
    this.#store = store;
    this.#loadPostcard = postcard;
    this.#soon = soon;
    const layer = kit.layer;
    layer.add(this.#scrim, this.surface.content);
    this.#scrim.motion().opacity.tune(MOTION.fade);
    this.#chrome = layer.add(new Group(), this.surface.content);
    this.#desk = new Panel(this.surface, "home:desk", { radius: 23 }, this.#chrome);
    this.#desk.glass.tint(0.87, 0.96, 0.98);
    layer.add(this.#dailyGlass, this.#chrome);
    this.#dailyGlass.radius = 15;
    this.#dailyGlass.solid = true;
    this.#dailyGlass.tint(0.92, 0.98, 1);
    layer.add(this.#footerGlass, this.#chrome);
    this.#footerGlass.radius = 16;
    this.#footerGlass.solid = true;
    this.#footerGlass.tint(0.84, 0.96, 0.98);
    TILES.forEach((t, i) => {
      const tile = new Tile(this.surface, t.id, { icon: t.icon, label: STRINGS.home[t.id], labelled: namesItsAction(t.id) }, this.#chrome);
      tile.group = "tiles";
      tile.onActivate = () => this.#choose(i);
      this.tiles.push(tile);
      if (i < 5) {
        this.#previews.set(t.id, this.#card(t.id, tile.root, (g, w, h) => this.#paintTile(g, w, h, t.id)));
        tile.sprite.visible = false;
      }
    });
    this.#dailyHeading = this.#card("today-title", this.#chrome, (g, w, h) => {
      const heading = this.#upcoming ? WORDS.tomorrow : WORDS.today;
      paragraph(g, heading, 0, h / 2, w - (this.#day ? 36 : 28), {
        size: w < 180 ? TYPE.min : TYPE.label, lines: 2, leading: 1,
      });
      if (!this.#day && this.#rows.length) {
        write(g, `${this.#rows.filter((row) => row.checked).length}/${this.#rows.length}`, w, h / 2, { size: TYPE.min, align: "right", ink: "soft" });
      }
    });
    this.#dayStamp = new StampEmblem(this.surface, "today-stamp", {
      icon: "stamp-today", earned: true, focusable: false,
    }, this.#chrome);
    this.#dayStamp.root.visible = false;
    for (let i = 0; i < 3; i++) {
      const card = this.#card(`today-${i}`, this.#chrome, (g, w, h) => {
        if (this.#upcoming) {
          if (i === 0) write(g, STRINGS.notebook.unseen, this.#upcoming.entries.length * 34 + 4, h / 2, { size: TYPE.caption, ink: "soft" });
          const next = this.#next;
          if (i === 1 && next) homeNext(g, w, h, next);
          return;
        }
        const row = this.#rows[i];
        if (!row && i > 0) return;
        const text = row?.entry.name ?? WORDS.empty;
        const size = w < 125 ? TYPE.min : TYPE.caption;
        const icon = w < 120 ? 18 : 24;
        const left = icon + 4;
        const hasIcon = row && w >= 84 && lines(g, text, w - left, size, 2).join(" ") === text;
        if (hasIcon) {
          g.globalAlpha = row.checked ? 1 : 0.58;
          homeIcon(g, entryIcon(row.entry), 0, (h - icon) / 2, icon);
          g.globalAlpha = 1;
        }
        const x = hasIcon ? left : 0;
        paragraph(g, text, x, h / 2, w - x, { size, lines: 2, leading: 1.1 });
      });
      const silhouette = layer.sprite(kit.icon("entry-unseen"), this.#chrome);
      silhouette.silhouette = true;
      silhouette.tint(0.21, 0.31, 0.35);
      silhouette.opacity = 0.8;
      silhouette.visible = false;
      const button = new HomeButton(this.surface, `try-${i}`, { label: WORDS.try, labelSize: TYPE.caption }, this.#chrome);
      button.onActivate = () => {
        if (this.#opening) return;
        const moment = this.#upcoming ? this.#next?.moment : undefined;
        if (moment) {
          this.#host.trySighting(moment);
          return;
        }
        const row = this.#rows[i];
        if (row && !row.checked) this.#host.trySighting(row.entry);
      };
      this.#daily.push({ card, button, silhouette });
    }
    this.#footer = this.#card("footer", this.#chrome, (g, w, h) => {
      const half = Math.min(142, w * 0.50);
      write(g, this.#clock, 0, h / 2 - 9, { size: TYPE.label, width: half });
      write(g, this.#date, 0, h / 2 + 10, { size: TYPE.min, ink: "soft", width: half });
      g.fillStyle = "#8bbac4";
      g.fillRect(half, h / 2 - 12, 1, 24);
      write(g, this.#name || STRINGS.home.fly, half + 10, h / 2 - 9, { size: TYPE.caption, width: w - half - 10 });
      const activity = this.#activity;
      write(g, activity && activity[0].toUpperCase() + activity.slice(1), half + 10, h / 2 + 10, {
        size: TYPE.min, ink: "soft", width: w - half - 10,
      });
    });
    this.#play = new HomeButton(this.surface, "play", { label: WORDS.play, primary: true, labelSize: TYPE.label }, this.#chrome);
    this.#play.semantic = { name: WORDS.backToFly };
    this.#play.onActivate = () => { if (!this.#opening) this.shell.play(); };
    layer.add(this.#grower, this.surface.root);
    this.#growingArt = layer.sprite(kit.icon(TILES[0].icon), this.#grower);
    this.#growingLabel = new LabelPill(kit, this.id, "growing-label", this.#grower);
    this.#grower.visible = false;
  }

  override get pane() { return this.#whole; }
  get growerPane() { return this.#grower.visible ? this.#grower : null; }

  /** The tile with this id, for the first-launch glow and tests. */
  tile(id: HomeTileId) {
    return this.tiles[TILES.findIndex((t) => t.id === id)];
  }

  layout(frame: Frame) {
    const { width: W, height: H } = frame.design;
    const safe = frame.safe;
    this.#scrim.place(0, 0, W, H);
    const tvX = frame === TV_FRAME ? W * 0.05 : 0;
    const tvY = frame === TV_FRAME ? H * 0.05 : 0;
    const left = Math.max(tvX, safe.left) + 8;
    const top = Math.max(tvY, safe.top) + 8;
    const right = W - Math.max(tvX, safe.right) - 8;
    const bottom = H - Math.max(tvY, safe.bottom) - 8;
    const usableW = right - left;
    const usableH = bottom - top;
    const portrait = usableW < usableH * 0.9;
    const short = usableH < 368;
    const flyAbove = portrait || short;
    const w = Math.min(usableW, short ? 550 : portrait ? 416 : Math.min(432, usableW * 0.62));
    const pad = w < 335 ? 8 : 12;
    const gap = w < 335 ? 7 : 12;
    const footer = 51;
    const row = 39;
    const dailyH = 31 + 3 * row + 4;
    const gridW = short ? Math.floor(w * 0.64) - pad : w - 2 * pad;
    const columns = !short && gridW < 265 ? 3 : 4;
    const rows = Math.ceil(this.tiles.length / columns);
    const tileW = Math.floor((gridW - (columns - 1) * gap) / columns);
    const gridHeight = short
      ? Math.min(160, usableH - footer - 3 * pad)
      : usableH - dailyH - footer - 4 * pad;
    const pitch = Math.min(short ? 77 : portrait ? 81 : 96, Math.max(72, Math.floor(gridHeight / rows)));
    const tileH = pitch - (frame.coarse ? 35 : 41);
    const dailyY = short ? pad : rows * pitch + pad - (frame.coarse ? 0 : 4);
    const dailyX = short ? gridW + 2 * pad : pad;
    const dailyW = w - dailyX - pad;
    const footerY = short ? Math.max(dailyH, rows * pitch) + 2 * pad : dailyY + dailyH + pad;
    const h = footerY + footer;
    const x = flyAbove ? (left + right - w) / 2 : right - w;
    const y = flyAbove ? bottom - h : top + (usableH - h) / 2;
    this.#chrome.place(x, y, w, h);
    this.#desk.place(0, 0, w, footerY - 4);
    this.#fallbackPane.x = left;
    this.#fallbackPane.y = top;
    this.#fallbackPane.w = usableW;
    this.#fallbackPane.h = usableH;
    this.#whole.x = x;
    this.#whole.y = y;
    this.#whole.w = w;
    this.#whole.h = h;
    this.tiles.forEach((tile, i) => {
      tile.label.size = frame.coarse ? TYPE.min : TYPE.caption;
      tile.label.padding = frame.coarse ? 2 : 7;
      tile.label.height = frame.coarse ? 22 : 26;
      tile.label.maxWidth = tileW + gap - 4;
      const id = TILES[i].id;
      const label = STRINGS.home[id];
      const short = id === "notebook" ? STRINGS.homeDaily.notes : id === "settings" ? STRINGS.homeDaily.setup : label;
      tile.label.text = measure(this.kit.g, label, tile.label.size) + 2 * tile.label.padding > tile.label.maxWidth ? short : label;
      if (short !== label) tile.semantic = { ...tile.semantic, name: label };

      tile.place(pad + (i % columns) * (tileW + gap), pad + Math.floor(i / columns) * pitch, tileW, tileH);
      const preview = this.#previews.get(TILES[i].id);
      if (preview) {
        const ribbonRoom = TILES[i].id !== "fly" ? FLAG_ROOM : 0;
        this.#placeCard(preview, 0, -ribbonRoom, tileW, tileH + ribbonRoom);
      }
    });
    this.#dailyGlass.place(dailyX, dailyY, dailyW, dailyH);
    const inset = dailyW < 145 ? 6 : 9;
    const tryWidth = short || dailyW < 145 ? 44 : 52;
    this.#placeCard(this.#dailyHeading, dailyX + inset, dailyY, dailyW - 2 * inset, 31);
    // Pressed over the card's corner, as big as the heading lets it be without reaching the first row.
    this.#dayStamp.place(dailyX + dailyW - inset - 44, dailyY - 12, 44, 44);
    for (const [i, { card, button }] of this.#daily.entries()) {
      const y = dailyY + 31 + i * row;
      this.#placeCard(card, dailyX + inset, y, Math.max(1, dailyW - tryWidth - 2 * inset - 4), row - 2);
      button.place(dailyX + dailyW - tryWidth - inset, y, tryWidth, 36);
    }
    this.#dailyBox = { x: dailyX + inset, y: dailyY + 31, inset, row };
    this.#placeSilhouettes();
    this.#footerGlass.place(0, footerY, w, footer);
    this.#placeCard(this.#footer, pad, footerY, w - 2 * pad - 79, footer);
    this.#play.place(w - pad - 76, footerY + 6, 76, 39);
  }

  /** Tomorrow's three sit side by side on the first line, each in its chapter's colour, so a shape and a colour hint at it. */
  #placeSilhouettes() {
    const { x, y } = this.#dailyBox;
    for (const [i, { silhouette }] of this.#daily.entries()) silhouette.place(x + i * 34, y + 4, 28, 28);
  }

  #card(id: string, parent: Quad, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const card = this.kit.layer.card(`home:${id}`, 1, 1, paint, parent);
    card.hittable = false;
    return card;
  }

  #placeCard(card: Card, x: number, y: number, w: number, h: number) {
    this.kit.layer.resizeCard(card, w, h);
    card.place(x, y, w, h);
  }

  #paintTile(g: CanvasRenderingContext2D, w: number, h: number, id: HomeTileId) {
    const icon = TILES.find((tile) => tile.id === id)!.icon;
    g.save();
    if (id !== "fly" && id !== "notebook") {
      g.translate(0, FLAG_ROOM);
      h -= FLAG_ROOM;
    }
    const size = Math.min(w - 11, h * 0.74);
    if (id === "lessons" && this.#lessonSeal) {
      homeSeal(g, w, h, this.#lessonSeal);
    } else if (id === "album" && this.#print) {
      homePrint(g, this.#print, w, h);
    } else if (id === "places" && this.#postcard && this.#place) {
      const { name } = placeInfo(this.#place);
      const caption = w >= 85 ? name : name.split(" ")[0];
      homePrint(g, this.#postcard, w, h, measure(g, caption, TYPE.min) <= w - 8 ? caption : "");
    } else if (id === "notebook") {
      const tileH = h - FLAG_ROOM;
      const s = Math.min(tileH * 0.50, w * 0.38);
      homeIcon(g, icon, w * 0.28 - s / 2, Math.max(21, FLAG_ROOM + (tileH - s - 16) / 2), s);
      write(g, String(this.#count), w * 0.71, h - 24, { size: TYPE.min, align: "center", width: w * 0.49 });
      const d = Math.min(tileH * 0.28, 16);
      this.#rows.forEach(({ entry, checked }, i) => {
        g.globalAlpha = checked ? 1 : 0.52;
        homeIcon(g, entryIcon(entry), (w - this.#rows.length * d) / 2 + i * d, h - d - 2, d);
      });
      g.globalAlpha = 1;
    } else {
      homeIcon(g, icon, (w - size) / 2, (h - size) / 2, size);
      if (id === "fly") {
        const dot = g.createRadialGradient(12, 9, 1, 15, 13, 8);
        dot.addColorStop(0, "#fff");
        dot.addColorStop(1, this.#colour || "#71b6d3");
        g.fillStyle = dot;
        g.beginPath();
        g.arc(14, 13, 8, 0, 2 * Math.PI);
        g.fill();
        this.#needs.forEach((need, i) => homeIcon(g, need, w - 19, 5 + i * 15, 15));
      }
    }
    g.restore();
    if (this.#ribbons.has(id as ViewKey)) homeRibbon(g, w);
  }

  #refresh() {
    const { notebook, notebookAlbum, homeJournal, homeBadge, here } = this.#host;
    const ownerChanged = this.#owner !== notebookAlbum;
    let contentsChanged = ownerChanged;
    if (ownerChanged) {
      this.#owner = notebookAlbum;
      this.#seen = read(this.#store, this.#seenKey) ?? {};
    }
    const locked = !notebook.isUnlocked(LESSONS_UNLOCK);
    if (ownerChanged || this.#notebook !== notebook || this.#revision !== notebook.revision || this.#locked !== locked) {
      contentsChanged = true;
      const lockChanged = this.#locked !== locked;
      const opened = !ownerChanged && this.#notebook === notebook && lockChanged && !locked;
      this.#notebook = notebook;
      this.#revision = notebook.revision;
      const countChanged = this.#count !== notebook.count;
      this.#count = notebook.count;
      this.#locked = locked;
      this.#lessonSeal = sealOf(notebook.state, LESSONS_UNLOCK);
      this.#placesValue = PLACES.filter(({ id }) => id !== "picnic" && notebook.isUnlocked(id)).map(({ id }) => id).join(",");
      this.tile("notebook").semantic = { name: STRINGS.home.notebook, value: WORDS.count(this.#count), description: this.#ribbons.has("notebook") ? WORDS.fresh : undefined };
      const previous = this.#rows;
      this.#rows = dailyRows(notebook.state);
      const date = notebook.state.today?.date;
      const day = date && notebook.state.stamps.includes(`day:${date}`) ? `day:${date}` : "";
      const upcoming = day ? notebook.upcoming : undefined;
      const modeChanged = day !== this.#day || upcoming !== this.#upcoming;
      this.#day = day;
      this.#upcoming = upcoming;
      this.#dayStamp.root.visible = !!day;
      if (modeChanged) this.#dayStamp.semantic = {
        name: STRINGS.notebook.dailyStamp,
        description: upcoming && WORDS.tomorrowSummary(upcoming.entries.length),
      };
      let dayChanged = modeChanged;
      const next = upcoming ? nextSeals(notebook.state, 1)[0] : undefined;
      const nextChanged = next?.id !== this.#next?.id || next?.have !== this.#next?.have || next?.moment !== this.#next?.moment;
      this.#next = next;
      for (const [i, { card, button, silhouette }] of this.#daily.entries()) {
        const row = this.#rows[i];
        const was = previous[i];
        if (!ownerChanged && !modeChanged && !nextChanged && row?.entry === was?.entry && row?.checked === was?.checked) continue;
        dayChanged = true;
        const hidden = upcoming && ENTRY_BY_ID[upcoming.entries[i]];
        silhouette.visible = !!hidden;
        if (hidden) {
          silhouette.image = this.kit.icon(entryIcon(hidden));
          silhouette.tint(...chapterTint(hidden.chapter));
        }
        card.visible = upcoming ? i === 0 || (i === 1 && !!next) : !!row || i === 0;
        card.invalidate();
        const nextRow = !!upcoming && i === 1 && !!next?.moment;
        button.root.visible = nextRow || (!upcoming && !!row);
        button.enabled = nextRow || (!!row && !row.checked);
        button.label = !nextRow && row?.checked ? "✓" : WORDS.try;
        button.semantic = nextRow ? { name: WORDS.tryEntry(momentLabel(next!.moment!)), description: sealDescription(next!) } : row && {
          name: row.checked ? row.entry.name : WORDS.tryEntry(row.entry.name),
          description: row.checked ? WORDS.seen : row.entry.hint,
        };
      }
      if (this.surface.focus.current && !this.surface.focus.current.focusable) this.#focusFirstSighting();
      if (dayChanged) this.#dailyHeading.invalidate();
      if (dayChanged || countChanged) this.#previews.get("notebook")?.invalidate();
      if (countChanged || lockChanged || ownerChanged) this.#previews.get("lessons")?.invalidate();
      const lessonSeal = this.#lessonSeal;
      this.tile("lessons").semantic = lessonSeal ? {
        name: STRINGS.home.lessons, description: sealDescription(lessonSeal), value: sealProgress(lessonSeal),
      } : undefined;
      if (opened) this.tile("lessons").glow();
      this.shell.menuChanged?.();
    }
    if (ownerChanged || this.#journal !== homeJournal || this.#journalChanges !== (homeJournal?.changes ?? -1)) {
      contentsChanged = true;
      this.#journal = homeJournal;
      this.#journalChanges = homeJournal?.changes ?? -1;
      const entry = homeJournal?.entries.findLast((entry) => entry.size > 0);
      if (entry !== this.#printEntry || ownerChanged) {
        this.#print = null;
        this.#printEntry = entry;
        this.#previews.get("album")?.invalidate();
        const request = ++this.#printRequest;
        if (entry && homeJournal) void homeJournal.picture(entry).then((url) => {
          if (!url || request !== this.#printRequest) return;
          const image = new Image();
          image.onload = () => {
            if (request !== this.#printRequest) return;
            this.#print = image;
            this.#previews.get("album")?.invalidate();
          };
          image.src = url;
        }).catch(() => {});
      }
    }
    if (this.#place !== here) {
      this.#place = here;
      this.#postcard = null;
      this.#previews.get("places")?.invalidate();
      void this.#loadPostcard(here).then((image) => {
        if (this.#place !== here) return;
        this.#postcard = image;
        this.#previews.get("places")?.invalidate();
      }).catch(() => {});
    }
    if (contentsChanged) this.#refreshRibbons();
    const { colour, needs, name, activity } = homeBadge;
    if (colour !== this.#colour || needs.length !== this.#needs.length || needs[0] !== this.#needs[0] || needs[1] !== this.#needs[1] || needs[2] !== this.#needs[2]) {
      this.#colour = colour;
      this.#needs = [...needs];
      this.#previews.get("fly")?.invalidate();
    }
    const minute = Math.floor(Date.now() / 60_000);
    if (minute !== this.#minute || name !== this.#name || activity !== this.#activity) {
      if (minute !== this.#minute) {
        const date = new Date(minute * 60_000);
        this.#clock = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        this.#date = date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
        this.#minute = minute;
      }
      this.#name = name;
      this.#activity = activity;
      this.#play.semantic = { name: WORDS.backToFly, description: [name, activity].filter(Boolean).join(", ") };
      this.#footer.invalidate();
    }
  }

  get #seenKey() { return `flies.home.viewed.${this.#owner}`; }

  #viewedValue(id: ViewKey) {
    switch (id) {
      case "notebook": return this.#count;
      case "album": return this.#printEntry?.at ?? 0;
      case "places": return this.#placesValue;
      case "lessons": return this.#locked ? "" : LESSONS_UNLOCK;
    }
  }

  #refreshRibbons() {
    for (const id of VIEW_KEYS) {
      const value = this.#viewedValue(id);
      const fresh = this.#isFresh(id, value);
      if (fresh === this.#ribbons.has(id)) continue;
      if (fresh) this.#ribbons.add(id);
      else this.#ribbons.delete(id);
      this.#previews.get(id)?.invalidate();
      const tile = this.tile(id);
      if (id !== "lessons" || !this.#locked) tile.semantic = {
        name: STRINGS.home[id],
        value: id === "notebook" ? WORDS.count(this.#count) : undefined,
        description: fresh ? WORDS.fresh : undefined,
      };
    }
  }

  #isFresh(id: ViewKey, value: string | number) {
    if (id === "album") {
      const viewedAt = this.#seen.album;
      return Number(value) > (typeof viewedAt === "number" ? viewedAt : 0);
    }
    return !!value && this.#seen[id] !== value;
  }

  markViewed(screen: ScreenId, photoId?: string) {
    const id = VIEWED[screen];
    if (!id) return;
    this.#refresh();
    if (id === "album" && photoId && photoId !== this.#printEntry?.id) return;
    const value = this.#viewedValue(id);
    if (!this.#isFresh(id, value)) return;
    this.#seen[id] = value;
    save(this.#store, this.#seenKey, this.#seen);
    this.#refreshRibbons();
  }

  focusToday() {
    this.#focusFirstSighting();
    this.#dailyGlass.motion().opacity.tune(MOTION.fade).snap(uiPreferences.reduceMotion ? 1 : 0.55).to(1);
  }

  #focusFirstSighting() {
    this.surface.focusOn(this.#daily.find(({ button }) => button.focusable)?.button ?? this.tile("notebook"));
  }

  /** What the glass grows to: the screen's own pane, or the whole screen. */
  #growTo(screen: ScreenId) {
    const r = this.paneOf(screen) ?? this.#fallbackPane;
    this.#x1 = r.x;
    this.#y1 = r.y;
    this.#w1 = r.w;
    this.#h1 = r.h;
  }

  override enter() {
    // Back from a screen a tile grew into: it closes back into that tile, from where that screen's pane was.
    if (this.#from >= 0) {
      this.surface.focusOn(this.tiles[this.#from]);
      this.#growTo(this.#destination ?? "home");
      this.#start(this.#from, false);
      this.#from = -1;
    }
    this.#opening = null;
  }

  /** Play took over from a screen Home opened: nothing to close back into. */
  forget() {
    this.#from = -1;
  }

  /** A touch screen has no hover to name a tile: there they're all named. */
  labelAll(on: boolean) {
    if (on === this.#touch) return;
    this.#touch = on;
    this.tiles.forEach((tile, i) => { tile.labelled = on || namesItsAction(TILES[i].id); });
  }

  override show() {
    super.show();
    this.#scrim.motion().opacity.to(0.21);
    this.#refresh();
    this.#grower.visible = false;
    this.#chrome.motion().opacity.snap(1);
  }

  override hide() {
    super.hide();
    this.surface.point(LEAVE);
    this.#backgroundDown = false;
    if (this.#opening) this.#from = -1;
    this.#opening = null;
    this.#grow.snap(0);
    this.#finishGrow();
    this.#scrim.motion().opacity.to(0);
  }

  override press(button: RemoteButton, repeat: boolean) {
    if (this.#opening && button !== "back") return;
    this.surface.point(LEAVE);
    super.press(button, repeat);
  }

  override point(p: Point) {
    if (this.#opening) return;
    const { x, y, w, h } = this.#whole;
    const uncovered = !p.hit && (p.x < x || p.x > x + w || p.y < y || p.y > y + h);
    if (p.type === "down") {
      this.#backgroundDown = uncovered;
      const widget = this.surface.widgets.get(p.hit?.id ?? "");
      if (widget?.focusable) this.surface.focusOn(widget);
    }
    if (p.type === "up" && p.tap && this.#backgroundDown && uncovered) this.shell.play();
    else super.point(p);
    if (p.type === "up" || p.type === "cancel") {
      this.#backgroundDown = false;
      if (this.#touch) this.surface.point(LEAVE);
    }
  }

  override update(dt: number): boolean {
    if (this.shown) {
      this.#refresh();
      if (this.#day && !this.#seen[this.#day]) {
        this.#seen[this.#day] = true;
        save(this.#store, this.#seenKey, this.#seen);
        this.#dayStamp.land();
      }
    }
    const g = this.#grow;
    if (!g.settled) {
      if (uiPreferences.reduceMotion) g.snap(g.target);
      else g.step(dt);
      const k = g.value;
      const grower = this.#grower;
      grower.place(this.#x0 + (this.#x1 - this.#x0) * k, this.#y0 + (this.#y1 - this.#y0) * k, this.#w0 + (this.#w1 - this.#w0) * k, this.#h0 + (this.#h1 - this.#h0) * k);
      grower.radius = 20 + 10 * k;
      const art = this.#growingArt;
      const scale = 1 + 0.6 * k;
      const w = this.#growArtW * scale;
      const h = this.#growArtH * scale;
      art.place((grower.w - w) / 2, (grower.h - h) / 2, w, h);
      art.opacity = Math.max(0, 1 - 2.5 * k);
      const label = this.#growingLabel.root;
      label.x = (grower.w - label.w) / 2;
      label.y = Math.min(Math.max(this.#h0, (grower.h + h) / 2) + 8,
        this.#fallbackPane.y + this.#fallbackPane.h - grower.y - label.h);
      label.motion().opacity.snap(art.opacity);
      // Growing, the other tiles dim away; shrinking, the glass fades into the tile as it lands.
      const opening = this.#opening !== null;
      // The board fades together so the footer follows the tiles.
      this.#chrome.motion().opacity.snap(opening ? 1 - 0.85 * k : 1 - 0.85 * Math.min(1, k * 1.4));
      if (g.settled) {
        if (opening) this.#open(this.#opening!);
        else {
          this.#finishGrow();
          this.#chrome.motion().opacity.snap(1);
        }
      }
    }
    return super.update(dt);
  }

  #choose(i: number) {
    if (this.#opening) return;
    const id = TILES[i].id;
    // Watch is the screensaver at once: there's no screen to grow into.
    if (id === "watch") {
      this.shell.watch();
      return;
    }
    this.#opening = this.#destination = this.#target(id);
    this.#from = i;
    this.#growTo(this.#opening);
    this.#start(i, true);
  }

  /** The screen a tile opens: its own, the nearest that exists, or a placeholder. */
  #target(id: HomeTileId): ScreenId {
    switch (id) {
      case "fly":
        if (this.shell.openFlyBook) return "fly-book";
        break;
      case "notebook":
        return "notebook";
      case "album":
        return "album";
      case "places":
        return "places";
      case "lessons":
        return "lessons";
      case "settings":
        return "settings";
      case "visit":
        if (this.shell.canPlayOnline) return "online";
        break;
    }
    const tile = TILES.find((t) => t.id === id)!;
    this.#soon.about(tile.icon, STRINGS.home[id]);
    return "soon";
  }

  #start(i: number, opening: boolean) {
    if (uiPreferences.reduceMotion) {
      this.#grow.snap(opening ? 1 : 0);
      this.#grower.visible = false;
      if (opening && this.#opening) this.#open(this.#opening);
      return;
    }
    this.#finishGrow();
    const preview = this.#previews.get(TILES[i].id);
    (preview ?? this.tiles[i].sprite).visible = false;
    this.#growTile = i;
    this.#growingArt.image = preview?.image ?? this.kit.icon(TILES[i].icon);
    const label = this.tiles[i].label;
    label.root.visible = false;
    this.#growingLabel.size = label.size;
    this.#growingLabel.padding = label.padding;
    this.#growingLabel.height = label.height;
    this.#growingLabel.maxWidth = label.maxWidth;
    this.#growingLabel.text = label.text;
    const tile = this.tiles[i].root;
    this.#growingLabel.placeAt(tile.w / 2, tile.h + 8);
    this.#x0 = this.#chrome.x + tile.x;
    this.#y0 = this.#chrome.y + tile.y;
    this.#w0 = tile.w;
    this.#h0 = tile.h;
    this.#growArtW = preview ? tile.w : tile.h * 0.55;
    this.#growArtH = preview ? tile.h : this.#growArtW;
    const grower = this.#grower;
    grower.visible = true;
    const g = this.#grow;
    g.snap(opening ? 0 : 1).to(opening ? 1 : 0, MOTION.grow, easeInOut);
  }

  #finishGrow() {
    const i = this.#growTile;
    if (i >= 0) {
      (this.#previews.get(TILES[i].id) ?? this.tiles[i].sprite).visible = true;
      this.tiles[i].label.root.visible = true;
      this.#growTile = -1;
    }
    this.#grower.visible = false;
  }

  /** Grown: the screen takes over, and Home, glass and all, fades under it. The album is opened by the game's one way into it. */
  #open(screen: ScreenId) {
    this.#opening = null;
    if (TILES[this.#from]?.id === "album" && this.shell.openAlbum) this.shell.openAlbum();
    else this.shell.open(screen);
  }
}
