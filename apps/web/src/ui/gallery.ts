// The UI layer's primitives on show, for developers and reviewers only
// (`?ui=gallery`; nothing in the game leads here): a dimming scrim, a glass
// panel sliding in with tiles popping up in it, each with an icon sprite, the
// soap-bubble ring gliding between them, a toast coming and going, a
// spinning icon, a strip of icons scrolling through a clip, and one card
// whose content changes every second (its rectangle alone is uploaded). It
// lays itself out again for any screen, so scripts/play.ts can capture it as
// a TV, a phone either way up and a tablet. Over the living game; the legacy
// overlay is hidden while it shows.

import { FocusRing, Glass, Group, INK, Scrim, glassPanel, popIn, slideIn, slideOut, text } from "@fly/ui";
import type { Card, Sprite, UiLayer } from "@fly/ui";
import type { Display } from "../display.ts";
import type { Icons } from "./icons.ts";

const LABELS = ["Feed", "Finger", "Feather", "Blow", "Ball", "Build", "Sky", "Photo"];
const ICONS = ["feed", "finger", "feather", "blow", "swoop", "build", "sky", "photo"] as const;
const GAP = 12;
const EDGE = 16;
/** Seconds the ring stays on each tile, and between the toast's comings and goings and the panel's. */
const FOCUS_EVERY = 0.9;
const TOAST_EVERY = 2.5;
const PANEL_EVERY = 7;

export class Gallery {
  readonly #ui: UiLayer;
  readonly #display: Display;
  readonly #canvas: HTMLCanvasElement;
  readonly #scrim = new Scrim(0.02, 0.08, 0.18, 0.35);
  readonly #panel = new Group();
  readonly #glass = new Glass();
  readonly #title: Card;
  readonly #tiles: Card[] = [];
  readonly #icons: Sprite[] = [];
  readonly #ring = new FocusRing();
  readonly #toast: Card;
  readonly #counter: Card;
  readonly #spinner: Sprite;
  readonly #strip = new Group();
  readonly #stripIcons: Sprite[] = [];
  #version = -1;
  #focus = 0;
  #clock = 0;
  #nextFocus = FOCUS_EVERY;
  #nextToast = 0.6;
  #toastIn = false;
  #nextPanel = PANEL_EVERY;
  #seconds = 0;

  constructor(ui: UiLayer, icons: Icons, display: Display, canvas: HTMLCanvasElement) {
    this.#ui = ui;
    this.#display = display;
    this.#canvas = canvas;
    ui.legacy.visible = false;
    ui.add(this.#scrim);
    ui.add(this.#panel);
    ui.add(this.#glass, this.#panel);
    this.#title = ui.card("gallery:title", 200, 40, (g, w, h) => text(g, "Cards", w / 2, h * 0.72, { size: 26, align: "center", color: INK }), this.#panel);
    this.#title.owner = "gallery";
    for (let i = 0; i < LABELS.length; i++) {
      const label = LABELS[i];
      const tile = ui.card(`gallery:tile${i}`, 92, 92, (g, w, h, hits) => {
        glassPanel(g, 2, 2, w - 4, h - 4, 18, { shadow: false });
        text(g, label, w / 2, h - 12, { size: Math.round(h * 0.17), align: "center" });
        hits.add("tile", 0, 0, w, h, i);
      }, this.#panel);
      tile.owner = "gallery";
      this.#tiles.push(tile);
      this.#icons.push(ui.sprite(icons.get(ICONS[i])!, tile));
    }
    ui.add(this.#ring, this.#panel);
    this.#toast = ui.card("gallery:toast", 220, 56, (g, w, h) => {
      glassPanel(g, 2, 2, w - 4, h - 4, 18, { tint: "night", shadow: false });
      text(g, "Only this moved", w / 2, h / 2 + 6, { size: 17, align: "center", color: "#ffffff" });
    });
    this.#toast.opacity = 0;
    this.#counter = ui.card("gallery:counter", 140, 56, (g, w, h) => {
      glassPanel(g, 2, 2, w - 4, h - 4, 18, { shadow: false });
      text(g, `${this.#seconds} s`, w / 2, h / 2 + 8, { size: 24, align: "center" });
    });
    this.#spinner = ui.sprite(icons.get("sky")!);
    this.#strip.clipChildren = true;
    ui.add(this.#strip);
    for (let i = 0; i < 12; i++) this.#stripIcons.push(ui.sprite(icons.get(ICONS[i % ICONS.length])!, this.#strip));
    slideIn(this.#panel, 0, 60);
    this.#tiles.forEach((t) => popIn(t, 0.5));
    canvas.dataset.gallery = "ready";
  }

  update(dt: number) {
    if (this.#display.version !== this.#version) this.#layout();
    this.#clock += dt;
    const t = this.#clock;
    if (t >= this.#nextFocus) {
      this.#nextFocus += FOCUS_EVERY;
      this.#focusOn((this.#focus + 1) % this.#tiles.length);
    }
    if (t >= this.#nextToast) {
      this.#nextToast += TOAST_EVERY;
      this.#toastIn = !this.#toastIn;
      if (this.#toastIn) slideIn(this.#toast, 120, 0);
      else slideOut(this.#toast, 120, 0);
    }
    if (t >= this.#nextPanel) {
      this.#nextPanel += PANEL_EVERY;
      slideIn(this.#panel, 0, 60);
      for (const tile of this.#tiles) popIn(tile, 0.5);
    }
    if (Math.floor(t) !== this.#seconds) {
      this.#seconds = Math.floor(t);
      this.#counter.invalidate();
    }
    this.#spinner.rotation = t * 1.8;
    const scroll = (t * 40) % 56;
    for (let i = 0; i < this.#stripIcons.length; i++) this.#stripIcons[i].x = i * 56 - scroll;
    this.#canvas.dataset.galleryFocus = String(this.#focus);
  }

  #focusOn(i: number) {
    const tiles = this.#tiles;
    tiles[this.#focus].motion().scale.to(1);
    this.#focus = i;
    const tile = tiles[i];
    tile.motion().scale.to(1.08);
    // The ring is round the tile as it will be, grown about its middle.
    const grow = (tile.w * 0.08) / 2;
    this.#ring.focus(tile.x - grow, tile.y - grow, tile.w + grow * 2, tile.h + grow * 2, 20);
  }

  #layout() {
    this.#version = this.#display.version;
    const ui = this.#ui;
    const { width: W, height: H } = this.#display.frame.design;
    const inset = this.#display.frame.safe;
    const left = inset.left + EDGE;
    const right = W - inset.right - EDGE;
    const top = inset.top + EDGE;
    const bottom = H - inset.bottom - EDGE;
    this.#scrim.place(0, 0, W, H);
    // Between the toast's row and the bottom row, in as many columns as make the tiles biggest.
    const room = right - left;
    const above = top + 56 + GAP;
    const below = bottom - 56 - GAP;
    const tall = below - above - 56 - EDGE;
    let cols = 2;
    let tile = 0;
    for (let c = 2; c <= this.#tiles.length; c++) {
      const r = Math.ceil(this.#tiles.length / c);
      const size = Math.min(92, Math.floor((room - 2 * EDGE - GAP * (c - 1)) / c), Math.floor((tall - GAP * (r - 1)) / r));
      if (size > tile) {
        tile = size;
        cols = c;
      }
    }
    tile = Math.max(32, tile);
    const rows = Math.ceil(this.#tiles.length / cols);
    const pw = cols * tile + (cols - 1) * GAP + 2 * EDGE;
    const ph = 56 + rows * tile + (rows - 1) * GAP + EDGE;
    this.#panel.place(Math.round((left + right - pw) / 2), Math.round(above + Math.max(0, (below - above - ph) / 2)), pw, ph);
    this.#glass.place(0, 0, pw, ph);
    this.#glass.radius = 22;
    this.#title.place((pw - 200) / 2, 10, 200, 40);
    for (let i = 0; i < this.#tiles.length; i++) {
      const card = this.#tiles[i];
      ui.resizeCard(card, tile, tile);
      card.x = EDGE + (i % cols) * (tile + GAP);
      card.y = 56 + Math.floor(i / cols) * (tile + GAP);
      const s = tile * 0.5;
      this.#icons[i].place((tile - s) / 2, tile * 0.12, s, s);
    }
    this.#focusOn(this.#focus);
    const ring = this.#tiles[this.#focus];
    this.#ring.focus(ring.x, ring.y, ring.w, ring.h, 20, true);
    this.#toast.place(right - Math.min(220, room), top, Math.min(220, room), 56);
    this.#counter.place(left, bottom - 56, 140, 56);
    this.#spinner.place(left + 150, bottom - 52, 48, 48);
    this.#strip.place(left + 210, bottom - 52, Math.max(0, right - (left + 210)), 48);
    for (const s of this.#stripIcons) s.place(s.x, 0, 48, 48);
  }
}
