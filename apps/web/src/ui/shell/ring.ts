// The Ring (docs/design.md, "The Ring"): eight glass bubbles round the hand,
// one for each slot, the world dimmed a little and the fly living on. A
// swipe on the remote or a stick points at a slot as a compass would, the
// arrows step round it, a click or a tap takes it. Each bubble shows the kind
// its slot last held; the slot pointed at is named in a pill in the middle,
// where the hand is.

import { DIM, GLASS, IconBubble, LabelPill, MOTION, Scrim, SIZE, SPACE, Surface, Target, TYPE, uiPreferences, write } from "@fly/ui";
import type { IconId, Kit, KitButton, KitPoint } from "@fly/ui";
import type { Frame } from "../../display.ts";
import { phoneLayout, safeRect } from "../layout.ts";
import { SLOTS } from "./slots.ts";
import { STRINGS } from "../strings.ts";

const BUBBLE = 60;
/** Bubbles' centres from the ring's middle, design units. */
const RADIUS = 96;
/** How far a swipe or a stick must point (in the remote's touch units) before it picks a slot. */
const AIMED = 0.35;
/** Seconds between one bubble coming out and the next, round the ring. */
const STAGGER = 0.025;

const CAMERA_SLOT = SLOTS.findIndex((slot) => slot.id === "camera");
const CAMERA_KINDS = [
  { id: "photo", icon: "frame-close", label: STRINGS.photo.mode, short: "Photo" },
  { id: "above", icon: "frame-whole", label: "From above", short: "Above" },
  { id: "eyes", icon: "view-eyes", label: "Fly’s eyes", short: "Eyes" },
  { id: "inside", icon: "view-inside", label: "Inside it", short: "Inside" },
  { id: "why", icon: "view-why", label: "Why?", short: "Why?" },
] as const;
export type CameraKind = typeof CAMERA_KINDS[number]["id"];
const CAMERA_BUBBLE = 36;
const PHONE_BUBBLE = 42;
const PHONE_PITCH = PHONE_BUBBLE + SPACE.sm;
const CAMERA_SPOTS = [[-21, -20], [21, -20], [-42, 15], [0, 15], [42, 15]] as const;

/** Phone camera views are named on their controls so a tap can commit immediately. */
class CameraBubble extends IconBubble {
  readonly #caption;

  constructor(surface: Surface, id: string, icon: IconId, caption: string) {
    super(surface, id, { icon });
    this.#caption = this.card("caption", 1, 1, (g, w, h) => write(g, caption, w / 2, h / 2, { align: "center", size: TYPE.min, width: w }));
    this.#caption.hittable = false;
  }

  protected override layout(w: number, h: number) {
    super.layout(w, h);
    this.#caption.visible = w > h;
    if (!this.#caption.visible) return;
    this.glass.place(0, 0, w, h);
    this.sprite.place(6, (h - 22) / 2, 22, 22);
    const textW = w - 32;
    this.resize(this.#caption, textW, h);
    this.#caption.place(29, 0, textW, h);
  }
}

export class Ring {
  readonly surface: Surface;
  readonly bubbles: IconBubble[] = [];
  /** Called with the slot taken. */
  onTake: ((slot: number) => void) | null = null;
  onCamera: ((kind: CameraKind) => void) | null = null;
  readonly #cameraKinds: IconBubble[] = [];
  readonly #cameraBack: IconBubble;
  #cameraShown = false;
  #cameraExpanded = false;
  readonly #scrim = new Scrim(...DIM.color, 0);
  /** A tap anywhere off the bubbles closes it. */
  readonly #outside = new Target();
  #open = false;
  #cx = 0;
  #cy = 0;
  #frame: Frame | null = null;
  #anchorX = 0;
  #anchorY = 0;
  #cameraWidth = 78;
  #phone = false;
  #aimX = 0;
  #aimY = 0;
  readonly #delays: number[] = [];
  readonly #name: LabelPill;
  #named = -1;

  constructor(kit: Kit) {
    const s = (this.surface = new Surface(kit, "ring", "both"));
    s.root.visible = false;
    kit.layer.add(this.#scrim, s.content);
    this.#scrim.motion().opacity.tune(MOTION.fade);
    this.#outside.owner = "ring";
    kit.layer.add(this.#outside, s.content);
    this.#outside.is("outside");
    this.#name = new LabelPill(kit, "ring", "ring:name", s.content);
    SLOTS.forEach((slot, i) => {
      const b = new IconBubble(s, `slot-${slot.id}`, { icon: slot.icon });
      b.semantic = { name: STRINGS.ring[slot.id], group: "Tools" };
      b.ringRadius = BUBBLE / 2;
      b.onActivate = () => {
        if (i !== CAMERA_SLOT || (!this.#phone && s.showingFocus)) {
          this.#take(i);
          return;
        }
        this.#cameraExpanded = true;
        if (s.showingFocus) {
          this.#showCamera(true);
          s.focusOn(this.#cameraKinds[0]);
        }
      };
      const m = b.root.motion();
      m.dx.tune(MOTION.spring.response, 0.7);
      m.dy.tune(MOTION.spring.response, 0.7);
      m.opacity.tune(MOTION.fade);
      b.root.opacity = 0;
      this.bubbles.push(b);
      this.#delays.push(0);
    });
    CAMERA_KINDS.forEach(({ id, icon, label, short }) => {
      const b = new CameraBubble(s, `camera-${id}`, icon, short);
      b.semantic = { name: label, group: "Camera views" };
      b.ringRadius = CAMERA_BUBBLE / 2;
      b.root.visible = false;
      b.onActivate = () => {
        this.close();
        this.onCamera?.(id);
      };
      this.#cameraKinds.push(b);
    });
    this.#cameraBack = new CameraBubble(s, "ring-tools", "back", "Tools");
    this.#cameraBack.semantic = { name: "Back to tools" };
    this.#cameraBack.root.visible = false;
    this.#cameraBack.onActivate = () => {
      this.#cameraExpanded = false;
      s.focusOn(this.bubbles[CAMERA_SLOT]);
      this.#showCamera(false);
    };
  }

  get isOpen() {
    return this.#open;
  }

  layout(frame: Frame) {
    this.#frame = frame;
    this.#phone = phoneLayout(frame);
    const { width, height } = frame.design;
    this.#scrim.place(0, 0, width, height);
    this.#outside.place(0, 0, width, height);
    if (this.#open) {
      this.#placeSlots();
      this.#showCamera(this.#cameraShown, true);
      this.#named = -1;
      this.#name.show(false);
    }
  }

  /** Opens on the held slot. On a phone it opens where the player's thumb already is. */
  open(x: number, y: number, current: number, away: boolean, focus: boolean) {
    this.#anchorX = x;
    this.#anchorY = y;
    this.#placeSlots();
    this.#open = true;
    this.#cameraExpanded = false;
    this.#showCamera(false);
    this.#aimX = this.#aimY = 0;
    const s = this.surface;
    s.root.visible = true;
    this.#scrim.motion().opacity.to(DIM.opacity * 0.45);
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i];
      b.icon = SLOTS[i].id === "build" && away ? "place-house" : SLOTS[i].icon;
      b.glass.tint(...(i === current ? GLASS.chosen : GLASS.body));
      b.semantic!.selected = i === current;
      const { x, y, w } = b.root;
      // From the middle out, one after another round the ring.
      const m = b.root.motion();
      m.dx.snap(uiPreferences.reduceMotion ? 0 : this.#cx - (x + w / 2));
      m.dy.snap(uiPreferences.reduceMotion ? 0 : this.#cy - (y + w / 2));
      m.opacity.snap(0);
      b.root.dx = m.dx.value;
      b.root.dy = m.dy.value;
      b.root.opacity = 0;
      this.#delays[i] = ((i - current + SLOTS.length) % SLOTS.length) * STAGGER;
    }
    s.focusOn(this.bubbles[current]);
    s.showFocus(focus);
    this.#named = -1;
  }

  close() {
    if (!this.#open) return;
    this.#open = false;
    this.#cameraExpanded = false;
    this.#showCamera(false);
    for (const b of this.#cameraKinds) {
      b.hovered = false;
    }
    this.surface.showFocus(false);
    this.#name.show(false);
    this.#scrim.motion().opacity.to(0);
    for (const b of this.bubbles) {
      const m = b.root.motion();
      m.dx.to(uiPreferences.reduceMotion ? 0 : this.#cx - (b.root.x + b.root.w / 2));
      m.dy.to(uiPreferences.reduceMotion ? 0 : this.#cy - (b.root.y + b.root.h / 2));
      m.opacity.to(0);
      b.hovered = false;
    }
  }

  /** The slot pointed at now. */
  get pointed(): number {
    const f = this.surface.focus.current;
    if (f && this.#cameraKinds.includes(f as IconBubble)) return CAMERA_SLOT;
    return f ? this.bubbles.indexOf(f as IconBubble) : -1;
  }

  /**
   * A swipe or a stick, in the remote's touch units (y up): enough of it
   * points at the slot that way round the ring, as a compass needle would.
   */
  aim(dx: number, dy: number) {
    if (!this.#open) return;
    this.#aimX = this.#aimX * 0.85 + dx;
    this.#aimY = this.#aimY * 0.85 + dy;
    if (Math.hypot(this.#aimX, this.#aimY) < AIMED) return;
    // Clockwise from the top, as the slots are.
    const turn = Math.atan2(this.#aimX, this.#aimY);
    const i = (Math.round((turn / (Math.PI * 2)) * SLOTS.length) + SLOTS.length) % SLOTS.length;
    this.surface.showFocus(true);
    this.surface.focusOn(this.bubbles[i]);
  }

  /**
   * A button while it is open: Select takes, Back or Play/Pause closes, and
   * the arrows step round the ring, one slot at a time, never by where the
   * bubbles are (they are still flying out as it opens): Right clockwise,
   * Left back, Up and Down along it towards its top or its bottom. Up on the
   * Camera opens its kinds instead.
   */
  press(button: KitButton, repeat: boolean) {
    if (button === "back" || button === "playPause") {
      if (!repeat) this.close();
      return;
    }
    if (button === "select") {
      this.surface.press(button, repeat);
      return;
    }
    const s = this.surface;
    if (!s.showingFocus) {
      // Opened by a pointer: the first arrow shows where focus is.
      if (!repeat) s.showFocus(true);
      return;
    }
    const current = s.focus.current as IconBubble | null;
    const kind = current ? this.#cameraKinds.indexOf(current) : -1;
    // On the Camera's kinds, Left and Right go round them and Down goes back to the Camera.
    if (kind >= 0) {
      if (button === "left" || button === "right") s.focusOn(this.#cameraKinds[(kind + this.#cameraKinds.length + (button === "left" ? -1 : 1)) % this.#cameraKinds.length]);
      else if (button === "down" && !repeat) s.focusOn(this.bubbles[CAMERA_SLOT]);
      return;
    }
    // Up on the Camera opens its kinds.
    if (current === this.bubbles[CAMERA_SLOT] && button === "up") {
      if (repeat) return;
      this.#showCamera(true);
      s.focusOn(this.#cameraKinds[0]);
      return;
    }
    const n = SLOTS.length;
    const at = Math.max(0, this.pointed);
    s.focusOn(this.bubbles[(at + ringStep(button, at, n) + n) % n]);
  }

  point(p: KitPoint) {
    if (!this.#open) return false;
    // A tap off the bubbles closes it.
    if (p.type === "up" && p.tap && p.hit?.kind === "outside") {
      this.close();
      return true;
    }
    if (!this.#phone && p.type === "down" && !p.hit?.id?.startsWith("camera-")) this.#cameraExpanded = false;
    return this.surface.point(p);
  }

  update(dt: number) {
    if (!this.surface.root.visible) return;
    for (let i = 0; i < this.bubbles.length; i++) {
      if (!this.#open || this.#delays[i] < 0) continue;
      this.#delays[i] -= dt;
      if (this.#delays[i] >= 0 && !uiPreferences.reduceMotion) continue;
      this.#delays[i] = -1;
      const m = this.bubbles[i].root.motion();
      m.dx.to(0);
      m.dy.to(0);
      m.opacity.to(1);
    }
    this.surface.update(dt);
    if (this.#open) {
      let named = -1;
      for (let i = 0; i < this.bubbles.length; i++) if (this.bubbles[i].hovered) named = i;
      let kind = this.#cameraKinds.findIndex((b) => b.hovered);
      if (this.surface.showingFocus) {
        if (named < 0) named = this.pointed;
        if (kind < 0) kind = this.#cameraKinds.findIndex((b) => b === this.surface.focus.current);
      }
      if (this.surface.showingFocus || (named >= 0 && named !== CAMERA_SLOT)) this.#cameraExpanded = false;
      else if (!this.#phone && named === CAMERA_SLOT) this.#cameraExpanded = true;
      const camera = this.#cameraExpanded || kind >= 0 || (!this.#phone && named === CAMERA_SLOT);
      this.#showCamera(camera);
      const key = this.#phone && camera ? -1 : kind >= 0 ? SLOTS.length + kind : camera ? CAMERA_SLOT : named;
      if (key !== this.#named) {
        this.#named = key;
        if (key >= 0) {
          this.#name.text = kind >= 0 ? CAMERA_KINDS[kind].label : named === CAMERA_SLOT && this.surface.showingFocus ? "↑ Views" : STRINGS.ring[SLOTS[key].id];
          const y = this.#phone ? this.#cy - (PHONE_PITCH + PHONE_BUBBLE) / 2 - SIZE.labelPill - SPACE.sm : this.#cy + (camera ? -66 : -15);
          this.#name.placeAt(this.#cx, y);
        }
        this.#name.show(key >= 0);
      }
    }
    if (!this.#open && this.#scrim.opacity < 0.002) this.surface.root.visible = false;
  }

  #showCamera(show: boolean, force = false) {
    if (!force && show === this.#cameraShown) return;
    this.#cameraShown = show;
    for (const bubble of this.#cameraKinds) bubble.root.visible = show;
    this.#cameraBack.root.visible = this.#phone && show;
    for (const bubble of this.bubbles) bubble.root.visible = !this.#phone || !show;
  }

  #placeSlots() {
    if (!this.#frame) return;
    const a = safeRect(this.#frame);
    const reach = RADIUS + BUBBLE / 2 + TYPE.label + 8;
    this.#cx = this.#phone ? a.x + a.w / 2 : Math.max(a.x + reach, Math.min(a.x + a.w - reach, this.#anchorX));
    this.#cy = this.#phone ? a.y + a.h - SPACE.sm - (PHONE_PITCH + PHONE_BUBBLE) / 2
      : Math.max(a.y + reach, Math.min(a.y + a.h - reach, this.#anchorY));
    this.#cameraWidth = Math.max(PHONE_BUBBLE, Math.min(78, (a.w - 4 * SPACE.sm) / 3));
    for (let i = 0; i < this.bubbles.length; i++) {
      if (this.#phone) {
        this.#phoneSpot(this.bubbles[i], i, 4);
      } else {
        const angle = (i / SLOTS.length) * Math.PI * 2;
        this.bubbles[i].place(this.#cx + Math.sin(angle) * RADIUS - BUBBLE / 2, this.#cy - Math.cos(angle) * RADIUS - BUBBLE / 2, BUBBLE, BUBBLE);
      }
    }
    for (let i = 0; i < this.#cameraKinds.length; i++) {
      const bubble = this.#cameraKinds[i];
      if (this.#phone) this.#phoneSpot(bubble, i + 1, 3, this.#cameraWidth);
      else {
        const [x, y] = CAMERA_SPOTS[i];
        bubble.place(this.#cx + x - CAMERA_BUBBLE / 2, this.#cy + y - CAMERA_BUBBLE / 2, CAMERA_BUBBLE, CAMERA_BUBBLE);
      }
    }
    if (this.#phone) this.#phoneSpot(this.#cameraBack, 0, 3, this.#cameraWidth);
  }

  #phoneSpot(bubble: IconBubble, index: number, columns: number, w = PHONE_BUBBLE) {
    const x = this.#cx + (index % columns - (columns - 1) / 2) * (w + SPACE.sm);
    const y = this.#cy + (Math.floor(index / columns) - 0.5) * PHONE_PITCH;
    bubble.place(x - w / 2, y - PHONE_BUBBLE / 2, w, PHONE_BUBBLE);
  }

  #take(i: number) {
    this.onTake?.(i);
    this.close();
  }
}

/**
 * Which way an arrow steps round a ring of `n` slots numbered clockwise from
 * the top, from slot `at`: 1 clockwise, -1 back, 0 nowhere. Up and Down go
 * the shorter way towards the top or the bottom slot, and stop there; from
 * the other end they set off clockwise.
 */
export function ringStep(button: "up" | "down" | "left" | "right", at: number, n: number): 1 | 0 | -1 {
  if (button === "right") return 1;
  if (button === "left") return -1;
  const bottom = n / 2;
  if (button === "up" ? at === 0 : at === bottom) return 0;
  // The right half (between the top and the bottom) goes down clockwise; the left half goes up clockwise.
  const right = at > 0 && at < bottom;
  return (button === "down") === (right || at === 0) ? 1 : -1;
}
