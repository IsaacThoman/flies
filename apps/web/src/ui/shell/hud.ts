// Play's few things on screen (docs/design.md, "Play"): the fly badge at the
// top left (its enamel, what it is doing as an icon, a need beside it only
// while that need is notable, its companions as dots that the camera follows
// on a press), what is in hand at the bottom with the kinds either side, a
// Home button at the top right for a pointer, and the welcome back after time
// away. All cards and springs: nothing here is drawn again unless the kind in
// hand changes its name.

import { Carousel, Glass, Group, IconBubble, KIT_HIT, LabelPill, MOTION, SPACE, Scrim, Sparkle, Sprite, Surface, TYPE, Target, Toast, Widget, measure, write } from "@fly/ui";
import type { Card, CarouselItem, Hit, IconId, Kit, KitPoint, Quad } from "@fly/ui";
import type { SafeArea } from "@fly/contracts";
import type { Activity } from "../../life.ts";
import type { HudLayout } from "../layout.ts";

/** What the badge shows: the followed fly (its enamel, its name, what it does, its notable needs) and the others this device lives. */
export type BadgeState = {
  colour: string;
  name: string;
  activity: Activity;
  needs: readonly IconId[];
  /** The other flies' enamel colours, in line. */
  companions: readonly string[];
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

const DOT = 22;
const ICON = 32;
const NEED = 26;
const MATE = 14;
/** Most needs shown at once: hunger, thirst, sleep. */
const NEEDS = 3;
const MATES = 3;
/** The widest a name gets on the badge (design units); a longer one ends in an ellipsis. */
const NAME_MOST = 150;
/** Seconds the kind's name shows under what's in hand after it changes. */
const NAME_FOR = 1.4;

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/**
 * The fly badge: an enamel dot, its name, an activity icon, the notable needs
 * and the other flies' dots, on one pill of glass that grows to hold them. A
 * press on it opens the fly's book; on another fly's dot, follows that fly.
 */
class Badge extends Widget {
  readonly glass = new Glass();
  readonly #dot = new Scrim(1, 1, 1, 1);
  readonly #name: Card;
  readonly #own = new Target();
  readonly #activity: Sprite;
  readonly #needs: Sprite[] = [];
  readonly #mates: Scrim[] = [];
  readonly #mateHits: Target[] = [];
  #width = 0;
  #nameWidth = 0;
  #text = "";
  #colour = "";
  #activityShown: Activity | "" = "";
  #needCount = 0;
  #mateCount = 0;
  /** Pressed: 0 on the followed fly's part of it, 1 to 3 on another fly's dot. */
  onFollow: ((index: number) => void) | null = null;

  constructor(surface: Surface, parent: Quad | null) {
    super(surface, "badge", parent, false);
    const layer = this.layer;
    this.glass.shadow = 0.7;
    layer.add(this.glass, this.root);
    layer.add(this.#dot, this.root);
    this.#name = this.card("name", 1, 1, (g, w, h) => write(g, this.#text, 0, h / 2 + 1, { size: TYPE.label, width: w }));
    this.#name.hittable = false;
    // Its own part, the dot to the needs, opens its book; added before the other flies' dots, so theirs are over it.
    this.#own.owner = surface.owner;
    layer.add(this.#own, this.root).is(KIT_HIT, 0, 0, this.id);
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
    if (state.name !== this.#text) {
      this.#text = state.name;
      this.#nameWidth = state.name ? Math.min(NAME_MOST, Math.ceil(measure(this.kit.g, state.name, TYPE.label))) : 0;
      this.#name.invalidate();
      relayout = true;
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
    if (mates !== this.#mateCount) {
      this.#mateCount = mates;
      relayout = true;
    }
    if (relayout) this.layout(this.root.w, this.root.h);
  }

  /** Where another fly's dot is on the screen (its middle, design units), into `out`: false if it isn't shown. */
  mateAt(index: number, out: [number, number]) {
    const dot = this.#mates[index];
    if (!dot?.visible) return false;
    out[0] = dot.wx + dot.w / 2;
    out[1] = dot.wy + dot.h / 2;
    return true;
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
    this.#dot.place(x, cy - DOT / 2, DOT, DOT);
    this.#dot.radius = DOT / 2;
    x += DOT + SPACE.sm;
    if (this.#nameWidth > 0) {
      this.resize(this.#name, this.#nameWidth, h);
      this.#name.place(x, 0, this.#nameWidth, h);
      x += this.#nameWidth + SPACE.sm;
    }
    this.#name.visible = this.#nameWidth > 0;
    this.#activity.place(x, cy - ICON / 2, ICON, ICON);
    x += ICON;
    for (let i = 0; i < this.#needCount; i++) {
      x += SPACE.xs;
      this.#needs[i].place(x, cy - NEED / 2, NEED, NEED);
      x += NEED;
    }
    this.#own.place(0, 0, x + SPACE.sm, h);
    if (this.#mateCount > 0) x += SPACE.md;
    for (let i = 0; i < this.#mateCount; i++) {
      this.#mates[i].place(x, cy - MATE / 2, MATE, MATE);
      this.#mates[i].radius = MATE / 2;
      this.#mateHits[i].place(x - 6, 0, MATE + 12, h);
      x += MATE + SPACE.sm;
    }
    x += SPACE.md;
    this.#width = x;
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
  readonly toast: Toast;
  /** Once, after the first entry: a halo round the Home button. */
  readonly #halo = new Scrim(0.5, 0.92, 1, 0);
  readonly #sparkle: Sparkle;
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
    kit.layer.add(this.#halo, s.content);
    this.#halo.feather = 10;
    this.#halo.motion().opacity.tune(0.9, 1);
    this.#sparkle = new Sparkle(kit, s.content);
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
    this.#halo.place(L.home.x - 6, L.home.y - 6, L.home.w + 12, L.home.h + 12);
    this.#halo.radius = L.home.w / 2 + 6;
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

  /** The name just given lands on the badge: it springs in from small, with a burst of sparkle. */
  greet() {
    const r = this.badge.root;
    r.motion().scale.snap(0.5).to(1);
    this.#sparkle.burst(r.x + SPACE.md + 11, r.y + r.h / 2, 10);
  }

  /**
   * Shows the way Home, once: the Home button glows (for a pointer), or a
   * wordless card at the top pairs the button that goes there (`back`) with
   * Home's icon, and slides away by itself.
   */
  beckonHome(back: IconId | null) {
    if (back) this.toast.show({ icon: back, icons: ["home"] });
    else {
      this.#halo.motion().opacity.snap(0.9).to(0);
      this.home.root.motion().scale.snap(1.25).to(1);
    }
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

/** A world hint's bubble, design units. */
export const HINT_SIZE = 56;
const HINT = HINT_SIZE;
const HINT_ICON = 42;

/**
 * A button shown where its action happens (docs/design.md, "Look":
 * teaching is better as a hint drawn in the world): one glass bubble with
 * the glyph of whatever the player holds, beside the point it is about (the
 * hand, a piece about to be built), bobbing a little. No words.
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
   * design units; or null to let it go. `bare`: without its glass, for a
   * glyph over a bubble (the Ring's sugar), so it isn't taken for another.
   */
  show(icon: IconId | null, x = this.#x, y = this.#y, bare = false) {
    this.#x = x;
    this.#y = y;
    this.#glass.visible = !bare;
    if (icon !== this.#shown) {
      const m = this.root.motion();
      if (icon) {
        this.#icon.image = this.#kit.icon(icon);
        this.root.visible = true;
        // It comes as a bubble does: from small, with a little spring.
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

  update(dt: number) {
    if (!this.root.visible) return;
    this.#time += dt;
    // A slow bob, as something floating would.
    const bob = Math.sin(this.#time * 2.4) * 3;
    this.root.x = Math.round(this.#x + SPACE.lg);
    this.root.y = Math.round(this.#y - HINT - SPACE.sm + bob);
    if (!this.#shown && this.root.opacity < 0.01) this.root.visible = false;
  }
}

const WAKE_W = 132;
const WAKE_H = 36;
const WAKE_ICON = 26;
const BAR_H = 6;

/**
 * The fly's brain on its way (a browser downloads it, then builds it): a
 * small glass pill at the bottom with the waiting icon the badge also shows,
 * and a bar of the bytes come so far, measured; while it is being built
 * there is nothing to measure, so a bead moves along instead. No words, and
 * the world and the fly stay in view the whole time.
 */
export class WakingPill {
  readonly root = new Group();
  readonly #glass = new Glass();
  readonly #icon: Sprite;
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
    kit.layer.add(this.#track, this.root);
    kit.layer.add(this.#fill, this.root);
    this.#track.radius = this.#fill.radius = BAR_H / 2;
    this.root.place(0, 0, WAKE_W, WAKE_H);
    this.#glass.place(0, 0, WAKE_W, WAKE_H);
    this.#icon.place(SPACE.sm, (WAKE_H - WAKE_ICON) / 2, WAKE_ICON, WAKE_ICON);
    this.#barX = SPACE.sm + WAKE_ICON + SPACE.sm;
    this.#barW = WAKE_W - this.#barX - SPACE.md;
    this.#track.place(this.#barX, (WAKE_H - BAR_H) / 2, this.#barW, BAR_H);
  }

  /** Bottom centre, over where what's in hand will be. */
  layout(cx: number, bottom: number) {
    this.root.x = Math.round(cx - WAKE_W / 2);
    this.root.y = Math.round(bottom - WAKE_H);
  }

  /** Shown or not, and how much has come: 0 to 1, or -1 while it is being built and can't be measured. */
  show(on: boolean, progress: number) {
    if (on !== this.#shown) {
      this.#shown = on;
      if (on) this.root.visible = true;
      this.root.motion().opacity.to(on ? 1 : 0);
    }
    this.#progress = progress;
  }

  update(dt: number) {
    if (!this.root.visible) return;
    this.#time += dt;
    const y = (WAKE_H - BAR_H) / 2;
    if (this.#progress >= 0) {
      const w = Math.max(BAR_H, this.#barW * Math.min(1, this.#progress));
      this.#fill.tint(0.47, 0.85, 0.36);
      this.#fill.place(this.#barX, y, w, BAR_H);
    } else {
      // A bead going to and fro means work, without promising how much is left.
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

/** The glyph of the button that goes Home (Back), on whatever the player holds, or null for a pointer, which has the Home button. */
export function backGlyph(device: string): IconId | null {
  return device === "remote" ? "remote-back" : device === "keys" ? "key-escape" : device === "pad" ? "pad-b" : null;
}
