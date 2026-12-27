import type { SafeArea } from "@fly/contracts";
import { Glass, Group, Scrim, Sprite, Target } from "../../cards/quad.ts";
import type { Card, Quad } from "../../cards/quad.ts";
import type { IconId } from "../../icons/index.ts";
import { SHORT_FADE, uiPreferences } from "../../preferences.ts";
import { DIM, GLASS, MOTION, RADIUS, SIZE, SPACE, TYPE } from "../tokens.ts";
import { lines, measure, paragraph } from "../type.ts";
import { Surface } from "../widget.ts";
import type { Kit, KitButton, KitOutcome, KitPoint } from "../widget.ts";
import { Button } from "./button.ts";

export type DialogOptions = { text: string; icon?: IconId; action?: IconId; cancel?: boolean | string; actionLabel?: string };

const NO_INSETS: SafeArea = { top: 0, right: 0, bottom: 0, left: 0 };
const CANCEL: KitPoint = { type: "cancel", x: 0, y: 0, dx: 0, dy: 0, tap: false, hit: null };
const LEAVE: KitPoint = { ...CANCEL, type: "leave" };
const PICTURE = 64;
const ACTION_WIDTH = 96;
const LEADING = 1.3;
const TRAVEL = 2 * SPACE.xxl;

export class Dialog {
  readonly root: Group;
  readonly action: Button;
  readonly #surface: Surface;
  readonly #scrim = new Scrim(...DIM.color, 0);
  readonly #shield = new Target();
  readonly #panel = new Group();
  readonly #glass = new Glass();
  readonly #icon: Sprite;
  readonly #card: Card;
  readonly #cancel: Button;
  #text = "";
  #textSize: number = TYPE.body;
  #textRows = 3;
  #width = 0;
  #height = 0;
  #safe = NO_INSETS;
  #closing = 0;
  onClose: (() => void) | null = null;

  constructor(kit: Kit, owner: string, parent: Quad | null = null) {
    this.#surface = new Surface(kit, owner, "none", parent);
    this.root = this.#surface.root;
    this.#surface.semanticModal = true;
    this.root.visible = false;
    const layer = kit.layer;
    layer.add(this.#scrim, this.#surface.content);
    this.#scrim.motion().opacity.tune(MOTION.fade);
    this.#shield.owner = owner;
    layer.add(this.#shield, this.#surface.content);
    layer.add(this.#panel, this.#surface.content);
    this.#panel.motion();
    layer.add(this.#glass, this.#panel);
    this.#glass.radius = RADIUS.sheet;
    this.#glass.solid = true;
    this.#glass.tint(...GLASS.housing);
    this.#icon = layer.sprite(kit.icon("chevron-right"), this.#panel);
    this.#icon.visible = false;
    this.#card = layer.card(`${owner}:dialog:text`, 1, 1, (g, w, h) => {
      paragraph(g, this.#text, w / 2, h / 2, w, { size: this.#textSize, align: "center", leading: LEADING, lines: this.#textRows });
    }, this.#panel);
    this.#card.hittable = false;
    this.action = new Button(this.#surface, "dialog-action", { icon: "chevron-right", primary: true, labelSize: TYPE.label }, this.#panel);
    this.action.semantic = { name: "Continue" };
    this.action.onActivate = () => this.close();
    this.#cancel = new Button(this.#surface, "dialog-cancel", { icon: "close", labelSize: TYPE.label }, this.#panel);
    this.#cancel.semantic = { name: "Cancel" };
    this.#cancel.onActivate = () => this.close();
    this.#cancel.root.visible = false;
    this.layout(layer.width, layer.height, NO_INSETS);
  }

  get accessSurface() { return this.#surface; }
  get accessBody() { return this.#text; }

  get pane() { return this.isOpen ? this.#panel : null; }

  /** Holds input routing until the exit finishes. */
  get isOpen() {
    return this.root.visible;
  }

  open({ text, icon, action, cancel = false, actionLabel = "" }: DialogOptions) {
    if (this.#text !== text) {
      this.#text = text;
      this.#card.invalidate();
    }
    this.#icon.visible = icon !== undefined;
    if (icon) this.#icon.image = this.#surface.kit.icon(icon);
    this.action.icon = action ?? (actionLabel ? undefined : "chevron-right");
    this.action.label = actionLabel;
    this.action.semantic = { name: actionLabel || "Continue" };
    this.#cancel.label = typeof cancel === "string" ? cancel : "";
    this.#cancel.semantic = { name: this.#cancel.label || "Cancel" };
    this.#cancel.icon = this.#cancel.label ? undefined : "close";
    this.#cancel.root.visible = !!cancel;
    this.#layoutPanel();
    const m = this.#panel.motion();
    if (!this.isOpen) {
      m.dy.snap(TRAVEL);
      m.opacity.snap(0);
    }
    this.#closing = 0;
    this.#surface.semanticEnabled = true;
    // Over everything, whatever was added after it.
    this.#surface.kit.layer.raise(this.root);
    this.root.visible = true;
    m.dy.tune(MOTION.rise, MOTION.spring.damping).to(0);
    m.opacity.tune(MOTION.fade).to(1);
    this.#scrim.motion().opacity.to(DIM.opacity);
    this.#surface.focusOn(this.#cancel.label ? this.#cancel : this.action);
    this.#surface.showFocus(true);
  }

  close() {
    if (!this.isOpen || this.#closing > 0) return;
    this.#closing = uiPreferences.reduceMotion ? SHORT_FADE : MOTION.rise;
    this.#surface.semanticEnabled = false;
    this.#surface.point(CANCEL);
    this.#surface.point(LEAVE);
    this.#surface.showFocus(false);
    const m = this.#panel.motion();
    m.dy.tune(MOTION.rise).to(uiPreferences.reduceMotion ? 0 : TRAVEL);
    m.opacity.to(0);
    this.#scrim.motion().opacity.to(0);
  }

  layout(width: number, height: number, safe: SafeArea) {
    this.#width = width;
    this.#height = height;
    this.#safe = safe;
    this.#scrim.place(0, 0, width, height);
    this.#shield.place(0, 0, width, height);
    // An empty target shades the hit map as well as the world.
    this.#shield.hits.begin(this.#surface.owner);
    this.#layoutPanel();
  }

  press(button: KitButton, repeat = false): KitOutcome {
    if (!this.isOpen) return "none";
    if (this.#closing > 0) return "blocked";
    const outcome = this.#surface.press(button, repeat);
    if (outcome === "back") this.close();
    return outcome;
  }

  point(p: KitPoint) {
    return this.isOpen && this.#closing === 0 && this.#surface.point(p);
  }

  update(dt: number) {
    if (!this.isOpen) return;
    this.#surface.update(dt);
    if (this.#closing === 0) return;
    this.#closing = Math.max(0, this.#closing - dt);
    if (this.#closing > 0) return;
    this.root.visible = false;
    this.onClose?.();
  }

  #layoutPanel() {
    const { top, right, bottom, left } = this.#safe;
    const safeWidth = Math.max(0, this.#width - left - right);
    const sentence = Math.ceil(measure(this.#surface.kit.g, this.#text, TYPE.body));
    const pair = !!this.#cancel.label;
    const actionsRoom = pair ? 2 * ACTION_WIDTH + SPACE.md : ACTION_WIDTH;
    const pictureRoom = !pair && this.#cancel.root.visible && this.#icon.visible ? PICTURE + 2 * (SIZE.target + SPACE.xs) : 0;
    const w = Math.min(424, Math.round(safeWidth * 0.9), Math.max(pictureRoom, actionsRoom, sentence) + 2 * SPACE.lg);
    const safeHeight = this.#height - top - bottom;
    const compact = safeHeight < 300;
    const picture = compact ? 42 : PICTURE;
    const padding = Math.min(compact ? SPACE.md : SPACE.lg, Math.floor(w / 6));
    const textWidth = Math.max(1, w - 2 * padding);
    const textY = padding + (this.#icon.visible ? picture + SPACE.md : 0);
    const textRoom = safeHeight - textY - SIZE.pill - SPACE.md - padding;
    const textSize = compact ? TYPE.caption : TYPE.body;
    const lineHeight = Math.max(LEADING, uiPreferences.textScale) * textSize;
    const maxRows = Math.max(1, Math.floor(textRoom / lineHeight));
    const rows = lines(this.#surface.kit.g, this.#text, textWidth, textSize, maxRows).length;
    const textHeight = Math.max(1, Math.ceil(rows * lineHeight));
    if (this.#textSize !== textSize || this.#textRows !== maxRows) this.#card.invalidate();
    this.#textSize = textSize;
    this.#textRows = maxRows;
    const actionY = textY + textHeight + SPACE.md;
    const h = actionY + SIZE.pill + padding;
    const portrait = this.#height > this.#width;
    const y = portrait ? this.#height - bottom - SPACE.xl - h : top + (safeHeight - h) / 2;
    this.#panel.place(Math.round(left + (safeWidth - w) / 2), Math.round(Math.max(top, y)), w, h);
    this.#glass.place(0, 0, w, h);
    this.#icon.place((w - picture) / 2, padding, picture, picture);
    this.#cancel.place(w - padding - SIZE.target, padding, SIZE.target, SIZE.target);
    this.#surface.kit.layer.resizeCard(this.#card, textWidth, textHeight);
    this.#card.place(padding, textY, textWidth, textHeight);
    const actionWidth = Math.min(pair ? 112 : ACTION_WIDTH, pair ? (textWidth - SPACE.md) / 2 : textWidth);
    if (pair) {
      this.#cancel.place((w - SPACE.md) / 2 - actionWidth, actionY, actionWidth, SIZE.pill);
      this.action.place((w + SPACE.md) / 2, actionY, actionWidth, SIZE.pill);
    } else this.action.place((w - actionWidth) / 2, actionY, actionWidth, SIZE.pill);
  }
}
