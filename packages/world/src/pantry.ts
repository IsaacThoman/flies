// The food in the world and how much of it is left: the place's own (honey,
// jam, fruit, sugar), which is eaten down and slowly comes back; what the
// player drops; and now and then something new the place puts out to be
// found (a drop of juice, a crumb). Those last two are eaten up and gone.

import { setFoodAmount, settleGrains, stepGrains, touchesGrain } from "./grains.ts";
import type { GrainPile } from "./grains.ts";
import type { World } from "./world.ts";
import { TOUCH, createSurface } from "./world.ts";
import { FOUND_TASTES, NO_ODOR, TASTES } from "./tastes.ts";
import type { Odor } from "./tastes.ts";

/** A patch of food built into a place: it can be eaten down and slowly comes back. */
export type FoodPatch = {
  name: string;
  x: number;
  z: number;
  /** The height it lies at, where there is more than one surface over (x, z) (a table, the floor under it): the surface there at or below this. Left out, the highest. */
  y?: number;
  /** How far from (x, z) it tastes, mm. */
  r: number;
  /** 0 to 1. */
  sweet: number;
  /** Plain water, 0 to 1: what the water-sensing taste neurons answer (left out, 0). Sugar or salt in it takes that away. */
  water?: number;
  /** Bitter, 0 to 1 (left out, 0). */
  bitter?: number;
  /** A pool of liquid: a fly walking or drinking in it sets rings spreading. */
  pool?: boolean;
  /** What it gives off, each odorant at its edge (tastes.ts; left out, nothing). */
  odor?: Odor;
};

const scent = (name: string, odor: Odor, memory: string) => ({ name, odor, memory, sweet: 0, water: 0, bitter: 0, r: 1.5 });

/** Lesson scents and the names of their existing smell-memory probes. */
export const SCENT_DROPS = {
  "scent-banana": scent("Banana scent", TASTES.banana.odor, "banana"),
  "scent-fruit": scent("Ripe fruit scent", TASTES.strawberry.odor, "fruit"),
  "scent-vinegar": scent("Vinegar scent", TASTES.ketchup.odor, "ketchup"),
  "scent-fly-food": scent("Fly food scent", TASTES.flyFood.odor, "fly food"),
  "scent-soda": scent("Soda scent", TASTES.cola.odor, "soda"),
} as const;

export type ScentDropKind = keyof typeof SCENT_DROPS;
export const isScentDrop = (kind: string): kind is ScentDropKind => Object.hasOwn(SCENT_DROPS, kind);

/**
 * What the player can drop, and how each tastes to a fly (0 to 1), from what
 * it is made of (tastes.ts). Coffee is a drop of espresso, about 10 mM of
 * caffeine, which is `bitter`'s 1; Bitter sugar a lump soaked in it, the
 * coffee's water as sweet as sugar makes it and its caffeine thinned by that.
 */
export const FOODS = {
  sugar: { name: "Sugar", ...TASTES.sugar, r: 0.9 },
  honey: { name: "Honey", ...TASTES.honey, r: 1.6 },
  berry: { name: "Raspberry", ...TASTES.raspberry, r: 1.6 },
  water: { name: "Water", ...TASTES.water, r: 1.5 },
  coffee: { name: "Coffee", ...TASTES.espresso, r: 1.5 },
  laced: { name: "Bitter sugar", ...TASTES.sugaredEspresso, r: 0.9 },
  jam: { name: "Jam", ...TASTES.jam, r: 1.6 },
  banana: { name: "Banana", ...TASTES.banana, r: 1.6 },
  ...SCENT_DROPS,
} as const;

export type FoodKind = keyof typeof FOODS;
export const isFoodKind = (kind: unknown): kind is FoodKind => typeof kind === "string" && Object.hasOwn(FOODS, kind);

export type Food = {
  id: number;
  /** The table's own food is a patch; dropped food has a kind; what the place puts out to be found is "found". */
  kind: FoodKind | "patch" | "found";
  name: string;
  x: number;
  y: number;
  z: number;
  /** Original taste radius, mm. Loose sugar follows its surviving crystals. */
  r: number;
  sweet: number;
  water: number;
  bitter: number;
  /** 1 when whole, 0 when eaten up. */
  amount: number;
  /** Loose crystals only for dropped sugar and bitter sugar. */
  pile?: GrainPile;
  /** A pool of liquid (see FoodPatch). */
  pool: boolean;
  /** What it gives off (FoodPatch); left out, nothing. */
  odor?: Odor;
};

/** A taste sent to the brain: it fades only over the last quarter of a food. */
export const tasteIntensity = (food: Food, taste: "sweet" | "water" | "bitter" = "sweet"): number => food[taste] * Math.min(1, food.amount * 4);

/**
 * How a food the room describes tastes besides sweet, and how it smells, which
 * aren't sent (the wire carries sweet alone): a patch as its place has it, a
 * dropped kind as FOODS has it, anything found as what it is named (FOUND_TASTES).
 */
export function otherTastes(patches: readonly FoodPatch[], id: number, kind: string, name: string): { water: number; bitter: number; odor: Odor } {
  if (kind === "patch") {
    const patch = patches[id - 1];
    return patch?.name === name ? { water: patch.water ?? 0, bitter: patch.bitter ?? 0, odor: patch.odor ?? NO_ODOR } : { water: 0, bitter: 0, odor: NO_ODOR };
  }
  const spec = kind === "found" ? (Object.hasOwn(FOUND_TASTES, name) ? FOUND_TASTES[name] : null) : isFoodKind(kind) ? FOODS[kind] : null;
  return { water: spec?.water ?? 0, bitter: spec?.bitter ?? 0, odor: spec?.odor ?? NO_ODOR };
}

/** Amount eaten per second at `feed` 1. A dropped food lasts about 6 s with `feed` near 0.5. */
export const EAT_RATE = 0.33;
/** A patch eaten down comes back over about this long, s. */
export const PATCH_RECOVERY = 90;
/** Food is felt within this height of the surface it lies on, mm. */
export const TASTE_HEIGHT = 1.5;
/** At most this much dropped food at once; dropping more replaces the oldest. */
export const MAX_DROPPED = 6;

/** Food the player dropped. */
export const isDropped = (food: Food): food is Food & { kind: FoodKind } => food.kind !== "patch" && food.kind !== "found";

/** A landing, whether the pantry or the room assigned its id. */
export function droppedFood(world: World, id: number, kind: FoodKind, x: number, z: number, y?: number): Food {
  const spec = FOODS[kind];
  return settleGrains(world, { id, kind, name: spec.name, x, y: world.heightAt(x, z, y), z, r: spec.r, sweet: spec.sweet, water: spec.water, bitter: spec.bitter, amount: 1, pool: false, odor: spec.odor });
}

export class Pantry {
  readonly foods: Food[] = [];
  #next = 1;
  readonly world: World;
  #contact = createSurface();
  #support = createSurface();

  constructor(world: World, patches: readonly FoodPatch[] = []) {
    this.world = world;
    this.reset(patches);
  }

  /** Clears away everything, dropped food too, and sets out these patches, whole: the fly has been carried somewhere else. */
  reset(patches: readonly FoodPatch[]) {
    this.foods.length = 0;
    for (const p of patches) {
      this.foods.push({ id: this.#next++, kind: "patch", name: p.name, x: p.x, y: this.world.heightAt(p.x, p.z, p.y), z: p.z, r: p.r, sweet: p.sweet, water: p.water ?? 0, bitter: p.bitter ?? 0, amount: 1, pool: p.pool ?? false, odor: p.odor ?? NO_ODOR });
    }
  }

  /** Drops food at a point on the world's surface: the one at or below `y` (the highest, if left out). Returns it. */
  drop(kind: FoodKind, x: number, z: number, y?: number): Food {
    const dropped = this.foods.filter(isDropped);
    if (dropped.length >= MAX_DROPPED) this.remove(dropped[0]);
    const food = droppedFood(this.world, this.#next++, kind, x, z, y);
    this.foods.push(food);
    return food;
  }

  /** Puts out something new to be found at a point on the world's surface, the one at or below `y` (it is the place's, not the player's), tasting as its name says (FOUND_TASTES). Returns it. */
  add(name: string, x: number, z: number, r: number, sweet: number, y?: number): Food {
    const food: Food = { id: this.#next++, kind: "found", name, x, y: this.world.heightAt(x, z, y), z, r, sweet, ...otherTastes([], 0, "found", name), amount: 1, pool: false };
    this.foods.push(food);
    return food;
  }

  /** Removes the player's offerings, leaving the place's patches and finds alone. True: falling food can go too; a shared pantry waits for its room. */
  clearDropped() {
    for (let i = this.foods.length - 1; i >= 0; i--) if (isDropped(this.foods[i])) this.remove(this.foods[i]);
    return true;
  }

  remove(food: Food) {
    const i = this.foods.indexOf(food);
    if (i >= 0) this.foods.splice(i, 1);
  }

  /**
   * The food tasted at a point within `reach` mm (feet or mouthparts), or
   * null: the one that tastes sweetest there, water included (sweet 0) so a
   * fly standing in it is known to be touching something.
   */
  touching(x: number, y: number, z: number, reach: number): Food | null {
    let best: Food | null = null;
    let contact = false;
    // Indexed: asked several times a frame, and an iterator is an allocation without a JIT.
    for (let i = 0; i < this.foods.length; i++) {
      const food = this.foods[i];
      if (food.amount <= 0 || isScentDrop(food.kind)) continue;
      const d = (food.pile?.reach ?? food.r) + reach;
      const dx = x - food.x;
      const dz = z - food.z;
      if (dx * dx + dz * dz > d * d) continue;
      if (food.pile && !touchesGrain(food.pile, dx, dz, reach)) continue;
      if (!contact) {
        this.world.surface(x, z, this.#contact, y);
        if (y < this.#contact.y - TOUCH || y - this.#contact.y > TASTE_HEIGHT + reach || this.#contact.underside <= y + TOUCH) return null;
        contact = true;
      }
      // Follow the food's supporting surface, not its centre's height or a different layer.
      const solid = food.pile?.solid ?? this.world.surface(food.x, food.z, this.#support, food.y).solid;
      if (solid !== this.#contact.solid) continue;
      if (!best || tasteIntensity(food) > tasteIntensity(best)) best = food;
    }
    return best;
  }

  /** Eats from a food for `dt` seconds at this appetite (the brain's `feed`, 0 to 1). Returns how much was eaten. */
  eat(food: Food, appetite: number, dt: number, mouthX?: number, mouthZ?: number): number {
    if (isScentDrop(food.kind)) return 0;
    const bite = Math.min(food.amount, EAT_RATE * Math.max(0, Math.min(1, appetite)) * Math.max(0, dt));
    if (bite > 0) setFoodAmount(food, food.amount - bite, mouthX, mouthZ);
    if (food.amount <= (food.pile ? 0 : 1e-6) && food.kind !== "patch") this.remove(food);
    return bite;
  }

  /** Only the pantry owner advances sliding grains, even with several flies. */
  update(dt: number) {
    for (let i = 0; i < this.foods.length; i++) {
      const food = this.foods[i];
      if (food.pile?.moving) stepGrains(this.world, food, food.pile, dt);
      if (food.kind === "patch" && food.amount < 1) food.amount = Math.min(1, food.amount + dt / PATCH_RECOVERY);
    }
  }
}
