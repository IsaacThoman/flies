import { COLOR, Glass, Group, MOTION, PrintDrop, RADIUS, Sparkle, StampEmblem, Surface, TYPE, slideIn, slideOut, write } from "@fly/ui";
import type { IconId, Kit, Sprite } from "@fly/ui";
import type { Frame } from "../display.ts";
import { ENTRY_BY_ID } from "../notebook/catalog.ts";
import type { Notebook, NotebookReward } from "../notebook/notebook.ts";
import type { PlaceId } from "../places/catalog.ts";
import { isPlaceId, placeInfo } from "../places/catalog.ts";
import { read, write as keep } from "../settings.ts";
import type { Storage } from "../settings.ts";
import { entryIcon, notebookStamps } from "./screens/notebook-model.ts";
import { STRINGS } from "./strings.ts";

const WORDS = STRINGS.notebook;
const PLACE_REVEALS = "flies.place-reveals";
const INSET = 24;
const WIDTH = 152;
const HEIGHT = 128;
const HOLD = MOTION.land.response + MOTION.linger;
const DURATION = HOLD + MOTION.rise;

const UNLOCK_ICONS: Readonly<Record<string, IconId>> = {
  "dish-blue": "piece-dish-blue", "dish-yellow": "piece-dish-yellow", "tile-red": "piece-tile-red",
  leaf: "piece-leaf", twig: "piece-twig", ramp: "piece-ramp", wall: "piece-wall",
  "blueprint-path": "blueprint-path", "blueprint-feeding-station": "piece-dish-blue",
  "blueprint-garden": "blueprint-garden", "blueprint-maze": "blueprint-maze",
  jam: "food-jam", berry: "food-berry", banana: "food-banana", "scent-drops": "food-scent-drops",
};
function unlock(id: string) {
  if (isPlaceId(id)) return { name: placeInfo(id).name, icon: `place-${id}` as const };
  const foods = STRINGS.food as Readonly<Record<string, string>>;
  const pieces = WORDS.kit as Readonly<Record<string, string>>;
  return { name: foods[id] ?? pieces[id] ?? id, icon: UNLOCK_ICONS[id] ?? "slot-build" };
}

type RewardView = { x: number; y: number; radius: number };
const EDGES = [true, false] as const;
type Corner = { left: boolean; x: number; y: number };

/** The descending print travels along the selected screen edge. */
export function rewardCorner(frame: Frame, fly: RewardView) {
  let best: Corner | null = null;
  let score = -Infinity;
  for (const left of EDGES) {
    const x = left ? frame.safe.left + INSET : frame.design.width - frame.safe.right - INSET - WIDTH;
    const y = frame.safe.top + (left ? 54 : 116);
    if (!clearsFly(x, y, fly)) continue;
    const value = Math.abs(fly.x - x - WIDTH / 2);
    if (value > score) {
      score = value;
      best = { left, x, y };
    }
  }
  return best;
}

function clearsFly(x: number, y: number, fly: RewardView) {
  const margin = fly.radius + 24;
  return fly.x < x - margin || fly.x > x + WIDTH + margin || fly.y > y + HEIGHT + margin;
}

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
  #shape: Frame | null = null;
  #caption = "";
  #line = "";
  #card?: ReturnType<Kit["layer"]["card"]>;
  #slip?: Group;
  #sparkle?: Sparkle;
  #active: NotebookReward | null = null;
  #corner: Corner | null = null;
  #elapsed = 0;

  constructor(kit: Kit, store: Storage | null = null) {
    this.#kit = kit;
    this.#store = store;
  }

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

  update(dt: number, playing: boolean, frame: Frame, fly: RewardView) {
    if (!this.pending) return;
    if (!playing) {
      if (this.#root) this.#root.visible = false;
      return;
    }
    if (!this.#active) {
      this.#corner = rewardCorner(frame, fly);
      if (!this.#corner) return;
      this.#active = this.#queue.shift()!;
      this.#start(this.#active, frame, this.#corner);
      this.#shape = frame;
    } else if (this.#shape !== frame) {
      const corner = rewardCorner(frame, fly);
      if (!corner) {
        this.#root!.visible = false;
        return;
      }
      this.#place(frame, corner);
      this.#shape = frame;
    }
    const { x, y } = this.#corner!;
    const visible = clearsFly(x, y, fly);
    this.#root!.visible = visible;
    if (!visible) return;
    const was = this.#elapsed;
    this.#elapsed += dt;
    this.#print?.update(dt);
    this.#stamp?.update(dt);
    if (this.#active.kind !== "sighting" && was < HOLD && this.#elapsed >= HOLD) slideOut(this.#ornament!, 0, -32);
    if (this.#elapsed >= DURATION) {
      this.#active = null;
      this.#root!.visible = false;
    }
  }

  #place(frame: Frame, corner: Corner) {
    this.#corner = corner;
    if (this.#print) {
      this.#print.corner = corner.left ? "top-left" : "top-right";
      this.#print.layout(frame.design.width, frame.design.height, { ...frame.safe, top: corner.y - INSET });
    }
    this.#ornament?.place(corner.x, corner.y, WIDTH, HEIGHT);
  }

  #start(reward: NotebookReward, frame: Frame, corner: Corner) {
    const { layer } = this.#kit;
    this.#root ??= layer.add(new Group());
    this.#root.visible = true;
    this.#elapsed = 0;
    if (this.#print) this.#print.root.visible = false;
    if (this.#ornament) this.#ornament.visible = false;
    if (reward.kind === "sighting") {
      const entry = ENTRY_BY_ID[reward.id]!;
      this.#print ??= new PrintDrop(this.#kit, "notebook-reward", {}, this.#root);
      this.#place(frame, corner);
      this.#print.drop({ icon: entryIcon(entry), caption: entry.name });
      return;
    }
    this.#makeOrnament();
    const stamp = reward.kind === "stamp" ? notebookStamps(this.#notebook!.state)
      .find(({ id }) => id === reward.id || (id === "day" && reward.id.startsWith("day:"))) : undefined;
    const item = stamp ?? unlock(reward.id);
    this.#caption = item.name;
    this.#line = reward.kind === "stamp" ? WORDS.earned : WORDS.unlocked;
    this.#card!.invalidate();
    this.#place(frame, corner);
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
      this.#stamp.land();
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
    this.#ornament = layer.add(new Group(), this.#root);
    this.#letterWindow = layer.add(new Group(), this.#ornament).place(0, 0, WIDTH, 106);
    this.#slip = layer.add(new Group(), this.#letterWindow);
    const glass = layer.add(new Glass(), this.#slip).place(0, 0, WIDTH, 106);
    glass.radius = RADIUS.control;
    this.#card = layer.card("notebook:reward-label", WIDTH, 42, (g, w) => {
      write(g, this.#line, w / 2, 10, { size: TYPE.min, width: w - 12, align: "center", color: COLOR.inkSoft });
      write(g, this.#caption, w / 2, 30, { size: TYPE.label, width: w - 12, align: "center" });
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
