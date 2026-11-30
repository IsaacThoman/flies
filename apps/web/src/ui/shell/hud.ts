// Play's few things on screen (docs/design.md, "Play"): the fly badge at the
// top left (its enamel, what it is doing as an icon, a need beside it only
// while that need is notable, its companions as dots that the camera follows
// on a press), what is in hand at the bottom with the kinds either side, a
// Home button at the top right for a pointer, and the welcome back after time
// away. All cards and springs: nothing here is drawn again unless the kind in
// hand changes its name.

import { Carousel, Glass, IconBubble, KIT_HIT, LabelPill, MOTION, SPACE, Scrim, Sprite, Surface, Target, Toast, Widget } from "@fly/ui";
import type { CarouselItem, Hit, IconId, Kit, KitPoint, Quad } from "@fly/ui";
import type { SafeArea } from "@fly/contracts";
import type { Activity } from "../../life.ts";
import type { HudLayout } from "../layout.ts";

/** What the badge shows: the followed fly and the others this device lives. */
export type BadgeState = {
  colour: string;
  activity: Activity;
  needs: readonly IconId[];
  /** The companions' enamel colours, and which of all the flies (0 the first) the camera follows. */
  companions: readonly string[];
  watched: number;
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

const BADGE_H = 48;
const DOT = 22;
const ICON = 32;
const NEED = 26;
const MATE = 14;
/** Most needs shown at once: hunger, thirst, sleep. */
const NEEDS = 3;
const MATES = 3;
/** Seconds the kind's name shows under what's in hand after it changes. */
const NAME_FOR = 1.4;

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** The fly badge: an enamel dot, an activity icon, the notable needs and the companions' dots, on one pill of glass that grows to hold them. */
class Badge extends Widget {
  readonly glass = new Glass();
  readonly #dot = new Scrim(1, 1, 1, 1);
  readonly #ring = new Scrim(1, 1, 1, 0.9);
  readonly #activity: Sprite;
  readonly #needs: Sprite[] = [];
  readonly #mates: Scrim[] = [];
  readonly #mateHits: Target[] = [];
  #width = 0;
  #colour = "";
  #activityShown: Activity | "" = "";
  #needCount = 0;
  #mateCount = 0;
  #watched = 0;
  /** Asked to follow one of the flies (0 the first). */
  onFollow: ((index: number) => void) | null = null;

  constructor(surface: Surface, parent: Quad | null) {
    super(surface, "badge", parent, false);
    const layer = this.layer;
    this.glass.shadow = 0.7;
    layer.add(this.glass, this.root);
    layer.add(this.#ring, this.root);
    layer.add(this.#dot, this.root);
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
    // The followed fly's own dot takes a press too, to come back to it.
    const own = new Target();
    own.owner = surface.owner;
    layer.add(own, this.root).is(KIT_HIT, 0, 0, this.id);
    own.place(SPACE.sm, (BADGE_H - DOT) / 2 - 4, DOT + 8, DOT + 8);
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
    const needs = Math.min(NEEDS, state.needs.length);
    for (let i = 0; i < NEEDS; i++) {
      const s = this.#needs[i];
      const on = i < needs;
      if (on) {
        const image = this.kit.icon(state.needs[i]);
        if (s.image !== image || !s.visible) {
          s.image = image;
          // A need that has just become notable pops in.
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
    for (let i = 0; i < MATES; i++) {
      const on = i < mates;
      this.#mates[i].visible = on;
      this.#mateHits[i].visible = on;
      if (on) this.#mates[i].tint(...rgb(state.companions[i]));
    }
    if (mates !== this.#mateCount || state.watched !== this.#watched) {
      this.#mateCount = mates;
      this.#watched = state.watched;
      relayout = true;
    }
    if (relayout) this.layout(this.root.w, this.root.h);
  }

  /** Its width now, for what sits beside it. */
  get width() {
    return this.#width;
  }

  override pointUp(hit: Hit, p: KitPoint, use: boolean) {
    super.pointUp(hit, p, false);
    if (use) this.onFollow?.(hit.index);
  }

  protected layout(_w: number, h: number) {
    let x = SPACE.md;
    const cy = h / 2;
    this.#ring.place(x - 3, cy - DOT / 2 - 3, DOT + 6, DOT + 6);
    this.#ring.radius = DOT / 2 + 3;
    this.#dot.place(x, cy - DOT / 2, DOT, DOT);
    this.#dot.radius = DOT / 2;
    x += DOT + SPACE.sm;
    this.#activity.place(x, cy - ICON / 2, ICON, ICON);
    x += ICON;
    for (let i = 0; i < this.#needCount; i++) {
      x += SPACE.xs;
      this.#needs[i].place(x, cy - NEED / 2, NEED, NEED);
      x += NEED;
    }
    if (this.#mateCount > 0) x += SPACE.md;
    for (let i = 0; i < this.#mateCount; i++) {
      const watched = this.#watched === i + 1;
      const d = watched ? MATE + 4 : MATE;
      this.#mates[i].place(x, cy - d / 2, d, d);
      this.#mates[i].radius = d / 2;
      this.#mates[i].opacity = watched ? 1 : 0.8;
      this.#mateHits[i].place(x - 6, 0, MATE + 12, h);
      x += MATE + SPACE.sm;
    }
    x += SPACE.md;
    this.#width = x;
    this.glass.place(0, 0, x, h);
    this.glass.radius = h / 2;
    // The followed fly's dot wears a white ring while another is followed, to say "this one is yours".
    this.#ring.opacity = this.#watched === 0 ? 0 : 0.9;
  }
}

export class PlayHud {
  readonly surface: Surface;
  readonly badge: Badge;
  readonly inHand: Carousel;
  readonly weather: IconBubble;
  readonly home: IconBubble;
  readonly toast: Toast;
  /** The remote's button that opens the Ring, shown beside what's in hand until the Ring has been opened once. */
  readonly #hint: Sprite;
  readonly #name: LabelPill;
  #nameFor = 0;
  #hintShown = false;
  #behind = false;
  #homeShown = false;
  #cx = 0;
  #nameY = 0;

  constructor(kit: Kit) {
    const s = (this.surface = new Surface(kit, "play"));
    this.badge = new Badge(s, null);
    this.inHand = new Carousel(s, "in-hand", { items: [], index: 0 });
    this.weather = new IconBubble(s, "weather", { icon: "weather-now" });
    this.home = new IconBubble(s, "home", { icon: "home" });
    this.home.root.visible = false;
    this.home.root.motion().opacity.tune(MOTION.fade);
    this.#name = new LabelPill(kit, "play", "in-hand:name", s.content);
    this.#hint = kit.layer.sprite(kit.icon("remote-up"), s.content);
    this.#hint.opacity = 0;
    this.#hint.motion().opacity.tune(MOTION.fade);
    this.toast = new Toast(kit, "play", s.content);
  }

  /** Where everything goes (ui/layout.ts, which the pictures in the corners keep clear of too). */
  layout(L: HudLayout, width: number, height: number, safe: SafeArea) {
    this.#nameY = L.nameY;
    this.#cx = L.cx;
    this.badge.place(L.badge.x, L.badge.y, Math.max(120, this.badge.width), L.badge.h);
    this.inHand.place(L.hand.x, L.hand.y, L.hand.w, L.hand.h);
    this.weather.place(L.weather.x, L.weather.y, L.weather.w, L.weather.h);
    this.#name.placeAt(L.cx, L.nameY);
    this.#hint.place(L.hint.x, L.hint.y, L.hint.w, L.hint.h);
    this.home.place(L.home.x, L.home.y, L.home.w, L.home.h);
    this.toast.layout(width, height, safe);
  }

  /** What's in hand: the kinds of its slot, and which is held. */
  hold(items: readonly CarouselItem[], index: number, changed: boolean) {
    if (items !== this.inHand.items) this.inHand.setItems(items, index);
    else this.inHand.choose(index, true);
    const item = items[index];
    if (changed && item) {
      this.#name.text = item.label;
      this.#name.placeAt(this.#cx, this.#nameY);
      this.#name.show(true);
      this.#nameFor = NAME_FOR;
    }
  }

  /** The Sky's weather beside its times of day, or nothing for any other slot. */
  showWeather(icon: IconId | null) {
    this.weather.root.visible = icon !== null;
    if (icon) this.weather.icon = icon;
  }

  /** The hand is a pointer: Home has a button. The remote has Back. */
  pointing(on: boolean) {
    if (on === this.#homeShown) return;
    this.#homeShown = on;
    this.home.root.visible = true;
    this.home.root.motion().opacity.to(on ? 1 : 0);
    if (!on) this.home.hovered = false;
  }

  /** The Ring is open over it: what's in hand steps back, out of its way. */
  behindRing(on: boolean) {
    if (on === this.#behind) return;
    this.#behind = on;
    for (const q of [this.inHand.root, this.weather.root]) q.motion().opacity.tune(MOTION.fade).to(on ? 0 : 1);
    this.#name.show(false);
    this.#nameFor = 0;
  }

  /** Which button opens the Ring, while it should be shown. */
  hint(icon: IconId | null) {
    const on = icon !== null;
    if (icon) this.#hint.image = this.surface.kit.icon(icon);
    if (on === this.#hintShown) return;
    this.#hintShown = on;
    this.#hint.motion().opacity.to(on ? 0.9 : 0);
  }

  update(dt: number, badge: BadgeState) {
    this.badge.sync(badge);
    if (this.#nameFor > 0) {
      this.#nameFor -= dt;
      if (this.#nameFor <= 0) this.#name.show(false);
    }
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
