// A sighting's print (docs/design.md, "Rewards"): the moment's own snapshot
// grows out of the fly with a burst of sparkle, lands in the reward lane with
// a little squash, takes a stamp's press if it earned one, and then flies off
// into the notebook's stack of new pages. Every move is quads on the GPU; the
// paper and the snapshot are drawn into the atlas once per print.

import { COLOR, Glass, Group, MOTION, Scrim, Sparkle, Spring, StampEmblem, Surface, drawIcon, easeOut, easeOutBack, paragraph, uiPreferences, write } from "@fly/ui";
import type { Card, IconId, Kit, Sprite } from "@fly/ui";
import { STRINGS } from "../strings.ts";

export const PRINT_W = 156;
export const PRINT_H = 162;
export const RARE_SCALE = 1.2;
const INSET = 8;
const PHOTO_W = PRINT_W - 2 * INSET;
const DAY_PHOTO_W = 102;
const PHOTO_H = 92;
const ICON = 60;
const CAPTION = 19;
const STAMP = 62;
const DAY_STAMP = 72;
const DAY_CHECK_AT = 0.24;
const DAY_PRESS_AT = 0.56;
const DAY_ICON = 21;
const DAY_ROW = 110;
const DAY_STEP = 31;
const EXTRA_STAY = 1;
// Pressed over the photo's far side, its landing swell still inside the lane: the middle of the photo, where the fly is, stays clear.
const DAY_X = PRINT_W - DAY_STAMP + 6;
const DAY_Y = 32;
/** The print shows the middle of the snapshot, magnified: the camera keeps the fly there, and at print size the whole frame makes it a speck. */
const CROP = 1.9;
/** A place's postmark: a ring round the place's icon, and its cancel lines across the photo's corner. */
const POSTMARK_W = 112;
const POSTMARK_H = 64;
const POSTMARK_INK = "rgba(21, 144, 180, 0.88)";
/** Seconds: out of the fly to the lane, the stamp's press after landing, the stay, the flight into the stack. */
const GROW = 0.55;
const STAMP_AFTER = 0.3;
const STAY = 2.4;
const LEAVE = 0.55;
/** How high the print's path bows above the straight line, design units. */
const ARC = 46;
const TILT = -0.06;

export type Point = { x: number; y: number };

export type PrintVariant = { day?: readonly IconId[]; rare?: boolean };

export class RewardPrint {
  readonly root = new Group();
  readonly #kit: Kit;
  readonly #paper: Card;
  readonly #icon: Sprite;
  readonly #edges: Scrim[] = [];
  readonly #landing: Sparkle;
  readonly #squash = new Spring(1, MOTION.land.response, MOTION.land.damping);
  readonly #postmark: Card;
  #dayRow: Group | null = null;
  readonly #dailyIcons: Sprite[] = [];
  readonly #dailyChecks: Sprite[] = [];
  #rareLanding: Sparkle | null = null;
  readonly #ribbon: Card;
  #day = false;
  #rare = false;
  readonly #press = new Spring(1, MOTION.land.response, MOTION.land.damping);
  #place: IconId | null = null;
  #surface: Surface | null = null;
  #stamp: StampEmblem | null = null;
  #caption = "";
  #image: HTMLImageElement | null = null;
  #elapsed = 0;
  #fromX = 0;
  #fromY = 0;
  #toX = 0;
  #toY = 0;
  #stamped = false;
  #stampAt = 0;
  playing = false;
  /** Smaller where the lane is short (a phone on its side). */
  size = 1;
  /** On the frame it reaches the stack. */
  onArrive: (() => void) | null = null;
  /** On the frame it lands in the lane. */
  onLand: (() => void) | null = null;

  constructor(kit: Kit, parent: Group | null = null, id = "notebook-reward") {
    this.#kit = kit;
    const layer = kit.layer;
    this.root.visible = false;
    layer.add(this.root, parent);
    // Pages under the top one when it stands for several moments at once.
    for (let i = 0; i < 2; i++) {
      const edge = layer.add(new Scrim(0.98, 0.99, 1, 1), this.root);
      edge.radius = INSET;
      edge.visible = false;
      this.#edges.push(edge);
    }
    const shadow = layer.add(new Glass(), this.root).place(0, 0, PRINT_W, PRINT_H);
    shadow.radius = INSET;
    shadow.shadow = 0.8;
    this.#paper = layer.card(`${id}:paper`, PRINT_W, PRINT_H, (g, w, h) => {
      g.fillStyle = COLOR.paper;
      g.beginPath();
      g.roundRect(0, 0, w, h, INSET);
      g.fill();
      // A firm edge, so white paper still reads over a bright table.
      g.strokeStyle = COLOR.rim;
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(1, 1, w - 2, h - 2, INSET - 1);
      g.stroke();
      g.fillStyle = COLOR.paperShade;
      const photoW = this.#day ? DAY_PHOTO_W : PHOTO_W;
      g.beginPath();
      g.roundRect(INSET, INSET, photoW, PHOTO_H, 4);
      g.fill();
      const image = this.#image;
      if (image) {
        const scale = CROP * Math.max(photoW / image.naturalWidth, PHOTO_H / image.naturalHeight);
        const iw = image.naturalWidth * scale;
        const ih = image.naturalHeight * scale;
        g.save();
        g.clip();
        g.drawImage(image, INSET + (photoW - iw) / 2, INSET + (PHOTO_H - ih) / 2, iw, ih);
        g.restore();
      }
      const captionY = this.#day ? 144 : (INSET + PHOTO_H + h) / 2;
      paragraph(g, this.#caption, w / 2, captionY, w - 2 * INSET, { size: this.#day ? 16 : CAPTION, lines: 2, leading: 1.06, align: "center" });
      if (this.#rare) this.#paintRare(g, w, h);
    }, this.root);
    this.#paper.hittable = false;
    this.#icon = layer.sprite(kit.icon("sparkle"), this.root).place((PRINT_W - ICON) / 2, INSET + (PHOTO_H - ICON) / 2, ICON, ICON);
    this.#ribbon = layer.card(`${id}:rare`, 68, 22, (g, w, h) => {
      const gold = g.createLinearGradient(0, 0, 0, h);
      gold.addColorStop(0, "#fff6d0");
      gold.addColorStop(1, "#eac67a");
      g.fillStyle = gold;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(w, 0);
      g.lineTo(w, h);
      g.lineTo(0, h);
      g.lineTo(6, h / 2);
      g.closePath();
      g.fill();
      g.save();
      g.translate(10, 3);
      drawIcon(g, "star", 16);
      g.restore();
      write(g, STRINGS.notebook.rare, 29, h / 2, { size: 14, width: w - 33 });
    }, this.root).place(PRINT_W - 68 - 7, 9, 60, 22);
    this.#ribbon.hittable = false;
    this.#postmark = layer.card(`${id}:postmark`, POSTMARK_W, POSTMARK_H, (g, w, h) => {
      const place = this.#place;
      if (!place) return;
      const r = h / 2 - 4;
      const cx = w - r - 4;
      const cy = h / 2;
      g.strokeStyle = POSTMARK_INK;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(cx, cy, r - 6, 0, Math.PI * 2);
      g.stroke();
      // Cancel lines, wavy, running out of the ring to the left.
      g.lineWidth = 2.5;
      for (let i = -1; i <= 1; i++) {
        g.beginPath();
        const y = cy + i * 11;
        for (let x = 2; x <= cx - r + 2; x += 2) {
          const wave = y + 3 * Math.sin(x / 6);
          if (x === 2) g.moveTo(x, wave);
          else g.lineTo(x, wave);
        }
        g.stroke();
      }
      const d = (r - 9) * 2 * 0.82;
      g.save();
      g.translate(cx - d / 2, cy - d / 2);
      g.globalAlpha = 0.9;
      drawIcon(g, place, d);
      g.restore();
    }, this.root).place(INSET + 2, INSET + PHOTO_H - POSTMARK_H + 10, POSTMARK_W, POSTMARK_H);
    this.#postmark.hittable = false;
    this.#postmark.originX = 0.8;
    this.#landing = new Sparkle(kit, this.root, 10);
    this.root.originX = 0.5;
    this.root.originY = 0.5;
  }

  /**
   * Shows a print: `image` the moment's snapshot (or null, then `icon`),
   * coming out of `from` (the fly) to its place in the lane (`x`, `y`, its
   * top left). `stamp` is pressed onto its corner, or with no `icon`, large
   * into the well: a stamp earned with no print of its own.
   */
  play(caption: string, icon: IconId | null, image: HTMLImageElement | null, stamp: IconId | null, postmark: IconId | null, more: number, from: Point, x: number, y: number, variant?: PrintVariant) {
    this.#caption = caption;
    this.#rare = !!variant?.rare;
    this.#ribbon.visible = this.#rare;
    if (this.#rare && !uiPreferences.reduceMotion) this.#rareLanding ??= new Sparkle(this.#kit, this.root, 18);
    this.#day = !!variant?.day;
    if (variant?.day) this.#prepareDay(variant.day);
    if (this.#dayRow) this.#dayRow.visible = false;
    this.#image = image;
    this.#paper.invalidate();
    this.#place = postmark;
    this.#postmark.visible = false;
    if (postmark) this.#postmark.invalidate();
    this.#icon.visible = !image && !!icon;
    this.#icon.x = INSET + ((this.#day ? DAY_PHOTO_W : PHOTO_W) - ICON) / 2;
    if (icon) this.#icon.image = this.#kit.icon(icon);
    for (let i = 0; i < this.#edges.length; i++) {
      const edge = this.#edges[i];
      edge.visible = i < more;
      edge.place(3 + 5 * i, 4 + 4 * i, PRINT_W, PRINT_H);
      edge.rotation = 0.05 + 0.05 * i;
    }
    // The emblem's motif is fixed when it is made, and a stamp is a rare event: a new one each time.
    this.#surface?.dispose();
    this.#surface = null;
    this.#stamp = null;
    if (stamp) {
      this.#surface = new Surface(this.#kit, "notebook-reward-stamp", "none", this.root);
      const big = !icon;
      const side = this.#day ? DAY_STAMP : big ? PHOTO_H - 8 : STAMP;
      this.#stamp = new StampEmblem(this.#surface, "stamp", { icon: stamp, earned: true, focusable: false })
        .place(this.#day ? DAY_X : big ? (PRINT_W - side) / 2 : PRINT_W - side + 14, this.#day ? DAY_Y : big ? INSET + 4 : PHOTO_H - side / 2, side, side);
      // Pressed by hand: never quite straight, and never the same twice.
      let tilt = 0;
      for (let i = 0; i < caption.length; i++) tilt = (tilt * 31 + caption.charCodeAt(i)) % 997;
      this.#stamp.root.rotation = big ? 0 : -0.32 + 0.26 * (tilt / 997);
      this.#stamp.root.visible = false;
    }
    this.#stamped = false;
    this.#stampAt = GROW + (this.#day ? DAY_PRESS_AT : STAMP_AFTER);
    this.#press.snap(1);
    this.place(x, y);
    this.#fromX = from.x - (x + PRINT_W / 2);
    this.#fromY = from.y - (y + PRINT_H / 2);
    this.#elapsed = 0;
    this.#squash.snap(1);
    this.#landing.clear();
    this.#rareLanding?.clear();
    this.#kit.layer.raise(this.root);
    this.root.visible = true;
    this.playing = true;
    this.#pose(0);
  }

  #prepareDay(icons: readonly IconId[]) {
    const { layer } = this.#kit;
    if (!this.#dayRow) {
      this.#dayRow = layer.add(new Group(), this.root);
      for (let i = 0; i < 3; i++) {
        const x = (PRINT_W - DAY_ICON) / 2 + (i - 1) * DAY_STEP;
        this.#dailyIcons.push(layer.sprite(this.#kit.icon("sparkle"), this.#dayRow).place(x, DAY_ROW - 9, DAY_ICON, DAY_ICON));
        this.#dailyChecks.push(layer.sprite(this.#kit.icon("check"), this.#dayRow).place(x + DAY_ICON - 6, DAY_ROW + 3, 14, 14));
      }
    }
    for (let i = 0; i < icons.length; i++) this.#dailyIcons[i].image = this.#kit.icon(icons[i]);
    const last = this.#dailyChecks[2];
    last.visible = false;
    last.motion().scale.tune(MOTION.land.response, MOTION.land.damping).snap(1);
  }

  #paintRare(g: CanvasRenderingContext2D, w: number, h: number) {
    const foil = g.createLinearGradient(0, 0, w, h);
    foil.addColorStop(0, "#9b7437");
    foil.addColorStop(0.25, "#f4d68c");
    foil.addColorStop(0.46, "#74d3cb");
    foil.addColorStop(0.66, "#bdfff4");
    foil.addColorStop(0.84, "#d6a859");
    foil.addColorStop(1, "#589c9d");
    g.strokeStyle = foil;
    g.lineWidth = 2;
    for (const inset of [1.5, 5]) {
      g.beginPath();
      g.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, INSET - inset / 2);
      g.stroke();
    }
  }

  /** Its place in the lane, which can move as the lane is kept clear of the fly. */
  place(x: number, y: number) {
    this.root.place(x, y, PRINT_W, PRINT_H);
  }

  /** Where the stack it flies into is, this frame. */
  aim(to: Point) {
    this.#toX = to.x - (this.root.x + PRINT_W / 2);
    this.#toY = to.y - (this.root.y + PRINT_H / 2);
  }

  /** Cut short: what it stood for is in the notebook as new. */
  stop() {
    this.root.visible = false;
    this.playing = false;
    this.#landing.clear();
    this.#rareLanding?.clear();
  }

  get elapsed() {
    return this.#elapsed;
  }

  get stamped() {
    return this.playing && this.#stamped;
  }

  get stayEnd() {
    return this.#stampAt + (this.#stamp || this.#place ? 0.5 : 0) + STAY + (this.#day || this.#rare ? EXTRA_STAY : 0);
  }

  update(dt: number) {
    if (!this.playing) return;
    const was = this.#elapsed;
    this.#elapsed += dt;
    const t = this.#elapsed;
    if (was < GROW && t >= GROW) {
      this.#squash.snap(0.88).to(1);
      if (this.#day && this.#dayRow) this.#dayRow.visible = true;
      if (this.#rare) this.#rareLanding?.burst(PRINT_W / 2, PRINT_H / 2, PRINT_W / 4, 0.7);
      else this.#landing.burst(PRINT_W / 2, PRINT_H / 2, PRINT_W / 3);
      this.onLand?.();
    }
    if (this.#day && was < GROW + DAY_CHECK_AT && t >= GROW + DAY_CHECK_AT) {
      const check = this.#dailyChecks[2];
      check.visible = true;
      if (!uiPreferences.reduceMotion) check.motion().scale.snap(0.5).to(1);
    }
    if (!this.#stamped && t >= this.#stampAt) {
      this.#stamped = true;
      if (this.#stamp) {
        this.#stamp.root.visible = true;
        // Keep the approach and sparkle inside the paper's lane.
        if (this.#day) this.#stamp.land(0.46, 0.71, 0.32);
        else this.#stamp.land(1.6);
      }
      // The postmark is inked on in one press: down large, a squash, and there.
      if (this.#place) {
        this.#postmark.visible = true;
        if (!uiPreferences.reduceMotion) this.#press.snap(1.7).to(1);
      }
    }
    this.#stamp?.update(dt);
    if (!this.#press.settled) {
      this.#press.step(dt);
      this.#postmark.scale = this.#press.value;
      this.#postmark.opacity = Math.min(1, Math.max(0, 2.4 - this.#press.value * 1.4));
    } else if (this.#postmark.visible) {
      this.#postmark.scale = 1;
      this.#postmark.opacity = 1;
    }
    if (!this.#squash.settled) this.#squash.step(dt);
    this.#pose(t);
    if (t >= this.stayEnd + LEAVE) {
      this.stop();
      this.onArrive?.();
    }
  }

  #pose(t: number) {
    const r = this.root;
    if (uiPreferences.reduceMotion) {
      r.dx = r.dy = 0;
      r.scale = this.size;
      r.rotation = TILT;
      r.opacity = Math.min(1, t / MOTION.fade, Math.max(0, (this.stayEnd + LEAVE - t) / MOTION.fade));
      return;
    }
    const leave = this.stayEnd;
    if (t < GROW) {
      const k = t / GROW;
      const e = easeOut(k);
      r.dx = this.#fromX * (1 - e);
      r.dy = this.#fromY * (1 - e) - ARC * Math.sin(Math.PI * k);
      r.scale = (0.15 + 0.85 * easeOutBack(k)) * this.size;
      r.rotation = TILT * e;
      r.opacity = Math.min(1, k * 4);
    } else if (t < leave) {
      r.dx = r.dy = 0;
      r.scale = this.#squash.value * this.size;
      r.rotation = TILT;
      r.opacity = 1;
    } else {
      const k = Math.min(1, (t - leave) / LEAVE);
      const e = k * k * k;
      r.dx = this.#toX * e;
      r.dy = this.#toY * e - ARC * 0.5 * Math.sin(Math.PI * k);
      r.scale = (1 - 0.86 * e) * this.size;
      r.rotation = TILT * (1 - e);
      r.opacity = k > 0.8 ? (1 - k) / 0.2 : 1;
    }
  }
}
