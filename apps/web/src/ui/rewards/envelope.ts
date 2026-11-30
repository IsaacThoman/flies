// An unlock (docs/design.md, "Rewards"): a sealed envelope drops into the
// lane, its flap opens, a slip with the new thing slides out with a burst of
// sparkle, and then the thing itself leaves the slip for where it is used
// (what's in hand, or the notebook's stack for a place or a lesson), ready.
// Drawn back to front so the slip is hidden inside until the flap is open:
// the open flap, the back, the slip, the front pocket, the closed flap.

import { COLOR, Group, MOTION, Sparkle, Spring, easeOut, paragraph, uiPreferences } from "@fly/ui";
import type { Card, IconId, Kit, Sprite } from "@fly/ui";
import type { Point } from "./print.ts";

export const ENVELOPE_W = 156;
/** With the room above it the slip rises into. */
export const ENVELOPE_H = 196;
const BODY_H = 110;
const BODY_Y = ENVELOPE_H - BODY_H;
const FLAP_H = 64;
const SLIP_W = 128;
const SLIP_H = 104;
/** Inside, the slip is wholly behind the pocket and the closed flap. */
const SLIP_IN = BODY_Y + 3;
const SLIP_OUT = 6;
const ICON = 50;
const CAPTION = 19;
/** Seconds: the drop, the flap opening, the slip rising, the stay, the thing flying to where it's used. */
const DROP = 0.4;
const OPEN = 0.55;
const RISE_FROM = 0.7;
const RISE = 0.45;
const STAY = 1.6;
const HAND = 0.6;
const PAPER = "#fff6e4";
const SHADE = "#f3dcb4";
const LINE = "#c89c5a";
const SEAL = "#e05a4f";

function flap(g: CanvasRenderingContext2D, w: number, h: number, up: boolean) {
  g.fillStyle = up ? SHADE : PAPER;
  g.strokeStyle = LINE;
  g.lineWidth = 2;
  g.beginPath();
  if (up) {
    g.moveTo(1, h - 1);
    g.lineTo(w / 2, 4);
    g.lineTo(w - 1, h - 1);
  } else {
    g.moveTo(1, 1);
    g.lineTo(w / 2, h - 4);
    g.lineTo(w - 1, 1);
  }
  g.closePath();
  g.fill();
  g.stroke();
}

export class RewardEnvelope {
  readonly root = new Group();
  /** Everything but the thing in flight, which outlives the envelope's fade. */
  readonly #body = new Group();
  readonly #kit: Kit;
  readonly #open: Card;
  readonly #closed: Card;
  readonly #slip = new Group();
  readonly #slipCard: Card;
  readonly #icon: Sprite;
  readonly #item: Sprite;
  readonly #sparkle: Sparkle;
  readonly #squash = new Spring(1, MOTION.land.response, MOTION.land.damping);
  #caption = "";
  #elapsed = 0;
  #toX = 0;
  #toY = 0;
  #handed = false;
  playing = false;
  /** On the frame the new thing reaches where it is used. */
  onHandOver: (() => void) | null = null;

  constructor(kit: Kit) {
    this.#kit = kit;
    const layer = kit.layer;
    this.root.visible = false;
    this.root.originX = 0.5;
    this.root.originY = 1;
    layer.add(this.root);
    layer.add(this.#body, this.root).place(0, 0, ENVELOPE_W, ENVELOPE_H);
    this.#open = layer.card("notebook-reward:flap-open", ENVELOPE_W, FLAP_H, (g, w, h) => flap(g, w, h, true), this.#body)
      .place(0, BODY_Y - FLAP_H + 2, ENVELOPE_W, FLAP_H);
    const back = layer.card("notebook-reward:envelope-back", ENVELOPE_W, BODY_H, (g, w, h) => {
      g.fillStyle = SHADE;
      g.beginPath();
      g.roundRect(0, 0, w, h, 6);
      g.fill();
    }, this.#body).place(0, BODY_Y, ENVELOPE_W, BODY_H);
    back.hittable = false;
    layer.add(this.#slip, this.#body).place((ENVELOPE_W - SLIP_W) / 2, 0, SLIP_W, SLIP_H);
    this.#slipCard = layer.card("notebook-reward:slip", SLIP_W, SLIP_H, (g, w, h) => {
      g.fillStyle = COLOR.paper;
      g.beginPath();
      g.roundRect(0, 0, w, h, 6);
      g.fill();
      paragraph(g, this.#caption, w / 2, ICON + 6 + (h - ICON - 6) / 2, w - 12, { size: CAPTION, lines: 2, leading: 1.08, align: "center" });
    }, this.#slip);
    this.#slipCard.hittable = false;
    this.#icon = layer.sprite(kit.icon("sparkle"), this.#slip).place((SLIP_W - ICON) / 2, 6, ICON, ICON);
    const front = layer.card("notebook-reward:envelope-front", ENVELOPE_W, BODY_H, (g, w, h) => {
      g.fillStyle = PAPER;
      g.strokeStyle = LINE;
      g.lineWidth = 2;
      // The pocket: two side flaps meeting under the closed flap's tip.
      g.beginPath();
      g.moveTo(0, 6);
      g.lineTo(w / 2, h * 0.62);
      g.lineTo(w, 6);
      g.lineTo(w, h - 6);
      g.quadraticCurveTo(w, h, w - 6, h);
      g.lineTo(6, h);
      g.quadraticCurveTo(0, h, 0, h - 6);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(1, h - 2);
      g.lineTo(w * 0.42, h * 0.56);
      g.moveTo(w - 1, h - 2);
      g.lineTo(w * 0.58, h * 0.56);
      g.stroke();
    }, this.#body).place(0, BODY_Y, ENVELOPE_W, BODY_H);
    front.hittable = false;
    this.#closed = layer.card("notebook-reward:flap-closed", ENVELOPE_W, FLAP_H, (g, w, h) => {
      flap(g, w, h, false);
      // The seal at its tip.
      g.fillStyle = SEAL;
      g.beginPath();
      g.arc(w / 2, h - 10, 9, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "rgba(255,255,255,0.45)";
      g.beginPath();
      g.arc(w / 2 - 3, h - 13, 3, 0, Math.PI * 2);
      g.fill();
    }, this.#body).place(0, BODY_Y, ENVELOPE_W, FLAP_H);
    this.#open.hittable = this.#closed.hittable = false;
    this.#sparkle = new Sparkle(kit, this.#body, 10);
    this.#item = layer.sprite(kit.icon("sparkle"), this.root);
  }

  play(caption: string, icon: IconId, x: number, y: number) {
    this.#caption = caption;
    this.#slipCard.invalidate();
    this.#icon.image = this.#item.image = this.#kit.icon(icon);
    this.place(x, y);
    this.#elapsed = 0;
    this.#handed = false;
    this.#squash.snap(1);
    this.#sparkle.clear();
    this.#kit.layer.raise(this.root);
    this.root.visible = true;
    this.playing = true;
    this.#pose(0);
  }

  place(x: number, y: number) {
    this.root.place(x, y, ENVELOPE_W, ENVELOPE_H);
  }

  /** Where the new thing goes, this frame (design units). */
  aim(to: Point) {
    this.#toX = to.x;
    this.#toY = to.y;
  }

  stop() {
    this.root.visible = false;
    this.playing = false;
    this.#sparkle.clear();
  }

  update(dt: number) {
    if (!this.playing) return;
    const was = this.#elapsed;
    this.#elapsed += dt;
    const t = this.#elapsed;
    if (was < DROP && t >= DROP) this.#squash.snap(0.9).to(1);
    if (was < RISE_FROM + RISE && t >= RISE_FROM + RISE && !uiPreferences.reduceMotion) this.#sparkle.burst(ENVELOPE_W / 2, SLIP_OUT + ICON / 2 + 6, 34);
    if (!this.#squash.settled) this.#squash.step(dt);
    this.#pose(t);
    const handAt = RISE_FROM + RISE + STAY;
    if (!this.#handed && t >= handAt + HAND) {
      this.#handed = true;
      this.onHandOver?.();
    }
    if (t >= handAt + HAND + MOTION.fade) this.stop();
  }

  #pose(t: number) {
    const reduce = uiPreferences.reduceMotion;
    const r = this.root;
    const body = this.#body;
    const opened = t >= OPEN;
    this.#closed.visible = !opened;
    this.#open.visible = opened;
    const rise = reduce ? (t >= RISE_FROM ? 1 : 0) : easeOut(Math.max(0, Math.min(1, (t - RISE_FROM) / RISE)));
    this.#slip.dy = (SLIP_IN - SLIP_OUT) * (1 - rise) + SLIP_OUT;
    const fly = Math.max(0, Math.min(1, (t - (RISE_FROM + RISE + STAY)) / HAND));
    if (t < DROP && !reduce) {
      const k = t / DROP;
      r.dy = -60 * (1 - k * k);
      body.opacity = Math.min(1, k * 3);
    } else {
      r.dy = 0;
      body.opacity = fly > 0 ? Math.max(0, 1 - fly * 1.6) : reduce ? Math.min(1, t / MOTION.fade) : 1;
    }
    body.scale = this.#squash.value;
    // The thing leaves the slip for where it is used: the slip's picture of it gives way to it in flight.
    const item = this.#item;
    this.#icon.visible = fly === 0;
    item.visible = fly > 0 && !this.#handed;
    if (!item.visible) return;
    const sx = (ENVELOPE_W - ICON) / 2;
    const sy = this.#slip.dy + 6;
    item.place(sx, sy, ICON, ICON);
    const e = reduce ? 1 : fly * fly * (3 - 2 * fly);
    item.dx = (this.#toX - (r.x + sx + ICON / 2)) * e;
    item.dy = (this.#toY - (r.y + sy + ICON / 2)) * e - (reduce ? 0 : 40 * Math.sin(Math.PI * fly));
    item.scale = 1 - 0.35 * e;
  }
}
