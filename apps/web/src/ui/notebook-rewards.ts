// The notebook's rewards in Play (docs/design.md, "Rewards"): what the
// player just saw comes back as a print of that moment, a stamp is pressed
// onto it, and an unlock slides out of its envelope and is handed over ready
// to use. Only while Play shows the fly and nothing is over it, and only while
// the moment is fresh (ui/rewards/queue.ts): otherwise the pages wait in the
// notebook as new, counted on the stack the prints fly into.

import { Sparkle } from "@fly/ui";
import type { IconId, Kit } from "@fly/ui";
import type { PieceKind } from "@fly/world";
import { LESSONS_UNLOCK } from "../lessons/catalog.ts";
import type { Frame } from "../display.ts";
import type { Picture } from "../journal/capture.ts";
import { ENTRY_BY_ID } from "../notebook/catalog.ts";
import type { Notebook } from "../notebook/notebook.ts";
import type { PlaceId } from "../places/catalog.ts";
import { isPlaceId, placeInfo } from "../places/catalog.ts";
import { read, write as keep } from "../settings.ts";
import type { Storage } from "../settings.ts";
import type { CornerPicture } from "./corners.ts";
import type { HudLayout } from "./layout.ts";
import { ENVELOPE_H, ENVELOPE_W, MOST, RewardEnvelope } from "./rewards/envelope.ts";
import { NEWS_H, NEWS_W, NewsStack } from "./rewards/news.ts";
import { PRINT_H, PRINT_W, RewardPrint } from "./rewards/print.ts";
import { RewardQueue } from "./rewards/queue.ts";
import type { RewardItem } from "./rewards/queue.ts";
import { RewardLane } from "./shell/reward-lane.ts";
import type { PlayHud } from "./shell/hud.ts";
import { entryIcon, notebookStamps } from "./screens/notebook-model.ts";
import { STRINGS } from "./strings.ts";

const WORDS = STRINGS.notebook;
const PLACE_REVEALS = "flies.place-reveals";
const NEWS = "flies.notebook-news";
const PAD = 12;
const SHORT_SCALE = 0.875;
const PIECE_FADE = 0.35;
// The caption remains over 14 CSS pixels on a touch display at the compact size.
const COMPACT_SCALE = 0.6;

const UNLOCK_ICONS: Readonly<Record<string, IconId>> = {
  "dish-blue": "piece-dish-blue", "dish-yellow": "piece-dish-yellow", "tile-red": "piece-tile-red",
  leaf: "piece-leaf", twig: "piece-twig", ramp: "piece-ramp", wall: "piece-wall",
  "blueprint-path": "blueprint-path", "blueprint-feeding-station": "blueprint-feeding-station",
  "blueprint-garden": "blueprint-garden", "blueprint-maze": "blueprint-maze",
  jam: "food-jam", berry: "food-berry", banana: "food-banana", "scent-drops": "food-scent-drops",
};
/** What is handed over to the hand (a food, a piece for Build): the rest goes to the notebook's stack, to be found from Home. */
const IN_HAND = new Set(["jam", "berry", "banana", "dish-blue", "dish-yellow", "tile-red", "leaf", "twig", "ramp", "wall", "blueprint-path", "blueprint-feeding-station", "blueprint-garden", "blueprint-maze"]);

export function unlock(id: string) {
  if (id === LESSONS_UNLOCK) return { name: STRINGS.home.lessons, icon: "home-lessons" as IconId };
  if (isPlaceId(id)) return { name: placeInfo(id).name, icon: `place-${id}` as IconId };
  const foods = STRINGS.food as Readonly<Record<string, string>>;
  const pieces = WORDS.kit as Readonly<Record<string, string>>;
  return { name: foods[id] ?? pieces[id] ?? id, icon: UNLOCK_ICONS[id] ?? "slot-build" };
}

/** The fly on screen this frame (design units): `x` is not finite when it is behind the camera. */
type RewardView = { x: number; y: number; radius: number };

export type RewardStage = {
  /** Play shows the fly and nothing is over it: a reward may play. */
  show: boolean;
  /** Game time, s. */
  now: number;
  frame: Frame;
  fly: RewardView;
  hud: HudLayout;
  pictures: readonly CornerPicture[];
  controls?: PlayHud;
  /** A Home button is on screen (a pointer): the stack sits beside it. */
  pointing: boolean;
};

export class NotebookRewards {
  readonly #kit: Kit;
  readonly #store: Storage | null;
  readonly #queue = new RewardQueue();
  readonly #images = new Map<string, HTMLImageElement>();
  readonly #placeReveals = new Set<PlaceId>();
  readonly #news = new Set<string>();
  readonly #lane = new RewardLane();
  readonly #to = { x: 0, y: 0 };
  readonly #from = { x: 0, y: 0 };
  #unsubscribe?: () => void;
  #notebook: Notebook | null = null;
  #print?: RewardPrint;
  #envelope?: RewardEnvelope;
  #stack?: NewsStack;
  #moment?: Sparkle;
  #active: RewardItem | null = null;
  #fly: RewardView = { x: Infinity, y: 0, radius: 0 };
  /** The place the player has just taken the fly to: the only place whose page is a print, its postcard. Being where it already was at launch is no moment. */
  #travelledTo = "";
  #now = 0;
  #announcement = "";
  #announcementId = 0;
  #scale = 1;
  /** The new thing an unlock hands over, as it reaches the hand or the stack. */
  onHandOver: ((id: string) => void) | null = null;

  constructor(kit: Kit, store: Storage | null = null) {
    this.#kit = kit;
    this.#store = store;
  }

  get announcement() { return this.showing ? { id: this.#announcementId, text: this.#announcement } : undefined; }

  get pending() { return this.#queue.pending || this.#active !== null || !!this.#stack?.root.visible; }

  /** Pages seen since the notebook was last opened. */
  get news() { return this.#news.size; }

  /** Whether this sighting's print is still to come, or showing. */
  awaits(id: string) {
    return (this.#active?.kind === "print" && this.#active.sighting === id) || this.#queue.awaits(id);
  }

  /** The arrival's first meal is its one print, with what was earned meanwhile pressed onto it. */
  lead(id: string) {
    this.#queue.lead(id);
  }

  get showing() {
    const active = this.#active;
    return active ? active.kind === "print" ? "sighting" : active.kind : "";
  }

  watch(notebook: Notebook) {
    this.#unsubscribe?.();
    if (this.#notebook?.state.seed !== notebook.state.seed) {
      this.#queue.clear();
      this.#placeReveals.clear();
      this.#news.clear();
      const kept = read(this.#store, PLACE_REVEALS);
      if (kept?.seed === notebook.state.seed && Array.isArray(kept.places)) {
        for (const id of kept.places) if (isPlaceId(id) && notebook.isUnlocked(id)) this.#placeReveals.add(id);
      }
      const news = read(this.#store, NEWS);
      if (news?.seed === notebook.state.seed && Array.isArray(news.ids)) {
        for (const id of news.ids) if (typeof id === "string" && notebook.state.grants[id]) this.#news.add(id);
      }
      this.#stop();
    }
    this.#notebook = notebook;
    this.#unsubscribe = notebook.onReward((reward) => {
      const { sighting } = reward;
      const quiet = !!ENTRY_BY_ID[sighting]?.quiet || (sighting.startsWith("place:") && sighting !== this.#travelledTo);
      this.#queue.add(reward, quiet, this.#now);
      if (sighting === this.#travelledTo) this.#queue.lead(sighting);
      this.#news.add(reward.sighting);
      this.#saveNews();
      this.#stack?.count(this.#news.size);
      for (const id of reward.unlocks) {
        if (!isPlaceId(id)) continue;
        this.#placeReveals.add(id);
        this.#savePlaceReveals();
      }
    });
  }

  /** The player has taken the fly to `place`: its postcard comes first, and what was seen where it was is news. */
  travelled(place: PlaceId) {
    this.#travelledTo = `place:${place}`;
    this.#queue.lead(this.#travelledTo);
    // Carried there behind the veil, nothing was playing: the envelope for this place is still queued, and moot.
    this.#queue.forget(place);
  }

  /** A sighting's snapshot is ready (null: there will be none). */
  picture(sighting: string, picture: Picture | null) {
    if (!picture || typeof Image === "undefined") {
      this.#queue.picture(sighting, null);
      return;
    }
    const image = new Image();
    image.onload = () => {
      this.#images.set(sighting, image);
      this.#queue.picture(sighting, picture);
    };
    image.onerror = () => this.#queue.picture(sighting, null);
    image.src = picture.url;
  }

  /** A repeat build sighting is a print only, with no ink in the notebook. */
  onPiece(piece: PieceKind, now: number) {
    const item = this.#queue.piece(piece, now);
    return (picture: Picture | null) => {
      if (!picture || typeof Image === "undefined") {
        item.image = null;
        return;
      }
      const image = new Image();
      image.onload = () => { item.image = image; };
      image.onerror = () => { item.image = null; };
      image.src = picture.url;
    };
  }

  clearPiecePrints() {
    this.#queue.clearPieces();
    if (this.#active?.kind === "piece") this.#stop();
  }

  /** The notebook is open: what it shows as new there is not played again in Play. */
  seen() {
    this.#queue.seen();
    if (this.#active?.kind !== "unlock") this.#stop();
    this.#news.clear();
    this.#images.clear();
    this.#saveNews();
    this.#stack?.count(0);
  }

  takePlaceReveal(place: PlaceId) {
    if (!this.#placeReveals.delete(place)) return false;
    this.#savePlaceReveals();
    return true;
  }

  /** A moment of acknowledgement at a point on screen (design units): food set down for the fly. */
  sparkleAt(x: number, y: number) {
    this.#moment ??= new Sparkle(this.#kit, null, 10);
    this.#kit.layer.raise(this.#moment.root);
    this.#moment.burst(x, y, 6);
  }

  update(dt: number, stage: RewardStage) {
    this.#now = stage.now;
    this.#fly = stage.fly;
    const stack = this.#stack;
    stack?.update(dt, stage.show);
    if (!this.pending) return;
    const flyShown = Number.isFinite(stage.fly.x) && stage.fly.x >= 0 && stage.fly.x <= stage.frame.design.width && stage.fly.y >= 0 && stage.fly.y <= stage.frame.design.height;
    if (!stage.show) {
      // Never behind a menu or a card: a print cut short is news in the notebook; an unlock comes again from the start.
      if (this.#active) this.#interrupt();
      this.#queue.prune(stage.now);
      return;
    }
    this.#placeStack(stage);
    if (!this.#active) {
      if (!flyShown) {
        this.#queue.prune(stage.now);
        return;
      }
      const next = this.#queue.next(stage.now);
      if (!next) return;
      if (!this.#place(next, stage)) {
        this.#queue.putBack(next);
        return;
      }
      this.#start(next, stage);
    } else {
      // Where it no longer fits (the fly walked into its lane), it keeps its place and plays on.
      this.#place(this.#active, stage);
    }
    this.#follow(dt, stage);
  }

  #follow(dt: number, stage: RewardStage) {
    const active = this.#active!;
    if (active.kind === "unlock") {
      const envelope = this.#envelope!;
      const [x, y] = this.#at(ENVELOPE_W, ENVELOPE_H, 1);
      envelope.place(x, y);
      envelope.root.scale = this.#scale;
      for (let i = 0; i < Math.min(MOST, active.ids.length); i++) envelope.aim(i, this.#target(active.ids[i], stage));
      envelope.update(dt);
      if (!envelope.playing) this.#finish();
      return;
    }
    const print = this.#print!;
    const [x, y] = this.#at(PRINT_W, PRINT_H, 0.5);
    print.place(x, y);
    print.size = this.#scale;
    if (active.kind === "piece") {
      const tilt = print.root.rotation;
      print.update(dt);
      if (print.elapsed >= print.stayEnd + PIECE_FADE) {
        this.#stop();
      } else if (print.elapsed >= print.stayEnd) {
        // It lands in the same lane as a sighting, then fades in place because it goes in no book.
        print.root.dx = print.root.dy = 0;
        print.root.scale = print.size;
        print.root.rotation = tilt;
        print.root.opacity = 1 - (print.elapsed - print.stayEnd) / PIECE_FADE;
      }
      return;
    }
    const stack = this.#stack!;
    this.#to.x = stack.x;
    this.#to.y = stack.y;
    print.aim(this.#to);
    // The stack comes in to be flown to as the print is about to leave.
    if (print.elapsed >= print.stayEnd - 0.4) stack.ready(this.#news.size);
    print.update(dt);
    if (!print.playing) this.#finish();
  }

  /** Where a reward `w` by `h` goes in its lane box, scaled about its origin (`originY`: 0.5 its middle, 1 its foot). */
  #at(w: number, h: number, originY: number): [number, number] {
    const s = this.#scale;
    const { x, y } = this.#lane;
    const cx = x + (w + 2 * PAD) * s / 2;
    const oy = originY === 1 ? y + (h + PAD) * s : y + (h + 2 * PAD) * s / 2;
    return [cx - w / 2, oy - h * originY];
  }

  #finish() {
    this.#active = null;
    this.#lane.reset();
  }

  #target(id: string, stage: RewardStage) {
    if (IN_HAND.has(id)) {
      const hand = stage.controls?.inHandCentre;
      if (hand) {
        this.#to.x = hand[0];
        this.#to.y = hand[1];
        return this.#to;
      }
      const r = stage.hud.hand;
      this.#to.x = r.x + r.w / 2;
      this.#to.y = r.y + r.h / 2;
      return this.#to;
    }
    this.#stack!.ready(this.#news.size);
    this.#to.x = this.#stack!.x;
    this.#to.y = this.#stack!.y;
    return this.#to;
  }

  #start(item: RewardItem, stage: RewardStage) {
    this.#active = item;
    this.#announcementId++;
    if (item.kind === "unlock") {
      const [x, y] = this.#at(ENVELOPE_W, ENVELOPE_H, 1);
      const envelope = this.#envelope ??= new RewardEnvelope(this.#kit);
      envelope.onHandOver = () => {
        for (const id of item.ids) {
          if (!IN_HAND.has(id)) this.#stack!.bump(this.#news.size);
          this.onHandOver?.(id);
        }
      };
      const things = item.ids.map(unlock);
      const names = things.map(({ name }) => name).join(", ");
      this.#announcement = `Unlocked: ${names}`;
      envelope.play(names, things.map(({ icon }) => icon), x, y);
      return;
    }
    const [x, y] = this.#at(PRINT_W, PRINT_H, 0.5);
    const print = this.#print ??= new RewardPrint(this.#kit);
    print.size = this.#scale;
    print.onArrive = () => this.#stack!.bump(this.#news.size);
    const moment = this.#moment ??= new Sparkle(this.#kit, null, 10);
    this.#kit.layer.raise(moment.root);
    // The landing glint also runs for a stamp without a preceding sighting.
    print.onLand = () => {
      const now = this.#fly;
      if (Number.isFinite(now.x)) moment.burst(now.x, now.y, Math.max(6, now.radius * 0.35));
    };
    const fly = stage.fly;
    this.#from.x = fly.x;
    this.#from.y = fly.y;
    if (item.kind === "piece") {
      const { piece } = item;
      const name = piece.startsWith("tile-") ? STRINGS.returning.tile
        : piece.startsWith("dish-") ? STRINGS.returning.dish : WORDS.kit[piece];
      this.#announcement = STRINGS.returning.onPiece(name);
      print.onArrive = null;
      print.play(this.#announcement, `piece-${piece}`, item.image ?? null, null, null, 0, this.#from, x, y);
      return;
    }
    if (item.kind === "stamp") {
      const stamp = this.#stamp(item.stamp);
      this.#announcement = `Stamp earned: ${stamp.name}`;
      print.play(stamp.name, null, null, stamp.icon, null, 0, this.#from, x, y);
      return;
    }
    const entry = ENTRY_BY_ID[item.sighting]!;
    const stamp = item.stamp ? this.#stamp(item.stamp) : null;
    // Arriving somewhere, its print is the place's postcard, postmarked.
    const place = item.sighting.startsWith("place:") ? `place-${item.sighting.slice(6)}` as IconId : null;
    this.#announcement = stamp ? `Notebook sighting: ${entry.name}. Stamp earned: ${stamp.name}` : `Notebook sighting: ${entry.name}`;
    moment.burst(fly.x, fly.y, Math.max(8, fly.radius * 0.5));
    print.play(entry.name, entryIcon(entry), this.#images.get(item.sighting) ?? null, stamp?.icon ?? null, place, item.more, this.#from, x, y);
    this.#images.delete(item.sighting);
  }

  #stamp(id: string): { name: string; icon: IconId } {
    const stamp = notebookStamps(this.#notebook!.state).find((s) => s.id === id || (s.id === "day" && id.startsWith("day:")));
    return stamp ?? { name: id, icon: "entry-memory" };
  }

  #interrupt() {
    const active = this.#active;
    this.#stop();
    if (active?.kind === "unlock") this.#queue.putBack(active);
  }

  #stop() {
    this.#finish();
    this.#print?.stop();
    this.#envelope?.stop();
  }

  /** The stack sits at the top corner: beside the Home button for a pointer, where it would be for the remote; under a corner picture there. */
  #placeStack(stage: RewardStage) {
    const stack = this.#stack ??= new NewsStack(this.#kit);
    const home = stage.hud.home;
    const x = stage.pointing ? home.x - NEWS_W - 12 : home.x + home.w - NEWS_W;
    let y = home.y + (home.h - NEWS_H) / 2;
    for (let i = 0; i < stage.pictures.length; i++) {
      const picture = stage.pictures[i];
      const { alpha, corner, slot } = picture.placement;
      if (alpha <= 0) continue;
      const r = picture.at(corner, slot);
      if (x < r.x + r.width && x + NEWS_W > r.x && y < r.y + r.height && y + NEWS_H > r.y) y = r.y + r.height + 12;
    }
    stack.place(x, y);
  }

  #place(item: RewardItem, stage: RewardStage) {
    const { frame, fly, hud, pictures, controls } = stage;
    const { design, safe } = frame;
    const lane = this.#lane;
    const w = (item.kind === "unlock" ? ENVELOPE_W : PRINT_W) + 2 * PAD;
    const h = (item.kind === "unlock" ? ENVELOPE_H : PRINT_H) + 2 * PAD;
    // The safe area is the television's title-safe area there.
    lane.begin(safe.left + 8, hud.topClear, design.width - safe.right - 8, design.height - safe.bottom - 8, fly.x, fly.y, fly.radius);
    if (frame.coarse && controls) controls.reserveRewardSpace(lane);
    else {
      const hand = hud.handZone;
      lane.block(hand.x, hand.y, hand.w, hud.nameY + 30 - hand.y);
    }
    for (let i = 0; i < pictures.length; i++) {
      const picture = pictures[i];
      const { alpha, corner, slot } = picture.placement;
      if (alpha <= 0) continue;
      const r = picture.at(corner, slot);
      lane.block(r.x, r.y, r.width, r.height);
    }
    const right = fly.x < hud.cx;
    let scale = this.#active ? this.#scale : item.kind === "piece" ? SHORT_SCALE : 1;
    if (scale === 1 && !lane.place(w, h, right, false)) scale = SHORT_SCALE;
    if (scale === SHORT_SCALE && !lane.place(w * scale, h * scale, right, false)) {
      if (!frame.coarse) return false;
      scale = COMPACT_SCALE;
    }
    if (scale === COMPACT_SCALE && !lane.place(w * scale, h * scale, right, false)) return false;
    this.#scale = scale;
    return true;
  }

  #savePlaceReveals() {
    keep(this.#store, PLACE_REVEALS, { seed: this.#notebook?.state.seed, places: [...this.#placeReveals] });
  }

  #saveNews() {
    keep(this.#store, NEWS, { seed: this.#notebook?.state.seed, ids: [...this.#news] });
  }
}
