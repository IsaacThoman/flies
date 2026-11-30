// The fly's name, asked once (docs/design.md, "Arrival"): one card rising from
// below with the world dimmed a little and still moving above it. The fly's
// portrait, the name the game suggests, and two buttons: the pencil to type
// another, the check to keep what is shown. One press keeps the suggestion.
// Typing is the device's own: the Apple TV's keyboard screen, a browser's
// keys, a phone's keyboard (opened from the tap itself, game.ts #typeOnTap).
// The name shows as it is typed, on the card, with its caret.

import type { SafeArea, TextEntry } from "@fly/contracts";
import { Button, COLOR, DIM, Glass, Group, MOTION, RADIUS, SIZE, SPACE, Scrim, Surface, TYPE, Target, Widget, measure, setType, write } from "@fly/ui";
import type { AtlasImage, Card, Kit, KitButton, KitPoint, Quad, Sprite } from "@fly/ui";
import { paintFlyPortrait } from "../fly-portrait.ts";
import { STRINGS } from "../strings.ts";

const PORTRAIT = 64;
const FIELD = 50;
const MOST_WIDE = 320;
const BESIDE_WIDE = 260;
/** Shorter than this (design units), and wide, the card stands beside the fly rather than under it. */
const SHORT = 360;
/** At most this many characters, as the fly's book allows. */
export const NAME_MOST = 24;
const KEEP_WIDTH = 132;
const RISE = 2 * SPACE.xxl;
/** Seconds after the card starts to rise before its focus ring shows. */
const FOCUS_AFTER = 0.3;
const NO_INSETS: SafeArea = { top: 0, right: 0, bottom: 0, left: 0 };
const CANCEL: KitPoint = { type: "cancel", x: 0, y: 0, dx: 0, dy: 0, tap: false, hit: null };

/** The name, as a target of its own: a tap on it types, as the pencil does. */
class NameField extends Widget {
  readonly #card: Card;
  value = "";
  caret = -1;

  constructor(surface: Surface, parent: Quad) {
    super(surface, "name-field", parent, false);
    this.#card = this.card("text", 1, 1, (g, w, h, hits) => {
      const size = TYPE.title;
      const typing = this.caret >= 0;
      // While typing, the end with the caret stays in view.
      const shift = typing ? Math.max(0, measure(g, this.value.slice(0, this.caret), size) - w + 8) : 0;
      const align = typing && shift > 0 ? "left" : "center";
      g.save();
      g.beginPath();
      g.rect(0, 0, w, h);
      g.clip();
      write(g, this.value, align === "center" ? w / 2 : -shift, h / 2 + 2, { size, align, width: align === "center" ? w : undefined });
      if (typing) {
        setType(g, size);
        const full = g.measureText(this.value).width;
        const left = align === "center" ? (w - Math.min(w, full)) / 2 : -shift;
        g.fillStyle = COLOR.aquaDeep;
        g.fillRect(left + g.measureText(this.value.slice(0, this.caret)).width + 1, h / 2 - 15, 2.5, 30);
        g.fillStyle = COLOR.rim;
        g.fillRect(SPACE.lg, h - 3, w - 2 * SPACE.lg, 2);
      }
      g.restore();
      this.target(hits, 0, 0, w, h);
    });
    this.#card.owner = surface.owner;
  }

  show(value: string, caret: number) {
    if (value === this.value && caret === this.caret) return;
    this.value = value;
    this.caret = caret;
    this.#card.invalidate();
  }

  // Assistive tech reads the name as it is drawn; its pencil and its check are the card's actions.
  protected override describeContents() {
    return { kind: "text" as const, name: this.value };
  }

  protected layout(w: number, h: number) {
    this.layer.resizeCard(this.#card, w, h);
    this.#card.place(0, 0, w, h);
  }
}

export class NameCard {
  readonly surface: Surface;
  /** Called with the name to keep, as the card goes. */
  onKeep: ((name: string) => void) | null = null;
  readonly #kit: Kit;
  readonly #typing: TextEntry | null;
  readonly #scrim = new Scrim(...DIM.color, 0);
  readonly #shield = new Target();
  readonly #panel = new Group();
  readonly #glass = new Glass();
  readonly #portrait: Sprite;
  readonly #portraits: readonly [AtlasImage, AtlasImage];
  readonly #field: NameField;
  readonly #type: Button;
  readonly #keep: Button;
  #name = "";
  #typingNow = false;
  #closing = 0;
  #focusIn = 0;
  #width = 0;
  #height = 0;
  #safe = NO_INSETS;

  constructor(kit: Kit, typing: TextEntry | null) {
    this.#kit = kit;
    this.#typing = typing;
    const s = (this.surface = new Surface(kit, "name"));
    s.root.visible = false;
    const layer = kit.layer;
    layer.add(this.#scrim, s.content);
    this.#scrim.motion().opacity.tune(MOTION.fade);
    // Taps off the card land on nothing: the world under it isn't the hand's while the card asks.
    this.#shield.owner = "name";
    layer.add(this.#shield, s.content);
    layer.add(this.#panel, s.content);
    this.#panel.motion();
    layer.add(this.#glass, this.#panel);
    this.#glass.radius = RADIUS.sheet;
    this.#glass.solid = true;
    const draw = (mirror: boolean) => layer.icon(`name:portrait:${mirror}`, 192, 192, (g, w, h) => paintFlyPortrait(g, w, h, mirror));
    this.#portraits = [draw(false), draw(true)];
    this.#portrait = layer.sprite(this.#portraits[0], this.#panel);
    this.#field = new NameField(s, this.#panel);
    this.#field.onActivate = () => this.#beginTyping();
    this.#type = new Button(s, "name-type", { icon: "pencil" }, this.#panel);
    this.#type.semantic = { name: STRINGS.flyBook.typeName };
    this.#type.onActivate = () => this.#beginTyping();
    this.#type.root.visible = typing !== null;
    this.#keep = new Button(s, "name-keep", { icon: "check", primary: true }, this.#panel);
    this.#keep.onActivate = () => this.#keepIt();
  }

  get isOpen() {
    return this.surface.root.visible;
  }

  /** Typing into it now (the keyboard has the keys). */
  get typing() {
    return this.#typingNow;
  }

  /** What has the remote's focus, for scripts. */
  get focusId() {
    return this.surface.focus.current?.id ?? "";
  }

  open(name: string, mirrored: boolean) {
    this.#shown(name);
    this.#portrait.image = this.#portraits[mirrored ? 1 : 0];
    this.#closing = 0;
    const layer = this.#kit.layer;
    layer.raise(this.surface.root);
    this.surface.root.visible = true;
    this.#layoutPanel();
    const m = this.#panel.motion();
    m.dy.snap(RISE).tune(MOTION.rise, MOTION.spring.damping).to(0);
    m.opacity.snap(0).tune(MOTION.fade).to(1);
    // Dimmed only a little: the fly above it is what the name is for.
    this.#scrim.motion().opacity.snap(0).to(DIM.opacity * 0.45);
    this.surface.focusOn(this.#keep);
    // The ring comes once the card has risen under it: shown now, it would start where the button was laid out before it moved.
    this.surface.showFocus(false);
    this.#focusIn = FOCUS_AFTER;
  }

  layout(width: number, height: number, safe: SafeArea) {
    this.#width = width;
    this.#height = height;
    this.#safe = safe;
    this.#scrim.place(0, 0, width, height);
    this.#shield.place(0, 0, width, height);
    this.#layoutPanel();
  }

  /** How far up the screen the card's top is, design units: the camera keeps the fly above it. */
  get top() {
    return this.#panel.y;
  }

  /** On a short, wide screen (a phone on its side) the card stands at the right, and the camera keeps the fly left of it: its left edge, or null when it is low in the middle. */
  get left(): number | null {
    return this.#beside ? this.#panel.x : null;
  }

  get #beside() {
    return this.#height < SHORT && this.#width > this.#height * 1.4;
  }

  press(button: KitButton, repeat = false) {
    if (!this.isOpen || this.#closing > 0) return;
    if (this.#typingNow) {
      // The keys are the keyboard's; Back (the remote's Menu) leaves it, keeping the name as it was.
      if (button === "back" && !repeat) this.#stopTyping(false);
      return;
    }
    // A press before the ring has come counts as if it had: an arrow moves at once.
    if (this.#focusIn > 0) {
      this.#focusIn = 0;
      this.surface.showFocus(true);
    }
    // Back keeps the suggestion too: there is no way past the card that leaves the fly without a name.
    if (this.surface.press(button, repeat) === "back") this.#keepIt();
  }

  point(p: KitPoint) {
    if (!this.isOpen || this.#closing > 0 || this.#typingNow) return false;
    return this.surface.point(p);
  }

  /** A tap on the pencil or the name, as it lifts: a phone's keyboard comes up only for a field focused in the tap itself. */
  typeNow(id: string) {
    if (!this.isOpen || this.#closing > 0 || this.#typingNow || (id !== "name-type" && id !== "name-field")) return false;
    this.surface.point(CANCEL);
    this.#beginTyping();
    return true;
  }

  update(dt: number) {
    if (!this.isOpen) return;
    if (this.#focusIn > 0) {
      this.#focusIn -= dt;
      if (this.#focusIn <= 0 && !this.#typingNow && this.#closing === 0) this.surface.showFocus(true);
    }
    if (this.#typingNow) this.#followTyping();
    this.surface.update(dt);
    if (this.#closing === 0) return;
    this.#closing = Math.max(0, this.#closing - dt);
    if (this.#closing === 0) this.surface.root.visible = false;
  }

  /** The name the card shows and its check keeps. */
  #shown(name: string) {
    this.#name = name;
    this.#field.show(name, -1);
    this.#keep.semantic = { name: STRINGS.flyBook.keepName(name) };
  }

  #beginTyping() {
    const typing = this.#typing;
    if (!typing || this.#typingNow || this.#closing > 0) return;
    this.#typingNow = true;
    this.surface.showFocus(false);
    typing.begin({ id: "arrival-name", value: this.#name, kind: "name", label: STRINGS.flyBook.name, max: NAME_MOST });
    this.#field.show(typing.value, typing.caret);
  }

  #followTyping() {
    const typing = this.#typing!;
    this.#field.show(typing.value, typing.caret);
    const ended = typing.take();
    if (ended) this.#stopTyping(ended === "done");
  }

  #stopTyping(done: boolean) {
    const typing = this.#typing!;
    const typed = typing.value.trim();
    if (typing.active) typing.end();
    this.#typingNow = false;
    this.#shown(done && typed ? typed : this.#name);
    // Typed and done, the card shows it and the check keeps it: the same one press as the suggestion.
    this.surface.focusOn(this.#keep);
    this.surface.showFocus(true);
  }

  #keepIt() {
    if (this.#closing > 0) return;
    if (this.#typingNow) this.#stopTyping(true);
    this.#closing = MOTION.rise;
    this.surface.point(CANCEL);
    this.surface.showFocus(false);
    const m = this.#panel.motion();
    m.dy.tune(MOTION.rise).to(RISE);
    m.opacity.to(0);
    this.#scrim.motion().opacity.to(0);
    this.onKeep?.(this.#name);
  }

  #layoutPanel() {
    const { top, right, bottom, left } = this.#safe;
    const safeWidth = Math.max(0, this.#width - left - right);
    const w = Math.min(this.#beside ? BESIDE_WIDE : MOST_WIDE, Math.round(safeWidth * 0.9));
    const pad = SPACE.lg;
    const h = pad + PORTRAIT + SPACE.xs + FIELD + SPACE.sm + SIZE.pill + pad;
    // Low, in reach of a thumb on a phone, and under the fly; on a short wide screen, at the right, where the thumb is, beside it.
    const safeHeight = Math.max(0, this.#height - top - bottom);
    const x = this.#beside ? this.#width - right - SPACE.xl - w : left + (safeWidth - w) / 2;
    const y = this.#beside ? top + (safeHeight - h) / 2 : Math.max(top, this.#height - bottom - SPACE.xl - h);
    this.#panel.place(Math.round(x), Math.round(y), w, h);
    this.#glass.place(0, 0, w, h);
    this.#portrait.place((w - PORTRAIT) / 2, pad, PORTRAIT, PORTRAIT);
    this.#field.place(pad, pad + PORTRAIT + SPACE.xs, w - 2 * pad, FIELD);
    const by = pad + PORTRAIT + SPACE.xs + FIELD + SPACE.sm;
    const typeWidth = this.#type.root.visible ? SIZE.pill + SPACE.md : 0;
    const keepWidth = Math.min(KEEP_WIDTH, w - 2 * pad - typeWidth);
    const x0 = (w - keepWidth - typeWidth) / 2;
    if (typeWidth) this.#type.place(x0, by, SIZE.pill, SIZE.pill);
    this.#keep.place(x0 + typeWidth, by, keepWidth, SIZE.pill);
  }
}
