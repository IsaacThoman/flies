import type { SafeArea } from "@fly/contracts";
import type { AtlasImage } from "../../cards/atlas.ts";
import { easeInOut, Spring } from "../../cards/motion.ts";
import { Card, Glass, Group, Sprite } from "../../cards/quad.ts";
import type { Quad } from "../../cards/quad.ts";
import { slideIn, slideOut } from "../../cards/transitions.ts";
import type { IconId } from "../../icons/index.ts";
import { SHORT_FADE, uiPreferences } from "../../preferences.ts";
import { COLOR, MOTION, RADIUS, SIZE, SPACE, TYPE } from "../tokens.ts";
import { measure, write } from "../type.ts";
import type { Kit } from "../widget.ts";

export type ToastOptions = { icon: IconId; text?: string; icons?: readonly IconId[] };

const INSETS: SafeArea = { top: 0, right: 0, bottom: 0, left: 0 };
const TOAST_ICON = 28;
const DETAIL_ICON = 22;
const TOAST_MAX_WIDTH = 380;

export class Toast {
  readonly root = new Group();
  readonly #kit: Kit;
  readonly #glass = new Glass();
  readonly #icons: Sprite[] = [];
  readonly #card: Card;
  #text = "";
  #iconCount = 0;
  #elapsed = 0;
  #width: number;
  #safe = INSETS;

  constructor(kit: Kit, owner: string, parent: Quad | null = null) {
    this.#kit = kit;
    this.#width = kit.layer.width;
    this.root.visible = false;
    this.root.originX = 0.5;
    kit.layer.add(this.root, parent);
    kit.layer.add(this.#glass, this.root);
    this.#glass.radius = RADIUS.panel;
    this.#glass.shadow = 0.65;
    this.#card = kit.layer.card(`${owner}:toast:text`, 1, SIZE.pill, (g, w, h) => {
      write(g, this.#text, 0, h / 2, { size: TYPE.label, width: w });
    }, this.root);
    this.#card.hittable = false;
  }

  show({ icon, text = "", icons = [] }: ToastOptions) {
    const showing = this.root.visible;
    if (this.#text !== text) {
      this.#text = text;
      this.#card.invalidate();
    }
    this.#iconCount = icons.length + 1;
    for (let i = 0; i < this.#iconCount; i++) {
      const image = this.#kit.icon(i === 0 ? icon : icons[i - 1]);
      const sprite = this.#icons[i];
      if (sprite) sprite.image = image;
      else this.#icons.push(this.#kit.layer.sprite(image, this.root));
    }
    this.#place();
    if (!showing) this.#kit.layer.raise(this.root);
    this.root.visible = true;
    this.#elapsed = 0;
    if (showing) {
      const m = this.root.motion();
      m.dy.tune(MOTION.fade).to(0);
      m.opacity.tune(MOTION.fade).to(1);
      m.scale.tune(MOTION.spring.response, MOTION.spring.damping).snap(0.96).to(1);
    } else {
      this.root.motion().scale.snap(1);
      slideIn(this.root, 0, -SPACE.xl, MOTION.rise);
    }
  }

  layout(width: number, _height: number, safe: SafeArea) {
    this.#width = width;
    this.#safe = safe;
    if (this.#iconCount) this.#place();
  }

  update(dt: number) {
    if (!this.root.visible) return;
    const previous = this.#elapsed;
    this.#elapsed += dt;
    const exit = MOTION.rise + MOTION.linger;
    if (this.#elapsed >= exit + MOTION.fade) this.root.visible = false;
    else if (previous < exit && this.#elapsed >= exit) slideOut(this.root, 0, -SPACE.xl, MOTION.fade);
  }

  #place() {
    const { top, right, left } = this.#safe;
    const safeWidth = Math.max(0, this.#width - right - left);
    const maxWidth = Math.min(TOAST_MAX_WIDTH, safeWidth - 2 * SPACE.sm);
    const detailStep = DETAIL_ICON + SPACE.sm;
    const baseWidth = 2 * SPACE.md + TOAST_ICON;
    const textWidth = this.#text ? Math.ceil(measure(this.#kit.g, this.#text, TYPE.label)) + 2 : 0;
    const textGap = textWidth ? SPACE.sm : 0;
    const textReserve = Math.min(textWidth, 3 * TYPE.label);
    const maxDetails = Math.max(0, Math.floor((maxWidth - baseWidth - textReserve - textGap) / detailStep));
    const details = Math.min(this.#iconCount - 1, maxDetails);
    const used = baseWidth + details * detailStep;
    const labelWidth = Math.max(0, Math.min(textWidth, maxWidth - used - textGap));
    const w = used + (labelWidth ? labelWidth + textGap : 0);
    const h = SIZE.pill;
    this.root.place(Math.round(left + (safeWidth - w) / 2), top + SPACE.lg, w, h);
    this.#glass.place(0, 0, w, h);
    this.#icons[0].place(SPACE.md, (h - TOAST_ICON) / 2, TOAST_ICON, TOAST_ICON);
    let x = SPACE.md + TOAST_ICON + SPACE.sm;
    this.#card.visible = labelWidth > 0;
    if (labelWidth > 0) {
      this.#kit.layer.resizeCard(this.#card, labelWidth, h);
      this.#card.place(x, 0, labelWidth, h);
      x += labelWidth + SPACE.sm;
    }
    for (let i = 1; i < this.#icons.length; i++) {
      const sprite = this.#icons[i];
      sprite.visible = i <= details;
      if (sprite.visible) {
        sprite.place(x, (h - DETAIL_ICON) / 2, DETAIL_ICON, DETAIL_ICON);
        x += detailStep;
      }
    }
  }
}

export class Sparkle {
  readonly root = new Group();
  readonly #particles: { sprite: Sprite; x: number; y: number; travel: number }[] = [];

  constructor(kit: Kit, parent: Quad | null = null, count = 10) {
    this.root.visible = false;
    kit.layer.add(this.root, parent);
    // One fade culls the entire burst once it is too faint to see.
    this.root.motion().opacity.tune(MOTION.rise + MOTION.fade);
    const image = kit.icon("sparkle");
    for (let i = 0; i < count; i++) {
      const angle = i * 2 * Math.PI / count;
      const variation = i % 3;
      const d = 13 + variation * 3;
      const sprite = kit.layer.sprite(image, this.root).place(-d / 2, -d / 2, d, d);
      const m = sprite.motion();
      m.dx.tune(MOTION.land.response, MOTION.spring.damping);
      m.dy.tune(MOTION.land.response, MOTION.spring.damping);
      m.rotation.tune(MOTION.rise);
      m.scale.tune(MOTION.rise);
      this.#particles.push({ sprite, x: Math.cos(angle), y: Math.sin(angle), travel: 30 + variation * 8 });
    }
  }

  burst(x: number, y: number, radius = 0, travelScale = 1) {
    if (uiPreferences.reduceMotion) return;
    this.root.place(x, y, 0, 0);
    this.root.visible = true;
    this.root.motion().opacity.snap(1).to(0);
    for (let i = 0; i < this.#particles.length; i++) {
      const p = this.#particles[i];
      const m = p.sprite.motion();
      const edge = radius + p.travel * travelScale;
      m.dx.snap(p.x * radius).to(p.x * edge);
      m.dy.snap(p.y * radius).to(p.y * edge);
      m.rotation.snap(0).to(i % 2 ? 0.52 : -0.52);
      m.scale.snap(1).to(0.55);
    }
  }

  clear() {
    this.root.visible = false;
  }
}

export type PrintCorner = "bottom-right" | "bottom-left" | "top-right" | "top-left";
export type PrintDropOptions = { corner?: PrintCorner; captionSize?: number };
export type PrintContents = { icon?: IconId; picture?: AtlasImage | Card; color?: string; caption?: string };

const PRINT_WIDTH = 152;
const PRINT_HEIGHT = 128;
const PHOTO_HEIGHT = 88;
const DROP_TIME = MOTION.land.response;

export class PrintDrop {
  readonly root = new Group();
  readonly #kit: Kit;
  readonly #card: Card;
  readonly #picture: Sprite;
  readonly #sparkle: Sparkle;
  readonly #squash = new Spring(1, MOTION.land.response, MOTION.land.damping);
  #height: number;
  #elapsed = 0;
  #caption = "";
  #color: string = COLOR.paperShade;
  #tilt = 0.065;
  #exitDirection = 1;
  corner: PrintCorner;
  onLanded: (() => void) | null = null;

  constructor(kit: Kit, owner: string, { corner = "bottom-right", captionSize = TYPE.caption }: PrintDropOptions = {}, parent: Quad | null = null) {
    this.#kit = kit;
    this.corner = corner;
    this.#height = kit.layer.height;
    this.root.originX = 0.5;
    this.root.originY = 1;
    this.root.visible = false;
    kit.layer.add(this.root, parent);
    const shadow = kit.layer.add(new Glass(), this.root);
    shadow.place(0, 0, PRINT_WIDTH, PRINT_HEIGHT);
    shadow.radius = SPACE.sm;
    this.#card = kit.layer.card(`${owner}:print`, PRINT_WIDTH, PRINT_HEIGHT, (g, w, h) => {
      g.fillStyle = COLOR.paper;
      g.beginPath();
      g.roundRect(0, 0, w, h, SPACE.sm);
      g.fill();
      g.globalAlpha = 0.26;
      g.fillStyle = this.#color;
      g.fillRect(SPACE.sm, SPACE.sm, w - 2 * SPACE.sm, PHOTO_HEIGHT);
      g.globalAlpha = 1;
      if (this.#caption) write(g, this.#caption, w / 2, (SPACE.sm + PHOTO_HEIGHT + h) / 2, { size: captionSize, align: "center", width: w - 2 * SPACE.md });
    }, this.root);
    this.#card.hittable = false;
    this.#picture = kit.layer.sprite(kit.icon("sparkle"), this.root);
    this.#sparkle = new Sparkle(kit, this.root);
    this.layout(kit.layer.width, kit.layer.height, INSETS);
  }

  drop({ icon, picture, color = COLOR.paperShade, caption = "" }: PrintContents) {
    this.#caption = caption;
    this.#color = color;
    this.#card.invalidate();
    const image = picture instanceof Card ? picture.image : picture ?? (icon ? this.#kit.icon(icon) : null);
    this.#picture.visible = image !== null;
    if (image) {
      this.#picture.image = image;
      this.#placePicture(picture ? 0 : SPACE.md);
    }
    this.#elapsed = 0;
    this.#squash.snap(1);
    this.#sparkle.clear();
    this.#kit.layer.raise(this.root);
    this.root.visible = true;
    this.root.opacity = uiPreferences.reduceMotion ? 0 : 1;
    this.root.scale = 1;
    this.#fall(0);
  }

  /** Applies the selected corner inside the current safe area. */
  layout(width: number, height: number, safe: SafeArea) {
    const left = this.corner.endsWith("left");
    const top = this.corner.startsWith("top");
    const x = left ? safe.left + SPACE.xl : width - safe.right - SPACE.xl - PRINT_WIDTH;
    const y = top ? safe.top + SPACE.xl : height - safe.bottom - SPACE.xl - PRINT_HEIGHT;
    this.place(x, y, height);
  }

  /** Positions the landing inside a parent that reserves room for the drop. */
  place(x: number, y: number, travelHeight: number) {
    this.#height = travelHeight;
    this.#exitDirection = this.corner.startsWith("top") ? -1 : 1;
    this.#tilt = this.corner.endsWith("left") ? -0.065 : 0.065;
    this.root.place(x, y, PRINT_WIDTH, PRINT_HEIGHT);
    if (this.root.visible && this.#elapsed < DROP_TIME) this.#fall(this.#elapsed / DROP_TIME);
  }

  update(dt: number) {
    if (!this.root.visible) return;
    const previous = this.#elapsed;
    this.#elapsed += dt;
    if (this.#elapsed < DROP_TIME) {
      this.#fall(this.#elapsed / DROP_TIME);
      return;
    }
    const landed = previous < DROP_TIME;
    if (landed) {
      if (!uiPreferences.reduceMotion) {
        this.#squash.snap(0.88).to(1);
        this.#sparkle.burst(PRINT_WIDTH / 2, PRINT_HEIGHT / 2, PRINT_WIDTH / 4);
      }
    }
    if (!this.#squash.settled) this.#squash.step(this.#elapsed - Math.max(previous, DROP_TIME));
    this.root.scale = this.#squash.value;
    this.root.rotation = this.#tilt;
    const exit = Math.max(0, Math.min(1, (this.#elapsed - DROP_TIME - MOTION.linger) / (uiPreferences.reduceMotion ? SHORT_FADE : MOTION.rise)));
    const slide = easeInOut(exit);
    this.root.dy = uiPreferences.reduceMotion ? 0 : this.#exitDirection * (PRINT_HEIGHT + this.#height * 0.1) * slide;
    this.root.opacity = 1 - slide;
    if (exit === 1) {
      this.root.visible = false;
      this.#sparkle.clear();
    }
    if (landed) this.onLanded?.();
  }

  #fall(t: number) {
    if (uiPreferences.reduceMotion) {
      this.root.dy = 0;
      this.root.rotation = this.#tilt;
      this.root.opacity = Math.min(1, t * DROP_TIME / SHORT_FADE);
    } else {
      this.root.dy = -(this.root.y + PRINT_HEIGHT + SPACE.xl) * (1 - t * t);
      this.root.rotation = this.#tilt * (3 * t - 2);
      this.root.opacity = 1;
    }
  }

  #placePicture(inset: number) {
    const { w, h } = this.#picture.image;
    const scale = Math.min((PRINT_WIDTH - 2 * SPACE.sm) / w, (PHOTO_HEIGHT - 2 * inset) / h);
    this.#picture.place((PRINT_WIDTH - w * scale) / 2, SPACE.sm + (PHOTO_HEIGHT - h * scale) / 2, w * scale, h * scale);
  }
}
