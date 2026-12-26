// Home: four minimal tiles over the dimmed world (Places, Visit, Watch,
// Settings) plus a Play button. A tile opens by growing into its screen while
// the rest dims, and that screen closes back into it. Back returns to Play.

import { Button, DIM, Glass, Group, KIT_HIT, LabelPill, MOTION, Panel, Scrim, Target, Tile, Tween, TYPE, easeInOut, uiPreferences, write } from "@fly/ui";
import type { ButtonOptions, Card, IconId, Kit, Quad, Sprite, Surface } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import { TV_FRAME } from "../../display.ts";
import type { Frame } from "../../display.ts";
import { placeInfo } from "../../places/catalog.ts";
import type { PlaceId } from "../../places/catalog.ts";
import type { BadgeState } from "./hud.ts";
import type { Point, ScreenId, Shell } from "../screens/types.ts";
import { KitScreen } from "./screen.ts";
import { STRINGS } from "../strings.ts";

export type HomeTileId = keyof typeof STRINGS.home;

const ALL_TILES: readonly { id: HomeTileId; icon: IconId }[] = [
  { id: "places", icon: "home-places" },
  { id: "visit", icon: "home-visit" },
  { id: "watch", icon: "home-watch" },
  { id: "settings", icon: "home-settings" },
];

type HomeHost = Shell & {
  readonly homeBadge: BadgeState;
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
  readonly #tileIds: readonly { id: HomeTileId; icon: IconId }[];
  readonly #scrim = new Scrim(...DIM.color, 0);
  /** The glass a tile grows into its screen as, and shrinks back from. */
  readonly #grower = new Glass();
  readonly #growingArt: Sprite;
  readonly #growingLabel: LabelPill;
  readonly #grow = new Tween(0);
  /** Where a screen's pane is, to grow into: null for the whole screen. */
  paneOf: (screen: ScreenId) => { x: number; y: number; w: number; h: number } | null = () => null;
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
  readonly #chrome: Group;
  readonly #desk: Panel;
  readonly #footerGlass = new Glass();
  readonly #play: HomeButton;
  readonly #footer: Card;
  #place: PlaceId | null = null;
  #activity = "";
  #minute = -1;
  #clock = "";
  #date = "";
  #backgroundDown = false;
  #touch = false;

  constructor(shell: HomeHost, kit: Kit) {
    super(shell, kit, "home", "row");
    this.#host = shell;
    this.#tileIds = shell.canPlayOnline ? ALL_TILES : ALL_TILES.filter((t) => t.id !== "visit");
    const layer = kit.layer;
    layer.add(this.#scrim, this.surface.content);
    this.#scrim.motion().opacity.tune(MOTION.fade);
    this.#chrome = layer.add(new Group(), this.surface.content);
    this.#desk = new Panel(this.surface, "home:desk", { radius: 23 }, this.#chrome);
    this.#desk.glass.tint(0.87, 0.96, 0.98);
    layer.add(this.#footerGlass, this.#chrome);
    this.#footerGlass.radius = 16;
    this.#footerGlass.solid = true;
    this.#footerGlass.tint(0.84, 0.96, 0.98);
    this.#tileIds.forEach((t, i) => {
      const tile = new Tile(this.surface, t.id, { icon: t.icon, label: STRINGS.home[t.id], labelled: true }, this.#chrome);
      tile.group = "tiles";
      tile.onActivate = () => this.#choose(i);
      this.tiles.push(tile);
    });
    this.#footer = this.#card("footer", this.#chrome, (g, w, h) => {
      const half = Math.min(142, w * 0.50);
      write(g, this.#clock, 0, h / 2 - 9, { size: TYPE.label, width: half });
      write(g, this.#date, 0, h / 2 + 10, { size: TYPE.min, ink: "soft", width: half });
      g.fillStyle = "#8bbac4";
      g.fillRect(half, h / 2 - 12, 1, 24);
      const place = this.#place ? placeInfo(this.#place).name : "";
      write(g, place, half + 10, h / 2 - 9, { size: TYPE.caption, width: w - half - 10 });
      const activity = this.#activity;
      write(g, activity && activity[0].toUpperCase() + activity.slice(1), half + 10, h / 2 + 10, {
        size: TYPE.min, ink: "soft", width: w - half - 10,
      });
    });
    this.#play = new HomeButton(this.surface, "play", { label: STRINGS.actions.play, primary: true, labelSize: TYPE.label }, this.#chrome);
    this.#play.semantic = { name: STRINGS.actions.play };
    this.#play.onActivate = () => { if (!this.#opening) this.shell.play(); };
    layer.add(this.#grower, this.surface.root);
    this.#growingArt = layer.sprite(kit.icon(this.#tileIds[0].icon), this.#grower);
    this.#growingLabel = new LabelPill(kit, this.id, "growing-label", this.#grower);
    this.#grower.visible = false;
  }

  override get pane() { return this.#whole; }
  get growerPane() { return this.#grower.visible ? this.#grower : null; }

  tile(id: HomeTileId) {
    return this.tiles[this.#tileIds.findIndex((t) => t.id === id)];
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
    const cols = portrait ? 2 : this.tiles.length;
    const rows = Math.ceil(this.tiles.length / cols);
    const pad = portrait ? 14 : 18;
    const gap = portrait ? 12 : 16;
    const footerH = portrait ? 56 : 58;
    const tileW = Math.min(portrait ? 150 : 138, Math.floor((Math.min(usableW, 640) - pad * 2 - gap * (cols - 1)) / cols));
    const tileH = Math.min(portrait ? 116 : 124, Math.floor((usableH - pad * 2 - footerH - gap * rows) / rows));
    const gridW = cols * tileW + (cols - 1) * gap;
    const gridH = rows * tileH + (rows - 1) * gap;
    const boardW = gridW + pad * 2;
    const boardH = pad + gridH + gap + footerH + pad;
    const bx = Math.round(left + (usableW - boardW) / 2);
    const by = Math.round(portrait ? bottom - boardH : top + (usableH - boardH) / 2);

    this.#whole.x = bx;
    this.#whole.y = by;
    this.#whole.w = boardW;
    this.#whole.h = boardH;
    this.#fallbackPane.x = left;
    this.#fallbackPane.y = top;
    this.#fallbackPane.w = usableW;
    this.#fallbackPane.h = usableH;

    this.#chrome.place(bx, by, boardW, boardH);
    this.#desk.place(0, 0, boardW, boardH);

    this.tiles.forEach((tile, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      tile.place(pad + col * (tileW + gap), pad + row * (tileH + gap), tileW, tileH);
    });

    const fy = pad + gridH + gap;
    const playW = Math.min(130, Math.floor(gridW * 0.34));
    const infoW = Math.max(120, gridW - playW - 12);
    this.#footerGlass.place(pad, fy, gridW, footerH);
    this.#footer.place(pad + 14, fy + 4, infoW - 18, footerH - 8);
    this.#resize(this.#footer, infoW - 18, footerH - 8);
    this.#play.place(pad + gridW - playW - 8, fy + Math.round((footerH - 40) / 2), playW, 40);

    if (this.#grower.visible && this.#destination) this.#growTo(this.#destination);
  }

  #card(id: string, parent: Quad, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const card = this.kit.layer.card(`home:${id}`, 1, 1, draw, parent);
    card.hittable = false;
    return card;
  }

  #resize(card: Card, w: number, h: number) {
    const W = Math.max(1, Math.round(w));
    const H = Math.max(1, Math.round(h));
    if (card.w === W && card.h === H) return;
    card.w = W;
    card.h = H;
    card.invalidate();
  }

  #refresh() {
    const now = new Date();
    const minute = now.getFullYear() * 1e8 + now.getMonth() * 1e6 + now.getDate() * 1e4 + now.getHours() * 60 + now.getMinutes();
    const badge = this.#host.homeBadge;
    const place = this.#host.here;
    if (minute !== this.#minute || badge.activity !== this.#activity || place !== this.#place) {
      this.#minute = minute;
      this.#clock = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      this.#date = now.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
      this.#activity = badge.activity;
      this.#place = place;
      this.#footer.invalidate();
    }
  }

  #growTo(screen: ScreenId) {
    const pane = this.paneOf(screen) ?? this.#fallbackPane;
    this.#x1 = pane.x;
    this.#y1 = pane.y;
    this.#w1 = pane.w;
    this.#h1 = pane.h;
  }

  override enter() {
    this.#opening = null;
    this.#destination = null;
    this.#from = -1;
    this.#refresh();
    this.surface.focusOn(this.tiles[0]);
    this.surface.showFocus(!!this.shell.glyphs);
  }

  /** Coming back from a screen that grew out of a tile: shrink back into it. */
  returnFrom(screen: ScreenId) {
    this.#refresh();
    const i = this.#from;
    this.#opening = null;
    this.#from = -1;
    if (i >= 0 && i < this.tiles.length) {
      this.surface.focusOn(this.tiles[i]);
      this.#destination = screen;
      this.#growTo(screen);
      this.#start(i, false);
    } else {
      this.surface.focusOn(this.tiles[0]);
      this.#grower.visible = false;
      this.#chrome.motion().opacity.snap(1);
    }
    this.surface.showFocus(!!this.shell.glyphs);
  }

  /** On touch, keep labels always visible. */
  pointing(on: boolean) {
    this.#touch = on;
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
    if (this.shown) this.#refresh();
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
      const opening = this.#opening !== null;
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
    const id = this.#tileIds[i].id;
    if (id === "watch") {
      this.shell.watch();
      return;
    }
    const target: ScreenId = id === "places" ? "places" : id === "visit" ? "online" : "settings";
    this.#opening = this.#destination = target;
    this.#from = i;
    this.#growTo(target);
    this.#start(i, true);
  }

  #start(i: number, opening: boolean) {
    if (uiPreferences.reduceMotion) {
      this.#grow.snap(opening ? 1 : 0);
      this.#grower.visible = false;
      if (opening && this.#opening) this.#open(this.#opening);
      return;
    }
    this.#finishGrow();
    this.tiles[i].sprite.visible = false;
    this.#growTile = i;
    this.#growingArt.image = this.kit.icon(this.#tileIds[i].icon);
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
    this.#growArtW = tile.h * 0.55;
    this.#growArtH = this.#growArtW;
    const grower = this.#grower;
    grower.visible = true;
    const g = this.#grow;
    g.snap(opening ? 0 : 1).to(opening ? 1 : 0, MOTION.grow, easeInOut);
  }

  #finishGrow() {
    const i = this.#growTile;
    if (i >= 0) {
      this.tiles[i].sprite.visible = true;
      this.tiles[i].label.root.visible = true;
      this.#growTile = -1;
    }
    this.#grower.visible = false;
  }

  #open(screen: ScreenId) {
    this.#opening = null;
    this.shell.open(screen);
  }
}
