// A sighting's print (docs/design.md, "Rewards"): the moment's own snapshot
// grows out of the fly with a burst of sparkle, lands in the reward lane with
// a little squash, takes a stamp's press if it earned one, and then flies off
// into the notebook's stack of new pages. Every move is quads on the GPU; the
// paper and the snapshot are drawn into the atlas once per print.

import { COLOR, Glass, Group, MOTION, Scrim, Sparkle, Spring, StampEmblem, Surface, easeOut, easeOutBack, paragraph, uiPreferences } from "@fly/ui";
import type { Card, IconId, Kit, Sprite } from "@fly/ui";

export const PRINT_W = 156;
export const PRINT_H = 162;
const INSET = 8;
const PHOTO_W = PRINT_W - 2 * INSET;
const PHOTO_H = 92;
const ICON = 60;
const CAPTION = 19;
const STAMP = 62;
/** Seconds: out of the fly to the lane, the stamp's press after landing, the stay, the flight into the stack. */
const GROW = 0.55;
const STAMP_AFTER = 0.3;
const STAY = 2.4;
const LEAVE = 0.55;
/** How high the print's path bows above the straight line, design units. */
const ARC = 46;
const TILT = -0.06;

export type Point = { x: number; y: number };

export class RewardPrint {
  readonly root = new Group();
  readonly #kit: Kit;
  readonly #paper: Card;
  readonly #photo: Card;
  readonly #icon: Sprite;
  readonly #edges: Scrim[] = [];
  readonly #landing: Sparkle;
  readonly #squash = new Spring(1, MOTION.land.response, MOTION.land.damping);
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

  constructor(kit: Kit) {
    this.#kit = kit;
    const layer = kit.layer;
    this.root.visible = false;
    layer.add(this.root);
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
    this.#paper = layer.card("notebook-reward:paper", PRINT_W, PRINT_H, (g, w, h) => {
      g.fillStyle = COLOR.paper;
      g.beginPath();
      g.roundRect(0, 0, w, h, INSET);
      g.fill();
      g.fillStyle = COLOR.paperShade;
      g.beginPath();
      g.roundRect(INSET, INSET, PHOTO_W, PHOTO_H, 4);
      g.fill();
      paragraph(g, this.#caption, w / 2, (INSET + PHOTO_H + h) / 2, w - 2 * INSET, { size: CAPTION, lines: 2, leading: 1.12 });
    }, this.root);
    this.#paper.hittable = false;
    this.#photo = layer.card("notebook-reward:photo", PHOTO_W, PHOTO_H, (g, w, h) => {
      const image = this.#image;
      if (!image) return;
      // Cover the well, keeping the middle of the frame, where the camera keeps the fly.
      const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
      const iw = image.naturalWidth * scale;
      const ih = image.naturalHeight * scale;
      g.save();
      g.beginPath();
      g.roundRect(0, 0, w, h, 4);
      g.clip();
      g.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih);
      g.restore();
    }, this.root);
    this.#photo.hittable = false;
    this.#photo.place(INSET, INSET, PHOTO_W, PHOTO_H);
    this.#icon = layer.sprite(kit.icon("sparkle"), this.root).place((PRINT_W - ICON) / 2, INSET + (PHOTO_H - ICON) / 2, ICON, ICON);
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
  play(caption: string, icon: IconId | null, image: HTMLImageElement | null, stamp: IconId | null, more: number, from: Point, x: number, y: number) {
    this.#caption = caption;
    this.#paper.invalidate();
    this.#image = image;
    this.#photo.visible = !!image;
    if (image) this.#photo.invalidate();
    this.#icon.visible = !image && !!icon;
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
      const side = big ? PHOTO_H - 8 : STAMP;
      this.#stamp = new StampEmblem(this.#surface, "stamp", { icon: stamp, earned: true, focusable: false })
        .place(big ? (PRINT_W - side) / 2 : PRINT_W - side + 14, big ? INSET + 4 : PHOTO_H - side / 2, side, side);
      this.#stamp.root.rotation = big ? 0 : -0.2;
      this.#stamp.root.visible = false;
    }
    this.#stamped = false;
    this.#stampAt = GROW + STAMP_AFTER;
    this.place(x, y);
    this.#fromX = from.x - (x + PRINT_W / 2);
    this.#fromY = from.y - (y + PRINT_H / 2);
    this.#elapsed = 0;
    this.#squash.snap(1);
    this.#landing.clear();
    this.#kit.layer.raise(this.root);
    this.root.visible = true;
    this.playing = true;
    this.#pose(0);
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
  }

  get elapsed() {
    return this.#elapsed;
  }

  get stayEnd() {
    return this.#stampAt + (this.#stamp ? 0.5 : 0) + STAY;
  }

  update(dt: number) {
    if (!this.playing) return;
    const was = this.#elapsed;
    this.#elapsed += dt;
    const t = this.#elapsed;
    if (was < GROW && t >= GROW) {
      this.#squash.snap(0.88).to(1);
      if (!uiPreferences.reduceMotion) this.#landing.burst(PRINT_W / 2, PRINT_H / 2, PRINT_W / 3);
    }
    if (!this.#stamped && this.#stamp && t >= this.#stampAt) {
      this.#stamped = true;
      this.#stamp.root.visible = true;
      this.#stamp.land(1.6);
    }
    this.#stamp?.update(dt);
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
