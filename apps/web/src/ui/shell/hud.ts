// Play's few things on screen: the fly status pill at the top left (what it is
// doing, notable physiological needs, and companion dots when running several
// local flies), what is in hand at the bottom with its neighbouring kinds, and
// a Home button at the top right for a pointer.

import { Button, Carousel, Glass, Group, IconBubble, KIT_HIT, LabelPill, MOTION, SPACE, Scrim, Sprite, Surface, TYPE, Target, Toast, Widget, write } from "@fly/ui";
import type { Card, CarouselItem, Hit, IconId, Kit, KitPoint, Quad } from "@fly/ui";
import type { SafeArea } from "@fly/contracts";
import type { Activity } from "../../life.ts";
import { flyCount } from "../screens/visit-art.ts";
import type { HudLayout } from "../layout.ts";
import { STRINGS } from "../strings.ts";

/** What the status pill shows: activity, notable needs, and companion dots when living several flies. */
export type BadgeState = {
  colour: string;
  activity: Activity;
  needs: readonly IconId[];
  /** The other flies' colours, in line. */
  companions: readonly string[];
  switchCue?: boolean;
};

const ACTIVITY_ICONS: Readonly<Record<Activity, IconId>> = {
  resting: "act-resting",
  sleeping: "act-sleeping",
  walking: "act-walking",
  backing: "act-backing",
  turning: "act-turning",
  grooming: "act-grooming",
  feeding: "act-feeding",
  tasting: "act-tasting",
  singing: "act-singing",
  flying: "act-flying",
  falling: "act-falling",
  waiting: "act-waiting",
};

const SIZE_VISIT = 40;
const DOT = 18;
const ICON = 32;
const NEED = 26;
const MATE = 14;
/** Most needs shown at once: hunger, thirst, sleep. */
const NEEDS = 3;
const MATES = 3;

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/**
 * The fly status pill: an activity icon, notable needs, and (when living
 * several flies) dots to follow another fly.
 */
class Badge extends Widget {
  readonly glass = new Glass();
  readonly #dot = new Scrim(1, 1, 1, 1);
  readonly #switchCue: LabelPill;
  readonly #activity: Sprite;
  readonly #needs: Sprite[] = [];
  readonly #mates: Scrim[] = [];
  readonly #mateHits: Target[] = [];
  #width = 0;
  #colour = "";
  #activityShown: Activity | "" = "";
  #needCount = 0;
  #shownNeeds: readonly IconId[] = [];
  #mateCount = 0;
  /** Pressed on another fly's dot (1 to 3). */
  onFollow: ((index: number) => void) | null = null;

  constructor(surface: Surface, parent: Quad | null) {
    super(surface, "badge", parent, false);
    const layer = this.layer;
    this.glass.shadow = 0.7;
    layer.add(this.glass, this.root);
    layer.add(this.#dot, this.root);
    this.#dot.visible = false;
    this.#switchCue = new LabelPill(this.kit, surface.owner, "badge:switch", this.root);
    this.#switchCue.text = STRINGS.switchFly;
    this.#activity = layer.sprite(this.kit.icon("act-resting"), this.root);
    for (let i = 0; i < NEEDS; i++) {
      const s = layer.sprite(this.kit.icon("need-hungry"), this.root);
      s.visible = false;
      s.motion().scale.tune(MOTION.spring.response, MOTION.spring.damping);
      this.#needs.push(s);
    }
    for (let i = 0; i < MATES; i++) {
      const dot = layer.add(new Scrim(1, 1, 1, 1), this.root);
      dot.visible = false;
      this.#mates.push(dot);
      const hit = new Target();
      hit.owner = surface.owner;
      layer.add(hit, this.root).is(KIT_HIT, i + 1, 0, this.id);
      hit.visible = false;
      this.#mateHits.push(hit);
    }
    this.glass.motion();
  }

  sync(state: BadgeState) {
    let relayout = false;
    if (state.colour !== this.#colour) {
      this.#colour = state.colour;
      this.#dot.tint(...rgb(state.colour));
    }
    if (state.activity !== this.#activityShown) {
      this.#activityShown = state.activity;
      this.#activity.image = this.kit.icon(ACTIVITY_ICONS[state.activity]);
    }
    this.#shownNeeds = state.needs;
    const needs = Math.min(NEEDS, state.needs.length);
    for (let i = 0; i < NEEDS; i++) {
      const s = this.#needs[i];
      const on = i < needs;
      if (on) {
        const image = this.kit.icon(state.needs[i]);
        if (s.image !== image || !s.visible) {
          s.image = image;
          if (!s.visible) s.motion().scale.snap(0.4).to(1);
        }
      }
      s.visible = on;
    }
    if (needs !== this.#needCount) {
      this.#needCount = needs;
      relayout = true;
    }
    const mates = Math.min(MATES, state.companions.length);
    this.#dot.visible = mates > 0;
    for (let i = 0; i < MATES; i++) {
      const on = i < mates;
      this.#mates[i].visible = on;
      this.#mateHits[i].visible = on;
      if (on) this.#mates[i].tint(...rgb(state.companions[i]));
    }
    if (mates !== this.#mateCount) {
      this.#mateCount = mates;
      relayout = true;
    }
    if (relayout) this.layout(this.root.w, this.root.h);
    this.#switchCue.show(!!state.switchCue);
  }

  /** Where another fly's dot is on the screen (its middle, design units), into `out`: false if it isn't shown. */
  mateAt(index: number, out: [number, number]) {
    const dot = this.#mates[index];
    if (!dot?.visible) return false;
    out[0] = dot.wx + dot.w / 2;
    out[1] = dot.wy + dot.h / 2;
    return true;
  }

  protected override describeContents() {
    const needs = this.#shownNeeds.map((icon) => icon.slice("need-".length));
    return { name: "Fly status", description: [this.#activityShown, ...needs].filter(Boolean).join(", ") };
  }

  /** Its width now, for what sits beside it. */
  get width() {
    return this.#width;
  }

  override pointUp(hit: Hit, p: KitPoint, use: boolean) {
    super.pointUp(hit, p, false);
    if (use && hit.index > 0) this.onFollow?.(hit.index);
  }

  protected layout(_w: number, h: number) {
    let x = SPACE.md;
    const cy = h / 2;
    if (this.#mateCount > 0) {
      this.#dot.place(x, cy - DOT / 2, DOT, DOT);
      this.#dot.radius = DOT / 2;
      x += DOT + SPACE.sm;
    }
    this.#activity.place(x, cy - ICON / 2, ICON, ICON);
    x += ICON;
    for (let i = 0; i < this.#needCount; i++) {
      x += SPACE.xs;
      this.#needs[i].place(x, cy - NEED / 2, NEED, NEED);
      x += NEED;
    }
    if (this.#mateCount > 0) x += SPACE.md;
    for (let i = 0; i < this.#mateCount; i++) {
      this.#mates[i].place(x, cy - MATE / 2, MATE, MATE);
      this.#mates[i].radius = MATE / 2;
      this.#mateHits[i].place(x - 6, 0, MATE + 12, h);
      x += MATE + SPACE.sm;
    }
    x += SPACE.md;
    this.#width = x;
    this.#switchCue.placeAt(this.#switchCue.width / 2, h + 5);
    this.glass.place(0, 0, x, h);
    this.glass.radius = h / 2;
  }
}

export class PlayHud {
  readonly surface: Surface;
  readonly badge: Badge;
  readonly inHand: Carousel;
  readonly weather: IconBubble;
  readonly home: IconBubble;
  readonly visit: Button;
  readonly toast: Toast;
  /** The remote's button that opens the Ring, shown beside what's in hand until the Ring has been opened once. */
  readonly #hint: Sprite;
  readonly #name: LabelPill;
  readonly #ringLabel: LabelPill;
  #hintShown = false;
  #behind = false;
  #homeShown = false;
  #visitName: string | null = null;
  #visitors = 0;
  #cx = 0;
  #nameY = 0;
  #shortReplay = false;
  #layout: HudLayout | null = null;

  constructor(kit: Kit) {
    const s = (this.surface = new Surface(kit, "play"));
    this.badge = new Badge(s, null);
    this.inHand = new Carousel(s, "in-hand", { items: [], index: 0, wrap: true, labels: false });
    this.inHand.semantic = { name: "In hand" };
    this.weather = new IconBubble(s, "weather", { icon: "weather-now" });
    this.home = new IconBubble(s, "home", { icon: "home" });
    this.visit = new Button(s, "visit-table", { labelSize: TYPE.min, icon: "home-visit" });
    this.visit.root.visible = false;
    this.home.root.visible = false;
    this.home.root.motion().opacity.tune(MOTION.fade);
    this.#name = new LabelPill(kit, "play", "in-hand:name", s.content);
    this.#ringLabel = new LabelPill(kit, "play", "in-hand:ring", s.content, "Ring");
    this.#ringLabel.size = TYPE.min;
    this.#ringLabel.height = 24;
    this.#hint = kit.layer.sprite(kit.icon("remote-up"), s.content);
    this.#hint.opacity = 0;
    this.#hint.motion().opacity.tune(MOTION.fade);
    this.toast = new Toast(kit, "play", s.content);
  }

  /** Where everything goes (ui/layout.ts, which the pictures in the corners keep clear of too). */
  layout(L: HudLayout, width: number, height: number, safe: SafeArea) {
    this.#layout = L;
    this.#nameY = L.nameY;
    this.#cx = L.cx;
    this.badge.place(L.badge.x, L.badge.y, Math.max(60, this.badge.width), L.badge.h);
    this.inHand.place(L.hand.x, L.hand.y, L.hand.w, L.hand.h);
    this.weather.place(L.weather.x, L.weather.y, L.weather.w, L.weather.h);
    this.#name.placeAt(L.cx, L.nameY);
    this.#hint.place(L.hint.x, L.hint.y, L.hint.w, L.hint.h);
    this.#ringLabel.placeAt(L.hint.x + L.hint.w / 2, L.nameY);
    this.#placeHome(L);
    const beside = L.home.x + L.home.w - L.weather.x - L.weather.w - SPACE.md;
    const side = beside >= 202;
    const chipW = Math.min(side ? beside : 242, width - safe.left - safe.right - 2 * SPACE.lg);
    const x = side ? L.home.x + L.home.w - chipW : L.cx - chipW / 2;
    const y = side ? L.hand.y + L.hand.h - SIZE_VISIT : L.hand.y - SIZE_VISIT - SPACE.sm;
    this.visit.place(x, y, chipW, SIZE_VISIT);
    this.toast.layout(width, height, safe);
  }

  /** What's in hand: the kinds of its slot, and which is held. */
  hold(items: readonly CarouselItem[], index: number) {
    if (items !== this.inHand.items) this.inHand.setItems(items, index);
    else this.inHand.choose(index, true);
    const item = items[index];
    if (item && this.#name.text !== item.label) {
      this.#name.text = item.label;
      this.#name.placeAt(this.#cx, this.#nameY);
    }
    this.#name.show(!!item && !this.#behind);
  }

  /** The Sky's weather beside its times of day, or nothing for any other slot. */
  showWeather(icon: IconId | null) {
    this.weather.root.visible = icon !== null;
    if (icon) {
      this.weather.icon = icon;
      this.weather.semantic ??= { name: "Change weather" };
      this.weather.semantic.description = icon.slice("weather-".length).replace(/-/g, " ");
    }
  }

  showVisit(name: string | null, flies: number) {
    this.visit.root.visible = name !== null && !this.#behind && !this.#shortReplay;
    if (name === this.#visitName && flies === this.#visitors) return;
    this.#visitName = name;
    this.#visitors = flies;
    if (name) {
      this.visit.label = `${name} · ${flyCount(flies)}`;
      const { x, y, w, h } = this.visit.root;
      this.visit.place(x, y, w, h);
    }
  }

  /** The hand is a pointer: Home has a button. The remote has Back. */
  pointing(on: boolean) {
    if (on === this.#homeShown) return;
    this.#homeShown = on;
    this.home.root.visible = true;
    this.home.root.motion().opacity.to(on ? 1 : 0);
    if (!on) this.home.hovered = false;
  }

  shortReplay(on: boolean) {
    if (on === this.#shortReplay) return;
    this.#shortReplay = on;
    this.badge.root.visible = !on;
    if (this.#layout) this.#placeHome(this.#layout);
  }

  #placeHome({ home, hand }: HudLayout) {
    const y = this.#shortReplay ? hand.y + (hand.h - home.h) / 2 : home.y;
    this.home.place(home.x, y, home.w, home.h);
  }

  /** The Ring is open over it: what's in hand steps back, out of its way. */
  behindRing(on: boolean) {
    if (on === this.#behind) return;
    this.#behind = on;
    this.#hint.visible = this.#ringLabel.root.visible = !on;
    this.visit.root.visible = !on && this.#visitName !== null && !this.#shortReplay;
    for (const q of [this.inHand.root, this.weather.root]) q.motion().opacity.tune(MOTION.fade).to(on ? 0 : 1);
    this.#name.show(!on && !!this.#name.text);
  }

  /** Which button opens the Ring, while it should be shown. */
  hint(icon: IconId | null) {
    const on = icon !== null;
    if (icon) this.#hint.image = this.surface.kit.icon(icon);
    if (on === this.#hintShown) return;
    this.#hintShown = on;
    this.#hint.motion().opacity.to(on ? 0.9 : 0);
    this.#ringLabel.show(on);
  }

  update(dt: number, badge: BadgeState) {
    this.badge.sync(badge);
    // Hidden once faded, so it takes no taps.
    if (!this.#homeShown && this.home.root.opacity < 0.01) this.home.root.visible = false;
    this.toast.update(dt);
    this.surface.update(dt);
  }

  /** Under the HUD, the whole of it fades with the controls (for the screensaver) and the Ring dims it. */
  set opacity(value: number) {
    this.surface.root.opacity = value;
  }

  /** Where what's in hand is, its middle, for the Ring to open round when a pointer opens it. */
  get inHandCentre(): [number, number] {
    const r = this.inHand.root;
    return [r.x + r.w / 2, r.y + r.h / 2];
  }
}

/** A world hint's bubble, design units. */
export const HINT_SIZE = 56;
const HINT = HINT_SIZE;
const HINT_ICON = 42;

/**
 * A button shown where its action happens: one glass bubble with the glyph of
 * whatever the player holds, beside the point it is about, bobbing a little.
 */
export class WorldHint {
  readonly root = new Group();
  readonly #glass = new Glass();
  readonly #icon: Sprite;
  readonly #kit: Kit;
  #shown: IconId | null = null;
  #time = 0;
  #x = 0;
  #y = 0;

  constructor(kit: Kit, parent: Quad | null = null) {
    this.#kit = kit;
    kit.layer.add(this.root, parent);
    this.root.visible = false;
    this.root.opacity = 0;
    this.root.originX = this.root.originY = 0.5;
    kit.layer.add(this.#glass, this.root);
    this.#glass.radius = HINT / 2;
    this.#glass.shadow = 0.6;
    this.#icon = kit.layer.sprite(kit.icon("remote-click"), this.root);
    const m = this.root.motion();
    m.opacity.tune(MOTION.fade);
    m.scale.tune(MOTION.spring.response, MOTION.spring.damping);
    this.root.place(0, 0, HINT, HINT);
    this.#glass.place(0, 0, HINT, HINT);
    this.#icon.place((HINT - HINT_ICON) / 2, (HINT - HINT_ICON) / 2, HINT_ICON, HINT_ICON);
  }

  /**
   * The glyph, beside (above and to the right of) `x`, `y` on the screen,
   * design units; or null to let it go.
   */
  show(icon: IconId | null, x = this.#x, y = this.#y) {
    this.#x = x;
    this.#y = y;
    if (icon !== this.#shown) {
      const m = this.root.motion();
      if (icon) {
        this.#icon.image = this.#kit.icon(icon);
        this.root.visible = true;
        if (!this.#shown) m.scale.snap(0.5);
        m.scale.to(1);
        m.opacity.to(1);
        this.#time = 0;
      } else m.opacity.to(0);
      this.#shown = icon;
    }
  }

  get shown() {
    return this.#shown;
  }

  /** Watch starts with a clear picture, including when a Play hint was visible. */
  hide() {
    this.#shown = null;
    this.root.motion().opacity.snap(0);
    this.root.visible = false;
  }

  update(dt: number) {
    if (!this.root.visible) return;
    this.#time += dt;
    const bob = Math.sin(this.#time * 2.4) * 3;
    this.root.x = Math.round(this.#x + SPACE.lg);
    this.root.y = Math.round(this.#y - HINT - SPACE.sm + bob);
    if (!this.#shown && this.root.opacity < 0.01) this.root.visible = false;
  }
}

const WAKE_W = 204;
const WAKE_H = 46;
const WAKE_ICON = 26;
const BAR_H = 6;

/**
 * The fly's brain on its way (a browser downloads it, then builds it): a
 * small glass pill at the bottom with the waiting icon and a bar of bytes.
 */
export class WakingPill {
  readonly root = new Group();
  readonly #glass = new Glass();
  readonly #icon: Sprite;
  readonly #label: Card;
  #labelText = "";
  #percent = -2;
  readonly #track = new Scrim(0.04, 0.24, 0.47, 0.18);
  readonly #fill = new Scrim(0.47, 0.85, 0.36, 1);
  #shown = false;
  #time = 0;
  #progress = -1;
  #barX = 0;
  #barW = 0;

  constructor(kit: Kit, parent: Quad | null = null) {
    kit.layer.add(this.root, parent);
    this.root.visible = false;
    this.root.opacity = 0;
    this.root.motion().opacity.tune(MOTION.fade);
    kit.layer.add(this.#glass, this.root);
    this.#glass.radius = WAKE_H / 2;
    this.#glass.shadow = 0.6;
    this.#icon = kit.layer.sprite(kit.icon("act-waiting"), this.root);
    this.#label = kit.layer.card("play:waking", WAKE_W - 48, 20, (g, w, h) => {
      write(g, this.#labelText, 0, h / 2, { size: TYPE.min, width: w });
    }, this.root);
    this.#label.hittable = false;
    this.#label.place(42, 4, WAKE_W - 48, 20);
    kit.layer.add(this.#track, this.root);
    kit.layer.add(this.#fill, this.root);
    this.#track.radius = this.#fill.radius = BAR_H / 2;
    this.root.place(0, 0, WAKE_W, WAKE_H);
    this.#glass.place(0, 0, WAKE_W, WAKE_H);
    this.#icon.place(SPACE.sm, (WAKE_H - WAKE_ICON) / 2, WAKE_ICON, WAKE_ICON);
    this.#barX = SPACE.sm + WAKE_ICON + SPACE.sm;
    this.#barW = WAKE_W - this.#barX - SPACE.md;
    this.#track.place(this.#barX, WAKE_H - BAR_H - SPACE.sm, this.#barW, BAR_H);
  }

  /** Keep the pill beside the play controls where the screen leaves room for it. */
  layout({ width, cx, home, hand }: HudLayout) {
    const side = width >= 710;
    this.root.x = Math.round(side ? home.x + home.w - WAKE_W : cx - WAKE_W / 2);
    this.root.y = Math.round((side ? hand.y + hand.h : hand.y - SPACE.sm) - WAKE_H);
  }

  get downloadPercent() { return this.#shown ? this.#percent : -1; }

  /** Shown or not, and how much has come: 0 to 1, or -1 while it is being built and can't be measured. */
  show(on: boolean, progress: number) {
    if (on !== this.#shown) {
      this.#shown = on;
      if (on) this.root.visible = true;
      this.root.motion().opacity.to(on ? 1 : 0);
    }
    this.#progress = progress;
    if (!on) return;
    const percent = progress < 0 ? -1 : Math.floor(Math.min(1, progress) * 100);
    if (this.#percent === percent) return;
    this.#percent = percent;
    this.#labelText = percent < 0 ? "Waking brain" : `Brain download ${percent}%`;
    this.#label.invalidate();
  }

  update(dt: number) {
    if (!this.root.visible) return;
    this.#time += dt;
    const y = WAKE_H - BAR_H - SPACE.sm;
    if (this.#progress >= 0) {
      const w = this.#barW * Math.min(1, this.#progress);
      this.#fill.visible = w > 0;
      this.#fill.tint(0.47, 0.85, 0.36);
      this.#fill.place(this.#barX, y, w, BAR_H);
    } else {
      const bead = 18;
      const at = (0.5 + 0.5 * Math.sin(this.#time * 2)) * (this.#barW - bead);
      this.#fill.tint(0.62, 0.91, 1);
      this.#fill.place(this.#barX + at, y, bead, BAR_H);
    }
    if (!this.#shown && this.root.opacity < 0.01) this.root.visible = false;
  }
}

/** The glyph of the button that uses what's in hand, on whatever the player holds; a finger or a mouse shows itself. */
export function selectGlyph(device: string): IconId {
  return device === "remote" ? "remote-press" : device === "keys" ? "key-enter" : device === "pad" ? "pad-a" : device === "touch" ? "tap" : "mouse-click";
}
