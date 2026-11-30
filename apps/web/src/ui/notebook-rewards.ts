import { LESSONS_UNLOCK } from "../lessons/catalog.ts";
import { COLOR, Glass, Group, MOTION, PrintDrop, RADIUS, Sparkle, StampEmblem, Surface, slideIn, slideOut, write } from "@fly/ui";
import type { IconId, Kit, Sprite } from "@fly/ui";
import { TV_FRAME } from "../display.ts";
import type { Frame } from "../display.ts";
import { ENTRY_BY_ID } from "../notebook/catalog.ts";
import type { Notebook, NotebookReward } from "../notebook/notebook.ts";
import type { PlaceId } from "../places/catalog.ts";
import { isPlaceId, placeInfo } from "../places/catalog.ts";
import { read, write as keep } from "../settings.ts";
import type { Storage } from "../settings.ts";
import type { CornerPicture } from "./corners.ts";
import type { HudLayout } from "./layout.ts";
import { RewardLane } from "./shell/reward-lane.ts";
import type { PlayHud } from "./shell/hud.ts";
import { entryIcon, notebookStamps } from "./screens/notebook-model.ts";
import { STRINGS } from "./strings.ts";

const WORDS = STRINGS.notebook;
const PLACE_REVEALS = "flies.place-reveals";
const PAD = 12;
const WIDTH = 152;
const HEIGHT = 136;
const LANE_WIDTH = WIDTH + 2 * PAD;
const LANE_HEIGHT = HEIGHT + 2 * PAD;
const SHORT_SCALE = 0.875;
// The caption remains over 14 CSS pixels on a touch display at the compact size.
const COMPACT_SCALE = 0.6;
const CAPTION = 19;
const HOLD = MOTION.land.response + MOTION.linger;
const DURATION = HOLD + MOTION.rise;

const UNLOCK_ICONS: Readonly<Record<string, IconId>> = {
  "dish-blue": "piece-dish-blue", "dish-yellow": "piece-dish-yellow", "tile-red": "piece-tile-red",
  leaf: "piece-leaf", twig: "piece-twig", ramp: "piece-ramp", wall: "piece-wall",
  "blueprint-path": "blueprint-path", "blueprint-feeding-station": "blueprint-feeding-station",
  "blueprint-garden": "blueprint-garden", "blueprint-maze": "blueprint-maze",
  jam: "food-jam", berry: "food-berry", banana: "food-banana", "scent-drops": "food-scent-drops",
};
function unlock(id: string) {
  if (id === LESSONS_UNLOCK) return { name: STRINGS.home.lessons, icon: "home-lessons" as const };
  if (isPlaceId(id)) return { name: placeInfo(id).name, icon: `place-${id}` as const };
  const foods = STRINGS.food as Readonly<Record<string, string>>;
  const pieces = WORDS.kit as Readonly<Record<string, string>>;
  return { name: foods[id] ?? pieces[id] ?? id, icon: UNLOCK_ICONS[id] ?? "slot-build" };
}

type RewardView = { x: number; y: number; radius: number };
export class NotebookRewards {
  readonly #kit: Kit;
  readonly #store: Storage | null;
  readonly #queue: NotebookReward[] = [];
  readonly #placeReveals = new Set<PlaceId>();
  #unsubscribe?: () => void;
  #notebook: Notebook | null = null;
  #root: Group | null = null;
  #print?: PrintDrop;
  #stamp?: StampEmblem;
  #ornament?: Group;
  #icon?: Sprite;
  #envelope?: Group;
  #letterWindow?: Group;
  readonly #lane = new RewardLane();
  #caption = "";
  #line = "";
  #card?: ReturnType<Kit["layer"]["card"]>;
  #slip?: Group;
  #sparkle?: Sparkle;
  #active: NotebookReward | null = null;
  #elapsed = 0;
  #announcement = "";
  #announcementId = 0;
  #scale = 1;

  constructor(kit: Kit, store: Storage | null = null) {
    this.#kit = kit;
    this.#store = store;
  }

  get announcement() { return this.showing ? { id: this.#announcementId, text: this.#announcement } : undefined; }

  get pending() { return this.#queue.length > 0 || this.#active !== null; }

  /** Whether this sighting's print is still to come, or showing. */
  awaits(id: string) {
    return this.#active?.id === id || this.#queue.some((r) => r.kind === "sighting" && r.id === id);
  }

  /** This sighting's print goes first, ahead of any that came before it (the arrival's first meal, before the steps it took on the way). */
  lead(id: string) {
    const i = this.#queue.findIndex((r) => r.kind === "sighting" && r.id === id);
    if (i > 0) this.#queue.unshift(...this.#queue.splice(i, 1));
  }
  get showing() { return this.#root?.visible ? this.#active?.kind ?? "" : ""; }

  watch(notebook: Notebook) {
    this.#unsubscribe?.();
    if (this.#notebook?.state.seed !== notebook.state.seed) {
      this.#queue.length = 0;
      this.#placeReveals.clear();
      const kept = read(this.#store, PLACE_REVEALS);
      if (kept?.seed === notebook.state.seed && Array.isArray(kept.places)) {
        for (const id of kept.places) if (isPlaceId(id) && notebook.isUnlocked(id)) this.#placeReveals.add(id);
      }
      this.#active = null;
      this.#lane.reset();
      if (this.#root) this.#root.visible = false;
    }
    this.#notebook = notebook;
    this.#unsubscribe = notebook.onReward((reward) => {
      this.#queue.push(reward);
      if (reward.kind === "unlock" && isPlaceId(reward.id)) {
        this.#placeReveals.add(reward.id);
        this.#savePlaceReveals();
      }
    });
  }

  takePlaceReveal(place: PlaceId) {
    if (!this.#placeReveals.delete(place)) return false;
    this.#savePlaceReveals();
    return true;
  }

  #savePlaceReveals() {
    keep(this.#store, PLACE_REVEALS, { seed: this.#notebook?.state.seed, places: [...this.#placeReveals] });
  }

  update(dt: number, playing: boolean, frame: Frame, fly: RewardView, hud: HudLayout, pictures: readonly CornerPicture[], controls?: PlayHud) {
    if (!this.pending) return;
    if (!playing || !this.#place(frame, fly, hud, pictures, controls)) {
      if (this.#root) this.#root.visible = false;
      return;
    }
    if (!this.#active) {
      this.#active = this.#queue.shift()!;
      this.#start(this.#active);
    }
    const { x, y } = this.#lane;
    this.#root!.place(x, y, LANE_WIDTH, LANE_HEIGHT).scale = this.#scale;
    this.#root!.visible = true;
    const was = this.#elapsed;
    this.#elapsed += dt;
    this.#print?.update(dt);
    this.#stamp?.update(dt);
    if (this.#active.kind !== "sighting" && was < HOLD && this.#elapsed >= HOLD) slideOut(this.#ornament!, 0, -6);
    if (this.#elapsed >= DURATION) {
      this.#active = null;
      this.#root!.visible = false;
      this.#lane.reset();
    }
  }

  #place(frame: Frame, fly: RewardView, hud: HudLayout, pictures: readonly CornerPicture[], controls?: PlayHud) {
    const { design, safe } = frame;
    const side = frame === TV_FRAME ? 42 : 8;
    const foot = frame === TV_FRAME ? 24 : 8;
    const lane = this.#lane;
    lane.begin(safe.left + side, hud.topClear, design.width - safe.right - side, design.height - safe.bottom - foot, fly.x, fly.y, fly.radius);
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
    let scale = this.#active ? this.#scale : 1;
    if (scale === 1 && !lane.place(LANE_WIDTH, LANE_HEIGHT, right, false)) scale = SHORT_SCALE;
    if (scale === SHORT_SCALE && !lane.place(LANE_WIDTH * scale, LANE_HEIGHT * scale, right, false)) {
      if (!frame.coarse) return false;
      scale = COMPACT_SCALE;
    }
    if (scale === COMPACT_SCALE && !lane.place(LANE_WIDTH * scale, LANE_HEIGHT * scale, right, false)) return false;
    this.#scale = scale;
    return true;
  }

  #start(reward: NotebookReward) {
    const { layer } = this.#kit;
    if (!this.#root) {
      this.#root = layer.add(new Group());
      this.#root.originX = this.#root.originY = 0;
      this.#root.clipChildren = true;
    }
    this.#elapsed = 0;
    this.#announcementId++;
    if (this.#print) this.#print.root.visible = false;
    if (this.#ornament) this.#ornament.visible = false;
    if (reward.kind === "sighting") {
      const entry = ENTRY_BY_ID[reward.id]!;
      this.#announcement = `Notebook sighting: ${entry.name}`;
      this.#print ??= new PrintDrop(this.#kit, "notebook-reward", { corner: "top-left", captionSize: CAPTION }, this.#root);
      this.#print.place(PAD, PAD, LANE_HEIGHT);
      this.#print.drop({ icon: entryIcon(entry), caption: entry.name });
      return;
    }
    this.#makeOrnament();
    const stamp = reward.kind === "stamp" ? notebookStamps(this.#notebook!.state)
      .find(({ id }) => id === reward.id || (id === "day" && reward.id.startsWith("day:"))) : undefined;
    const item = stamp ?? unlock(reward.id);
    this.#caption = item.name;
    this.#announcement = reward.kind === "stamp" ? `Stamp earned: ${item.name}` : `Unlocked: ${item.name}`;
    this.#line = reward.kind === "stamp" ? WORDS.earned : WORDS.unlocked;
    this.#card!.invalidate();
    this.#ornament!.visible = true;
    this.#ornament!.motion().opacity.snap(1);
    this.#ornament!.motion().dy.snap(0);
    this.#envelope!.visible = !stamp;
    this.#letterWindow!.clipChildren = !stamp;
    this.#icon!.visible = !stamp;
    if (this.#stamp) {
      this.#stamp.surface.dispose();
      this.#stamp = undefined;
    }
    if (stamp) {
      const surface = new Surface(this.#kit, "notebook-reward-stamp", "none", this.#ornament);
      this.#stamp = new StampEmblem(surface, "stamp", { icon: stamp.icon, earned: true, focusable: false })
        .place((WIDTH - 66) / 2, 2, 66, 66);
      this.#stamp.land(0.14);
      this.#slip!.motion().dy.snap(0);
      this.#slip!.motion().opacity.snap(1);
      this.#sparkle!.clear();
    } else {
      this.#icon!.image = this.#kit.icon(item.icon);
      this.#icon!.place((WIDTH - 56) / 2, 7, 56, 56);
      slideIn(this.#slip!, 0, 84);
      this.#sparkle!.burst(WIDTH / 2, 38, 20);
    }
  }

  #makeOrnament() {
    if (this.#ornament) return;
    const { layer } = this.#kit;
    this.#ornament = layer.add(new Group(), this.#root).place(PAD, PAD, WIDTH, HEIGHT);
    this.#letterWindow = layer.add(new Group(), this.#ornament).place(0, 0, WIDTH, 106);
    this.#slip = layer.add(new Group(), this.#letterWindow);
    const glass = layer.add(new Glass(), this.#slip).place(0, 0, WIDTH, 106);
    glass.radius = RADIUS.control;
    this.#card = layer.card("notebook:reward-label", WIDTH, 42, (g, w) => {
      write(g, this.#line, w / 2, 10, { size: CAPTION, width: w - 12, align: "center", color: COLOR.inkSoft });
      write(g, this.#caption, w / 2, 30, { size: CAPTION, width: w - 12, align: "center" });
    }, this.#slip).place(0, 65, WIDTH, 42);
    this.#card.hittable = false;
    this.#icon = layer.sprite(this.#kit.icon("sparkle"), this.#slip);
    this.#envelope = layer.add(new Group(), this.#ornament).place(4, 102, WIDTH - 8, 34);
    const pocket = layer.card("notebook:reward-envelope", WIDTH - 8, 34, (g, w, h) => {
      g.beginPath();
      g.roundRect(0, 0, w, h, 5);
      g.clip();
      g.fillStyle = "#f7dfb7";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#b99459";
      g.beginPath();
      g.moveTo(0, 1);
      g.lineTo(w / 2, h * 0.67);
      g.lineTo(w, 1);
      g.stroke();
      g.fillStyle = "#d2a356";
      g.beginPath();
      g.arc(w / 2, h * 0.67, 4, 0, Math.PI * 2);
      g.fill();
    }, this.#envelope);
    pocket.hittable = false;
    this.#sparkle = new Sparkle(this.#kit, this.#ornament, 6);
  }
}
